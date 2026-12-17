import React, { useState } from "react";
import api from "../api/client";
import Icon from "./Icon.jsx";
import WorkLocationField from "./WorkLocationField.jsx";

const TYPES = ["Full Time · Permanent", "Trainee (6-month contract)", "Contract", "Internship"];
const LOCKED_NOTE = "Confirmed by the company on Talentera: company, role, dates, CTC and type can't be changed.";
const FIELD = { width: "100%", padding: "9px 12px", border: "1.5px solid var(--border, #E2E8F0)", borderRadius: 9, fontSize: 13, background: "var(--white, #fff)" };
const LABEL = { display: "block", fontSize: 11, fontWeight: 800, color: "var(--navy, #0A1F3D)", marginBottom: 5, letterSpacing: ".4px" };
const BTN = { padding: "7px 16px", borderRadius: 8, border: "none", fontWeight: 800, fontSize: 12.5, cursor: "pointer" };
const dateOnly = (v) => (v ? String(v).slice(0, 10) : "");
const toForm = (job) => ({
  companyName: job.companyName || "", role: job.role || "", specialty: job.specialty || "", location: job.location || "",
  joiningDate: dateOnly(job.joiningDate), endDate: dateOnly(job.endDate), ctc: job.ctc || "", employmentType: job.employmentType || TYPES[0],
  uan: job.uan || "", manager: job.manager || "", project: job.project || "",
});

/**
 * Edit / delete one job in the Employment History.
 * A job the employer confirmed on Talentera (job.verified) can be edited only in its descriptive fields and cannot
 * be deleted - the server enforces the same rules.
 * onChanged(message) is called after a successful save or delete so the page can reload the profile.
 */
export default function EmploymentManage({ job, onChanged }) {
  const [mode, setMode] = useState(null); // null | "edit" | "delete"
  const [f, setF] = useState(() => toForm(job));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const locked = Boolean(job.verified);
  const today = new Date().toISOString().split("T")[0];
  const typeOptions = TYPES.includes(f.employmentType) ? TYPES : [f.employmentType, ...TYPES];

  const open = (m) => { setErr(""); setF(toForm(job)); setMode(m); };
  const close = () => { setMode(null); setErr(""); };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async () => {
    setErr("");
    if (!f.companyName.trim() || !f.role.trim() || !f.joiningDate) return setErr("Company, role and joining date are required.");
    if (f.endDate && f.endDate < f.joiningDate) return setErr("Last working date cannot be before the joining date.");
    setBusy(true);
    try {
      const res = await api.put(`/candidate/employment/${job.id}`, f);
      setMode(null);
      onChanged && onChanged(res.data?.message || "Employment record updated.");
    } catch (e) {
      setErr(e?.response?.data?.message || "Could not update this record. Please try again.");
    }
    setBusy(false);
  };

  const remove = async () => {
    setErr("");
    setBusy(true);
    try {
      const res = await api.delete(`/candidate/employment/${job.id}`);
      setMode(null);
      onChanged && onChanged(res.data?.message || "Employment record deleted.");
    } catch (e) {
      setErr(e?.response?.data?.message || "Could not delete this record. Please try again.");
    }
    setBusy(false);
  };

  const field = (label, key, props = {}, lockedField = false) => (
    <div>
      <label style={LABEL}>{label}</label>
      <input value={f[key]} onChange={set(key)} disabled={lockedField && locked} style={{ ...FIELD, ...(lockedField && locked ? { background: "#F1F5F9", color: "#64748B" } : null) }} {...props} />
    </div>
  );

  const link = { display: "inline-flex", alignItems: "center", gap: 4, border: "none", background: "none", fontWeight: 800, fontSize: 12.5, cursor: "pointer", padding: 0 };

  return (
    <div style={{ marginTop: 8, fontSize: 12.5 }}>
      {mode === null && (
        <div style={{ display: "flex", gap: 16 }}>
          <button type="button" onClick={() => open("edit")} style={{ ...link, color: "#1D4ED8" }}><Icon n="edit" /> Edit</button>
          {!locked && <button type="button" onClick={() => open("delete")} style={{ ...link, color: "#B91C1C" }}><Icon n="trash" /> Delete</button>}
        </div>
      )}

      {mode === "edit" && (
        <div style={{ marginTop: 6, padding: 14, border: "1px solid #E2E8F0", borderRadius: 10, background: "#F8FAFC" }}>
          <div style={{ fontWeight: 800, marginBottom: 4 }}>Edit employment</div>
          {locked && <div style={{ fontSize: 11.5, color: "#92400E", marginBottom: 8 }}>{LOCKED_NOTE}</div>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
            {field("COMPANY NAME *", "companyName", { maxLength: 120 }, true)}
            {field("ROLE *", "role", { maxLength: 120 }, true)}
            {field("DEPARTMENT / SPECIALTY", "specialty", { maxLength: 120 })}
            <div>
              <label style={LABEL}>WORK LOCATION</label>
              <WorkLocationField value={f.location} onChange={(loc) => setF((p) => ({ ...p, location: loc }))} />
            </div>
            {field("JOINING DATE *", "joiningDate", { type: "date", max: today }, true)}
            {field("LAST WORKING DATE (leave empty if you still work here)", "endDate", { type: "date", min: f.joiningDate || undefined, max: today }, true)}
            {field("BASE CTC (LPA)", "ctc", { maxLength: 20 }, true)}
            <div>
              <label style={LABEL}>EMPLOYMENT TYPE</label>
              <select value={f.employmentType} onChange={set("employmentType")} disabled={locked} style={{ ...FIELD, ...(locked ? { background: "#F1F5F9", color: "#64748B" } : null) }}>
                {typeOptions.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            {field("UAN", "uan", { maxLength: 30 })}
            {field("MANAGER", "manager", { maxLength: 120 })}
            {field("PROJECT", "project", { maxLength: 120 })}
          </div>
          {err && <div role="alert" style={{ color: "#B91C1C", fontWeight: 700, marginTop: 10 }}>{err}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button type="button" disabled={busy} onClick={save} style={{ ...BTN, background: "#0A1F3D", color: "#fff" }}>{busy ? "Saving…" : "Save changes"}</button>
            <button type="button" disabled={busy} onClick={close} style={{ ...BTN, background: "#E2E8F0", color: "#0F172A" }}>Cancel</button>
          </div>
        </div>
      )}

      {mode === "delete" && (
        <div role="alertdialog" style={{ marginTop: 6, padding: 14, border: "1px solid #FECACA", borderRadius: 10, background: "#FEF2F2" }}>
          <div style={{ fontWeight: 800, color: "#991B1B" }}>Delete {job.companyName || "this job"}{job.role ? ` · ${job.role}` : ""}?</div>
          <div style={{ color: "#7F1D1D", marginTop: 4 }}>It will be removed from your Employment History and your Work Experience timeline, together with any review you wrote for it. This cannot be undone.</div>
          {err && <div role="alert" style={{ color: "#B91C1C", fontWeight: 700, marginTop: 8 }}>{err}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button type="button" disabled={busy} onClick={remove} style={{ ...BTN, background: "#B91C1C", color: "#fff" }}>{busy ? "Deleting…" : "Yes, delete"}</button>
            <button type="button" disabled={busy} onClick={close} style={{ ...BTN, background: "#E2E8F0", color: "#0F172A" }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
