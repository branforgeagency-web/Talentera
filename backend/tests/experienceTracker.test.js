jest.mock("../models/Notification", () => ({ exists: jest.fn(), create: jest.fn() }));
jest.mock("../models/Candidate", () => ({}));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
const { computeExperience, syncExperienceNotifications } = require("../utils/experienceTracker");
const Notification = require("../models/Notification");

const NOW = new Date("2026-11-26T00:00:00Z").getTime();

describe("computeExperience", () => {
  it("stays locked under 6 months", () => {
    const r = computeExperience([{ id: "a", joiningDate: "2026-09-01", status: "active" }], NOW);
    expect(r.unlocked).toBe(false);
    expect(r.daysToUnlock).toBeGreaterThan(0);
  });
  it("unlocks after 6 months in a single role", () => {
    const r = computeExperience([{ id: "a", joiningDate: "2026-02-01" }], NOW);
    expect(r.unlocked).toBe(true);
  });
  it("unlocks on total experience across several jobs (no single role reaches 6 months)", () => {
    const r = computeExperience([
      { id: "b", joiningDate: "2026-06-01" },
      { id: "a", joiningDate: "2026-01-01", endDate: "2026-04-01" },
    ], NOW);
    expect(r.bestDays).toBeLessThan(183);
    expect(r.totalDays).toBeGreaterThanOrEqual(183);
    expect(r.unlocked).toBe(true);
    expect(r.daysToUnlock).toBe(0);
  });
  it("closes an open job at the next job's joining date and counts overlap once", () => {
    const r = computeExperience([
      { id: "new", joiningDate: "2025-01-01" },
      { id: "old", joiningDate: "2023-01-01" },
    ], NOW);
    const old = r.roles.find((x) => x.id === "old");
    expect(old.days).toBe(731);
    expect(r.totalDays).toBe(Math.floor((NOW - new Date("2023-01-01").getTime()) / 86400000));
  });
  it("uses explicit endDate and ignores future joining dates", () => {
    const r = computeExperience([
      { id: "x", joiningDate: "2024-01-01", endDate: "2024-07-01" },
      { id: "f", joiningDate: "2030-01-01" },
    ], NOW);
    expect(r.roles).toHaveLength(1);
    expect(r.roles[0].days).toBe(182);
    expect(r.roles[0].current).toBe(false);
  });
});

describe("syncExperienceNotifications", () => {
  beforeEach(() => { Notification.exists.mockReset(); Notification.create.mockReset(); });
  it("creates one notification per reached milestone and skips existing ones", async () => {
    Notification.exists.mockResolvedValueOnce(false).mockResolvedValue(true);
    const past = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 10);
    const made = await syncExperienceNotifications("c1", [{ id: "a", role: "Coder", companyName: "R1", joiningDate: past }]);
    expect(made).toEqual(["exp:a:183"]);
    expect(Notification.create).toHaveBeenCalledTimes(1);
    expect(Notification.create.mock.calls[0][0].meta.key).toBe("exp:a:183");
  });
});

describe("opportunityState", () => {
  const { opportunityState } = require("../utils/experienceTracker");
  it("locked -> active -> completed", () => {
    expect(opportunityState({ unlocked: false }, null, "fresher")).toBe("locked");
    expect(opportunityState({ unlocked: true }, null, "fresher")).toBe("active");
    expect(opportunityState({ unlocked: true }, "2026-11-26", "fresher")).toBe("completed");
    expect(opportunityState({ unlocked: false }, null, "experienced")).toBe("completed");
  });
});
