import React from "react";
import { HrDashboardView } from "../hiring/HrDashboard.jsx";

const STEPS = [
  ["Main admin", "Approves the company profile and adds the HR Manager in Setup."],
  ["HR Manager", "Posts a job for a Medical Coder in Hyderabad. It goes live at once."],
  ["Candidates", "Asha applies. She can see the hiring status of her application at every step."],
  ["HR Manager", "Shortlists Asha, adds Ravi as a panel member and allocates Asha to him."],
  ["Panel member", "Ravi opens the interview: Asha's details on the left, questions and notes on the right. He scores 82% and recommends her."],
  ["Training Manager", "Sees Ravi's scores and notes under Interview Records."],
  ["HR executive", "Runs the HR round with the standard HR questions and adds one of their own."],
  ["HR Manager", "Approves Asha and releases the offer letter. Asha accepts it online."],
  ["Main admin", "Follows all of this on the dashboard, without having to do anything."],
];

/** Example data for the sample dashboard. Nobody here is real. */
export function sampleData(now = Date.now()) {
  const at = (h) => { const d = new Date(now); d.setHours(h, 0, 0, 0); return d.toISOString(); };
  const later = new Date(new Date(now).setHours(11, 0, 0, 0) + 86400000).toISOString();
  return {
    data: {
      newApplicants: 8, totals: { awaitingFinalApproval: 1, awaitingOfferLetters: 0, onHold: 1, rejected: 3 }, stages: { exam: 4, technical: 3, hr: 2, approval: 1, offered: 2 },
      members: [{ id: "1", name: "Ravi (sample)", expertise: "IPDRG, audit", allocated: 3, limit: 10, pendingFeedback: 1 }, { id: "2", name: "Meena (sample)", expertise: "AR calling", allocated: 0, limit: 8, pendingFeedback: 0 }],
      candidates: [
        { id: "a", name: "Asha (sample)", jobTitle: "Medical Coder", activeRound: "technical", pendingMembers: ["Ravi"], slot: { booked: true, at: at(23) }, schedule: [{ round: "technical", at: at(23), interviewers: ["Ravi"] }] },
        { id: "b", name: "Kiran (sample)", jobTitle: "AR Caller", activeRound: "technical", needsInterviewer: true, pendingMembers: [], slot: { booked: false }, schedule: [] },
        { id: "c", name: "Divya (sample)", jobTitle: "Medical Coder", activeRound: "hr", pendingMembers: ["Meena"], slot: { booked: true, at: later }, schedule: [{ round: "hr", at: later, interviewers: ["Meena"] }] },
      ],
    },
    jobs: [{ jobId: "s1", published: true, applicantsCount: 14, fields: { roletitle: "Medical Coder (sample)", location: ["Hyderabad"], openings: 5 } }, { jobId: "s2", published: true, applicantsCount: 6, fields: { roletitle: "AR Caller (sample)", location: ["Chennai"], openings: 3 } }],
  };
}

/** Shows a new company how the hiring works, with example data only. */
export default function SampleFlow() {
  const s = sampleData();
  return (
    <div style={{ color: "var(--t-ink, #0F1B3D)" }}>
      <p role="note" style={{ background: "var(--t-tint, #EFF6FF)", border: "1px solid var(--t-line2, var(--t-line2, #BFDBFE))", borderRadius: 12, padding: "12px 16px", fontSize: 14, margin: "0 0 18px" }}><strong>This is an example.</strong> The names and numbers are not real, and nothing here changes your account.</p>
      <h2 style={{ fontSize: 18, margin: "0 0 10px" }}>One candidate, from job post to offer</h2>
      <ol style={{ listStyle: "none", margin: "0 0 26px", padding: 0, background: "#fff", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 14 }}>
        {STEPS.map(([who, what], i) => (
          <li key={i} style={{ display: "flex", gap: "4px 16px", flexWrap: "wrap", padding: "12px 18px", borderTop: i ? "1px solid #F1F5F9" : "none", fontSize: 14 }}>
            <strong style={{ flex: "0 0 170px" }}>{i + 1}. {who}</strong><span style={{ flex: "1 1 260px", color: "#334155" }}>{what}</span>
          </li>
        ))}
      </ol>
      <h2 style={{ fontSize: 18, margin: "0 0 10px" }}>What your HR Manager sees</h2>
      <fieldset disabled style={{ border: "2px dashed #CBD5E1", borderRadius: 16, padding: 16, margin: 0, minWidth: 0 }}>
        <legend style={{ fontSize: 13, fontWeight: 800, color: "var(--t-acct, #1D4ED8)", padding: "0 8px" }}>Example</legend>
        <HrDashboardView data={s.data} jobs={s.jobs} goto={() => {}} />
      </fieldset>
    </div>
  );
}
