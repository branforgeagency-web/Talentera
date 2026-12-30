// 28 Dec: an HR-round interviewer can add their own questions during the interview; the HR Manager's dashboard counts
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
jest.mock("../models/Company"); jest.mock("../models/CompanyUser"); jest.mock("../models/Job"); jest.mock("../models/Application"); jest.mock("../models/Notification"); jest.mock("../models/HiringSetup");
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
let mockUser;
jest.mock("../middleware/auth", () => ({ requireCompanyAuth: (req, _r, n) => { req.companyId = "c1"; req.companyUser = mockUser; n(); } }));
const Application = require("../models/Application");
const CompanyUser = require("../models/CompanyUser");
const { HR_CATEGORIES } = require("../utils/hrQuestions");
const q = (v) => { const o = { select: () => o, sort: () => o, populate: () => o, lean: async () => v, then: (a, b) => Promise.resolve(v).then(a, b), catch: (f) => Promise.resolve(v).catch(f) }; return o; };
const app = express();
app.use(express.json());
app.use("/h", require("../routes/panelAccess"));
const categories = Object.fromEntries(HR_CATEGORIES.map((c) => [c.id, { score: 8, ...(c.options ? { [c.fields[0]]: c.options[0] } : {}), ...(c.id === "notice" ? { noticeDays: 0 } : {}) }]));
let doc;
beforeEach(() => {
  mockUser = { _id: "m1", name: "Hari", role: "panel_member", active: true };
  doc = { _id: "a1", companyId: "c1", jobId: "J1", candidateId: { _id: "x", stage1: { fullName: "Asha" }, stage2: { specialty: "IPDRG" } }, hiring: { stage: "hr", hr: { assignedMemberIds: ["m1"], questions: { manualList: ["Prepared one"] } } }, markModified: jest.fn(), save: jest.fn().mockResolvedValue() };
  Application.findOne = jest.fn(() => q(doc)); Application.find = jest.fn(() => q([doc])); Application.countDocuments = jest.fn().mockResolvedValue(4);
  CompanyUser.find = jest.fn(() => q([])); CompanyUser.findOne = jest.fn(() => q(null));
  require("../models/HiringSetup").findOne = jest.fn(() => q(null));
  require("../models/Job").find = jest.fn(() => q([])); require("../models/Company").findById = jest.fn(() => q({ companyName: "Autumn" }));
});
const send = (addedQuestions, manuals) => request(app).post("/h/panel/aaaaaaaaaaaaaaaaaaaaaaaa/feedback").send({ round: "hr", categories, manuals, addedQuestions, recommendation: "hold", reason: "Second opinion needed" });

test("added HR questions are scored and stored with the prepared one", async () => {
  const res = await send(["Why us?"], [{ score: 6 }, { score: 9, remarks: "Clear" }]);
  expect(res.status).toBe(200);
  expect(doc.hiring.hr.questions.manualList).toEqual(["Prepared one", "Why us?"]);
  expect(doc.hiring.hr.panelAssessments[0].manuals).toMatchObject([{ question: "Prepared one", score: 6 }, { question: "Why us?", score: 9, remarks: "Clear" }]);
});
test("an added question needs a score, and there is a limit; nothing is stored then", async () => {
  expect((await send(["Why us?"], [{ score: 6 }])).status).toBe(400);
  expect((await send(["1", "2", "3", "4", "5"], [])).body.message).toMatch(/up to 5/);
  expect(doc.hiring.hr.questions.manualList).toEqual(["Prepared one"]);
  expect(doc.save).not.toHaveBeenCalled();
});
test("the dashboard tells the HR Manager about new applicants and candidates without an interviewer", async () => {
  mockUser = { _id: "h", role: "hr_manager" };
  let body = (await request(app).get("/h/members/dashboard")).body;
  expect(body.newApplicants).toBe(4);
  expect(body.waitingApplicants[0]).toMatchObject({ name: "Asha", specialty: "IPDRG" });
  expect(body.candidates[0].needsInterviewer).toBe(false);
  doc.hiring.hr.assignedMemberIds = [];
  body = (await request(app).get("/h/members/dashboard")).body;
  expect(body.candidates[0].needsInterviewer).toBe(true);
});
