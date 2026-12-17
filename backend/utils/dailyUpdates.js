// "Daily Candidate Updates" for the staff Employee Dashboard: for each company, how many candidates attend the
// final discussion that day and how many receive offers, so each employee can follow the companies they own.
//
// Final discussion = the LAST interview round the company actually runs for that job (exam is not a discussion),
// e.g. HR when the order is technical -> HR, or technical when HR comes first. Offers = offer letters sent that day.
// Days are Indian Standard Time days (the whole team works in IST).

const H = require("./hiringFlow");
const CR = require("./customRounds");

const IST_MS = 5.5 * 3600 * 1000;
const dayKey = (v) => {
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? new Date(t + IST_MS).toISOString().slice(0, 10) : "";
};
const todayKey = (now = Date.now()) => dayKey(now);

function finalRoundKey(setup) {
  const s = setup || {};
  const seq = H.roundSequence(s).filter((r) => r !== "exam" && H.roundOn(s, r));
  return seq.length ? seq[seq.length - 1] : null;
}

function roundData(h, key) {
  if (!h || !key) return null;
  if (key === "technical" || key === "hr") return h[key] || null;
  if (CR.isCustomKey(key) && h.custom && CR.keyFor(h.custom.roundId) === key) return h.custom;
  return null;
}
const whenOf = (r) => (r ? r.scheduledAt || (r.interview && r.interview.scheduledAt) || null : null);
const joinedOf = (r) => Boolean(r && (r.joinedAt || r.checkedInAt || r.attendanceMarkedAt || (r.interview && r.interview.joinedAt)));
const doneOf = (r) => Boolean(r && (r.completedAt || r.interviewCompletedAt || r.decision));

const ROUND_LABEL = { technical: "Technical round", hr: "HR round" };

/**
 * @param {string} date  IST day, YYYY-MM-DD
 * @param {object[]} companies    lean Company docs ({_id, companyName, talenteraPoc})
 * @param {object[]} applications lean Application docs ({candidateId, companyId, jobId, hiring})
 * @param {object[]} setups       lean HiringSetup docs ({companyId, ...})
 * @param {Map|object} names      candidateId -> display name
 */
function buildDailyUpdates({ date, companies = [], applications = [], setups = [], names = new Map() }) {
  const nameOf = (id) => (names instanceof Map ? names.get(String(id)) : names[String(id)]) || "Candidate";
  const setupBy = new Map(setups.map((s) => [String(s.companyId), s]));
  const appsBy = new Map();
  for (const a of applications) {
    const k = String(a.companyId);
    if (!appsBy.has(k)) appsBy.set(k, []);
    appsBy.get(k).push(a);
  }

  const rows = companies.map((c) => {
    const cid = String(c._id);
    const setup = setupBy.get(cid);
    const fd = { scheduled: 0, joined: 0, completed: 0, candidates: [] };
    const offers = { sent: 0, candidates: [] };
    const roundsSeen = new Set();

    for (const a of appsBy.get(cid) || []) {
      const h = a.hiring || {};
      const jobSetup = H.forJob(setup, a.jobId);
      const key = finalRoundKey(jobSetup);
      const r = roundData(h, key);
      const when = whenOf(r);
      if (key && when && dayKey(when) === date) {
        const joined = joinedOf(r);
        const completed = doneOf(r);
        fd.scheduled += 1;
        if (joined || completed) fd.joined += 1;
        if (completed) fd.completed += 1;
        roundsSeen.add(ROUND_LABEL[key] || (r && r.name) || "Extra round");
        fd.candidates.push({ id: String(a.candidateId), name: nameOf(a.candidateId), round: ROUND_LABEL[key] || (r && r.name) || "Extra round", at: when, joined: joined || completed, completed });
      }
      const o = h.offer;
      if (o && o.sentAt && dayKey(o.sentAt) === date) {
        offers.sent += 1;
        offers.candidates.push({ id: String(a.candidateId), name: nameOf(a.candidateId), role: o.role || "", ctc: o.ctc || "", at: o.sentAt });
      }
    }
    fd.candidates.sort((x, y) => new Date(x.at) - new Date(y.at));
    offers.candidates.sort((x, y) => new Date(x.at) - new Date(y.at));
    const poc = c.talenteraPoc && c.talenteraPoc.staffId ? { staffId: String(c.talenteraPoc.staffId), name: c.talenteraPoc.name || "" } : null;
    return { companyId: cid, companyName: c.companyName || "Company", poc, finalRounds: [...roundsSeen], finalDiscussions: fd, offers };
  });

  rows.sort((a, b) => (b.finalDiscussions.scheduled + b.offers.sent) - (a.finalDiscussions.scheduled + a.offers.sent) || a.companyName.localeCompare(b.companyName));
  return {
    date,
    rows,
    totals: {
      companies: rows.length,
      finalDiscussions: rows.reduce((n, r) => n + r.finalDiscussions.scheduled, 0),
      joined: rows.reduce((n, r) => n + r.finalDiscussions.joined, 0),
      offers: rows.reduce((n, r) => n + r.offers.sent, 0),
    },
  };
}

module.exports = { buildDailyUpdates, finalRoundKey, dayKey, todayKey };
