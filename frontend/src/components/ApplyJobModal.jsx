import React, { useEffect, useState } from "react";
import Icon from "./Icon.jsx";

const RELATIONSHIPS = ["Colleague", "Former Colleague", "Friend", "Mentor", "Alumni", "Family", "Other"];

const REFERRAL_SOURCE_OPTIONS = [
  { key: "talentera_employee", label: "Refer from Talentera Employee", icon: "users", idLabel: "Employee ID", nameLabel: "Employee Name", idPlaceholder: "e.g. EMP123" },
  { key: "rcm_company", label: "Refer from RCM Companies", icon: "building", idLabel: "Company Employee ID", nameLabel: "Company Employee Name", idPlaceholder: "e.g. RCM-EMP102" },
  { key: "rcm_academy", label: "Refer from RCM Academies", icon: "graduation", idLabel: "Academy ID / Code", nameLabel: "Academy / Counselor Name", idPlaceholder: "e.g. ACA-204" },
  { key: "registered_candidate", label: "Refer from Already Registered Candidate", icon: "star", idLabel: "Candidate Referral Code / ID", nameLabel: "Candidate Name", idPlaceholder: "e.g. TAL-AB12CD" },
];

const reqStar = <span style={{ color: "#DC2626", marginLeft: 3 }}>*</span>;

const inputStyle = {
  width: "100%",
  padding: "9px 12px",
  border: "1.5px solid #CBD5E1",
  borderRadius: 8,
  fontSize: 13.5,
  color: "#0F172A",
  background: "#fff",
  boxSizing: "border-box",
};

const labelStyle = {
  display: "block",
  fontSize: 11.5,
  fontWeight: 800,
  color: "#334155",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  marginBottom: 5,
};

export default function ApplyJobModal({ job, open, busy = false, serverError = "", onClose, onConfirm }) {
  const [hasRef, setHasRef] = useState(false);
  const [refSource, setRefSource] = useState("talentera_employee");
  const [employeeId, setEmployeeId] = useState("");
  const [employeeName, setEmployeeName] = useState("");
  const [relationship, setRelationship] = useState("Colleague");
  const [confirm, setConfirm] = useState(false);
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    if (!open) return;
    const params = new URLSearchParams(window.location.search);
    const refCode = (params.get("ref") || "").trim();
    const srcParam = (params.get("source") || "").trim().toLowerCase();
    const matchedSrc = REFERRAL_SOURCE_OPTIONS.some((o) => o.key === srcParam) ? srcParam : "talentera_employee";
    setHasRef(Boolean(refCode));
    setRefSource(matchedSrc);
    setEmployeeId(refCode);
    setEmployeeName("");
    setRelationship("Colleague");
    setConfirm(false);
    setLocalError("");
  }, [open, job?.jobId, job?.id]);

  if (!open || !job) return null;

  const title = job.title || job.fields?.roletitle || "Untitled Role";
  const companyName = job.company || job.companyName || "Employer";
  const location = job.location || job.fields?.location || "";
  const mode = job.mode || job.workMode || job.fields?.workmode || "";
  const salary = job.salary || job.fields?.compensation || "";
  const expText = job.experience || (job.expMin != null || job.expMax != null ? `${job.expMin ?? 0}–${job.expMax ?? 0} yrs` : "");
  const shift = job.shift || job.fields?.shift || "";
  const mustHaves = job.mustHaves || "";
  const description = job.description || job.fields?.aboutrole || "";
  const certs = Array.isArray(job.certsRequired) ? job.certsRequired : [];
  const details = Array.isArray(job.jobDetails) ? job.jobDetails : [];
  const errText = localError || serverError;
  const activeSourceMeta = REFERRAL_SOURCE_OPTIONS.find((o) => o.key === refSource) || REFERRAL_SOURCE_OPTIONS[0];

  const handleSubmit = (e) => {
    e.preventDefault();
    setLocalError("");
    if (hasRef) {
      if (!employeeId.trim()) {
        setLocalError(`Please enter the ${activeSourceMeta.idLabel}.`);
        return;
      }
      if (!employeeName.trim()) {
        setLocalError(`Please enter the ${activeSourceMeta.nameLabel}.`);
        return;
      }
      if (!confirm) {
        setLocalError("Please tick the confirmation box for the referral.");
        return;
      }
      onConfirm({
        referral: {
          source: refSource,
          employeeId: employeeId.trim(),
          employeeName: employeeName.trim(),
          relationship: relationship.trim(),
          confirm: true,
        },
      });
      return;
    }
    onConfirm({});
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Apply for ${title}`}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9500,
        background: "rgba(15, 23, 42, 0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
    >
      <div
        style={{
          background: "#FFFFFF",
          borderRadius: 16,
          width: "100%",
          maxWidth: 620,
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 20px 45px rgba(15, 23, 42, 0.28)",
          border: "1px solid #E2E8F0",
        }}
      >
        <div style={{ background: "#0A1F3D", color: "#fff", padding: "18px 22px", display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#F5B41A", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 4 }}>
              Review &amp; Submit Application
            </div>
            <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800, lineHeight: 1.25 }}>{title}</h2>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.8)", marginTop: 3 }}>{companyName}</div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close popup"
            style={{
              background: "rgba(255,255,255,0.12)",
              border: "none",
              color: "#fff",
              borderRadius: 8,
              width: 32,
              height: 32,
              display: "grid",
              placeItems: "center",
              cursor: "pointer",
            }}
          >
            <Icon n="x" size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: "20px 22px" }}>
          <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 12, padding: 14, marginBottom: 16 }}>
            <div style={{ fontSize: 11.5, fontWeight: 800, color: "#0F172A", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
              <Icon n="briefcase" size={14} /> Job Post Details
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8, fontSize: 12.5 }}>
              {location && <div><span style={{ color: "#64748B", fontWeight: 600 }}>Location:</span> <b>{location}</b></div>}
              {mode && <div><span style={{ color: "#64748B", fontWeight: 600 }}>Work Mode:</span> <b>{mode}</b></div>}
              {salary && <div><span style={{ color: "#64748B", fontWeight: 600 }}>Compensation:</span> <b>{salary}</b></div>}
              {expText && <div><span style={{ color: "#64748B", fontWeight: 600 }}>Experience:</span> <b>{expText}</b></div>}
              {shift && <div><span style={{ color: "#64748B", fontWeight: 600 }}>Shift:</span> <b>{shift}</b></div>}
              {job.jobId && <div><span style={{ color: "#64748B", fontWeight: 600 }}>Job ID:</span> <b>{job.jobId}</b></div>}
            </div>
            {certs.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                {certs.map((c) => (
                  <span key={c} style={{ background: "#EEF2FF", color: "#4338CA", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999 }}>
                    {c}
                  </span>
                ))}
              </div>
            )}
            {description && (
              <p style={{ fontSize: 12.5, color: "#475569", margin: "10px 0 0", lineHeight: 1.5 }}>{description}</p>
            )}
            {mustHaves && (
              <div style={{ fontSize: 12, color: "#334155", marginTop: 8 }}>
                <strong>Must-haves:</strong> {mustHaves}
              </div>
            )}
            {details.length > 0 && (
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px dashed #CBD5E1", display: "grid", gap: 3, fontSize: 12, color: "#475569" }}>
                {details.slice(0, 6).map((d) => (
                  <div key={d.label}><strong style={{ color: "#334155" }}>{d.label}:</strong> {d.value}</div>
                ))}
              </div>
            )}
          </div>

          <div style={{ border: `1.5px solid ${hasRef ? "#93C5FD" : "#E2E8F0"}`, background: hasRef ? "#EFF6FF" : "#FFFFFF", borderRadius: 12, padding: 14, marginBottom: 16 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 9, cursor: "pointer", fontSize: 13.5, fontWeight: 800, color: "#0A1F3D" }}>
              <input
                type="checkbox"
                checked={hasRef}
                onChange={(e) => {
                  setHasRef(e.target.checked);
                  setLocalError("");
                }}
                style={{ width: 16, height: 16, accentColor: "#0A1F3D", cursor: "pointer" }}
              />
              Were you referred by someone?
            </label>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 4, marginLeft: 25 }}>
              Optional — add your referrer&apos;s details if you were referred for this opening.
            </div>

            {hasRef && (
              <div style={{ marginTop: 14, display: "grid", gap: 12 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={labelStyle}>{activeSourceMeta.idLabel}{reqStar}</label>
                    <input
                      type="text"
                      value={employeeId}
                      onChange={(e) => setEmployeeId(e.target.value)}
                      placeholder={activeSourceMeta.idPlaceholder}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>{activeSourceMeta.nameLabel}{reqStar}</label>
                    <input
                      type="text"
                      value={employeeName}
                      onChange={(e) => setEmployeeName(e.target.value)}
                      placeholder="Full name"
                      style={inputStyle}
                    />
                  </div>
                </div>
                <div>
                  <label style={labelStyle}>Referral Source{reqStar}</label>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(125px, 1fr))", gap: 8 }}>
                    {REFERRAL_SOURCE_OPTIONS.map((opt) => {
                      const active = refSource === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => { setRefSource(opt.key); setLocalError(""); }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "8px 10px",
                            borderRadius: 9,
                            border: active ? "1.5px solid #2563EB" : "1.5px solid #CBD5E1",
                            background: active ? "#EFF6FF" : "#FFFFFF",
                            color: active ? "#1E3A8A" : "#334155",
                            fontSize: 11.5,
                            fontWeight: active ? 800 : 600,
                            textAlign: "left",
                            cursor: "pointer",
                            lineHeight: 1.25,
                          }}
                        >
                          <Icon n={opt.icon} size={14} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label style={labelStyle}>Relationship</label>
                  <select value={relationship} onChange={(e) => setRelationship(e.target.value)} style={inputStyle}>
                    {RELATIONSHIPS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12.5, color: "#1E3A8A", fontWeight: 600, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={confirm}
                    onChange={(e) => setConfirm(e.target.checked)}
                    style={{ marginTop: 3, width: 15, height: 15, accentColor: "#0A1F3D", cursor: "pointer" }}
                  />
                  <span>
                    I confirm this referrer referred me for this role and understand referral details cannot be changed after applying.{reqStar}
                  </span>
                </label>
              </div>
            )}
          </div>

          {errText && (
            <div style={{ marginBottom: 14, padding: "10px 12px", borderRadius: 8, background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", fontSize: 12.5, fontWeight: 700 }}>
              {errText}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              style={{
                padding: "10px 16px",
                borderRadius: 8,
                border: "1px solid #CBD5E1",
                background: "#fff",
                color: "#334155",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              style={{
                padding: "10px 22px",
                borderRadius: 8,
                border: "none",
                background: "#F5B41A",
                color: "#0A1F3D",
                fontSize: 13.5,
                fontWeight: 800,
                cursor: busy ? "wait" : "pointer",
              }}
            >
              {busy ? "Submitting…" : "Confirm & Apply"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
