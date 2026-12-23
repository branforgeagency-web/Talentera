import Icon from "./Icon.jsx";
import { startVoiceDetector, EXAM_VOICE } from "../utils/voiceDetector.js";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import api from "../api/client";
import useExamProctor from "../utils/useExamProctor";
import { WARNING_TEXT } from "../utils/examProctor";
import {
  attachExamLockdown,
  exitExamFullscreen,
  isFullscreenActive,
  isMultiMonitor,
  LOCKDOWN_DESCRIPTIONS,
  LOCKDOWN_TITLES,
  MAX_MALPRACTICE_STRIKES,
  requestExamFullscreen,
} from "../utils/examLockdown";
import CompanyLogo from "./CompanyLogo.jsx";
import { Card, Btn, Pill, StageBadge, Modal, fmtDate, fmtDay } from "./hiring/hiringUi.jsx";
import { downloadDocx } from "./hiring/ExtraRounds.jsx";
import { CompanyDetailsBox, RoleDetailsBox } from "./CompanyRoleDetails.jsx";

const STEP_LABEL = { exam: "Assessment", technical: "Technical", hr: "HR round", approval: "Approval", offered: "Offer" };
// The company's own stage order (and which stages are switched on for this job); the old fixed order if the server did not send one.
const stepsOf = (it) => [...(it && it.progress && it.progress.steps && it.progress.steps.length ? it.progress.steps : ["exam", "technical", "hr"]), "approval", "offered"].map((k) => [k, STEP_LABEL[k] || k]);
const stepIndex = (it) => {
  const steps = stepsOf(it);
  const want = it.stage === "hold" ? "approval" : it.stage === "custom" ? ((it.progress && it.progress.at) || "hr") : it.stage;
  return Math.max(0, steps.findIndex(([k]) => k === want));
};
const errMsg = (e, d) => e?.response?.data?.message || d;

function PreAssessmentCard({ it, e, external, expired, onStart }) {
  const [readyOpen, setReadyOpen] = useState(Boolean(e?.startedAt));
  const [camCheck, setCamCheck] = useState("idle"); // idle | checking | ok | error
  const previewRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => () => {
    if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
  }, []);

  const stopPreview = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const runCameraTest = async () => {
    setCamCheck("checking");
    stopPreview();
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: "user" }, audio: true });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: "user" }, audio: false });
      }
      streamRef.current = stream;
      setCamCheck("ok");
      setTimeout(() => {
        if (previewRef.current) {
          previewRef.current.srcObject = stream;
          previewRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setCamCheck("error");
    }
  };

  const handleBegin = () => {
    stopPreview();
    onStart(it.id);
  };

  return (
    <div style={{ background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 12, padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.05em", textTransform: "uppercase", color: "#15803D", background: "#DCFCE7", padding: "3px 8px", borderRadius: 999 }}>
          Congratulations · Shortlisted for Assessment
        </span>
        {!external && !expired && (
          <span style={{ fontSize: 12, fontWeight: 700, color: "#B45309", background: "#FEF3C7", padding: "3px 9px", borderRadius: 999 }}>
            {e.startedAt ? "In progress — resume anytime before deadline" : `Deadline: ${fmtDate(e.expiresAt)}`}
          </span>
        )}
      </div>

      <div style={{ fontWeight: 800, fontSize: 15.5, color: "#1E3A8A" }}>Assessment: {e.title}</div>

      {external ? (
        <div style={{ fontSize: 13, color: "#334155", marginTop: 6, lineHeight: 1.55 }}>
          This assessment is conducted outside Talentera — <strong>{it.company}</strong> will share instructions on how to take it. Please use a laptop/desktop in a quiet, noise-free environment. Your result will appear here once completed.
        </div>
      ) : expired ? (
        <div style={{ fontSize: 12.5, color: "#475569", marginTop: 6 }}>
          <Pill bg="#F1F5F9" color="#475569">Not attempted · Time expired</Pill>{" "}
          <span style={{ marginLeft: 6 }}>Nothing was recorded against you. Ask {it.company} to allocate it again.</span>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
            <Pill bg="#FFFFFF" color="#1E3A8A">Duration: {e.durationMin} minutes</Pill>
            <Pill bg="#FFFFFF" color="#1E3A8A">Pass mark: {e.cutoffPct}%</Pill>
            <Pill bg="#FFFFFF" color="#1E3A8A">One attempt</Pill>
            <Pill bg="#FFFFFF" color="#1E3A8A">Webcam proctored</Pill>
          </div>

          <div style={{ background: "#FFFFFF", border: "1px solid #DBEAFE", borderRadius: 10, padding: "12px 14px", marginTop: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: "#0F172A", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>
              Assessment Instructions (Please read before starting)
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "#334155", lineHeight: 1.65 }}>
              <li><strong>Use a laptop or desktop system</strong> with a stable internet connection (avoid mobile devices).</li>
              <li><strong>Keep your camera (webcam) on</strong> throughout the assessment — camera access is required before the timer starts.</li>
              <li><strong>Ensure a quiet, well-lit, noise-free environment</strong> with no background voices or interruptions.</li>
              <li><strong>One uninterrupted sitting:</strong> do not switch tabs, minimize the window, or copy/paste during the test.</li>
              <li><strong>Sit alone, facing the screen:</strong> face and movement checks run on your own device. If your face is not visible, another person appears, or you look away for a long time, it is flagged and shown to the employer with your recording.</li>
            </ul>
          </div>

          {!readyOpen ? (
            <div style={{ marginTop: 12, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", background: "#FFFFFF", border: "1px dashed #93C5FD", borderRadius: 10, padding: "10px 14px" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#1E40AF" }}>
                Ready to begin? Review the instructions above and prepare your camera and workspace.
              </div>
              <Btn kind="gold" onClick={() => setReadyOpen(true)}>
                Click here to get ready for the assessment →
              </Btn>
            </div>
          ) : (
            <div style={{ marginTop: 12, background: "#FFFFFF", border: "1px solid #93C5FD", borderRadius: 10, padding: 14 }}>
              <div style={{ fontWeight: 800, fontSize: 13.5, color: "#0F172A", marginBottom: 6 }}>
                Pre-Assessment Readiness Check (Timer has not started yet)
              </div>
              <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 10 }}>
                Confirm you are on a laptop/desktop in a quiet, noise-free space, and optionally test your camera before starting.
              </div>
              {camCheck === "ok" && (
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10, flexWrap: "wrap" }}>
                  <video ref={previewRef} muted playsInline style={{ width: 120, height: 84, borderRadius: 8, background: "#0F172A", objectFit: "cover", border: "1px solid #CBD5E1" }} />
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#15803D" }}>
                    Camera and microphone are working properly. You are all set to start!
                  </div>
                </div>
              )}
              {camCheck === "error" && (
                <div style={{ fontSize: 12.5, color: "#B91C1C", fontWeight: 600, marginBottom: 10 }}>
                  Could not access your camera. Please allow camera permission in your browser before starting.
                </div>
              )}
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <Btn small kind="ghost" onClick={runCameraTest}>
                  {camCheck === "checking" ? "Checking camera…" : camCheck === "ok" ? "Camera checked ✓" : "Test camera & mic"}
                </Btn>
                <Btn kind="gold" onClick={handleBegin}>
                  {e.startedAt ? "Resume assessment" : "Start assessment now"}
                </Btn>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

const RESCHEDULE_REASONS = [
  "Panel did not join.",
  "Candidate faced network issues.",
  "Unable to attend due to personal reasons.",
  "Request to reschedule for tomorrow.",
  "Other reasons.",
];
const INTERVIEW_GRACE_MS = 15 * 60 * 1000;

function InterviewJoinAction({ scheduledAt, meetingLink, candidateJoined, panelJoined, completedAt, rescheduleRequest, joinLabel = "Join video interview", onJoin, onRequestReschedule, nowMs }) {
  if (completedAt) return null;
  if (rescheduleRequest?.status === "pending") {
    return (
      <div style={{ marginTop: 10, padding: "9px 12px", borderRadius: 8, background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", fontSize: 12.5 }}>
        <strong>Reschedule Requested:</strong> {rescheduleRequest.reason}
        {rescheduleRequest.details ? ` — ${rescheduleRequest.details}` : ""}
        {rescheduleRequest.preferredAt ? ` (Preferred: ${fmtDate(rescheduleRequest.preferredAt)})` : ""}
        <div style={{ fontSize: 11.5, color: "#78350F", marginTop: 3 }}>The panel has been notified and will share an updated interview slot soon.</div>
      </div>
    );
  }
  const schedMs = scheduledAt ? new Date(scheduledAt).getTime() : NaN;
  const expired = Boolean(scheduledAt && !Number.isNaN(schedMs) && (!candidateJoined || !panelJoined) && nowMs >= schedMs + INTERVIEW_GRACE_MS);
  if (expired) {
    return (
      <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" }}>
        <Btn kind="gold" onClick={onRequestReschedule}>Time Expired – Request Reschedule</Btn>
        <div style={{ fontSize: 11.5, color: "#92400E" }}>More than 15 minutes have passed since the scheduled time without both sides joining.</div>
      </div>
    );
  }
  if (!meetingLink) {
    return <div style={{ fontSize: 12.5, color: "#475569", marginTop: 8 }}>Your meeting link will appear here once the panel member shares it.</div>;
  }
  return (
    <div style={{ marginTop: 10 }}>
      <a href={meetingLink} target="_blank" rel="noreferrer" onClick={onJoin}>
        <Btn kind="navy">{joinLabel}</Btn>
      </a>
    </div>
  );
}

function RescheduleRequestModal({ target, onClose, onSubmitted, toast }) {
  const [reason, setReason] = useState(RESCHEDULE_REASONS[0]);
  const [details, setDetails] = useState("");
  const [preferredAt, setPreferredAt] = useState("");
  const [busy, setBusy] = useState(false);

  if (!target) return null;
  const isOther = reason === "Other reasons.";

  const submit = async (e) => {
    e.preventDefault();
    if (isOther && details.trim().length < 3) {
      toast("Please enter the reason in the details box.", "error");
      return;
    }
    setBusy(true);
    try {
      await api.post(`/candidate/hiring/interviews/${target.id}/reschedule-request`, {
        round: target.round,
        reason,
        details: details.trim(),
        ...(preferredAt ? { preferredAt: new Date(preferredAt).toISOString() } : {}),
      });
      toast("Reschedule request sent to the panel.");
      onSubmitted();
      onClose();
    } catch (err) {
      toast(errMsg(err, "Could not send reschedule request."), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Request Reschedule · ${target.label}`} onClose={onClose} width={520}>
      <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
        <div style={{ fontSize: 12.5, color: "#475569" }}>
          Select a reason below. The panel member will receive a notification so you can coordinate a new time.
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          {RESCHEDULE_REASONS.map((r) => (
            <label
              key={r}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 9,
                padding: "9px 12px",
                borderRadius: 8,
                border: `1.5px solid ${reason === r ? "#0A1F3D" : "#CBD5E1"}`,
                background: reason === r ? "#F8FAFC" : "#fff",
                fontSize: 13,
                fontWeight: reason === r ? 700 : 500,
                cursor: "pointer",
              }}
            >
              <input type="radio" name="rescheduleReason" checked={reason === r} onChange={() => setReason(r)} />
              <span>{r}</span>
            </label>
          ))}
        </div>
        <div>
          <label style={{ display: "block", fontSize: 11.5, fontWeight: 800, color: "#334155", marginBottom: 4 }}>
            ADDITIONAL DETAILS {isOther ? <span style={{ color: "#DC2626" }}>*</span> : "(OPTIONAL)"}
          </label>
          <textarea
            rows={2}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder={isOther ? "Please explain why you need to reschedule…" : "Any extra note for the panel…"}
            style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 11.5, fontWeight: 800, color: "#334155", marginBottom: 4 }}>
            PREFERRED DATE &amp; TIME (OPTIONAL)
          </label>
          <input
            type="datetime-local"
            value={preferredAt}
            onChange={(e) => setPreferredAt(e.target.value)}
            style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
          />
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
          <Btn small kind="ghost" disabled={busy} onClick={onClose}>Cancel</Btn>
          <Btn type="submit" kind="gold" disabled={busy}>{busy ? "Sending…" : "Submit Request"}</Btn>
        </div>
      </form>
    </Modal>
  );
}

export default function CandidateHiringSection({ triggerToast, onChanged, profileType }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openResults, setOpenResults] = useState({}); // application id -> assessment score details expanded
  const [taking, setTaking] = useState(null); // application id of the exam being taken
  const [selCompany, setSelCompany] = useState(null); // company name whose detailed status / reports are open
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const toast = (m, t = "success") => (triggerToast ? triggerToast(m, t) : window.alert(m));

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await api.get("/candidate/hiring", { params: profileType ? { profileType } : {} });
      setItems(res.data?.items || []);
      if (typeof onChanged === "function") onChanged();
    } catch (e) {
      toast(errMsg(e, "Could not load your hiring rounds."), "error");
    } finally {
      setLoading(false);
    }
  }, [profileType]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const requestRetake = async (it) => {
    const reason = window.prompt("Why would you like to retake? (optional, shared with the employer)", "");
    if (reason === null) return;
    try { await api.post(`/candidate/hiring/exams/${it.id}/retake-request`, { reason }); toast("Retake request sent. We will notify you when the employer replies."); load(); }
    catch (e) { toast(errMsg(e, "Could not send your retake request."), "error"); }
  };

  const viewLetter = async (id) => {
    const w = window.open("", "_blank");
    try {
      const r = await api.get(`/candidate/hiring/offers/${id}/letter`);
      if (r.data.docx || r.data.pdf) { if (w) w.close(); downloadDocx(r.data.docx || r.data.pdf); }
      else if (w) { w.document.write(r.data.html); w.document.close(); }
    }
    catch { if (w) w.close(); }
  };
  const respond = async (id, accept) => {
    if (!window.confirm(accept ? "Accept this offer?" : "Decline this offer?")) return;
    try { await api.post(`/candidate/hiring/offers/${id}/respond`, { accept }); toast(accept ? "Offer accepted. Congratulations!" : "Offer declined."); load(); }
    catch (e) { toast(errMsg(e, "Could not send your response."), "error"); }
  };

  const checkin = async (token) => {
    try { await api.post(`/hiring-public/checkin/${token}`); toast("You're checked in. Please wait at reception."); load(); }
    catch (e) { toast(errMsg(e, "Check-in failed."), "error"); }
  };

  if (taking) return <ExamRunner appId={taking} onDone={() => { setTaking(null); load(); }} toast={toast} />;

  const companies = [];
  items.forEach((it) => {
    const name = it.company || "Company";
    let c = companies.find((x) => x.name === name);
    if (!c) { c = { name, logo: it.companyLogo, items: [] }; companies.push(c); }
    if (!c.logo && it.companyLogo) c.logo = it.companyLogo;
    c.items.push(it);
  });
  const companyItems = selCompany ? items.filter((x) => (x.company || "Company") === selCompany) : [];

  return (
    <div style={{ padding: 4 }}>
      <h2 style={{ margin: "0 0 4px", fontSize: 22, fontWeight: 800, color: "var(--navy)" }}>Hiring Rounds</h2>
      <p style={{ margin: "0 0 16px", fontSize: 13, color: "#64748B" }}>Your assessments, interviews and offers from companies, all in one place.</p>
      {loading ? <div style={{ padding: 30, color: "#64748B" }}>Loading…</div> : items.length === 0 ? (
        <Card><div style={{ textAlign: "center", padding: 24, color: "#64748B" }}>No hiring rounds yet. When a company moves your application forward, your assessment, interview and offer will show up here.</div></Card>
      ) : !selCompany || companyItems.length === 0 ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
          {companies.map((c) => (
            <button key={c.name} type="button" onClick={() => setSelCompany(c.name)} style={{ textAlign: "left", cursor: "pointer", background: "#fff", border: "1px solid #E2E8F0", borderRadius: 14, padding: 16, boxShadow: "0 1px 3px rgba(15,23,42,0.06)", font: "inherit" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <CompanyLogo companyName={c.name} logoUrl={c.logo} size={56} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 17, fontWeight: 800, color: "var(--navy, #0A1F3D)", lineHeight: 1.2 }}>{c.name}</div>
                  <div style={{ fontSize: 12.5, color: "#64748B", marginTop: 3 }}>{c.items.length} application{c.items.length === 1 ? "" : "s"} · {c.items.map((x) => x.role).filter(Boolean).slice(0, 2).join(", ")}</div>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12 }}>
                <StageBadge stage={c.items[0].stage} />
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "#1D4ED8" }}>View status &amp; reports →</span>
              </div>
            </button>
          ))}
        </div>
      ) : (<>
        <button type="button" onClick={() => setSelCompany(null)} style={{ background: "none", border: "none", color: "#1D4ED8", fontWeight: 700, fontSize: 13, cursor: "pointer", padding: 0, marginBottom: 12 }}>← All companies</button>
        <Card style={{ padding: 18, borderRadius: 14, marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <CompanyLogo companyName={selCompany} logoUrl={companyItems[0].companyLogo} size={64} />
            <div style={{ flex: 1, minWidth: 180 }}>
              <div style={{ fontSize: 22, fontWeight: 800, color: "var(--navy, #0A1F3D)" }}>{selCompany}</div>
              <div style={{ fontSize: 13, color: "#64748B", marginTop: 2 }}>Interview performance &amp; status report</div>
            </div>
          </div>
          <div style={{ overflowX: "auto", marginTop: 14 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ textAlign: "left", color: "#64748B", fontSize: 11.5, textTransform: "uppercase" }}>
                {["Role", "Stage", "Assessment", "Technical", "HR round", "BGV", "Offer"].map((h) => <th key={h} style={{ padding: "6px 8px", borderBottom: "1px solid #E2E8F0" }}>{h}</th>)}
              </tr></thead>
              <tbody>{companyItems.map((x) => (
                <tr key={x.id}>
                  <td style={{ padding: "8px", fontWeight: 700 }}>{x.role}</td>
                  <td style={{ padding: "8px" }}><StageBadge stage={x.stage} /></td>
                  <td style={{ padding: "8px" }}>{x.exam?.notAttempted ? "Not attempted" : x.exam?.timeExpired ? "Time expired" : x.exam?.completedAt ? `${x.exam.passed ? "Pass" : "Fail"} · ${x.exam.score}%` : x.exam ? "Pending" : "-"}</td>
                  <td style={{ padding: "8px" }}>{x.technical && (x.technical.decision || x.technical.avgScore !== null) ? `${x.technical.decision === "pass" ? "Passed" : x.technical.decision ? "Below cutoff" : "In review"} · ${x.technical.avgScore ?? 0}%` : x.technical ? "Scheduled" : "-"}</td>
                  <td style={{ padding: "8px" }}>{x.hrStatus?.interview ? (x.hrStatus.interview.scheduledAt ? fmtDate(x.hrStatus.interview.scheduledAt) : "Scheduled") : "-"}</td>
                  <td style={{ padding: "8px" }}>{x.hrStatus?.bgv?.label || "-"}</td>
                  <td style={{ padding: "8px" }}>{x.offer ? (x.offer.status === "sent" ? "Offer received" : `Offer ${x.offer.status}`) : "-"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <CompanyDetailsBox d={companyItems[0].companyDetails} />
        </Card>
        {companyItems.map((it) => {
        const STEPS = stepsOf(it);
        const idx = stepIndex(it);
        const e = it.exam;
        const expired = e && !e.completedAt && (e.timeExpired || e.status === "expired" || (e.expiresAt && new Date(e.expiresAt) < new Date() && !e.startedAt));
        const external = e && (e.source === "manual" || e.source === "integration" || String(e.source).startsWith("integration"));
        return (
          <Card key={it.id} style={{ padding: 20, borderRadius: 14, boxShadow: "0 1px 3px rgba(15,23,42,0.06)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16, flexWrap: "wrap" }}>
              <CompanyLogo companyName={it.company} logoUrl={it.companyLogo} size={56} />
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontSize: 19, fontWeight: 800, color: "var(--navy, #0A1F3D)", lineHeight: 1.2 }}>{it.company}</div>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: "#64748B", marginTop: 3 }}>{it.role}</div>
              </div>
              <StageBadge stage={it.stage} />
            </div>
            {it.stage !== "rejected" && (
              <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
                {STEPS.map(([k, label], i) => (
                  <div key={k} style={{ flex: 1, textAlign: "center" }}>
                    <div style={{ height: 6, borderRadius: 4, background: i < idx || (i === idx && it.stage === "offered") ? "#22C55E" : i === idx ? "var(--gold)" : "#E2E8F0" }} />
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: i <= idx ? "#0F172A" : "#94A3B8", marginTop: 4 }}>{label}</div>
                  </div>
                ))}
              </div>
            )}

            <RoleDetailsBox d={it.roleDetails} />

            {it.stage === "shortlisted" && <div style={{ fontSize: 13, color: "#166534", background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 10, padding: 12 }}><strong>You are shortlisted for {it.role} at {it.company}.</strong> Your first round will appear here as soon as the company schedules it.</div>}

            {e && it.stage === "exam" && !e.completedAt && (
              <PreAssessmentCard it={it} e={e} external={external} expired={expired} onStart={setTaking} />
            )}

            {e && e.completedAt && e.notAttempted && (
              <div style={{ fontSize: 13, marginBottom: 8 }}>
                <strong>Assessment result:</strong>{" "}
                <Pill bg="#F1F5F9" color="#475569">Not attempted · Time expired</Pill>
                <div style={{ fontSize: 12.5, color: "#475569", marginTop: 6 }}>The time ran out before any answer was saved, so this is not counted as a fail. You can ask {it.company} for another attempt.</div>
              </div>
            )}

            {e && e.completedAt && !e.notAttempted && (
              <div style={{ fontSize: 13, marginBottom: 8 }}>
                <strong>Assessment result:</strong>{" "}
                <Pill bg={e.passed ? "#DCFCE7" : "#FEE2E2"} color={e.passed ? "#166534" : "#B91C1C"}>{e.passed ? "Pass" : "Fail"}</Pill>
                <button type="button" onClick={() => setOpenResults((o) => ({ ...o, [it.id]: !o[it.id] }))} style={{ marginLeft: 10, background: "none", border: "none", color: "#1D4ED8", fontWeight: 700, fontSize: 12.5, cursor: "pointer", textDecoration: "underline", padding: 0 }}>
                  {openResults[it.id] ? "Hide results" : "View results"}
                </button>
                {openResults[it.id] && (
                  <div style={{ marginTop: 8, background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 10 }}>
                    <div><strong>Score: {e.score}%</strong> <span style={{ color: "#64748B" }}>(pass mark {e.cutoffPct}%)</span></div>
                    {(e.topicBreakdown || []).length > 0 && <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 4 }}>{e.topicBreakdown.map((t) => `${t.topic} ${t.correct}/${t.total}`).join(" · ")}</div>}
                  </div>
                )}
              </div>
            )}

            {it.retake && e && e.completedAt && !e.passed && (
              <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 10, padding: 12, marginBottom: 10, fontSize: 12.5, color: "#78350F" }}>
                {it.retake.status === "pending" ? (
                  <><strong>Retake requested.</strong> {it.company} will review it and let you know. You will get a notification either way.</>
                ) : it.retake.canRequest ? (
                  <>
                    <div style={{ fontWeight: 800, marginBottom: 6 }}>Want another attempt?{it.retake.status === "rejected" ? " Your last request was declined." : ""}</div>
                    <div style={{ marginBottom: 8 }}>Attempt {it.retake.attempt} of {it.retake.maxAttempts} used. {it.company} decides whether to allow a retake.</div>
                    <Btn small kind="gold" onClick={() => requestRetake(it)}>Request a retake</Btn>
                  </>
                ) : <span>{it.retake.message}</span>}
              </div>
            )}

            {it.technical && (it.technical.decision || it.technical.avgScore !== null) && (it.technical.decision || it.technical.completedAt) && (
              <div style={{ fontSize: 13, marginBottom: 8 }}>
                <strong>Technical round result: {it.technical.avgScore ?? 0}%</strong> (pass mark {it.technical.cutoffPct || 60}%){" "}
                <Pill bg={it.technical.decision === "pass" ? "#DCFCE7" : "#FEE2E2"} color={it.technical.decision === "pass" ? "#166534" : "#B91C1C"}>{it.technical.decision === "pass" ? "Passed" : "Below cutoff"}</Pill>
                {(it.technical.scores || []).length > 0 && <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 4 }}>{it.technical.scores.map((x) => `${x.member} ${x.pct}%`).join(" · ")}</div>}
              </div>
            )}

            {it.technical && it.stage === "technical" && !it.technical.decision && (() => {
              const techMode = it.technical.mode === "offline" || (it.technical.mode !== "virtual" && Boolean(it.technical.checkinToken)) ? "offline" : "virtual";
              return (
                <div style={{ background: "#F5F3FF", border: "1px solid #DDD6FE", borderRadius: 10, padding: 12, marginBottom: 8 }}>
                  <div style={{ fontWeight: 800, color: "#5B21B6" }}>Technical interview{it.technical.panelName ? ` · ${it.technical.panelName}` : ""}</div>
                  <InfoRows rows={[
                    ["Date & time", it.technical.scheduledAt ? fmtDate(it.technical.scheduledAt) : "To be confirmed - the company will update you"],
                    ["Mode", techMode === "virtual" ? "Virtual (video call)" : "In person / walk-in"],
                    techMode === "virtual" ? ["Meeting link", it.technical.meetingLink || "The panel member will share the link before the interview"] : ["Location", it.technical.office || "Address will be shared by the company"],
                    ["Documents to carry", it.technical.documentsToCarry],
                    ["Instructions", it.technical.instructions],
                  ]} />
                  <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 6 }}>A confirmation with these details was also sent to your email.</div>
                  {it.technical.interviewCompletedAt ? (
                    <div style={{ marginTop: 10 }}><Pill bg="#DCFCE7" color="#166534"><Icon n="check" /> Completed Technical round</Pill><div style={{ fontSize: 12, color: "#475569", marginTop: 6 }}>The panel is reviewing your interview. Your result will appear here.</div></div>
                  ) : techMode === "virtual" ? (
                    <InterviewJoinAction
                      scheduledAt={it.technical.scheduledAt}
                      meetingLink={it.technical.meetingLink}
                      candidateJoined={Boolean(it.technical.joinedAt || it.technical.checkedInAt)}
                      panelJoined={Boolean(it.technical.panelJoined)}
                      completedAt={it.technical.interviewCompletedAt}
                      rescheduleRequest={it.technical.rescheduleRequest}
                      joinLabel="Join video interview"
                      nowMs={nowMs}
                      onJoin={() => { api.post(`/candidate/hiring/technical/${it.id}/join`).then(load).catch(() => {}); }}
                      onRequestReschedule={() => setRescheduleTarget({ id: it.id, round: "technical", label: `Technical interview · ${it.role}` })}
                    />
                  ) : (
                    <div style={{ fontSize: 12.5, color: "#475569", marginTop: 8 }}>
                      {it.technical.checkinToken ? (
                        <>
                          Your check-in code: <strong style={{ fontSize: 16, letterSpacing: 2 }}>{it.technical.checkinToken}</strong>
                          <div style={{ marginTop: 8 }}>{it.technical.checkedInAt ? <Pill bg="#DCFCE7" color="#166534">Checked in {fmtDate(it.technical.checkedInAt)}</Pill> : <Btn small kind="gold" onClick={() => checkin(it.technical.checkinToken)}>I&apos;ve arrived - check me in</Btn>}</div>
                        </>
                      ) : "Check-in details will appear here once scheduled."}
                    </div>
                  )}
                </div>
              );
            })()}
            {it.stage === "technical" && !it.technical && (
              <div style={{ fontSize: 12.5, color: "#475569" }}>
                You cleared Round 1{it.technicalMode ? ` · Mode: ${it.technicalMode === "offline" ? "In person / walk-in" : "Virtual (video call)"}` : ""}. Your technical interview details will appear here soon.
              </div>
            )}

            {it.stage === "hr" && (it.hrStatus?.interview ? (
              <div style={{ background: "#F5F3FF", border: "1px solid #DDD6FE", borderRadius: 10, padding: 12, marginBottom: 8 }}>
                <div style={{ fontWeight: 800, color: "#5B21B6" }}>HR interview · {it.hrStatus.interview.typeLabel}</div>
                <InfoRows rows={[
                  ["Date & time", fmtDate(it.hrStatus.interview.scheduledAt)],
                  ["Mode", it.hrStatus.interview.modeLabel],
                  it.hrStatus.interview.mode === "virtual" ? ["Meeting link", it.hrStatus.interview.meetingLink || "The company will share the link before the interview"] : null,
                  it.hrStatus.interview.mode === "telephonic" ? ["Phone", it.hrStatus.interview.phone || "The HR team will call you on your registered number"] : null,
                  it.hrStatus.interview.mode === "offline" ? ["Location", it.hrStatus.interview.office] : null,
                  it.hrStatus.interview.mode === "offline" ? ["Documents to carry", it.hrStatus.interview.documentsToCarry] : null,
                  ["Interviewer", it.hrStatus.hrName],
                ]} />
                {it.hrStatus.interview.mode === "virtual" && (
                  <InterviewJoinAction
                    scheduledAt={it.hrStatus.interview.scheduledAt}
                    meetingLink={it.hrStatus.interview.meetingLink}
                    candidateJoined={Boolean(it.hrStatus.joinedAt)}
                    panelJoined={Boolean(it.hrStatus.panelJoined)}
                    completedAt={it.hrStatus.status === "completed"}
                    rescheduleRequest={it.hrStatus.rescheduleRequest}
                    joinLabel="Join HR interview (camera on)"
                    nowMs={nowMs}
                    onJoin={() => { api.post(`/candidate/hiring/interviews/${it.id}/join`, { round: "hr" }).then(load).catch(() => {}); }}
                    onRequestReschedule={() => setRescheduleTarget({ id: it.id, round: "hr", label: `HR interview · ${it.role}` })}
                  />
                )}
              </div>
            ) : <div style={{ fontSize: 12.5, color: "#475569" }}>HR round{it.hrStatus?.hrName ? ` with ${it.hrStatus.hrName}` : ""} - the HR team will share your interview date, time and mode shortly.</div>)}
            {it.stage === "custom" && it.extraRound && (it.extraRound.interview ? (
              <div style={{ background: "#F0FDFA", border: "1px solid #99F6E4", borderRadius: 10, padding: 12, marginBottom: 8 }}>
                <div style={{ fontWeight: 800, color: "#0F766E" }}>{it.extraRound.name}</div>
                {it.extraRound.description && <div style={{ fontSize: 12.5, color: "#475569", marginTop: 2 }}>{it.extraRound.description}</div>}
                <InfoRows rows={[
                  ["Date & time", fmtDate(it.extraRound.interview.scheduledAt)],
                  ["Mode", it.extraRound.interview.modeLabel],
                  it.extraRound.interview.mode === "online" ? ["Meeting link", it.extraRound.interview.meetingLink || "The company will share the link before the interview"] : null,
                  it.extraRound.interview.mode === "phone" ? ["Phone", it.extraRound.interview.phone || "The team will call you on your registered number"] : null,
                  it.extraRound.interview.mode === "offline" ? ["Venue", it.extraRound.interview.location] : null,
                  ["Duration", `${it.extraRound.durationMin} minutes`],
                ].filter(Boolean)} />
                {it.extraRound.interview.mode === "online" && (
                  <InterviewJoinAction
                    scheduledAt={it.extraRound.interview.scheduledAt}
                    meetingLink={it.extraRound.interview.meetingLink}
                    candidateJoined={Boolean(it.extraRound.joinedAt)}
                    panelJoined={Boolean(it.extraRound.panelJoined)}
                    completedAt={it.extraRound.status === "completed"}
                    rescheduleRequest={it.extraRound.rescheduleRequest}
                    joinLabel="Join the meeting"
                    nowMs={nowMs}
                    onJoin={() => { api.post(`/candidate/hiring/interviews/${it.id}/join`, { round: "custom" }).then(load).catch(() => {}); }}
                    onRequestReschedule={() => setRescheduleTarget({ id: it.id, round: "custom", label: `${it.extraRound.name} · ${it.role}` })}
                  />
                )}
              </div>
            ) : <div style={{ fontSize: 12.5, color: "#475569" }}>{it.extraRound.name} - the team will share your date, time and mode shortly.</div>)}
            {it.stage === "approval" && <div style={{ fontSize: 12.5, color: "#475569" }}>Your profile is with management for final approval.{it.hrStatus?.bgv?.label ? <div style={{ marginTop: 6 }}><strong>Background verification:</strong> {it.hrStatus.bgv.label}</div> : null}</div>}
            {it.stage === "hold" && <div style={{ fontSize: 12.5, color: "#854D0E" }}>Your application is on hold for now. You'll be notified as soon as there is an update.</div>}

            {it.offer && (
              <div style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 10, padding: 14, marginTop: 8 }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: "#166534" }}><Icon n="sparkles" /> Offer received</div>
                <div style={{ fontSize: 13, color: "#14532D", marginTop: 4 }}>{it.offer.role} · <strong>{it.offer.ctc} LPA</strong> · joining {fmtDay(it.offer.joinDate)} · probation {it.offer.probationMonths} month{it.offer.probationMonths === 1 ? "" : "s"}</div>
                {it.offer.status === "sent" ? (
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}><Btn kind="navy" onClick={() => viewLetter(it.id)}>View offer letter</Btn><Btn kind="green" onClick={() => respond(it.id, true)}>Accept offer</Btn><Btn kind="red" onClick={() => respond(it.id, false)}>Decline</Btn></div>
                ) : <div style={{ marginTop: 8, display: "flex", gap: 8, alignItems: "center" }}><Btn small kind="navy" onClick={() => viewLetter(it.id)}>View offer letter</Btn><Pill bg={it.offer.status === "accepted" ? "#DCFCE7" : "#FEE2E2"} color={it.offer.status === "accepted" ? "#166534" : "#B91C1C"}>{it.offer.status === "expired" ? "This offer has expired" : `You ${it.offer.status} this offer`}</Pill></div>}
              </div>
            )}

            {it.stage === "rejected" && (
              <div style={{ fontSize: 12.5, color: "#475569" }}>You were not moved forward{it.rejection?.round ? ` after the ${it.rejection.round === "exam" ? "assessment" : it.rejection.round === "custom" ? (it.rejection.roundName || "interview") : it.rejection.round} round` : ""}. {it.rejection?.futurePool ? "Your profile stays in the company's talent pool for future openings." : ""}</div>
            )}
          </Card>
        );
        })}
      </>)}
      <RescheduleRequestModal
        target={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
        onSubmitted={load}
        toast={toast}
      />
    </div>
  );
}

// Label / value rows - empty values and null rows are skipped
function InfoRows({ rows }) {
  const list = rows.filter((r) => r && r[1]);
  return (
    <div style={{ marginTop: 8, display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 14, rowGap: 5, fontSize: 13 }}>
      {list.map(([k, v]) => (
        <React.Fragment key={k}>
          <div style={{ color: "#64748B", fontWeight: 600 }}>{k}</div>
          <div style={{ color: "#0F172A", fontWeight: 600, wordBreak: "break-word" }}>{/^https?:\/\//.test(String(v)) ? <a href={v} target="_blank" rel="noreferrer" style={{ color: "#1D4ED8" }}>{v}</a> : v}</div>
        </React.Fragment>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Proctored exam: webcam preview, tab-switch / paste detection, server-side timer, autosave.
// ---------------------------------------------------------------------------
function ExamRunner({ appId, onDone, toast }) {
  const [exam, setExam] = useState(null);
  const [answers, setAnswers] = useState({});
  const [cur, setCur] = useState(0);
  const [left, setLeft] = useState(0);
  const [result, setResult] = useState(null);
  const [cam, setCam] = useState("pending"); // pending | on | denied
  const [micAlert, setMicAlert] = useState(false);
  const [warn, setWarn] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [agreedRules, setAgreedRules] = useState(false);
  const [multiScreen, setMultiScreen] = useState(() => isMultiMonitor());
  const [lockReason, setLockReason] = useState(null);
  const [keyNotice, setKeyNotice] = useState("");
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [terminatedForMalpractice, setTerminatedForMalpractice] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const answersRef = useRef({});
  const warnRef = useRef(0);
  const keyNoticeTimerRef = useRef(null);
  const doneRef = useRef(false);
  const recRef = useRef(null);        // { rec, done } - the active MediaRecorder and a promise that resolves when it has flushed
  const segmentsRef = useRef([]);     // finished recording segments (a new one starts if the camera is switched back on)
  const [recStatus, setRecStatus] = useState("idle"); // idle | saving | saved | failed

  // A flag that fails to send (a network blip) is retried once, so it is not silently lost from the employer's record.
  const flag = useCallback((type) => {
    const send = () => api.post(`/candidate/hiring/exams/${appId}/flag`, { type });
    send().catch(() => { setTimeout(() => { send().catch(() => {}); }, 4000); });
  }, [appId]);

  // Send the webcam recording to the employer (best effort - the answers are already saved by now)
  const uploadRecording = useCallback(async () => {
    const segs = segmentsRef.current.filter((b) => b && b.size > 0);
    if (segs.length === 0) { setRecStatus("idle"); return; }
    setRecStatus("saving");
    try {
      for (let i = 0; i < segs.length; i += 1) {
        const fd = new FormData();
        fd.append("video", segs[i], `assessment-${appId}-part${i + 1}.webm`);
        await api.post(`/candidate/hiring/exams/${appId}/recording?part=${i + 1}`, fd, { headers: { "Content-Type": "multipart/form-data" }, timeout: 300000 });
      }
      segmentsRef.current = [];
      setRecStatus("saved");
    } catch {
      setRecStatus("failed");
    }
  }, [appId]);

  const submit = useCallback(async (auto, autoReason = "") => {
    if (doneRef.current) return;
    doneRef.current = true;
    setSubmitting(true);
    setConfirmSubmit(false);
    setLockReason(null);
    exitExamFullscreen();
    try {
      const r = recRef.current;
      if (r && r.rec.state !== "inactive") { try { r.rec.stop(); } catch { /* already stopped */ } }
      if (r) await Promise.race([r.done, new Promise((res) => setTimeout(res, 3000))]);
      const res = await api.post(`/candidate/hiring/exams/${appId}/submit`, { answers: answersRef.current });
      setResult(res.data);
      if (autoReason === "malpractice") {
        toast("Assessment terminated and auto-submitted due to repeated malpractice violations.", "error");
      } else if (auto) {
        toast("Time is up - your answers were submitted.", "info");
      }
      uploadRecording();
    } catch (e) {
      doneRef.current = false;
      toast(errMsg(e, "Could not submit. Try again."), "error");
    } finally {
      setSubmitting(false);
    }
  }, [appId]); // eslint-disable-line react-hooks/exhaustive-deps

  // The camera is mandatory: it must be on BEFORE the assessment (and its timer) starts, and stay on until submission.
  const openCamera = useCallback(async () => {
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
          audio: true,
        });
      } catch (audioErr) {
        // Fallback to video-only if microphone is not available or blocked
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
          audio: false,
        });
      }
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      const lost = () => { if (!doneRef.current) { setCam("lost"); flag("camera_off"); } };
      stream.getVideoTracks().forEach((t) => { t.addEventListener("ended", lost); t.addEventListener("mute", lost); });
      const micLost = () => { if (!doneRef.current) { setMicAlert(true); flag("mic_off"); } };
      const audioTracks = stream.getAudioTracks();
      if (!audioTracks.length) {
        setMicAlert(true);
      } else {
        setMicAlert(false);
        audioTracks.forEach((t) => { t.addEventListener("ended", micLost); t.addEventListener("mute", micLost); });
      }
      setCam("on");
      return stream;
    } catch {
      setCam("denied");
      flag("webcam_denied");
      return null;
    }
  }, [flag]);

  const beginExam = useCallback(async () => {
    try {
      const res = await api.post(`/candidate/hiring/exams/${appId}/start`);
      setExam(res.data);
      answersRef.current = res.data.saved || {};
      setAnswers(res.data.saved || {});
      setLeft(Math.max(0, Math.floor((new Date(res.data.endsAt) - Date.now()) / 1000)));
    } catch (e) {
      toast(errMsg(e, "Could not start the assessment."), "error");
      onDone();
    }
  }, [appId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    (async () => {
      await openCamera();
      if (!alive && streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    })();
    return () => {
      alive = false;
      exitExamFullscreen();
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, [appId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-check multi-monitor while waiting on pre-exam readiness screen
  useEffect(() => {
    if (exam) return undefined;
    const syncScreen = () => setMultiScreen(isMultiMonitor());
    window.addEventListener("resize", syncScreen);
    const t = setInterval(syncScreen, 1500);
    return () => {
      window.removeEventListener("resize", syncScreen);
      clearInterval(t);
    };
  }, [exam]);

  // Enter fullscreen (required user gesture) and start the proctored assessment
  const startLockedExam = async () => {
    const ext = isMultiMonitor();
    setMultiScreen(ext);
    if (ext) {
      toast("Disconnect any external or extended monitor before starting the assessment.", "error");
      return;
    }
    if (!agreedRules) {
      toast("Please confirm that all other tabs, calls, and screen-sharing apps are closed.", "error");
      return;
    }
    const fsOk = await requestExamFullscreen();
    if (!fsOk && !isFullscreenActive()) {
      toast("Fullscreen permission was blocked. Allow fullscreen mode in your browser to begin.", "error");
      return;
    }
    await beginExam();
  };

  // Retry after the camera was blocked / switched off
  const retryCamera = async () => {
    await openCamera();
  };

  // Record the webcam for the whole attempt (one segment per continuous camera session)
  useEffect(() => {
    if (!exam || cam !== "on" || result || typeof MediaRecorder === "undefined" || !streamRef.current) return undefined;
    let chunks = [];
    let rec;
    const types = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
    try { rec = new MediaRecorder(streamRef.current, mimeType ? { mimeType, videoBitsPerSecond: 250000 } : { videoBitsPerSecond: 250000 }); } catch { return undefined; }
    const done = new Promise((resolve) => {
      rec.onstop = () => {
        if (chunks.length) segmentsRef.current.push(new Blob(chunks, { type: rec.mimeType || "video/webm" }));
        chunks = [];
        resolve();
      };
    });
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
    rec.start(5000);
    recRef.current = { rec, done };
    return () => { try { if (rec.state !== "inactive") rec.stop(); } catch { /* already stopped */ } };
  }, [exam, cam, result]);

  useEffect(() => {
    if (cam === "on" && videoRef.current && streamRef.current) {
      const v = videoRef.current;
      v.srcObject = streamRef.current;
      const playPromise = v.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {});
      }
      v.onloadedmetadata = () => {
        v.play().catch(() => {});
      };
    }
  }, [cam, exam, result]);

  // Background voice detection via Web Audio Analyser
  const [voiceAlert, setVoiceAlert] = useState(false);
  const voiceTimeoutRef = useRef(null);

  useEffect(() => {
    if (cam !== "on" || !streamRef.current || !exam || result) return undefined;
    const audioTracks = streamRef.current.getAudioTracks();
    if (!audioTracks || audioTracks.length === 0) return undefined;

    const stop = startVoiceDetector(streamRef.current, (on) => {
      clearTimeout(voiceTimeoutRef.current);
      // The warning stays while talking goes on, and a few seconds after
      if (!on) { voiceTimeoutRef.current = setTimeout(() => setVoiceAlert(false), 3000); return; }
      setVoiceAlert(true);
      flag("background_voice");
    }, EXAM_VOICE);
    return () => { stop(); clearTimeout(voiceTimeoutRef.current); };
  }, [cam, exam, result, flag]);

  // On-device checks: missing face, a second person, a mobile phone, looking away or down (head and eyes), covered lens. They are recorded as flags for the employer to review - nothing here
  // stops or fails the attempt.
  const proctor = useExamProctor(videoRef, cam === "on" && Boolean(exam) && !result, flag);
  // If the face-check model could not load on this device, tell the employer these checks did not run.
  useEffect(() => { if (proctor.status === "failed") flag("face_check_unavailable"); }, [proctor.status, flag]);

  // timer
  useEffect(() => {
    if (!exam || result) return undefined;
    const t = setInterval(() => {
      const s = Math.max(0, Math.floor((new Date(exam.endsAt) - Date.now()) / 1000));
      setLeft(s);
      if (s <= 0) submit(true);
    }, 1000);
    return () => clearInterval(t);
  }, [exam, result, submit]);

  // Strict anti-malpractice lockdown (fullscreen, window blur / Zoom overlay focus, tab switch,
  // multi-monitor, and clipboard/capture/DevTools shortcuts)
  useEffect(() => {
    if (!exam || result) return undefined;
    return attachExamLockdown({
      active: true,
      paused: Boolean(lockReason || cam === "lost" || confirmSubmit || doneRef.current),
      onViolation: ({ kind, flagType, countsAsStrike }) => {
        if (doneRef.current) return;
        flag(flagType);
        if (kind === "multi_monitor") setMultiScreen(true);
        if (countsAsStrike) {
          const next = warnRef.current + 1;
          warnRef.current = next;
          setWarn(next);
          if (next >= MAX_MALPRACTICE_STRIKES) {
            flag("malpractice_terminated");
            setTerminatedForMalpractice(true);
            setLockReason(null);
            submit(true, "malpractice");
            return;
          }
        }
        setLockReason(kind);
      },
      onKeyBlocked: (type) => {
        flag(type);
        setKeyNotice(
          type === "shortcut_or_capture"
            ? "Screen capture, DevTools, and restricted shortcuts are blocked and logged for the employer."
            : "Copy, cut, and paste are disabled during this proctored assessment and logged for the employer."
        );
        clearTimeout(keyNoticeTimerRef.current);
        keyNoticeTimerRef.current = setTimeout(() => setKeyNotice(""), 4500);
      },
    });
  }, [exam, result, lockReason, cam, confirmSubmit, flag, submit]);

  useEffect(() => () => clearTimeout(keyNoticeTimerRef.current), []);

  const resumeFromLockdown = async () => {
    const ext = isMultiMonitor();
    setMultiScreen(ext);
    if (ext) {
      toast("Multiple displays detected. Disconnect secondary screens before resuming.", "error");
      return;
    }
    const fsOk = await requestExamFullscreen();
    if (!fsOk && !isFullscreenActive()) {
      toast("Please allow fullscreen mode to unlock and continue the assessment.", "error");
      return;
    }
    if (typeof document !== "undefined" && !document.hasFocus()) {
      toast("Click inside the assessment window and close other foreground apps (Zoom / Meet / WhatsApp) first.", "error");
      return;
    }
    setLockReason(null);
  };

  // autosave
  const saveTimer = useRef(null);
  const pick = (qi, oi) => {
    const next = { ...answersRef.current, [qi]: oi };
    answersRef.current = next;
    setAnswers(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => api.post(`/candidate/hiring/exams/${appId}/save`, { answers: next }).catch(() => {}), 600);
  };

  const wrap = { position: "fixed", inset: 0, zIndex: 9000, background: "#F8FAFC", overflowY: "auto", padding: "20px 16px" };

  const pageBody = result ? (
      <div style={wrap}>
        <div style={{ maxWidth: 560, margin: "40px auto", background: "#fff", borderRadius: 14, padding: 28, textAlign: "center", border: "1px solid #E2E8F0" }}>
          <div style={{ fontSize: 44 }}>{result.passed ? <Icon n="target" size="1em" /> : <Icon n="fileText" size="1em" />}</div>
          <h2 style={{ margin: "8px 0", fontSize: 24, fontWeight: 800 }}>Your score: {result.score}%</h2>
          {terminatedForMalpractice && (
            <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", borderRadius: 10, padding: "10px 14px", fontSize: 12.5, fontWeight: 700, margin: "8px 0 12px" }}>
              <Icon n="alert" /> Submitted automatically due to repeated malpractice violations ({warn}/{MAX_MALPRACTICE_STRIKES} warnings: fullscreen exit, tab switch, or external app focus). This incident has been recorded for the employer.
            </div>
          )}
          <Pill bg={result.passed ? "#DCFCE7" : "#FEE2E2"} color={result.passed ? "#166534" : "#B91C1C"}>{result.passed ? `Passed - pass mark ${result.cutoffPct}%` : `Below the ${result.cutoffPct}% pass mark`}</Pill>
          <div style={{ fontSize: 13, color: "#475569", margin: "14px 0" }}>{result.correct} of {result.total} correct. {result.passed ? "You've moved to the technical round - details will appear in Hiring Rounds." : "Thank you for taking it. The company keeps your profile for future openings."}</div>
          <div style={{ textAlign: "left", margin: "10px auto", maxWidth: 360 }}>
            {(result.topicBreakdown || []).map((t) => (
              <div key={t.topic} style={{ marginBottom: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}><span>{t.topic}</span><span>{t.correct}/{t.total}</span></div>
                <div style={{ height: 6, background: "#E2E8F0", borderRadius: 4 }}><div style={{ height: 6, borderRadius: 4, width: `${t.total ? (t.correct / t.total) * 100 : 0}%`, background: "var(--gold)" }} /></div>
              </div>
            ))}
          </div>
          {recStatus === "saving" && <div style={{ fontSize: 12.5, color: "#1D4ED8", margin: "8px 0" }}>Saving your assessment recording… you can wait or return to Hiring Rounds while it finishes uploading.</div>}
          {recStatus === "failed" && <div style={{ fontSize: 12.5, color: "#B91C1C", margin: "8px 0" }}>The recording could not be uploaded. <button type="button" onClick={uploadRecording} style={{ background: "none", border: "none", color: "#1D4ED8", fontWeight: 800, cursor: "pointer", textDecoration: "underline", padding: 0 }}>Try again</button></div>}
          <Btn kind="navy" onClick={onDone}>Back to Hiring Rounds</Btn>
        </div>
      </div>
  ) : !exam && cam === "denied" ? (
      <div style={wrap}>
        <div style={{ maxWidth: 520, margin: "60px auto", background: "#fff", borderRadius: 14, padding: 28, textAlign: "center", border: "1px solid #E2E8F0" }}>
          <div style={{ fontSize: 40 }}><Icon n="camera" /></div>
          <h2 style={{ margin: "8px 0", fontSize: 20, fontWeight: 800 }}>Turn on your camera to start</h2>
          <div style={{ fontSize: 13.5, color: "#475569", lineHeight: 1.5, margin: "10px 0 18px" }}>This assessment is proctored. Your camera must stay on for the whole attempt and it is recorded for the employer. Allow camera access in your browser (the camera icon next to the address bar), then try again. Your timer has not started.</div>
          <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
            <Btn kind="gold" onClick={retryCamera}>Turn on camera &amp; start</Btn>
            <Btn kind="ghost" onClick={onDone}>Back</Btn>
          </div>
        </div>
      </div>
  ) : !exam && cam === "on" ? (
      <div style={wrap}>
        <div style={{ maxWidth: 620, margin: "32px auto", background: "#fff", borderRadius: 16, padding: 28, border: "1px solid #E2E8F0", boxShadow: "0 12px 32px -18px rgba(10,31,61,0.3)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#0E7490", letterSpacing: "0.08em", textTransform: "uppercase" }}>Proctored Lockdown Check</div>
              <h2 style={{ margin: "4px 0", fontSize: 22, fontWeight: 800, color: "#0A1F3D" }}>Prepare Your Exam Environment</h2>
            </div>
            <div style={{ width: 96, height: 70, borderRadius: 10, overflow: "hidden", background: "#0F172A", border: "2px solid #22C55E" }}>
              <video ref={videoRef} autoPlay muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" }} />
            </div>
          </div>

          <div style={{ display: "grid", gap: 10, marginBottom: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 10, background: "#ECFDF5", border: "1px solid #A7F3D0", color: "#065F46", fontSize: 13, fontWeight: 700 }}>
              <Icon n="check" /> Camera &amp; Microphone active for continuous proctoring
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 10, background: multiScreen ? "#FEF2F2" : "#ECFDF5", border: multiScreen ? "1px solid #FECACA" : "1px solid #A7F3D0", color: multiScreen ? "#991B1B" : "#065F46", fontSize: 13, fontWeight: 700 }}>
              <Icon n={multiScreen ? "alert" : "check"} />
              {multiScreen ? "External / secondary monitor detected. Disconnect extra displays to start." : "Single display verified (no secondary screen connected)"}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 10, background: "#EFF6FF", border: "1px solid #BFDBFE", color: "#1E3A8A", fontSize: 13, fontWeight: 700 }}>
              <Icon n="shield" /> Mandatory Fullscreen Lock — other browser tabs, Zoom/Meet calls, and external apps are blocked
            </div>
          </div>

          <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 12, padding: "12px 14px", fontSize: 12.5, color: "#78350F", lineHeight: 1.55, marginBottom: 16 }}>
            <b>Strict Malpractice Policy:</b> Close Zoom, Google Meet, Microsoft Teams, screen-sharing sessions, WhatsApp, and all other browser tabs before clicking Start. Exiting fullscreen, switching tabs, or letting another app take focus will immediately lock your questions, log a malpractice flag for the employer, and auto-submit after <b>{MAX_MALPRACTICE_STRIKES} violations</b>.
          </div>

          <label style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 12px", borderRadius: 10, border: "1px solid #CBD5E1", background: "#F8FAFC", cursor: "pointer", fontSize: 13, fontWeight: 600, color: "#0F172A", marginBottom: 18 }}>
            <input type="checkbox" checked={agreedRules} onChange={(e) => setAgreedRules(e.target.checked)} style={{ marginTop: 3 }} />
            <span>I confirm all other tabs, Zoom/video calls, screen sharing, and external apps are closed, and I consent to strict fullscreen &amp; webcam proctoring.</span>
          </label>

          <div style={{ display: "flex", gap: 10, justifyContent: "space-between", flexWrap: "wrap" }}>
            <Btn kind="ghost" onClick={onDone}>Cancel &amp; Go Back</Btn>
            <Btn kind="gold" disabled={multiScreen || !agreedRules} onClick={startLockedExam}>Enter Fullscreen &amp; Start Assessment</Btn>
          </div>
        </div>
      </div>
  ) : !exam ? (
    <div style={wrap}><div style={{ padding: 60, textAlign: "center", color: "#64748B" }}>{cam === "pending" ? "Allow camera access to begin…" : "Preparing your assessment…"}</div></div>
  ) : !Array.isArray(exam.questions) || exam.questions.length === 0 ? (
      <div style={wrap}>
        <div style={{ maxWidth: 520, margin: "60px auto", background: "#fff", borderRadius: 14, padding: 28, textAlign: "center", border: "1px solid #E2E8F0" }}>
          <h2 style={{ margin: "8px 0", fontSize: 20, fontWeight: 800 }}>This assessment has no questions yet</h2>
          <div style={{ fontSize: 13.5, color: "#475569", lineHeight: 1.5, margin: "10px 0 18px" }}>Nothing was recorded against you. Please let the company know - they can fix the assessment and allocate it again.</div>
          <Btn kind="navy" onClick={onDone}>Back to Hiring Rounds</Btn>
        </div>
      </div>
  ) : null;

  if (pageBody) {
    return typeof document !== "undefined" ? createPortal(pageBody, document.body) : pageBody;
  }
  const q = exam.questions[Math.min(cur, exam.questions.length - 1)] || { topic: "", question: "", options: [] };
  const answered = Object.keys(answers).length;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");

  const liveView = (
    <div style={wrap}>
      <div style={{ maxWidth: 820, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 17, fontWeight: 800 }}>{exam.title}</div>
            <div style={{ fontSize: 12, color: "#64748B" }}>{answered}/{exam.questions.length} answered</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {cam === "on" ? (
              <div style={{ position: "relative", width: 104, height: 76, borderRadius: 10, overflow: "hidden", background: "#0F172A", border: "2px solid #CBD5E1", boxShadow: "0 2px 8px rgba(0,0,0,0.15)" }}>
                <video ref={videoRef} autoPlay muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" }} />
                <div style={{ position: "absolute", bottom: 3, left: 4, display: "flex", alignItems: "center", gap: 4, background: "rgba(15,23,42,0.85)", padding: "1px 5px", borderRadius: 4, fontSize: 9, color: "#fff", fontWeight: 800, letterSpacing: 0.5 }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#22C55E", boxShadow: "0 0 6px #22C55E" }} />
                  LIVE
                </div>
              </div>
            ) : <Pill bg="#FEE2E2" color="#B91C1C">{cam === "on" ? "" : cam === "pending" ? "Starting webcam…" : "Camera off"}</Pill>}
            <div style={{ fontSize: 22, fontWeight: 800, color: left < 120 ? "#B91C1C" : "var(--navy)", fontVariantNumeric: "tabular-nums" }}>{mm}:{ss}</div>
          </div>
        </div>
        {cam === "on" && recStatus === "idle" && <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}><span>●</span> Camera &amp; Microphone proctoring active — face and movement checks run on your device; this recording and any flags are shared with the employer.</div>}
        {cam === "on" && (
          <div style={{ fontSize: 11.5, marginBottom: 8, color: proctor.status === "failed" ? "#B45309" : "#64748B" }}>
            Face, eye and phone checks: <b>{proctor.status === "ready" ? "on" : proctor.status === "failed" ? "not available on this device (the recording continues)" : "starting…"}</b>
          </div>
        )}
        {(proctor.warning || voiceAlert) && (
          <div role="alert" style={{ position: "fixed", top: 14, left: "50%", transform: "translateX(-50%)", zIndex: 9400, width: "min(620px, calc(100vw - 32px))", display: "flex", flexDirection: "column", gap: 8, pointerEvents: "none" }}>
            {proctor.warning && (
              <div style={{ background: "#B91C1C", color: "#fff", padding: "14px 18px", borderRadius: 12, fontSize: 15, lineHeight: 1.45, boxShadow: "0 12px 32px rgba(127,29,29,0.45)", display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 22 }}><Icon n="alert" /></span>
                <span><b>Warning:</b> {WARNING_TEXT[proctor.warning]} This is recorded and shown to the employer.</span>
              </div>
            )}
            {voiceAlert && (
              <div style={{ background: "#B91C1C", color: "#fff", padding: "14px 18px", borderRadius: 12, fontSize: 15, lineHeight: 1.45, boxShadow: "0 12px 32px rgba(127,29,29,0.45)", display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 22 }}><Icon n="mic" /></span>
                <span><b>Warning:</b> Talking detected. Please stay silent during the assessment. This is recorded and shown to the employer.</span>
              </div>
            )}
          </div>
        )}
        {cam === "lost" && (
          <div style={{ position: "fixed", inset: 0, zIndex: 9500, background: "rgba(15,23,42,0.88)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <div style={{ background: "#fff", borderRadius: 14, padding: 26, maxWidth: 440, textAlign: "center" }}>
              <div style={{ fontSize: 38 }}><Icon n="camera" /></div>
              <h3 style={{ margin: "6px 0", fontSize: 19, fontWeight: 800 }}>Your camera was turned off</h3>
              <div style={{ fontSize: 13.5, color: "#475569", lineHeight: 1.5, margin: "8px 0 16px" }}>The camera must stay on during the assessment. Turn it back on to continue - the timer keeps running, and the interruption is recorded for the employer.</div>
              <Btn kind="gold" onClick={retryCamera}>Turn camera back on</Btn>
            </div>
          </div>
        )}
        {keyNotice && (
          <div style={{ background: "#FEF2F2", border: "1px solid #F87171", color: "#991B1B", padding: "8px 12px", borderRadius: 8, fontSize: 12.5, marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }}>
            <Icon n="alert" />
            <span>{keyNotice}</span>
          </div>
        )}
        {lockReason && (
          <div style={{ position: "fixed", inset: 0, zIndex: 9600, background: "rgba(15,23,42,0.94)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <div style={{ background: "#fff", borderRadius: 16, padding: 28, maxWidth: 480, width: "100%", textAlign: "center", border: "2px solid #DC2626", boxShadow: "0 24px 60px rgba(0,0,0,0.45)" }}>
              <div style={{ width: 52, height: 52, margin: "0 auto 10px", borderRadius: "50%", background: "#FEE2E2", color: "#DC2626", display: "grid", placeItems: "center", fontSize: 24 }}>
                <Icon n="alert" />
              </div>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#DC2626", letterSpacing: "0.08em", textTransform: "uppercase" }}>
                Malpractice Warning {warn} of {MAX_MALPRACTICE_STRIKES}{warn === MAX_MALPRACTICE_STRIKES - 1 ? " — FINAL WARNING" : ""}
              </div>
              <h3 style={{ margin: "6px 0 8px", fontSize: 20, fontWeight: 800, color: "#0F172A" }}>
                {LOCKDOWN_TITLES[lockReason] || LOCKDOWN_TITLES.fullscreen}
              </h3>
              <p style={{ fontSize: 13.5, color: "#475569", lineHeight: 1.55, margin: "0 0 16px" }}>
                {LOCKDOWN_DESCRIPTIONS[lockReason] || LOCKDOWN_DESCRIPTIONS.default}
              </p>
              <Btn kind="gold" onClick={resumeFromLockdown}>Re-enter Fullscreen &amp; Resume</Btn>
            </div>
          </div>
        )}
        {confirmSubmit && (
          <div style={{ position: "fixed", inset: 0, zIndex: 9650, background: "rgba(15,23,42,0.82)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <div style={{ background: "#fff", borderRadius: 14, padding: 24, maxWidth: 420, width: "100%", textAlign: "center", border: "1px solid #E2E8F0" }}>
              <h3 style={{ margin: "0 0 8px", fontSize: 18, fontWeight: 800, color: "#0F172A" }}>Submit Assessment?</h3>
              <p style={{ fontSize: 13.5, color: "#475569", margin: "0 0 18px" }}>
                {answered < exam.questions.length
                  ? `${exam.questions.length - answered} question(s) are unanswered. Submit anyway?`
                  : "You have answered all questions. Submit your final answers now?"}
              </p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
                <Btn kind="ghost" onClick={() => setConfirmSubmit(false)}>Keep Reviewing</Btn>
                <Btn kind="gold" disabled={submitting} onClick={() => submit(false)}>Yes, Submit Exam</Btn>
              </div>
            </div>
          </div>
        )}
        {micAlert && (
          <div style={{ background: "#FEF2F2", border: "1px solid #F87171", color: "#991B1B", padding: "8px 12px", borderRadius: 8, fontSize: 12.5, marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }}>
            <span><Icon n="mic" /></span>
            <span><b>Microphone interrupted or unavailable:</b> Ensure no video call or external app is using or muting your microphone. This is logged for the employer.</span>
          </div>
        )}
        {warn > 0 && <div style={{ background: "#FEE2E2", border: "1px solid #FCA5A5", color: "#991B1B", padding: "8px 12px", borderRadius: 8, fontSize: 12.5, marginBottom: 10 }}><Icon n="alert" /> Malpractice strike {warn}/{MAX_MALPRACTICE_STRIKES} recorded (fullscreen exit, tab switch, or external app focus). Shared with the employer.</div>}

        <div style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 12, padding: 20 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", marginBottom: 6 }}>QUESTION {cur + 1} OF {exam.questions.length} · {q.topic}</div>
          <div style={{ fontSize: 15.5, fontWeight: 700, lineHeight: 1.5, marginBottom: 14, userSelect: "none" }}>{q.question}</div>
          {(q.options || []).map((o, i) => (
            <label key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", border: answers[cur] === i ? "2px solid var(--gold)" : "1px solid #CBD5E1", background: answers[cur] === i ? "#FFFBEB" : "#fff", borderRadius: 10, marginBottom: 8, cursor: "pointer", userSelect: "none" }}>
              <input type="radio" name={`q${cur}`} checked={answers[cur] === i} onChange={() => pick(cur, i)} style={{ marginTop: 3 }} />
              <span style={{ fontSize: 14 }}>{o}</span>
            </label>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, flexWrap: "wrap", gap: 8 }}>
            <Btn kind="ghost" disabled={cur === 0} onClick={() => setCur((c) => c - 1)}>← Previous</Btn>
            {cur < exam.questions.length - 1
              ? <Btn kind="navy" onClick={() => setCur((c) => c + 1)}>Next →</Btn>
              : <Btn kind="gold" disabled={submitting} onClick={() => { if (answered < exam.questions.length) { setConfirmSubmit(true); return; } submit(false); }}>Submit exam</Btn>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
          {exam.questions.map((_, i) => (
            <button key={i} type="button" onClick={() => setCur(i)} style={{ width: 32, height: 32, borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: "pointer", border: i === cur ? "2px solid var(--navy)" : "1px solid #CBD5E1", background: answers[i] !== undefined ? "#DCFCE7" : "#fff", color: "#0F172A" }}>{i + 1}</button>
          ))}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(liveView, document.body) : liveView;
}
