// Proctoring flags the candidate's browser reports during a company hiring exam.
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
jest.mock("../models/Notification");
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn().mockResolvedValue({}), wrapEmailTemplate: (t, b) => b }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const Application = require("../models/Application");
const { candidateRouter } = require("../routes/hiring");
const { signToken } = require("../middleware/auth");

const app = express();
app.use(express.json());
app.use("/api/candidate/hiring", candidateRouter);

const candId = "60d0fe4f5311236168a109dd";
const token = signToken(candId, "candidate");
const APP_ID = "64b000000000000000000a01";
const post = (type) => request(app).post(`/api/candidate/hiring/exams/${APP_ID}/flag`).set("Authorization", `Bearer ${token}`).send({ type });

let doc;
const mk = (exam = {}) => ({
  _id: APP_ID, candidateId: { _id: candId },
  hiring: { exam: { startedAt: new Date().toISOString(), proctorFlags: [], ...exam } },
  markModified: jest.fn(), save: jest.fn().mockResolvedValue(),
});
const ago = (ms) => new Date(Date.now() - ms).toISOString();

beforeEach(() => {
  jest.clearAllMocks();
  doc = mk();
  Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
});

describe("exam proctor flags", () => {
  test.each(["camera_covered", "face_missing", "multiple_faces", "phone_detected", "looking_away", "looking_down"])("stores the face-check flag %s", async (type) => {
    const res = await post(type);
    expect(res.status).toBe(200);
    expect(doc.hiring.exam.proctorFlags.map((f) => f.type)).toEqual([type]);
    expect(doc.save).toHaveBeenCalled();
  });

  test("stores face_check_unavailable (the face model could not load on the candidate's device)", async () => {
    await post("face_check_unavailable");
    expect(doc.hiring.exam.proctorFlags.map((f) => f.type)).toEqual(["face_check_unavailable"]);
  });

  test.each([
    "tab_switch",
    "window_blur",
    "multi_monitor",
    "duplicate_tab",
    "screen_share_attempt",
    "shortcut_or_capture",
    "malpractice_terminated",
    "webcam_denied",
    "camera_off",
    "mic_off",
    "background_voice",
    "voice_detected",
    "fullscreen_exit",
    "paste",
    "copy",
  ])("still stores the existing flag %s", async (type) => {
    await post(type);
    expect(doc.hiring.exam.proctorFlags.map((f) => f.type)).toEqual([type]);
  });

  test("an unknown type is stored as other", async () => {
    await post("something_made_up");
    expect(doc.hiring.exam.proctorFlags.map((f) => f.type)).toEqual(["other"]);
  });

  test("a repeat of the same face flag within 15s is ignored", async () => {
    doc = mk({ proctorFlags: [{ type: "face_missing", at: ago(5000) }] });
    const res = await post("face_missing");
    expect(res.status).toBe(200);
    expect(doc.hiring.exam.proctorFlags).toHaveLength(1);
    expect(doc.save).not.toHaveBeenCalled();
  });

  test("the same face flag after 15s is stored again", async () => {
    doc = mk({ proctorFlags: [{ type: "face_missing", at: ago(20000) }] });
    await post("face_missing");
    expect(doc.hiring.exam.proctorFlags).toHaveLength(2);
  });

  test("a different face flag right after another is stored", async () => {
    doc = mk({ proctorFlags: [{ type: "face_missing", at: ago(1000) }] });
    await post("multiple_faces");
    expect(doc.hiring.exam.proctorFlags.map((f) => f.type)).toEqual(["face_missing", "multiple_faces"]);
  });

  test("tab switches are never deduped", async () => {
    doc = mk({ proctorFlags: [{ type: "tab_switch", at: ago(500) }] });
    await post("tab_switch");
    expect(doc.hiring.exam.proctorFlags).toHaveLength(2);
  });

  test("the list stays capped at 200", async () => {
    doc = mk({ proctorFlags: Array.from({ length: 200 }, () => ({ type: "tab_switch", at: ago(60000) })) });
    await post("paste");
    expect(doc.hiring.exam.proctorFlags).toHaveLength(200);
    expect(doc.hiring.exam.proctorFlags[199].type).toBe("paste");
  });

  test("nothing is stored once the exam is completed or not started", async () => {
    doc = mk({ completedAt: new Date().toISOString() });
    await post("face_missing");
    expect(doc.hiring.exam.proctorFlags).toHaveLength(0);
    doc = mk({ startedAt: null });
    await post("face_missing");
    expect(doc.hiring.exam.proctorFlags).toHaveLength(0);
  });
});
