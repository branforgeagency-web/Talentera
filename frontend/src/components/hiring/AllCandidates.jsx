import React, { useCallback, useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { Card, Btn, Pill, Modal, inputStyle, fmtDate, fmtDay } from "./hiringUi.jsx";
import { openProtectedFile } from "./openProtectedFile.js";
import "../../styles/companyMain.css";
import Icon from "../icons/Icon.jsx";

const TABS = [
  ["personal", "Personal information"], ["education", "Education"], ["training", "Training & certifications"], ["employment", "Employment details"],
  ["documents", "Documents"], ["resume", "Resume"], ["assessments", "Assessments & scores"], ["applications", "Job applications"],
  ["communication", "Video / communication"], ["interviews", "Interview history"], ["verification", "Verification history"],
];
const label = (k) => k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
const KV = ({ data, empty = "Nothing on file." }) => {
  const rows = Object.entries(data || {}).filter(([, v]) => v !== "" && v != null && typeof v !== "object");
  if (!rows.length) return <div style={{ color: "#94A3B8", fontSize: 13 }}>{empty}</div>;
  return <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>{rows.map(([k, v]) => (
    <div key={k} style={{ background: "var(--t-tint, #F8FAFC)", borderRadius: 8, padding: "8px 10px" }}><div style={{ fontSize: 10.5, color: "#64748B", fontWeight: 700 }}>{label(k).toUpperCase()}</div><div style={{ fontSize: 13 }}>{String(v)}</div></div>
  ))}</div>;
};

// Aadhaar in words a company understands: Verified / Not Verified, and Active / Inactive for the status.
export function personalRows(personal = {}) {
  const { aadhaarVerified, aadhaarStatus, ...rest } = personal;
  const ok = aadhaarVerified === true || String(aadhaarStatus || "").toUpperCase() === "VERIFIED";
  return { aadhaarVerification: ok ? "Verified" : "Not Verified", aadhaarStatus: ok ? "Active" : "Inactive", ...rest };
}

function Profile({ id, startTab, onClose }) {
  const [p, setP] = useState(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState(startTab || "personal");
  useEffect(() => {
    let live = true;
    companyApi.get(`/company/hiring/candidates/${id}/profile`).then((r) => { if (live) setP(r.data); }).catch((e) => { if (live) setErr(e.response?.data?.message || "Could not load the profile."); });
    return () => { live = false; };
  }, [id]);
  const body = () => {
    if (!p) return null;
    switch (tab) {
      case "personal": return <KV data={personalRows(p.personal)} />;
      case "education": return <KV data={p.education} empty="No education details on the profile." />;
      case "training": return <><div style={{ fontWeight: 800, fontSize: 12, margin: "0 0 6px" }}>TRAINING</div><KV data={p.training.training} empty="No training details." /><div style={{ fontWeight: 800, fontSize: 12, margin: "14px 0 6px" }}>CERTIFICATION</div><KV data={p.training.certification} empty="No certification details." /></>;
      case "employment": return <><KV data={p.employment.status} empty="No employment status." />{p.employment.history.length > 0 && <div style={{ marginTop: 12 }}>{p.employment.history.map((e, i) => <div key={i} style={{ border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 8, padding: 10, marginBottom: 8 }}><KV data={e} /></div>)}</div>}</>;
      case "documents": {
        const ed = p.documents.education;
        return ed.locked ? <div style={{ color: "#92400E", background: "#FEF3C7", borderRadius: 8, padding: 10, fontSize: 13 }}>Education documents unlock once the candidate is shortlisted or reaches the HR round{ed.count ? ` (${ed.count} on file)` : ""}.</div>
          : ed.docs.length === 0 ? <div style={{ color: "#94A3B8" }}>No educational documents uploaded.</div>
          : ed.docs.map((d) => <div key={d.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderTop: "1px solid var(--t-line, #E2E8F0)" }}><span>{d.docType} · {d.docName}</span><Btn small kind="ghost" onClick={() => openProtectedFile(companyApi, d.fileApi)}>View</Btn></div>);
      }
      case "resume": return p.resume ? <Btn onClick={() => openProtectedFile(companyApi, p.resume.fileApi)}>View resume</Btn> : <div style={{ color: "#94A3B8" }}>No resume available (or company KYC / your role does not allow viewing it).</div>;
      case "assessments": { const a = p.assessments; return <><KV data={{ foundationScore: a.foundation.score, highestScore: a.foundation.highestScore, attempts: a.foundation.attempts, completedAt: a.foundation.completedAt ? fmtDate(a.foundation.completedAt) : "", talenteraScore: a.talenteraScore }} />
        <div style={{ fontWeight: 800, fontSize: 12, margin: "14px 0 6px" }}>COMPANY ASSESSMENTS</div>{a.companyExams.length === 0 ? <div style={{ color: "#94A3B8" }}>None yet.</div> : a.companyExams.map((x, i) => <div key={i} style={{ padding: "5px 0", borderTop: "1px solid var(--t-line, #E2E8F0)" }}>{x.job || "Role"}: {x.score != null ? `${x.score}%` : "—"} (cutoff {x.cutoffPct ?? "—"}%) · <b>{x.result}</b>{x.rejectionReason ? <span style={{ color: "#B91C1C", fontWeight: 600 }}> · {x.rejectionReason}</span> : null} · attempts {x.attempts}{x.completedAt ? ` · ${fmtDate(x.completedAt)}` : ""}</div>)}</>; }
      case "applications": return p.applications.length === 0 ? <div style={{ color: "#94A3B8" }}>No applications.</div> : p.applications.map((a) => <div key={a.applicationId} style={{ padding: "6px 0", borderTop: "1px solid var(--t-line, #E2E8F0)" }}><b>{a.job || "Role"}</b> · {a.stage} · {a.offerStatus}{a.rejectionReason ? <span style={{ color: "#B91C1C", fontWeight: 600 }}> · {a.rejectionReason}</span> : null}<span style={{ color: "#94A3B8" }}> · applied {fmtDay(a.appliedAt)}</span></div>);
      case "communication": return <><div style={{ fontWeight: 800, fontSize: 12, margin: "0 0 6px" }}>SELF-INTRODUCTION</div><KV data={p.communication.selfIntro} /><div style={{ fontWeight: 800, fontSize: 12, margin: "14px 0 6px" }}>VIDEO RESUME</div><KV data={p.communication.videoResume} /></>;
      case "interviews": return p.interviews.length === 0 ? <div style={{ color: "#94A3B8" }}>No interviews yet.</div> : p.interviews.map((h, i) => (
        <div key={i} style={{ border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 8, padding: 10, marginBottom: 10 }}>
          <b>{h.job || "Role"}</b> · {h.stage} · {h.offerStatus}
          {h.rounds.map((r) => <div key={r.round} style={{ marginTop: 6, fontSize: 12.5 }}><b>{r.round}</b>: {r.result}{r.marks ? ` · ${r.marks}` : ""} · {r.interviewers.join(", ") || "—"}{r.scheduledAt ? ` · ${fmtDate(r.scheduledAt)}` : ""}{r.remarks ? <div style={{ color: "#475569" }}>{r.remarks}</div> : null}</div>)}
        </div>));
      case "verification": return <><KV data={{ verified: p.verification.isVerified ? "Yes" : "No", status: p.verification.status }} />
        <div style={{ fontWeight: 800, fontSize: 12, margin: "14px 0 6px" }}>CHECKLIST</div><div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{Object.entries(p.verification.checklist).map(([k, v]) => <Pill key={k} bg={v ? "#DCFCE7" : "#F1F5F9"} color={v ? "#166534" : "#64748B"}>{label(k)}</Pill>)}</div>
        <div style={{ fontWeight: 800, fontSize: 12, margin: "14px 0 6px" }}>HISTORY</div>{p.verification.events.length === 0 ? <div style={{ color: "#94A3B8" }}>No verification events yet.</div> : p.verification.events.map((e, i) => <div key={i} style={{ padding: "4px 0" }}><span style={{ color: "#94A3B8" }}>{fmtDate(e.at)}</span> · {e.event}</div>)}</>;
      default: return null;
    }
  };
  return (
    <Modal title={p ? `${p.candidate.name} · ${p.candidate.code}` : "Candidate profile"} onClose={onClose} width={860}>
      {err && <div style={{ color: "#B91C1C" }}>{err}</div>}
      {!p && !err && <div>Loading…</div>}
      {p && (<>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {TABS.map(([k, l], i) => <button key={k} type="button" className={`ac-ptab${tab === k ? " on" : ""}`} onClick={() => setTab(k)}><em>{i + 1}</em>{l}</button>)}
        </div>
        <div style={{ minHeight: 160 }}>{body()}</div>
      </>)}
    </Modal>
  );
}

export default function AllCandidates() {
  const [f, setF] = useState({ q: "", academy: "", branch: "", experience: "", verified: "", city: "" });
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(null);
  const load = useCallback(() => {
    const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v));
    companyApi.get("/company/hiring/candidates", { params }).then((r) => { setD(r.data); setErr(""); }).catch((e) => setErr(e.response?.data?.message || "Could not load candidates."));
  }, [f]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const sel = (k, name, opts) => <select value={f[k]} onChange={set(k)} style={inputStyle}><option value="">{name}</option>{(opts || []).map((o) => <option key={o} value={o}>{o}</option>)}</select>;
  const list = Array.isArray(d?.candidates) ? d.candidates : [];
  const stats = [
    ["Total candidates", d?.total ?? 0, "var(--t-ink, #0A1F3D)"],
    ["Showing now", list.length, "var(--t-acct, #1D4ED8)"],
    ["Verified", list.filter((c) => c.verified).length, "var(--t-ink2, #15803D)"],
    ["At offer stage", list.filter((c) => c.offerStatus && c.offerStatus !== "Not at offer stage").length, "var(--t-acc, #B45309)"],
  ];
  const filtered = Object.values(f).some(Boolean);
  return (
    <>
      <div className="ro-grid g4" style={{ marginBottom: 14 }}>
        {stats.map(([l, v, c], i) => <div key={l} className="ro-kpi" style={{ "--c": c, "--i": i }}><small>{l}</small><b style={{ fontSize: 28, marginBottom: 0 }}>{v}</b></div>)}
      </div>
      <div className="ac-bar">
        <div className="ac-search"><Icon name="search" size={17} style={{ color: "#94A3B8" }} /><input value={f.q} onChange={set("q")} placeholder="Search by name, Candidate ID, mobile or email" /></div>
        <div className="ac-filters">
          {sel("academy", "All academies", d?.facets?.academy)}
          {sel("branch", "All branches", d?.facets?.branch)}
          {sel("experience", "Any experience", d?.facets?.experience)}
          <select value={f.verified} onChange={set("verified")} style={inputStyle}><option value="">Any verification</option><option value="yes">Verified</option><option value="no">Not verified</option></select>
          {sel("city", "All locations", d?.facets?.city)}
          {filtered && <button type="button" className="ac-clear" onClick={() => setF({ q: "", academy: "", branch: "", experience: "", verified: "", city: "" })}><Icon name="x" size={13} /> Clear filters</button>}
        </div>
      </div>
      {err && <div style={{ color: "#B91C1C", marginBottom: 8 }}>{err}</div>}
      {!d ? <div className="ac-empty">Loading candidates…</div> : list.length === 0 ? <div className="ac-empty">No candidates match these filters.</div> : (
        <div className="ac-list">
          {list.map((c, i) => (
            <div key={c.id} className="ac-row" style={{ "--i": i }}>
              <div className="ac-av">{String(c.name || "?").charAt(0).toUpperCase()}</div>
              <div className="ac-who">
                <div className="ac-name">{c.name} {c.verified && <span className="ac-ok" title="Verified"><Icon name="check" size={11} stroke={3} /></span>}</div>
                <div className="ac-code">{c.code}</div>
              </div>
              <div className="ac-col"><small>CONTACT</small><div>{c.email || "—"}</div><div className="ac-mute">{c.mobile || "—"}</div></div>
              <div className="ac-col"><small>LOCATION · EXPERIENCE</small><div>{c.city || "—"}</div><div className="ac-mute">{c.experience || "—"}</div></div>
              <div className="ac-col"><small>ACADEMY · BRANCH</small><div>{c.academy || "—"}</div><div className="ac-mute">{c.branch || "—"}</div></div>
              <div className="ac-col"><small>APPLIED FOR</small><div>{c.jobs.join(", ") || "—"}</div>
                <div><span className="ac-stage">{c.latestStage}</span>{c.offerStatus && c.offerStatus !== "Not at offer stage" ? <span className="ac-stage gold">{c.offerStatus}</span> : null}</div></div>
              <div className="ac-act">
                <button type="button" className="ac-btn pri" onClick={() => setOpen({ id: c.id, tab: "personal" })}>View profile</button>
                <button type="button" className="ac-btn" onClick={() => setOpen({ id: c.id, tab: "documents" })}>Documents</button>
                <button type="button" className="ac-btn" onClick={() => setOpen({ id: c.id, tab: "assessments" })}>Assessments</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {open && <Profile key={`${open.id}-${open.tab}`} id={open.id} startTab={open.tab} onClose={() => setOpen(null)} />}
    </>
  );
}
