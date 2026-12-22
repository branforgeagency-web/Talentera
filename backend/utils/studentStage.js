// Where a student stands with each company: the ONE place that turns an Application into a stage.
// The academy and college dashboards read this, so they always match what the company set and what the candidate sees.
// Safe for a third party: meeting links, interviewer notes, HR scores and unreleased decisions are never included.
const H = require("./hiringFlow");
const CR = require("./customRounds");
const logger = require("./logger");

const LABEL = {
  applied: "Applied", shortlisted: "Shortlisted", exam: "Assessment", interview: "Interview", technical: "Technical interview", hr: "HR interview",
  custom: "Extra round", approval: "Final approval", offered: "Offer released", joined: "Joined", hold: "On hold", rejected: "Not selected",
};
const ROUNDS = ["exam", "technical", "hr", "custom", "approval"];
// most advanced first: used to pick the one line shown in a student list
const PRIORITY = ["joined", "offered", "approval", "hr", "custom", "technical", "interview", "exam", "shortlisted", "applied", "hold", "rejected"];

/** The stage key. A final status set by hand (hired / rejected / on hold) wins over the round the pipeline was in. */
function stageKey(app) {
  const h = (app && app.hiring) || {};
  if (app.status === "rejected" || h.stage === "rejected") return "rejected";
  if (app.status === "on_hold" || h.stage === "hold") return "hold";
  if (h.stage === "offered" || app.status === "hired") return h.joining && h.joining.status === "joined" ? "joined" : "offered";
  if (ROUNDS.includes(h.stage)) return h.stage;
  if (app.status === "interviewing") return "interview";
  return app.status === "shortlisted" ? "shortlisted" : "applied";
}

function stageLabelOf(app, key = stageKey(app)) {
  const h = (app && app.hiring) || {};
  const offer = (h.offer && h.offer.status) || "";
  if (key === "offered" && offer === "accepted") return "Offer accepted";
  if (key === "offered" && offer === "declined") return "Offer declined";
  if (key === "offered" && offer === "expired") return "Offer expired";
  if (key === "custom") return (h.custom && h.custom.name) || LABEL.custom;
  return LABEL[key];
}

const typeText = (mode, fallback) => ({ offline: "Direct Walk-in", virtual: "Virtual", online: "Virtual", telephonic: "Phone", phone: "Phone" }[mode] || fallback || "");

/** The interview of the round the student is in now, or null when none is booked. No meeting link: that is for the student only. */
function interviewOf(app, key = stageKey(app)) {
  const h = (app && app.hiring) || {};
  if (["technical", "hr", "custom"].includes(key)) {
    const r = h[key] || {};
    const iv = r.interview || {};
    const at = key === "technical" ? r.scheduledAt || iv.scheduledAt : iv.scheduledAt;
    if (!at) return null;
    const mode = key === "technical" ? r.mode || iv.mode : iv.mode;
    const done = Boolean(r.interviewCompletedAt || r.completedAt || r.decision || (h.panelFeedback || []).some((f) => f.round === key && (key !== "custom" || f.roundId === r.roundId)));
    return { round: stageLabelOf(app, key), at, type: typeText(mode), place: mode === "offline" ? r.office || iv.office || iv.location || "" : "", done };
  }
  if (key === "interview" && (app.interviewScheduledAt || app.interviewTimeText)) return { round: LABEL.interview, at: app.interviewScheduledAt || null, timeText: app.interviewScheduledAt ? "" : app.interviewTimeText, type: app.interviewType || "", place: "", done: false };
  return null;
}

/** Every step of this job's own workflow with its state: done | current | upcoming | failed. */
function stepsOf(app, setup, key = stageKey(app)) {
  const h = (app && app.hiring) || {};
  const cfg = H.forJob(setup || {}, app.jobId);
  const pipeline = ROUNDS.includes(h.stage) || h.exam || h.technical || h.hr || h.custom || h.stage === "offered" || ROUNDS.includes(h.rejection && h.rejection.round) || ROUNDS.includes(h.heldFromStage);
  let seq;
  if (pipeline || key === "shortlisted") {
    seq = H.roundSequence(cfg).filter((r) => H.roundOn(cfg, r)).map((r) => ({ key: r, label: CR.isCustomKey(r) ? (CR.findRound(cfg, r) || {}).name || LABEL.custom : LABEL[r] }));
    // a round that ran although it is not in the workflow (added for this student, or switched off since)
    if (h.custom && h.custom.roundKey && !seq.some((x) => x.key === h.custom.roundKey)) {
      const i = seq.findIndex((x) => x.key === CR.afterKeyOf(h.custom));
      seq.splice(i === -1 ? seq.length : i + 1, 0, { key: h.custom.roundKey, label: h.custom.name || LABEL.custom });
    }
    if (["exam", "technical", "hr"].includes(key) && !seq.some((x) => x.key === key)) seq.unshift({ key, label: LABEL[key] });
    seq.push({ key: "approval", label: LABEL.approval });
  } else seq = [{ key: "interview", label: LABEL.interview }];
  const steps = [{ key: "applied", label: LABEL.applied }, ...seq, { key: "offered", label: "Offer" }, { key: "joined", label: LABEL.joined }];

  const stepOf = (k) => (k === "custom" ? (h.custom && h.custom.roundKey) || "" : k);
  const failed = key === "rejected";
  let at = stepOf(key);
  if (key === "hold") at = stepOf(h.heldFromStage || (h.approval && h.approval.decision === "hold" ? "approval" : h.hr && h.hr.decision ? "hr" : ""));
  if (failed) at = stepOf((h.rejection && h.rejection.round) || "");
  let idx = steps.findIndex((x) => x.key === at);
  if (idx === -1) {
    // no recorded round (rejected or held by hand): the furthest round with any activity
    idx = key === "shortlisted" ? 0 : Math.max(0, ...steps.map((x, i) => (x.key === "exam" && h.exam && h.exam.allocatedAt ? i : x.key === "technical" && h.technical && (h.technical.panelId || h.technical.scheduledAt) ? i : x.key === "hr" && h.hr && h.hr.interview ? i : x.key === "interview" && app.interviewScheduledAt ? i : 0)));
  }
  const declined = key === "offered" && ["declined", "expired"].includes(h.offer && h.offer.status);
  const accepted = key === "offered" && h.offer && h.offer.status === "accepted";
  return steps.map((x, i) => ({
    ...x,
    state: i < idx || (i === idx && (key === "joined" || key === "shortlisted" || accepted)) ? "done" : i === idx ? (failed || declined ? "failed" : "current") : "upcoming",
  }));
}

/** How far this application ever got, also after a rejection (used by the batch heatmap). */
function reachedOf(app, key = stageKey(app)) {
  const h = (app && app.hiring) || {};
  const round = (h.rejection && h.rejection.round) || "";
  const offer = ["offered", "joined"].includes(key) || Boolean(h.offer && h.offer.sentAt);
  const interview = offer || ["interview", "technical", "hr", "custom", "approval"].includes(key) || ["technical", "hr", "custom", "approval"].includes(round) || Boolean((h.technical && (h.technical.panelId || h.technical.scheduledAt)) || h.custom || (h.hr && h.hr.interview) || app.interviewScheduledAt);
  const shortlisted = interview || ["shortlisted", "exam"].includes(key) || Boolean(h.exam && h.exam.allocatedAt);
  return { shortlisted, interview, offer, joined: key === "joined" };
}

function resultsOf(app) {
  const h = (app && app.hiring) || {};
  const out = [];
  if (h.exam && h.exam.completedAt && h.exam.score != null) out.push({ round: LABEL.exam, result: h.exam.passed ? "Passed" : "Below pass mark", score: `${h.exam.score}%` });
  if (h.technical && h.technical.decision) out.push({ round: LABEL.technical, result: h.technical.decision === "pass" ? "Cleared" : "Not cleared" });
  Object.values({ ...(h.customDone || {}), ...(h.custom && h.custom.decision ? { [h.custom.roundId]: h.custom } : {}) }).forEach((c) => { if (c && c.decision) out.push({ round: c.name || LABEL.custom, result: c.decision === "pass" ? "Cleared" : "Not cleared" }); });
  if (h.hr && h.hr.decision) out.push({ round: LABEL.hr, result: h.hr.decision === "hire" ? "Cleared" : h.hr.decision === "hold" ? "On hold" : "Not cleared" });
  return out;
}

function viewOf(app, { companyName = "", role = "", setup = null } = {}) {
  const key = stageKey(app);
  const h = app.hiring || {};
  const offered = ["offered", "joined"].includes(key);
  return {
    applicationId: String(app._id), candidateId: String((app.candidateId && app.candidateId._id) || app.candidateId), jobId: app.jobId || "",
    company: companyName || "Employer", role: (offered && h.offer && h.offer.role) || role || "",
    stage: key, stageLabel: stageLabelOf(app, key), status: app.status, steps: stepsOf(app, setup, key), interview: interviewOf(app, key), results: resultsOf(app), reached: reachedOf(app, key),
    offer: offered && h.offer ? { status: h.offer.status || "", ctc: h.offer.ctc ? `${h.offer.ctc} LPA` : "", joinDate: (h.joining && h.joining.joinDate) || h.offer.joinDate || null } : null,
    reason: key === "rejected" ? H.resolveRejectionReason(app) : "",
    movedFrom: (h.jobHistory || []).length ? h.jobHistory[h.jobHistory.length - 1].fromTitle || "" : "",
    appliedAt: app.createdAt || null, updatedAt: h.stageAt || app.updatedAt || null,
  };
}

/** Views for a list of applications (company populated or not). Missing names never break the list. */
async function buildViews(apps) {
  const list = (apps || []).filter(Boolean);
  if (!list.length) return [];
  const idOf = (a) => String((a.companyId && a.companyId._id) || a.companyId || "");
  const companyIds = [...new Set(list.map(idOf).filter(Boolean))];
  const jobIds = [...new Set(list.map((a) => a.jobId).filter(Boolean))];
  const load = async (name, query, fields) => {
    try { return (await require(`../models/${name}`).find(query).select(fields).lean()) || []; } catch (e) { logger.warn(`Student stage: ${name} lookup skipped: ${e.message}`); return []; }
  };
  const [companies, jobs, setups] = await Promise.all([
    load("Company", { _id: { $in: companyIds } }, "companyName jobId jdPublished stage9.roletitle"),
    load("Job", { jobId: { $in: jobIds } }, "jobId fields.roletitle"),
    load("HiringSetup", { companyId: { $in: companyIds } }, "companyId workflow roundOrder customRounds jobConfigs"),
  ]);
  const co = new Map(companies.map((c) => [String(c._id), c]));
  const title = new Map(jobs.map((j) => [j.jobId, (j.fields && j.fields.roletitle) || ""]));
  const su = new Map(setups.map((s) => [String(s.companyId), s]));
  return list.map((a) => {
    const c = co.get(idOf(a)) || {};
    return viewOf(a, {
      companyName: (a.companyId && a.companyId.companyName) || c.companyName, setup: su.get(idOf(a)) || null,
      role: title.get(a.jobId) || (c.jobId && c.jobId === a.jobId && c.stage9 && c.stage9.roletitle) || "",
    });
  });
}

const FIELDS = "candidateId companyId jobId status hiring rejectionReason interviewScheduledAt interviewTimeText interviewType interviewOutcome createdAt updatedAt";

/** Every company process of these students, newest first. */
async function viewsForCandidates(candidateIds) {
  if (!candidateIds || !candidateIds.length) return [];
  const apps = await require("../models/Application").find({ candidateId: { $in: candidateIds } }).select(FIELDS).lean();
  const views = await buildViews(apps);
  return views.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
}

const rank = (v) => { const i = PRIORITY.indexOf(v.stage === "offered" && v.offer && ["declined", "expired"].includes(v.offer.status) ? "rejected" : v.stage); return i === -1 ? PRIORITY.length : i; };

module.exports = { LABEL, PRIORITY, stageKey, stageLabelOf, interviewOf, stepsOf, reachedOf, resultsOf, viewOf, buildViews, viewsForCandidates, rank };
