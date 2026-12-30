/** What the HR Manager has to do now, worked out from the hiring dashboard data. Each task says where to do it. */
const DAY = 86400000;
const ROUND = { technical: "Technical round", hr: "HR round" };
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

export function hrWork(d, now = Date.now()) {
  const list = d?.candidates || [];
  const active = list.filter((c) => c.activeRound);
  const hasPeople = (c) => !c.needsInterviewer;
  const at = (c) => (c.slot?.at ? new Date(c.slot.at).getTime() : NaN);
  const late = (c) => c.slot?.booked && at(c) < now - 60 * 60000 && (c.pendingMembers || []).length > 0;
  const n = (x) => Number(x) || 0;
  const tasks = [
    { key: "applicants", count: n(d?.newApplicants), label: "New applicants to review", help: "Shortlist or reject them", to: ["hiring", "applicants"], button: "Review" },
    { key: "allocate", count: active.filter((c) => c.needsInterviewer).length, label: "Candidates without an interviewer", help: "Allocate them to a panel member", to: ["panel", "allocation"], button: "Allocate" },
    { key: "schedule", count: active.filter((c) => c.slot && !c.slot.booked && hasPeople(c) && (c.pendingMembers || []).length > 0).length, label: "Interviews without a date", help: "The panel member has not set the time yet", to: ["panel", "scheduling"], button: "Remind" },
    { key: "late", count: active.filter(late).length, label: "Interviews with no feedback yet", help: "The interview time has passed", to: ["panel", "scheduling"], button: "Follow up" },
    { key: "approve", count: n(d?.totals?.awaitingFinalApproval), label: "Final approvals waiting", help: "Approve, hold or reject", to: ["hiring", "approval"], button: "Decide" },
    { key: "offers", count: n(d?.totals?.awaitingOfferLetters), label: "Offer letters to release", help: "Approved, but not sent yet", to: ["hiring", "approval"], button: "Release" },
  ];
  const today = startOfDay(now);
  const interviews = list.flatMap((c) => (c.schedule || []).map((s) => ({ id: c.id, name: c.name, jobTitle: c.jobTitle, round: s.roundName || ROUND[s.round] || "Interview", at: s.at, interviewers: s.interviewers || [] })))
    .filter((x) => { const t = new Date(x.at).getTime(); return t >= today && t < today + 7 * DAY; })
    .sort((a, b) => new Date(a.at) - new Date(b.at));
  const st = d?.stages || {};
  const funnel = [["New applicants", n(d?.newApplicants)], ["Assessment", n(st.exam)], ["Technical", n(st.technical)], ["Extra rounds", n(st.custom)], ["HR round", n(st.hr)], ["Final approval", n(st.approval)], ["Offered", n(st.offered)]]
    .filter(([label, count]) => label !== "Extra rounds" || count > 0);
  return { tasks, todo: tasks.filter((t) => t.count > 0), today: interviews.filter((x) => new Date(x.at).getTime() < today + DAY), week: interviews.filter((x) => new Date(x.at).getTime() >= today + DAY), funnel };
}
