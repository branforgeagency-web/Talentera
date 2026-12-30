import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import companyApi from "../api/companyClient";
import { dashboardName } from "../utils/dashboardName.js";
import { useDashboardTheme } from "../utils/dashboardTheme.js";
import { useCompanyAuth } from "../context/CompanyAuthContext.jsx";
import HrDashboard from "../components/hiring/HrDashboard.jsx";
import RecruitmentOverview from "../components/hiring/RecruitmentOverview.jsx";
import AllCandidates from "../components/hiring/AllCandidates.jsx";
import PanelMembers from "../components/hiring/PanelMembers.jsx";
import Icon from "../components/icons/Icon.jsx";
import InterviewRecords from "../components/hiring/InterviewRecords.jsx";
import CompanyFinancePanel from "../components/company/CompanyFinancePanel.jsx";
import CompanyIntegrationsPanel from "../components/company/CompanyIntegrationsPanel.jsx";
import GettingStarted from "../components/company/GettingStarted.jsx";
import { companyStatus } from "../utils/companyWaiting.js";
import AdminMonitor from "../components/hiring/AdminMonitor.jsx";
import { Card, Btn } from "../components/hiring/hiringUi.jsx";
import CompanyJobs from "./CompanyJobs.jsx";
import CompanyPortal from "./CompanyPortal.jsx";
import CompanyHiring from "./CompanyHiring.jsx";
import CompanyTeam from "./CompanyTeam.jsx";
import CompanyEmployees from "../components/company/CompanyEmployees.jsx";
import CustomRubric from "../components/company/CustomRubric.jsx";
import "../styles/companyMain.css";

// Main company dashboard (after registration / KYC): one sidebar, each item hosts the existing screen.
const SECTIONS = [
  ["overview", "Recruitment Overview", "home"],
  ["jobs", "Job Posts", "briefcase"],
  ["rubric", "Custom Rubric", "target"],
  ["candidates", "Candidates", "users"],
  ["hiring", "Hiring Flow", "flow"],
  ["panel", "Panel Members", "headset"],
  ["records", "Interview Records", "target"],
  ["reports", "Reports", "chart"],
  ["connect", "Connect Tools", "flow"],
  ["toolrequests", "Tool Requests", "clipboard"],
  ["invoices", "Invoices", "clipboard"],
  ["payments", "Payments", "check"],
  ["gst", "GST Details", "shield"],
  ["settings", "Setup", "settings"],
  ["notifications", "Notifications", "bell"],
];

// Department logins (Training Manager, Technical, Finance) and custom roles see only what their access allows.
// Everyone else keeps the full menu; Integrations and Finance stay under Settings > Team Logins for the head admin.
const NEEDS = { overview: "applicants.view", jobs: "jobs.view", candidates: "applicants.view", hiring: "applicants.view", panel: "panels.manage", records: "applicants.view", reports: "applicants.view", connect: "integrations.view", toolrequests: "integrations.view", invoices: "finance.view", payments: "finance.view", gst: "finance.view", notifications: "applicants.view" };
// The main admin sets up the team and watches: running the hiring is the HR Manager's work.
const HIRING_WORK = ["rubric", "hiring"];
// Technical and Finance screens: the main admin opens them under Setup instead.
const DEPARTMENT = ["connect", "toolrequests", "invoices", "payments", "gst"];
// Training Manager = specialty-based hiring only. HR's screens open only if the main admin gives that access.
const TRAINING_NEEDS = { overview: "applicants.view", candidates: "applicants.view", records: "applicants.view", notifications: "applicants.view", jobs: "jobs.create", hiring: "applicants.shortlist", panel: "panels.manage" };
export function sectionsFor(teamUser, viewOnly = false) {
  const access = teamUser?.access;
  if (!Array.isArray(access)) return SECTIONS.filter(([k]) => !DEPARTMENT.includes(k) && !(viewOnly && HIRING_WORK.includes(k)));
  const training = teamUser.role === "training_manager";
  const needs = training ? TRAINING_NEEDS : NEEDS;
  return SECTIONS.filter(([k]) => needs[k] && access.includes(needs[k])).map((s) => (training && s[0] === "overview" ? ["overview", "Hiring by Specialty", "home"] : s));
}

function CompanyDetails({ goto, isHead, viewOnly, isHrManager }) {
  const navigate = useNavigate();
  const [c, setC] = useState(null);
  useEffect(() => {
    let live = true;
    companyApi.get("/company/me").then((r) => { if (live) setC(r.data.company); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!c) return null;
  const verified = c.kycStatus === "verified" || Boolean(c.kycVerifiedAt);
  const review = c.kycStatus === "under_review";
  const status = companyStatus(c);
  let score = 25;
  if (c.stage1a && Object.keys(c.stage1a).length > 2) score += 20;
  if (verified) score += 35; else if (review) score += 15;
  if (c.stage2 && Object.keys(c.stage2).length > 2) score += 10;
  if (c.jdPublished) score += 10;
  score = Math.min(score, 100);
  const badge = score >= 85 ? { l: "GOLD TRUST", c: "#15803D", b: "#DCFCE7" } : score >= 60 ? { l: "SILVER TRUST", c: "#B45309", b: "#FEF3C7" } : { l: "LOW TRUST", c: "#B91C1C", b: "#FEE2E2" };
  const when = c.kycVerifiedAt ? new Date(c.kycVerifiedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
  const name = c.companyName || "Your company";
  const first = name.split(" ")[0];
  const rest = name.split(" ").slice(1).join(" ");
  return (
    <div className="cd-hero">
      <div className="cd-id">
        <div className="cd-logo">{name.charAt(0).toUpperCase()}</div>
        <div style={{ minWidth: 0 }}>
          <span className={`cd-eyebrow${verified ? "" : " warn"}`}>{status.label}</span>
          <div className="cd-name"><em>{first}</em> {rest}</div>
          <div className="cd-meta">{[c.branchName && `${c.branchName} branch`, c.contactName, c.email, c.phone || c.mobile].filter(Boolean).map((x) => <span key={x}>{x}</span>)}</div>
        </div>
      </div>
      <div className="cd-stats">
        <div className="cd-tile"><small>TRUST SCORE</small><b style={{ color: badge.c === "#B91C1C" ? "#FCA5A5" : "var(--t-hi, #F5C95B)" }}>{score}%</b><span>{badge.l}</span></div>
        <div className="cd-tile"><small>COMPANY PROFILE</small><b style={{ fontSize: 17, color: verified ? "#4ADE80" : review ? "#FCD34D" : "#FCA5A5" }}>{status.short}</b><span>{verified && c.kycApprovedBy ? `By ${c.kycApprovedBy}${when ? ` · ${when}` : ""}` : verified ? "" : status.key === "waiting" ? "Talentera is filling it in" : status.key === "review" ? "By Talentera" : "Needed to post jobs"}</span></div>
        {isHead && (
          <div className="cd-actions" style={{ alignSelf: "center" }}>
            {verified ? (viewOnly ? <button type="button" className="cd-btn gold" onClick={() => goto("settings", "team")}>Open Setup</button> : <button type="button" className="cd-btn gold" onClick={() => goto("jobs")}>+ Post JD</button>) : status.action && <button type="button" className="cd-btn gold" onClick={() => navigate(status.action.to)}>{status.action.label}</button>}
            {(verified || review) && <button type="button" className="cd-btn line" onClick={() => navigate("/companies/review")}>View profile</button>}
          </div>
        )}
        {isHrManager && verified && (
          <div className="cd-actions" style={{ alignSelf: "center" }}><button type="button" className="cd-btn gold" onClick={() => goto("jobs")}>+ Post JD</button></div>
        )}
      </div>
    </div>
  );
}

function Notifications({ onRead }) {
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  useEffect(() => {
    let live = true;
    companyApi.get("/company/notifications").then((r) => { if (live) setItems(r.data.notifications || []); }).catch(() => { if (live) setItems([]); });
    return () => { live = false; };
  }, []);
  const markAll = async () => {
    try { await companyApi.post("/company/notifications/mark-read"); setItems((l) => (l || []).map((n) => ({ ...n, read: true }))); onRead && onRead(); } catch { /* ignore */ }
  };
  return (
    <Card title={`Notifications${items ? ` (${items.length})` : ""}`} right={<Btn small kind="ghost" onClick={markAll}>Mark all read</Btn>}>
      {!items ? <div>Loading…</div> : items.length === 0 ? <div style={{ color: "#94A3B8" }}>No notifications yet.</div> : items.map((n) => {
        const url = n.meta?.actionUrl || (n.type?.startsWith("assessment") ? "/companies/hiring?tab=exams" : null);
        return (
          <div key={n._id} onClick={() => url && navigate(url)} style={{ padding: "10px 4px", borderTop: "1px solid #F1F5F9", background: n.read ? "transparent" : "#FEFCE8", cursor: url ? "pointer" : "default" }}>
            <div style={{ fontWeight: 800, fontSize: 13 }}>{n.title}</div>
            <div style={{ fontSize: 12.5, color: "#475569" }}>{n.message}</div>
            <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>{new Date(n.createdAt).toLocaleString()}</div>
          </div>
        );
      })}
    </Card>
  );
}

export default function CompanyMain() {
  const { company, logout } = useCompanyAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  useDashboardTheme(company);
  const viewOnly = !company?.teamUser && Boolean(company?.headViewOnly);
  const isHrManager = company?.teamUser?.role === "hr_manager";
  const isTraining = company?.teamUser?.role === "training_manager";
  const sections = sectionsFor(company?.teamUser, viewOnly);
  const section = sections.some(([k]) => k === params.get("section")) ? params.get("section") : sections[0]?.[0] || "none";
  const seesNotices = sections.some(([k]) => k === "notifications");
  const [candTab, setCandTab] = useState(() => (params.get("tab") === "employees" ? "employees" : "all"));
  const [settingsTab, setSettingsTab] = useState(() => (["setup", "employees"].includes(params.get("tab")) ? params.get("tab") : "team"));
  useEffect(() => {
    const t = params.get("tab");
    if (section === "candidates" && (t === "employees" || t === "all" || t === "directory")) setCandTab(t);
    if (section === "settings" && (t === "setup" || t === "team" || t === "employees")) setSettingsTab(t);
  }, [params, section]);
  const [unread, setUnread] = useState(0);
  const goto = useCallback((k, tab) => { setParams(tab ? { section: k, tab } : { section: k }); try { document.querySelector(".cm-body")?.scrollTo({ top: 0 }); window.scrollTo({ top: 0 }); } catch { /* ignore */ } }, [setParams]);
  const loadUnread = useCallback(() => {
    if (!seesNotices) return;
    companyApi.get("/company/notifications").then((r) => setUnread((r.data.notifications || []).filter((n) => !n.read).length)).catch(() => {});
  }, [seesNotices]);
  useEffect(() => { loadUnread(); }, [loadUnread, section]);
  const title = sections.find(([k]) => k === section)?.[1] || "Dashboard";
  const isHead = !company?.teamUser;
  const dashName = dashboardName(company?.teamUser);
  const person = company?.teamUser ? company.teamUser.name : (company?.contactName || "Admin");

  const content = () => {
    switch (section) {
      case "overview": return <>{!isTraining && <CompanyDetails goto={goto} isHead={isHead} viewOnly={viewOnly} isHrManager={isHrManager} />}{(isHead || isHrManager) && <GettingStarted goto={goto} hrManager={isHrManager} />}{isHrManager || isTraining ? <HrDashboard goto={goto} training={isTraining} access={company?.teamUser?.access} /> : <RecruitmentOverview viewOnly={viewOnly} onOpen={(t) => {
        if (viewOnly && (t === "approval" || t === "assessments" || t === "setup" || !["allocation", "monitor", "admin", "candidates"].includes(t))) return goto("reports");
        if (t === "allocation") goto("panel");
        else if (t === "monitor") goto("reports");
        else if (t === "admin") goto("settings", "team");
        else if (t === "setup") goto("settings", "setup");
        else if (t === "employees") goto("candidates", "employees");
        else if (t === "candidates") goto("candidates", "all");
        else if (t === "assessments") goto("hiring", "exams");
        else goto("hiring", t);
      }} />}</>;
      case "jobs": return <CompanyJobs embedded />;
      case "rubric": return <CustomRubric isHead={isHead || isHrManager} />;
      case "candidates": return (
        <>
          <div className="ac-seg" role="tablist">
            <button type="button" className={candTab === "all" ? "on" : ""} onClick={() => setCandTab("all")}>All candidates · profiles</button>
            {!viewOnly && <button type="button" className={candTab === "directory" ? "on" : ""} onClick={() => setCandTab("directory")}>Verified talent directory</button>}
            {!viewOnly && <button type="button" className={candTab === "employees" ? "on" : ""} onClick={() => setCandTab("employees")}>Employees &amp; relieving</button>}
          </div>
          {candTab === "all" || viewOnly ? <AllCandidates /> : candTab === "directory" ? <CompanyPortal embedded /> : <CompanyHiring embedded onlySection="employees" />}
        </>
      );
      case "hiring": return <CompanyHiring embedded />;
      case "panel": return <PanelMembers viewOnly={viewOnly} manage={!isTraining} section={params.get("tab") || ""} onOpenHiring={(t) => goto("hiring", t)} />;
      case "records": return <InterviewRecords />;
      case "reports": return <AdminMonitor viewOnly={viewOnly} />;
      case "connect": case "toolrequests": return <CompanyIntegrationsPanel view={section} />;
      case "invoices": case "payments": case "gst": return <CompanyFinancePanel view={section} />;
      case "settings": return (
        <>
          {isHead || isHrManager ? (
            <>
              <div className="ac-seg" role="tablist">
                <button type="button" className={settingsTab === "team" ? "on" : ""} onClick={() => setSettingsTab("team")}>{isHead ? "Team & company profile" : "Hiring team"}</button>
                <button type="button" className={settingsTab === "employees" ? "on" : ""} onClick={() => setSettingsTab("employees")}>Employees</button>
                {!viewOnly && <button type="button" className={settingsTab === "setup" ? "on" : ""} onClick={() => setSettingsTab("setup")}>Interview rounds &amp; panels</button>}
              </div>
              {settingsTab === "team" ? (
                <>
                  {isHead && <Card title="Company profile & KYC"><div style={{ fontSize: 13, color: "#475569", marginBottom: 10 }}>Talentera keeps your company profile and KYC documents up to date. You can check them here and ask for a change.</div><Link to="/companies/review"><Btn small kind="navy">View company profile</Btn></Link></Card>}
                  <CompanyTeam embedded />
                </>
              ) : settingsTab === "employees" || viewOnly ? (
                <CompanyEmployees />
              ) : (
                <CompanyHiring embedded onlySection="setup" />
              )}
            </>
          ) : <Card title="Setup"><div style={{ color: "#64748B" }}>Only the head admin can change company settings and team logins.</div></Card>}
        </>
      );
      case "notifications": return <Notifications onRead={loadUnread} />;
      default: return <Card title="No access yet"><div style={{ color: "#64748B" }}>Your login has no sections switched on. Please ask your company admin.</div></Card>;
    }
  };

  const sub = { overview: isTraining ? "Choose a specialty and allocate its candidates to the right interviewer" : "Track and manage your hiring process at a glance", jobs: "Create, publish and manage requisitions", rubric: "Scoring rubric and pre-candidate actions for your job posts", candidates: "Verified talent and your hiring candidates", hiring: "Batch hiring: exam, technical, HR, approval and offers", panel: "Interview panel and allocation", reports: "Monitor every candidate in one place", settings: "Company profile and team logins", notifications: "Everything that needs your attention", records: "Every interview score, note and result", connect: "Send hiring updates to Slack or your own system", toolrequests: "Ask Talentera to connect a tool for you", invoices: "What Talentera charges, and what is still to pay", payments: "Every payment Talentera has received from you", gst: "Used on every Talentera invoice" }[section];
  return (
    <div className="cm-shell">
      <aside className="cm-side">
        <div className="cm-brand" onClick={() => goto("overview")}>
          <img src="/logo-white.png" alt="Talentera" />
          <small>{dashName.toUpperCase()}</small>
        </div>
        <div className="cm-eyebrow">WORKSPACE</div>
        {sections.map(([k, label, icon]) => (
          <button key={k} type="button" className={`cm-item${section === k ? " on" : ""}`} onClick={() => goto(k)}>
            <span className="cm-ico"><Icon name={icon} size={17} /></span><span>{label}</span>{k === "notifications" && unread > 0 && <span className="cm-badge">{unread}</span>}
          </button>
        ))}
        {!(company?.teamUser && Array.isArray(company.teamUser.access)) && <div className="cm-side-foot">
          <div className="cm-foot-card"><b>Hiring is a team sport</b>{viewOnly ? "Add your HR Manager under Setup. They run the hiring." : "Add interview panel members under Setup."}</div>
        </div>}
      </aside>
      <div className="cm-main">
        <div className="cm-top">
          <div><span className="cm-eyebrow-top">{title.toUpperCase()}</span><h1>{dashName}</h1><small>{sub}</small></div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="cm-chip"><i>{String(person).charAt(0).toUpperCase()}</i>{person} · {[company?.companyName || "Company", company?.branchName].filter(Boolean).join(", ")}</span>
            <button type="button" className="cm-out" onClick={() => { logout(); navigate("/companies"); }}>Logout</button>
          </div>
        </div>
        <div className="cm-body">{content()}</div>
      </div>
    </div>
  );
}
