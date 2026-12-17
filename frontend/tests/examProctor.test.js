import { describe, it, expect, vi } from "vitest";
import { headPose, classifyFrame, createFlagTracker, FLAG_RULES, GRACE_MS, COOLDOWN_MS } from "../src/utils/examProctor";
import { summarizeFlags, flagLabel } from "../src/utils/proctorFlags";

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
    for (let i = 0; i < 8; i++) { t.update("looking_away", now); now += 500; } // 4s away
    t.update(null, now); now += 500; // back
    for (let i = 0; i < 8; i++) { t.update("looking_away", now); now += 500; } // another 4s
    expect(onFlag).not.toHaveBeenCalled();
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
});
