// Client feedback of 22 Dec (candidate dashboard): a Medical Billing fresher was shown, and could apply to,
// medical coding jobs and cities they never chose; and My Documents listed a certificate nobody uploaded.
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");

jest.mock("../models/Candidate");
jest.mock("../models/Company");
jest.mock("../models/Application");
jest.mock("../models/Job");
jest.mock("../models/Academy");
jest.mock("../models/Notification");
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
  ["find", "findOne", "findById"].forEach((k) => { require("../models/Academy")[k] = jest.fn(() => q(k === "find" ? [] : null)); });
  Company.find = jest.fn(() => q([]));
  Company.findOne = jest.fn(() => q(null));
  Company.findById = jest.fn(() => q({ companyName: "Omega" }));
  Job.find = jest.fn(() => q(Object.entries(JOBS).map(([jobId, fields]) => ({ _id: jobId, jobId, fields, companyId: { companyName: "Omega" } }))));
  Job.findOne = jest.fn(({ jobId }) => q(JOBS[jobId] ? { jobId, companyId: "c1", published: true, fields: JOBS[jobId] } : null));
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
test("the company is told about a new application", async () => {
  const N = require("../models/Notification");
  N.create = jest.fn().mockResolvedValue({});
  expect((await request(app).post("/api/candidate/apply/MB").send({})).status).toBe(200);
  expect(N.create).toHaveBeenCalledWith(expect.objectContaining({ recipientType: "company", recipientId: "c1", title: "New application", message: expect.stringContaining("Medical Biller") }));
});
test("a closed position does not accept applications", async () => {
  const id = Object.keys(JOBS)[0];
  Job.findOne.mockImplementationOnce(() => q({ jobId: id, companyId: "c1", published: false, closedAt: new Date(), isLockedClosed: true, fields: JOBS[id] }));
  const res = await request(app).post(`/api/candidate/apply/${id}`).send({});
  expect([res.status, res.body.code]).toEqual([400, "JOB_CLOSED"]);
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
  for (const c of ["HYD", "hyderabad ", "Hyderabad", "Hyderabad\u200B", "Hyderabad, Telangana", "HYD, Hyderabad", "Hyderabad."]) expect(jobFit.cleanLocation(c)).toBe("Hyderabad");
  expect(jobFit.cleanLocation("Chennai, HYD")).toBe("Chennai, Hyderabad");
  expect(jobFit.cityPriority(["Hyderabad"], "Chennai, HYD")).toBe(1);
  expect(jobFit.cityPriority(["Hyderabad"], "Tirupathi")).toBeNull();
});

describe("Match my profile and certification", () => {
  const STAGE3 = { nonCertified: true, isCertified: false, certType: "non-certified", certCode: "NON-CERT", certName: "Non-Certified / Trainee Coder", certStatus: "non-certified" };
  const get = async () => (await request(app).get("/api/candidate/jobs")).body;
  test("the filter needs the right work, city and certification, not just the city", async () => {
    const { jobs, candidateCertified } = await get();
    expect(candidateCertified).toBe(false);
    expect(jobs.filter((j) => j.isProfileMatch).map((j) => j.jobId)).toEqual(["MB"]);
  });
  test("a non-certified candidate does not match a job that requires a certification; a certified one does", async () => {
    Job.find = jest.fn(() => q([{ _id: "C", jobId: "C", fields: { ...JOBS.MB, certs: ["CPB"] }, companyId: { companyName: "Omega" } }]));
    me = biller({ stage3: STAGE3 });
    let r = await get();
    expect([r.candidateCertified, r.jobs[0].isProfileMatch]).toEqual([false, false]);
    me = biller({ stage3: { isCertified: true, certType: "certified", certCode: "CPB", certName: "Certified Professional Biller", certifications: [{ code: "CPB", name: "Certified Professional Biller", memberId: "1" }] } });
    r = await get();
    expect([r.candidateCertified, r.jobs[0].isProfileMatch]).toEqual([true, true]);
  });
  test.each([
    ["Non-Certified", STAGE3],
    ["Non-Certified with an old certificate left behind", { ...STAGE3, certifications: [{ code: "CPC", memberId: "1" }] }],
    ["pursuing", { certType: "pursuing", certCode: "CPC", certName: "Pursuing CPC", isCertified: false }],
    ["skipped", { skipped: true, certCode: "CPC" }],
    ["rejected", { certCode: "CPC", certName: "CPC", certStatus: "rejected" }],
    ["nothing saved", undefined],
  ])("%s does not count as certified", (_n, stage3) => expect(jobFit.isCertified({ stage3 })).toBe(false));

  test("college-enrolled billing fresher (rcmDomainSelection.primaryDomain) only matches billing jobs", async () => {
    me = biller({ stage2: {}, rcmDomainSelection: { primaryDomain: "Medical Billing" } });
    const jobs = await listed();
    expect(shown(jobs)).toEqual(["MB", "OPS"]);
    expect(jobs.QA.roleFit).toBe(false);
    expect(jobs.QA.isProfileMatch).toBe(false);
  });

  test("cityStats merges HYD and differently-cased Hyderabad into one entry", async () => {
    const { cityStats } = await get();
    const hydEntries = cityStats.filter((c) => /hyderabad/i.test(c.city));
    expect(hydEntries).toHaveLength(1);
    expect(hydEntries[0].city).toBe("Hyderabad");
  });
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

describe("the academy score in Stage 2 belongs to the academy", () => {
  const save = async (stage2, body) => {
    const doc = { ...biller({ stage2: { academyName: "ThoughtFlows", ...stage2 } }), completedStages: [1, 2], markModified: jest.fn(), save: jest.fn().mockResolvedValue() };
    doc.toObject = () => ({ ...doc });
    Candidate.findById = jest.fn(() => q(doc));
    const res = await request(app).put("/api/candidate/stage/2").send({ isDraft: true, domain: "Medical Billing", academyName: "ThoughtFlows", ...body });
    expect(res.status).toBe(200);
    return doc.stage2;
  };
  test("a candidate cannot give themselves a score", async () => {
    const s2 = await save({}, { academyAssessmentScore: 100, assessmentScore: 100, score: 100 });
    expect([s2.academyAssessmentScore, s2.assessmentScore, s2.score]).toEqual([undefined, undefined, undefined]);
  });
  test("saving the page again keeps the academy's score; changing the academy clears it", async () => {
    expect((await save({ academyAssessmentScore: 95, score: 95 }, { academyAssessmentScore: "—" })).academyAssessmentScore).toBe(95);
    expect((await save({ academyAssessmentScore: 95, score: 95 }, { academyName: "Another Academy" })).academyAssessmentScore).toBeUndefined();
  });
});
