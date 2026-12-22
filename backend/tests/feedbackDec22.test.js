// Client feedback of 22 Dec: interview type (Direct Walk-in / Virtual), interview duration per recruiter and round,
// moving a shortlisted candidate to another opening, and exact company / role details for shortlisted students.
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
jest.mock("../models/HiringOfferTemplate");
jest.mock("../models/CompanyUser");
jest.mock("../models/Notification");
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn().mockResolvedValue({}), wrapEmailTemplate: (t, b) => b }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
let mockUser;
jest.mock("../middleware/auth", () => ({
  requireCompanyAuth: (req, res, next) => { req.companyId = "c1"; req.companyUser = mockUser; next(); },
  requireAuth: (req, res, next) => { req.candidateId = "cand1"; next(); },
  signToken: () => "t",
}));

const Application = require("../models/Application");
const Company = require("../models/Company");
const CompanyUser = require("../models/CompanyUser");
const HiringExam = require("../models/HiringExam");
const HiringSetup = require("../models/HiringSetup");
const Job = require("../models/Job");
const Notification = require("../models/Notification");
const { sendTransactionalEmail } = require("../utils/email");
const IT = require("../utils/interviewTimes");
const JM = require("../utils/jobMove");
const SD = require("../utils/shortlistDetails");
const { companyRouter, candidateRouter } = require("../routes/hiring");

const app = express();
app.use(express.json());
app.use("/api/company/hiring", require("../routes/panelAccess"));
app.use("/api/company/hiring", companyRouter);
app.use("/api/candidate/hiring", candidateRouter);

const APP_ID = "64b000000000000000000a01", ME = "64b000000000000000000b01", EXAM = "64b000000000000000000e01";
const q = (v) => Object.assign(Promise.resolve(v), { select: () => q(v), lean: () => q(v), sort: () => q(v), populate: () => q(v) });
const ahead = (h = 24) => new Date(Date.now() + h * 3600e3).toISOString();
const ago = (m) => new Date(Date.now() - m * 60e3).toISOString();
const mk = (hiring, over = {}) => ({
  _id: APP_ID, companyId: "c1", jobId: "AR1", status: "shortlisted", candidateId: { _id: "cand1", email: "a@x.in", stage1: { fullName: "Asha" } },
  hiring: { audit: [], ...hiring }, markModified: jest.fn(), save: jest.fn().mockResolvedValue(), ...over,
});
const setup = (over = {}) => ({
  integrationKey: "k", panels: [], hrs: [], jobConfigs: {}, workflow: { exam: true, technical: true, hr: true }, customRounds: [], mandatory: {}, officeAddress: "12 Anna Salai, Chennai",
  markModified: jest.fn(), save: jest.fn().mockResolvedValue(), toObject() { return { ...this }; }, ...over,
});
const COMPANY = { companyName: "Carecode", stage1a: { legalname: "Carecode Health Pvt Ltd", opaddress: [{ branch: "Chennai", address: "5 Mount Road, Chennai" }], pan: "SECRETPAN" }, stage1b: { pocmobile: "9999999999" }, stage2: { about: "RCM services", website: "carecode.in" } };
const JOBS = [
  { jobId: "AR1", fields: { roletitle: "AR Caller", location: "Chennai" } },
  { jobId: "ED1", fields: { roletitle: "ED Medical Coder", location: "Hyderabad", workmode: "Onsite", specialties: ["ED"], openings: 4, hiringmanager: "Internal Person" } },
];
const useSetup = (s) => { HiringSetup.findOne = jest.fn(() => q(s)); return s; };
const notices = () => Notification.create.mock.calls.map((c) => c[0]);

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { _id: ME, name: "Ajay", role: "panel_member" };
  Notification.create = jest.fn().mockResolvedValue({});
  CompanyUser.updateMany = jest.fn().mockResolvedValue({});
  CompanyUser.find = jest.fn(() => q([]));
  Company.findById = jest.fn(() => q(COMPANY));
  Job.find = jest.fn(() => q(JOBS));
  Job.findOne = jest.fn(() => q(JOBS[1]));
  Application.find = jest.fn(() => q([]));
  Application.findOne = jest.fn(() => q(null));
  HiringExam.find = jest.fn(() => q([]));
  HiringExam.findOne = jest.fn(() => q({ _id: EXAM, title: "Medical Coding", source: "library", durationMin: 30, cutoffPct: 65 }));
  useSetup(setup());
});

describe("interview type set by the interviewer", () => {
  const put = (body) => request(app).put(`/api/company/hiring/panel/${APP_ID}/schedule`).send(body);
  const load = (doc) => { Application.findOne = jest.fn(() => q(doc)); return doc; };

  test("Direct Walk-in saves address, date and time and tells the student", async () => {
    const doc = load(mk({ stage: "hr", hr: { assignedMemberIds: [ME], interview: { mode: "virtual", meetingLink: "https://zoom.us/j/1" } } }, { interviewMeetingLink: "https://zoom.us/j/1" }));
    const at = ahead();
    const res = await put({ mode: "offline", address: "5 Mount Road, Chennai", scheduledAt: at });
    expect(res.status).toBe(200);
    expect(doc.hiring.hr.interview).toMatchObject({ mode: "offline", office: "5 Mount Road, Chennai", scheduledAt: at, meetingLink: "" });
    expect(doc.interviewMeetingLink).toBe("");
    expect(notices()[0].message).toContain("5 Mount Road, Chennai");
  });
  test("Virtual saves the Zoom link, date and time", async () => {
    const doc = load(mk({ stage: "technical", technical: { assignedMemberIds: [ME], mode: "offline", office: "Old", checkinToken: "abc" } }));
    expect((await put({ mode: "virtual", meetingLink: "https://zoom.us/j/9", scheduledAt: ahead() })).status).toBe(200);
    expect(doc.hiring.technical).toMatchObject({ mode: "virtual", meetingLink: "https://zoom.us/j/9", office: "", checkinToken: "" });
  });
  test("an extra round uses its own field names, and a technical walk-in gets a check-in code", async () => {
    const extra = load(mk({ stage: "custom", custom: { roundId: "r1", name: "Manager round", assignedMemberIds: [ME], status: "pending" } }));
    expect((await put({ mode: "offline", address: "5 Mount Road", scheduledAt: ahead() })).status).toBe(200);
    expect(extra.hiring.custom.interview).toMatchObject({ mode: "offline", location: "5 Mount Road" });
    const tech = load(mk({ stage: "technical", technical: { assignedMemberIds: [ME] } }));
    await put({ mode: "offline", address: "5 Mount Road", scheduledAt: ahead() });
    expect(tech.hiring.technical.checkinToken).toBeTruthy();
  });
  test("each type needs its own details", async () => {
    load(mk({ stage: "hr", hr: { assignedMemberIds: [ME] } }));
    expect((await put({ mode: "offline", scheduledAt: ahead() })).status).toBe(400);
    expect((await put({ mode: "offline", address: "5 Mount Road" })).status).toBe(400);
    expect((await put({ mode: "virtual", scheduledAt: ahead() })).status).toBe(400);
    expect((await put({ mode: "virtual", meetingLink: "https://zoom.us/j/9" })).status).toBe(400);
    expect((await put({ mode: "phone", scheduledAt: ahead() })).status).toBe(400);
    expect((await put({ mode: "virtual", meetingLink: "https://zoom.us/j/9", scheduledAt: ago(60) })).status).toBe(400);
  });
  test("fixing the address keeps a running interview and its slot", async () => {
    const at = ago(10);
    const doc = load(mk({ stage: "hr", hr: { assignedMemberIds: [ME], panelStarts: { [ME]: at }, interview: { mode: "offline", office: "Old place", scheduledAt: at } } }));
    expect((await put({ mode: "offline", address: "New place", scheduledAt: at })).status).toBe(200);
    expect(doc.hiring.hr.panelStarts[ME]).toBe(at);
    expect(doc.hiring.hr.interview.office).toBe("New place");
  });
  test("only the allocated interviewer can set it", async () => {
    load(mk({ stage: "hr", hr: { assignedMemberIds: ["other"] } }));
    expect((await put({ mode: "offline", address: "5 Mount Road", scheduledAt: ahead() })).status).toBe(403);
  });
});

describe("interview duration", () => {
  test("start and end are recorded once, and later feedback does not move the end", async () => {
    const doc = mk({ stage: "hr", hr: { assignedMemberIds: [ME] } });
    Application.findOne = jest.fn(() => q(doc));
    expect((await request(app).post(`/api/company/hiring/panel/${APP_ID}/end`)).status).toBe(400);
    await request(app).post(`/api/company/hiring/panel/${APP_ID}/start`);
    doc.hiring.interviewTimes[0].startedAt = ago(25);
    const res = await request(app).post(`/api/company/hiring/panel/${APP_ID}/end`);
    expect(res.body.minutes).toBe(25);
    const end = doc.hiring.interviewTimes[0].endedAt;
    IT.endTime(doc.hiring, { round: "hr", memberId: ME, by: "feedback", at: ahead() });
    expect(doc.hiring.interviewTimes[0].endedAt).toBe(end);
  });
  test("older interviews use the feedback time, and an unrealistic gap is reported as not recorded", () => {
    const h = (m) => ({ technical: { panelStarts: { m1: "2026-12-01T10:00:00Z" } }, panelFeedback: [{ memberId: "m1", memberName: "Ajay", round: "technical", at: new Date(Date.parse("2026-12-01T10:00:00Z") + m * 60e3).toISOString() }] });
    expect(IT.timesOf(h(40))[0]).toMatchObject({ minutes: 40, status: "timed", member: "Ajay" });
    expect(IT.timesOf(h(26 * 60))[0]).toMatchObject({ minutes: null, status: "not_recorded" });
    expect(IT.timesOf({ panelFeedback: [{ memberId: "m1", round: "hr", at: "2026-12-01T10:00:00Z" }] })[0].status).toBe("not_recorded");
  });
  test("opening the room a day early does not count as the start", () => {
    const h = {}; const slot = "2026-12-02T10:00:00Z"; const base = { round: "hr", memberId: "m1", member: "Ajay", scheduledAt: slot };
    IT.startTime(h, { ...base, at: "2026-12-01T09:00:00Z" });
    IT.startTime(h, { ...base, at: "2026-12-02T09:58:00Z" });
    IT.startTime(h, { ...base, at: "2026-12-02T10:20:00Z" });
    expect(h.interviewTimes).toHaveLength(1);
    expect(h.interviewTimes[0].startedAt).toBe("2026-12-02T09:58:00Z");
  });
  test("the admin dashboard lists time by recruiter and round", async () => {
    mockUser = { _id: "x", name: "Admin", role: "branch_admin" };
    const t = (round, min, member) => ({ round, roundId: "", roundName: round === "hr" ? "HR round" : "Technical round", memberId: member, member, startedAt: "2026-12-01T10:00:00Z", endedAt: new Date(Date.parse("2026-12-01T10:00:00Z") + min * 60e3).toISOString(), endedBy: "button" });
    Application.find = jest.fn(() => q([mk({ stage: "hr", interviewTimes: [t("technical", 40, "Ajay"), t("hr", 20, "Ajay")] }), mk({ stage: "hr", interviewTimes: [t("technical", 50, "Ajay"), t("hr", 30, "Divya")] })]));
    const res = await request(app).get("/api/company/hiring/members/dashboard");
    expect(res.status).toBe(200);
    expect(res.body.interviewTimes).toHaveLength(4);
    expect(res.body.interviewTimeSummary).toEqual(expect.arrayContaining([
      expect.objectContaining({ member: "Ajay", round: "technical", interviews: 2, avgMin: 45, totalMin: 90, longestMin: 50 }),
      expect.objectContaining({ member: "Divya", round: "hr", avgMin: 30 }),
    ]));
  });
  test("an HR executive can time their own interview; other logins cannot", async () => {
    const doc = mk({ stage: "hr", hr: { hrId: ME } });
    Application.find = jest.fn(() => q([doc])); Application.findOne = jest.fn(() => q(doc));
    const url = `/api/company/hiring/applications/${APP_ID}/interview-timer`;
    mockUser = { _id: "x", name: "Admin", role: "branch_admin" };
    expect((await request(app).post(url).send({ action: "start" })).status).toBe(403);
    mockUser = { _id: ME, name: "HR Divya", role: "hr_member" };
    expect((await request(app).post(url).send({ action: "end" })).status).toBe(400);
    expect((await request(app).post(url).send({ action: "start" })).status).toBe(200);
    expect((await request(app).post(url).send({ action: "end" })).body.time.minutes).toBe(1);
  });
});

describe("moving a shortlisted candidate to another opening", () => {
  beforeEach(() => { mockUser = { _id: "x", name: "Recruiter", role: "recruiter" }; });
  const move = (body = {}) => request(app).post("/api/company/hiring/applications/change-job").send({ applicationIds: [APP_ID], jobId: "ED1", ...body });
  const use = (doc) => { Application.find = jest.fn(() => q([doc])); return doc; };

  test("job, assessment and workflow are rebuilt; the old result is kept in history", async () => {
    const doc = use(mk({ stage: "technical", selected: { at: "x" }, exam: { examId: "old", title: "AR test", score: 80, passed: true, completedAt: "2026-12-01", recordings: [{ url: "r" }], answers: { 0: 1 } }, technical: { assignedMemberIds: [ME], scheduledAt: ahead(), panelId: "p" } }, { interviewMeetingLink: "https://zoom.us/j/1" }));
    useSetup(setup({ jobConfigs: { ED1: { examCutoffPct: 75 } } }));
    const res = await move({ examId: EXAM, deadline: ahead(72) });
    expect(res.status).toBe(200);
    expect(doc.jobId).toBe("ED1");
    expect(doc.hiring.stage).toBe("exam");
    expect(doc.hiring.exam).toMatchObject({ examId: EXAM, cutoffPct: 75, status: "allocated" });
    expect(doc.hiring.exam.score).toBeUndefined();
    expect(doc.hiring.technical).toBeUndefined();
    expect(doc.interviewMeetingLink).toBe("");
    expect(doc.hiring.jobHistory[0]).toMatchObject({ fromJobId: "AR1", fromTitle: "AR Caller", toTitle: "ED Medical Coder", exam: { score: 80, recordings: [{ url: "r" }] } });
    expect(doc.hiring.jobHistory[0].exam.answers).toBeUndefined();
    expect(notices()[0].message).toMatch(/AR Caller to ED Medical Coder/);
    expect(CompanyUser.updateMany).toHaveBeenCalled(); // the interviewer who held the candidate is told
  });
  test("a workflow without an assessment starts at its own first round", async () => {
    const doc = use(mk({ stage: "exam", exam: { examId: "old" } }));
    useSetup(setup({ jobConfigs: { ED1: { workflow: { exam: false, technical: true, hr: true } } } }));
    expect((await move()).status).toBe(200);
    expect(doc.hiring.stage).toBe("technical");
    expect(doc.hiring.exam).toBeUndefined();
  });
  test("without an assessment picked the candidate waits, still shortlisted", async () => {
    const doc = use(mk({ stage: "exam", exam: { examId: "old" } }));
    const res = await move();
    expect(res.body.needsAssessment).toBe(true);
    expect(doc.hiring.stage).toBe("applied");
    expect(doc.status).toBe("shortlisted");
    expect(doc.hiring.selected).toBeTruthy();
  });
  test.each([
    ["feedback given", { stage: "hr", panelFeedback: [{ memberId: "m", round: "technical" }] }],
    ["interviewer started", { stage: "technical", technical: { panelStarts: { m: "x" } } }],
    ["candidate joined", { stage: "technical", technical: { joinedAt: "x" } }],
    ["candidate checked in", { stage: "technical", technical: { checkedInAt: "x" } }],
    ["rejected", { stage: "rejected" }],
    ["assessment running", { stage: "exam", exam: { startedAt: ago(5), durationMin: 30 } }],
  ])("refused: %s", async (_n, hiring) => {
    const doc = use(mk(hiring));
    expect((await move()).status).toBe(409);
    expect(doc.jobId).toBe("AR1");
    expect(doc.save).not.toHaveBeenCalled();
  });
  test("refused: not shortlisted yet, duplicate application, unknown job, past deadline", async () => {
    use(mk({ stage: "applied" }, { status: "applied" }));
    expect((await move()).status).toBe(409);
    use(mk({ stage: "exam" }));
    Application.findOne = jest.fn(() => q({ _id: "dup" }));
    expect((await move()).body.message).toMatch(/separate application/);
    expect((await move({ jobId: "NOPE" })).status).toBe(400);
    expect((await move({ examId: EXAM, deadline: ago(5) })).status).toBe(400);
  });
  test("an assessment of the wrong type for the new workflow is refused", async () => {
    use(mk({ stage: "exam" }));
    useSetup(setup({ jobConfigs: { ED1: { assessmentType: "communication" } } }));
    expect((await move({ examId: EXAM, deadline: ahead() })).status).toBe(400);
  });
  test("options suggest the assessment that fits each opening", async () => {
    HiringExam.find = jest.fn(() => q([{ _id: "b", title: "Medical Billing" }, { _id: "a", title: "Accounts Receivable - Talentera Library" }, { _id: "c", title: "Medical Coding - Talentera Library" }]));
    const { body } = await request(app).get("/api/company/hiring/change-job/options");
    const by = Object.fromEntries(body.jobs.map((j) => [j.jobId, j]));
    expect(by.ED1.suggested.examId).toBe("c");
    expect(by.AR1.suggested.examId).toBe("a");
    expect(by.ED1.rounds.map((r) => r.key)).toEqual(["exam", "technical", "hr"]);
  });
  test("nothing is guessed when no assessment fits", () => {
    expect(JM.suggestExam({ title: "ED Medical Coder", exams: [{ _id: "b", title: "Medical Billing" }] }).examId).toBe("");
  });
});

describe("company and role details for a shortlisted student", () => {
  test("Hiring Rounds shows a shortlisted student the company and role, never KYC or internal contacts", async () => {
    Application.find = jest.fn(() => q([mk({ stage: "applied" }, { jobId: "ED1", companyId: { _id: "c1", ...COMPANY } })]));
    const { body } = await request(app).get("/api/candidate/hiring");
    expect(body.items[0]).toMatchObject({ stage: "shortlisted", role: "ED Medical Coder", roleDetails: { title: "ED Medical Coder", location: "Hyderabad", openings: 4 }, companyDetails: { name: "Carecode", legalName: "Carecode Health Pvt Ltd", addresses: [{ address: "5 Mount Road, Chennai" }] } });
    expect(JSON.stringify(body)).not.toMatch(/SECRETPAN|9999999999|Internal Person/);
  });
  test("the assessment invite names the role and company", async () => {
    mockUser = { _id: "x", name: "Recruiter", role: "recruiter" };
    Application.find = jest.fn(() => q([mk({ stage: "applied", selected: { at: "x" } }, { jobId: "ED1" })]));
    const res = await request(app).post(`/api/company/hiring/exams/${EXAM}/allocate`).send({ applicationIds: [APP_ID], deadline: ahead() });
    expect(res.status).toBe(200);
    expect(notices()[0].message).toContain("for the ED Medical Coder role");
    const html = sendTransactionalEmail.mock.calls[0][0].html;
    expect(html).toContain("Hyderabad");
    expect(html).toContain("5 Mount Road, Chennai");
  });
  test("details are escaped in emails and an empty job gives no role block", () => {
    expect(SD.detailsEmailHtml({ name: "<b>x</b>", addresses: [] }, null)).toContain("&lt;b&gt;");
    expect(SD.roleDetails({}, "J")).toBeNull();
  });
});
