import { describe, it, expect } from "vitest";

// transcribeAnswer.js imports the API client at module load; stub it so the WAV encoder can be tested alone.
import { vi } from "vitest";
vi.mock("../src/api/client", () => ({ default: { post: vi.fn() } }));

import { encodeWav, transcribeRecording } from "../src/utils/transcribeAnswer";

const readAscii = (dv, off, n) => Array.from({ length: n }, (_, i) => String.fromCharCode(dv.getUint8(off + i))).join("");
const toView = async (blob) => new DataView(await blob.arrayBuffer());

describe("encodeWav", () => {
  it("writes a valid 16 kHz mono 16-bit PCM WAV header", async () => {
    const dv = await toView(encodeWav(new Float32Array(1600), 16000));
    expect(readAscii(dv, 0, 4)).toBe("RIFF");
    expect(readAscii(dv, 8, 4)).toBe("WAVE");
    expect(readAscii(dv, 12, 4)).toBe("fmt ");
    expect(dv.getUint16(20, true)).toBe(1); // PCM
    expect(dv.getUint16(22, true)).toBe(1); // mono
    expect(dv.getUint32(24, true)).toBe(16000);
    expect(dv.getUint16(34, true)).toBe(16);
    expect(readAscii(dv, 36, 4)).toBe("data");
    expect(dv.getUint32(40, true)).toBe(3200);
    expect(dv.byteLength).toBe(44 + 3200);
  });
  it("converts samples and clips out-of-range values", async () => {
    const dv = await toView(encodeWav(new Float32Array([0, 1, -1, 2, -2, 0.5]), 16000));
    const s = (i) => dv.getInt16(44 + i * 2, true);
    expect(s(0)).toBe(0);
    expect(s(1)).toBe(32767);
    expect(s(2)).toBe(-32768);
    expect(s(3)).toBe(32767);
    expect(s(4)).toBe(-32768);
    expect(s(5)).toBe(Math.trunc(0.5 * 0x7fff));
  });
});

describe("transcribeRecording", () => {
  it("returns an empty string (so the browser transcript is kept) when there is nothing usable", async () => {
    expect(await transcribeRecording(null, "q")).toBe("");
    expect(await transcribeRecording(new File([], "a.webm"), "q")).toBe("");
  });
  it("returns an empty string instead of throwing when audio cannot be decoded here", async () => {
    // no AudioContext in the test environment -> must fail soft
    expect(await transcribeRecording(new File([new Uint8Array([1, 2, 3])], "a.webm", { type: "video/webm" }), "q")).toBe("");
  });
});
