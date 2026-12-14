/**
 * International opportunity notifications.
 *
 * Candidates opt in (Candidate.internationalOptIn) and may pick countries (internationalCountries; empty = any).
 * Companies mark a job "International" (job field `intl`) with a country, visa support and the rest of the JD.
 * When such a job goes live (published + approved), every opted-in candidate who is eligible for it gets:
 *   - a bell notification inside Talentera, and
 *   - an email with the company, country, openings and visa details.
 * When a candidate opts in (or changes countries) they are also sent the international jobs that are already open.
 * Each (job, candidate) pair is notified once (Notification meta.key), so re-approvals / re-saves never duplicate.
 */
const Candidate = require("../models/Candidate");
const Job = require("../models/Job");
const Notification = require("../models/Notification");
const logger = require("./logger");
const { sendTransactionalEmail, wrapEmailTemplate } = require("./email");
const { appUrl } = require("./appUrl");

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s || "").trim().toLowerCase();

function describeIntl(fields = {}, company = {}, jobId = "") {
  const f = fields || {};
  const has = (v) => v !== undefined && v !== null && v !== "";
  return {
    jobId: String(jobId || ""),
    title: f.roletitle || "International role",
    companyName: company.companyName || company.stage1a?.legalname || "a Talentera hiring partner",
    companyEmail: String(company.email || company.stage1a?.email || "").trim(),
    country: String(f.country || "").trim(),
    location: f.location || "",
    workMode: f.workmode || "",
    visa: f.visa || "",
    compensation: f.compensation || "",
    openings: f.openings || "",
    experience: has(f.expmin) && has(f.expmax) ? `${f.expmin}–${f.expmax} yrs` : "",
    level: String(f.level || ""),
    expMinNum: has(f.expmin) ? Number(f.expmin) : 0,
  };
}

// Same hiring-level rule used for normal job alerts / Browse Jobs.
function levelOk(candidate, job) {
  const experienced = candidate.candidateType === "experienced" || (!candidate.candidateType && /exp/i.test(String(candidate.stage1?.experience || "")));
  const lvl = job.level.toLowerCase();
  if (experienced) return lvl.includes("experienced only") || lvl.includes("both") || (!lvl && job.expMinNum > 0);
  if (lvl.includes("experienced only")) return false;
  if (lvl.includes("fresher") || lvl.includes("both")) return true;
  return !(job.expMinNum > 0);
}

/** Preference + eligibility: opted in, country is one they picked (or they picked none), and hiring level fits. */
function candidateMatches(candidate, job) {
  if (!candidate.internationalOptIn) return false;
  const picked = (candidate.internationalCountries || []).map(norm).filter(Boolean);
  if (picked.length && !picked.includes(norm(job.country))) return false;
  return levelOk(candidate, job);
}

async function notifyOne(candidate, job) {
  const key = `intl:${job.jobId}:${candidate._id}`;
  try {
    if (await Notification.exists({ recipientType: "candidate", recipientId: String(candidate._id), "meta.key": key })) return false;
    const where = [job.country, job.location].filter(Boolean).join(" · ");
    await Notification.create({
      recipientType: "candidate", recipientId: String(candidate._id), type: "reminder",
      title: `International opening: ${job.title}${job.country ? ` in ${job.country}` : ""}`,
      message: `${job.companyName} is hiring${job.openings ? ` (${job.openings} opening${Number(job.openings) === 1 ? "" : "s"})` : ""}${where ? ` - ${where}` : ""}${job.visa ? `. Visa: ${job.visa}` : ""}. Open Browse Jobs to apply.`,
      meta: { key, source: "admin", senderName: "Talentera International", actionLabel: "View job" },
    });
  } catch (e) { logger.warn(`[INTL] bell failed: ${e.message}`); return false; }
  if (candidate.email) {
    const rows = [["Company", job.companyName], ["Contact Email", job.companyEmail], ["Country", job.country], ["City / location", job.location], ["Work mode", job.workMode], ["Visa / relocation", job.visa], ["Compensation", job.compensation], ["Openings", job.openings], ["Experience", job.experience]]
      .filter(([, v]) => v)
      .map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#64748B;font-size:13px;">${k}</td><td style="padding:6px 0;color:#0F172A;font-size:13px;font-weight:600;">${esc(v)}</td></tr>`).join("");
    const body = `<p style="color:#334155;font-size:14px;">Hi ${esc(candidate.stage1?.fullName || "there")},</p>
<p style="color:#334155;font-size:14px;line-height:1.6;">An international opportunity matching your preferences is now open on Talentera.</p>
<div style="border:1px solid #E2E8F0;border-radius:10px;padding:14px 16px;margin:14px 0;"><div style="font-size:16px;font-weight:800;color:#0A1F3D;margin-bottom:6px;">${esc(job.title)}</div><table style="border-collapse:collapse;">${rows}</table></div>
<p style="color:#94A3B8;font-size:11px;">You are receiving this because you chose to get international opportunities. You can turn this off in Settings.</p>`;
    sendTransactionalEmail({
      to: candidate.email,
      toName: candidate.stage1?.fullName,
      subject: `International opening: ${job.title}${job.country ? ` in ${job.country}` : ""} - ${job.companyName}`,
      html: wrapEmailTemplate("International opportunity for you", body, {
        cta: { label: "View & Apply", url: `${appUrl()}/jobs` },
        preheader: `${job.companyName} - ${job.country}`,
        footerNote: job.companyEmail ? `Posted by ${esc(job.companyName)}. Replies go directly to ${esc(job.companyEmail)}.` : undefined,
      }),
      fromName: job.companyName ? `${job.companyName} via Talentera` : undefined,
      replyTo: job.companyEmail || undefined,
      replyToName: job.companyName || undefined,
    })
      .catch((e) => logger.warn(`[INTL] email failed for ${candidate.email}: ${e.message}`));
  }
  return true;
}

const CAND_SELECT = "email candidateType stage1.fullName stage1.experience internationalOptIn internationalCountries";

/** A job just went live: notify every matching opted-in candidate. Safe to call repeatedly. */
async function announceInternationalJob(info) {
  try {
    const cands = await Candidate.find({ internationalOptIn: true }).select(CAND_SELECT).lean();
    let n = 0;
    for (const c of cands.filter((c) => candidateMatches(c, info))) { if (await notifyOne(c, info)) n += 1; }
    logger.info(`[INTL] ${info.jobId} ${info.title} (${info.country}): ${n} candidates notified`);
    return n;
  } catch (e) { logger.error(`[INTL] announce failed: ${e.message}`); return 0; }
}

/** Candidate opted in / changed countries: send them the international jobs that are already open. */
async function notifyCandidateOfOpenJobs(candidateId) {
  try {
    const cand = await Candidate.findById(candidateId).select(CAND_SELECT).lean();
    if (!cand || !cand.internationalOptIn) return 0;
    const jobs = await Job.find({ published: true, approvalStatus: "approved", isDraft: { $ne: true }, "fields.intl": /^international/i }).populate("companyId", "companyName email stage1a").lean();
    let n = 0;
    for (const j of jobs) {
      const info = describeIntl(j.fields, j.companyId || {}, j.jobId);
      if (candidateMatches(cand, info) && (await notifyOne(cand, info))) n += 1;
    }
    return n;
  } catch (e) { logger.warn(`[INTL] backfill failed: ${e.message}`); return 0; }
}

module.exports = { describeIntl, candidateMatches, announceInternationalJob, notifyCandidateOfOpenJobs };
