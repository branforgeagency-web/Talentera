jest.mock("../models/Application");
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
const Application = require("../models/Application");
const { releasePendingInterviews } = require("../utils/panelRelease");

const mk = (stage, ids, feedback = []) => ({
  hiring: { stage, audit: [], panelFeedback: feedback, [stage]: { assignedMemberId: ids[0], assignedMemberName: ids[0] && "n" + ids[0], assignedMemberIds: ids, assignedMemberNames: ids.map((i) => "n" + i) } },
  markModified: jest.fn(), save: jest.fn().mockResolvedValue(),
});
const member = { _id: "m1", name: "Dharsh" };

test("pending interviews are taken off a switched-off member", async () => {
  const a = mk("technical", ["m1"]);
  Application.find = jest.fn().mockResolvedValue([a]);
  expect(await releasePendingInterviews("c1", member)).toBe(1);
  expect(a.hiring.technical.assignedMemberIds).toEqual([]);
  expect(a.hiring.technical.assignedMemberId).toBe("");
  expect(a.hiring.audit.length).toBe(1);
  expect(a.save).toHaveBeenCalled();
});

test("a co-interviewer stays on the interview", async () => {
  const a = mk("hr", ["m1", "m2"]);
  Application.find = jest.fn().mockResolvedValue([a]);
  await releasePendingInterviews("c1", member);
  expect(a.hiring.hr.assignedMemberIds).toEqual(["m2"]);
  expect(a.hiring.hr.assignedMemberId).toBe("m2");
});

test("interviews already scored by the member are left alone", async () => {
  const a = mk("technical", ["m1"], [{ memberId: "m1", round: "technical" }]);
  Application.find = jest.fn().mockResolvedValue([a]);
  expect(await releasePendingInterviews("c1", member)).toBe(0);
  expect(a.hiring.technical.assignedMemberIds).toEqual(["m1"]);
  expect(a.save).not.toHaveBeenCalled();
});

test("other members' interviews are untouched", async () => {
  const a = mk("technical", ["m9"]);
  Application.find = jest.fn().mockResolvedValue([a]);
  expect(await releasePendingInterviews("c1", member)).toBe(0);
});
