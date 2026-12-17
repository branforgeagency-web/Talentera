import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import companyApi from "../api/companyClient";
import { useCompanyAuth } from "../context/CompanyAuthContext.jsx";
import RecruitmentOverview from "../components/hiring/RecruitmentOverview.jsx";
import AllCandidates from "../components/hiring/AllCandidates.jsx";
import PanelMembers from "../components/hiring/PanelMembers.jsx";
import Icon from "../components/icons/Icon.jsx";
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
  ["reports", "Reports", "chart"],
  ["settings", "Settings", "settings"],
  ["notifications", "Notifications", "bell"],
];


function CompanyDetails({ goto, isHead }) {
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
          <span className={`cd-eyebrow${verified ? "" : " warn"}`}>{verified ? "VERIFIED COMPANY" : review ? "KYC UNDER REVIEW" : "KYC PENDING"}</span>
          <div className="cd-name"><em>{first}</em> {rest}</div>
          <div className="cd-meta">{[c.contactName, c.email, c.phone || c.mobile].filter(Boolean).map((x) => <span key={x}>{x}</span>)}</div>
        </div>
      </div>
      <div className="cd-stats">
        <div className="cd-tile"><small>TRUST SCORE</small><b style={{ color: badge.c === "#B91C1C" ? "#FCA5A5" : "#F5C95B" }}>{score}%</b><span>{badge.l}</span></div>
        <div className="cd-tile"><small>ACCOUNT &amp; KYC</small><b style={{ fontSize: 17, color: verified ? "#4ADE80" : review ? "#FCD34D" : "#FCA5A5" }}>{verified ? "Verified ✓" : review ? "In review" : "Pending"}</b><span>{verified && c.kycApprovedBy ? `By ${c.kycApprovedBy}${when ? ` · ${when}` : ""}` : "Complete KYC to unlock"}</span></div>
        {isHead && (
          <div className="cd-actions" style={{ alignSelf: "center" }}>
            <button type="button" className="cd-btn gold" onClick={() => goto("jobs")}>+ Post JD</button>
            <button type="button" className="cd-btn line" onClick={() => navigate("/companies/dashboard?edit=1")}>Edit profile</button>
          </div>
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
  const section = SECTIONS.some(([k]) => k === params.get("section")) ? params.get("section") : "overview";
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
    companyApi.get("/company/notifications").then((r) => setUnread((r.data.notifications || []).filter((n) => !n.read).length)).catch(() => {});
  }, []);
  useEffect(() => { loadUnread(); }, [loadUnread, section]);
  const title = SECTIONS.find(([k]) => k === section)[1];
  const isHead = !company?.teamUser;
  const person = company?.teamUser ? company.teamUser.name : (company?.contactName || "Admin");

  const content = () => {
    switch (section) {
      case "overview": return <><CompanyDetails goto={goto} isHead={isHead} /><RecruitmentOverview onOpen={(t) => {
        if (t === "allocation") goto("panel");
        else if (t === "monitor") goto("reports");
        else if (t === "admin") goto("settings", "team");
        else if (t === "setup") goto("settings", "setup");
        else if (t === "employees") goto("candidates", "employees");
        else if (t === "candidates") goto("candidates", "all");
        else if (t === "assessments") goto("hiring", "exams");
        else goto("hiring", t);
      }} /></>;
      case "jobs": return <CompanyJobs embedded />;
      case "rubric": return <CustomRubric isHead={isHead} />;
      case "candidates": return (
        <>
          <div className="ac-seg" role="tablist">
            <button type="button" className={candTab === "all" ? "on" : ""} onClick={() => setCandTab("all")}>All candidates · profiles</button>
            <button type="button" className={candTab === "directory" ? "on" : ""} onClick={() => setCandTab("directory")}>Verified talent directory</button>
            <button type="button" className={candTab === "employees" ? "on" : ""} onClick={() => setCandTab("employees")}>Employees &amp; relieving</button>
          </div>
          {candTab === "all" ? <AllCandidates /> : candTab === "directory" ? <CompanyPortal embedded /> : <CompanyHiring embedded onlySection="employees" />}
        </>
      );
      case "hiring": return <CompanyHiring embedded />;
      case "panel": return <PanelMembers onOpenHiring={(t) => goto("hiring", t)} />;
      case "reports": return <AdminMonitor />;
      case "settings": return (
        <>
          {isHead ? (
            <>
              <div className="ac-seg" role="tablist">
                <button type="button" className={settingsTab === "team" ? "on" : ""} onClick={() => setSettingsTab("team")}>Team Logins &amp; Profile</button>
                <button type="button" className={settingsTab === "employees" ? "on" : ""} onClick={() => setSettingsTab("employees")}>Employees</button>
                <button type="button" className={settingsTab === "setup" ? "on" : ""} onClick={() => setSettingsTab("setup")}>Setup (Panels, HRs &amp; Extra Rounds)</button>
              </div>
              {settingsTab === "team" ? (
                <>
                  <Card title="Company profile & KYC"><div style={{ fontSize: 13, color: "#475569", marginBottom: 10 }}>Edit your company profile, KYC documents, team and communication setup.</div><Link to="/companies/dashboard?edit=1"><Btn small kind="navy">Open company profile</Btn></Link></Card>
                  <CompanyTeam embedded />
                </>
              ) : settingsTab === "employees" ? (
                <CompanyEmployees />
              ) : (
                <CompanyHiring embedded onlySection="setup" />
              )}
            </>
          ) : <Card title="Settings"><div style={{ color: "#64748B" }}>Only the head admin can change company settings and team logins.</div></Card>}
        </>
      );
      case "notifications": return <Notifications onRead={loadUnread} />;
      default: return null;
    }
  };

  const sub = { overview: "Track and manage your hiring process at a glance", jobs: "Create, publish and manage requisitions", rubric: "Scoring rubric and pre-candidate actions for your job posts", candidates: "Verified talent and your hiring candidates", hiring: "Batch hiring: exam, technical, HR, approval and offers", panel: "Interview panel and allocation", reports: "Monitor every candidate in one place", settings: "Company profile and team logins", notifications: "Everything that needs your attention" }[section];
  return (
    <div className="cm-shell">
      <aside className="cm-side">
        <div className="cm-brand" onClick={() => goto("overview")}>
          <img src="/logo-white.png" alt="Talentera" />
          <small>COMPANY DASHBOARD</small>
        </div>
        <div className="cm-eyebrow">WORKSPACE</div>
        {SECTIONS.map(([k, label, icon]) => (
          <button key={k} type="button" className={`cm-item${section === k ? " on" : ""}`} onClick={() => goto(k)}>
            <span className="cm-ico"><Icon name={icon} size={17} /></span><span>{label}</span>{k === "notifications" && unread > 0 && <span className="cm-badge">{unread}</span>}
          </button>
        ))}
        <div className="cm-side-foot">
          <div className="cm-foot-card"><b>Hiring is a team sport</b>Add admins and interview panel members under Settings.</div>
        </div>
      </aside>
      <div className="cm-main">
        <div className="cm-top">
          <div><span className="cm-eyebrow-top">{`COMPANY DASHBOARD · ${title.toUpperCase()}`}</span><h1>{title}</h1><small>{sub}</small></div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="cm-chip"><i>{String(person).charAt(0).toUpperCase()}</i>{person} · {company?.companyName || "Company"}</span>
            <button type="button" className="cm-out" onClick={() => { logout(); navigate("/companies"); }}>Logout</button>
          </div>
        </div>
        <div className="cm-body">{content()}</div>
      </div>
    </div>
  );
}
