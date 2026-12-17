import { useEffect, useRef, useState } from "react";
import { loadLandmarker } from "./useFacePresence";
import { classifyFrame, createFlagTracker } from "./examProctor";

const SAMPLE_MS = 500;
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

/**
 * Watches the exam webcam on the candidate's own device (MediaPipe face landmarks - nothing is uploaded for this)
 * and reports onFlag(type) when the face is missing, a second person is in view, the candidate looks away for a
 * long time, or the lens is covered. Flags are for the employer to review; nothing here stops the exam.
 * Returns { warning, status } - warning is the condition currently being shown to the candidate.
 * If the model cannot load (offline, old device) the exam simply carries on without these checks.
 */
export default function useExamProctor(videoRef, active, onFlag) {
  const [warning, setWarning] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | failed
  const onFlagRef = useRef(onFlag);
  const canvasRef = useRef(null);
  const landmarkerRef = useRef(null);

  useEffect(() => {
    onFlagRef.current = onFlag;
  }, [onFlag]);

  useEffect(() => {
    if (!active) return undefined;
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
    return () => {
      cancelled = true;
    };
  }, [active]);

  useEffect(() => {
    if (!active || status !== "ready") return undefined;
    const tracker = createFlagTracker({ onFlag: (type) => onFlagRef.current && onFlagRef.current(type) });
    let last = null;
    const timer = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth) return; // camera not showing yet: nothing to judge
      const covered = isDark(video, canvasRef);
      let faceCount = 0;
      let landmarks = null;
      if (!covered) {
        try {
          const res = landmarkerRef.current.detectForVideo(video, performance.now());
          const faces = res?.faceLandmarks || [];
          faceCount = faces.length;
          landmarks = faces[0] || null;
        } catch {
          return; // a failed frame is not evidence of anything
        }
      }
      const shown = tracker.update(classifyFrame({ covered, faceCount, landmarks }), Date.now());
      if (shown !== last) {
        last = shown;
        setWarning(shown);
      }
    }, SAMPLE_MS);
    return () => {
      clearInterval(timer);
      setWarning(null);
    };
  }, [active, status, videoRef]);

  return { warning, status };
}
