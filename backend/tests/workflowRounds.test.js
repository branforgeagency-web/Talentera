jest.mock("../models/Notification", () => ({}));
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn(), wrapEmailTemplate: jest.fn() }));
const H = require("../utils/hiringFlow");
const wf = (o) => ({ workflow: { exam: true, technical: true, hr: true, ...o } });

test("default order is exam -> technical -> hr -> approval", () => {
  expect(H.nextRound(wf({}), null)).toBe("exam");
  expect(H.nextRound(wf({}), "exam")).toBe("technical");
  expect(H.nextRound(wf({}), "technical")).toBe("hr");
  expect(H.nextRound(wf({}), "hr")).toBe("approval");
});
test("switched-off rounds are skipped", () => {
  expect(H.nextRound(wf({ exam: false }), null)).toBe("technical");
  expect(H.nextRound(wf({ technical: false }), "exam")).toBe("hr");
  expect(H.nextRound(wf({ hr: false }), "technical")).toBe("approval");
  expect(H.nextRound(wf({ technical: false, hr: false }), "exam")).toBe("approval");
});
test("a company with no saved workflow runs every round", () => {
  expect(H.nextRound({}, "exam")).toBe("technical");
  expect(H.nextRound(null, "technical")).toBe("hr");
});

describe("round order (technical first or HR first)", () => {
  const H2 = require("../utils/hiringFlow");
  test("default order is exam, technical, HR, approval", () => {
    expect(H2.nextRound({}, null)).toBe("exam");
    expect(H2.nextRound({}, "exam")).toBe("technical");
    expect(H2.nextRound({}, "technical")).toBe("hr");
    expect(H2.nextRound({}, "hr")).toBe("approval");
  });
  test("hr_first swaps the two interview rounds", () => {
    const s = { roundOrder: "hr_first" };
    expect(H2.nextRound(s, "exam")).toBe("hr");
    expect(H2.nextRound(s, "hr")).toBe("technical");
    expect(H2.nextRound(s, "technical")).toBe("approval");
  });
  test("a switched-off round is skipped in either order", () => {
    const s = { roundOrder: "hr_first", workflow: { exam: true, technical: false, hr: true } };
    expect(H2.nextRound(s, "hr")).toBe("approval");
    expect(H2.nextRound({ workflow: { exam: false, technical: true, hr: true } }, null)).toBe("technical");
  });
});

describe("per-job interview setup", () => {
  const HJ = require("../utils/hiringFlow");
  const setup = { roundOrder: "technical_first", workflow: { exam: true, technical: true, hr: true }, technicalCutoffPct: 60, hrCutoffPct: 60, jobConfigs: { J1: { roundOrder: "hr_first", workflow: { exam: false }, technicalCutoffPct: 75 } } };
  test("a job with no override follows the company setup", () => {
    expect(HJ.forJob(setup, "J2")).toMatchObject({ roundOrder: "technical_first", technicalCutoffPct: 60 });
    expect(HJ.nextRound(HJ.forJob(setup, "J2"), "exam")).toBe("technical");
  });
  test("a job override changes only what it sets", () => {
    const j = HJ.forJob(setup, "J1");
    expect(j).toMatchObject({ roundOrder: "hr_first", technicalCutoffPct: 75, hrCutoffPct: 60 });
    expect(j.workflow).toEqual({ exam: false, technical: true, hr: true });
    expect(HJ.nextRound(j, null)).toBe("hr");
    expect(HJ.nextRound(j, "hr")).toBe("technical");
  });
  test("a missing setup does not throw", () => {
    expect(HJ.nextRound(HJ.forJob(null, "J1"), "exam")).toBe("technical");
  });
});
