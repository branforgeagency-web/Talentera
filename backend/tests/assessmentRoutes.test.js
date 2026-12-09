process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");

jest.mock("../models/Application");
jest.mock("../models/Candidate");
jest.mock("../models/Company");
jest.mock("../models/College");
jest.mock("../models/Job");
jest.mock("../models/HiringExam");
jest.mock("../models/HiringSetup");
jest.mock("../models/CompanyUser");
jest.mock("../models/Notification");
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn().mockResolvedValue({}), wrapEmailTemplate: (t, b) => b }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
let mockUser = { _id: "u1", name: "Admin", role: "branch_admin" };
jest.mock("../middleware/auth", () => ({
  requireCompanyAuth: (req, res, next) => { req.companyId = "c1"; req.companyUser = mockUser; next(); },
  requireAuth: (req, res, next) => { req.candidateId = "cand1"; next(); },
  signToken: () => "t",
}));

const Application = require("../models/Application");
const HiringExam = require("../models/HiringExam");
const HiringSetup = require("../models/HiringSetup");
const Company = require("../models/Company");
const Candidate = require("../models/Candidate");
const Notification = require("../models/Notification");
const CompanyUser = require("../models/CompanyUser");
const { companyRouter, candidateRouter } = require("../routes/hiring");
const panelRouter = require("../routes/panelAccess");

const app = express();
app.use(express.json());
app.use("/api/company/hiring", panelRouter);
app.use("/api/company/hiring", companyRouter);
app.use("/api/candidate/hiring", candidateRouter);

const OID = "64b000000000000000000a01";
const EXAM_ID = "64b000000000000000000e01";
const found = (arr) => ({ populate: () => ({ sort: async () => arr, then: (r) => r(arr) }), sort: async () => arr, then: (r) => r(arr), select: () => ({ lean: async () => arr }), lean: async () => arr });
const failedApp = (over = {}) => ({
  _id: OID, companyId: "c1", jobId: "J1", candidateId: { _id: "cand1", email: "a@x.in", stage1: { fullName: "Asha" } },
  hiring: { stage: "rejected", audit: [], rejection: { round: "exam", reason: "low" }, exam: { examId: EXAM_ID, title: "CPC basics", source: "private", completedAt: "2026-12-01T10:00:00Z", score: 40, passed: false, cutoffPct: 65, attempt: 1, retakeRequest: { status: "pending", requestedAt: "2026-12-02T10:00:00Z", reason: "Network dropped" } } },
  markModified: jest.fn(), save: jest.fn().mockResolvedValue(), ...over,
});
const examDoc = (over = {}) => ({ _id: EXAM_ID, companyId: "c1", title: "CPC basics", source: "private", durationMin: 30, cutoffPct: 65, maxMarks: 100, active: true, retakePolicy: { allowed: true, maxAttempts: 2 }, questions: [], ...over });
const future = () => new Date(Date.now() + 3 * 86400000).toISOString();

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { _id: "u1", name: "Admin", role: "branch_admin" };
  Company.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ companyName: "Acme" }) }) });
  Candidate.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ email: "a@x.in", stage1: { fullName: "Asha" } }) }) });
  Notification.create = jest.fn().mockResolvedValue({});
  HiringSetup.findOne = jest.fn().mockResolvedValue({ integrationKey: "k", panels: [], jobConfigs: {}, save: jest.fn().mockResolvedValue(), markModified: jest.fn(), toObject() { return { ...this }; } });
});

describe("retake requests", () => {
  test("approve needs a deadline in the future", async () => {
    Application.find = jest.fn().mockReturnValue(found([failedApp()]));
    HiringExam.findOne = jest.fn().mockResolvedValue(examDoc());
    const r1 = await request(app).post(`/api/company/hiring/applications/${OID}/retake`).send({ action: "approve" });
    expect(r1.status).toBe(400);
    const r2 = await request(app).post(`/api/company/hiring/applications/${OID}/retake`).send({ action: "approve", deadline: "2020-01-01T00:00:00Z" });
    expect(r2.status).toBe(400);
  });

  test("approve puts the candidate back in the assessment round on attempt 2", async () => {
    const doc = failedApp();
    Application.find = jest.fn().mockReturnValue(found([doc]));
    HiringExam.findOne = jest.fn().mockResolvedValue(examDoc());
    const res = await request(app).post(`/api/company/hiring/applications/${OID}/retake`).send({ action: "approve", deadline: future(), note: "Try again" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "approved", attempt: 2 });
    expect(doc.hiring.stage).toBe("exam");
    expect(doc.hiring.rejection).toBeUndefined();
    expect(doc.hiring.exam.completedAt).toBeUndefined();
    expect(doc.hiring.examHistory).toHaveLength(1);
    expect(doc.save).toHaveBeenCalled();
  });

  test("approve is refused while the assessment is switched off", async () => {
    Application.find = jest.fn().mockReturnValue(found([failedApp()]));
    HiringExam.findOne = jest.fn().mockResolvedValue(examDoc({ active: false }));
    const res = await request(app).post(`/api/company/hiring/applications/${OID}/retake`).send({ action: "approve", deadline: future() });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/switched off/);
  });

  test("a job's own assessment pass mark is used on the retake", async () => {
    const doc = failedApp();
    Application.find = jest.fn().mockReturnValue(found([doc]));
    HiringExam.findOne = jest.fn().mockResolvedValue(examDoc());
    HiringSetup.findOne = jest.fn().mockResolvedValue({ integrationKey: "k", jobConfigs: { J1: { examCutoffPct: 80 } } });
    await request(app).post(`/api/company/hiring/applications/${OID}/retake`).send({ action: "approve", deadline: future() });
    expect(doc.hiring.exam.cutoffPct).toBe(80);
  });

  test("decline keeps the rejection and tells the candidate", async () => {
    const doc = failedApp();
    Application.find = jest.fn().mockReturnValue(found([doc]));
    const res = await request(app).post(`/api/company/hiring/applications/${OID}/retake`).send({ action: "reject", note: "Policy" });
    expect(res.status).toBe(200);
    expect(doc.hiring.exam.retakeRequest.status).toBe("rejected");
    expect(doc.hiring.stage).toBe("rejected");
  });

  test("nothing to decide when there is no pending request", async () => {
    const doc = failedApp(); doc.hiring.exam.retakeRequest = null;
    Application.find = jest.fn().mockReturnValue(found([doc]));
    const res = await request(app).post(`/api/company/hiring/applications/${OID}/retake`).send({ action: "reject" });
    expect(res.status).toBe(400);
  });

  test("the candidate can request a retake once after failing, not twice", async () => {
    const doc = failedApp(); doc.hiring.exam.retakeRequest = null;
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    HiringExam.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => examDoc() }) });
    const r1 = await request(app).post(`/api/candidate/hiring/exams/${OID}/retake-request`).send({ reason: "Power cut" });
    expect(r1.status).toBe(200);
    expect(doc.hiring.exam.retakeRequest).toMatchObject({ status: "pending", reason: "Power cut" });
    expect(Notification.create).toHaveBeenCalled();
    const r2 = await request(app).post(`/api/candidate/hiring/exams/${OID}/retake-request`).send({});
    expect(r2.status).toBe(400);
  });

  test("a candidate who passed cannot ask for a retake", async () => {
    const doc = failedApp(); doc.hiring.exam.retakeRequest = null; doc.hiring.exam.passed = true;
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    HiringExam.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => examDoc() }) });
    const res = await request(app).post(`/api/candidate/hiring/exams/${OID}/retake-request`).send({});
    expect(res.status).toBe(400);
  });
});

describe("assessment configuration", () => {
  test("a technical assessment needs questions", async () => {
    const res = await request(app).post("/api/company/hiring/assessments").send({ title: "Coding test", type: "technical", questions: [] });
    expect(res.status).toBe(400);
  });
  test("a communication assessment can be created without questions", async () => {
    HiringExam.create = jest.fn().mockResolvedValue({ _id: EXAM_ID });
    const res = await request(app).post("/api/company/hiring/assessments").send({ title: "Spoken English", type: "communication", durationMin: 20, cutoffPct: 60, maxMarks: 50 });
    expect(res.status).toBe(201);
    expect(HiringExam.create.mock.calls[0][0]).toMatchObject({ type: "communication", maxMarks: 50, source: "manual", companyId: "c1" });
  });
  test("bad numbers are rejected with a clear message", async () => {
    const res = await request(app).post("/api/company/hiring/assessments").send({ title: "Spoken English", type: "communication", cutoffPct: 500 });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Passing score/);
  });
  test("results list shows score, percentage, result and evaluation status", async () => {
    HiringExam.find = jest.fn().mockReturnValue({ select: () => ({ lean: async () => [{ _id: EXAM_ID, title: "CPC basics", type: "technical", maxMarks: 50 }] }) });
    Application.find = jest.fn().mockReturnValue(found([failedApp()]));
    const res = await request(app).get("/api/company/hiring/assessments/results");
    expect(res.status).toBe(200);
    expect(res.body.rows[0]).toMatchObject({ candidate: "Asha", assessment: "CPC basics", percentage: 40, score: 20, maxMarks: 50, result: "Failed", attempts: 1, evaluation: "Pending evaluation", retake: "pending" });
    expect(res.body.summary).toMatchObject({ total: 1, failed: 1 });
  });
  test("an assessment that is switched off cannot be allocated", async () => {
    HiringExam.findOne = jest.fn().mockResolvedValue(examDoc({ active: false }));
    const res = await request(app).post(`/api/company/hiring/exams/${EXAM_ID}/allocate`).send({ all: true, deadline: future() });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/switched off/);
  });
});

describe("round order and per-job setup", () => {
  test("round order cannot change while candidates are in an interview round", async () => {
    Application.countDocuments = jest.fn().mockResolvedValue(3);
    const res = await request(app).put("/api/company/hiring/setup").send({ roundOrder: "hr_first" });
    expect(res.status).toBe(409);
  });
  test("round order saves when nobody is in an interview round", async () => {
    Application.countDocuments = jest.fn().mockResolvedValue(0);
    Application.find = jest.fn().mockReturnValue(found([]));
    const setup = { integrationKey: "k", panels: [], save: jest.fn().mockResolvedValue(), markModified: jest.fn() };
    HiringSetup.findOne = jest.fn().mockResolvedValue(setup);
    const res = await request(app).put("/api/company/hiring/setup").send({ roundOrder: "hr_first" });
    expect(res.status).toBe(200);
    expect(setup.roundOrder).toBe("hr_first");
  });
  test("an invalid round order is refused", async () => {
    const res = await request(app).put("/api/company/hiring/setup").send({ roundOrder: "sideways" });
    expect(res.status).toBe(400);
  });
  test("a job can have its own workflow and pass marks, and be reset", async () => {
    const setup = { integrationKey: "k", panels: [], jobConfigs: {}, save: jest.fn().mockResolvedValue(), markModified: jest.fn(), toObject() { return { jobConfigs: this.jobConfigs }; } };
    HiringSetup.findOne = jest.fn().mockResolvedValue(setup);
    Application.countDocuments = jest.fn().mockResolvedValue(0);
    const r1 = await request(app).put("/api/company/hiring/setup/job/J1").send({ workflow: { exam: false, technical: true, hr: true }, roundOrder: "hr_first", technicalCutoffPct: 75, hrDurationMin: 40 });
    expect(r1.status).toBe(200);
    expect(setup.jobConfigs.J1).toMatchObject({ roundOrder: "hr_first", technicalCutoffPct: 75, hrDurationMin: 40, workflow: { exam: false, technical: true, hr: true } });
    const r2 = await request(app).delete("/api/company/hiring/setup/job/J1");
    expect(r2.status).toBe(200);
    expect(setup.jobConfigs.J1).toBeUndefined();
  });
  test("a job needs at least one round and sane numbers", async () => {
    const r1 = await request(app).put("/api/company/hiring/setup/job/J1").send({ workflow: { exam: false, technical: false, hr: false } });
    expect(r1.status).toBe(400);
    const r2 = await request(app).put("/api/company/hiring/setup/job/J1").send({ hrCutoffPct: 900 });
    expect(r2.status).toBe(400);
    const r3 = await request(app).put("/api/company/hiring/setup/job/bad.id").send({});
    expect(r3.status).toBe(400);
  });
});

describe("panel assessment evaluator", () => {
  const panelAsm = (over = {}) => ({
    _id: OID, companyId: "c1", jobId: "J1", candidateId: { _id: "cand1", email: "a@x.in", stage1: { fullName: "Asha" } },
    hiring: { stage: "exam", audit: [], exam: { examId: EXAM_ID, title: "Spoken English", source: "manual", allocatedAt: "2026-12-01T10:00:00Z", cutoffPct: 60, durationMin: 20 } },
    markModified: jest.fn(), save: jest.fn().mockResolvedValue(), ...over,
  });
  const asEvaluator = () => { mockUser = { _id: "m1", name: "Ravi", role: "panel_member", responsibility: "Assessment" }; };

  test("a technical-round panel member cannot reach assessment evaluation", async () => {
    mockUser = { _id: "m2", name: "Dev", role: "panel_member", responsibility: "Technical" };
    const res = await request(app).get("/api/company/hiring/panel/assessments");
    expect(res.status).toBe(403);
  });
  test("the evaluator sees conduct vs to-evaluate rows", async () => {
    asEvaluator();
    const done = panelAsm({ _id: "64b000000000000000000a02" }); done.hiring.exam = { ...done.hiring.exam, source: "private", completedAt: "2026-12-02T10:00:00Z", score: 80, passed: true };
    Application.find = jest.fn().mockReturnValue({ populate: () => ({ lean: async () => [panelAsm(), done] }) });
    HiringExam.find = jest.fn().mockReturnValue({ select: () => ({ lean: async () => [{ _id: EXAM_ID, title: "Spoken English", type: "communication", maxMarks: 50 }] }) });
    const res = await request(app).get("/api/company/hiring/panel/assessments");
    expect(res.status).toBe(200);
    expect(res.body.rows).toHaveLength(2);
    expect(res.body.rows[0]).toMatchObject({ scorable: false, status: "Completed", evaluation: "Pending evaluation" }); // needs sign-off first
    expect(res.body.rows[1]).toMatchObject({ scorable: true, status: "Scheduled" });
    expect(res.body.pending).toBe(2);
  });
  test("start marks a manual assessment In progress", async () => {
    asEvaluator();
    const doc = panelAsm();
    Application.findOne = jest.fn().mockResolvedValue(doc);
    const res = await request(app).post(`/api/company/hiring/panel/assessments/${OID}/start`).send({});
    expect(res.status).toBe(200);
    expect(doc.hiring.exam.startedAt).toBeTruthy();
    expect(doc.hiring.exam.conductedBy).toBe("Ravi");
  });
  test("an assessment the candidate takes on Talentera cannot be started or scored by the panel", async () => {
    asEvaluator();
    const doc = panelAsm(); doc.hiring.exam.source = "private";
    Application.findOne = jest.fn().mockResolvedValue(doc);
    const r1 = await request(app).post(`/api/company/hiring/panel/assessments/${OID}/start`).send({});
    expect(r1.status).toBe(400);
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    const r2 = await request(app).post(`/api/company/hiring/panel/assessments/${OID}/submit`).send({ marks: 40, remarks: "ok fine" });
    expect(r2.status).toBe(400);
  });
  test("submit needs marks within the maximum and remarks", async () => {
    asEvaluator();
    const doc = panelAsm();
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    HiringExam.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ maxMarks: 50 }) }) });
    expect((await request(app).post(`/api/company/hiring/panel/assessments/${OID}/submit`).send({ marks: 70, remarks: "great" })).status).toBe(400);
    expect((await request(app).post(`/api/company/hiring/panel/assessments/${OID}/submit`).send({ marks: 40 })).status).toBe(400);
  });
  test("submit scores the assessment, signs it off and moves a passing candidate on", async () => {
    asEvaluator();
    const doc = panelAsm();
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    HiringExam.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ maxMarks: 50 }) }) });
    const res = await request(app).post(`/api/company/hiring/panel/assessments/${OID}/submit`).send({ marks: 40, remarks: "Clear and confident" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ score: 80, passed: true });
    const e = doc.hiring.exam;
    expect(e).toMatchObject({ completedAt: expect.any(String), score: 80, passed: true, evaluatedBy: "Ravi", evaluationRemarks: "Clear and confident", marks: 40, maxMarks: 50 });
    expect(doc.hiring.stage).toBe("technical");
  });
  test("a failing mark rejects politely and keeps the retake path open", async () => {
    asEvaluator();
    const doc = panelAsm();
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    HiringExam.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ maxMarks: 100 }) }) });
    const res = await request(app).post(`/api/company/hiring/panel/assessments/${OID}/submit`).send({ marks: 20, remarks: "Struggled to answer" });
    expect(res.status).toBe(200);
    expect(res.body.passed).toBe(false);
    expect(doc.hiring.stage).toBe("rejected");
  });
});

describe("panel Start Interview", () => {
  const interview = (over = {}) => ({
    _id: OID, companyId: "c1", jobId: "J1", candidateId: { _id: "cand1", stage1: { fullName: "Asha" } },
    hiring: { stage: "technical", audit: [], technical: { panelId: "p1", assignedMemberIds: ["m1"] }, panelFeedback: [] },
    markModified: jest.fn(), save: jest.fn().mockResolvedValue(), ...over,
  });
  test("an allocated member starts the interview once; the start time is kept", async () => {
    mockUser = { _id: "m1", name: "Ravi", role: "panel_member", responsibility: "Technical" };
    const doc = interview();
    Application.findOne = jest.fn().mockResolvedValue(doc);
    const r1 = await request(app).post(`/api/company/hiring/panel/${OID}/start`).send({});
    expect(r1.status).toBe(200);
    expect(r1.body.interviewStatus).toBe("In Progress");
    const at = doc.hiring.technical.panelStarts.m1;
    expect(at).toBeTruthy();
    const r2 = await request(app).post(`/api/company/hiring/panel/${OID}/start`).send({});
    expect(r2.body.startedAt).toBe(at);
  });
  test("a member who is not allocated cannot start it", async () => {
    mockUser = { _id: "m9", name: "Other", role: "panel_member", responsibility: "Technical" };
    Application.findOne = jest.fn().mockResolvedValue(interview());
    const res = await request(app).post(`/api/company/hiring/panel/${OID}/start`).send({});
    expect(res.status).toBe(403);
  });
  test("after feedback is submitted the interview shows Completed", async () => {
    mockUser = { _id: "m1", name: "Ravi", role: "panel_member", responsibility: "Technical" };
    const doc = interview(); doc.hiring.panelFeedback = [{ memberId: "m1", round: "technical" }];
    Application.findOne = jest.fn().mockResolvedValue(doc);
    const res = await request(app).post(`/api/company/hiring/panel/${OID}/start`).send({});
    expect(res.body.interviewStatus).toBe("Completed");
  });
});
