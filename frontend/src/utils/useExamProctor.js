import { useEffect, useRef, useState } from "react";
import { FilesetResolver, ObjectDetector } from "@mediapipe/tasks-vision";
import { loadLandmarker, reloadLandmarkerOnCpu } from "./useFacePresence";
import { MEDIAPIPE_WASM_URL, OBJECT_MODEL_URL, withRetry } from "./mediapipeConfig";
import { classifyFrame, createFlagTracker, gazeFromBlendshapes } from "./examProctor";

const SAMPLE_MS = 400;
const PHONE_EVERY_MS = 1000;  // the phone check is heavier, so it runs less often
const PHONE_HOLD_MS = 2500;   // a phone in the hand drops in and out of detection; treat it as still there this long
const PHONE_MIN_SCORE = 0.35;
const MAX_FAILED_FRAMES = 5;  // graphics-card mode can load fine and then fail on every frame
const DARK_FRAME_LUMA = 14; // same "covered lens" limit as useFacePresence

function isDark(video, canvasRef) {
  try {
    if (!canvasRef.current) {
      canvasRef.current = document.createElement("canvas");
      canvasRef.current.width = 32;
      canvasRef.current.height = 24;
    }
    const ctx = canvasRef.current.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, 32, 24);
    const data = ctx.getImageData(0, 0, 32, 24).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    return sum / (data.length / 4) < DARK_FRAME_LUMA;
  } catch {
    return false;
  }
}

let phoneDetectorPromise = null;
function loadPhoneDetector() {
  if (!phoneDetectorPromise) {
    phoneDetectorPromise = withRetry(async () => {
      const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
      return ObjectDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: OBJECT_MODEL_URL, delegate: "CPU" },
        runningMode: "VIDEO",
        scoreThreshold: PHONE_MIN_SCORE,
        maxResults: 3,
        categoryAllowlist: ["cell phone"],
      });
    }).catch((err) => {
      phoneDetectorPromise = null;
      throw err;
    });
  }
  return phoneDetectorPromise;
}

/**
 * Watches the exam webcam on the candidate's own device (MediaPipe - nothing is uploaded for this) and reports
 * onFlag(type) when the face is missing, a second person or a mobile phone is in view, the candidate looks away
 * or down for too long, or the lens is covered. Flags are for the employer to review; nothing here stops the exam.
 *
 * The models start loading as soon as the hook mounts (while the candidate reads the rules), so checks are ready
 * when the timer starts. Checks run only while `active`.
 * Returns { warning, status } - warning is the condition currently being shown to the candidate.
 * If the face model cannot load (offline, old device) the exam carries on without these checks.
 */
export default function useExamProctor(videoRef, active, onFlag) {
  const [warning, setWarning] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | failed
  const onFlagRef = useRef(onFlag);
  const canvasRef = useRef(null);
  const landmarkerRef = useRef(null);
  const phoneRef = useRef(null);

  useEffect(() => {
    onFlagRef.current = onFlag;
  }, [onFlag]);

  useEffect(() => {
    let cancelled = false;
    loadLandmarker()
      .then((lm) => {
        if (cancelled) return;
        landmarkerRef.current = lm;
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("failed");
      });
    // Optional: without it the face checks still run
    loadPhoneDetector().then((d) => { if (!cancelled) phoneRef.current = d; }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!active || status !== "ready") return undefined;
    const tracker = createFlagTracker({ onFlag: (type) => onFlagRef.current && onFlagRef.current(type) });
    let stopped = false;
    let last = null;
    let lastPhoneCheck = 0;
    let phoneSeenAt = -Infinity;
    let failedFrames = 0;
    let reloading = false;
    const timer = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth || reloading) return; // nothing to judge yet
      const covered = isDark(video, canvasRef);
      let faceCount = 0;
      let landmarks = null;
      let gaze = null;
      if (!covered) {
        try {
          const res = landmarkerRef.current.detectForVideo(video, performance.now());
          const faces = res?.faceLandmarks || [];
          faceCount = faces.length;
          landmarks = faces[0] || null;
          gaze = gazeFromBlendshapes(res?.faceBlendshapes?.[0]?.categories);
          failedFrames = 0;
        } catch {
          failedFrames += 1; // a failed frame is not evidence of anything
          if (failedFrames >= MAX_FAILED_FRAMES) {
            reloading = true;
            reloadLandmarkerOnCpu()
              .then((lm) => { landmarkerRef.current = lm; failedFrames = 0; reloading = false; })
              .catch(() => { if (!stopped) setStatus("failed"); });
          }
          return;
        }
        const now = performance.now();
        if (phoneRef.current && now - lastPhoneCheck >= PHONE_EVERY_MS) {
          lastPhoneCheck = now;
          try {
            if ((phoneRef.current.detectForVideo(video, now).detections || []).length) phoneSeenAt = now;
          } catch { /* phone check is optional */ }
        }
      }
      const phone = performance.now() - phoneSeenAt < PHONE_HOLD_MS;
      const shown = tracker.update(classifyFrame({ covered, faceCount, landmarks, gaze, phone }), Date.now());
      if (shown !== last) {
        last = shown;
        setWarning(shown);
      }
    }, SAMPLE_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
      setWarning(null);
    };
  }, [active, status, videoRef]);

  return { warning, status };
}
