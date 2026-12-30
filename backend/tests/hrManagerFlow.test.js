// 28 Dec: the HR Manager posts jobs, sees every applicant, creates panel members and allocates candidates (real login check, mocked database)
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
jest.mock("../models/Company"); jest.mock("../models/CompanyUser"); jest.mock("../models/Job"); jest.mock("../models/Application"); jest.mock("../models/Candidate"); jest.mock("../models/Notification"); jest.mock("../models/HiringSetup");
jest.mock("../utils/email", () => ({ ...jest.requireActual("../utils/email"), sendTransactionalEmail: jest.fn().mockResolvedValue({ sent: true }) }));
jest.mock("../utils/jobAlerts", () => ({ announcePostedJob: jest.fn(), announceOnboardingJd: jest.fn() }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
const Company = require("../models/Company");
const CompanyUser = require("../models/CompanyUser");
const Job = require("../models/Job");
const Application = require("../models/Application");
const { signToken, signCompanyUserToken } = require("../middleware/auth");

const CO = "c".repeat(24), HR = "a".repeat(24), PANEL = "b".repeat(24), APP = "d".repeat(24);
const hr = { _id: HR, companyId: CO, role: "hr_manager", name: "Priya", active: true };
const panel = { _id: PANEL, companyId: CO, role: "panel_member", name: "Tej", email: "t@a.in", active: true, rounds: ["technical"] };
const company = { _id: CO, companyName: "Autumn", branchName: "Hyderabad", kycStatus: "verified", plan: "growth" };
const q = (v) => { const o = { select: () => o, sort: () => o, populate: () => o, limit: () => o, skip: () => o, lean: () => Promise.resolve(v), then: (a, b) => Promise.resolve(v).then(a, b), catch: (f) => Promise.resolve(v).catch(f) }; return o; };
const app = express();
app.use(express.json());
app.use("/api/company/hiring", require("../routes/panelAccess"));
app.use("/api/company/team", require("../routes/companyTeam"));
app.use("/api/company", require("../routes/company"));
const as = (token) => (method, url, body) => request(app)[method](`/api/company${url}`).set("Authorization", `Bearer ${token}`).send(body);
const asHr = as(signCompanyUserToken(CO, HR));
const asAdmin = as(signToken(CO, "company"));
const job = { roletitle: "Medical Coder", specialties: ["IPDRG"], level: "Fresher only", compensation: "3 LPA", compmin: 3, compmax: 4, workmode: "Work from Office", location: ["Hyderabad"], shift: "Day Shift", languages: ["English"], openings: 2, urgency: "Immediate", hiringmanager: "Priya", certs: ["CPC"] };
const candidate = { _id: "e".repeat(24), email: "v@x.in", stage1: { fullName: "Velisala" }, completedStages: [1], toObject() { return this; } };
let application;

beforeEach(() => {
  application = { _id: APP, companyId: CO, jobId: "J1", status: "shortlisted", candidateId: candidate, hiring: { stage: "technical", technical: {} }, markModified: jest.fn(), save: jest.fn().mockResolvedValue() };
  Company.findById = jest.fn(() => q(company)); Company.exists = jest.fn().mockResolvedValue(null);
  CompanyUser.findById = jest.fn(() => q(hr));
  CompanyUser.exists = jest.fn(async (f) => (f.role === "hr_manager" ? { _id: HR } : null));
  CompanyUser.find = jest.fn(() => q([panel])); CompanyUser.findOne = jest.fn(() => q(panel));
  CompanyUser.countDocuments = jest.fn().mockResolvedValue(1); CompanyUser.create = jest.fn(async (d) => d);
  CompanyUser.updateMany = jest.fn().mockResolvedValue({});
  Job.countDocuments = jest.fn().mockResolvedValue(0); Job.create = jest.fn(async (d) => ({ _id: "j", ...d })); Job.find = jest.fn(() => q([])); Job.findOne = jest.fn(() => q(null)); Job.exists = jest.fn().mockResolvedValue({ _id: "j" });
  Application.find = jest.fn(() => q([application])); Application.countDocuments = jest.fn().mockResolvedValue(1);
  require("../models/HiringSetup").findOne = jest.fn(() => q(null));
});

test("HR posts a job and it goes live; the main admin cannot", async () => {
  const res = await asHr("post", "/jobs", job);
  expect([res.status, res.body.message]).toEqual([201, expect.stringMatching(/live/)]);
  expect(Job.create.mock.calls[0][0]).toMatchObject({ companyId: CO, published: true });
  expect((await asAdmin("post", "/jobs", job)).body.code).toBe("ADMIN_VIEW_ONLY");
});
test("HR sees every applicant of the company, and so does the main admin", async () => {
  for (const who of [asHr, asAdmin]) {
    const res = await who("get", "/applications");
    expect([res.status, res.body.applications.length]).toEqual([200, 1]);
  }
  expect(Application.find).toHaveBeenCalledWith({ companyId: CO });
});
test("HR creates a panel member; the main admin cannot", async () => {
  const body = { role: "panel_member", name: "Ravi", email: "ravi@a.in", password: "longenough1", rounds: ["technical"] };
  expect((await asHr("post", "/team", body)).status).toBe(201);
  expect(CompanyUser.create.mock.calls[0][0]).toMatchObject({ role: "panel_member", branch: "Hyderabad", rounds: ["technical"] });
  expect((await asAdmin("post", "/team", body)).status).toBe(403);
});
test("HR allocates a candidate to a panel member; the main admin cannot", async () => {
  const body = { memberId: PANEL, appIds: [APP] };
  const res = await asHr("post", "/hiring/members/assign", body);
  expect([res.status, res.body.assigned]).toEqual([200, 1]);
  expect(application.hiring.technical.assignedMemberIds || [application.hiring.technical.assignedMemberId]).toContain(PANEL);
  expect(application.save).toHaveBeenCalled();
  expect((await asAdmin("post", "/hiring/members/assign", body)).body.code).toBe("ADMIN_VIEW_ONLY");
});
