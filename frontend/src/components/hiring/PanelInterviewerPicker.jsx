import React, { useCallback, useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { Pill, inputStyle } from "./hiringUi.jsx";
import { fetchPanelMembers as fetchMembers, cachedPanelMembers, subscribePanelMembers } from "./panelMembersStore.js";

// Admin: give a candidate to a panel member (interviewer) right where the round is scheduled,
// so the member is allocated before the candidate is notified. Uses the same endpoints as the Panel members tab.
export default function PanelInterviewerPicker({ appId, stage, onChange, label = "PANEL INTERVIEWER (OPTIONAL)", compact = false }) {
  const [data, setData] = useState(cachedPanelMembers());
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let live = true;
    const fn = (d) => { if (live) setData(d); };
    const off = subscribePanelMembers(fn);
    fetchMembers(false).then(fn).catch(() => { if (live) setDenied(true); }); // not an admin: hide the picker
    return () => { live = false; off(); };
  }, []);

  const me = (data?.candidates || []).find((c) => c.id === appId);
  const members = data?.members || [];
  const assignedIds = me?.assignedMemberIds || [];
  const assigned = assignedIds.map((id) => members.find((m) => m.id === id)).filter(Boolean);
  const eligible = members.filter((m) => m.active && !assignedIds.includes(m.id) && (!m.rounds.length || m.rounds.includes(stage)));
  const count = assignedIds.length;
  useEffect(() => { if (data && onChange) onChange(count); }, [count, data]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = useCallback(async (fn, okText) => {
    setBusy(true); setMsg("");
    try { await fn(); await fetchMembers(true); setMsg(okText); } catch (e) { setMsg(e.response?.data?.message || "Could not update the allocation."); }
    setBusy(false);
  }, []);
  const add = (memberId) => memberId && run(() => companyApi.post("/company/hiring/members/assign", { appIds: [appId], memberId, mode: "add" }), "Allocated. The panel member has been notified.");
  const remove = (memberId) => run(() => companyApi.post("/company/hiring/members/unassign", { appIds: [appId], memberId }), "Allocation removed.");

  if (denied) return null;
  const full = (m) => m.interviewLimit > 0 && m.assigned >= m.interviewLimit;
  return (
    <div style={compact ? { maxWidth: 190 } : { background: "var(--t-tint, #F8FAFC)", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 10, padding: 12, marginBottom: 14 }}>
      {!compact && <div style={{ fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 8 }}>{label}</div>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {assigned.map((m) => (
          <span key={m.id} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Pill bg="#EDE9FE" color="#6D28D9">{m.name}</Pill>
            <button type="button" disabled={busy} title={`Remove ${m.name}`} onClick={() => remove(m.id)} style={{ border: 0, background: "transparent", color: "#94A3B8", cursor: "pointer", fontWeight: 800 }}>×</button>
          </span>
        ))}
        <select value="" disabled={busy || !data} onChange={(e) => add(e.target.value)} style={{ ...inputStyle, padding: "6px 8px", fontSize: 12, textOverflow: "ellipsis", ...(compact ? { width: 160 } : { minWidth: 190, maxWidth: "100%" }) }}>
          <option value="">{compact ? (count ? "+ Add interviewer" : "Choose interviewer") : count ? "+ Add another interviewer…" : "Allocate to panel member…"}</option>
          {eligible.map((m) => <option key={m.id} value={m.id} disabled={full(m)}>{m.name}{m.email ? ` · ${m.email}` : ""} ({m.assigned}/{m.interviewLimit || "no limit"}){full(m) ? " - full" : ""}</option>)}
        </select>
      </div>
      {data && eligible.length === 0 && count === 0 && <div style={{ fontSize: 11.5, color: "#B45309", marginTop: 6 }}>No active panel member covers the {stage === "hr" ? "HR" : "technical"} round. Add one in Admin · Team logins and tick that round.</div>}
      {!compact && data && count === 0 && eligible.length > 0 && <div style={{ fontSize: 11.5, color: "#B45309", marginTop: 6 }}>No panel interviewer allocated yet. You can still schedule, but allocate one so the interview appears on their dashboard.</div>}
      {msg && <div style={{ fontSize: 11.5, marginTop: 6, color: msg.startsWith("Allocat") || msg.startsWith("Allocation removed") ? "#166534" : "#B91C1C", fontWeight: 700 }}>{msg}</div>}
    </div>
  );
}
