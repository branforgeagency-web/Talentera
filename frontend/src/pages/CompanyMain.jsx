import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import companyApi from "../api/companyClient";
import { dashboardName } from "../utils/dashboardName.js";
import { useDashboardTheme } from "../utils/dashboardTheme.js";
import { useCompanyAuth } from "../context/CompanyAuthContext.jsx";
import HrDashboard from "../components/hiring/HrDashboard.jsx";
import AllCandidates from "../components/hiring/AllCandidates.jsx";
import PanelMembers from "../components/hiring/PanelMembers.jsx";
import InterviewRecords from "../components/hiring/InterviewRecords.jsx";
import CompanyFinancePanel from "../components/company/CompanyFinancePanel.jsx";
import CompanyIntegrationsPanel from "../components/company/CompanyIntegrationsPanel.jsx";
import GettingStarted from "../components/company/GettingStarted.jsx";
import { companyStatus } from "../utils/companyWaiting.js";
import RecruitmentOverview from "../components/hiring/RecruitmentOverview.jsx";
import DashShell from "../components/company/DashShell.jsx";
import CompanyRecord from "../components/company/CompanyRecord.jsx";
import SampleFlow from "../components/company/SampleFlow.jsx";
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
const LABELS = {
  overview: ["Overview", "home"], company: ["Company Details", "clipboard"], jobs: ["Job Posts", "briefcase"], rubric: ["Custom Rubric", "target"], candidates: ["Candidates", "users"], hiring: ["Hiring Flow", "flow"],
  panel: ["Panel Members", "headset"], records: ["Interview Records", "target"], progress: ["Reports", "chart"],
  tools: ["Tools Overview", "home"], connect: ["Connect Tools", "flow"], toolrequests: ["Tool Requests", "clipboard"], toollog: ["Delivery Log", "list"],
  billing: ["Billing Overview", "home"], plan: ["Charges", "trending"], invoices: ["Invoices", "clipboard"], payments: ["Payments", "check"], gst: ["GST Details", "shield"],
  sample: ["Sample Flow", "list"], settings: ["Setup", "settings"], notifications: ["Notifications", "bell"],
};
// The main admin has one item for each department; its own tabs are inside.
const ADMIN_LABELS = { tools: ["Technical & Tools", "flow"], billing: ["Billing & GST", "shield"], settings: ["Team & Setup", "settings"] };
const TRAINING_LABELS = { overview: ["Hiring by Specialty", "home"], jobs: ["Open Jobs", "briefcase"] };
const RUNS_HIRING = ["overview", "jobs", "rubric", "candidates", "hiring", "panel", "records", "progress", "settings", "notifications"];
const NOT_FOR_VIEWING = ["rubric", "hiring", "settings"];
const MENUS = {
  hr_manager: RUNS_HIRING,
  branch_admin: RUNS_HIRING.filter((k) => k !== "settings"),
  recruiter: RUNS_HIRING.filter((k) => k !== "settings"),
  viewer: RUNS_HIRING.filter((k) => !NOT_FOR_VIEWING.includes(k)),
};
// The main admin watches the hiring once an HR Manager runs it.
const adminMenu = (viewOnly) => ["overview", "company", ...RUNS_HIRING.slice(1, -2).filter((k) => !viewOnly || !NOT_FOR_VIEWING.includes(k)), "tools", "billing", "settings", "sample", "notifications"];
// Training Manager, Technical, Finance and custom roles: the menu follows the access the main admin gave.
const NEEDS = {
  overview: "applicants.view", jobs: "jobs.view", candidates: "applicants.view", hiring: "applicants.view", panel: "panels.manage", records: "applicants.view", progress: "applicants.view",
  tools: "integrations.view", connect: "integrations.view", toolrequests: "integrations.view", toollog: "integrations.view",
  billing: "finance.view", plan: "finance.view", invoices: "finance.view", payments: "finance.view", gst: "finance.view", notifications: "applicants.view",
};
// Specialty-based hiring: shortlisting (Hiring Flow) opens only if the main admin gives that access.
const TRAINING_NEEDS = { overview: "applicants.view", jobs: "jobs.view", candidates: "applicants.view", hiring: "applicants.shortlist", panel: "interviews.assign", records: "applicants.view", progress: "applicants.view", notifications: "applicants.view" };
export function sectionsFor(teamUser, viewOnly = false) {
  const access = teamUser?.access;
  const training = teamUser?.role === "training_manager";
  const needs = training ? TRAINING_NEEDS : NEEDS;
  // A login with its own access list keeps the menu of its role, without what is not ticked, plus any department given to it.
  const runs = Array.isArray(access) && ["hr_manager", "branch_admin", "recruiter"].includes(teamUser.role) ? { ...NEEDS, rubric: "jobs.create", settings: "panels.manage", panel: teamUser.role === "recruiter" ? "interviews.assign" : "applicants.view" } : null;
  const keys = runs ? [...MENUS[teamUser.role], ...Object.keys(NEEDS).filter((k) => !RUNS_HIRING.includes(k))].filter((k) => access.includes(runs[k]))
    : Array.isArray(access) ? Object.keys(needs).filter((k) => access.includes(needs[k]))
    : !teamUser ? adminMenu(viewOnly)
      : teamUser.isBackupAdmin ? MENUS.branch_admin : MENUS[teamUser.role] || MENUS.viewer;
  const names = { ...LABELS, ...(!teamUser ? ADMIN_LABELS : training ? TRAINING_LABELS : {}) };
  return keys.map((k) => [k, ...names[k]]);
}
// Links in emails and notices may name a page this login does not have; open the closest one.
const MOVED = { reports: ["progress", "overview"], rubric: ["settings"], hiring: ["progress"], connect: ["tools"], toolrequests: ["tools"], toollog: ["tools"], plan: ["billing"], invoices: ["billing"], payments: ["billing"], gst: ["billing"] };
export function openSection(asked, keys) {
  return [asked, ...(MOVED[asked] || [])].find((k) => keys.includes(k)) || keys[0] || "none";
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
        <div className="cd-tile"><small>COMPANY PROFILE</small><b style={{ fontSize: 17, color: verified ? "#4ADE80" : review ? "#FCD34D" : "#FCA5A5" }}>{status.short}</b><span>{verified ? "" : status.key === "waiting" ? "Talentera is filling it in" : status.key === "review" ? "By Talentera" : "Needed to post jobs"}</span></div>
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
        const url = n.meta?.actionUrl || (n.type?.startsWith("assessment") ? "/companies/home?section=hiring&tab=exams" : null);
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
  const role = company?.teamUser?.role;
  const isTraining = role === "training_manager";
  const access = company?.teamUser?.access;
  const can = (key) => !Array.isArray(access) || access.includes(key);
  const readOnly = viewOnly || role === "viewer" || isTraining;
  const sections = sectionsFor(company?.teamUser, viewOnly);
  const section = openSection(params.get("section"), sections.map(([k]) => k));
  const seesNotices = sections.some(([k]) => k === "notifications");
  const [candTab, setCandTab] = useState(() => (["employees", "directory", "referrals"].includes(params.get("tab")) ? params.get("tab") : "all"));
  const [settingsTab, setSettingsTab] = useState(() => (["setup", "employees"].includes(params.get("tab")) ? params.get("tab") : "team"));
  useEffect(() => {
    const t = params.get("tab");
    if (section === "candidates" && ["employees", "all", "directory", "referrals"].includes(t)) setCandTab(t);
    if (section === "settings" && ["setup", "team", "employees"].includes(t)) setSettingsTab(t);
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
      case "overview": return <><CompanyDetails goto={goto} isHead={isHead} viewOnly={viewOnly} isHrManager={isHrManager} />{(isHead || isHrManager) && <GettingStarted goto={goto} hrManager={isHrManager} />}<HrDashboard goto={goto} mode={isTraining ? "training" : viewOnly || role === "viewer" ? "admin" : role === "recruiter" && !company.teamUser.isBackupAdmin ? "recruiter" : "hr"} access={company?.teamUser?.access} /></>;
      case "jobs": return <CompanyJobs embedded />;
      case "candidates": {
        const tabs = [["all", "All candidates"], ...(isTraining || viewOnly || role === "viewer" ? [] : [["directory", "Find verified talent"], ["employees", "Joined employees"], ["referrals", "Referrals"]])];
        return (
          <>
            {tabs.length > 1 && <div className="ac-seg" role="group" aria-label="Candidates">{tabs.map(([k, l]) => <button key={k} type="button" aria-pressed={candTab === k} className={candTab === k ? "on" : ""} onClick={() => setCandTab(k)}>{l}</button>)}</div>}
            {candTab === "directory" && tabs.length > 1 ? <CompanyPortal embedded /> : ["employees", "referrals"].includes(candTab) && tabs.length > 1 ? <CompanyHiring key={candTab} embedded onlySection={candTab} /> : <AllCandidates />}
          </>
        );
      }
      case "hiring": return <CompanyHiring embedded />;
      case "panel": return <PanelMembers viewOnly={viewOnly || role === "viewer"} manage={!isTraining && can("panels.manage")} section={params.get("tab") || ""} onOpenHiring={(t) => goto("hiring", t)} />;
      case "records": return <InterviewRecords />;
      case "progress": {
        const open = { allocation: ["panel"], admin: ["settings", "team"], setup: ["settings", "setup"], employees: ["candidates", "employees"], candidates: ["candidates", "all"], assessments: ["hiring", "exams"] };
        return (
          <>
            <div className="ac-seg" role="group" aria-label="Reports">{[["", "Every candidate"], ["summary", "Numbers and charts"]].map(([k, l]) => <button key={k} type="button" aria-pressed={(params.get("tab") || "") === k} className={(params.get("tab") || "") === k ? "on" : ""} onClick={() => goto("progress", k)}>{l}</button>)}</div>
            {params.get("tab") === "summary" ? <RecruitmentOverview viewOnly={readOnly} onOpen={(t) => { const to = t === "monitor" ? ["progress"] : open[t] || ["hiring", t]; goto(...(sections.some(([k]) => k === to[0]) ? to : ["progress"])); }} /> : <AdminMonitor viewOnly={readOnly} />}
          </>
        );
      }
      case "company": return <CompanyRecord goto={goto} />;
      case "rubric": return <CustomRubric isHead={isHead || isHrManager} />;
      case "sample": return <SampleFlow />;
      case "tools": case "connect": case "toolrequests": case "toollog": return <>{!isHead && section === sections[0][0] && <CompanyDetails goto={goto} isHead={isHead} viewOnly={viewOnly} isHrManager={isHrManager} />}<CompanyIntegrationsPanel view={isHead ? "" : section} /></>;
      case "billing": case "plan": case "invoices": case "payments": case "gst": return <>{!isHead && section === sections[0][0] && <CompanyDetails goto={goto} isHead={isHead} viewOnly={viewOnly} isHrManager={isHrManager} />}<CompanyFinancePanel view={isHead ? "" : section} /></>;
      case "settings": {
        const tabs = [["team", isHead ? "Team and company profile" : "Hiring team"], ["employees", "Employees"], ...(viewOnly ? [] : [["setup", "Interview rounds & panels"]])];
        return (
          <>
            {tabs.length > 0 && <div className="ac-seg" role="group" aria-label="Setup">{tabs.map(([k, l]) => <button key={k} type="button" aria-pressed={settingsTab === k} className={settingsTab === k ? "on" : ""} onClick={() => setSettingsTab(k)}>{l}</button>)}</div>}
            {settingsTab === "team" || (viewOnly && settingsTab !== "employees") ? (
              <>
                {isHead && <Card title="Company profile & KYC"><div style={{ fontSize: 13, color: "#475569", marginBottom: 10 }}>Talentera keeps your company profile and KYC documents up to date. You can check them here and ask for a change.</div><Link to="/companies/review"><Btn small kind="navy">View company profile</Btn></Link></Card>}
                <CompanyTeam embedded />
              </>
            ) : settingsTab === "employees" ? <CompanyEmployees /> : <CompanyHiring embedded onlySection="setup" />}
          </>
        );
      }
      case "notifications": return <Notifications onRead={loadUnread} />;
      default: return <Card title="No access yet"><div style={{ color: "#64748B" }}>Your login has no sections switched on. Please ask your company admin.</div></Card>;
    }
  };

  const sub = {
    overview: isTraining ? "Choose a specialty and allocate its candidates to the right interviewer" : readOnly ? "Where your hiring stands today" : "What needs you now",
    jobs: "Create, publish and close your job posts", candidates: "Everyone who applied, with their profile", hiring: "Move candidates from applicant to offer", panel: "Your interviewers, their interviews and results",
    progress: "Every candidate: round, scores, feedback and result", settings: isHead ? "Company profile and team logins" : "Your hiring team and interview rounds", notifications: "Everything that needs your attention", records: "Every interview score, note and result",
    company: "What Talentera fills in, what you give, and what is missing", rubric: "Scoring rubric and pre-candidate actions for your job posts", sample: "One example hiring, from job post to offer",
    tools: isHead ? "Connected tools, requests and deliveries" : "Your tools at a glance", toollog: "What was sent to your tools, and whether it arrived", billing: isHead ? "Charges, invoices, payments and GST" : "What is invoiced, paid and still to pay", plan: "What Talentera charges your company",
    connect: "Send hiring updates to Slack or your own system", toolrequests: "Ask Talentera to connect a tool for you", invoices: "What Talentera charges, and what is still to pay", payments: "Every payment Talentera has received from you", gst: "Used on every Talentera invoice",
  }[section];
  return (
    <DashShell name={dashName} sections={sections.map((x) => (x[0] === "notifications" ? [...x, unread] : x))} current={section} onOpen={goto} title={title} sub={sub} person={person} company={company}
      onLogout={() => { logout(); navigate("/companies"); }} foot={viewOnly ? "Add your HR Manager under Team & Setup. They run the hiring." : isHrManager ? "Add your interviewers under Panel Members." : ""}>
      {content()}
    </DashShell>
  );
}
