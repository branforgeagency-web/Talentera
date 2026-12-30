import React, { useState } from "react";
import companyApi from "../../api/companyClient";
import { Btn } from "../hiring/hiringUi.jsx";
import "../../styles/deptDashboard.css";

const itemsOf = (groups, role) => groups.map((g) => ({ ...g, items: g.items.filter((i) => !i.roles || i.roles.includes(role)) })).filter((g) => g.items.length);

/** Ticking "change" also ticks "see"; unticking "see" also removes what depends on it. */
export function toggleAccess(on, key, groups) {
  const items = groups.flatMap((g) => g.items);
  if (on.includes(key)) return on.filter((k) => k !== key && items.find((i) => i.key === k)?.needs !== key);
  const needs = items.find((i) => i.key === key)?.needs;
  return [...new Set([...on, key, ...(needs ? [needs] : [])])];
}

/** Main admin (and HR Manager for recruiters): tick what one person may do, then save. */
export default function AccessEditor({ user, groups, onSaved, onClose }) {
  const info = user.accessInfo;
  const [on, setOn] = useState(info.access);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const list = itemsOf(groups, user.role);
  const same = (a) => a.length === on.length && a.every((k) => on.includes(k));
  const save = async (access, text) => {
    setBusy(true); setErr("");
    try { await companyApi.put(`/company/team/${user._id}`, { access }); await onSaved(text); }
    catch (e) { setErr(e.response?.data?.message || "Could not save. Please try again."); setBusy(false); }
  };
  return (
    <fieldset className="ae" disabled={busy}>
      <legend>What {user.name} can do</legend>
      <p className="dp-muted" style={{ margin: "0 0 12px" }}>Ticked is allowed. Not ticked is denied and hidden from their dashboard.</p>
      <div className="ae-grid">
        {list.map((g) => (
          <div key={g.group}>
            <b>{g.group}</b>
            {g.items.map((i) => (
              <label key={i.key}><input type="checkbox" checked={on.includes(i.key)} onChange={() => { setErr(""); setOn(toggleAccess(on, i.key, groups)); }} /><span>{i.label}</span></label>
            ))}
          </div>
        ))}
      </div>
      {on.length === 0 && <div className="dp-msg no" style={{ marginTop: 12 }}>Nothing is ticked. {user.name} can log in but will see an empty dashboard.</div>}
      {err && <div role="alert" className="dp-msg no" style={{ marginTop: 12 }}>{err}</div>}
      <div className="dp-acts" style={{ marginTop: 14 }}>
        <Btn small kind="navy" disabled={busy || same(info.access)} onClick={() => save(same(info.standard) ? null : on, `Access saved for ${user.name}. It works from their next click.`)}>{busy ? "Saving…" : "Save access"}</Btn>
        {!same(info.standard) && <Btn small kind="ghost" onClick={() => setOn(info.standard)}>Tick the standard access</Btn>}
        <Btn small kind="ghost" onClick={onClose}>Cancel</Btn>
      </div>
    </fieldset>
  );
}
