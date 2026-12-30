import React, { useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { Btn, Field, Modal, Pill, inputStyle } from "./hiringUi.jsx";

const pad = (n) => String(n).padStart(2, "0");
const inDays = (d) => { const x = new Date(Date.now() + d * 86400000); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T20:00`; };

/** Move shortlisted candidates to another job opening. `apps` = rows from the hiring overview. */
export default function ChangeJobModal({ apps, onClose, toast, reload }) {
  const [opt, setOpt] = useState(null);
  const [err, setErr] = useState("");
  const [jobId, setJobId] = useState("");
  const [examId, setExamId] = useState("");
  const [deadline, setDeadline] = useState(() => inDays(7));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    companyApi.get("/company/hiring/change-job/options").then((r) => { if (live) setOpt(r.data); }).catch((e) => { if (live) setErr(e.response?.data?.message || "Could not load your job openings."); });
    return () => { live = false; };
  }, []);
  const from = [...new Set(apps.map((a) => a.jobTitle).filter(Boolean))].join(", ");
  const jobs = (opt?.jobs || []).filter((j) => !apps.every((a) => a.jobId === j.jobId));
  const job = jobs.find((j) => j.jobId === jobId);
  const needsExam = job?.rounds[0]?.key === "exam";
  const exams = (opt?.exams || []).filter((x) => !job?.assessmentType || x.type === job.assessmentType);
  const pick = (id) => { setJobId(id); setErr(""); setExamId(jobs.find((j) => j.jobId === id)?.suggested?.examId || ""); };
  const save = async () => {
    if (needsExam && examId && (!deadline || new Date(deadline) <= new Date())) { setErr("Choose an assessment deadline in the future."); return; }
    setBusy(true); setErr("");
    try {
      const { data } = await companyApi.post("/company/hiring/applications/change-job", { applicationIds: apps.map((a) => a.id), jobId, ...(needsExam && examId ? { examId, deadline: new Date(deadline).toISOString() } : {}) });
      const skipped = data.skipped.length ? ` ${data.skipped.length} not moved: ${data.skipped.map((s) => `${s.name} (${s.reason})`).join("; ")}` : "";
      toast(`${data.moved.length} candidate${data.moved.length === 1 ? "" : "s"} moved to ${data.title}.${data.needsAssessment ? " Allocate their assessment in Candidate Performance." : ""}${skipped}`);
      if (reload) await reload();
      onClose();
    } catch (e) { setErr(e.response?.data?.message || "Could not move the candidate."); setBusy(false); }
  };
  return (
    <Modal title={apps.length === 1 ? `Change job · ${apps[0].candidate?.name}` : `Change job · ${apps.length} candidates`} onClose={onClose} width={560}>
      <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 12 }}>Now applied for <b>{from || "—"}</b>. The job profile, assessment and interview rounds switch to the new opening.</div>
      {!opt && !err && <div style={{ color: "#64748B", fontSize: 13 }}>Loading your openings…</div>}
      {opt && jobs.length === 0 && <div style={{ color: "#92400E", fontSize: 13 }}>You have no other open job post. Publish the new opening first.</div>}
      {opt && jobs.length > 0 && (
        <div style={{ display: "grid", gap: 12 }}>
          <Field label="NEW JOB OPENING *">
            <select value={jobId} onChange={(e) => pick(e.target.value)} style={{ ...inputStyle, width: "100%" }}>
              <option value="">Select a job opening…</option>
              {jobs.map((j) => <option key={j.jobId} value={j.jobId}>{[j.title, j.location].filter(Boolean).join(" · ")} ({j.jobId})</option>)}
            </select>
          </Field>
          {job && (
            <div style={{ background: "var(--t-tint, #F8FAFC)", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 10, padding: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", marginBottom: 6 }}>NEW INTERVIEW WORKFLOW</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                {[...job.rounds.map((r) => r.label), "Final approval"].map((l, i) => <React.Fragment key={l}>{i > 0 && <span style={{ color: "#94A3B8" }}>→</span>}<Pill bg="var(--t-tint, #EEF2FF)" color="var(--t-ink, #3730A3)">{l}</Pill></React.Fragment>)}
              </div>
            </div>
          )}
          {needsExam && (
            <>
              <Field label="NEW ASSESSMENT">
                <select value={examId} onChange={(e) => setExamId(e.target.value)} style={{ ...inputStyle, width: "100%" }}>
                  <option value="">Allocate later from Candidate Performance</option>
                  {exams.map((x) => <option key={x.id} value={x.id}>{x.title} ({x.durationMin} min, {x.cutoffPct}% cutoff)</option>)}
                </select>
              </Field>
              {examId && examId === job.suggested.examId && <div style={{ fontSize: 11.5, color: "#166534", marginTop: -6 }}>Suggested: {job.suggested.why.toLowerCase()}.</div>}
              {!job.suggested.examId && !examId && <div style={{ fontSize: 11.5, color: "#92400E", marginTop: -6 }}>None of your assessments clearly fits this role. Pick one, or allocate it later.</div>}
              {examId && <Field label="ASSESSMENT DEADLINE *"><input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} style={{ ...inputStyle, width: "100%" }} /></Field>}
            </>
          )}
          {job && apps.some((a) => a.exam?.completedAt) && <div style={{ fontSize: 12, color: "#92400E", background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8, padding: "8px 10px" }}>An assessment was already completed for the old job. It stays in the candidate&apos;s history but does not count for the new opening.</div>}
        </div>
      )}
      {err && <div style={{ color: "#B91C1C", fontSize: 12.5, fontWeight: 700, marginTop: 10 }}>{err}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <Btn kind="ghost" onClick={onClose}>Cancel</Btn>
        <Btn kind="gold" disabled={busy || !job} onClick={save}>{busy ? "Moving…" : "Move & notify candidate"}</Btn>
      </div>
    </Modal>
  );
}

/** Small button for a candidate row; renders nothing once the candidate can no longer be moved. */
export function ChangeJobButton({ app, toast, reload }) {
  const [open, setOpen] = useState(false);
  if (!app.changeJob?.ok) return null;
  return (
    <>
      <Btn small kind="ghost" title="Move to another job opening. Available until the first interview." onClick={() => setOpen(true)}>Change job</Btn>
      {open && <ChangeJobModal apps={[app]} onClose={() => setOpen(false)} toast={toast} reload={reload} />}
    </>
  );
}
