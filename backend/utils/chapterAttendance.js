// Attendance from the Zoom participant report. Zoom lists every join session; we match each person to a Talentera registration
// (by Zoom registrant id, else by email), merge overlapping sessions (same person on two devices) and add up the time connected.

function sessionWindow(ev) {
  const start = new Date(ev.startsAt).getTime();
  const end = ev.endsAt ? new Date(ev.endsAt).getTime() : start + 60 * 60 * 1000;
  return { start, end };
}

function requiredSeconds(ev) {
  const { start, end } = sessionWindow(ev);
  const pct = ev.minAttendancePct == null ? 75 : ev.minAttendancePct;
  return Math.round(((end - start) / 1000) * (pct / 100));
}

function summary(ev, connectedSeconds) {
  const { start, end } = sessionWindow(ev);
  const total = Math.max(1, Math.round((end - start) / 1000));
  const connected = Math.min(total, Math.round(connectedSeconds || 0));
  const pct = Math.round((connected / total) * 100);
  const required = ev.minAttendancePct == null ? 75 : ev.minAttendancePct;
  return { connectedMinutes: Math.round(connected / 60), totalMinutes: Math.round(total / 60), pct, requiredPct: required, qualifies: required === 0 || connected >= requiredSeconds(ev) };
}

// Union of [join, leave] intervals in seconds (overlaps counted once).
function unionSeconds(intervals) {
  const sorted = intervals.filter((i) => i.leave > i.join).sort((a, b) => a.join - b.join);
  let total = 0, curS = null, curE = null;
  for (const i of sorted) {
    if (curS === null) { curS = i.join; curE = i.leave; }
    else if (i.join <= curE) curE = Math.max(curE, i.leave);
    else { total += curE - curS; curS = i.join; curE = i.leave; }
  }
  if (curS !== null) total += curE - curS;
  return Math.round(total / 1000);
}

// rows: [{ email, registrantId, join(ms), leave(ms), seconds? }]; registrations: [{ id, email, registrantId }]
// -> Map(registrationId -> connectedSeconds), plus the rows that matched nobody.
function matchParticipants(rows, registrations) {
  const byReg = new Map(), byEmail = new Map();
  registrations.forEach((r) => { if (r.registrantId) byReg.set(String(r.registrantId), String(r.id)); if (r.email) byEmail.set(String(r.email).trim().toLowerCase(), String(r.id)); });
  const groups = new Map();
  const flat = new Map(); // rows that only have a duration (no join/leave times) are summed
  const unmatched = [];
  rows.forEach((p) => {
    const id = (p.registrantId && byReg.get(String(p.registrantId))) || (p.email && byEmail.get(String(p.email).trim().toLowerCase()));
    if (!id) { unmatched.push(p); return; }
    if (p._noTimes) { flat.set(id, (flat.get(id) || 0) + (p.seconds || 0)); return; }
    const join = p.join, leave = p.leave && p.leave > p.join ? p.leave : (p.seconds ? p.join + p.seconds * 1000 : p.join);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push({ join, leave });
  });
  const seconds = new Map();
  groups.forEach((iv, id) => seconds.set(id, unionSeconds(iv)));
  flat.forEach((s, id) => seconds.set(id, (seconds.get(id) || 0) + s));
  return { seconds, unmatched };
}

// Zoom exports a CSV report (Name, User email, Join time, Leave time, Duration (minutes)). Parse the common column names.
function parseReportCsv(text) {
  const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  const split = (l) => { const out = []; let cur = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === "," && !q) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map((x) => x.trim()); };
  let h = -1;
  for (let i = 0; i < lines.length; i++) { const low = lines[i].toLowerCase(); if (low.includes("email") && (low.includes("join") || low.includes("duration"))) { h = i; break; } }
  if (h < 0) return [];
  const head = split(lines[h]).map((x) => x.toLowerCase());
  const col = (...names) => head.findIndex((x) => names.some((n) => x.includes(n)));
  const ci = { email: col("email"), join: col("join time", "join"), leave: col("leave time", "leave"), dur: col("duration") };
  if (ci.email < 0) return [];
  const rows = [];
  for (let i = h + 1; i < lines.length; i++) {
    const c = split(lines[i]);
    const email = (c[ci.email] || "").trim();
    if (!email || !email.includes("@")) continue;
    const join = ci.join >= 0 ? Date.parse(c[ci.join]) : NaN;
    const leave = ci.leave >= 0 ? Date.parse(c[ci.leave]) : NaN;
    const mins = ci.dur >= 0 ? Number(String(c[ci.dur]).replace(/[^0-9.]/g, "")) : NaN;
    if (!Number.isNaN(join) && !Number.isNaN(leave) && leave > join) rows.push({ email, join, leave });
    else if (!Number.isNaN(mins)) rows.push({ email, join: 0, leave: 0, seconds: Math.round(mins * 60), _noTimes: true });
  }
  return rows;
}

module.exports = { sessionWindow, requiredSeconds, summary, unionSeconds, matchParticipants, parseReportCsv };
