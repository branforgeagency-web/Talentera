import { describe, it, expect } from "vitest";
import { isOverdue, waLink } from "../src/utils/panelOverdue";

const at = (min) => new Date(Date.UTC(2026, 11, 17, 10, min)).toISOString();
const now = (min) => Date.UTC(2026, 11, 17, 10, min);
const item = (over = {}) => ({ active: true, durationMin: 30, schedule: { joinOpen: true, scheduledAt: at(0) }, ...over });

describe("isOverdue", () => {
  it("is false while the interview is running or just ended (length + 15 min grace)", () => {
    expect(isOverdue(item(), now(-10))).toBe(false);
    expect(isOverdue(item(), now(30))).toBe(false);
    expect(isOverdue(item(), now(45))).toBe(false);
  });
  it("is true once length + 15 min has passed", () => {
    expect(isOverdue(item(), now(46))).toBe(true);
  });
  it("uses 60 minutes when the length is unknown", () => {
    expect(isOverdue(item({ durationMin: undefined }), now(75))).toBe(false);
    expect(isOverdue(item({ durationMin: undefined }), now(76))).toBe(true);
  });
  it("is false when the round is closed, feedback was given (joinOpen false), or nothing is scheduled", () => {
    expect(isOverdue(item({ active: false }), now(500))).toBe(false);
    expect(isOverdue(item({ schedule: { joinOpen: false, scheduledAt: at(0) } }), now(500))).toBe(false);
    expect(isOverdue(item({ schedule: { joinOpen: true, scheduledAt: null } }), now(500))).toBe(false);
    expect(isOverdue(null, now(500))).toBe(false);
    expect(isOverdue({}, now(500))).toBe(false);
  });
  it("is false for an unreadable date", () => {
    expect(isOverdue(item({ schedule: { joinOpen: true, scheduledAt: "garbage" } }), now(500))).toBe(false);
  });
});

describe("waLink", () => {
  it("adds 91 to a 10 digit number and strips symbols", () => {
    expect(waLink("98765 43210")).toBe("https://wa.me/919876543210");
    expect(waLink("+91-98765-43210")).toBe("https://wa.me/919876543210");
  });
  it("returns an empty string with no number", () => {
    expect(waLink("")).toBe("");
    expect(waLink(undefined)).toBe("");
  });
});
