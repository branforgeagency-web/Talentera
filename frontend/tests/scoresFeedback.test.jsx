import { test, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ScoresFeedback } from "../src/components/hiring/ScoresFeedback.jsx";
import { interviewSummary } from "../src/utils/interviewSummary.js";

const app = {
  exam: { title: "CPC basics", score: 80, cutoffPct: 65, correct: 4, total: 5, completedAt: "2026-12-10", topicBreakdown: [{ topic: "ICD-10", correct: 2, total: 2 }], proctorFlags: [{ type: "face_missing" }, { type: "face_missing" }] },
  technical: { avgScore: 85, decision: "pass", decisionReason: "Strong coder", completedAt: "2026-12-12", scores: [{ member: "Arun", pct: 90, criteria: {} }, { member: "Admin", pct: 80, criteria: { "Coding accuracy": 8 }, notes: "fallback" }] },
  panelFeedback: [
    { round: "technical", memberName: "Arun", pct: 90, mode: "checklist", scores: { "1) Knows ICD-10?": 10, "2) Knows CPT?": 0 }, recommendation: "advance", recommendFinal: true, reason: "Strong coder", notes: "Quick answers" },
    { round: "custom", roundId: "r1", memberName: "Bala", pct: 70, mode: "qa", qa: [{ q: "Modifier 25?", score: 7, note: "Mostly right" }], recommendation: "hold", reason: "Needs practice" },
  ],
  customRounds: [{ roundId: "r1", name: "Client round", decision: "pass", score: 70 }],
  hr: { hrName: "Meena", decision: "hire", decisionReason: "Good fit", completedAt: "2026-12-14", flags: ["Long notice period (90 days)"], assessment: { pct: 72, passMark: 60, categories: { salary: { score: 8, currentCtc: 3, expectedCtc: 4, offeredCtc: 3.8 }, notice: { score: 6, noticeDays: 0 } }, manuals: [{ question: "Night shift?", score: 7, remarks: "Yes" }] } },
};

test("every round is listed once with its interviewers", () => {
  const r = interviewSummary(app);
  expect(r.map((x) => x.title)).toEqual(["Assessment", "Technical round", "Client round", "HR round"]);
  expect(r[1].interviewers.map((p) => p.name)).toEqual(["Arun", "Admin"]); // Arun is not repeated from technical.scores
  expect(r[1].interviewers[0].marks.map((m) => m.value)).toEqual(["Yes", "No"]);
  expect(r[3].marks[0].note).toBe("current 3 LPA, expected 4 LPA, offered 3.8 LPA");
  expect(r[3].marks[1].note).toBe("Immediate");
});
test("the admin sees marks, reasons, warnings and recommendations", () => {
  const html = renderToStaticMarkup(<ScoresFeedback app={app} />);
  for (const t of ["80%", "pass mark 65%", "2 exam warnings", "Face not visible (2)", "Recommends final selection", "Quick answers", "Modifier 25?", "Mostly right", "Suggests hold", "Good fit", "Night shift?", "Long notice period"]) expect(html).toContain(t);
  expect(html.match(/Strong coder/g)).toHaveLength(1); // the same reason is not shown twice
});
test("a candidate with nothing recorded does not break the page", () => {
  expect(renderToStaticMarkup(<ScoresFeedback app={{}} />)).toContain("No scores or feedback");
});
