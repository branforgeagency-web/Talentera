import React from "react";
import { createPortal } from "react-dom";
import "../../styles/companyMain.css";

export const STAGE_META = {
  applied: { label: "Applied", bg: "#F1F5F9", color: "#334155" },
  shortlisted: { label: "Shortlisted", bg: "#DCFCE7", color: "#166534" },
  exam: { label: "Round 1 · Exam", bg: "#DBEAFE", color: "#1D4ED8" },
  technical: { label: "Round 2 · Technical", bg: "#EDE9FE", color: "#6D28D9" },
  hr: { label: "Round 3 · HR", bg: "#FEF3C7", color: "#B45309" },
  custom: { label: "Extra round", bg: "#CCFBF1", color: "#0F766E" },
  approval: { label: "Awaiting approval", bg: "#FFEDD5", color: "#C2410C" },
  offered: { label: "Offered", bg: "#DCFCE7", color: "#166534" },
  hold: { label: "On hold", bg: "#FEF9C3", color: "#854D0E" },
  rejected: { label: "Rejected", bg: "#FEE2E2", color: "#B91C1C" },
  expired: { label: "Time expired", bg: "#F1F5F9", color: "#475569" },
};

export function StageBadge({ stage }) {
  const m = STAGE_META[stage] || STAGE_META.applied;
  return <span className="hx-pill" style={{ background: m.bg, color: m.color }}>{m.label}</span>;
}

export function Pill({ children, bg = "#F1F5F9", color = "#334155" }) {
  return <span className="hx-pill" style={{ background: bg, color }}>{children}</span>;
}

export function Card({ title, right, children, style }) {
  return (
    <div className="hx-card" style={style}>
      {(title || right) && (
        <div className="hx-card-head">
          <h3>{title}</h3>
          <div>{right}</div>
        </div>
      )}
      {children}
    </div>
  );
}

export function Btn({ children, onClick, kind = "navy", disabled, small, style, type = "button", title }) {
  const kinds = {
    navy: { background: "linear-gradient(135deg,var(--t-ink, #0A1F3D),var(--t-ink2, #15294A))", color: "#fff", border: "1px solid var(--t-ink, #0A1F3D)" },
    gold: { background: "linear-gradient(135deg,var(--t-hi, #F5C95B),var(--t-acc, #E5A823))", color: "var(--t-ink, #0A1F3D)", border: "1px solid var(--t-acc, #E5A823)" },
    ghost: { background: "#fff", color: "#334155", border: "1px solid var(--t-line2, var(--t-line2, var(--t-line2, #D9D0BE)))" },
    green: { background: "linear-gradient(135deg,#16A34A,#15803D)", color: "#fff", border: "1px solid #15803D" },
    red: { background: "#fff", color: "#B91C1C", border: "1px solid #FCA5A5" },
  };
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className="hx-btn"
      style={{ ...kinds[kind], padding: small ? "6px 12px" : "9px 16px", borderRadius: 10, fontSize: small ? 11.5 : 12.5, fontWeight: 800, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.55 : 1, ...style }}
    >
      {children}
    </button>
  );
}

export const inputStyle = { padding: "8px 11px", fontSize: 12.5, borderRadius: 10, border: "1px solid var(--t-line, #E3DAC7)", background: "#fff", boxSizing: "border-box" };

export function Field({ label, children, style }) {
  return (
    <label style={{ display: "block", ...style }}>
      <span className="hx-label">{label}</span>
      {children}
    </label>
  );
}

export function Modal({ title, onClose, children, width = 560 }) {
  const close = (e) => {
    if (e && typeof e.stopPropagation === "function") e.stopPropagation();
    if (onClose) onClose(e);
  };
  const node = (
    <div className="hx-overlay" onClick={close}>
      <div className="hx-modal" style={{ maxWidth: width }} onClick={(e) => e.stopPropagation()}>
        <div className="hx-modal-head">
          <h3>{title}</h3>
          <button type="button" onClick={close} aria-label="Close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg></button>
        </div>
        {children}
      </div>
    </div>
  );
  return typeof document !== "undefined" ? createPortal(node, document.body) : node;
}

export function Table({ head, children, empty }) {
  const rows = React.Children.toArray(children);
  return (
    <div className="hx-table">
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, textAlign: "left" }}>
        <thead>
          <tr>
            {head.map((h, i) => <th key={i} style={{ padding: "9px 10px", whiteSpace: "nowrap" }}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={head.length} style={{ padding: 26, textAlign: "center", color: "#94A3B8" }}>{empty || "Nothing here yet."}</td></tr>
          ) : rows}
        </tbody>
      </table>
    </div>
  );
}

export const td = { padding: "9px 10px", borderBottom: "1px solid #F1F5F9", verticalAlign: "top" };
export const fmtDate = (d) => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
export const fmtDay = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");
