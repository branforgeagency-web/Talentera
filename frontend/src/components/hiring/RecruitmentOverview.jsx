import React, { useCallback, useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { Card } from "./hiringUi.jsx";
import "../../styles/companyMain.css";
import Icon from "../icons/Icon.jsx";

// Landing page after admin login: the twelve recruitment figures and two charts, from one request.
const GROUPS = [
  ["PIPELINE", "Where your hiring stands", "g4", [
    ["jobOpenings", "Total job openings", "var(--t-acct, #1D4ED8)"],
    ["shortlisted", "Candidates shortlisted", "#0F766E"],
    ["allocated", "Candidates allocated", "#B45309"],
    ["panelMembersAssigned", "Panel members assigned", "#9A3412"],
  ]],
  ["INTERVIEWS", "Scheduling and completion", "g2", [
    ["interviewsScheduled", "Interviews scheduled", "#0E7490"],
    ["interviewsCompleted", "Interviews completed", "#15803D"],
  ]],
  ["OUTCOMES", "Decisions and offers", "g6", [
    ["selected", "Selected candidates", "#15803D"],
    ["rejected", "Rejected candidates", "#B91C1C"],
    ["onHold", "Candidates on hold", "#B45309"],
    ["pendingAdminApprovals", "Pending admin approvals", "var(--t-acct, #1D4ED8)"],
    ["offerLettersGenerated", "Offer letters generated", "#0E7490"],
    ["offerLettersPending", "Offer letters pending", "#6D28D9"],
  ]],
];

function Donut({ parts, centre, sub }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const R = 56, C = 2 * Math.PI * R, GAP = total > 0 && parts.filter((p) => p.value > 0).length > 1 ? 5 : 0;
  const [on, setOn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setOn(true), 60); return () => clearTimeout(t); }, []);
  let offset = 0;
  return (
    <div className="ro-donut">
      <svg width="168" height="168" viewBox="0 0 168 168" role="img" aria-label={`${centre} ${sub}`}>
        <circle cx="84" cy="84" r={R} fill="none" stroke="rgba(255,255,255,.09)" strokeWidth="16" />
        {total > 0 && parts.filter((p) => p.value > 0).map((p) => {
          const len = Math.max(0, (p.value / total) * C - GAP);
          const el = (
            <circle key={p.label} className="seg" cx="84" cy="84" r={R} fill="none" stroke={p.color} strokeWidth="16" strokeLinecap="round"
              strokeDasharray={on ? `${len} ${C - len}` : `0 ${C}`} strokeDashoffset={-offset} transform="rotate(-90 84 84)" />
          );
          offset += (p.value / total) * C;
          return el;
        })}
        <text x="84" y="86" textAnchor="middle" fontSize="34" fontWeight="800" fill="#fff" style={{ fontFamily: "var(--font-display, sans-serif)" }}>{centre}</text>
        <text x="84" y="106" textAnchor="middle" fontSize="11" fill="rgba(255,255,255,.6)">{sub}</text>
      </svg>
      <div className="ro-legend">
        {parts.map((p) => (
          <div key={p.label} className="ro-leg"><i style={{ background: p.color }} /><span>{p.label}</span><b>{p.value}</b></div>
        ))}
      </div>
    </div>
  );
}

export default function RecruitmentOverview({ onOpen, viewOnly = false }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [show, setShow] = useState(false);
  const load = useCallback(() => { companyApi.get("/company/hiring/members/dashboard").then((r) => setD(r.data)).catch((e) => setErr(e.response?.data?.message || "Could not load the overview.")); }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (d) { const t = setTimeout(() => setShow(true), 80); return () => clearTimeout(t); } return undefined; }, [d]);
  if (err) return <Card><div style={{ color: "#B91C1C" }}>{err}</div></Card>;
  if (!d || !d.overview) return <Card>Loading…</Card>;
  const o = d.overview;
  const upcoming = Math.max(0, o.interviewsScheduled - o.interviewsCompleted);
  let idx = 0;
  return (
    <>
      <div className="ro-h"><h2>At a glance</h2><span>LIVE</span><div className="ro-line" /><button type="button" onClick={load}><Icon name="refresh" size={13} /> Refresh</button></div>
      {GROUPS.map(([eyebrow, title, cls, items]) => {
        const max = Math.max(1, ...items.map(([k]) => o[k] || 0));
        return (
          <div key={eyebrow} style={{ marginBottom: 18 }}>
            <div className="ro-h" style={{ margin: "0 0 10px" }}><span>{eyebrow}</span><h2 style={{ fontSize: 14, fontWeight: 700, color: "#64748B" }}>{title}</h2><div className="ro-line" /></div>
            <div className={`ro-grid ${cls}`}>
              {items.map(([k, label, color]) => (
                <div key={k} className="ro-kpi" style={{ "--c": color, "--i": idx++ }}>
                  <small>{label}</small>
                  <b>{o[k] ?? 0}</b>
                  <div className="ro-bar"><i style={{ width: show ? `${Math.round(((o[k] || 0) / max) * 100)}%` : "0%" }} /></div>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      <div className="ro-h"><h2>Progress &amp; decisions</h2><span>CHARTS</span><div className="ro-line" /></div>
      <div className="ro-grid g2">
        <div className="ro-dark">
          <h3>Interview progress</h3><p>Scheduled versus completed interviews</p>
          <Donut centre={o.interviewsCompleted} sub="Completed" parts={[{ label: "Scheduled / upcoming", value: upcoming, color: "#60A5FA" }, { label: "Completed", value: o.interviewsCompleted, color: "#4ADE80" }]} />
        </div>
        <div className="ro-dark">
          <h3>Candidate status</h3><p>Outcome of everyone shortlisted</p>
          <Donut centre={o.shortlisted} sub="Total" parts={[
            { label: "Selected", value: o.selected, color: "#4ADE80" }, { label: "Rejected", value: o.rejected, color: "#F87171" },
            { label: "On hold", value: o.onHold, color: "#FBBF24" }, { label: "Pending admin approval", value: o.pendingAdminApprovals, color: "#60A5FA" },
          ]} />
        </div>
      </div>

      <div className="ro-h"><h2>Jump to</h2><span>SHORTCUTS</span><div className="ro-line" /></div>
      <div className="ro-grid g4">
        <button type="button" className="ro-go" onClick={() => onOpen && onOpen("allocation")}><div>Panel members<small>{viewOnly ? "Interviews and performance" : "Allocate & track interviews"}</small></div><span className="ar"><Icon name="arrow" size={15} /></span></button>
        <button type="button" className="ro-go" onClick={() => onOpen && onOpen("monitor")}><div>Candidate monitoring<small>Filters and full details</small></div><span className="ar"><Icon name="arrow" size={15} /></span></button>
        <button type="button" className="ro-go" onClick={() => onOpen && onOpen("approval")}><div>Final approvals ({o.pendingAdminApprovals})<small>{viewOnly ? "Waiting with your HR Manager" : "Approve, hold or reject"}</small></div><span className="ar"><Icon name="arrow" size={15} /></span></button>
        <button type="button" className="ro-go" onClick={() => onOpen && onOpen("admin")}><div>Team logins<small>{viewOnly ? "HR, Training, Technical, Finance" : "Admins and panel members"}</small></div><span className="ar"><Icon name="arrow" size={15} /></span></button>
      </div>
    </>
  );
}
