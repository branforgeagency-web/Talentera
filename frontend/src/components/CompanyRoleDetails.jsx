import React, { useState } from "react";
import { Pill } from "./hiring/hiringUi.jsx";

const box = { border: "1px solid #E2E8F0", background: "#F8FAFC", borderRadius: 12, padding: 14 };
const heading = { fontSize: 11.5, fontWeight: 800, color: "#1E3A8A", letterSpacing: "0.04em", marginBottom: 8 };

function Facts({ rows }) {
  const list = rows.filter(([, v]) => v);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "10px 16px" }}>
      {list.map(([k, v]) => <div key={k} style={{ minWidth: 0 }}><div style={{ fontSize: 11, color: "#64748B", fontWeight: 700 }}>{k}</div><div style={{ fontSize: 13, color: "#0F172A", fontWeight: 600, overflowWrap: "anywhere" }}>{v}</div></div>)}
    </div>
  );
}

function LongText({ label, text }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  const long = text.length > 260;
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700 }}>{label}</div>
      <div style={{ fontSize: 13, color: "#334155", lineHeight: 1.55, whiteSpace: "pre-line" }}>{long && !open ? `${text.slice(0, 260).trimEnd()}…` : text}</div>
      {long && <button type="button" onClick={() => setOpen((v) => !v)} style={{ background: "none", border: "none", padding: 0, marginTop: 2, color: "#1D4ED8", fontWeight: 700, fontSize: 12.5, cursor: "pointer" }}>{open ? "Show less" : "Read more"}</button>}
    </div>
  );
}

export function CompanyDetailsBox({ d }) {
  if (!d) return null;
  const site = d.website && (/^https?:\/\//i.test(d.website) ? d.website : `https://${d.website}`);
  return (
    <section style={{ ...box, marginTop: 14 }} aria-label="Company details">
      <div style={{ ...heading, display: "flex", gap: 8, alignItems: "center" }}>COMPANY DETAILS{d.verified && <Pill bg="#DCFCE7" color="#166534">Verified by Talentera</Pill>}</div>
      <Facts rows={[
        ["Registered name", d.legalName && d.legalName !== d.name ? d.legalName : ""],
        ["Focus area", d.focusArea], ["Specializations", d.specializations.join(", ")], ["Company size", d.size], ["Established", d.yearEstablished],
        ["Head office", d.headquarters], ["Work model", d.workMode], ["Shifts", d.shifts],
        ["Website", site && <a href={site} target="_blank" rel="noreferrer" style={{ color: "#1D4ED8" }}>{d.website}</a>],
        [d.addresses.length > 1 ? "Office addresses" : "Office address", d.addresses.length > 0 && d.addresses.map((a, i) => <div key={i}>{a.branch ? `${a.branch}: ` : ""}{a.address}</div>)],
        ["Benefits", d.benefits.join(", ")],
      ]} />
      <LongText label="About the company" text={d.about} />
    </section>
  );
}

export function RoleDetailsBox({ d }) {
  if (!d) return null;
  return (
    <section style={{ ...box, marginBottom: 14 }} aria-label="Role details">
      <div style={heading}>ROLE DETAILS</div>
      <Facts rows={[
        ["Role", d.title], ["Job ID", d.jobId], ["Department", d.department], ["Specialty", d.specialty], ["Location", d.location], ["Work mode", d.workMode], ["Job type", d.jobType],
        ["Experience", d.experience], ["Salary", d.salary], ["Openings", d.openings], ["Certifications", d.certs.join(", ")],
        ...d.details.map((x) => [x.label, x.value]),
      ]} />
      <LongText label="Must have" text={d.mustHaves} />
      <LongText label="Job description" text={d.description} />
    </section>
  );
}
