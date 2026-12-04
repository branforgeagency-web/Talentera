jest.mock("../models/Notification", () => ({}));
jest.mock("../models/ChapterEvent", () => ({}));
jest.mock("../models/ChapterEventRegistration", () => ({}));
jest.mock("../models/Candidate", () => ({}));
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn(), wrapEmailTemplate: jest.fn() }));
jest.mock("../utils/appUrl", () => ({ appUrl: () => "https://x.test" }));
const { joinWindowOpen } = require("../utils/chapterNotify");

const ev = { startsAt: new Date("2026-12-10T10:00:00Z"), endsAt: new Date("2026-12-10T11:00:00Z") };
const at = (hm) => new Date(`2026-12-10T${hm}:00Z`).getTime();

test("join link is active from 30 minutes before the start until the end", () => {
  expect(joinWindowOpen(ev, at("09:29"))).toBe(false);
  expect(joinWindowOpen(ev, at("09:30"))).toBe(true);
  expect(joinWindowOpen(ev, at("10:30"))).toBe(true);
  expect(joinWindowOpen(ev, at("11:01"))).toBe(false);
});
test("without an end time the window lasts 2 hours after the start", () => {
  expect(joinWindowOpen({ startsAt: ev.startsAt }, at("11:59"))).toBe(true);
  expect(joinWindowOpen({ startsAt: ev.startsAt }, at("12:01"))).toBe(false);
});
