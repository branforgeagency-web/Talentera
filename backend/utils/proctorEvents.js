/** Camera-proctoring events reported by the AI mock interview page (face / person / background-movement checks run in the browser). */
const MAX_EVENTS = 60;
const TYPES = {
  multiple_faces: "multiplePersons", person_body: "multiplePersons",
  background_movement: "backgroundMovement",
  no_face: "faceMissing", head_turned: "lookingAway", looking_up: "lookingAway", looking_down: "lookingAway",
  tab_switch: "tabSwitches", focus_loss: "focusLosses",
  // The camera-check models could not load in the candidate's browser: recorded for the report, never a strike.
  proctor_unavailable: "proctorUnavailable",
};
const maxStrikes = () => Math.max(1, Number(process.env.PROCTOR_MAX_STRIKES) || 5);

/** Serious violations: another person in the frame, or movement behind the candidate. */
const strikesOf = (logs) => (Number(logs && logs.multiplePersons) || 0) + (Number(logs && logs.backgroundMovement) || 0);

/** Records one event on the session. Returns { strikes, limit, terminate, recorded }. Unknown types are ignored. */
function applyProctorEvent(session, type, now = new Date()) {
  const key = TYPES[type];
  const logs = { tabSwitches: 0, focusLosses: 0, multiplePersons: 0, backgroundMovement: 0, faceMissing: 0, lookingAway: 0, events: [], ...(session.proctorLogs || {}) };
  if (!key) return { strikes: strikesOf(logs), limit: maxStrikes(), terminate: false, recorded: false };
  logs[key] = (Number(logs[key]) || 0) + 1;
  logs.events = [...(logs.events || []), { type, at: now.toISOString() }].slice(-MAX_EVENTS);
  session.proctorLogs = logs;
  const strikes = strikesOf(logs);
  return { strikes, limit: maxStrikes(), terminate: strikes >= maxStrikes(), recorded: true };
}

module.exports = { applyProctorEvent, strikesOf, maxStrikes, TYPES };
