import React, { useCallback, useEffect, useRef, useState } from "react";
import Icon from "../Icon.jsx";

/**
 * Mapping Engine manual controls for staff: review candidate -> company matches (applications), approve / hold /
 * reject them, or add a candidate to a job's shortlist by hand. Approving shortlists the candidate and notifies
 * the candidate and the company.  Backend: /api/staff/mapping/*
 */

const STATUS_LABEL = { applied: "Applied", shortlisted: "Shortlisted", interviewing: "Interviewing", hired: "Hired", on_hold: "On hold", rejected: "Rejected" };
const STATUS_TONE = { applied: ["#E0F2FE", "#075985"], shortlisted: ["#DCFCE7", "#166534"], interviewing: ["#EDE9FE", "#5B21B6"], hired: ["#DCFCE7", "#166534"], on_hold: ["#FEF3C7", "#92400E"], rejected: ["#FEE2E2", "#991B1B"] };
const FILTERS = [["all", "All"], ["applied", "Awaiting review"], ["shortlisted", "Shortlisted"], ["on_hold", "On hold"], ["rejected", "Rejected"]];

const th = { textAlign: "left", fontSize: 11, fontWeight: 800, color: "#64748B", textTransform: "uppercase", padding: "10px 14px", borderBottom: "1px solid #EEF0F3", whiteSpace: "nowrap" };
const td = { fontSize: 13, color: "#0F172A", padding: "10px 14px", borderBottom: "1px solid #F1F5F9", verticalAlign: "top" };
const input = { border: "1px solid #E2E8F0", borderRadius: 10, padding: "8px 12px", fontSize: 13 };
const fmt = (d) => { if (!d) return "-"; const x = new Date(d); return Number.isNaN(x.getTime()) ? "-" : x.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); };

function Pill({ status }) {
  const [bg, fg] = STATUS_TONE[status] || ["#F1F5F9", "#475569"];
  return <span style={{ background: bg, color: fg, fontSize: 11, fontWeight: 800, padding: "3px 10px", borderRadius: 999, whiteSpace: "nowrap" }}>{STATUS_LABEL[status] || status}</span>;
}

export default function MappingEnginePanel({ getAuthHeader, showToast }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState("");
  const [rejecting, setRejecting] = useState(null); // application id being rejected
  const [reason, setReason] = useState("");
  const [add, setAdd] = useState({ candidateEmail: "", jobId: "", note: "" });
  const [adding, setAdding] = useState(false);
  const authRef = useRef(getAuthHeader);
  authRef.current = getAuthHeader;

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams();
      if (status !== "all") params.set("status", status);
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/staff/mapping/applications?${params.toString()}`, { headers: { ...authRef.current() } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not load matches.");
      setRows(Array.isArray(data.applications) ? data.applications : []);
    } catch (e) {
      setError(e.message || "Could not load matches.");
    } finally {
      setLoading(false);
    }
  }, [status, q]);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const decide = async (row, decision, note = "") => {
    setBusyId(row.id);
    try {
      const res = await fetch(`/api/staff/mapping/applications/${row.id}/decision`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...authRef.current() },
        body: JSON.stringify({ decision, note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not save the decision.");
      showToast(decision === "approve" ? "Match approved. Candidate shortlisted and notified." : decision === "hold" ? "Match put on hold." : "Match rejected.");
      setRejecting(null); setReason("");
      await load();
    } catch (e) {
      showToast(e.message || "Could not save the decision.");
    } finally {
      setBusyId("");
    }
  };

  const addManual = async (e) => {
    e.preventDefault();
    setAdding(true);
    try {
      const res = await fetch("/api/staff/mapping/shortlist", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authRef.current() },
        body: JSON.stringify(add),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not add the candidate.");
      showToast(data.message || "Candidate added to the shortlist.");
      setAdd({ candidateEmail: "", jobId: "", note: "" });
      await load();
    } catch (err) {
      showToast(err.message || "Could not add the candidate.");
    } finally {
      setAdding(false);
    }
  };

  const locked = (r) => r.status === "interviewing" || r.status === "hired";

  return (
    <div style={{ marginTop: 20, display: "grid", gap: 16 }}>
      <div style={{ background: "#fff", borderRadius: 18, border: "1px solid var(--border-light, #E2E8F0)", padding: 16 }}>
        <div style={{ fontSize: 12.5, fontWeight: 800, color: "var(--navy)", textTransform: "uppercase", marginBottom: 4 }}>Manual shortlist override</div>
        <div style={{ fontSize: 12.5, color: "#64748B", marginBottom: 12 }}>Add a registered candidate to the shortlist of a company job yourself. The candidate and the company are notified.</div>
        <form onSubmit={addManual} style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 800, color: "#64748B" }}>CANDIDATE EMAIL
            <input style={{ ...input, minWidth: 240 }} type="email" required value={add.candidateEmail} onChange={(e) => setAdd({ ...add, candidateEmail: e.target.value })} placeholder="candidate@email.com" />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 800, color: "#64748B" }}>JOB ID
            <input style={{ ...input, minWidth: 160 }} required value={add.jobId} onChange={(e) => setAdd({ ...add, jobId: e.target.value })} placeholder="e.g. JD-1042" />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 11, fontWeight: 800, color: "#64748B", flex: 1, minWidth: 200 }}>NOTE (OPTIONAL)
            <input style={input} value={add.note} onChange={(e) => setAdd({ ...add, note: e.target.value })} maxLength={300} placeholder="Why this candidate fits" />
          </label>
          <button type="submit" disabled={adding} style={{ display: "flex", alignItems: "center", gap: 7, padding: "10px 18px", borderRadius: 10, border: "none", background: "var(--navy, #0A1F3D)", color: "#fff", fontWeight: 800, fontSize: 13, cursor: "pointer" }}>
            <Icon n="plus" size={14} /> {adding ? "Adding..." : "Add to shortlist"}
          </button>
        </form>
      </div>

      <div style={{ background: "#fff", borderRadius: 18, border: "1px solid var(--border-light, #E2E8F0)", overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid #EEF0F3", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <h3 style={{ fontSize: 12.5, fontWeight: 800, color: "var(--navy)", margin: 0, textTransform: "uppercase", flex: 1 }}>Candidate to company matches ({rows.length})</h3>
          <select value={status} onChange={(e) => setStatus(e.target.value)} style={input}>
            {FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search candidate, company, role or job ID" style={{ ...input, minWidth: 260 }} />
        </div>
        {error ? <div style={{ padding: 30, textAlign: "center", color: "#B91C1C", fontSize: 13 }}>{error}</div>
          : loading && rows.length === 0 ? <div style={{ padding: 30, textAlign: "center", color: "#64748B", fontSize: 13 }}>Loading matches...</div>
          : rows.length === 0 ? <div style={{ padding: 30, textAlign: "center", color: "#64748B", fontSize: 13 }}>No matches found for this filter.</div> : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr><th style={th}>Candidate</th><th style={th}>Company / role</th><th style={th}>Applied</th><th style={th}>Status</th><th style={th}>Staff decision</th><th style={th}>Actions</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <React.Fragment key={r.id}>
                    <tr>
                      <td style={td}><div style={{ fontWeight: 700 }}>{r.candidate.name}</div><div style={{ fontSize: 11, color: "#64748B" }}>{r.candidate.email}</div></td>
                      <td style={td}><div style={{ fontWeight: 700 }}>{r.company.name}</div><div style={{ fontSize: 11, color: "#64748B" }}>{[r.roleTitle, r.jobId].filter(Boolean).join(" · ")}</div></td>
                      <td style={td}>{fmt(r.appliedAt)}</td>
                      <td style={td}><Pill status={r.status} /></td>
                      <td style={td}>
                        {r.staffMatch.decision ? (
                          <div style={{ fontSize: 12 }}>
                            <b style={{ textTransform: "capitalize" }}>{r.staffMatch.decision}</b>{r.staffMatch.manual ? " (added manually)" : ""}
                            {r.staffMatch.byName ? ` by ${r.staffMatch.byName}` : ""}
                            {r.staffMatch.note ? <div style={{ color: "#64748B" }}>{r.staffMatch.note}</div> : null}
                          </div>
                        ) : <span style={{ color: "#94A3B8", fontSize: 12 }}>Not reviewed</span>}
                      </td>
                      <td style={td}>
                        {locked(r) ? <span style={{ fontSize: 12, color: "#64748B" }}>In the hiring flow already</span> : (
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <button type="button" disabled={busyId === r.id || r.status === "shortlisted"} onClick={() => decide(r, "approve")} style={{ padding: "6px 12px", borderRadius: 8, border: "none", background: r.status === "shortlisted" ? "#CBD5E1" : "#16A34A", color: "#fff", fontWeight: 800, fontSize: 12, cursor: "pointer" }}>Approve</button>
                            <button type="button" disabled={busyId === r.id || r.status === "on_hold"} onClick={() => decide(r, "hold")} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #E2E8F0", background: "#fff", color: "#92400E", fontWeight: 800, fontSize: 12, cursor: "pointer" }}>Hold</button>
                            <button type="button" disabled={busyId === r.id || r.status === "rejected"} onClick={() => { setRejecting(rejecting === r.id ? null : r.id); setReason(""); }} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #FCA5A5", background: "#fff", color: "#B91C1C", fontWeight: 800, fontSize: 12, cursor: "pointer" }}>Reject</button>
                          </div>
                        )}
                      </td>
                    </tr>
                    {rejecting === r.id && (
                      <tr><td colSpan={6} style={{ ...td, background: "#FEF2F2" }}>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <input autoFocus style={{ ...input, flex: 1, minWidth: 260 }} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Reason for rejecting this match (shown to the candidate)" />
                          <button type="button" disabled={busyId === r.id || reason.trim().length < 3} onClick={() => decide(r, "reject", reason.trim())} style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: "#B91C1C", color: "#fff", fontWeight: 800, fontSize: 12, cursor: "pointer" }}>Confirm reject</button>
                          <button type="button" onClick={() => setRejecting(null)} style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #E2E8F0", background: "#fff", fontWeight: 800, fontSize: 12, cursor: "pointer" }}>Cancel</button>
                        </div>
                      </td></tr>
                    )}
                  </React.Fragment>
                ))}</tbody>
              </table>
            </div>
          )}
      </div>
    </div>
  );
}
