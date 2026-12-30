import React, { useEffect, useState } from "react";

export const MAX_SIGNATURES = 3;

/** Saved value -> [{ label, text }]. Older companies saved one signature as plain text. */
export function signaturesOf(value) {
  if (typeof value === "string") return value.trim() ? [{ label: "", text: value }] : [];
  return (Array.isArray(value) ? value : [])
    .map((s) => ({ label: String(s?.label || ""), text: String(s?.text || "") }))
    .filter((s) => s.text.trim())
    .slice(0, MAX_SIGNATURES);
}

const link = { background: "none", border: "none", padding: 0, fontSize: 12, fontWeight: 700, cursor: "pointer" };

export default function SignatureListField({ value, onCommit, maxLength = 500, placeholder }) {
  const [rows, setRows] = useState(() => (signaturesOf(value).length ? signaturesOf(value) : [{ label: "", text: "" }]));
  const [error, setError] = useState("");

  // Pick up a value loaded or changed elsewhere, without losing a signature that is still being typed
  useEffect(() => {
    const saved = signaturesOf(value);
    setRows((cur) => (saved.length && JSON.stringify(saved) !== JSON.stringify(signaturesOf(cur)) ? saved : cur));
  }, [value]);

  const save = (next) => {
    const list = signaturesOf(next).map((s) => ({ label: s.label.trim(), text: s.text.trim() }));
    setError(list.length ? "" : "Please add at least one signature.");
    if (JSON.stringify(list) !== JSON.stringify(signaturesOf(value))) onCommit(list);
  };
  const edit = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const change = (next) => { setRows(next); save(next); };

  return (
    <div>
      {rows.map((r, i) => (
        <div key={i} style={{ border: "1.5px solid var(--t-line, #E2E8F0)", borderRadius: 12, padding: 14, marginBottom: 10, background: "#fff" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 8 }}>
            <strong style={{ fontSize: 13, flex: 1 }}>Signature {i + 1}{i === 0 && rows.length > 1 ? " (main)" : ""}</strong>
            {i > 0 && r.text.trim() && <button type="button" style={{ ...link, color: "var(--t-acct, #2563EB)" }} onClick={() => change([r, ...rows.filter((_, j) => j !== i)])}>Make main</button>}
            {rows.length > 1 && <button type="button" style={{ ...link, color: "#DC2626" }} onClick={() => change(rows.filter((_, j) => j !== i))}>Remove</button>}
          </div>
          <input
            type="text" className="conb-input" style={{ marginBottom: 8 }} maxLength={60} value={r.label} aria-label={`Name for signature ${i + 1}`}
            placeholder="Name for this signature (optional), e.g. HR team"
            onChange={(e) => edit(i, { label: e.target.value })} onBlur={() => save(rows)}
          />
          <textarea
            className="conb-input conb-textarea" rows={3} maxLength={maxLength} value={r.text} placeholder={placeholder} aria-label={`Signature ${i + 1}`}
            onChange={(e) => edit(i, { text: e.target.value })} onBlur={() => save(rows)}
          />
          <div className="conb-charcount">{r.text.length} / {maxLength}</div>
        </div>
      ))}
      {rows.length < MAX_SIGNATURES && rows.every((r) => r.text.trim()) && (
        <button type="button" onClick={() => setRows([...rows, { label: "", text: "" }])} style={{ background: "#fff", border: "1.5px solid var(--t-ink, #0A1F3D)", color: "var(--t-ink, #0A1F3D)", padding: "9px 16px", borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: "pointer" }}>
          + Add another signature ({rows.length} of {MAX_SIGNATURES})
        </button>
      )}
      {error && <div className="error-text">{error}</div>}
    </div>
  );
}
