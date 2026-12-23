// Employer-side summary of the flags recorded during a hiring exam attempt.
const LABELS = {
  tab_switch: "Left the exam tab",
  window_blur: "Switched to another app or window",
  multi_monitor: "Multiple monitors / external display detected",
  duplicate_tab: "Another Talentera tab open during exam",
  screen_share_attempt: "Screen sharing blocked during exam",
  shortcut_or_capture: "Blocked shortcut / screen-capture key pressed",
  malpractice_terminated: "Auto-submitted due to malpractice violations",
  mic_off: "Microphone muted or interrupted",
  paste: "Paste attempt",
  copy: "Copy attempt",
  fullscreen_exit: "Left full screen",
  webcam_denied: "Camera blocked",
  camera_off: "Camera switched off",
  camera_covered: "Camera covered / dark",
  face_missing: "Face not visible",
  multiple_faces: "More than one person",
  phone_detected: "Mobile phone in view",
  looking_away: "Looking away from the screen",
  looking_down: "Looking down for a long time",
  face_check_unavailable: "Face checks could not run on this device",
  background_voice: "Background voice / sound",
  voice_detected: "Voice detected",
  other: "Other",
};

export const flagLabel = (type) => LABELS[type] || String(type || "Other");

const mmss = (sec) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

/**
 * @param {Array<{type: string, at: string}|string>} flags
 * @param {string} [startedAt] when the attempt began, to show "mm:ss into the attempt"
 * @returns {{total: number, groups: Array<{type, label, count, firstAt}>, timeline: Array<{type, label, offset}>}}
 */
export function summarizeFlags(flags, startedAt) {
  const list = (flags || []).map((f) => (typeof f === "string" ? { type: f } : f)).filter(Boolean);
  const start = startedAt ? new Date(startedAt).getTime() : NaN;
  const offsetOf = (f) => {
    const t = f.at ? new Date(f.at).getTime() : NaN;
    return Number.isFinite(start) && Number.isFinite(t) ? mmss(Math.max(0, Math.round((t - start) / 1000))) : "";
  };
  const byType = new Map();
  const timeline = list.map((f) => {
    const type = f.type || "other";
    const offset = offsetOf(f);
    const g = byType.get(type) || { type, label: flagLabel(type), count: 0, firstAt: offset };
    g.count += 1;
    byType.set(type, g);
    return { type, label: flagLabel(type), offset };
  });
  return { total: list.length, groups: [...byType.values()].sort((a, b) => b.count - a.count), timeline };
}
