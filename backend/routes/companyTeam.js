const express = require("express");
const bcrypt = require("bcryptjs");
const Company = require("../models/Company");
const CompanyUser = require("../models/CompanyUser");
const { requireCompanyAuth, requireCompanyHead } = require("../middleware/auth");
const { sendTransactionalEmail, wrapEmailTemplate } = require("../utils/email");
const { sendTransactionalSms } = require("../utils/sms");
const logger = require("../utils/logger");
const { releasePendingInterviews } = require("../utils/panelRelease");
const { releaseHrCandidates } = require("../utils/hrAllocation");
const { memberCode } = require("../utils/ids");
const { upload } = require("../middleware/upload");
const panelImport = require("../utils/panelImport");

const router = express.Router();

const MAX_LOGINS_PER_BRANCH = 5;
const MAX_LOGINS_TOTAL = 50;
const ROLES = ["branch_admin", "recruiter", "viewer", "panel_member", "hr_member"];
const MAX_PANEL_MEMBERS = 10; // panel members are not counted against the per-branch login limit
const ROLE_NAMES = {
  branch_admin: "Branch Admin",
  recruiter: "Recruiter",
  viewer: "Viewer (Read Only)",
  panel_member: "Interview Panel Member",
  hr_member: "HR Executive",
};
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const APP_URL = require("../utils/appUrl").appUrl();
const COMPANY_LOGIN_URL = `${APP_URL}/companies/register?tab=login`;

/**
 * Dispatch credentials to newly added branch team member via Email & SMS.
 * Returns whether the email was accepted for sending.
 */
async function dispatchTeamCredentials({ name, email, mobile, password, branch, role, designation, companyName }) {
  const roleLabel = ROLE_NAMES[role] || role;
  const companyTitle = companyName || "Company";

  // 1. Transactional Email via Brevo
  let emailSent = false;
  const emailHtml = wrapEmailTemplate(
    `Welcome to ${companyTitle} on Talentera`,
    `
      <p style="color: #475569; font-size: 15px; line-height: 1.5; margin-top: 0;">
        Hello <strong>${name}</strong>,
      </p>
      <p style="color: #475569; font-size: 14px; line-height: 1.5;">
        You have been added as a <strong>${roleLabel}</strong> for <strong>${companyTitle}</strong> (${branch} branch) on the Talentera Hiring Portal.
      </p>
      <div style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 16px 20px; margin: 18px 0;">
        <p style="margin: 0 0 8px; font-size: 13.5px; color: #0F172A;"><strong>Company:</strong> ${companyTitle}</p>
        <p style="margin: 0 0 8px; font-size: 13.5px; color: #0F172A;"><strong>Branch:</strong> ${branch}</p>
        <p style="margin: 0 0 8px; font-size: 13.5px; color: #0F172A;"><strong>Role:</strong> ${roleLabel}</p>
        ${designation ? `<p style="margin: 0 0 8px; font-size: 13.5px; color: #0F172A;"><strong>Designation:</strong> ${designation}</p>` : ""}
        <p style="margin: 0 0 8px; font-size: 13.5px; color: #0F172A;"><strong>Login Email:</strong> <code style="background: #E2E8F0; padding: 2px 6px; border-radius: 4px; font-size: 13px;">${email}</code></p>
        <p style="margin: 0 0 8px; font-size: 13.5px; color: #0F172A;"><strong>Temporary Password:</strong> <code style="background: #E2E8F0; padding: 2px 6px; border-radius: 4px; font-weight: bold; color: #0A1F3D; font-size: 13px;">${password}</code></p>
        <p style="margin: 0; font-size: 13.5px; color: #0F172A;"><strong>Portal URL:</strong> <a href="${COMPANY_LOGIN_URL}" style="color: #1D4ED8; word-break: break-all;">${COMPANY_LOGIN_URL}</a></p>
      </div>
      <p style="margin: 22px 0 16px; text-align: center;">
        <a href="${COMPANY_LOGIN_URL}" style="display: inline-block; background-color: #0A1F3D; color: #ffffff; padding: 12px 24px; font-weight: 700; font-size: 14px; text-decoration: none; border-radius: 8px;">Log In to Company Portal &rarr;</a>
      </p>
      <p style="color: #64748B; font-size: 12px; line-height: 1.5; margin-bottom: 0;">
        For security, we recommend changing your password after your first login.
      </p>
    `
  );

  try {
    const mail = await sendTransactionalEmail({
      to: email,
      toName: name,
      subject: `Your ${companyTitle} Talentera Portal Login Credentials`,
      html: emailHtml,
    });
    emailSent = Boolean(mail && mail.sent);
    logger.info(`[TEAM LOGIN] Welcome email dispatched to ${email}`);
  } catch (err) {
    logger.warn(`[TEAM LOGIN] Welcome email failed for ${email}: ${err.message}`);
  }

  // 2. Transactional SMS via Brevo / MSG91
  if (mobile) {
    const smsText = `Hello ${name}, your ${companyTitle} (${branch}) Talentera portal login is ready. Email: ${email}, Password: ${password}, Role: ${roleLabel}. Login at: ${COMPANY_LOGIN_URL}`;
    try {
      await sendTransactionalSms({ mobile, content: smsText });
    } catch (err) {
      logger.warn(`[TEAM LOGIN] Welcome SMS failed for ${mobile}: ${err.message}`);
    }
  }
  return emailSent;
}

/**
 * Dispatch password reset notification via Email & SMS.
 */
async function dispatchPasswordReset({ name, email, mobile, newPassword, branch, companyName }) {
  const companyTitle = companyName || "Company";

  const emailHtml = wrapEmailTemplate(
    `Your ${companyTitle} Login Password Has Been Reset`,
    `
      <p style="color: #475569; font-size: 15px; line-height: 1.5; margin-top: 0;">
        Hello <strong>${name}</strong>,
      </p>
      <p style="color: #475569; font-size: 14px; line-height: 1.5;">
        Your password for the <strong>${companyTitle}</strong> (${branch} branch) Talentera Hiring Portal has been updated by the administrator.
      </p>
      <div style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 16px 20px; margin: 18px 0;">
        <p style="margin: 0 0 8px; font-size: 13.5px; color: #0F172A;"><strong>Login Email:</strong> <code style="background: #E2E8F0; padding: 2px 6px; border-radius: 4px; font-size: 13px;">${email}</code></p>
        <p style="margin: 0 0 8px; font-size: 13.5px; color: #0F172A;"><strong>New Password:</strong> <code style="background: #E2E8F0; padding: 2px 6px; border-radius: 4px; font-weight: bold; color: #0A1F3D; font-size: 13px;">${newPassword}</code></p>
        <p style="margin: 0; font-size: 13.5px; color: #0F172A;"><strong>Portal URL:</strong> <a href="${COMPANY_LOGIN_URL}" style="color: #1D4ED8; word-break: break-all;">${COMPANY_LOGIN_URL}</a></p>
      </div>
      <p style="margin: 22px 0 16px; text-align: center;">
        <a href="${COMPANY_LOGIN_URL}" style="display: inline-block; background-color: #0A1F3D; color: #ffffff; padding: 12px 24px; font-weight: 700; font-size: 14px; text-decoration: none; border-radius: 8px;">Log In to Company Portal &rarr;</a>
      </p>
    `
  );

  try {
    await sendTransactionalEmail({
      to: email,
      toName: name,
      subject: `Your ${companyTitle} Talentera Portal Password Has Been Updated`,
      html: emailHtml,
    });
  } catch (err) {
    logger.warn(`[TEAM RESET] Password reset email failed for ${email}: ${err.message}`);
  }

  if (mobile) {
    const smsText = `Hello ${name}, your Talentera login password for ${companyTitle} (${branch}) has been updated. New Password: ${newPassword}. Login at: ${COMPANY_LOGIN_URL}`;
    try {
      await sendTransactionalSms({ mobile, content: smsText });
    } catch (err) {
      logger.warn(`[TEAM RESET] Password reset SMS failed for ${mobile}: ${err.message}`);
    }
  }
}

// Everything here is for the head admin only.
router.use(requireCompanyAuth, requireCompanyHead);

// GET /api/company/team - all sub-logins + limits
router.get("/", async (req, res) => {
  try {
    const users = await CompanyUser.find({ companyId: req.companyId }).sort({ branch: 1, createdAt: 1 }).lean();
    res.json({
      users: users.map(({ passwordHash, inbox, ...u }) => ({ ...u, memberCode: memberCode(u._id) })),
      limits: { perBranch: MAX_LOGINS_PER_BRANCH, total: MAX_LOGINS_TOTAL },
    });
  } catch (err) {
    logger.error(`List company team error: ${err.message}`);
    res.status(500).json({ message: "Failed to load team logins." });
  }
});

// POST /api/company/team - create a sub-login
router.post("/", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const branch = String(req.body.branch || "").trim();
    const role = ROLES.includes(req.body.role) ? req.body.role : "recruiter";
    const password = String(req.body.password || "");
    const mobile = String(req.body.mobile || "").trim();
    const designation = String(req.body.designation || "").trim();
    const responsibility = String(req.body.responsibility || "").trim().slice(0, 200);
    const rounds = (Array.isArray(req.body.rounds) ? req.body.rounds : []).filter((r) => ["technical", "hr"].includes(r));
    const interviewLimit = Math.max(0, Math.min(500, parseInt(req.body.interviewLimit, 10) || 0));
    const expertise = String(req.body.expertise || "").trim().slice(0, 200);
    const city = String(req.body.city || "").trim().slice(0, 80);
    const availability = String(req.body.availability || "").trim().slice(0, 200);

    if (!name) return res.status(400).json({ message: "Enter the person's name." });
    if (!emailRe.test(email)) return res.status(400).json({ message: "Enter a valid email address." });
    if (!branch) return res.status(400).json({ message: "Enter the branch / location for this login." });
    if (password.length < 8) return res.status(400).json({ message: "Password must be at least 8 characters." });

    const [companyTaken, userTaken, branchCount, totalCount] = await Promise.all([
      Company.exists({ email }),
      CompanyUser.exists({ email }),
      CompanyUser.countDocuments({ companyId: req.companyId, branch: new RegExp(`^${branch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }),
      CompanyUser.countDocuments({ companyId: req.companyId }),
    ]);
    if (companyTaken || userTaken) return res.status(409).json({ message: "This email already has a login. Use a different email." });
    if (role === "hr_member") {
      const hrCount = await CompanyUser.countDocuments({ companyId: req.companyId, role: "hr_member" });
      if (hrCount >= MAX_PANEL_MEMBERS) return res.status(400).json({ message: `Maximum ${MAX_PANEL_MEMBERS} HR executives reached.` });
    } else if (role === "panel_member") {
      const panelCount = await CompanyUser.countDocuments({ companyId: req.companyId, role: "panel_member" });
      if (panelCount >= MAX_PANEL_MEMBERS) return res.status(400).json({ message: `Maximum ${MAX_PANEL_MEMBERS} panel members reached.` });
    } else if (branchCount >= MAX_LOGINS_PER_BRANCH) {
      return res.status(400).json({ message: `Branch "${branch}" already has ${MAX_LOGINS_PER_BRANCH} logins (the maximum). Remove one first.` });
    }
    if (totalCount >= MAX_LOGINS_TOTAL) return res.status(400).json({ message: `Maximum ${MAX_LOGINS_TOTAL} team logins reached.` });

    const head = await Company.findById(req.companyId).select("contactName companyName").lean();
    const companyName = head?.companyName || "Company";

    const user = await CompanyUser.create({
      companyId: req.companyId,
      name,
      email,
      mobile,
      designation,
      branch,
      role,
      responsibility: role === "panel_member" ? responsibility : role === "hr_member" ? "HR round" : "",
      rounds: role === "panel_member" ? rounds : role === "hr_member" ? ["hr"] : [],
      interviewLimit: role === "panel_member" || role === "hr_member" ? interviewLimit : 0,
      expertise: role === "panel_member" || role === "hr_member" ? expertise : "",
      city: role === "hr_member" ? city : "",
      availability: role === "panel_member" || role === "hr_member" ? availability : "",
      passwordHash: await bcrypt.hash(password, 10),
      createdByName: (head && (head.contactName || head.companyName)) || "Head admin",
    });

    // Send email and SMS notification to the added user
    dispatchTeamCredentials({
      name,
      email,
      mobile,
      password,
      branch,
      role,
      designation,
      companyName,
    }).catch((notifErr) => {
      logger.warn(`Failed to dispatch team login credentials: ${notifErr.message}`);
    });

    res.status(201).json({
      user,
      message: `Login created for ${name}. Welcome email and SMS with credentials have been dispatched.`,
    });
  } catch (err) {
    logger.error(`Create company team login error: ${err.message}`);
    res.status(500).json({ message: "Failed to create the login." });
  }
});

// GET /api/company/team/panel/template - Excel template for Panel Member Registration
router.get("/panel/template", async (_req, res) => {
  try {
    const buf = await panelImport.buildTemplate();
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="Talentera-panel-members-template.xlsx"');
    res.send(buf);
  } catch (err) {
    logger.error(`Panel template error: ${err.message}`);
    res.status(500).json({ message: "Could not build the template." });
  }
});

// POST /api/company/team/panel/import (multipart: doc) - register panel members from the filled template.
// ?preview=1 only checks the rows. Without it, every row that passes gets a login with its own generated password,
// sent to that member by email and SMS. Rows with a problem are never created, only reported.
router.post("/panel/import", upload.array("doc", 1), async (req, res) => {
  try {
    // array(), because single() turns the workbook into CSV and the real row numbers would be lost
    const file = (req.files || [])[0];
    if (!file || !file.buffer) return res.status(400).json({ message: "Attach the filled Excel template." });
    if (!/\.xlsx$/i.test(file.originalname || "")) return res.status(400).json({ message: "Please upload an Excel file (.xlsx). If yours is .xls or .csv, open it in Excel and save it as .xlsx." });
    if (file.buffer.length > 2 * 1024 * 1024) return res.status(400).json({ message: "This file is larger than 2 MB. Please use the template." });
    const { rows, error } = await panelImport.readMembers(file.buffer);
    if (error) return res.status(400).json({ message: error });

    const emails = rows.map((r) => r.email).filter(Boolean);
    const [companies, users, panelCount, totalCount, head] = await Promise.all([
      Company.find({ email: { $in: emails } }).select("email").lean(),
      CompanyUser.find({ email: { $in: emails } }).select("email").lean(),
      CompanyUser.countDocuments({ companyId: req.companyId, role: "panel_member" }),
      CompanyUser.countDocuments({ companyId: req.companyId }),
      Company.findById(req.companyId).select("contactName companyName").lean(),
    ]);
    const taken = new Set([...companies, ...users].map((u) => String(u.email).toLowerCase()));
    let free = Math.max(0, Math.min(MAX_PANEL_MEMBERS - panelCount, MAX_LOGINS_TOTAL - totalCount));
    const slotsLeft = free;
    rows.forEach((r) => {
      if (r.email && taken.has(r.email)) r.errors.push("This email already has a login");
      if (r.errors.length) return;
      if (free <= 0) r.errors.push(`Panel member limit reached (${MAX_PANEL_MEMBERS} per company)`);
      else free -= 1;
    });
    const valid = rows.filter((r) => !r.errors.length);
    if (req.query.preview === "1") return res.json({ rows, valid: valid.length, slotsLeft, limit: MAX_PANEL_MEMBERS });
    if (!valid.length) return res.status(400).json({ message: "No row could be registered. Please correct the file and upload it again.", rows });

    const companyName = head?.companyName || "Company";
    const results = await Promise.all(valid.map(async (r) => {
      const password = panelImport.newPassword();
      try {
        await CompanyUser.create({
          companyId: req.companyId, role: "panel_member", name: r.name, email: r.email, mobile: r.mobile, designation: r.designation, branch: r.branch,
          responsibility: r.rounds.length === 1 && r.rounds[0] === "hr" ? "HR" : "Technical", rounds: r.rounds, interviewLimit: r.interviewLimit, expertise: r.expertise, availability: r.availability,
          passwordHash: await bcrypt.hash(password, 10), createdByName: (head && (head.contactName || head.companyName)) || "Head admin",
        });
      } catch (err) {
        logger.warn(`Panel import row ${r.row} failed: ${err.message}`);
        r.errors.push(err.code === 11000 ? "This email already has a login" : "Could not be saved. Please try this row again");
        return null;
      }
      const emailSent = await dispatchTeamCredentials({ name: r.name, email: r.email, mobile: r.mobile, password, branch: r.branch, role: "panel_member", designation: r.designation, companyName }).catch(() => false);
      return { row: r.row, name: r.name, email: r.email, emailSent };
    }));
    const created = results.filter(Boolean);
    res.status(created.length ? 201 : 400).json({
      message: `${created.length} panel member${created.length === 1 ? "" : "s"} registered.`,
      created, failed: rows.filter((r) => r.errors.length),
    });
  } catch (err) {
    logger.error(`Panel import error: ${err.message}`);
    res.status(500).json({ message: "Could not import the panel members." });
  }
});

// PUT /api/company/team/:id - edit details / role / branch / active, optionally reset password
router.put("/:id", async (req, res) => {
  try {
    const user = await CompanyUser.findOne({ _id: req.params.id, companyId: req.companyId });
    if (!user) return res.status(404).json({ message: "Login not found." });

    if (req.body.name !== undefined) {
      const n = String(req.body.name).trim();
      if (!n) return res.status(400).json({ message: "Name cannot be empty." });
      user.name = n;
    }
    if (req.body.mobile !== undefined) user.mobile = String(req.body.mobile).trim();
    if (req.body.designation !== undefined) user.designation = String(req.body.designation).trim();
    if (req.body.role !== undefined) {
      if (!ROLES.includes(req.body.role)) return res.status(400).json({ message: "Invalid role." });
      user.role = req.body.role;
    }
    if (req.body.branch !== undefined) {
      const b = String(req.body.branch).trim();
      if (!b) return res.status(400).json({ message: "Branch cannot be empty." });
      if (user.role !== "panel_member" && user.role !== "hr_member" && b.toLowerCase() !== String(user.branch).toLowerCase()) {
        const count = await CompanyUser.countDocuments({
          companyId: req.companyId,
          _id: { $ne: user._id },
          branch: new RegExp(`^${b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
        });
        if (count >= MAX_LOGINS_PER_BRANCH) return res.status(400).json({ message: `Branch "${b}" already has ${MAX_LOGINS_PER_BRANCH} logins.` });
      }
      user.branch = b;
    }
    if (req.body.responsibility !== undefined) user.responsibility = String(req.body.responsibility).trim().slice(0, 200);
    if (req.body.rounds !== undefined) user.rounds = (Array.isArray(req.body.rounds) ? req.body.rounds : []).filter((r) => ["technical", "hr"].includes(r));
    if (req.body.interviewLimit !== undefined) user.interviewLimit = Math.max(0, Math.min(500, parseInt(req.body.interviewLimit, 10) || 0));
    const wasActive = user.active !== false;
    if (req.body.expertise !== undefined) user.expertise = String(req.body.expertise).trim().slice(0, 200);
    if (req.body.city !== undefined) user.city = String(req.body.city).trim().slice(0, 80);
    if (req.body.availability !== undefined) user.availability = String(req.body.availability).trim().slice(0, 200);
    if (req.body.active !== undefined) user.active = !!req.body.active;
    if (req.body.isBackupAdmin !== undefined) {
      const on = !!req.body.isBackupAdmin;
      if (on && !["branch_admin", "recruiter"].includes(user.role)) return res.status(400).json({ message: "Backup admin must be a Branch Admin or Recruiter login (not a panel member or viewer)." });
      user.isBackupAdmin = on;
    }
    if (user.role !== "branch_admin" && user.role !== "recruiter") user.isBackupAdmin = false;
    if (user.role === "hr_member") user.rounds = ["hr"];

    let passwordChanged = false;
    let newPassword = "";
    if (req.body.password) {
      newPassword = String(req.body.password);
      if (newPassword.length < 8) return res.status(400).json({ message: "Password must be at least 8 characters." });
      user.passwordHash = await bcrypt.hash(newPassword, 10);
      passwordChanged = true;
    }

    await user.save();

    let released = 0;
    if ((user.role === "panel_member" || user.role === "hr_member") && wasActive && user.active === false) {
      try { released = user.role === "hr_member" ? await releaseHrCandidates(req.companyId, user, "Company admin", "login switched off") : await releasePendingInterviews(req.companyId, user, "Company admin", "login switched off"); } catch (e) { logger.warn(`Release interviews failed: ${e.message}`); }
    }

    if (passwordChanged) {
      const head = await Company.findById(req.companyId).select("companyName").lean();
      dispatchPasswordReset({
        name: user.name,
        email: user.email,
        mobile: user.mobile,
        newPassword,
        branch: user.branch,
        companyName: head?.companyName || "Company",
      }).catch((notifErr) => {
        logger.warn(`Failed to dispatch password reset notifications: ${notifErr.message}`);
      });
    }

    res.json({
      user,
      message: passwordChanged
        ? "Password updated. Notification email and SMS dispatched to user."
        : released ? `Login updated. ${released} pending interview${released === 1 ? "" : "s"} taken off ${user.name} - re-allocate them in Panel allocation.` : "Login updated.",
    });
  } catch (err) {
    logger.error(`Update company team login error: ${err.message}`);
    res.status(500).json({ message: "Failed to update the login." });
  }
});

// DELETE /api/company/team/:id - remove a login (access ends immediately)
router.delete("/:id", async (req, res) => {
  try {
    const target = await CompanyUser.findOne({ _id: req.params.id, companyId: req.companyId });
    const result = await CompanyUser.deleteOne({ _id: req.params.id, companyId: req.companyId });
    if (!result.deletedCount) return res.status(404).json({ message: "Login not found." });
    let released = 0;
    if (target && (target.role === "panel_member" || target.role === "hr_member")) {
      try { released = target.role === "hr_member" ? await releaseHrCandidates(req.companyId, target, "Company admin", "login removed") : await releasePendingInterviews(req.companyId, target, "Company admin", "login removed"); } catch (e) { logger.warn(`Release interviews failed: ${e.message}`); }
    }
    res.json({ message: released ? `Login removed. ${released} pending interview${released === 1 ? "" : "s"} need a new interviewer.` : "Login removed." });
  } catch (err) {
    logger.error(`Delete company team login error: ${err.message}`);
    res.status(500).json({ message: "Failed to remove the login." });
  }
});

module.exports = router;
