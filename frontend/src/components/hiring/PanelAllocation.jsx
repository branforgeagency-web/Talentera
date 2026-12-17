import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import companyApi from "../../api/companyClient";
import { Card, Btn, Pill } from "./hiringUi.jsx";

const REC = { advance: ["Recommends next round", "#DCFCE7", "#166534"], hold: ["Hold", "#FEF3C7", "#92400E"], reject: ["Reject", "#FEE2E2", "#B91C1C"] };

function AllocateByCount({ members, candidates, run }) {
  const [job, setJob] = useState("");
  const [round, setRound] = useState("technical");
  const [memberId, setMemberId] = useState("");
  const [count, setCount] = useState("");
  const jobs = [...new Map(candidates.filter((c) => c.jobId).map((c) => [c.jobId, c.jobTitle || c.jobId])).entries()];
  const inRound = candidates.filter((c) => c.stage === round && (!job || c.jobId === job));
  const free = inRound.filter((c) => !(c.assignedMemberIds || []).length);
  const eligible = members.filter((m) => m.active && (!m.rounds.length || m.rounds.includes(round)));
  const total = candidates.length;
  const done = candidates.filter((c) => (c.assignedMemberIds || []).length).length;
  const n = Math.max(0, Math.min(Number(count) || 0, free.length));
  const field = { padding: "7px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 };
  const go = () => run(async () => {
    await companyApi.post("/company/hiring/members/assign", { appIds: free.slice(0, n).map((c) => c.id), memberId });
  });
  return (
    <Card title="Allocate by count">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <select value={job} onChange={(e) => setJob(e.target.value)} style={field}><option value="">All job openings</option>{jobs.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select>
        <select value={round} onChange={(e) => setRound(e.target.value)} style={field}><option value="technical">Technical round</option><option value="hr">HR round</option></select>
        <select value={memberId} onChange={(e) => setMemberId(e.target.value)} style={field}><option value="">Select panel member</option>{eligible.map((m) => <option key={m.id} value={m.id}>{m.name}{m.email ? ` · ${m.email}` : ""} ({m.assigned}/{m.interviewLimit || "∞"})</option>)}</select>
        <input type="number" min="1" max={free.length} value={count} onChange={(e) => setCount(e.target.value)} placeholder={`Count (max ${free.length})`} style={{ ...field, width: 150 }} />
        <Btn disabled={!memberId || n < 1} onClick={go}>Allocate {n || ""} candidate{n === 1 ? "" : "s"}</Btn>
      </div>
      <div style={{ fontSize: 12, color: "#64748B", marginTop: 8 }}>{free.length} unallocated of {inRound.length} available in this round. For an equal split across all members use Auto-allocate below; to move work off an absent member use "Move pending interviews".</div>
      <div style={{ marginTop: 12 }}>
        <div style={{ fontSize: 12.5, fontWeight: 700 }}>{done} / {total} candidates allocated</div>
        <div style={{ height: 8, background: "#E2E8F0", borderRadius: 99, overflow: "hidden", marginTop: 4 }}><div style={{ width: `${total ? Math.round((done / total) * 100) : 0}%`, height: "100%", background: "#16A34A" }} /></div>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 8, fontSize: 12.5, color: "#475569" }}>{members.map((m) => <span key={m.id}>{m.name}: <b>{m.assigned}</b></span>)}</div>
      </div>
    </Card>
  );
}

function AllocationHistory({ refreshKey }) {
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    companyApi.get("/company/hiring/members/allocation-history").then((r) => { if (live) setRows(r.data?.events || []); }).catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [open, refreshKey]);
  return (
    <Card title="Allocation history" right={<Btn small kind="ghost" onClick={() => setOpen((v) => !v)}>{open ? "Hide" : "Show"}</Btn>}>
      {!open ? <div style={{ fontSize: 12.5, color: "#64748B" }}>Every allocation, co-interviewer, reassignment and release, with who did it and when.</div> : rows === null ? <div style={{ fontSize: 13 }}>Loading…</div> : !rows.length ? <div style={{ fontSize: 13, color: "#64748B" }}>No allocations yet.</div> : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead><tr style={{ textAlign: "left", color: "#64748B", fontSize: 11 }}><th style={{ padding: 6 }}>WHEN</th><th style={{ padding: 6 }}>CANDIDATE</th><th style={{ padding: 6 }}>EVENT</th><th style={{ padding: 6 }}>DETAIL</th><th style={{ padding: 6 }}>BY</th></tr></thead>
            <tbody>{rows.map((e, i) => (
              <tr key={`${e.applicationId}-${i}`} style={{ borderTop: "1px solid #E2E8F0" }}>
                <td style={{ padding: 6, whiteSpace: "nowrap" }}>{new Date(e.at).toLocaleString()}</td>
                <td style={{ padding: 6 }}><strong>{e.candidate}</strong><div style={{ fontSize: 10.5, color: "#64748B" }}>{e.candidateCode}</div></td>
                <td style={{ padding: 6 }}>{e.action}</td>
                <td style={{ padding: 6 }}>{e.detail}</td>
                <td style={{ padding: 6 }}>{e.by}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// Admin view: who the panel members are, how many interviews each has, who is allocated to whom, and what they recommended.
export default function PanelAllocation() {
  const [data, setData] = useState({ members: [], candidates: [] });
  const [fb, setFb] = useState({});
  const [picked, setPicked] = useState({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    companyApi.get("/company/hiring/members").then((r) => setData(r.data)).catch(() => {});
    companyApi.get("/company/hiring/members/feedback").then((r) => setFb(Object.fromEntries((r.data.items || []).map((i) => [i.id, i.feedback])))).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn) => { setBusy(true); setMsg(""); try { await fn(); await load(); } catch (e) { setMsg(e.response?.data?.message || "Something went wrong."); } setBusy(false); };
  const assign = (appId, memberId) => run(async () => {
    if (!memberId) { await companyApi.post("/company/hiring/members/unassign", { appIds: [appId] }); return; }
    await companyApi.post("/company/hiring/members/assign", { appIds: [appId], memberId });
  });
  const addCo = (appId, memberId) => memberId && run(() => companyApi.post("/company/hiring/members/assign", { appIds: [appId], memberId, mode: "add" }));
  const removeOne = (appId, memberId) => run(() => companyApi.post("/company/hiring/members/unassign", { appIds: [appId], memberId }));
  const [mv, setMv] = useState({ from: "", to: "" });
  const reassign = () => run(async () => {
    const r = await companyApi.post("/company/hiring/members/reassign", { fromMemberId: mv.from, toMemberId: mv.to });
    setMsg(`${r.data.moved} pending interview${r.data.moved === 1 ? "" : "s"} moved.`);
  });
  const auto = (stage) => run(async () => {
    const r = await companyApi.post("/company/hiring/members/auto-assign", { stage });
    setMsg(`${r.data.assigned} allocated${r.data.notAssigned ? `, ${r.data.notAssigned} left (members are at their limit)` : ""}.`);
  });

  const { members, candidates } = data;
  const th = { padding: "6px 8px", fontSize: 11.5, color: "#64748B", textAlign: "left" }, td = { padding: "7px 8px", borderTop: "1px solid #F1F5F9", fontSize: 12.5, verticalAlign: "top" };
  return (
    <>
      <Card title={`Panel members (${members.length})`} right={<Link to="/companies/team" style={{ fontSize: 12.5, fontWeight: 700, color: "#2563EB" }}>+ Add / edit panel members in Team Logins</Link>}>
        {!members.length ? <div style={{ fontSize: 13, color: "#64748B" }}>No panel members yet. Create 5-6 logins with the "Interview panel member" access level in Team Logins, set each one's responsibility and interview limit, then allocate candidates here.</div> : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 10 }}>
            {members.map((m) => (
              <div key={m.id} style={{ border: "1px solid #E2E8F0", borderRadius: 10, padding: 10, opacity: m.active ? 1 : 0.5 }}>
                <div style={{ fontWeight: 800, fontSize: 13.5 }}>{m.name}</div>
                <div style={{ fontSize: 12, color: "#64748B" }}>{m.responsibility || "No responsibility set"}</div>
                <div style={{ fontSize: 12, color: "#64748B" }}>{m.rounds.length ? m.rounds.join(" + ") : "any round"} · {m.memberCode}</div>
                {(m.expertise || m.availability) && <div style={{ fontSize: 11.5, color: "#64748B" }}>{m.expertise ? `Expertise: ${m.expertise}` : ""}{m.expertise && m.availability ? " · " : ""}{m.availability ? `Available: ${m.availability}` : ""}</div>}
                <div style={{ marginTop: 6 }}><Pill bg={m.interviewLimit && m.assigned >= m.interviewLimit ? "#FEE2E2" : "#DBEAFE"} color={m.interviewLimit && m.assigned >= m.interviewLimit ? "#B91C1C" : "#1D4ED8"}>{m.assigned} / {m.interviewLimit || "∞"} interviews</Pill></div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <AllocateByCount members={members} candidates={candidates} run={run} />
      <AllocationHistory refreshKey={data} />
      {members.length > 1 && (
        <Card title="Move pending interviews (absent or overloaded member)">
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
            <select value={mv.from} onChange={(e) => setMv({ ...mv, from: e.target.value })} style={{ padding: "6px 8px", borderRadius: 8, border: "1px solid #CBD5E1" }}><option value="">From…</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.assigned})</option>)}</select>
            <span>→</span>
            <select value={mv.to} onChange={(e) => setMv({ ...mv, to: e.target.value })} style={{ padding: "6px 8px", borderRadius: 8, border: "1px solid #CBD5E1" }}><option value="">To…</option>{members.filter((m) => m.active && m.id !== mv.from).map((m) => <option key={m.id} value={m.id}>{m.name} ({m.assigned}/{m.interviewLimit || "∞"})</option>)}</select>
            <Btn small disabled={busy || !mv.from || !mv.to} onClick={reassign}>Move their pending interviews</Btn>
          </div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 6 }}>Interviews the member has already given feedback on stay with them.</div>
        </Card>
      )}
      <Card title="Allocate candidates" right={<div style={{ display: "flex", gap: 8 }}><Btn small disabled={busy || !members.length} onClick={() => auto("technical")}>Auto-allocate technical</Btn><Btn small kind="ghost" disabled={busy || !members.length} onClick={() => auto("hr")}>Auto-allocate HR</Btn></div>}>
        {msg && <div style={{ fontSize: 12.5, marginBottom: 8, color: /left|wrong|limit|No active|can take/.test(msg) ? "#B45309" : "#166534" }}>{msg}</div>}
        {!candidates.length ? <div style={{ fontSize: 13, color: "#64748B" }}>No candidates are in the Technical or HR round right now.</div> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Candidate</th><th style={th}>Round</th><th style={th}>Interviewer</th><th style={th}>Panel feedback</th></tr></thead>
              <tbody>
                {candidates.map((c) => (
                  <tr key={c.id}>
                    <td style={td}><b>{c.name}</b><div style={{ color: "#94A3B8" }}>{c.city}</div></td>
                    <td style={td}>{c.stage === "hr" ? "HR" : `Technical${c.panelName ? ` · ${c.panelName}` : ""}`}</td>
                    <td style={td}>
                      {(c.assignedMemberIds || []).map((id) => { const m = members.find((x) => x.id === id); return m ? <div key={id} style={{ marginBottom: 3 }}><Pill>{m.name}</Pill> <button type="button" disabled={busy} onClick={() => removeOne(c.id, id)} style={{ border: 0, background: "none", cursor: "pointer", color: "#B91C1C" }} title="Remove">×</button></div> : null; })}
                      <select disabled={busy} value="" onChange={(e) => ((c.assignedMemberIds || []).length ? addCo(c.id, e.target.value) : assign(c.id, e.target.value))} style={{ padding: "5px 8px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12.5 }}>
                        <option value="">{(c.assignedMemberIds || []).length ? "+ Add co-interviewer" : "Allocate to…"}</option>
                        {members.filter((m) => m.active && !(c.assignedMemberIds || []).includes(m.id) && (!m.rounds.length || m.rounds.includes(c.stage))).map((m) => <option key={m.id} value={m.id}>{m.name}{m.email ? ` · ${m.email}` : ""} ({m.assigned}/{m.interviewLimit || "∞"})</option>)}
                      </select>
                    </td>
                    <td style={td}>
                      {(fb[c.id] || []).filter((f) => f.round === c.stage).length === 0 ? <span style={{ color: "#94A3B8" }}>Waiting</span> : (fb[c.id] || []).filter((f) => f.round === c.stage).map((f) => (
                        <div key={f.memberId} style={{ marginBottom: 4 }}>
                          <Pill bg={REC[f.recommendation][1]} color={REC[f.recommendation][2]}>{f.memberName}: {REC[f.recommendation][0]}{f.pct != null ? ` · ${f.pct}%` : ""}{f.recommendFinal ? " · final selection" : ""}</Pill>
                          <div style={{ color: "#475569", marginTop: 2 }}>{f.reason}</div>
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div style={{ fontSize: 12, color: "#64748B", marginTop: 10 }}>Panel members only recommend. You decide who moves on in the Technical and HR tabs, approve the final selection in "5 · Final approval", and offer letters are released only from there.</div>
      </Card>
    </>
  );
}
