// How long each interviewer actually spent on each interview round.
// hiring.interviewTimes is the record: [{ round, roundId, roundName, memberId, member, startedAt, endedAt, endedBy }].
//   startedAt - the interviewer pressed "Start interview" or "Join meeting"
//   endedAt   - they pressed "End interview" (endedBy "button"), or submitted their feedback without pressing it (endedBy "feedback")
// Interviews held before this record existed are read from panelStarts + the feedback time.
const EARLY_MS = 30 * 60 * 1000; // opening the room more than this before the slot is a link check, not the interview
const MAX_MIN = { feedback: 4 * 60, button: 12 * 60 }; // longer than this means the end was not recorded on time

const ROUND_NAME = { technical: "Technical round", hr: "HR round" };
const roundIdOf = (h, round) => (round === "custom" ? String((h.custom && h.custom.roundId) || "") : "");
const roundNameOf = (h, round) => (round === "custom" ? (h.custom && h.custom.name) || "Extra round" : ROUND_NAME[round] || round);
const logOf = (h) => (Array.isArray(h.interviewTimes) ? h.interviewTimes : []);
const same = (x, round, roundId, memberId) => x.round === round && String(x.roundId || "") === roundId && String(x.memberId) === String(memberId);

function findTime(h, round, memberId) {
  return logOf(h).find((x) => same(x, round, roundIdOf(h, round), memberId)) || null;
}

/** Record the start. A start made long before the slot is replaced by the real one. Returns the entry. */
function startTime(h, { round, memberId, member, scheduledAt = null, at = new Date().toISOString() }) {
  let x = findTime(h, round, memberId);
  if (!x) {
    x = { round, roundId: roundIdOf(h, round), roundName: roundNameOf(h, round), memberId: String(memberId), member: member || "", startedAt: at, endedAt: null, endedBy: "" };
    h.interviewTimes = [...logOf(h), x];
    return x;
  }
  const slot = scheduledAt ? new Date(scheduledAt).getTime() - EARLY_MS : NaN;
  if (!x.endedAt && Number.isFinite(slot) && new Date(x.startedAt).getTime() < slot && new Date(at).getTime() >= slot) x.startedAt = at;
  return x;
}

/** Record the end once; editing feedback later never moves it. Returns the entry, or null when no start was recorded. */
function endTime(h, { round, memberId, member, by = "button", at = new Date().toISOString() }) {
  let x = findTime(h, round, memberId);
  if (!x) {
    const r = round === "custom" ? h.custom : h[round];
    const started = r && r.panelStarts && r.panelStarts[memberId];
    if (!started) return null;
    x = startTime(h, { round, memberId, member, at: started });
  }
  if (!x.endedAt) { x.endedAt = at; x.endedBy = by; }
  return x;
}

/** The slot moved: forget starts that never became an interview. */
function clearOpenTimes(h, round) {
  const id = roundIdOf(h, round);
  h.interviewTimes = logOf(h).filter((x) => !(x.round === round && String(x.roundId || "") === id && !x.endedAt));
}

function minutesOf(x) {
  if (!x || !x.startedAt || !x.endedAt) return null;
  const min = (new Date(x.endedAt).getTime() - new Date(x.startedAt).getTime()) / 60000;
  if (!Number.isFinite(min) || min < 0 || min > (MAX_MIN[x.endedBy] || MAX_MIN.button)) return null;
  return Math.max(1, Math.round(min));
}

/** status: timed | running | not_recorded */
function shape(x) {
  const minutes = minutesOf(x);
  return { ...x, minutes, status: minutes !== null ? "timed" : x.startedAt && !x.endedAt ? "running" : "not_recorded" };
}

/** Every interviewer's time on this candidate, including interviews where no time was captured. */
function timesOf(hiring) {
  const h = hiring || {};
  const out = logOf(h).map((x) => ({ ...x }));
  const has = (round, roundId, memberId) => out.some((x) => same(x, round, roundId, memberId));
  const roundRec = (round, roundId) => (round !== "custom" ? h[round] : h.custom && String(h.custom.roundId || "") === roundId ? h.custom : (h.customDone || {})[roundId]) || {};
  (h.panelFeedback || []).forEach((f) => {
    const roundId = f.round === "custom" ? String(f.roundId || "") : "";
    if (has(f.round, roundId, f.memberId)) return;
    const starts = roundRec(f.round, roundId).panelStarts || {};
    out.push({ round: f.round, roundId, roundName: f.roundName || ROUND_NAME[f.round] || "Extra round", memberId: String(f.memberId), member: f.memberName || "", startedAt: starts[f.memberId] || null, endedAt: f.at || null, endedBy: "feedback" });
  });
  return out.map(shape);
}

/** One row per interviewer and round: how many interviews were timed, total, average and longest. */
function summarizeTimes(rows) {
  const map = new Map();
  (rows || []).forEach((x) => {
    const key = `${x.memberId}|${x.round}|${x.roundId || ""}`;
    const g = map.get(key) || { memberId: x.memberId, member: x.member, round: x.round, roundName: x.roundName, interviews: 0, timed: 0, totalMin: 0, longestMin: 0 };
    g.interviews += 1;
    if (x.minutes !== null) { g.timed += 1; g.totalMin += x.minutes; g.longestMin = Math.max(g.longestMin, x.minutes); }
    map.set(key, g);
  });
  return [...map.values()]
    .map((g) => ({ ...g, avgMin: g.timed ? Math.round(g.totalMin / g.timed) : null }))
    .sort((a, b) => String(a.member).localeCompare(String(b.member)) || String(a.roundName).localeCompare(String(b.roundName)));
}

module.exports = { startTime, endTime, clearOpenTimes, findTime, minutesOf, timesOf, summarizeTimes };
