import React, { useCallback, useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { Card, Pill, Btn } from "./hiringUi.jsx";

const OUT = { "Rejected": ["#FEE2E2", "#B91C1C"], "On hold": ["#FEF3C7", "#92400E"], "Offer released": ["#DCFCE7", "#166534"], "Selected - offer pending": ["#DBEAFE", "#1D4ED8"], "Awaiting final approval": ["#EDE9FE", "#6D28D9"], "In progress": ["#F1F5F9", "#334155"] };
const REC = { advance: "Next round", hold: "Hold", reject: "Reject" };
const STAGE = { exam: "Assessment", technical: "Technical", hr: "HR", approval: "Final approval", offered: "Offered", hold: "On hold", rejected: "Rejected" };

function Stat({ label, value, tone }) {
  return (
    <div style={{ border: "1px solid #E2E8F0", borderRadius: 10, padding: "10px 12px", background: "#fff" }}>
      <div style={{ fontSize: 22, fontWeight: 800, color: tone || "#0F1B3D" }}>{value}</div>
      <div style={{ fontSize: 11.5, color: "#64748B" }}>{label}</div>
    </div>
  );
}

// Admin monitoring: every panel member's activity, candidate-wise results with reasons, and what is waiting on the admin.
export default function AdminMonitor() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("all");
  const load = useCallback(() => { companyApi.get("/company/hiring/members/dashboard").then((r) => setD(r.data)).catch((e) => setErr(e.response?.data?.message || "Could not load the dashboard.")); }, []);
  useEffect(() => { load(); }, [load]);
  if (err) return <Card><div style={{ color: "#B91C1C" }}>{err}</div></Card>;
  if (!d) return <Card>Loading…</Card>;
  const t = d.totals;
  const th = { padding: "6px 8px", fontSize: 11.5, color: "#64748B", textAlign: "left" }, td = { padding: "7px 8px", borderTop: "1px solid #F1F5F9", fontSize: 12.5, verticalAlign: "top" };
  const rows = d.candidates.filter((c) => filter === "all" || (filter === "selected" && /Selected|Offer/.test(c.outcome)) || (filter === "rejected" && c.outcome === "Rejected") || (filter === "hold" && c.outcome === "On hold") || (filter === "approval" && c.outcome === "Awaiting final approval") || (filter === "offer" && c.outcome === "Selected - offer pending"));
  return (
    <>
      <Card title="Overall recruitment progress" right={<Btn small kind="ghost" onClick={load}>Refresh</Btn>}>
        <div style={{ height: 10, background: "#E2E8F0", borderRadius: 999, overflow: "hidden", marginBottom: 10 }}><div style={{ width: `${t.progressPct}%`, height: "100%", background: "#16A34A" }} /></div>
        <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 10 }}>{t.progressPct}% of {t.candidates} candidates have a final outcome (offer released, rejected or on hold).</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
          <Stat label="Candidates in the flow" value={t.candidates} />
          <Stat label="Allocated to panel members" value={t.allocated} />
          <Stat label="Interviews conducted (feedback given)" value={t.interviewsConducted} />
          <Stat label="Interview sessions completed" value={t.sessionsCompleted} />
          <Stat label="Selected" value={t.selected} tone="#166534" />
          <Stat label="Rejected" value={t.rejected} tone="#B91C1C" />
          <Stat label="On hold" value={t.onHold} tone="#92400E" />
          <Stat label="Waiting for final approval" value={t.awaitingFinalApproval} tone="#6D28D9" />
          <Stat label="Awaiting offer letters" value={t.awaitingOfferLetters} tone="#1D4ED8" />
          <Stat label="Offers released" value={t.offersReleased} tone="#166534" />
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12, fontSize: 12 }}>
          {Object.entries(d.stages).map(([k, v]) => <Pill key={k}>{STAGE[k]}: {v}</Pill>)}
        </div>
        <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 8 }}>Rounds in use: {[d.workflow.exam && "Assessment", d.workflow.technical && "Technical", d.workflow.hr && "HR", "Final approval"].filter(Boolean).join(" → ")}</div>
      </Card>

      <Card title="Panel member activity">
        {!d.members.length ? <div style={{ fontSize: 13, color: "#64748B" }}>No panel members yet.</div> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Member</th><th style={th}>Allocated</th><th style={th}>Limit</th><th style={th}>Interviews conducted</th><th style={th}>Feedback pending</th><th style={th}>Recommended next round</th><th style={th}>Hold</th><th style={th}>Reject</th></tr></thead>
              <tbody>
                {d.members.map((m) => (
                  <tr key={m.id} style={{ opacity: m.active ? 1 : 0.5 }}>
                    <td style={td}><b>{m.name}</b><div style={{ color: "#94A3B8" }}>{m.responsibility}</div></td>
                    <td style={td}>{m.allocated}</td><td style={td}>{m.limit || "∞"}</td><td style={td}>{m.interviewsConducted}</td>
                    <td style={td}>{m.pendingFeedback ? <Pill bg="#FEF3C7" color="#92400E">{m.pendingFeedback}</Pill> : 0}</td>
                    <td style={td}>{m.recommendations.advance}</td><td style={td}>{m.recommendations.hold}</td><td style={td}>{m.recommendations.reject}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title={`Candidate-wise results (${rows.length})`} right={
        <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ padding: "5px 8px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12.5 }}>
          <option value="all">All candidates</option><option value="selected">Selected</option><option value="rejected">Rejected</option><option value="hold">On hold</option><option value="approval">Waiting for final approval</option><option value="offer">Awaiting offer letter</option>
        </select>}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={th}>Candidate</th><th style={th}>Round now</th><th style={th}>Scores</th><th style={th}>Interviewers</th><th style={th}>Panel recommendations and reasons</th><th style={th}>Outcome</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td style={td} colSpan={6}>No candidates match.</td></tr>}
              {rows.map((c) => (
                <tr key={c.id}>
                  <td style={td}><b>{c.name}</b></td>
                  <td style={td}>{STAGE[c.stage] || c.stage}</td>
                  <td style={td}>{c.examPct != null ? `Exam ${c.examPct}%` : ""}{c.examPct != null && c.technicalPct != null ? " · " : ""}{c.technicalPct != null ? `Tech ${c.technicalPct}%` : ""}{c.examPct == null && c.technicalPct == null ? "—" : ""}</td>
                  <td style={td}>{c.interviewers.join(", ") || "—"}</td>
                  <td style={td}>{c.recommendations.length === 0 ? <span style={{ color: "#94A3B8" }}>None yet</span> : c.recommendations.map((r, i) => (
                    <div key={i} style={{ marginBottom: 4 }}><b>{r.member}</b> ({r.round}): {REC[r.recommendation]}{r.pct != null ? ` · ${r.pct}%` : ""}{r.final ? " · final selection" : ""}<div style={{ color: "#475569" }}>{r.reason}</div></div>
                  ))}</td>
                  <td style={td}><Pill bg={(OUT[c.outcome] || OUT["In progress"])[0]} color={(OUT[c.outcome] || OUT["In progress"])[1]}>{c.outcome}</Pill>{c.reason && <div style={{ color: "#475569", marginTop: 4 }}>{c.reason}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
