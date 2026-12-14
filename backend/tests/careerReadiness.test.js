const { careerReadiness } = require("../utils/careerReadiness");

describe("careerReadiness", () => {
  const fresher = { isExperienced: false, stage6Optional: false };

  test("a fresher with nothing done is gated and missing Assessment and Communication & Video", () => {
    const r = careerReadiness({ completedStages: [1, 2, 3] }, fresher);
    expect(r.gated).toBe(true);
    expect(r.complete).toBe(false);
    expect(r.total).toBe(2);
    expect(r.completed).toBe(0);
    expect(r.missing).toEqual(["Assessment", "Communication & Video"]);
  });

  test("skipped stages do not count as done", () => {
    const r = careerReadiness(
      { completedStages: [1, 2, 3, 4, 5, 6], stage4: { skipped: true }, stage5: { skipped: true }, stage6: { skipped: true } },
      fresher
    );
    expect(r.complete).toBe(false);
    expect(r.completed).toBe(0);
  });

  test("Assessment and Communication & Video alone unlock job access (Live Chart is optional)", () => {
    const r = careerReadiness(
      { completedStages: [1, 2, 3, 4, 5], stage4: { score: 80, passed: true }, stage5: { overallScore: 70 } },
      fresher
    );
    expect(r.complete).toBe(true);
    expect(r.completed).toBe(2);
    expect(r.total).toBe(2);
    expect(r.items.find((i) => i.key === "live").required).toBe(false);
    expect(r.missing).toEqual([]);
  });

  test("Live Chart is replaced by a practice activity label for billing / AR / self-trained candidates", () => {
    const r = careerReadiness(
      { completedStages: [1, 2, 3, 4, 5], stage4: { score: 70 }, stage5: { overallScore: 60 } },
      { isExperienced: false, stage6Optional: true }
    );
    expect(r.total).toBe(2);
    expect(r.items.find((i) => i.key === "live").label).toBe("Practice Activity");
    expect(r.items.find((i) => i.key === "live").required).toBe(false);
    expect(r.complete).toBe(true);
  });

  test("experienced candidates are gated on Employment Timeline + RCM Domain, not the fresher activities", () => {
    const exp = { isExperienced: true, stage6Optional: false };
    const none = careerReadiness({ completedStages: [1, 2, 3] }, exp);
    expect(none.gated).toBe(true);
    expect(none.complete).toBe(false);
    expect(none.total).toBe(2);
    expect(none.missing).toEqual(["Employment Timeline", "RCM Domain & Technical Expertise"]);

    const half = careerReadiness({ experienced: { completed: [1, 2, 3] } }, exp);
    expect(half.complete).toBe(false);
    expect(half.missing).toEqual(["RCM Domain & Technical Expertise"]);

    const full = careerReadiness({ experienced: { completed: [1, 2, 3, 4] } }, exp);
    expect(full.complete).toBe(true);
    expect(full.completed).toBe(2);
    expect(full.missing).toEqual([]);
  });

  test("fresher stages 4-6 never unlock an experienced candidate", () => {
    const r = careerReadiness(
      { completedStages: [1, 2, 3, 4, 5, 6], stage4: { score: 90 }, stage5: { overallScore: 80 }, stage6: { totalCharts: 20 } },
      { isExperienced: true }
    );
    expect(r.complete).toBe(false);
  });
});
