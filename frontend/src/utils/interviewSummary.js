// Everything the company recorded about one candidate, round by round, in one shape for the admin's final decision.
// `a` is an application from GET /company/hiring/overview.
const has = (v) => v !== undefined && v !== null && v !== "";
const RECOMMEND = { advance: "Recommends", hold: "Suggests hold", reject: "Recommends rejection" };
const OPTION = { yes: "Yes", conditional: "With conditions", no: "No", day: "Day", rotational: "Rotational", night: "Night", any: "Any shift" };
const HR_LABEL = { salary: "Salary discussion", relocation: "Relocation", shift: "Shift preference", notice: "Joining / notice period", fit: "Communication and role fit" };

const marksOf = (scores, mode) => Object.entries(scores || {}).map(([label, v]) => ({ label: label.replace(/·/g, "."), value: mode === "checklist" ? (Number(v) > 0 ? "Yes" : "No") : `${v}/10` }));

function interviewer(f) {
  return {
    name: f.memberName || f.member || "Interviewer",
    pct: has(f.pct) ? f.pct : null,
    recommendation: RECOMMEND[f.recommendation] || "",
    tone: f.recommendation || "",
    final: Boolean(f.recommendFinal),
    belowPassMark: Boolean(f.belowPassMark),
    reason: f.reason || "",
    notes: f.notes || "",
    // Q&A interviews keep the question, the interviewer's note and the mark; the other styles keep one mark per criterion
    marks: (f.qa || []).length ? f.qa.map((x) => ({ label: x.q, value: has(x.score) ? `${x.score}/10` : "-", note: x.note || "" })) : marksOf(f.scores || f.criteria, f.mode),
  };
}

function hrMarks(categories = {}, manuals = []) {
  const extra = {
    salary: (c) => [has(c.currentCtc) && `current ${c.currentCtc} LPA`, has(c.expectedCtc) && `expected ${c.expectedCtc} LPA`, has(c.offeredCtc) && `offered ${c.offeredCtc} LPA`].filter(Boolean).join(", "),
    relocation: (c) => OPTION[c.relocation] || "", shift: (c) => OPTION[c.shift] || "", notice: (c) => (has(c.noticeDays) ? (Number(c.noticeDays) ? `${c.noticeDays} days` : "Immediate") : ""), fit: () => "",
  };
  return [
    ...Object.keys(HR_LABEL).filter((id) => categories[id]).map((id) => ({ label: HR_LABEL[id], value: `${categories[id].score}/10`, note: [extra[id](categories[id]), categories[id].remarks].filter(Boolean).join(". ") })),
    ...(manuals || []).map((m) => ({ label: m.question, value: `${m.score}/10`, note: m.remarks || "" })),
  ];
}

export function interviewSummary(a) {
  const rounds = [];
  const feedback = a.panelFeedback || [];
  const ex = a.exam;
  if (ex && (has(ex.score) || ex.completedAt)) {
    rounds.push({
      key: "exam", title: "Assessment", subtitle: ex.title || "", pct: has(ex.score) ? ex.score : null, passMark: ex.cutoffPct || null, at: ex.completedAt || "",
      facts: [has(ex.correct) && ex.total ? `${ex.correct} of ${ex.total} correct` : ""].filter(Boolean),
      marks: (ex.topicBreakdown || []).map((t) => ({ label: t.topic, value: `${t.correct}/${t.total}` })),
      flags: ex.proctorFlags || [], startedAt: ex.startedAt || "", interviewers: [],
    });
  }
  const t = a.technical;
  if (t && (has(t.avgScore) || t.decision)) {
    const fb = feedback.filter((f) => f.round === "technical");
    // an admin fallback score, or a record from before panel logins, exists only in technical.scores
    const rest = (t.scores || []).filter((s) => !fb.some((f) => f.memberName === s.member));
    rounds.push({ key: "technical", title: "Technical round", pct: has(t.avgScore) ? t.avgScore : null, at: t.completedAt || "", facts: [], marks: [], interviewers: [...fb, ...rest].map(interviewer), reason: t.decisionReason || "", notes: t.consensusNotes || "" });
  }
  const extra = new Map();
  [...Object.values(a.customDone || {}), ...(a.customRounds || []), a.custom].filter((c) => c && c.decision).forEach((c) => extra.set(String(c.roundId || c.name), { ...(extra.get(String(c.roundId || c.name)) || {}), ...c }));
  extra.forEach((c, id) => {
    const fb = feedback.filter((f) => f.round === "custom" && String(f.roundId || "") === id);
    rounds.push({ key: `custom-${id}`, title: c.name || "Extra round", pct: has(c.score) ? c.score : has(c.avgScore) ? c.avgScore : null, passMark: c.passMark || c.cutoffPct || null, at: c.completedAt || "", facts: [], marks: [], interviewers: (fb.length ? fb : c.panelScores || []).map(interviewer), reason: c.reason || c.decisionReason || "", notes: c.remarks || "" });
  });
  const hr = a.hr;
  if (hr && (hr.assessment || hr.decision || (hr.panelAssessments || []).length)) {
    const s = hr.assessment || {};
    rounds.push({
      key: "hr", title: "HR round", subtitle: hr.hrName ? `by ${hr.hrName}` : "", pct: has(s.pct) ? s.pct : null, passMark: s.passMark || null, at: hr.completedAt || "", facts: [],
      marks: hrMarks(s.categories, s.manuals || (s.manual ? [s.manual] : [])),
      interviewers: (hr.panelAssessments || []).map((p) => ({ ...interviewer(p), marks: hrMarks(p.categories, p.manuals || (p.manual ? [p.manual] : [])) })),
      reason: hr.decisionReason || "", notes: hr.notes || "", warnings: hr.flags || [],
    });
  }
  return rounds;
}
