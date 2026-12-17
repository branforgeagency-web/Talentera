import { describe, it, expect, vi } from "vitest";
import { MEDIAPIPE_WASM_URL, MEDIAPIPE_VERSION, FACE_MODEL_URL, OBJECT_MODEL_URL, withRetry } from "../src/utils/mediapipeConfig";
import { flagLabel } from "../src/utils/proctorFlags";
import pkg from "../package.json";

describe("mediapipe config", () => {
  it("is pinned to the installed library version, never @latest", () => {
    expect(MEDIAPIPE_WASM_URL).not.toMatch(/@latest/);
    expect(MEDIAPIPE_WASM_URL).toContain(`@${MEDIAPIPE_VERSION}/`);
    expect(pkg.dependencies["@mediapipe/tasks-vision"].replace(/^[\^~]/, "").startsWith(MEDIAPIPE_VERSION.split(".")[0])).toBe(true);
  });
  it("points at the face and object models", () => {
    expect(FACE_MODEL_URL).toMatch(/face_landmarker\.task$/);
    expect(OBJECT_MODEL_URL).toMatch(/efficientdet_lite0\.tflite$/);
  });
});

describe("withRetry", () => {
  it("returns on the first success without waiting", async () => {
    const fn = vi.fn().mockResolvedValue("ok");
    expect(await withRetry(fn, { delayMs: 1 })).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("retries a failing call and succeeds on a later attempt", async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error("net")).mockRejectedValueOnce(new Error("net")).mockResolvedValue("ok");
    expect(await withRetry(fn, { attempts: 3, delayMs: 1 })).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(3);
  });
  it("throws the last error after the final attempt", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("still down"));
    await expect(withRetry(fn, { attempts: 3, delayMs: 1 })).rejects.toThrow("still down");
    expect(fn).toHaveBeenCalledTimes(3);
  });
  it("stops retrying when asked to (page left)", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("x"));
    await expect(withRetry(fn, { attempts: 5, delayMs: 1, shouldStop: () => true })).rejects.toThrow("x");
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("flag labels", () => {
  it("labels the face-check-unavailable flag", () => {
    expect(flagLabel("face_check_unavailable")).toBe("Face checks could not run on this device");
  });
});
