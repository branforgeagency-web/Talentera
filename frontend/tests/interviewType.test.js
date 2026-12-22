import { describe, expect, test } from "vitest";
import { fmtMinutes, scheduleProblem, typeOfInterview } from "../src/utils/interviewType";

const now = Date.parse("2026-12-22T10:00:00");
describe("interview type form", () => {
  test("walk-in needs an address, virtual needs a link, both need a date and time", () => {
    expect(scheduleProblem({ type: "" }, "", now)).toMatch(/Choose Direct/);
    expect(scheduleProblem({ type: "offline", when: "2026-12-23T10:00" }, "", now)).toMatch(/address/);
    expect(scheduleProblem({ type: "virtual", link: "zoom", when: "2026-12-23T10:00" }, "", now)).toMatch(/Zoom/);
    expect(scheduleProblem({ type: "offline", address: "5 Mount Road" }, "", now)).toMatch(/date and time/);
    expect(scheduleProblem({ type: "offline", address: "5 Mount Road", when: "2026-12-23T10:00" }, "", now)).toBe("");
    expect(scheduleProblem({ type: "virtual", link: "https://zoom.us/j/1", when: "2026-12-23T10:00" }, "", now)).toBe("");
  });
  test("a past slot is refused unless it is the one already saved", () => {
    const f = { type: "offline", address: "5 Mount Road", when: "2026-12-22T09:00" };
    expect(scheduleProblem(f, "", now)).toMatch(/future/);
    expect(scheduleProblem(f, "2026-12-22T09:00", now)).toBe("");
  });
  test("reads the type of every round", () => {
    expect(["offline", "virtual", "online", "telephonic", ""].map((mode) => typeOfInterview({ mode }))).toEqual(["offline", "virtual", "virtual", "", ""]);
  });
  test("formats durations", () => {
    expect([null, 40, 60, 75].map(fmtMinutes)).toEqual(["—", "40m", "1h", "1h 15m"]);
  });
});
