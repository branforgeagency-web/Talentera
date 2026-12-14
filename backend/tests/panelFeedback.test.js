process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";

const request = require("supertest");
const express = require("express");

jest.mock("../models/Application");
jest.mock("../models/CompanyUser");
jest.mock("../models/Company");
jest.mock("../models/HiringSetup");
jest.mock("../models/Notification", () => ({ create: jest.fn().mockResolvedValue({}) }));
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn().mockResolvedValue({}), wrapEmailTemplate: (t, b) => b }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock("../middleware/auth", () => ({
  requireCompanyAuth: (req, res, next) => { req.companyId = "c1"; req.companyUser = { _id: "64b000000000000000000b01", name: "dharsh", role: "panel_member" }; next(); },
}));

const Application = require("../models/Application");
const router = require("../routes/panelAccess");

const app = express();
app.use(express.json());
app.use("/api/company/hiring", router);

const APP_ID = "64b000000000000000000a01";
const ME = "64b000000000000000000b01";
const mkApp = (stage) => ({
  _id: APP_ID, companyId: "c1", candidateId: { stage1: { fullName: "Candidate" } },
  hiring: { stage, audit: [], technical: { assignedMemberIds: [ME], scores: [] }, hr: { assignedMemberIds: [ME], questions: { manual: "Open to contract-to-hire?" } } },
  markModified: jest.fn(), save: jest.fn().mockResolvedValue(),
});
const post = (body) => request(app).post(`/api/company/hiring/panel/${APP_ID}/feedback`).send(body);
const hrCats = {
  salary: { score: 7, currentCtc: 3, expectedCtc: 4, offeredCtc: 3.6, remarks: "ok" },
  relocation: { score: 8, relocation: "yes" }, shift: { score: 6, shift: "any" },
  notice: { score: 9, noticeDays: 15 }, fit: { score: 8 },
};

test("HR round feedback needs marks for every category", async () => {
  Application.findOne = jest.fn().mockReturnValue({ populate: async () => mkApp("hr") });
  const res = await post({ round: "hr", recommendation: "advance", reason: "Looks good", categories: { salary: { score: 7 } }, manual: { score: 5 } });
  expect(res.status).toBe(400);
  expect(res.body.message).toMatch(/marks/i);
});

test("HR round feedback stores the scorecard for the admin without finishing the round", async () => {
  const doc = mkApp("hr");
  Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
  const res = await post({ round: "hr", recommendation: "advance", reason: "Looks good", notes: "n", categories: hrCats, manual: { score: 6, remarks: "yes" } });
  expect(res.status).toBe(200);
  const pa = doc.hiring.hr.panelAssessments;
  expect(pa).toHaveLength(1);
  expect(pa[0]).toMatchObject({ memberName: "dharsh", recommendation: "advance" });
  expect(pa[0].pct).toBeGreaterThan(0);
  expect(pa[0].categories.salary.offeredCtc).toBe(3.6);
  expect(doc.hiring.stage).toBe("hr");
  expect(doc.hiring.hr.decision).toBeUndefined();
});

test("a second HR submission from the same member replaces the first", async () => {
  const doc = mkApp("hr");
  Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
  await post({ round: "hr", recommendation: "hold", reason: "Unsure here", categories: hrCats, manual: { score: 6 } });
  await post({ round: "hr", recommendation: "advance", reason: "Changed my mind", categories: hrCats, manual: { score: 6 } });
  expect(doc.hiring.hr.panelAssessments).toHaveLength(1);
  expect(doc.hiring.hr.panelAssessments[0].recommendation).toBe("advance");
});

test("technical feedback keeps the scoring style and the admin's scorecard record", async () => {
  const doc = mkApp("technical");
  Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
  const scores = { "1) Q one": 10, "2) Q two": 0 };
  const res = await post({ round: "technical", mode: "checklist", scores, recommendation: "hold", reason: "Mixed answers" });
  expect(res.status).toBe(200);
  expect(res.body.feedback.mode).toBe("checklist");
  const row = doc.hiring.technical.scores[0];
  expect(row).toMatchObject({ member: "dharsh", mode: "checklist", pct: 50 });
  expect(row.criteria).toEqual(scores);
});

test("question-and-answer scoring is stored with the candidate's answers", async () => {
  const doc = mkApp("technical");
  Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
  const res = await post({ round: "technical", mode: "qa", scores: { "1) What is ICD-10?": 8 }, qa: [{ q: "What is ICD-10?", a: "x", note: "Answered well", score: 8 }], recommendation: "advance", reason: "Strong" });
  expect(res.status).toBe(200);
  expect(doc.hiring.technical.scores[0].qa[0]).toMatchObject({ q: "What is ICD-10?", note: "Answered well", score: 8 });
});

// ---- my-interviews: candidate name + whether the meeting link is still usable
const HiringSetup = require("../models/HiringSetup");
const listMine = async (doc) => {
  Application.find = jest.fn().mockReturnValue({ populate: async () => [doc] });
  HiringSetup.findOne = jest.fn().mockReturnValue({ lean: async () => ({}) });
  return request(app).get("/api/company/hiring/panel/my-interviews");
};
const withLink = (stage, extra = {}) => {
  const d = mkApp(stage);
  d.candidateId = { email: "ravi.kumar@example.com", stage1: {} };
  d.hiring.hr = { assignedMemberIds: [] }; // this member only interviews the technical round
  d.hiring.technical = { assignedMemberIds: [ME], scores: [], mode: "virtual", meetingLink: "https://meet.example/x", scheduledAt: "2026-12-06T10:00:00Z", ...extra };
  return d;
};

test("a candidate with no profile name is shown by their email name, not just 'Candidate'", async () => {
  const res = await listMine(withLink("technical"));
  expect(res.status).toBe(200);
  expect(res.body.items[0].candidate.name).toBe("ravi.kumar");
});

test("the meeting link is open only while the round is current and not finished", async () => {
  expect((await listMine(withLink("technical"))).body.items[0].schedule.joinOpen).toBe(true);
  expect((await listMine(withLink("hr"))).body.items[0].schedule.joinOpen).toBe(false);
  expect((await listMine(withLink("technical", { interviewCompletedAt: "2026-12-06T11:00:00Z" }))).body.items[0].schedule.joinOpen).toBe(false);
  const mine = withLink("technical"); mine.hiring.panelFeedback = [{ memberId: ME, round: "technical", recommendation: "advance" }];
  expect((await listMine(mine)).body.items[0].schedule.joinOpen).toBe(false);
});

describe("pass-mark flag on panel recommendations", () => {
  const HiringSetup = require("../models/HiringSetup");
  const tech = (v) => ({ round: "technical", recommendation: "advance", reason: "Decent", scores: { A: v, B: v } });
  test("advance below the technical pass mark is flagged for the admin", async () => {
    const a = mkApp("technical");
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => a });
    HiringSetup.findOne = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ technicalCutoffPct: 60 }) }) });
    const res = await post(tech(4));
    expect(res.status).toBe(200);
    expect(res.body.feedback.belowPassMark).toBe(true);
    expect(res.body.feedback.passMark).toBe(60);
    expect(a.hiring.audit.some((x) => /BELOW PASS MARK/.test(JSON.stringify(x)))).toBe(true);
  });
  test("advance at or above the pass mark is not flagged", async () => {
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => mkApp("technical") });
    HiringSetup.findOne = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ technicalCutoffPct: 60 }) }) });
    const res = await post(tech(7));
    expect(res.body.feedback.belowPassMark).toBe(false);
  });
});

describe("panel question bank", () => {
  const HiringSetup = require("../models/HiringSetup");
  test("my-interviews includes 10-question presets per domain", async () => {
    const res = await listMine(withLink("technical"));
    expect(res.status).toBe(200);
    const presets = res.body.questionBankPresets;
    expect(presets["Accounts Receivable"]).toHaveLength(10);
    expect(presets["Medical Coding"]).toHaveLength(10);
    expect(presets["Medical Billing"]).toHaveLength(10);
    expect(presets["Eligibility & Verification"]).toHaveLength(10);
  });

  test("panel member can save reusable checklist & Q&A question bank", async () => {
    const qs = Array.from({ length: 10 }, (_, i) => `AR question ${i + 1}`);
    HiringSetup.findOneAndUpdate = jest.fn().mockReturnValue({ lean: async () => ({ checklistQuestions: qs, qaQuestions: [{ q: "Q1", a: "A1" }] }) });
    const res = await request(app).put("/api/company/hiring/panel/question-bank").send({ checklistQuestions: qs, qaQuestions: [{ q: "Q1", a: "A1" }] });
    expect(res.status).toBe(200);
    expect(res.body.checklistQuestions).toHaveLength(10);
    expect(res.body.qaQuestions[0]).toMatchObject({ q: "Q1", a: "A1" });
  });
});

describe("panel Zoom / meeting link management", () => {
  const Company = require("../models/Company");
  const Notification = require("../models/Notification");
  test("my-interviews falls back to app.interviewMeetingLink when technical.meetingLink is absent", async () => {
    const doc = mkApp("technical");
    doc.interviewMeetingLink = "https://us04web.zoom.us/j/fallback123";
    const res = await listMine(doc);
    expect(res.status).toBe(200);
    expect(res.body.items[0].schedule.meetingLink).toBe("https://us04web.zoom.us/j/fallback123");
  });

  test("panel member can set Zoom link, update shared application record, and notify the student", async () => {
    const doc = mkApp("technical");
    doc.candidateId = { _id: "cand1", email: "student@example.com", stage1: { fullName: "Srujana" } };
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    Company.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ companyName: "Carecode" }) }) });
    const res = await request(app)
      .put(`/api/company/hiring/panel/${APP_ID}/meeting-link`)
      .send({ meetingLink: "https://us04web.zoom.us/j/72764764890?pwd=abc" });
    expect(res.status).toBe(200);
    expect(res.body.meetingLink).toBe("https://us04web.zoom.us/j/72764764890?pwd=abc");
    expect(doc.hiring.technical.meetingLink).toBe("https://us04web.zoom.us/j/72764764890?pwd=abc");
    expect(doc.interviewMeetingLink).toBe("https://us04web.zoom.us/j/72764764890?pwd=abc");
    expect(doc.save).toHaveBeenCalled();
    expect(Notification.create).toHaveBeenCalledWith(expect.objectContaining({
      recipientId: "cand1",
      title: expect.stringContaining("meeting link"),
    }));
  });
});

describe("panel member direct transition from Technical to HR", () => {
  const HiringSetup = require("../models/HiringSetup");
  const Company = require("../models/Company");
  test("POST /panel/:id/feedback with moveToHr:true advances candidate from technical to hr", async () => {
    const doc = mkApp("technical");
    doc.candidateId = { _id: "cand1", email: "s@example.com", stage1: { fullName: "Srujana" } };
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    HiringSetup.findOne = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ technicalCutoffPct: 60, workflow: { exam: true, technical: true, hr: true } }) }) });
    Company.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ companyName: "Carecode" }) }) });
    const res = await post({ round: "technical", recommendation: "advance", reason: "Strong RCM fundamentals", scores: { Technical: 8 }, moveToHr: true });
    expect(res.status).toBe(200);
    expect(res.body.stage).toBe("hr");
    expect(doc.hiring.stage).toBe("hr");
    expect(doc.hiring.technical.decision).toBe("pass");
    expect(doc.save).toHaveBeenCalled();
  });

  test("POST /panel/:id/move-to-hr moves scored candidate directly to hr", async () => {
    const doc = mkApp("technical");
    doc.candidateId = { _id: "cand1", email: "s@example.com", stage1: { fullName: "Srujana" } };
    doc.hiring.technical.scores = [{ member: "dharsh", pct: 80 }];
    doc.hiring.panelFeedback = [{ memberId: ME, memberName: "dharsh", round: "technical", recommendation: "advance", reason: "Good answers" }];
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    HiringSetup.findOne = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ workflow: { exam: true, technical: true, hr: true } }) }) });
    Company.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ companyName: "Carecode" }) }) });
    const res = await request(app).post(`/api/company/hiring/panel/${APP_ID}/move-to-hr`).send({});
    expect(res.status).toBe(200);
    expect(res.body.stage).toBe("hr");
    expect(doc.hiring.stage).toBe("hr");
  });

  test("Technical advance automatically moves candidate to HR and carries over panel assignment when HR is unassigned", async () => {
    const doc = mkApp("technical");
    doc.candidateId = { _id: "cand1", email: "s@example.com", stage1: { fullName: "Srujana" } };
    doc.hiring.hr = { questions: { manual: "Notice period?" } }; // no assignedMemberIds yet
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    HiringSetup.findOne = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ technicalCutoffPct: 60, workflow: { exam: true, technical: true, hr: true } }) }) });
    Company.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ companyName: "Carecode" }) }) });
    const res = await post({ round: "technical", recommendation: "advance", reason: "Cleared technical round", scores: { Technical: 8 } });
    expect(res.status).toBe(200);
    expect(res.body.stage).toBe("hr");
    expect(doc.hiring.stage).toBe("hr");
    expect(doc.hiring.hr.assignedMemberIds).toContain(ME);
  });

  test("HR feedback with moveToApproval:true advances directly to approval stage", async () => {
    const doc = mkApp("hr");
    doc.candidateId = { _id: "cand1", email: "s@example.com", stage1: { fullName: "Srujana" } };
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    HiringSetup.findOne = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ hrCutoffPct: 60, workflow: { exam: true, technical: true, hr: true } }) }) });
    Company.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ companyName: "Carecode" }) }) });
    const res = await post({ round: "hr", recommendation: "advance", reason: "Ready for offer", categories: hrCats, manual: { score: 8 }, moveToApproval: true });
    expect(res.status).toBe(200);
    expect(res.body.stage).toBe("approval");
    expect(doc.hiring.stage).toBe("approval");
    expect(doc.hiring.hr.decision).toBe("hire");
  });
});
