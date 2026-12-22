import { describe, test, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ProcessCard } from "../src/components/HiringProgress.jsx";
import DemoOnly from "../src/components/DemoOnly.jsx";

const v = { applicationId: "a", company: "Carecode", role: "ED Medical Coder", stage: "hr", stageLabel: "HR interview", updatedAt: "2026-12-22T06:00:00Z", results: [{ round: "Assessment", result: "Passed", score: "80%" }], offer: null,
  steps: [{ key: "applied", label: "Applied", state: "done" }, { key: "hr", label: "HR interview", state: "current" }, { key: "offered", label: "Offer", state: "upcoming" }],
  interview: { round: "HR interview", at: "2026-12-24T05:30:00Z", type: "Direct Walk-in", place: "5 Mount Road", done: false } };

describe("hiring stage card", () => {
  test("shows the company, role, stage, interview and results", () => {
    const html = renderToStaticMarkup(<ProcessCard v={v} />);
    for (const t of ["Carecode", "ED Medical Coder", "HR interview", "Direct Walk-in", "5 Mount Road", "Assessment: Passed (80%)", 'aria-current="step"']) expect(html).toContain(t);
  });
  test("a stage without an interview or results still renders", () => {
    expect(renderToStaticMarkup(<ProcessCard v={{ ...v, interview: null, results: [], role: "" }} />)).toContain("Role not named");
  });
  test("demo buttons stay hidden until the server says they are allowed", () => {
    expect(renderToStaticMarkup(<DemoOnly><button>demo</button></DemoOnly>)).toBe("");
  });
});
