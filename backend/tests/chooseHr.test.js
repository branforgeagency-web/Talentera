// 23 Dec: the technical interviewer can choose who takes the HR round, or leave it to the usual allocation
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");

jest.mock("../models/Application");
jest.mock("../models/CompanyUser");
jest.mock("../models/Company");
jest.mock("../models/HiringSetup");
jest.mock("../models/Job");
jest.mock("../models/Notification", () => ({ create: jest.fn().mockResolvedValue({}) }));
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn().mockResolvedValue({}), wrapEmailTemplate: (t, b) => b }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
const ME = "64b000000000000000000b01", OTHER = "64b000000000000000000b02", HR1 = "64b000000000000000000c01", HR2 = "64b000000000000000000c02", ID = "64b000000000000000000a01";
let mockUser;
jest.mock("../middleware/auth", () => ({ requireCompanyAuth: (req, _res, next) => { req.companyId = "c1"; req.companyUser = mockUser; next(); } }));

const Application = require("../models/Application");
const CompanyUser = require("../models/CompanyUser");
const Company = require("../models/Company");
const HiringSetup = require("../models/HiringSetup");
const Job = require("../models/Job");
const HRA = require("../utils/hrAllocation");
const app = express();
app.use(express.json());
app.use("/h", require("../routes/panelAccess"));

const q = (v) => Object.assign(Promise.resolve(v), { select: () => q(v), lean: () => q(v), sort: () => q(v), populate: () => q(v), catch: (f) => Promise.resolve(v).catch(f) });
let doc, team, hrApps, setup;
beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { _id: ME, name: "Arun", role: "panel_member", rounds: [] };
  setup = { hrAllocMode: "confirm", technicalCutoffPct: 60 };
  hrApps = [];
  team = [{ _id: HR1, name: "Meena", role: "hr_member", interviewLimit: 1 }, { _id: HR2, name: "Ravi", role: "hr_member", interviewLimit: 0 }];
  doc = {
    _id: ID, companyId: "c1", jobId: "J1", candidateId: { _id: "x", stage1: { fullName: "Asha" } },
    hiring: { stage: "technical", audit: [], technical: { assignedMemberIds: [ME], assignedMemberNames: ["Arun"], scores: [] }, hr: { assignedMemberIds: [ME], assignedMemberId: ME, assignedMemberNames: ["Arun"] } },
    markModified: jest.fn(), save: jest.fn().mockResolvedValue(),
  };
  Application.findOne = jest.fn(() => q(doc));
  Application.find = jest.fn((f) => q(f["hiring.stage"] === "hr" ? hrApps : [doc]));
  CompanyUser.find = jest.fn((f) => q(team.filter((u) => !f.role || u.role === f.role)));
  CompanyUser.findOne = jest.fn((f) => q(team.find((u) => u._id === f._id) || null));
  CompanyUser.updateMany = jest.fn().mockResolvedValue({});
  Company.findById = jest.fn(() => q({ companyName: "Acme" }));
  HiringSetup.findOne = jest.fn(() => q(setup));
  Job.find = jest.fn(() => q([]));
});
const recommend = (over = {}) => request(app).post(`/h/panel/${ID}/feedback`).send({ round: "technical", scores: { A: 8 }, recommendation: "advance", reason: "Strong coder", moveToHr: true, ...over });

test("the chosen HR gets the candidate straight away and is notified, even in suggest-and-confirm mode", async () => {
  const res = await recommend({ nextHrId: HR2 });
  expect(res.body).toMatchObject({ stage: "hr", hrName: "Ravi" });
  expect(doc.hiring.hr).toMatchObject({ hrId: HR2, allocStatus: "assigned", assignedMemberIds: [] });
  expect(doc.hiring.preferredHr).toBeUndefined();
  expect(CompanyUser.updateMany.mock.calls.some(([w]) => w._id.$in.includes(HR2))).toBe(true);
});
test("automatic works as before", async () => {
  await recommend({ nextHrId: "" });
  expect(doc.hiring.hr).toMatchObject({ hrId: "", allocStatus: "proposed" });
  expect(doc.hiring.hr.proposedHrName).toBeTruthy();
});
test("an HR at the limit or an unknown one is refused and nothing is saved", async () => {
  hrApps = [{ hiring: { hr: { hrId: HR1 } } }];
  expect((await recommend({ nextHrId: HR1 })).body.message).toMatch(/Meena already has the maximum/);
  expect((await recommend({ nextHrId: OTHER })).status).toBe(400);
  expect(doc.save).not.toHaveBeenCalled();
});
test("the choice waits for the other interviewer, then is used", async () => {
  doc.hiring.technical.assignedMemberIds = [ME, OTHER];
  const first = await recommend({ nextHrId: HR2 });
  expect(first.body.held).toBeTruthy();
  expect(doc.hiring).toMatchObject({ stage: "technical", preferredHr: { id: HR2, by: "Arun" } });
  mockUser = { _id: OTHER, name: "Bala", role: "panel_member", rounds: [] };
  await recommend({ nextHrId: "" });
  expect(doc.hiring).toMatchObject({ stage: "hr", hr: { hrId: HR2 } });
});
test("changing the recommendation to reject drops the choice", async () => {
  doc.hiring.technical.assignedMemberIds = [ME, OTHER];
  await recommend({ nextHrId: HR2 });
  await recommend({ recommendation: "reject", nextHrId: HR2 });
  expect(doc.hiring.preferredHr).toBeUndefined();
});
test("a chosen HR whose login was switched off meanwhile falls back to the usual allocation", async () => {
  doc.hiring.preferredHr = { id: "gone", kind: "hr", name: "Gone", by: "Arun" };
  await HRA.allocateOnEntry(doc, "c1", { hrAllocMode: "auto" }, "Acme");
  expect(doc.hiring.hr.hrId).toBeTruthy();
  expect(doc.hiring.audit.some((x) => x.action === "Chosen HR not available")).toBe(true);
});
test("without HR logins, panel members who take HR rounds can be chosen", async () => {
  team = [{ _id: OTHER, name: "Bala", role: "panel_member", rounds: ["hr"] }, { _id: HR1, name: "Tech only", role: "panel_member", rounds: ["technical"] }];
  const list = await request(app).get("/h/panel/my-interviews");
  expect(list.body.hrChoices.map((x) => x.name)).toEqual(["Bala"]);
  expect(list.body.items[0].canChooseHr).toBe(true);
  const res = await recommend({ nextHrId: OTHER });
  expect(res.body).toMatchObject({ stage: "hr", hrName: "Bala" });
  expect(doc.hiring.hr.assignedMemberIds).toEqual([OTHER]);
});
test("no choice is offered when the company has no HR round", async () => {
  setup.workflow = { hr: false };
  const list = await request(app).get("/h/panel/my-interviews");
  expect(list.body.items[0].canChooseHr).toBe(false);
});
test("interviewers get the job description of each candidate's opening, from their own company only", async () => {
  Job.find = jest.fn(() => q([{ jobId: "J1", fields: { roletitle: "ED Coder", location: "Chennai", musthaves: "CPC", description: "Code ED charts", hiringmanager: "Internal Person" } }]));
  const res = await request(app).get("/h/panel/my-interviews");
  expect(res.body.jobs.J1).toMatchObject({ title: "ED Coder", location: "Chennai", mustHaves: "CPC", description: "Code ED charts" });
  expect(JSON.stringify(res.body.jobs)).not.toContain("Internal Person");
  expect(Job.find.mock.calls.some(([f]) => f.companyId === "c1")).toBe(true);
});
