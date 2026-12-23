// 23 Dec: the interviewer sees when the candidate joins and then joins the interview room (joining starts the clock)
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");

jest.mock("../models/Application");
jest.mock("../models/Candidate");
jest.mock("../models/Company");
jest.mock("../models/CompanyUser");
jest.mock("../models/Notification");
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn(), wrapEmailTemplate: (t, b) => b }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
let mockUser;
jest.mock("../middleware/auth", () => ({
  requireCompanyAuth: (req, _res, next) => { req.companyId = "c1"; req.companyUser = mockUser; next(); },
  requireAuth: (req, _res, next) => { req.candidateId = "cand1"; next(); },
  signToken: () => "t",
}));

const Application = require("../models/Application");
const CompanyUser = require("../models/CompanyUser");
const { companyRouter, candidateRouter } = require("../routes/hiring");
const app = express();
app.use(express.json());
app.use("/company", companyRouter);
app.use("/candidate", candidateRouter);

const ID = "64b000000000000000000a01", HR = "64b000000000000000000b01";
const q = (v) => Object.assign(Promise.resolve(v), { select: () => q(v), lean: () => q(v), sort: () => q(v), populate: () => q(v) });
let doc;
beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { _id: HR, name: "Meena", role: "hr_member" };
  doc = {
    _id: ID, companyId: "c1", candidateId: { _id: "cand1", email: "a@x.in", stage1: { fullName: "Asha" } },
    hiring: { stage: "hr", audit: [], hr: { hrId: HR, interview: { mode: "virtual", meetingLink: "https://x.com/a", scheduledAt: new Date().toISOString() } } },
    markModified: jest.fn(), save: jest.fn().mockResolvedValue(),
  };
  Application.findOne = jest.fn(() => q(doc));
  Application.find = jest.fn(() => q([doc]));
  CompanyUser.updateMany = jest.fn().mockResolvedValue({});
});

test("when the candidate joins, the HR executive is told once", async () => {
  const res = await request(app).post(`/candidate/interviews/${ID}/join`).send({ round: "hr" });
  expect(res.status).toBe(200);
  expect(doc.hiring.hr.joinedAt).toBeTruthy();
  await request(app).post(`/candidate/interviews/${ID}/join`).send({ round: "hr" });
  expect(CompanyUser.updateMany).toHaveBeenCalledTimes(1);
  const [who, change] = CompanyUser.updateMany.mock.calls[0];
  expect(who._id.$in).toEqual([HR]);
  expect(change.$push.inbox.$each[0].message).toMatch(/Asha is in the HR interview room/);
});
test("joining the room starts the clock and marks HR as joined; ending stops it", async () => {
  const join = await request(app).post(`/company/applications/${ID}/interview-timer`).send({ action: "join" });
  expect(join.status).toBe(200);
  expect(doc.hiring.hr.panelJoinedAt).toBeTruthy();
  const started = doc.hiring.interviewTimes[0].startedAt;
  await request(app).post(`/company/applications/${ID}/interview-timer`).send({ action: "join" });
  expect(doc.hiring.interviewTimes).toHaveLength(1);
  expect(doc.hiring.interviewTimes[0].startedAt).toBe(started);
  const end = await request(app).post(`/company/applications/${ID}/interview-timer`).send({ action: "end" });
  expect(end.body.time.endedAt).toBeTruthy();
});
test("only the HR executive can join as the interviewer", async () => {
  mockUser = { _id: "x", name: "Rec", role: "recruiter" };
  expect((await request(app).post(`/company/applications/${ID}/interview-timer`).send({ action: "join" })).status).toBe(403);
});
