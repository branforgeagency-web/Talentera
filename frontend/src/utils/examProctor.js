// On-device proctoring rules for the company hiring exam. Pure functions only (no React, no camera), so the
// decisions can be unit-tested. The face landmarks come from the same MediaPipe model the AI mock interview uses.

// Head-pose ratios and limits are the ones the AI mock interview screen already uses (AiProctoringScreen.jsx).
export const YAW_MIN = 0.30; // nose-to-left-cheek / nose-to-right-cheek below this: turned right
export const YAW_MAX = 3.20; // above this: turned left
export const PITCH_MIN = 0.40; // nose-to-forehead / nose-to-chin below this: looking up
export const PITCH_MAX = 2.15; // above this: severe downward tilt (avoids false alarms when looking naturally at a laptop screen)

// How long a condition must last without a break before it is reported (ms). Looking down at the keyboard is
// normal in a typing/mouse exam, so it needs to last much longer than the others.
export const FLAG_RULES = {
  camera_covered: { afterMs: 3000 },
  face_missing: { afterMs: 4000 },
  multiple_faces: { afterMs: 2000 },
  looking_away: { afterMs: 6000 },
  looking_down: { afterMs: 10000 },
};
export const GRACE_MS = 6000; // let the candidate settle in before anything is reported
export const COOLDOWN_MS = 30000; // a condition that keeps going is reported again at most this often

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Head yaw / pitch ratios from one face's landmarks (indexes as used by the mock interview screen). */
export function headPose(landmarks) {
  const nose = landmarks[1];
  const leftCheek = landmarks[234];
  const rightCheek = landmarks[454];
  const forehead = landmarks[10];
  const chin = landmarks[152];
  if (!nose || !leftCheek || !rightCheek || !forehead || !chin) return null;
  return {
    yaw: dist(nose, leftCheek) / Math.max(0.0001, dist(nose, rightCheek)),
    pitch: dist(nose, forehead) / Math.max(0.0001, dist(nose, chin)),
  };
}

/**
 * What is wrong with this camera frame, if anything.
 * @param {{covered?: boolean, faceCount: number, landmarks?: Array}} frame  landmarks = the first face's points
 * @returns {null|"camera_covered"|"face_missing"|"multiple_faces"|"looking_away"|"looking_down"}
 */
export function classifyFrame({ covered = false, faceCount = 0, landmarks = null }) {
  if (covered) return "camera_covered";
  if (faceCount === 0) return "face_missing";
  if (faceCount > 1) return "multiple_faces";
  const pose = landmarks ? headPose(landmarks) : null;
  if (!pose) return null;
  if (pose.yaw < YAW_MIN || pose.yaw > YAW_MAX) return "looking_away";
  if (pose.pitch < PITCH_MIN) return "looking_away";
  if (pose.pitch > PITCH_MAX) return "looking_down";
  return null;
}

/**
 * Turns a stream of per-frame states into reported flags. Call update() for every sample.
 *  - nothing is reported during the first graceMs;
 *  - a condition must hold continuously for its FLAG_RULES time before it is reported;
 *  - if it keeps going, it is reported again only after cooldownMs.
 * update() returns the condition that is currently being warned about (or null), for the on-screen banner.
 */
export function createFlagTracker({ onFlag, rules = FLAG_RULES, graceMs = GRACE_MS, cooldownMs = COOLDOWN_MS } = {}) {
  let startMs = null;
  let current = null;
  let since = 0;
  const lastFlag = {};

  return {
    update(state, nowMs) {
      if (startMs === null) startMs = nowMs;
      if (nowMs - startMs < graceMs) {
        current = null;
        return null;
      }
      if (state !== current) {
        current = state;
        since = nowMs;
      }
      if (!state || !rules[state]) return null;
      if (nowMs - since < rules[state].afterMs) return null;
      if (lastFlag[state] === undefined || nowMs - lastFlag[state] >= cooldownMs) {
        lastFlag[state] = nowMs;
        if (onFlag) onFlag(state);
      }
      return state;
    },
    reset() {
      startMs = null;
      current = null;
      since = 0;
      Object.keys(lastFlag).forEach((k) => delete lastFlag[k]);
    },
  };
}

// Text the candidate sees while a condition is being reported.
export const WARNING_TEXT = {
  camera_covered: "Your camera view is blocked or too dark. Please uncover it and face the screen.",
  face_missing: "Your face is not visible. Please stay in front of the camera.",
  multiple_faces: "More than one person is in view. Only the candidate may be in front of the camera.",
  looking_away: "Please keep your eyes on the screen.",
  looking_down: "Please keep your face towards the screen.",
};
