jest.mock("../models/Application", () => ({ find: jest.fn() }));
const Application = require("../models/Application");
const { findClash } = require("../utils/interviewClash");

const T = new Date("2026-12-22T10:00:00.000Z").getTime();
const iso = (ms) => new Date(ms).toISOString();
const booked = (id, stage, ms, ids) => ({ _id: id, hiring: { stage, [stage]: { scheduledAt: iso(ms), assignedMemberIds: ids } } });
const rows = (list) => Application.find.mockReturnValue({ select: async () => list });

test("finds an interviewer who has another interview within 45 minutes", async () => {
  rows([booked("a", "technical", T + 30 * 60000, ["m1", "m2"])]);
  expect(await findClash({ companyId: "c", memberIds: ["m2"], atMs: T, excludeAppId: "x" })).toMatchObject({ memberId: "m2" });
});

test("no clash when the other interview is 45+ minutes away, or has other interviewers, or is this candidate", async () => {
  rows([booked("a", "technical", T + 45 * 60000, ["m1"]), booked("b", "hr", T, ["m9"]), booked("x", "technical", T, ["m1"])]);
  expect(await findClash({ companyId: "c", memberIds: ["m1"], atMs: T, excludeAppId: "x" })).toBeNull();
});

test("reads the HR and extra-round interview times too", async () => {
  rows([{ _id: "h", hiring: { stage: "hr", hr: { interview: { scheduledAt: iso(T) }, assignedMemberIds: ["m1"] } } }, { _id: "c", hiring: { stage: "custom", custom: { interview: { scheduledAt: iso(T + 3600000) }, assignedMemberIds: ["m5"] } } }]);
  expect(await findClash({ companyId: "c", memberIds: ["m1"], atMs: T })).toMatchObject({ memberId: "m1" });
  expect(await findClash({ companyId: "c", memberIds: ["m5"], atMs: T + 3600000 + 10 * 60000 })).toMatchObject({ memberId: "m5" });
});

test("never blocks when the lookup fails", async () => {
  Application.find.mockImplementation(() => { throw new Error("db down"); });
  expect(await findClash({ companyId: "c", memberIds: ["m1"], atMs: T })).toBeNull();
});
