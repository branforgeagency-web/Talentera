import React, { useCallback, useEffect, useMemo, useState } from "react";
import companyApi from "../../api/companyClient";
import { Btn, Field, Modal, Pill, inputStyle, fmtDate } from "./hiringUi.jsx";
import Icon from "../icons/Icon.jsx";
import "../../styles/companyMain.css";

const API = "/company/hiring";
const TYPES = [["technical", "Technical", "clipboard"], ["communication", "Communication", "headset"], ["ai_video", "AI / Video", "target"]];
const TYPE_LABEL = Object.fromEntries(TYPES.map(([k, l]) => [k, l]));
const TYPE_HINT = {
  technical: "Multiple-choice questions graded automatically. Candidates take it on Talentera with the webcam on.",
  communication: "Spoken or written communication check. Scores are entered by the evaluator or pushed from your assessment tool.",
  ai_video: "AI-scored video interview. Scores come from your video-assessment tool or are entered after review.",
};
const blankForm = { id: "", title: "", type: "technical", description: "", durationMin: 30, cutoffPct: 65, maxMarks: 100, active: true, retakeAllowed: true, maxAttempts: 2, questions: [] };
const blankQ = () => ({ topic: "General", question: "", optionsText: "", correct: 0 });
const SECTIONS = [
  ["config", "Configuration", "settings"], ["technical", "Technical", "clipboard"], ["communication", "Communication", "headset"], ["ai_video", "AI / Video", "target"],
  ["results", "Results", "chart"], ["pending", "Pending", "clock"], ["completed", "Completed", "check"], ["retakes", "Retake requests", "refresh"],
];
const RES = { Passed: ["#DCFCE7", "#166534"], Failed: ["#FEE2E2", "#B91C1C"], Pending: ["#FEF3C7", "#92400E"] };
const EVAL = { Evaluated: ["#DCFCE7", "#166534"], "Pending evaluation": ["#FEF3C7", "#92400E"], "In progress": ["#DBEAFE", "#1E40AF"], "Not submitted": ["#F1F5F9", "#475569"] };

function Empty({ children }) { return <div className="ac-empty">{children}</div>; }
function Head({ title, hint, right }) { return <div className="ro-h" style={{ margin: "0 0 12px" }}><h2>{title}</h2>{hint && <span>{hint}</span>}<div className="ro-line" />{right}</div>; }

export default function AssessmentsEvaluations({ onChanged }) {
  const [sec, setSec] = useState("config");
  const [list, setList] = useState([]);
  const [rows, setRows] = useState([]);
  const [retakes, setRetakes] = useState([]);
  const [summary, setSummary] = useState({});
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState({ t: "", ok: true });
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null);
  const [decide, setDecide] = useState(null);
  const [fExam, setFExam] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fType, setFType] = useState("");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    const [a, r, t] = await Promise.allSettled([companyApi.get(`${API}/assessments`), companyApi.get(`${API}/assessments/results`), companyApi.get(`${API}/assessments/retakes`)]);
    if (a.status === "fulfilled") setList(a.value.data.assessments || []);
    if (r.status === "fulfilled") { setRows(r.value.data.rows || []); setSummary(r.value.data.summary || {}); }
    if (t.status === "fulfilled") setRetakes(t.value.data.rows || []);
    setLoaded(true);
  }, []);
  useEffect(() => { load(); }, [load]);

  const say = (t, ok = true) => { setMsg({ t, ok }); if (ok) setTimeout(() => setMsg((m) => (m.t === t ? { t: "", ok: true } : m)), 5000); };
  const run = async (fn, okMsg) => {
    setBusy(true);
    try { await fn(); await load(); if (onChanged) onChanged(); if (okMsg) say(okMsg); return true; }
    catch (e) { say(e.response?.data?.message || "Something went wrong. Please try again.", false); return false; }
    finally { setBusy(false); }
  };

  const openNew = (type = "technical") => setForm({ ...blankForm, type, questions: type === "technical" ? [blankQ()] : [] });
  const openEdit = async (a) => {
    try {
      const { data } = await companyApi.get(`${API}/assessments/${a.id}`);
      const x = data.assessment;
      setForm({
        id: x.id, title: x.title, type: x.type, description: x.description, durationMin: x.durationMin, cutoffPct: x.cutoffPct, maxMarks: x.maxMarks, active: x.active,
        retakeAllowed: x.retakePolicy?.allowed !== false, maxAttempts: x.retakePolicy?.maxAttempts || 2,
        questions: (x.questions || []).map((qq) => ({ topic: qq.topic, question: qq.question, optionsText: (qq.options || []).join("\n"), correct: qq.correct })),
      });
    } catch (e) { say(e.response?.data?.message || "Could not open the assessment.", false); }
  };
  const save = async () => {
    const f = form;
    if (f.title.trim().length < 3) return say("Give the assessment a name (at least 3 characters).", false);
    const body = {
      title: f.title.trim(), type: f.type, description: f.description.trim(), durationMin: Number(f.durationMin), cutoffPct: Number(f.cutoffPct), maxMarks: Number(f.maxMarks), active: f.active,
      retakePolicy: { allowed: f.retakeAllowed, maxAttempts: Number(f.maxAttempts) },
    };
    if (f.type === "technical" || f.questions.length) {
      body.questions = f.questions.map((qq) => ({ topic: qq.topic, question: qq.question, options: qq.optionsText.split("\n"), correct: Number(qq.correct) }));
    }
    const ok = await run(() => (f.id ? companyApi.put(`${API}/assessments/${f.id}`, body) : companyApi.post(`${API}/assessments`, body)), f.id ? "Assessment updated." : "Assessment created.");
    if (ok) setForm(null);
  };
  const toggleActive = (a) => run(() => companyApi.put(`${API}/assessments/${a.id}`, { active: !a.active }), a.active ? `"${a.title}" is switched off. It can no longer be allocated.` : `"${a.title}" is on again.`);
  const evaluate = (x) => run(() => companyApi.post(`${API}/applications/${x.applicationId}/exam-review`, { action: "confirm" }), "Marked as evaluated.");
  const submitDecision = async () => {
    const d = decide;
    if (d.action === "approve" && !d.deadline) return say("Choose the retake deadline.", false);
    const ok = await run(() => companyApi.post(`${API}/applications/${d.row.applicationId}/retake`, { action: d.action, deadline: d.deadline ? new Date(d.deadline).toISOString() : undefined, note: d.note }), d.action === "approve" ? "Retake approved. The candidate has been told." : "Retake declined. The candidate has been told.");
    if (ok) setDecide(null);
  };

  const waiting = retakes.filter((r) => r.status === "pending").length;
  const filtered = useMemo(() => rows.filter((r) => (!fExam || r.examId === fExam) && (!fType || r.type === fType) && (!q || `${r.candidate} ${r.assessment}`.toLowerCase().includes(q.toLowerCase()))
    && (!fStatus || (fStatus === "to_evaluate" ? r.evaluation === "Pending evaluation" : r.result === fStatus))), [rows, fExam, fType, fStatus, q]);

  const examCard = (a) => (
    <div key={a.id} className={`ac-row${a.active ? "" : " off"}`} style={{ display: "block", opacity: a.active ? 1 : 0.7 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontWeight: 800, fontSize: 14.5, color: "var(--t-ink, #0A1F3D)" }}>{a.title}</div>
          <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>{a.questionCount ? `${a.questionCount} questions · ` : ""}{a.durationMin} min · pass {a.cutoffPct}% · {a.maxMarks} marks · {a.retakePolicy.allowed ? `up to ${a.retakePolicy.maxAttempts} attempts` : "no retakes"}</div>
        </div>
        <Pill bg="#EEF2FF" color="#3730A3">{TYPE_LABEL[a.type]}</Pill>
        <Pill bg={a.active ? "#DCFCE7" : "#F1F5F9"} color={a.active ? "#166534" : "#475569"}>{a.active ? "Active" : "Switched off"}</Pill>
      </div>
      <div style={{ display: "flex", gap: 16, fontSize: 12, color: "#475569", margin: "10px 0", flexWrap: "wrap" }}>
        <span><b>{a.stats.allocated}</b> allocated</span><span><b>{a.stats.completed}</b> completed</span><span><b>{a.stats.passed}</b> passed</span><span><b>{a.stats.pending}</b> pending</span>{a.stats.retakes > 0 && <span style={{ color: "#B45309" }}><b>{a.stats.retakes}</b> retake request{a.stats.retakes === 1 ? "" : "s"}</span>}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="ac-btn pri" onClick={() => openEdit(a)}><Icon name="edit" size={13} /> Edit</button>
        <button type="button" className="ac-btn" disabled={busy} onClick={() => toggleActive(a)}><Icon name="power" size={13} /> {a.active ? "Switch off" : "Switch on"}</button>
      </div>
    </div>
  );

  const resultTable = (data, { evalCol = true, pendingMode = false } = {}) => (data.length === 0 ? <Empty>Nothing matches yet.</Empty> : (
    <div className="pm-table"><table>
      <thead><tr><th>Candidate</th><th>Assessment</th><th>Type</th><th>{pendingMode ? "Deadline" : "Score"}</th>{!pendingMode && <th>Result</th>}<th>Attempts</th>{evalCol && <th>Evaluation</th>}<th>{pendingMode ? "Status" : "Date"}</th><th /></tr></thead>
      <tbody>{data.map((x) => (
        <tr key={x.applicationId}>
          <td><b>{x.candidate}</b></td><td>{x.assessment}</td><td>{TYPE_LABEL[x.type]}</td>
          <td>{pendingMode ? fmtDate(x.expiresAt) : x.score != null ? <><b>{x.score}</b>/{x.maxMarks} <span style={{ color: "#64748B" }}>({x.percentage}%)</span></> : "—"}</td>
          {!pendingMode && <td><Pill bg={RES[x.result][0]} color={RES[x.result][1]}>{x.result}</Pill></td>}
          <td>{x.attempts}</td>
          {evalCol && <td><Pill bg={(EVAL[x.evaluation] || EVAL["Not submitted"])[0]} color={(EVAL[x.evaluation] || EVAL["Not submitted"])[1]}>{x.evaluation}</Pill>{x.evaluatedBy && <div style={{ fontSize: 11, color: "#64748B" }}>by {x.evaluatedBy}</div>}</td>}
          <td>{pendingMode ? (x.startedAt ? "In progress" : "Not started") : fmtDate(x.completedAt)}</td>
          <td><span style={{ fontSize: 11.5, color: x.evaluation === "Pending evaluation" ? "#B45309" : "#94A3B8" }}>{x.evaluation === "Pending evaluation" ? "Pending panel evaluation" : "View-only"}</span></td>
        </tr>))}</tbody>
    </table></div>
  ));

  const filters = (
    <div className="pm-filters">
      <input style={{ ...inputStyle, minWidth: 190 }} placeholder="Search candidate or assessment" value={q} onChange={(e) => setQ(e.target.value)} />
      <select style={inputStyle} value={fExam} onChange={(e) => setFExam(e.target.value)}><option value="">All assessments</option>{list.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select>
      <select style={inputStyle} value={fType} onChange={(e) => setFType(e.target.value)}><option value="">All types</option>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <select style={inputStyle} value={fStatus} onChange={(e) => setFStatus(e.target.value)}><option value="">All results</option><option value="Passed">Passed</option><option value="Failed">Failed</option><option value="Pending">Not completed</option><option value="to_evaluate">Waiting for evaluation</option></select>
    </div>
  );

  const body = () => {
    if (!loaded) return <Empty>Loading assessments…</Empty>;
    if (sec === "config") return (
      <>
        <Head title="Assessment configuration" hint={`${list.length} ASSESSMENTS`} right={<Btn small onClick={() => openNew()}>+ New assessment</Btn>} />
        {list.length === 0 ? <Empty>No assessments yet. Create a technical, communication or AI / video assessment to start.</Empty> : <div className="ac-list">{list.map(examCard)}</div>}
      </>
    );
    if (TYPE_LABEL[sec]) {
      const ofType = list.filter((a) => a.type === sec);
      const rs = rows.filter((r) => r.type === sec);
      return (
        <>
          <Head title={`${TYPE_LABEL[sec]} assessments`} hint={`${ofType.length} CONFIGURED`} right={<Btn small onClick={() => openNew(sec)}>+ New {TYPE_LABEL[sec].toLowerCase()} assessment</Btn>} />
          <div className="pm-note" style={{ marginTop: 0 }}><Icon name="list" size={16} />{TYPE_HINT[sec]}</div>
          {ofType.length === 0 ? <Empty>No {TYPE_LABEL[sec].toLowerCase()} assessment is configured.</Empty> : <div className="ac-list">{ofType.map(examCard)}</div>}
          <h4 className="pm-sub" style={{ marginTop: 22 }}>Results</h4>
          {resultTable(rs)}
        </>
      );
    }
    if (sec === "results") return (
      <>
        <Head title="Assessment results" hint={`${summary.total || 0} RECORDS · AVG ${summary.avgPct || 0}%`} />
        <div className="ro-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10, marginBottom: 14 }}>
          {[["Total", summary.total], ["Completed", summary.completed], ["Pending", summary.pending], ["Passed", summary.passed], ["Failed", summary.failed]].map(([l, n]) => (
            <div key={l} className="ro-kpi"><small>{l}</small><b>{n || 0}</b></div>
          ))}
        </div>
        {filters}
        {resultTable(filtered)}
      </>
    );
    if (sec === "pending") {
      const p = rows.filter((r) => r.result === "Pending");
      return (<><Head title="Pending assessments" hint={`${p.length} NOT YET SUBMITTED`} />{resultTable(p, { evalCol: false, pendingMode: true })}</>);
    }
    if (sec === "completed") {
      const c = rows.filter((r) => r.result !== "Pending");
      return (<><Head title="Completed assessments" hint={`${c.length} SUBMITTED`} /><div className="pm-filters"><input style={{ ...inputStyle, minWidth: 190 }} placeholder="Search candidate or assessment" value={q} onChange={(e) => setQ(e.target.value)} /></div>{resultTable(c.filter((r) => !q || `${r.candidate} ${r.assessment}`.toLowerCase().includes(q.toLowerCase())))}</>);
    }
    return (
      <>
        <Head title="Retake requests" hint={`${waiting} WAITING`} />
        {retakes.length === 0 ? <Empty>No candidate has asked for a retake.</Empty> : (
          <div className="pm-table"><table>
            <thead><tr><th>Candidate</th><th>Assessment</th><th>Last score</th><th>Attempts</th><th>Reason</th><th>Requested</th><th>Status</th><th /></tr></thead>
            <tbody>{retakes.map((r) => (
              <tr key={r.applicationId}>
                <td><b>{r.candidate}</b></td><td>{r.assessment}</td><td>{r.percentage != null ? `${r.percentage}%` : "—"} <span style={{ color: "#64748B" }}>(pass {r.cutoffPct}%)</span></td><td>{r.attempts}</td>
                <td style={{ maxWidth: 240 }}>{r.reason || "—"}</td><td>{fmtDate(r.requestedAt)}</td>
                <td><Pill bg={r.status === "pending" ? "#FEF3C7" : r.status === "approved" ? "#DCFCE7" : "#FEE2E2"} color={r.status === "pending" ? "#92400E" : r.status === "approved" ? "#166534" : "#B91C1C"}>{r.status === "pending" ? "Waiting" : r.status === "approved" ? "Approved" : "Declined"}</Pill>{r.note && <div style={{ fontSize: 11, color: "#64748B" }}>{r.note}</div>}</td>
                <td>{r.status === "pending" && <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" className="ac-btn pri" onClick={() => setDecide({ row: r, action: "approve", deadline: "", note: "" })}>Approve</button>
                  <button type="button" className="ac-btn" onClick={() => setDecide({ row: r, action: "reject", deadline: "", note: "" })}>Decline</button></div>}</td>
              </tr>))}</tbody>
          </table></div>
        )}
      </>
    );
  };

  const setF = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const setQ_ = (i, k, v) => setForm({ ...form, questions: form.questions.map((qq, n) => (n === i ? { ...qq, [k]: v } : qq)) });

  return (
    <>
      <div className="pm-nav" role="tablist">
        {SECTIONS.map(([k, label, icon]) => (
          <button key={k} type="button" className={sec === k ? "on" : ""} onClick={() => setSec(k)}><Icon name={icon} size={15} />{label}{k === "retakes" && waiting > 0 && <span className="hx-count" style={{ marginLeft: 4 }}>{waiting}</span>}</button>
        ))}
      </div>
      {msg.t && <div className={`pm-msg${msg.ok ? "" : " bad"}`}><Icon name={msg.ok ? "check" : "x"} size={15} />{msg.t}</div>}
      {body()}

      {form && (
        <Modal title={form.id ? `Edit ${form.title}` : "New assessment"} onClose={() => setForm(null)} width={760}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
            <Field label="ASSESSMENT NAME" style={{ gridColumn: "1 / -1" }}><input style={{ ...inputStyle, width: "100%" }} value={form.title} onChange={setF("title")} placeholder="e.g. CPC coding fundamentals" /></Field>
            <Field label="TYPE"><select style={{ ...inputStyle, width: "100%" }} value={form.type} onChange={setF("type")} disabled={!!form.id}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="DURATION (MIN)"><input type="number" min="5" max="240" style={{ ...inputStyle, width: "100%" }} value={form.durationMin} onChange={setF("durationMin")} /></Field>
            <Field label="PASSING SCORE (%)"><input type="number" min="1" max="100" style={{ ...inputStyle, width: "100%" }} value={form.cutoffPct} onChange={setF("cutoffPct")} /></Field>
            <Field label="MAXIMUM MARKS"><input type="number" min="1" max="1000" style={{ ...inputStyle, width: "100%" }} value={form.maxMarks} onChange={setF("maxMarks")} /></Field>
            <Field label="TOTAL ATTEMPTS ALLOWED (1-5)"><input type="number" min="1" max="5" style={{ ...inputStyle, width: "100%" }} value={form.maxAttempts} onChange={setF("maxAttempts")} disabled={!form.retakeAllowed} /></Field>
            <Field label="OPTIONS"><div style={{ display: "grid", gap: 6, fontSize: 13, paddingTop: 4 }}>
              <label><input type="checkbox" checked={form.active} onChange={setF("active")} /> Active (can be allocated)</label>
              <label><input type="checkbox" checked={form.retakeAllowed} onChange={setF("retakeAllowed")} /> Allow retake requests</label>
            </div></Field>
            <Field label="DESCRIPTION" style={{ gridColumn: "1 / -1" }}><input style={{ ...inputStyle, width: "100%" }} value={form.description} onChange={setF("description")} placeholder="Shown to the recruiter, not the candidate" /></Field>
          </div>
          {(form.type === "technical" || form.questions.length > 0) && (
            <div style={{ marginTop: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span className="hx-label" style={{ margin: 0 }}>QUESTIONS ({form.questions.length})</span>
                <button type="button" className="ac-btn" onClick={() => setForm({ ...form, questions: [...form.questions, blankQ()] })}><Icon name="plus" size={13} /> Add question</button>
              </div>
              {form.questions.map((qq, i) => (
                <div key={i} style={{ border: "1px solid #EDE5D4", borderRadius: 12, padding: 12, marginBottom: 10, background: "#FAF7F2" }}>
                  <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                    <b style={{ fontSize: 12, paddingTop: 8 }}>{i + 1}.</b>
                    <input style={{ ...inputStyle, flex: 1 }} value={qq.question} onChange={(e) => setQ_(i, "question", e.target.value)} placeholder="Question" />
                    <input style={{ ...inputStyle, width: 120 }} value={qq.topic} onChange={(e) => setQ_(i, "topic", e.target.value)} placeholder="Topic" />
                    <button type="button" className="ac-btn" onClick={() => setForm({ ...form, questions: form.questions.filter((_, n) => n !== i) })} aria-label="Remove question"><Icon name="x" size={13} /></button>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 150px", gap: 8 }}>
                    <textarea style={{ ...inputStyle, minHeight: 74 }} value={qq.optionsText} onChange={(e) => setQ_(i, "optionsText", e.target.value)} placeholder={"One answer option per line (2 to 6)"} />
                    <Field label="CORRECT OPTION #"><input type="number" min="1" max="6" style={{ ...inputStyle, width: "100%" }} value={Number(qq.correct) + 1} onChange={(e) => setQ_(i, "correct", Math.max(0, Number(e.target.value) - 1))} /></Field>
                  </div>
                </div>
              ))}
            </div>
          )}
          {form.type !== "technical" && form.questions.length === 0 && <div className="pm-note"><Icon name="list" size={16} />{TYPE_HINT[form.type]} Enter each candidate&apos;s score from the Results list, or from your integration.</div>}
          <div style={{ marginTop: 16, display: "flex", gap: 10 }}><Btn disabled={busy} onClick={save}>{form.id ? "Save changes" : "Create assessment"}</Btn><Btn kind="ghost" onClick={() => setForm(null)}>Cancel</Btn></div>
        </Modal>
      )}

      {decide && (
        <Modal title={decide.action === "approve" ? "Approve retake" : "Decline retake"} onClose={() => setDecide(null)} width={480}>
          <div style={{ fontSize: 13, marginBottom: 12 }}><b>{decide.row.candidate}</b> · {decide.row.assessment} · last score {decide.row.percentage}% (attempt {decide.row.attempts})</div>
          {decide.action === "approve" && <Field label="RETAKE DEADLINE"><input type="datetime-local" style={{ ...inputStyle, width: "100%" }} value={decide.deadline} onChange={(e) => setDecide({ ...decide, deadline: e.target.value })} /></Field>}
          <Field label="NOTE TO CANDIDATE (OPTIONAL)" style={{ marginTop: 10 }}><input style={{ ...inputStyle, width: "100%" }} value={decide.note} onChange={(e) => setDecide({ ...decide, note: e.target.value })} /></Field>
          <div style={{ marginTop: 16, display: "flex", gap: 10 }}><Btn disabled={busy} kind={decide.action === "approve" ? "navy" : "red"} onClick={submitDecision}>{decide.action === "approve" ? "Approve and notify" : "Decline and notify"}</Btn><Btn kind="ghost" onClick={() => setDecide(null)}>Cancel</Btn></div>
        </Modal>
      )}
    </>
  );
}
