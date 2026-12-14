import { describe, it, expect } from "vitest";
import { careerReadinessStatus } from "../src/utils/careerReadiness.js";

describe("careerReadinessStatus (mirrors backend/utils/careerReadiness.js)", () => {
  it("gates a fresher until assessment and video are really done (live chart is optional)", () => {
    const s = careerReadinessStatus({ candidateType: "fresher", completedStages: [1, 2, 3] });
    expect(s.gated).toBe(true);
    expect(s.complete).toBe(false);
    expect(s.total).toBe(2);
    expect(s.missing).toEqual(["Assessment", "Communication & Video"]);
  });

  it("does not count skipped stages", () => {
    const s = careerReadinessStatus({
      candidateType: "fresher",
      completedStages: [1, 2, 3, 4, 5, 6],
      stage4: { skipped: true },
      stage5: { skipped: true },
      stage6: { skipped: true },
    });
    expect(s.completed).toBe(0);
    expect(s.complete).toBe(false);
  });

  it("unlocks freshers as soon as assessment and communication & video are done", () => {
    const s = careerReadinessStatus({
      candidateType: "fresher",
      completedStages: [1, 2, 3, 4, 5],
      stage2: { domain: "Medical Coding" },
      stage4: { score: 70 },
      stage5: { overallScore: 60 },
    });
    expect(s.total).toBe(2);
    expect(s.items[2].label).toBe("Live Chart");
    expect(s.items[2].required).toBe(false);
    expect(s.complete).toBe(true);
  });

  it("experienced candidates are not gated yet", () => {
    const s = careerReadinessStatus({ candidateType: "experienced", completedStages: [1] });
    expect(s.gated).toBe(false);
    expect(s.complete).toBe(true);
  });
});

import { experiencedJobAccess } from "../src/utils/careerReadiness.js";

describe("experiencedJobAccess", () => {
  it("is locked until the Employment Timeline (3) and RCM Domain (4) are both saved", () => {
    expect(experiencedJobAccess(undefined).complete).toBe(false);
    expect(experiencedJobAccess([1, 2]).missing).toEqual(["Employment Timeline", "RCM Domain & Technical Expertise"]);
    const half = experiencedJobAccess([1, 2, 3]);
    expect(half.complete).toBe(false);
    expect(half.missing).toEqual(["RCM Domain & Technical Expertise"]);
    expect(half.items.find((i) => !i.done).stage).toBe(4);
  });
  it("unlocks when both are done, whatever else is in the list", () => {
    const r = experiencedJobAccess([1, 2, 3, 4, 6]);
    expect(r.complete).toBe(true);
    expect(r.completed).toBe(2);
  });
});
