/**
 * "New job on Talentera" email alerts.
 *
 * When a job becomes visible in the candidate dashboard's Browse Jobs (published AND approved),
 * every candidate who has job alerts on gets one email. Each job is announced exactly once:
 * the announce* functions atomically "claim" the job (candidateAlertSentAt) before sending, so
 * calling them from several places (company publish, staff approval, KYC approval) is safe.
 *
 * Sending happens in the background - callers never wait on it and it never throws.
 */
const Candidate = require("../models/Candidate");
const Company = require("../models/Company");
const Job = require("../models/Job");
const logger = require("./logger");
const intl = require("./internationalAlerts");
const intern = require("./internshipAlerts");
const jobFit = require("./jobFit");
const { sendTransactionalEmail, wrapEmailTemplate, isBrevoConfigured } = require("./email");
const K = require("./emailKit");

const APP_URL = require("./appUrl").appUrl();
const BATCH_SIZE = 10;
const BATCH_DELAY_MS = 400;

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function describeJob(fields = {}, company = {}) {
  const f = fields || {};
  const companyName = company.companyName || company.stage1a?.legalname || "a Talentera hiring partner";
  const companyEmail = String(company.email || company.stage1a?.email || "").trim();
  const compMin = f.compmin, compMax = f.compmax;
  const salary = compMin && compMax ? `₹${compMin} – ₹${compMax} LPA` : compMin ? `From ₹${compMin} LPA` : "";
  const hasExp = (v) => v !== undefined && v !== null && v !== "";
  const experience = hasExp(f.expmin) && hasExp(f.expmax) ? `${f.expmin}–${f.expmax} yrs` : "";
  return {
    title: f.roletitle || "New role",
    companyName,
    companyEmail,
    location: f.location || "",
    workMode: f.workmode || "",
    specialty: f.specialty || "",
    salary,
    experience,
    openings: f.openings || "",
    urgency: f.urgency || "",
    // used only to decide who gets the email (see candidateCanSeeJob), not shown in it
    level: String(f.level || ""),
    department: f.department || f.project || "",
    expMinNum: hasExp(f.expmin) ? Number(f.expmin) : 0,
  };
}

/**
 * Same hiring-level rule Browse Jobs applies (routes/candidate.js GET /jobs and
 * BrowseJobsSection.jsx), so we never email someone about a job that won't be in their list:
 *  - Experienced candidates only see "Experienced only" roles (or level-less roles asking for 1+ yrs).
 *  - Freshers don't see "Experienced only" roles, nor level-less roles asking for 1+ yrs,
 *    nor roles outside their own domain (a Medical Billing fresher gets no coding jobs).
 */
function candidateCanSeeJob(candidate, job) {
  const experienced =
    candidate.candidateType === "experienced" ||
    (!candidate.candidateType && /exp/i.test(String(candidate.stage1?.experience || "")));
  const lvl = String(job.level || "").toLowerCase();
  if (experienced) {
    return lvl.includes("experienced only") || (!lvl && job.expMinNum > 0);
  }
  if (!jobFit.roleFits(candidate, { roletitle: job.title, department: job.department, specialty: job.specialty })) return false;
  if (lvl.includes("experienced only")) return false;
  if (lvl.includes("fresher") || lvl.includes("both")) return true;
  return !(job.expMinNum > 0);
}

function buildEmail(job, candidate) {
  const preferred = Array.isArray(candidate.stage1?.preferredCities) ? candidate.stage1.preferredCities : [];
  const cityMatch = job.location && preferred.some((c) => String(job.location).toLowerCase().includes(String(c).toLowerCase()));

  const rows = [
    ["Company", job.companyName],
    ["Contact Email", job.companyEmail],
    ["Location", [job.location, job.workMode].filter(Boolean).join(" · ")],
    ["Specialty", job.specialty],
    ["Salary", job.salary],
    ["Experience", job.experience],
    ["Openings", job.openings],
    ["Hiring urgency", job.urgency],
  ];

  const body = `${K.hello(candidate.stage1?.fullName)}${K.para(`<strong>${esc(job.companyName)}</strong> has posted a new job that matches your profile on Talentera.`)}${cityMatch ? K.note("This job is in one of your preferred cities.", "good") : ""}${K.details(job.title, rows)}${K.steps("How to apply", ["Open <strong>Browse Jobs</strong> and read the full job description.", "Check that your profile and certifications are up to date.", "Apply early. Verified profiles are easier for employers to shortlist."])}${K.para('<span style="font-size:12.5px;color:#64748B;">You are receiving this because job alerts are on for your Talentera account.</span>')}`;

  const footerNote = job.companyEmail
    ? `Posted by ${esc(job.companyName)}. Replies go directly to ${esc(job.companyEmail)}.`
    : undefined;
  return {
    subject: `New job on Talentera: ${job.title} at ${job.companyName}${job.location ? ` — ${job.location}` : ""}`,
    html: wrapEmailTemplate("A new job that matches your profile", body, { footerNote, cta: { label: "View and apply", url: `${APP_URL}/jobs` }, preheader: [job.title, job.companyName, job.location, job.salary].filter(Boolean).join(" - ") }),
  };
}

async function sendToCandidates(jobInfo, label) {
  try {
    if (!isBrevoConfigured()) {
      logger.info(`[JOB ALERT SKIPPED - Brevo not configured] ${label}`);
      return;
    }
    let candidates = await Candidate.find({ jobAlertEmails: { $ne: false }, email: { $exists: true, $ne: "" } })
      .select("email candidateType stage1.fullName stage1.preferredCities stage1.experience stage2.domain")
      .lean();
    const allCount = candidates.length;
    candidates = candidates.filter((c) => candidateCanSeeJob(c, jobInfo));
    logger.info(`Job alert "${label}": ${candidates.length} of ${allCount} candidates can see this job (hiring level: ${jobInfo.level || "not set"})`);

    let sent = 0;
    let failed = 0;
    for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
      const batch = candidates.slice(i, i + BATCH_SIZE);
      const results = await Promise.all(
        batch.map((c) => {
          const { subject, html } = buildEmail(jobInfo, c);
          return sendTransactionalEmail({
            to: c.email,
            toName: c.stage1?.fullName,
            subject,
            html,
            fromName: jobInfo.companyName ? `${jobInfo.companyName} via Talentera` : undefined,
            replyTo: jobInfo.companyEmail || undefined,
            replyToName: jobInfo.companyName || undefined,
          });
        })
      );
      results.forEach((r) => (r.sent ? sent++ : failed++));
      if (i + BATCH_SIZE < candidates.length) await new Promise((r) => setTimeout(r, BATCH_DELAY_MS));
    }
    logger.info(`Job alert "${label}": ${sent} sent, ${failed} failed, ${candidates.length} candidates`);
  } catch (err) {
    logger.error(`Job alert failed (${label}): ${err.message}`);
  }
}

/** A job from the Job collection (posted after onboarding). Accepts a doc or an _id. */
async function announcePostedJob(jobOrId) {
  try {
    const id = jobOrId?._id || jobOrId;
    const claimed = await Job.findOneAndUpdate(
      { _id: id, published: true, approvalStatus: "approved", candidateAlertSentAt: null },
      { $set: { candidateAlertSentAt: new Date() } },
      { new: true }
    ).lean();
    if (!claimed) return false;
    const company = await Company.findById(claimed.companyId).select("companyName email stage1a").lean();
    const info = describeJob(claimed.fields, company || {});
    if (/^international/i.test(String(claimed.fields?.intl || ""))) {
      setImmediate(() => intl.announceInternationalJob(intl.describeIntl(claimed.fields, company || {}, claimed.jobId)));
      return true;
    }
    if (intern.isInternship(claimed.fields)) {
      setImmediate(() => intern.announceInternship(intern.describeInternship(claimed.fields, company || {}, claimed.jobId)));
      return true;
    }
    setImmediate(() => sendToCandidates(info, `${claimed.jobId} ${info.title}`));
    return true;
  } catch (err) {
    logger.error(`announcePostedJob error: ${err.message}`);
    return false;
  }
}

/** The onboarding "first JD" that lives on the Company document. Accepts a doc or an _id. */
async function announceOnboardingJd(companyOrId) {
  try {
    const id = companyOrId?._id || companyOrId;
    const claimed = await Company.findOneAndUpdate(
      { _id: id, jdPublished: true, jdApprovalStatus: "approved", jdCandidateAlertSentAt: null },
      { $set: { jdCandidateAlertSentAt: new Date() } },
      { new: true }
    )
      .select("companyName email stage1a stage9 jobId")
      .lean();
    if (!claimed) return false;
    const info = describeJob(claimed.stage9, claimed);
    if (/^international/i.test(String(claimed.stage9?.intl || ""))) {
      setImmediate(() => intl.announceInternationalJob(intl.describeIntl(claimed.stage9, claimed, claimed.jobId)));
      return true;
    }
    if (intern.isInternship(claimed.stage9)) {
      setImmediate(() => intern.announceInternship(intern.describeInternship(claimed.stage9, claimed, claimed.jobId)));
      return true;
    }
    setImmediate(() => sendToCandidates(info, `${claimed.jobId} ${info.title}`));
    return true;
  } catch (err) {
    logger.error(`announceOnboardingJd error: ${err.message}`);
    return false;
  }
}

module.exports = { announcePostedJob, announceOnboardingJd, describeJob, buildEmail, candidateCanSeeJob };
