import React, { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api/client";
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

const wrap = { maxWidth: 820, margin: "0 auto", padding: "24px 16px" };
const card = { background: "#fff", border: "1px solid #E2E8F0", borderRadius: 12, padding: 18, marginBottom: 12 };
const inputStyle = { width: "100%", padding: "9px 11px", border: "1px solid #CBD5E1", borderRadius: 8, fontSize: 14, boxSizing: "border-box" };

export default function AcademyAssessmentTake() {
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const [hasAcademy, setHasAcademy] = useState(true);
  const [paper, setPaper] = useState(null);
  const [pendingStart, setPendingStart] = useState(null);
  const [agreedRules, setAgreedRules] = useState(false);
  const [multiScreen, setMultiScreen] = useState(() => isMultiMonitor());
  const [answers, setAnswers] = useState({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [strikes, setStrikes] = useState(0);
  const [lockReason, setLockReason] = useState(null);
  const [keyNotice, setKeyNotice] = useState("");
  const [outcome, setOutcome] = useState(null);
  const [error, setError] = useState("");
  const submitRef = useRef(null);
  const strikesRef = useRef(0);
  const keyTimerRef = useRef(null);

  const loadList = async () => {
    try {
      const res = await api.get("/candidate/academy-assessments");
      setList(res.data.assessments || []);
      setHasAcademy(res.data.hasAcademy !== false);
    } catch (e) {
      setError(e.response?.data?.message || "Could not load your academy assessments.");
      setList([]);
    }
  };

  useEffect(() => {
    loadList();
    return () => {
      exitExamFullscreen();
      clearTimeout(keyTimerRef.current);
    };
  }, []);

  const start = async (id) => {
    setError("");
    const ext = isMultiMonitor();
    setMultiScreen(ext);
    if (ext) {
      setError("External monitor detected. Disconnect secondary screens before starting.");
      return;
    }
    const fsOk = await requestExamFullscreen();
    if (!fsOk && !isFullscreenActive()) {
      setError("Fullscreen mode is required to begin. Please allow fullscreen in your browser.");
      return;
    }
    try {
      const res = await api.get(`/candidate/academy-assessments/${id}`);
      setPendingStart(null);
      setAgreedRules(false);
      strikesRef.current = 0;
      setStrikes(0);
      setLockReason(null);
      setConfirmSubmit(false);
      setPaper(res.data.assessment);
      setAnswers({});
      setSecondsLeft(res.data.assessment.durationMins * 60);
    } catch (e) {
      exitExamFullscreen();
      setError(e.response?.data?.message || "Could not open the assessment.");
      loadList();
    }
  };

  const submit = async (malpractice = false) => {
    if (!paper || submitting) return;
    setSubmitting(true);
    setConfirmSubmit(false);
    setLockReason(null);
    exitExamFullscreen();
    try {
      const payload = paper.questions.map((q) => ({ questionId: q._id, response: answers[q._id] ?? "" }));
      const res = await api.post(`/candidate/academy-assessments/${paper._id}/submit`, { answers: payload });
      setOutcome(
        malpractice
          ? { ...res.data, message: `Auto-submitted due to malpractice violations (${strikesRef.current}/${MAX_MALPRACTICE_STRIKES}).` }
          : res.data
      );
      setPaper(null);
      loadList();
    } catch (e) {
      setError(e.response?.data?.message || "Could not submit. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };
  submitRef.current = submit;

  useEffect(() => {
    if (!paper) return undefined;
    const t = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(t);
          if (submitRef.current) submitRef.current(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [paper]);

  useEffect(() => {
    if (!paper || submitting) return undefined;
    return attachExamLockdown({
      active: true,
      paused: Boolean(lockReason || confirmSubmit || submitting),
      onViolation: ({ kind, countsAsStrike }) => {
        if (kind === "multi_monitor") setMultiScreen(true);
        if (countsAsStrike) {
          const next = strikesRef.current + 1;
          strikesRef.current = next;
          setStrikes(next);
          if (next >= MAX_MALPRACTICE_STRIKES) {
            if (submitRef.current) submitRef.current(true);
            return;
          }
        }
        setLockReason(kind);
      },
      onKeyBlocked: () => {
        setKeyNotice("Copy, paste, screen capture, and DevTools shortcuts are blocked during this assessment.");
        clearTimeout(keyTimerRef.current);
        keyTimerRef.current = setTimeout(() => setKeyNotice(""), 4000);
      },
    });
  }, [paper, lockReason, confirmSubmit, submitting]);

  const resumeLockdown = async () => {
    const ext = isMultiMonitor();
    setMultiScreen(ext);
    if (ext) return;
    const fsOk = await requestExamFullscreen();
    if (!fsOk && !isFullscreenActive()) return;
    if (typeof document !== "undefined" && !document.hasFocus()) return;
    setLockReason(null);
  };

  const answeredCount = useMemo(() => (paper ? paper.questions.filter((q) => String(answers[q._id] ?? "").trim() !== "").length : 0), [paper, answers]);
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  if (paper) {
    return (
      <div style={wrap}>
        <div style={{ position: "sticky", top: 0, background: "#06152A", color: "#fff", borderRadius: 10, padding: "10px 16px", marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center", zIndex: 5 }}>
          <strong>{paper.title}</strong>
          <span style={{ fontWeight: 800, color: secondsLeft < 60 ? "#FCA5A5" : "#E5A82E" }}>{mm}:{ss}</span>
        </div>
        {strikes > 0 && (
          <div style={{ ...card, background: "#FEF2F2", borderColor: "#FCA5A5", color: "#991B1B", fontSize: 12.5, fontWeight: 700 }}>
            Malpractice warning {strikes} of {MAX_MALPRACTICE_STRIKES}: do not exit fullscreen, switch tabs, or open other apps.
          </div>
        )}
        {keyNotice && (
          <div style={{ ...card, background: "#FFFBEB", borderColor: "#FDE68A", color: "#92400E", fontSize: 12.5, fontWeight: 700 }}>
            {keyNotice}
          </div>
        )}
        {paper.instructions && <div style={{ ...card, background: "#FFFBEB", fontSize: 13 }}>{paper.instructions}</div>}
        {paper.questions.map((q, i) => (
          <div key={q._id} style={{ ...card, userSelect: "none" }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>
              {i + 1}. {q.text} <span style={{ fontSize: 11, color: "#64748B", fontWeight: 600 }}>({q.marks} mark{q.marks === 1 ? "" : "s"})</span>
            </div>
            {q.type === "mcq" && q.options.map((o, oi) => (
              <label key={oi} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", fontSize: 14 }}>
                <input type="radio" name={`q-${q._id}`} checked={String(answers[q._id]) === String(oi)} onChange={() => setAnswers({ ...answers, [q._id]: String(oi) })} />
                {o}
              </label>
            ))}
            {q.type === "fill_blank" && (
              <input style={inputStyle} value={answers[q._id] || ""} onChange={(e) => setAnswers({ ...answers, [q._id]: e.target.value })} placeholder="Type your answer" />
            )}
            {q.type === "qa" && (
              <textarea style={{ ...inputStyle, minHeight: 110 }} value={answers[q._id] || ""} onChange={(e) => setAnswers({ ...answers, [q._id]: e.target.value })} placeholder="Write your answer" />
            )}
          </div>
        ))}
        {error && <div style={{ color: "#B91C1C", fontSize: 13, marginBottom: 8 }}>{error}</div>}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 13, color: "#64748B" }}>{answeredCount} of {paper.questions.length} answered</span>
          <button
            disabled={submitting}
            onClick={() => setConfirmSubmit(true)}
            style={{ padding: "10px 22px", borderRadius: 8, border: "none", background: "#06152A", color: "#E5A82E", fontWeight: 800, cursor: "pointer" }}
          >
            {submitting ? "Submitting..." : "Submit"}
          </button>
        </div>

        {lockReason && (
          <div style={{ position: "fixed", inset: 0, zIndex: 9600, background: "rgba(15,23,42,0.94)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <div style={{ background: "#fff", borderRadius: 14, padding: 26, maxWidth: 460, width: "100%", textAlign: "center", border: "2px solid #DC2626" }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#DC2626", letterSpacing: "0.08em", textTransform: "uppercase" }}>
                Malpractice Warning {strikes} of {MAX_MALPRACTICE_STRIKES}
              </div>
              <h3 style={{ margin: "6px 0 8px", color: "#0F172A" }}>
                {LOCKDOWN_TITLES[lockReason] || LOCKDOWN_TITLES.fullscreen}
              </h3>
              <p style={{ fontSize: 13, color: "#475569", lineHeight: 1.5, margin: "0 0 16px" }}>
                {LOCKDOWN_DESCRIPTIONS[lockReason] || LOCKDOWN_DESCRIPTIONS.default}
              </p>
              <button type="button" onClick={resumeLockdown} style={{ padding: "10px 20px", borderRadius: 8, border: "none", background: "#E5A82E", color: "#06152A", fontWeight: 800, cursor: "pointer" }}>
                Re-enter Fullscreen &amp; Resume
              </button>
            </div>
          </div>
        )}

        {confirmSubmit && (
          <div style={{ position: "fixed", inset: 0, zIndex: 9650, background: "rgba(15,23,42,0.8)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <div style={{ background: "#fff", borderRadius: 14, padding: 24, maxWidth: 400, width: "100%", textAlign: "center" }}>
              <h3 style={{ margin: "0 0 8px", color: "#0F172A" }}>Submit Assessment?</h3>
              <p style={{ fontSize: 13, color: "#475569", margin: "0 0 16px" }}>Submit your answers now? You cannot retake this assessment.</p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
                <button type="button" onClick={() => setConfirmSubmit(false)} style={{ padding: "8px 16px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#fff", fontWeight: 700, cursor: "pointer" }}>Keep Reviewing</button>
                <button type="button" onClick={() => submit(false)} disabled={submitting} style={{ padding: "8px 18px", borderRadius: 8, border: "none", background: "#06152A", color: "#E5A82E", fontWeight: 800, cursor: "pointer" }}>Yes, Submit</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={wrap}>
      <button onClick={() => navigate("/dashboard")} style={{ border: "none", background: "none", color: "#2563EB", fontWeight: 700, cursor: "pointer", marginBottom: 8 }}>&larr; Back to dashboard</button>
      <h2 style={{ margin: "0 0 4px", color: "#06152A" }}>Academy Assessments</h2>
      <div style={{ fontSize: 13, color: "#64748B", marginBottom: 16 }}>Tests set by your own academy. Each can be taken once, and your score is added to your Talentera verification.</div>

      {outcome && (
        <div style={{ ...card, background: "#F0FDF4", borderColor: "#BBF7D0" }}>
          <strong style={{ color: "#15803D" }}>{outcome.message}</strong>
          {outcome.scorePct !== null && outcome.scorePct !== undefined && (
            <div style={{ marginTop: 6, fontSize: 14 }}>Your score: <strong>{outcome.scorePct}%</strong> {outcome.passed ? "- Passed" : "- Below the pass mark"}</div>
          )}
        </div>
      )}
      {error && <div style={{ ...card, background: "#FEF2F2", color: "#B91C1C", borderColor: "#FECACA" }}>{error}</div>}

      {list === null ? (
        <div style={{ color: "#64748B" }}>Loading...</div>
      ) : list.length === 0 ? (
        <div style={{ ...card, textAlign: "center", color: "#64748B", fontSize: 13 }}>
          {hasAcademy ? "Your academy has not published any assessment for you yet." : "You are not linked to an academy yet, so there are no academy assessments."}
        </div>
      ) : (
        list.map((a) => (
          <div key={a._id} style={{ ...card, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div>
              <strong style={{ fontSize: 15, color: "#06152A" }}>{a.title}</strong>
              <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                {a.questionCount} questions · {a.totalMarks} marks · {a.durationMins} mins · pass {a.passPercentage}%
              </div>
            </div>
            {a.attempt ? (
              <span style={{ fontSize: 13, fontWeight: 800, color: a.attempt.status === "graded" ? "#15803D" : "#B45309" }}>
                {a.attempt.status === "graded" ? `Done - ${a.attempt.scorePct}%` : "Submitted - awaiting marking"}
              </span>
            ) : (
              <button onClick={() => { setError(""); setMultiScreen(isMultiMonitor()); setAgreedRules(false); setPendingStart(a); }} style={{ padding: "9px 18px", borderRadius: 8, border: "none", background: "#06152A", color: "#E5A82E", fontWeight: 800, cursor: "pointer" }}>
                Start
              </button>
            )}
          </div>
        ))
      )}

      {pendingStart && (
        <div style={{ position: "fixed", inset: 0, zIndex: 9500, background: "rgba(15,23,42,0.82)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ ...card, maxWidth: 480, width: "100%", marginBottom: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#0E7490", letterSpacing: "0.08em", textTransform: "uppercase" }}>Proctored Fullscreen Lock</div>
            <h3 style={{ margin: "4px 0 8px", color: "#06152A" }}>{pendingStart.title}</h3>
            {multiScreen && (
              <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", borderRadius: 8, padding: "8px 12px", fontSize: 12.5, fontWeight: 700, marginBottom: 10 }}>
                External monitor detected. Disconnect extra displays before starting.
              </div>
            )}
            <p style={{ fontSize: 13, color: "#475569", lineHeight: 1.5, margin: "0 0 12px" }}>
              Close all other browser tabs, Zoom/video calls, screen sharing, and external apps. Exiting fullscreen, switching tabs, or losing focus will lock the test and auto-submit after {MAX_MALPRACTICE_STRIKES} warnings.
            </p>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12.5, fontWeight: 600, color: "#0F172A", marginBottom: 16, cursor: "pointer" }}>
              <input type="checkbox" checked={agreedRules} onChange={(e) => setAgreedRules(e.target.checked)} style={{ marginTop: 3 }} />
              <span>I confirm all other tabs, calls, and screen-sharing apps are closed.</span>
            </label>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button type="button" onClick={() => setPendingStart(null)} style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#fff", fontWeight: 700, cursor: "pointer" }}>Cancel</button>
              <button type="button" disabled={multiScreen || !agreedRules} onClick={() => start(pendingStart._id)} style={{ padding: "9px 18px", borderRadius: 8, border: "none", background: "#06152A", color: "#E5A82E", fontWeight: 800, cursor: multiScreen || !agreedRules ? "not-allowed" : "pointer", opacity: multiScreen || !agreedRules ? 0.55 : 1 }}>
                Enter Fullscreen &amp; Start
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
