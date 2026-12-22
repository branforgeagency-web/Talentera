// Hiring reminders and expiry, run on a timer (server.js, only when RUN_SCHEDULERS is not "false").
//
//  - Interviews (technical, HR, extra round): the candidate and the interviewers are reminded the day before and an hour before.
//  - Assessments: the candidate is reminded 2 days before the deadline.
//  - Offers: the candidate is reminded 3 days and 1 day before the offer expires; an offer nobody answered is closed
//    on its expiry date and HR / the admins are told straight away, with the next-best candidates for the opening.
//  - Candidates waiting too long in one stage: the admins get one nudge per stage (default 7 days).
//
// Safe to run on more than one instance: every message is claimed with an atomic "flag not set yet" update first,
// so only the instance that wins the claim sends it. Rescheduling an interview changes the flag name, so the new time is reminded again.
const Application = require("../models/Application");
const Company = require("../models/Company");
const H = require("./hiringFlow");
const logger = require("./logger");
const { pushInbox } = require("./companyAccess");
const { offerExpired } = require("./offerLetter");
const { notifyHiringTeam } = require("./hiringNotify");
const { findRunnerUps, summary: runnerSummary } = require("./runnerUps");

const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const STUCK_DAYS = () => Math.max(2, Number(process.env.HIRING_STUCK_DAYS) || 7);
const ACTIVE = ["exam", "technical", "hr", "custom", "approval", "offered"];

const toMs = (v) => { const t = v ? new Date(v).getTime() : NaN; return Number.isFinite(t) ? t : null; };
const idOf = (v) => String(v && v._id ? v._id : v || "");
const cname = (c) => (c && c.stage1 && c.stage1.fullName) || (c && c.email ? String(c.email).split("@")[0] : "") || "Candidate";

/** Claim a reminder once. Resolves true only for the caller that set the flag. */
async function claim(app, key) {
  const path = `hiring.reminders.${key}`;
  try {
    const r = await Application.updateOne({ _id: app._id, [path]: { $exists: false } }, { $set: { [path]: new Date().toISOString() } });
    return (r.modifiedCount != null ? r.modifiedCount : r.nModified) === 1;
  } catch (err) { logger.warn(`Reminder claim failed (${key}): ${err.message}`); return false; }
}

/** The interview that is coming up for this candidate, if any: {kind, label, at (ms), mode, link, memberIds}. */
function upcomingInterview(h) {
  const stage = h.stage;
  let r = null, label = "";
  if (stage === "technical" && h.technical) { r = h.technical; label = "Technical interview"; }
  else if (stage === "hr" && h.hr && h.hr.interview) { r = { ...h.hr, ...h.hr.interview }; label = "HR interview"; }
  else if (stage === "custom" && h.custom && h.custom.interview) { r = { ...h.custom, ...h.custom.interview }; label = h.custom.name || "Interview round"; }
  if (!r) return null;
  if (r.status && ["completed", "done", "rejected"].includes(r.status)) return null;
  const at = toMs(r.scheduledAt);
  if (at == null) return null;
  const ids = Array.isArray(r.assignedMemberIds) && r.assignedMemberIds.length ? r.assignedMemberIds : [r.assignedMemberId];
  return { stage, label, at, mode: r.modeLabel || r.mode || "", link: r.meetingLink || "", location: r.location || r.office || "", memberIds: ids.map(String).filter(Boolean), hrId: r.hrId ? String(r.hrId) : "" };
}

const fmt = (ms) => { try { return H.formatIst(new Date(ms)); } catch (_) { return new Date(ms).toISOString(); } };

async function remindInterview(app, h, now, ctx, out) {
  const iv = upcomingInterview(h);
  if (!iv) return;
  const left = iv.at - now;
  if (left <= 0 || left > DAY) return;
  const bucket = left <= HOUR ? "1h" : "24h";
  // a later reschedule gives a new time stamp, so it is reminded again
  const key = `iv_${iv.stage}_${iv.at}_${bucket}`;
  if (bucket === "1h") await claim(app, `iv_${iv.stage}_${iv.at}_24h`); // the day-before note is pointless once the hour-before one is due
  if (!(await claim(app, key))) return;
  const when = fmt(iv.at);
  const how = [iv.mode, iv.link ? `Link: ${iv.link}` : "", iv.location ? `Location: ${iv.location}` : ""].filter(Boolean).join(" - ");
  const lead = bucket === "1h" ? "starts in about an hour" : "is tomorrow";
  const c = app.candidateId || {};
  const company = ctx.companyName;
  await H.notifyCandidate(app, {
    title: `${iv.label} ${lead}`, type: "reminder", companyName: company, email: c.email, name: cname(c),
    message: `Your ${iv.label.toLowerCase()} with ${company || "the company"} ${lead}: ${when}.${how ? ` ${how}.` : ""} Please be ready 10 minutes early.`,
  });
  await pushInbox([...iv.memberIds, ...(iv.hrId ? [iv.hrId] : [])], { title: `${iv.label} ${lead}`, message: `${cname(c)} - ${when}.${how ? ` ${how}.` : ""}` });
  out.interview++;
}

async function remindAssessment(app, h, now, ctx, out) {
  const ex = h.exam;
  if (h.stage !== "exam" || !ex || ex.completedAt || ex.status === "completed" || ex.status === "expired") return;
  const exp = toMs(ex.expiresAt);
  if (exp == null) return;
  const left = exp - now;
  if (left <= 0 || left > 2 * DAY) return;
  if (!(await claim(app, `exam_${exp}_48h`))) return;
  const c = app.candidateId || {};
  await H.notifyCandidate(app, {
    title: "Your assessment closes soon", type: "reminder", companyName: ctx.companyName, email: c.email, name: cname(c),
    message: `Your assessment for ${ctx.companyName || "the company"} must be finished by ${fmt(exp)}. Please complete it before the deadline.`,
  });
  out.assessment++;
}

async function declineSideEffects(app, ctx, why) {
  let line = "";
  try { const ru = await findRunnerUps(app, { limit: 3 }); if (ru.length) line = ` Next-best candidates for this opening: ${runnerSummary(ru)}.`; } catch (_) { line = ""; }
  const c = app.candidateId || {};
  await notifyHiringTeam(app.companyId, {
    title: `Offer ${why} - ${cname(c)}`, type: "offer_response", hrId: app.hiring.hr && app.hiring.hr.hrId ? String(app.hiring.hr.hrId) : "",
    message: `${cname(c)} did not accept the offer${app.hiring.offer && app.hiring.offer.role ? ` for ${app.hiring.offer.role}` : ""} (${why}).${line}`,
    meta: { applicationId: String(app._id), actionType: "offer", runnerUps: true },
  });
}

async function handleOffer(app, h, now, ctx, out) {
  const o = h.offer;
  if (!o || o.status !== "sent" || !o.validTill) return;
  const c = app.candidateId || {};
  if (offerExpired(o, new Date(now))) {
    // close it for good; the status flip itself is the claim
    const r = await Application.updateOne(
      { _id: app._id, "hiring.offer.status": "sent" },
      { $set: { "hiring.offer.status": "expired", "hiring.offer.expiredAt": new Date(now).toISOString() }, $push: { "hiring.audit": { at: new Date(now).toISOString(), by: "System", action: "Offer expired", detail: `No reply by ${o.validTill}` } } }
    );
    if ((r.modifiedCount != null ? r.modifiedCount : r.nModified) !== 1) return;
    out.expired++;
    await H.notifyCandidate(app, {
      title: "Your offer has expired", type: "offer_response", companyName: ctx.companyName, email: c.email, name: cname(c),
      message: `The offer from ${ctx.companyName || "the company"} for ${o.role || "the role"} was open until ${o.validTill} and has now closed. If you are still interested, please contact the company.`,
    });
    await declineSideEffects(app, ctx, "expired");
    return;
  }
  const end = new Date(o.validTill); if (Number.isNaN(end.getTime())) return;
  end.setHours(23, 59, 59, 999);
  const left = end.getTime() - now;
  if (left <= 0 || left > 3 * DAY) return;
  const bucket = left <= DAY ? "1d" : "3d";
  if (bucket === "1d") await claim(app, `offer_${o.validTill}_3d`);
  if (!(await claim(app, `offer_${o.validTill}_${bucket}`))) return;
  await H.notifyCandidate(app, {
    title: `Your offer expires ${bucket === "1d" ? "tomorrow" : "in 3 days"}`, type: "reminder", companyName: ctx.companyName, email: c.email, name: cname(c),
    message: `Your offer from ${ctx.companyName || "the company"} for ${o.role || "the role"} is open until ${o.validTill}. Please accept or decline it before then.`,
  });
  await notifyHiringTeam(app.companyId, {
    title: `Offer awaiting reply - ${cname(c)}`, type: "reminder", hrId: h.hr && h.hr.hrId ? String(h.hr.hrId) : "",
    message: `${cname(c)} has not answered the offer yet. It expires on ${o.validTill}.`, meta: { applicationId: String(app._id) },
  });
  out.offerReminder++;
}

/** Candidates sitting in one stage far too long: the admins get one nudge per stage entry. */
async function nudgeStuck(app, h, now, ctx, out) {
  if (!["technical", "hr", "custom", "approval"].includes(h.stage)) return;
  const since = toMs(h.stageAt) || toMs((h.audit || []).length ? h.audit[h.audit.length - 1].at : null);
  if (since == null || now - since < STUCK_DAYS() * DAY) return;
  if (!(await claim(app, `stuck_${h.stage}_${since}`))) return;
  const c = app.candidateId || {};
  const days = Math.floor((now - since) / DAY);
  await notifyHiringTeam(app.companyId, {
    title: `${cname(c)} has been in ${h.stage === "approval" ? "final approval" : `the ${h.stage} round`} for ${days} days`, type: "reminder",
    message: "Please move this candidate forward, put the application on hold or reject it so they are not left waiting.", meta: { applicationId: String(app._id) },
  });
  out.stuck++;
}

let running = false;
/** One pass. `now` is injectable for tests. */
async function runHiringReminders({ now = Date.now(), limit = 2000 } = {}) {
  if (running) return { skipped: "busy" };
  running = true;
  const out = { scanned: 0, interview: 0, assessment: 0, offerReminder: 0, expired: 0, stuck: 0 };
  try {
    const apps = await Application.find({ "hiring.stage": { $in: ACTIVE } }).populate("candidateId", "email stage1").limit(limit);
    const names = {};
    for (const app of apps || []) {
      const h = app.hiring || {};
      out.scanned++;
      try {
        const cid = idOf(app.companyId);
        if (names[cid] === undefined) { const co = await Company.findById(cid).select("companyName").lean().catch(() => null); names[cid] = (co && co.companyName) || ""; }
        const ctx = { companyName: names[cid] };
        await remindInterview(app, h, now, ctx, out);
        await remindAssessment(app, h, now, ctx, out);
        await handleOffer(app, h, now, ctx, out);
        await nudgeStuck(app, h, now, ctx, out);
      } catch (err) { logger.warn(`Hiring reminder failed for ${app._id}: ${err.message}`); }
    }
    if (out.interview || out.assessment || out.offerReminder || out.expired || out.stuck) logger.info(`[HIRING REMINDERS] ${JSON.stringify(out)}`);
    return out;
  } finally { running = false; }
}

function initHiringReminderScheduler() {
  if (process.env.HIRING_REMINDERS_ENABLED === "false") { logger.info("[HIRING REMINDERS] Disabled (HIRING_REMINDERS_ENABLED=false)."); return; }
  const every = Math.max(5, Number(process.env.HIRING_REMINDER_MINUTES) || 15) * MIN;
  const tick = () => runHiringReminders().catch((e) => logger.warn(`Hiring reminders failed: ${e.message}`));
  setTimeout(tick, 90 * 1000).unref();
  setInterval(tick, every).unref();
  logger.info(`[HIRING REMINDERS] Interview, assessment and offer reminders + offer expiry running every ${Math.round(every / MIN)} min.`);
}

module.exports = { initHiringReminderScheduler, runHiringReminders, upcomingInterview };
