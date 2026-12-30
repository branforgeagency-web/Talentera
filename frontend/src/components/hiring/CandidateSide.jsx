import React, { useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import EducationDocsBox from "../company/EducationDocsBox.jsx";
import JobDescription from "./JobDescription.jsx";
import ReferrerBadge from "./ReferrerBadge.jsx";
import { openProtectedFile } from "./openProtectedFile.js";
import "../../styles/panelDashboard.css";

// Student documents (10th / Intermediate / Graduation memos): visible to the HR interviewer during the HR round.
function HrDocs({ id }) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    companyApi.get(`/company/hiring/panel/${id}/education-docs`).then((r) => { if (live) setInfo(r.data); }).catch(() => { if (live) setInfo(null); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id]);
  return <EducationDocsBox info={info} loading={loading} />;
}

/** One part of the profile. Open by default, so the interviewer sees everything; it can be folded away. */
function ProfileSection({ title, rows = [], items = [], empty, children }) {
  return (
    <details className="pd-sec" open>
      <summary>{title}</summary>
      {rows.length > 0 && <dl>{rows.map(([k, v], i) => <div key={`${k}-${i}`}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {items.map((x, i) => (
        <div key={i} className="pd-sec-item"><b>{x.title}</b>{x.sub && <div className="pd-muted">{x.sub}</div>}
          {(x.rows || []).length > 0 && <dl>{x.rows.map(([k, v], j) => <div key={`${k}-${j}`}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        </div>
      ))}
      {!rows.length && !items.length && !children && <div className="pd-muted">{empty}</div>}
      {children}
    </details>
  );
}

/** Left side of the interview screen: the complete profile of the candidate or student. */
export default function CandidateSide({ it, job, loaded = null, resumeUrl = "", children }) {
  const c = it.candidate;
  const student = /fresher|student/i.test(c.experience || "");
  const [p, setP] = useState(loaded);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!it.active || loaded) return undefined;
    let live = true;
    companyApi.get(`/company/hiring/panel/${it.id}/profile`).then((r) => { if (live) setP(r.data); }).catch((e) => { if (live) setErr(e.response?.data?.message || "Could not load the full profile."); });
    return () => { live = false; };
  }, [it.id, it.active, loaded]);
  const basic = [["Specialty", c.specialty], ["Experience", c.experience], ["City", c.city], ["Education", c.degree], ["College", c.college], ["Certification", c.certification], ["Email", c.email], ["Mobile", c.mobile], ["Assessment", it.examPct != null ? `${it.examPct}%` : ""]].filter(([, v]) => v);
  return (
    <aside className="pd-aside" aria-label={student ? "Student profile" : "Candidate profile"}>
      <div className="pd-aside-head"><h3>{student ? "Student profile" : "Candidate profile"}</h3>{p?.verified && <span className="pd-pill selected">Verified by Talentera</span>}</div>
      {(p ? p.hasResume !== false && (p.hasResume || c.hasResume) : c.hasResume) ? it.active && <button type="button" className="pd-btn sm" style={{ width: "100%" }} onClick={() => openProtectedFile(companyApi, resumeUrl || `/company/hiring/panel/${it.id}/resume`)}>Open resume</button> : <div className="pd-muted">No resume uploaded</div>}
      <JobDescription title={it.jobTitle} role={job} />
      <ReferrerBadge referral={it.referral} style={{ marginTop: 5 }} />
      {p ? p.sections.map((x) => <ProfileSection key={x.key} {...x} />) : <ProfileSection title="Details" rows={basic} />}
      {!p && it.active && !err && <div className="pd-muted">Loading the full profile…</div>}
      {err && <div role="alert" className="pd-msg bad">{err}</div>}
      {!it.active && <div className="pd-muted" style={{ marginTop: 10 }}>The full profile is open only while the candidate is in your round.</div>}
      {it.round === "hr" && it.active && <ProfileSection title="Education documents">{children || <HrDocs id={it.id} />}</ProfileSection>}
    </aside>
  );
}
