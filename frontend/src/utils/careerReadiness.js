import { isExperiencedCandidate, isStage6Optional, isLiveChartExemptDomain } from "../data/wizardStages";

// Career Readiness (fresher stages 4-6, done from the dashboard after Initial Registration).
// Keep in sync with backend/utils/careerReadiness.js. Skipped stages never count as done.
export const CAREER_READINESS_LABEL = "Career Readiness for Freshers";
export const CAREER_READINESS_LABEL_EXPERIENCED = "Career Readiness";

// Experienced candidates unlock jobs through Work Experience: Employment Timeline (passport stage 3) and
// RCM Domain & Technical Expertise (stage 4). `completed` is the passport's completed-stage list.
export function experiencedJobAccess(completed) {
  const done = new Set(Array.isArray(completed) ? completed : []);
  const items = [
    { key: "timeline", stage: 3, label: "Employment Timeline", required: true, done: done.has(3) },
    { key: "domain", stage: 4, label: "RCM Domain & Technical Expertise", required: true, done: done.has(4) },
  ];
  const missing = items.filter((i) => !i.done);
  return { gated: true, items, total: items.length, completed: items.length - missing.length, missing: missing.map((i) => i.label), complete: missing.length === 0 };
}

export function careerReadinessStatus(candidate) {
  const c = candidate || {};
  const experienced = isExperiencedCandidate(c);
  const stage6Optional = isStage6Optional(c);
  const done = Array.isArray(c.completedStages) ? c.completedStages : [];
  const s4 = c.stage4 || {};
  const s5 = c.stage5 || {};
  const s6 = c.stage6 || {};

  const items = [
    { key: "assessment", stage: 4, label: "Assessment", required: !experienced, done: done.includes(4) && !s4.skipped },
    { key: "video", stage: 5, label: "Communication & Video", required: !experienced, done: done.includes(5) && !s5.skipped },
    {
      key: "live",
      stage: 6,
      label: isLiveChartExemptDomain(c) ? "Practice Activity" : "Live Chart",
      required: !experienced && !stage6Optional,
      done: (done.includes(6) && !s6.skipped) || Number(s6.totalCharts || 0) > 0,
    },
  ];
  const gated = !experienced;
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
