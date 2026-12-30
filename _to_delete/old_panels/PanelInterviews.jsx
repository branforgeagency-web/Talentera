import React, { useCallback, useEffect, useState } from "react";
import UiIcon from "../components/icons/Icon.jsx";
import companyApi from "../api/companyClient";
import { useCompanyAuth } from "../context/CompanyAuthContext.jsx";
import EducationDocsBox from "../components/company/EducationDocsBox.jsx";
import ReferrerBadge from "../components/hiring/ReferrerBadge.jsx";
import RatingSelect from "../components/hiring/RatingSelect.jsx";
import PanelAddRound, { blankExtraRound, extraRoundProblem, extraRoundPayload } from "../components/hiring/PanelAddRound.jsx";
import { ratingGuide } from "../utils/hrRating";
import { dashboardName } from "../utils/dashboardName.js";
import { isOverdue, waLink } from "../utils/panelOverdue";
import JobDescription from "../components/hiring/JobDescription.jsx";
import HrChoice from "../components/hiring/HrChoice.jsx";
import JoinRoom, { isDueNow, useJoinPolling } from "../components/hiring/JoinRoom.jsx";
import { INTERVIEW_TYPES, fmtMinutes, scheduleProblem, typeOfInterview } from "../utils/interviewType";
import { openProtectedFile } from "../components/hiring/openProtectedFile.js";
import { clearDraft, readDraft, startingQuestions, writeDraft } from "../utils/interviewDraft.js";
import "../styles/panelDashboard.css";

const REC = { advance: "Recommend for next round", hold: "Hold", reject: "Reject" };
const STATUS = { selected: "Selected", rejected: "Rejected", hold: "On hold", pending: "Pending" };
const STATUS_COLOR = { selected: "#16a34a", hold: "#d97706", rejected: "#dc2626", pending: "#0284c7" };
const MODE = { virtual: "Virtual", online: "Virtual", offline: "Direct Walk-in", telephonic: "Telephonic", phone: "Telephonic" };
const TABS = [
  ["dashboard", "My Dashboard"], ["candidates", "My Candidates"], ["schedule", "Interview Schedule"], ["assessment", "Assessment"],
  ["technical", "Technical Round"], ["hr", "HR Round"], ["extra", "Extra Rounds"], ["evaluation", "Candidate Evaluation"], ["status", "Candidate Status"],
  ["shortlist", "Final Shortlist"], ["notifications", "Notifications"],
];

const TAB_ICON = { dashboard: "home", candidates: "users", schedule: "calendar", assessment: "clipboard", technical: "flow", hr: "user", extra: "flow", evaluation: "check", status: "chart", shortlist: "shield", notifications: "bell" };
const when = (v) => (v ? new Date(v).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "Not scheduled yet");
const timeOf = (v) => (v ? new Date(v).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "—");
const dayOf = (v) => (v ? new Date(v).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" }) : "Not scheduled yet");
const profileLine = (c) => [c.city, c.experience, c.specialty].filter(Boolean).join(" · ");
const eduLine = (c) => [c.degree, c.college].filter(Boolean).join(" · ");
const roundName = (r, it) => (r === "custom" ? (it && it.roundName) || "Extra round" : r === "hr" ? "HR round" : "Technical round");

const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
/** "Today, 3:00 PM" / "Tomorrow, 11:00 AM" / "Mon, 7 Dec, 3:00 PM" plus "in 2h 10m" when it is soon. */
function relWhen(v) {
  if (!v) return "";
  const d = new Date(v), now = new Date();
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((start(d) - start(now)) / 86400000);
  const day = diffDays === 0 ? "Today" : diffDays === 1 ? "Tomorrow" : diffDays === -1 ? "Yesterday" : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  const mins = Math.round((d.getTime() - now.getTime()) / 60000);
  const soon = mins > 0 && mins < 24 * 60 ? ` · in ${mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`}` : "";
  return `${day}, ${timeOf(v)}${soon}`;
}
/** Counts up from 0 to `to` (instant when the person prefers reduced motion). */
function useCountUp(to, ms = 700) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const target = Number(to) || 0;
    if (typeof window === "undefined" || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) { setV(target); return undefined; }
    let raf; const t0 = performance.now();
    const tick = (t) => { const k = Math.min(1, (t - t0) / ms); setV(Math.round(target * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return v;
}
const ICONS = {
  users: "M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M21 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2",
  done: "M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3",
  star: "m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
  pause: "M10 4H6v16h4zM18 4h-4v16h4z",
  x: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M15 9l-6 6M9 9l6 6",
};
const Icon = ({ n }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[n]} /></svg>;
function StatCard({ icon, label, value, color }) {
  const n = useCountUp(value);
  return (
    <div className="pd-stat" style={{ "--c": color }}>
      <span className="pd-stat-ico"><Icon n={icon} /></span>
      <b>{n}</b><span>{label}</span>
    </div>
  );
}

const initials = (n) => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
function Avatar({ name, small }) {
  const h = [...String(name || "?")].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
  return <span className={`pd-avatar${small ? " sm" : ""}`} style={{ background: `linear-gradient(135deg, hsl(${h} 70% 48%), hsl(${(h + 45) % 360} 72% 34%))` }}>{initials(name)}</span>;
}
const StatusPill = ({ s }) => <span className={`pd-pill ${STATUS[s] ? s : "pending"}`}>{STATUS[s] || STATUS.pending}</span>;
const RoundPill = ({ r, name }) => <span className={`pd-pill ${r === "hr" ? "hr" : "technical"}`}>{r === "hr" ? "HR" : r === "custom" ? name || "Extra round" : "Technical"}</span>;
const Empty = ({ title, children }) => (
  <div className="pd-empty"><svg className="pd-empty-ico" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 13l2.5-7h11L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-5z"/><path d="M4 13h4l1.5 2.5h5L16 13h4"/></svg><b>{title}</b><div className="pd-empty-text">{children}</div></div>
);

// Student documents (10th / Intermediate / Graduation memos): visible to the HR interviewer during the HR round.
function HrDocs({ id }) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    companyApi.get(`/company/hiring/panel/${id}/education-docs`).then((r) => { if (live) setInfo(r.data); }).catch(() => { if (live) setInfo(null); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id]);
  return <EducationDocsBox info={info} loading={loading} />;
}

const SCORE_MODES = [["qa", "Questions with a score"], ["checklist", "10 yes / no questions"], ["sliders", "Score by skill"]];
const keyFor = (i, text) => `${i + 1}) ${String(text || "").trim() || `Question ${i + 1}`}`.slice(0, 100);

function defaultBankFor(it) {
  const hint = `${it?.jobTitle || ""} ${it?.candidate?.specialty || ""}`.toLowerCase();
  if (/ar\b|a\/r|receivable|caller|follow-?up/.test(hint)) return "Accounts Receivable";
  if (/eligib|verif/.test(hint)) return "Eligibility & Verification";
  if (/bill|claim|charge|payment/.test(hint)) return "Medical Billing";
  return "Medical Coding";
}

/** One part of the profile. Open by default, so the interviewer sees everything; it can be folded away. */
function ProfileSection({ title, rows = [], items = [], empty, children }) {
  return (
    <details className="pd-sec" open>
      <summary>{title}</summary>
      {rows.length > 0 && <dl>{rows.map(([k, v], i) => <div key={`${k}-${i}`}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {items.map((x, i) => (
        <div key={i} className="pd-sec-item"><b>{x.title}</b>{x.sub && <div className="pd-muted">{x.sub}</div>}
          {(x.rows || []).length > 0 && <dl>{x.rows.map(([k, v], j) => <div key={`${k}-${j}`}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        </div>
      ))}
      {!rows.length && !items.length && !children && <div className="pd-muted">{empty}</div>}
      {children}
    </details>
  );
}

/** Left side of the interview screen: the complete profile of the candidate or student. */
export function CandidateSide({ it, job, loaded = null }) {
  const c = it.candidate;
  const student = /fresher|student/i.test(c.experience || "");
  const [p, setP] = useState(loaded);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!it.active || loaded) return undefined;
    let live = true;
    companyApi.get(`/company/hiring/panel/${it.id}/profile`).then((r) => { if (live) setP(r.data); }).catch((e) => { if (live) setErr(e.response?.data?.message || "Could not load the full profile."); });
    return () => { live = false; };
  }, [it.id, it.active, loaded]);
  const basic = [["Specialty", c.specialty], ["Experience", c.experience], ["City", c.city], ["Education", c.degree], ["College", c.college], ["Certification", c.certification], ["Email", c.email], ["Mobile", c.mobile], ["Assessment", it.examPct != null ? `${it.examPct}%` : ""]].filter(([, v]) => v);
  return (
    <aside className="pd-aside" aria-label={student ? "Student profile" : "Candidate profile"}>
      <div className="pd-aside-head"><h3>{student ? "Student profile" : "Candidate profile"}</h3>{p?.verified && <span className="pd-pill selected">Verified by Talentera</span>}</div>
      {c.hasResume ? it.active && <button type="button" className="pd-btn sm" style={{ width: "100%" }} onClick={() => openProtectedFile(companyApi, `/company/hiring/panel/${it.id}/resume`)}>Open resume</button> : <div className="pd-muted">No resume uploaded</div>}
      <JobDescription title={it.jobTitle} role={job} />
      <ReferrerBadge referral={it.referral} style={{ marginTop: 5 }} />
      {p ? p.sections.map((x) => <ProfileSection key={x.key} {...x} />) : <ProfileSection title="Details" rows={basic} />}
      {!p && it.active && !err && <div className="pd-muted">Loading the full profile…</div>}
      {err && <div role="alert" className="pd-msg bad">{err}</div>}
      {!it.active && <div className="pd-muted" style={{ marginTop: 10 }}>The full profile is open only while the candidate is in your round.</div>}
      {it.round === "hr" && it.active && <ProfileSection title="Education documents"><HrDocs id={it.id} /></ProfileSection>}
    </aside>
  );
}

/** Right side once the round is over: what this interviewer submitted. */
function PastFeedback({ it }) {
  const list = it.allFeedback || [];
  return (
    <div style={{ minWidth: 0 }}>
      <div className="pd-note" style={{ marginTop: 0 }}>This round is over, so feedback can no longer be changed.</div>
      {list.length === 0 && <div className="pd-muted">You did not submit feedback for this candidate.</div>}
      {list.map((f, i) => (
        <div key={i} className="pd-qa"><b>{f.roundName || (f.round === "hr" ? "HR round" : "Technical round")}{f.pct != null ? ` · ${f.pct}%` : ""}</b><div style={{ marginTop: 4 }}>{REC[f.recommendation]}</div>{f.reason && <div className="pd-muted" style={{ marginTop: 4 }}>{f.reason}</div>}</div>
      ))}
    </div>
  );
}

function InterviewCard({ it, criteria, checklistQs = [], qaBank = [], questionBankPresets = {}, hrCats = [], hrPass = 60, canAddRound = true, officeAddress = "", hrChoices = [], hrMode, job, reload, hrMaxQuestions = 5, workspace = false, onOpen, onBack }) {
  const fb = it.myFeedback;
  const open = workspace; // the interview form is its own screen: candidate on the left, questions and notes on the right
  const [draft] = useState(() => (workspace && !fb ? readDraft(it.id, it.round) : null));
  const [firstQs] = useState(() => ({ checklist: startingQuestions(checklistQs, questionBankPresets, defaultBankFor(it)), qa: startingQuestions(qaBank, questionBankPresets, defaultBankFor(it)) }));
  const [scores, setScores] = useState(() => draft?.scores || Object.fromEntries(criteria.map((c) => [c, fb?.scores?.[c] ?? 5])));
  const fbEntries = Object.entries(fb?.scores || {});
  const [mode, setMode] = useState(draft?.mode || fb?.mode || "qa");
  const [chkQs, setChkQs] = useState(() => draft?.chkQs || Array.from({ length: 10 }, (_, i) => (fb?.mode === "checklist" ? String(fbEntries[i]?.[0] || "").replace(/^\d+\)\s*/, "") : firstQs.checklist[i]?.q || "")));
  const [chkAns, setChkAns] = useState(() => draft?.chkAns || Array.from({ length: 10 }, (_, i) => (fb?.mode === "checklist" && fbEntries[i] ? (Number(fbEntries[i][1]) >= 5 ? 1 : 0) : null)));
  // score null = not asked yet; only the questions that were scored count
  const [qaItems, setQaItems] = useState(() => draft?.qaItems || (fb?.mode === "qa" && fb.qa?.length ? fb.qa.map((x) => ({ q: x.q, a: x.a || "", note: x.note || "", score: x.score ?? 5 })) : firstQs.qa.map((x) => ({ ...x, note: "", score: null }))));
  const presetKeys = Object.keys(questionBankPresets);
  const [bankChoice, setBankChoice] = useState(() => {
    const def = defaultBankFor(it);
    return presetKeys.includes(def) ? def : (presetKeys[0] || "__saved__");
  });
  const [bankBusy, setBankBusy] = useState(false);
  const [bankMsg, setBankMsg] = useState("");
  useEffect(() => {
    if (!fb && checklistQs.some((q) => String(q || "").trim()) && chkQs.every((q) => !String(q || "").trim())) {
      setChkQs(Array.from({ length: 10 }, (_, i) => checklistQs[i] || ""));
    }
  }, [checklistQs]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!fb && qaBank.length > 0 && qaItems.length === 0) {
      setQaItems(qaBank.map((x) => ({ q: x.q, a: x.a || "", note: "", score: null })));
    }
  }, [qaBank]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadBank = (targetMode) => {
    const list = bankChoice === "__saved__"
      ? (targetMode === "checklist" ? checklistQs.map((q) => ({ q, a: "" })) : qaBank)
      : (questionBankPresets[bankChoice] || []);
    if (!list.length) { setBankMsg("No questions in that bank yet."); return; }
    if (targetMode === "checklist") {
      setChkQs(Array.from({ length: 10 }, (_, i) => (list[i] && list[i].q) || ""));
    } else {
      setQaItems(list.map((x) => ({ q: x.q, a: x.a || "", note: "", score: null })));
    }
    setBankMsg(`Loaded ${Math.min(targetMode === "checklist" ? 10 : list.length, list.length)} questions from ${bankChoice === "__saved__" ? "Company Question Bank" : bankChoice}.`);
  };
  const saveBank = async (targetMode) => {
    setBankBusy(true); setBankMsg("");
    try {
      const body = targetMode === "checklist"
        ? { checklistQuestions: chkQs.map((q) => String(q || "").trim()) }
        : { qaQuestions: qaItems.map((x) => ({ q: x.q, a: x.a || "" })) };
      await companyApi.put("/company/hiring/panel/question-bank", body);
      setBankMsg("Saved to Company Question Bank — future candidates will auto-load these questions.");
      reload();
    } catch (e) {
      setBankMsg(e.response?.data?.message || "Could not save question bank.");
    } finally {
      setBankBusy(false);
    }
  };
  const bankBar = (targetMode) => {
    const hasSaved = targetMode === "checklist" ? checklistQs.some((q) => String(q || "").trim()) : qaBank.length > 0;
    const canSave = targetMode === "checklist" ? chkQs.some((q) => String(q || "").trim()) : qaItems.length > 0;
    return (
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "8px 10px", marginBottom: 10 }}>
        <span style={{ fontSize: 11.5, fontWeight: 800, color: "#0A1F3D" }}>QUESTION BANK:</span>
        <select className="pd-input" style={{ width: "auto", minWidth: 210, padding: "5px 8px", fontSize: 12.5 }} value={bankChoice} onChange={(e) => setBankChoice(e.target.value)}>
          {hasSaved && <option value="__saved__">Company Saved Bank ({targetMode === "checklist" ? checklistQs.filter((q) => q.trim()).length : qaBank.length})</option>}
          {presetKeys.map((k) => <option key={k} value={k}>{k} ({(questionBankPresets[k] || []).length})</option>)}
        </select>
        <button type="button" className="pd-btn gold sm" disabled={bankBusy || (!hasSaved && bankChoice === "__saved__")} onClick={() => loadBank(targetMode)}>Load questions</button>
        <button type="button" className="pd-btn ghost sm" disabled={bankBusy || !canSave} onClick={() => saveBank(targetMode)}>{bankBusy ? "Saving…" : "Save to Question Bank"}</button>
        {bankMsg && <div style={{ width: "100%", fontSize: 11.5, color: bankMsg.startsWith("Could not") || bankMsg.startsWith("No ") ? "#B91C1C" : "#15803D", fontWeight: 600 }}>{bankMsg}</div>}
      </div>
    );
  };
  const [newQ, setNewQ] = useState("");
  const [newA, setNewA] = useState("");
  const [showAns, setShowAns] = useState({});
  // HR round: the same standardized HR scorecard as the admin's HR form (5 mandatory categories + one optional manual question)
  const ha = fb?.hrAssessment;
  const [hrAns, setHrAns] = useState(() => draft?.hrAns || Object.fromEntries(hrCats.map((c) => {
    const x = ha?.categories?.[c.id] || {};
    return [c.id, { score: x.score ?? "", remarks: x.remarks || "", currentCtc: x.currentCtc ?? "", expectedCtc: x.expectedCtc ?? "", offeredCtc: x.offeredCtc ?? "", relocation: x.relocation || "", shift: x.shift || "", noticeDays: x.noticeDays ?? "" }];
  })));
  const hrQs = Array.isArray(it.hrManualQs) && it.hrManualQs.length ? it.hrManualQs : (it.hrManualQ ? [it.hrManualQ] : []);
  const savedMan = Array.isArray(ha?.manuals) && ha.manuals.length ? ha.manuals : (ha?.manual ? [ha.manual] : []);
  const [hrManuals, setHrManuals] = useState(() => draft?.hrManuals || hrQs.map((_, i) => ({ score: savedMan[i]?.score ?? "", remarks: savedMan[i]?.remarks || "" })));
  const [hrExtra, setHrExtra] = useState(() => draft?.hrExtra || []); // questions added during this interview: { q, score, remarks }
  const [adding, setAdding] = useState(false);
  const setExtraQ = (i, k, v) => setHrExtra((l) => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const setHrManual = (i, k, v) => setHrManuals((l) => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const setHr = (id, k, v) => setHrAns((x) => ({ ...x, [id]: { ...x[id], [k]: v } }));
  const [notes, setNotes] = useState(draft?.notes ?? (fb?.notes || ""));
  const [rec, setRec] = useState(draft?.rec ?? (fb?.recommendation || ""));
  const [reason, setReason] = useState(draft?.reason ?? (fb?.reason || ""));
  useEffect(() => {
    if (workspace && !fb && it.active) writeDraft(it.id, it.round, { mode, scores, chkQs, chkAns, qaItems, hrAns, hrManuals, hrExtra, notes, rec, reason });
  }, [workspace, fb, it.active, it.id, it.round, mode, scores, chkQs, chkAns, qaItems, hrAns, hrManuals, hrExtra, notes, rec, reason]);
  const toLocalDt = (v) => {
    if (!v) return "";
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return "";
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkVal, setLinkVal] = useState(it.schedule?.meetingLink || "");
  const [whenVal, setWhenVal] = useState(() => toLocalDt(it.schedule?.scheduledAt));
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkMsg, setLinkMsg] = useState("");
  // Re-check every minute so the card flips to "Interview not completed" without a page refresh.
  const [, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 60000); return () => clearInterval(t); }, []);
  const overdue = isOverdue(it);
  const [rsOpen, setRsOpen] = useState(false);
  const [rsWhen, setRsWhen] = useState("");
  const [rsReason, setRsReason] = useState("Candidate did not join");
  const [rsBusy, setRsBusy] = useState(false);
  const [rsMsg, setRsMsg] = useState("");
  const [contactOpen, setContactOpen] = useState(false);
  const submitReschedule = async () => {
    if (!rsWhen || new Date(rsWhen) <= new Date()) { setRsMsg("Choose a new interview date and time in the future."); return; }
    setRsBusy(true); setRsMsg("");
    try {
      await companyApi.post(`/company/hiring/panel/${it.id}/reschedule`, { scheduledAt: new Date(rsWhen).toISOString(), reason: rsReason });
      setRsMsg("Interview rescheduled. The candidate and admin have been notified.");
      setRsOpen(false);
      reload();
    } catch (e) {
      setRsMsg(e.response?.data?.message || "Could not reschedule the interview.");
    } finally {
      setRsBusy(false);
    }
  };
  useEffect(() => {
    if (it.schedule?.meetingLink && !linkVal) setLinkVal(it.schedule.meetingLink);
    if (it.schedule?.scheduledAt && !whenVal) setWhenVal(toLocalDt(it.schedule.scheduledAt));
  }, [it.schedule?.meetingLink, it.schedule?.scheduledAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const [typeVal, setTypeVal] = useState(typeOfInterview(it.schedule));
  const [addrVal, setAddrVal] = useState(it.schedule?.office || officeAddress);
  const openSchedule = () => {
    // always start from what is saved, so an abandoned edit does not linger
    setTypeVal(typeOfInterview(it.schedule)); setAddrVal(it.schedule?.office || officeAddress);
    setLinkVal(it.schedule?.meetingLink || ""); setWhenVal(toLocalDt(it.schedule?.scheduledAt));
    setLinkMsg(""); setLinkOpen((v) => !v);
  };
  const saveSchedule = async () => {
    const problem = scheduleProblem({ type: typeVal, address: addrVal, link: linkVal, when: whenVal }, toLocalDt(it.schedule?.scheduledAt));
    if (problem) { setLinkMsg(problem); return; }
    setLinkBusy(true); setLinkMsg("");
    try {
      await companyApi.put(`/company/hiring/panel/${it.id}/schedule`, { mode: typeVal, scheduledAt: new Date(whenVal).toISOString(), ...(typeVal === "offline" ? { address: addrVal.trim() } : { meetingLink: linkVal.trim() }) });
      setLinkMsg(`${typeVal === "offline" ? "Direct Walk-in" : "Virtual"} interview saved. The student has been notified and the admin dashboard is updated.`);
      setLinkOpen(false);
      reload();
    } catch (e) {
      setLinkMsg(e.response?.data?.message || "Could not save the interview schedule.");
    } finally {
      setLinkBusy(false);
    }
  };
  const [timeBusy, setTimeBusy] = useState(false);
  const time = it.myTime;
  const timer = async (action) => {
    if (action === "end" && !window.confirm(`End the interview with ${it.candidate.name}? This records its duration.`)) return;
    setTimeBusy(true); setLinkMsg("");
    try { await companyApi.post(`/company/hiring/panel/${it.id}/${action}`); await reload(); } catch (e) { setLinkMsg(e.response?.data?.message || "Could not save the interview time."); }
    setTimeBusy(false);
  };
  const [final, setFinal] = useState(!!fb?.recommendFinal);
  const [nextZoom, setNextZoom] = useState("");
  const [nextHr, setNextHr] = useState(it.chosenHr?.id || "");
  const [extra, setExtra] = useState(blankExtraRound);
  const addingRound = rec === "advance" && extra.on;
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const c = it.candidate, s = it.schedule;

  const chkAnswered = chkAns.filter((v) => v !== null).length;
  const chkTotal = chkAns.reduce((n, v) => n + (v === 1 ? 1 : 0), 0);
  const tech = it.round !== "hr"; // technical and extra rounds use the same criteria scorecard
  const okMark = (v) => v !== "" && v !== undefined && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 10;
  const hrMarks = [...hrCats.map((c) => hrAns[c.id]?.score), ...hrQs.map((_, i) => hrManuals[i]?.score), ...hrExtra.map((x) => x.score)];
  const hrFilled = hrMarks.length > 0 && hrMarks.every(okMark)
    && hrCats.every((c) => (c.id !== "relocation" && c.id !== "shift") || hrAns[c.id]?.[c.fields[0]])
    && hrAns.notice?.noticeDays !== "" && hrAns.notice?.noticeDays !== undefined;
  const hrTotal = hrMarks.reduce((n, v) => n + (Number(v) || 0), 0);
  const hrPct = hrMarks.length ? Math.round((hrTotal / (hrMarks.length * 10)) * 1000) / 10 : 0;
  const askedQa = qaItems.filter((x) => x.score !== null && x.score !== undefined && x.score !== "");
  const scoreReady = tech ? (mode === "sliders" ? criteria.length > 0 : mode === "checklist" ? chkAnswered === 10 : askedQa.length > 0) : (hrCats.length === 0 || hrFilled);
  const buildScores = () => {
    if (mode === "checklist") return Object.fromEntries(chkQs.map((q, i) => [keyFor(i, q), chkAns[i] === 1 ? 10 : 0]));
    if (mode === "qa") return Object.fromEntries(askedQa.map((x, i) => [keyFor(i, x.q), Number(x.score)]));
    return scores;
  };
  const addQa = () => {
    const q = newQ.trim();
    if (!q || qaItems.length >= 30) return;
    setQaItems((l) => [...l, { q, a: newA.trim(), note: "", score: null }]);
    setNewQ(""); setNewA(""); setAdding(false);
  };

  const hrLeft = hrMaxQuestions - hrQs.length - hrExtra.length;
  const canAdd = tech ? mode === "qa" && qaItems.length < 30 : hrLeft > 0;
  const addQuestion = () => {
    if (tech) { addQa(); return; }
    setHrExtra((l) => [...l, { q: newQ.trim(), score: "", remarks: "" }]);
    setNewQ(""); setAdding(false);
  };

  const save = async (advance = false) => {
    setMsg("");
    const problem = addingRound ? extraRoundProblem(extra) : "";
    if (problem) { setMsg(problem); return; }
    setBusy(true);
    try {
      const r = await companyApi.post(`/company/hiring/panel/${it.id}/feedback`, {
        round: it.round,
        mode: tech ? mode : undefined,
        scores: tech ? buildScores() : {},
        qa: tech && mode === "qa" ? askedQa : undefined,
        categories: tech ? undefined : hrAns,
        manuals: tech ? undefined : [...hrQs.map((_, i) => hrManuals[i] || { score: "", remarks: "" }), ...hrExtra.map(({ score, remarks }) => ({ score, remarks }))],
        addedQuestions: tech ? undefined : hrExtra.map((x) => x.q),
        notes,
        recommendation: rec,
        reason,
        recommendFinal: final,
        ...(it.round === "technical" && rec === "advance" ? { moveToHr: true, nextHrId: nextHr, ...(nextZoom.trim() ? { nextMeetingLink: nextZoom.trim() } : {}) } : {}),
        ...(it.round === "custom" && rec === "advance" ? { autoAdvance: true, nextHrId: nextHr, ...(nextZoom.trim() ? { nextMeetingLink: nextZoom.trim() } : {}) } : {}),
        ...(it.round === "hr" && advance && rec === "advance" ? { moveToApproval: true } : {}),
        ...(addingRound ? { addRound: extraRoundPayload(extra) } : {}),
      });
      clearDraft(it.id, it.round);
      if (hrExtra.length) { setHrManuals((l) => [...hrQs.map((_, i) => l[i] || { score: "", remarks: "" }), ...hrExtra.map(({ score, remarks }) => ({ score, remarks }))]); setHrExtra([]); }
      const nxt = r?.data?.stage;
      const added = r?.data?.custom && r.data.custom.adhoc ? r.data.custom : null;
      const held = r?.data?.held;
      setMsg(
        held
          ? `Feedback saved. ${held.message}`
          : added
          ? `Feedback saved - extra round "${added.name}" added for this candidate and assigned to ${(added.assignedMemberNames || []).join(", ") || "you"}.`
          : it.round === "technical" && rec === "advance" && nxt && nxt !== "technical"
          ? `Feedback saved — candidate automatically moved to ${nxt === "hr" ? `HR Round${r.data.hrName ? ` with ${r.data.hrName}` : ""}` : nxt === "approval" ? "Final Approval" : "next round"}.`
          : it.round === "custom" && rec === "advance" && nxt && nxt !== "custom"
            ? `Feedback saved — candidate automatically moved to ${nxt === "hr" ? "HR Round" : nxt === "approval" ? "Final Approval" : "next round"}.`
            : advance && it.round === "hr"
              ? "HR evaluation completed — candidate forwarded to Final Approval."
              : "Feedback saved. HR can now see your recommendation."
      );
      reload();
    } catch (e) { setMsg(e.response?.status === 403 && /panel member logins/i.test(e.response?.data?.message || "") ? "Your login is not set as an Interview panel member (its Access level may have changed). Sign out, ask your admin to check Team logins, then sign in again." : (e.response?.data?.message || "Could not save.")); }
    setBusy(false);
  };
  const moveToHrDirect = async () => {
    setBusy(true); setMsg("");
    try {
      await companyApi.post(`/company/hiring/panel/${it.id}/move-to-hr`, { reason: reason || fb?.reason, notes, ...(nextHr ? { nextHrId: nextHr } : {}), ...(nextZoom.trim() ? { nextMeetingLink: nextZoom.trim() } : {}) });
      setMsg("Moved to HR round. Candidate and Admin dashboard updated.");
      reload();
    } catch (e) { setMsg(e.response?.data?.message || "Could not move candidate to the HR round."); }
    setBusy(false);
  };

  return (
    <div className={`pd-card pd-iv pd-fade${it.round === "hr" ? " hr" : ""}`}>
      <div className="pd-iv-head">
        <div className="pd-iv-left">
          <Avatar name={c.name} />
          <div>
            <div style={{ fontWeight: 800, fontSize: 15 }}>{c.name}</div>
            <div className="pd-muted">{c.code ? `${c.code}` : ""}{it.durationMin ? ` · ${it.durationMin} min interview` : ""}</div>
            {!workspace && <><div className="pd-muted">{profileLine(c)}</div>
            <div className="pd-muted">{eduLine(c)}</div>
            {(c.email || c.mobile) && <div className="pd-muted">{[c.email, c.mobile].filter(Boolean).join(" · ")}</div>}
            <JobDescription title={it.jobTitle} role={job} />
            <ReferrerBadge referral={it.referral} style={{ marginTop: 5 }} />
            {c.hasResume && it.active && <button type="button" className="pd-btn ghost sm" onClick={() => openProtectedFile(companyApi, `/company/hiring/panel/${it.id}/resume`)}>View resume</button>}</>}
          </div>
        </div>
        <div className="pd-iv-right">
          <RoundPill r={it.round} name={it.roundName} />
          {s.joinOpen && s.scheduledAt && new Date(s.scheduledAt).toDateString() === new Date().toDateString() && <span className="pd-today">TODAY</span>}
          {s.scheduledAt && <div>{when(s.scheduledAt)}{s.mode ? ` · ${MODE[s.mode] || s.mode}` : ""}</div>}
          {s.meetingLink ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
              {overdue ? <span className="pd-muted" title="The scheduled time has passed">Scheduled time passed</span> : s.joinOpen ? null : <span className="pd-muted" title="This round is over for this candidate">Meeting closed</span>}
              <span style={{ fontSize: 11, color: "#475569", maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={s.meetingLink}>{s.meetingLink}</span>
            </div>
          ) : (it.active && !s.office ? <div className="pd-muted">Interview type not set yet</div> : null)}
          {s.office && <div style={{ maxWidth: 260, overflowWrap: "anywhere" }}>{s.office}</div>}
          {!workspace && it.examPct != null && <div>Exam score: <b>{it.examPct}</b></div>}
        </div>
      </div>
      {s.rescheduleRequest?.status === "pending" && (
        <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 8, background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", fontSize: 12.5 }}>
          <b>Candidate requested reschedule:</b> {s.rescheduleRequest.reason}
          {s.rescheduleRequest.details ? ` — ${s.rescheduleRequest.details}` : ""}
          {s.rescheduleRequest.preferredAt ? ` (Preferred: ${when(s.rescheduleRequest.preferredAt)})` : ""}
        </div>
      )}
      {overdue && (
        <div style={{ marginTop: 8, padding: "10px 12px", borderRadius: 8, background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", fontSize: 12.5 }}>
          <b>The scheduled time has passed and this interview is not completed.</b>{" "}
          {s.panelJoined ? "If the candidate did not join, reschedule or contact them. Otherwise submit your feedback." : "Neither side has completed it. Reschedule the interview or contact the candidate."}
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <button type="button" className="pd-btn gold sm" onClick={() => { setRsOpen((v) => !v); setRsMsg(""); }}>{rsOpen ? "Hide reschedule" : "Request Reschedule"}</button>
            <button type="button" className="pd-btn ghost sm" onClick={() => setContactOpen((v) => !v)}>{contactOpen ? "Hide contact options" : "Contact Candidate"}</button>
          </div>
          {contactOpen && (
            <div style={{ display: "flex", gap: 14, marginTop: 8, flexWrap: "wrap", fontSize: 12.5 }}>
              {c.mobile && <a className="pd-link" href={`tel:${c.mobile}`}>Call {c.mobile}</a>}
              {c.mobile && waLink(c.mobile) && <a className="pd-link" href={waLink(c.mobile)} target="_blank" rel="noreferrer">WhatsApp</a>}
              {c.email && <a className="pd-link" href={`mailto:${c.email}?subject=${encodeURIComponent(`Interview - ${it.jobTitle || "your application"}`)}`}>Email {c.email}</a>}
              {!c.mobile && !c.email && <span>No contact details are on file for this candidate.</span>}
            </div>
          )}
          {rsOpen && (
            <div style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 10, padding: 12, marginTop: 10, color: "#0F172A" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 240px", gap: 8 }}>
                <label className="pd-fld"><span>REASON *</span>
                  <select className="pd-input" value={rsReason} onChange={(e) => setRsReason(e.target.value)}>
                    <option>Candidate did not join</option>
                    <option>Panel member could not join</option>
                    <option>Technical issue with the meeting</option>
                    <option>Interview could not be completed</option>
                  </select>
                </label>
                <label className="pd-fld"><span>NEW DATE &amp; TIME *</span><input className="pd-input" type="datetime-local" value={rsWhen} onChange={(e) => setRsWhen(e.target.value)} /></label>
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button type="button" className="pd-btn gold sm" disabled={rsBusy || !rsWhen} onClick={submitReschedule}>{rsBusy ? "Saving…" : "Reschedule & notify candidate"}</button>
              </div>
            </div>
          )}
        </div>
      )}
      {rsMsg && <div className={`pd-msg ${rsMsg.startsWith("Interview rescheduled") ? "ok" : "bad"}`} style={{ marginTop: 8 }}>{rsMsg}</div>}
      <div className="pd-iv-actions">
        {fb
          ? <span className="pd-pill selected">You: {REC[fb.recommendation]}{fb.recommendFinal ? " + final selection" : ""}</span>
          : overdue ? <span className="pd-pill rejected">Interview not completed</span> : <span className="pd-pill hold">Feedback pending</span>}
        {!workspace && <button type="button" className={`pd-btn ${fb || !it.active ? "ghost" : "gold"} sm`} onClick={onOpen}>{!it.active ? "View candidate" : fb ? "Open or edit feedback" : "Open interview"}</button>}
        {it.active && it.round === "technical" && fb?.recommendation === "advance" && <button type="button" className="pd-btn gold sm" disabled={busy} onClick={moveToHrDirect}>{busy ? "Moving…" : "Move to HR round →"}</button>}
        {it.active && <button type="button" className="pd-btn ghost sm" onClick={openSchedule}>{linkOpen ? "Hide interview type" : s.meetingLink || s.office ? "Edit interview type" : "+ Set interview type"}</button>}
        {it.active && !fb
          ? <JoinRoom link={s.joinOpen ? s.meetingLink : ""} mode={s.mode} scheduledAt={s.scheduledAt} candidateJoinedAt={s.candidateJoinedAt} time={time} busy={timeBusy} onJoin={() => timer("join")} onStart={() => timer("start")} onEnd={() => timer("end")} />
          : time?.minutes != null ? <span className="pd-muted">Duration: <b>{fmtMinutes(time.minutes)}</b></span> : null}
        {!it.active && <span className="pd-muted">This round is over</span>}
      </div>
      {linkMsg && <div className={`pd-msg ${linkMsg.includes("interview saved") ? "ok" : "bad"}`} style={{ marginTop: 8 }}>{linkMsg}</div>}
      {linkOpen && it.active && (
        <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 12, marginTop: 10 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
            <label className="pd-fld"><span>INTERVIEW TYPE *</span>
              <select className="pd-input" value={typeVal} onChange={(e) => { setTypeVal(e.target.value); setLinkMsg(""); }}>
                <option value="">Select interview type</option>
                {INTERVIEW_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            {typeVal && <label className="pd-fld"><span>INTERVIEW DATE &amp; TIME *</span><input className="pd-input" type="datetime-local" value={whenVal} onChange={(e) => setWhenVal(e.target.value)} /></label>}
          </div>
          {typeVal === "offline" && <label className="pd-fld" style={{ display: "block", marginTop: 8 }}><span>ADDRESS *</span><textarea className="pd-input" rows={2} maxLength={300} value={addrVal} onChange={(e) => setAddrVal(e.target.value)} placeholder="Building, street, area, city and PIN code" /></label>}
          {typeVal === "virtual" && <label className="pd-fld" style={{ display: "block", marginTop: 8 }}><span>ZOOM LINK *</span><input className="pd-input" value={linkVal} onChange={(e) => setLinkVal(e.target.value)} placeholder="https://us04web.zoom.us/j/..." /></label>}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button type="button" className="pd-btn gold sm" disabled={linkBusy || !typeVal} onClick={saveSchedule}>{linkBusy ? "Saving…" : "Save & notify student"}</button>
            <button type="button" className="pd-btn ghost sm" disabled={linkBusy} onClick={() => setLinkOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
      {open && (
        <div className="pd-form pd-work">
          <CandidateSide it={it} job={job} />

          {/* RIGHT PANE: Auto-Loaded Questions, Custom Questions & Notes */}
          {!it.active ? <PastFeedback it={it} /> : (
          <div style={{ minWidth: 0 }}>
          <section className="pd-ask" aria-label="Questions and notes">
          <div className="pd-ask-head"><h3>{tech ? "Technical questions" : "HR questions"}</h3><span className="pd-muted">{tech ? "Ready for this role" : `Standard HR set${hrQs.length ? ` and ${hrQs.length} from your company` : ""}`}</span></div>
          {tech && (
            <>
              <div className="pd-modes" role="group" aria-label="How to score">
                {SCORE_MODES.map(([k, l]) => <button key={k} type="button" aria-pressed={mode === k} className={`pd-mode${mode === k ? " on" : ""}`} onClick={() => setMode(k)}>{l}</button>)}
              </div>
              {mode === "sliders" && criteria.map((k) => (
                <div key={k} className="pd-crit">
                  <div>{k}</div>
                  <input type="range" min="0" max="10" value={scores[k] ?? 5} onChange={(e) => setScores({ ...scores, [k]: Number(e.target.value) })} />
                  <b>{scores[k] ?? 5}</b>
                </div>
              ))}
              {mode === "checklist" && (
                <div>
                  <div className="pd-note" style={{ margin: "0 0 8px" }}>Questions for this role are ready. You can change them or load another set. Mark each answer: 1 = correct, 0 = wrong.</div>
                  {bankBar("checklist")}
                  {chkQs.map((q, i) => (
                    <div key={i} className="pd-chk">
                      <span className="pd-chk-n">{i + 1}.</span>
                      <input className="pd-input" value={q} maxLength={200} placeholder={`Question ${i + 1} (type the question you asked)`} onChange={(e) => setChkQs((l) => l.map((x, j) => (j === i ? e.target.value : x)))} />
                      <label className="pd-chk-opt"><input type="radio" name={`chk-${it.id}-${i}`} checked={chkAns[i] === 1} onChange={() => setChkAns((l) => l.map((x, j) => (j === i ? 1 : x)))} /> 1</label>
                      <label className="pd-chk-opt"><input type="radio" name={`chk-${it.id}-${i}`} checked={chkAns[i] === 0} onChange={() => setChkAns((l) => l.map((x, j) => (j === i ? 0 : x)))} /> 0</label>
                    </div>
                  ))}
                  <div className="pd-chk-total"><b>{chkTotal} / 10</b>{chkAnswered < 10 ? <span> ({10 - chkAnswered} left to answer)</span> : <span> · all answered</span>}</div>
                </div>
              )}
              {mode === "qa" && (
                <div>
                  <div className="pd-note" style={{ margin: "0 0 8px" }}>Score the questions you ask. The rest are left out.</div>
                  {bankBar("qa")}
                  {qaItems.length === 0 && <div className="pd-muted" style={{ marginBottom: 8 }}>No questions yet. Load a set above, or use Add question below.</div>}
                  {qaItems.map((x, i) => (
                    <div key={i} className="pd-qa">
                      <div className="pd-qa-head">
                        <b>{i + 1}. {x.q}</b>
                        <span>
                          {x.a && <button type="button" className="pd-btn ghost sm" onClick={() => setShowAns((m) => ({ ...m, [i]: !m[i] }))}>{showAns[i] ? "Hide answer" : "Show answer"}</button>}
                          <button type="button" className="pd-btn ghost sm" onClick={() => setQaItems((l) => l.filter((_, j) => j !== i))}>Remove</button>
                        </span>
                      </div>
                      {x.a && showAns[i] && <div className="pd-qa-ans"><b>Expected answer:</b> {x.a}</div>}
                      <div className="pd-qa-row">
                        <input className="pd-input" value={x.note} maxLength={600} placeholder="What the candidate answered (optional)" onChange={(e) => setQaItems((l) => l.map((y, j) => (j === i ? { ...y, note: e.target.value } : y)))} />
                        <select className="pd-input" style={{ width: "auto" }} aria-label={`Score for question ${i + 1}`} value={x.score ?? ""} onChange={(e) => setQaItems((l) => l.map((y, j) => (j === i ? { ...y, score: e.target.value === "" ? null : Number(e.target.value) } : y)))}>
                          <option value="">Not asked</option>{Array.from({ length: 11 }, (_, n) => <option key={n} value={n}>{n} / 10</option>)}
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {!tech && hrCats.length > 0 && (
            <div>
              <div className="pd-note" style={{ margin: "0 0 10px" }}>Rate each of the 5 standard HR categories as Poor, Average, Good or Excellent using the guide under each one. These ratings are scored the same way as the HR form on the admin side.</div>
              {hrCats.map((c, i) => {
                const a = hrAns[c.id] || {};
                return (
                  <div key={c.id} className="pd-qa">
                    <b style={{ fontSize: 13.5 }}>{i + 1}. {c.title}</b>
                    <div className="pd-muted" style={{ margin: "2px 0 8px" }}>{c.prompt}</div>
                    <div className="pd-hr-grid">
                      {c.id === "salary" && [["currentCtc", "CURRENT CTC (LPA)"], ["expectedCtc", "EXPECTED CTC (LPA)"], ["offeredCtc", "CTC YOU WILL OFFER (LPA)"]].map(([k, l]) => (
                        <label key={k} className="pd-fld"><span>{l}</span><input className="pd-input" type="number" min="0" step="0.1" value={a[k]} onChange={(e) => setHr(c.id, k, e.target.value)} /></label>
                      ))}
                      {c.options && (
                        <label className="pd-fld"><span>{c.id === "relocation" ? "WILLING TO RELOCATE? *" : "SHIFT PREFERENCE *"}</span>
                          <select className="pd-input" value={a[c.fields[0]]} onChange={(e) => setHr(c.id, c.fields[0], e.target.value)}>
                            <option value="">Select…</option>{c.options.map((o) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        </label>
                      )}
                      {c.id === "notice" && <label className="pd-fld"><span>NOTICE PERIOD (DAYS) *</span><input className="pd-input" type="number" min="0" max="365" placeholder="0 = immediate" value={a.noticeDays} onChange={(e) => setHr(c.id, "noticeDays", e.target.value)} /></label>}
                      <label className="pd-fld"><span>RATING *</span><RatingSelect className="pd-input" value={a.score} onChange={(v) => setHr(c.id, "score", v)} /></label>
                    </div>
                    <div className="pd-guide">Rating guide: {ratingGuide(c.guide)}</div>
                    <input className="pd-input" value={a.remarks} maxLength={500} placeholder="Remarks or the candidate's answer (optional)" onChange={(e) => setHr(c.id, "remarks", e.target.value)} />
                  </div>
                );
              })}
              {hrQs.map((q, i) => (
                <div className="pd-qa" key={i}>
                  <b style={{ fontSize: 13.5 }}>{hrCats.length + 1 + i}. {q} <span className="pd-pill hold" style={{ marginLeft: 6 }}>MANUAL</span></b>
                  <div className="pd-hr-grid" style={{ marginTop: 8 }}>
                    <label className="pd-fld"><span>RATING *</span><RatingSelect className="pd-input" value={hrManuals[i]?.score ?? ""} onChange={(v) => setHrManual(i, "score", v)} /></label>
                    <label className="pd-fld" style={{ gridColumn: "span 2" }}><span>REMARKS</span><input className="pd-input" value={hrManuals[i]?.remarks || ""} maxLength={500} onChange={(e) => setHrManual(i, "remarks", e.target.value)} /></label>
                  </div>
                </div>
              ))}
              {hrExtra.map((x, i) => (
                <div className="pd-qa" key={`extra-${i}`}>
                  <div className="pd-qa-head"><b style={{ fontSize: 13.5 }}>{hrCats.length + hrQs.length + 1 + i}. {x.q}</b><button type="button" className="pd-btn ghost sm" onClick={() => setHrExtra((l) => l.filter((_, j) => j !== i))}>Remove</button></div>
                  <div className="pd-hr-grid" style={{ marginTop: 8 }}>
                    <label className="pd-fld"><span>RATING *</span><RatingSelect className="pd-input" value={x.score} onChange={(v) => setExtraQ(i, "score", v)} /></label>
                    <label className="pd-fld" style={{ gridColumn: "span 2" }}><span>REMARKS</span><input className="pd-input" value={x.remarks} maxLength={500} onChange={(e) => setExtraQ(i, "remarks", e.target.value)} /></label>
                  </div>
                </div>
              ))}
              <div className={`pd-hr-total ${hrFilled ? (hrPct >= hrPass ? "ok" : "low") : ""}`}>
                <b>Overall HR score: {hrFilled ? `${hrTotal}/${hrMarks.length * 10} (${hrPct}%)${Number(it.maxMarks) > 0 && Number(it.maxMarks) !== 100 ? ` = ${Math.round(hrPct * it.maxMarks) / 100}/${it.maxMarks} marks` : ""}` : "rate every category"}</b>
                <span> · pass mark {hrPass}%</span>
                {hrFilled && <strong>{hrPct >= hrPass ? " Passed" : " Below pass mark"}</strong>}
              </div>
            </div>
          )}
          <div className="pd-dock">
            {adding && canAdd && (
              <div className="pd-dock-add">
                <input className="pd-input" autoFocus value={newQ} maxLength={300} aria-label="Your question" onChange={(e) => setNewQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && newQ.trim()) { e.preventDefault(); addQuestion(); } }} placeholder="Type your question" />
                {tech && <input className="pd-input" value={newA} maxLength={1000} aria-label="Expected answer" onChange={(e) => setNewA(e.target.value)} placeholder="Expected answer (optional, only you see this)" />}
                <div className="pd-dock-row"><button type="button" className="pd-btn gold sm" disabled={!newQ.trim()} onClick={addQuestion}>Add to the list</button><button type="button" className="pd-btn ghost sm" onClick={() => { setAdding(false); setNewQ(""); setNewA(""); }}>Cancel</button></div>
              </div>
            )}
            <label className="pd-dock-label" htmlFor={`notes-${it.id}`}>Notes</label>
            <textarea id={`notes-${it.id}`} className="pd-input" rows={2} value={notes} maxLength={1500} onChange={(e) => setNotes(e.target.value)} placeholder="Write your notes here during the interview" />
            <div className="pd-dock-row">
              {!adding && <button type="button" className="pd-btn gold sm" disabled={!canAdd} onClick={() => setAdding(true)}>+ Add question</button>}
              <span className="pd-muted">{!canAdd ? (tech ? (mode === "qa" ? "You have reached 30 questions." : "To add questions, choose \u201CQuestions with a score\u201D.") : `You have added the maximum of ${hrMaxQuestions} questions.`) : !fb ? "Kept in this browser tab until you save." : ""}</span>
            </div>
          </div>
          </section>
          <div className="pd-label">YOUR RECOMMENDATION</div>
          <div className="pd-recs">
            {Object.entries(REC).map(([k, l]) => (
              <label key={k} className={`pd-rec${rec === k ? ` on ${k}` : ""}`}>
                <input type="radio" name={`rec-${it.id}`} checked={rec === k} onChange={() => setRec(k)} /> {l}
              </label>
            ))}
          </div>
          <div className="pd-label">REASON FOR {rec === "reject" ? "REJECTION" : rec === "advance" ? "SELECTION" : "YOUR RECOMMENDATION"} *</div>
          <textarea className="pd-input" style={{ minHeight: 56 }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Required. HR reads this." />
          {rec === "advance" && <PanelAddRound value={extra} onChange={setExtra} allowed={canAddRound} />}
          {rec === "advance" && !addingRound && (it.round === "technical" || it.round === "custom") && (
            <>
              <div className="pd-label">NEXT ROUND ZOOM / MEETING LINK (OPTIONAL · NOTIFIES STUDENT)</div>
              <input className="pd-input" value={nextZoom} onChange={(e) => setNextZoom(e.target.value)} placeholder="https://us04web.zoom.us/j/... (or leave blank to share later)" />
            </>
          )}
          {rec === "advance" && it.round !== "hr" && it.canChooseHr && <HrChoice list={hrChoices} mode={hrMode} value={nextHr} onChange={setNextHr} />}
          {rec === "advance" && <label style={{ display: "block", marginTop: 10, fontSize: 13 }}><input type="checkbox" checked={final} onChange={(e) => setFinal(e.target.checked)} /> Also recommend this candidate for final selection</label>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
            <button type="button" className="pd-btn gold" disabled={busy || !rec || !scoreReady} onClick={() => save(false)}>
              {busy ? "Saving…" : addingRound ? "Save & add extra round →" : ((it.round === "technical" || it.round === "custom") && rec === "advance") ? "Save & advance to next round →" : "Save feedback"}
            </button>
            {it.round === "hr" && rec === "advance" && !addingRound && (
              <button type="button" className="pd-btn" style={{ background: "#15803D", color: "#fff", borderColor: "#15803D" }} disabled={busy || !scoreReady || reason.trim().length < 5} onClick={() => save(true)}>
                {busy ? "Forwarding…" : "Save & forward to Final Approval →"}
              </button>
            )}
          </div>
          {msg && <div className={`pd-msg ${msg.startsWith("Feedback") || msg.startsWith("Moved") || msg.startsWith("HR evaluation") ? "ok" : "bad"}`}>{msg}</div>}
          </div>
          )}
        </div>
      )}
    </div>
  );
}

// Members with the "Assessment" responsibility review submitted assessments and sign them off.
function AssessmentEvaluator() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState("");
  const [remarks, setRemarks] = useState("");
  const [marks, setMarks] = useState("");
  const [zoomLink, setZoomLink] = useState("");
  const [zoomWhen, setZoomWhen] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    companyApi.get("/company/hiring/panel/assessments").then((r) => setRows(r.data.rows || [])).catch((e) => setErr(e.response?.data?.message || "Could not load assessments."));
  }, []);
  useEffect(() => { load(); }, [load]);
  const call = async (path, body) => {
    setBusy(true); setErr("");
    try { await companyApi.post(`/company/hiring/panel/assessments/${path}`, body || {}); setOpen(""); setRemarks(""); setMarks(""); setZoomLink(""); setZoomWhen(""); load(); }
    catch (e) { setErr(e.response?.data?.message || "Something went wrong. Please try again."); }
    finally { setBusy(false); }
  };
  if (!rows) return err ? <div className="pd-msg bad">{err}</div> : <div className="pd-note">Loading assessments…</div>;
  const conduct = rows.filter((x) => x.scorable && x.status !== "Completed");
  const pending = rows.filter((x) => x.evaluation === "Pending evaluation");
  const onPortal = rows.filter((x) => !x.scorable && x.status !== "Completed");
  const done = rows.filter((x) => x.evaluation === "Evaluated");
  const head = (x, pill) => (
    <div className="pd-cand-top">
      <Avatar name={x.candidate} small />
      <div style={{ flex: 1 }}><div className="pd-name" style={{ fontSize: 14 }}>{x.candidate}</div><div style={{ fontSize: 11.5, color: "#64748B" }}>{x.code} · {x.assessment}</div></div>
      {pill}
    </div>
  );
  const scoreBar = (x) => {
    const ok = x.result === "Passed";
    return (
      <div className="pd-score">
        <div className="pd-score-head"><span>SCORE</span><span>{x.percentage != null ? `${x.score}/${x.maxMarks} (${x.percentage}%)` : "—"} · pass {x.cutoffPct}% · attempt {x.attempts}</span></div>
        <div className="pd-track"><i style={{ width: `${Math.min(100, x.percentage || 0)}%`, background: ok ? "#16a34a" : "#f59e0b" }} /><u style={{ left: `${x.cutoffPct || 0}%` }} /></div>
      </div>
    );
  };
  const zoomFields = (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 190px", gap: 8, marginTop: 8 }}>
      <label className="pd-fld"><span>TECHNICAL ZOOM / MEETING LINK (OPTIONAL · NOTIFIES STUDENT)</span><input className="pd-input" value={zoomLink} onChange={(e) => setZoomLink(e.target.value)} placeholder="https://us04web.zoom.us/j/..." /></label>
      <label className="pd-fld"><span>INTERVIEW DATE &amp; TIME</span><input className="pd-input" type="datetime-local" value={zoomWhen} onChange={(e) => setZoomWhen(e.target.value)} /></label>
    </div>
  );
  const conductCard = (x) => (
    <div key={x.applicationId} className="pd-card pd-lift">
      {head(x, <span className="pd-pill pending">{x.status}</span>)}
      <div style={{ fontSize: 12, color: "#475569", margin: "8px 0" }}>Max marks {x.maxMarks} · pass mark {x.cutoffPct}%{x.expiresAt ? ` · due ${new Date(x.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}</div>
      {open === x.applicationId ? (
        <>
          <div className="pd-label">MARKS OUT OF {x.maxMarks} *</div>
          <input className="pd-input" type="number" min="0" max={x.maxMarks} value={marks} onChange={(e) => setMarks(e.target.value)} />
          <div className="pd-label" style={{ marginTop: 8 }}>REMARKS *</div>
          <textarea className="pd-input" style={{ minHeight: 56 }} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="How did the candidate perform?" />
          {zoomFields}
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button type="button" className="pd-btn gold" disabled={busy || marks === "" || remarks.trim().length < 3} onClick={() => call(`${x.applicationId}/submit`, { marks: Number(marks), remarks, ...(zoomLink.trim() ? { meetingLink: zoomLink.trim() } : {}), ...(zoomWhen ? { scheduledAt: new Date(zoomWhen).toISOString() } : {}) })}>{busy ? "Saving…" : "Submit assessment"}</button>
            <button type="button" className="pd-btn" onClick={() => setOpen("")}>Cancel</button>
          </div>
        </>
      ) : (
        <div style={{ display: "flex", gap: 8 }}>
          {x.status === "Scheduled" && <button type="button" className="pd-btn" disabled={busy} onClick={() => call(`${x.applicationId}/start`)}>Start assessment</button>}
          <button type="button" className="pd-btn gold" onClick={() => { setOpen(x.applicationId); setMarks(""); setRemarks(""); setZoomLink(""); setZoomWhen(""); }}>{x.status === "Scheduled" ? "Enter marks" : "Submit marks"}</button>
        </div>
      )}
    </div>
  );
  const resultCard = (x, canSign) => (
    <div key={x.applicationId} className="pd-card pd-lift">
      {head(x, <span className={`pd-pill ${x.result === "Passed" ? "selected" : "rejected"}`}>{x.result}</span>)}
      {scoreBar(x)}
      {x.meetingLink && <div style={{ fontSize: 11.5, marginTop: 6 }}><a className="pd-link" href={x.meetingLink} target="_blank" rel="noreferrer">Technical Zoom link →</a> <span style={{ color: "#64748B" }}>{x.meetingLink}</span></div>}
      {(canSign || (x.result === "Passed" && open === x.applicationId)) ? (open === x.applicationId ? (
        <>
          {canSign && <textarea className="pd-input" style={{ minHeight: 50, marginTop: 10 }} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Remarks for the admin (optional)" />}
          {x.result === "Passed" && zoomFields}
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button type="button" className="pd-btn gold" disabled={busy || (!canSign && !zoomLink.trim())} onClick={() => call(`${x.applicationId}/evaluate`, { remarks, ...(zoomLink.trim() ? { meetingLink: zoomLink.trim() } : {}), ...(zoomWhen ? { scheduledAt: new Date(zoomWhen).toISOString() } : {}) })}>
              {busy ? "Saving…" : canSign ? (zoomLink.trim() ? "Sign off & send Zoom link" : "Sign off evaluation") : "Save Zoom link & notify student"}
            </button>
            <button type="button" className="pd-btn" onClick={() => setOpen("")}>Cancel</button>
          </div>
        </>
      ) : (
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <button type="button" className="pd-btn gold" onClick={() => { setOpen(x.applicationId); setRemarks(""); setZoomLink(x.meetingLink || ""); setZoomWhen(""); }}>Evaluate{x.result === "Passed" ? " / Add Zoom link" : ""}</button>
        </div>
      ))
        : (
          <div style={{ marginTop: 8, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <div style={{ fontSize: 12, color: "#475569" }}>Evaluated by <b>{x.evaluatedBy || "admin"}</b>{x.remarks ? ` · ${x.remarks}` : ""}</div>
            {x.result === "Passed" && (
              <button type="button" className="pd-btn ghost sm" onClick={() => { setOpen(x.applicationId); setRemarks(""); setZoomLink(x.meetingLink || ""); setZoomWhen(""); }}>
                {x.meetingLink ? "Edit Technical Zoom link" : "+ Add Technical Zoom link"}
              </button>
            )}
          </div>
        )}
    </div>
  );
  return (
    <>
      {err && <div className="pd-msg bad" style={{ marginBottom: 10 }}>{err}</div>}
      <div className="pd-note">You run the assessment round. Communication, AI / video and on-site assessments are scored by you. Assessments candidates take on Talentera are graded automatically and you sign off the result.</div>
      <div className="pd-label" style={{ margin: "14px 0 8px" }}>TO CONDUCT ({conduct.length})</div>
      {conduct.length ? <div className="pd-grid">{conduct.map(conductCard)}</div> : <Empty title="Nothing to conduct">Assessments allocated to candidates will appear here.</Empty>}
      <div className="pd-label" style={{ margin: "18px 0 8px" }}>WAITING FOR YOUR EVALUATION ({pending.length})</div>
      {pending.length ? <div className="pd-grid">{pending.map((x) => resultCard(x, true))}</div> : <Empty title="Nothing to evaluate">Submitted assessments will appear here.</Empty>}
      {onPortal.length > 0 && <><div className="pd-label" style={{ margin: "18px 0 8px" }}>BEING TAKEN ON TALENTERA ({onPortal.length})</div>
        <div className="pd-grid">{onPortal.map((x) => <div key={x.applicationId} className="pd-card">{head(x, <span className="pd-pill pending">{x.status}</span>)}<div style={{ fontSize: 12, color: "#475569", marginTop: 8 }}>The candidate has until {x.expiresAt ? new Date(x.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "the deadline"} to submit.</div></div>)}</div></>}
      {done.length > 0 && <><div className="pd-label" style={{ margin: "18px 0 8px" }}>EVALUATED ({done.length})</div><div className="pd-grid">{done.map((x) => resultCard(x, false))}</div></>}
    </>
  );
}

export default function PanelInterviews() {
  const { company, logout } = useCompanyAuth();
  const [data, setData] = useState(null);
  const [notes, setNotes] = useState({ unread: 0, notifications: [] });
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("dashboard");
  const [fq, setFq] = useState("");
  const [fRole, setFRole] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fType, setFType] = useState("");
  const loadNotes = useCallback(() => { companyApi.get("/company/hiring/panel/notifications").then((r) => setNotes(r.data)).catch(() => {}); }, []);
  const load = useCallback(() => {
    loadNotes();
    return companyApi.get("/company/hiring/panel/my-interviews").then((r) => setData(r.data)).catch((e) => setErr(e.response?.data?.message || "Could not load your interviews."));
  }, [loadNotes]);
  useEffect(() => { load(); }, [load]);

  const goTab = (k) => {
    setOpenKey("");
    setTab(k);
    if (k === "notifications" && notes.unread) companyApi.post("/company/hiring/panel/notifications/read").then(loadNotes).catch(() => {});
  };

  const items = data?.items || [];
  const key = (i) => i.id + i.round;
  const [openKey, setOpenKey] = useState(""); // the interview that is open on its own screen
  const current = items.find((i) => key(i) === openKey) || null;
  const toTop = () => { try { document.querySelector(".pd-scroll")?.scrollTo({ top: 0 }); window.scrollTo({ top: 0 }); } catch { /* ignore */ } };
  const openIv = (i) => { setOpenKey(key(i)); toTop(); };
  // While an interview is due, "Candidate joined" appears without refreshing the page
  useJoinPolling(items.some((i) => i.active && i.schedule.joinOpen && isDueNow(i.schedule.scheduledAt)), load);
  const crit = data?.criteria || [];
  const cut = data?.cutoffs || {};
  const examCut = cut.exam ?? 65;
  const needsMine = (i) => i.active && !i.myFeedback;
  const counts = {
    assigned: items.length,
    pending: items.filter(needsMine).length,
    done: items.filter((i) => i.myFeedback).length,
    selected: items.filter((i) => i.status === "selected").length,
    rejected: items.filter((i) => i.status === "rejected").length,
    hold: items.filter((i) => i.status === "hold").length,
  };
  const fneedle = fq.trim().toLowerCase();
  const passFilter = (i) => (!fneedle || `${i.candidate.name} ${i.candidate.code || ""} ${i.candidate.email || ""} ${i.candidate.mobile || ""}`.toLowerCase().includes(fneedle))
    && (!fRole || i.jobId === fRole)
    && (!fType || typeOfInterview(i.schedule) === fType)
    && (!fStatus || (fStatus === "pending" ? needsMine(i) : fStatus === "done" ? !!i.myFeedback : i.status === fStatus));
  const roles = [...new Map(items.filter((i) => i.jobId).map((i) => [i.jobId, i.jobTitle || i.jobId])).entries()];
  const byRound = (r) => items.filter((i) => i.round === r).filter(passFilter);
  const filterBar = (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "0 0 12px" }}>
      <input value={fq} onChange={(e) => setFq(e.target.value)} placeholder="Search name, Candidate ID, email or mobile" style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, minWidth: 240 }} />
      <select value={fRole} onChange={(e) => setFRole(e.target.value)} style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}><option value="">All job roles</option>{roles.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select>
      <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}><option value="">All statuses</option><option value="pending">Feedback pending</option><option value="done">Feedback submitted</option><option value="selected">Selected</option><option value="hold">On hold</option><option value="rejected">Rejected</option></select>
      <select aria-label="Interview type" value={fType} onChange={(e) => setFType(e.target.value)} style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}><option value="">All interview types</option>{INTERVIEW_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    </div>
  );
  const progress = counts.assigned ? Math.round((counts.done / counts.assigned) * 100) : 0;
  const noneYet = <Empty title="No candidates allocated yet">Your HR Manager will allocate interviews to you. You will get an email and a notification as soon as that happens.</Empty>;
  const joinRoom = (i, action = "join") => companyApi.post(`/company/hiring/panel/${i.id}/${action}`).then(load).catch((e) => setErr(e.response?.data?.message || "Could not save the interview time."));
  const card = (it, extra = {}) => <InterviewCard key={key(it)} it={it} criteria={crit} checklistQs={data?.checklistQuestions || []} qaBank={data?.qaQuestions || []} questionBankPresets={data?.questionBankPresets || {}} hrCats={data?.hrCategories || []} hrPass={data?.hrPassMark || 60} canAddRound={data?.canAddRounds !== false} officeAddress={data?.officeAddress || ""} hrChoices={data?.hrChoices || []} hrMode={data?.hrAllocMode} job={data?.jobs?.[it.jobId]} hrMaxQuestions={data?.hrMaxQuestions || 5} reload={load} {...extra} />;
  const cards = (list) => (list.length ? list.map((it) => card(it, { onOpen: () => openIv(it) })) : noneYet);
  const feedbacks = items.flatMap((i) => (i.allFeedback || []).map((f) => ({ ...f, name: i.candidate.name, id: i.id })));
  const shortlist = items.filter((i) => (i.allFeedback || []).some((f) => f.final) || ["approval", "offered"].includes(i.stage));
  const upcoming = items.filter((i) => i.active && i.schedule.scheduledAt).sort((a, b) => String(a.schedule.scheduledAt).localeCompare(String(b.schedule.scheduledAt))).slice(0, 5);
  const waiting = items.filter(needsMine);
  const nextUp = upcoming.find((i) => new Date(i.schedule.scheduledAt).getTime() >= Date.now() - 30 * 60000) || null;
  const ringP = useCountUp(progress, 900);

  const statCards = [
    ["users", "Assigned candidates", counts.assigned, "#0a1f3d"], ["clock", "Pending interviews", counts.pending, "#b45309"], ["done", "Completed evaluations", counts.done, "#15803d"],
    ["star", "Selected", counts.selected, "#16a34a"], ["pause", "On hold", counts.hold, "#d97706"], ["x", "Rejected", counts.rejected, "#dc2626"],
  ];
  const seg = (n) => (counts.assigned ? (n / counts.assigned) * 100 : 0);
  const counted = counts.selected + counts.hold + counts.rejected;
  const byStatus = { selected: counts.selected, hold: counts.hold, rejected: counts.rejected, pending: counts.assigned - counted };

  return (
    <div className="pd-shell">
      <aside className="pd-side">
        <div className="pd-side-brand"><img src="/logo-white.png" alt="Talentera" /><small>PANEL MEMBER DASHBOARD</small></div>
        <div className="pd-side-eyebrow">WORKSPACE</div>
        <nav className="pd-side-nav" aria-label="Panel sections">
          {TABS.map(([k, l]) => (
            <button key={k} type="button" className={`pd-side-item${tab === k ? " on" : ""}`} aria-pressed={tab === k} onClick={() => goTab(k)}>
              <span className="pd-side-ico"><UiIcon name={TAB_ICON[k] || "list"} size={17} /></span><span>{l}</span>{k === "notifications" && notes.unread ? <span className="pd-badge">{notes.unread}</span> : null}
            </button>
          ))}
        </nav>
        <button type="button" className="pd-side-out" onClick={logout}><UiIcon name="power" size={15} /> Sign out</button>
      </aside>
      <div className="pd-main">
        <div className="pd-top">
          <div>
            <span className="pd-top-eyebrow">{String((TABS.find(([k]) => k === tab) || [])[1] || "").toUpperCase()}</span>
            <h1>{dashboardName({ role: "panel_member" })}</h1>
            <small>{greeting()}{data?.member?.name ? `, ${String(data.member.name).split(" ")[0]}` : ""}{company?.companyName ? ` · ${company.companyName}` : ""}</small>
          </div>
          <span className="pd-top-chip"><i>{String(data?.member?.name || company?.teamUser?.name || "P").charAt(0).toUpperCase()}</i>{data?.member?.name || "Panel member"}{company?.companyName ? ` · ${company.companyName}` : ""}</span>
        </div>
        <div className="pd-scroll">
    <div className="pd-page">
      {tab === "dashboard" && !current && (
      <header className="pd-hero">
        <div>
          <span className="pd-eyebrow">INTERVIEWER PANEL</span>
          <div className="pd-title" role="heading" aria-level={2}>Your interviews</div>
          <div className="pd-hero-sub">{greeting()}{data?.member?.name ? `, ${String(data.member.name).split(" ")[0]}` : ""}{company?.companyName ? ` · ${company.companyName}` : ""}</div>
          <div className="pd-chips">
            {data?.member?.responsibility && <span className="pd-chip">{data.member.responsibility}</span>}
            {data?.member?.limit ? <span className="pd-chip">{counts.assigned} of {data.member.limit} interviews allocated</span> : <span className="pd-chip">{counts.assigned} allocated</span>}
            {counts.pending > 0 && <span className="pd-chip">{counts.pending} awaiting your feedback</span>}
          </div>
          {nextUp && (
            <div className="pd-next">
              <span className="pd-next-dot" aria-hidden="true" />
              <div className="pd-next-main"><small>UP NEXT</small><b>{nextUp.candidate.name}</b><span>{relWhen(nextUp.schedule.scheduledAt)} · {roundName(nextUp.round, nextUp)}</span></div>
              {nextUp.schedule.meetingLink && nextUp.schedule.joinOpen && !isOverdue(nextUp) && <a className="pd-next-join" href={nextUp.schedule.meetingLink} target="_blank" rel="noreferrer">Join</a>}
            </div>
          )}
        </div>
        <div className="pd-hero-right">
          <div className="pd-ring" style={{ "--p": ringP }} title="Evaluations completed">
            <div className="pd-ring-in"><div><b>{ringP}%</b><small>EVALUATED</small></div></div>
          </div>
        </div>
      </header>
      )}

      {err && <div className="pd-card" style={{ color: "#b91c1c", marginBottom: 12 }}>{err}</div>}

      {current && (
        <div key={openKey}>
          <button type="button" className="pd-btn ghost sm" style={{ marginBottom: 12 }} onClick={() => { setOpenKey(""); toTop(); }}>← Back to {(TABS.find(([k]) => k === tab) || [])[1]}</button>
          {card(current, { workspace: true })}
        </div>
      )}
      {!current && <div className="pd-fade" key={tab}>
        {tab === "dashboard" && (
          <>
            <div className="pd-stats">
              {statCards.map(([icon, label, v, c]) => <StatCard key={label} icon={icon} label={label} value={v} color={c} />)}
            </div>
            <div className="pd-card" style={{ marginTop: 14 }}>
              <h3 className="pd-h">Candidate pipeline <small>{counts.assigned} total</small></h3>
              {counts.assigned ? (
                <>
                  <div className="pd-bar">
                    {["selected", "hold", "rejected", "pending"].map((st) => <i key={st} style={{ width: `${seg(byStatus[st])}%`, background: STATUS_COLOR[st] }} />)}
                  </div>
                  <div className="pd-legend">
                    {["selected", "hold", "rejected", "pending"].map((st) => (
                      <span key={st}><em style={{ background: STATUS_COLOR[st] }} />{STATUS[st]} · {byStatus[st]}</span>
                    ))}
                  </div>
                </>
              ) : <div className="pd-muted">Your pipeline will fill up as candidates are allocated to you.</div>}
            </div>
            <div className="pd-two">
              <div className="pd-card">
                <h3 className="pd-h">Pending your feedback <small>{waiting.length}</small></h3>
                {waiting.length ? waiting.map((i) => (
                  <div key={key(i)} className="pd-row">
                    <Avatar name={i.candidate.name} small />
                    <div className="pd-row-main"><b>{i.candidate.name}</b><span className="pd-muted">{roundName(i.round, i)} · {when(i.schedule.scheduledAt)}</span></div>
                    <button type="button" className="pd-btn gold sm" onClick={() => openIv(i)}>Open interview</button>
                  </div>
                )) : <div className="pd-muted">You are all caught up. No feedback is pending.</div>}
              </div>
              <div className="pd-card">
                <h3 className="pd-h">Upcoming interviews <small>{upcoming.length ? "soonest first" : ""}</small></h3>
                {upcoming.length ? upcoming.map((i) => {
                  const d = new Date(i.schedule.scheduledAt);
                  return (
                    <div key={key(i)} className="pd-row">
                      <div className="pd-datechip"><b>{d.getDate()}</b><small>{d.toLocaleString("en-IN", { month: "short" })}</small></div>
                      <div className="pd-row-main"><button type="button" className="pd-namebtn" onClick={() => openIv(i)}><b>{i.candidate.name}</b></button><span className="pd-muted">{relWhen(i.schedule.scheduledAt)} · {roundName(i.round, i)}</span></div>
                      {i.schedule.meetingLink && i.schedule.joinOpen && !isOverdue(i) && <a className="pd-link" href={i.schedule.meetingLink} target="_blank" rel="noreferrer">Join →</a>}
                    </div>
                  );
                }) : <div className="pd-muted">No interviews scheduled yet.</div>}
              </div>
            </div>
          </>
        )}

        {tab === "candidates" && (items.length ? (
          <div className="pd-grid">
            {items.map((i) => (
              <div key={key(i)} className="pd-card pd-lift">
                <div className="pd-cand-top">
                  <Avatar name={i.candidate.name} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <button type="button" className="pd-name pd-namebtn" onClick={() => openIv(i)}>{i.candidate.name}</button>
                    <div className="pd-muted">{profileLine(i.candidate) || "—"}</div>
                    <div className="pd-muted">{eduLine(i.candidate)}</div>
                    <JobDescription title={i.jobTitle} role={data?.jobs?.[i.jobId]} />
                    <ReferrerBadge referral={i.referral} style={{ marginTop: 5 }} />
                  </div>
                  <RoundPill r={i.round} name={i.roundName} />
                </div>
                <div className="pd-score">
                  <div className="pd-score-head"><span>ASSESSMENT</span><span>{i.examPct != null ? `${i.examPct}%` : "Not taken"}</span></div>
                  <div className="pd-track">
                    <i style={{ width: `${Math.min(100, i.examPct || 0)}%`, background: (i.examPct || 0) >= examCut ? "#16a34a" : "#f59e0b" }} />
                    <u style={{ left: `${examCut}%` }} title={`Pass mark ${examCut}%`} />
                  </div>
                </div>
                <div className="pd-foot">
                  <StatusPill s={i.status} />
                  {i.active && <span className={`pd-pill ${i.interviewStatus === "Completed" ? "selected" : "pending"}`}>{i.interviewStatus}</span>}
                  {!i.active ? <button type="button" className="pd-btn ghost sm" onClick={() => openIv(i)}>View</button>
                    : i.active && i.interviewStatus !== "Completed"
                      ? <button type="button" className="pd-btn gold sm" onClick={() => openIv(i)}>{i.interviewStatus === "In Progress" ? "Continue interview" : "Open interview"}</button>
                      : <button type="button" className="pd-btn ghost sm" onClick={() => openIv(i)}>View</button>}
                </div>
              </div>
            ))}
          </div>
        ) : noneYet)}

        {tab === "schedule" && (items.length ? (
          Object.entries([...items].sort((a, b) => String(a.schedule.scheduledAt || "9").localeCompare(String(b.schedule.scheduledAt || "9"))).reduce((g, i) => {
            const d = dayOf(i.schedule.scheduledAt); (g[d] = g[d] || []).push(i); return g;
          }, {})).map(([day, list]) => (
            <div key={day} className="pd-day">
              <div className="pd-day-h">{day.toUpperCase()}</div>
              <div className="pd-tl">
                {list.map((i) => (
                  <div key={key(i)} className="pd-tl-item">
                    <div className="pd-time">{timeOf(i.schedule.scheduledAt)}</div>
                    <div className="pd-card pd-lift" style={{ flex: 1, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                      <Avatar name={i.candidate.name} small />
                      <div style={{ flex: 1, minWidth: 140 }}>
                        <button type="button" className="pd-namebtn" onClick={() => openIv(i)}><b>{i.candidate.name}</b></button>
                        <div className="pd-muted">{roundName(i.round, i)} · {MODE[i.schedule.mode] || i.schedule.mode || "Mode not set"}</div>
                        {i.schedule.rescheduleRequest?.status === "pending" && (
                          <div style={{ marginTop: 4, fontSize: 11.5, fontWeight: 700, color: "#B45309" }}>
                            Reschedule requested: {i.schedule.rescheduleRequest.reason}
                          </div>
                        )}
                      </div>
                      {!i.schedule.meetingLink ? <span className="pd-muted">{i.schedule.office ? ` ${i.schedule.office}` : "—"}</span>
                        : !i.schedule.joinOpen ? <span className="pd-muted" title="This round is over for this candidate">Meeting closed</span>
                          : isOverdue(i) && !i.schedule.candidateJoinedAt ? <span className="pd-muted">Scheduled time passed - open the card to reschedule or contact the candidate</span>
                            : <JoinRoom link={i.schedule.meetingLink} mode={i.schedule.mode} scheduledAt={i.schedule.scheduledAt} candidateJoinedAt={i.schedule.candidateJoinedAt} time={i.myTime} onJoin={() => { joinRoom(i); }} onEnd={() => window.confirm(`End the interview with ${i.candidate.name}? This records its duration.`) && joinRoom(i, "end")} />}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))
        ) : <Empty title="No interviews scheduled yet">Scheduled interviews will appear here as a day-by-day timeline.</Empty>)}

        {tab === "assessment" && (
          <>
            {/assess/i.test(data?.member?.responsibility || "") && <AssessmentEvaluator />}
            <div className="pd-note">Assessments are taken by the candidate on Talentera and graded automatically. Results of your candidates are shown here (pass mark {examCut}%).</div>
            {items.length ? (
              <div className="pd-grid">
                {items.map((i) => {
                  const ok = i.examPct != null && i.examPct >= examCut;
                  return (
                    <div key={key(i)} className="pd-card pd-lift">
                      <div className="pd-cand-top">
                        <Avatar name={i.candidate.name} small />
                        <div style={{ flex: 1 }}><div className="pd-name" style={{ fontSize: 14 }}>{i.candidate.name}</div></div>
                        {i.examPct == null ? <span className="pd-pill pending">Not taken</span> : <span className={`pd-pill ${ok ? "selected" : "rejected"}`}>{ok ? "Cleared" : "Below cutoff"}</span>}
                      </div>
                      <div className="pd-score">
                        <div className="pd-score-head"><span>SCORE</span><span>{i.examPct != null ? `${i.examPct}%` : "—"} · pass {examCut}%</span></div>
                        <div className="pd-track">
                          <i style={{ width: `${Math.min(100, i.examPct || 0)}%`, background: ok ? "#16a34a" : "#f59e0b" }} />
                          <u style={{ left: `${examCut}%` }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : <Empty title="No assessment results yet">Results appear here once your candidates complete their assessment.</Empty>}
          </>
        )}

        {tab === "technical" && <>{filterBar}{cards(byRound("technical"))}</>}
        {tab === "extra" && <><div className="pd-note">Rounds added after the standard ones. Score the candidate, add your notes and recommend; HR makes the final decision.</div>{filterBar}{cards(byRound("custom"))}</>}
        {tab === "hr" && <><div className="pd-note">Open an interview to see the candidate, their documents (10th, Intermediate, Graduation memos) and the HR questions.</div>{filterBar}{cards(byRound("hr"))}</>}

        {tab === "evaluation" && (feedbacks.length ? (
          <div className="pd-card pd-tablewrap">
            <table className="pd-table">
              <thead><tr>{["CANDIDATE", "ROUND", "SCORE", "RECOMMENDATION", "REASON", "SUBMITTED"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {feedbacks.map((f, k) => (
                  <tr key={f.id + f.round + k}>
                    <td><div style={{ display: "flex", alignItems: "center", gap: 8 }}><Avatar name={f.name} small /><strong>{f.name}</strong></div></td>
                    <td><RoundPill r={f.round} name={f.roundName} /></td>
                    <td>{f.pct != null ? <b>{f.pct}%</b> : "—"}</td>
                    <td>{REC[f.recommendation]}{f.final ? " + final" : ""}</td>
                    <td style={{ maxWidth: 260 }}>{f.reason}</td>
                    <td>{when(f.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty title="No evaluations submitted yet">Open the Technical or HR round to evaluate a candidate. Your submitted evaluations are listed here.</Empty>)}

        {tab === "status" && (
          <div className="pd-board">
            {["pending", "selected", "hold", "rejected"].map((st) => {
              const list = items.filter((i) => i.status === st);
              return (
                <div key={st} className="pd-col" style={{ "--c": STATUS_COLOR[st] }}>
                  <div className="pd-col-h">{STATUS[st]}<span>{list.length}</span></div>
                  {list.length ? list.map((i) => (
                    <div key={key(i)} className="pd-card">
                      <div style={{ display: "flex", gap: 10, alignItems: "center" }}><Avatar name={i.candidate.name} small /><b style={{ fontSize: 13.5 }}>{i.candidate.name}</b></div>
                      {i.reason && <div className="pd-muted" style={{ marginTop: 8 }}>{i.reason}</div>}
                      {(i.finalApproval || i.offer) && (
                        <div className="pd-muted" style={{ marginTop: 6 }}>
                          {i.finalApproval ? <>Final approval: <b>{i.finalApproval}</b></> : null}
                          {i.offer ? <div>Offer {i.offer.status}</div> : null}
                        </div>
                      )}
                    </div>
                  )) : <div className="pd-empty-mini">No candidates</div>}
                </div>
              );
            })}
          </div>
        )}

        {tab === "shortlist" && (
          <>
            <div className="pd-note">Candidates you recommended for final selection, and where they stand. Final approval and offer letters are released by HR.</div>
            {shortlist.length ? (
              <div className="pd-grid">
                {shortlist.map((i) => {
                  const rec = (i.allFeedback || []).some((f) => f.final);
                  return (
                    <div key={key(i)} className="pd-card pd-lift">
                      <div className="pd-cand-top"><Avatar name={i.candidate.name} /><div style={{ flex: 1 }}><div className="pd-name">{i.candidate.name}</div><div className="pd-muted">{profileLine(i.candidate)}</div></div><span style={{ fontSize: 22 }}></span></div>
                      <div className="pd-steps">
                        <div className={`pd-step${rec ? " done" : ""}`}><div className="pd-dot">{rec ? "" : "1"}</div>{rec ? "You recommended" : "Not recommended"}</div>
                        <div className={`pd-step${i.finalApproval ? " done" : ""}`}><div className="pd-dot">{i.finalApproval ? "" : "2"}</div>{i.finalApproval || "HR approval"}</div>
                        <div className={`pd-step${i.offer ? " done" : ""}`}><div className="pd-dot">{i.offer ? "" : "3"}</div>{i.offer ? `Offer ${i.offer.status}${i.offer.joinDate ? ` · joins ${new Date(i.offer.joinDate).toLocaleDateString("en-IN")}` : ""}` : "Offer letter"}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : <Empty title="No final recommendations yet">Tick “Also recommend this candidate for final selection” when you recommend a candidate, and they will appear here.</Empty>}
          </>
        )}

        {tab === "notifications" && (
          notes.notifications.length ? notes.notifications.map((n) => (
            <div key={n.id} className={`pd-card pd-note-item${n.read ? "" : " unread"}`}>
              <div className="pd-note-ico">{n.read ? "\u2713" : "!"}</div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 13.5 }}>{n.title}{!n.read && <span className="pd-new">NEW</span>}</div>
                <div style={{ fontSize: 13, color: "#334155", marginTop: 2 }}>{n.message}</div>
                <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>{when(n.at)}</div>
              </div>
            </div>
          )) : <Empty title="No notifications yet">You will see new allocations, schedule changes and admin instructions here.</Empty>
        )}
      </div>}
    </div>
        </div>
      </div>
    </div>
  );
}
