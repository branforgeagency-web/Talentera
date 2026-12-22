import React, { useState, useEffect, useRef, useCallback } from "react";
import { MEDIAPIPE_WASM_URL, FACE_MODEL_URL } from "../utils/mediapipeConfig";
import { startVoiceDetector } from "../utils/voiceDetector.js";
import { createPortal } from "react-dom";
import { FilesetResolver, FaceLandmarker } from "@mediapipe/tasks-vision";
import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
  Eye,
  Camera,
  ChevronRight,
  ChevronLeft,
  Bot,
  Sparkles,
  Clock,
  Flag,
  RotateCcw,
  Activity,
  Maximize2,
  Volume2,
} from "lucide-react";
import { createMotionDetector, detectBackgroundMotion } from "../utils/proctorMotionDetector";
import {
  attachExamLockdown,
  exitExamFullscreen,
  isFullscreenActive,
  isMultiMonitor,
  LOCKDOWN_DESCRIPTIONS,
  LOCKDOWN_TITLES,
  MAX_MALPRACTICE_STRIKES,
  requestExamFullscreen,
} from "../utils/examLockdown";

/**
 * AI Proctoring and Assessment Screen Component
 * 
 * Requirements implemented:
 * 1. Candidate webcam feed via navigator.mediaDevices.getUserMedia (mirrored scale-x-[-1]).
 * 2. Google MediaPipe @mediapipe/tasks-vision Face Landmarker via WebAssembly (FilesetResolver.forVisionTasks)
 *    running on-device inference with GPU delegate (CPU fallback).
 * 3. runningMode: 'VIDEO' in synchronized requestAnimationFrame loop.
 * 4. Facial landmark geometric ratios:
 *    - Yaw (Head Turn): Nose (1) to Left Cheek (234) vs Right Cheek (454).
 *      * Ratio < 0.45 (Turned Right) -> "Please look directly at the screen"
 *      * Ratio > 2.20 (Turned Left)  -> "Please look directly at the screen"
 *    - Pitch (Tilt Up/Down): Nose (1) to Forehead (10) vs Chin (152).
 *      * Ratio < 0.50 or > 2.20      -> "Keep your gaze centered on the interview"
 *    - Empty landmarks:              -> "Face not detected! Please stay centered in frame"
 * 5. Debounced warning banner overlay positioned over candidate camera feed with glowing red alert borders.
 * 6. Numeric attentionWarningsCount logging all infractions.
 * 7. Clean unmount stopping all camera stream tracks and canceling animation frames.
 * 8. Split screen layout:
 *    - Left Pane (70%): Big candidate webcam feed, live status indicator, mirrored horizontal video, glowing red warning banner overlay.
 *    - Right Pane (30%): AI Interviewer side-panel with bot avatar card, dynamic question block, Next Question button, and real-time proctoring telemetry pill.
 */

// Pinned to the installed package version: "@latest" redirects on every load and can't be cached long-term
// (it could also serve a WASM build that doesn't match the JS in package.json).
const MEDIAPIPE_WASM_PATH = MEDIAPIPE_WASM_URL;
const MEDIAPIPE_MODEL_PATH = FACE_MODEL_URL;

// Calibrated geometric ratio thresholds with increased tolerance for reading question panels and natural movements
// Download the face model + WASM once per page load and reuse it (retakes, re-mounts, React StrictMode).
// Call preloadProctoringModel() as soon as the assessment instructions show, so the ~15 MB download
// happens while the candidate reads, not after they press Start.
let modelBufferPromise = null;
export function preloadProctoringModel() {
  if (!modelBufferPromise) {
    modelBufferPromise = fetch(MEDIAPIPE_MODEL_PATH, { cache: "force-cache" })
      .then((r) => { if (!r.ok) throw new Error(`Model download failed (${r.status})`); return r.arrayBuffer(); })
      .then((b) => new Uint8Array(b))
      .catch((e) => { modelBufferPromise = null; throw e; });
    // warm the browser cache for the WASM runtime too
    fetch(`${MEDIAPIPE_WASM_PATH}/vision_wasm_internal.wasm`, { cache: "force-cache" }).catch(() => {});
    fetch(`${MEDIAPIPE_WASM_PATH}/vision_wasm_internal.js`, { cache: "force-cache" }).catch(() => {});
  }
  return modelBufferPromise;
}

export const DEFAULT_PROCTOR_THRESHOLDS = {
  YAW_MIN: 0.30,   // Ratio < 0.30 (Turned Right - generous tolerance to read question panel on right side)
  YAW_MAX: 3.20,   // Ratio > 3.20 (Turned Left)
  PITCH_MIN: 0.40, // Ratio < 0.40 (Looking Up)
  PITCH_MAX: 2.15, // Ratio > 2.15 (Looking Down - calibrated for laptop top-bezel cameras; only flags severe downward tilt at phone/desk)
  CONSECUTIVE_ANOMALIES: 18, // ~600ms of sustained looking away before triggering warning
  CONSECUTIVE_PITCH_ANOMALIES: 40, // ~1.3s sustained downward/upward tilt before warning
  CONSECUTIVE_NORMALS: 2,   // 2 consecutive normal frames to clear
  MIN_WARNING_DISPLAY_MS: 2000, // Warning banner display duration
};

export default function AiProctoringScreen({
  questions = [],
  candidateName = "Candidate",
  candidateRole = "Candidate",
  domainTitle = "Healthcare RCM Assessment",
  timeLimitSeconds = 20 * 60,
  onSubmit,
  onCancel,
  initialAnswers = {},
  thresholds = DEFAULT_PROCTOR_THRESHOLDS,
}) {
  // ──────────────────────────────────────────────────────────────────────────
  // 1. REFS & CAMERA / MEDIAPIPE STATE
  // ──────────────────────────────────────────────────────────────────────────
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const animFrameRef = useRef(null);
  const landmarkerRef = useRef(null);
  const lastVideoTimeRef = useRef(-1);

  const consecutiveAnomaliesRef = useRef(0);
  const consecutiveNormalsRef = useRef(0);
  const lastInfractionTimestampRef = useRef(0);
  const warningShownAtRef = useRef(0); // timestamp the warning banner last became visible - used to enforce a minimum on-screen duration
  const proctorGraceUntilRef = useRef(Date.now() + 4000); // short warmup grace window while camera/model settles

  // ──────────────────────────────────────────────────────────────────────────
  // 2. QUESTION & TIMER STATE
  // ──────────────────────────────────────────────────────────────────────────
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState(initialAnswers);
  const [flagged, setFlagged] = useState({});
  const [timeRemaining, setTimeRemaining] = useState(timeLimitSeconds);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const activeQuestion = questions[currentQuestionIndex] || null;

  // Synchronized State Tracking Refs for Instant Auto-Submit
  const answersRef = useRef(initialAnswers);
  const timeRemainingRef = useRef(timeLimitSeconds);
  const attentionWarningsCountRef = useRef(0);
  const tabSwitchCountRef = useRef(0);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    timeRemainingRef.current = timeRemaining;
  }, [timeRemaining]);

  // Component & Model Lifecycle
  const [modelLoading, setModelLoading] = useState(true);
  const [modelError, setModelError] = useState(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [delegateUsed, setDelegateUsed] = useState("GPU");

  // Telemetry & Proctoring Metrics
  const [attentionWarningsCount, setAttentionWarningsCount] = useState(0);
  const [isWarningActive, setIsWarningActive] = useState(false);
  const [currentWarningMessage, setCurrentWarningMessage] = useState("");
  const [activeAnomalyType, setActiveAnomalyType] = useState(null); // 'turned_left' | 'turned_right' | 'pitch' | 'no_face' | 'multiple_faces' | 'background_movement'
  const [yawRatio, setYawRatio] = useState(1.0);
  const [pitchRatio, setPitchRatio] = useState(1.0);
  const [currentPosture, setCurrentPosture] = useState("centered"); // 'centered' | 'turned_left' | 'turned_right' | 'looking_up' | 'looking_down' | 'no_face' | 'multiple_faces' | 'bg_movement'
  const [bgMovementActive, setBgMovementActive] = useState(false);
  const [voiceDetected, setVoiceDetected] = useState(false);
  const voiceActiveRef = useRef(false);
  const [faceCountVal, setFaceCountVal] = useState(1);
  const motionDetectorRef = useRef(null);
  const bgWarningsCountedRef = useRef(0);
  const audioContextRef = useRef(null);

  useEffect(() => {
    motionDetectorRef.current = createMotionDetector({
      width: 120,
      height: 90,
      checkIntervalMs: 80,
      lumaDiffThreshold: 28, // per-pixel brightness change that counts as movement (a person walking past is well above this)
      motionRatioThreshold: 0.05, // >=5% of the background must change
      minPixelsThreshold: 450,
      sustainFrames: 10, // ~0.8 s of continuous movement before alerting
      warmupFrames: 40, // ~3 s after camera start: ignore auto-exposure settling
    });
  }, []);

  // Tab-Switching & Focus Anti-Cheat
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [tabSwitchWarningActive, setTabSwitchWarningActive] = useState(false);
  const [lockReason, setLockReason] = useState(null);

  // ──────────────────────────────────────────────────────────────────────────
  // 3. CAMERA SETUP
  // ──────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    let isMounted = true;

    async function initCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            facingMode: "user",
          },
          audio: true,
        });

        if (!isMounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => {
            videoRef.current?.play?.().catch((e) => console.warn("Video play interrupted:", e));
            setCameraActive(true);
          };
        }
      } catch (err) {
        console.error("Camera access error:", err);
        if (isMounted) {
          setCameraError(
            err.name === "NotAllowedError" || err.name === "PermissionDeniedError"
              ? "Webcam permission denied. Please allow camera access for AI proctoring."
              : "Unable to access camera. Please verify video device connectivity."
          );
        }
      }
    }

    initCamera();

    return () => {
      isMounted = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  // ──────────────────────────────────────────────────────────────────────────
  // 3b. VOICE / TALKING DETECTION (microphone)
  // Learns the room's ambient noise for ~3 s, then flags sustained speech-like sound
  // (energy concentrated in the human voice band, clearly above the ambient level).
  // The candidate should be silent during an MCQ test, so talking nearby is a warning.
  // ──────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!cameraActive || !streamRef.current) return undefined;
    const stop = startVoiceDetector(streamRef.current, (on) => {
      voiceActiveRef.current = on;
      setVoiceDetected(on);
    });
    return () => { stop(); voiceActiveRef.current = false; };
  }, [cameraActive]);

  // ──────────────────────────────────────────────────────────────────────────
  // 4. MEDIAPIPE FACE LANDMARKER (GPU DELEGATE + CPU FALLBACK)
  // ──────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    let isMounted = true;

    async function initFaceLandmarker() {
      try {
        setModelLoading(true);
        setModelError(null);

        // Load WASM files from CDN, and the model (already downloading if the instructions page preloaded it)
        const [filesetResolver, modelBuf] = await Promise.all([
          FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_PATH),
          preloadProctoringModel().catch(() => null),
        ]);
        const modelSource = modelBuf ? { modelAssetBuffer: modelBuf.slice() } : { modelAssetPath: MEDIAPIPE_MODEL_PATH };

        let landmarker;
        try {
          // Primary: GPU Delegate
          landmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
            baseOptions: {
              ...modelSource,
              delegate: "GPU",
            },
            runningMode: "VIDEO",
            numFaces: 4,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
          if (isMounted) setDelegateUsed("GPU");
        } catch (gpuErr) {
          console.warn("GPU delegate initialization failed; falling back to CPU delegate:", gpuErr);
          // Fallback: CPU Delegate
          landmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
            baseOptions: {
              ...(modelBuf ? { modelAssetBuffer: modelBuf.slice() } : { modelAssetPath: MEDIAPIPE_MODEL_PATH }),
              delegate: "CPU",
            },
            runningMode: "VIDEO",
            numFaces: 4,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
          if (isMounted) setDelegateUsed("CPU (Fallback)");
        }

        if (!isMounted) {
          try {
            landmarker.close?.();
          } catch (e) {}
          return;
        }

        landmarkerRef.current = landmarker;
        proctorGraceUntilRef.current = Date.now() + 3000;
        setModelLoading(false);
      } catch (err) {
        console.error("MediaPipe initialization error:", err);
        if (isMounted) {
          setModelError("Failed to load AI Face Landmarker model. Assessment can continue in fallback mode.");
          setModelLoading(false);
        }
      }
    }

    initFaceLandmarker();

    return () => {
      isMounted = false;
      if (landmarkerRef.current) {
        try {
          landmarkerRef.current.close?.();
        } catch (e) {}
        landmarkerRef.current = null;
      }
    };
  }, []);

  // ──────────────────────────────────────────────────────────────────────────
  // 5. SYNCHRONIZED DETECTION LOOP & GEOMETRIC GAZE EVALUATION
  // ──────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    let isRunning = true;

    function processVideoFrame() {
      if (!isRunning) return;

      const video = videoRef.current;
      const landmarker = landmarkerRef.current;

      if (video && landmarker && video.readyState >= 2 && video.videoWidth > 0 && !video.paused) {
        if (video.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = video.currentTime;
          const timestampMs = performance.now();

          try {
            const results = landmarker.detectForVideo(video, timestampMs);
            const faceLandmarksList = results.faceLandmarks || [];
            const faceCount = faceLandmarksList.length;
            setFaceCountVal(faceCount);

            let detectedAnomaly = null;
            let warningText = "";
            let detectedPosture = "centered";
            let calculatedYawRatio = 1.0;
            let calculatedPitchRatio = 1.0;

            // 1. STRICT SINGLE PERSON RULE: Exactly 1 person allowed in the frame
            if (faceCount === 0) {
              detectedAnomaly = "no_face";
              warningText = "Candidate face not detected! Only 1 person is allowed in the frame";
              detectedPosture = "no_face";
            } else if (faceCount > 1) {
              detectedAnomaly = "multiple_faces";
              warningText = `Multiple persons detected (${faceCount})! Only 1 person is allowed in the assessment`;
              detectedPosture = "multiple_faces";
            } else {
              const landmarks = faceLandmarksList[0];
              const nose = landmarks[1];
              const leftCheek = landmarks[234];
              const rightCheek = landmarks[454];
              const forehead = landmarks[10];
              const chin = landmarks[152];

              // Head Turn (Yaw): Compare horizontal distance from nose to left cheek vs right cheek
              const distToLeftCheek = Math.hypot(nose.x - leftCheek.x, nose.y - leftCheek.y);
              const distToRightCheek = Math.hypot(rightCheek.x - nose.x, rightCheek.y - nose.y);
              calculatedYawRatio = distToLeftCheek / Math.max(0.0001, distToRightCheek);

              // Head Tilt / Looking Up/Down (Pitch): Compare distance from nose to forehead vs chin
              const distToForehead = Math.hypot(nose.x - forehead.x, nose.y - forehead.y);
              const distToChin = Math.hypot(chin.x - nose.x, chin.y - nose.y);
              calculatedPitchRatio = distToForehead / Math.max(0.0001, distToChin);

              // Trigger warning conditions:
              if (calculatedYawRatio < thresholds.YAW_MIN) {
                detectedAnomaly = "turned_right";
                detectedPosture = "turned_right";
                warningText = "Please look directly at the screen";
              } else if (calculatedYawRatio > thresholds.YAW_MAX) {
                detectedAnomaly = "turned_left";
                detectedPosture = "turned_left";
                warningText = "Please look directly at the screen";
              } else if (calculatedPitchRatio < thresholds.PITCH_MIN) {
                detectedAnomaly = "pitch_up";
                detectedPosture = "looking_up";
                warningText = "Keep your gaze centered on the assessment";
              } else if (calculatedPitchRatio > thresholds.PITCH_MAX) {
                detectedAnomaly = "pitch_down";
                detectedPosture = "looking_down";
                warningText = "Looking down detected! Please keep your eyes on the screen and do not look at mobile devices or notes.";
              }
            }

            // 2. STRICT BACKGROUND STILLNESS RULE: No movement allowed in the background
            const motionResult = detectBackgroundMotion(
              motionDetectorRef.current,
              video,
              faceCount > 0 ? faceLandmarksList[0] : null
            );

            setBgMovementActive(motionResult.isMotionDetected);

            // If background motion is active, trigger proctoring warning
            if (motionResult.isMotionDetected) {
              if (!detectedAnomaly || detectedAnomaly === "pitch_up" || detectedAnomaly === "pitch_down") {
                detectedAnomaly = "background_movement";
                warningText = "Background movement / person detected! Background must remain completely still — only 1 person permitted.";
                detectedPosture = "bg_movement";
              }
            }

            // 3. QUIET ROOM RULE: talking / voices nearby
            if (voiceActiveRef.current && (!detectedAnomaly || detectedAnomaly === "pitch_up" || detectedAnomaly === "pitch_down" || detectedAnomaly === "background_movement")) {
              detectedAnomaly = "background_voice";
              warningText = "Voices or talking detected nearby! Keep the room completely quiet — this is recorded.";
              detectedPosture = "bg_voice";
            }

            handleLandmarkEvaluation({
              anomaly: detectedAnomaly,
              warningText,
              posture: detectedPosture,
              yaw: calculatedYawRatio,
              pitch: calculatedPitchRatio,
            });

            // Real-time Visual Facial Landmark Tracking Dots & Boundary Canvas Render
            const canvas = canvasRef.current;
            if (canvas) {
              const dWidth = video.videoWidth || 640;
              const dHeight = video.videoHeight || 480;
              if (canvas.width !== dWidth || canvas.height !== dHeight) {
                canvas.width = dWidth;
                canvas.height = dHeight;
              }
              const ctx = canvas.getContext("2d");
              ctx.clearRect(0, 0, canvas.width, canvas.height);

              // Visual Red Perimeter Alert when Background Movement is Detected
              if (motionResult.isMotionDetected) {
                ctx.save();
                ctx.strokeStyle = "rgba(239, 68, 68, 0.9)";
                ctx.lineWidth = 6;
                ctx.strokeRect(0, 0, canvas.width, canvas.height);

                ctx.fillStyle = "rgba(220, 38, 38, 0.9)";
                ctx.fillRect(canvas.width / 2 - 190, 16, 380, 32);
                ctx.fillStyle = "#ffffff";
                ctx.font = "bold 12px sans-serif";
                ctx.textAlign = "center";
                ctx.fillText("ALERT: BACKGROUND MOVEMENT / PERSON DETECTED", canvas.width / 2, 37);
                ctx.restore();
              }

              if (faceCount > 0) {
                faceLandmarksList.forEach((face, fIdx) => {
                  const isPrimary = fIdx === 0;

                  // Label extra person if detected
                  if (!isPrimary) {
                    const foreheadPt = face[10];
                    if (foreheadPt) {
                      ctx.save();
                      ctx.font = "bold 13px sans-serif";
                      ctx.fillStyle = "#ef4444";
                      ctx.shadowColor = "rgba(0,0,0,0.9)";
                      ctx.shadowBlur = 4;
                      ctx.fillText(`UNAUTHORIZED PERSON #${fIdx + 1}`, foreheadPt.x * canvas.width - 60, Math.max(20, foreheadPt.y * canvas.height - 12));
                      ctx.restore();
                    }
                  }
                });
              }
            }
          } catch (inferErr) {
            console.warn("FaceLandmarker detection loop error:", inferErr);
          }
        }
      }

      animFrameRef.current = requestAnimationFrame(processVideoFrame);
    }

    animFrameRef.current = requestAnimationFrame(processVideoFrame);

    return () => {
      isRunning = false;
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, []);

  // ──────────────────────────────────────────────────────────────────────────
  // 6. SAFE SUBMISSION HANDLER WITH AUTO-SUBMIT LOCK
  // ──────────────────────────────────────────────────────────────────────────
  const triggerSubmit = useCallback(
    async (reason = "Candidate Completed") => {
      if (isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      setIsSubmitting(true);
      setLockReason(null);
      exitExamFullscreen();

      const isViolation =
        reason.includes("Violation") ||
        reason.includes("Tab Switch") ||
        reason.includes("5 Attention Warnings") ||
        reason.includes("10 Attention Warnings") ||
        reason.includes("Attention Warnings Exceeded");

      try {
        if (onSubmit) {
          await onSubmit({
            answers: { ...answers, ...answersRef.current },
            attentionWarningsCount: attentionWarningsCountRef.current,
            tabSwitchCount: tabSwitchCountRef.current,
            timeSpentSeconds: timeLimitSeconds - timeRemainingRef.current,
            submissionReason: reason,
            isAutoSubmitted: isViolation,
          });
        }
      } catch (err) {
        console.error("Submission failed in AiProctoringScreen:", err);
      } finally {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [onSubmit, timeLimitSeconds]
  );

  const playAlertTone = useCallback(() => {
    try {
      if (!audioContextRef.current) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) audioContextRef.current = new AudioCtx();
      }
      const ctx = audioContextRef.current;
      if (ctx && ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      if (ctx && ctx.state === "running") {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
      }
    } catch (e) {}
  }, []);

  // ──────────────────────────────────────────────────────────────────────────
  // 7. DEBOUNCED WARNING & INFRACTION LOGGING (AUTO-SUBMITS AT 10 WARNINGS)
  // ──────────────────────────────────────────────────────────────────────────
  const handleLandmarkEvaluation = useCallback(
    ({ anomaly, warningText, posture, yaw, pitch }) => {
      setYawRatio(yaw);
      setPitchRatio(pitch);
      setCurrentPosture(posture);

      if (anomaly) {
        // Increment consecutive anomalous frame count
        consecutiveAnomaliesRef.current += 1;
        consecutiveNormalsRef.current = 0;

        // Debounce trigger: require consecutive anomalous frames (fast 2-frame trigger only for multiple faces -
        // a real second person is a serious concern; background movement uses the normal debounce since
        // small, everyday movements shouldn't be treated as urgently as an unauthorized person appearing)
        const requiredFrames =
          anomaly === "multiple_faces"
            ? 3
            : anomaly === "background_movement"
            ? 8
            : anomaly === "background_voice"
            ? 6
            : (anomaly === "pitch_down" || anomaly === "pitch_up")
            ? (thresholds.CONSECUTIVE_PITCH_ANOMALIES || 40)
            : (thresholds.CONSECUTIVE_ANOMALIES || 22);
        if (consecutiveAnomaliesRef.current >= requiredFrames) {
          if (consecutiveAnomaliesRef.current === requiredFrames) {
            warningShownAtRef.current = Date.now();
          }
          setIsWarningActive(true);
          setCurrentWarningMessage(warningText);
          setActiveAnomalyType(anomaly);

          // Log infraction with a 3.5s cooldown so continuous turning counts as 1 infraction rather than flooding state
          const now = Date.now();
          if (now < proctorGraceUntilRef.current) {
            return;
          }
          // Background movement alone is the least reliable signal (curtains, lighting, camera noise), so it
          // is shown as a notice but only counts toward the 10-warning limit once per 20 s and at most 3 times
          // in total - it can never auto-disconnect an honest candidate on its own.
          const isBgOnly = anomaly === "background_movement" || anomaly === "background_voice";
          const cooldown = isBgOnly ? 8000 : 3500;
          const bgBudgetLeft = !isBgOnly || bgWarningsCountedRef.current < 6;
          if (now - lastInfractionTimestampRef.current > cooldown && bgBudgetLeft) {
            lastInfractionTimestampRef.current = now;
            if (isBgOnly) bgWarningsCountedRef.current += 1;
            attentionWarningsCountRef.current += 1;
            const currentCount = attentionWarningsCountRef.current;
            setAttentionWarningsCount(currentCount);
            playAlertTone();

            // Increased tolerance for natural movement/distraction - auto-submit
            // only after 10 logged attention warnings (was 5).
            if (currentCount >= 10) {
              setIsWarningActive(true);
              setCurrentWarningMessage("PROCTOR VIOLATION: Maximum 10 Attention Warnings Exceeded! Auto-submitting assessment...");
              setTimeout(() => {
                triggerSubmit("Proctor Policy Violation: Maximum 10 Attention Warnings Exceeded");
              }, 400);
            }
          }
        }
      } else {
        // Normal alignment detected
        consecutiveNormalsRef.current += 1;

        // Require consecutive normal frames AND a minimum on-screen duration
        // before clearing the warning banner, so it stays readable a bit
        // longer instead of flashing away the instant posture corrects.
        const heldLongEnough = Date.now() - warningShownAtRef.current >= (thresholds.MIN_WARNING_DISPLAY_MS || 0);
        if (consecutiveNormalsRef.current >= (thresholds.CONSECUTIVE_NORMALS || 2) && heldLongEnough) {
          consecutiveAnomaliesRef.current = 0;
          setIsWarningActive(false);
          setCurrentWarningMessage("");
          setActiveAnomalyType(null);
        }
      }
    },
    [thresholds, triggerSubmit]
  );

  useEffect(() => () => exitExamFullscreen(), []);

  // ──────────────────────────────────────────────────────────────────────────
  // 8. TAB SWITCHING / FULLSCREEN / EXTERNAL APP ANTI-CHEAT LOCKDOWN
  // ──────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    const graceMs = 1500;
    const mountedAt = Date.now();
    return attachExamLockdown({
      active: !isSubmitting,
      paused: Boolean(lockReason || isSubmittingRef.current),
      onViolation: ({ kind, countsAsStrike }) => {
        if (isSubmittingRef.current) return;
        if (kind === "tab") {
          tabSwitchCountRef.current += 1;
          setTabSwitchCount(tabSwitchCountRef.current);
          attentionWarningsCountRef.current += 1;
          setAttentionWarningsCount(attentionWarningsCountRef.current);
          setTabSwitchWarningActive(true);
          setIsWarningActive(true);
          setCurrentWarningMessage("ANTI-CHEAT VIOLATION: Tab switch detected! Auto-submitting assessment...");
          exitExamFullscreen();
          triggerSubmit("Anti-Cheat Policy Violation: Tab Switch Detected");
          return;
        }
        // Allow initial browser fullscreen transition during the first 1.5s without charging a strike
        if (kind === "fullscreen" && Date.now() - mountedAt < graceMs && !isFullscreenActive()) {
          setLockReason("fullscreen");
          return;
        }
        if (countsAsStrike) {
          tabSwitchCountRef.current += 1;
          setTabSwitchCount(tabSwitchCountRef.current);
          attentionWarningsCountRef.current += 1;
          setAttentionWarningsCount(attentionWarningsCountRef.current);
          setTabSwitchWarningActive(true);
          if (tabSwitchCountRef.current >= MAX_MALPRACTICE_STRIKES) {
            exitExamFullscreen();
            triggerSubmit("Anti-Cheat Policy Violation: Repeated Fullscreen Exit / External App Focus");
            return;
          }
        }
        setLockReason(kind);
      },
      onKeyBlocked: () => {
        setTabSwitchWarningActive(true);
        setIsWarningActive(true);
        setCurrentWarningMessage("Blocked shortcut, copy/paste, or screen-capture attempt detected and logged.");
      },
    });
  }, [lockReason, isSubmitting, triggerSubmit]);

  const handleResumeFullscreen = async () => {
    if (isMultiMonitor()) {
      setCurrentWarningMessage("External monitor detected. Disconnect secondary screens before resuming.");
      return;
    }
    const ok = await requestExamFullscreen();
    if (!ok && !isFullscreenActive()) {
      setCurrentWarningMessage("Fullscreen permission is required to unlock questions.");
      return;
    }
    if (typeof document !== "undefined" && !document.hasFocus()) {
      setCurrentWarningMessage("Close Zoom, video calls, and other foreground apps, then click inside this window.");
      return;
    }
    setLockReason(null);
  };

  // ──────────────────────────────────────────────────────────────────────────
  // 8. ASSESSMENT COUNTDOWN TIMER
  // ──────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    const timer = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          triggerSubmit("Time Expired");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  function formatTime(secs) {
    const mins = Math.floor(secs / 60);
    const remainder = secs % 60;
    return `${String(mins).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 9. QUESTION ANSWERING & SUBMISSION HANDLERS
  // ──────────────────────────────────────────────────────────────────────────
  function handleSelectOption(optIdx) {
    if (!activeQuestion) return;
    setAnswers((prev) => {
      const next = {
        ...prev,
        [activeQuestion.id]: optIdx,
      };
      answersRef.current = next;
      return next;
    });
  }

  function handleToggleFlag() {
    if (!activeQuestion) return;
    setFlagged((prev) => ({
      ...prev,
      [activeQuestion.id]: !prev[activeQuestion.id],
    }));
  }

  function handleNextQuestion() {
    if (currentQuestionIndex < questions.length - 1) {
      setCurrentQuestionIndex((prev) => prev + 1);
    }
  }

  function handlePrevQuestion() {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex((prev) => prev - 1);
    }
  }


  const answeredCount = Object.keys(answers).length;
  const isLastQuestion = currentQuestionIndex === questions.length - 1;
  const allAnswered = questions.length > 0 && answeredCount >= questions.length;

  // ──────────────────────────────────────────────────────────────────────────
  // 10. RENDER COMPONENT
  // ──────────────────────────────────────────────────────────────────────────
  const screenContent = (
    <div
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100vh",
        zIndex: 99999,
        display: "flex",
        flexDirection: "column",
        backgroundColor: "#020617",
        color: "#f8fafc",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        userSelect: "none",
        overflow: "hidden",
      }}
    >
      {/* ──────────────────────────────────────────────────────────────────── */}
      {/* TOP STATUS BAR                                                       */}
      {/* ──────────────────────────────────────────────────────────────────── */}
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "12px 24px",
          backgroundColor: "rgba(15, 23, 42, 0.95)",
          borderBottom: "1px solid #1e293b",
          backdropFilter: "blur(12px)",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 36,
              height: 36,
              borderRadius: 8,
              background: "linear-gradient(135deg, #f59e0b, #fbbf24)",
              color: "#0f172a",
              fontWeight: 900,
              fontSize: 18,
              boxShadow: "0 4px 12px rgba(245, 158, 11, 0.2)",
            }}
          >
            T
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.5px", textTransform: "uppercase", color: "#ffffff" }}>
                Talentera Secure AI Assessment
              </span>
              <span
                style={{
                  padding: "2px 8px",
                  fontSize: 10,
                  fontWeight: 700,
                  borderRadius: 9999,
                  backgroundColor: "rgba(16, 185, 129, 0.2)",
                  color: "#34d399",
                  border: "1px solid rgba(16, 185, 129, 0.3)",
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <span style={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: "#34d399" }} />
                Live Proctor
              </span>
            </div>
            <p style={{ fontSize: 11, color: "#94a3b8", margin: 0, marginTop: 2 }}>
              Stage 04 · {domainTitle} · Candidate: <strong style={{ color: "#e2e8f0" }}>{candidateName}</strong>
            </p>
          </div>
        </div>

        {/* Real-time Telemetry & Time Pill */}
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {/* Proctor Warnings Pill */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 14px",
              borderRadius: 10,
              border: attentionWarningsCount === 0
                ? "1px solid #334155"
                : attentionWarningsCount < 6
                ? "1px solid rgba(245, 158, 11, 0.5)"
                : "1.5px solid #ef4444",
              backgroundColor: attentionWarningsCount === 0
                ? "rgba(30, 41, 59, 0.8)"
                : attentionWarningsCount < 6
                ? "rgba(245, 158, 11, 0.15)"
                : "rgba(239, 68, 68, 0.2)",
              color: attentionWarningsCount === 0
                ? "#cbd5e1"
                : attentionWarningsCount < 6
                ? "#fcd34d"
                : "#fca5a5",
              fontSize: 12,
              fontWeight: 700,
              transition: "all 0.3s ease",
            }}
          >
            {attentionWarningsCount === 0 ? (
              <ShieldCheck style={{ width: 16, height: 16, color: "#34d399" }} />
            ) : (
              <ShieldAlert style={{ width: 16, height: 16, color: "#fbbf24" }} />
            )}
            <span>
              Telemetry Warnings: <strong style={{ fontFamily: "monospace", fontSize: 13.5 }}>{attentionWarningsCount} / 10</strong>
            </span>
          </div>

          {/* Countdown Clock */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 14px",
              borderRadius: 10,
              border: timeRemaining < 300 ? "1px solid #dc2626" : "1px solid #334155",
              backgroundColor: timeRemaining < 300 ? "rgba(127, 29, 29, 0.6)" : "rgba(30, 41, 59, 0.9)",
              color: timeRemaining < 300 ? "#fca5a5" : "#fbbf24",
              fontFamily: "monospace",
              fontSize: 13,
              fontWeight: 800,
            }}
          >
            <Clock style={{ width: 15, height: 15 }} />
            <span>{formatTime(timeRemaining)}</span>
          </div>

          {/* Exit / Cancel */}
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              style={{
                padding: "6px 12px",
                fontSize: 11,
                fontWeight: 600,
                borderRadius: 8,
                backgroundColor: "#1e293b",
                color: "#cbd5e1",
                border: "none",
                cursor: "pointer",
              }}
            >
              Exit
            </button>
          )}
        </div>
      </header>

      {/* Tab switch anti-cheat warning banner */}
      {tabSwitchWarningActive && (
        <div
          style={{
            backgroundColor: "#dc2626",
            color: "#ffffff",
            padding: "8px 24px",
            fontSize: 12,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <AlertTriangle style={{ width: 16, height: 16, flexShrink: 0 }} />
            <span>
              ANTI-CHEAT WARNING: Tab switch or window blur detected! Tab switch count: {tabSwitchCount}. Please keep this window active.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setTabSwitchWarningActive(false)}
            style={{
              padding: "2px 8px",
              backgroundColor: "#ffffff",
              color: "#b91c1c",
              borderRadius: 4,
              fontSize: 11,
              fontWeight: 800,
              border: "none",
              cursor: "pointer",
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ──────────────────────────────────────────────────────────────────── */}
      {/* MAIN SPLIT-SCREEN LAYOUT: 60% LEFT PANE (QUESTIONS) / 40% RIGHT PANE (CAMERA & TABS) */}
      {/* ──────────────────────────────────────────────────────────────────── */}
      <div
        style={{
          flex: 1,
          display: "grid",
          gridTemplateColumns: "6fr 4fr",
          gap: 16,
          padding: 16,
          minHeight: 0,
          overflow: "hidden",
          backgroundColor: "#020617",
        }}
      >
        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* LEFT PANE (60%): QUESTION, OPTIONS, NEXT & SUBMIT BUTTONS         */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        <section
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            borderRadius: 16,
            backgroundColor: "#0f172a",
            border: "1.5px solid rgba(51, 65, 85, 0.8)",
            padding: 24,
            overflowY: "auto",
            minHeight: 0,
            boxShadow: "0 10px 30px rgba(0, 0, 0, 0.4)",
          }}
        >
          {activeQuestion ? (
            <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
              {/* Question Header & Flagging */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  marginBottom: 16,
                  paddingBottom: 14,
                  borderBottom: "1px solid rgba(51, 65, 85, 0.6)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <span
                    style={{
                      padding: "4px 12px",
                      borderRadius: 8,
                      backgroundColor: "rgba(245, 158, 11, 0.2)",
                      border: "1.5px solid rgba(245, 158, 11, 0.5)",
                      color: "#fbbf24",
                      fontSize: 12,
                      fontWeight: 800,
                      letterSpacing: "0.4px",
                    }}
                  >
                    Question {currentQuestionIndex + 1} of {questions.length}
                  </span>
                  <span
                    style={{
                      padding: "4px 10px",
                      borderRadius: 8,
                      backgroundColor: "rgba(30, 41, 59, 0.8)",
                      border: "1px solid #334155",
                      fontSize: 12,
                      color: "#94a3b8",
                      fontWeight: 600,
                    }}
                  >
                    {activeQuestion.topic || activeQuestion.section || domainTitle}
                  </span>
                  {answers[activeQuestion.id] !== undefined && (
                    <span
                      style={{
                        padding: "3px 8px",
                        borderRadius: 6,
                        backgroundColor: "rgba(16, 185, 129, 0.2)",
                        color: "#34d399",
                        fontSize: 11,
                        fontWeight: 700,
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <CheckCircle2 style={{ width: 13, height: 13 }} />
                      Answered
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleToggleFlag}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "6px 12px",
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 700,
                    border: flagged[activeQuestion.id]
                      ? "1.5px solid rgba(245, 158, 11, 0.6)"
                      : "1px solid #334155",
                    backgroundColor: flagged[activeQuestion.id]
                      ? "rgba(245, 158, 11, 0.25)"
                      : "#1e293b",
                    color: flagged[activeQuestion.id] ? "#fbbf24" : "#94a3b8",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  <Flag style={{ width: 14, height: 14 }} />
                  <span>{flagged[activeQuestion.id] ? "Flagged for Review" : "Flag Question"}</span>
                </button>
              </div>

              {/* Question Text */}
              <div style={{ marginBottom: 20 }}>
                <h3
                  style={{
                    fontSize: 16,
                    fontWeight: 700,
                    color: "#ffffff",
                    lineHeight: 1.55,
                    margin: 0,
                    letterSpacing: "0.2px",
                  }}
                >
                  {activeQuestion.question}
                </h3>
              </div>

              {/* Question Options */}
              <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
                {activeQuestion.options?.map((option, idx) => {
                  const isSelected = answers[activeQuestion.id] === idx;
                  const optionLetter = String.fromCharCode(65 + idx);

                  return (
                    <div
                      key={idx}
                      onClick={() => handleSelectOption(idx)}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 14,
                        padding: "14px 16px",
                        borderRadius: 12,
                        border: isSelected
                          ? "2px solid #fbbf24"
                          : "1.5px solid rgba(51, 65, 85, 0.8)",
                        backgroundColor: isSelected
                          ? "rgba(245, 158, 11, 0.16)"
                          : "rgba(15, 23, 42, 0.7)",
                        color: isSelected ? "#ffffff" : "#cbd5e1",
                        fontSize: 13.5,
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                        boxShadow: isSelected ? "0 4px 16px rgba(245, 158, 11, 0.12)" : "none",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: 28,
                          height: 28,
                          borderRadius: "50%",
                          fontSize: 12.5,
                          fontWeight: 800,
                          flexShrink: 0,
                          backgroundColor: isSelected ? "#fbbf24" : "#1e293b",
                          color: isSelected ? "#0f172a" : "#94a3b8",
                          border: isSelected ? "none" : "1px solid #475569",
                          transition: "all 0.15s ease",
                        }}
                      >
                        {optionLetter}
                      </div>
                      <div style={{ flex: 1, fontWeight: isSelected ? 600 : 400, lineHeight: 1.5, paddingTop: 3 }}>
                        {option}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Action Buttons: Previous, Next Question, and Submit Assessment */}
              <div
                style={{
                  marginTop: 24,
                  paddingTop: 16,
                  borderTop: "1px solid rgba(51, 65, 85, 0.7)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                {/* Previous Button */}
                <button
                  type="button"
                  onClick={handlePrevQuestion}
                  disabled={currentQuestionIndex === 0}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "10px 18px",
                    borderRadius: 10,
                    backgroundColor: "#1e293b",
                    color: "#cbd5e1",
                    fontSize: 13,
                    fontWeight: 700,
                    border: "1px solid #334155",
                    cursor: currentQuestionIndex === 0 ? "not-allowed" : "pointer",
                    opacity: currentQuestionIndex === 0 ? 0.35 : 1,
                    transition: "all 0.15s ease",
                  }}
                >
                  <ChevronLeft style={{ width: 16, height: 16 }} />
                  <span>Previous</span>
                </button>

                {/* Right-aligned Next & Submit Buttons */}
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {!isLastQuestion && (
                    <button
                      type="button"
                      onClick={handleNextQuestion}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "10px 22px",
                        borderRadius: 10,
                        background: "linear-gradient(135deg, #f59e0b, #fbbf24)",
                        color: "#0f172a",
                        fontSize: 13,
                        fontWeight: 800,
                        border: "none",
                        cursor: "pointer",
                        boxShadow: "0 4px 14px rgba(245, 158, 11, 0.3)",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <span>Next Question</span>
                      <ChevronRight style={{ width: 16, height: 16 }} />
                    </button>
                  )}

                  {/* Submit Assessment Button - muted until every question has an answer */}
                  <button
                    type="button"
                    onClick={() => triggerSubmit("Voluntary Candidate Final Submit")}
                    disabled={isSubmitting || !allAnswered}
                    title={allAnswered ? "" : `Answer all ${questions.length} questions to submit (${answeredCount} / ${questions.length} answered)`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                      padding: "10px 22px",
                      borderRadius: 10,
                      background: !allAnswered
                        ? "#334155"
                        : isLastQuestion
                        ? "linear-gradient(135deg, #10b981, #059669)"
                        : "linear-gradient(135deg, #059669, #047857)",
                      color: !allAnswered ? "#94a3b8" : "#ffffff",
                      fontSize: 13,
                      fontWeight: 800,
                      border: "none",
                      cursor: isSubmitting ? "wait" : !allAnswered ? "not-allowed" : "pointer",
                      opacity: !allAnswered ? 0.6 : 1,
                      boxShadow: allAnswered ? "0 4px 14px rgba(16, 185, 129, 0.35)" : "none",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <CheckCircle2 style={{ width: 16, height: 16 }} />
                    <span>
                      {isSubmitting
                        ? "Submitting..."
                        : !allAnswered
                        ? `Answer All to Submit (${answeredCount}/${questions.length})`
                        : isLastQuestion
                        ? "Submit Assessment"
                        : "Submit Test"}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, color: "#64748b" }}>
              No questions available.
            </div>
          )}
        </section>

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* RIGHT PANE (40%): CAMERA SCREEN & QUESTION NUMBER TABS             */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        <aside
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 14,
            borderRadius: 16,
            backgroundColor: "#0f172a",
            border: "1.5px solid rgba(51, 65, 85, 0.8)",
            padding: 16,
            overflowY: "auto",
            minHeight: 0,
            boxShadow: "0 10px 30px rgba(0, 0, 0, 0.4)",
          }}
        >
          {/* CAMERA FEED (PROCTOR MONITOR) */}
          <div
            style={{
              position: "relative",
              width: "100%",
              height: 240,
              minHeight: 220,
              borderRadius: 14,
              overflow: "hidden",
              backgroundColor: "#000000",
              border: isWarningActive
                ? "3.5px solid #ef4444"
                : "1.5px solid rgba(51, 65, 85, 0.8)",
              boxShadow: isWarningActive
                ? "0 0 35px rgba(239, 68, 68, 0.85), inset 0 0 20px rgba(239, 68, 68, 0.35)"
                : "0 8px 24px rgba(0, 0, 0, 0.5)",
              transition: "all 0.25s ease",
              flexShrink: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {/* Candidate Live Stream - Mirrored */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: "scaleX(-1)",
              }}
            />

            {/* Real-time Facial Landmark Tracking Dots Canvas Overlay */}
            <canvas
              ref={canvasRef}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: "scaleX(-1)",
                pointerEvents: "none",
                zIndex: 15,
              }}
            />

            {/* Video Fallback / Loading Overlay */}
            {(!cameraActive || cameraError) && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "rgba(2, 6, 23, 0.9)",
                  textAlign: "center",
                  padding: 16,
                  zIndex: 20,
                }}
              >
                <Camera style={{ width: 36, height: 36, color: "#64748b", marginBottom: 8 }} />
                <p style={{ fontSize: 12.5, fontWeight: 700, color: "#cbd5e1", margin: 0 }}>
                  {cameraError || "Initializing candidate camera feed..."}
                </p>
                <p style={{ fontSize: 11, color: "#64748b", marginTop: 4, maxWidth: 300 }}>
                  Please verify camera permissions to maintain proctored status.
                </p>
              </div>
            )}

            {/* Top HUD: Live Status Pill & Posture Telemetry */}
            <div
              style={{
                position: "absolute",
                top: 10,
                left: 12,
                right: 12,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                pointerEvents: "none",
                zIndex: 30,
              }}
            >
              {/* Live Status Pill */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "4px 10px",
                  borderRadius: 10,
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: "0.5px",
                  textTransform: "uppercase",
                  backdropFilter: "blur(12px)",
                  border: isWarningActive ? "1.5px solid #f87171" : "1px solid rgba(51, 65, 85, 0.8)",
                  backgroundColor: isWarningActive ? "rgba(220, 38, 38, 0.95)" : "rgba(15, 23, 42, 0.85)",
                  color: isWarningActive ? "#ffffff" : "#34d399",
                }}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    backgroundColor: isWarningActive ? "#ffffff" : "#34d399",
                  }}
                />
                <span>{isWarningActive ? "ATTENTION" : "LIVE PROCTOR"}</span>
              </div>

              {/* Multi-Telemetry Pills: 1-Person Security, Background Stillness & Posture */}
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {/* 1 Person Verified Pill */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    backgroundColor: "rgba(15, 23, 42, 0.85)",
                    backdropFilter: "blur(12px)",
                    padding: "4px 8px",
                    borderRadius: 10,
                    border: `1px solid ${faceCountVal > 1 ? "#ef4444" : faceCountVal === 0 ? "#f59e0b" : "rgba(52, 211, 153, 0.4)"}`,
                    fontSize: 10,
                    fontWeight: 800,
                    color: faceCountVal > 1 ? "#ef4444" : faceCountVal === 0 ? "#fcd34d" : "#34d399",
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: faceCountVal > 1 ? "#ef4444" : faceCountVal === 0 ? "#f59e0b" : "#34d399" }} />
                  <span>{faceCountVal > 1 ? "MULTIPLE PERSONS" : faceCountVal === 0 ? "NO PERSON" : "1 PERSON"}</span>
                </div>

                {/* Background Movement Stillness Pill */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    backgroundColor: "rgba(15, 23, 42, 0.85)",
                    backdropFilter: "blur(12px)",
                    padding: "4px 8px",
                    borderRadius: 10,
                    border: `1px solid ${bgMovementActive ? "#ef4444" : "rgba(52, 211, 153, 0.4)"}`,
                    fontSize: 10,
                    fontWeight: 800,
                    color: bgMovementActive ? "#ef4444" : "#34d399",
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: bgMovementActive ? "#ef4444" : "#34d399" }} />
                  <span>{bgMovementActive ? "BG MOTION / PERSON" : "BG STILL"}</span>
                </div>

                {/* Voice Telemetry Pill */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    backgroundColor: "rgba(15, 23, 42, 0.85)",
                    backdropFilter: "blur(12px)",
                    padding: "4px 8px",
                    borderRadius: 10,
                    border: `1px solid ${voiceDetected ? "#ef4444" : "rgba(52, 211, 153, 0.4)"}`,
                    fontSize: 10,
                    fontWeight: 800,
                    color: voiceDetected ? "#ef4444" : "#34d399",
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: voiceDetected ? "#ef4444" : "#34d399" }} />
                  <span>{voiceDetected ? "VOICE DETECTED" : "QUIET"}</span>
                </div>

                {/* Posture Telemetry Pill */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    backgroundColor: "rgba(15, 23, 42, 0.85)",
                    backdropFilter: "blur(12px)",
                    padding: "4px 8px",
                    borderRadius: 10,
                    border: "1px solid rgba(51, 65, 85, 0.8)",
                    fontSize: 10,
                    fontFamily: "monospace",
                    color: "#cbd5e1",
                  }}
                >
                  <Activity style={{ width: 12, height: 12, color: currentPosture === "multiple_faces" || currentPosture === "bg_movement" || currentPosture === "bg_voice" ? "#ef4444" : "#38bdf8" }} />
                  <span style={{ color: currentPosture === "centered" ? "#34d399" : currentPosture === "multiple_faces" || currentPosture === "bg_movement" || currentPosture === "bg_voice" ? "#ef4444" : "#fcd34d", fontWeight: 700 }}>
                    {currentPosture === "multiple_faces"
                      ? "MULTIPLE PERSONS"
                      : currentPosture === "bg_voice"
                      ? "Voices nearby"
                      : currentPosture === "bg_movement"
                      ? "BG MOTION / PERSON"
                      : currentPosture.replace("_", " ")}
                  </span>
                  {currentPosture !== "multiple_faces" && currentPosture !== "bg_movement" && currentPosture !== "bg_voice" && (
                    <>
                      <span style={{ color: "#475569" }}>|</span>
                      <span>Y: {yawRatio.toFixed(2)}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Glowing Red Warning Overlay */}
            {isWarningActive && (
              <div
                style={{
                  position: "absolute",
                  left: 12,
                  right: 12,
                  top: 50,
                  zIndex: 40,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <div
                  style={{
                    width: "100%",
                    background: "linear-gradient(135deg, rgba(220, 38, 38, 0.98), rgba(185, 28, 28, 0.98))",
                    color: "#ffffff",
                    padding: "10px 14px",
                    borderRadius: 10,
                    boxShadow: "0 8px 24px rgba(239, 68, 68, 0.7)",
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <AlertTriangle style={{ width: 22, height: 22, color: "#ffffff", flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 9.5, fontWeight: 900, textTransform: "uppercase", color: "#fde68a" }}>
                      Warning #{attentionWarningsCount} / 10
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 800, margin: "2px 0 0", color: "#ffffff" }}>
                      {currentWarningMessage || "Please keep your gaze centered"}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Bottom-left Candidate Badge */}
            <div
              style={{
                position: "absolute",
                bottom: 10,
                left: 12,
                zIndex: 30,
                pointerEvents: "none",
                display: "flex",
                alignItems: "center",
                gap: 6,
                backgroundColor: "rgba(2, 6, 23, 0.85)",
                backdropFilter: "blur(12px)",
                padding: "4px 8px",
                borderRadius: 8,
                border: "1px solid #1e293b",
                fontSize: 10.5,
              }}
            >
              <div style={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: "#34d399" }} />
              <div style={{ color: "#cbd5e1", fontWeight: 600 }}>
                {candidateName}
              </div>
            </div>

            {/* Bottom-right Camera REC Badge */}
            <div
              style={{
                position: "absolute",
                bottom: 10,
                right: 12,
                zIndex: 30,
                pointerEvents: "none",
                display: "flex",
                alignItems: "center",
                gap: 5,
                backgroundColor: "rgba(2, 6, 23, 0.85)",
                backdropFilter: "blur(12px)",
                padding: "4px 8px",
                borderRadius: 8,
                border: "1px solid #1e293b",
                fontSize: 10,
                fontFamily: "monospace",
                color: "#f87171",
                fontWeight: 700,
              }}
            >
              <span style={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: "#ef4444" }} />
              <span>REC</span>
            </div>
          </div>

          {/* NUMBER OF QUESTIONS TABS (QUESTION PALETTE) */}
          <div
            style={{
              borderRadius: 12,
              backgroundColor: "rgba(2, 6, 23, 0.7)",
              border: "1px solid rgba(30, 41, 59, 0.9)",
              padding: 14,
              flex: 1,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: "#cbd5e1", textTransform: "uppercase", letterSpacing: "0.6px" }}>
                Questions Navigator
              </span>
              <span style={{ fontSize: 11, color: "#fbbf24", fontWeight: 700, fontFamily: "monospace" }}>
                {answeredCount} / {questions.length} answered
              </span>
            </div>

            {/* Grid of question number tabs */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(5, 1fr)",
                gap: 8,
                maxHeight: 240,
                overflowY: "auto",
                paddingRight: 2,
              }}
            >
              {questions.map((q, idx) => {
                const isCurrent = idx === currentQuestionIndex;
                const isAnswered = answers[q.id] !== undefined;
                const isFlag = flagged[q.id];

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCurrentQuestionIndex(idx)}
                    title={`Question ${idx + 1}${isAnswered ? " (Answered)" : ""}${isFlag ? " (Flagged)" : ""}`}
                    style={{
                      height: 38,
                      borderRadius: 8,
                      fontSize: 12,
                      fontWeight: 800,
                      border: isCurrent
                        ? "2px solid #fbbf24"
                        : isAnswered
                        ? "1.5px solid rgba(16, 185, 129, 0.7)"
                        : isFlag
                        ? "1.5px solid rgba(245, 158, 11, 0.7)"
                        : "1px solid rgba(51, 65, 85, 0.6)",
                      backgroundColor: isCurrent
                        ? "#f59e0b"
                        : isAnswered
                        ? "rgba(16, 185, 129, 0.25)"
                        : isFlag
                        ? "rgba(245, 158, 11, 0.25)"
                        : "#1e293b",
                      color: isCurrent
                        ? "#0f172a"
                        : isAnswered
                        ? "#34d399"
                        : isFlag
                        ? "#fbbf24"
                        : "#94a3b8",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      position: "relative",
                    }}
                  >
                    <span>{idx + 1}</span>
                    {isFlag && !isCurrent && (
                      <span
                        style={{
                          position: "absolute",
                          top: 2,
                          right: 2,
                          width: 5,
                          height: 5,
                          borderRadius: "50%",
                          backgroundColor: "#f59e0b",
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Question status legend */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginTop: 14,
                paddingTop: 10,
                borderTop: "1px dashed rgba(51, 65, 85, 0.7)",
                fontSize: 10.5,
                color: "#94a3b8",
                flexWrap: "wrap",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#34d399" }} />
                <span>Answered</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#f59e0b" }} />
                <span>Current</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#fbbf24" }} />
                <span>Flagged</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#475569" }} />
                <span>Pending</span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {lockReason && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100001,
            backgroundColor: "rgba(2, 6, 23, 0.96)",
            backdropFilter: "blur(8px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            style={{
              maxWidth: 480,
              width: "100%",
              backgroundColor: "#0f172a",
              border: "2px solid #ef4444",
              borderRadius: 16,
              padding: 28,
              textAlign: "center",
              color: "#f8fafc",
              boxShadow: "0 24px 60px rgba(0, 0, 0, 0.6)",
            }}
          >
            <div style={{ display: "inline-flex", padding: "6px 14px", borderRadius: 999, backgroundColor: "rgba(239, 68, 68, 0.2)", color: "#fca5a5", fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", marginBottom: 12 }}>
              LOCKDOWN VIOLATION {Math.min(tabSwitchCount, MAX_MALPRACTICE_STRIKES)} OF {MAX_MALPRACTICE_STRIKES}
            </div>
            <h3 style={{ margin: "0 0 10px", fontSize: 20, fontWeight: 800, color: "#ffffff" }}>
              {LOCKDOWN_TITLES[lockReason] || LOCKDOWN_TITLES.fullscreen}
            </h3>
            <p style={{ margin: "0 0 18px", fontSize: 13.5, color: "#cbd5e1", lineHeight: 1.55 }}>
              {LOCKDOWN_DESCRIPTIONS[lockReason] || LOCKDOWN_DESCRIPTIONS.default}
            </p>
            <button
              type="button"
              onClick={handleResumeFullscreen}
              style={{
                padding: "11px 22px",
                borderRadius: 10,
                border: "none",
                background: "linear-gradient(135deg, #f59e0b, #fbbf24)",
                color: "#0f172a",
                fontWeight: 800,
                fontSize: 13.5,
                cursor: "pointer",
              }}
            >
              Enter Fullscreen &amp; Resume
            </button>
          </div>
        </div>
      )}

    </div>
  );

  return typeof document !== "undefined" ? createPortal(screenContent, document.body) : screenContent;
}
