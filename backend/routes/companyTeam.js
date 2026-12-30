const express = require("express");
const bcrypt = require("bcryptjs");
const Company = require("../models/Company");
const CompanyUser = require("../models/CompanyUser");
const { requireCompanyAuth, requireCompanyHead } = require("../middleware/auth");
const { sendTransactionalEmail, wrapEmailTemplate } = require("../utils/email");
const K = require("../utils/emailKit");
const { sendTransactionalSms } = require("../utils/sms");
const { ACCESS_GROUPS, hasAccessList, accessOf, cleanAccess } = require("../utils/loginAccess");
const logger = require("../utils/logger");
const { headIsViewOnly, effectivePermissions } = require("../utils/companyAccess");
const Notification = require("../models/Notification");
const { releasePendingInterviews } = require("../utils/panelRelease");
const { releaseHrCandidates } = require("../utils/hrAllocation");
const { memberCode } = require("../utils/ids");
const { upload } = require("../middleware/upload");
const panelImport = require("../utils/panelImport");

const router = express.Router();

const MAX_LOGINS_TOTAL = 50;
const ROLES = [
  "hr_manager",
  "branch_admin",
  "training_manager",
  "technical_admin",
  "finance_admin",
  "recruiter",
  "viewer",
  "panel_member",
  "hr_member",
];
const MAX_PANEL_MEMBERS = 10; // panel members are not counted against the per-branch login limit
const ROLE_NAMES = {
  hr_manager: "HR Manager",
  branch_admin: "Branch Admin / MD",
  training_manager: "Training Manager (Specialty Hiring)",
  technical_admin: "Technical Department",
  finance_admin: "Finance / Billing Department",
  recruiter: "Recruiter",
  viewer: "Viewer (Read Only)",
  panel_member: "Interview Panel Member",
  hr_member: "HR Executive",
};
const ROLE_DEPARTMENT = {
  hr_manager: "hr",
  branch_admin: "management",
  training_manager: "training_hiring",
  technical_admin: "technical",
  finance_admin: "finance",
  recruiter: "hiring",
  viewer: "management",
  panel_member: "panel",
  hr_member: "hr",
};
// Shown in the welcome email: what each role can do (same rules as middleware/auth.js and utils/companyAccess.js)
const ROLE_INTRO = {
  hr_manager: ["Post jobs and shortlist candidates.", "Add interview panel members and HR executives.", "Allocate candidates, follow every round, and approve and release offers."],
  branch_admin: ["Post jobs and manage applicants.", "Allocate candidates to interviewers.", "Approve the final selection and offers."],
  training_manager: ["See the candidates and open jobs for each specialty.", "Allocate shortlisted candidates to the interviewers who know that specialty."],
  technical_admin: ["Configure technical integrations, webhooks, API keys, and plug-ins into Talentera."],
  finance_admin: ["View Talentera charges, invoices, payment history, and GST billing details."],
  recruiter: ["Post jobs and shortlist applicants.", "Send assessments and schedule interviews."],
  viewer: ["View jobs, applicants and hiring progress. This login cannot make changes."],
  panel_member: ["See the candidates and job descriptions allocated to you.", "Schedule and conduct interviews.", "Submit scores, feedback and your recommendation."],
  hr_member: ["See the candidates allocated to you for the HR round.", "Schedule the interview and fill in the HR scorecard.", "Prepare the offer and send it after approval."],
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
    `Welcome to ${K.esc(companyTitle)} on Talentera`,
    `${K.hello(name, "Team member")}${K.para(`<strong>${K.esc(companyTitle)}</strong> has added you to its hiring team on Talentera as <strong>${K.esc(roleLabel)}</strong>. Your login is ready.`)}${K.details("Your login details", [
      ["Company", companyTitle], ["Branch", branch], ["Role", roleLabel], ["Designation", designation], ["Login email", email], ["Temporary password", K.mono(password)], ["Login page", COMPANY_LOGIN_URL],
    ])}${ROLE_INTRO[role] ? K.steps("What you can do", ROLE_INTRO[role], { ordered: false }) : ""}${K.steps("Keep your account safe", ["Change this password after your first login.", "Do not share your login details with anyone, including colleagues."], { ordered: false })}`,
    { cta: { label: "Log in to Talentera", url: COMPANY_LOGIN_URL }, preheader: `${companyTitle} has added you as ${roleLabel}` }
  );

  try {
    const mail = await sendTransactionalEmail({
      to: email,
      toName: name,
      subject: `Your Talentera login details - ${companyTitle}`,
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
    "Your password has been changed",
    `${K.hello(name, "Team member")}${K.para(`Your company administrator has set a new password for your <strong>${K.esc(companyTitle)}</strong> login on Talentera. Your earlier password will not work any more.`)}${K.details("Your new login details", [
      ["Company", companyTitle], ["Branch", branch], ["Login email", email], ["New password", K.mono(newPassword)], ["Login page", COMPANY_LOGIN_URL],
    ])}${K.note("If you did not expect this change, please contact your company administrator.", "warn")}${K.steps("Keep your account safe", ["Change this password after you log in.", "Do not share your login details with anyone, including colleagues."], { ordered: false })}`,
    { cta: { label: "Log in to Talentera", url: COMPANY_LOGIN_URL }, preheader: "Your administrator has set a new password" }
  );

  try {
    await sendTransactionalEmail({
      to: email,
      toName: name,
      subject: `Your Talentera password has been changed - ${companyTitle}`,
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
// Who creates whom: the main admin adds the hierarchy, the HR Manager adds the people who do the hiring.
const HEAD_ADDS = ["hr_manager", "training_manager", "technical_admin", "finance_admin"];
const HR_ADDS = ["panel_member", "hr_member", "recruiter"];
router.use(requireCompanyAuth, async (req, res, next) => {
  const isHr = Boolean(req.companyUser && req.companyUser.role === "hr_manager");
  const creating = req.method === "POST" && req.path === "/";
  const role = req.body && req.body.role;
  const wrong = (allowed) => (creating && !allowed.includes(role)) || (role !== undefined && !allowed.includes(role));
  if (!isHr) {
    // A company that was already hiring without an HR Manager keeps adding every kind of login itself.
    if (!req.companyUser && !["GET", "HEAD"].includes(req.method) && (await Promise.resolve(headIsViewOnly(req.companyId)).catch(() => false))) {
      // People the HR Manager added: the main admin sees them and can switch a login off, but the HR Manager changes the rest.
      const id = (req.path.match(/^\/([a-f0-9]{24})$/i) || [])[1];
      if (id && (req.method === "DELETE" || Object.keys(req.body || {}).some((k) => !["active", "access"].includes(k)))) {
        const target = await Promise.resolve(CompanyUser.findOne({ _id: id, companyId: req.companyId })).catch(() => null);
        if (target && HR_ADDS.includes(target.role)) return res.status(403).json({ message: "Your HR Manager manages this login. You can switch it off if needed." });
      }
      if (wrong(HEAD_ADDS) || /^\/panel\//.test(req.path)) return res.status(403).json({ message: "The main admin adds the HR Manager, Training Manager, Technical and Finance logins. Interviewers and recruiters are added by your HR Manager." });
    }
    return requireCompanyHead(req, res, next);
  }
  req.hrTeam = true;
  if (Array.isArray(req.companyUser.accessList) && !req.companyUser.accessList.includes("panels.manage")) return res.status(403).json({ message: "Your login does not have access to this. Ask your company admin if you need it." });
  if (wrong(HR_ADDS)) return res.status(403).json({ message: "You can add interview panel members, HR executives and recruiters. Other logins are created by the main admin." });
  ["customRoleId", "reportsToUserId", "branchScope", "isBackupAdmin"].forEach((k) => { if (req.body) delete req.body[k]; });
  return next();
});
/** Logins this person may see and change. */
const teamScope = (req) => ({ companyId: req.companyId, ...(req.hrTeam ? { role: { $in: HR_ADDS } } : {}) });

const totalMax = (company) => Number(company?.seatLimits?.totalUsers) || MAX_LOGINS_TOTAL;

// GET /api/company/team - all sub-logins + limits
router.get("/", async (req, res) => {
  try {
    const [users, company] = await Promise.all([
      CompanyUser.find({ companyId: req.companyId }).sort({ branch: 1, createdAt: 1 }).lean(),
      Company.findById(req.companyId).select("seatLimits").lean(),
    ]);
    const seen = users.filter((u) => !req.hrTeam || HR_ADDS.includes(u.role));
    const access = await Promise.all(seen.map((u) => (hasAccessList(u.role) ? accessOf(u) : null)));
    res.json({
      users: seen.map(({ passwordHash, inbox, accessList, ...u }, i) => ({ ...u, memberCode: memberCode(u._id), accessInfo: access[i] })),
      accessGroups: ACCESS_GROUPS,
      limits: { total: totalMax(company) },
    });
  } catch (err) {
    logger.error(`List company team error: ${err.message}`);
    res.status(500).json({ message: "Failed to load team logins." });
  }
});

// POST /api/company/team/more-logins { total } - ask Talentera for a higher login limit
router.post("/more-logins", async (req, res) => {
  try {
    if (req.companyUser) return res.status(403).json({ message: "Only the main admin can ask for more logins." });
    const company = await Company.findById(req.companyId).select("companyName email seatLimits").lean();
    if (!company) return res.status(404).json({ message: "Company not found." });
    const total = Number(req.body.total);
    const max = totalMax(company);
    if (!Number.isInteger(total) || total <= max || total > 1000) return res.status(400).json({ message: `Enter a number above your current limit of ${max}.` });
    await Notification.create({ recipientType: "staff", recipientId: "staff", type: "system", title: "More logins requested", message: `${company.companyName || company.email} asks for ${total} logins (now ${max}). Change it under Companies, Fill profile.`, meta: { companyId: String(company._id), total } });
    return res.json({ message: "Your request is with Talentera. We will tell you when the limit is changed." });
  } catch (err) {
    logger.error(`More logins request error: ${err.message}`);
    return res.status(500).json({ message: "Could not send your request." });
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
    const rounds = (Array.isArray(req.body.rounds) ? req.body.rounds : []).filter((r) => ["technical", "hr", "custom"].includes(r));
    const interviewLimit = Math.max(0, Math.min(500, parseInt(req.body.interviewLimit, 10) || 0));
    const expertise = String(req.body.expertise || "").trim().slice(0, 200);
    const city = String(req.body.city || "").trim().slice(0, 80);
    const availability = String(req.body.availability || "").trim().slice(0, 200);

    if (!name) return res.status(400).json({ message: "Enter the person's name." });
    if (!emailRe.test(email)) return res.status(400).json({ message: "Enter a valid email address." });
    if (password.length < 8) return res.status(400).json({ message: "Password must be at least 8 characters." });

    const [companyTaken, userTaken, totalCount] = await Promise.all([
      Company.exists({ email }),
      CompanyUser.exists({ email }),
      CompanyUser.countDocuments({ companyId: req.companyId }),
    ]);
    if (companyTaken || userTaken) return res.status(409).json({ message: "This email already has a login. Use a different email." });
    if (role === "hr_member") {
      const hrCount = await CompanyUser.countDocuments({ companyId: req.companyId, role: "hr_member" });
      if (hrCount >= MAX_PANEL_MEMBERS) return res.status(400).json({ message: `Maximum ${MAX_PANEL_MEMBERS} HR executives reached.` });
    } else if (role === "panel_member") {
      const panelCount = await CompanyUser.countDocuments({ companyId: req.companyId, role: "panel_member" });
      if (panelCount >= MAX_PANEL_MEMBERS) return res.status(400).json({ message: `Maximum ${MAX_PANEL_MEMBERS} panel members reached.` });
    }
    const head = await Company.findById(req.companyId).select("contactName companyName branchName seatLimits").lean();
    const companyName = head?.companyName || "Company";
    const configuredTotal = Number(head?.seatLimits?.totalUsers || 0);
    const effectiveTotalMax = configuredTotal > 0 ? configuredTotal : MAX_LOGINS_TOTAL;
    if (totalCount >= effectiveTotalMax) {
      return res.status(400).json({ message: `Maximum ${effectiveTotalMax} team logins reached.` });
    }

    const department = ROLE_DEPARTMENT[role] || "custom";
    const branchScope =
      req.body.branchScope === "all_branches" || ["hr_manager", "technical_admin", "finance_admin"].includes(role)
        ? "all_branches"
        : "branch";

    const user = await CompanyUser.create({
      companyId: req.companyId,
      name,
      email,
      mobile,
      designation,
      branch: branch || head?.branchName || "Head office", // one account = one branch
      role,
      department,
      branchScope,
      customRoleId: req.body.customRoleId || null,
      reportsToUserId: req.body.reportsToUserId || null,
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
      branch: user.branch || branch,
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

/** The login email was changed: tell the person at the new address, and warn the old one in case it was not expected. */
async function dispatchEmailChanged({ name, oldEmail, newEmail, companyName }) {
  const companyTitle = companyName || "Company";
  const [box, domain] = newEmail.split("@");
  const send = (to, body, preheader) => sendTransactionalEmail({
    to, toName: name, subject: `Your Talentera login email has been changed - ${companyTitle}`,
    html: wrapEmailTemplate("Your login email has been changed", body, { cta: { label: "Log in to Talentera", url: COMPANY_LOGIN_URL }, preheader }),
  }).catch((err) => logger.warn(`[TEAM EMAIL CHANGE] Email failed for ${to}: ${err.message}`));
  await Promise.all([
    send(newEmail, `${K.hello(name, "Team member")}${K.para(`Your company administrator has changed the login email of your <strong>${K.esc(companyTitle)}</strong> account on Talentera. Please use this email address from now on.`)}${K.details("Your login details", [
      ["Company", companyTitle], ["New login email", newEmail], ["Password", "Same as before"], ["Login page", COMPANY_LOGIN_URL],
    ])}${K.note("If you do not have your password, please ask your company administrator to set a new one.", "info")}`, "Use this email address to log in from now on"),
    send(oldEmail, `${K.hello(name, "Team member")}${K.para(`The login email of your <strong>${K.esc(companyTitle)}</strong> account on Talentera has been changed by your company administrator. This address can no longer be used to log in.`)}${K.details("What changed", [
      ["Company", companyTitle], ["Earlier login email", oldEmail], ["New login email", `${box.slice(0, 2)}***@${domain}`],
    ])}${K.note("If you did not expect this change, please contact your company administrator.", "warn")}`, "This address can no longer be used to log in"),
  ]);
}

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
          responsibility: r.rounds.length === 1 && r.rounds[0] === "hr" ? "HR" : "Technical", rounds: r.rounds, interviewLimit: r.interviewLimit, expertise: r.expertise,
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
    const user = await CompanyUser.findOne({ _id: req.params.id, ...teamScope(req) });
    if (!user) return res.status(404).json({ message: "Login not found." });

    if (req.body.name !== undefined) {
      const n = String(req.body.name).trim();
      if (!n) return res.status(400).json({ message: "Name cannot be empty." });
      user.name = n;
    }
    let oldEmail = "";
    if (req.body.email !== undefined) {
      const email = String(req.body.email).trim().toLowerCase();
      if (!emailRe.test(email)) return res.status(400).json({ message: "Enter a valid email address." });
      if (email !== user.email) {
        const [companyTaken, userTaken] = await Promise.all([Company.exists({ email }), CompanyUser.exists({ email, _id: { $ne: user._id } })]);
        if (companyTaken || userTaken) return res.status(409).json({ message: "This email already has a login. Use a different email." });
        oldEmail = user.email;
        user.email = email; // the email is the login ID; the password stays the same
      }
    }
    if (req.body.mobile !== undefined) user.mobile = String(req.body.mobile).trim();
    if (req.body.designation !== undefined) user.designation = String(req.body.designation).trim();
    if (req.body.role !== undefined) {
      if (!ROLES.includes(req.body.role)) return res.status(400).json({ message: "Invalid role." });
      if (user.role !== req.body.role) user.accessList = undefined; // the new role starts with its standard access
      user.role = req.body.role;
    }
    // Edit access: a list of what is allowed, or null for the standard access of the role
    if (req.body.access !== undefined) {
      if (!hasAccessList(user.role)) return res.status(400).json({ message: "This login opens only the candidates allocated to it, so there is no access to change." });
      if (req.body.access === null) user.accessList = undefined;
      else {
        if (!Array.isArray(req.body.access)) return res.status(400).json({ message: "Choose what this login may do." });
        // An HR Manager cannot give more than they have themselves; what the main admin already allowed stays possible.
        const own = req.hrTeam ? new Set([...(await effectivePermissions(req)), ...(await accessOf(user.toObject ? user.toObject() : user)).access]) : null;
        user.accessList = cleanAccess(req.body.access, user.role, own);
      }
    }
    if (req.body.branch !== undefined) {
      const b = String(req.body.branch).trim();
      if (!b) return res.status(400).json({ message: "Branch cannot be empty." });
      user.branch = b;
    }
    if (req.body.responsibility !== undefined) user.responsibility = String(req.body.responsibility).trim().slice(0, 200);
    if (req.body.rounds !== undefined) user.rounds = (Array.isArray(req.body.rounds) ? req.body.rounds : []).filter((r) => ["technical", "hr", "custom"].includes(r));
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

    if (oldEmail) {
      const co = await Company.findById(req.companyId).select("companyName").lean();
      dispatchEmailChanged({ name: user.name, oldEmail, newEmail: user.email, companyName: co?.companyName }).catch((e) => logger.warn(`Email change notice failed: ${e.message}`));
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
        : oldEmail ? `Details updated. ${user.name} now logs in with ${user.email} and the same password. They have been told by email.`
        : released ? `Login updated. ${released} pending interview${released === 1 ? "" : "s"} taken off ${user.name} - re-allocate them in Panel allocation.` : "Login updated.",
    });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: "This email already has a login. Use a different email." });
    logger.error(`Update company team login error: ${err.message}`);
    res.status(500).json({ message: "Failed to update the login." });
  }
});

// DELETE /api/company/team/:id - remove a login (access ends immediately)
router.delete("/:id", async (req, res) => {
  try {
    const target = await CompanyUser.findOne({ _id: req.params.id, ...teamScope(req) });
    const result = await CompanyUser.deleteOne({ _id: req.params.id, ...teamScope(req) });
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
