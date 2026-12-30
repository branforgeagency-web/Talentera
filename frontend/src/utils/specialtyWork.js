/** The Training Manager's view of the hiring: everything grouped by specialty. */
const NONE = "Specialty not given";
const keyOf = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
const COMMON = ["medical", "general", "coding", "coder", "coders", "billing", "and", "of", "the", "in", "with", "specialist", "senior", "junior"];
const words = (s) => keyOf(s).split(/[^a-z0-9]+/).filter((w) => w.length > 1);

/** Does this text (an interviewer's expertise, a job's specialty) cover the specialty? "Inpatient coding, audit" covers "Inpatient Coding". */
export function coversSpecialty(text, specialty) {
  const t = keyOf(text); const s = keyOf(specialty);
  if (!t || !s || s === keyOf(NONE)) return false;
  if (t.includes(s)) return true;
  const have = words(t); const want = words(s);
  const special = want.filter((w) => !COMMON.includes(w));
  return special.length > 0 && special.every((w) => have.includes(w));
}

export function specialtyWork(data, jobs = []) {
  const groups = new Map();
  const group = (name) => {
    const k = keyOf(name) || keyOf(NONE);
    if (!groups.has(k)) groups.set(k, { key: k, name: String(name || "").trim() || NONE, waiting: [], candidates: [], jobs: [] });
    return groups.get(k);
  };
  (data?.candidates || []).forEach((c) => group(c.specialty).candidates.push(c));
  (data?.waitingApplicants || []).forEach((c) => group(c.specialty).waiting.push(c));
  jobs.filter((j) => j.published && !j.closedAt).forEach((j) => {
    const spec = [].concat(j.fields?.specialty || []).join(", ").trim();
    if (!spec) return;
    const hits = [...groups.values()].filter((g) => coversSpecialty(spec, g.name));
    (hits.length ? hits : [group(spec)]).forEach((g) => g.jobs.push(j));
  });
  const members = (data?.members || []).filter((m) => m.active !== false);
  return [...groups.values()].map((g) => {
    const scores = g.candidates.flatMap((c) => (c.recommendations || []).map((r) => r.pct)).filter((x) => Number.isFinite(x));
    return {
      ...g,
      needInterviewer: g.candidates.filter((c) => c.needsInterviewer),
      inProcess: g.candidates.filter((c) => !["rejected", "hold", "offered"].includes(c.stage)),
      interviewed: g.candidates.filter((c) => (c.recommendations || []).length).length,
      selected: g.candidates.filter((c) => c.stage === "offered" || /^selected|^offer/i.test(c.outcome || "")).length,
      average: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
      interviewers: members.filter((m) => coversSpecialty(m.expertise, g.name)),
    };
  }).sort((a, b) => b.needInterviewer.length - a.needInterviewer.length || b.waiting.length - a.waiting.length || b.inProcess.length - a.inProcess.length || a.name.localeCompare(b.name));
}

/** Interviewers who can take this candidate's round now, with those who know the specialty first. */
export function interviewersFor(candidate, members, specialty) {
  return (members || [])
    .filter((m) => m.active !== false && (!m.rounds?.length || m.rounds.includes(candidate.activeRound)))
    .map((m) => ({ ...m, match: coversSpecialty(m.expertise, specialty), full: m.limit > 0 && m.allocated >= m.limit }))
    .sort((a, b) => Number(a.full) - Number(b.full) || Number(b.match) - Number(a.match) || (a.pendingFeedback || 0) - (b.pendingFeedback || 0));
}
