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
jest.mock("../middleware/auth", () => ({
  requireCompanyAuth: (req, res, next) => { req.companyId = "c1"; req.companyUser = { _id: "u1", name: "Admin", role: "head_admin" }; next(); },
  requireAuth: (req, res, next) => next(),
  signToken: () => "t",
}));

const Application = require("../models/Application");
const CompanyUser = require("../models/CompanyUser");
const { companyRouter } = require("../routes/hiring");

const app = express();
app.use(express.json());
app.use("/api/company/hiring", companyRouter);

const APP_ID = "64b000000000000000000a01";
const doneInterview = () => ({
  _id: APP_ID, companyId: "c1", candidateId: { stage1: { fullName: "Candidate" } },
  hiring: { stage: "technical", audit: [], technical: { panelId: "p1", joinedAt: "2026-11-26T09:00:00Z", interviewCompletedAt: "2026-11-26T10:00:00Z", scores: [] } },
  markModified: jest.fn(), save: jest.fn().mockResolvedValue(),
});
const score = (memberName) => request(app).post(`/api/company/hiring/applications/${APP_ID}/technical-score`).send({ memberName, mode: "sliders", scores: { "Technical knowledge": 8 } });

beforeEach(() => {
  jest.clearAllMocks();
  CompanyUser.find = jest.fn().mockReturnValue({ select: () => ({ lean: async () => [{ name: "dharsh" }] }) });
});

test("the admin cannot enter or overwrite a score for a panel member who has a login", async () => {
  const doc = doneInterview();
  Application.find = jest.fn().mockReturnValue({ populate: () => ({ sort: async () => [doc] }) });
  const res = await score("Dharsh");
  expect(res.status).toBe(403);
  expect(res.body.message).toMatch(/own Panel Dashboard/);
  expect(doc.hiring.technical.scores).toHaveLength(0);
  expect(doc.save).not.toHaveBeenCalled();
});

// ---- HR round: the panel member's marks are the record; the admin only adds the offer, BGV, reason and decision
const HiringSetup = require("../models/HiringSetup");
const Company = require("../models/Company");
const panelCats = {
  salary: { score: 7, currentCtc: 3, expectedCtc: 4, offeredCtc: null, remarks: "fine" },
  relocation: { score: 8, relocation: "yes", remarks: "" }, shift: { score: 6, shift: "any", remarks: "" },
  notice: { score: 9, noticeDays: 15, remarks: "" }, fit: { score: 8, remarks: "" },
};
const hrApp = () => ({
  _id: APP_ID, companyId: "c1", candidateId: { stage1: { fullName: "Candidate" }, email: "c@x.in", isVerified: true },
  hiring: { stage: "hr", audit: [], hr: { hrName: "Dharsin", panelAssessments: [{ memberId: "m1", memberName: "dharsh", categories: panelCats, manual: null, recommendation: "advance", reason: "good" }] } },
  markModified: jest.fn(), save: jest.fn().mockResolvedValue(),
});

test("HR submit keeps the panel member's marks even if the admin sends different ones", async () => {
  const doc = hrApp();
  Application.find = jest.fn().mockReturnValue({ populate: () => ({ sort: async () => [doc] }) });
  HiringSetup.findOne = jest.fn().mockResolvedValue({ integrationKey: "k", hrCutoffPct: 60 });
  Company.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ companyName: "Acme" }) }) });
  const cheat = Object.fromEntries(Object.keys(panelCats).map((id) => [id, { ...panelCats[id], score: 10, offeredCtc: id === "salary" ? 3.6 : undefined }]));
  const res = await request(app).post(`/api/company/hiring/applications/${APP_ID}/hr-submit`)
    .send({ decision: "hire", categories: cheat, bgvMethod: "digital", decisionReason: "Good fit overall", panelMemberId: "m1" });
  expect(res.status).toBe(200);
  const a = doc.hiring.hr.assessment;
  expect(a.categories.salary.score).toBe(7);
  expect(a.categories.fit.score).toBe(8);
  expect(a.categories.salary.offeredCtc).toBe(3.6);
  expect(a.panelMember).toBe("dharsh");
});
