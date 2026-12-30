import React from "react";
import { Btn, Modal, Pill, fmtDay } from "./hiringUi.jsx";
import { interviewSummary } from "../../utils/interviewSummary";
import { summarizeFlags } from "../../utils/proctorFlags";

const TONE = { advance: ["#DCFCE7", "#166534"], hold: ["#FEF3C7", "#92400E"], reject: ["#FEE2E2", "#B91C1C"] };
const muted = { fontSize: 12, color: "#64748B" };

function Marks({ list }) {
  if (!list.length) return null;
  return (
    <div style={{ marginTop: 8, borderTop: "1px solid var(--t-line, #E2E8F0)" }}>
      {list.map((m, i) => (
        <div key={i} style={{ display: "flex", gap: 12, justifyContent: "space-between", padding: "5px 0", borderBottom: "1px solid #F1F5F9", fontSize: 12.5 }}>
          <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{m.label}{m.note && <span style={{ display: "block", ...muted }}>{m.note}</span>}</span>
          <strong style={{ whiteSpace: "nowrap" }}>{m.value}</strong>
        </div>
      ))}
    </div>
  );
}
const Said = ({ label, text }) => (text ? <div style={{ fontSize: 12.5, marginTop: 6, color: "#334155", whiteSpace: "pre-line", overflowWrap: "anywhere" }}><strong>{label}: </strong>{text}</div> : null);

/** Every round's score, marks, reasons and interviewer feedback. */
export function ScoresFeedback({ app }) {
  const rounds = interviewSummary(app);
  if (!rounds.length) return <div style={muted}>No scores or feedback have been recorded for this candidate.</div>;
  return rounds.map((r) => {
    const flags = summarizeFlags(r.flags, r.startedAt);
    return (
      <section key={r.key} aria-label={r.title} style={{ border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 12, padding: 14, marginBottom: 12, background: "#fff", color: "var(--t-ink, #0F172A)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
          <div><strong style={{ fontSize: 14 }}>{r.title}</strong> <span style={muted}>{[r.subtitle, r.at && fmtDay(r.at)].filter(Boolean).join(" · ")}</span></div>
          <div style={{ whiteSpace: "nowrap" }}><strong style={{ fontSize: 17, color: r.pct != null && r.passMark && r.pct < r.passMark ? "#B91C1C" : "var(--t-ink, #0A1F3D)" }}>{r.pct != null ? `${r.pct}%` : "—"}</strong>{r.passMark ? <span style={muted}> pass mark {r.passMark}%</span> : null}</div>
        </div>
        {r.facts.map((x) => <div key={x} style={muted}>{x}</div>)}
        <Marks list={r.marks} />
        {flags.total > 0 && <div style={{ fontSize: 12.5, color: "#B45309", marginTop: 8 }}><strong>{flags.total} exam warning{flags.total === 1 ? "" : "s"}: </strong>{flags.groups.map((g) => `${g.label}${g.count > 1 ? ` (${g.count})` : ""}`).join(", ")}</div>}
        {r.interviewers.map((p, i) => (
          <div key={i} style={{ background: "var(--t-tint, #F8FAFC)", borderRadius: 10, padding: 12, marginTop: 10 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
              <strong>{p.name}</strong>{p.pct != null && <span>{p.pct}%</span>}
              {p.recommendation && <Pill bg={(TONE[p.tone] || TONE.hold)[0]} color={(TONE[p.tone] || TONE.hold)[1]}>{p.recommendation}</Pill>}
              {p.final && <Pill bg="#DBEAFE" color="#1D4ED8">Recommends final selection</Pill>}
              {p.belowPassMark && <Pill bg="#FEF3C7" color="#92400E">Below pass mark</Pill>}
            </div>
            <Said label="Reason" text={p.reason} />
            <Said label="Notes" text={p.notes} />
            <Marks list={p.marks} />
          </div>
        ))}
        {!r.interviewers.some((p) => p.reason && p.reason === r.reason) && <Said label="Reason for the decision" text={r.reason} />}
        {!r.interviewers.some((p) => p.notes && p.notes === r.notes) && r.notes !== r.reason && <Said label="Notes" text={r.notes} />}
        {(r.warnings || []).map((x) => <div key={x} style={{ fontSize: 12.5, color: "#B45309", marginTop: 6 }}>{x}</div>)}
      </section>
    );
  });
}

export default function ScoresFeedbackModal({ app, onClose, actions = null }) {
  return (
    <Modal title={`Scores and feedback - ${app.candidate?.name || "candidate"}`} onClose={onClose} width={720}>
      <div style={{ fontSize: 13, color: "#334155", marginBottom: 12 }}>{app.jobTitle} · Overall rank score <strong>{app.composite}</strong> · Talentera verified score <strong>{app.candidate?.talentScore ?? "—"}</strong></div>
      <ScoresFeedback app={app} />
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12, flexWrap: "wrap" }}><Btn kind="ghost" onClick={onClose}>Close</Btn>{actions}</div>
    </Modal>
  );
}
