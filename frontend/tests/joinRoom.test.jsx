import { test, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import JoinRoom, { isDueNow } from "../src/components/hiring/JoinRoom.jsx";

const H = 3600e3, at = (ms) => new Date(Date.now() + ms).toISOString();
const show = (p) => renderToStaticMarkup(<JoinRoom {...p} />);
const video = { link: "https://x.com/a", mode: "virtual", scheduledAt: at(H) };

test("video: the room opens for the interviewer once the candidate has joined", () => {
  const waiting = show(video);
  expect(waiting).toContain("Waiting for the candidate");
  expect(waiting).not.toMatch(/Join interview room|Join anyway|Start interview/);
  const ready = show({ ...video, candidateJoinedAt: at(0) });
  expect(ready).toContain("Candidate joined");
  expect(ready).toContain("Join interview room");
  expect(ready).not.toContain("Start interview");
});
test("video: after the slot the interviewer is never locked out", () => {
  expect(show({ ...video, scheduledAt: at(-60000) })).toContain("Join anyway");
});
test("running and finished interviews", () => {
  const running = show({ ...video, time: { startedAt: at(-H) } });
  expect(running).toContain("End interview");
  expect(running).toContain("Join interview room");
  const done = show({ ...video, time: { startedAt: at(-H), endedAt: at(0), minutes: 60 } });
  expect(done).toContain("Duration 1h");
  expect(done).not.toContain("End interview");
});
test("phone and in-person interviews have no room, so they are started by hand; nothing shows before scheduling", () => {
  expect(show({ mode: "offline", scheduledAt: at(H) })).toContain("Start interview");
  expect(show({ mode: "virtual", scheduledAt: at(H) })).toContain("Add the meeting link");
  expect(show({})).toBe("");
});
test("checking for the candidate only happens around the slot", () => {
  expect([isDueNow(at(20 * 60000)), isDueNow(at(-H)), isDueNow(at(2 * H)), isDueNow(at(-4 * H)), isDueNow(null)]).toEqual([true, true, false, false, false]);
});
