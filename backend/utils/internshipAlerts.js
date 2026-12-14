/**
 * Internship notifications.
 *
 * Companies mark a job "Internship" (job field `jobtype`) and may give a duration (`internshipduration`, months) and stipend (`compensation`).
 * Candidates opt in (Candidate.internshipOptIn). When an approved internship goes live, every opted-in candidate who can see it
 * (hiring level fits) gets a bell notification and an email. Opting in later also sends the internships that are already open.
 * Each (job, candidate) pair is notified once (Notification meta.key).
 */
const Candidate = require("../models/Candidate");
const Job = require("../models/Job");
const Notification = require("../models/Notification");
const logger = require("./logger");
const { sendTransactionalEmail, wrapEmailTemplate } = require("./email");
const { appUrl } = require("./appUrl");

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isInternship = (fields) => /intern/i.test(String(fields?.jobtype || ""));

function describeInternship(fields = {}, company = {}, jobId = "") {
  const f = fields || {};
  return {
    jobId: String(jobId || ""),
    title: f.roletitle || "Internship",
    companyName: company.companyName || company.stage1a?.legalname || "a Talentera hiring partner",
    companyEmail: String(company.email || company.stage1a?.email || "").trim(),
    location: f.location || "", workMode: f.workmode || "", stipend: f.compensation || "",
    duration: f.internshipduration ? `${f.internshipduration} month${Number(f.internshipduration) === 1 ? "" : "s"}` : "",
    specialty: Array.isArray(f.specialties) ? f.specialties.join(", ") : String(f.specialties || ""),
    openings: f.openings || "", level: String(f.level || ""),
  };
}

// Internships suit freshers; experienced candidates only see them when the company chose "Open to both".
function levelOk(candidate, job) {
  const experienced = candidate.candidateType === "experienced" || (!candidate.candidateType && /exp/i.test(String(candidate.stage1?.experience || "")));
  const lvl = job.level.toLowerCase();
  if (experienced) return lvl.includes("both");
  return !lvl.includes("experienced only");
}
function candidateMatches(candidate, job) { return Boolean(candidate.internshipOptIn) && levelOk(candidate, job); }

async function notifyOne(candidate, job) {
  const key = `intern:${job.jobId}:${candidate._id}`;
  try {
    if (await Notification.exists({ recipientType: "candidate", recipientId: String(candidate._id), "meta.key": key })) return false;
    await Notification.create({
      recipientType: "candidate", recipientId: String(candidate._id), type: "reminder",
      title: `Internship opening: ${job.title}`,
      message: `${job.companyName} is offering an internship${job.duration ? ` (${job.duration})` : ""}${job.stipend ? ` - ${job.stipend}` : ""}${job.location ? ` - ${job.location}` : ""}. Open Browse Jobs to apply.`,
      meta: { key, source: "admin", senderName: "Talentera Internships", actionLabel: "View internship" },
    });
  } catch (e) { logger.warn(`[INTERN] bell failed: ${e.message}`); return false; }
  if (candidate.email) {
    const rows = [["Company", job.companyName], ["Contact Email", job.companyEmail], ["Location", [job.location, job.workMode].filter(Boolean).join(" · ")], ["Duration", job.duration], ["Stipend", job.stipend], ["Field", job.specialty], ["Openings", job.openings]]
      .filter(([, v]) => v)
      .map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#64748B;font-size:13px;">${k}</td><td style="padding:6px 0;color:#0F172A;font-size:13px;font-weight:600;">${esc(v)}</td></tr>`).join("");
    const body = `<p style="color:#334155;font-size:14px;">Hi ${esc(candidate.stage1?.fullName || "there")},</p>
<p style="color:#334155;font-size:14px;line-height:1.6;">A new internship opportunity is now open on Talentera.</p>
<div style="border:1px solid #E2E8F0;border-radius:10px;padding:14px 16px;margin:14px 0;"><div style="font-size:16px;font-weight:800;color:#0A1F3D;margin-bottom:6px;">${esc(job.title)}</div><table style="border-collapse:collapse;">${rows}</table></div>
<p style="color:#94A3B8;font-size:11px;">You are receiving this because you chose to get internship alerts. You can turn this off in Settings.</p>`;
    sendTransactionalEmail({
      to: candidate.email,
      toName: candidate.stage1?.fullName,
      subject: `Internship: ${job.title} - ${job.companyName}`,
      html: wrapEmailTemplate("Internship opportunity for you", body, {
        cta: { label: "View & Apply", url: `${appUrl()}/jobs` },
        preheader: `${job.companyName} internship`,
        footerNote: job.companyEmail ? `Posted by ${esc(job.companyName)}. Replies go directly to ${esc(job.companyEmail)}.` : undefined,
      }),
      fromName: job.companyName ? `${job.companyName} via Talentera` : undefined,
      replyTo: job.companyEmail || undefined,
      replyToName: job.companyName || undefined,
    })
      .catch((e) => logger.warn(`[INTERN] email failed for ${candidate.email}: ${e.message}`));
  }
  return true;
}

const CAND_SELECT = "email candidateType stage1.fullName stage1.experience internshipOptIn";

async function announceInternship(info) {
  try {
    const cands = await Candidate.find({ internshipOptIn: true }).select(CAND_SELECT).lean();
    let n = 0;
    for (const c of cands.filter((c) => candidateMatches(c, info))) { if (await notifyOne(c, info)) n += 1; }
    logger.info(`[INTERN] ${info.jobId} ${info.title}: ${n} candidates notified`);
    return n;
  } catch (e) { logger.error(`[INTERN] announce failed: ${e.message}`); return 0; }
}

async function notifyCandidateOfOpenInternships(candidateId) {
  try {
    const cand = await Candidate.findById(candidateId).select(CAND_SELECT).lean();
    if (!cand || !cand.internshipOptIn) return 0;
    const jobs = await Job.find({ published: true, approvalStatus: "approved", isDraft: { $ne: true }, "fields.jobtype": /intern/i }).populate("companyId", "companyName email stage1a").lean();
    let n = 0;
    for (const j of jobs) {
      const info = describeInternship(j.fields, j.companyId || {}, j.jobId);
      if (candidateMatches(cand, info) && (await notifyOne(cand, info))) n += 1;
    }
    return n;
  } catch (e) { logger.warn(`[INTERN] backfill failed: ${e.message}`); return 0; }
}

module.exports = { isInternship, describeInternship, candidateMatches, announceInternship, notifyCandidateOfOpenInternships };
