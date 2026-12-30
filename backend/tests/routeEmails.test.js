// The emails built inside the routes. A mistake in one is only logged, so each is sent once here and read.
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
jest.mock("../models/Application"); jest.mock("../models/Candidate"); jest.mock("../models/Company"); jest.mock("../models/College"); jest.mock("../models/Job");
jest.mock("../models/HiringExam"); jest.mock("../models/HiringSetup"); jest.mock("../models/CompanyUser"); jest.mock("../models/Employee");
jest.mock("../models/Notification", () => ({ create: jest.fn().mockResolvedValue({}), exists: jest.fn().mockResolvedValue(null) }));
jest.mock("../utils/email", () => ({ ...jest.requireActual("../utils/email"), sendTransactionalEmail: jest.fn().mockResolvedValue({ sent: true }) }));
jest.mock("../utils/sms", () => ({ sendTransactionalSms: jest.fn().mockResolvedValue({}) }));
jest.mock("../utils/academyEvents", () => ({ emitAcademyEvent: jest.fn().mockResolvedValue({}) }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
let mockUser;
jest.mock("../middleware/auth", () => ({
  requireCompanyAuth: (req, _r, n) => { req.companyId = "c1"; req.companyUser = mockUser; n(); }, requireCompanyHead: (_q, _r, n) => n(), requireAuth: (req, _r, n) => { req.candidateId = "x"; n(); }, signToken: () => "t",
}));
const M = (n) => require(`../models/${n}`);
const { sendTransactionalEmail } = require("../utils/email");
const hiring = require("../routes/hiring");
const app = express();
app.use(express.json());
app.use("/h", require("../routes/panelAccess"));
app.use("/h", hiring.companyRouter);
app.use("/c", hiring.candidateRouter);
app.use("/team", require("../routes/companyTeam"));
app.use("/co", require("../routes/company"));

const ID = "64b000000000000000000a01", ME = "64b000000000000000000b01";
const q = (v) => Object.assign(Promise.resolve(v), { select: () => q(v), lean: () => q(v), sort: () => q(v), populate: () => q(v) });
const COMPANY = { _id: "c1", email: "hr@acme.in", companyName: "Acme & Co" };
const ahead = () => new Date(Date.now() + 3 * 86400000).toISOString();
let doc;
const use = (hiringData, over = {}) => { doc = { _id: ID, companyId: "c1", jobId: "J1", status: "interviewing", candidateId: { _id: ID, email: "asha@x.in", stage1: { fullName: "Asha" } }, hiring: { audit: [], ...hiringData }, markModified: jest.fn(), save: jest.fn().mockResolvedValue(), ...over }; };
beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { _id: ME, name: "Meena", role: "branch_admin" };
  M("Application").findOne = jest.fn(() => q(doc)); M("Application").find = jest.fn(() => q([doc])); M("Application").countDocuments = jest.fn().mockResolvedValue(0);
  M("Company").findById = jest.fn(() => q(COMPANY)); M("Company").findOne = jest.fn(() => q(null));
  M("Job").findOne = jest.fn(() => q({ jobId: "J1", fields: { roletitle: "ED Coder" } })); M("Job").find = jest.fn(() => q([]));
  M("CompanyUser").find = jest.fn(() => q([])); M("CompanyUser").findOne = jest.fn(() => q(null)); M("CompanyUser").updateMany = jest.fn().mockResolvedValue({}); M("CompanyUser").countDocuments = jest.fn().mockResolvedValue(0); M("CompanyUser").create = jest.fn(async (d) => d);
  M("HiringSetup").findOne = jest.fn(() => q({ panels: [], hrs: [], jobConfigs: {}, customRounds: [], save: jest.fn(), toObject() { return { ...this }; } }));
});
const mail = (to = "asha@x.in") => {
  const hit = sendTransactionalEmail.mock.calls.map((c) => c[0]).filter((m) => m.to === to);
  expect(hit).toHaveLength(1);
  expect(hit[0].html).toMatch(/^<!DOCTYPE html>/);
  expect(hit[0].html).not.toMatch(/undefined|\[object|NaN|\bnull\b/);
  return hit[0];
};

test("HR interview scheduled", async () => {
  use({ stage: "hr", hr: { hrId: ME, hrName: "Meena" } });
  mockUser = { _id: ME, name: "Meena", role: "hr_member" };
  expect((await request(app).post(`/h/applications/${ID}/hr-schedule`).send({ mode: "virtual", scheduledAt: ahead(), meetingLink: "https://x.com/r" })).status).toBe(200);
  const m = mail();
  for (const t of ["https://x.com/r", "Acme &amp; Co", "Meena", "HR interview", "Hiring Team"]) expect(m.html).toContain(t);
});
test("the panel member books the interview: the candidate gets the link, what to carry and the instructions", async () => {
  use({ stage: "technical", technical: { assignedMemberIds: [ME], assignedMemberNames: ["Tej"] } });
  M("HiringSetup").findOne = jest.fn(() => q({ documentsToCarry: "Aadhaar copy", interviewInstructions: "Keep the camera on" }));
  mockUser = { _id: ME, name: "Tej", role: "panel_member" };
  expect((await request(app).put(`/h/panel/${ID}/schedule`).send({ mode: "virtual", scheduledAt: ahead(), meetingLink: "https://x.com/tej" })).status).toBe(200);
  expect(doc.hiring.technical).toMatchObject({ meetingLink: "https://x.com/tej", status: "scheduled", scheduledByPanel: true });
  const m = mail();
  for (const t of ["https://x.com/tej", "Keep the camera on"]) expect(m.html).toContain(t);
});
test("the HR Manager allocates but cannot set a time, score, or decide the HR round without a scorecard", async () => {
  mockUser = { _id: ME, name: "Dharsh", role: "hr_manager" };
  use({ stage: "hr", hr: { assignedMemberIds: ["x"] } });
  expect((await request(app).post(`/h/applications/${ID}/hr-schedule`).send({ mode: "virtual", scheduledAt: ahead(), meetingLink: "https://x.com/r" })).status).toBe(403);
  expect((await request(app).post(`/h/applications/${ID}/hr-submit`).send({ decision: "hire" })).status).toBe(403);
  expect((await request(app).put(`/co/applications/${ID}/interview-outcome`).send({ outcome: "rescheduled", newTime: ahead() })).status).toBe(403);
  use({ stage: "technical", technical: { assignedMemberIds: ["x"] } });
  expect((await request(app).put(`/h/applications/${ID}/technical-reschedule`).send({ scheduledAt: ahead() })).status).toBe(403);
  expect((await request(app).post(`/h/applications/${ID}/technical-score`).send({ memberName: "x", scores: { a: 5 } })).status).toBe(403);
  expect(doc.save).not.toHaveBeenCalled();
  expect(sendTransactionalEmail).not.toHaveBeenCalled();
});
test("assessment result: candidate and company", async () => {
  use({ stage: "exam", exam: { examId: "e", title: "CPC basics", source: "manual", cutoffPct: 60, allocatedAt: ahead() } });
  M("HiringExam").findOne = jest.fn(() => q({ _id: "e", title: "CPC basics" }));
  const r = await request(app).post(`/h/applications/${ID}/exam-score`).send({ score: 40 });
  expect(r.status).toBe(200);
  expect(mail().html).toMatch(/40%[\s\S]*Below the pass mark/);
  expect(mail("hr@acme.in").html).toMatch(/CPC basics[\s\S]*pass mark 60%/);
});
test("hold", async () => {
  use({ stage: "technical", technical: {} });
  expect((await request(app).post(`/h/applications/${ID}/hold`).send({ reason: "x" })).status).toBe(200);
  expect(mail().html).toMatch(/Application details[\s\S]*On hold[\s\S]*What happens next/);
});
test("candidate answers the offer: the company gets the details", async () => {
  use({ stage: "offered", offer: { status: "sent", role: "ED Coder", ctc: 4, joinDate: ahead(), letterNo: "A/1" } });
  expect((await request(app).post(`/c/offers/${ID}/respond`).send({ accept: true })).status).toBe(200);
  expect(mail("hr@acme.in").html).toMatch(/ED Coder[\s\S]*4 LPA[\s\S]*A\/1[\s\S]*Accepted/);
});
test("panel member shares the meeting link, then moves the candidate on", async () => {
  mockUser = { _id: ME, name: "Arun", role: "panel_member", rounds: [] };
  use({ stage: "technical", technical: { assignedMemberIds: [ME], scores: [] } });
  const r = await request(app).put(`/h/panel/${ID}/meeting-link`).send({ meetingLink: "https://x.com/t" });
  if (r.status === 404) throw new Error("route changed");
  expect(mail().html).toMatch(/https:\/\/x\.com\/t[\s\S]*Arun/);
  sendTransactionalEmail.mockClear();
  await request(app).post(`/h/panel/${ID}/feedback`).send({ round: "technical", scores: { A: 9 }, recommendation: "advance", reason: "Strong coder", moveToHr: true, nextMeetingLink: "https://x.com/hr" });
  expect(mail().html).toMatch(/cleared the <strong>technical round[\s\S]*https:\/\/x\.com\/hr/);
});
test("application status changed by the company", async () => {
  use({ stage: "applied" }, { status: "applied" });
  expect((await request(app).put(`/co/applications/${ID}/status`).send({ status: "rejected", reason: "No openings" })).status).toBe(200);
  expect(mail().html).toMatch(/ED Coder[\s\S]*What you can do next/);
});
test("new team login lists what the role can do", async () => {
  const r = await request(app).post("/team").send({ name: "Bala", email: "bala@x.in", branch: "HQ", role: "panel_member", password: "Secret#123", rounds: ["technical"] });
  expect(r.status).toBeLessThan(300);
  expect(mail("bala@x.in").html).toMatch(/Secret#123[\s\S]*Submit scores/);
});
