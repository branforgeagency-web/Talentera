import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { hrWork } from "../src/utils/hrWork.js";
import { startingQuestions } from "../src/utils/interviewDraft.js";
import { HrDashboardView } from "../src/components/hiring/HrDashboard.jsx";
import { coversSpecialty, interviewersFor, specialtyWork } from "../src/utils/specialtyWork.js";
import { sectionsFor } from "../src/pages/CompanyMain.jsx";
import SampleFlow from "../src/components/company/SampleFlow.jsx";

const now = new Date(2026, 11, 28, 12, 0).getTime();
const h = (n) => new Date(now + n * 3600000).toISOString();
const data = {
  newApplicants: 3, totals: { awaitingFinalApproval: 1, awaitingOfferLetters: 0 }, stages: { technical: 3 }, members: [{ id: "m", name: "Tej", allocated: 2, limit: 5, pendingFeedback: 1 }],
  candidates: [
    { id: "1", name: "Asha", activeRound: "technical", needsInterviewer: true, pendingMembers: [], slot: { booked: false } },
    { id: "2", name: "Ravi", activeRound: "technical", needsInterviewer: false, pendingMembers: ["Tej"], slot: { booked: false } },
    { id: "3", name: "Velisala", activeRound: "technical", needsInterviewer: false, pendingMembers: ["Tej"], slot: { booked: true, at: h(-3) }, schedule: [{ round: "technical", at: h(-3), interviewers: ["Tej"] }, { round: "hr", at: h(30), interviewers: [] }] },
  ],
};

describe("HR Manager dashboard", () => {
  it("lists only the work that is waiting, each with where to do it", () => {
    const w = hrWork(data, now);
    expect(w.todo.map((t) => [t.key, t.count])).toEqual([["applicants", 3], ["allocate", 1], ["schedule", 1], ["late", 1], ["approve", 1]]);
    expect(w.tasks.find((t) => t.key === "allocate").to).toEqual(["panel", "allocation"]);
    expect(w.today.map((x) => x.name)).toEqual(["Velisala"]);
    expect(w.week).toHaveLength(1);
  });
  it("shows a useful page when there is nothing yet", () => {
    const html = renderToStaticMarkup(<HrDashboardView data={{ candidates: [], members: [], stages: {}, totals: {} }} jobs={[]} goto={() => {}} now={now} />);
    expect(html).toContain("Post a job to start getting applicants");
  });
  it("shows open jobs with their applicants, not closed ones", () => {
    const html = renderToStaticMarkup(<HrDashboardView data={data} jobs={[{ jobId: "a", published: true, applicantsCount: 7, fields: { roletitle: "Coder" } }, { jobId: "b", published: false, fields: { roletitle: "Closed role" } }]} goto={() => {}} now={now} />);
    expect(html).toContain("Coder"); expect(html).not.toContain("Closed role");
  });
});
describe("interview questions load by themselves", () => {
  const presets = { "Medical Coding": [{ q: "What is a modifier?", a: "x" }], "Medical Billing": [{ q: "What is a claim?" }] };
  it("uses the company's saved questions first, then the bank for the role", () => {
    expect(startingQuestions(["Own question", ""], presets, "Medical Coding")).toEqual([{ q: "Own question", a: "" }]);
    expect(startingQuestions([], presets, "Medical Billing")[0].q).toBe("What is a claim?");
    expect(startingQuestions([], {}, "x")).toEqual([]);
  });
});

describe("Training Manager dashboard and the sample flow", () => {
  it("groups candidates by specialty and shows nothing that is HR's work", () => {
    const d = { ...data, candidates: [{ id: "1", name: "Asha", specialty: "IPDRG", stage: "offered", recommendations: [{ pct: 80 }, { pct: 90 }] }, { id: "2", name: "Ravi", specialty: "IPDRG", stage: "technical", recommendations: [] }, { id: "3", stage: "hr" }] };
    expect(specialtyWork(d)[0]).toMatchObject({ name: "IPDRG", interviewed: 1, selected: 1, average: 85 });
    const html = renderToStaticMarkup(<HrDashboardView data={d} jobs={[]} goto={() => {}} now={now} mode="training" />);
    expect(html).toContain("IPDRG"); expect(html).toContain("Today&#x27;s interviews");
    ["Your work now", "Post a job", "Add panel member", "Final approval", "Candidates by stage"].forEach((t) => expect(html).not.toContain(t));
  });
  it("routes by specialty: matching interviewer first, full ones last", () => {
    expect(coversSpecialty("Inpatient coding, audit", "Inpatient Coding")).toBe(true);
    expect(coversSpecialty("Outpatient coding", "Inpatient Coding")).toBe(false);
    expect(coversSpecialty("Medical billing", "Medical Coding")).toBe(false);
    const members = [{ id: "a", name: "A", expertise: "Billing", rounds: ["technical"] }, { id: "b", name: "B", expertise: "IPDRG", rounds: [] }, { id: "c", name: "C", expertise: "IPDRG", rounds: [], limit: 1, allocated: 1 }, { id: "d", name: "D", expertise: "IPDRG", rounds: ["hr"] }];
    expect(interviewersFor({ activeRound: "technical" }, members, "IPDRG").map((m) => m.id)).toEqual(["b", "a", "c"]);
  });
  it("puts new applicants and open jobs under their specialty, whatever the letter case", () => {
    const g = specialtyWork({ candidates: [{ id: "1", specialty: "IPDRG", stage: "technical" }], waitingApplicants: [{ id: "2", specialty: "ipdrg " }] }, [{ jobId: "j", published: true, fields: { specialty: "IPDRG" } }, { jobId: "k", published: true, closedAt: "x", fields: { specialty: "ED" } }]);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ waiting: [{ id: "2" }], jobs: [{ jobId: "j" }] });
  });
  it("has specialty hiring screens; Hiring Flow only if the main admin gives that access", () => {
    const keys = (access) => sectionsFor({ role: "training_manager", access }).map(([k]) => k);
    expect(keys(["jobs.view", "applicants.view", "interviews.assign"])).toEqual(["overview", "jobs", "candidates", "panel", "records", "progress", "notifications"]);
    expect(keys(["applicants.view", "applicants.shortlist"])).toContain("hiring");
  });
  it("allocates only with that access, and tells who shortlists", () => {
    const d = { ...data, waitingApplicants: [{ id: "9", specialty: "IPDRG" }], candidates: [{ id: "1", name: "Asha", specialty: "IPDRG", stage: "technical", activeRound: "technical", needsInterviewer: true }], members: [{ id: "b", name: "B", expertise: "IPDRG", rounds: [] }] };
    const show = (access) => renderToStaticMarkup(<HrDashboardView data={d} jobs={[]} goto={() => {}} now={now} mode="training" access={access} />);
    const html = show(["applicants.view", "interviews.assign"]);
    expect(html).toContain("B · knows this specialty"); expect(html).toContain("HR shortlists new applicants");
    expect(show(["applicants.view"])).toContain("Waiting for HR to allocate");
  });
  it("the sample is clearly marked as an example and cannot be clicked", () => {
    const html = renderToStaticMarkup(<SampleFlow />);
    expect(html).toContain("This is an example."); expect(html).toContain("Asha (sample)"); expect(html).toMatch(/<fieldset[^>]*disabled/);
  });
});

describe("HR allocates, the panel member schedules", () => {
  const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
  it("HR's screens send no date or link", () => {
    ["pages/CompanyHiring.jsx", "components/hiring/PanelMembers.jsx", "components/hiring/ExtraRounds.jsx"].forEach((f) => expect(src(f)).not.toMatch(/technical-reschedule|technical\/allocate|custom-schedule|technical-score/));
  });
  it("an interview without a date is a reminder to the panel member, not a booking for HR", () => {
    const t = hrWork(data, now).tasks.find((x) => x.key === "schedule");
    expect(t).toMatchObject({ count: 1, label: "Interviews without a date", button: "Remind" });
  });
});

describe("the first page fits the login", () => {
  const show = (mode) => renderToStaticMarkup(<HrDashboardView data={data} jobs={[]} goto={() => {}} now={now} mode={mode} />);
  it("the main admin sees the numbers and nothing to do", () => {
    const html = show("admin");
    expect(html).toContain("Hiring so far"); expect(html).toContain("See every candidate");
    ["Your work now", "Post a job<", "Allocate"].forEach((t) => expect(html).not.toContain(t));
  });
  it("a recruiter gets the applicants, not allocation or approvals", () => {
    const html = show("recruiter");
    expect(html).toContain("New applicants to review");
    ["Candidates without an interviewer", "Final approvals waiting"].forEach((t) => expect(html).not.toContain(t));
  });
});
