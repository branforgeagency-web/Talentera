const { generateWithGemini, hasGeminiKey } = require("./aiProvider");

/**
 * Speech-to-text for a candidate's recorded answer, using Gemini audio input.
 * Used by the Stage 5 video assessment so the report is based on a reliable
 * transcript instead of only the browser's built-in SpeechRecognition (which
 * exists mainly in Chrome/Edge and often drops or garbles accented speech).
 *
 * The audio is sent to Gemini for this one request and is NOT stored by us.
 */

// Gemini accepts inline media up to ~20 MB per request; keep a margin.
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

/** Work out the media type from the file's first bytes (never trust the upload's label). */
function sniffAudioMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const ascii = (a, b) => buf.toString("latin1", a, b);
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return "audio/wav";
  if (ascii(0, 3) === "ID3" || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return "audio/mp3";
  if (ascii(0, 4) === "OggS") return "audio/ogg";
  if (ascii(0, 4) === "fLaC") return "audio/flac";
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return "video/webm";
  if (ascii(4, 8) === "ftyp") return "video/mp4";
  return null;
}

function parseJson(raw) {
  let t = String(raw || "").trim();
  if (t.startsWith("```")) t = t.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(t);
}

/**
 * @param {object} opts
 * @param {Buffer} opts.buffer      audio bytes
 * @param {string} [opts.question]  the question that was asked (context only)
 * @returns {Promise<{transcript: string, language: string}>}
 * @throws on missing key, unsupported/oversized audio, or a failed call
 */
async function transcribeAnswerAudio({ buffer, question = "" }) {
  if (!hasGeminiKey()) throw new Error("Gemini is not configured");
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error("No audio received");
  if (buffer.length > MAX_AUDIO_BYTES) throw new Error("Audio is too large to transcribe");
  const mimeType = sniffAudioMime(buffer);
  if (!mimeType) throw new Error("Unsupported audio format");

  const prompt = `This audio is a job candidate's spoken answer to an interview question${
    question ? ` (the question was: "${String(question).slice(0, 400)}")` : ""
  }.

Transcribe EXACTLY what the candidate said:
- Word for word. Keep filler words (um, uh, like, you know), repetitions and false starts. Do NOT correct grammar, fix wording, summarize or add anything.
- If part of the audio is unintelligible, skip it; never guess or invent words.
- If there is no intelligible speech at all, return an empty transcript.
- If the candidate speaks a language other than English, transcribe it as spoken.

Return strictly JSON: {"transcript": "<the words spoken>", "language": "<main spoken language, e.g. English, Hindi, Tamil>"}`;

  const raw = await generateWithGemini({
    system: "You are an accurate speech-to-text transcriber. You never invent or polish what was said. Output strictly JSON.",
    prompt,
    parts: [{ inlineData: { mimeType, data: buffer.toString("base64") } }],
    maxTokens: 3000,
    temperature: 0,
    timeoutMs: 60000,
    json: true,
  });

  const parsed = parseJson(raw);
  return {
    transcript: String(parsed.transcript || "").replace(/\s+/g, " ").trim(),
    language: String(parsed.language || "unknown").trim() || "unknown",
  };
}

module.exports = { transcribeAnswerAudio, sniffAudioMime, MAX_AUDIO_BYTES };
