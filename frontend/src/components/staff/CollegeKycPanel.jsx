import React, { useEffect, useMemo, useState } from "react";
import Icon from "../Icon.jsx";

/**
 * College KYC for the staff portal: the colleges registered with Talentera, and for each one
 * College Details, College KYC Verification, Batches, Departments / Courses and Placements.
 *
 * colleges / loading / onVerify come from StaffHub (same list and verify action the Colleges directory uses),
 * so a verification done here shows everywhere. The per-college figures are fetched from
 * GET /api/staff/colleges/:id/overview when a college is opened.
 */

const STATUS = {
  PENDING: { label: "Pending", bg: "#FEF3C7", fg: "#92400E" },
  UNDER_REVIEW: { label: "Under review", bg: "#DBEAFE", fg: "#1E40AF" },
  VERIFIED: { label: "Verified", bg: "#DCFCE7", fg: "#166534" },
  REJECTED: { label: "Rejected", bg: "#FEE2E2", fg: "#991B1B" },
};
const TABS = [
  { id: "details", label: "College Details", icon: "building" },
  { id: "kyc", label: "College KYC Verification", icon: "shield" },
  { id: "batches", label: "Batches", icon: "users" },
  { id: "departments", label: "Departments / Courses", icon: "book" },
  { id: "placements", label: "Placements", icon: "briefcase" },
];

const card = { background: "#fff", borderRadius: 18, border: "1px solid var(--border-light, #E2E8F0)", overflow: "hidden" };
const th = { textAlign: "left", fontSize: 11, fontWeight: 800, color: "#64748B", textTransform: "uppercase", padding: "10px 14px", borderBottom: "1px solid #EEF0F3", whiteSpace: "nowrap" };
const td = { fontSize: 13, color: "#0F172A", padding: "10px 14px", borderBottom: "1px solid #F1F5F9", verticalAlign: "top" };
const fmtDate = (d) => { if (!d) return "-"; const x = new Date(d); return Number.isNaN(x.getTime()) ? "-" : x.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); };
const dash = (v) => (v === undefined || v === null || String(v).trim() === "" ? "-" : String(v));

function Pill({ status }) {
  const s = STATUS[status] || STATUS.PENDING;
  return <span style={{ background: s.bg, color: s.fg, fontSize: 11, fontWeight: 800, padding: "3px 10px", borderRadius: 999, whiteSpace: "nowrap" }}>{s.label}</span>;
}

function Row({ label, value, href }) {
  return (
    <div style={{ display: "flex", gap: 12, padding: "9px 0", borderBottom: "1px solid #F1F5F9" }}>
      <div style={{ width: 180, flex: "none", fontSize: 12, fontWeight: 700, color: "#64748B" }}>{label}</div>
      <div style={{ fontSize: 13, color: "#0F172A", wordBreak: "break-word" }}>
        {href && value ? <a href={href} target="_blank" rel="noreferrer" style={{ color: "#2563EB" }}>{value}</a> : dash(value)}
      </div>
    </div>
  );
}

function Empty({ children }) {
  return <div style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 13 }}>{children}</div>;
}

function Stat({ label, value }) {
  return (
    <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 12, padding: "10px 14px", minWidth: 110 }}>
      <div style={{ fontSize: 20, fontWeight: 800, color: "var(--navy, #0A1F3D)" }}>{value}</div>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>{label}</div>
    </div>
  );
}

function CollegeDetail({ college, getAuthHeader, onVerify, onClose }) {
  const [tab, setTab] = useState("details");
  const [overview, setOverview] = useState(null);
  const [state, setState] = useState("loading"); // loading | ok | error
  const id = college._id;

  useEffect(() => {
    let alive = true;
    setState("loading");
    fetch(`/api/staff/colleges/${id}/overview`, { headers: { ...getAuthHeader() } })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (!alive) return; if (ok && d && d.success) { setOverview(d); setState("ok"); } else setState("error"); })
      .catch(() => { if (alive) setState("error"); });
    return () => { alive = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps -- getAuthHeader is a fresh function each render; the college id is the real trigger

  const counts = overview?.counts;
  const waiting = state === "loading" ? <Empty>Loading...</Empty> : state === "error" ? <Empty>Could not load the figures for this college. Close and try again.</Empty> : null;

  return (
    <div role="dialog" aria-modal="true" onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 18, width: "min(980px, 100%)", maxHeight: "92vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ padding: "16px 20px", borderBottom: "1px solid #EEF0F3", display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 800, color: "var(--navy, #0A1F3D)", overflow: "hidden", textOverflow: "ellipsis" }}>{college.name}</div>
            <div style={{ fontSize: 12, color: "#64748B" }}>{[college.code, college.city, college.state].filter(Boolean).join(" · ")}</div>
          </div>
          <Pill status={college.verificationStatus} />
          <button type="button" onClick={onClose} aria-label="Close" style={{ border: "1px solid #E2E8F0", background: "#fff", borderRadius: 10, padding: 8, cursor: "pointer", color: "#475569" }}><Icon n="x" size={16} /></button>
        </div>

        <div style={{ display: "flex", gap: 6, padding: "10px 16px", borderBottom: "1px solid #EEF0F3", overflowX: "auto" }}>
          {TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} style={{
              display: "flex", alignItems: "center", gap: 7, padding: "8px 14px", borderRadius: 10, whiteSpace: "nowrap", cursor: "pointer", fontSize: 12.5, fontWeight: 800,
              border: tab === t.id ? "1px solid var(--navy, #0A1F3D)" : "1px solid #E2E8F0", background: tab === t.id ? "var(--navy, #0A1F3D)" : "#fff", color: tab === t.id ? "#fff" : "#475569",
            }}><Icon n={t.icon} size={14} /> {t.label}</button>
          ))}
        </div>

        <div style={{ padding: 20, overflowY: "auto" }}>
          {tab === "details" && (
            <>
              {counts && (
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
                  <Stat label="Students" value={counts.totalStudents} />
                  <Stat label="Departments" value={counts.departments} />
                  <Stat label="Upload batches" value={counts.batches} />
                  <Stat label="Placed" value={counts.placed} />
                  <Stat label="Placement rate" value={`${counts.placementRate}%`} />
                </div>
              )}
              <Row label="College name" value={college.name} />
              <Row label="College code" value={college.code} />
              <Row label="Type" value={college.type} />
              <Row label="Affiliation" value={college.affiliation} />
              <Row label="Year established" value={college.yearEstablished} />
              <Row label="Website" value={college.website} href={/^https?:\/\//i.test(college.website || "") ? college.website : `https://${college.website}`} />
              <Row label="Address" value={[college.address, college.city, college.state, college.pincode].filter(Boolean).join(", ")} />
              <Row label="College phone" value={college.collegeContactPhone} />
              <Row label="Placement officer" value={college.placementOfficerName} />
              <Row label="Officer email" value={college.placementOfficerEmail} />
              <Row label="Officer mobile" value={college.placementOfficerMobile} />
              <Row label="Registered on" value={fmtDate(college.createdAt)} />
              {Array.isArray(college.placementPanel) && college.placementPanel.length > 0 && (
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: "#64748B", textTransform: "uppercase", marginBottom: 6 }}>Placement panel</div>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead><tr><th style={th}>Name</th><th style={th}>Designation</th><th style={th}>Email</th><th style={th}>Mobile</th></tr></thead>
                    <tbody>{college.placementPanel.map((m, i) => (
                      <tr key={i}><td style={td}>{dash(m.name)}</td><td style={td}>{dash(m.designation)}</td><td style={td}>{dash(m.email)}</td><td style={td}>{dash(m.mobile)}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {tab === "kyc" && (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#475569" }}>Current status</span><Pill status={college.verificationStatus} />
              </div>
              <Row label="Tier" value={college.tier} />
              <Row label="MOU signed" value={college.mouSigned ? "Yes" : "No"} />
              <Row label="MOU document" value={college.mouDocumentUrl ? "Open document" : ""} href={college.mouDocumentUrl} />
              <Row label="Verified on" value={college.verifiedAt ? fmtDate(college.verifiedAt) : ""} />
              {college.verificationStatus === "REJECTED" && <Row label="Rejection reason" value={college.rejectionReason} />}
              <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
                <button type="button" disabled={college.verificationStatus === "VERIFIED"} onClick={() => onVerify(college, "VERIFIED")}
                  style={{ display: "flex", alignItems: "center", gap: 7, padding: "10px 18px", borderRadius: 10, border: "none", background: college.verificationStatus === "VERIFIED" ? "#CBD5E1" : "#16A34A", color: "#fff", fontWeight: 800, fontSize: 13, cursor: college.verificationStatus === "VERIFIED" ? "default" : "pointer" }}>
                  <Icon n="check" size={15} /> Verify college
                </button>
                <button type="button" disabled={college.verificationStatus === "REJECTED"} onClick={() => onVerify(college, "REJECTED")}
                  style={{ display: "flex", alignItems: "center", gap: 7, padding: "10px 18px", borderRadius: 10, border: "1px solid #FCA5A5", background: "#fff", color: "#B91C1C", fontWeight: 800, fontSize: 13, cursor: college.verificationStatus === "REJECTED" ? "default" : "pointer", opacity: college.verificationStatus === "REJECTED" ? 0.5 : 1 }}>
                  <Icon n="x" size={15} /> Reject
                </button>
              </div>
            </>
          )}

          {tab === "batches" && (waiting || (
            <>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#64748B", textTransform: "uppercase", marginBottom: 6 }}>Student uploads by the placement officer</div>
              {overview.batches.uploads.length === 0 ? <Empty>No student batch has been uploaded yet.</Empty> : (
                <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 20 }}>
                  <thead><tr><th style={th}>Batch</th><th style={th}>File</th><th style={th}>Rows</th><th style={th}>Valid</th><th style={th}>Duplicates</th><th style={th}>Errors</th><th style={th}>Status</th><th style={th}>Uploaded</th></tr></thead>
                  <tbody>{overview.batches.uploads.map((b) => (
                    <tr key={b.id}><td style={td}>{dash(b.batchName)}</td><td style={td}>{dash(b.fileName)}</td><td style={td}>{b.totalRows}</td><td style={td}>{b.validRows}</td><td style={td}>{b.duplicateRows}</td><td style={td}>{b.errorRows}</td><td style={td}>{dash(b.status)}</td><td style={td}>{fmtDate(b.uploadedAt)}</td></tr>
                  ))}</tbody>
                </table>
              )}
              <div style={{ fontSize: 12, fontWeight: 800, color: "#64748B", textTransform: "uppercase", marginBottom: 6 }}>Students by graduation year</div>
              {overview.batches.graduationYears.length === 0 ? <Empty>No students are linked to this college yet.</Empty> : (
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead><tr><th style={th}>Graduation year</th><th style={th}>Students</th><th style={th}>Placed</th></tr></thead>
                  <tbody>{overview.batches.graduationYears.map((y) => (
                    <tr key={y.graduationYear}><td style={td}>{y.graduationYear}</td><td style={td}>{y.students}</td><td style={td}>{y.placed}</td></tr>
                  ))}</tbody>
                </table>
              )}
            </>
          ))}

          {tab === "departments" && (waiting || (overview.departments.length === 0 ? <Empty>No departments or courses have been added yet.</Empty> : (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Department</th><th style={th}>Degrees / courses</th><th style={th}>Declared students</th><th style={th}>Enrolled on Talentera</th><th style={th}>Placed</th></tr></thead>
              <tbody>{overview.departments.map((d) => (
                <tr key={d.name}><td style={td}>{d.name}</td><td style={td}>{d.degrees.length ? d.degrees.join(", ") : "-"}</td><td style={td}>{d.declaredStudents}</td><td style={td}>{d.enrolledStudents}</td><td style={td}>{d.placed}</td></tr>
              ))}</tbody>
            </table>
          )))}

          {tab === "placements" && (waiting || (overview.placements.length === 0 ? <Empty>No placements recorded for this college yet.</Empty> : (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Student</th><th style={th}>Department</th><th style={th}>Year</th><th style={th}>Company</th><th style={th}>Role</th><th style={th}>CTC</th><th style={th}>Placed on</th></tr></thead>
              <tbody>{overview.placements.map((p) => (
                <tr key={p.candidateId}><td style={td}>{dash(p.name)}</td><td style={td}>{dash(p.department)}</td><td style={td}>{dash(p.graduationYear)}</td><td style={td}>{dash(p.companyName)}</td><td style={td}>{dash(p.role)}</td><td style={td}>{dash(p.ctc)}</td><td style={td}>{fmtDate(p.placedDate)}</td></tr>
              ))}</tbody>
            </table>
          )))}
        </div>
      </div>
    </div>
  );
}

export default function CollegeKycPanel({ colleges, loading, getAuthHeader, onVerify }) {
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState(null);
  const list = useMemo(() => (Array.isArray(colleges) ? colleges : []), [colleges]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return list;
    return list.filter((c) => [c.name, c.city, c.code, c.placementOfficerEmail].some((v) => String(v || "").toLowerCase().includes(s)));
  }, [list, q]);
  const open = openId ? list.find((c) => c._id === openId) : null;

  return (
    <div style={card}>
      <div style={{ padding: "14px 16px", borderBottom: "1px solid #EEF0F3", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h3 style={{ fontSize: 12.5, fontWeight: 800, color: "var(--navy)", margin: 0, textTransform: "uppercase", flex: 1 }}>Registered Colleges ({list.length})</h3>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search college, city or officer email" style={{ border: "1px solid #E2E8F0", borderRadius: 10, padding: "8px 12px", fontSize: 13, minWidth: 260 }} />
      </div>
      {loading && list.length === 0 ? <Empty>Loading colleges...</Empty> : shown.length === 0 ? (
        <Empty>{list.length === 0 ? "No colleges have registered with Talentera yet." : "No college matches your search."}</Empty>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={th}>College</th><th style={th}>City</th><th style={th}>Placement officer</th><th style={th}>Registered</th><th style={th}>KYC status</th><th style={th}></th></tr></thead>
            <tbody>{shown.map((c) => (
              <tr key={c._id} onClick={() => setOpenId(c._id)} style={{ cursor: "pointer" }}>
                <td style={td}><div style={{ fontWeight: 700 }}>{c.name}</div><div style={{ fontSize: 11, color: "#64748B" }}>{dash(c.code)}</div></td>
                <td style={td}>{dash(c.city)}</td>
                <td style={td}><div>{dash(c.placementOfficerName)}</div><div style={{ fontSize: 11, color: "#64748B" }}>{dash(c.placementOfficerEmail)}</div></td>
                <td style={td}>{fmtDate(c.createdAt)}</td>
                <td style={td}><Pill status={c.verificationStatus} /></td>
                <td style={{ ...td, textAlign: "right" }}><button type="button" onClick={(e) => { e.stopPropagation(); setOpenId(c._id); }} style={{ border: "1px solid #E2E8F0", background: "#fff", borderRadius: 8, padding: "6px 12px", fontSize: 12, fontWeight: 800, color: "var(--navy, #0A1F3D)", cursor: "pointer" }}>Open</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {open && <CollegeDetail college={open} getAuthHeader={getAuthHeader} onVerify={onVerify} onClose={() => setOpenId(null)} />}
    </div>
  );
}
