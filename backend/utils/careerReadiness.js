/**
 * Career Readiness (fresher stages 4-6, completed from the dashboard after Initial Registration).
 *
 * Job access depends on it: until the required activities are done a fresher only sees job
 * teasers and cannot apply. Skipped stages do NOT count as done.
 *
 * `stage6Optional` / `isExperienced` come from the caller (routes/candidate.js owns those rules).
 * Experienced candidates are gated on their Work Experience instead: jobs unlock once the Employment
 * Timeline (Career Passport stage 3) and the RCM Domain & Technical Expertise (stage 4) are saved.
 */
const EXPERIENCED_REQUIRED = [
  { key: "timeline", stage: 3, label: "Employment Timeline" },
  { key: "domain", stage: 4, label: "RCM Domain & Technical Expertise" },
];

function experiencedReadiness(c) {
  const doneSet = new Set(Array.isArray(c.experienced?.completed) ? c.experienced.completed : []);
  const items = EXPERIENCED_REQUIRED.map((i) => ({ ...i, required: true, done: doneSet.has(i.stage) }));
  const missing = items.filter((i) => !i.done);
  return {
    gated: true,
    items,
    total: items.length,
    completed: items.length - missing.length,
    missing: missing.map((i) => i.label),
    complete: missing.length === 0,
  };
}

function careerReadiness(candidate, { isExperienced = false, stage6Optional = false } = {}) {
  const c = candidate || {};
  const done = Array.isArray(c.completedStages) ? c.completedStages : [];
  const s4 = c.stage4 || {};
  const s5 = c.stage5 || {};
  const s6 = c.stage6 || {};

  if (isExperienced) return experiencedReadiness(c);

  const items = [
    { key: "assessment", stage: 4, label: "Assessment", required: !isExperienced, done: done.includes(4) && !s4.skipped },
    { key: "video", stage: 5, label: "Communication & Video", required: !isExperienced, done: done.includes(5) && !s5.skipped },
    {
      key: "live",
      stage: 6,
      label: stage6Optional ? "Practice Activity" : "Live Chart",
      required: !isExperienced && !stage6Optional,
      done: (done.includes(6) && !s6.skipped) || Number(s6.totalCharts || 0) > 0,
    },
  ];

  const gated = !isExperienced;
  const required = items.filter((i) => i.required);
  const missing = required.filter((i) => !i.done);
  return {
    gated,
    items,
    total: required.length,
    completed: required.filter((i) => i.done).length,
    missing: missing.map((i) => i.label),
    complete: !gated || missing.length === 0,
  };
}

module.exports = { careerReadiness };
