// Company-defined extra interview rounds (e.g. "Managerial round", "Case study"). They sit in the pipeline after one of
// the built-in rounds and are run like an interview: schedule, then a score, remarks and a decision.
const crypto = require("crypto");

const ANCHORS = ["exam", "technical", "hr"];
const MODES = { online: "Online (video call)", offline: "In person", phone: "Phone call" };
const MAX_ROUNDS = 5;
const KEY_PREFIX = "custom:";

const isCustomKey = (r) => typeof r === "string" && r.startsWith(KEY_PREFIX);
const customId = (r) => (isCustomKey(r) ? r.slice(KEY_PREFIX.length) : "");
const keyFor = (id) => `${KEY_PREFIX}${id}`;
const roundsOf = (setup) => (setup && Array.isArray(setup.customRounds) ? setup.customRounds : []);
const findRound = (setup, keyOrId) => {
  const id = isCustomKey(keyOrId) ? customId(keyOrId) : keyOrId;
  return roundsOf(setup).find((r) => r && r.id === id) || null;
};

/** Validate the list a company saves. Returns { ok, message, data }. Existing ids are kept; new rounds get one. */
function validateCustomRounds(input) {
  if (!Array.isArray(input)) return { ok: false, message: "Extra rounds must be a list." };
  if (input.length > MAX_ROUNDS) return { ok: false, message: `You can add up to ${MAX_ROUNDS} extra rounds.` };
  const clean = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const seen = new Set();
  const data = [];
  for (const r of input) {
    const x = r && typeof r === "object" ? r : {};
    const name = clean(x.name, 60);
    if (name.length < 2) return { ok: false, message: "Give every extra round a name (at least 2 letters)." };
    if (data.some((d) => d.name.toLowerCase() === name.toLowerCase())) return { ok: false, message: `There are two extra rounds named "${name}". Use different names.` };
    let id = /^[a-z0-9_]{3,24}$/.test(String(x.id || "")) ? String(x.id) : `r${crypto.randomBytes(4).toString("hex")}`;
    if (seen.has(id)) id = `r${crypto.randomBytes(4).toString("hex")}`;
    seen.add(id);
    const after = ANCHORS.includes(x.after) ? x.after : "hr";
    const mode = MODES[x.mode] ? x.mode : "online";
    const dur = x.durationMin === undefined || x.durationMin === "" ? 30 : Number(x.durationMin);
    if (!Number.isFinite(dur) || dur < 10 || dur > 240) return { ok: false, message: `"${name}": the duration must be between 10 and 240 minutes.` };
    const cut = x.cutoffPct === undefined || x.cutoffPct === "" ? 60 : Number(x.cutoffPct);
    if (!Number.isFinite(cut) || cut < 1 || cut > 100) return { ok: false, message: `"${name}": the pass mark must be between 1 and 100.` };
    data.push({ id, name, description: clean(x.description, 300), after, mode, durationMin: Math.round(dur), cutoffPct: Math.round(cut), enabled: x.enabled !== false });
  }
  return { ok: true, data };
}

const MAX_ADHOC_PER_CANDIDATE = 5;
const isAdhoc = (c) => !!(c && c.adhoc);
/** The round key the flow continues after: a one-off round added by a panel member continues after the round it was inserted behind. */
const afterKeyOf = (c) => (c && c.adhoc && c.afterKey ? c.afterKey : c && c.roundKey);

/** Validate a one-off round a panel member adds for a single candidate (same rules as a company round). Returns { ok, message, data }. */
function validateAdhocRound(input) {
  const x = input && typeof input === "object" ? input : {};
  const v = validateCustomRounds([{ ...x, after: "hr", id: "" }]);
  if (!v.ok) return v;
  const r = v.data[0];
  return { ok: true, data: { id: `a${crypto.randomBytes(4).toString("hex")}`, name: r.name, description: r.description, mode: r.mode, durationMin: r.durationMin, cutoffPct: r.cutoffPct } };
}

/** Scores and decision for a finished custom round. Returns { ok, message, data }. */
function validateOutcome(body, cutoffPct) {
  const b = body && typeof body === "object" ? body : {};
  const score = Number(b.score);
  if (b.score === undefined || b.score === "" || !Number.isFinite(score) || score < 0 || score > 100) return { ok: false, message: "Enter the score out of 100." };
  const decision = ["pass", "hold", "reject"].includes(b.decision) ? b.decision : null;
  if (!decision) return { ok: false, message: "Choose Pass, Hold or Reject." };
  const remarks = String(b.remarks || "").replace(/\s+/g, " ").trim().slice(0, 800);
  if (remarks.length < 3) return { ok: false, message: "Write a short remark about this round." };
  const reason = String(b.reason || "").replace(/\s+/g, " ").trim().slice(0, 600);
  const below = score < cutoffPct;
  if (decision === "pass" && below && reason.length < 15) return { ok: false, message: `The score (${Math.round(score)}) is below the pass mark (${cutoffPct}). To pass this candidate anyway, write the reason (at least 15 characters).` };
  return { ok: true, data: { score: Math.round(score), decision, remarks, reason, below, passMark: cutoffPct } };
}

module.exports = { ANCHORS, MODES, MAX_ROUNDS, MAX_ADHOC_PER_CANDIDATE, isAdhoc, afterKeyOf, validateAdhocRound, isCustomKey, customId, keyFor, roundsOf, findRound, validateCustomRounds, validateOutcome };
