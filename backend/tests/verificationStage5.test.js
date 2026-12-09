const { stage5AiScore, stage5Points, calculateVerificationScore, STAGE_POINTS } = require("../utils/verificationScore");

test("a video pitch scored 0 earns no Stage 05 points", () => {
  expect(stage5Points({ videoUrl: "http://v", overallScore: 0, aiScore: 0, mockScore: 0 })).toBe(0);
});
test("points scale below the Bronze tier and are full from 50", () => {
  expect(stage5Points({ overallScore: 25 })).toBe(Math.round(STAGE_POINTS[5] / 2));
  expect(stage5Points({ overallScore: 40 })).toBeLessThan(STAGE_POINTS[5]);
  expect(stage5Points({ overallScore: 50 })).toBe(STAGE_POINTS[5]);
  expect(stage5Points({ overallScore: 92 })).toBe(STAGE_POINTS[5]);
});
test("a video that has not been scored yet keeps the full points", () => {
  expect(stage5AiScore({ videoUrl: "http://v" })).toBeNull();
  expect(stage5Points({ videoUrl: "http://v" })).toBe(STAGE_POINTS[5]);
});
test("the score is the overall score, else the average of intro and mock, else the intro", () => {
  expect(stage5AiScore({ overallScore: 80, aiScore: 10 })).toBe(80);
  expect(stage5AiScore({ aiScore: 70, mockScore: 60 })).toBe(65);
  expect(stage5AiScore({ aiScore: 70 })).toBe(70);
});
test("the verification score counts the real Stage 05 points, not a flat 15", () => {
  const cand = (s5) => ({ stage5: { videoUrl: "http://v", ...s5 } });
  const zero = calculateVerificationScore([5], cand({ overallScore: 0, aiScore: 0, mockScore: 0 }));
  const good = calculateVerificationScore([5], cand({ overallScore: 80, aiScore: 80, mockScore: 80 }));
  expect(zero.stageScores[5]).toBe(0);
  expect(zero.verifiedStages).not.toContain(5);
  expect(good.stageScores[5]).toBe(STAGE_POINTS[5]);
  expect(good.verifiedStages).toContain(5);
});

test("an experienced candidate is scored on the self-introduction alone, ignoring any old mock score", () => {
  expect(stage5AiScore({ aiScore: 80, mockScore: 0, overallScore: 40 }, true)).toBe(80);
  expect(stage5Points({ aiScore: 80, mockScore: 0, overallScore: 40 }, true)).toBe(STAGE_POINTS[5]);
  // a fresher with the same data is still averaged
  expect(stage5AiScore({ aiScore: 80, mockScore: 0 }, false)).toBe(40);
});

test("experienced points total 100 without assessment, mock interview or Live Charts", () => {
  const v = require("../utils/verificationScore");
  expect(Object.values(v.EXPERIENCED_STAGE_POINTS).reduce((a, b) => a + b, 0)).toBe(100);
  expect(v.EXPERIENCED_STAGE_POINTS[4]).toBe(0);
  expect(v.EXPERIENCED_STAGE_POINTS[6]).toBe(0);
  const c = { candidateType: "experienced", stage1: { aadhaarVerified: true }, stage5: { aiScore: 80, mockScore: 0 }, stage6: { evidencePath: "a", totalCharts: 5 } };
  const r = v.calculateVerificationScore([1, 5, 6], c);
  expect(r.stageScores[5]).toBe(20);
  expect(r.stageScores[6]).toBe(0); // even real live charts add nothing
});
