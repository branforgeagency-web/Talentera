import React, { useState } from "react";
import companyApi from "../../api/companyClient";

export const DEPARTMENTS = [
  ["hr_manager", "HR Manager", "Runs the hiring: posts jobs, adds interviewers, allocates candidates, approves offers.", "Start here"],
  ["training_manager", "Training Manager", "Specialty-based hiring: matches candidates to specialties and follows every interview result.", ""],
  ["technical_admin", "Technical Department", "Connects your tools, such as Slack or your ATS.", ""],
  ["finance_admin", "Finance / Billing", "Sees charges, invoices, payments and GST.", ""],
];
const HIRING = [["panel_member", "Panel members"], ["hr_member", "HR executives"], ["recruiter", "Recruiters"]];
const btn = { borderRadius: 9, padding: "9px 14px", fontWeight: 800, fontSize: 13, cursor: "pointer", fontFamily: "inherit" };

/** The company's hierarchy: the main admin on top, one card per department, and the people HR added. */
export default function HierarchySetup({ admin, company, branch, users, total, onAdd, picked }) {
  const [ask, setAsk] = useState(false);
  const [want, setWant] = useState("");
  const [msg, setMsg] = useState(null);
  const inRole = (r) => users.filter((u) => u.role === r);
  const hiring = HIRING.map(([r, l]) => [l, inRole(r).length]);
  const request = async (e) => {
    e.preventDefault(); setMsg(null);
    try { const r = await companyApi.post("/company/team/more-logins", { total: Number(want) }); setMsg({ ok: true, text: r.data.message }); setAsk(false); setWant(""); }
    catch (err) { setMsg({ ok: false, text: err.response?.data?.message || "Could not send your request." }); }
  };
  return (
    <section aria-label="Company hierarchy" style={{ marginBottom: 24 }}>
      <div style={{ background: "var(--t-ink, #0F1B3D)", color: "#fff", borderRadius: 14, padding: "16px 20px", display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 800 }}>{admin || "Main admin"}</div>
          <div style={{ fontSize: 13, color: "#CBD5E1" }}>Main admin · {[company, branch].filter(Boolean).join(", ")}</div>
        </div>
        <div style={{ fontSize: 13, textAlign: "right" }}>
          <strong>{users.length} of {total}</strong> logins used
          <button type="button" onClick={() => { setAsk((v) => !v); setMsg(null); }} style={{ ...btn, display: "block", marginTop: 6, marginLeft: "auto", padding: "6px 12px", background: "transparent", color: "var(--t-hi, #F5C95B)", border: "1px solid rgba(245,201,91,.6)" }}>Need more logins?</button>
        </div>
      </div>
      {ask && (
        <form onSubmit={request} style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", background: "#fff", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 12, padding: 16, marginTop: 10 }}>
          <label style={{ fontSize: 13, fontWeight: 700, color: "#334155" }}>How many logins do you need in total?
            <input type="number" min={total + 1} max="1000" required value={want} onChange={(e) => setWant(e.target.value)} style={{ display: "block", marginTop: 6, width: 160, padding: "10px 12px", border: "1.5px solid #CBD5E1", borderRadius: 9, fontSize: 14 }} />
          </label>
          <button type="submit" style={{ ...btn, background: "var(--t-ink, #0F1B3D)", color: "#fff", border: "none", padding: "11px 18px" }}>Ask Talentera</button>
        </form>
      )}
      {msg && <div role={msg.ok ? "status" : "alert"} style={{ marginTop: 10, fontSize: 13.5, fontWeight: 700, color: msg.ok ? "#166534" : "#B91C1C" }}>{msg.text}</div>}
      <div aria-hidden="true" style={{ width: 2, height: 16, background: "#CBD5E1", margin: "0 auto" }} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 14 }}>
        {DEPARTMENTS.map(([role, name, help, tag]) => {
          const people = inRole(role);
          return (
            <div key={role} style={{ background: "#fff", border: `1.5px solid ${picked === role ? "var(--t-acc, #E5A82E)" : "var(--t-line, #E2E8F0)"}`, borderRadius: 14, padding: 16, display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                <strong style={{ fontSize: 15 }}>{name}</strong>
                {tag && !people.length && <span style={{ fontSize: 11.5, fontWeight: 800, color: "#92400E", background: "#FEF3C7", borderRadius: 99, padding: "3px 9px", whiteSpace: "nowrap" }}>{tag}</span>}
              </div>
              <p style={{ fontSize: 13, color: "#64748B", margin: "6px 0 12px", lineHeight: 1.45 }}>{help}</p>
              {people.map((u) => (
                <div key={u._id} style={{ borderTop: "1px solid #F1F5F9", padding: "8px 0", fontSize: 13 }}>
                  <strong>{u.name}</strong>{u.active === false && <span style={{ color: "#B91C1C", fontWeight: 700 }}> · switched off</span>}
                  <div style={{ color: "#64748B", overflowWrap: "anywhere" }}>{u.email}</div>
                  {!u.lastLoginAt && <div style={{ color: "#92400E" }}>Has not logged in yet</div>}
                </div>
              ))}
              {role === "hr_manager" && people.length > 0 && (
                <div style={{ borderTop: "1px solid #F1F5F9", padding: "8px 0", fontSize: 13, color: "#475569" }}>
                  Hiring team added by HR
                  {hiring.map(([l, n]) => <div key={l} style={{ display: "flex", justifyContent: "space-between" }}><span>{l}</span><strong>{n}</strong></div>)}
                </div>
              )}
              <button type="button" onClick={() => onAdd(role)} style={{ ...btn, marginTop: "auto", background: people.length ? "#fff" : "var(--t-acc, #E5A82E)", color: "var(--t-ink, #0F1B3D)", border: people.length ? "1.5px solid #CBD5E1" : "1.5px solid #E5A82E" }}>{people.length ? "Add another" : `Add ${name}`}</button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
