// On-device proctoring rules for the company hiring exam. Pure functions only (no React, no camera), so the
// decisions can be unit-tested. The face landmarks come from the same MediaPipe model the AI mock interview uses.

// Head-pose limits. Stricter on turning than the AI mock interview: the exam is one page in the middle of the screen.
export const YAW_MIN = 0.42; // nose-to-left-cheek / nose-to-right-cheek below this: turned right
export const YAW_MAX = 2.40; // above this: turned left
export const PITCH_MIN = 0.40; // nose-to-forehead / nose-to-chin below this: looking up
export const PITCH_MAX = 2.15; // above this: severe downward tilt (avoids false alarms when looking naturally at a laptop screen)

// Eye direction, 0 (centred) to 1 (as far as the eyes go). Reading edge to edge on a laptop stays well under these.
export const GAZE_SIDE_MAX = 0.62;
export const GAZE_UP_MAX = 0.55;
export const GAZE_DOWN_MAX = 0.78;

// How long a condition must last without a break before it is reported (ms). Looking down at the keyboard is
// normal in a typing/mouse exam, so it needs to last much longer than the others.
export const FLAG_RULES = {
  camera_covered: { afterMs: 3000 },
  face_missing: { afterMs: 3000 },
  multiple_faces: { afterMs: 2000 },
  phone_detected: { afterMs: 1000 },
  looking_away: { afterMs: 3000 },
  looking_down: { afterMs: 5000 },
};
export const FLICKER_MS = 900; // one or two "all fine" samples in between do not restart the clock
export const GRACE_MS = 5000; // let the candidate settle in before anything is reported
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

/** Eye direction from MediaPipe's face blendshapes, or null when they are not available. */
export function gazeFromBlendshapes(categories) {
  if (!Array.isArray(categories) || !categories.length) return null;
  const v = {};
  categories.forEach((c) => { v[c.categoryName] = c.score; });
  const avg = (a, b) => ((v[a] || 0) + (v[b] || 0)) / 2;
  // A blink reads as "eyes down", so ignore frames with the eyes shut
  if (avg("eyeBlinkLeft", "eyeBlinkRight") > 0.6) return null;
  return {
    side: Math.max(avg("eyeLookOutLeft", "eyeLookInRight"), avg("eyeLookInLeft", "eyeLookOutRight")),
    up: avg("eyeLookUpLeft", "eyeLookUpRight"),
    down: avg("eyeLookDownLeft", "eyeLookDownRight"),
  };
}

/**
 * What is wrong with this camera frame, if anything.
 * @param {{covered?: boolean, faceCount: number, landmarks?: Array, gaze?: object, phone?: boolean}} frame  landmarks = the first face's points
 * @returns {null|"camera_covered"|"face_missing"|"multiple_faces"|"phone_detected"|"looking_away"|"looking_down"}
 */
export function classifyFrame({ covered = false, faceCount = 0, landmarks = null, gaze = null, phone = false }) {
  if (covered) return "camera_covered";
  if (faceCount > 1) return "multiple_faces";
  if (phone) return "phone_detected";
  if (faceCount === 0) return "face_missing";
  const pose = landmarks ? headPose(landmarks) : null;
  if (!pose) return null;
  if (pose.yaw < YAW_MIN || pose.yaw > YAW_MAX) return "looking_away";
  if (pose.pitch < PITCH_MIN) return "looking_away";
  if (pose.pitch > PITCH_MAX) return "looking_down";
  if (gaze && (gaze.side > GAZE_SIDE_MAX || gaze.up > GAZE_UP_MAX)) return "looking_away";
  if (gaze && gaze.down > GAZE_DOWN_MAX) return "looking_down";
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
  let lastSeen = 0;
  const lastFlag = {};

  return {
    update(state, nowMs) {
      if (startMs === null) startMs = nowMs;
      if (nowMs - startMs < graceMs) {
        current = null;
        return null;
      }
      if (state) lastSeen = nowMs;
      else if (current && nowMs - lastSeen < FLICKER_MS) state = current;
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
  phone_detected: "A mobile phone is visible. Phones are not allowed. Please put it away now.",
  looking_away: "You are looking away. Please keep your eyes on the screen.",
  looking_down: "You are looking down. Please keep your face and eyes on the screen.",
};
