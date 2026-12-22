// Strict anti-malpractice lockdown utilities for proctored assessments.
// Browsers cannot enumerate arbitrary OS desktop processes, so assessments enforce
// mandatory Fullscreen, window focus (blur/visibility), multi-monitor blocking,
// same-origin multi-tab detection, in-tab screen-capture trapping, and shortcut blocking.

export const MAX_MALPRACTICE_STRIKES = 3;

export const LOCKDOWN_TITLES = {
  multi_monitor: "External / Multiple Monitor Detected",
  tab: "Browser Tab Switch Detected",
  focus: "External App or Window Focus Lost",
  duplicate_tab: "Another Talentera Tab Is Open",
  screen_share_attempt: "Screen Sharing Blocked During Exam",
  fullscreen: "Fullscreen Mode Required",
};

export const LOCKDOWN_DESCRIPTIONS = {
  multi_monitor: "Disconnect any secondary monitor, projector, or extended display to unlock the assessment.",
  duplicate_tab: "Close all other Talentera browser tabs immediately, then re-enter fullscreen to resume.",
  screen_share_attempt: "Stop all screen sharing or screen recording sessions immediately, then re-enter fullscreen.",
  default:
    "Questions are locked. Close Zoom, video calls, screen sharing, other browser tabs, and foreground apps, then re-enter fullscreen. Reaching 3 violations automatically submits your assessment for malpractice.",
};

export function isMultiMonitor() {
  if (typeof window === "undefined" || !window.screen) return false;
  return Boolean(window.screen.isExtended);
}

export function isFullscreenActive() {
  if (typeof document === "undefined") return false;
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

export function isViewportFullscreenSized() {
  if (typeof window === "undefined" || !window.screen) return true;
  if (isFullscreenActive()) return true;
  const sw = window.screen.availWidth || window.screen.width || 0;
  const sh = window.screen.availHeight || window.screen.height || 0;
  if (!sw || !sh) return true;
  return window.innerWidth >= sw * 0.9 && window.innerHeight >= sh * 0.85;
}

export async function requestExamFullscreen() {
  if (typeof document === "undefined") return false;
  if (isFullscreenActive()) return true;
  const el = document.documentElement;
  if (!el) return false;
  try {
    if (typeof el.requestFullscreen === "function") {
      await el.requestFullscreen();
      return isFullscreenActive();
    }
    if (typeof el.webkitRequestFullscreen === "function") {
      el.webkitRequestFullscreen();
      return isFullscreenActive();
    }
  } catch {
    return false;
  }
  return false;
}

export function exitExamFullscreen() {
  if (typeof document === "undefined" || !isFullscreenActive()) return;
  try {
    if (typeof document.exitFullscreen === "function") {
      document.exitFullscreen().catch(() => {});
    } else if (typeof document.webkitExitFullscreen === "function") {
      document.webkitExitFullscreen();
    }
  } catch {
    // ignore fullscreen exit errors
  }
}

export function isProctoredKeyBlocked(e) {
  if (!e) return { blocked: false, type: null };
  const key = String(e.key || "");
  const low = key.toLowerCase();
  const mod = Boolean(e.ctrlKey || e.metaKey);

  if (key === "PrintScreen") return { blocked: true, type: "shortcut_or_capture" };
  if (key === "F12") return { blocked: true, type: "shortcut_or_capture" };
  if (mod && e.shiftKey && ["i", "j", "c", "s", "r"].includes(low)) {
    return { blocked: true, type: "shortcut_or_capture" };
  }
  if (mod && ["u", "s", "p"].includes(low)) {
    return { blocked: true, type: "shortcut_or_capture" };
  }
  if (mod && low === "c") return { blocked: true, type: "copy" };
  if (mod && ["v", "x"].includes(low)) return { blocked: true, type: "paste" };
  return { blocked: false, type: null };
}

export function attachExamLockdown({
  active = true,
  paused = false,
  onViolation,
  onKeyBlocked,
  checkFocusIntervalMs = 1000,
} = {}) {
  if (!active || typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  let lastBurstAt = 0;
  const tabId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const emitViolation = (kind, flagType) => {
    if (paused) return;
    const now = Date.now();
    // Group simultaneous triggers (e.g. Esc exiting fullscreen AND losing focus) into one strike burst.
    const countsAsStrike = now - lastBurstAt >= 900;
    lastBurstAt = now;
    if (onViolation) onViolation({ kind, flagType, countsAsStrike });
  };

  const handleVisibility = () => {
    if (document.visibilityState === "hidden" || document.hidden) {
      emitViolation("tab", "tab_switch");
    }
  };

  const handleBlur = () => {
    emitViolation("focus", "window_blur");
  };

  const handleFullscreenChange = () => {
    if (!isFullscreenActive()) {
      emitViolation("fullscreen", "fullscreen_exit");
    }
  };

  const checkScreen = () => {
    if (isMultiMonitor()) {
      emitViolation("multi_monitor", "multi_monitor");
    }
  };

  const handleContextMenu = (e) => {
    e.preventDefault();
    if (onKeyBlocked) onKeyBlocked("shortcut_or_capture");
  };

  const handleCopy = (e) => {
    e.preventDefault();
    if (onKeyBlocked) onKeyBlocked("copy");
  };

  const handlePaste = (e) => {
    e.preventDefault();
    if (onKeyBlocked) onKeyBlocked("paste");
  };

  const handleKeyDown = (e) => {
    const res = isProctoredKeyBlocked(e);
    if (res.blocked) {
      e.preventDefault();
      if (onKeyBlocked) onKeyBlocked(res.type);
    }
  };

  // Detect duplicate Talentera tabs in the same browser via BroadcastChannel
  let bc = null;
  if (typeof BroadcastChannel !== "undefined") {
    try {
      bc = new BroadcastChannel("talentera_exam_lock");
      bc.onmessage = (ev) => {
        const msg = ev?.data;
        if (!msg || msg.tabId === tabId) return;
        if (msg.type === "exam_ping" || msg.type === "exam_pong") {
          bc.postMessage({ type: "exam_pong", tabId });
          emitViolation("duplicate_tab", "duplicate_tab");
        }
      };
      bc.postMessage({ type: "exam_ping", tabId });
    } catch {
      bc = null;
    }
  }

  // Fallback localStorage ownership check for browsers without BroadcastChannel
  const lsKey = "talentera_exam_active_tab";
  try {
    window.localStorage?.setItem(lsKey, tabId);
  } catch {
    // ignore storage restrictions
  }
  const handleStorage = (e) => {
    if (e.key === lsKey && e.newValue && e.newValue !== tabId) {
      emitViolation("duplicate_tab", "duplicate_tab");
    }
  };
  window.addEventListener("storage", handleStorage);

  // Guard against any script calling getDisplayMedia inside the exam page
  const md = typeof navigator !== "undefined" ? navigator.mediaDevices : null;
  const origDisplayMedia = md && typeof md.getDisplayMedia === "function" ? md.getDisplayMedia : null;
  if (origDisplayMedia) {
    try {
      md.getDisplayMedia = (...args) => {
        emitViolation("screen_share_attempt", "screen_share_attempt");
        return Promise.reject(new DOMException("Screen sharing is blocked during a proctored assessment.", "NotAllowedError"));
      };
    } catch {
      // ignore readonly navigator.mediaDevices
    }
  }

  const scr = window.screen;
  if (scr && typeof scr.addEventListener === "function") {
    scr.addEventListener("change", checkScreen);
  }

  document.addEventListener("visibilitychange", handleVisibility);
  window.addEventListener("blur", handleBlur);
  document.addEventListener("fullscreenchange", handleFullscreenChange);
  document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
  window.addEventListener("resize", checkScreen);
  document.addEventListener("contextmenu", handleContextMenu);
  document.addEventListener("copy", handleCopy);
  document.addEventListener("cut", handleCopy);
  document.addEventListener("paste", handlePaste);
  window.addEventListener("keydown", handleKeyDown, true);

  const timer = setInterval(() => {
    if (paused) return;
    if (isMultiMonitor()) {
      emitViolation("multi_monitor", "multi_monitor");
    } else if (!document.hasFocus()) {
      emitViolation("focus", "window_blur");
    } else if (!isFullscreenActive()) {
      emitViolation("fullscreen", "fullscreen_exit");
    }
  }, checkFocusIntervalMs);

  return () => {
    clearInterval(timer);
    if (bc) {
      try {
        bc.close();
      } catch {
        // ignore close error
      }
    }
    try {
      if (window.localStorage?.getItem(lsKey) === tabId) {
        window.localStorage.removeItem(lsKey);
      }
    } catch {
      // ignore storage cleanup
    }
    window.removeEventListener("storage", handleStorage);
    if (origDisplayMedia && md) {
      try {
        md.getDisplayMedia = origDisplayMedia;
      } catch {
        // ignore restore error
      }
    }
    if (scr && typeof scr.removeEventListener === "function") {
      scr.removeEventListener("change", checkScreen);
    }
    document.removeEventListener("visibilitychange", handleVisibility);
    window.removeEventListener("blur", handleBlur);
    document.removeEventListener("fullscreenchange", handleFullscreenChange);
    document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    window.removeEventListener("resize", checkScreen);
    document.removeEventListener("contextmenu", handleContextMenu);
    document.removeEventListener("copy", handleCopy);
    document.removeEventListener("cut", handleCopy);
    document.removeEventListener("paste", handlePaste);
    window.removeEventListener("keydown", handleKeyDown, true);
  };
}
