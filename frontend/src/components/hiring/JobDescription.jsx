import React, { useState } from "react";
import { Modal } from "./hiringUi.jsx";
import { RoleDetailsBox } from "../CompanyRoleDetails.jsx";

/** The position a candidate applied for, with the full job description one click away. */
export default function JobDescription({ title, role }) {
  const [open, setOpen] = useState(false);
  const name = role?.title || title;
  if (!name) return null;
  const short = [role?.experience, role?.location].filter(Boolean).join(" · ");
  return (
    <div style={{ marginTop: 5, fontSize: 12.5, color: "var(--t-ink, #0F172A)" }}>
      <div><span style={{ color: "#64748B" }}>Applied for: </span><b>{name}</b></div>
      {short && <div className="pd-muted">{short}</div>}
      {role
        ? <button type="button" onClick={() => setOpen(true)} style={{ background: "none", border: "none", padding: 0, marginTop: 2, color: "var(--t-acct, #1D4ED8)", fontWeight: 700, fontSize: 12.5, cursor: "pointer" }}>View job description</button>
        : <div className="pd-muted">The job description is not available.</div>}
      {open && <Modal title={`Job description - ${name}`} onClose={() => setOpen(false)}><RoleDetailsBox d={role} /></Modal>}
    </div>
  );
}
