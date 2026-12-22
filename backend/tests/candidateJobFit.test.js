// Client feedback of 22 Dec (candidate dashboard): a Medical Billing fresher was shown, and could apply to,
// medical coding jobs and cities they never chose; and My Documents listed a certificate nobody uploaded.
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");

jest.mock("../models/Candidate");
jest.mock("../models/Company");
jest.mock("../models/Application");
jest.mock("../models/Job");
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn().mockResolvedValue({}), wrapEmailTemplate: (t, b) => b, isBrevoConfigured: () => false }));
jest.mock("../utils/academyEvents", () => ({ emitAcademyEvent: jest.fn().mockResolvedValue() }));
jest.mock("../utils/careerReadiness", () => ({ careerReadiness: () => ({ complete: true, missing: [] }) }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock("../middleware/auth", () => ({ requireAuth: (req, res, next) => { req.candidateId = "cand1"; next(); }, signToken: () => "t" }));

const Candidate = require("../models/Candidate");
const Company = require("../models/Company");
const Application = require("../models/Application");
const Job = require("../models/Job");
const jobFit = require("../utils/jobFit");
const { describeJob, candidateCanSeeJob } = require("../utils/jobAlerts");

const app = express();
app.use(express.json());
app.use("/api/candidate", require("../routes/candidate"));

const q = (v) => Object.assign(Promise.resolve(v), { select: () => q(v), lean: () => q(v), sort: () => q(v), populate: () => q(v) });
const biller = (over = {}) => ({
  _id: "cand1", email: "a@x.in", candidateType: "fresher",
  stage1: { fullName: "Asha", preferredCities: ["Coimbatore", "Chennai", "Hyderabad"] },
  stage2: { domain: "Medical Billing", course: "Medical Billing", academyName: "Non-Trained / Direct Entry", trainingLevel: "Non-Trained" }, ...over,
});
const JOBS = {
  QA: { roletitle: "Quality Analyst", location: "Coimbatore", department: "Coding", specialty: "E/M / HCC", level: "Fresher only" },
  MC: { roletitle: "Medical coder", location: "HYD", department: "Coding", level: "Fresher only" },
  JMC: { roletitle: "Junior medical coder", location: "Tirupathi", department: "Coding", level: "Open to both" },
  MB: { roletitle: "Medical Biller", location: "HYD", department: "Billing", level: "Fresher only" },
  MB2: { roletitle: "Billing Executive", location: "Tirupathi ", department: "Billing", level: "Open to both" },
  MBX: { roletitle: "Senior Biller", location: "Chennai", department: "Billing", level: "Experienced only" },
  OPS: { roletitle: "Operations Trainee", location: "Chennai", department: "Operations", level: "Fresher only" },
};
let me;
beforeEach(() => {
  jest.clearAllMocks();
  me = biller();
  Candidate.findById = jest.fn(() => q(me));
  Company.find = jest.fn(() => q([]));
  Company.findOne = jest.fn(() => q(null));
  Company.findById = jest.fn(() => q({ companyName: "Omega" }));
  Job.find = jest.fn(() => q(Object.entries(JOBS).map(([jobId, fields]) => ({ _id: jobId, jobId, fields, companyId: { companyName: "Omega" } }))));
  Job.findOne = jest.fn(({ jobId }) => q(JOBS[jobId] ? { jobId, companyId: "c1", fields: JOBS[jobId] } : null));
  Application.findOne = jest.fn(() => q(null));
  Application.create = jest.fn(async (d) => ({ _id: "a1", ...d }));
});
const listed = async () => {
  const { body } = await request(app).get("/api/candidate/jobs");
  return Object.fromEntries(body.jobs.map((j) => [j.jobId, j]));
};
const shown = (jobs) => Object.values(jobs).filter((j) => j.roleFit && j.levelFit && j.cityFit).map((j) => j.jobId).sort();

test("a billing fresher is listed only billing (or unspecific) fresher jobs in the preferred cities", async () => {
  const jobs = await listed();
  expect(shown(jobs)).toEqual(["MB", "OPS"]);
  expect(jobs.MB2).toMatchObject({ roleFit: true, cityFit: false, location: "Tirupati" });
  expect(jobs.MB).toMatchObject({ location: "Hyderabad", cityPriority: 3 });
});
test("a coding fresher still gets the coding jobs, and no preferred cities means every city", async () => {
  me = biller({ stage1: { fullName: "Asha" }, stage2: { domain: "Medical Coding" } });
  expect(shown(await listed())).toEqual(["JMC", "MC", "OPS", "QA"]);
});
test("applying outside the domain or level is refused by the server", async () => {
  const res = await request(app).post("/api/candidate/apply/QA").send({});
  expect(res.status).toBe(403);
  expect(res.body.message).toMatch(/Medical Coding role .* Medical Billing/);
  expect((await request(app).post("/api/candidate/apply/MBX").send({})).status).toBe(403);
  expect(Application.create).not.toHaveBeenCalled();
});
test("applying to a billing job works, also outside the preferred cities", async () => {
  expect((await request(app).post("/api/candidate/apply/MB").send({})).status).toBe(200);
  expect((await request(app).post("/api/candidate/apply/MB2").send({})).status).toBe(200);
});
test("experienced candidates keep the choice to apply to other roles", async () => {
  me = biller({ candidateType: "experienced" });
  expect((await request(app).post("/api/candidate/apply/QA").send({})).status).toBe(200);
});
test("new-job emails follow the same rule", () => {
  expect(candidateCanSeeJob(me, describeJob(JOBS.QA))).toBe(false);
  expect(candidateCanSeeJob(me, describeJob(JOBS.MB))).toBe(true);
});
test("city names typed differently count as one city", () => {
  for (const c of ["HYD", "hyderabad ", "Hyderabad"]) expect(jobFit.cleanLocation(c)).toBe("Hyderabad");
  expect(jobFit.cityPriority(["Hyderabad"], "Chennai, HYD")).toBe(1);
  expect(jobFit.cityPriority(["Hyderabad"], "Tirupathi")).toBeNull();
});

describe("My Documents", () => {
  const training = async () => (await request(app).get("/api/candidate/vault")).body.documentVault.filter((d) => /Stage 02/.test(d.stage || ""));
  test("no training certificate is listed until a file is uploaded", async () => {
    expect(await training()).toEqual([]);
    me = biller({ stage2: { domain: "Medical Billing", course: "Medical Billing", academyName: "Some Academy" } });
    expect(await training()).toEqual([]);
  });
  test("an uploaded certificate is listed", async () => {
    me = biller({ stage2: { course: "Medical Billing", academyName: "Some Academy", certDocUrl: "https://x/cert.pdf" } });
    expect(await training()).toEqual([expect.objectContaining({ docUrl: "https://x/cert.pdf" })]);
  });
});
