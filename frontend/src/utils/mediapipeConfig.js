// One place for where the on-device proctoring models load from.
//
// The version is pinned to the installed @mediapipe/tasks-vision package so the wasm runtime always matches the
// JS library ("@latest" can change under a live site and break camera checks without any deploy).
// To avoid depending on public CDNs, host the files yourself and set these in the frontend env:
//   VITE_MEDIAPIPE_WASM_URL          folder holding node_modules/@mediapipe/tasks-vision/wasm/*
//   VITE_MEDIAPIPE_FACE_MODEL_URL    face_landmarker.task
//   VITE_MEDIAPIPE_OBJECT_MODEL_URL  efficientdet_lite0.tflite
const env = (typeof import.meta !== "undefined" && import.meta.env) || {};

export const MEDIAPIPE_VERSION = "1.0.1";
export const MEDIAPIPE_WASM_URL = env.VITE_MEDIAPIPE_WASM_URL || `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
export const FACE_MODEL_URL =
  env.VITE_MEDIAPIPE_FACE_MODEL_URL || "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
export const OBJECT_MODEL_URL =
  env.VITE_MEDIAPIPE_OBJECT_MODEL_URL || "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";

/**
 * Runs fn() and retries on failure (a flaky network is the usual cause when a model fails to download).
 * Waits delayMs, then 2x, 3x ... between attempts. Throws the last error if every attempt fails.
 */
export async function withRetry(fn, { attempts = 3, delayMs = 1500, shouldStop = () => false } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn(i);
    } catch (err) {
      lastErr = err;
      if (shouldStop() || i === attempts - 1) break;
      await new Promise((r) => setTimeout(r, delayMs * (i + 1)));
    }
  }
  throw lastErr;
}
