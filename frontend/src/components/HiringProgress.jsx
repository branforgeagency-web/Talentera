import React, { useCallback, useEffect, useState } from "react";
import useLive from "../utils/useLive.js";

// The stage of a student with each company, as set by the company. Used by the academy and college dashboards.
const TONE = { done: ["#15803D", "#DCFCE7"], current: ["#1D4ED8", "#DBEAFE"], failed: ["#B91C1C", "#FEE2E2"], upcoming: ["#64748B", "#F1F5F9"] };
const STATE_TEXT = { done: "done", current: "now", failed: "stopped here", upcoming: "not reached" };
export const stageTone = (v) => (v.stage === "rejected" || ["declined", "expired"].includes(v.offer?.status || v.offerStatus) ? "#B91C1C" : v.stage === "joined" || (v.offer?.status || v.offerStatus) === "accepted" ? "#15803D" : v.stage === "hold" ? "#A16207" : "#1D4ED8");
const day = (d) => (d && !Number.isNaN(new Date(d).getTime()) ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
export const slotText = (iv) => (!iv ? "" : iv.at ? new Date(iv.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : iv.timeText || "");

export function StepTrack({ steps = [] }) {
  return (
    <ol style={{ display: "flex", flexWrap: "wrap", gap: 6, listStyle: "none", margin: 0, padding: 0 }}>
      {steps.map((s) => (
        <li key={s.key} aria-label={`${s.label}: ${STATE_TEXT[s.state]}`} aria-current={s.state === "current" ? "step" : undefined}
          style={{ fontSize: 11, fontWeight: s.state === "upcoming" ? 600 : 800, color: TONE[s.state][0], background: TONE[s.state][1], borderRadius: 999, padding: "4px 10px" }}>
          {s.state === "done" ? "✓ " : s.state === "failed" ? "✕ " : s.state === "current" ? "● " : ""}{s.label}
        </li>
      ))}
    </ol>
  );
}

export function InterviewLine({ interview }) {
  if (!interview) return null;
  return (
    <div style={{ fontSize: 12, color: "#334155" }}>
      <strong>{interview.round}{interview.done ? " (held)" : ""}:</strong> {slotText(interview)}
      {interview.type ? ` · ${interview.type}` : ""}{interview.place ? ` · ${interview.place}` : ""}
    </div>
  );
}

export function ProcessCard({ v }) {
  return (
    <section style={{ border: "1px solid #E2E8F0", borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 10, background: "#FFF" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 800, color: "#06152A" }}>{v.company}</div>
          <div style={{ fontSize: 12, color: "#64748B" }}>{v.role || "Role not named"}{v.movedFrom ? ` (moved from ${v.movedFrom})` : ""}</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: stageTone(v) }}>{v.stageLabel}</div>
          {v.updatedAt && <div style={{ fontSize: 11, color: "#64748B" }}>Updated {day(v.updatedAt)}</div>}
        </div>
      </div>
      <StepTrack steps={v.steps} />
      <InterviewLine interview={v.interview} />
      {(v.results || []).length > 0 && <div style={{ fontSize: 12, color: "#334155" }}><strong>Results:</strong> {v.results.map((r) => `${r.round}: ${r.result}${r.score ? ` (${r.score})` : ""}`).join(" · ")}</div>}
      {v.offer && (v.offer.ctc || v.offer.joinDate) && <div style={{ fontSize: 12, color: "#334155" }}><strong>Offer:</strong> {[v.offer.ctc, v.offer.joinDate && `joining ${day(v.offer.joinDate)}`].filter(Boolean).join(" · ")}</div>}
      {v.reason && <div style={{ fontSize: 12, color: "#991B1B" }}><strong>Reason:</strong> {v.reason}</div>}
    </section>
  );
}

/** `url`: /api/academy/students/:id/hiring or /api/college/students/:id/hiring */
export default function HiringProgress({ url, token }) {
  const [state, setState] = useState({ url: "", list: null, error: "" });
  const load = useCallback(async () => {
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "Could not load the hiring stage.");
      setState({ url, list: d.applications || [], error: "" });
    } catch (err) {
      setState((s) => ({ url, list: s.url === url ? s.list : null, error: err.message }));
    }
  }, [url, token]);
  useEffect(() => { load(); }, [load]);
  useLive(load);

  const list = state.url === url ? state.list : null; // never show the previous student's stages
  if (!list && state.error && state.url === url) return <div role="alert" style={{ fontSize: 12.5, color: "#B91C1C" }}>{state.error} <button type="button" onClick={load} style={{ border: 0, background: "none", color: "#1D4ED8", fontWeight: 700, cursor: "pointer" }}>Try again</button></div>;
  if (!list) return <div style={{ fontSize: 12.5, color: "#64748B" }}>Loading hiring stage…</div>;
  if (!list.length) return <div style={{ fontSize: 12.5, color: "#64748B" }}>This student is not in any company's hiring process yet.</div>;
  return <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{list.map((v) => <ProcessCard key={v.applicationId} v={v} />)}</div>;
}
