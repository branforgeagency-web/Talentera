jest.mock("axios");
const axios = require("axios");

const ENV_KEYS = ["GEMINI_API_KEY", "GOOGLE_API_KEY", "CLAUDE_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "AI_PROVIDER", "AI_FALLBACK", "GEMINI_MODEL", "GEMINI_THINKING", "GEMINI_THINKING_LEVEL"];
let saved;
beforeEach(() => {
  saved = {};
  ENV_KEYS.forEach((k) => { saved[k] = process.env[k]; delete process.env[k]; });
  axios.post.mockReset();
  require("../utils/aiProvider").resetBreaker();
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  ENV_KEYS.forEach((k) => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; });
  jest.restoreAllMocks();
});

const gem = (text) => ({ data: { candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] } });
const provider = () => require("../utils/aiProvider");

describe("aiProvider - provider choice", () => {
  test("no keys: nothing configured", () => {
    expect(provider().hasLlmKey()).toBe(false);
    expect(provider().providerOrder()).toEqual([]);
  });
  test("adding GEMINI_API_KEY alone puts Gemini first", () => {
    process.env.GEMINI_API_KEY = "g"; process.env.ANTHROPIC_API_KEY = "a";
    expect(provider().providerOrder()).toEqual(["gemini", "claude"]);
  });
  test("AI_PROVIDER=claude switches back without removing the Gemini key", () => {
    process.env.GEMINI_API_KEY = "g"; process.env.ANTHROPIC_API_KEY = "a"; process.env.AI_PROVIDER = "claude";
    expect(provider().providerOrder()).toEqual(["claude", "gemini"]);
  });
  test("AI_PROVIDER pointing at a provider with no key is ignored", () => {
    process.env.GEMINI_API_KEY = "g"; process.env.AI_PROVIDER = "claude";
    expect(provider().providerOrder()).toEqual(["gemini"]);
  });
  test("CLAUDE_API_KEY and ANTHROPIC_API_KEY both count", () => {
    process.env.CLAUDE_API_KEY = "c";
    expect(provider().providerOrder()).toEqual(["claude"]);
  });
});

describe("aiProvider - Gemini request", () => {
  test("sends key header, system prompt, JSON mode, thinking level and output headroom", async () => {
    process.env.GEMINI_API_KEY = "gkey";
    axios.post.mockResolvedValue(gem('{"ok":true}'));
    const out = await provider().generateText({ system: "SYS", prompt: "P", maxTokens: 450, temperature: 0.35, timeoutMs: 12000, json: true });
    expect(out).toBe('{"ok":true}');
    const [url, body, cfg] = axios.post.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent");
    expect(cfg.headers["x-goog-api-key"]).toBe("gkey");
    expect(cfg.timeout).toBe(12000);
    expect(body.systemInstruction.parts[0].text).toBe("SYS");
    expect(body.contents[0].parts).toEqual([{ text: "P" }]);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.temperature).toBe(0.35);
    expect(body.generationConfig.maxOutputTokens).toBe(450 + 1024);
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "low" });
  });
  test("GEMINI_MODEL is honoured; 2.5 uses a thinking budget of 0; 2.5 Pro sends no thinking config", () => {
    const p = provider();
    expect(p.geminiThinkingConfig("gemini-2.5-flash")).toEqual({ thinkingBudget: 0 });
    expect(p.geminiThinkingConfig("gemini-2.5-pro")).toBeNull();
    expect(p.geminiThinkingConfig("gemini-3.7-flash")).toEqual({ thinkingLevel: "low" });
    process.env.GEMINI_MODEL = "gemini-3.7-flash";
    expect(p.geminiModel()).toBe("gemini-3.7-flash");
    process.env.GEMINI_THINKING = "off";
    expect(p.geminiThinkingConfig("gemini-3.7-flash")).toBeNull();
  });
  test("thought parts are not returned as the answer", async () => {
    process.env.GEMINI_API_KEY = "g";
    axios.post.mockResolvedValue({ data: { candidates: [{ content: { parts: [{ text: "reasoning...", thought: true }, { text: "ANSWER" }] } }] } });
    expect(await provider().generateText({ prompt: "x" })).toBe("ANSWER");
  });
  test("a 400 about thinking is retried once without thinkingConfig", async () => {
    process.env.GEMINI_API_KEY = "g";
    const err = Object.assign(new Error("bad"), { response: { status: 400, data: { error: { message: "Thinking level not supported" } } } });
    axios.post.mockRejectedValueOnce(err).mockResolvedValueOnce(gem("fine"));
    expect(await provider().generateText({ prompt: "x" })).toBe("fine");
    expect(axios.post).toHaveBeenCalledTimes(2);
    expect(axios.post.mock.calls[1][1].generationConfig.thinkingConfig).toBeUndefined();
  });
});

describe("aiProvider - fallback", () => {
  test("Gemini failure falls back to Claude", async () => {
    process.env.GEMINI_API_KEY = "g"; process.env.ANTHROPIC_API_KEY = "a";
    axios.post.mockRejectedValueOnce(new Error("503")).mockResolvedValueOnce({ data: { content: [{ text: "from claude" }] } });
    expect(await provider().generateText({ system: "S", prompt: "P", maxTokens: 100, temperature: 0.2 })).toBe("from claude");
    const [url, body, cfg] = axios.post.mock.calls[1];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(cfg.headers["x-api-key"]).toBe("a");
    expect(body.messages).toEqual([{ role: "user", content: "P" }]);
    expect(body.system).toBe("S");
  });
  test("a blocked / empty Gemini answer also falls back", async () => {
    process.env.GEMINI_API_KEY = "g"; process.env.OPENAI_API_KEY = "o";
    axios.post
      .mockResolvedValueOnce({ data: { promptFeedback: { blockReason: "SAFETY" } } })
      .mockResolvedValueOnce({ data: { choices: [{ message: { content: "from openai" } }] } });
    expect(await provider().generateText({ prompt: "P", json: true })).toBe("from openai");
    expect(axios.post.mock.calls[1][1].response_format).toEqual({ type: "json_object" });
  });
  test("AI_FALLBACK=off stops after the first provider", async () => {
    process.env.GEMINI_API_KEY = "g"; process.env.ANTHROPIC_API_KEY = "a"; process.env.AI_FALLBACK = "off";
    axios.post.mockRejectedValue(new Error("down"));
    await expect(provider().generateText({ prompt: "P" })).rejects.toThrow("down");
    expect(axios.post).toHaveBeenCalledTimes(1);
  });
  test("throws when no provider is configured", async () => {
    await expect(provider().generateText({ prompt: "P" })).rejects.toThrow(/No AI provider/);
  });
});

describe("existing AI features now run through the provider", () => {
  test("interview turn (getMessiTurn) is answered by Gemini", async () => {
    process.env.GEMINI_API_KEY = "g";
    const turn = { intent: "answer", evaluation: "correct", score: 9, matchedKeywords: ["a", "b", "c"], missingKeywords: [], keywordMatchCount: 3, missingConcepts: [], messiReply: "Nice, thank you.", askFollowUp: false };
    axios.post.mockResolvedValue(gem(JSON.stringify(turn)));
    const { getMessiTurn } = require("../utils/claudeInterview");
    const session = { currentQuestionIndex: 0, questions: [{ question: "What is ICD-10?", correctAnswer: "A diagnosis code set", keywords: ["a", "b", "c"], expectedConcepts: [] }] };
    const out = await getMessiTurn({ session, candidateUtterance: "It is a diagnosis code set used in billing." });
    expect(axios.post.mock.calls[0][0]).toMatch(/generativelanguage\.googleapis\.com/);
    expect(axios.post.mock.calls[0][2].timeout).toBe(9000);
    expect(out.score).toBe(9);
    expect(out.keywordMatchCount).toBe(3);
  });
  test("interview turn falls back to the built-in comparison when every provider fails", async () => {
    process.env.GEMINI_API_KEY = "g";
    axios.post.mockRejectedValue(new Error("down"));
    const { getMessiTurn } = require("../utils/claudeInterview");
    const session = { currentQuestionIndex: 0, questions: [{ question: "What is ICD-10?", correctAnswer: "A diagnosis code set", keywords: ["diagnosis", "code", "set"], expectedConcepts: [] }] };
    const out = await getMessiTurn({ session, candidateUtterance: "It is a diagnosis code set." });
    expect(out).toBeTruthy();
    expect(typeof out.score).toBe("number");
  });
  test("video assessment translation + communication scoring use Gemini", async () => {
    process.env.GEMINI_API_KEY = "g";
    axios.post
      .mockResolvedValueOnce(gem(JSON.stringify({ translations: [{ index: 1, language: "English", translatedText: "I am a coder." }] })))
      .mockResolvedValueOnce(gem(JSON.stringify({ clarity: 80, fluency: 70, vocabularyGrammar: 60, confidenceDelivery: 90, contentRelevance: 100, overallFeedback: "Good.", answerNotes: [{ note: "Clear." }] })));
    const { evaluateAiVideoAssessment } = require("../utils/aiAssessment");
    const out = await evaluateAiVideoAssessment([{ questionId: 1, question: "Introduce yourself", transcript: "I am a medical coder with two years of experience." }], {});
    expect(axios.post).toHaveBeenCalledTimes(2);
    expect(out.rubric).toEqual({ clarity: 80, fluency: 70, vocabularyGrammar: 60, confidenceDelivery: 90, contentRelevance: 100 });
    expect(out.overallScore).toBe(80);
  });
});

describe("answer transcription (Gemini audio)", () => {
  const wav = () => Buffer.concat([Buffer.from("RIFF"), Buffer.from([36, 0, 0, 0]), Buffer.from("WAVEfmt "), Buffer.alloc(40)]);
  test("sniffAudioMime recognises formats from the bytes, not the label", () => {
    const { sniffAudioMime } = require("../utils/aiTranscribe");
    expect(sniffAudioMime(wav())).toBe("audio/wav");
    expect(sniffAudioMime(Buffer.concat([Buffer.from("OggS"), Buffer.alloc(20)]))).toBe("audio/ogg");
    expect(sniffAudioMime(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(20)]))).toBe("video/webm");
    expect(sniffAudioMime(Buffer.concat([Buffer.alloc(4), Buffer.from("ftypmp42"), Buffer.alloc(8)]))).toBe("video/mp4");
    expect(sniffAudioMime(Buffer.from("not audio at all, just text"))).toBeNull();
  });
  test("sends the audio inline to Gemini, verbatim-transcript prompt, temperature 0", async () => {
    process.env.GEMINI_API_KEY = "g";
    axios.post.mockResolvedValue(gem(JSON.stringify({ transcript: "  um  I am   a coder ", language: "English" })));
    const { transcribeAnswerAudio } = require("../utils/aiTranscribe");
    const out = await transcribeAnswerAudio({ buffer: wav(), question: "Introduce yourself" });
    expect(out).toEqual({ transcript: "um I am a coder", language: "English" });
    const body = axios.post.mock.calls[0][1];
    expect(body.contents[0].parts[0].inlineData.mimeType).toBe("audio/wav");
    expect(body.contents[0].parts[0].inlineData.data).toBe(wav().toString("base64"));
    expect(body.contents[0].parts[1].text).toMatch(/EXACTLY/);
    expect(body.contents[0].parts[1].text).toMatch(/Introduce yourself/);
    expect(body.generationConfig.temperature).toBe(0);
  });
  test("an answer with no speech comes back empty", async () => {
    process.env.GEMINI_API_KEY = "g";
    axios.post.mockResolvedValue(gem(JSON.stringify({ transcript: "", language: "unknown" })));
    const { transcribeAnswerAudio } = require("../utils/aiTranscribe");
    expect((await transcribeAnswerAudio({ buffer: wav() })).transcript).toBe("");
  });
  test("refuses without a Gemini key, with unknown formats and with oversized audio - and never calls the API", async () => {
    const { transcribeAnswerAudio, MAX_AUDIO_BYTES } = require("../utils/aiTranscribe");
    await expect(transcribeAnswerAudio({ buffer: wav() })).rejects.toThrow(/not configured/);
    process.env.GEMINI_API_KEY = "g";
    await expect(transcribeAnswerAudio({ buffer: Buffer.from("plain text file contents") })).rejects.toThrow(/Unsupported/);
    await expect(transcribeAnswerAudio({ buffer: Buffer.alloc(0) })).rejects.toThrow(/No audio/);
    const big = Buffer.concat([wav(), Buffer.alloc(MAX_AUDIO_BYTES)]);
    await expect(transcribeAnswerAudio({ buffer: big })).rejects.toThrow(/too large/);
    expect(axios.post).not.toHaveBeenCalled();
  });
  test("does not fall back to Claude/OpenAI for audio", async () => {
    process.env.GEMINI_API_KEY = "g"; process.env.ANTHROPIC_API_KEY = "a";
    axios.post.mockRejectedValue(new Error("down"));
    const { transcribeAnswerAudio } = require("../utils/aiTranscribe");
    await expect(transcribeAnswerAudio({ buffer: wav() })).rejects.toThrow("down");
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(axios.post.mock.calls[0][0]).toMatch(/generativelanguage/);
  });
});
