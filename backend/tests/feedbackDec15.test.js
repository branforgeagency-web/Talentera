// Client feedback of 15 Dec: Zoom link owned by the panel member, interview mode follows the job post, library exam size.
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
let mockUser = { _id: "64b000000000000000000b01", name: "Admin", role: "branch_admin" };
jest.mock("../middleware/auth", () => ({
  requireCompanyAuth: (req, res, next) => { req.companyId = "c1"; req.companyUser = mockUser; next(); },
  requireAuth: (req, res, next) => { req.candidateId = "cand1"; next(); },
  signToken: () => "t",
}));

const Application = require("../models/Application");
const HiringSetup = require("../models/HiringSetup");
const HiringExam = require("../models/HiringExam");
const Company = require("../models/Company");
const Notification = require("../models/Notification");
const Job = require("../models/Job");
const CompanyUser = require("../models/CompanyUser");
const H = require("../utils/hiringFlow");
const { companyRouter } = require("../routes/hiring");
const panelRouter = require("../routes/panelAccess");

const app = express();
app.use(express.json());
app.use("/api/company/hiring", panelRouter);
app.use("/api/company/hiring", companyRouter);

const APP_ID = "64b000000000000000000a01";
const PANEL_ID = "64b000000000000000000c01";
const ME = "64b000000000000000000b01";
const found = (arr) => ({ populate: () => ({ sort: async () => arr, then: (r) => r(arr) }), sort: async () => arr, then: (r) => r(arr), select: () => Object.assign(Promise.resolve([]), { lean: async () => [] }) });
const setupDoc = (over = {}) => ({
  integrationKey: "k", hrs: [], jobConfigs: {}, workflow: { exam: true, technical: true, hr: true }, roundOrder: "exam_first", customRounds: [], mandatory: {},
  officeAddress: "12 Anna Salai, Chennai", technicalCutoffPct: 60, hrCutoffPct: 60, interviewMode: "virtual", meetingLink: "",
  panels: [{ _id: PANEL_ID, name: "General Floater Panel", specialty: "General", keywords: "", isFloater: true, members: [{ name: "Dharsh" }] }],
  markModified: jest.fn(), save: jest.fn().mockResolvedValue(), toObject() { return { ...this }; }, ...over,
});
const setupFind = (doc) => jest.fn().mockImplementation(() => Object.assign(Promise.resolve(doc), { select: () => ({ lean: async () => doc }), lean: async () => doc }));
const mkApp = (hiring, over = {}) => ({
  _id: APP_ID, companyId: "c1", jobId: "J1", candidateId: { _id: "cand1", email: "a@x.in", stage1: { fullName: "Asha" } },
  hiring: { audit: [], ...hiring }, markModified: jest.fn(), save: jest.fn().mockResolvedValue(), ...over,
});
const jobWithMode = (modes) => { Job.find = jest.fn().mockReturnValue({ select: () => ({ lean: async () => [{ jobId: "J1", fields: { interviewmode: modes } }] }) }); };

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { _id: ME, name: "Admin", role: "branch_admin" };
  Company.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ companyName: "Carecode", jobId: "J1", jdPublished: false }) }) });
  Notification.create = jest.fn().mockResolvedValue({});
  CompanyUser.updateMany = jest.fn().mockResolvedValue({});
  Job.find = jest.fn().mockReturnValue({ select: () => ({ lean: async () => [] }) });
  HiringSetup.findOne = setupFind(setupDoc());
  Application.countDocuments = jest.fn().mockResolvedValue(0);
  Application.find = jest.fn().mockReturnValue(found([]));
});

describe("interview mode follows the job post", () => {
  const allocate = async (doc, body = {}, setup = setupDoc()) => {
    HiringSetup.findOne = setupFind(setup);
    Application.find = jest.fn().mockReturnValue(found([doc]));
    return request(app).post("/api/company/hiring/technical/allocate").send(body);
  };

  test("a job posted as Online stays Online even when the company default is walk-in", async () => {
    jobWithMode(["Online"]);
    const doc = mkApp({ stage: "technical", technical: {} });
    const res = await allocate(doc, {}, setupDoc({ interviewMode: "offline" }));
    expect(res.status).toBe(200);
    expect(doc.hiring.technical.mode).toBe("virtual");
    expect(doc.hiring.technical.checkinToken).toBe("");
    expect(doc.interviewType).toBe("Virtual");
  });

  test("a job posted as Offline (walk-in) becomes a walk-in with a check-in code", async () => {
    jobWithMode(["Offline (walk-in)"]);
    const doc = mkApp({ stage: "technical", technical: {} });
    const res = await allocate(doc, {}, setupDoc({ interviewMode: "virtual" }));
    expect(res.status).toBe(200);
    expect(doc.hiring.technical.mode).toBe("offline");
    expect(doc.hiring.technical.checkinToken).toBeTruthy();
    expect(doc.hiring.technical.office).toBe("12 Anna Salai, Chennai");
  });

  test("the admin can still pick a path on purpose for this allocation", async () => {
    jobWithMode(["Online"]);
    const doc = mkApp({ stage: "technical", technical: {} });
    const res = await allocate(doc, { mode: "offline" });
    expect(res.status).toBe(200);
    expect(doc.hiring.technical.mode).toBe("offline");
  });

  test("a job with no mode set uses the company default", async () => {
    const doc = mkApp({ stage: "technical", technical: {} });
    const res = await allocate(doc, {}, setupDoc({ interviewMode: "offline" }));
    expect(res.status).toBe(200);
    expect(doc.hiring.technical.mode).toBe("offline");
  });
});

describe("Zoom link is managed by the panel member", () => {
  test("no meeting link is generated for a company or a candidate by default", () => {
    delete process.env.ALLOW_AUTO_MEET_LINKS;
    expect(H.buildMeetingLink({ _id: "abcdef1234567890" })).toBe("");
  });

  test("the company setup never stores a meeting link", async () => {
    const setup = setupDoc();
    HiringSetup.findOne = setupFind(setup);
    const res = await request(app).put("/api/company/hiring/setup").send({ meetingLink: "https://zoom.us/j/1" });
    expect(res.status).toBe(200);
    expect(setup.meetingLink).toBe("");
  });

  test("the panel member adds the link; the admin record, the candidate record and the notice all carry it", async () => {
    const link = "https://us04web.zoom.us/j/72764764890?pwd=abc";
    mockUser = { _id: ME, name: "Dharsh", role: "panel_member" };
    const doc = mkApp({ stage: "technical", technical: { assignedMemberIds: [ME], scores: [], mode: "virtual", meetingLink: "" } });
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    const res = await request(app).put(`/api/company/hiring/panel/${APP_ID}/meeting-link`).send({ meetingLink: link });
    expect(res.status).toBe(200);
    expect(doc.hiring.technical.meetingLink).toBe(link);
    expect(doc.interviewMeetingLink).toBe(link);
    const sent = Notification.create.mock.calls.map((c) => JSON.stringify(c[0])).join(" ");
    expect(sent).toContain(link);
  });

  test("a panel member can edit the link later", async () => {
    mockUser = { _id: ME, name: "Dharsh", role: "panel_member" };
    const doc = mkApp({ stage: "technical", technical: { assignedMemberIds: [ME], scores: [], mode: "virtual", meetingLink: "https://zoom.us/j/old" } });
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    const res = await request(app).put(`/api/company/hiring/panel/${APP_ID}/meeting-link`).send({ meetingLink: "https://zoom.us/j/new" });
    expect(res.status).toBe(200);
    expect(doc.hiring.technical.meetingLink).toBe("https://zoom.us/j/new");
  });

  test("a link that is not a web address is refused", async () => {
    mockUser = { _id: ME, name: "Dharsh", role: "panel_member" };
    const doc = mkApp({ stage: "technical", technical: { assignedMemberIds: [ME], scores: [] } });
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    const res = await request(app).put(`/api/company/hiring/panel/${APP_ID}/meeting-link`).send({ meetingLink: "zoom link here" });
    expect(res.status).toBe(400);
  });

  test("a panel member cannot change the link of an interview that is not theirs", async () => {
    mockUser = { _id: ME, name: "Dharsh", role: "panel_member" };
    const doc = mkApp({ stage: "technical", technical: { assignedMemberIds: ["64b000000000000000000b99"], scores: [] } });
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    const res = await request(app).put(`/api/company/hiring/panel/${APP_ID}/meeting-link`).send({ meetingLink: "https://zoom.us/j/1" });
    expect(res.status).toBe(403);
  });

  test("a link added with the Assessment sign-off moves to the Technical record and notifies the candidate", async () => {
    const link = "https://us04web.zoom.us/j/555";
    mockUser = { _id: ME, name: "Dharsh", role: "panel_member", responsibility: "Assessment evaluator" };
    const doc = mkApp({ stage: "technical", exam: { completedAt: "2026-12-14T10:00:00Z", passed: true, score: 80 }, technical: {} });
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    const res = await request(app).post(`/api/company/hiring/panel/assessments/${APP_ID}/evaluate`).send({ remarks: "Good paper", meetingLink: link });
    expect(res.status).toBe(200);
    expect(doc.hiring.technical.meetingLink).toBe(link);
    expect(doc.hiring.technical.mode).toBe("virtual");
    expect(doc.interviewMeetingLink).toBe(link);
    expect(JSON.stringify(Notification.create.mock.calls)).toContain(link);
  });
});

describe("library exam: pick 20 of the 125 questions", () => {
  test("only the chosen number of questions is saved", async () => {
    HiringExam.create = jest.fn().mockImplementation(async (d) => ({ _id: "e1", ...d }));
    const catalog = (await request(app).get("/api/company/hiring/overview").catch(() => ({ body: {} }))).body;
    const key = ((catalog.library || [])[0] || {}).key || "Medical Coding";
    const res = await request(app).post("/api/company/hiring/exams/library").send({ domain: key, count: 20, durationMin: 30, cutoffPct: 65 });
    expect(res.status).toBe(200);
    expect(res.body.exam.questionCount).toBe(20);
    expect(HiringExam.create.mock.calls[0][0].questions).toHaveLength(20);
  });
});
