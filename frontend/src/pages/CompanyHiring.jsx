import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import companyApi from "../api/companyClient";
import { summarizeFlags } from "../utils/proctorFlags";
import { useCompanyAuth } from "../context/CompanyAuthContext.jsx";
import { useToast } from "../components/Toast.jsx";
import HeadOnly from "../components/company/HeadOnly.jsx";
import EducationDocsBox from "../components/company/EducationDocsBox.jsx";
import PanelAllocation from "../components/hiring/PanelAllocation.jsx";
import PanelInterviewerPicker from "../components/hiring/PanelInterviewerPicker.jsx";
import { fetchPanelMembers } from "../components/hiring/panelMembersStore.js";
import AdminMonitor from "../components/hiring/AdminMonitor.jsx";
import RecruitmentOverview from "../components/hiring/RecruitmentOverview.jsx";
import AllCandidates from "../components/hiring/AllCandidates.jsx";
import AssessmentsEvaluations from "../components/hiring/AssessmentsEvaluations.jsx";
import ExtraRoundsTab, { ExtraRoundsSetup, OfferLetterFile, downloadDocx } from "../components/hiring/ExtraRounds.jsx";
import OfferApprovalsTab from "../components/hiring/OfferApprovals.jsx";
import ChangeJobModal, { ChangeJobButton } from "../components/hiring/ChangeJobModal.jsx";
import ReferralsTab from "../components/hiring/ReferralsTab.jsx";
import ReferrerBadge from "../components/hiring/ReferrerBadge.jsx";
import RatingSelect from "../components/hiring/RatingSelect.jsx";
import { ratingGuide } from "../utils/hrRating";
import JoinRoom, { isDueNow, useJoinPolling } from "../components/hiring/JoinRoom.jsx";
import { HrAllocationModal, HrOwnerCell, modeLabel } from "../components/hiring/HrAllocation.jsx";
import Icon from "../components/icons/Icon.jsx";
import SvgIcon from "../components/Icon.jsx";
import ScoresFeedbackModal from "../components/hiring/ScoresFeedback.jsx";
import { StageBadge, Pill, Card, Btn, Field, Modal, Table, td, inputStyle, fmtDate, fmtDay } from "../components/hiring/hiringUi.jsx";

const TABS = [
  ["overview", "Recruitment Overview"],
  ["candidates", "All Candidates"],
  ["applicants", "1 · Applicants"],
  ["exams", "2 · Candidate Performance"],
  ["assessments", "Assessments & Evaluations"],
  ["technical", "3 · Technical round"],
  ["hr", "4 · HR round"],
  ["custom", "Extra rounds"],
  ["approval", "5 · Final approval"],
  ["offerapprovals", "Offer approvals"],
  ["offers", "6 · Overall Recruitment Analysis"],
  ["employees", "7 · Employees & relieving"],
  ["referrals", "Referrals"],
  ["monitor", "Admin dashboard"],
  ["allocation", "Panel members"],
  ["admin", "Admin · Team logins"],
  ["setup", "Setup (panels, HRs)"],
];

// BGV cleared = verified, or deferred to onboarding (records without BGV info are not blocked)
const bgvOk = (a) => !a.hr?.bgv || a.hr.bgv.status === "verified" || a.hr.bgv.status === "deferred";

// ISO -> value for <input type="datetime-local"> in the viewer's own timezone
const toLocalInput = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const toIso = (local) => { if (!local) return ""; const d = new Date(local); return Number.isNaN(d.getTime()) ? "" : d.toISOString(); };

const errMsg = (e, d) => e?.response?.data?.message || d;
const RCM_DEPARTMENTS = ["Medical Coding", "Medical Billing", "AR Calling", "Cross-Domain RCM"];
// Which RCM department an applicant belongs to. Prefer the candidate's chosen primary domain;
// otherwise infer it from their specialty / the job post, falling back to Cross-Domain RCM.
const rcmDeptOf = (a) => {
  const d = a?.candidate?.domain;
  if (d && RCM_DEPARTMENTS.includes(d)) return d;
  const t = `${a?.candidate?.specialty || ""} ${a?.jobTitle || ""}`.toLowerCase();
  if (t.includes("billing")) return "Medical Billing";
  if (t.includes("calling") || t.includes("ar ") || t.includes("a/r")) return "AR Calling";
  if (t.includes("coding")) return "Medical Coding";
  return d || "Cross-Domain RCM";
};
const EXAM_METHODS = [
  { key: "library", label: "Talentera Library", match: (src) => !src || src === "talentera" || src === "library" },
  { key: "private", label: "Your private bank", match: (src) => src === "private" },
  { key: "integration", label: "Plug in your own tool", match: (src) => String(src || "").startsWith("integration") },
  { key: "manual", label: "Manual bypass", match: (src) => src === "manual" },
];
const EXAM_TILE_META = [
  { key: "library", title: "Talentera Library", desc: "Auto-scored MCQs with webcam proctoring", rec: true, icon: "book", accent: "#D97706", border: "#F59E0B", bgOn: "linear-gradient(135deg, rgba(245,158,11,0.14), rgba(254,243,199,0.55))", iconBg: "#FEF3C7" },
  { key: "private", title: "Your private bank", desc: "Upload your own Excel or CSV questions", rec: false, icon: "upload", accent: "#4F46E5", border: "#6366F1", bgOn: "linear-gradient(135deg, rgba(99,102,241,0.12), rgba(238,242,255,0.65))", iconBg: "#EEF2FF" },
  { key: "integration", title: "Plug in your own tool", desc: "Connect Mettl, HackerRank, HireVue, etc.", rec: false, icon: "link", accent: "#0D9488", border: "#14B8A6", bgOn: "linear-gradient(135deg, rgba(20,184,166,0.12), rgba(240,253,250,0.65))", iconBg: "#CCFBF1" },
  { key: "manual", title: "Manual bypass", desc: "Run on-site written exams and log marks", rec: false, icon: "pen", accent: "#1E3A8A", border: "#3B82F6", bgOn: "linear-gradient(135deg, rgba(59,130,246,0.11), rgba(239,246,255,0.65))", iconBg: "#DBEAFE" },
];

// Hiring flow: 100 pre-screened applicants -> batch hires in one sprint.
export default function CompanyHiring({ embedded = false, onlySection = null } = {}) {
  const navigate = useNavigate();
  const { company, logout } = useCompanyAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const initialTab = new URLSearchParams(window.location.search).get("tab");
  const hasExtraRounds = Boolean((data?.setup?.customRounds || []).length > 0 || (data?.applications || []).some((a) => a.stage === "custom"));
  // Inside Hiring Flow (embedded), keep the pipeline focused; Setup/Team/Monitor/Employees live in their dedicated sidebar sections.
  const HIDDEN_IN_FLOW = new Set(["overview", "candidates", "allocation", "assessments", "employees", "monitor", "admin", "setup"]);
  const isHr = company?.teamUser?.role === "hr_member";
  const tabs = isHr
    ? TABS.filter(([k]) => ["hr", "offerapprovals"].includes(k))
    : onlySection
    ? TABS.filter(([k]) => k === onlySection)
    : (embedded ? TABS.filter(([k]) => !HIDDEN_IN_FLOW.has(k) && (k !== "custom" || hasExtraRounds)) : TABS.filter(([k]) => k !== "custom" || hasExtraRounds));
  const [tab, setTab] = useState(onlySection || (initialTab && tabs.some(([k]) => k === initialTab) ? initialTab : (isHr ? "hr" : embedded ? "applicants" : "overview")));
  const [jobId, setJobId] = useState(new URLSearchParams(window.location.search).get("job") || "");
  const [deptFilter, setDeptFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState({}); // selected application ids
  const [notifications, setNotifications] = useState([]);
  const [showNotifs, setShowNotifs] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await companyApi.get(isHr ? "/company/hiring/hr-desk/notifications" : "/company/notifications");
      setNotifications(res.data.notifications || []);
    } catch (_) {}
  }, [isHr]);

  const markNotifsRead = async () => {
    try {
      await companyApi.post(isHr ? "/company/hiring/hr-desk/notifications/read" : "/company/notifications/mark-read");
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (_) {}
  };

  const load = useCallback(async () => {
    try {
      const res = await companyApi.get("/company/hiring/overview", { params: jobId ? { jobId } : {} });
      setData(res.data);
      loadNotifications();
    } catch (e) {
      toast(errMsg(e, "Could not load the hiring flow."), "!");
    } finally {
      setLoading(false);
    }
  }, [jobId, loadNotifications]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setSel({}); }, [tab, jobId]);
  // An HR executive with an interview due now sees "Candidate joined" without refreshing the page
  useJoinPolling(isHr && !busy && (data?.applications || []).some((a) => a.stage === "hr" && isDueNow(a.hr?.interview?.scheduledAt)), () => {
    companyApi.get("/company/hiring/overview", { params: jobId ? { jobId } : {} }).then((r) => { setData(r.data); loadNotifications(); }).catch(() => {});
  });

  // Sync tab with URL search if changed
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t && tabs.some(([k]) => k === t)) {
      setTab(t);
    }
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const act = async (fn, okMsg) => {
    setBusy(true);
    try {
      const res = await fn();
      if (okMsg) toast(typeof okMsg === "function" ? okMsg(res.data) : okMsg, "✓");
      await load();
      return res.data;
    } catch (e) {
      toast(errMsg(e, "Something went wrong."), "!");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const apps = data?.applications || [];
  const byStage = useMemo(() => {
    const m = {};
    apps.forEach((a) => { (m[a.stage] = m[a.stage] || []).push(a); });
    return m;
  }, [apps]);
  const selIds = Object.keys(sel).filter((k) => sel[k]);
  const toggle = (id) => setSel((s) => ({ ...s, [id]: !s[id] }));
  const toggleAll = (list) => setSel(list.every((a) => sel[a.id]) ? {} : Object.fromEntries(list.map((a) => [a.id, true])));

  const f = data?.funnel || {};
  const funnelSteps = [
    ["Applied", f.applied], ["Exam allocated", f.examAllocated], ["Exam taken", f.examTaken], ["Cleared cutoff", f.examPassed],
    ["Cleared technical", f.techCleared], ["HR recommended", f.hrCleared], ["Approved", f.approved], ["Offers sent", f.offered],
  ];

  const navLink = { color: "rgba(255,255,255,0.85)", fontSize: 13, fontWeight: 700, textDecoration: "none" };
  const deptOptions = [...new Set((apps || []).map(rcmDeptOf))].sort();
  const common = { data, apps, byStage, sel, toggle, toggleAll, selIds, act, busy, jobId, setTab, reload: load, toast, deptFilter, setDeptFilter, isHr };

  return (
    <div className={embedded ? undefined : "tl-dash-bg"} style={{ minHeight: embedded ? 0 : "100vh", background: embedded ? "transparent" : undefined }}>
      {!embedded && (
      <header style={{ background: "var(--navy)", padding: "16px 48px", display: "flex", justifyContent: "space-between", alignItems: "center", position: "sticky", top: 0, zIndex: 100, flexWrap: "wrap", gap: 10 }}>
        <div style={{ cursor: "pointer" }} onClick={() => navigate("/companies/dashboard")}>
          <img src="/logo-white.png" alt="Talentera" style={{ height: 36, width: "auto" }} />
          <div style={{ fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: 9, letterSpacing: "0.14em", color: "var(--gold)", marginTop: 4 }}>HIRING FLOW</div>
        </div>
        <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", position: "relative" }}>
          <Link to="/companies/directory" style={navLink}>Hire Verified Talent</Link>
          <Link to="/companies/jobs" style={navLink}>Job Posts</Link>
          <Link to="/companies/applicants" style={navLink}>Applicants</Link>
          <Link to="/companies/hiring" style={{ ...navLink, color: "var(--gold)", padding: "6px 12px", background: "rgba(229,168,46,0.12)", borderRadius: 6 }}>Hiring Flow</Link>
          <HeadOnly><Link to="/companies/dashboard" style={navLink}>Edit Profile</Link></HeadOnly>

          {/* Notifications Bell */}
          <div style={{ position: "relative" }}>
            <button
              type="button"
              onClick={() => {
                setShowNotifs((s) => !s);
                if (!showNotifs && unreadCount > 0) markNotifsRead();
              }}
              style={{
                background: "rgba(255,255,255,0.08)",
                border: "1px solid rgba(255,255,255,0.18)",
                color: "#fff",
                width: 36,
                height: 36,
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                position: "relative",
              }}
              title="Notifications"
            >
              <i className="fa-solid fa-bell" style={{ fontSize: 14 }}></i>
              {unreadCount > 0 && (
                <span
                  style={{
                    position: "absolute",
                    top: -3,
                    right: -3,
                    background: "#EF4444",
                    color: "#fff",
                    borderRadius: "50%",
                    fontSize: 10,
                    fontWeight: 800,
                    width: 17,
                    height: 17,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    border: "2px solid var(--navy)",
                  }}
                >
                  {unreadCount}
                </span>
              )}
            </button>

            {showNotifs && (
              <div
                style={{
                  position: "absolute",
                  top: 44,
                  right: 0,
                  width: 360,
                  maxWidth: "90vw",
                  background: "#fff",
                  borderRadius: 12,
                  boxShadow: "0 10px 30px rgba(0,0,0,0.25)",
                  border: "1px solid #E2E8F0",
                  zIndex: 200,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    padding: "12px 16px",
                    background: "var(--navy)",
                    color: "#fff",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <strong style={{ fontSize: 13 }}>RECRUITER NOTIFICATIONS</strong>
                  <span style={{ fontSize: 10.5, background: "rgba(255,255,255,0.2)", padding: "2px 7px", borderRadius: 4 }}>
                    {notifications.length} Total
                  </span>
                </div>

                <div style={{ maxHeight: 340, overflowY: "auto" }}>
                  {notifications.length === 0 ? (
                    <div style={{ padding: 24, textAlign: "center", color: "#94A3B8", fontSize: 12 }}>
                      No notifications yet. Candidate assessment results will appear here.
                    </div>
                  ) : (
                    notifications.map((n) => {
                      const isAssessment = n.type?.startsWith("assessment");
                      return (
                        <div
                          key={n._id}
                          onClick={() => {
                            setShowNotifs(false);
                            if (isAssessment) {
                              setTab("technical");
                            }
                          }}
                          style={{
                            padding: "12px 16px",
                            borderBottom: "1px solid #F1F5F9",
                            background: n.read ? "#fff" : "#FEFCE8",
                            cursor: isAssessment ? "pointer" : "default",
                            transition: "background 0.15s",
                          }}
                        >
                          <div style={{ fontSize: 12.5, fontWeight: 800, color: "var(--navy)", marginBottom: 2 }}>
                            {n.title}
                          </div>
                          <div style={{ fontSize: 11.5, color: "#475569", lineHeight: 1.4 }}>{n.message}</div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 5 }}>
                            <div style={{ fontSize: 10, color: "#94A3B8" }}>
                              {new Date(n.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} ·{" "}
                              {new Date(n.createdAt).toLocaleDateString()}
                            </div>
                            {isAssessment && (
                              <span style={{ fontSize: 11, fontWeight: 700, color: "#1D4ED8" }}>
                                Open Technical Round →
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {company && <button type="button" onClick={() => { logout(); navigate("/companies"); }} style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.15)", color: "#fff", padding: "8px 14px", borderRadius: 8, fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Logout</button>}
        </div>
      </header>
      )}

      <main style={embedded ? { padding: "0 0 40px" } : { maxWidth: 1240, margin: "0 auto", padding: "28px 24px 80px" }}>
        {!onlySection && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
              <div>
                {!embedded && <h1 style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 800, margin: "0 0 4px" }}>Batch Hiring Flow</h1>}
                <p style={{ fontSize: 13.5, color: "#64748B", margin: 0 }}>Pre-screened applicants → exam → technical → HR → management approval → offers, all in one place.</p>
              </div>
            </div>

            {/* Funnel */}
            <div className="hx-funnel">
              {funnelSteps.map(([label, n], i) => (
                <div key={label} className="ro-kpi hx-fun" style={{ "--c": i === 7 ? "#15803D" : "#0A1F3D", "--i": i }}>
                  <b>{n || 0}</b>
                  <small>{label}</small>
                </div>
              ))}
            </div>

            <div className="hx-tabs">
              {tabs.map(([k, label]) => {
                const count =
                  k === "applicants"
                    ? (byStage.applied || []).filter((a) => !a.selected).length
                    : k === "exams"
                    ? (byStage.exam || []).length + (byStage.applied || []).filter((a) => a.selected).length
                    : k === "technical"
                    ? (byStage.technical || []).length
                    : k === "hr"
                    ? (byStage.hr || []).length
                    : k === "custom"
                    ? (byStage.custom || []).length
                    : k === "approval"
                    ? (byStage.approval || []).length
                    : k === "offerapprovals"
                    ? (byStage.approval || []).filter((a) => (isHr ? ["draft", "changes", "approved"].includes(a.offerFlow?.status || "draft") : a.offerFlow?.status === "pending")).length
                    : 0;

                return (
                  <button key={k} type="button" onClick={() => setTab(k)} className={`hx-tab${tab === k ? " on" : ""}`}>
                    <span>{label}</span>
                    {count > 0 && <span className="hx-count">{count}</span>}
                  </button>
                );
              })}
            </div>

            {/* Job-post filter: below the round tabs, highlighted for visibility */}
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", margin: "14px 0 18px", padding: "12px 16px", background: "rgba(229,168,46,0.10)", border: "1.5px solid var(--gold)", borderRadius: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.06em", color: "#B45309", textTransform: "uppercase" }}>Filter by job post</span>
              <select value={jobId} onChange={(e) => setJobId(e.target.value)} style={{ ...inputStyle, minWidth: 240, borderColor: "var(--gold)", fontWeight: 700 }}>
                <option value="">All job posts</option>
                {(data?.jobs || []).map((j) => <option key={j.jobId} value={j.jobId}>{j.title} ({j.count})</option>)}
              </select>
              {jobId ? (() => {
                const sj = (data?.jobs || []).find((j) => j.jobId === jobId);
                return (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 14px", borderRadius: 999, background: "var(--gold)", color: "#1A1205", fontSize: 13, fontWeight: 800 }}>
                    <span style={{ fontWeight: 700, fontSize: 11, letterSpacing: "0.04em", textTransform: "uppercase", opacity: 0.7 }}>Job Post:</span>
                    <span style={{ fontWeight: 800 }}>{sj ? sj.title.replace(/\b\w/g, (m) => m.toUpperCase()) : jobId}</span>
                    {sj ? <span style={{ fontWeight: 700, opacity: 0.75 }}>· {sj.count} applicant{sj.count === 1 ? "" : "s"}</span> : null}
                    <button type="button" onClick={() => setJobId("")} title="Show all job posts" style={{ border: "none", background: "transparent", cursor: "pointer", fontWeight: 900, fontSize: 15, lineHeight: 1, color: "#1A1205", padding: 0 }}>×</button>
                  </span>
                );
              })() : null}
              {(tab === "applicants" || tab === "exams") && (
                <>
                  <span style={{ width: 1, alignSelf: "stretch", background: "rgba(180,83,9,0.25)", margin: "0 2px" }} />
                  <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.06em", color: "#B45309", textTransform: "uppercase" }}>Filter by department</span>
                  <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} style={{ ...inputStyle, minWidth: 200, borderColor: "var(--gold)", fontWeight: 700 }}>
                    <option value="">All departments</option>
                    {deptOptions.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                  {deptFilter ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 14px", borderRadius: 999, background: "var(--gold)", color: "#1A1205", fontSize: 13, fontWeight: 800 }}>
                      <span style={{ fontWeight: 700, fontSize: 11, letterSpacing: "0.04em", textTransform: "uppercase", opacity: 0.7 }}>Department:</span>
                      <span style={{ fontWeight: 800 }}>{deptFilter}</span>
                      <button type="button" onClick={() => setDeptFilter("")} title="Show all departments" style={{ border: "none", background: "transparent", cursor: "pointer", fontWeight: 900, fontSize: 15, lineHeight: 1, color: "#1A1205", padding: 0 }}>×</button>
                    </span>
                  ) : null}
                </>
              )}
            </div>
          </>
        )}

        {loading ? <div style={{ padding: 40, textAlign: "center", color: "#64748B" }}>Loading your hiring pipeline…</div> : (
          <>
            {tab === "applicants" && <ApplicantsTab {...common} />}
            {tab === "exams" && <CandidatePerformanceTab {...common} />}
            {tab === "assessments" && <><PanelHandledBanner round="Assessments & Evaluations" detail="Assessment evaluations and sign-offs are handled by Panel Members in their Panel Dashboard. Admin can configure tests, manage retakes, and view scores here (read-only)." /><AssessmentsEvaluations onChanged={load} /></>}
            {tab === "technical" && <TechnicalTab {...common} />}
            {tab === "hr" && <>{!isHr && <PanelHandledBanner round="HR round" detail="HR interviews and the 5-category evaluations are handled by Panel Members in their Panel Dashboard. Admin view is read-only for HR scores; once evaluated by panel, you can enter offer proposal details to forward to Final Approval." />}<HrTab {...common} /></>}
            {tab === "custom" && <><PanelHandledBanner round="Extra rounds" detail="Extra round interviews, scoring, and evaluations are handled by Panel Members in their Panel Dashboard. Admin can schedule dates and view results here (read-only)." /><ExtraRoundsTab onChanged={load} /></>}
            {tab === "approval" && <ApprovalTab {...common} />}
            {tab === "offerapprovals" && <OfferApprovalsTab {...common} />}
            {tab === "offers" && <OffersTab {...common} />}
            {tab === "employees" && <EmployeesTab {...common} />}
            {tab === "referrals" && <ReferralsTab jobs={data.jobs || []} />}
            {tab === "admin" && <AdminAccessTab {...common} />}
            {tab === "overview" && <RecruitmentOverview onOpen={setTab} />}
            {tab === "candidates" && <AllCandidates />}
            {tab === "monitor" && <AdminMonitor />}
            {tab === "allocation" && <PanelAllocation />}
            {tab === "setup" && <SetupTab data={data} act={act} busy={busy} />}
          </>
        )}
      </main>
    </div>
  );
}

const nameCell = (a) => (
  <td style={{ ...td, minWidth: 200 }}>
    <div style={{ fontWeight: 800, color: "#0F172A" }}>{a.candidate.name}</div>
    <div style={{ fontSize: 11, color: "#64748B" }}>{a.jobTitle}{a.candidate.code ? <> · <span style={{ whiteSpace: "nowrap" }}>{a.candidate.code}</span></> : null}</div>
    <ReferrerBadge referral={a.referral} style={{ marginTop: 4 }} />
    {(a.candidate.academyName || a.candidate.collegeName) && (
      <div style={{ fontSize: 10.5, color: "#4338CA", fontWeight: 700, marginTop: 2 }}>
        {a.candidate.academyName ? `Academy: ${a.candidate.academyName}${a.candidate.batch ? ` · ${a.candidate.batch}` : ""}` : `College: ${a.candidate.collegeName}`}
      </div>
    )}
  </td>
);

// ---------------------------------------------------------------- 1. Applicants
function ApplicantsTab({ data, apps, byStage, sel, toggle, toggleAll, selIds, act, busy, jobId, setTab, deptFilter = "", setDeptFilter = () => {}, toast, reload }) {
  // Stage 1 only picks who goes forward. The exam is chosen and allocated from Stage 2.
  const all = (byStage.applied || []).filter((a) => !a.selected);
  const waiting = (byStage.applied || []).filter((a) => a.selected).length;
  // Department = the candidate's RCM domain (Medical Coding, Medical Billing, AR Calling, Cross-Domain RCM),
  // so each department is reviewed on its own card instead of one combined list.
  const deptOf = rcmDeptOf;
  const groups = {};
  all.forEach((a) => { const k = deptOf(a); (groups[k] = groups[k] || []).push(a); });
  const deptNames = Object.keys(groups).sort();
  const multiDept = deptNames.length > 1;
  const selectedDept = deptFilter && deptNames.includes(deptFilter) ? deptFilter : "";
  const list = selectedDept ? (groups[selectedDept] || []) : all;
  const showingCards = !selectedDept && multiDept;
  const deptColor = (name) => {
    const n = String(name).toLowerCase();
    if (n.includes("billing")) return { bg: "#FEF3C7", fg: "#92400E", dot: "#D97706" };
    if (n.includes("coding")) return { bg: "#EDE9FE", fg: "#6D28D9", dot: "#7C3AED" };
    if (n.includes("ar ") || n.includes("calling")) return { bg: "#DBEAFE", fg: "#1E40AF", dot: "#2563EB" };
    return { bg: "#F1F5F9", fg: "#475569", dot: "#64748B" };
  };
  const move = async (body, label) => {
    const r = await act(() => companyApi.post("/company/hiring/applications/select", { jobId, ...body }), (res) => `${res.moved} candidate${res.moved === 1 ? "" : "s"} moved to Stage 2. ${label}`);
    if (r && body.applicationIds) body.applicationIds.forEach((id) => toggle(id));
  };

  // Department overview: one card per department, with its applicant count. Click a card (or use the
  // "Filter by department" dropdown above) to drill into just that department's applicants.
  if (showingCards) {
    return (
      <Card title={`Applicants by department · ${all.length} waiting`}>
        <div style={{ fontSize: 11.5, color: "#64748B", margin: "0 0 14px" }}>Pick a department to review and move its applicants to Stage 2.</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 12 }}>
          {deptNames.map((name) => {
            const c = deptColor(name);
            return (
              <button key={name} type="button" onClick={() => setDeptFilter(name)} style={{ textAlign: "left", cursor: "pointer", background: c.bg, border: `1.5px solid ${c.dot}40`, borderRadius: 12, padding: "16px 18px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}><span style={{ width: 10, height: 10, borderRadius: 999, background: c.dot }} /><span style={{ fontWeight: 800, color: c.fg, fontSize: 14 }}>{name}</span></div>
                <div style={{ marginTop: 10, fontSize: 26, fontWeight: 900, color: "#0F172A", lineHeight: 1 }}>{groups[name].length}</div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>applicant{groups[name].length === 1 ? "" : "s"}</div>
              </button>
            );
          })}
        </div>
      </Card>
    );
  }

  return (
    <>
      <Card title={selectedDept ? `${selectedDept} · ${list.length} applicant${list.length === 1 ? "" : "s"}` : `Select applicants · ${list.length} applicant${list.length === 1 ? "" : "s"} waiting`}>
        {selectedDept && multiDept && (
          <button type="button" onClick={() => setDeptFilter("")} style={{ background: "none", border: "none", color: "#1D4ED8", fontWeight: 800, cursor: "pointer", fontSize: 12.5, padding: 0, marginBottom: 12 }}>← Back to departments</button>
        )}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <Btn kind="navy" disabled={busy || list.length === 0} onClick={() => move(selIds.length ? { applicationIds: selIds } : (selectedDept ? { applicationIds: list.map((a) => a.id) } : { all: true }), "Allocate their assessment from Stage 2.")}>{selIds.length ? `Move selected (${selIds.length})` : `Move all ${list.length}`} to Stage 2 →</Btn>
          {waiting > 0 && <button type="button" onClick={() => setTab("exams")} style={{ background: "none", border: "none", color: "#1D4ED8", fontWeight: 800, cursor: "pointer", fontSize: 12.5 }}>{waiting} already waiting in Stage 2 for an assessment →</button>}
        </div>
        <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 8 }}>
          Tick the applicants you want to take forward and move them to <strong>Stage 2 · Candidate Performance</strong>. The candidate is not notified yet — you choose the assessment and deadline in Stage 2, and the candidate receives the notification and email when you allocate it.
        </div>
      </Card>
      <Card>
        <Table head={[<input key="c" type="checkbox" checked={list.length > 0 && list.every((a) => sel[a.id])} onChange={() => toggleAll(list)} />, "CANDIDATE", "SPECIALTY", "CITY", "EXPERIENCE", "VERIFIED SCORE", "APPLIED", ""]} empty="No new applicants. Candidates who apply to your published roles appear here with their verified profile.">
          {list.map((a) => (
            <tr key={a.id}>
              <td style={td}><input type="checkbox" checked={!!sel[a.id]} onChange={() => toggle(a.id)} /></td>
              {nameCell(a)}
              <td style={td}>
                {a.candidate.specialty ? (
                  <Pill bg={a.candidate.specialty.toLowerCase().includes("billing") ? "#FEF3C7" : a.candidate.specialty.toLowerCase().includes("coding") ? "#EDE9FE" : "#F1F5F9"} color={a.candidate.specialty.toLowerCase().includes("billing") ? "#92400E" : a.candidate.specialty.toLowerCase().includes("coding") ? "#6D28D9" : "#475569"}>
                    {a.candidate.specialty}
                  </Pill>
                ) : "—"}
              </td>
              <td style={td}>{a.candidate.city || "—"}</td>
              <td style={td}>{a.candidate.experience || "—"}</td>
              <td style={td}><Pill bg="#DCFCE7" color="#166534">{a.candidate.talentScore}/100</Pill></td>
              <td style={td}>{fmtDay(a.appliedAt)}</td>
              <td style={td}><ChangeJobButton app={a} toast={toast} reload={reload} /></td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}


// How the candidate takes the exam, in words a recruiter recognises
const examModeLabel = (src) => (src === "manual" ? "On-site / written" : src === "integration" || String(src || "").startsWith("integration") ? "Online · your own tool" : src === "private" ? "Online · your question bank" : "Online · Talentera Library");

function AllocateExamCard({ data, waiting, act, busy, jobId, setTab, bare = false, onDone, externalExamId = "" }) {
  const [examId, setExamId] = useState(externalExamId);
  useEffect(() => { if (externalExamId) setExamId(externalExamId); }, [externalExamId]);
  const [specialty, setSpecialty] = useState("");
  const [deadlineDate, setDeadlineDate] = useState("");
  const [deadlineTime, setDeadlineTime] = useState("");
  const [pick, setPick] = useState({});
  const wantType = (() => { try { const st = data.setup || {}; return (jobId && st.jobConfigs?.[jobId]?.assessmentType) || st.assessmentType || ""; } catch { return ""; } })();
  const exams = (data.exams || []).filter((e) => !wantType || (e.type || "technical") === wantType);
  const toast = useToast();
  const pickedIds = waiting.filter((a) => pick[a.id]).map((a) => a.id);
  // The exam and the deadline are always chosen by the recruiter - never defaulted
  const chosen = examId;
  const deadlineIso = deadlineDate && deadlineTime ? new Date(`${deadlineDate}T${deadlineTime}`).toISOString() : "";
  const allocate = (body) => {
    if (!chosen) { toast("Select the exam you want to allocate first.", "!"); return; }
    if (!deadlineIso) { toast("Choose the exam deadline (date and time) first.", "!"); return; }
    if (new Date(deadlineIso) <= new Date()) { toast("The deadline must be in the future.", "!"); return; }
    return Promise.resolve(act(() => companyApi.post(`/company/hiring/exams/${chosen}/allocate`, { jobId, deadline: deadlineIso, ...body }), (r) => `Exam allocated to ${r.allocated} candidate${r.allocated === 1 ? "" : "s"}. They have been notified.`)).then((r) => { if (r && onDone) onDone(); return r; });
  };
  const Wrap = bare ? React.Fragment : Card;
  const wrapProps = bare ? {} : { title: `Allocate an exam · ${waiting.length} selected candidate${waiting.length === 1 ? "" : "s"} waiting` };
  return (
    <Wrap {...wrapProps}>
      {exams.length === 0 ? (
        <div style={{ fontSize: 13, color: "#64748B" }}>{wantType ? `The workflow sets the assessment type to ${typeName(wantType)}, and you have no ${typeName(wantType)} assessment yet. Add one in Assessments & Evaluations, or change the type in the workflow setup.` : "You have no exam yet. Add one in the exam library below."}</div>
      ) : (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <Field label="EXAM *"><select value={chosen} onChange={(e) => setExamId(e.target.value)} style={{ ...inputStyle, minWidth: 220 }}><option value="">Select an exam…</option>{exams.map((e) => <option key={e._id} value={e._id}>{e.title} · {examModeLabel(e.source)} · {typeName(e.type)}</option>)}</select></Field>
          <Field label="ONLY SPECIALTY (OPTIONAL)"><input value={specialty} onChange={(e) => setSpecialty(e.target.value)} placeholder="e.g. AR, HCC, billing" style={{ ...inputStyle, width: 170 }} /></Field>
          <Field label="DEADLINE · DATE *"><input type="date" value={deadlineDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDeadlineDate(e.target.value)} style={{ ...inputStyle, width: 150 }} /></Field>
          <Field label="DEADLINE · TIME *"><input type="time" value={deadlineTime} onChange={(e) => setDeadlineTime(e.target.value)} style={{ ...inputStyle, width: 120 }} /></Field>
          <Btn kind="navy" disabled={busy || waiting.length === 0 || !chosen} onClick={() => allocate(pickedIds.length ? { applicationIds: pickedIds } : { all: true, specialty: specialty || undefined })}>{pickedIds.length ? `Allocate to selected (${pickedIds.length})` : `Allocate to all ${waiting.length}`}</Btn>
        </div>
      )}
      {waiting.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 800, color: "#0A1F3D", marginBottom: 4 }}>
            <input type="checkbox" checked={waiting.every((a) => pick[a.id])} onChange={(e) => setPick(Object.fromEntries(waiting.map((a) => [a.id, e.target.checked])))} /> Select all waiting
          </label>
          {waiting.map((a) => (
            <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderTop: "1px solid #F1F5F9", fontSize: 13 }}>
              <input type="checkbox" checked={!!pick[a.id]} onChange={() => setPick((p) => ({ ...p, [a.id]: !p[a.id] }))} />
              <span style={{ flex: 1 }}><strong>{a.candidate.name}</strong> <span style={{ color: "#64748B" }}>· {a.candidate.specialty || "—"} · {a.candidate.city || "—"}</span></span>
              <button type="button" onClick={() => act(() => companyApi.post("/company/hiring/applications/select", { applicationIds: [a.id], undo: true }), "Moved back to Applicants.")} style={{ border: "none", background: "none", color: "#B45309", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>Move back</button>
            </div>
          ))}
        </div>
      )}
      <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 10 }}>
        Each candidate gets an in-app notice and email with the deadline you set above, and can then start the assessment from their Hiring Rounds. Talentera Library assessments automatically adapt to the applicant's specialty (e.g. Medical Billers receive the Medical Billing syllabus, Coders receive Medical Coding).
      </div>
    </Wrap>
  );
}

// ---------------------------------------------------------------- 2. Candidate Performance (exams setup, allocation, results & scoreboard)
function CandidatePerformanceTab(props) {
  const { data, apps, act, busy, jobId, setTab, reload } = props;
  const [search, setSearch] = useState("");
  const [pickedExamId, setPickedExamId] = useState("");
  const waiting = apps.filter((a) => a.stage === "applied" && a.selected);
  return (
    <>
      <ExamsTab {...props} onSelectExam={(id) => setPickedExamId(id)} />
      <AllocateExamCard data={data} waiting={waiting} act={act} busy={busy} jobId={jobId} setTab={setTab} externalExamId={pickedExamId} onDone={() => { if (reload) reload(); }} />
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search candidate…" style={{ ...inputStyle, flex: "1 1 240px", minWidth: 200 }} />
      </div>
      <ResultsTab {...props} search={search} />
    </>
  );
}

// ---------------------------------------------------------------- 2. Exams (4 options)
function ExamsTab({ data, act, busy, onlyMethod = "", onSelectExam }) {
  const toast = useToast();
  const [lib, setLib] = useState(data.library?.[0]?.key || "");
  const [libCount, setLibCount] = useState(20);
  const [dur, setDur] = useState(30);
  const [cut, setCut] = useState(65);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState(null);
  const fileInputRef = useRef(null);
  const [showSample, setShowSample] = useState(false);
  const defaultCut = data.setup?.examCutoffPct || 65;
  const [intTitle, setIntTitle] = useState("External assessment");
  const [intCount, setIntCount] = useState(20);
  const [intDur, setIntDur] = useState(30);
  const [intCut, setIntCut] = useState(defaultCut);
  const [intQuestions, setIntQuestions] = useState([]);
  const [manTitle, setManTitle] = useState("On-site written exam");
  const [manCount, setManCount] = useState(20);
  const [manDur, setManDur] = useState(30);
  const [manCut, setManCut] = useState(defaultCut);
  const [manQuestions, setManQuestions] = useState([]);
  const [examEditor, setExamEditor] = useState(null);
  const [openOpt, setOpenOpt] = useState("");
  const [newQ, setNewQ] = useState({ topic: "General", question: "", optA: "", optB: "", optC: "", optD: "", correct: 0 });
  const base = (companyApi.defaults.baseURL || "/api").replace(/\/$/, "");
  const key = data.setup?.integrationKey || "";
  const hostBase = base.startsWith("http") ? base : `${window.location.origin}${base}`;
  const optionCard = { background: "#fff", border: "1px solid #E2E8F0", borderRadius: 12, padding: 16 };

  const downloadTemplate = async (format) => {
    try {
      const r = await companyApi.get("/company/hiring/exams/template", { params: { format }, responseType: "blob" });
      const url = window.URL.createObjectURL(r.data);
      const a = document.createElement("a");
      a.href = url; a.download = `Talentera-question-bank-template.${format}`;
      document.body.appendChild(a); a.click(); a.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) { toast(errMsg(e, "Could not download the template."), "error"); }
  };

  const upload = () => {
    const fd = new FormData();
    fd.append("doc", file);
    fd.append("title", title);
    fd.append("durationMin", dur);
    fd.append("cutoffPct", cut);
    act(() => companyApi.post("/company/hiring/exams/upload", fd), (r) => `Private bank saved - ${r.exam.questionCount} questions${r.skipped ? ` (${r.skipped} rows skipped)` : ""}.`).then((r) => { if (r) { setFile(null); setTitle(""); } });
  };

  const openSavedExam = async (examRow) => {
    setNewQ({ topic: "General", question: "", optA: "", optB: "", optC: "", optD: "", correct: 0 });
    setExamEditor({ mode: "saved", _id: examRow._id, title: examRow.title, source: examRow.source, durationMin: examRow.durationMin || 30, cutoffPct: examRow.cutoffPct || 65, questionCount: examRow.questionCount || 0, questions: [], loading: true });
    try {
      const r = await companyApi.get(`/company/hiring/exams/${examRow._id}`);
      const ex = r.data?.exam || {};
      setExamEditor({
        mode: "saved",
        _id: ex._id || examRow._id,
        source: ex.source || examRow.source,
        title: ex.title || examRow.title,
        durationMin: ex.durationMin || 30,
        cutoffPct: ex.cutoffPct || 65,
        questionCount: ex.questionCount || 0,
        questions: ex.questions || [],
        loading: false,
      });
    } catch (e) {
      toast(errMsg(e, "Could not load exam questions."), "!");
      setExamEditor(null);
    }
  };

  const openDraftQuestions = (source) => {
    setNewQ({ topic: "General", question: "", optA: "", optB: "", optC: "", optD: "", correct: 0 });
    if (source === "integration") {
      setExamEditor({ mode: "draft", source: "integration", title: intTitle, durationMin: intDur, cutoffPct: intCut, questionCount: intCount, questions: intQuestions });
    } else {
      setExamEditor({ mode: "draft", source: "manual", title: manTitle, durationMin: manDur, cutoffPct: manCut, questionCount: manCount, questions: manQuestions });
    }
  };

  const appendDraftQuestion = () => {
    const qText = newQ.question.trim();
    const opts = [newQ.optA, newQ.optB, newQ.optC, newQ.optD].map((o) => o.trim()).filter(Boolean);
    if (!qText || opts.length < 2) {
      toast("Enter the question text and at least two answer options.", "!");
      return;
    }
    const correctIdx = Math.max(0, Math.min(opts.length - 1, Number(newQ.correct) || 0));
    const entry = { topic: newQ.topic.trim() || "General", question: qText, options: opts, correct: correctIdx };
    setExamEditor((prev) => {
      if (!prev) return prev;
      const nextQs = [...(prev.questions || []), entry];
      return { ...prev, questions: nextQs, questionCount: nextQs.length };
    });
    setNewQ({ topic: newQ.topic || "General", question: "", optA: "", optB: "", optC: "", optD: "", correct: 0 });
  };

  const saveExamEditor = async () => {
    if (!examEditor) return;
    if (examEditor.mode === "draft") {
      const qs = examEditor.questions || [];
      if (examEditor.source === "integration") {
        setIntTitle(examEditor.title);
        setIntDur(examEditor.durationMin);
        setIntCut(examEditor.cutoffPct);
        setIntCount(qs.length || examEditor.questionCount);
        setIntQuestions(qs);
      } else {
        setManTitle(examEditor.title);
        setManDur(examEditor.durationMin);
        setManCut(examEditor.cutoffPct);
        setManCount(qs.length || examEditor.questionCount);
        setManQuestions(qs);
      }
      setExamEditor(null);
      return;
    }
    const saved = await act(
      () => companyApi.put(`/company/hiring/exams/${examEditor._id}`, {
        title: examEditor.title,
        durationMin: Number(examEditor.durationMin) || 30,
        cutoffPct: Number(examEditor.cutoffPct) || 65,
        questionCount: (examEditor.questions || []).length || Number(examEditor.questionCount) || 0,
        questions: examEditor.questions || [],
      }),
      "Exam updated."
    );
    if (saved) setExamEditor(null);
  };

  const createExternalExam = async (source) => {
    const isManual = source === "manual";
    const t = (isManual ? manTitle : intTitle).trim() || (isManual ? "On-site written exam" : "External assessment");
    const qs = isManual ? manQuestions : intQuestions;
    const d = Math.max(1, Number(isManual ? manDur : intDur) || 30);
    const c = Math.max(1, Math.min(100, Number(isManual ? manCut : intCut) || 65));
    const qCnt = qs.length || Math.max(0, Number(isManual ? manCount : intCount) || 0);
    const r = await act(
      () => companyApi.post("/company/hiring/exams/external", { source, title: t, durationMin: d, cutoffPct: c, questionCount: qCnt, questions: qs }),
      isManual ? "Manual exam created." : "Integration exam created."
    );
    if (r) {
      if (isManual) { setManQuestions([]); setManTitle("On-site written exam"); }
      else { setIntQuestions([]); setIntTitle("External assessment"); }
    }
  };

  const activeMethodKey = onlyMethod || openOpt;
  const showMode = (k) => activeMethodKey === k;
  const methodFilter = activeMethodKey ? EXAM_METHODS.find((m) => m.key === activeMethodKey) : null;
  const visibleExams = methodFilter ? (data.exams || []).filter((e) => methodFilter.match(e.source)) : [];

  const methodTiles = (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))", gap: 12 }}>
      {EXAM_TILE_META.map((t, i) => {
        const on = openOpt === t.key;
        const matcher = EXAM_METHODS.find((m) => m.key === t.key);
        const count = matcher ? (data.exams || []).filter((e) => matcher.match(e.source)).length : 0;
        return (
          <button
            key={t.key}
            type="button"
            onClick={() => setOpenOpt(on ? "" : t.key)}
            style={{
              textAlign: "left",
              cursor: "pointer",
              font: "inherit",
              borderRadius: 14,
              padding: 15,
              border: on ? `2px solid ${t.border}` : "1px solid #E2E8F0",
              borderTop: `4px solid ${on ? t.border : t.accent}`,
              background: on ? t.bgOn : "#FFFFFF",
              boxShadow: on ? "0 10px 24px -12px rgba(15,23,42,0.22)" : "0 1px 3px rgba(15,23,42,0.05)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
              transition: "all 0.16s ease",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ width: 34, height: 34, borderRadius: 10, background: t.iconBg, color: t.accent, display: "grid", placeItems: "center", flex: "none" }}>
                <SvgIcon name={t.icon} size={17} />
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap", justifyContent: "flex-end" }}>
                <Pill bg="#F1F5F9" color="#475569">Option {i + 1}</Pill>
                {t.rec && <Pill bg="#FEF3C7" color="#92400E">Recommended</Pill>}
              </div>
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 14.5, color: "#0F172A", lineHeight: 1.25 }}>{t.title}</div>
              <div style={{ fontSize: 12, color: "#64748B", marginTop: 4, lineHeight: 1.4 }}>{t.desc}</div>
            </div>
            <div style={{ marginTop: "auto", paddingTop: 8, borderTop: "1px dashed rgba(148,163,184,0.35)", display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11.5 }}>
              <span style={{ fontWeight: 700, color: count > 0 ? "#0F172A" : "#94A3B8" }}>{count} exam{count === 1 ? "" : "s"}</span>
              <span style={{ fontWeight: 800, color: t.accent }}>{on ? "Selected ▴" : "Open ▾"}</span>
            </div>
          </button>
        );
      })}
    </div>
  );

  const methodCards = activeMethodKey ? (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, marginTop: onlyMethod ? 0 : 14 }}>
      {showMode("library") && (
        <div style={{ ...optionCard, borderColor: "var(--gold)" }}>
          <div style={{ fontWeight: 800, marginBottom: 4 }}>Option 1 · Talentera Library <Pill bg="#FEF3C7" color="#92400E">Recommended</Pill></div>
          <div style={{ fontSize: 12, color: "#64748B", marginBottom: 10 }}>Pre-built MCQ assessments. Auto-scored, webcam proctored, 1-click allocate.</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
            {(() => {
              const libs = data.library || [];
              const activeLib = libs.find((l) => l.key === lib) || libs[0];
              const bankMax = activeLib?.questionCount || 125;
              const chosenCount = Math.min(Math.max(1, Number(libCount) || 20), bankMax);
              return (
                <>
                  <Field label="ASSESSMENT">
                    <select value={lib} onChange={(e) => setLib(e.target.value)} style={inputStyle}>
                      {libs.map((l) => <option key={l.key} value={l.key}>{l.key} ({Math.min(Math.max(1, Number(libCount) || 20), l.questionCount)} Qs)</option>)}
                    </select>
                  </Field>
                  <Field label={`QUESTIONS${activeLib ? ` (BANK: ${bankMax})` : ""}`}>
                    <input type="number" min="5" max={bankMax} value={libCount} onChange={(e) => setLibCount(e.target.value)} style={{ ...inputStyle, width: 92 }} />
                  </Field>
                  <Field label="MINUTES"><input type="number" min="5" value={dur} onChange={(e) => setDur(e.target.value)} style={{ ...inputStyle, width: 70 }} /></Field>
                  <Field label="CUTOFF %"><input type="number" min="1" max="100" value={cut} onChange={(e) => setCut(e.target.value)} style={{ ...inputStyle, width: 70 }} /></Field>
                  <Btn kind="gold" disabled={busy || !lib} onClick={() => act(() => companyApi.post("/company/hiring/exams/library", { domain: lib, count: chosenCount, durationMin: Number(dur), cutoffPct: Number(cut) }), "Library exam added.")}>Add to my exams</Btn>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {showMode("private") && (
        <div style={optionCard}>
          <div style={{ fontWeight: 800, marginBottom: 4 }}>Option 2 · Your private bank</div>
          <div style={{ fontSize: 12, color: "#64748B", marginBottom: 10 }}>Upload Excel / CSV: <code>Question, Option A, Option B, Option C, Option D, Correct (A-D), Topic</code>. Visible only inside your company login.</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
            <Field label="EXAM NAME"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="HCC screening v1" style={{ ...inputStyle, width: 170 }} /></Field>
            <Field label="DOCUMENT (.XLSX / .CSV)">
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <input ref={fileInputRef} type="file" accept=".csv,.xlsx" onChange={(e) => setFile(e.target.files?.[0] || null)} style={{ display: "none" }} />
                <Btn small kind="ghost" onClick={() => fileInputRef.current?.click()}>Upload Document</Btn>
                <span style={{ fontSize: 12, color: file ? "#0F172A" : "#64748B", fontWeight: file ? 600 : 400 }}>
                  {file ? file.name : "No document selected"}
                </span>
              </div>
            </Field>
            <Btn kind="navy" disabled={busy || !file} onClick={upload}>Upload bank</Btn>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 10, fontSize: 12, color: "#475569" }}>
            <span style={{ fontWeight: 700 }}>Sample Excel template:</span>
            <Btn small kind="ghost" onClick={() => downloadTemplate("xlsx")}>Download sample Excel (.xlsx)</Btn>
            <Btn small kind="ghost" onClick={() => downloadTemplate("csv")}>Download sample CSV (.csv)</Btn>
            <Btn small kind="ghost" onClick={() => setShowSample((s) => !s)}>{showSample ? "Hide sample format" : "View sample format"}</Btn>
            <span>Includes 10 demo questions, options, correct answers &amp; a &quot;How to fill&quot; sheet.</span>
          </div>
          {showSample && (
            <div style={{ marginTop: 10, overflowX: "auto", border: "1px solid #E2E8F0", borderRadius: 8, background: "#F8FAFC" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
                <thead>
                  <tr style={{ background: "#0A1F3D", color: "#fff", textAlign: "left" }}>
                    {["Question", "Option A", "Option B", "Option C", "Option D", "Correct (A-D)", "Topic"].map((h) => (
                      <th key={h} style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ borderTop: "1px solid #E2E8F0", background: "#fff" }}>
                    <td style={{ padding: "6px 8px" }}>What does ICD-10-CM primarily classify?</td>
                    <td style={{ padding: "6px 8px" }}>Diagnoses and health conditions</td>
                    <td style={{ padding: "6px 8px" }}>Physician procedures</td>
                    <td style={{ padding: "6px 8px" }}>Drug dosages</td>
                    <td style={{ padding: "6px 8px" }}>Insurance plan types</td>
                    <td style={{ padding: "6px 8px", fontWeight: 800, color: "#15803D" }}>A</td>
                    <td style={{ padding: "6px 8px" }}>ICD-10-CM</td>
                  </tr>
                  <tr style={{ borderTop: "1px solid #E2E8F0", background: "#F8FAFC" }}>
                    <td style={{ padding: "6px 8px" }}>Which organisation maintains the CPT code set?</td>
                    <td style={{ padding: "6px 8px" }}>World Health Organization</td>
                    <td style={{ padding: "6px 8px" }}>American Medical Association</td>
                    <td style={{ padding: "6px 8px" }}>Joint Commission</td>
                    <td style={{ padding: "6px 8px" }}>American Hospital Association</td>
                    <td style={{ padding: "6px 8px", fontWeight: 800, color: "#15803D" }}>B</td>
                    <td style={{ padding: "6px 8px" }}>CPT</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {showMode("integration") && (
        <div style={optionCard}>
          <div style={{ fontWeight: 800, marginBottom: 4 }}>Option 3 · Plug in your own tool</div>
          <div style={{ fontSize: 12, color: "#64748B", marginBottom: 10 }}>Already use Mettl, iMocha, HackerRank or HireVue? Candidates take the exam there; your tool posts the score to Talentera.</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
            <Field label="EXAM NAME"><input value={intTitle} onChange={(e) => setIntTitle(e.target.value)} placeholder="External assessment" style={{ ...inputStyle, width: 180 }} /></Field>
            <Field label="QUESTIONS"><input type="number" min="0" max="500" disabled={intQuestions.length > 0} value={intQuestions.length || intCount} onChange={(e) => setIntCount(e.target.value)} style={{ ...inputStyle, width: 78 }} /></Field>
            <Field label="MINUTES"><input type="number" min="1" max="300" value={intDur} onChange={(e) => setIntDur(e.target.value)} style={{ ...inputStyle, width: 78 }} /></Field>
            <Field label="CUTOFF %"><input type="number" min="1" max="100" value={intCut} onChange={(e) => setIntCut(e.target.value)} style={{ ...inputStyle, width: 78 }} /></Field>
            <Btn kind="ghost" small disabled={busy} onClick={() => openDraftQuestions("integration")}>{intQuestions.length ? `Questions (${intQuestions.length})` : "+ Add questions"}</Btn>
            <Btn kind="navy" small disabled={busy} onClick={() => createExternalExam("integration")}>Create integration exam</Btn>
          </div>
          <pre style={{ background: "#0F172A", color: "#E2E8F0", fontSize: 10.5, padding: 10, borderRadius: 8, overflowX: "auto", marginTop: 10, whiteSpace: "pre-wrap" }}>{`POST ${hostBase}/hiring-public/integration-score
x-api-key: ${key || "(save your setup to generate a key)"}
{ "candidateEmail": "a@b.com", "score": 78, "tool": "Mettl" }`}</pre>
        </div>
      )}

      {showMode("manual") && (
        <div style={optionCard}>
          <div style={{ fontWeight: 800, marginBottom: 4 }}>Option 4 · Manual bypass</div>
          <div style={{ fontSize: 12, color: "#64748B", marginBottom: 10 }}>Prefer a paper exam on-site? Run it your way, then type each score into Exam results. Works, but Option 2 gives the same control without the paperwork.</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
            <Field label="EXAM NAME"><input value={manTitle} onChange={(e) => setManTitle(e.target.value)} placeholder="On-site written exam" style={{ ...inputStyle, width: 180 }} /></Field>
            <Field label="QUESTIONS"><input type="number" min="0" max="500" disabled={manQuestions.length > 0} value={manQuestions.length || manCount} onChange={(e) => setManCount(e.target.value)} style={{ ...inputStyle, width: 78 }} /></Field>
            <Field label="MINUTES"><input type="number" min="1" max="300" value={manDur} onChange={(e) => setManDur(e.target.value)} style={{ ...inputStyle, width: 78 }} /></Field>
            <Field label="CUTOFF %"><input type="number" min="1" max="100" value={manCut} onChange={(e) => setManCut(e.target.value)} style={{ ...inputStyle, width: 78 }} /></Field>
            <Btn kind="ghost" small disabled={busy} onClick={() => openDraftQuestions("manual")}>{manQuestions.length ? `Questions (${manQuestions.length})` : "+ Add questions"}</Btn>
            <Btn kind="navy" small disabled={busy} onClick={() => createExternalExam("manual")}>Create manual exam</Btn>
          </div>
        </div>
      )}

      <div style={{ ...optionCard, background: "#F8FAFC" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
          <div style={{ fontWeight: 800, fontSize: 13.5, color: "#0F172A" }}>
            My {methodFilter?.label || "saved"} exams ({visibleExams.length})
          </div>
          {!onlyMethod && activeMethodKey === "private" && (
            <span style={{ fontSize: 11, color: "#64748B" }}>Private questions are visible only to your company admins.</span>
          )}
        </div>
        <Table head={["EXAM", "QUESTIONS", "DURATION", "CUTOFF", "ADDED", ""]} empty={`No exams yet for ${methodFilter?.label || "this mode"} — add one above.`}>
          {visibleExams.map((e) => (
            <tr key={e._id}>
              <td style={{ ...td, fontWeight: 800 }}>{e.title}</td>
              <td style={td}>{e.questionCount ? e.questionCount : "—"}</td>
              <td style={td}>{e.durationMin ? `${e.durationMin} min` : "—"}</td>
              <td style={td}>{e.cutoffPct}%</td>
              <td style={td}>{fmtDay(e.createdAt)}</td>
              <td style={{ ...td, whiteSpace: "nowrap" }}>
                <div style={{ display: "flex", gap: 6 }}>
                  {onSelectExam && <Btn kind="gold" small disabled={busy} onClick={() => { onSelectExam(e._id); toast(`Selected "${e.title}" for allocation.`); }}>Select</Btn>}
                  <Btn kind="ghost" small disabled={busy} onClick={() => openSavedExam(e)}>Questions / Edit</Btn>
                  <Btn kind="red" small disabled={busy} onClick={() => window.confirm("Delete this exam?") && act(() => companyApi.delete(`/company/hiring/exams/${e._id}`), "Exam deleted.")}>Delete</Btn>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      </div>
    </div>
  ) : null;

  return (
    <>
      {onlyMethod ? (
        <div style={{ marginBottom: 14 }}>{methodCards}</div>
      ) : (
        <Card title="Four ways to run Round 1 - your choice, your rules" right={<Pill bg="#EFF6FF" color="#1D4ED8">Scores land on the same scoreboard</Pill>}>
          {methodTiles}
          {methodCards}
        </Card>
      )}

      {examEditor && (
        <Modal title={`${examEditor.mode === "draft" ? "Configure" : "Edit"} ${examEditor.source} exam`} onClose={() => setExamEditor(null)} width={680}>
          {examEditor.loading ? (
            <div style={{ padding: 24, textAlign: "center", color: "#64748B", fontSize: 13 }}>Loading exam details...</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: 10 }}>
                <Field label="EXAM NAME"><input value={examEditor.title} onChange={(e) => setExamEditor((p) => ({ ...p, title: e.target.value }))} style={{ ...inputStyle, width: "100%" }} /></Field>
                <Field label="QUESTIONS"><input type="number" min="0" max="500" disabled={(examEditor.questions || []).length > 0} value={(examEditor.questions || []).length || examEditor.questionCount} onChange={(e) => setExamEditor((p) => ({ ...p, questionCount: e.target.value }))} style={{ ...inputStyle, width: "100%" }} /></Field>
                <Field label="MINUTES"><input type="number" min="1" max="300" value={examEditor.durationMin} onChange={(e) => setExamEditor((p) => ({ ...p, durationMin: e.target.value }))} style={{ ...inputStyle, width: "100%" }} /></Field>
                <Field label="CUTOFF %"><input type="number" min="1" max="100" value={examEditor.cutoffPct} onChange={(e) => setExamEditor((p) => ({ ...p, cutoffPct: e.target.value }))} style={{ ...inputStyle, width: "100%" }} /></Field>
              </div>

              <div style={{ border: "1px solid #E2E8F0", borderRadius: 10, padding: 12, background: "#F8FAFC" }}>
                <div style={{ fontWeight: 800, fontSize: 12.5, color: "#0F172A", marginBottom: 8 }}>
                  Question list ({(examEditor.questions || []).length})
                </div>
                {(examEditor.questions || []).length > 1 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10, fontSize: 12, color: "#475569" }}>
                    <span>Use only</span>
                    <input
                      type="number" min="1" max={(examEditor.questions || []).length}
                      value={examEditor.keepN ?? ""}
                      placeholder={String(Math.min(20, (examEditor.questions || []).length))}
                      onChange={(e) => setExamEditor((p) => ({ ...p, keepN: e.target.value }))}
                      style={{ ...inputStyle, width: 80 }}
                    />
                    <span>of {(examEditor.questions || []).length} questions</span>
                    <Btn kind="ghost" small onClick={() => setExamEditor((p) => {
                      const all = p.questions || [];
                      const n = Math.max(1, Math.min(all.length, Number(p.keepN) || Math.min(20, all.length)));
                      const picked = Array.from({ length: n }, (_, i) => all[Math.floor((i * all.length) / n)]);
                      return { ...p, questions: picked, questionCount: n, keepN: "" };
                    })}>Keep these only</Btn>
                    <span style={{ color: "#94A3B8" }}>Spread evenly across the bank. Press Save changes afterwards.</span>
                  </div>
                )}
                {(examEditor.questions || []).length === 0 ? (
                  <div style={{ fontSize: 12, color: "#64748B", marginBottom: 8 }}>
                    No individual questions added yet. Add questions below or keep the question count above for external/paper exams.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 200, overflowY: "auto", marginBottom: 10 }}>
                    {examEditor.questions.map((q, idx) => (
                      <div key={idx} style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 8, padding: "8px 10px", fontSize: 12, display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
                        <div>
                          <div style={{ fontWeight: 700, color: "#0F172A" }}>{idx + 1}. {q.question}</div>
                          <div style={{ color: "#64748B", marginTop: 2 }}>
                            {(q.options || []).map((o, oi) => `${String.fromCharCode(65 + oi)}) ${o}${oi === q.correct ? " ✓" : ""}`).join(" · ")}
                          </div>
                        </div>
                        <button type="button" onClick={() => setExamEditor((p) => { const next = (p.questions || []).filter((_, i) => i !== idx); return { ...p, questions: next, questionCount: next.length }; })} style={{ border: "none", background: "none", color: "#B91C1C", fontWeight: 700, fontSize: 11.5, cursor: "pointer" }}>Remove</button>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ borderTop: "1px dashed #CBD5E1", paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, color: "#334155" }}>Add a question</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 8 }}>
                    <input value={newQ.topic} onChange={(e) => setNewQ((p) => ({ ...p, topic: e.target.value }))} placeholder="Topic (e.g. Anatomy)" style={inputStyle} />
                    <input value={newQ.question} onChange={(e) => setNewQ((p) => ({ ...p, question: e.target.value }))} placeholder="Question text" style={inputStyle} />
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <input value={newQ.optA} onChange={(e) => setNewQ((p) => ({ ...p, optA: e.target.value }))} placeholder="Option A" style={inputStyle} />
                    <input value={newQ.optB} onChange={(e) => setNewQ((p) => ({ ...p, optB: e.target.value }))} placeholder="Option B" style={inputStyle} />
                    <input value={newQ.optC} onChange={(e) => setNewQ((p) => ({ ...p, optC: e.target.value }))} placeholder="Option C (optional)" style={inputStyle} />
                    <input value={newQ.optD} onChange={(e) => setNewQ((p) => ({ ...p, optD: e.target.value }))} placeholder="Option D (optional)" style={inputStyle} />
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <label style={{ fontSize: 12, fontWeight: 700, color: "#334155", display: "flex", alignItems: "center", gap: 6 }}>
                      Correct answer:
                      <select value={newQ.correct} onChange={(e) => setNewQ((p) => ({ ...p, correct: Number(e.target.value) }))} style={inputStyle}>
                        <option value={0}>Option A</option>
                        <option value={1}>Option B</option>
                        <option value={2}>Option C</option>
                        <option value={3}>Option D</option>
                      </select>
                    </label>
                    <Btn kind="ghost" small onClick={appendDraftQuestion}>+ Add to list</Btn>
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <Btn kind="ghost" onClick={() => setExamEditor(null)}>Cancel</Btn>
                <Btn kind="gold" disabled={busy} onClick={saveExamEditor}>{examEditor.mode === "draft" ? "Apply to exam" : "Save changes"}</Btn>
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

// ---------------------------------------------------------------- 3. Exam results + auto gate
const EXAM_STATUS_STYLE = {
  "Not allocated": ["#F1F5F9", "#475569"],
  Allocated: ["#DBEAFE", "#1D4ED8"],
  "In progress": ["#FEF3C7", "#92400E"],
  Submitted: ["#EDE9FE", "#6D28D9"],
  "Under review": ["#FFEDD5", "#C2410C"],
  Evaluated: ["#DCFCE7", "#166534"],
  Passed: ["#DCFCE7", "#166534"],
  "Below cutoff": ["#FEE2E2", "#B91C1C"],
  Rejected: ["#FEE2E2", "#B91C1C"],
  "Not attempted": ["#F1F5F9", "#475569"],
  "Time expired": ["#F1F5F9", "#475569"],
};
function examStatus(a) {
  const e = a.exam;
  const isRejected = a.stage === "rejected" || a.status === "rejected" || a.rejection?.round === "exam";

  if (!e || !e.allocatedAt) {
    return isRejected ? "Rejected" : "Not allocated";
  }

  // Never started / time ran out with nothing answered - not a fail
  if (e.notAttempted) return "Not attempted";
  if (e.timeExpired && !e.completedAt) return "Time expired";

  if (e.passed === false || (e.score !== undefined && e.score !== null && e.cutoffPct && e.score < Number(e.cutoffPct))) {
    return "Below cutoff";
  }

  if (isRejected) {
    return (e.completedAt || e.score !== undefined) ? "Below cutoff" : "Rejected";
  }

  if (e.completedAt) {
    if (e.passed === true) {
      return e.evaluatedAt ? "Evaluated" : e.reviewOpenedAt ? "Under review" : "Passed";
    }
    return e.evaluatedAt ? "Evaluated" : e.reviewOpenedAt ? "Under review" : "Submitted";
  }

  return e.startedAt ? "In progress" : "Allocated";
}

function ResultsTab({ data, apps, act, busy, jobId, reload, deptFilter = "", search = "" }) {
  const toast = useToast();
  const q = (search || "").trim().toLowerCase();
  const list = apps.filter((a) => ((a.stage === "applied" && a.selected) || (a.exam && a.exam.allocatedAt) || (a.rejection && a.rejection.round === "exam")) && (!deptFilter || rcmDeptOf(a) === deptFilter) && (!q || (a.candidate?.name || "").toLowerCase().includes(q) || (a.candidate?.email || "").toLowerCase().includes(q)));
  const live = data.examLive || {};
  const allExams = data.exams || [];
  // the workflow's assessment type (company-wide or for this opening) decides which assessments can be given
  const typeFor = (a) => (a && (data.setup?.jobConfigs?.[a.jobId]?.assessmentType || data.setup?.assessmentType)) || "";
  const [scoreFor, setScoreFor] = useState(null);
  const [score, setScore] = useState("");
  const [viewId, setViewId] = useState(null);
  const [reallocateFor, setReallocateFor] = useState(null);
  const [statusFilter, setStatusFilter] = useState("");
  const STATUS_BUCKETS = [
    { key: "pending", label: "Pending / Active", color: "#1D4ED8", bg: "#EFF6FF", border: "#BFDBFE", bar: "#3B82F6", statuses: ["Not allocated", "Allocated", "In progress"] },
    { key: "completed", label: "Completed / Passed", color: "#15803D", bg: "#F0FDF4", border: "#BBF7D0", bar: "#22C55E", statuses: ["Submitted", "Under review", "Evaluated", "Passed"] },
    { key: "expired", label: "Expired / Missed", color: "#B45309", bg: "#FFFBEB", border: "#FDE68A", bar: "#F59E0B", statuses: ["Not attempted", "Time expired"] },
    { key: "rejected", label: "Below Cutoff", color: "#B91C1C", bg: "#FEF2F2", border: "#FECACA", bar: "#EF4444", statuses: ["Below cutoff", "Rejected"] },
  ];
  const activeBucket = STATUS_BUCKETS.find((b) => b.key === statusFilter) || null;
  const visibleRows = activeBucket ? list.filter((a) => activeBucket.statuses.includes(examStatus(a))) : list;
  // Ticked rows in the status table -> "Bulk allocate" once 2 or more are ticked
  const [checked, setChecked] = useState({});
  const [bulkPick, setBulkPick] = useState(null); // { examId, date, time } while the bulk popup is open
  // Unfinished exams, plus "not attempted" ones (time ran out with nothing answered) which can be given again
  const canTick = (a) => Boolean(a.exam?.notAttempted) || (!a.exam?.completedAt && a.stage !== "rejected" && a.status !== "rejected");
  const tickable = visibleRows.filter(canTick);
  const tickedIds = tickable.filter((a) => checked[a.id]).map((a) => a.id);
  const movable = tickable.filter((a) => checked[a.id] && a.changeJob?.ok);
  const [moving, setMoving] = useState(null);
  const openBulk = () => {
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
    setBulkPick({ examId: "", date: tomorrow.toISOString().slice(0, 10), time: "20:00" });
  };
  const confirmBulk = async () => {
    if (!bulkPick.examId) { toast("Select the exam you want to allocate.", "!"); return; }
    if (!bulkPick.date || !bulkPick.time) { toast("Choose the exam deadline (date and time) first.", "!"); return; }
    const deadlineIso = new Date(`${bulkPick.date}T${bulkPick.time}`).toISOString();
    if (new Date(deadlineIso) <= new Date()) { toast("The deadline must be in the future.", "!"); return; }
    const r = await act(
      () => companyApi.post(`/company/hiring/exams/${bulkPick.examId}/allocate`, { jobId, deadline: deadlineIso, applicationIds: tickedIds, reallocate: true }),
      (res) => `Exam allocated to ${res.allocated} of ${tickedIds.length} selected candidate${tickedIds.length === 1 ? "" : "s"}.`
    );
    if (r) { setBulkPick(null); setChecked({}); if (reload) reload(); }
  };
  const exams = allExams.filter((e) => !typeFor(reallocateFor) || (e.type || "technical") === typeFor(reallocateFor));
  const [reallocateExamId, setReallocateExamId] = useState("");
  const [reallocMethod, setReallocMethod] = useState("");
  const [reallocDetails, setReallocDetails] = useState(false);
  const methodExams = reallocMethod ? exams.filter((ex) => { const m = EXAM_METHODS.find((x) => x.key === reallocMethod); return m ? m.match(ex.source) : true; }) : exams;
  const [reallocateDate, setReallocateDate] = useState("");
  const [reallocateTime, setReallocateTime] = useState("");
  const viewFor = viewId ? apps.find((x) => x.id === viewId) : null;

  const openReallocate = (a) => {
    setReallocateFor(a);
    setReallocDetails(false);
    const t = typeFor(a); const ok = allExams.filter((e) => !t || (e.type || "technical") === t);
    const picked = ok.find((e) => e._id === a.exam?.examId) || ok[0] || null;
    setReallocateExamId(picked?._id || "");
    setReallocMethod((EXAM_METHODS.find((m) => m.match(picked?.source || a.exam?.source))?.key) || "library");
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
    setReallocateDate(tomorrow.toISOString().slice(0, 10));
    setReallocateTime("20:00");
  };

  const handleConfirmReallocate = async () => {
    if (!reallocateDate || !reallocateTime) {
      toast("Choose the exam deadline (date and time) first.", "!");
      return;
    }
    const deadlineIso = new Date(`${reallocateDate}T${reallocateTime}`).toISOString();
    if (new Date(deadlineIso) <= new Date()) {
      toast("The deadline must be in the future.", "!");
      return;
    }
    const chosenExam = (methodExams.some((ex) => ex._id === reallocateExamId) ? reallocateExamId : methodExams[0]?._id) || "";
    if (!chosenExam) {
      toast("No exam available for this method. Open details below to add one first.", "!");
      return;
    }
    const isRe = Boolean(reallocateFor?.exam?.allocatedAt);
    const r = await act(
      () =>
        companyApi.post(`/company/hiring/exams/${chosenExam}/allocate`, {
          jobId,
          deadline: deadlineIso,
          applicationIds: [reallocateFor.id],
          reallocate: true,
        }),
      (res) => `Exam ${isRe ? "re-allocated" : "allocated"} to ${reallocateFor?.candidate?.name || "candidate"}.`
    );
    if (r) {
      setReallocateFor(null);
      if (reload) reload();
    }
  };

  // Scores stay hidden until the recruiter explicitly opens "View results" - opening is recorded (Submitted -> Under review)
  const openResults = async (a) => {
    setViewId(a.id);
    if (a.exam && !a.exam.reviewOpenedAt) { try { await companyApi.post(`/company/hiring/applications/${a.id}/exam-review`, { action: "open" }); if (reload) reload(); } catch { /* the modal still shows */ } }
  };
  return (
    <>
      <Card
        title={`Assessment status · ${list.length} candidate${list.length === 1 ? "" : "s"}`}
        right={
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {activeBucket && <Btn kind="ghost" small onClick={() => setStatusFilter("")}>Show all</Btn>}
            <Btn kind="ghost" small disabled={busy} onClick={() => act(() => companyApi.post("/company/hiring/exam-gate", { jobId }), (r) => `Cutoff gate re-run on ${r.processed} result(s).`)}>Re-run cutoff gate</Btn>
          </div>
        }
      >
        {list.length > 0 && (
          <div style={{ display: "flex", height: 6, borderRadius: 999, overflow: "hidden", background: "#F1F5F9", marginBottom: 12 }}>
            {STATUS_BUCKETS.map((b) => {
              const cnt = list.filter((a) => b.statuses.includes(examStatus(a))).length;
              return cnt > 0 ? <div key={b.key} title={`${b.label}: ${cnt}`} style={{ width: `${(cnt / list.length) * 100}%`, background: b.bar, transition: "width 0.25s ease" }} /> : null;
            })}
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
          {STATUS_BUCKETS.map((b) => {
            const cnt = list.filter((a) => b.statuses.includes(examStatus(a))).length;
            const breakdown = b.statuses
              .map((s) => [s, list.filter((a) => examStatus(a) === s).length])
              .filter(([, n]) => n > 0)
              .map(([s, n]) => `${n} ${s.toLowerCase()}`)
              .join(" · ");
            const on = statusFilter === b.key;
            return (
              <button
                key={b.key}
                type="button"
                onClick={() => setStatusFilter(on ? "" : b.key)}
                style={{
                  textAlign: "left",
                  cursor: "pointer",
                  font: "inherit",
                  borderRadius: 10,
                  padding: "10px 12px",
                  border: on ? `2px solid ${b.bar}` : `1px solid ${cnt > 0 ? b.border : "#E2E8F0"}`,
                  background: cnt > 0 || on ? b.bg : "#F8FAFC",
                  transition: "border-color 0.15s ease",
                }}
              >
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 6 }}>
                  <span style={{ fontSize: 22, fontWeight: 900, color: cnt > 0 ? b.color : "#94A3B8", lineHeight: 1.1 }}>{cnt}</span>
                  <span style={{ width: 8, height: 8, borderRadius: 999, background: cnt > 0 ? b.bar : "#CBD5E1" }} />
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: "#0F172A", marginTop: 4 }}>{b.label}</div>
                <div style={{ fontSize: 11, color: "#64748B", marginTop: 2, minHeight: 15 }}>{breakdown || "None"}</div>
              </button>
            );
          })}
        </div>
        <div style={{ fontSize: 12, color: "#64748B", marginTop: 10 }}>
          Auto-cutoff advances passers to Round 2 · Click <strong>View results</strong> on any completed row to inspect score &amp; proctoring · <strong>{live.completed || 0}</strong> submitted so far.
        </div>
      </Card>
      <Card>
        {tickedIds.length >= 2 && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 10, padding: "10px 14px", marginBottom: 12 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#1E3A8A" }}>{tickedIds.length} candidates selected</span>
            <div style={{ display: "flex", gap: 8 }}>
              <Btn small kind="ghost" onClick={() => setChecked({})}>Clear</Btn>
              {movable.length > 0 && <Btn small kind="navy" disabled={busy} onClick={() => setMoving(movable)}>Change job ({movable.length})</Btn>}
              <Btn small kind="gold" disabled={busy} onClick={openBulk}>Bulk allocate ({tickedIds.length})</Btn>
            </div>
          </div>
        )}
        <Table head={[
          <input key="all" type="checkbox" aria-label="Select all" disabled={tickable.length === 0} checked={tickable.length > 0 && tickedIds.length === tickable.length} onChange={(ev) => setChecked(ev.target.checked ? Object.fromEntries(tickable.map((a) => [a.id, true])) : {})} />,
          "CANDIDATE", "ASSESSMENT", "STATUS", "RESULTS", "NEXT",
        ]} empty={activeBucket ? `No candidates in "${activeBucket.label}".` : "No candidates yet."}>
          {visibleRows.map((a) => {
            const e = a.exam; const st = examStatus(a); const [bg, col] = EXAM_STATUS_STYLE[st];
            return (
              <tr key={a.id}>
                <td style={{ ...td, width: 34 }}>
                  <input type="checkbox" aria-label={`Select ${a.candidate?.name || "candidate"}`} disabled={!canTick(a)} title={canTick(a) ? "" : "Exam already completed"} checked={Boolean(checked[a.id]) && canTick(a)} onChange={() => setChecked((c) => ({ ...c, [a.id]: !c[a.id] }))} />
                </td>
                {nameCell(a)}
                <td style={td}>{e?.title || <span style={{ color: "#94A3B8" }}>—</span>}{e?.allocatedAt && <div style={{ fontSize: 10.5, color: "#94A3B8" }}>{e.source} · due {fmtDate(e.expiresAt)}</div>}</td>
                <td style={td}><Pill bg={bg} color={col}>{st}</Pill></td>
                <td style={td}>
                  {(e?.completedAt || e?.score !== undefined || a.stage === "rejected" || a.status === "rejected") ? (
                    <Btn small kind="navy" onClick={() => openResults(a)}>View results</Btn>
                  ) : (
                    <span style={{ color: "#94A3B8" }}>—</span>
                  )}
                  {e?.completedAt && (e.proctorFlags || []).length > 0 && <div style={{ marginTop: 4 }}><Pill bg="#FEE2E2" color="#B91C1C">{e.proctorFlags.length} proctor flag{e.proctorFlags.length === 1 ? "" : "s"}</Pill></div>}
                </td>
                <td style={td}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                    {e?.allocatedAt ? (
                      <Btn small kind="gold" onClick={() => openReallocate(a)}>Re-allocate</Btn>
                    ) : (
                      <Btn small kind="navy" onClick={() => openReallocate(a)}>Allocate</Btn>
                    )}
                    {e && !e.completedAt && (e.source === "manual" || e.source === "integration") && <Btn small kind="navy" onClick={() => { setScoreFor(a); setScore(""); }}>Enter score</Btn>}
                    {e?.completedAt && <StageBadge stage={a.stage} />}
                    <ChangeJobButton app={a} toast={toast} reload={reload} />
                  </div>
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>
      {viewFor && (viewFor.exam || viewFor.rejection) && (
        <Modal title={`Assessment results · ${viewFor.candidate?.name || "Candidate"}`} onClose={() => setViewId(null)} width={560}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
            <div style={{ fontSize: 34, fontWeight: 800, color: "var(--navy)" }}>{viewFor.exam?.score !== undefined ? `${viewFor.exam.score}%` : "—"}</div>
            <Pill bg={viewFor.exam?.passed ? "#DCFCE7" : "#FEE2E2"} color={viewFor.exam?.passed ? "#166534" : "#B91C1C"}>
              {viewFor.exam?.passed ? "Passed" : (viewFor.stage === "rejected" || viewFor.status === "rejected" || viewFor.exam?.passed === false) ? "Below cutoff" : "Pending"}
            </Pill>
            <span style={{ fontSize: 12, color: "#64748B" }}>{viewFor.exam?.cutoffPct ? `cutoff ${viewFor.exam.cutoffPct}% · ` : ""}{viewFor.exam?.title || "Assessment"}</span>
          </div>
          {viewFor.rejection?.reason && (
            <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, padding: "8px 12px", marginBottom: 12, fontSize: 12.5, color: "#991B1B" }}>
              <b>Status note:</b> {viewFor.rejection.reason}
            </div>
          )}
          {(viewFor.exam?.topicBreakdown || []).length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", marginBottom: 4 }}>TOPIC BREAKDOWN</div>
              {viewFor.exam.topicBreakdown.map((t) => <div key={t.topic} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "3px 0", borderBottom: "1px solid #F1F5F9" }}><span>{t.topic}</span><strong>{t.correct}/{t.total}</strong></div>)}
            </div>
          )}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", marginBottom: 4 }}>PROCTORING</div>
            {(viewFor.exam?.proctorFlags || []).length ? (() => {
              const sum = summarizeFlags(viewFor.exam.proctorFlags, viewFor.exam.startedAt);
              return (
                <div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {sum.groups.map((g) => <Pill key={g.type} bg="#FEE2E2" color="#B91C1C">{g.label} x{g.count}{g.firstAt ? ` (first at ${g.firstAt})` : ""}</Pill>)}
                  </div>
                  <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 4 }}>Flags are automatic signals for you to review in the recording (time shown is into the attempt). They are not a verdict and do not change the score.</div>
                </div>
              );
            })() : <span style={{ color: "#166534", fontSize: 12.5 }}>Clean - no flags</span>}
            <div style={{ fontSize: 12, marginTop: 6 }}>
              {(viewFor.exam?.recordings || []).length > 0
                ? viewFor.exam.recordings.map((r) => <a key={r.part} href={r.url} target="_blank" rel="noreferrer" style={{ color: "#1D4ED8", fontWeight: 800, marginRight: 10 }}><SvgIcon name="play" gap />Recording{viewFor.exam.recordings.length > 1 ? ` ${r.part}` : ""}</a>)
                : viewFor.exam?.recordingUrl ? <a href={viewFor.exam.recordingUrl} target="_blank" rel="noreferrer" style={{ color: "#1D4ED8", fontWeight: 800 }}><SvgIcon name="play" gap />Recording</a> : <span style={{ color: "#94A3B8" }}>No recording available</span>}
            </div>
          </div>
          {viewFor.exam?.evaluatedAt
            ? <Pill bg="#DCFCE7" color="#166534">Evaluated {fmtDate(viewFor.exam.evaluatedAt)}</Pill>
            : <Btn kind="gold" disabled={busy} onClick={async () => { await act(() => companyApi.post(`/company/hiring/applications/${viewFor.id}/exam-review`, { action: "confirm" }), "Marked as evaluated."); }}>Confirm evaluation</Btn>}
        </Modal>
      )}
      {scoreFor && (
        <Modal title={`Enter exam score · ${scoreFor.candidate.name}`} onClose={() => setScoreFor(null)} width={380}>
          <Field label="SCORE (0-100)"><input type="number" min="0" max="100" value={score} onChange={(e) => setScore(e.target.value)} style={{ ...inputStyle, width: "100%" }} autoFocus /></Field>
          <div style={{ fontSize: 11.5, color: "#64748B", margin: "8px 0 12px" }}>The cutoff gate runs immediately: pass → technical round, below → polite auto-reject.</div>
          <Btn kind="gold" disabled={busy || score === ""} onClick={async () => { const r = await act(() => companyApi.post(`/company/hiring/applications/${scoreFor.id}/exam-score`, { score: Number(score) }), "Score recorded."); if (r) setScoreFor(null); }}>Save score</Btn>
        </Modal>
      )}
      {moving && <ChangeJobModal apps={moving} toast={toast} reload={async () => { setChecked({}); if (reload) await reload(); }} onClose={() => setMoving(null)} />}
      {bulkPick && (
        <Modal title={`Bulk allocate · ${tickedIds.length} candidates`} onClose={() => setBulkPick(null)} width={480}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ fontSize: 12.5, color: "#475569" }}>
              {tickable.filter((a) => checked[a.id]).map((a) => a.candidate?.name || "Candidate").join(", ")}
            </div>
            <Field label="EXAM *">
              <select value={bulkPick.examId} onChange={(ev) => setBulkPick((b) => ({ ...b, examId: ev.target.value }))} style={{ ...inputStyle, width: "100%" }}>
                <option value="">Select an exam…</option>
                {allExams.map((ex) => <option key={ex._id} value={ex._id}>{ex.title} · {examModeLabel(ex.source)} ({ex.durationMin} min, {ex.cutoffPct}% cutoff)</option>)}
              </select>
            </Field>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <Field label="DEADLINE · DATE *"><input type="date" min={new Date().toISOString().slice(0, 10)} value={bulkPick.date} onChange={(ev) => setBulkPick((b) => ({ ...b, date: ev.target.value }))} style={{ ...inputStyle, width: "100%" }} /></Field>
              <Field label="DEADLINE · TIME *"><input type="time" value={bulkPick.time} onChange={(ev) => setBulkPick((b) => ({ ...b, time: ev.target.value }))} style={{ ...inputStyle, width: "100%" }} /></Field>
            </div>
            <div style={{ fontSize: 11.5, color: "#64748B" }}>Candidates who already have an exam get this one instead, with the new deadline. Each candidate gets an in-app notice and email.</div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Btn kind="ghost" onClick={() => setBulkPick(null)}>Cancel</Btn>
              <Btn kind="gold" disabled={busy || !bulkPick.examId} onClick={confirmBulk}>Allocate to {tickedIds.length}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {reallocateFor && (() => {
        const selectedExamObj = methodExams.find((ex) => ex._id === reallocateExamId) || methodExams[0] || exams[0] || null;
        const activeMethod = reallocMethod || (EXAM_METHODS.find((m) => m.match(selectedExamObj?.source))?.key) || "library";
        const activeMeta = EXAM_TILE_META.find((t) => t.key === activeMethod) || EXAM_TILE_META[0];
        const activeMethodLabel = activeMeta.title;
        const currentExamVal = methodExams.some((ex) => ex._id === reallocateExamId) ? reallocateExamId : (methodExams[0]?._id || "");
        const pickedExamObj = methodExams.find((ex) => ex._id === currentExamVal) || null;
        const setDaysFromNow = (days) => {
          const d = new Date(Date.now() + days * 86400000);
          setReallocateDate(d.toISOString().slice(0, 10));
          if (!reallocateTime) setReallocateTime("20:00");
        };
        return (
          <Modal
            title={`${reallocateFor.exam?.allocatedAt ? "Exam Re-Allocation" : "Allocate Exam"} · ${reallocateFor.candidate?.name}`}
            onClose={() => setReallocateFor(null)}
            width={680}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 12px", borderRadius: 12, background: reallocateFor.exam?.allocatedAt ? "#FFFBEB" : "#EFF6FF", border: `1px solid ${reallocateFor.exam?.allocatedAt ? "#FDE68A" : "#BFDBFE"}`, fontSize: 12.5, color: reallocateFor.exam?.allocatedAt ? "#92400E" : "#1E3A8A" }}>
                <span style={{ marginTop: 1, flex: "none" }}><SvgIcon name={reallocateFor.exam?.allocatedAt ? "refresh" : "sparkles"} size={16} /></span>
                <span>
                  {reallocateFor.exam?.allocatedAt
                    ? `Re-allocating resets ${reallocateFor.candidate?.name}'s current attempt and sends a fresh invite with the new deadline.`
                    : `Pick a method, choose or customize the exam, and set a deadline for ${reallocateFor.candidate?.name}.`}
                </span>
              </div>

              <div>
                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.06em", color: "#64748B", textTransform: "uppercase", marginBottom: 8 }}>Exam method</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                  {EXAM_TILE_META.map((t) => {
                    const matcher = EXAM_METHODS.find((m) => m.key === t.key);
                    const count = matcher ? exams.filter((ex) => matcher.match(ex.source)).length : 0;
                    const on = activeMethod === t.key;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => {
                          setReallocMethod(t.key);
                          const first = matcher ? exams.find((ex) => matcher.match(ex.source)) : null;
                          setReallocateExamId(first?._id || "");
                        }}
                        style={{
                          textAlign: "left",
                          cursor: "pointer",
                          font: "inherit",
                          borderRadius: 12,
                          padding: "11px 12px",
                          border: on ? `2px solid ${t.border}` : "1px solid #E2E8F0",
                          borderTop: `3px solid ${on ? t.border : t.accent}`,
                          background: on ? t.bgOn : "#FFFFFF",
                          boxShadow: on ? "0 8px 18px -12px rgba(15,23,42,0.28)" : "0 1px 2px rgba(15,23,42,0.04)",
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          transition: "all 0.15s ease",
                        }}
                      >
                        <span style={{ width: 32, height: 32, borderRadius: 9, background: t.iconBg, color: t.accent, display: "grid", placeItems: "center", flex: "none" }}>
                          <SvgIcon name={t.icon} size={16} />
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 800, fontSize: 13, color: "#0F172A", lineHeight: 1.2 }}>{t.title}</div>
                          <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{t.desc}</div>
                        </div>
                        <Pill bg={on ? t.iconBg : "#F1F5F9"} color={on ? t.accent : "#475569"}>{count}</Pill>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                <Field label={`SELECT ${activeMethodLabel.toUpperCase()} EXAM`}>
                  <select
                    value={currentExamVal}
                    onChange={(e) => setReallocateExamId(e.target.value)}
                    style={{ ...inputStyle, width: "100%", background: "#fff" }}
                  >
                    {methodExams.length === 0 ? (
                      <option value="">No exam for {activeMethodLabel} yet — create one below</option>
                    ) : methodExams.map((ex) => (
                      <option key={ex._id} value={ex._id}>
                        {ex.title} ({ex.durationMin} min, {ex.cutoffPct}% cutoff)
                      </option>
                    ))}
                  </select>
                </Field>
                {pickedExamObj && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <Pill bg={activeMeta.iconBg} color={activeMeta.accent}>{examModeLabel(pickedExamObj.source)}</Pill>
                    <Pill bg="#fff" color="#334155">{pickedExamObj.questionCount ? `${pickedExamObj.questionCount} questions` : "Auto / external"}</Pill>
                    <Pill bg="#fff" color="#334155">{pickedExamObj.durationMin} min</Pill>
                    <Pill bg="#DCFCE7" color="#166534">{pickedExamObj.cutoffPct}% cutoff</Pill>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setReallocDetails((v) => !v)}
                  style={{
                    alignSelf: "flex-start",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "6px 11px",
                    borderRadius: 8,
                    border: `1px solid ${reallocDetails ? activeMeta.border : "#CBD5E1"}`,
                    background: reallocDetails ? activeMeta.iconBg : "#fff",
                    color: reallocDetails ? activeMeta.accent : "#1E3A8A",
                    fontWeight: 800,
                    cursor: "pointer",
                    fontSize: 12,
                  }}
                >
                  <SvgIcon name="settings" size={13} />
                  {reallocDetails ? `Hide ${activeMethodLabel} builder & saved list ▴` : `Manage ${activeMethodLabel} exams & questions ▾`}
                </button>
                {reallocDetails && (
                  <div style={{ borderTop: "1px dashed #CBD5E1", paddingTop: 10, maxHeight: 420, overflowY: "auto" }}>
                    <ExamsTab data={data} act={act} busy={busy} onlyMethod={activeMethod} onSelectExam={(id) => { setReallocateExamId(id); setReallocDetails(false); }} />
                  </div>
                )}
              </div>

              <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 12, padding: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.06em", color: "#64748B", textTransform: "uppercase" }}>Completion deadline</span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {[[1, "Tomorrow"], [3, "+3 days"], [7, "+1 week"]].map(([d, lbl]) => (
                      <button key={d} type="button" onClick={() => setDaysFromNow(d)} style={{ padding: "3px 9px", borderRadius: 999, border: "1px solid #CBD5E1", background: "#fff", color: "#334155", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{lbl}</button>
                    ))}
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <Field label="DATE *">
                    <input
                      type="date"
                      value={reallocateDate}
                      min={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => setReallocateDate(e.target.value)}
                      style={{ ...inputStyle, width: "100%", background: "#fff" }}
                    />
                  </Field>
                  <Field label="TIME *">
                    <input
                      type="time"
                      value={reallocateTime}
                      onChange={(e) => setReallocateTime(e.target.value)}
                      style={{ ...inputStyle, width: "100%", background: "#fff" }}
                    />
                  </Field>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
                <Btn kind="ghost" onClick={() => setReallocateFor(null)}>Cancel</Btn>
                <Btn kind="gold" disabled={busy || !currentExamVal} onClick={handleConfirmReallocate}>
                  {reallocateFor.exam?.allocatedAt ? "Confirm Re-Allocation" : "Allocate Exam"}
                </Btn>
              </div>
            </div>
          </Modal>
        );
      })()}
    </>
  );
}

function PanelHandledBanner({ round, detail }) {
  return (
    <div style={{ background: "#EFF6FF", border: "1px solid #BFDBFE", color: "#1E3A8A", borderRadius: 10, padding: "12px 16px", marginBottom: 14, fontSize: 12.5, lineHeight: 1.5 }}>
      <strong style={{ display: "block", marginBottom: 2 }}>Handled by Panel Members · Admin view is read-only for evaluations</strong>
      {detail || `${round} interviews and evaluations are handled by Panel Members from their Panel Dashboard.`}
    </div>
  );
}

// ---------------------------------------------------------------- 4. Technical round
function TechnicalTab({ data, byStage, sel, toggle, toggleAll, selIds, act, busy, jobId, reload }) {
  const list = byStage.technical || [];
  const jobDefaultMode = (data.jobs || []).find((j) => j.jobId === jobId)?.interviewMode || data.setup?.interviewMode;
  const [mode, setMode] = useState(jobDefaultMode === "offline" ? "offline" : "virtual");
  // The path is sent only when the admin picks it here. Otherwise every candidate follows the interview mode set on their own job post,
  // so a job posted as Online is never turned into a walk-in by the company-wide default.
  const [modeTouched, setModeTouched] = useState(false);
  useEffect(() => {
    const jm = (data.jobs || []).find((j) => j.jobId === jobId)?.interviewMode || data.setup?.interviewMode;
    setMode(jm === "offline" ? "offline" : "virtual");
    setModeTouched(false);
  }, [jobId, data.jobs, data.setup?.interviewMode]);
  const [when, setWhen] = useState("");
  const [scoring, setScoring] = useState(null);
  const [outcomeFor, setOutcomeFor] = useState(null);
  const [resched, setResched] = useState(null); // { app, when, link, mode }
  const saveResched = async () => {
    const r = resched;
    if (!r.when || new Date(r.when) <= new Date()) { toast("Set a future date and time.", "!"); return; }
    if (r.mode === "virtual" && !/^https?:\/\/\S+$/i.test(r.link.trim())) { toast("Paste the meeting link starting with https://", "!"); return; }
    const ok = await act(() => companyApi.put(`/company/hiring/applications/${r.app.id}/technical-reschedule`, { scheduledAt: toIso(r.when), mode: r.mode, ...(r.mode === "virtual" ? { meetingLink: r.link.trim() } : { address: r.address.trim() }) }), "Interview rescheduled - candidate notified.");
    if (ok) setResched(null);
  };
  const panels = data.setup?.panels || [];
  const unassigned = list.filter((a) => !a.technical?.panelId);
  const pendingIds = selIds.filter((id) => unassigned.some((a) => a.id === id));
  const toast = useToast();
  const allocate = (ids) => {
    if (when && new Date(when) <= new Date()) { toast("Set a future interview date and time (or leave blank for panel to schedule).", "!"); return; }
    return openPreview(ids);
  };
  const [preview, setPreview] = useState(null); // { ids, items, panels, assign }
  const openPreview = async (ids) => {
    try {
      const r = await companyApi.post("/company/hiring/technical/preview", { jobId, ...(ids ? { applicationIds: ids } : {}) });
      setPreview({ ids, items: r.data.items, panels: r.data.panels, assign: Object.fromEntries(r.data.items.map((i) => [i.id, i.panelId])) });
    } catch (e) {
      toast(errMsg(e, "Could not preview the allocation."), "!");
    }
  };
  const confirmPreview = async () => {
    const ids = preview.items.map((i) => i.id);
    const r = await allocateNow(ids, preview.assign);
    if (r) setPreview(null);
  };
  const allocateNow = (ids, assignments) => act(() => companyApi.post("/company/hiring/technical/allocate", { ...(modeTouched ? { mode } : {}), ...(when ? { scheduledAt: toIso(when) } : {}), ...(assignments ? { assignments } : {}), jobId, ...(ids ? { applicationIds: ids } : {}) }), (r) => `${r.allocated} candidate${r.allocated === 1 ? "" : "s"} routed to specialty panels.`);

  // panel load summary
  const load = {};
  list.forEach((a) => { if (a.technical?.panelName) load[a.technical.panelName] = (load[a.technical.panelName] || 0) + 1; });

  return (
    <>
      <PanelHandledBanner round="Technical round" detail="Panel Members conduct technical interviews and submit scores from their Panel Dashboard. Admin can assign panels and schedule interviews here; scoring is read-only." />
      {unassigned.length > 0 && (
        <div
          style={{
            background: "#ECFDF5",
            border: "1px solid #A7F3D0",
            borderRadius: 10,
            padding: "14px 18px",
            marginBottom: 16,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <Icon name="target" size={24} />
            <div>
              <strong style={{ color: "#065F46", fontSize: 14 }}>
                {unassigned.length} candidate{unassigned.length === 1 ? "" : "s"} cleared Round 1 assessment!
              </strong>
              <div style={{ fontSize: 12, color: "#047857", marginTop: 2 }}>
                Their exam results are verified and ready for Round 2 (Technical Interview). Allocate to panels below — the Panel Member adds the Zoom link from their Panel Dashboard.
              </div>
            </div>
          </div>
        </div>
      )}
      <Card title={`Technical round · ${list.length} candidate${list.length === 1 ? "" : "s"}`}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <Field label="PATH">
            <div style={{ display: "flex", gap: 6 }}>
              {[["virtual", "Virtual"], ["offline", "Offline / walk-in"]].map(([k, l]) => (
                <button key={k} type="button" onClick={() => { setMode(k); setModeTouched(true); }} style={{ ...inputStyle, cursor: "pointer", fontWeight: 800, background: mode === k ? "var(--navy)" : "#fff", color: mode === k ? "#fff" : "#334155" }}>{l}</button>
              ))}
            </div>
          </Field>
          <Field label="DATE & TIME (OPTIONAL · PANEL CAN SET)"><input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} style={inputStyle} /></Field>
          <Btn kind="navy" disabled={busy || unassigned.length === 0 || panels.length === 0} onClick={() => (pendingIds.length ? allocate(pendingIds) : allocate())}>{pendingIds.length ? `Preview & allocate selected (${pendingIds.length})` : `Preview & allocate all ${unassigned.length}`} →</Btn>
        </div>
        {!modeTouched && <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 8 }}>Each candidate follows the interview mode on their job post (Online or Offline). Pick a path above only to override it for this allocation.</div>}
        {panels.length === 0 && <div style={{ fontSize: 12, color: "#B45309", marginTop: 8 }}>Add your interview panels under Setup first.</div>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          {panels.map((p) => <Pill key={p._id} bg="#EDE9FE" color="#6D28D9">{p.name}: {load[p.name] || 0} candidate{(load[p.name] || 0) === 1 ? "" : "s"} · {(p.members || []).map((m) => m.name).join(", ") || "no members"}</Pill>)}
        </div>
        <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 8 }}>Allocate candidates to panel members here; the Panel Member adds the Zoom / meeting link from their Panel Dashboard (which updates this view and notifies the candidate automatically).</div>
      </Card>
      <Card>
        <Table head={[<input key="c" type="checkbox" checked={unassigned.length > 0 && unassigned.every((a) => sel[a.id])} disabled={unassigned.length === 0} onChange={() => toggleAll(unassigned)} />, "CANDIDATE", "PANEL / INTERVIEWER", "PATH / JOIN", "PANEL SCORES", "ACTIONS"]} empty="Candidates who clear Round 1 appear here.">
          {list.map((a) => {
            const t = a.technical;
            return (
              <tr key={a.id}>
                <td style={td}>{t?.panelId ? null : <input type="checkbox" checked={!!sel[a.id]} onChange={() => toggle(a.id)} />}</td>
                {nameCell(a)}
                <td style={td}>{t?.panelName ? <><strong>{t.panelName}</strong><div style={{ fontSize: 10.5, color: "#64748B" }}>{(t.members || []).join(", ")}</div>
                  {!t.interviewCompletedAt && !(t.scores || []).length && (panels.length > 1 || (panels.length === 1 && !panels.some((p) => p._id === t.panelId))) && (
                    <select value={panels.some((p) => p._id === t.panelId) ? t.panelId : ""} disabled={busy} onChange={(e) => act(() => companyApi.put(`/company/hiring/applications/${a.id}/technical-panel`, { panelId: e.target.value }), (r) => r.unchanged ? "Panel unchanged." : `Moved to ${r.panelName}.`)} style={{ ...inputStyle, marginTop: 4, padding: "3px 6px", fontSize: 11 }} aria-label="Change panel">
                      {/* this panel was removed in Setup: do not show another panel as if it were the current one */}
                      {!panels.some((p) => p._id === t.panelId) && <option value="" disabled>Change panel</option>}
                      {panels.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                    </select>
                  )}</> : <Pill bg="#FEF3C7" color="#92400E">Not allocated</Pill>}{!t?.interviewCompletedAt && !(t?.scores || []).length && <div style={{ marginTop: 6 }}><PanelInterviewerPicker appId={a.id} stage="technical" compact /></div>}</td>
                <td style={td}>
                  {t?.mode !== "offline" && (t?.mode === "virtual" || t?.meetingLink || t?.panelId) && (
                    <>
                      <Pill bg="#DBEAFE" color="#1D4ED8">Virtual</Pill>
                      <div style={{ fontSize: 11, marginTop: 4 }}>
                        {(a.stage !== "technical" || t.interviewCompletedAt || (t.scores || []).length)
                          ? <span style={{ color: "#94A3B8", fontWeight: 700 }}>Meeting closed</span>
                          : t.meetingLink
                            ? (
                              <>
                                <a href={t.meetingLink} target="_blank" rel="noreferrer" style={{ color: "#1D4ED8", fontWeight: 800 }}>Join room →</a>
                                <div style={{ fontSize: 10.5, color: "#475569", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 2 }} title={t.meetingLink}>{t.meetingLink}</div>
                              </>
                            )
                            : <span style={{ color: "#B45309", fontWeight: 700 }}>Awaiting panel Zoom link</span>}
                      </div>
                      <div style={{ fontSize: 11, marginTop: 4 }}>{(t.joinedAt || t.attendanceMarkedAt) ? <span style={{ color: "#166534" }}>{t.joinedAt ? `candidate joined ${fmtDate(t.joinedAt)}` : "attendance recorded"}</span> : ((a.stage !== "technical" || t.interviewCompletedAt || (t.scores || []).length) ? null : <span style={{ color: "#B45309" }}>not joined yet</span>)}</div>
                    </>
                  )}
                  {t?.mode === "offline" && <><Pill bg="#FEF3C7" color="#92400E">Offline</Pill><div style={{ fontSize: 11, marginTop: 4 }}>Code <strong>{t.checkinToken}</strong> · {t.checkedInAt ? <span style={{ color: "#166534" }}>checked in {fmtDate(t.checkedInAt)}</span> : <button type="button" onClick={() => act(() => companyApi.post(`/company/hiring/applications/${a.id}/checkin`), "Checked in.")} style={{ background: "none", border: "none", color: "#1D4ED8", fontWeight: 800, cursor: "pointer", padding: 0 }}>mark arrived</button>}</div></>}
                  {t?.mode === "offline" && t.office && <div style={{ fontSize: 10.5, color: "#475569", maxWidth: 220 }}>{t.office}</div>}
                  {t?.scheduledAt && <div style={{ fontSize: 10.5, color: "#64748B" }}>{fmtDate(t.scheduledAt)}</div>}
                </td>
                <td style={td}>{(t?.scores || []).length ? <><strong>{t.avgScore}%</strong> avg<div style={{ fontSize: 10.5, color: "#64748B" }}>{t.scores.map((s) => `${s.member} ${s.pct}%`).join(" · ")}</div></> : "—"}</td>
                <td style={td}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    {t?.interviewCompletedAt && <Pill bg="#DCFCE7" color="#166534">Interview completed</Pill>}
                    <Btn small kind="navy" onClick={() => setScoring(a)}>View / fallback scorecard</Btn>
                    <Btn small kind="ghost" onClick={() => setOutcomeFor(a)}>Outcome</Btn>
                    <Btn small kind="ghost" disabled={busy} onClick={() => { const r = window.prompt(`Place ${a.candidate.name} on hold? Optional reason:`, ""); if (r !== null) act(() => companyApi.post(`/company/hiring/applications/${a.id}/hold`, { reason: r }), `${a.candidate.name} placed on hold.`); }}>Hold</Btn>
                    {t?.panelId && !t.interviewCompletedAt && !(t.scores || []).length && <Btn small kind="ghost" onClick={() => setResched({ app: a, mode: t.mode || "virtual", link: t.meetingLink || "", address: t.office || data.setup?.officeAddress || "", when: toLocalInput(t.scheduledAt) })}>Reschedule</Btn>}
                    <ChangeJobButton app={a} toast={toast} reload={reload} />
                  </div>
                  {a.interviewOutcome && <div style={{ marginTop: 4 }}><Pill bg="#FEF3C7" color="#92400E">{OUTCOME_LABELS[a.interviewOutcome]}</Pill></div>}
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>
      {preview && (
        <Modal title={`Review panel allocation · ${preview.items.length} candidate${preview.items.length === 1 ? "" : "s"}`} onClose={() => setPreview(null)} width={720}>
          <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 10 }}>
            Candidates are matched to the specialty panel that fits their profile, skipping panels that are full. Change any panel below, then confirm. Nothing is sent to candidates until you confirm.
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {preview.panels.map((p) => {
              const now = Object.values(preview.assign).filter((id) => id === p.id).length + p.load;
              const over = p.capacity > 0 && now > p.capacity;
              return <Pill key={p.id} bg={over ? "#FEE2E2" : "#EDE9FE"} color={over ? "#B91C1C" : "#6D28D9"}>{p.name}: {now}{p.capacity > 0 ? `/${p.capacity}` : ""}{over ? " · over capacity" : ""}</Pill>;
            })}
          </div>
          <div style={{ maxHeight: 360, overflowY: "auto", border: "1px solid #E2E8F0", borderRadius: 10 }}>
            {preview.items.map((i) => (
              <div key={i.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 12px", borderTop: "1px solid #F1F5F9" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{i.name}</div>
                  <div style={{ fontSize: 11, color: i.overCapacity ? "#B91C1C" : "#64748B" }}>{i.specialty ? `${i.specialty} · ` : ""}{i.reason}</div>
                </div>
                <select value={preview.assign[i.id] || ""} onChange={(e) => setPreview((pv) => ({ ...pv, assign: { ...pv.assign, [i.id]: e.target.value } }))} style={{ ...inputStyle, width: 200 }}>
                  {preview.panels.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <Btn kind="green" disabled={busy} onClick={confirmPreview}>Confirm &amp; notify candidates</Btn>
            <Btn kind="ghost" onClick={() => setPreview(null)}>Cancel</Btn>
          </div>
        </Modal>
      )}
      {resched && (
        <Modal title={`Reschedule · ${resched.app.candidate?.name || "Candidate"}`} onClose={() => setResched(null)} width={480}>
          <Field label="NEW DATE & TIME"><input type="datetime-local" value={resched.when} onChange={(e) => setResched({ ...resched, when: e.target.value })} style={inputStyle} /></Field>
          <Field label="INTERVIEW TYPE"><select value={resched.mode} onChange={(e) => setResched({ ...resched, mode: e.target.value })} style={{ ...inputStyle, width: "100%" }}><option value="offline">Direct Walk-in</option><option value="virtual">Virtual</option></select></Field>
          {resched.mode === "offline" && <Field label="ADDRESS"><input value={resched.address} maxLength={300} onChange={(e) => setResched({ ...resched, address: e.target.value })} style={{ ...inputStyle, width: "100%" }} /></Field>}
          {resched.mode === "virtual" && <Field label="MEETING LINK"><input value={resched.link} onChange={(e) => setResched({ ...resched, link: e.target.value })} style={{ ...inputStyle, width: "100%" }} /></Field>}
          <div style={{ fontSize: 12, color: "#64748B", margin: "8px 0" }}>The candidate gets a notification and email with the new details.</div>
          <div style={{ display: "flex", gap: 8 }}><Btn kind="green" disabled={busy} onClick={saveResched}>Save &amp; notify</Btn><Btn kind="ghost" onClick={() => setResched(null)}>Cancel</Btn></div>
        </Modal>
      )}
      {scoring && <ScorecardModal app={scoring} setup={data.setup} onClose={() => setScoring(null)} act={act} busy={busy} />}
      {outcomeFor && <OutcomeModal app={outcomeFor} onClose={() => setOutcomeFor(null)} act={act} busy={busy} />}
    </>
  );
}

const OUTCOME_LABELS = {
  rescheduled: "Rescheduled",
  cancelled: "Cancelled",
  candidate_no_show: "Candidate no-show",
  employer_no_show: "Employer no-show",
};

// Records that a scheduled interview did not go ahead as planned. Shows on the candidate, academy and college dashboards.
function OutcomeModal({ app, onClose, act, busy }) {
  const [outcome, setOutcome] = useState("rescheduled");
  const [note, setNote] = useState("");
  const [newTime, setNewTime] = useState("");
  const save = async (clear) => {
    const r = await act(
      () => companyApi.put(`/company/applications/${app.id}/interview-outcome`, clear ? { outcome: "clear" } : { outcome, note, newTime: outcome === "rescheduled" ? newTime : undefined }),
      clear ? "Interview outcome cleared." : "Interview outcome saved - the candidate has been notified."
    );
    if (r) onClose();
  };
  return (
    <Modal title={`Interview outcome · ${app.candidate.name}`} onClose={onClose} width={440}>
      <div style={{ display: "grid", gap: 12 }}>
        <Field label="WHAT HAPPENED?">
          <select value={outcome} onChange={(e) => setOutcome(e.target.value)} style={inputStyle}>
            {Object.entries(OUTCOME_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        {outcome === "rescheduled" && <Field label="NEW DATE & TIME *"><input type="datetime-local" value={newTime} onChange={(e) => setNewTime(e.target.value)} style={inputStyle} /></Field>}
        <Field label="NOTE (OPTIONAL)"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} style={inputStyle} placeholder="Reason, shared with the candidate" /></Field>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
          {app.interviewOutcome && <Btn kind="ghost" disabled={busy} onClick={() => save(true)}>Clear outcome</Btn>}
          <Btn kind="gold" disabled={busy || (outcome === "rescheduled" && !newTime)} onClick={() => save(false)}>Save outcome</Btn>
        </div>
      </div>
    </Modal>
  );
}

function ScorecardModal({ app, setup, onClose, act, busy }) {
  const [fresh, setFresh] = useState(app.technical);
  const [fallbackMode, setFallbackMode] = useState(false);
  const critList = setup?.scorecardCriteria?.length ? setup.scorecardCriteria : ["Technical knowledge", "Coding accuracy", "Problem solving", "Communication"];
  const [fbScores, setFbScores] = useState(() => Object.fromEntries(critList.map((c) => [c, 5])));
  const [fbNotes, setFbNotes] = useState("");
  const attended = Boolean(fresh?.joinedAt || fresh?.checkedInAt || fresh?.attendanceMarkedAt);
  const interviewDone = Boolean(fresh?.interviewCompletedAt);
  const canScore = attended && interviewDone;
  const markAttended = async () => {
    if (!window.confirm(`Confirm that ${app.candidate.name} attended the interview? This is recorded in the audit trail.`)) return;
    const r = await act(() => companyApi.post(`/company/hiring/applications/${app.id}/mark-attended`), "Attendance recorded.");
    if (r?.technical) setFresh(r.technical);
  };
  const markCompleted = async () => {
    if (!window.confirm(`Confirm that the technical interview with ${app.candidate.name} has finished?`)) return;
    const r = await act(() => companyApi.post(`/company/hiring/applications/${app.id}/interview-complete`), "Interview marked completed.");
    if (r?.technical) setFresh(r.technical);
  };
  const saveFallbackScore = async () => {
    const r = await act(() => companyApi.post(`/company/hiring/applications/${app.id}/technical-score`, {
      memberName: "Admin (Fallback)",
      mode: "sliders",
      scores: fbScores,
      notes: fbNotes,
    }), "Admin fallback score saved.");
    if (r?.technical) { setFresh(r.technical); setFbNotes(""); }
  };
  const [selReason, setSelReason] = useState(fresh?.reasonType === "selection" ? fresh.decisionReason || "" : "");
  const [rejReason, setRejReason] = useState(fresh?.reasonType === "rejection" ? fresh.decisionReason || "" : "");
  const [reasonMsg, setReasonMsg] = useState("");
  const finish = async (decision) => {
    const rejecting = decision === "reject";
    const reason = (rejecting ? rejReason : selReason).trim();
    if (reason.length < 5) { setReasonMsg(rejecting ? "Please record the reason of rejection." : "Please record the reason of selection."); return; }
    setReasonMsg("");
    const cut = setup?.technicalCutoffPct || 60;
    if (!rejecting && Number(fresh?.avgScore) < cut && !window.confirm(`The panel average (${fresh.avgScore}%) is below the pass mark (${cut}%). Select this candidate anyway?`)) return;
    const r = await act(
      () => companyApi.post(`/company/hiring/applications/${app.id}/technical-complete`, { decision: rejecting ? "reject" : "pass", reason, notes: fresh?.consensusNotes }),
      rejecting ? "Candidate rejected." : "Saved - moved to the next round."
    );
    if (r) onClose();
  };

  return (
    <Modal title={`Technical feedback · ${app.candidate.name}`} onClose={onClose} width={620}>
      <div style={{ fontSize: 12, color: "#64748B", marginBottom: 12 }}>
        {app.technical?.panelName || "Technical Panel"} · {app.technical?.mode || "virtual"} · scores submitted by Panel Members are read-only here.
      </div>
      <ReferrerBadge referral={app.referral} style={{ marginBottom: 10 }} />
      <PanelHandledBanner round="Technical round" detail="Panel Members normally handle zoom links, technical scoring, and moving to HR from their Panel Dashboard. If a panel member is unavailable, tick the fallback option below." />
      <label style={{ display: "flex", alignItems: "center", gap: 8, background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8, padding: "8px 12px", fontSize: 12.5, fontWeight: 700, color: "#92400E", marginBottom: 12, cursor: "pointer" }}>
        <input type="checkbox" checked={fallbackMode} onChange={(e) => setFallbackMode(e.target.checked)} />
        Panel member unavailable — score &amp; manage this round as Admin
      </label>

      {!fallbackMode && (fresh?.scores || []).length === 0 ? (
        <div style={{ background: "#FEF3C7", border: "1px solid #FCD34D", color: "#92400E", borderRadius: 8, padding: "12px 14px", fontSize: 12.5, marginBottom: 12 }}>
          <strong>Awaiting panel evaluation.</strong> No panel member has submitted technical feedback yet (or enable Admin fallback above if the panel member is unavailable).
        </div>
      ) : ((fresh?.scores || []).length > 0 || fallbackMode) && !canScore && (
        <div style={{ background: "#EFF6FF", border: "1px solid #BFDBFE", color: "#1E40AF", borderRadius: 8, padding: "10px 12px", fontSize: 12.5, marginBottom: 12 }}>
          <strong>{fallbackMode ? "Step 1 · Attendance & completion" : "Panel evaluation recorded."}</strong> Confirm interview attendance and completion before advancing or scoring.
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            {!attended && <Btn small kind="navy" disabled={busy} onClick={markAttended}>Confirm attended</Btn>}
            {attended && !interviewDone && <Btn small kind="green" disabled={busy} onClick={markCompleted}>Confirm interview completed</Btn>}
          </div>
        </div>
      )}
      {fallbackMode && (
        <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: 10, padding: 12, marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: "#0F172A", marginBottom: 8 }}>ADMIN FALLBACK SCORING (PANEL UNAVAILABLE)</div>
          {critList.map((c) => (
            <div key={c} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <div style={{ flex: 1, fontSize: 12.5, fontWeight: 700 }}>{c}</div>
              <input type="range" min="0" max="10" value={fbScores[c] ?? 5} onChange={(e) => setFbScores((s) => ({ ...s, [c]: Number(e.target.value) }))} style={{ width: 170 }} />
              <strong style={{ width: 26, textAlign: "right" }}>{fbScores[c] ?? 5}</strong>
            </div>
          ))}
          <Field label="NOTES"><textarea value={fbNotes} onChange={(e) => setFbNotes(e.target.value)} rows={2} placeholder="Evaluation notes..." style={{ ...inputStyle, width: "100%" }} /></Field>
          <div style={{ marginTop: 8 }}>
            <Btn kind="navy" disabled={busy || !canScore} onClick={saveFallbackScore}>Save score as Admin (Fallback)</Btn>
            {!canScore && <span style={{ marginLeft: 8, fontSize: 11.5, color: "#B45309" }}>Confirm attendance &amp; interview completion above first.</span>}
          </div>
        </div>
      )}
      {(fresh?.scores || []).length > 0 && (
        <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: 10, marginBottom: 12, fontSize: 12 }}>
          {fresh.scores.map((s) => (
            <div key={s.member} style={{ marginBottom: 6 }}>
              <strong>{s.member}</strong> · {s.pct}%{s.notes ? ` — ${s.notes}` : ""}
              {Object.keys(s.criteria || {}).length > 0 && (
                <details style={{ marginTop: 3 }}>
                  <summary style={{ cursor: "pointer", color: "#2563EB", fontWeight: 700 }}>
                    {s.mode === "checklist" ? "View yes / no checklist" : s.mode === "qa" ? "View questions & answers" : "View criteria scores"}
                  </summary>
                  <div style={{ marginTop: 4, paddingLeft: 8, borderLeft: "2px solid #E2E8F0" }}>
                    {Object.entries(s.criteria).map(([k, v], i) => {
                      const qa = s.mode === "qa" ? (s.qa || [])[i] : null;
                      return (
                        <div key={k} style={{ marginBottom: 3 }}>
                          {k}: <strong>{s.mode === "checklist" ? (Number(v) >= 5 ? "Correct (1)" : "Wrong (0)") : `${v}/10`}</strong>
                          {qa && qa.note ? <div style={{ color: "#475569" }}>Candidate answered: {qa.note}</div> : null}
                        </div>
                      );
                    })}
                  </div>
                </details>
              )}
            </div>
          ))}
          <div style={{ marginTop: 6, fontWeight: 800, color: "#0F172A" }}>
            Panel average: {fresh.avgScore}% (pass mark {setup?.technicalCutoffPct || 60}%)
          </div>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
        <Field label="REASON OF SELECTION (REQUIRED TO PROCEED)"><textarea rows={2} value={selReason} onChange={(e) => setSelReason(e.target.value)} placeholder="Why is this candidate moving forward?" style={{ ...inputStyle, width: "100%" }} /></Field>
        <Field label="REASON OF REJECTION (REQUIRED TO REJECT)"><textarea rows={2} value={rejReason} onChange={(e) => setRejReason(e.target.value)} placeholder="Why is this candidate not moving forward?" style={{ ...inputStyle, width: "100%" }} /></Field>
      </div>
      {reasonMsg && <div style={{ marginBottom: 8, fontSize: 12, color: "#B91C1C", fontWeight: 700 }}>{reasonMsg}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        <Btn kind="gold" disabled={busy || !canScore || !(fresh?.scores || []).length} onClick={() => finish("pass")}>
          Save &amp; proceed to HR
        </Btn>
        <Btn kind="red" disabled={busy || !canScore || !(fresh?.scores || []).length} onClick={() => finish("reject")}>
          Reject
        </Btn>
      </div>
      <div style={{ fontSize: 11, color: "#64748B", marginTop: 8 }}>
        Every decision needs its reason. The candidate is notified automatically either way.
      </div>
    </Modal>
  );
}

// Take a held candidate back into the pipeline (or close the hold)
function HoldActions({ app, act, busy }) {
  const move = (to, label) => {
    const note = to === "rejected" ? (window.prompt("Reason for rejecting (shared with the candidate, optional):", "") ?? null) : "";
    if (note === null) return;
    if (to !== "rejected" && !window.confirm(`${label} for ${app.candidate.name}?`)) return;
    act(() => companyApi.post(`/company/hiring/applications/${app.id}/reconsider`, { to, note }), `${app.candidate.name}: ${label.toLowerCase()}.`);
  };
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      <Btn small kind="ghost" disabled={busy} onClick={() => move("technical", "Resume Technical round")}>Resume Technical</Btn>
      <Btn small kind="navy" disabled={busy} onClick={() => move("hr", "Resume HR round")}>Resume HR round</Btn>
      <Btn small kind="green" disabled={busy} onClick={() => move("approval", "Send to approval")}>Send to approval</Btn>
      <Btn small kind="red" disabled={busy} onClick={() => move("rejected", "Reject")}>Reject</Btn>
    </div>
  );
}

// ---------------------------------------------------------------- 5. HR round
// The HR executive joins the interview room once the candidate is in it; joining starts the clock the admin sees as the duration.
function HrJoin({ a, act, busy }) {
  const iv = a.hr?.interview || {};
  const mine = (a.interviewTimes || []).find((x) => x.round === "hr" && x.memberId === String(a.hr?.hrId || ""));
  const go = (action, ok) => act(() => companyApi.post(`/company/hiring/applications/${a.id}/interview-timer`, { action }), ok);
  return (
    <JoinRoom
      link={iv.meetingLink} mode={iv.mode} scheduledAt={iv.scheduledAt} candidateJoinedAt={a.hr?.joinedAt || iv.joinedAt} time={mine} busy={busy}
      onJoin={() => { go("join"); }} onStart={() => go("start", "Interview started.")}
      onEnd={() => window.confirm(`End the interview with ${a.candidate.name}? This records its duration.`) && go("end", "Interview ended.")}
    />
  );
}

function HrTab({ data, byStage, act, busy, jobId, isHr = false, toast, reload }) {
  const list = byStage.hr || [];
  const [form, setForm] = useState(null);
  const [allocOpen, setAllocOpen] = useState(false);
  const hrLogins = data.hrLogins || [];
  const useLogins = hrLogins.length > 0;
  const unassigned = list.filter((a) => !a.hr?.hrId);
  const load = {};
  list.forEach((a) => { if (a.hr?.hrName) load[a.hr.hrName] = (load[a.hr.hrName] || 0) + 1; });
  return (
    <>
      <Card title={`HR round · ${list.length} candidate${list.length === 1 ? "" : "s"}`} right={isHr ? null : (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {useLogins && <Btn kind="navy" small disabled={busy || unassigned.length === 0} onClick={() => setAllocOpen(true)}>Review and confirm allocation ({unassigned.length})</Btn>}
          <Btn kind="gold" small disabled={busy || unassigned.length === 0} onClick={() => act(() => companyApi.post("/company/hiring/hr/allocate", { jobId }), (r) => `${r.assigned} candidate(s) assigned to HRs.`)}>Auto-assign {unassigned.length} by city / specialty</Btn>
        </div>
      )}>
        {useLogins && !isHr && <div style={{ fontSize: 12, color: "#475569", marginBottom: 8 }}>Allocation mode: <strong>{modeLabel(data.setup?.hrAllocMode)}</strong>. Change it in Setup.</div>}
        {isHr && <div style={{ fontSize: 12, color: "#475569", marginBottom: 8 }}>These are the candidates allocated to you. Schedule the interview, fill in the HR scorecard and confirm Hire, Hold or Reject. Then go to Offer approvals.</div>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {useLogins && !isHr && hrLogins.map((h) => <Pill key={h.id} bg="#FEF3C7" color="#92400E">{h.name}{h.city ? ` · ${h.city}` : ""}: {h.load}{h.limit ? ` of ${h.limit}` : ""}</Pill>)}
          {!useLogins && !isHr && (data.setup?.hrs || []).map((h) => <Pill key={h._id} bg="#FEF3C7" color="#92400E">{h.name}{h.city ? ` · ${h.city}` : ""}: {load[h.name] || 0}</Pill>)}
          {!useLogins && !isHr && (data.setup?.hrs || []).length === 0 && <span style={{ fontSize: 12, color: "#B45309" }}>Add HR executive logins under Team logins (or your HRs under Setup).</span>}
        </div>
      </Card>
      <Card>
        <Table head={isHr ? ["CANDIDATE", "SCORES", "HR INTERVIEW", "STATUS", "ACTIONS"] : ["CANDIDATE", "HR OWNER", "PANEL INTERVIEWER", "SCORES", "HR INTERVIEW", "STATUS", "ACTIONS"]} empty={isHr ? "No candidates are allocated to you yet." : "Candidates who clear the technical round appear here."}>
          {list.map((a) => (
            <tr key={a.id}>
              {nameCell(a)}
              {!isHr && <td style={td}>{useLogins ? <HrOwnerCell app={a} logins={hrLogins} toast={toast} reload={reload} locked={!!a.hr?.assessment} /> : (a.hr?.hrName || <Pill bg="#FEF3C7" color="#92400E">Unassigned</Pill>)}</td>}
              {!isHr && <td style={td}>{a.hr?.status === "completed" ? "—" : <PanelInterviewerPicker appId={a.id} stage="hr" compact />}</td>}
              <td style={{ ...td, whiteSpace: "nowrap" }}>
                <div>Exam <strong>{a.exam?.score != null ? `${a.exam.score}%` : "—"}</strong></div>
                <div style={{ marginTop: 3 }}>Technical <strong>{a.technical?.avgScore != null ? `${a.technical.avgScore}%` : "—"}</strong></div>
              </td>
              <td style={{ ...td, minWidth: 150 }}>
                {a.hr?.interview?.scheduledAt || a.hr?.interview?.meetingLink ? (
                  <div style={{ fontSize: 11.5 }}>
                    <Pill bg="#F5F3FF" color="#5B21B6">{a.hr.interview.modeLabel || a.hr.interview.mode || "Virtual"}</Pill>
                    {a.hr.interview.scheduledAt && <div style={{ color: "#475569", marginTop: 3 }}>{fmtDate(a.hr.interview.scheduledAt)}</div>}
                    {a.hr.interview.mode === "offline" && a.hr.interview.office && <div style={{ color: "#475569", marginTop: 3, maxWidth: 200 }}>{a.hr.interview.office}</div>}
                    {a.hr.interview.meetingLink && (
                      <div style={{ marginTop: 3 }}>
                        {!isHr && <a href={a.hr.interview.meetingLink} target="_blank" rel="noreferrer" style={{ color: "#1D4ED8", fontWeight: 800 }}>Join room →</a>}
                        <div style={{ fontSize: 10.5, color: "#475569", maxWidth: 140, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={a.hr.interview.meetingLink}>{a.hr.interview.meetingLink}</div>
                      </div>
                    )}
                  </div>
                ) : <span style={{ color: "#94A3B8", fontSize: 12 }}>Not scheduled</span>}
              </td>
              <td style={{ ...td, whiteSpace: "nowrap" }}>
                {a.hr?.status === "completed" ? <Pill bg="#DCFCE7" color="#166534">{a.hr.decision}</Pill> : <Pill>Pending</Pill>}
                {a.hr?.offeredCtc ? <div style={{ fontSize: 11.5, color: "#475569", marginTop: 4 }}>{a.hr.offeredCtc} LPA</div> : null}
              </td>
              <td style={{ ...td, width: 170 }}><div style={{ display: "grid", gap: 6, justifyItems: "stretch", minWidth: 145 }}><Btn small kind="gold" onClick={() => setForm(a)}>{a.hr?.interview?.scheduledAt ? "Reschedule" : "Schedule interview"}</Btn><Btn small kind="navy" onClick={() => setForm(a)}>{(a.hr?.panelAssessments || []).length > 0 ? "View HR scorecard & offer" : "View HR scorecard"}</Btn>{isHr ? <HrJoin a={a} act={act} busy={busy} /> : <ChangeJobButton app={a} toast={toast} reload={reload} />}</div></td>
            </tr>
          ))}
        </Table>
      </Card>
      {(byStage.hold || []).length > 0 && (
        <Card title={`On hold · ${(byStage.hold || []).length}`}>
          <Table head={["CANDIDATE", "ROUND 1", "ROUND 2", "ACTION"]} empty="">
            {(byStage.hold || []).map((a) => (
              <tr key={a.id}>
                {nameCell(a)}
                <td style={td}>{a.exam?.score != null ? `${a.exam.score}%` : "—"}</td>
                <td style={td}>{a.technical?.avgScore != null ? `${a.technical.avgScore}%` : "—"}</td>
                <td style={td}><HoldActions app={a} act={act} busy={busy} /></td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      {form && <HrFormModal app={form} onClose={() => setForm(null)} act={act} busy={busy} officeAddress={data.setup?.officeAddress || ""} />}
      {allocOpen && <HrAllocationModal jobId={jobId} onClose={() => setAllocOpen(false)} toast={toast} reload={reload} />}
    </>
  );
}

function HrFormModal({ app, onClose, act, busy, officeAddress = "" }) {
  const { company: hrCompany } = useCompanyAuth();
  const isHrLogin = hrCompany?.teamUser?.role === "hr_member";
  const h = app.hr || {};
  const op0 = h.offerProposal || {};
  const dayVal = (v) => (v ? String(v).slice(0, 10) : "");
  const [f, setF] = useState({ notes: h.notes || "", bgvMethod: h.bgv?.method || "", decisionReason: h.decisionReason || "", designation: op0.designation || app.jobTitle || "", department: op0.department || "", workLocation: op0.workLocation || "", proposedDoj: dayVal(op0.proposedDoj), validTill: dayVal(op0.validTill), template: op0.template || "classic", extraTerms: (op0.extraTerms || []).join("\n") });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const [hasOwnLetter, setHasOwnLetter] = useState(false);
  useEffect(() => { companyApi.get("/company/hiring/offer-template").then((r) => setHasOwnLetter(!!r.data.template)).catch(() => {}); }, []);
  // ---- Standardized HR round: 5 mandatory categories (set by Talentera) + one optional manual question, each marked 0-10
  const [cats, setCats] = useState([]);
  const [passMark, setPassMark] = useState(60);
  const saved = h.assessment?.categories || {};
  const [ans, setAns] = useState(() => {
    const o = {};
    ["salary", "relocation", "shift", "notice", "fit"].forEach((id) => { o[id] = { score: saved[id]?.score ?? "", remarks: saved[id]?.remarks || "", currentCtc: saved[id]?.currentCtc ?? h.currentCtc ?? "", expectedCtc: saved[id]?.expectedCtc ?? h.expectedCtc ?? "", offeredCtc: saved[id]?.offeredCtc ?? h.offeredCtc ?? "", relocation: saved[id]?.relocation || "", shift: saved[id]?.shift || "", noticeDays: saved[id]?.noticeDays ?? "" }; });
    return o;
  });
  const setA = (id, k, v) => setAns((x) => ({ ...x, [id]: { ...x[id], [k]: v } }));
  const [manualList, setManualList] = useState(() => { const l = Array.isArray(h.questions?.manualList) && h.questions.manualList.length ? h.questions.manualList : (h.questions?.manual ? [h.questions.manual] : []); return l.length ? l : [""]; });
  const manualIdx = manualList.map((x, i) => (String(x || "").trim() ? i : -1)).filter((i) => i >= 0);
  const manualQs = manualIdx.map((i) => String(manualList[i]).trim());
  const [manualSaved, setManualSaved] = useState(Boolean(h.questions?.savedAt));
  const savedManuals = Array.isArray(h.assessment?.manuals) && h.assessment.manuals.length ? h.assessment.manuals : (h.assessment?.manual ? [h.assessment.manual] : []);
  const [manualAs, setManualAs] = useState(() => savedManuals.map((m) => ({ score: m.score ?? "", remarks: m.remarks || "" })));
  const setManualA = (i, k, v) => setManualAs((l) => { const n = [...l]; while (n.length <= i) n.push({ score: "", remarks: "" }); n[i] = { ...n[i], [k]: v }; return n; });
  const manualAt = (i) => manualAs[i] || { score: "", remarks: "" };
  const [qMsg, setQMsg] = useState("");
  const panelCards = h.panelAssessments || [];
  const [paId, setPaId] = useState(panelCards.length ? panelCards[panelCards.length - 1].memberId : "");
  const lockPa = panelCards.find((x) => x.memberId === paId) || null;
  const lk = Boolean(lockPa);
  const [adminFallback, setAdminFallback] = useState(isHrLogin);
  const hrLocked = lk || !adminFallback;
  const canSubmitHr = lk || adminFallback;
  useEffect(() => {
    if (!lockPa) return;
    setAns((x) => Object.fromEntries(Object.keys(x).map((id) => {
      const c = (lockPa.categories || {})[id];
      if (!c) return [id, x[id]];
      const mine = x[id].offeredCtc;
      return [id, { ...x[id], score: c.score ?? "", remarks: c.remarks || "", currentCtc: c.currentCtc ?? "", expectedCtc: c.expectedCtc ?? "", offeredCtc: mine !== "" && mine !== undefined && mine !== null ? mine : (c.offeredCtc ?? ""), relocation: c.relocation || "", shift: c.shift || "", noticeDays: c.noticeDays ?? "" }];
    })));
    const lm = Array.isArray(lockPa.manuals) && lockPa.manuals.length ? lockPa.manuals : (lockPa.manual ? [lockPa.manual] : []);
    if (lm.length) setManualAs(lm.map((m) => ({ score: m.score ?? "", remarks: m.remarks || "" })));
  }, [paId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true;
    companyApi.get("/company/hiring/hr/question-bank").then((r) => { if (live) { setCats(r.data?.categories || []); setPassMark(r.data?.passMark || 60); } }).catch(() => {});
    return () => { live = false; };
  }, []);
  const saveManual = async () => {
    setQMsg("");
    const r = await act(() => companyApi.put(`/company/hiring/applications/${app.id}/hr-questions`, { manualList: manualQs }), manualQs.length ? `Interview questions saved (5 standard + ${manualQs.length} manual).` : "Interview ready with the 5 standard categories.");
    if (r?.questions) setManualSaved(true);
  };
  const markVals = [...cats.map((c) => ans[c.id]?.score), ...manualIdx.map((i) => manualAt(i).score)];
  const filled = markVals.every((v) => v !== "" && v !== undefined && !Number.isNaN(Number(v)));
  const outOf = markVals.length * 10;
  const total = markVals.reduce((n, v) => n + (Number(v) || 0), 0);
  const pct = outOf ? Math.round((total / outOf) * 1000) / 10 : 0;
  const belowPass = filled && pct < passMark;
  const flags = [];
  if (ans.salary.currentCtc && ans.salary.expectedCtc && Number(ans.salary.expectedCtc) > Number(ans.salary.currentCtc) * 1.5) flags.push("Expected CTC is more than 50% above current CTC");
  if (ans.salary.offeredCtc && ans.salary.expectedCtc && Number(ans.salary.offeredCtc) < Number(ans.salary.expectedCtc) * 0.85) flags.push("Offer is more than 15% below expectation");
  if (ans.relocation.relocation === "no") flags.push("Not open to relocation");
  if (Number(ans.notice.noticeDays) > 60) flags.push(`Long notice period (${ans.notice.noticeDays} days)`);
  const iv0 = h.interview || {};
  const [iv, setIv] = useState({ mode: iv0.mode || "virtual", type: iv0.type || "standard", when: toLocalInput(iv0.scheduledAt), link: iv0.meetingLink || "", phone: iv0.phone || "", address: iv0.office || officeAddress });
  const [scheduled, setScheduled] = useState(h.interview || null);
  const [eduInfo, setEduInfo] = useState(null);
  const [eduLoading, setEduLoading] = useState(true);
  useEffect(() => {
    let live = true;
    companyApi.get(`/company/hiring/applications/${app.id}/education-docs`)
      .then((r) => { if (live) setEduInfo(r.data); })
      .catch(() => { if (live) setEduInfo(null); })
      .finally(() => { if (live) setEduLoading(false); });
    return () => { live = false; };
  }, [app.id]);
  const setI = (k) => (e) => setIv((x) => ({ ...x, [k]: e.target.value }));
  const schedule = async () => {
    const r = await act(() => companyApi.post(`/company/hiring/applications/${app.id}/hr-schedule`, { mode: iv.mode, type: iv.type, scheduledAt: toIso(iv.when), meetingLink: iv.link, phone: iv.phone, address: iv.address }), "HR interview scheduled - candidate notified.");
    if (r?.hr?.interview) setScheduled(r.hr.interview);
  };
  const needsReason = (d) => d === "hire" || d === "reject";
  const submit = async (decision) => {
    if (!filled) { setQMsg("Rate every question (Poor, Average, Good or Excellent) before submitting."); return; }
    if (needsReason(decision) && f.decisionReason.trim().length < 5) { setQMsg(decision === "hire" ? "Please record the reason for selecting this candidate." : "Please record the reason for rejecting this candidate."); return; }
    if (decision === "hire" && belowPass && f.decisionReason.trim().length < 15) { setQMsg(`HR score ${pct}% is below the pass mark (${passMark}%). Write the reason for the exception (min 15 characters).`); return; }
    if (decision === "hire") {
      const today = new Date().toISOString().slice(0, 10);
      if (f.designation.trim().length < 2 || f.department.trim().length < 2 || f.workLocation.trim().length < 2) { setQMsg("Fill the offer details: designation, department and work location."); return; }
      if (!f.proposedDoj || f.proposedDoj < today) { setQMsg("Enter a proposed date of joining (not in the past)."); return; }
      if (!f.validTill || f.validTill < today) { setQMsg("Enter the offer validity date (not in the past)."); return; }
      if (f.validTill > f.proposedDoj) { setQMsg("The offer must expire on or before the proposed joining date."); return; }
    }
    setQMsg("");
    const offerProposal = decision === "hire" ? { designation: f.designation, department: f.department, workLocation: f.workLocation, proposedDoj: f.proposedDoj, validTill: f.validTill, template: f.template, extraTerms: f.extraTerms } : undefined;
    const r = await act(() => companyApi.post(`/company/hiring/applications/${app.id}/hr-submit`, { ...f, offerProposal, categories: ans, manuals: manualIdx.map((i) => manualAt(i)), panelMemberId: lockPa ? lockPa.memberId : undefined, decision }), `HR assessment saved: ${decision}.`);
    if (r) onClose();
  };
  return (
    <Modal title={`HR round (Panel scorecard · Read-only) · ${app.candidate.name}`} onClose={onClose} width={680}>
      <div style={{ fontSize: 12, color: "#64748B", marginBottom: 10 }}>Round 1: {app.exam?.score ?? "—"}% · Round 2: {app.technical?.avgScore ?? "—"}%{app.technical?.scores?.length ? ` (${app.technical.scores.map((s) => s.member).join(", ")})` : ""}</div>
      <ReferrerBadge referral={app.referral} style={{ marginBottom: 10 }} />
      <PanelHandledBanner round="HR round" detail={lockPa ? "Panel Member scores and HR interview answers below are read-only. Enter offer proposal & BGV details below to forward to Final Approval." : "HR round interviews and the 5-category evaluations are handled by Panel Members in their Panel Dashboard. Waiting for a panel member to submit their HR scorecard before Admin can forward to Final Approval."} />
      <EducationDocsBox info={eduInfo} loading={eduLoading} />
      <PanelInterviewerPicker appId={app.id} stage="hr" />
      {lockPa && (
        <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 10, padding: 12, marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: "#92400E", marginBottom: 6 }}>PANEL INTERVIEWER&apos;S HR SCORECARD · {lockPa.memberName} (READ-ONLY)</div>
          <div style={{ fontSize: 13 }}>
            <strong>{lockPa.total}/{lockPa.outOf} ({lockPa.pct}%)</strong> · {{ advance: "Recommends moving forward", hold: "Suggests hold", reject: "Recommends rejection" }[lockPa.recommendation] || lockPa.recommendation}
            {lockPa.reason ? <div style={{ color: "#475569", marginTop: 2 }}>Reason: {lockPa.reason}</div> : null}
          </div>
          {(h.panelAssessments || []).length > 1 && (
            <div style={{ marginTop: 8, fontSize: 12 }}>
              Use the scorecard of:{" "}
              <select value={paId} onChange={(e) => setPaId(e.target.value)} style={{ ...inputStyle, width: "auto", padding: "3px 8px", fontSize: 12 }}>
                {(h.panelAssessments || []).map((x) => <option key={x.memberId} value={x.memberId}>{x.memberName} ({x.pct}%)</option>)}
              </select>
            </div>
          )}
          <div style={{ marginTop: 8, fontSize: 12, color: "#166534", fontWeight: 700 }}>The marks, remarks and answers below come from {lockPa.memberName} and cannot be changed here. You set the CTC you will offer, the background verification method, your reason and the decision.</div>
        </div>
      )}
      <div style={{ background: "#F5F3FF", border: "1px solid #DDD6FE", borderRadius: 10, padding: 12, marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: "#5B21B6", marginBottom: 8 }}>HR ROUND INTERVIEW</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Field label="INTERVIEW MODE">
            <select value={iv.mode} onChange={setI("mode")} style={{ ...inputStyle, width: "100%" }}>
              <option value="telephonic">Telephonic</option>
              <option value="virtual">Virtual (camera on)</option>
              <option value="offline">In person / walk-in</option>
            </select>
          </Field>
          <Field label="HR INTERVIEW TYPE">
            <select value={iv.type} onChange={setI("type")} style={{ ...inputStyle, width: "100%" }}>
              <option value="standard">Standard HR round</option>
              <option value="additional">Additional HR round</option>
            </select>
          </Field>
          <Field label="INTERVIEW DATE & TIME"><input type="datetime-local" value={iv.when} onChange={setI("when")} style={{ ...inputStyle, width: "100%" }} /></Field>
          {iv.mode === "virtual" && <Field label="MEETING LINK"><input value={iv.link} onChange={setI("link")} placeholder="Paste your Zoom / Meet / Teams link" style={{ ...inputStyle, width: "100%" }} /></Field>}
          {iv.mode === "offline" && <Field label="ADDRESS"><input value={iv.address} onChange={setI("address")} maxLength={300} placeholder="Interview address" style={{ ...inputStyle, width: "100%" }} /></Field>}
          {iv.mode === "telephonic" && <Field label="CALL-FROM NUMBER (OPTIONAL)"><input value={iv.phone} onChange={setI("phone")} placeholder="e.g. +91 98xxxxxx" style={{ ...inputStyle, width: "100%" }} /></Field>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
          <Btn small kind="navy" disabled={busy || !iv.when} onClick={schedule}>{scheduled ? "Update & notify candidate" : "Schedule & notify candidate"}</Btn>
          {scheduled && <span style={{ fontSize: 11.5, color: "#166534", fontWeight: 700 }}>Scheduled: {scheduled.typeLabel} · {scheduled.modeLabel} · {fmtDate(scheduled.scheduledAt)}</span>}
        </div>
      </div>
      {!lk && !isHrLogin && (
        <label style={{ display: "flex", alignItems: "center", gap: 8, background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8, padding: "8px 12px", fontSize: 12.5, fontWeight: 700, color: "#92400E", marginBottom: 12, cursor: "pointer" }}>
          <input type="checkbox" checked={adminFallback} onChange={(e) => setAdminFallback(e.target.checked)} />
          Panel member unavailable — allow Admin to enter HR evaluation &amp; offer
        </label>
      )}
      <div style={{ background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 10, padding: 12, marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: "#1E3A8A", marginBottom: 6 }}>1 · INTERVIEW QUESTIONS {hrLocked ? "(READ-ONLY)" : "(ADMIN FALLBACK)"}</div>
        <div style={{ fontSize: 12.5, color: "#334155", marginBottom: 8 }}>The 5 standard HR categories below are mandatory and evaluated by the Panel Member in their Panel Dashboard.</div>
        <ol style={{ margin: "0 0 10px 18px", padding: 0, fontSize: 13 }}>{cats.map((c) => <li key={c.id}>{c.title}</li>)}</ol>
        <Field label="MANUAL QUESTIONS">
          <div style={{ display: "grid", gap: 6 }}>
            {manualList.map((q, i) => (
              <div key={i} style={{ display: "flex", gap: 6 }}>
                <input disabled={hrLocked} value={q} maxLength={300} onChange={(e) => setManualList((l) => l.map((x, j) => (j === i ? e.target.value : x)))} placeholder={hrLocked ? "None added" : "Optional manual question"} style={{ ...inputStyle, width: "100%", ...(hrLocked ? { background: "#F8FAFC" } : {}) }} />
                {!hrLocked && manualList.length > 1 && <Btn small kind="ghost" onClick={() => { setManualList((l) => l.filter((_, j) => j !== i)); setManualAs((l) => l.filter((_, j) => j !== i)); }}>Remove</Btn>}
              </div>
            ))}
            {!hrLocked && manualList.length < 5 && <div><Btn small kind="ghost" onClick={() => setManualList((l) => [...l, ""])}>+ Add another question</Btn></div>}
          </div>
        </Field>
        {!hrLocked && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
            <Btn small kind="navy" disabled={busy} onClick={saveManual}>{manualSaved ? "Update questions" : "Save questions"}</Btn>
            {manualSaved && <span style={{ fontSize: 11.5, color: "#166534", fontWeight: 700 }}>Questions ready</span>}
          </div>
        )}
      </div>
      <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 10, padding: 12, marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: "#92400E", marginBottom: 8 }}>2 · HR INTERVIEW SCORECARD (RATINGS · {hrLocked ? "READ-ONLY FOR ADMIN" : "ADMIN FALLBACK"})</div>
        {cats.map((c, i) => {
          const a = ans[c.id] || {};
          const sel = (k, opts) => (<select disabled={hrLocked} value={a[k]} onChange={(e) => setA(c.id, k, e.target.value)} style={{ ...inputStyle, width: "100%", ...(hrLocked ? { background: "#F8FAFC" } : {}) }}><option value="">Select…</option>{opts.map((o) => <option key={o} value={o}>{o}</option>)}</select>);
          return (
            <div key={c.id} style={{ marginBottom: 14, paddingBottom: 12, borderBottom: "1px dashed #FCD34D" }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0A1F3D" }}>{i + 1}. {c.title}</div>
              <div style={{ fontSize: 12, color: "#475569", margin: "2px 0 6px" }}>{c.prompt}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                {c.id === "salary" && <>
                  <Field label="CURRENT CTC (LPA)"><input type="number" min="0" step="0.1" disabled={hrLocked} value={a.currentCtc} onChange={(e) => setA(c.id, "currentCtc", e.target.value)} style={{ ...inputStyle, width: "100%", ...(hrLocked ? { background: "#F8FAFC" } : {}) }} /></Field>
                  <Field label="EXPECTED CTC (LPA)"><input type="number" min="0" step="0.1" disabled={hrLocked} value={a.expectedCtc} onChange={(e) => setA(c.id, "expectedCtc", e.target.value)} style={{ ...inputStyle, width: "100%", ...(hrLocked ? { background: "#F8FAFC" } : {}) }} /></Field>
                  <Field label="CTC YOU WILL OFFER (LPA)"><input type="number" min="0" step="0.1" disabled={!canSubmitHr} value={a.offeredCtc} onChange={(e) => setA(c.id, "offeredCtc", e.target.value)} style={{ ...inputStyle, width: "100%", ...(!canSubmitHr ? { background: "#F8FAFC" } : {}) }} /></Field>
                </>}
                {c.id === "relocation" && <Field label="WILLING TO RELOCATE?">{sel("relocation", c.options)}</Field>}
                {c.id === "shift" && <Field label="SHIFT PREFERENCE">{sel("shift", c.options)}</Field>}
                {c.id === "notice" && <Field label="NOTICE PERIOD (DAYS)"><input type="number" min="0" max="365" disabled={hrLocked} value={a.noticeDays} onChange={(e) => setA(c.id, "noticeDays", e.target.value)} placeholder="0 = immediate" style={{ ...inputStyle, width: "100%", ...(hrLocked ? { background: "#F8FAFC" } : {}) }} /></Field>}
                <Field label="RATING *"><RatingSelect disabled={hrLocked} value={a.score} onChange={(v) => setA(c.id, "score", v)} style={{ ...inputStyle, width: "100%", ...(hrLocked ? { background: "#F8FAFC" } : {}) }} /></Field>
              </div>
              <div style={{ fontSize: 11, color: "#92400E", margin: "2px 0 4px" }}>Rating guide: {ratingGuide(c.guide)}</div>
              <input disabled={hrLocked} value={a.remarks} onChange={(e) => setA(c.id, "remarks", e.target.value)} placeholder="Remarks / answer" style={{ ...inputStyle, width: "100%", ...(hrLocked ? { background: "#F8FAFC" } : {}) }} />
            </div>
          );
        })}
        {manualList.map((q, i) => (String(q || "").trim() ? (
          <div key={i} style={{ marginBottom: 6 }}>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0A1F3D" }}>{cats.length + 1 + manualList.slice(0, i).filter((x) => String(x || "").trim()).length}. {String(q).trim()} <span style={{ fontSize: 10.5, color: "#92400E" }}>MANUAL</span></div>
            <div style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 8, marginTop: 6 }}>
              <Field label="RATING *"><RatingSelect disabled={hrLocked} value={manualAt(i).score} onChange={(v) => setManualA(i, "score", v)} style={{ ...inputStyle, width: "100%", ...(hrLocked ? { background: "#F8FAFC" } : {}) }} /></Field>
              <Field label="REMARKS"><input disabled={hrLocked} value={manualAt(i).remarks} onChange={(e) => setManualA(i, "remarks", e.target.value)} style={{ ...inputStyle, width: "100%", ...(hrLocked ? { background: "#F8FAFC" } : {}) }} /></Field>
            </div>
          </div>
        ) : null))}
      </div>
      <div style={{ background: belowPass ? "#FEF2F2" : "#F0FDF4", border: `1px solid ${belowPass ? "#FECACA" : "#BBF7D0"}`, borderRadius: 10, padding: 12, marginBottom: 12, fontSize: 13 }}>
        <strong>Overall HR score: {filled ? `${total}/${outOf} (${pct}%)` : "rate every question"}</strong>
        <span style={{ color: "#64748B" }}> · pass mark {passMark}%</span>
        {filled && <span style={{ marginLeft: 8, fontWeight: 800, color: belowPass ? "#B91C1C" : "#166534" }}>{belowPass ? "Below pass mark" : "Passed"}</span>}
        {belowPass && <div style={{ fontSize: 12, color: "#B91C1C", marginTop: 4 }}>To still recommend a hire, write the reason for the exception below (min 15 characters).</div>}
      </div>
      {flags.map((x) => <div key={x} style={{ marginTop: 8, fontSize: 12, color: "#B45309", background: "#FEF3C7", padding: "6px 10px", borderRadius: 8 }}>{x}</div>)}
      <div style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 10, padding: 12, marginTop: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: "#166534", marginBottom: 8 }}>BGV (BACKGROUND VERIFICATION) · REQUIRED TO RECOMMEND HIRE</div>
        {[
          ["digital", "Digital verification via Talentera", "Uses the candidate's Talentera-verified identity, certificates and assessments."],
          ["in_person", "In-person verification at company", "Candidate visits with original documents."],
          ["onboarding", "BGV during onboarding", "Verification is completed after the candidate joins."],
        ].map(([k, label, hint]) => (
          <label key={k} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "6px 0", cursor: "pointer" }}>
            <input type="radio" name="bgv" checked={f.bgvMethod === k} onChange={() => setF((x) => ({ ...x, bgvMethod: k }))} style={{ marginTop: 3 }} />
            <span><strong style={{ fontSize: 13 }}>{label}</strong><div style={{ fontSize: 11.5, color: "#64748B" }}>{hint}</div></span>
          </label>
        ))}
        {f.bgvMethod === "digital" && (
          <div style={{ fontSize: 12, marginTop: 4, color: "#166534" }}>Talentera profile score: <strong>{app.candidate?.talentScore ?? "—"}/100</strong></div>
        )}
      </div>
      <div style={{ border: "1px solid #E2E8F0", borderRadius: 10, padding: 12, marginTop: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: "#1E3A8A", marginBottom: 8 }}>OFFER DETAILS (REQUIRED TO RECOMMEND HIRE) · goes to the Admin for approval</div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Field label="DESIGNATION"><input value={f.designation} onChange={set("designation")} style={{ ...inputStyle, width: 170 }} /></Field>
          <Field label="DEPARTMENT"><input value={f.department} onChange={set("department")} style={{ ...inputStyle, width: 150 }} /></Field>
          <Field label="WORK LOCATION"><input value={f.workLocation} onChange={set("workLocation")} style={{ ...inputStyle, width: 150 }} /></Field>
          <Field label="PROPOSED DOJ"><input type="date" min={new Date().toISOString().slice(0, 10)} value={f.proposedDoj} onChange={set("proposedDoj")} style={inputStyle} /></Field>
          <Field label="OFFER VALID TILL"><input type="date" min={new Date().toISOString().slice(0, 10)} max={f.proposedDoj || undefined} value={f.validTill} onChange={set("validTill")} style={inputStyle} /></Field>
          <Field label="OFFER LETTER TEMPLATE"><select value={f.template} onChange={set("template")} style={{ ...inputStyle, width: 220 }}><option value="classic">Classic (navy and gold)</option><option value="modern">Modern (clean and bold)</option><option value="minimal">Minimal (plain, print-friendly)</option>{(hasOwnLetter || f.template === "custom") && <option value="custom" disabled={!hasOwnLetter}>My own file (uploaded in Setup)</option>}</select></Field>
        </div>
        <Field label="EXTRA TERMS FOR THIS OFFER (OPTIONAL, ONE PER LINE)" style={{ marginTop: 8 }}><textarea value={f.extraTerms} onChange={set("extraTerms")} rows={2} placeholder="e.g. Joining bonus payable after 3 months" style={{ ...inputStyle, width: "100%", minHeight: 48 }} /></Field>
        <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 6 }}>The offered CTC is the one entered under Salary Expectations above.</div>
      </div>
      <Field label="REASON OF SELECTION (TO RECOMMEND HIRE) / REASON OF REJECTION (TO REJECT)" style={{ marginTop: 10 }}><textarea rows={2} value={f.decisionReason} onChange={set("decisionReason")} placeholder="Why is this candidate being selected or rejected?" style={{ ...inputStyle, width: "100%" }} /></Field>
      <Field label="NOTES" style={{ marginTop: 10 }}><textarea rows={2} value={f.notes} onChange={set("notes")} style={{ ...inputStyle, width: "100%" }} /></Field>
      {!canSubmitHr && (
        <div style={{ marginTop: 10, background: "#FEF3C7", border: "1px solid #FCD34D", color: "#92400E", borderRadius: 8, padding: "8px 12px", fontSize: 12 }}>
          <strong>Awaiting Panel Member HR evaluation.</strong> Assign an HR panel member above — or tick &ldquo;Panel member unavailable&rdquo; if conducting fallback HR evaluation as Admin.
        </div>
      )}
      {qMsg && <div style={{ marginTop: 8, fontSize: 12, color: "#B91C1C", fontWeight: 700 }}>{qMsg}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <Btn kind="green" disabled={busy || !canSubmitHr || !f.bgvMethod || !filled} onClick={() => submit("hire")}>Forward to Final Approval →</Btn>
        <Btn kind="ghost" disabled={busy || !canSubmitHr} onClick={() => submit("hold")}>Hold</Btn>
        <Btn kind="red" disabled={busy || !canSubmitHr} onClick={() => submit("reject")}>Reject</Btn>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- 6. Management approval (batch)
// ---------------------------------------------------------------- 5. BGV (between HR and final approval)
function BgvTab({ byStage, act, busy }) {
  const list = byStage.approval || [];
  const pill = (st) => ({
    verified: ["Verified", "#DCFCE7", "#166534"], deferred: ["At onboarding", "#DBEAFE", "#1D4ED8"],
    in_progress: ["In progress", "#FEF3C7", "#92400E"], failed: ["Failed", "#FEE2E2", "#B91C1C"], pending: ["Pending", "#F1F5F9", "#475569"],
  }[st] || ["Pending", "#F1F5F9", "#475569"]);
  const set = (a, status) => {
    let note = "";
    if (status === "failed") { note = window.prompt("Reason BGV failed (kept in the audit trail):", "") ?? null; if (note === null) return; }
    act(() => companyApi.post(`/company/hiring/applications/${a.id}/bgv`, { status, note }), `BGV marked ${status.replace("_", " ")} for ${a.candidate.name}.`);
  };
  return (
    <Card title={`Background verification · ${list.length} candidate${list.length === 1 ? "" : "s"}`}>
      <Table head={["CANDIDATE", "BGV METHOD", "STATUS", "TALENTERA SCORE", "ACTIONS"]} empty="Candidates recommended by HR appear here for background verification, before final approval.">
        {list.map((a) => {
          const b = a.hr?.bgv; const [lbl, bg, col] = pill(b?.status);
          return (
            <tr key={a.id}>
              {nameCell(a)}
              <td style={td}>{b?.label || <span style={{ color: "#94A3B8" }}>Not selected (older record)</span>}</td>
              <td style={td}><Pill bg={bg} color={col}>{b ? lbl : "Cleared"}</Pill>{b?.note && <div style={{ fontSize: 10.5, color: "#64748B", marginTop: 3 }}>{b.note}</div>}</td>
              <td style={td}>{a.candidate.talentScore ?? "—"}</td>
              <td style={td}>
                {b && b.status !== "deferred" && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {b.status !== "in_progress" && b.status !== "verified" && <Btn small kind="ghost" disabled={busy} onClick={() => set(a, "in_progress")}>Start</Btn>}
                    {b.status !== "verified" && <Btn small kind="green" disabled={busy} onClick={() => set(a, "verified")}>Mark verified</Btn>}
                    {b.status !== "failed" && <Btn small kind="red" disabled={busy} onClick={() => set(a, "failed")}>Failed</Btn>}
                    {b.status === "failed" && <Btn small kind="red" disabled={busy} onClick={() => window.confirm(`Reject ${a.candidate.name} after failed BGV?`) && act(() => companyApi.post("/company/hiring/approval/bulk", { action: "reject", applicationIds: [a.id] }), "Candidate rejected.")}>Reject candidate</Btn>}
                  </div>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
      <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 8 }}>Digital verification via Talentera is verified automatically for candidates whose Talentera profile is verified. In-person BGV stays pending until you mark it verified. &ldquo;During onboarding&rdquo; does not block final approval.</div>
    </Card>
  );
}

function ApprovalTab({ data, byStage, sel, toggle, toggleAll, selIds, act, busy, jobId, setTab }) {
  const hrSends = (data?.hrLogins || []).length > 0;
  const list = (byStage.approval || []).slice().sort((a, b) => b.composite - a.composite);
  const [topN, setTopN] = useState(Math.min(50, list.length) || "");
  const [offer, setOffer] = useState({ role: "", joinDate: "", probationMonths: 3, ctc: "" });
  const set = (k) => (e) => setOffer((o) => ({ ...o, [k]: e.target.value }));
  const [preview, setPreview] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const approved = list.filter((a) => a.approval?.selected);
  const [scoresFor, setScoresFor] = useState(null);
  const dojOf = (a) => offer.joinDate || a.hr?.offerProposal?.proposedDoj || "";
  const stepOne = (ids, undo) => act(() => companyApi.post("/company/hiring/approval/select", { applicationIds: ids, undo }), (r) => (r.undo ? `Final selection withdrawn for ${r.updated}.` : `Final selection approved for ${r.updated}. Now release their offer letters (step 2).`));
  const run = (body, label) => {
    if (body.action === "approve" && !body.confirmed && !window.confirm(`${label}? Offer letters will be emailed and the candidates' dashboards will flip to OFFER.`)) return;
    act(() => companyApi.post("/company/hiring/approval/bulk", { jobId, offer, ...body }), (r) => `${r.action === "approve" ? "Offers released" : r.action === "hold" ? "Held" : "Rejected"}: ${r.processed} candidate${r.processed === 1 ? "" : "s"}${r.failed ? ` (${r.failed} failed)` : ""} in ${r.seconds}s.`);
  };
  return (
    <>
      <Card title={`Batch approval · ${list.length} HR-recommended candidate${list.length === 1 ? "" : "s"}`}>
        {hrSends && (
          <div style={{ background: "#EFF6FF", border: "1px solid #BFDBFE", color: "#1E3A8A", borderRadius: 8, padding: "9px 12px", fontSize: 12.5, marginBottom: 12 }}>
            Your HR executives draft each offer and send it to you for approval, then send it to the candidate. Use <button type="button" onClick={() => setTab("offerapprovals")} style={{ background: "none", border: "none", padding: 0, color: "#1D4ED8", fontWeight: 800, cursor: "pointer", textDecoration: "underline" }}>Offer approvals</button> to review and approve them. Releasing offers from this screen is switched off.
          </div>
        )}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
          <Field label="ROLE TITLE (ON OFFER)"><input value={offer.role} onChange={set("role")} placeholder="Defaults to HR's designation" style={{ ...inputStyle, width: 190 }} /></Field>
          <Field label="DATE OF JOINING (OVERRIDE) · BLANK = HR'S PROPOSED DOJ"><input type="date" min={new Date().toISOString().slice(0, 10)} value={offer.joinDate} onChange={set("joinDate")} style={inputStyle} /></Field>
          <Field label="PROBATION (MONTHS)"><input type="number" min="0" value={offer.probationMonths} onChange={set("probationMonths")} style={{ ...inputStyle, width: 90 }} /></Field>
          <Field label="DEFAULT CTC (LPA) IF HR LEFT BLANK"><input type="number" min="0" step="0.1" value={offer.ctc} onChange={set("ctc")} style={{ ...inputStyle, width: 130 }} /></Field>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Field label="TOP N"><input type="number" min="1" value={topN} onChange={(e) => setTopN(e.target.value)} style={{ ...inputStyle, width: 80 }} /></Field>
          <Btn kind="navy" style={{ alignSelf: "flex-end" }} disabled={busy || list.length === 0} onClick={() => stepOne(list.slice(0, Number(topN) || list.length).filter((a) => !a.approval?.selected).map((a) => a.id))}>Step 1 · Approve top {topN || list.length}</Btn>
          <Btn kind="navy" style={{ alignSelf: "flex-end" }} disabled={busy || selIds.length === 0} onClick={() => stepOne(selIds)}>Step 1 · Approve selected ({selIds.length})</Btn>
          <Btn kind="ghost" style={{ alignSelf: "flex-end" }} disabled={busy || selIds.length === 0} onClick={() => stepOne(selIds, true)}>Withdraw approval</Btn>
          <Btn kind="green" style={{ alignSelf: "flex-end" }} disabled={busy || approved.length === 0 || hrSends} title={hrSends ? "Offers are sent by the HR executive after you approve them in Offer approvals" : undefined} onClick={() => setPreview(true)}>Step 2 · Release offers ({approved.length})</Btn>
          <Btn kind="ghost" style={{ alignSelf: "flex-end" }} disabled={busy || selIds.length === 0} onClick={() => run({ action: "hold", applicationIds: selIds })}>Hold selected</Btn>
          <Btn kind="red" style={{ alignSelf: "flex-end" }} disabled={busy || selIds.length === 0} onClick={() => { setRejectReason(""); setRejectOpen(true); }}>Reject selected ({selIds.length})</Btn>
        </div>
        <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 10 }}>Two steps: (1) approve the final selection, (2) preview and release the offer letters - nothing is sent to a candidate until step 2. Composite rank = exam 40% + technical 40% + verified Talentera score 20%. Every offer letter is emailed and shown on the candidate's dashboard with an audit entry; WhatsApp is not connected yet.</div>
      </Card>
      <Card>
        <Table head={[<input key="c" type="checkbox" checked={list.length > 0 && list.every((a) => sel[a.id])} onChange={() => toggleAll(list)} />, "#", "CANDIDATE", "EXAM", "TECHNICAL", "VERIFIED", "COMPOSITE", "HR OFFER", "OFFER DETAILS (HR)", "HR NOTES", "SCORES & FEEDBACK", "ADMIN APPROVAL"]} empty="HR-recommended candidates appear here for final approval.">
          {list.map((a, i) => (
            <tr key={a.id}>
              <td style={td}><input type="checkbox" checked={!!sel[a.id]} onChange={() => toggle(a.id)} /></td>
              <td style={td}>{i + 1}</td>
              {nameCell(a)}
              <td style={td}>{a.exam?.score ?? "—"}%</td>
              <td style={td}>{a.technical?.avgScore ?? "—"}%</td>
              <td style={td}>{a.candidate.talentScore}</td>
              <td style={td}><strong>{a.composite}</strong></td>
              <td style={td}>{a.hr?.offeredCtc ? `${a.hr.offeredCtc} LPA` : "—"}{(a.hr?.flags || []).map((x) => <div key={x} style={{ fontSize: 10.5, color: "#B45309" }}>{x}</div>)}</td>
              <td style={{ ...td, fontSize: 11, color: "#475569" }}>{a.hr?.offerProposal ? (<><div><strong>{a.hr.offerProposal.designation}</strong> · {a.hr.offerProposal.department}</div><div>{a.hr.offerProposal.workLocation}</div><div>DOJ {fmtDay(a.hr.offerProposal.proposedDoj)} · valid till {fmtDay(a.hr.offerProposal.validTill)}</div></>) : <span style={{ color: "#B45309" }}>Not entered</span>}</td>
              <td style={{ ...td, fontSize: 11, color: "#475569", maxWidth: 220 }}>{a.hr?.notes || "—"}</td>
              <td style={td}><Btn small kind="gold" onClick={() => setScoresFor(a)}>View</Btn></td>
              <td style={td}>{a.approval?.selected ? <Pill bg="#DCFCE7" color="#166534">Selected · offer pending</Pill> : <Pill bg="#FEF3C7" color="#92400E">Awaiting approval</Pill>}</td>
            </tr>
          ))}
        </Table>
      </Card>
      {scoresFor && (
        <ScoresFeedbackModal app={scoresFor} onClose={() => setScoresFor(null)} actions={scoresFor.approval?.selected
          ? <Btn kind="ghost" disabled={busy} onClick={() => { stepOne([scoresFor.id], true); setScoresFor(null); }}>Withdraw approval</Btn>
          : <Btn kind="green" disabled={busy} onClick={() => { stepOne([scoresFor.id]); setScoresFor(null); }}>Approve final selection</Btn>} />
      )}
      {rejectOpen && (
        <Modal title={`Reject ${selIds.length} candidate${selIds.length === 1 ? "" : "s"} at approval`} onClose={() => setRejectOpen(false)} width={520}>
          <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 8 }}>A reason is mandatory. It is saved in the candidate&apos;s history; the candidate only receives a polite &quot;not selected&quot; notice and stays in your future pool.</div>
          <textarea rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Reason of rejection" style={{ ...inputStyle, width: "100%" }} />
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
            <Btn kind="ghost" onClick={() => setRejectOpen(false)}>Cancel</Btn>
            <Btn kind="red" disabled={busy || rejectReason.trim().length < 5} onClick={() => { setRejectOpen(false); run({ action: "reject", applicationIds: selIds, reason: rejectReason.trim(), confirmed: true }); }}>Reject with reason</Btn>
          </div>
        </Modal>
      )}
      {preview && (
        <Modal title={`Preview offer letters · ${approved.length}`} onClose={() => setPreview(false)} width={640}>
          <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 8 }}>Check each offer. These candidates will be emailed and their dashboards will show the offer as soon as you confirm.</div>
          <Table head={["CANDIDATE", "CTC (LPA)", "JOINS"]}>
            {approved.map((a) => (
              <tr key={a.id}>
                {nameCell(a)}
                <td style={td}>{Number(a.hr?.offeredCtc) > 0 ? a.hr.offeredCtc : (offer.ctc || <span style={{ color: "#B91C1C" }}>missing</span>)}</td>
                <td style={td}>{dojOf(a) ? fmtDay(dojOf(a)) : <span style={{ color: "#B91C1C" }}>pick a joining date</span>}</td>
              </tr>
            ))}
          </Table>
          <div style={{ fontSize: 12, color: "#475569", margin: "8px 0" }}>Role on offer: {offer.role || "the job title"} · probation {offer.probationMonths} months</div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <Btn kind="ghost" onClick={() => setPreview(false)}>Back</Btn>
            <Btn kind="green" disabled={busy} onClick={() => { setPreview(false); run({ action: "approve", applicationIds: approved.map((a) => a.id), confirmed: true }); }}>Confirm and release</Btn>
          </div>
        </Modal>
      )}
    </>
  );
}

// ---------------------------------------------------------------- 7. Offers, hold, rejected + audit trail
// ---------------------------------------------------------------- Admin area: team logins, backup admin, instructions to panel members
function AdminAccessTab({ act, busy }) {
  const [team, setTeam] = useState([]);
  const [msg, setMsg] = useState("");
  const [instr, setInstr] = useState("");
  const load = useCallback(() => { companyApi.get("/company/team").then((r) => setTeam(r.data?.users || [])).catch(() => setTeam(null)); }, []);
  useEffect(() => { load(); }, [load]);
  const ROLE = { branch_admin: "Branch admin", recruiter: "Recruiter", viewer: "Viewer (read-only)", panel_member: "Interview panel member", hr_member: "HR executive" };
  const toggle = async (u) => {
    const r = await act(() => companyApi.put(`/company/team/${u._id}`, { isBackupAdmin: !u.isBackupAdmin }), u.isBackupAdmin ? `${u.name} is no longer a backup admin.` : `${u.name} is now a backup admin and can run the hiring flow when you are unavailable.`);
    if (r) load();
  };
  const send = async () => {
    setMsg("");
    const r = await act(() => companyApi.post("/company/hiring/members/instruction", { message: instr }), "Instruction sent to your panel members.");
    if (r) setInstr("");
  };
  return (
    <>
      <Card title="Admin login · team logins & access" right={<HeadOnly><Link to="/companies/team" style={{ fontSize: 12.5, fontWeight: 800, color: "#1D4ED8" }}>Create / manage logins →</Link></HeadOnly>}>
        <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 10 }}>
          Team logins are managed here, under the Admin login. Create panel members (5–6 recommended), branch admins and recruiters. Name a <strong>backup admin</strong> so the hiring process continues if the primary admin is unavailable: a backup admin can allocate candidates, approve final selections and release offer letters.
        </div>
        {team === null ? <div style={{ fontSize: 13, color: "#64748B" }}>Only the head admin can see and change team logins.</div> : (
          <Table head={["NAME", "ACCESS LEVEL", "STATUS", "BACKUP ADMIN"]} empty="No team logins yet.">
            {team.map((u) => (
              <tr key={u._id}>
                <td style={td}><strong>{u.name}</strong><div style={{ fontSize: 11, color: "#64748B" }}>{u.email}</div></td>
                <td style={td}>{ROLE[u.role] || u.role}{u.role === "panel_member" && u.responsibility ? <div style={{ fontSize: 11, color: "#1D4ED8" }}>{u.responsibility}</div> : null}</td>
                <td style={td}>{u.active ? <Pill bg="#DCFCE7" color="#166534">Active</Pill> : <Pill bg="#E2E8F0" color="#334155">Disabled</Pill>}</td>
                <td style={td}>{["branch_admin", "recruiter"].includes(u.role) ? <Btn small kind={u.isBackupAdmin ? "navy" : "ghost"} disabled={busy} onClick={() => toggle(u)}>{u.isBackupAdmin ? "✓ Backup admin" : "Make backup admin"}</Btn> : "—"}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <div style={{ height: 14 }} />
      <Card title="Send an instruction to panel members">
        <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 8 }}>Appears in every active panel member's Notifications.</div>
        <div style={{ display: "flex", gap: 8 }}>
          <input value={instr} maxLength={400} onChange={(e) => setInstr(e.target.value)} placeholder="e.g. Complete all technical interviews by Friday." style={{ ...inputStyle, flex: 1 }} />
          <Btn kind="navy" disabled={busy || instr.trim().length < 3} onClick={send}>Send</Btn>
        </div>
        {msg && <div style={{ fontSize: 12, color: "#B91C1C", marginTop: 6 }}>{msg}</div>}
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- 7. Employees: relieving confirmation + what ex-employees said
function EmployeesTab({ act, busy }) {
  const [data, setData] = useState({ employees: [], canUpdate: false });
  const [rev, setRev] = useState({ summary: { count: 0 }, reviews: [] });
  const [form, setForm] = useState(null);
  const [joinForm, setJoinForm] = useState(null);
  const load = useCallback(() => {
    companyApi.get("/company/hiring/employees").then((r) => setData(r.data)).catch(() => {});
    companyApi.get("/company/hiring/reviews").then((r) => setRev(r.data)).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);
  const pill = (r) => !r ? <Pill bg="#DCFCE7" color="#166534">Working</Pill> : r.status === "relieved" ? <Pill bg="#E2E8F0" color="#334155">Relieved</Pill> : <Pill bg="#FEF3C7" color="#92400E">Serving notice</Pill>;
  const sm = rev.summary || {};
  return (
    <>
      <Card title={`Employees hired through Talentera · ${data.employees.length}`}>
        <Table head={["EMPLOYEE", "ROLE · DATE OF JOINING", "JOINING STATUS", "RELIEVING", "REMARK", ""]} empty="Candidates who accept your offers appear here. When one leaves, confirm the relieving so it is added to their employment history.">
          {data.employees.map((e) => (
            <tr key={e.id}>
              <td style={td}><strong>{e.name}</strong><div style={{ fontSize: 11, color: "#64748B" }}>{e.email}</div></td>
              <td style={td}>{e.role}<div style={{ fontSize: 11, color: "#64748B" }}>DOJ {fmtDay(e.joinDate)}</div></td>
              <td style={td}>{JOIN_PILL(e.joining)}{data.canUpdate && <div><button type="button" onClick={() => setJoinForm(e)} style={{ border: "none", background: "none", color: "#1D4ED8", fontWeight: 800, fontSize: 12, cursor: "pointer", padding: 0 }}>Update joining</button></div>}</td>
              <td style={td}>{pill(e.relieving)}{e.relieving?.lastWorkingDate && <div style={{ fontSize: 11, color: "#64748B" }}>LWD {fmtDay(e.relieving.lastWorkingDate)}</div>}</td>
              <td style={{ ...td, maxWidth: 240 }}>{e.relieving?.remark || "—"}</td>
              <td style={td}>{data.canUpdate && <Btn small kind="ghost" onClick={() => setForm(e)}>{e.relieving ? "Update" : "Update relieving"}</Btn>}</td>
            </tr>
          ))}
        </Table>
      </Card>
      <div style={{ height: 14 }} />
      <Card title={`What former employees say · ${sm.count || 0} review${sm.count === 1 ? "" : "s"}`}>
        {sm.count ? (
          <>
            <div style={{ display: "flex", gap: 18, marginBottom: 10, fontSize: 14 }}>
              <span><strong style={{ fontSize: 20 }}>{sm.avgRating}</strong> / 5 average</span>
              <span><strong style={{ fontSize: 20 }}>{sm.recommendPct}%</strong> would recommend</span>
            </div>
            {rev.reviews.map((r) => (
              <div key={r.id} style={{ borderTop: "1px solid #E2E8F0", padding: "8px 0", fontSize: 13 }}>
                <span style={{ color: "#B45309", fontWeight: 800 }}>{"".repeat(r.rating)}{"".repeat(5 - r.rating)}</span>{" "}
                <span style={{ color: r.recommend ? "#166534" : "#B91C1C", fontWeight: 700 }}>{r.recommend ? "Recommends" : "Does not recommend"}</span>
                <div>{r.oneLine}</div>
                <div style={{ fontSize: 11, color: "#64748B" }}>{r.author}{r.role ? ` · ${r.role}` : ""}</div>
              </div>
            ))}
          </>
        ) : <div style={{ fontSize: 13, color: "#64748B" }}>Reviews appear here when relieved employees share their experience. Only employees you confirmed through Talentera are counted.</div>}
      </Card>
      {joinForm && <JoiningModal emp={joinForm} busy={busy} onClose={() => setJoinForm(null)} onSave={async (body) => { const r = await act(() => companyApi.put(`/company/hiring/applications/${joinForm.id}/joining`, body), "Joining status updated."); if (r) { setJoinForm(null); load(); } }} />}
      {form && <RelievingModal emp={form} busy={busy} onClose={() => setForm(null)} onSave={async (body) => { const r = await act(() => companyApi.put(`/company/hiring/applications/${form.id}/relieving`, body), "Relieving updated - added to the candidate's employment history."); if (r) { setForm(null); load(); } }} />}
    </>
  );
}

const JOIN_PILL = (j) => {
  const st = j?.status || "pending";
  const m = { pending: ["Awaiting joining", "#E0F2FE", "#075985"], joined: ["Joined", "#DCFCE7", "#166534"], deferred: ["Deferred", "#FEF3C7", "#92400E"], not_joined: ["Did not join", "#FEE2E2", "#B91C1C"] }[st];
  return <Pill bg={m[1]} color={m[2]}>{m[0]}</Pill>;
};

function JoiningModal({ emp, onClose, onSave, busy }) {
  const [f, setF] = useState({ status: emp.joining?.status || "pending", joinDate: emp.joinDate ? String(emp.joinDate).slice(0, 10) : "", note: emp.joining?.note || "" });
  const today = new Date().toISOString().slice(0, 10);
  return (
    <Modal title={`Joining · ${emp.name}`} onClose={onClose} width={500}>
      <Field label="JOINING STATUS">
        <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} style={{ ...inputStyle, width: "100%" }}>
          <option value="pending">Awaiting joining</option>
          <option value="joined">Joined</option>
          <option value="deferred">Joining deferred (new date)</option>
          <option value="not_joined">Did not join</option>
        </select>
      </Field>
      <Field label="DATE OF JOINING (DOJ)" style={{ marginTop: 10 }}>
        <input type="date" min={f.status === "deferred" ? today : undefined} value={f.joinDate} onChange={(e) => setF({ ...f, joinDate: e.target.value })} style={inputStyle} />
      </Field>
      <Field label={`NOTE${f.status === "deferred" || f.status === "not_joined" ? " *" : ""}`} style={{ marginTop: 10 }}>
        <input value={f.note} maxLength={200} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Candidate asked for 2 weeks more to serve notice" style={{ ...inputStyle, width: "100%" }} />
      </Field>
      <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 8 }}>A changed joining date is sent to the candidate, and the admin sees the final joining status in the Offers tab.</div>
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <Btn kind="navy" disabled={busy} onClick={() => onSave(f)}>Save</Btn>
        <Btn kind="ghost" onClick={onClose}>Cancel</Btn>
      </div>
    </Modal>
  );
}

function RelievingModal({ emp, onClose, onSave, busy }) {
  const r = emp.relieving || {};
  const [f, setF] = useState({ status: r.status || "relieved", lastWorkingDate: r.lastWorkingDate ? String(r.lastWorkingDate).slice(0, 10) : "", remark: r.remark || "" });
  const today = new Date().toISOString().slice(0, 10);
  return (
    <Modal title={`Relieving · ${emp.name}`} onClose={onClose} width={520}>
      <Field label="RELIEVING STATUS">
        <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} style={{ ...inputStyle, width: "100%" }}>
          <option value="notice">Serving notice period</option>
          <option value="relieved">Relieved (left the organization)</option>
        </select>
      </Field>
      <Field label={f.status === "relieved" ? "LAST WORKING DATE *" : "LAST WORKING DATE (EXPECTED)"} style={{ marginTop: 10 }}>
        <input type="date" min={emp.joinDate ? String(emp.joinDate).slice(0, 10) : undefined} max={f.status === "relieved" ? today : undefined} value={f.lastWorkingDate} onChange={(e) => setF({ ...f, lastWorkingDate: e.target.value })} style={inputStyle} />
      </Field>
      <Field label={`ONE-LINE REMARK ON EMPLOYMENT & PROFESSIONAL EXPERIENCE ${f.status === "relieved" ? "*" : ""} (${f.remark.length}/150)`} style={{ marginTop: 10 }}>
        <input value={f.remark} maxLength={150} onChange={(e) => setF({ ...f, remark: e.target.value.replace(/\n/g, " ") })} placeholder="e.g. Dependable coder with strong HCC accuracy; handled client escalations well." style={{ ...inputStyle, width: "100%" }} />
      </Field>
      <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 8 }}>This is added to the candidate's employment history as a company-verified entry and the candidate is notified.</div>
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <Btn kind="navy" disabled={busy} onClick={() => onSave(f)}>Save relieving</Btn>
        <Btn kind="ghost" onClick={onClose}>Cancel</Btn>
      </div>
    </Modal>
  );
}

function OffersTab({ apps, act, busy }) {
  const offers = apps.filter((a) => a.stage === "offered" || a.offer);
  const others = apps.filter((a) => ["hold", "rejected"].includes(a.stage) && !a.offer);
  const [audit, setAudit] = useState(null);
  const [ru, setRu] = useState(null);
  const openRunnerUps = async (a) => {
    setRu({ a, list: null });
    try { const r = await companyApi.get(`/company/hiring/applications/${a.id}/runner-ups`); setRu({ a, list: r.data.runnerUps || [] }); } catch { setRu({ a, list: [] }); }
  };
  const open = async (a) => {
    try { const r = await companyApi.get(`/company/hiring/applications/${a.id}/audit`); setAudit({ a, ...r.data }); } catch { setAudit({ a, audit: [] }); }
  };
  const viewLetter = async (id) => {
    const w = window.open("", "_blank");
    try {
      const r = await companyApi.get(`/company/hiring/applications/${id}/offer-letter`);
      if (r.data.docx || r.data.pdf) { if (w) w.close(); downloadDocx(r.data.docx || r.data.pdf); }
      else if (w) { w.document.write(r.data.html); w.document.close(); }
    }
    catch { if (w) w.close(); }
  };
  const offerPill = (o) => <Pill bg={o.status === "accepted" ? "#DCFCE7" : (o.status === "declined" || o.status === "expired") ? "#FEE2E2" : "#DBEAFE"} color={o.status === "accepted" ? "#166534" : (o.status === "declined" || o.status === "expired") ? "#B91C1C" : "#1D4ED8"}>{o.status === "sent" ? "Awaiting reply" : o.status}</Pill>;
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: 14, alignItems: "start" }}>
        <Card title={`Offer letters · ${offers.length}`}>
          <Table head={["CANDIDATE", "OFFER", "STATUS", "TRAIL"]} empty="Offer letters released after final approval appear here.">
            {offers.map((a) => (
              <tr key={a.id}>
                {nameCell(a)}
                <td style={td}>{a.offer ? <>{a.offer.role}<div style={{ fontSize: 11, color: "#64748B" }}>{a.offer.ctc} LPA · joins {fmtDay(a.offer.joinDate)}</div></> : "—"}</td>
                <td style={td}>{a.offer ? offerPill(a.offer) : "—"}{a.offer?.status === "accepted" && <div style={{ marginTop: 4 }}>{JOIN_PILL(a.joining)}</div>}</td>
                <td style={td}><div style={{ display: "flex", gap: 6 }}><Btn small kind="ghost" onClick={() => open(a)}>View trail</Btn>{a.offer && <Btn small kind="navy" onClick={() => viewLetter(a.id)}>Offer letter</Btn>}{a.offer && ["declined", "expired"].includes(a.offer.status) && <Btn small kind="gold" onClick={() => openRunnerUps(a)}>Next-best candidates</Btn>}</div></td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title={`Holds & rejections (audit) · ${others.length}`}>
          <Table head={["CANDIDATE", "OUTCOME", "NOTE", "AUDIT / ACTION"]} empty="Candidates put on hold or rejected appear here with their audit trail.">
            {others.map((a) => (
              <tr key={a.id}>
                {nameCell(a)}
                <td style={td}><StageBadge stage={a.stage} /></td>
                <td style={{ ...td, fontSize: 11, color: "#64748B" }}>{a.rejection ? `${a.rejection.round}: ${a.rejection.reason}` : ""}</td>
                <td style={td}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" }}>
                    <Btn small kind="ghost" onClick={() => open(a)}>View trail</Btn>
                    {a.stage === "hold" && <HoldActions app={a} act={act} busy={busy} />}
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
      {ru && (
        <Modal title={`Next-best candidates · ${ru.a.jobTitle || "this opening"}`} onClose={() => setRu(null)} width={560}>
          <div style={{ fontSize: 12, color: "#64748B", marginBottom: 10 }}>{`The offer to ${ru.a.candidate.name} was ${ru.a.offer.status}. These candidates for the same opening have finished their rounds, best first.`}</div>
          {ru.list === null ? <div style={{ color: "#94A3B8" }}>Loading...</div> : ru.list.length === 0 ? <div style={{ color: "#94A3B8" }}>No one else is waiting for this opening.</div> : ru.list.map((r, i) => (
            <div key={r.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderLeft: "3px solid var(--gold)", padding: "6px 10px", marginBottom: 8 }}>
              <div><div style={{ fontSize: 13, fontWeight: 800 }}>{i + 1}. {r.name}</div><div style={{ fontSize: 11.5, color: "#475569" }}>{[r.city, r.stage === "hold" ? "On hold" : "Awaiting final approval", r.examPct != null ? `Assessment ${r.examPct}%` : "", r.technicalPct != null ? `Technical ${r.technicalPct}%` : ""].filter(Boolean).join(" · ")}</div></div>
              <Pill bg="#DBEAFE" color="#1D4ED8">{r.score}%</Pill>
            </div>
          ))}
        </Modal>
      )}
      {audit && (
        <Modal title={`Audit trail · ${audit.a.candidate.name}`} onClose={() => setAudit(null)} width={620}>
          {(audit.audit || []).length === 0 ? <div style={{ color: "#94A3B8" }}>No entries yet.</div> : audit.audit.map((e, i) => (
            <div key={i} style={{ borderLeft: "3px solid var(--gold)", padding: "4px 10px", marginBottom: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800 }}>{e.action}</div>
              <div style={{ fontSize: 11.5, color: "#475569" }}>{e.detail}</div>
              <div style={{ fontSize: 10.5, color: "#94A3B8" }}>{e.by} · {fmtDate(e.at)}</div>
            </div>
          ))}
          {audit.technical?.scores?.length > 0 && (
            <div style={{ marginTop: 10, fontSize: 12 }}><strong>Panel scorecards</strong>{audit.technical.scores.map((s) => <div key={s.member}>{s.member}: {s.pct}% — {Object.entries(s.criteria || {}).map(([k, v]) => `${k} ${v}`).join(", ")}{s.notes ? ` · ${s.notes}` : ""}</div>)}</div>
          )}
        </Modal>
      )}
    </>
  );
}

// Interview workflow for ONE job opening. Anything not set follows the company-wide setup above.
function JobWorkflowCard({ data, act, busy }) {
  const jobs = data?.jobs || [];
  const base = data?.setup || {};
  const [jobId, setJobId] = useState("");
  const [f, setF] = useState(null);
  const cfgs = base.jobConfigs || {};
  const extra = (base.customRounds || []).filter((r) => r.enabled !== false);
  const baseWf = { exam: base.workflow?.exam !== false, technical: base.workflow?.technical !== false, hr: base.workflow?.hr !== false };
  extra.forEach((r) => { baseWf[`custom:${r.id}`] = base.workflow?.[`custom:${r.id}`] !== false; });
  useEffect(() => {
    if (!jobId) { setF(null); return; }
    const o = cfgs[jobId] || {};
    setF({
      wf: { ...baseWf, ...(o.workflow || {}) },
      order: o.roundOrder || base.roundOrder || "technical_first",
      techMax: o.technicalMaxMarks ?? base.technicalMaxMarks ?? 100, hrMax: o.hrMaxMarks ?? base.hrMaxMarks ?? 100,
      atype: o.assessmentType ?? base.assessmentType ?? "",
      exam: o.examCutoffPct ?? base.examCutoffPct ?? 65, tech: o.technicalCutoffPct ?? base.technicalCutoffPct ?? 60, hr: o.hrCutoffPct ?? base.hrCutoffPct ?? 60,
      techMin: o.technicalDurationMin ?? base.technicalDurationMin ?? 45, hrMin: o.hrDurationMin ?? base.hrDurationMin ?? 30,
    });
  }, [jobId, data]); // eslint-disable-line react-hooks/exhaustive-deps
  const custom = Object.keys(cfgs);
  const titleOf = (id) => jobs.find((j) => j.jobId === id)?.title || id;
  const save = () => act(() => companyApi.put(`/company/hiring/setup/job/${jobId}`, {
    workflow: f.wf, roundOrder: f.order, examCutoffPct: Number(f.exam), technicalCutoffPct: Number(f.tech), hrCutoffPct: Number(f.hr), technicalDurationMin: Number(f.techMin), hrDurationMin: Number(f.hrMin),
    technicalMaxMarks: Number(f.techMax), hrMaxMarks: Number(f.hrMax), assessmentType: f.atype || "",
  }), "Workflow saved for this job opening.");
  const reset = () => act(() => companyApi.delete(`/company/hiring/setup/job/${jobId}`), "This job now follows the company-wide workflow.");
  return (
    <Card title="Workflow for a specific job opening">
      <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 10 }}>By default every job follows the company-wide rounds and pass marks above. Pick a job to give it its own rounds, order, pass marks and durations.{custom.length ? ` Custom workflow set for: ${custom.map(titleOf).join(", ")}.` : ""}</div>
      <Field label="JOB OPENING" style={{ maxWidth: 360 }}>
        <select style={{ ...inputStyle, width: "100%" }} value={jobId} onChange={(e) => setJobId(e.target.value)}>
          <option value="">Select a job opening…</option>
          {jobs.map((j) => <option key={j.jobId} value={j.jobId}>{j.title}{cfgs[j.jobId] ? " · custom" : ""}</option>)}
        </select>
      </Field>
      {f && (
        <div style={{ marginTop: 14 }}>
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13.5, marginBottom: 12 }}>
            {[["exam", "Assessment round"], ["technical", "Technical interview"], ["hr", "HR interview"], ...extra.map((r) => [`custom:${r.id}`, r.name])].map(([k, l]) => (
              <label key={k} style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}><input type="checkbox" checked={f.wf[k] || !!(["exam", "technical", "hr"].includes(k) && data?.setup?.mandatory?.[k])} disabled={!!(["exam", "technical", "hr"].includes(k) && data?.setup?.mandatory?.[k])} title={data?.setup?.mandatory?.[k] ? "Mandatory stage: change it to optional in Setup first" : ""} onChange={(e) => setF({ ...f, wf: { ...f.wf, [k]: e.target.checked } })} /> {l}</label>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12, fontSize: 13 }}>
            <b>Stage order:</b>
            <select value={f.order} onChange={(e) => setF({ ...f, order: e.target.value })} style={{ ...inputStyle, minWidth: 280 }}>{STAGE_ORDERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Field label="ASSESSMENT PASS %"><input type="number" min="1" max="100" value={f.exam} onChange={(e) => setF({ ...f, exam: e.target.value })} style={{ ...inputStyle, width: 110 }} /></Field>
            <Field label="TECHNICAL PASS %"><input type="number" min="1" max="100" value={f.tech} onChange={(e) => setF({ ...f, tech: e.target.value })} style={{ ...inputStyle, width: 110 }} /></Field>
            <Field label="HR PASS %"><input type="number" min="1" max="100" value={f.hr} onChange={(e) => setF({ ...f, hr: e.target.value })} style={{ ...inputStyle, width: 110 }} /></Field>
            <Field label="TECHNICAL (MIN)"><input type="number" min="10" max="240" value={f.techMin} onChange={(e) => setF({ ...f, techMin: e.target.value })} style={{ ...inputStyle, width: 110 }} /></Field>
            <Field label="HR (MIN)"><input type="number" min="10" max="240" value={f.hrMin} onChange={(e) => setF({ ...f, hrMin: e.target.value })} style={{ ...inputStyle, width: 110 }} /></Field>
            <Field label="ASSESSMENT TYPE"><select value={f.atype} onChange={(e) => setF({ ...f, atype: e.target.value })} style={{ ...inputStyle, width: 170 }}>{ASSESSMENT_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="TECHNICAL MAX MARKS"><input type="number" min="10" max="1000" value={f.techMax} onChange={(e) => setF({ ...f, techMax: e.target.value })} style={{ ...inputStyle, width: 110 }} /></Field>
            <Field label="HR MAX MARKS"><input type="number" min="10" max="1000" value={f.hrMax} onChange={(e) => setF({ ...f, hrMax: e.target.value })} style={{ ...inputStyle, width: 110 }} /></Field>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
            <Btn disabled={busy} onClick={save}>Save for this job</Btn>
            {cfgs[jobId] && <Btn kind="ghost" disabled={busy} onClick={reset}>Use company-wide workflow</Btn>}
          </div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 8 }}>The assessment pass mark applies to assessments allocated for this job from now on. Candidates already in a round keep their current round.</div>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- Setup
const ASSESSMENT_TYPES = [["", "Any assessment"], ["technical", "Technical"], ["communication", "Communication"], ["ai_video", "AI / Video"]];
const typeName = (t) => (ASSESSMENT_TYPES.find(([k]) => k === t) || [])[1] || "Technical";
const STAGE_ORDERS = [
  ["technical_first", "Assessment → Technical → HR"], ["hr_first", "Assessment → HR → Technical"],
  ["tech_exam_hr", "Technical → Assessment → HR"], ["tech_hr_exam", "Technical → HR → Assessment"],
  ["hr_exam_tech", "HR → Assessment → Technical"], ["hr_tech_exam", "HR → Technical → Assessment"],
];
const TECH_PRESET_SAMPLES = {
  "Accounts Receivable": [
    "Understands full AR follow-up workflow & claim aging prioritization?",
    "Explains difference between corrected claim resubmission and formal appeal?",
    "Knows common denial codes (CO-16, CO-45, CO-97, PR-1)?",
    "Can verify claim receipt via clearinghouse reports?",
    "Explains Coordination of Benefits (COB) & primary/secondary payer rules?",
    "Knows timely filing limits and proof of timely filing requirements?",
    "Handles payer IVR/portal status checks and reference documentation?",
    "Understands credit balance and payer/patient refund timelines?",
    "Knows when & how to escalate unresolved claims to supervisor/provider rep?",
    "Communicates clearly and professionally for live payer follow-up calls?",
  ],
  "Medical Coding": [
    "Explains Excludes1 vs Excludes2 notes accurately in ICD-10-CM?",
    "Selects E/M levels properly using MDM or total time?",
    "Identifies principal diagnosis per UHDDS inpatient guidelines?",
    "Understands global surgical packages & modifiers (24, 25, 57, 59, 79)?",
    "Applies diabetes + CKD combination coding (E11.22 + N18 stage)?",
    "Knows compliant, non-leading physician query requirements?",
    "Distinguishes ICD-10-CM vs ICD-10-PCS vs CPT/HCPCS usage?",
    "Understands HCC risk adjustment specificity and M.E.A.T. criteria?",
    "Identifies bundling / NCCI edits accurately?",
    "Demonstrates strong medical terminology & anatomy accuracy?",
  ],
  "Medical Billing": [
    "Explains end-to-end RCM flow from registration to payment posting?",
    "Lists clean claim requirements (demographics, NPI, ICD-10, CPT, POS)?",
    "Applies COB / birthday rule accurately?",
    "Tracks timely filing windows and avoids late denials?",
    "Corrects misposted payments and reconciles EOB/ERA adjustments?",
    "Explains HMO vs PPO vs EPO vs POS referral & auth differences?",
    "Reconciles charge capture and charge entry against encounters/superbills?",
    "Prepares secondary claims accurately with primary EOB data?",
    "Identifies front-end vs back-end rejection root causes?",
    "Demonstrates attention to detail and compliance awareness?",
  ],
};

function SetupTab({ data, act, busy }) {
  const s = data?.setup || {};
  const [panels, setPanels] = useState(
    (s.panels || []).map((p) => ({
      ...p,
      membersText: (p.members || []).map((m) => (typeof m === "string" ? m : m?.name || "")).filter(Boolean).join(", "),
    }))
  );
  const [hrs, setHrs] = useState(s.hrs || []);
  const [techCut, setTechCut] = useState(s.technicalCutoffPct ?? 60);
  const [hrCut, setHrCut] = useState(s.hrCutoffPct ?? 60);
  const [techMin, setTechMin] = useState(s.technicalDurationMin ?? 45);
  const [hrMin, setHrMin] = useState(s.hrDurationMin ?? 30);
  const [roundOrder, setRoundOrder] = useState(STAGE_ORDERS.some(([k]) => k === s.roundOrder) ? s.roundOrder : "technical_first");
  const [mand, setMand] = useState({ exam: !!s.mandatory?.exam, technical: !!s.mandatory?.technical, hr: !!s.mandatory?.hr });
  const [atype, setAtype] = useState(s.assessmentType || "");
  const [defaultExamId, setDefaultExamId] = useState(s.defaultExamId || "");
  const [autoAllocExam, setAutoAllocExam] = useState(Boolean(s.autoAllocateExam));
  const [techMax, setTechMax] = useState(s.technicalMaxMarks ?? 100);
  const [hrMax, setHrMax] = useState(s.hrMaxMarks ?? 100);
  const [hrQs, setHrQs] = useState(Array.isArray(s.hrManualQuestions) && s.hrManualQuestions.length ? s.hrManualQuestions : [""]);
  const [chkQs, setChkQs] = useState(() => Array.from({ length: 10 }, (_, i) => (s.checklistQuestions || [])[i] || ""));
  const [teamPanelMembers, setTeamPanelMembers] = useState([]);
  const [teamPanelErr, setTeamPanelErr] = useState("");
  const [hrMode, setHrMode] = useState(s.hrAllocMode || "confirm");
  const [wf, setWf] = useState({ exam: s.workflow?.exam !== false, technical: s.workflow?.technical !== false, hr: s.workflow?.hr !== false });
  const [crit, setCrit] = useState((s.scorecardCriteria || []).join(", "));
  const [office, setOffice] = useState(s.officeAddress || "");
  const [ivDocs, setIvDocs] = useState(s.documentsToCarry || "");
  const [ivNotes, setIvNotes] = useState(s.interviewInstructions || "");
  const [rewardWaitDays, setRewardWaitDays] = useState(s.rewardWaitDays ?? 90);

  useEffect(() => {
    let live = true;
    fetchPanelMembers(true)
      .then((d) => { if (live) { setTeamPanelMembers(d.members || []); setTeamPanelErr(""); } })
      .catch((e) => { if (live) setTeamPanelErr(errMsg(e, "Could not load the panel member logins.")); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (data?.setup) {
      const s = data.setup;
      const initialPanels = s.panels && s.panels.length ? s.panels : [{ name: "General Floater Panel", specialty: "General", keywords: "", isFloater: true, members: [] }];
      setPanels(
        initialPanels.map((p) => ({
          ...p,
          membersText: (p.members || []).map((m) => (typeof m === "string" ? m : m?.name || "")).filter(Boolean).join(", "),
        }))
      );
      setHrs(s.hrs || []);
      setTechCut(s.technicalCutoffPct ?? 60);
      setHrCut(s.hrCutoffPct ?? 60);
      setRoundOrder(STAGE_ORDERS.some(([k]) => k === s.roundOrder) ? s.roundOrder : "technical_first");
      setMand({ exam: !!s.mandatory?.exam, technical: !!s.mandatory?.technical, hr: !!s.mandatory?.hr });
      setTechMax(s.technicalMaxMarks ?? 100); setHrMax(s.hrMaxMarks ?? 100); setAtype(s.assessmentType || "");
      setDefaultExamId(s.defaultExamId || ""); setAutoAllocExam(Boolean(s.autoAllocateExam));
      setHrQs(Array.isArray(s.hrManualQuestions) && s.hrManualQuestions.length ? s.hrManualQuestions : [""]);
      setChkQs(Array.from({ length: 10 }, (_, i) => (s.checklistQuestions || [])[i] || ""));
      setCrit((s.scorecardCriteria || []).join(", "));
      setOffice(s.officeAddress || "");
      setIvDocs(s.documentsToCarry || "");
      setIvNotes(s.interviewInstructions || "");
      setRewardWaitDays(s.rewardWaitDays ?? 90);
    }
  }, [data?.setup]);

  const upP = (i, k, v) => setPanels((l) => l.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  const upH = (i, k, v) => setHrs((l) => l.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  const toggleMemberPerm = async (m, roundKey) => {
    const cur = Array.isArray(m.rounds) ? m.rounds : [];
    const next = cur.includes(roundKey) ? cur.filter((x) => x !== roundKey) : [...cur, roundKey];
    const r = await act(() => companyApi.put(`/company/team/${m.id}`, { rounds: next }), `Updated ${m.name}'s round permissions.`);
    if (r) setTeamPanelMembers((prev) => prev.map((x) => (x.id === m.id ? { ...x, rounds: next } : x)));
  };

  const save = () =>
    act(
      () =>
        companyApi.put("/company/hiring/setup", {
          panels: panels.map((p) => ({
            ...p,
            name: String(p.name || "").trim() || "General Floater Panel",
            specialty: String(p.specialty || "").trim() || "General",
            keywords: String(p.keywords || "").trim(),
            isFloater: !!p.isFloater,
            capacity: Number(p.capacity) > 0 ? Number(p.capacity) : 0,
            members: (p.membersText || "").split(",").map((n) => n.trim()).filter(Boolean).map((name) => ({ name })),
          })),
          hrs,
          hrAllocMode: hrMode,
          workflow: { exam: wf.exam || mand.exam, technical: wf.technical || mand.technical, hr: wf.hr || mand.hr },
          mandatory: mand,
          roundOrder,
          assessmentType: atype,
          defaultExamId,
          autoAllocateExam: autoAllocExam && Boolean(defaultExamId),
          technicalMaxMarks: Number(techMax),
          hrMaxMarks: Number(hrMax),
          checklistQuestions: chkQs.map((x) => String(x || "").trim().slice(0, 200)).slice(0, 10),
          hrManualQuestions: hrQs.map((x) => String(x || "").trim()).filter(Boolean),
          technicalCutoffPct: Number(techCut),
          hrCutoffPct: Number(hrCut),
          technicalDurationMin: Number(techMin),
          hrDurationMin: Number(hrMin),
          scorecardCriteria: (crit || "").split(",").map((x) => x.trim()).filter(Boolean),
          officeAddress: office,
          documentsToCarry: ivDocs,
          interviewInstructions: ivNotes,
          rewardWaitDays: Number(rewardWaitDays),
        }),
      "Complete hiring workflow saved. Panel members can now proceed seamlessly across assigned rounds."
    );

  return (
    <>
      <Card title="Interview workflow (decide the rounds before hiring starts)">
        <div style={{ display: "grid", gap: 8, fontSize: 13.5 }}>
          {[["exam", "Assessment round"], ["technical", "Technical interview"], ["hr", "HR interview"]].map(([k, l]) => (
            <div key={k} style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, minWidth: 210 }}>
                <input type="checkbox" checked={wf[k] || mand[k]} disabled={mand[k]} onChange={(e) => setWf((w) => ({ ...w, [k]: e.target.checked }))} /> {l}
              </label>
              <div style={{ display: "flex", gap: 6 }}>
                {[[false, "Optional"], [true, "Mandatory"]].map(([v, t]) => (
                  <button key={t} type="button" className={`ac-ptab${mand[k] === v ? " on" : ""}`} onClick={() => { setMand((m) => ({ ...m, [k]: v })); if (v) setWf((w) => ({ ...w, [k]: true })); }}>{t}</button>
                ))}
              </div>
            </div>
          ))}
          <div style={{ fontWeight: 700, color: "#64748B" }}>Final selection and offer approval: always on, admin only.</div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 12, fontSize: 13.5 }}>
          <b>Stage order:</b>
          <select value={roundOrder} onChange={(e) => setRoundOrder(e.target.value)} style={{ ...inputStyle, minWidth: 280 }}>
            {STAGE_ORDERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <span style={{ fontSize: 11.5, color: "#64748B" }}>Final selection always comes last. You can only change the order while no candidate is in the Assessment, Technical or HR stage.</span>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 12, fontSize: 13.5 }}>
          <b>Assessment type:</b>
          <select value={atype} onChange={(e) => setAtype(e.target.value)} style={{ ...inputStyle, minWidth: 200 }}>
            {ASSESSMENT_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <span style={{ fontSize: 11.5, color: "#64748B" }}>The Assessment round then only accepts assessments of this type. A job opening can have its own type below.</span>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 12, fontSize: 13.5 }}>
          <b>Default assessment:</b>
          <select value={defaultExamId} onChange={(e) => setDefaultExamId(e.target.value)} style={{ ...inputStyle, minWidth: 240 }}>
            <option value="">None (allocate manually per batch)</option>
            {(data?.exams || []).filter((e) => e.active !== false).map((e) => (
              <option key={e._id} value={e._id}>{e.title} ({typeName(e.type)})</option>
            ))}
          </select>
          {defaultExamId && (
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>
              <input type="checkbox" checked={autoAllocExam} onChange={(e) => setAutoAllocExam(e.target.checked)} />
              Auto-allocate when applicants are shortlisted
            </label>
          )}
        </div>
        <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 8 }}>Candidates move through the rounds you keep switched on, in this order. A switched-off round is skipped automatically. Save the setup below to apply. Once a panel member selects a candidate in Technical Round, the candidate advances automatically to HR (or the next configured round).</div>
      </Card>
      <ExtraRoundsSetup setup={data?.setup} act={act} busy={busy} />
      <OfferLetterFile />
      <JobWorkflowCard data={data} act={act} busy={busy} />
      <Card title="Cutoffs & scorecard">
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Field label="TECHNICAL PASS % (PANEL AVERAGE)"><input type="number" min="1" max="100" value={techCut} onChange={(e) => setTechCut(e.target.value)} style={{ ...inputStyle, width: 110 }} /></Field>
          <Field label="HR ROUND PASS % (OF TOTAL HR MARKS)"><input type="number" min="1" max="100" value={hrCut} onChange={(e) => setHrCut(e.target.value)} style={{ ...inputStyle, width: 110 }} /></Field>
          <Field label="TECHNICAL MAX MARKS"><input type="number" min="10" max="1000" value={techMax} onChange={(e) => setTechMax(e.target.value)} style={{ ...inputStyle, width: 110 }} /></Field>
          <Field label="HR MAX MARKS"><input type="number" min="10" max="1000" value={hrMax} onChange={(e) => setHrMax(e.target.value)} style={{ ...inputStyle, width: 110 }} /></Field>
          <Field label="TECHNICAL INTERVIEW (MIN)"><input type="number" min="10" max="240" value={techMin} onChange={(e) => setTechMin(e.target.value)} style={{ ...inputStyle, width: 110 }} /></Field>
          <Field label="HR INTERVIEW (MIN)"><input type="number" min="10" max="240" value={hrMin} onChange={(e) => setHrMin(e.target.value)} style={{ ...inputStyle, width: 110 }} /></Field>
          <Field label="SCORECARD CRITERIA (COMMA SEPARATED)" style={{ flex: 1, minWidth: 260 }}><input value={crit} onChange={(e) => setCrit(e.target.value)} style={{ ...inputStyle, width: "100%" }} /></Field>
        </div>
        <div style={{ fontSize: 12, color: "#1E3A8A", marginTop: 8, background: "#EFF6FF", borderRadius: 8, padding: "8px 10px" }}>Maximum marks: technical = 10 per criterion ({(crit || "").split(",").filter((x) => x.trim()).length || 0} criteria = {((crit || "").split(",").filter((x) => x.trim()).length || 0) * 10} marks, pass at {techCut}%) · HR = 10 for each of the 5 categories (+10 if you add a manual question) = 50 or 60 marks, pass at {hrCut}% · Assessment = marks of the exam you allocate, pass at its cutoff.</div>
        <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 6 }}>The exam cutoff is set when you allocate an exam (Candidate Performance tab). The technical pass mark is used for panel-average results.</div>
      </Card>
      <Card
        title="Technical round questions (10-question checklist)"
        right={
          <select value="" onChange={(e) => { const list = TECH_PRESET_SAMPLES[e.target.value]; if (list) setChkQs(list.slice(0, 10)); }} style={{ ...inputStyle, padding: "4px 8px", fontSize: 12 }}>
            <option value="">Load domain preset…</option>
            {Object.keys(TECH_PRESET_SAMPLES).map((k) => <option key={k} value={k}>{k} (10)</option>)}
          </select>
        }
      >
        <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 8 }}>Configure the default 10 technical questions here once so panel members auto-load them without typing per candidate.</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 6 }}>
          {chkQs.map((q, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 22, fontSize: 12, fontWeight: 800, color: "#64748B" }}>{i + 1}.</span>
              <input value={q} maxLength={200} onChange={(e) => setChkQs((l) => l.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Question ${i + 1}`} style={{ ...inputStyle, flex: 1 }} />
            </div>
          ))}
        </div>
      </Card>
      <Card title="HR round evaluation criteria & questions">
        <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 8 }}>The five standard categories (salary, relocation, shift, joining availability / notice period, communication and role fit) are fixed by Talentera. Add your own manual questions here (up to 5); every candidate who reaches the HR round gets them, and HR can still add more for one candidate.</div>
        <div style={{ display: "grid", gap: 6, maxWidth: 640 }}>
          {hrQs.map((q, i) => (
            <div key={i} style={{ display: "flex", gap: 6 }}>
              <input value={q} maxLength={300} onChange={(e) => setHrQs((l) => l.map((x, j) => (j === i ? e.target.value : x)))} placeholder="e.g. Are you open to a 6-month contract-to-hire?" style={{ ...inputStyle, width: "100%" }} />
              {hrQs.length > 1 && <Btn small kind="ghost" onClick={() => setHrQs((l) => l.filter((_, j) => j !== i))}>Remove</Btn>}
            </div>
          ))}
          {hrQs.length < 5 && <div><Btn small kind="ghost" onClick={() => setHrQs((l) => [...l, ""])}>+ Add question</Btn></div>}
        </div>
        <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 8 }}>Saved with the Save button at the bottom of Setup. Candidates already in the HR round keep the questions they have.</div>
      </Card>
      <Card title="Interview details (office address, documents, instructions)">
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <Field label="OFFICE ADDRESS (OFFLINE ROUNDS)" style={{ flex: 1, minWidth: 240 }}><input value={office} onChange={(e) => setOffice(e.target.value)} style={{ ...inputStyle, width: "100%" }} /></Field>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
          <Field label="DOCUMENTS TO CARRY" style={{ flex: 1, minWidth: 260 }}><input value={ivDocs} onChange={(e) => setIvDocs(e.target.value)} placeholder="e.g. Resume, ID proof, certificates, 2 photos" style={{ ...inputStyle, width: "100%" }} /></Field>
          <Field label="INTERVIEW INSTRUCTIONS" style={{ flex: 1, minWidth: 260 }}><input value={ivNotes} onChange={(e) => setIvNotes(e.target.value)} placeholder="e.g. Report 15 minutes early, formal dress" style={{ ...inputStyle, width: "100%" }} /></Field>
        </div>
        <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 6 }}>Date, time, mode and meeting link are set when you allocate the technical round. These details are added to each candidate's notification and email.</div>
      </Card>
      <Card title="Specialty interview panels" right={<Btn small kind="ghost" onClick={() => setPanels((l) => [...l, { name: "", specialty: "", keywords: "", isFloater: false, membersText: "" }])}>+ Add panel</Btn>}>
        {panels.map((p, i) => {
          const parsed = (p.membersText || "").split(",").map((n) => n.trim()).filter(Boolean);
          return (
            <div key={i} style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: 12, marginBottom: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1.4fr 1.6fr auto auto", gap: 8, alignItems: "end" }}>
                <Field label="PANEL NAME"><input value={p.name} onChange={(e) => upP(i, "name", e.target.value)} style={{ ...inputStyle, width: "100%" }} placeholder="e.g. General Floater Panel" /></Field>
                <Field label="MATCH KEYWORDS"><input value={p.keywords} onChange={(e) => upP(i, "keywords", e.target.value)} style={{ ...inputStyle, width: "100%" }} placeholder="hcc, risk adjustment" /></Field>
                <Field label="MAX CANDIDATES (0 = NO LIMIT)"><input type="number" min="0" max="500" value={p.capacity ?? 0} onChange={(e) => upP(i, "capacity", e.target.value)} style={{ ...inputStyle, width: 110 }} /></Field>
                <Field label="MEMBERS (COMMA SEPARATED)"><input value={p.membersText} onChange={(e) => upP(i, "membersText", e.target.value)} style={{ ...inputStyle, width: "100%" }} placeholder="e.g. Priya S, Vikram, Alex" /></Field>
                <label style={{ fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap" }}><input type="checkbox" checked={!!p.isFloater} onChange={(e) => upP(i, "isFloater", e.target.checked)} /> Floater</label>
                <Btn small kind="red" onClick={() => setPanels((l) => l.filter((_, j) => j !== i))}>Remove</Btn>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
                <span style={{ fontSize: 11, color: "#64748B", fontWeight: 700 }}>Active Members:</span>
                {parsed.length > 0 ? (
                  parsed.map((nm) => (
                    <Pill key={nm} bg="#EDE9FE" color="#6D28D9">{nm}</Pill>
                  ))
                ) : (
                  <span style={{ fontSize: 11, color: "#B45309" }}>No members yet — type interviewer names separated by comma above (e.g. Priya Sharma, Alex)</span>
                )}
              </div>
            </div>
          );
        })}
        {panels.length === 0 && (
          <div style={{ fontSize: 12.5, color: "#64748B", padding: "12px 0" }}>
            No panels configured yet. Click <strong>+ Add panel</strong> above or click Save Setup to initialize the default floater panel.
          </div>
        )}
      </Card>
      <Card title="How candidates reach an HR executive">
        <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 10 }}>
          Applies when HR executive logins exist (create them under Team logins). When the technical specialist moves a candidate to HR, the candidate is handled like this:
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          {[["auto", "Automatic", "The system assigns an HR straight away (city first, then specialty, then the lightest load) and tells them."],
            ["confirm", "Suggest and confirm (recommended)", "The system suggests an HR. Nothing is sent until you review the list in the HR tab and click Confirm allocation."],
            ["manual", "Manual", "The candidate waits as Unassigned and you choose the HR for each one."]].map(([k, t, d]) => (
            <label key={k} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 10px", border: `1px solid ${hrMode === k ? "#E5A823" : "#E2E8F0"}`, background: hrMode === k ? "#FFFBEB" : "#fff", borderRadius: 8, cursor: "pointer" }}>
              <input type="radio" name="hrAllocMode" checked={hrMode === k} onChange={() => setHrMode(k)} style={{ marginTop: 3 }} />
              <span><strong style={{ fontSize: 13 }}>{t}</strong><span style={{ display: "block", fontSize: 12, color: "#64748B" }}>{d}</span></span>
            </label>
          ))}
        </div>
      </Card>
      <Card title="HR round owners" right={<Btn small kind="ghost" onClick={() => setHrs((l) => [...l, { name: "", role: "", city: "", specialty: "" }])}>+ Add HR</Btn>}>
        {hrs.map((h, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "1.2fr 1.2fr 1fr 1.2fr auto", gap: 8, alignItems: "end", marginBottom: 8 }}>
            <Field label="NAME"><input value={h.name} onChange={(e) => upH(i, "name", e.target.value)} style={{ ...inputStyle, width: "100%" }} /></Field>
            <Field label="ROLE"><input value={h.role} onChange={(e) => upH(i, "role", e.target.value)} style={{ ...inputStyle, width: "100%" }} placeholder="Sr HR BP" /></Field>
            <Field label="CITY"><input value={h.city} onChange={(e) => upH(i, "city", e.target.value)} style={{ ...inputStyle, width: "100%" }} /></Field>
            <Field label="SPECIALTY KEYWORDS"><input value={h.specialty} onChange={(e) => upH(i, "specialty", e.target.value)} style={{ ...inputStyle, width: "100%" }} placeholder="hcc, e/m" /></Field>
            <Btn small kind="red" onClick={() => setHrs((l) => l.filter((_, j) => j !== i))}>Remove</Btn>
          </div>
        ))}
        {hrs.length === 0 && <div style={{ fontSize: 12.5, color: "#94A3B8" }}>No HRs added yet.</div>}
      </Card>
      <Card title="Panel member round permissions">
        <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 10 }}>
          Choose which interview rounds each panel member can conduct. Once candidates are allocated, panel members automatically proceed through all their permitted rounds (Technical → HR → Extra) without requiring separate Admin approval at each step.
        </div>
        {teamPanelMembers.length === 0 ? (
          <div style={{ fontSize: 12.5, color: teamPanelErr ? "#B91C1C" : "#94A3B8" }}>{teamPanelErr || "No panel member logins yet. Add them under Settings → Team Logins or Panel Members."}</div>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {teamPanelMembers.map((m) => {
              const rs = Array.isArray(m.rounds) ? m.rounds : [];
              return (
                <div key={m.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, padding: "8px 10px", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8 }}>
                  <div>
                    <strong style={{ fontSize: 13 }}>{m.name}</strong> <span style={{ fontSize: 11.5, color: "#64748B" }}>({m.responsibility || "Technical"})</span>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {[["technical", "Technical"], ["hr", "HR"], ["custom", "Extra rounds"]].map(([rk, rl]) => (
                      <button key={rk} type="button" disabled={busy} onClick={() => toggleMemberPerm(m, rk)} className={`ac-ptab${rs.includes(rk) ? " on" : ""}`}>{rl}</button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <Card title="Employee Referral Reward Waiting Period">
        <Field label="ELIGIBILITY WAIT PERIOD AFTER JOINING (DAYS)">
          <input type="number" min="0" max="3650" value={rewardWaitDays} onChange={(e) => setRewardWaitDays(e.target.value)} style={{ ...inputStyle, width: 120 }} />
        </Field>
        <div style={{ fontSize: 12, color: "#64748B", marginTop: 6 }}>
          Number of days after a referred candidate joins before the referring employee becomes eligible for a reward (default: 90 days).
        </div>
      </Card>
      <Btn kind="gold" disabled={busy} onClick={save}>Save setup</Btn>
    </>
  );
}
