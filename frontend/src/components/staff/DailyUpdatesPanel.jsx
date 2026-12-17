import React, { useCallback, useEffect, useRef, useState } from "react";

/**
 * Employee Dashboard: Daily Candidate Updates. For each company the employee owns (Talentera point of contact):
 * candidates attending the final discussion that day and offers sent that day. "All companies" shows every
 * company and lets staff set or change who the Talentera point of contact is. Backend: /api/staff/daily-updates
 */

const card = { background: "#fff", borderRadius: 18, border: "1px solid var(--border-light, #E2E8F0)", overflow: "hidden" };
const th = { textAlign: "left", fontSize: 11, fontWeight: 800, color: "#64748B", textTransform: "uppercase", padding: "10px 14px", borderBottom: "1px solid #EEF0F3", whiteSpace: "nowrap" };
const td = { fontSize: 13, color: "#0F172A", padding: "10px 14px", borderBottom: "1px solid #F1F5F9", verticalAlign: "top" };
const ctl = { border: "1px solid #E2E8F0", borderRadius: 10, padding: "8px 12px", fontSize: 13, background: "#fff" };

// today in India (the team works in IST), as YYYY-MM-DD
const istToday = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const shiftDay = (d, n) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
const timeOf = (v) => (v ? new Date(v).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "-");

function Big({ value, label, tone }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 14, padding: "12px 18px", minWidth: 150 }}>
      <div style={{ fontSize: 26, fontWeight: 800, color: tone || "var(--navy, #0A1F3D)", lineHeight: 1.1 }}>{value}</div>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", marginTop: 2 }}>{label}</div>
    </div>
  );
}

export default function DailyUpdatesPanel({ getAuthHeader, showToast }) {
  const [date, setDate] = useState(istToday());
  const [scope, setScope] = useState("mine");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(null);
  const [saving, setSaving] = useState("");
  const authRef = useRef(getAuthHeader);
  authRef.current = getAuthHeader;

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/staff/daily-updates?date=${date}&scope=${scope}`, { headers: { ...authRef.current() } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "Could not load the daily updates.");
      setData(body);
    } catch (e) {
      setError(e.message || "Could not load the daily updates.");
    } finally {
      setLoading(false);
    }
  }, [date, scope]);

  useEffect(() => { load(); }, [load]);
  // quiet refresh every 2 minutes while today is on screen, so "joined" and "offers" stay current
  useEffect(() => {
    if (date !== istToday()) return undefined;
    const t = setInterval(() => { if (document.visibilityState === "visible") load(true); }, 120000);
    return () => clearInterval(t);
  }, [date, load]);

  const assign = async (row, staffId) => {
    setSaving(row.companyId);
    try {
      const res = await fetch(`/api/staff/companies/${row.companyId}/poc`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...authRef.current() },
        body: JSON.stringify({ staffId }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "Could not change the point of contact.");
      showToast(staffId ? `${body.poc.name} is now the point of contact for ${row.companyName}.` : `Point of contact cleared for ${row.companyName}.`);
      await load(true);
    } catch (e) {
      showToast(e.message || "Could not change the point of contact.");
    } finally {
      setSaving("");
    }
  };

  const rows = (data && data.rows) || [];
  const totals = (data && data.totals) || { companies: 0, finalDiscussions: 0, joined: 0, offers: 0 };
  const staff = (data && data.staff) || [];

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" style={ctl} onClick={() => setDate(shiftDay(date, -1))} aria-label="Previous day">&lsaquo;</button>
        <input type="date" style={ctl} value={date} max={istToday()} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <button type="button" style={ctl} disabled={date >= istToday()} onClick={() => setDate(shiftDay(date, 1))} aria-label="Next day">&rsaquo;</button>
        <button type="button" style={{ ...ctl, fontWeight: 700 }} onClick={() => setDate(istToday())}>Today</button>
        <div style={{ flex: 1 }} />
        {[["mine", "My companies"], ["all", "All companies"]].map(([v, l]) => (
          <button key={v} type="button" onClick={() => setScope(v)} style={{ ...ctl, fontWeight: 800, cursor: "pointer", border: scope === v ? "1px solid var(--navy, #0A1F3D)" : "1px solid #E2E8F0", background: scope === v ? "var(--navy, #0A1F3D)" : "#fff", color: scope === v ? "#fff" : "#475569" }}>{l}</button>
        ))}
        <button type="button" style={{ ...ctl, fontWeight: 700 }} onClick={() => load()} disabled={loading}>{loading ? "Refreshing..." : "Refresh"}</button>
      </div>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <Big value={totals.companies} label={scope === "mine" ? "My companies" : "Companies"} />
        <Big value={totals.finalDiscussions} label="In final discussion" tone="#5B21B6" />
        <Big value={totals.joined} label="Joined / completed" tone="#15803D" />
        <Big value={totals.offers} label="Offers sent" tone="#B45309" />
      </div>

      <div style={card}>
        {error ? <div style={{ padding: 30, textAlign: "center", color: "#B91C1C", fontSize: 13 }}>{error}</div>
          : loading && !data ? <div style={{ padding: 30, textAlign: "center", color: "#64748B", fontSize: 13 }}>Loading...</div>
          : rows.length === 0 ? (
            <div style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 13 }}>
              {scope === "mine" ? "No company is assigned to you yet. Switch to All companies and choose yourself as the point of contact for the companies you handle." : "No companies found."}
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr><th style={th}>Company</th><th style={th}>Talentera point of contact</th><th style={th}>Final discussion</th><th style={th}>Joined / completed</th><th style={th}>Offers sent</th><th style={th}></th></tr></thead>
                <tbody>{rows.map((r) => {
                  const fd = r.finalDiscussions, of = r.offers;
                  const has = fd.candidates.length + of.candidates.length > 0;
                  return (
                    <React.Fragment key={r.companyId}>
                      <tr>
                        <td style={td}><div style={{ fontWeight: 700 }}>{r.companyName}</div>{r.finalRounds.length > 0 && <div style={{ fontSize: 11, color: "#64748B" }}>{r.finalRounds.join(", ")}</div>}</td>
                        <td style={td}>
                          {scope === "all" ? (
                            <select style={{ ...ctl, padding: "6px 8px" }} disabled={saving === r.companyId} value={r.poc ? r.poc.staffId : ""} onChange={(e) => assign(r, e.target.value)}>
                              <option value="">Not assigned</option>
                              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
                          ) : (r.poc ? r.poc.name : "-")}
                        </td>
                        <td style={{ ...td, fontWeight: 800, color: fd.scheduled ? "#5B21B6" : "#94A3B8" }}>{fd.scheduled}</td>
                        <td style={td}>{fd.scheduled ? `${fd.joined} joined, ${fd.completed} completed` : "-"}</td>
                        <td style={{ ...td, fontWeight: 800, color: of.sent ? "#B45309" : "#94A3B8" }}>{of.sent}</td>
                        <td style={{ ...td, textAlign: "right" }}>
                          {has && <button type="button" onClick={() => setOpen(open === r.companyId ? null : r.companyId)} style={{ border: "1px solid #E2E8F0", background: "#fff", borderRadius: 8, padding: "6px 12px", fontSize: 12, fontWeight: 800, color: "var(--navy, #0A1F3D)", cursor: "pointer" }}>{open === r.companyId ? "Hide" : "Candidates"}</button>}
                        </td>
                      </tr>
                      {open === r.companyId && (
                        <tr><td colSpan={6} style={{ ...td, background: "#F8FAFC" }}>
                          {fd.candidates.length > 0 && (
                            <div style={{ marginBottom: of.candidates.length ? 12 : 0 }}>
                              <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", textTransform: "uppercase", marginBottom: 4 }}>Final discussion</div>
                              {fd.candidates.map((c, i) => (
                                <div key={`${c.id}-${i}`} style={{ fontSize: 13, padding: "3px 0" }}>
                                  <b>{c.name}</b> · {c.round} at {timeOf(c.at)} · {c.completed ? "Completed" : c.joined ? "Joined" : "Not joined yet"}
                                </div>
                              ))}
                            </div>
                          )}
                          {of.candidates.length > 0 && (
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", textTransform: "uppercase", marginBottom: 4 }}>Offers sent</div>
                              {of.candidates.map((c, i) => (
                                <div key={`${c.id}-${i}`} style={{ fontSize: 13, padding: "3px 0" }}>
                                  <b>{c.name}</b>{c.role ? ` · ${c.role}` : ""}{c.ctc ? ` · ${c.ctc} LPA` : ""} · sent at {timeOf(c.at)}
                                </div>
                              ))}
                            </div>
                          )}
                        </td></tr>
                      )}
                    </React.Fragment>
                  );
                })}</tbody>
              </table>
            </div>
          )}
      </div>
    </div>
  );
}
