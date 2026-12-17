import { describe, it, expect } from "vitest";
import { HR_RATINGS, ratingLabelFor, ratingGuide } from "../src/utils/hrRating";

describe("HR ratings", () => {
  it("maps the four words to marks the backend already accepts (0-10)", () => {
    expect(HR_RATINGS.map((r) => [r.label, r.marks])).toEqual([["Poor", 2], ["Average", 5], ["Good", 8], ["Excellent", 10]]);
    HR_RATINGS.forEach((r) => { expect(r.marks).toBeGreaterThanOrEqual(0); expect(r.marks).toBeLessThanOrEqual(10); });
  });
  it("shows the word for a saved mark, and nothing for other values", () => {
    expect(ratingLabelFor("8")).toBe("Good");
    expect(ratingLabelFor(10)).toBe("Excellent");
    expect(ratingLabelFor("")).toBe("");
    expect(ratingLabelFor(undefined)).toBe("");
    expect(ratingLabelFor("7.5")).toBe("");
  });
  it("re-words the 0-3 / 4-6 / 7-10 marking guide", () => {
    expect(ratingGuide("0-3 not open to relocation; 4-6 open with conditions; 7-10 fully flexible.")).toBe("Poor: not open to relocation. Average: open with conditions. Good / Excellent: fully flexible.");
    expect(ratingGuide("0-3 poor; 4-6 average; 7-10 strong communication and clear fit.")).toContain("Good / Excellent: strong communication and clear fit.");
  });
  it("leaves any other guide text alone", () => {
    expect(ratingGuide("Use your judgement")).toBe("Use your judgement");
    expect(ratingGuide(undefined)).toBe("");
  });
});
