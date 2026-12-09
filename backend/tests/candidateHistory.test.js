const { buildCandidateHistory, offerStatusOf } = require("../utils/candidateHistory");

test("offer status in the admin's words", () => {
  expect(offerStatusOf({ stage: "approval" })).toBe("Awaiting admin approval");
  expect(offerStatusOf({ stage: "approval", approval: { selected: true } })).toBe("Approved - offer pending release");
  expect(offerStatusOf({ stage: "offered", offer: { status: "sent" } })).toBe("Offer sent");
  expect(offerStatusOf({ stage: "offered", offer: { status: "accepted" } })).toBe("Offer accepted");
  expect(offerStatusOf({ stage: "offered", offer: { status: "declined" } })).toBe("Offer declined");
  expect(offerStatusOf({ stage: "hold", approval: { decision: "hold" } })).toBe("Offer on hold");
  expect(offerStatusOf({ stage: "rejected", rejection: { round: "approval" } })).toBe("Offer rejected");
  expect(offerStatusOf({ stage: "technical" })).toBe("Not at offer stage");
});

test("history lists every round with interviewer, marks, result and remarks", () => {
  const app = { _id: "a1", jobId: "j1", hiring: {
    stage: "approval", audit: [{ at: "t1", by: "A", action: "x", detail: "" }],
    exam: { score: 80, cutoffPct: 65, completedAt: "2026-12-01" },
    technical: { assignedMemberNames: ["Dharsh"], scheduledAt: "2026-12-03T10:00:00Z", avgScore: 72, decision: "pass", decisionReason: "Strong coding", completedAt: "2026-12-03", scores: [{ member: "Dharsh", pct: 72, notes: "ok", at: "t" }] },
    hr: { assignedMemberNames: ["Ravi"], status: "completed", decision: "hire", decisionReason: "Good fit", assessment: { total: 40, outOf: 50, pct: 80 }, offerProposal: { designation: "Coder" } },
    panelFeedback: [{ memberName: "Dharsh", round: "technical", recommendation: "advance", reason: "Solid", pct: 72, belowPassMark: false }],
  } };
  const out = buildCandidateHistory(app, { _id: "64b000000000000000000c01", email: "a@b.in", stage1: { fullName: "Asha", city: "Hyd" }, stage2: { specialty: "Surgery" } }, "Medical Coder");
  expect(out.candidate.code).toMatch(/^TLN-/);
  expect(out.rounds.map((r) => r.round)).toEqual(["Assessment", "Technical interview", "HR interview"]);
  expect(out.rounds[0].result).toBe("Passed");
  expect(out.rounds[1]).toMatchObject({ interviewers: ["Dharsh"], marks: "72%", result: "Selected", remarks: "Strong coding" });
  expect(out.rounds[2]).toMatchObject({ interviewers: ["Ravi"], marks: "40/50 (80%)", result: "Selected" });
  expect(out.proposal.designation).toBe("Coder");
  expect(out.offerStatus).toBe("Awaiting admin approval");
  expect(out.feedback).toHaveLength(1);
  expect(out.jobTitle).toBe("Medical Coder");
});
