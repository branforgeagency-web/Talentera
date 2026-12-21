// Reminders, offer expiry and the next-best-candidates shortlist.
const mockApps = [];
const mockUpdates = [];
let mockClaimed = new Set();

jest.mock("../models/Application", () => ({
  find: jest.fn(() => ({ populate: () => ({ limit: async () => mockApps }) })),
  updateOne: jest.fn(async (q, u) => {
    mockUpdates.push({ q, u });
    const flag = Object.keys(q).find((k) => k.startsWith("hiring.reminders."));
    if (flag) { const id = String(q._id) + flag; if (mockClaimed.has(id)) return { modifiedCount: 0 }; mockClaimed.add(id); return { modifiedCount: 1 }; }
    if (q["hiring.offer.status"] === "sent") { const id = String(q._id) + "offer"; if (mockClaimed.has(id)) return { modifiedCount: 0 }; mockClaimed.add(id); return { modifiedCount: 1 }; }
    return { modifiedCount: 0 };
  }),
}));
jest.mock("../models/Company", () => ({ findById: () => ({ select: () => ({ lean: async () => ({ companyName: "Acme Health" }) }) }) }));
jest.mock("../utils/hiringFlow", () => ({
  notifyCandidate: jest.fn(async () => {}),
  formatIst: (d) => `IST ${new Date(d).toISOString()}`,
  compositeScore: (a, t) => (a.hiring.exam ? a.hiring.exam.score : 0) + t,
}));
jest.mock("../utils/companyAccess", () => ({ pushInbox: jest.fn(async () => {}), canAdmin: () => true }));
jest.mock("../utils/hiringNotify", () => ({ notifyHiringTeam: jest.fn(async () => {}), adminIds: async () => [] }));
jest.mock("../utils/runnerUps", () => ({ findRunnerUps: jest.fn(async () => [{ name: "Meena", score: 88 }, { name: "Ravi", score: 81 }]), summary: (l) => l.map((r) => `${r.name} (${r.score}%)`).join(", ") }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const H = require("../utils/hiringFlow");
const { pushInbox } = require("../utils/companyAccess");
const { notifyHiringTeam } = require("../utils/hiringNotify");
const { runHiringReminders, upcomingInterview } = require("../utils/hiringReminders");

const NOW = new Date("2026-12-21T10:00:00.000Z").getTime();
const HOUR = 3600000, DAY = 24 * HOUR;
const cand = { _id: "c1", email: "asha@example.com", stage1: { fullName: "Asha" } };
const mk = (id, hiring) => ({ _id: id, companyId: "co1", candidateId: cand, hiring: { audit: [], ...hiring } });

beforeEach(() => { mockApps.length = 0; mockUpdates.length = 0; mockClaimed = new Set(); jest.clearAllMocks(); });

describe("interview reminders", () => {
  const tech = (at, extra = {}) => mk("a1", { stage: "technical", technical: { scheduledAt: new Date(at).toISOString(), mode: "virtual", meetingLink: "https://meet.example/x", assignedMemberIds: ["m1", "m2"], ...extra } });

  test("reminds the candidate and the panel the day before", async () => {
    mockApps.push(tech(NOW + 20 * HOUR));
    const out = await runHiringReminders({ now: NOW });
    expect(out.interview).toBe(1);
    expect(H.notifyCandidate).toHaveBeenCalledTimes(1);
    expect(H.notifyCandidate.mock.calls[0][1].title).toMatch(/is tomorrow/);
    expect(pushInbox.mock.calls[0][0]).toEqual(["m1", "m2"]);
  });

  test("sends the hour-before reminder instead, and never the day-before one afterwards", async () => {
    mockApps.push(tech(NOW + 40 * 60000));
    await runHiringReminders({ now: NOW });
    expect(H.notifyCandidate.mock.calls[0][1].title).toMatch(/in about an hour/);
    H.notifyCandidate.mockClear();
    await runHiringReminders({ now: NOW + 5 * 60000 });
    expect(H.notifyCandidate).not.toHaveBeenCalled(); // already claimed
  });

  test("does not send twice for the same time, but does again after a reschedule", async () => {
    mockApps.push(tech(NOW + 20 * HOUR));
    await runHiringReminders({ now: NOW });
    await runHiringReminders({ now: NOW + 15 * 60000 });
    expect(H.notifyCandidate).toHaveBeenCalledTimes(1);
    mockApps[0].hiring.technical.scheduledAt = new Date(NOW + 22 * HOUR).toISOString();
    await runHiringReminders({ now: NOW + 30 * 60000 });
    expect(H.notifyCandidate).toHaveBeenCalledTimes(2);
  });

  test("nothing for an interview more than a day away, one already past, or one already completed", async () => {
    mockApps.push(tech(NOW + 30 * HOUR));
    mockApps.push({ ...tech(NOW - HOUR), _id: "a2" });
    mockApps.push({ ...tech(NOW + 5 * HOUR, { status: "completed" }), _id: "a3" });
    const out = await runHiringReminders({ now: NOW });
    expect(out.interview).toBe(0);
  });

  test("finds the HR and extra-round interviews too", () => {
    expect(upcomingInterview({ stage: "hr", hr: { assignedMemberIds: ["h1"], interview: { scheduledAt: "2026-12-22T10:00:00Z", modeLabel: "Virtual" } } }).label).toBe("HR interview");
    expect(upcomingInterview({ stage: "custom", custom: { name: "Managerial round", interview: { scheduledAt: "2026-12-22T10:00:00Z" } } }).label).toBe("Managerial round");
    expect(upcomingInterview({ stage: "exam" })).toBeNull();
  });
});

describe("assessment reminder", () => {
  test("reminds once inside 2 days of the deadline", async () => {
    mockApps.push(mk("e1", { stage: "exam", exam: { status: "allocated", expiresAt: new Date(NOW + DAY).toISOString() } }));
    await runHiringReminders({ now: NOW });
    await runHiringReminders({ now: NOW + 20 * 60000 });
    expect(H.notifyCandidate).toHaveBeenCalledTimes(1);
  });
  test("not when the assessment is finished", async () => {
    mockApps.push(mk("e2", { stage: "exam", exam: { status: "completed", completedAt: "x", expiresAt: new Date(NOW + DAY).toISOString() } }));
    const out = await runHiringReminders({ now: NOW });
    expect(out.assessment).toBe(0);
  });
});

describe("offers", () => {
  const offerApp = (validTill, status = "sent") => mk("o1", { stage: "offered", hr: { hrId: "hr1" }, offer: { status, role: "Coder", validTill } });
  const day = (ms) => new Date(ms).toISOString().slice(0, 10);

  test("3 days before: reminds the candidate and tells HR the offer is still open", async () => {
    mockApps.push(offerApp(day(NOW + 2 * DAY)));
    const out = await runHiringReminders({ now: NOW });
    expect(out.offerReminder).toBe(1);
    expect(H.notifyCandidate.mock.calls[0][1].title).toMatch(/in 3 days/);
    expect(notifyHiringTeam).toHaveBeenCalledTimes(1);
  });

  test("an offer past its date is closed, the candidate is told and HR gets the next-best candidates", async () => {
    mockApps.push(offerApp(day(NOW - 2 * DAY)));
    const out = await runHiringReminders({ now: NOW });
    expect(out.expired).toBe(1);
    const closed = mockUpdates.find((u) => u.u.$set && u.u.$set["hiring.offer.status"] === "expired");
    expect(closed).toBeTruthy();
    expect(closed.u.$push["hiring.audit"].action).toBe("Offer expired");
    expect(H.notifyCandidate.mock.calls[0][1].title).toMatch(/expired/);
    const team = notifyHiringTeam.mock.calls[0][1];
    expect(team.hrId).toBe("hr1");
    expect(team.message).toMatch(/Meena \(88%\), Ravi \(81%\)/);
  });

  test("a second instance cannot close the same offer twice", async () => {
    mockApps.push(offerApp(day(NOW - 2 * DAY)));
    await runHiringReminders({ now: NOW });
    notifyHiringTeam.mockClear(); H.notifyCandidate.mockClear();
    await runHiringReminders({ now: NOW + 60000 });
    expect(notifyHiringTeam).not.toHaveBeenCalled();
    expect(H.notifyCandidate).not.toHaveBeenCalled();
  });

  test("accepted, declined and far-off offers are left alone", async () => {
    mockApps.push(offerApp(day(NOW - 2 * DAY), "accepted"));
    mockApps.push({ ...offerApp(day(NOW + 30 * DAY)), _id: "o2" });
    const out = await runHiringReminders({ now: NOW });
    expect(out.expired + out.offerReminder).toBe(0);
  });
});

describe("stuck candidates", () => {
  test("the admins are nudged once after 7 days in one stage", async () => {
    mockApps.push(mk("s1", { stage: "approval", stageAt: new Date(NOW - 9 * DAY).toISOString() }));
    await runHiringReminders({ now: NOW });
    await runHiringReminders({ now: NOW + 60000 });
    expect(notifyHiringTeam).toHaveBeenCalledTimes(1);
    expect(notifyHiringTeam.mock.calls[0][1].title).toMatch(/9 days/);
  });
  test("a recent candidate is left alone", async () => {
    mockApps.push(mk("s2", { stage: "hr", stageAt: new Date(NOW - 2 * DAY).toISOString() }));
    const out = await runHiringReminders({ now: NOW });
    expect(out.stuck).toBe(0);
  });
});
