jest.mock("../models/Application", () => ({ find: jest.fn() }));
jest.mock("../utils/verificationScore", () => ({ calculateVerificationScore: (stages, c) => ({ score: c.talent || 0 }) }));
const Application = require("../models/Application");
const { findRunnerUps, summary } = require("../utils/runnerUps");

const mk = (id, name, exam, talent, hiring = {}) => ({ _id: id, companyId: "co", jobId: "j1", candidateId: { stage1: { fullName: name, city: "Chennai" }, talent, completedStages: [] }, hiring: { stage: "approval", exam: { score: exam }, ...hiring } });
const offered = { _id: "x", companyId: "co", jobId: "j1" };

test("ranks the same job's approval and finished-HR candidates, best first, without the offered one", async () => {
  Application.find.mockReturnValue({ populate: () => ({ limit: async () => [mk("a", "Low", 50, 10), mk("b", "High", 90, 40), mk("c", "Held", 70, 20, { stage: "hold", hr: { status: "completed" } }), mk("d", "HoldNoHr", 99, 99, { stage: "hold" })] }) });
  const out = await findRunnerUps(offered, { limit: 5 });
  expect(out.map((r) => r.name)).toEqual(["High", "Held", "Low"]);
  const q = Application.find.mock.calls[0][0];
  expect(q.jobId).toBe("j1");
  expect(q._id).toEqual({ $ne: "x" });
  expect(summary(out, 2)).toMatch(/^High \(\d+%\), Held/);
});

test("returns an empty list rather than failing when there is no one", async () => {
  Application.find.mockReturnValue({ populate: () => ({ limit: async () => [] }) });
  expect(await findRunnerUps(offered)).toEqual([]);
  expect(await findRunnerUps(null)).toEqual([]);
});
