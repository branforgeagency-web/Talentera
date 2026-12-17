import api from "../api/client";

// Recordings bigger than this are not decoded in the browser (memory); the
// browser's own live transcript is used instead.
const MAX_DECODE_BYTES = 60 * 1024 * 1024;
const TARGET_RATE = 16000;

function writeAscii(view, offset, text) {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
}

/** Mono Float32 samples -> 16-bit PCM WAV blob. */
export function encodeWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i += 1, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

/**
 * Decode the audio of a recorded video/audio file and return it as a small
 * 16 kHz mono WAV (about 1 MB per 30 s), which every browser can produce and
 * Gemini accepts directly.
 */
export async function recordingToWav(file) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Ctx || !Offline) throw new Error("Audio decoding is not supported in this browser");
  const ctx = new Ctx();
  try {
    const data = await file.arrayBuffer();
    const decoded = await new Promise((resolve, reject) => {
      ctx.decodeAudioData(data, resolve, reject);
    });
    const frames = Math.max(1, Math.ceil(decoded.duration * TARGET_RATE));
    const offline = new Offline(1, frames, TARGET_RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return encodeWav(rendered.getChannelData(0), TARGET_RATE);
  } finally {
    try {
      ctx.close();
    } catch (e) {
      /* best effort */
    }
  }
}

/**
 * Ask the server (Gemini) to transcribe the spoken answer in a recording.
 * Never throws: returns "" on any problem so the caller keeps the browser's
 * own transcript.
 */
export async function transcribeRecording(file, question) {
  try {
    if (!file || file.size === 0 || file.size > MAX_DECODE_BYTES) return "";
    const wav = await recordingToWav(file);
    const form = new FormData();
    form.append("video", new File([wav], "answer.wav", { type: "audio/wav" }));
    if (question) form.append("question", question);
    const res = await api.post("/candidate/ai-video/transcribe", form, { timeout: 90000 });
    return res.data?.success && typeof res.data.transcript === "string" ? res.data.transcript.trim() : "";
  } catch (err) {
    console.warn("AI transcription unavailable, using the browser transcript:", err?.message || err);
    return "";
  }
}
