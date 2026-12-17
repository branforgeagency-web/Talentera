// Vapi custom-LLM webhook: answer scoring overlaps the silence wait, interrupted turns leave no trace.
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const http = require("http");
const express = require("express");
const jwt = require("jsonwebtoken");

jest.mock("../models/Candidate");
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock("../utils/claudeInterview", () => ({ getMessiTurn: jest.fn(), detectQuickIntent: jest.fn(() => "answer") }));
jest.mock("../utils/aiInterviewSession", () => ({ buildFreshAiInterviewSession: jest.fn(), finalizeAiInterviewSession: jest.fn() }));

const Candidate = require("../models/Candidate");
const { getMessiTurn } = require("../utils/claudeInterview");
const { finalizeAiInterviewSession } = require("../utils/aiInterviewSession");
const router = require("../routes/vapiInterview");

const app = express();
app.use(express.json());
app.use("/api/vapi", router);

const token = jwt.sign({ id: "cand1", role: "candidate" }, process.env.JWT_SECRET, { algorithm: "HS256" });
const body = (userText = "I would check the payer policy and the documentation first.") => ({
  messages: [
    { role: "system", content: `You are Jessy. [AUTH_TOKEN:${token}]` },
    { role: "assistant", content: "Question 1" },
    { role: "user", content: userText },
  ],
});
const turn = { intent: "answer", evaluation: "correct", score: 9, missingConcepts: [], messiReply: "Nice.", matchedKeywords: [], missingKeywords: [], keywordMatchCount: 3, totalKeywords: 3 };
const q = (n) => ({ question: `Q${n}`, topic: "T", keywords: ["a", "b", "c"], correctAnswer: "x" });
let cand;
const mkCand = (questions = [q(1), q(2)]) => ({
  stage8: { aiInterview: { status: "IN_PROGRESS", candidateName: "Sruthi", role: "Coder", questions, currentQuestionIndex: 0, turns: [], questionRecords: [], lastProcessedUserCount: 0 } },
  markModified: jest.fn(), save: jest.fn().mockResolvedValue(),
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let server; let port;
beforeAll((done) => { server = app.listen(0, () => { port = server.address().port; done(); }); });
afterAll(() => new Promise((r) => { server.close(() => r()); if (server.closeAllConnections) server.closeAllConnections(); }));
beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.VAPI_EXTRA_SILENCE_MS;
  cand = mkCand();
  Candidate.findById = jest.fn().mockResolvedValue(cand);
});

function post(payload) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(payload);
    const req = http.request({ port, path: "/api/vapi/llm/chat/completions", method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(data) } }, (res) => {
      let out = "";
      res.on("data", (c) => { out += c; });
      res.on("end", () => resolve({ status: res.statusCode, json: JSON.parse(out) }));
    });
    req.on("error", reject);
    req.end(data);
  });
}

describe("extraSilenceMs()", () => {
  test.each([[undefined, 5000], ["", 5000], ["0", 0], ["2500", 2500], ["99999", 8000], ["-5", 0], ["abc", 5000]])("VAPI_EXTRA_SILENCE_MS=%p -> %p", (v, want) => {
    if (v === undefined) delete process.env.VAPI_EXTRA_SILENCE_MS; else process.env.VAPI_EXTRA_SILENCE_MS = v;
    expect(router.extraSilenceMs()).toBe(want);
  });
});

describe("answer turn timing", () => {
  test("scoring runs during the silence wait instead of after it", async () => {
    process.env.VAPI_EXTRA_SILENCE_MS = "500";
    getMessiTurn.mockImplementation(() => sleep(400).then(() => turn));
    const t0 = Date.now();
    const res = await post(body());
    const took = Date.now() - t0;
    expect(res.status).toBe(200);
    expect(res.json.choices[0].message.content).toContain("Question 2 of 2");
    expect(took).toBeGreaterThanOrEqual(480);
    expect(took).toBeLessThan(820); // 500 + 400 = 900 if they were back to back
  });

  test("a wait of 0 replies as soon as scoring is done", async () => {
    process.env.VAPI_EXTRA_SILENCE_MS = "0";
    getMessiTurn.mockResolvedValue(turn);
    const t0 = Date.now();
    await post(body());
    expect(Date.now() - t0).toBeLessThan(400);
  });

  test("a turn the caller walks away from during the wait records nothing", async () => {
    process.env.VAPI_EXTRA_SILENCE_MS = "600";
    getMessiTurn.mockResolvedValue(turn);
    const data = JSON.stringify(body());
    const req = http.request({ port, path: "/api/vapi/llm", method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(data) } });
    req.on("error", () => {});
    req.end(data);
    await sleep(150);
    req.destroy(); // Vapi cancels the request because the candidate started speaking again
    await sleep(800);
    expect(cand.save).not.toHaveBeenCalled();
    expect(cand.stage8.aiInterview.turns).toHaveLength(0);
    expect(cand.stage8.aiInterview.questionRecords).toHaveLength(0);
  });

  test("a scoring failure on a dropped turn is not an unhandled rejection", async () => {
    process.env.VAPI_EXTRA_SILENCE_MS = "400";
    getMessiTurn.mockRejectedValue(new Error("provider down"));
    const res = await post(body());
    expect(res.status).toBe(200);
    expect(res.json.choices[0].message.content).toMatch(/technical issue/i);
  });
});

describe("last question", () => {
  test("the final report is requested with the live (short wait) option", async () => {
    process.env.VAPI_EXTRA_SILENCE_MS = "0";
    cand = mkCand([q(1)]);
    Candidate.findById = jest.fn().mockResolvedValue(cand);
    getMessiTurn.mockResolvedValue(turn);
    finalizeAiInterviewSession.mockResolvedValue({ overallScore: 82 });
    const res = await post(body());
    expect(finalizeAiInterviewSession).toHaveBeenCalledWith(cand, expect.anything(), "COMPLETED", { live: true });
    expect(res.json.choices[0].message.content).toContain("82 out of 100");
    expect(res.json.choices[0].message.content).toContain("This concludes your AI Mock Interview");
  });
});
