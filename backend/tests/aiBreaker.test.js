// Provider circuit breaker and time budget in utils/aiProvider.js
jest.mock("axios");
const axios = require("axios");

const ENV_KEYS = ["GEMINI_API_KEY", "GOOGLE_API_KEY", "CLAUDE_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "AI_PROVIDER", "AI_FALLBACK"];
let saved;
let provider;
beforeEach(() => {
  saved = {};
  ENV_KEYS.forEach((k) => { saved[k] = process.env[k]; delete process.env[k]; });
  process.env.GEMINI_API_KEY = "g";
  process.env.ANTHROPIC_API_KEY = "a";
  axios.post.mockReset();
  provider = require("../utils/aiProvider");
  provider.resetBreaker();
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  ENV_KEYS.forEach((k) => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; });
  jest.restoreAllMocks();
});

const gemOk = (text) => ({ data: { candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] } });
const claudeOk = (text) => ({ data: { content: [{ text }] } });
const httpErr = (status) => Object.assign(new Error(`HTTP ${status}`), { response: { status, data: {} } });
const urlsCalled = () => axios.post.mock.calls.map((c) => (String(c[0]).includes("generativelanguage") ? "gemini" : "claude"));

describe("provider circuit breaker", () => {
  test("a rejected key (401) is skipped on the next call", async () => {
    axios.post.mockImplementation(async (url) => {
      if (String(url).includes("generativelanguage")) throw httpErr(401);
      return claudeOk("from claude");
    });
    expect(await provider.generateText({ prompt: "x" })).toBe("from claude");
    expect(urlsCalled()).toEqual(["gemini", "claude"]);
    axios.post.mockClear();
    expect(await provider.generateText({ prompt: "x" })).toBe("from claude");
    expect(urlsCalled()).toEqual(["claude"]); // Gemini is not tried again
  });

  test("the key is tried again once the cooldown has passed", async () => {
    axios.post.mockImplementation(async (url) => {
      if (String(url).includes("generativelanguage")) throw httpErr(403);
      return claudeOk("ok");
    });
    await provider.generateText({ prompt: "x" });
    const real = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(real + 11 * 60 * 1000);
    axios.post.mockClear();
    await provider.generateText({ prompt: "x" });
    expect(urlsCalled()).toEqual(["gemini", "claude"]);
  });

  test("three timeouts in a row skip the provider briefly, one failure does not", async () => {
    let geminiDown = true;
    axios.post.mockImplementation(async (url) => {
      if (String(url).includes("generativelanguage")) {
        if (geminiDown) throw httpErr(503);
        return gemOk("back");
      }
      return claudeOk("claude");
    });
    await provider.generateText({ prompt: "x" });
    axios.post.mockClear();
    await provider.generateText({ prompt: "x" });
    expect(urlsCalled()).toEqual(["gemini", "claude"]); // 2nd failure: still tried
    await provider.generateText({ prompt: "x" });       // 3rd failure trips it
    axios.post.mockClear();
    await provider.generateText({ prompt: "x" });
    expect(urlsCalled()).toEqual(["claude"]);
    // after 30s it is tried again and a success clears the record
    const real = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(real + 31 * 1000);
    geminiDown = false;
    axios.post.mockClear();
    expect(await provider.generateText({ prompt: "x" })).toBe("back");
    expect(urlsCalled()).toEqual(["gemini"]);
  });

  test("when every provider is in cooldown they are all tried anyway", async () => {
    axios.post.mockImplementation(async () => { throw httpErr(401); });
    await expect(provider.generateText({ prompt: "x" })).rejects.toThrow();
    axios.post.mockClear();
    axios.post.mockImplementation(async (url) => (String(url).includes("generativelanguage") ? gemOk("works now") : claudeOk("c")));
    expect(await provider.generateText({ prompt: "x" })).toBe("works now");
  });
});

describe("time budget", () => {
  test("budgetMs stops the chain once spent", async () => {
    const t0 = 1000000;
    let now = t0;
    jest.spyOn(Date, "now").mockImplementation(() => now);
    axios.post.mockImplementation(async (url) => {
      if (String(url).includes("generativelanguage")) { now += 11000; throw httpErr(504); }
      return claudeOk("late");
    });
    await expect(provider.generateText({ prompt: "x", budgetMs: 10000 })).rejects.toThrow();
    expect(urlsCalled()).toEqual(["gemini"]);
  });

  test("within the budget the next provider still runs", async () => {
    axios.post.mockImplementation(async (url) => {
      if (String(url).includes("generativelanguage")) throw httpErr(500);
      return claudeOk("fine");
    });
    expect(await provider.generateText({ prompt: "x", budgetMs: 10000 })).toBe("fine");
  });
});
