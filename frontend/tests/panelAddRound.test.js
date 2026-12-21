import { describe, it, expect } from "vitest";
import { blankExtraRound, extraRoundProblem, extraRoundPayload } from "../src/components/hiring/PanelAddRound.jsx";

const filled = (over = {}) => ({ ...blankExtraRound(), on: true, name: "Case study", reason: "Needs a manager view", ...over });

describe("panel member's extra round form", () => {
  it("starts switched off, assigned to the member themselves", () => {
    const x = blankExtraRound();
    expect(x.on).toBe(false);
    expect(x.interviewerIds).toEqual(["self"]);
    expect(extraRoundProblem(x)).toBe("");
  });
  it("needs a name, a sensible duration and pass mark, and an interviewer", () => {
    expect(extraRoundProblem(filled({ name: " " }))).toMatch(/name/i);
    expect(extraRoundProblem(filled({ reason: " " }))).toMatch(/why/i);
    expect(extraRoundProblem(filled({ durationMin: 5 }))).toMatch(/duration/i);
    expect(extraRoundProblem(filled({ cutoffPct: 0 }))).toMatch(/pass mark/i);
    expect(extraRoundProblem(filled({ interviewerIds: [] }))).toMatch(/who will conduct/i);
    expect(extraRoundProblem(filled({ scheduledAt: "2000-01-01T10:00" }))).toMatch(/future/i);
    expect(extraRoundProblem(filled())).toBe("");
  });
  it("sends the schedule details only when a date is chosen", () => {
    const none = extraRoundPayload(filled({ name: " Case study ", meetingLink: "https://x.y" }));
    expect(none).toMatchObject({ name: "Case study", reason: "Needs a manager view", mode: "online", durationMin: 30, cutoffPct: 60, interviewerIds: ["self"] });
    expect(none.scheduledAt).toBeUndefined();
    const when = new Date(Date.now() + 86400000).toISOString().slice(0, 16);
    const some = extraRoundPayload(filled({ scheduledAt: when, meetingLink: " https://meet.example/x " }));
    expect(some.scheduledAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(some.meetingLink).toBe("https://meet.example/x");
  });
});
