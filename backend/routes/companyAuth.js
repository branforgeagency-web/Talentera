const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { body, validationResult } = require("express-validator");
const Company = require("../models/Company");
const CompanyRole = require("../models/CompanyRole");
const Notification = require("../models/Notification");
const { signToken, signCompanyUserToken, requireCompanyAuth, otpOptional } = require("../middleware/auth");
const CompanyUser = require("../models/CompanyUser");
const { verifyWidgetAccessToken } = require("../utils/msg91Widget");
const { authLimiter, otpLimiter } = require("../middleware/rateLimit");
const { generateResetOtp, verifyAndConsumeResetOtp } = require("../utils/passwordReset");
const { sendTransactionalEmail, wrapEmailTemplate } = require("../utils/email");
const K = require("../utils/emailKit");
const { isGated } = require("../utils/companyGate");
const { effectivePermissions, headIsViewOnly } = require("../utils/companyAccess");
const logger = require("../utils/logger");

const router = express.Router();

// Company JSON plus, for team logins, who is actually signed in (null for the head admin).
async function withTeamUser(company, teamUser) {
  // Department and custom-role logins also get their access list, so the dashboard shows only their own screens.
  const access = teamUser && isGated(teamUser) ? [...(await effectivePermissions({ companyUser: teamUser }))] : null;
  const json = company.toJSON ? company.toJSON() : { ...company };
  json.teamUser = teamUser
    ? { id: String(teamUser._id), name: teamUser.name, email: teamUser.email, role: teamUser.role, branch: teamUser.branch, designation: teamUser.designation || "", isBackupAdmin: teamUser.isBackupAdmin === true, access }
    : null;
  // Main admin: does an HR Manager run the hiring (view-only), or does the admin still do it?
  if (!teamUser) json.headViewOnly = await Promise.resolve(headIsViewOnly(company._id, company)).catch(() => false);
  return json;
}

const VALID_STAGE_IDS = ["1a", "1b", "2", "3", "4", "5", "6", "7", "8", "9"];

// Merge a small, whitelisted set of pre-fill values (collected by the
// "Post a Requirement" / "Post a Job" wizard before an account exists) into
// the matching onboarding stage Mixed objects, so a company doesn't have to
// retype what it already told us. Anything outside VALID_STAGE_IDS, or
// where the payload isn't a plain object, is ignored rather than throwing -
// this is best-effort convenience, not a required part of registration.
function buildStagePrefill(prefillStages) {
  const stages = {};
  if (!prefillStages || typeof prefillStages !== "object") return stages;
  for (const stageId of Object.keys(prefillStages)) {
    const key = String(stageId).toLowerCase();
    if (!VALID_STAGE_IDS.includes(key)) continue;
    const value = prefillStages[stageId];
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    stages[`stage${key}`] = value;
  }
  return stages;
}

// POST /api/company/auth/register
router.post(
  "/register",
  authLimiter,
  [
    body("name").trim().isLength({ min: 2 }).withMessage("Your name is required."),
    body("companyName").trim().isLength({ min: 2 }).withMessage("Company name is required."),
    body("mobile")
      .notEmpty()
      .withMessage("Valid 10-digit mobile number is required.")
      .matches(/^[6-9]\d{9}$/)
      .withMessage("Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9."),
    body("email").isEmail().withMessage("Valid work email required").normalizeEmail(),
    body("password").isLength({ min: 6 }).withMessage("Password must be at least 6 characters"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: errors.array()[0].msg, errors: errors.array() });
    }

    const { name, companyName, mobile, email, password, accessToken, intake, prefillStages, onboardingSource } = req.body;
    const branchName = String(req.body.branchName || "").trim().slice(0, 80); // each branch registers its own account
    const validSource = ["talentera_outbound", "inbound_ads", "in_person_pitch"].includes(onboardingSource)
      ? onboardingSource
      : "inbound_ads";

    try {
      if (accessToken) {
        await verifyWidgetAccessToken(accessToken, { email });
      } else if (!otpOptional()) {
        return res.status(400).json({ message: "OTP verification is required before registering your company." });
      }

      const existing = await Company.findOne({ email });
      if (existing && existing.isVerified) {
        return res.status(409).json({ message: "An account with this email already exists." });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const stagePrefill = buildStagePrefill(prefillStages);
      const defaultStage1a = { legalname: companyName || "" };
      const defaultStage1b = { pocname: name || "", pocemail: email || "", pocmobile: mobile || "" };

      let company;
      if (existing && !existing.isVerified) {
        existing.passwordHash = passwordHash;
        existing.contactName = name;
        existing.companyName = companyName;
        existing.mobile = mobile;
        if (branchName) { existing.branchName = branchName; existing.branches = [{ name: branchName, city: branchName }]; }
        existing.isVerified = true;
        existing.verifiedAt = new Date();
        company = await existing.save();
      } else {
        company = await Company.create({
          email,
          passwordHash,
          contactName: name,
          companyName,
          mobile,
          isVerified: true,
          verifiedAt: new Date(),
          accountStatus: "active",
          onboardingSource: validSource,
          ...(branchName ? { branchName, branches: [{ name: branchName, city: branchName }] } : {}),
          confirmedByCompanyAt: new Date(),
          completedStages: ["1a", "1b"],
          intakeNotes: intake && typeof intake === "object" ? intake : null,
          stage1a: { ...defaultStage1a, ...(stagePrefill.stage1a || {}) },
          stage1b: { ...defaultStage1b, ...(stagePrefill.stage1b || {}) },
          ...stagePrefill,
        });
      }

      // Seed default hierarchy roles (Admin, Training Manager, Technical, Finance, etc.)
      CompanyRole.seedDefaultRolesForCompany(company._id).catch(() => {});

      // A Talentera employee fills in the rest of the profile (Staff Hub > Companies > Fill profile)
      Promise.resolve(Notification.create({
        recipientType: "staff", recipientId: "staff", type: "kyc_submitted", title: "New company registered",
        message: `${companyName}${branchName ? ` - ${branchName}` : ""} (${name}, ${mobile}) has registered. Open Companies, choose "Fill profile", complete the details and send them for approval.`,
        meta: { companyId: String(company._id) },
      })).catch((e) => logger.warn(`New company notice failed: ${e.message}`));

      const token = signToken(company._id, "company");
      res.status(201).json({ token, company: await withTeamUser(company, null) });
    } catch (err) {
      if (["OTP_TOKEN_MISSING", "OTP_VERIFY_FAILED"].includes(err.code)) {
        return res.status(400).json({ message: err.message });
      }
      logger.error(`Company register error: ${err.message}`);
      res.status(500).json({ message: err.message || "Server error during registration." });
    }
  }
);

// POST /api/company/auth/login - Step 1: Check credentials
router.post(
  "/login",
  authLimiter,
  [
    body("email").isEmail().withMessage("Valid email required").normalizeEmail(),
    body("password").exists().withMessage("Password required"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: errors.array()[0].msg, errors: errors.array() });
    }

    const { email, password } = req.body;

    try {
      const company = await Company.findOne({ email });
      if (!company) {
        // Not a head-admin email: maybe a team (sub-admin) login created by a company head.
        const teamUser = await CompanyUser.findOne({ email });
        if (teamUser && (await bcrypt.compare(password, teamUser.passwordHash))) {
          if (!teamUser.active) {
            return res.status(403).json({ message: "This login has been disabled by your company admin." });
          }
          const parent = await Company.findById(teamUser.companyId);
          if (!parent) return res.status(401).json({ message: "Invalid email or password." });
          teamUser.lastLoginAt = new Date();
          await teamUser.save();
          return res.json({ token: signCompanyUserToken(parent._id, teamUser._id), company: await withTeamUser(parent, teamUser) });
        }
        return res.status(401).json({ message: "Invalid email or password." });
      }

      if (!company.passwordHash || company.accountStatus === "draft" || company.accountStatus === "invited") {
        return res.status(403).json({
          code: "ACTIVATION_REQUIRED",
          message: "Your company account was pre-filled by Talentera and is not activated yet. Please use the activation link sent to your email.",
        });
      }

      const isMatch = await bcrypt.compare(password, company.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ message: "Invalid email or password." });
      }

      const token = signToken(company._id, "company");
      res.json({ token, company: await withTeamUser(company, null) });
    } catch (err) {
      logger.error(`Company login error: ${err.message}`);
      res.status(500).json({ message: "Server error during login." });
    }
  }
);

// GET /api/company/auth/activate/info?token=... - Preview pre-filled company details before activation
router.get("/activate/info", async (req, res) => {
  try {
    const rawToken = String(req.query.token || "").trim();
    if (!rawToken) return res.status(400).json({ message: "Activation token is missing." });
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const company = await Company.findOne({ activationTokenHash: tokenHash })
      .select("companyName contactName email mobile accountStatus activationExpiresAt onboardingSource branches branchName stage1a stage2 isSampleMode")
      .lean();
    if (!company) {
      return res.status(404).json({ message: "This activation link is invalid or has already been used." });
    }
    if (company.activationExpiresAt && new Date(company.activationExpiresAt) < new Date()) {
      return res.status(410).json({ message: "This activation link has expired. Please ask Talentera to resend your invite." });
    }
    res.json({
      company: {
        companyName: company.companyName,
        contactName: company.contactName,
        email: company.email,
        mobile: company.mobile,
        onboardingSource: company.onboardingSource,
        branches: company.branches || [],
        branchName: company.branchName || "",
        gstin: company.stage1a?.gstin || "",
        hq: company.stage2?.hq || "",
        isSampleMode: Boolean(company.isSampleMode),
      },
    });
  } catch (err) {
    logger.error(`Company activation info error: ${err.message}`);
    res.status(500).json({ message: "Could not verify activation link." });
  }
});

// POST /api/company/auth/activate - Company Admin sets password & activates pre-filled account
router.post(
  "/activate",
  authLimiter,
  [
    body("token").trim().notEmpty().withMessage("Activation token is required."),
    body("password").isLength({ min: 6 }).withMessage("Password must be at least 6 characters."),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: errors.array()[0].msg, errors: errors.array() });
    }
    try {
      const rawToken = String(req.body.token || "").trim();
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const company = await Company.findOne({ activationTokenHash: tokenHash });
      if (!company) {
        return res.status(404).json({ message: "This activation link is invalid or has already been used." });
      }
      if (company.activationExpiresAt && new Date(company.activationExpiresAt) < new Date()) {
        return res.status(410).json({ message: "This activation link has expired. Please ask Talentera to resend your invite." });
      }

      company.passwordHash = await bcrypt.hash(req.body.password, 10);
      company.accountStatus = "active";
      company.isVerified = true;
      company.verifiedAt = company.verifiedAt || new Date();
      company.activatedAt = new Date();
      if (req.body.confirmDetails !== false) {
        company.confirmedByCompanyAt = new Date();
      }
      company.activationTokenHash = null;
      company.activationExpiresAt = null;
      await company.save();

      await CompanyRole.seedDefaultRolesForCompany(company._id).catch(() => {});

      const sessionToken = signToken(company._id, "company");
      res.json({ token: sessionToken, company: await withTeamUser(company, null), message: "Your company account is now active!" });
    } catch (err) {
      logger.error(`Company activate error: ${err.message}`);
      res.status(500).json({ message: "Failed to activate account." });
    }
  }
);

// POST /api/company/auth/verify-login-otp - Step 2: Verify MSG91 OTP access token & issue session JWT
router.post("/verify-login-otp", async (req, res) => {
  const { companyId, accessToken } = req.body;
  if (!companyId || !accessToken) {
    return res.status(400).json({ message: "companyId and accessToken are required." });
  }

  try {
    const company = await Company.findById(companyId);
    if (!company) {
      return res.status(404).json({ message: "Company not found." });
    }
    // the token must belong to THIS company's e-mail, otherwise anyone's OTP could open any company account
    await verifyWidgetAccessToken(accessToken, { email: company.email });

    const token = signToken(company._id, "company");
    res.json({ token, company });
  } catch (err) {
    if (["OTP_TOKEN_MISSING", "OTP_VERIFY_FAILED"].includes(err.code)) {
      return res.status(400).json({ message: err.message });
    }
    logger.error(`Verify company login OTP error: ${err.message}`);
    res.status(500).json({ message: err.message || "Server error verifying OTP." });
  }
});

// POST /api/company/auth/forgot-password - Request password reset OTP
//
// IMPORTANT FIX: this endpoint previously generated and logged an OTP, but
// /reset-password below never actually checked it - it accepted
// { email, newPassword } and reset the password unconditionally. That meant
// anyone who knew (or guessed) a company's work email could take over the
// account with zero proof of access to that inbox. Both routes now go
// through backend/utils/passwordReset.js, which makes the OTP a real,
// one-time-use gate. See IMPROVEMENT_ROADMAP.md's CORS/OTP findings for the
// same class of issue elsewhere in this codebase.
router.post("/forgot-password", otpLimiter, async (req, res) => {
  const { email } = req.body;
  if (!email || !email.includes("@")) {
    return res.status(400).json({ message: "A valid corporate email address is required." });
  }

  const cleanEmail = email.toLowerCase().trim();

  try {
    const company = await Company.findOne({ email: cleanEmail });
    if (company) {
      const otp = generateResetOtp("company", cleanEmail);
      await sendTransactionalEmail({
        to: cleanEmail,
        toName: company.contactName,
        subject: "Your Talentera employer account password reset code",
        html: wrapEmailTemplate(
          "Reset your employer account password",
          K.codeBody({ name: company.contactName, intro: "We received a request to reset the password of your Talentera employer account. Use this code to set a new password.", value: otp }),
          { preheader: "Your password reset code is valid for 10 minutes" }
        ),
      });
    }

    // Same response whether or not the account exists - avoids leaking
    // which work emails have registered employer accounts.
    res.json({
      success: true,
      message: `If an employer account exists for ${cleanEmail}, a password reset code has been sent.`,
    });
  } catch (err) {
    logger.error(`Company forgot-password error: ${err.message}`);
    res.status(500).json({ message: "Failed to process password reset request." });
  }
});

// POST /api/company/auth/reset-password - Reset password using the verified code
router.post("/reset-password", otpLimiter, async (req, res) => {
  const { email, otp, newPassword } = req.body;
  if (!email || !otp || !newPassword || newPassword.length < 6) {
    return res.status(400).json({ message: "Email, reset code, and a new password (min 6 characters) are required." });
  }

  const cleanEmail = email.toLowerCase().trim();

  try {
    const verification = verifyAndConsumeResetOtp("company", cleanEmail, otp);
    if (!verification.ok) {
      return res.status(400).json({ message: verification.message });
    }

    const company = await Company.findOne({ email: cleanEmail });
    if (!company) {
      return res.status(404).json({ message: "Employer account not found." });
    }

    company.passwordHash = await bcrypt.hash(newPassword, 10);
    await company.save();

    res.json({
      success: true,
      message: "Password updated successfully. You can now log in with your new password.",
    });
  } catch (err) {
    logger.error(`Company reset-password error: ${err.message}`);
    res.status(500).json({ message: "Failed to reset password." });
  }
});

// POST /api/company/auth/demo-login - 1-Click Sandbox Employer Login
router.post("/demo-login", (req, res, next) => require("../middleware/auth").demoLoginGate(req, res, next), async (req, res) => {
  try {
    const demoEmail = "demo.employer@talentera.in";
    let company = await Company.findOne({ email: demoEmail });

    if (!company) {
      const passwordHash = await bcrypt.hash("DemoEmployer2026", 10);
      company = await Company.create({
        email: demoEmail,
        passwordHash,
        contactName: "Rohan Varma (Demo Recruiter)",
        companyName: "Access RCM Solutions (Demo)",
        mobile: "+91 98765 00000",
        completedStages: ["1a", "1b", "2", "3", "4", "5", "6", "7", "8", "9"],
        isVerified: true,
        verifiedAt: new Date(),
        kycStatus: "verified",
        kycVerifiedAt: new Date(),
        stage1a: { legalname: "Access RCM Solutions Pvt Ltd", gstin: "29AAAAA0000A1Z5", kycStatus: "verified" },
        stage1b: { pocname: "Rohan Varma", pocemail: demoEmail, pocmobile: "+91 98765 00000" },
      });
    } else if (!company.isVerified) {
      company.isVerified = true;
      company.verifiedAt = new Date();
      await company.save();
    }

    const token = signToken(company._id, "company");
    res.json({
      token,
      company,
      message: "Logged in as Demo Employer Sandbox.",
    });
  } catch (err) {
    logger.error(`Demo login error: ${err.message}`);
    res.status(500).json({ message: "Failed to launch demo employer sandbox." });
  }
});

// GET /api/company/auth/me - restores session on refresh
router.get("/me", requireCompanyAuth, async (req, res) => {
  try {
    const company = await Company.findById(req.companyId);
    if (!company) return res.status(401).json({ message: "Company session expired or account not found." });
    res.json({ company: await withTeamUser(company, req.companyUser || null) });
  } catch (err) {
    res.status(500).json({ message: "Server error." });
  }
});

module.exports = router;
