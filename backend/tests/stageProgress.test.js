const { effectiveStages } = require("../utils/stageProgress");

describe("effectiveStages (stages the candidate has really finished)", () => {
  test("keeps what completedStages already says", () => {
    expect(effectiveStages({ completedStages: [3, 1, 2] })).toEqual([1, 2, 3]);
  });
  test("adds the video / AI stage when a pitch or AI score exists but the stage was never marked", () => {
    expect(effectiveStages({ completedStages: [1, 2, 3, 6], stage5: { overallScore: 62 } })).toEqual([1, 2, 3, 5, 6]);
    expect(effectiveStages({ stage5: { selfIntroVideoUrl: "https://x/v.mp4" } })).toContain(5);
    expect(effectiveStages({ stage8: { aiInterview: { videoUrl: "https://x/a.mp4" } } })).toContain(5);
  });
  test("adds the assessment stage when a score is saved, including a zero", () => {
    expect(effectiveStages({ stage4: { foundationScore: 0 } })).toContain(4);
    expect(effectiveStages({ stage4: { score: 71 } })).toContain(4);
    expect(effectiveStages({ stage4: {} })).not.toContain(4);
  });
  test("adds resume and placement stages from their data", () => {
    expect(effectiveStages({ resumeUrl: "https://x/r.pdf" })).toContain(7);
    expect(effectiveStages({ stage8: { liveForHiring: false } })).toContain(8);
    expect(effectiveStages({ stage8: { isLive: true } })).toContain(8);
  });
  test("identity, foundation and certification come from their data too", () => {
    const s = effectiveStages({ stage1: { aadhaarVerified: true }, stage2: { academyName: "Thoughtflows" }, stage3: { certCode: "CPC" } });
    expect(s).toEqual([1, 2, 3]);
  });
  test("non-certified or pursuing does not count as a certification, and a skipped Live Charts is not done", () => {
    expect(effectiveStages({ stage3: { nonCertified: true, certCode: "CPC" } })).not.toContain(3);
    expect(effectiveStages({ stage3: { certName: "Pursuing CPC" } })).not.toContain(3);
    expect(effectiveStages({ stage6: { skipped: true, totalCharts: 5 } })).not.toContain(6);
    expect(effectiveStages({ stage6: { totalCharts: 5 } })).toContain(6);
  });
  test("ignores junk and copes with an empty candidate", () => {
    expect(effectiveStages(null)).toEqual([]);
    expect(effectiveStages({ completedStages: [0, 9, "x", 2] })).toEqual([2]);
  });
});
