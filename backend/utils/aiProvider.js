const axios = require("axios");

/**
 * One place for every text-generation LLM call in the backend.
 *
 * Provider choice (first one that has a key wins, then the rest act as
 * automatic fallbacks if a call fails):
 *   AI_PROVIDER=gemini | claude | openai   (preferred provider, optional)
 *   With no AI_PROVIDER set the order is gemini, claude, openai - so adding
 *   GEMINI_API_KEY is enough to move to Gemini, and AI_PROVIDER=claude moves
 *   straight back without a deploy.
 *   AI_FALLBACK=off  -> never fall back to another provider.
 *
 * Keys (backend env only, never sent to the browser):
 *   GEMINI_API_KEY (or GOOGLE_API_KEY), CLAUDE_API_KEY / ANTHROPIC_API_KEY,
 *   OPENAI_API_KEY
 *
 * Gemini tuning (all optional):
 *   GEMINI_MODEL           model code, default gemini-3.5-flash
 *   GEMINI_THINKING_LEVEL  Gemini 3+ thinking level, default "low"
 *   GEMINI_THINKING=off    do not send any thinkingConfig
 */

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash";
const CLAUDE_URL = "https://api.anthropic.com/v1/messages";
const CLAUDE_MODEL = "claude-haiku-4-5-20251001";
const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const OPENAI_MODEL = "gpt-4o-mini";

// Gemini counts "thinking" tokens against maxOutputTokens, so a small cap
// (e.g. 450 for an interview reply) could be eaten by thinking and truncate
// the JSON. Give every Gemini call this much extra room.
const GEMINI_OUTPUT_HEADROOM = 1024;

const KEY_GETTERS = {
  gemini: () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "",
  claude: () => process.env.CLAUDE_API_KEY || process.env.ANTHROPIC_API_KEY || "",
  openai: () => process.env.OPENAI_API_KEY || "",
};
const DEFAULT_ORDER = ["gemini", "claude", "openai"];

function providerOrder() {
  const available = DEFAULT_ORDER.filter((p) => KEY_GETTERS[p]());
  const preferred = String(process.env.AI_PROVIDER || "").trim().toLowerCase();
  if (preferred && available.includes(preferred)) {
    return [preferred, ...available.filter((p) => p !== preferred)];
  }
  return available;
}

function hasLlmKey() {
  return providerOrder().length > 0;
}

function geminiModel() {
  return String(process.env.GEMINI_MODEL || "").trim() || DEFAULT_GEMINI_MODEL;
}

// Gemini 2.5 takes a token budget, Gemini 3+ takes a level; sending both to a
// Gemini 3 model is an error. 2.5 Pro cannot turn thinking off.
function geminiThinkingConfig(model) {
  if (String(process.env.GEMINI_THINKING || "").toLowerCase() === "off") return null;
  if (/gemini-2\.5-pro/i.test(model)) return null;
  if (/gemini-2\./i.test(model)) return { thinkingBudget: 0 };
  return { thinkingLevel: String(process.env.GEMINI_THINKING_LEVEL || "low").toLowerCase() };
}

function geminiText(data) {
  const cand = data?.candidates?.[0];
  const parts = cand?.content?.parts || [];
  const text = parts
    .filter((p) => p && typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("");
  if (!text.trim()) {
    const why = data?.promptFeedback?.blockReason || cand?.finishReason || "empty response";
    throw new Error(`Gemini returned no text (${why})`);
  }
  return text;
}

async function callGemini({ system, prompt, parts, maxTokens, temperature, timeoutMs, json }) {
  const model = geminiModel();
  const generationConfig = {
    temperature,
    maxOutputTokens: (maxTokens || 1024) + GEMINI_OUTPUT_HEADROOM,
  };
  if (json) generationConfig.responseMimeType = "application/json";
  const thinking = geminiThinkingConfig(model);
  if (thinking) generationConfig.thinkingConfig = thinking;

  // `parts` (Gemini only) carries non-text input such as { inlineData: { mimeType, data } }.
  const userParts = [...(Array.isArray(parts) ? parts : []), { text: prompt }];
  const body = { contents: [{ role: "user", parts: userParts }], generationConfig };
  if (system) body.systemInstruction = { parts: [{ text: system }] };

  const url = `${GEMINI_BASE}/${encodeURIComponent(model)}:generateContent`;
  const config = {
    headers: { "x-goog-api-key": KEY_GETTERS.gemini(), "content-type": "application/json" },
    timeout: timeoutMs || 25000,
  };

  try {
    const response = await axios.post(url, body, config);
    return geminiText(response.data);
  } catch (err) {
    // A model that rejects the thinking setting: retry once without it.
    const detail = JSON.stringify(err.response?.data || "");
    if (err.response?.status === 400 && generationConfig.thinkingConfig && /thinking/i.test(detail)) {
      delete generationConfig.thinkingConfig;
      const response = await axios.post(url, body, config);
      return geminiText(response.data);
    }
    throw err;
  }
}

async function callClaude({ system, prompt, maxTokens, temperature, timeoutMs }) {
  const response = await axios.post(
    CLAUDE_URL,
    {
      model: CLAUDE_MODEL,
      max_tokens: maxTokens || 1024,
      ...(system ? { system } : {}),
      messages: [{ role: "user", content: prompt }],
      temperature,
    },
    {
      headers: {
        "x-api-key": KEY_GETTERS.claude(),
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      timeout: timeoutMs || 25000,
    }
  );
  const text = response.data?.content?.[0]?.text || "";
  if (!text.trim()) throw new Error("Claude returned no text");
  return text;
}

async function callOpenAi({ system, prompt, temperature, timeoutMs, json }) {
  const messages = [];
  if (system) messages.push({ role: "system", content: system });
  messages.push({ role: "user", content: prompt });
  const response = await axios.post(
    OPENAI_URL,
    {
      model: OPENAI_MODEL,
      messages,
      temperature,
      ...(json ? { response_format: { type: "json_object" } } : {}),
    },
    {
      headers: { Authorization: `Bearer ${KEY_GETTERS.openai()}`, "content-type": "application/json" },
      timeout: timeoutMs || 25000,
    }
  );
  const text = response.data?.choices?.[0]?.message?.content || "";
  if (!text.trim()) throw new Error("OpenAI returned no text");
  return text;
}

const CALLERS = { gemini: callGemini, claude: callClaude, openai: callOpenAi };

/**
 * Generate text with the preferred provider, falling back to the next
 * configured one if the call fails.
 *
 * @param {object} opts
 * @param {string} [opts.system]
 * @param {string} opts.prompt
 * @param {number} [opts.maxTokens]
 * @param {number} [opts.temperature]
 * @param {number} [opts.timeoutMs]
 * @param {boolean} [opts.json]  ask the provider for JSON output
 * @returns {Promise<string>} the model's text
 * @throws when no provider is configured or every provider failed
 */
// Provider circuit breaker. A key that is rejected (401/403) is skipped for AUTH_COOLDOWN_MS, and a provider
// that keeps failing (timeouts, 5xx, 429) is skipped for FAIL_COOLDOWN_MS after FAIL_LIMIT failures in a row, so a
// live voice turn does not spend its time budget on a provider that is known to be down. If every provider is in
// cooldown they are all tried anyway - the breaker never makes a working setup fail.
const AUTH_COOLDOWN_MS = 10 * 60 * 1000;
const FAIL_COOLDOWN_MS = 30 * 1000;
const FAIL_LIMIT = 3;
const breaker = new Map(); // name -> { fails, until }

function providerSkipped(name, now = Date.now()) {
  const b = breaker.get(name);
  return Boolean(b && b.until > now);
}
function recordSuccess(name) {
  breaker.delete(name);
}
function recordFailure(name, err, now = Date.now()) {
  const status = err && err.response && err.response.status;
  const b = breaker.get(name) || { fails: 0, until: 0 };
  b.fails += 1;
  if (status === 401 || status === 403) b.until = now + AUTH_COOLDOWN_MS;
  else if (b.fails >= FAIL_LIMIT) b.until = now + FAIL_COOLDOWN_MS;
  breaker.set(name, b);
}
function resetBreaker() {
  breaker.clear();
}

async function generateText(opts) {
  let order = providerOrder();
  if (!order.length) throw new Error("No AI provider key configured");
  if (String(process.env.AI_FALLBACK || "").toLowerCase() === "off") order = order.slice(0, 1);
  const live = order.filter((n) => !providerSkipped(n));
  if (live.length) order = live;

  // Optional overall time budget (live voice turns): do not start another provider once it is spent.
  const started = Date.now();
  const budget = Number(opts && opts.budgetMs) > 0 ? Number(opts.budgetMs) : 0;

  let lastErr = null;
  for (const name of order) {
    if (budget && lastErr && Date.now() - started >= budget) break;
    try {
      const text = await CALLERS[name](opts);
      recordSuccess(name);
      return text;
    } catch (err) {
      lastErr = err;
      recordFailure(name, err);
      console.warn(`AI provider "${name}" failed${order.length > 1 ? ", trying next" : ""}:`, err.message);
    }
  }
  throw lastErr || new Error("AI generation failed");
}

/**
 * Gemini-only call, for input the other providers cannot take here (audio).
 * Same options as generateText plus `parts`. No fallback provider.
 * @throws when GEMINI_API_KEY is not configured or the call fails
 */
async function generateWithGemini(opts) {
  if (!KEY_GETTERS.gemini()) throw new Error("GEMINI_API_KEY is not configured");
  return callGemini(opts);
}

function hasGeminiKey() {
  return Boolean(KEY_GETTERS.gemini());
}

module.exports = {
  generateText,
  generateWithGemini,
  hasGeminiKey,
  hasLlmKey,
  providerOrder,
  geminiModel,
  geminiThinkingConfig,
  KEY_GETTERS,
  GEMINI_BASE,
  resetBreaker,
};
