/**
 * HR executive allocation.
 * Company admins create HR logins (role "hr_member") in Team Logins. When the Technical round ends the candidate reaches the HR
 * round and is matched to one of those logins according to the company's allocation mode:
 *   auto    - assigned straight away
 *   confirm - an HR is suggested; nothing is sent until the admin confirms (default)
 *   manual  - left unassigned for the admin to choose
 * A company with no HR logins keeps the older behaviour (the "HR round owners" list in Setup).
 */
const CompanyUser = require("../models/CompanyUser");
const Application = require("../models/Application");
const H = require("./hiringFlow");
const { pushInbox } = require("./companyAccess");
const logger = require("./logger");

const MODES = ["auto", "confirm", "manual"];
const modeOf = (setup) => (MODES.includes(setup && setup.hrAllocMode) ? setup.hrAllocMode : "confirm");

async function hrLogins(companyId) {
  try { return (await CompanyUser.find({ companyId, role: "hr_member", active: true }).lean()) || []; } catch (_) { return []; }
}

/** Does an active HR executive hold this candidate? Then they draft and send the offer. Everyone else's offer is released by the HR Manager. */
const heldByHr = (app, logins) => { const id = String((app && app.hiring && app.hiring.hr && app.hiring.hr.hrId) || ""); return Boolean(id) && (logins || []).some((u) => String(u._id) === id); };

/** Open HR candidates per HR login id. */
async function hrLoadMap(companyId) {
  const rows = (await Application.find({ companyId, "hiring.stage": "hr" }).select("hiring.hr.hrId")) || [];
  const load = {};
  rows.forEach((a) => { const id = a.hiring && a.hiring.hr && a.hiring.hr.hrId; if (id) load[String(id)] = (load[String(id)] || 0) + 1; });
  return load;
}

const isFull = (u, load) => Number(u.interviewLimit) > 0 && (load[String(u._id)] || 0) >= Number(u.interviewLimit);

/** Best HR login for a candidate: city match, then specialty keywords, then the lightest load. Full HRs are skipped. */
function pickHrLogin(candidate, users, load) {
  const text = H.candidateText(candidate);
  const city = String((candidate && candidate.stage1 && (candidate.stage1.city || candidate.stage1.currentCity)) || "").toLowerCase();
  const open = (users || []).filter((u) => !isFull(u, load));
  if (!open.length) return null;
  const scored = open.map((u) => {
    const cityHit = !!(city && u.city && city.includes(String(u.city).toLowerCase()));
    const specHit = !!(u.expertise && String(u.expertise).toLowerCase().split(",").some((k) => k.trim() && text.includes(k.trim())));
    return { u, score: (cityHit ? 2 : 0) + (specHit ? 1 : 0), cityHit, specHit };
  });
  const best = Math.max(...scored.map((x) => x.score));
  const top = scored.filter((x) => x.score === best).sort((a, b) => (load[String(a.u._id)] || 0) - (load[String(b.u._id)] || 0) || String(a.u.name).localeCompare(String(b.u.name)))[0];
  return { user: top.u, reason: top.cityHit ? `City match (${top.u.city})` : top.specHit ? "Specialty match" : "Lowest load" };
}

/** Put the candidate on an HR login. */
function assignHr(app, user, by, how) {
  const h = H.ensureHiring(app);
  h.hr = {
    ...(h.hr || {}),
    hrId: String(user._id), hrName: user.name, hrRole: "HR Executive", hrMemberId: String(user._id),
    allocStatus: "assigned", proposedHrId: "", proposedHrName: "", proposedReason: "", status: (h.hr && h.hr.status) || "pending",
  };
  H.audit(app, by || "System", "HR assigned", `${user.name} (${how || "manual"})`);
  if (typeof app.markModified === "function") app.markModified("hiring");
}

async function notifyHr(user, count, companyName) {
  if (!user || !count) return;
  await pushInbox([user._id], { title: `${count} candidate${count === 1 ? "" : "s"} for your HR round`, message: `${companyName || "Your company"} allocated ${count} candidate${count === 1 ? "" : "s"} to you for the HR round. Open Hiring to schedule the interview.` });
}

/**
 * The HR round interviewer a technical interviewer chose while recommending the candidate (hiring.preferredHr).
 * Kept on the application because the candidate may enter the HR round later (another interviewer still has to submit, or the admin decides).
 * It is used once, whichever way the candidate enters the HR round.
 */
function takePreferred(app) {
  const h = H.ensureHiring(app);
  const pref = h.preferredHr || null;
  if (pref) delete h.preferredHr;
  return pref;
}

/** Companies without HR logins: the chosen person is a panel member who takes HR rounds. */
async function assignPreferredPanel(app, companyId, pref) {
  const m = await CompanyUser.findOne({ _id: pref.id, companyId, role: "panel_member", active: true });
  if (!m) { H.audit(app, "System", "Chosen HR interviewer not available", pref.name || ""); return; }
  const h = H.ensureHiring(app), id = String(m._id);
  h.hr = { ...(h.hr || {}), assignedMemberId: id, assignedMemberName: m.name, assignedMemberIds: [id], assignedMemberNames: [m.name], status: (h.hr && h.hr.status) || "pending" };
  H.audit(app, pref.by || "Interviewer", "HR interviewer chosen", m.name);
  const c = app.candidateId;
  await pushInbox([id], { title: "New HR interview", message: `${(c && c.stage1 && c.stage1.fullName) || "A candidate"} is allocated to you for the HR round by ${pref.by || "the technical interviewer"}.` });
}

/**
 * Called when a candidate enters the HR round. Returns true when HR logins exist and the candidate was handled
 * (assigned, proposed or left unassigned); false when the company has no HR logins (the caller keeps the legacy owner list).
 */
async function allocateOnEntry(app, companyId, setup, companyName) {
  const users = await hrLogins(companyId);
  const pref = takePreferred(app);
  if (pref && pref.kind === "panel") await assignPreferredPanel(app, companyId, pref);
  if (!users.length) return false;
  const h = H.ensureHiring(app);
  const mode = modeOf(setup);
  const load = await hrLoadMap(companyId);
  const chosen = pref && pref.kind !== "panel" ? users.find((u) => String(u._id) === String(pref.id)) : null;
  const useChosen = chosen && !isFull(chosen, load);
  if (pref && pref.kind !== "panel" && !useChosen) H.audit(app, "System", "Chosen HR not available", `${pref.name || "HR"} - ${chosen ? "at the interview limit" : "login switched off or removed"}; using the usual allocation`);
  const pick = mode === "manual" || useChosen ? null : pickHrLogin(app.candidateId, users, load);
  h.hr = { ...(h.hr || {}), hrId: "", hrName: "", hrMemberId: "", hrRole: "", status: "pending", allocMode: mode, allocStatus: "unassigned", proposedHrId: "", proposedHrName: "", proposedReason: "" };
  if (useChosen) {
    assignHr(app, chosen, pref.by || "Interviewer", "chosen by the interviewer");
    notifyHr(chosen, 1, companyName).catch((e) => logger.warn(`HR notify failed: ${e.message}`));
  } else if (mode === "auto" && pick) {
    assignHr(app, pick.user, "System", `automatic - ${pick.reason}`);
    notifyHr(pick.user, 1, companyName).catch((e) => logger.warn(`HR notify failed: ${e.message}`));
  } else if (mode === "confirm" && pick) {
    h.hr = { ...h.hr, allocStatus: "proposed", proposedHrId: String(pick.user._id), proposedHrName: pick.user.name, proposedReason: pick.reason };
    H.audit(app, "System", "HR suggested", `${pick.user.name} - ${pick.reason}; waiting for admin to confirm`);
  } else {
    H.audit(app, "System", "HR round waiting", mode === "manual" ? "Manual allocation - admin to choose an HR" : "No HR is free (all at their limit) - admin to choose an HR");
  }
  if (typeof app.markModified === "function") app.markModified("hiring");
  return true;
}

/** An HR login was switched off or removed: candidates still waiting on them go back to the admin. */
async function releaseHrCandidates(companyId, user, by = "Company admin", why = "login switched off") {
  const apps = (await Application.find({ companyId, "hiring.stage": "hr", "hiring.hr.hrId": String(user._id) })) || [];
  let released = 0;
  for (const app of apps) {
    const h = H.ensureHiring(app);
    if (h.hr && h.hr.assessment) continue; // already decided: keep the record
    h.hr = { ...(h.hr || {}), hrId: "", hrName: "", hrMemberId: "", hrRole: "", allocStatus: "unassigned" };
    H.audit(app, by, "HR released", `${user.name} - ${why}; needs a new HR`);
    app.markModified("hiring");
    await app.save();
    released += 1;
  }
  return released;
}

module.exports = { MODES, modeOf, hrLogins, heldByHr, hrLoadMap, isFull, pickHrLogin, assignHr, notifyHr, allocateOnEntry, releaseHrCandidates };
