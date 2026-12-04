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
