process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";

const request = require("supertest");
const express = require("express");

jest.mock("../models/Application");
jest.mock("../models/CompanyUser");
jest.mock("../models/Company");
jest.mock("../models/HiringSetup");
jest.mock("../models/Notification", () => ({ create: jest.fn().mockResolvedValue({}) }));
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn().mockResolvedValue({}), wrapEmailTemplate: (t, b) => b }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock("../middleware/auth", () => ({
  requireCompanyAuth: (req, res, next) => { req.companyId = "c1"; req.companyUser = { _id: "64b000000000000000000b01", name: "Anitha", role: "panel_member" }; next(); },
}));

const Application = require("../models/Application");
const Company = require("../models/Company");
const Notification = require("../models/Notification");
const H = require("../utils/hiringFlow");
const router = require("../routes/panelAccess");

const app = express();
app.use(express.json());
app.use("/api/company/hiring", router);

const APP_ID = "64b000000000000000000a01";
const ME = "64b000000000000000000b01";
const past = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString();
const future = (h = 24) => new Date(Date.now() + h * 3600 * 1000).toISOString();
const mkApp = (tech = {}) => ({
  _id: APP_ID, companyId: "c1", candidateId: { email: "c@x.in", stage1: { fullName: "Candidate" } },
  hiring: { stage: "technical", audit: [], panelFeedback: [], technical: { assignedMemberIds: [ME], scheduledAt: past(), meetingLink: "https://zoom.us/j/1", scores: [], joinedAt: "x", panelJoinedAt: "y", rescheduleRequest: { status: "pending" }, ...tech } },
  markModified: jest.fn(), save: jest.fn().mockResolvedValue(),
});
const post = (body) => request(app).post(`/api/company/hiring/panel/${APP_ID}/reschedule`).send(body);

beforeEach(() => {
  jest.clearAllMocks();
  H.notifyCandidate = jest.fn().mockResolvedValue();
  Company.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ companyName: "Acme" }) }) });
});

test("moves a missed interview to the new time, resets join markers and tells the candidate and company", async () => {
  const doc = mkApp();
  Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
  const when = future();
  const res = await post({ scheduledAt: when, reason: "Candidate did not join" });
  expect(res.status).toBe(200);
  const t = doc.hiring.technical;
  expect(t.scheduledAt).toBe(new Date(when).toISOString());
  expect(t.joinedAt).toBeNull();
  expect(t.panelJoinedAt).toBeNull();
  expect(t.rescheduleRequest).toBeNull();
  expect(t.meetingLink).toBe("https://zoom.us/j/1");
  expect(doc.save).toHaveBeenCalled();
  expect(H.notifyCandidate).toHaveBeenCalledTimes(1);
  expect(Notification.create).toHaveBeenCalledWith(expect.objectContaining({ recipientType: "company", recipientId: "c1" }));
});

test("needs a reason and a valid future time", async () => {
  Application.findOne = jest.fn().mockReturnValue({ populate: async () => mkApp() });
  expect((await post({ scheduledAt: future(), reason: "" })).status).toBe(400);
  expect((await post({ reason: "No show" })).status).toBe(400);
  expect((await post({ scheduledAt: "nonsense", reason: "No show" })).status).toBe(400);
  expect((await post({ scheduledAt: past(), reason: "No show" })).status).toBe(400);
});

test("refuses while the scheduled time is still ahead", async () => {
  Application.findOne = jest.fn().mockReturnValue({ populate: async () => mkApp({ scheduledAt: future(2) }) });
  const res = await post({ scheduledAt: future(30), reason: "Need another slot" });
  expect(res.status).toBe(400);
  expect(res.body.message).toMatch(/not passed/i);
});

test("refuses once the interview is completed or feedback is submitted", async () => {
  Application.findOne = jest.fn().mockReturnValue({ populate: async () => mkApp({ interviewCompletedAt: past() }) });
  expect((await post({ scheduledAt: future(), reason: "No show" })).status).toBe(400);
  const fbDoc = mkApp();
  fbDoc.hiring.panelFeedback = [{ memberId: ME, round: "technical" }];
  Application.findOne = jest.fn().mockReturnValue({ populate: async () => fbDoc });
  expect((await post({ scheduledAt: future(), reason: "No show" })).status).toBe(400);
});

test("another panel member cannot reschedule an interview that is not theirs", async () => {
  Application.findOne = jest.fn().mockReturnValue({ populate: async () => mkApp({ assignedMemberIds: ["someone-else"] }) });
  expect((await post({ scheduledAt: future(), reason: "No show" })).status).toBe(403);
});

test("404 when the application does not belong to the company", async () => {
  Application.findOne = jest.fn().mockReturnValue({ populate: async () => null });
  expect((await post({ scheduledAt: future(), reason: "No show" })).status).toBe(404);
});
