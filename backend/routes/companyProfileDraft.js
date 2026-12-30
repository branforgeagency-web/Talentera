/**
 * "Talentera fills, the company approves".
 *   staff    GET  /api/staff/company-drafts/:id            profile + draft
 *            PUT  /api/staff/company-drafts/:id/:stage     save the fields of one section
 *            POST /api/staff/company-drafts/:id/upload     upload a document
 *            POST /api/staff/company-drafts/:id/send       email the company for approval { kycChecked }
 *   company  GET  /api/company/profile-review              what is waiting for approval (head admin)
 *            PUT  /api/company/profile-review/:stage       the admin corrects a detail before approving
 *            POST /api/company/profile-review/approve
 *            POST /api/company/profile-review/changes      { note }
 */
const crypto = require("crypto");
const express = require("express");
const Company = require("../models/Company");
const Notification = require("../models/Notification");
const Job = require("../models/Job");
const { requireStaffAuth, requireCompanyAuth } = require("../middleware/auth");
const { upload, handleUpload } = require("../middleware/upload");
const { sendTransactionalEmail, wrapEmailTemplate } = require("../utils/email");
const K = require("../utils/emailKit");
const { appUrl } = require("../utils/appUrl");
const logger = require("../utils/logger");
const D = require("../utils/companyDraft");

const LINK_DAYS = 7;
const wrap = (fn, message) => (req, res) => fn(req, res).catch((err) => {
  logger.error(`Company profile draft: ${err.message}`);
  if (!res.headersSent) res.status(500).json({ message });
});
const notify = (doc) => Promise.resolve(Notification.create(doc)).catch((err) => logger.warn(`Profile draft notice failed: ${err.message}`));

function view(company) {
  const d = company.profileDraft || {};
  const stages = D.mergedStages(company);
  return {
    company: { id: String(company._id), companyName: company.companyName, branchName: company.branchName || "", contactName: company.contactName, email: company.email, plan: company.plan, kycStatus: company.kycStatus, verified: D.isVerified(company), accountStatus: company.accountStatus || "active", loginLimit: Number(company.seatLimits?.totalUsers) || 50 },
    stages,
    kycGaps: D.kycGaps(stages),
    draft: { status: d.status || "none", filledByName: d.filledByName || "", savedAt: d.savedAt || null, sentAt: d.sentAt || null, respondedAt: d.respondedAt || null, note: d.note || "", kycChecked: Boolean(d.kycChecked), kycRecheck: Boolean(d.kycRecheck), editedByCompany: Boolean(d.editedByCompany) },
  };
}
/** The approved profile, without anything an employee is still working on. */
const liveStages = (company) => D.mergedStages({ ...(company.toObject ? company.toObject() : company), profileDraft: null });
const setDraft = (company, patch) => {
  company.profileDraft = { status: "draft", values: {}, ...(company.profileDraft || {}), ...patch };
  if (typeof company.markModified === "function") company.markModified("profileDraft");
};

// ---------------------------------------------------------------- Talentera employee
const staffRouter = express.Router();
staffRouter.use(requireStaffAuth);
const load = async (req, res) => {
  const company = /^[a-f0-9]{24}$/i.test(String(req.params.id)) ? await Company.findById(req.params.id) : null;
  if (!company) res.status(404).json({ message: "Company not found." });
  return company;
};

staffRouter.get("/:id", wrap(async (req, res) => {
  const company = await load(req, res);
  if (company) res.json(view(company));
}, "Could not load the company profile."));

// The number of logins this company may create
staffRouter.put("/:id/login-limit", wrap(async (req, res) => {
  const total = Number(req.body.total);
  if (!Number.isInteger(total) || total < 1 || total > 1000) return res.status(400).json({ message: "Enter a number from 1 to 1000." });
  const company = await load(req, res);
  if (!company) return undefined;
  const plain = company.seatLimits && company.seatLimits.toObject ? company.seatLimits.toObject() : company.seatLimits;
  company.seatLimits = { ...(plain || {}), totalUsers: total };
  await company.save();
  notify({ recipientType: "company", recipientId: String(company._id), type: "system", title: "Login limit changed", message: `Your company can now have up to ${total} logins.`, meta: { actionUrl: "/companies/home?section=settings&tab=team" } });
  return res.json({ ...view(company), message: `Login limit set to ${total}.` });
}, "Could not change the login limit."));

staffRouter.put("/:id/:stage", wrap(async (req, res) => {
  const stage = String(req.params.stage).toLowerCase();
  if (!D.DRAFT_STAGES.includes(stage)) return res.status(400).json({ message: "Invalid section." });
  const company = await load(req, res);
  if (!company) return undefined;
  if (stage === "1a" && D.isVerified(company)) return res.status(400).json({ message: "This company's KYC is already verified, so Account & KYC cannot be changed here." });
  const values = (company.profileDraft && company.profileDraft.values) || {};
  setDraft(company, {
    values: { ...values, [stage]: { ...(values[stage] || {}), ...D.cleanStage(stage, req.body) } },
    status: "draft", // any change after sending needs a fresh approval
    kycChecked: false, kycRecheck: false, editedByCompany: false,
    filledBy: String(req.staffId || ""), filledByName: req.staffName || "Talentera Team", savedAt: new Date(),
  });
  await company.save();
  return res.json(view(company));
}, "Could not save this section. Please try again."));

staffRouter.post("/:id/upload", upload.single("doc"), handleUpload({ resourceType: "auto" }), (req, res) => {
  if (!req.file) return res.status(400).json({ message: "No file uploaded." });
  return res.json({ docUrl: req.file.fileUrl, docName: req.file.originalname });
});

staffRouter.post("/:id/send", wrap(async (req, res) => {
  const company = await load(req, res);
  if (!company) return undefined;
  const v = view(company);
  if (!Object.keys((company.profileDraft && company.profileDraft.values) || {}).length) return res.status(400).json({ message: "Fill in at least one section before sending." });
  const problem = D.formatProblem(v.stages);
  if (problem) return res.status(400).json({ message: problem });
  const kycChecked = req.body.kycChecked === true && !v.company.verified;
  if (kycChecked && v.kycGaps.length) return res.status(400).json({ message: `Add these before marking the KYC as checked: ${v.kycGaps.join(", ")}.` });

  // A company we registered has no password yet: its link first lets the admin set one.
  const needsPassword = !company.passwordHash || ["draft", "invited"].includes(company.accountStatus);
  let url = `${appUrl()}/companies/review`;
  if (needsPassword) {
    const raw = crypto.randomBytes(24).toString("hex");
    company.activationTokenHash = crypto.createHash("sha256").update(raw).digest("hex");
    company.activationExpiresAt = new Date(Date.now() + LINK_DAYS * 86400000);
    company.accountStatus = "invited";
    url = `${appUrl()}/companies/activate?token=${raw}`;
  }
  const by = req.staffName || "Talentera Team";
  setDraft(company, { status: "sent", kycChecked, kycRecheck: false, editedByCompany: false, filledBy: String(req.staffId || ""), filledByName: by, sentAt: new Date(), respondedAt: null, note: "" });
  await company.save();

  const name = [company.companyName || "your company", company.branchName].filter(Boolean).join(" - ");
  const html = wrapEmailTemplate("Please approve your company profile", `${K.hello(company.contactName, "Admin")}${K.para(`<strong>${K.esc(by)}</strong> from Talentera has filled in the profile of <strong>${K.esc(name)}</strong> for you. Nothing is published until you approve it.`)}${K.details("Your profile", [
    ["Company", name], ["Prepared by", `${by}, Talentera`], ["Your login email", company.email], ...(needsPassword ? [["Link valid for", `${LINK_DAYS} days (single use)`]] : []),
  ])}${K.steps("What to do", [
    needsPassword ? "Open the link and set your own password." : "Open the link and log in.",
    "Check the details. Approve them, or tell us what to change.",
    "In your dashboard, open Setup and add an HR Manager. The HR Manager posts jobs and runs the hiring.",
  ], { ordered: true })}${K.note("We will never ask you for your password or OTP.", "info")}`, { cta: { label: "Review and approve", url }, preheader: "Check the details and approve them to start hiring" });
  const mail = await Promise.resolve(sendTransactionalEmail({ to: company.email, toName: company.contactName || name, subject: `Please approve your company profile - ${name}`, html }))
    .catch((err) => { logger.warn(`Profile approval email failed: ${err.message}`); return null; });
  const emailed = Boolean(mail && mail.sent);
  notify({ recipientType: "company", recipientId: String(company._id), title: "Your company profile is waiting for approval", message: `${by} from Talentera filled in your company profile. Check it and approve it.`, type: "kyc_submitted", meta: { actionUrl: "/companies/review" } });
  return res.json({ ...view(company), emailed, ...(emailed ? {} : { reviewUrl: url }), message: emailed ? `Sent to ${company.email} for approval.` : "Saved, but the email could not be sent. Copy the link below and share it with the company." });
}, "Could not send the profile for approval."));

// ---------------------------------------------------------------- Company (head admin only)
const companyRouter = express.Router();
companyRouter.use(requireCompanyAuth, (req, res, next) => (req.companyUser ? res.status(403).json({ message: "Only the head admin can approve the company profile." }) : next()));

companyRouter.get("/", wrap(async (req, res) => {
  const company = await Company.findById(req.companyId);
  if (!company) return res.status(404).json({ message: "Company not found." });
  const v = view(company);
  // An unfinished draft is the employee's working copy, not something to show the company yet.
  const onFile = v.company.verified || v.company.kycStatus === "under_review";
  if (onFile && !["sent", "changes_requested"].includes(v.draft.status)) return res.json({ ...v, stages: liveStages(company), draft: { ...v.draft, status: "approved" } });
  return res.json(["sent", "approved", "changes_requested"].includes(v.draft.status) ? v : { company: v.company, draft: { status: "none" }, stages: {} });
}, "Could not load your profile."));

const waiting = async (req, res) => {
  const company = await Company.findById(req.companyId);
  if (!company || !company.profileDraft || company.profileDraft.status !== "sent") {
    res.status(409).json({ message: "There is no profile waiting for your approval. It may have been updated: please refresh the page." });
    return null;
  }
  return company;
};
const tellStaff = (company, title, message, type) => notify({ recipientType: "staff", recipientId: "staff", title, message, type, meta: { companyId: String(company._id), staffId: company.profileDraft.filledBy || "" } });

companyRouter.put("/:stage", wrap(async (req, res) => {
  const stage = String(req.params.stage).toLowerCase();
  if (!D.DRAFT_STAGES.includes(stage)) return res.status(400).json({ message: "Invalid section." });
  const company = await waiting(req, res);
  if (!company) return undefined;
  if (stage === "1a" && D.isVerified(company)) return res.status(400).json({ message: "Your KYC is already verified, so Account & KYC cannot be changed here. Use Ask for changes instead." });
  const before = D.mergedStages(company)[stage];
  const clean = D.cleanStage(stage, req.body);
  const changed = Object.keys(clean).filter((k) => JSON.stringify(clean[k] ?? "") !== JSON.stringify(before[k] ?? ""));
  if (!changed.length) return res.json(view(company));
  const values = company.profileDraft.values || {};
  // An employee checked the KYC documents before sending. A changed KYC detail has to be checked again.
  const recheck = Boolean(company.profileDraft.kycChecked) && stage === "1a" && changed.some((k) => D.KYC_FIELDS.includes(k));
  setDraft(company, { values: { ...values, [stage]: { ...(values[stage] || {}), ...clean } }, editedByCompany: true, ...(recheck ? { kycChecked: false, kycRecheck: true } : {}) });
  await company.save();
  return res.json(view(company));
}, "Could not save this change. Please try again."));

companyRouter.post("/approve", wrap(async (req, res) => {
  const company = await waiting(req, res);
  if (!company) return undefined;
  // Approve exactly what was on screen: a newer version sent meanwhile must be looked at again.
  if (req.body.sentAt && new Date(req.body.sentAt).getTime() !== new Date(company.profileDraft.sentAt).getTime()) return res.status(409).json({ message: "Talentera has sent a newer version. Please refresh and check it again." });
  const stages = D.mergedStages(company);
  const problem = D.formatProblem(stages);
  if (problem) return res.status(400).json({ message: problem });
  const gaps = D.isVerified(company) ? [] : D.kycGaps(stages);
  if (gaps.length) return res.status(400).json({ message: `Please fill these in before you approve: ${gaps.join(", ")}.` });
  const edited = Boolean(company.profileDraft.editedByCompany);
  const kyc = D.applyDraft(company);
  setDraft(company, { status: "approved", respondedAt: new Date(), values: {} });
  await company.save();
  if (kyc === "verified") await Job.updateMany({ companyId: company._id, approvalStatus: "pending" }, { approvalStatus: "approved", approvedAt: new Date(), approvedBy: company.kycApprovedBy || "Talentera Team" });
  tellStaff(company, "Company approved its profile", `${company.companyName || company.email} approved the profile${edited ? " after changing some details" : ""}.${kyc === "under_review" ? " Its KYC is waiting for your check." : kyc === "pending" ? " Some KYC details are still missing: open Fill profile, add them and send it again." : ""}`, kyc === "under_review" ? "kyc_submitted" : "kyc_approved");
  return res.json({
    ...view(company), kyc,
    message: kyc === "verified" ? "Profile approved. Next, open Setup and add your HR Manager." : kyc === "under_review" ? "Profile approved. Talentera is checking your KYC documents; jobs can be posted once that is done." : "Profile approved. Some KYC details are still missing. Our team will add them and email you.",
  });
}, "Could not approve the profile. Please try again."));

companyRouter.post("/changes", wrap(async (req, res) => {
  const note = String(req.body.note || "").trim().slice(0, 1500);
  if (note.length < 5) return res.status(400).json({ message: "Please tell us what to change." });
  // Before approval the company sends the profile back; afterwards it can still ask for a change.
  let company = await Company.findById(req.companyId);
  const onFile = company && (D.isVerified(company) || company.kycStatus === "under_review") && (company.profileDraft || {}).status !== "sent";
  if (!onFile) company = await waiting(req, res);
  if (!company) return undefined;
  setDraft(company, { status: "changes_requested", respondedAt: new Date(), note, kycChecked: false });
  await company.save();
  tellStaff(company, "Company asked for changes", `${company.companyName || company.email}: ${note.slice(0, 300)}`, "kyc_revision");
  return res.json({ ...view(company), message: "Thank you. We have told the Talentera team, and they will send you a corrected profile." });
}, "Could not send your request. Please try again."));

module.exports = { staffRouter, companyRouter };
