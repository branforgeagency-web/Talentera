import React, { useEffect, useState } from "react";
import companyApi from "../../api/companyClient";

const input = { width: "100%", padding: "10px 12px", border: "1.5px solid #CBD5E1", borderRadius: 10, fontSize: 14, boxSizing: "border-box", background: "#fff", color: "#0F1B3D" };
const label = { display: "block", fontSize: 12, fontWeight: 700, color: "#475569", marginBottom: 5 };
const fromSaved = (list) => list.map((b) => ({ was: b.name, name: b.name, city: b.city || "", logins: b.logins, used: b.used || 0 }));

/** The head admin chooses how many branches the company has and how many office logins each one gets. */
export default function BranchSetup({ branches, total = 50, onSaved }) {
  const [rows, setRows] = useState(() => fromSaved(branches));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => { setRows(fromSaved(branches)); }, [branches]);
  const sum = rows.reduce((n, r) => n + (Number(r.logins) || 0), 0);
  const set = (i, patch) => setRows((l) => l.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const setCount = (value) => {
    const n = Math.max(1, Math.min(50, parseInt(value, 10) || 1));
    setRows((l) => {
      if (n >= l.length) return [...l, ...Array.from({ length: n - l.length }, () => ({ was: "", name: "", city: "", logins: 2, used: 0 }))];
      const out = [...l];
      while (out.length > n && !out[out.length - 1].used) out.pop(); // a branch with people in it is never dropped
      return out;
    });
  };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const r = await companyApi.put("/company/team/branches", { branches: rows.map(({ was, name, city, logins }) => ({ was, name: name.trim(), city: city.trim(), logins: Number(logins) })) });
      setMsg({ ok: true, text: r.data.message });
      onSaved && onSaved();
    } catch (err) {
      setMsg({ ok: false, text: err.response?.data?.message || "Could not save the branches. Please try again." });
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={save} style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 14, padding: 22, marginBottom: 20 }}>
      <h2 style={{ fontSize: 16, fontWeight: 800, margin: "0 0 4px" }}>Branches and logins</h2>
      <p style={{ fontSize: 13, color: "#64748B", margin: "0 0 16px", maxWidth: 680 }}>Choose how many branches you have and how many people need a login in each. Interview panel members and HR executives are not counted here.</p>
      <div style={{ maxWidth: 200, marginBottom: 14 }}>
        <label style={label} htmlFor="branch-count">Number of branches</label>
        <input id="branch-count" type="number" min="1" max="50" style={input} value={rows.length || ""} placeholder="e.g. 3" onChange={(e) => setCount(e.target.value)} />
      </div>
      {rows.map((r, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, alignItems: "end", padding: "12px 0", borderTop: "1px solid #F1F5F9" }}>
          <div><label style={label} htmlFor={`bn-${i}`}>Branch name</label><input id={`bn-${i}`} required style={input} value={r.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="e.g. Hyderabad" /></div>
          <div><label style={label} htmlFor={`bc-${i}`}>City</label><input id={`bc-${i}`} style={input} value={r.city} onChange={(e) => set(i, { city: e.target.value })} placeholder="e.g. Hyderabad" /></div>
          <div><label style={label} htmlFor={`bl-${i}`}>Logins needed</label><input id={`bl-${i}`} type="number" min={Math.max(1, r.used)} required style={input} value={r.logins} onChange={(e) => set(i, { logins: e.target.value })} /></div>
          <div style={{ fontSize: 13, color: "#475569", paddingBottom: 11 }}>
            {r.used} of {Number(r.logins) || 0} used
            {!r.used && rows.length > 1 && <button type="button" onClick={() => setRows((l) => l.filter((_, k) => k !== i))} style={{ marginLeft: 12, border: "none", background: "none", color: "#B91C1C", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>Remove</button>}
          </div>
        </div>
      ))}
      {rows.length > 0 && (
        <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", marginTop: 12 }}>
          <button type="submit" disabled={busy || sum > total} style={{ background: "#0F1B3D", color: "#F5C95B", border: "none", padding: "11px 20px", borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: busy ? "wait" : "pointer", opacity: sum > total ? 0.5 : 1 }}>{busy ? "Saving…" : "Save branches"}</button>
          <span style={{ fontSize: 13, color: sum > total ? "#B91C1C" : "#475569", fontWeight: 600 }}>{sum} of {total} logins{sum > total ? ". Reduce the numbers, or ask Talentera for more." : ""}</span>
        </div>
      )}
      {msg && <div role={msg.ok ? "status" : "alert"} style={{ marginTop: 12, fontSize: 13, fontWeight: 700, color: msg.ok ? "#166534" : "#B91C1C" }}>{msg.text}</div>}
    </form>
  );
}
