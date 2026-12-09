const A = require("../utils/assessments");

const q = (over = {}) => ({ question: "What does CPT stand for?", options: ["Current Procedural Terminology", "Care Plan Template"], correct: 0, ...over });

test("a valid assessment is accepted and cleaned", () => {
  const r = A.validateAssessment({ title: "  Coding   basics ", type: "technical", durationMin: "30", cutoffPct: 65, maxMarks: 50, retakePolicy: { allowed: true, maxAttempts: 3 }, questions: [q()] }, { requireQuestions: true });
  expect(r.ok).toBe(true);
  expect(r.data.title).toBe("Coding basics");
  expect(r.data.durationMin).toBe(30);
  expect(r.data.retakePolicy).toEqual({ allowed: true, maxAttempts: 3 });
  expect(r.data.questions[0].topic).toBe("General");
});

test.each([
  [{ title: "ab" }, /name/],
  [{ type: "essay" }, /Technical, Communication/],
  [{ durationMin: 2 }, /Duration/],
  [{ cutoffPct: 101 }, /Passing score/],
  [{ retakePolicy: { maxAttempts: 9 } }, /attempts/],
  [{ questions: [q({ options: ["only one"] })] }, /2 to 6/],
  [{ questions: [q({ correct: 5 })] }, /correct answer/],
  [{ questions: [q({ question: "no" })] }, /write the question/],
])("invalid input %# is refused", (body, msg) => {
  const r = A.validateAssessment(body);
  expect(r.ok).toBe(false);
  expect(r.message).toMatch(msg);
});

test("questions are required when creating", () => {
  expect(A.validateAssessment({ title: "Abc", questions: [] }, { requireQuestions: true }).ok).toBe(false);
});

test("result row shows score, percentage, result, attempts and evaluation status", () => {
  const app = { _id: "a1", candidateId: { _id: "c1", stage1: { fullName: "Asha" } }, hiring: { exam: { examId: "e1", title: "Coding", completedAt: "2026-12-01", score: 80, cutoffPct: 65, passed: true, attempt: 2 } } };
  const r = A.resultRow(app, { maxMarks: 50, type: "communication" });
  expect(r).toMatchObject({ candidate: "Asha", assessment: "Coding", score: 40, maxMarks: 50, percentage: 80, result: "Passed", attempts: 2, evaluation: "Pending evaluation", type: "communication" });
  app.hiring.exam.evaluatedAt = "2026-12-02";
  expect(A.resultRow(app).evaluation).toBe("Evaluated");
  expect(A.resultRow({ hiring: {} })).toBeNull();
});

test("retake rules: failed, allowed, attempts left, no duplicate request", () => {
  const exam = { retakePolicy: { allowed: true, maxAttempts: 2 } };
  const done = { completedAt: "x", passed: false, attempt: 1 };
  expect(A.canRequestRetake(exam, done).ok).toBe(true);
  expect(A.canRequestRetake(exam, { ...done, passed: true }).ok).toBe(false);
  expect(A.canRequestRetake(exam, { ...done, attempt: 2 }).message).toMatch(/all 2 attempts/);
  expect(A.canRequestRetake({ retakePolicy: { allowed: false } }, done).message).toMatch(/does not allow/);
  expect(A.canRequestRetake(exam, { ...done, retakeRequest: { status: "pending" } }).message).toMatch(/already waiting/);
  expect(A.canRequestRetake(exam, { startedAt: "x" }).ok).toBe(false);
});

test("approving a retake keeps the old attempt in history and starts attempt 2", () => {
  const h = { exam: { title: "Coding", score: 40, passed: false, completedAt: "2026-12-01", attempt: 1, retakeRequest: { status: "pending", reason: "net issue" } } };
  const e = A.resetForRetake(h, { _id: "e1", title: "Coding", source: "private", durationMin: 30, cutoffPct: 65 }, "2027-01-01T00:00:00Z", new Date("2026-12-08"));
  expect(e.attempt).toBe(2);
  expect(e.status).toBe("allocated");
  expect(e.completedAt).toBeUndefined();
  expect(h.examHistory).toHaveLength(1);
  expect(h.examHistory[0]).toMatchObject({ attempt: 1, score: 40 });
  expect(e.retakeRequest.status).toBe("approved");
});

test("only a panel member with the Assessment responsibility can evaluate assessments", () => {
  expect(A.isAssessmentEvaluator({ role: "panel_member", responsibility: "Assessment" })).toBe(true);
  expect(A.isAssessmentEvaluator({ role: "panel_member", responsibility: "assessment evaluator" })).toBe(true);
  expect(A.isAssessmentEvaluator({ role: "panel_member", responsibility: "Technical" })).toBe(false);
  expect(A.isAssessmentEvaluator({ role: "recruiter", responsibility: "Assessment" })).toBe(false);
  expect(A.isAssessmentEvaluator(null)).toBe(false);
});

test("a result row carries who evaluated it and their remarks", () => {
  const app = { _id: "a1", candidateId: { _id: "c1", email: "x@y.com", stage1: { fullName: "Asha" } }, hiring: { exam: { title: "CPC", completedAt: "2026-01-01", score: 80, passed: true, evaluatedAt: "2026-01-02", evaluatedBy: "Ravi", evaluationRemarks: "Good" } } };
  const r = A.resultRow(app, { maxMarks: 50 });
  expect(r).toMatchObject({ candidate: "Asha", evaluation: "Evaluated", evaluatedBy: "Ravi", remarks: "Good", score: 40, result: "Passed" });
});

test("only assessments taken outside Talentera are scored by the panel evaluator", () => {
  expect(A.panelScorable({ source: "manual" })).toBe(true);
  expect(A.panelScorable({ source: "integration" })).toBe(true);
  expect(A.panelScorable({ source: "integration:mettl" })).toBe(true);
  expect(A.panelScorable({ source: "talentera" })).toBe(false);
  expect(A.panelScorable({ source: "private" })).toBe(false);
  expect(A.panelScorable(null)).toBe(false);
});
