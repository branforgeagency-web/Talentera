import React, { useEffect, useRef, useState } from "react";

import Icon from "../Icon.jsx";
/**
 * Interview-panel style member list.
 * - Members show as chips "Name (Role)" with a pen icon.
 * - Pen opens a small menu: Edit / Delete.
 * - Edit swaps the chip for Name + Role inputs; the green tick saves, the grey x cancels.
 * - "+ Add member" opens the same inputs for a new member; quick-add suggestions add one instantly.
 * Values are stored as plain strings: "Name (Role)" or "Name".
 * With withContact, an email and 10-digit phone are also captured: "Name (Role) | email | phone".
 * onChange fires with the raw list; onCommit (optional) fires after add / edit-save / delete
 * so callers that persist to a server don't save on every keystroke.
 */
const ROLE_RE = /^(.*?)\s*\(([^)]*)\)\s*$/;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseMember(str) {
  const [head, email = "", phone = ""] = String(str || "").split(" | ");
  const m = ROLE_RE.exec(head);
  const base = m ? { name: m[1].trim(), role: m[2].trim() } : { name: head.trim(), role: "" };
  return { ...base, email: email.trim(), phone: phone.trim() };
}
function formatMember(name, role, email, phone) {
  const n = String(name || "").trim();
  const r = String(role || "").trim();
  const base = r ? `${n} (${r})` : n;
  const e = String(email || "").trim();
  const p = String(phone || "").trim();
  return e || p ? `${base} | ${e} | ${p}` : base;
}
function displayMember(str) {
  const { name, role, email, phone } = parseMember(str);
  const base = role ? `${name} (${role})` : name;
  const contact = [email, phone].filter(Boolean).join(" · ");
  return contact ? `${base} · ${contact}` : base;
}

const inputStyle = {
  padding: "8px 11px",
  border: "1.5px solid #CBD5E1",
  borderRadius: 10,
  fontSize: 13.5,
  fontFamily: "inherit",
  minWidth: 0,
};

const norm = (v) => String(v || "").trim().toLowerCase().replace(/\s+/g, " ");

export default function EditableNameList({ value, onChange, onCommit, suggestions = [], rolePlaceholder = "Role (e.g. HR)", addLabel = "+ Add member", withContact = false, otherLists = [], blockNames = [] }) {
  const list = (Array.isArray(value) ? value : []).filter((v) => String(v || "").trim());
  const [menuIdx, setMenuIdx] = useState(null);
  const [editIdx, setEditIdx] = useState(null); // index being edited, or list.length for a new member
  const [draftName, setDraftName] = useState("");
  const [draftRole, setDraftRole] = useState("");
  const [draftEmail, setDraftEmail] = useState("");
  const [draftPhone, setDraftPhone] = useState("");
  const [draftError, setDraftError] = useState("");
  const wrapRef = useRef(null);

  useEffect(() => {
    if (menuIdx === null) return undefined;
    const close = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setMenuIdx(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuIdx]);

  function apply(next) {
    onChange(next);
    if (onCommit) onCommit(next);
  }

  function startEdit(i) {
    const { name, role, email, phone } = parseMember(list[i]);
    setDraftName(name);
    setDraftRole(role);
    setDraftEmail(email);
    setDraftPhone(phone);
    setDraftError("");
    setEditIdx(i);
    setMenuIdx(null);
  }

  function startAdd() {
    setDraftName("");
    setDraftRole("");
    setDraftEmail("");
    setDraftPhone("");
    setDraftError("");
    setEditIdx(list.length);
    setMenuIdx(null);
  }

  function cancelEdit() {
    setEditIdx(null);
  }

  function findDuplicate() {
    const name = norm(draftName);
    const email = norm(draftEmail);
    const phone = String(draftPhone || "").trim();
    const sources = [{ label: "this list", items: list, own: true }, ...otherLists.map((o) => ({ label: o.label, items: (Array.isArray(o.items) ? o.items : []).filter((v) => String(v || "").trim()), own: false }))];
    for (const src of sources) {
      for (let i = 0; i < src.items.length; i += 1) {
        if (src.own && i === editIdx) continue; // the member being edited
        const m = parseMember(src.items[i]);
        if (withContact) {
          if (email && norm(m.email) === email) return `${draftEmail.trim()} is already added in ${src.label}${m.name ? ` (${m.name})` : ""}. The same person cannot be added twice.`;
          if (phone && m.phone === phone) return `${phone} is already added in ${src.label}${m.name ? ` (${m.name})` : ""}. The same person cannot be added twice.`;
        } else if (norm(m.name) === name) {
          return `${draftName.trim()} is already added in ${src.label}.`;
        }
      }
    }
    if (!withContact && editIdx >= list.length && blockNames.some((b) => norm(parseMember(b).name) === name)) {
      return `${draftName.trim()} is already in your Team Setup - pick them from the suggestions instead of adding again.`;
    }
    return "";
  }

  function saveEdit() {
    if (!draftName.trim()) return; // name is required
    if (withContact) {
      if (!EMAIL_RE.test(draftEmail.trim())) { setDraftError("Enter a valid email address."); return; }
      if (!/^\d{10}$/.test(draftPhone.trim())) { setDraftError("Enter a valid 10-digit contact number."); return; }
    }
    // Duplicate guard: the same person must not be added twice (within this list, or - for
    // recruiters / hiring managers - in the other team list).
    const dupMsg = findDuplicate();
    if (dupMsg) { setDraftError(dupMsg); return; }
    setDraftError("");
    const formatted = withContact ? formatMember(draftName, draftRole, draftEmail, draftPhone) : formatMember(draftName, draftRole);
    const next = [...list];
    if (editIdx >= list.length) next.push(formatted);
    else next[editIdx] = formatted;
    apply(next);
    setEditIdx(null);
  }

  function remove(i) {
    apply(list.filter((_, idx) => idx !== i));
    setMenuIdx(null);
    if (editIdx === i) setEditIdx(null);
  }

  const listNames = new Set(list.map((m) => norm(parseMember(m).name)));
  const remainingSuggestions = suggestions.filter((s) => !list.includes(s) && !listNames.has(norm(parseMember(s).name)));
  const isAdding = editIdx !== null && editIdx >= list.length;

  const editor = (
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", width: "100%" }}>
      <input
        autoFocus
        type="text"
        value={draftName}
        placeholder="Name"
        onChange={(e) => setDraftName(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveEdit(); } if (e.key === "Escape") cancelEdit(); }}
        style={{ ...inputStyle, flex: "1 1 160px" }}
      />
      <input
        type="text"
        value={draftRole}
        placeholder={rolePlaceholder}
        onChange={(e) => setDraftRole(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveEdit(); } if (e.key === "Escape") cancelEdit(); }}
        style={{ ...inputStyle, flex: "1 1 140px" }}
      />
      {withContact && (
        <>
          <input
            type="email"
            value={draftEmail}
            placeholder="Email ID"
            onChange={(e) => setDraftEmail(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveEdit(); } if (e.key === "Escape") cancelEdit(); }}
            style={{ ...inputStyle, flex: "1 1 180px" }}
          />
          <input
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={draftPhone}
            placeholder="Contact number"
            onChange={(e) => setDraftPhone(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveEdit(); } if (e.key === "Escape") cancelEdit(); }}
            style={{ ...inputStyle, flex: "1 1 140px" }}
          />
        </>
      )}
      <button
        type="button"
        title="Save"
        aria-label="Save member"
        onClick={saveEdit}
        disabled={!draftName.trim()}
        style={{ width: 34, height: 34, borderRadius: 8, border: "none", background: draftName.trim() ? "#16A34A" : "#BBF7D0", color: "#fff", fontSize: 17, fontWeight: 800, cursor: draftName.trim() ? "pointer" : "not-allowed", lineHeight: 1 }}
      >
        ✓
      </button>
      <button
        type="button"
        title="Cancel"
        aria-label="Cancel"
        onClick={cancelEdit}
        style={{ width: 34, height: 34, borderRadius: 8, border: "1.5px solid var(--t-line, #E2E8F0)", background: "#fff", color: "#64748B", fontSize: 16, fontWeight: 700, cursor: "pointer", lineHeight: 1 }}
      >
        ×
      </button>
    </div>
  );

  return (
    <div ref={wrapRef} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {list.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {list.map((member, i) =>
            editIdx === i ? (
              <div key={`edit-${i}`} style={{ flex: "1 1 100%" }}>{editor}{draftError && <div style={{ color: "#DC2626", fontSize: 12, fontWeight: 600, marginTop: 4 }}>{draftError}</div>}</div>
            ) : (
              <div key={`${member}-${i}`} style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 8px 6px 14px", borderRadius: 999, background: "var(--navy)", color: "#fff", fontSize: 12.5, fontWeight: 600 }}>
                <span>{displayMember(member)}</span>
                <button
                  type="button"
                  title="Edit or delete"
                  aria-label={`Options for ${parseMember(member).name}`}
                  onClick={() => setMenuIdx(menuIdx === i ? null : i)}
                  style={{ width: 24, height: 24, borderRadius: "50%", border: "none", background: "rgba(255,255,255,0.18)", color: "#fff", fontSize: 12, cursor: "pointer", lineHeight: 1 }}
                >
                  <Icon name="pencil" />
                </button>
                {menuIdx === i && (
                  <div style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 20, minWidth: 130, background: "#fff", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 10, boxShadow: "0 8px 24px rgba(15,23,42,0.14)", overflow: "hidden" }}>
                    <button
                      type="button"
                      onClick={() => startEdit(i)}
                      style={{ display: "block", width: "100%", textAlign: "left", padding: "9px 14px", border: "none", background: "#fff", color: "var(--t-ink, #0F172A)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
                    >
                      <Icon name="pencil" gap />Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(i)}
                      style={{ display: "block", width: "100%", textAlign: "left", padding: "9px 14px", border: "none", borderTop: "1px solid #F1F5F9", background: "#fff", color: "#DC2626", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
                    >
                      <Icon name="trash" gap />Delete
                    </button>
                  </div>
                )}
              </div>
            )
          )}
        </div>
      )}

      {isAdding && editor}
      {isAdding && draftError && <div style={{ color: "#DC2626", fontSize: 12, fontWeight: 600 }}>{draftError}</div>}

      {!isAdding && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <button
            type="button"
            onClick={startAdd}
            style={{ padding: "6px 12px", borderRadius: 999, border: "1.5px dashed #94A3B8", background: "#fff", color: "#334155", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
          >
            {addLabel}
          </button>
          {remainingSuggestions.map((s) => (
            <button
              type="button"
              key={s}
              onClick={() => apply([...list, s])}
              style={{ padding: "6px 12px", borderRadius: 999, border: "1.5px solid var(--t-line, #E2E8F0)", background: "#fff", color: "#475569", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
