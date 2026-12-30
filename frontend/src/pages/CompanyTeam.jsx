import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import companyApi from "../api/companyClient";
import { useCompanyAuth } from "../context/CompanyAuthContext.jsx";
import HierarchySetup, { DEPARTMENTS } from "../components/company/HierarchySetup.jsx";
import AccessEditor from "../components/company/AccessEditor.jsx";
import SampleFlow from "../components/company/SampleFlow.jsx";
import HierarchyRolesPanel from "../components/company/HierarchyRolesPanel.jsx";
import CompanyFinancePanel from "../components/company/CompanyFinancePanel.jsx";
import CompanyIntegrationsPanel from "../components/company/CompanyIntegrationsPanel.jsx";

const ROLE_LABELS = {
  hr_manager: "HR Manager",
  branch_admin: "Branch Admin / MD",
  training_manager: "Training Manager (Specialty Hiring)",
  technical_admin: "Technical Department",
  finance_admin: "Finance / Billing Department",
  recruiter: "Recruiter",
  viewer: "View only",
  panel_member: "Interview panel member",
  hr_member: "HR executive",
};
// The main admin adds the hierarchy; the HR Manager adds the people who do the hiring.
const HEAD_ROLES = ["hr_manager", "training_manager", "technical_admin", "finance_admin"];
const HR_ROLES = ["panel_member", "hr_member", "recruiter"];
const ROLE_HELP = {
  hr_manager: "Runs the whole hiring: posts jobs, adds panel members, allocates candidates, and approves and releases offers.",
  training_manager: "Specialty-based hiring: sees the candidates for each specialty, allocates them to the right interviewers and follows the results. Not training delivery.",
  technical_admin: "Handles technical integrations, ATS/HRIS webhooks, API keys, and tool plug-ins into Talentera.",
  finance_admin: "Accesses billing, Talentera charges, GST details, invoices, and payment history.",
  hr_member: "Runs the HR round for the candidates you allocate to them, drafts the offer and sends it once you approve. Sees only their own HR candidates - cannot approve offers.",
  panel_member: "Sees only the candidates you allocate to them. Can score, give feedback and recommend - cannot decide, approve or release offers.",
  branch_admin: "Posts jobs and manages applicants for the company or assigned branch.",
  recruiter: "Posts jobs and handles applicants.",
  viewer: "Can look at everything but cannot change anything.",
};

function genPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let out = "";
  const arr = new Uint32Array(10);
  (window.crypto || window.msCrypto).getRandomValues(arr);
  arr.forEach((n) => { out += chars[n % chars.length]; });
  return out + "#7";
}

/** A result shown right where the person clicked: above the button, not at the top of the page. */
function Msg({ msg, at, row = false }) {
  if (!msg.text || msg.at !== at) return null;
  const bad = msg.type === "error";
  return (
    <div role={bad ? "alert" : "status"} style={{ flexBasis: row ? "100%" : undefined, marginBottom: row ? 0 : 12, padding: "11px 14px", borderRadius: 10, fontSize: 14, fontWeight: 700, background: bad ? "#FEF2F2" : "#F0FDF4", border: `1.5px solid ${bad ? "#F87171" : "#4ADE80"}`, color: bad ? "#B91C1C" : "#166534" }}>
      {msg.text}
    </div>
  );
}

export default function CompanyTeam({ embedded = false } = {}) {
  const navigate = useNavigate();
  const { company, logout } = useCompanyAuth();
  const [users, setUsers] = useState([]);
  const [limits, setLimits] = useState({ total: 50 });
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(""); // login whose access is open
  const [accessGroups, setAccessGroups] = useState([]);
  const [lastCreated, setLastCreated] = useState(null);
  const isHr = company?.teamUser?.role === "hr_manager";
  const viewOnly = !isHr && Boolean(company?.headViewOnly); // the HR Manager runs the hiring
  const formRef = useRef(null);
  const canAdd = isHr ? HR_ROLES : company?.headViewOnly ? HEAD_ROLES : Object.keys(ROLE_LABELS);
  const emptyForm = { name: "", email: "", mobile: "", designation: "", branch: "", role: canAdd[0], password: "", responsibility: "", rounds: [], interviewLimit: "", expertise: "", city: "" };
  const [form, setForm] = useState(emptyForm);
  const [teamTab, setTeamTab] = useState("logins"); // "logins" | "hierarchy"

  async function load() {
    try {
      const res = await companyApi.get("/company/team");
      setUsers(res.data.users || []);
      setAccessGroups(res.data.accessGroups || []);
      if (res.data.limits) setLimits(res.data.limits);
    } catch (err) {
      setMsg({ type: "error", at: "top", text: err.response?.data?.message || "Could not load team logins." });
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  const branches = useMemo(() => {
    const map = new Map();
    users.forEach((u) => {
      const key = u.branch;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(u);
    });
    return [...map.entries()];
  }, [users]);

  async function handleCreate(e) {
    e.preventDefault();
    setMsg({ type: "", text: "" });
    setLastCreated(null);
    setSaving(true);
    try {
      const res = await companyApi.post("/company/team", form);
      setLastCreated({ email: form.email, password: form.password, name: form.name });
      setForm({ ...emptyForm, branch: form.branch });
      setMsg({ at: "create", type: "ok", text: res.data.message || "Login created." });
      load();
    } catch (err) {
      setMsg({ at: "create", type: "error", text: err.response?.data?.message || "Could not create the login." });
    } finally {
      setSaving(false);
    }
  }

  async function update(u, patch, okText) {
    setMsg({ type: "", text: "", at: u._id });
    try {
      await companyApi.put(`/company/team/${u._id}`, patch);
      setMsg({ at: u._id, type: "ok", text: okText || "Updated." });
      load();
    } catch (err) {
      setMsg({ at: u._id, type: "error", text: err.response?.data?.message || "Could not update this login." });
    }
  }

  async function resetPassword(u) {
    const pw = window.prompt(`New password for ${u.name} (min 8 characters):`, genPassword());
    if (!pw) return;
    if (pw.length < 8) { setMsg({ at: u._id, type: "error", text: "Password must be at least 8 characters." }); return; }
    await update(u, { password: pw }, `Password changed for ${u.name}. New password: ${pw}`);
  }

  async function remove(u) {
    if (!window.confirm(`Remove ${u.name}'s login? They will lose access immediately.`)) return;
    setMsg({ type: "", text: "", at: u._id });
    try {
      await companyApi.delete(`/company/team/${u._id}`);
      setMsg({ at: "list", type: "ok", text: `${u.name}'s login was removed.` });
      load();
    } catch (err) {
      setMsg({ at: u._id, type: "error", text: err.response?.data?.message || "Could not remove this login." });
    }
  }

  const inputStyle = { width: "100%", padding: "11px 13px", border: "1.5px solid #CBD5E1", borderRadius: 10, fontSize: 14, color: "var(--navy)", outline: "none", boxSizing: "border-box", background: "#fff" };
  const labelStyle = { display: "block", fontSize: 11, fontWeight: 800, color: "#475569", marginBottom: 5, letterSpacing: "0.04em" };
  const navLink = { color: "rgba(255,255,255,0.85)", fontSize: 13, fontWeight: 700, textDecoration: "none" };

  return (
    <div className={embedded ? undefined : "tl-dash-bg"} style={{ minHeight: embedded ? 0 : "100vh", background: embedded ? "transparent" : undefined, color: "var(--navy)" }}>
      {!embedded && (
      <header style={{ background: "var(--navy)", padding: "16px 48px", display: "flex", justifyContent: "space-between", alignItems: "center", position: "sticky", top: 0, zIndex: 100, flexWrap: "wrap", gap: 12 }}>
        <div style={{ cursor: "pointer" }} onClick={() => navigate("/companies/jobs")}>
          <img src="/logo-white.png" alt="Talentera" style={{ height: 36, width: "auto" }} />
          <div style={{ fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: 9, letterSpacing: "0.14em", color: "var(--gold)", marginTop: 4 }}>TEAM LOGINS</div>
        </div>
        <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
          <Link to="/companies/directory" style={navLink}>Hire Verified Talent</Link>
          <Link to="/companies/jobs" style={navLink}>Job Posts</Link>
          <Link to="/companies/applicants" style={navLink}>Applicants</Link>
          <Link to="/companies/hiring" style={navLink}>Hiring Flow</Link>
          <Link to="/companies/team" style={{ ...navLink, color: "var(--gold)", padding: "6px 12px", background: "rgba(229,168,46,0.12)", borderRadius: 6 }}>Team Logins</Link>
          <Link to="/companies/review" style={navLink}>Company Profile</Link>
          {company && (
            <button type="button" onClick={() => { logout(); navigate("/companies"); }} style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.15)", color: "#fff", padding: "8px 14px", borderRadius: 8, fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>
              Logout
            </button>
          )}
        </div>
      </header>
      )}

      <main style={embedded ? { padding: "0 0 40px" } : { maxWidth: 980, margin: "0 auto", padding: "32px 24px 80px" }}>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 800, marginBottom: 4 }}>{isHr ? "Hiring team" : "Team and hierarchy"}</h1>
        <p style={{ color: "#64748B", fontSize: 14, marginBottom: 18, maxWidth: 740 }}>
          {isHr
            ? "Add the people who interview and hire with you. They get their login details by email."
            : company?.headViewOnly
              ? "Add your HR Manager, Training Manager, Technical and Finance logins. The HR Manager then posts jobs, adds interviewers and runs the hiring."
              : "Create a login for each person and choose what they can do. Add an HR Manager if you want someone else to run the hiring; you can then only view it."}
        </p>

        {!isHr && <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
          {[
            ["logins", viewOnly ? "Hierarchy & logins" : "Team logins"],
            ["hierarchy", "Access & custom roles"],
            ["integrations", "Integrations"],
            ["finance", "Finance & billing"],
            ["sample", "See a sample"],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTeamTab(k)}
              style={{
                padding: "9px 18px",
                borderRadius: 999,
                border: teamTab === k ? "1.5px solid #0F1B3D" : "1.5px solid #CBD5E1",
                background: teamTab === k ? "var(--t-ink, #0F1B3D)" : "#fff",
                color: teamTab === k ? "#fff" : "#334155",
                fontWeight: 800,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              {label}
            </button>
          ))}
        </div>}

        {teamTab === "sample" ? (
          <SampleFlow />
        ) : teamTab === "hierarchy" ? (
          <HierarchyRolesPanel />
        ) : teamTab === "integrations" ? (
          <CompanyIntegrationsPanel />
        ) : teamTab === "finance" ? (
          <CompanyFinancePanel />
        ) : (
        <>

        <Msg msg={msg} at="top" />


        {viewOnly && !loading && (
          <HierarchySetup
            admin={company?.contactName} company={company?.companyName} branch={company?.branchName} users={users} total={limits.total} picked={form.role}
            onAdd={(role) => { setForm((f) => ({ ...f, role })); formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); formRef.current?.querySelector("input")?.focus({ preventScroll: true }); }}
          />
        )}

        <form ref={formRef} onSubmit={handleCreate} style={{ background: "#fff", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 14, padding: 22, marginBottom: 28, boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
          <h2 style={{ fontSize: 16, fontWeight: 800, margin: "0 0 14px" }}>{viewOnly ? `Add ${(DEPARTMENTS.find(([k]) => k === form.role) || [])[1] || "a login"}` : "Add a login"}</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
            <div>
              <label style={labelStyle}>FULL NAME *</label>
              <input style={inputStyle} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Priya Sharma" />
            </div>
            <div>
              <label style={labelStyle}>WORK EMAIL (LOGIN ID) *</label>
              <input style={inputStyle} type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="priya@company.com" />
            </div>
            <div>
              <label style={labelStyle}>ACCESS LEVEL *</label>
              <select style={inputStyle} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {canAdd.map((k) => <option key={k} value={k}>{ROLE_LABELS[k]}</option>)}
              </select>
              <div style={{ fontSize: 11, color: "#64748B", marginTop: 4 }}>{ROLE_HELP[form.role]}</div>
            </div>
            {form.role === "panel_member" && (
              <>
                <div>
                  <label style={labelStyle}>RESPONSIBILITY</label>
                  <input style={inputStyle} value={form.responsibility} onChange={(e) => setForm({ ...form, responsibility: e.target.value })} placeholder="e.g. Technical - coding & audit" />
                </div>
                <div>
                  <label style={labelStyle}>INTERVIEW ROUNDS</label>
                  <div style={{ display: "flex", gap: 14, padding: "10px 0", fontSize: 13 }}>
                    {[["technical", "Technical"], ["hr", "HR"]].map(([k, l]) => (
                      <label key={k}><input type="checkbox" checked={form.rounds.includes(k)} onChange={(e) => setForm({ ...form, rounds: e.target.checked ? [...form.rounds, k] : form.rounds.filter((x) => x !== k) })} /> {l}</label>
                    ))}
                  </div>
                </div>
                <div>
                  <label style={labelStyle}>EXPERTISE</label>
                  <input style={inputStyle} value={form.expertise} onChange={(e) => setForm({ ...form, expertise: e.target.value })} placeholder="e.g. Inpatient coding, audit" />
                </div>
                <div>
                  <label style={labelStyle}>MAX CANDIDATES TO INTERVIEW</label>
                  <input style={inputStyle} type="number" min="0" value={form.interviewLimit} onChange={(e) => setForm({ ...form, interviewLimit: e.target.value })} placeholder="e.g. 20 (blank = no limit)" />
                </div>
              </>
            )}
            {form.role === "hr_member" && (
              <>
                <div>
                  <label style={labelStyle}>CITY</label>
                  <input style={inputStyle} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="e.g. Coimbatore (candidates in this city go to this HR first)" />
                </div>
                <div>
                  <label style={labelStyle}>SPECIALTY KEYWORDS</label>
                  <input style={inputStyle} value={form.expertise} onChange={(e) => setForm({ ...form, expertise: e.target.value })} placeholder="e.g. billing, coding (comma separated)" />
                </div>
                <div>
                  <label style={labelStyle}>MAX CANDIDATES AT ONCE</label>
                  <input style={inputStyle} type="number" min="0" value={form.interviewLimit} onChange={(e) => setForm({ ...form, interviewLimit: e.target.value })} placeholder="e.g. 20 (blank = no limit)" />
                </div>
              </>
            )}
            <div>
              <label style={labelStyle}>DESIGNATION</label>
              <input style={inputStyle} value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} placeholder="e.g. HR Manager" />
            </div>
            <div>
              <label style={labelStyle}>MOBILE</label>
              <input style={inputStyle} value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder="10-digit mobile" />
            </div>
            <div>
              <label style={labelStyle}>PASSWORD (MIN 8) *</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input style={inputStyle} required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Set a password" autoComplete="new-password" />
                <button type="button" onClick={() => setForm({ ...form, password: genPassword() })} style={{ whiteSpace: "nowrap", padding: "0 12px", borderRadius: 10, border: "1.5px solid #CBD5E1", background: "var(--t-tint, #F8FAFC)", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
                  Generate
                </button>
              </div>
            </div>
          </div>
          <div style={{ marginTop: 18 }} />
          <Msg msg={msg} at="create" />
        {lastCreated && (
          <div style={{ marginBottom: 16, padding: "12px 14px", borderRadius: 10, background: "#FFFBEB", border: "1px solid #FDE68A", fontSize: 13 }}>
            <strong>Share with {lastCreated.name}:</strong> login <code>{lastCreated.email}</code> · password <code>{lastCreated.password}</code>
            <span style={{ color: "#92400E" }}> (shown only now - the password is not stored in readable form)</span>
          </div>
        )}
          <button type="submit" disabled={saving} style={{ background: "var(--navy)", color: "var(--gold)", border: "none", padding: "12px 22px", borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: saving ? "wait" : "pointer", opacity: saving ? 0.7 : 1 }}>
            {saving ? "Creating…" : "Create login →"}
          </button>
        </form>

        <h2 style={{ fontSize: 18, fontWeight: 800, margin: "0 0 12px" }}>{isHr ? "Hiring team" : "Team logins"} ({users.length} of {limits.total})</h2>
        <Msg msg={msg} at="list" />
        {loading ? (
          <div style={{ color: "#64748B" }}>Loading…</div>
        ) : branches.length === 0 ? (
          <div style={{ background: "#fff", border: "1px dashed #CBD5E1", borderRadius: 12, padding: 24, textAlign: "center", color: "#64748B", fontSize: 14 }}>
            {isHr ? "No interviewers yet. Add your first panel member above." : company?.headViewOnly ? "No logins yet. Start with your HR Manager above." : "No team logins yet. Add the first one above."}
          </div>
        ) : (
          branches.map(([branch, list]) => (
            <div key={branch} style={{ background: "#fff", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 14, marginBottom: 16, overflow: "hidden" }}>
              <div style={{ padding: "12px 18px", background: "var(--t-tint, #F8FAFC)", borderBottom: "1px solid var(--t-line, #E2E8F0)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 14 }}>{branch}</strong>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#64748B" }}>{list.length} login{list.length === 1 ? "" : "s"}</span>
              </div>
              {list.map((u) => (
                <div key={u._id} style={{ padding: "14px 18px", borderTop: "1px solid #F1F5F9", display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", opacity: u.active ? 1 : 0.55 }}>
                  <Msg msg={msg} at={u._id} row />
                  <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{u.name}{!u.active && <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 800, color: "#B91C1C", background: "#FEE2E2", padding: "2px 6px", borderRadius: 4 }}>DISABLED</span>}{u.accessInfo?.custom && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 800, color: "var(--t-acct, #1D4ED8)", background: "var(--t-tint, #EFF6FF)", border: "1px solid var(--t-line2, #BFDBFE)", padding: "2px 8px", borderRadius: 99 }}>Own access</span>}</div>
                    <div style={{ fontSize: 12, color: "#64748B" }}>{u.email}{u.designation ? ` · ${u.designation}` : ""}</div>
                    {u.role === "hr_member" && <div style={{ fontSize: 11.5, color: "#92400E", marginTop: 4 }}>HR executive · {u.city || "any city"}{u.expertise ? ` · ${u.expertise}` : ""}{u.interviewLimit ? ` · max ${u.interviewLimit} at once` : ""}</div>}
                    {u.role === "panel_member" && !viewOnly && (
                      <div style={{ marginTop: 6, padding: "8px 10px", background: "var(--t-tint, #EFF6FF)", border: "1px solid var(--t-line2, var(--t-line2, #BFDBFE))", borderRadius: 8, fontSize: 12 }}>
                        <div style={{ color: "var(--t-acct, #1D4ED8)", fontWeight: 700, marginBottom: 6 }}>Panel member settings</div>
                        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
                          {[["technical", "Technical"], ["hr", "HR"]].map(([k, l]) => (
                            <label key={k} style={{ display: "inline-flex", gap: 5, alignItems: "center", cursor: "pointer" }}>
                              <input type="checkbox" checked={(u.rounds || []).includes(k)} onChange={(e) => update(u, { rounds: e.target.checked ? [...(u.rounds || []), k] : (u.rounds || []).filter((x) => x !== k) }, `${u.name}: interview rounds updated.`)} /> {l} round
                            </label>
                          ))}
                          <label style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>Max interviews
                            <input type="number" min="0" defaultValue={u.interviewLimit || ""} placeholder="no limit" style={{ ...inputStyle, width: 90, padding: "4px 8px", fontSize: 12 }}
                              onBlur={(e) => { if (String(e.target.value || "") !== String(u.interviewLimit || "")) update(u, { interviewLimit: e.target.value }, `${u.name}: interview limit updated.`); }} />
                          </label>
                        </div>
                        <div style={{ color: "#64748B", marginTop: 4 }}>{(u.rounds || []).length ? "Appears for: " + u.rounds.join(" + ") + " round" : "No round ticked: appears for every round"}{u.responsibility ? ` · ${u.responsibility}` : ""}</div>
                        <div style={{ color: "#64748B", marginTop: 2 }}>ID {u.memberCode || "—"}{u.expertise ? ` · Expertise: ${u.expertise}` : ""}</div>
                      </div>
                    )}
                    <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>{u.lastLoginAt ? `Last login ${new Date(u.lastLoginAt).toLocaleString()}` : "Never logged in"}</div>
                  </div>
                  {viewOnly && HR_ROLES.includes(u.role) ? <span style={{ fontSize: 13, color: "#475569" }}>{ROLE_LABELS[u.role]} · managed by HR</span> : <select value={u.role} onChange={(e) => update(u, { role: e.target.value }, `${u.name} is now ${ROLE_LABELS[e.target.value]}.`)} style={{ ...inputStyle, width: 150, padding: "8px 10px", fontSize: 13 }}>
                    {[...new Set([u.role, ...canAdd])].map((k) => <option key={k} value={k}>{ROLE_LABELS[k] || k}</option>)}
                  </select>}
                  {u.accessInfo && <button type="button" aria-expanded={editing === u._id} onClick={() => { setMsg({ type: "", text: "" }); setEditing(editing === u._id ? "" : u._id); }} style={{ padding: "8px 12px", borderRadius: 8, border: "1.5px solid var(--t-ink, #0A1F3D)", background: "var(--t-ink, #0A1F3D)", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                    Edit access
                  </button>}
                  <button type="button" onClick={() => update(u, { active: !u.active }, u.active ? `${u.name} can no longer log in.` : `${u.name} can log in again.`)} style={{ padding: "8px 12px", borderRadius: 8, border: "1.5px solid #CBD5E1", background: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                    {u.active ? "Disable" : "Enable"}
                  </button>
                  {!(viewOnly && HR_ROLES.includes(u.role)) && <><button type="button" onClick={() => resetPassword(u)} style={{ padding: "8px 12px", borderRadius: 8, border: "1.5px solid #CBD5E1", background: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                    Reset password
                  </button>
                  <button type="button" onClick={() => remove(u)} style={{ padding: "8px 12px", borderRadius: 8, border: "1.5px solid #FCA5A5", background: "#fff", color: "#DC2626", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                    Remove
                  </button></>}
                  {editing === u._id && u.accessInfo && <AccessEditor user={u} groups={accessGroups} onClose={() => setEditing("")} onSaved={async (text) => { await load(); setEditing(""); setMsg({ type: "ok", text, at: u._id }); }} />}
                </div>
              ))}
            </div>
          ))
        )}
        </>
        )}
      </main>
    </div>
  );
}
