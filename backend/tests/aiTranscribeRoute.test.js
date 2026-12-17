process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
delete process.env.ALLOW_DEMO_AUTH;

const request = require("supertest");
const express = require("express");

jest.mock("../models/Company");
jest.mock("../models/Candidate");
jest.mock("../models/Application");
jest.mock("../models/Notification");
jest.mock("../models/Job");
jest.mock("../models/AcademyActivityEvent");
jest.mock("../models/PlacementConfirmation");
jest.mock("../utils/academyEvents", () => ({ emitAcademyEvent: jest.fn().mockResolvedValue({}) }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock("../utils/aiTranscribe", () => {
  const real = jest.requireActual("../utils/aiTranscribe");
  return { ...real, transcribeAnswerAudio: jest.fn() };
});

const Candidate = require("../models/Candidate");
const { transcribeAnswerAudio } = require("../utils/aiTranscribe");
const candidateRoutes = require("../routes/candidate");
const { signToken } = require("../middleware/auth");

const app = express();
app.use(express.json());
app.use("/api/candidate", candidateRoutes);

const candId = "60d0fe4f5311236168a109dd";
const token = signToken(candId, "candidate");
const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.from([36, 0, 0, 0]), Buffer.from("WAVEfmt "), Buffer.alloc(40)]);

const post = (buf = wav, extra = {}) =>
  request(app)
    .post("/api/candidate/ai-video/transcribe")
    .set("Authorization", `Bearer ${token}`)
    .field("question", extra.question || "Introduce yourself")
    .attach("video", buf, { filename: "answer.wav", contentType: "audio/wav" });

beforeEach(() => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  transcribeAnswerAudio.mockReset();
  Candidate.findById = jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue({ completedStages: [1] }) });
});
afterEach(() => jest.restoreAllMocks());

describe("POST /api/candidate/ai-video/transcribe", () => {
  test("returns the transcript and passes the audio + question through", async () => {
    transcribeAnswerAudio.mockResolvedValue({ transcript: "I am a coder", language: "English" });
    const res = await post();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, transcript: "I am a coder", language: "English" });
    const arg = transcribeAnswerAudio.mock.calls[0][0];
    expect(Buffer.compare(arg.buffer, wav)).toBe(0);
    expect(arg.question).toBe("Introduce yourself");
  });
  test("requires a login", async () => {
    const res = await request(app).post("/api/candidate/ai-video/transcribe").attach("video", wav, { filename: "a.wav", contentType: "audio/wav" });
    expect(res.status).toBe(401);
    expect(transcribeAnswerAudio).not.toHaveBeenCalled();
  });
  test("candidates who have not finished Stage 1 are refused", async () => {
    Candidate.findById = jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue({ completedStages: [] }) });
    const res = await post();
    expect(res.status).toBe(400);
    expect(transcribeAnswerAudio).not.toHaveBeenCalled();
  });
  test("missing audio is a 400", async () => {
    const res = await request(app).post("/api/candidate/ai-video/transcribe").set("Authorization", `Bearer ${token}`).field("question", "q");
    expect(res.status).toBe(400);
  });
  test("Gemini not configured -> 503 and a generic message (no internals leaked)", async () => {
    transcribeAnswerAudio.mockRejectedValue(new Error("Gemini is not configured"));
    const res = await post();
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(JSON.stringify(res.body)).not.toMatch(/Gemini/);
  });
  test("a provider failure is a 502; bad audio is a 400", async () => {
    transcribeAnswerAudio.mockRejectedValueOnce(new Error("Request failed with status code 500"));
    expect((await post()).status).toBe(502);
    transcribeAnswerAudio.mockRejectedValueOnce(new Error("Unsupported audio format"));
    expect((await post()).status).toBe(400);
  });
  test("the audio itself is never saved to the candidate record", async () => {
    transcribeAnswerAudio.mockResolvedValue({ transcript: "x", language: "English" });
    Candidate.findByIdAndUpdate = jest.fn();
    await post();
    expect(Candidate.findByIdAndUpdate).not.toHaveBeenCalled();
  });
});
