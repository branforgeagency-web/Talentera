// One stage everywhere: what a company does must reach the academy and college dashboards exactly as the candidate sees it.
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
jest.mock("../models/Academy");
jest.mock("../models/AcademyBatch");
jest.mock("../models/Application");
jest.mock("../models/AcademyActivityEvent");
jest.mock("../models/Candidate");
jest.mock("../models/College");
jest.mock("../models/Company");
jest.mock("../models/HiringSetup");
jest.mock("../models/Job");
jest.mock("../models/PlacementConfirmation");
jest.mock("../models/Staff");
jest.mock("../models/StudentInvite");
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const M = Object.fromEntries(["Academy", "AcademyBatch", "Application", "AcademyActivityEvent", "Candidate", "College", "Company", "HiringSetup", "Job", "PlacementConfirmation", "Staff", "StudentInvite"].map((n) => [n, require(`../models/${n}`)]));
const S = require("../utils/studentStage");
const L = require("../utils/hiringLinks");
const { signToken } = require("../middleware/auth");

const AC = "60d0fe4f5311236168a109ca", STU = "64b000000000000000000001", CO = "64b000000000000000000c01";
const q = (v) => Object.assign(Promise.resolve(v), { select: () => q(v), lean: () => q(v), sort: () => q(v), limit: () => q(v), populate: () => q(v) });
const ahead = (h = 24) => new Date(Date.now() + h * 3600e3).toISOString();
const ap = (over = {}) => ({ _id: "64b0000000000000000000a1", candidateId: STU, companyId: CO, jobId: "ED1", status: "interviewing", hiring: {}, ...over });
const states = (v) => Object.fromEntries(v.steps.map((x) => [x.key, x.state]));

const app = express();
app.use(express.json());
app.use("/api/academy", require("../routes/academy"));
app.use("/api/college", require("../routes/college"));
app.use("/api/staff", require("../routes/staff"));
app.use("/api/public", require("../routes/public"));
const academy = (url) => request(app).get(`/api/academy${url}`).set("Authorization", `Bearer ${signToken(AC, "academy")}`);

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.DEMO_LOGIN; process.env.NODE_ENV = "test";
  M.Academy.findById = jest.fn(() => q({ _id: AC, name: "Manvi" }));
  M.StudentInvite.find = jest.fn(() => q([])); M.StudentInvite.findOne = jest.fn(() => q(null));
  M.AcademyBatch.find = jest.fn(() => q([]));
  M.AcademyActivityEvent.find = jest.fn(() => q([]));
  M.PlacementConfirmation.find = jest.fn(() => q([]));
  M.Company.find = jest.fn(() => q([{ _id: CO, companyName: "Carecode" }]));
  M.Job.find = jest.fn(() => q([{ jobId: "ED1", fields: { roletitle: "ED Medical Coder" } }]));
  M.HiringSetup.find = jest.fn(() => q([]));
  const stu = { _id: STU, email: "a@x.in", stage1: { fullName: "Asha" }, stage2: { academyId: AC, batch: "B1" }, completedStages: [2] };
  M.Candidate.find = jest.fn(() => q([stu])); M.Candidate.findOne = jest.fn(() => q(stu));
});
afterAll(() => { process.env.NODE_ENV = "test"; });

describe("stage of an application", () => {
  test("each hiring round has its own stage, and the steps follow the job's workflow", () => {
    const v = S.viewOf(ap({ hiring: { stage: "hr", exam: { allocatedAt: "x", completedAt: "x", score: 80, passed: true }, technical: { decision: "pass" }, hr: {} } }));
    expect(v.stageLabel).toBe("HR interview");
    expect(states(v)).toEqual({ applied: "done", exam: "done", technical: "done", hr: "current", approval: "upcoming", offered: "upcoming", joined: "upcoming" });
    expect(v.results.map((r) => r.round)).toEqual(["Assessment", "Technical interview"]);
    const noExam = S.viewOf(ap({ hiring: { stage: "technical", technical: {} } }), { setup: { workflow: { exam: false, technical: true, hr: true } } });
    expect(noExam.steps.map((x) => x.key)).not.toContain("exam");
  });
  test("walk-in and virtual interviews show the type and place but never the meeting link", () => {
    const walk = S.viewOf(ap({ hiring: { stage: "hr", hr: { interview: { mode: "offline", office: "5 Mount Road", scheduledAt: ahead() } } } }));
    expect(walk.interview).toMatchObject({ type: "Direct Walk-in", place: "5 Mount Road" });
    const zoom = S.viewOf(ap({ interviewMeetingLink: "https://zoom.us/secret", hiring: { stage: "technical", technical: { mode: "virtual", meetingLink: "https://zoom.us/secret", scheduledAt: ahead(), scores: [{ notes: "private note" }] }, panelFeedback: [{ round: "exam", notes: "private note" }] } }));
    expect(zoom.interview.type).toBe("Virtual");
    expect(JSON.stringify(zoom)).not.toMatch(/zoom\.us|private note/);
  });
  test("internal moves the student is not told about are not shown", () => {
    expect(S.viewOf(ap({ status: "applied", hiring: { stage: "applied", selected: { at: "x" } } })).stage).toBe("applied");
    expect(JSON.stringify(S.viewOf(ap({ hiring: { stage: "approval", approval: { selected: true } } })))).not.toMatch(/selected/);
  });
  test("extra rounds, final outcomes and hand-set statuses", () => {
    const x = S.viewOf(ap({ hiring: { stage: "custom", custom: { roundKey: "custom:a1", roundId: "a1", adhoc: true, afterKey: "technical", name: "Manager round" } } }));
    expect(x.stageLabel).toBe("Manager round"); expect(states(x)["custom:a1"]).toBe("current");
    const r = S.viewOf(ap({ status: "rejected", rejectionReason: "Low score", hiring: { stage: "rejected", rejection: { round: "technical" } } }));
    expect(states(r).technical).toBe("failed"); expect(r.reason).toBe("Low score"); expect(r.reached).toMatchObject({ interview: true, offer: false });
    expect(S.stageKey(ap({ status: "shortlisted" }))).toBe("shortlisted");
    expect(S.stageKey(ap({ status: "rejected", hiring: { stage: "technical" } }))).toBe("rejected");
    expect(S.stageKey(ap({ status: "hired", hiring: { stage: "offered", joining: { status: "joined" } } }))).toBe("joined");
    expect(S.viewOf(ap({ status: "hired", hiring: { stage: "offered", offer: { status: "declined" } } })).stageLabel).toBe("Offer declined");
  });
});

describe("a company action is reported to the academy and college once", () => {
  const run = async (doc, { linkedAcademy = true, college = "col1" } = {}) => {
    const cand = { _id: STU, email: "a@x.in", stage1: { fullName: "Asha" }, stage2: linkedAcademy ? { academyId: AC } : {}, collegeId: college, placementLifecycle: {}, markModified: jest.fn(), isModified: () => true, save: jest.fn() };
    const deps = {
      Application: { updateOne: jest.fn(), countDocuments: jest.fn().mockResolvedValue(0) }, Candidate: { findById: async () => cand }, Company: { findById: () => q({ companyName: "Carecode" }) }, Job: { findOne: () => q({ fields: { roletitle: "ED Medical Coder" } }) },
      Notification: { create: jest.fn() }, PlacementConfirmation: { findOne: async () => null, create: jest.fn() }, emitAcademyEvent: jest.fn(), academyIdOf: async (c) => c.stage2.academyId || null,
    };
    await L.syncAfterSave(doc, deps);
    return { deps, cand, events: deps.emitAcademyEvent.mock.calls.map((c) => c[0]), bells: deps.Notification.create.mock.calls.map((c) => c[0]) };
  };
  test("moving to a round, then booking the interview, then saving again", async () => {
    const doc = ap({ hiring: { stage: "technical", technical: {} } });
    const a = await run(doc);
    expect(a.events.map((e) => e.eventType)).toEqual(["stage_moved"]);
    expect(a.events[0].jobTitle).toBe("ED Medical Coder");
    expect(a.cand.placementLifecycle.currentStatus).toBe("INTERVIEW_SCHEDULED");
    doc.hiring.technical = { mode: "offline", office: "5 Mount Road", scheduledAt: ahead() };
    const b = await run(doc);
    expect(b.events.map((e) => e.eventType)).toEqual(["interview_scheduled"]);
    expect(b.events[0].eventMeta).toMatchObject({ interviewType: "Direct Walk-in", place: "5 Mount Road" });
    expect(b.bells.map((n) => n.recipientType).sort()).toEqual(["academy", "college"]);
    expect((await run(doc)).events).toHaveLength(0);
    doc.hiring.technical.scheduledAt = ahead(48);
    expect((await run(doc)).events.map((e) => e.eventType)).toEqual(["interview_rescheduled"]);
  });
  test("a job change is reported even when the student waits for the new assessment", async () => {
    const doc = ap({ hiring: { stage: "exam", exam: {} } });
    await run(doc);
    Object.assign(doc, { jobId: "ED2", status: "shortlisted" }); doc.hiring.stage = "applied"; doc.hiring.jobHistory = [{ fromTitle: "AR Caller", toTitle: "ED Medical Coder" }];
    const r = await run(doc);
    expect(r.events[0]).toMatchObject({ eventType: "job_changed", eventMeta: { from: "AR Caller", to: "ED Medical Coder" } });
  });
  test("shortlists and rejections made by hand reach the college", async () => {
    const s = await run(ap({ status: "shortlisted" }));
    expect(s.cand.placementLifecycle.currentStatus).toBe("SHORTLISTED");
    const r = await run(ap({ status: "rejected", hiring: { stage: "rejected", linked: { key: "rejected|", college: "" } } }));
    expect(r.cand.placementLifecycle.currentStatus).toBe("REJECTED");
    expect(r.events).toHaveLength(0); // the company route already told the academy
  });
  test("records linked before this change are not announced again", async () => {
    const r = await run(ap({ hiring: { stage: "technical", technical: {}, linked: { key: "technical|" } } }));
    expect(r.events).toHaveLength(0); expect(r.bells).toHaveLength(0);
  });
});

describe("dashboards", () => {
  test("the academy board has a column per round with role, slot and steps", async () => {
    M.Application.find = jest.fn(() => q([ap({ companyId: { _id: CO, companyName: "Carecode" }, hiring: { stage: "hr", hr: { interview: { mode: "virtual", scheduledAt: ahead() } } } })]));
    const { body } = await academy("/interviews/kanban");
    expect(body.kanban.hr).toHaveLength(1);
    expect(body.kanban.hr[0]).toMatchObject({ role: "ED Medical Coder", stageLabel: "HR interview", interview: { type: "Virtual" } });
    expect(body.kanban.interview).toHaveLength(0);
  });
  test("the heatmap counts applications, also those with no activity log", async () => {
    M.Application.find = jest.fn(() => q([ap({ hiring: { stage: "technical", technical: {} } })]));
    const { body } = await academy("/interviews/heatmap");
    expect(body.matrix[0].stages).toMatchObject({ Applied: 1, Shortlisted: 1, Interview: 1, "Offer Extended": 0 });
  });
  test("the student's hiring stage and list summary", async () => {
    M.Application.find = jest.fn(() => q([ap({ status: "applied" }), ap({ _id: "64b0000000000000000000a2", hiring: { stage: "hr", hr: {} } })]));
    const { body } = await academy(`/students/${STU}/hiring`);
    expect(body.applications).toHaveLength(2);
    expect((await L.hiringSummary([STU]))[STU]).toMatchObject({ stage: "hr", company: "Carecode", role: "ED Medical Coder", processes: 2 });
  });
  test("the timeline never invents a score or date", async () => {
    const { body } = await academy(`/students/${STU}/timeline`);
    expect(JSON.stringify(body.timeline)).not.toMatch(/88|120 course hours|Activated/);
  });
  test("an academy cannot confirm another academy's placement", async () => {
    M.PlacementConfirmation.findOne = jest.fn(() => q(null));
    M.PlacementConfirmation.findById = jest.fn(() => q({ _id: "x", academyId: "other" }));
    const res = await request(app).post("/api/academy/placements/64b0000000000000000000f1/confirm").set("Authorization", `Bearer ${signToken(AC, "academy")}`);
    expect(res.status).toBe(404);
  });
  test("a college sees only its own student", async () => {
    M.College.findById = jest.fn(() => q({ _id: "60d0fe4f5311236168a109cb", verificationStatus: "VERIFIED" }));
    M.Candidate.exists = jest.fn(async (f) => (String(f._id) === STU ? { _id: STU } : null));
    M.Application.find = jest.fn(() => q([ap({ hiring: { stage: "exam", exam: {} } })]));
    const get = (id) => request(app).get(`/api/college/students/${id}/hiring`).set("Authorization", `Bearer ${signToken("60d0fe4f5311236168a109cb", "college")}`);
    expect((await get(STU)).body.applications[0].stage).toBe("exam");
    expect((await get("64b000000000000000000099")).status).toBe(404);
  });
});

describe("academy notifications", () => {
  test("the academy recipient is one the database accepts", () => {
    const N = jest.requireActual("../models/Notification");
    const bad = new N({ recipientType: "academy", recipientId: AC, title: "t", message: "m", type: "hiring_update" }).validateSync();
    expect(bad).toBeUndefined();
  });
  test("each academy reads only its own", async () => {
    const N = require("../models/Notification");
    const find = jest.spyOn(N, "find").mockReturnValue(q([{ title: "Asha: HR interview", meta: { source: "hiring-flow", actionType: "interviews", stage: "hr" } }]));
    jest.spyOn(N, "countDocuments").mockResolvedValue(1);
    const { body } = await academy("/notifications");
    expect(find).toHaveBeenCalledWith({ recipientType: "academy", recipientId: AC });
    expect(body).toMatchObject({ unreadCount: 1 }); expect(body.categories.interviews).toHaveLength(1); expect(body.categories.approvals).toHaveLength(0);
  });
});

describe("demo login switch", () => {
  test("DEMO_LOGIN=false switches every demo login off, including the staff demo password", async () => {
    process.env.NODE_ENV = "production"; process.env.DEMO_LOGIN = "false";
    for (const p of ["auth", "company/auth", "academy", "college", "staff"]) {
      const r = await request(app).post(`/api/${p}/demo-login`);
      if (r.status !== 404) expect(r.status).toBe(403); // 404: router not mounted in this test app
    }
    expect((await request(app).post("/api/staff/login").send({ username: "anita.reddy@talentera.in", password: "Password123" })).status).toBe(401);
    expect((await request(app).get("/api/public/features")).body).toEqual({ demoLogin: false, otpOptional: false });
  });
  test("one click on the live site while testing, with the registration OTP still required", async () => {
    process.env.NODE_ENV = "production";
    jest.spyOn(require("../models/Staff"), "findOne").mockReturnValue(q({ _id: AC, username: "demo", name: "Demo" }));
    M.Academy.findOne = jest.fn(() => q({ _id: AC }));
    M.College.findOne = jest.fn(() => q({ _id: AC, verificationStatus: "VERIFIED" }));
    for (const p of ["academy", "college", "staff"]) {
      const r = await request(app).post(`/api/${p}/demo-login`);
      expect(r.status).toBe(200); expect(r.body.token).toBeTruthy();
    }
    expect((await request(app).get("/api/public/features")).body).toEqual({ demoLogin: true, otpOptional: false });
  });
  test("on while testing", async () => {
    M.Academy.findOne = jest.fn(() => q({ _id: AC }));
    expect((await request(app).post("/api/academy/demo-login")).status).toBe(200);
    expect((await request(app).get("/api/public/features")).body).toEqual({ demoLogin: true, otpOptional: true });
  });
});
