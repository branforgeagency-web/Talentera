import { describe, it, expect, vi } from "vitest";
import { headPose, classifyFrame, createFlagTracker, gazeFromBlendshapes, FLAG_RULES, GRACE_MS, COOLDOWN_MS } from "../src/utils/examProctor";
import { summarizeFlags, flagLabel } from "../src/utils/proctorFlags";
import { attachExamLockdown, isProctoredKeyBlocked, MAX_MALPRACTICE_STRIKES } from "../src/utils/examLockdown";

// A face looking straight at the camera: nose centred between the cheeks and between forehead and chin.
const lm = ({ noseX = 0.5, noseY = 0.5 } = {}) => {
  const p = [];
  p[1] = { x: noseX, y: noseY };
  p[234] = { x: 0.3, y: 0.5 };
  p[454] = { x: 0.7, y: 0.5 };
  p[10] = { x: 0.5, y: 0.3 };
  p[152] = { x: 0.5, y: 0.7 };
  return p;
};

describe("headPose / classifyFrame", () => {
  it("is balanced when facing the screen", () => {
    const pose = headPose(lm());
    expect(pose.yaw).toBeCloseTo(1, 1);
    expect(pose.pitch).toBeCloseTo(1, 1);
    expect(classifyFrame({ faceCount: 1, landmarks: lm() })).toBeNull();
  });
  it("returns null pose when points are missing", () => {
    expect(headPose([])).toBeNull();
    expect(classifyFrame({ faceCount: 1, landmarks: [] })).toBeNull();
  });
  it("flags a covered camera before anything else", () => {
    expect(classifyFrame({ covered: true, faceCount: 2, landmarks: lm() })).toBe("camera_covered");
  });
  it("flags no face and more than one face", () => {
    expect(classifyFrame({ faceCount: 0 })).toBe("face_missing");
    expect(classifyFrame({ faceCount: 2, landmarks: lm() })).toBe("multiple_faces");
  });
  it("flags a head turned to either side", () => {
    expect(classifyFrame({ faceCount: 1, landmarks: lm({ noseX: 0.33 }) })).toBe("looking_away");
    expect(classifyFrame({ faceCount: 1, landmarks: lm({ noseX: 0.67 }) })).toBe("looking_away");
  });
  it("flags looking up as away and looking down as down", () => {
    expect(classifyFrame({ faceCount: 1, landmarks: lm({ noseY: 0.37 }) })).toBe("looking_away");
    expect(classifyFrame({ faceCount: 1, landmarks: lm({ noseY: 0.63 }) })).toBe("looking_down");
  });
  it("allows normal downward gaze toward a laptop screen without false warnings", () => {
    // forehead=0.3, chin=0.7, noseY=0.54 -> pitch = 0.24 / 0.16 = 1.50
    expect(classifyFrame({ faceCount: 1, landmarks: lm({ noseY: 0.54 }) })).toBeNull();
  });
});

describe("eyes and phone", () => {
  const shapes = (o) => Object.entries(o).map(([categoryName, score]) => ({ categoryName, score }));
  const look = (o) => classifyFrame({ faceCount: 1, landmarks: lm(), gaze: gazeFromBlendshapes(shapes(o)) });
  it("flags eyes turned to the side, up or down while the head stays still", () => {
    expect(look({ eyeLookOutLeft: 0.8, eyeLookInRight: 0.75 })).toBe("looking_away");
    expect(look({ eyeLookInLeft: 0.8, eyeLookOutRight: 0.75 })).toBe("looking_away");
    expect(look({ eyeLookUpLeft: 0.7, eyeLookUpRight: 0.7 })).toBe("looking_away");
    expect(look({ eyeLookDownLeft: 0.9, eyeLookDownRight: 0.9 })).toBe("looking_down");
  });
  it("reading the screen and blinking are fine", () => {
    expect(look({ eyeLookOutLeft: 0.4, eyeLookInRight: 0.4, eyeLookDownLeft: 0.45, eyeLookDownRight: 0.45 })).toBeNull();
    expect(look({ eyeLookDownLeft: 0.95, eyeLookDownRight: 0.95, eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 })).toBeNull();
    expect(gazeFromBlendshapes(undefined)).toBeNull();
  });
  it("flags a phone, also when it hides the face", () => {
    expect(classifyFrame({ faceCount: 1, landmarks: lm(), phone: true })).toBe("phone_detected");
    expect(classifyFrame({ faceCount: 0, phone: true })).toBe("phone_detected");
  });
});

describe("createFlagTracker", () => {
  const make = () => {
    const onFlag = vi.fn();
    return { onFlag, t: createFlagTracker({ onFlag }) };
  };
  it("reports nothing during the grace period", () => {
    const { t, onFlag } = make();
    for (let ms = 0; ms < GRACE_MS; ms += 500) t.update("multiple_faces", ms);
    expect(onFlag).not.toHaveBeenCalled();
  });
  it("reports once the condition has held for its time", () => {
    const { t, onFlag } = make();
    t.update(null, 0);
    let now = GRACE_MS;
    t.update("face_missing", now);
    now += FLAG_RULES.face_missing.afterMs - 500;
    expect(t.update("face_missing", now)).toBeNull();
    expect(onFlag).not.toHaveBeenCalled();
    now += 500;
    expect(t.update("face_missing", now)).toBe("face_missing");
    expect(onFlag).toHaveBeenCalledWith("face_missing");
  });
  it("a short glance away resets the timer", () => {
    const { t, onFlag } = make();
    t.update(null, 0);
    let now = GRACE_MS;
    for (let i = 0; i < 5; i++) { t.update("looking_away", now); now += 500; } // 2s away
    for (let i = 0; i < 3; i++) { t.update(null, now); now += 500; } // back
    for (let i = 0; i < 5; i++) { t.update("looking_away", now); now += 500; } // another 2s
    expect(onFlag).not.toHaveBeenCalled();
  });
  it("a single good frame in the middle does not hide a long look-away", () => {
    const { t, onFlag } = make();
    t.update(null, 0);
    let now = GRACE_MS;
    for (let i = 0; i < 10; i++) { t.update(i === 4 ? null : "looking_away", now); now += 400; }
    expect(onFlag).toHaveBeenCalledWith("looking_away");
  });
  it("repeats a continuing condition only after the cooldown", () => {
    const { t, onFlag } = make();
    t.update(null, 0);
    let now = GRACE_MS;
    const end = now + COOLDOWN_MS + 5000;
    for (; now <= end; now += 500) t.update("multiple_faces", now);
    expect(onFlag).toHaveBeenCalledTimes(2);
  });
  it("looking down needs longer than looking away", () => {
    expect(FLAG_RULES.looking_down.afterMs).toBeGreaterThan(FLAG_RULES.looking_away.afterMs);
  });
  it("reset starts a new grace period", () => {
    const { t, onFlag } = make();
    t.update(null, 0);
    t.reset();
    t.update("multiple_faces", 100000);
    t.update("multiple_faces", 100000 + 3000);
    expect(onFlag).not.toHaveBeenCalled();
  });
});

describe("summarizeFlags", () => {
  const start = "2026-12-16T10:00:00.000Z";
  it("groups by type with counts and mm:ss offsets", () => {
    const s = summarizeFlags([
      { type: "tab_switch", at: "2026-12-16T10:01:05.000Z" },
      { type: "face_missing", at: "2026-12-16T10:02:00.000Z" },
      { type: "tab_switch", at: "2026-12-16T10:10:30.000Z" },
    ], start);
    expect(s.total).toBe(3);
    expect(s.groups[0]).toMatchObject({ type: "tab_switch", count: 2, firstAt: "01:05", label: "Left the exam tab" });
    expect(s.timeline.map((x) => x.offset)).toEqual(["01:05", "02:00", "10:30"]);
  });
  it("copes with old string flags, no start time and empty input", () => {
    expect(summarizeFlags(["paste"], undefined).groups[0]).toMatchObject({ type: "paste", count: 1, firstAt: "" });
    expect(summarizeFlags(null).total).toBe(0);
  });
  it("falls back to the raw type for unknown labels", () => {
    expect(flagLabel("brand_new")).toBe("brand_new");
  });
  it("formats strict lockdown malpractice flags", () => {
    expect(flagLabel("window_blur")).toBe("Switched to another app or window");
    expect(flagLabel("multi_monitor")).toBe("Multiple monitors / external display detected");
    expect(flagLabel("shortcut_or_capture")).toBe("Blocked shortcut / screen-capture key pressed");
    expect(flagLabel("malpractice_terminated")).toBe("Auto-submitted due to malpractice violations");
  });
});

describe("examLockdown helpers", () => {
  it("caps malpractice warnings at 3 strikes", () => {
    expect(MAX_MALPRACTICE_STRIKES).toBe(3);
  });
  it("blocks screen capture, DevTools, and clipboard shortcuts", () => {
    expect(isProctoredKeyBlocked({ key: "PrintScreen" })).toEqual({ blocked: true, type: "shortcut_or_capture" });
    expect(isProctoredKeyBlocked({ key: "F12" })).toEqual({ blocked: true, type: "shortcut_or_capture" });
    expect(isProctoredKeyBlocked({ key: "I", ctrlKey: true, shiftKey: true })).toEqual({ blocked: true, type: "shortcut_or_capture" });
    expect(isProctoredKeyBlocked({ key: "c", ctrlKey: true })).toEqual({ blocked: true, type: "copy" });
    expect(isProctoredKeyBlocked({ key: "v", metaKey: true })).toEqual({ blocked: true, type: "paste" });
    expect(isProctoredKeyBlocked({ key: "a" })).toEqual({ blocked: false, type: null });
  });

  it("detects tab switches, window focus loss, fullscreen exits, multi-monitor, duplicate tabs, and getDisplayMedia", async () => {
    const winHandlers = {};
    const docHandlers = {};

    const fakeBcInstances = [];
    class FakeBC {
      constructor() {
        fakeBcInstances.push(this);
      }
      postMessage() {}
      close() {}
    }

    vi.stubGlobal("BroadcastChannel", FakeBC);
    vi.stubGlobal("navigator", { mediaDevices: { getDisplayMedia: vi.fn() } });
    vi.stubGlobal("window", {
      screen: { isExtended: false },
      addEventListener: (ev, fn) => { winHandlers[ev] = fn; },
      removeEventListener: (ev) => { delete winHandlers[ev]; },
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    });
    vi.stubGlobal("document", {
      visibilityState: "visible",
      hidden: false,
      fullscreenElement: {},
      hasFocus: () => true,
      addEventListener: (ev, fn) => { docHandlers[ev] = fn; },
      removeEventListener: (ev) => { delete docHandlers[ev]; },
    });

    try {
      const onViolation = vi.fn();
      const onKeyBlocked = vi.fn();
      const stop = attachExamLockdown({ active: true, onViolation, onKeyBlocked, checkFocusIntervalMs: 60000 });

      // 1. Focus lost (e.g. Zoom floating toolbar or external app clicked)
      winHandlers.blur();
      expect(onViolation).toHaveBeenLastCalledWith({ kind: "focus", flagType: "window_blur", countsAsStrike: true });

      // 2. Simultaneous fullscreen_exit within 900ms does not double-count a strike
      globalThis.document.fullscreenElement = null;
      docHandlers.fullscreenchange();
      expect(onViolation).toHaveBeenLastCalledWith({ kind: "fullscreen", flagType: "fullscreen_exit", countsAsStrike: false });

      // 3. Duplicate tab message
      fakeBcInstances[0].onmessage({ data: { type: "exam_ping", tabId: "other-tab" } });
      expect(onViolation).toHaveBeenLastCalledWith({ kind: "duplicate_tab", flagType: "duplicate_tab", countsAsStrike: false });

      // 4. getDisplayMedia trap
      await expect(globalThis.navigator.mediaDevices.getDisplayMedia()).rejects.toThrow();
      expect(onViolation).toHaveBeenLastCalledWith({ kind: "screen_share_attempt", flagType: "screen_share_attempt", countsAsStrike: false });

      // 5. Key blocking calls preventDefault + onKeyBlocked
      const prev = vi.fn();
      winHandlers.keydown({ key: "PrintScreen", preventDefault: prev });
      expect(prev).toHaveBeenCalled();
      expect(onKeyBlocked).toHaveBeenCalledWith("shortcut_or_capture");

      stop();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
