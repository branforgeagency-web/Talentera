import React, { useCallback, useEffect, useMemo, useState } from "react";
import companyApi from "../../api/companyClient";
import { useCompanyAuth } from "../../context/CompanyAuthContext.jsx";
import { Btn, Field, Modal, Pill, inputStyle, fmtDate } from "./hiringUi.jsx";
import PanelAllocation from "./PanelAllocation.jsx";
import PanelInterviewerPicker from "./PanelInterviewerPicker.jsx";
import PanelExcelUpload from "./PanelExcelUpload.jsx";
import Icon from "../icons/Icon.jsx";
import "../../styles/companyMain.css";

const SECTIONS = [
  ["members", "All Panel Members", "users"],
  ["register", "Panel Member Registration", "userplus"],
  ["allocation", "Candidate Allocation", "list"],
  ["scheduling", "Interview Scheduling", "calendar"],
  ["pending", "Pending Evaluations", "clock"],
  ["completed", "Completed Evaluations", "check"],
  ["performance", "Panel Performance", "trending"],
];
const ROLES = ["HR", "Technical", "Assessment"];
const ROUND_LABEL = { technical: "Technical", hr: "HR", custom: "Extra rounds" };
const REC = { advance: ["Recommends next round", "#DCFCE7", "#166534"], hold: ["Hold", "#FEF3C7", "#92400E"], reject: ["Reject", "#FEE2E2", "#B91C1C"] };
const blank = { name: "", email: "", mobile: "", designation: "", responsibility: "Technical", rounds: ["technical"], expertise: "", availability: "", interviewLimit: "", branch: "Head office", password: "" };
const genPassword = () => { const c = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"; let o = ""; for (let i = 0; i < 10; i += 1) o += c[Math.floor(Math.random() * c.length)]; return `${o}7`; };
const typeOf = (m) => (m.rounds?.length ? m.rounds.map((r) => ROUND_LABEL[r] || r).join(" + ") : "Any round");

function Empty({ children }) { return <div className="ac-empty">{children}</div>; }
function Head({ title, hint, right }) {
  return <div className="ro-h" style={{ margin: "0 0 12px" }}><h2>{title}</h2>{hint && <span>{hint}</span>}<div className="ro-line" />{right}</div>;
}

function MemberForm({ value, onChange, isNew }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  const toggleRound = (r) => onChange({ ...value, rounds: value.rounds.includes(r) ? value.rounds.filter((x) => x !== r) : [...value.rounds, r] });
  const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 };
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={grid}>
        <Field label="NAME"><input style={{ ...inputStyle, width: "100%" }} value={value.name} onChange={set("name")} placeholder="Panel member name" /></Field>
        <Field label="EMAIL"><input style={{ ...inputStyle, width: "100%" }} type="email" value={value.email} onChange={set("email")} placeholder="name@company.com" />{!isNew && value.oldEmail && value.email.trim().toLowerCase() !== value.oldEmail.toLowerCase() && <div style={{ fontSize: 11.5, color: "#92400E", marginTop: 5, lineHeight: 1.4 }}>This is their login ID. They must log in with the new email, and their password stays the same.</div>}</Field>
        <Field label="CONTACT NUMBER"><input style={{ ...inputStyle, width: "100%" }} value={value.mobile} onChange={set("mobile")} placeholder="Mobile" /></Field>
        <Field label="DESIGNATION"><input style={{ ...inputStyle, width: "100%" }} value={value.designation} onChange={set("designation")} placeholder="e.g. Senior Medical Coder" /></Field>
      </div>
      <div style={grid}>
        <Field label="ASSIGN ROLE">
          <select style={{ ...inputStyle, width: "100%" }} value={value.responsibility} onChange={set("responsibility")}>
            {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            {value.responsibility && !ROLES.includes(value.responsibility) && <option value={value.responsibility}>{value.responsibility}</option>}
          </select>
          {/assess/i.test(value.responsibility || "") && <div style={{ fontSize: 11.5, color: "#475569", marginTop: 6, lineHeight: 1.4 }}>Assessment members open an <b>Assessments</b> tab in their login. They review submitted assessment results and sign them off. Tick a round only if they should also interview.</div>}
        </Field>
        <Field label="ASSIGN INTERVIEW ROUNDS (one member can take several)">
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {["technical", "hr", "custom"].map((r) => (
              <button key={r} type="button" onClick={() => toggleRound(r)} className={`ac-ptab${value.rounds.includes(r) ? " on" : ""}`}>{ROUND_LABEL[r]}</button>
            ))}
          </div>
        </Field>
        <Field label="EXPERTISE"><input style={{ ...inputStyle, width: "100%" }} value={value.expertise} onChange={set("expertise")} placeholder="e.g. Inpatient coding, audit" /></Field>
        <Field label="AVAILABILITY"><input style={{ ...inputStyle, width: "100%" }} value={value.availability} onChange={set("availability")} placeholder="e.g. Mon-Fri, 10am-6pm" /></Field>
        <Field label="MAX INTERVIEWS (0 = no limit)"><input style={{ ...inputStyle, width: "100%" }} type="number" min="0" value={value.interviewLimit} onChange={set("interviewLimit")} /></Field>
        {isNew && <Field label="BRANCH / LOCATION"><input style={{ ...inputStyle, width: "100%" }} value={value.branch} onChange={set("branch")} /></Field>}
      </div>
      {isNew && (
        <Field label="LOGIN PASSWORD (min 8 characters, sent to the member)">
          <div style={{ display: "flex", gap: 8 }}>
            <input style={{ ...inputStyle, flex: 1 }} value={value.password} onChange={set("password")} placeholder="Set a password" />
            <Btn small kind="ghost" onClick={() => onChange({ ...value, password: genPassword() })}>Generate</Btn>
          </div>
        </Field>
      )}
    </div>
  );
}

const payloadOf = (v) => ({ name: v.name.trim(), mobile: v.mobile.trim(), designation: v.designation.trim(), responsibility: v.responsibility, rounds: v.rounds, expertise: v.expertise.trim(), availability: v.availability.trim(), interviewLimit: Number(v.interviewLimit) || 0 });

export default function PanelMembers({ onOpenHiring }) {
  const { company } = useCompanyAuth();
  const [sec, setSec] = useState("members");
  const [team, setTeam] = useState([]);
  const [dash, setDash] = useState({ members: [], candidates: [] });
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState({ t: "", ok: true });
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null);
  const [form, setForm] = useState(blank);
  const [focus, setFocus] = useState("");
  const [fMember, setFMember] = useState("");
  const [fRound, setFRound] = useState("");
  const [fRec, setFRec] = useState("");
  const [sched, setSched] = useState(null);
  const [asm, setAsm] = useState([]);

  const load = useCallback(async () => {
    const [t, d, a] = await Promise.allSettled([companyApi.get("/company/team"), companyApi.get("/company/hiring/members/dashboard"), companyApi.get("/company/hiring/assessments/results")]);
    if (a.status === "fulfilled") setAsm(a.value.data.rows || []);
    if (t.status === "fulfilled") setTeam((t.value.data.users || []).filter((u) => u.role === "panel_member"));
    if (d.status === "fulfilled") setDash(d.value.data);
    setLoaded(true);
  }, []);
  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => Object.fromEntries((dash.members || []).map((m) => [m.id, m])), [dash]);
  const members = team.map((u) => ({ ...u, id: String(u._id), s: stats[String(u._id)] || {} }));
  const rows = dash.candidates || [];
  const say = (t, ok = true) => { setMsg({ t, ok }); if (ok) setTimeout(() => setMsg((m) => (m.t === t ? { t: "", ok: true } : m)), 5000); };
  const run = async (fn, okMsg) => {
    setBusy(true);
    try { const r = await fn(); await load(); if (okMsg) say(typeof okMsg === "function" ? okMsg(r) : okMsg); return true; }
    catch (e) { say(e.response?.data?.message || "Something went wrong. Please try again.", false); return false; }
    finally { setBusy(false); }
  };

  const register = async () => {
    if (!form.name.trim() || !form.email.trim()) return say("Enter the name and email.", false);
    if (form.password.length < 8) return say("Password must be at least 8 characters.", false);
    const ok = await run(() => companyApi.post("/company/team", { ...payloadOf(form), email: form.email.trim(), branch: form.branch.trim() || "Head office", password: form.password, role: "panel_member" }), "Panel member registered. Login details were sent by email and SMS.");
    if (ok) { setForm(blank); setSec("members"); }
  };
  const saveEdit = async () => {
    if (!edit.name.trim()) return say("Name cannot be empty.", false);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(edit.email.trim())) return say("Enter a valid email address.", false);
    const ok = await run(() => companyApi.put(`/company/team/${edit.id}`, { ...payloadOf(edit), email: edit.email.trim() }), (r) => r.data?.message || "Details updated.");
    if (ok) setEdit(null);
  };
  const toggle = (m) => run(() => companyApi.put(`/company/team/${m.id}`, { active: m.active === false }), m.active === false ? `${m.name} can log in again.` : `${m.name} was deactivated. Their pending interviews returned to the allocation list.`);

  const submitSchedule = async () => {
    const f = sched; const r = f.r; const sl = r.slot;
    if (!f.at) return say("Choose the interview date and time.", false);
    const iso = new Date(f.at).toISOString();
    if (new Date(iso) <= new Date()) return say("The interview must be in the future.", false);
    if (f.mode === "virtual" && !/^https?:\/\/\S+$/i.test(f.link.trim())) return say("Paste the meeting link starting with https://", false);
    let call;
    if (r.activeRound === "hr") call = () => companyApi.post(`/company/hiring/applications/${r.id}/hr-schedule`, { mode: f.mode, type: f.hrType, scheduledAt: iso, meetingLink: f.mode === "virtual" ? f.link.trim() : "", phone: f.mode === "telephonic" ? f.phone.trim() : "", address: f.mode === "offline" ? f.address.trim() : "" });
    else if (sl.booked) call = () => companyApi.put(`/company/hiring/applications/${r.id}/technical-reschedule`, { scheduledAt: iso, mode: f.mode === "offline" ? "offline" : "virtual", meetingLink: f.link.trim(), address: f.mode === "offline" ? f.address.trim() : "" });
    else call = () => companyApi.post("/company/hiring/technical/allocate", { applicationIds: [r.id], mode: f.mode === "offline" ? "offline" : "virtual", scheduledAt: iso, meetingLink: f.link.trim() });
    const ok = await run(call, `${r.name}'s ${ROUND_LABEL[r.activeRound].toLowerCase()} interview is set for ${fmtDate(iso)}. The candidate has been notified.`);
    if (ok) setSched(null);
  };
  const markEvaluated = (x) => run(() => companyApi.post(`/company/hiring/applications/${x.applicationId}/exam-review`, { action: "confirm" }), "Assessment marked as evaluated.");

  const asmPending = asm.filter((x) => x.evaluation === "Pending evaluation");
  const asmDone = asm.filter((x) => x.evaluation === "Evaluated");
  const evalMembers = members.filter((m) => m.active !== false && /assess/i.test(m.responsibility || "")).map((m) => m.name);
  const nameOf = (id) => members.find((m) => m.id === id)?.name || "";
  const body = () => {
    if (!loaded) return <Empty>Loading panel members…</Empty>;
    switch (sec) {
      case "register": return (
        <div className="ro-dark" style={{ background: "#fff", color: "#0A1F3D", border: "1px solid #EDE5D4" }}>
          <PanelExcelUpload onDone={load} />
          <Head title="Register a new interviewer" hint={`${members.length} OF 10 ADDED`} />
          <p style={{ color: "#64748B", fontSize: 13, margin: "0 0 14px" }}>Add the 5-6 interviewers for this company and define what each of them handles. A member can take more than one round.</p>
          <MemberForm value={form} onChange={setForm} isNew />
          <div style={{ marginTop: 16, display: "flex", gap: 10 }}>
            <Btn disabled={busy} onClick={register}>Register panel member</Btn>
            <Btn kind="ghost" onClick={() => setForm(blank)}>Clear</Btn>
          </div>
        </div>
      );
      case "allocation": return <PanelAllocation />;
      case "scheduling": {
        const inRound = rows.filter((r) => r.activeRound && r.slot);
        const needs = inRound.filter((r) => !r.slot.booked);
        const booked = inRound.filter((r) => r.slot.booked).sort((a, b) => String(a.slot.at).localeCompare(String(b.slot.at)));
        const past = rows.flatMap((r) => (r.schedule || []).filter((x) => x.round !== r.activeRound).map((x) => ({ ...x, r }))).sort((a, b) => String(b.at).localeCompare(String(a.at)));
        const now = Date.now();
        const open = (r) => {
          const sl = r.slot;
          const at = sl.at ? new Date(new Date(sl.at).getTime() - new Date(sl.at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
          setSched({ r, mode: sl.mode || "virtual", at, link: sl.meetingLink || "", phone: sl.phone || "", address: sl.address || dash.officeAddress || "", hrType: sl.hrType || "standard" });
        };
        const tbl = (list, action) => (
          <div className="pm-table"><table>
            <thead><tr><th>Date &amp; time</th><th>Candidate</th><th>Job</th><th>Round</th><th>Interviewers</th><th>Mode</th><th /></tr></thead>
            <tbody>{list.map((r) => (
              <tr key={r.id}>
                <td>{r.slot.booked ? <><b>{fmtDate(r.slot.at)}</b><div><Pill bg={new Date(r.slot.at).getTime() < now ? "#F1F5F9" : "#DCFCE7"} color={new Date(r.slot.at).getTime() < now ? "#475569" : "#166534"}>{new Date(r.slot.at).getTime() < now ? "Past" : "Upcoming"}</Pill></div>{r.slot.rescheduleRequest?.status === "pending" && <div style={{ marginTop: 4 }}><Pill bg="#FEF3C7" color="#92400E">Reschedule requested: {r.slot.rescheduleRequest.reason}</Pill></div>}</> : <span style={{ color: "#B45309", fontWeight: 800 }}>Not scheduled</span>}</td>
                <td><b>{r.name}</b><div className="ac-code">{r.code}</div></td>
                <td>{r.jobTitle || "—"}</td>
                <td><Pill bg="#EEF2FF" color="#3730A3">{ROUND_LABEL[r.activeRound]}</Pill></td>
                <td>{(r.interviewers || []).join(", ") || "—"}</td>
                <td>{r.slot.mode ? ({ virtual: "Virtual", offline: "In person", telephonic: "Telephonic" }[r.slot.mode] || r.slot.mode) : "—"}</td>
                <td>{r.slot.locked ? <span style={{ color: "#94A3B8", fontSize: 12 }}>Interview started</span> : <button type="button" className="ac-btn pri" onClick={() => open(r)}><Icon name="calendar" size={13} /> {action}</button>}</td>
              </tr>))}</tbody>
          </table></div>
        );
        return (
          <>
            <Head title="Interview scheduling" hint={`${needs.length} NEED A DATE · ${booked.length} BOOKED`} right={onOpenHiring && <button type="button" className="ro-go-link" onClick={() => onOpenHiring("technical")}>Bulk scheduling in Hiring Flow <Icon name="arrow" size={14} /></button>} />
            <h4 className="pm-sub">Waiting for a date</h4>
            {needs.length === 0 ? <Empty>Every candidate in an interview round has a date.</Empty> : tbl(needs, "Set date")}
            <h4 className="pm-sub" style={{ marginTop: 22 }}>Scheduled interviews</h4>
            {booked.length === 0 ? <Empty>No interviews are booked yet.</Empty> : tbl(booked, "Reschedule")}
            {past.length > 0 && (
              <>
                <h4 className="pm-sub" style={{ marginTop: 22 }}>Earlier rounds</h4>
                <div className="pm-table"><table>
                  <thead><tr><th>Date &amp; time</th><th>Candidate</th><th>Round</th><th>Interviewers</th></tr></thead>
                  <tbody>{past.map((x, i) => <tr key={`${x.r.id}-${x.round}-${i}`}><td>{fmtDate(x.at)}</td><td><b>{x.r.name}</b><div className="ac-code">{x.r.code}</div></td><td><Pill bg="#EEF2FF" color="#3730A3">{ROUND_LABEL[x.round]}</Pill></td><td>{(x.interviewers || []).join(", ") || "—"}</td></tr>)}</tbody>
                </table></div>
              </>
            )}
          </>
        );
      }
      case "pending": {
        const list = rows.filter((r) => r.pendingMembers?.length && (!fMember || r.pendingMembers.includes(nameOf(fMember))) && (!fRound || r.activeRound === fRound));
        return (
          <>
            <Head title="Pending evaluations" hint={`${list.length} WAITING`} />
            <div className="pm-filters">
              <select style={inputStyle} value={fMember} onChange={(e) => setFMember(e.target.value)}><option value="">All panel members</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
              <select style={inputStyle} value={fRound} onChange={(e) => setFRound(e.target.value)}><option value="">All rounds</option><option value="technical">Technical</option><option value="hr">HR</option></select>
            </div>
            {list.length === 0 ? <Empty>No evaluations are pending. Everyone allocated has submitted feedback.</Empty> : (
              <div className="pm-table"><table>
                <thead><tr><th>Candidate</th><th>Job</th><th>Round</th><th>Waiting on</th><th>Interview date</th></tr></thead>
                <tbody>{list.map((r) => (
                  <tr key={r.id}><td><b>{r.name}</b><div className="ac-code">{r.code}</div></td><td>{r.jobTitle || "—"}</td>
                    <td><Pill bg="#EEF2FF" color="#3730A3">{ROUND_LABEL[r.activeRound]}</Pill></td>
                    <td>{r.pendingMembers.map((n) => <Pill key={n} bg="#FEF3C7" color="#92400E">{n}</Pill>)}</td>
                    <td>{(r.schedule || []).find((s) => s.round === r.activeRound) ? fmtDate(r.schedule.find((s) => s.round === r.activeRound).at) : "Not scheduled"}</td></tr>
                ))}</tbody>
              </table></div>
            )}
            <h4 className="pm-sub" style={{ marginTop: 22 }}>Assessment evaluations{evalMembers.length ? ` · handled by ${evalMembers.join(", ")}` : ""}</h4>
            {asmPending.length === 0 ? <Empty>No submitted assessments are waiting to be evaluated.</Empty> : (
              <div className="pm-table"><table>
                <thead><tr><th>Candidate</th><th>Assessment</th><th>Score</th><th>Result</th><th>Submitted</th><th /></tr></thead>
                <tbody>{asmPending.map((x) => (
                  <tr key={x.applicationId}><td><b>{x.candidate}</b></td><td>{x.assessment}</td><td>{x.percentage != null ? `${x.percentage}%` : "—"}</td>
                    <td><Pill bg={x.result === "Passed" ? "#DCFCE7" : "#FEE2E2"} color={x.result === "Passed" ? "#166534" : "#B91C1C"}>{x.result}</Pill></td><td>{fmtDate(x.completedAt)}</td>
                    <td><button type="button" className="ac-btn pri" disabled={busy} onClick={() => markEvaluated(x)}><Icon name="check" size={13} /> Mark evaluated</button></td></tr>))}</tbody>
              </table></div>
            )}
          </>
        );
      }
      case "completed": {
        const all = rows.flatMap((r) => (r.recommendations || []).map((x) => ({ ...x, r })));
        const list = all.filter((x) => (!fMember || x.member === nameOf(fMember)) && (!fRound || x.round === fRound) && (!fRec || x.recommendation === fRec));
        return (
          <>
            <Head title="Completed evaluations" hint={`${list.length} SUBMITTED`} />
            <div className="pm-filters">
              <select style={inputStyle} value={fMember} onChange={(e) => setFMember(e.target.value)}><option value="">All panel members</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
              <select style={inputStyle} value={fRound} onChange={(e) => setFRound(e.target.value)}><option value="">All rounds</option><option value="technical">Technical</option><option value="hr">HR</option></select>
              <select style={inputStyle} value={fRec} onChange={(e) => setFRec(e.target.value)}><option value="">All recommendations</option><option value="advance">Recommends next round</option><option value="hold">Hold</option><option value="reject">Reject</option></select>
            </div>
            {list.length === 0 ? <Empty>No completed evaluations match.</Empty> : (
              <div className="pm-table"><table>
                <thead><tr><th>Candidate</th><th>Round</th><th>Evaluated by</th><th>Score</th><th>Recommendation</th><th>Reason</th></tr></thead>
                <tbody>{list.map((x, i) => { const [l, bg, c] = REC[x.recommendation] || [x.recommendation || "—", "#F1F5F9", "#334155"]; return (
                  <tr key={`${x.r.id}-${i}`}><td><b>{x.r.name}</b><div className="ac-code">{x.r.code}</div></td>
                    <td><Pill bg="#EEF2FF" color="#3730A3">{ROUND_LABEL[x.round] || x.round}</Pill></td><td>{x.member}</td>
                    <td>{x.pct != null ? `${x.pct}%` : "—"}</td><td><Pill bg={bg} color={c}>{l}</Pill>{x.final && <Pill bg="#FEF3C7" color="#92400E">Final shortlist</Pill>}</td>
                    <td style={{ maxWidth: 280 }}>{x.reason || "—"}</td></tr>); })}</tbody>
              </table></div>
            )}
            <h4 className="pm-sub" style={{ marginTop: 22 }}>Assessment evaluations</h4>
            {asmDone.length === 0 ? <Empty>No assessment has been evaluated yet.</Empty> : (
              <div className="pm-table"><table>
                <thead><tr><th>Candidate</th><th>Assessment</th><th>Score</th><th>Evaluated by</th><th>On</th><th>Remarks</th></tr></thead>
                <tbody>{asmDone.map((x) => (
                  <tr key={x.applicationId}><td><b>{x.candidate}</b></td><td>{x.assessment}</td><td>{x.percentage != null ? `${x.percentage}%` : "—"} <Pill bg={x.result === "Passed" ? "#DCFCE7" : "#FEE2E2"} color={x.result === "Passed" ? "#166534" : "#B91C1C"}>{x.result}</Pill></td>
                    <td>{x.evaluatedBy || "—"}</td><td>{fmtDate(x.evaluatedAt)}</td><td style={{ maxWidth: 240 }}>{x.remarks || "—"}</td></tr>))}</tbody>
              </table></div>
            )}
          </>
        );
      }
      case "performance": {
        const list = members.filter((m) => !focus || m.id === focus);
        return (
          <>
            <Head title="Panel performance" hint="CONDUCTED VS PENDING" />
            <div className="pm-filters">
              <select style={inputStyle} value={focus} onChange={(e) => setFocus(e.target.value)}><option value="">All panel members</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
            </div>
            {list.length === 0 ? <Empty>No panel members yet.</Empty> : (
              <div className="pm-perf">{list.map((m) => {
                const s = m.s; const done = s.interviewsConducted || 0; const pend = s.interviewsPending || 0; const pct = done + pend ? Math.round((done / (done + pend)) * 100) : 0; const rec = s.recommendations || {};
                return (
                  <div key={m.id} className="ro-kpi" style={{ "--c": "#0A1F3D", padding: 18 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}><b style={{ fontSize: 15, margin: 0, fontFamily: "inherit", letterSpacing: 0, color: "#0A1F3D" }}>{m.name}</b><span className="ac-code">{m.memberCode}</span></div>
                    <div className="pm-stats">
                      <div><b>{s.allocated || 0}</b><small>ALLOCATED</small></div><div><b>{done}</b><small>CONDUCTED</small></div><div><b>{pend}</b><small>PENDING</small></div><div><b>{s.candidatesCompleted || 0}</b><small>CANDIDATES DONE</small></div>
                    </div>
                    <div style={{ fontSize: 11.5, color: "#64748B", margin: "10px 0 4px" }}>Evaluation completion · {pct}%</div>
                    <div className="ro-bar"><i style={{ width: `${pct}%`, background: "#15803D" }} /></div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                      <Pill bg="#DCFCE7" color="#166534">{rec.advance || 0} advance</Pill><Pill bg="#FEF3C7" color="#92400E">{rec.hold || 0} hold</Pill><Pill bg="#FEE2E2" color="#B91C1C">{rec.reject || 0} reject</Pill>
                    </div>
                  </div>
                );
              })}</div>
            )}
          </>
        );
      }
      default: return (
        <>
          <Head title="All panel members" hint={`${members.length} OF 10`} right={<Btn small kind="gold" onClick={() => setSec("register")}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Icon name="plus" size={14} />Add panel member</span></Btn>} />
          {members.length === 0 ? <Empty>No panel members yet. Use Panel Member Registration to add your interviewers.</Empty> : (
            <div className="pm-cards">{members.map((m) => {
              const off = m.active === false;
              return (
                <div key={m.id} className={`pm-card${off ? " off" : ""}`}>
                  <div className="pm-top">
                    <div className="ac-av">{String(m.name || "?").charAt(0).toUpperCase()}</div>
                    <div style={{ minWidth: 0, flex: 1 }}><div className="ac-name">{m.name}</div><span className="ac-code">{m.memberCode}</span></div>
                    <Pill bg={off ? "#FEE2E2" : "#DCFCE7"} color={off ? "#B91C1C" : "#166534"}>{off ? "Deactivated" : "Active"}</Pill>
                  </div>
                  <dl className="pm-dl">
                    <div><dt>Company</dt><dd>{company?.companyName || "—"}</dd></div>
                    <div><dt>Email</dt><dd>{m.email}</dd></div>
                    <div><dt>Mobile</dt><dd>{m.mobile || "—"}</dd></div>
                    <div><dt>Designation</dt><dd>{m.designation || "—"}</dd></div>
                    <div><dt>Role</dt><dd>{m.responsibility || "Not set"}</dd></div>
                    <div><dt>Interview type</dt><dd>{typeOf(m)}</dd></div>
                    <div><dt>Expertise</dt><dd>{m.expertise || "—"}</dd></div>
                    <div><dt>Availability</dt><dd>{m.availability || "—"}</dd></div>
                  </dl>
                  <div className="pm-mini"><span><b>{m.s.allocated || 0}</b> allocated</span><span><b>{m.s.interviewsConducted || 0}</b> conducted</span><span><b>{m.s.interviewsPending || 0}</b> pending</span></div>
                  <div className="ac-act" style={{ justifyContent: "flex-start", marginTop: 12 }}>
                    <button type="button" className="ac-btn" onClick={() => { setMsg({ t: "", ok: true }); setEdit({ id: m.id, name: m.name, email: m.email, oldEmail: m.email, mobile: m.mobile || "", designation: m.designation || "", responsibility: m.responsibility || "Technical", rounds: m.rounds || [], expertise: m.expertise || "", availability: m.availability || "", interviewLimit: m.interviewLimit || "" }); }}><Icon name="edit" size={13} /> Edit</button>
                    <button type="button" className="ac-btn" onClick={() => toggle(m)} disabled={busy}><Icon name="power" size={13} /> {off ? "Activate" : "Deactivate"}</button>
                    <button type="button" className="ac-btn pri" onClick={() => { setFocus(m.id); setSec("performance"); }}><Icon name="trending" size={13} /> View performance</button>
                  </div>
                </div>
              );
            })}</div>
          )}
        </>
      );
    }
  };

  return (
    <>
      <div className="pm-nav" role="tablist">
        {SECTIONS.map(([k, label, icon]) => (
          <button key={k} type="button" className={sec === k ? "on" : ""} onClick={() => { setSec(k); if (k !== "performance") setFocus(""); }}><Icon name={icon} size={15} />{label}</button>
        ))}
      </div>
      {msg.t && <div className={`pm-msg${msg.ok ? "" : " bad"}`}><Icon name={msg.ok ? "check" : "x"} size={15} />{msg.t}</div>}
      {body()}
      {sched && (
        <Modal title={`${sched.r.slot.booked ? "Reschedule" : "Schedule"} ${ROUND_LABEL[sched.r.activeRound]} interview`} onClose={() => setSched(null)} width={560}>
          <div style={{ fontSize: 13, marginBottom: 12 }}><b>{sched.r.name}</b> <span className="ac-code">{sched.r.code}</span>{sched.r.jobTitle ? ` · ${sched.r.jobTitle}` : ""}</div>
          {(sched.r.activeRound === "technical" || sched.r.activeRound === "hr") && (
            <PanelInterviewerPicker appId={sched.r.id} stage={sched.r.activeRound} label="ALLOCATED PANEL INTERVIEWER" onChange={() => load()} />
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="MODE"><select style={{ ...inputStyle, width: "100%" }} value={sched.mode} onChange={(e) => setSched({ ...sched, mode: e.target.value })}>
              <option value="virtual">Virtual</option><option value="offline">In person</option>{sched.r.activeRound === "hr" && <option value="telephonic">Telephonic</option>}
            </select></Field>
            <Field label="DATE AND TIME"><input type="datetime-local" style={{ ...inputStyle, width: "100%" }} value={sched.at} onChange={(e) => setSched({ ...sched, at: e.target.value })} /></Field>
            {sched.mode === "virtual" && <Field label="MEETING LINK" style={{ gridColumn: "1 / -1" }}><input style={{ ...inputStyle, width: "100%" }} placeholder="https://meet.google.com/..." value={sched.link} onChange={(e) => setSched({ ...sched, link: e.target.value })} /></Field>}
            {sched.mode === "offline" && (sched.r.activeRound === "hr" || sched.r.slot.booked) && <Field label="ADDRESS" style={{ gridColumn: "1 / -1" }}><input style={{ ...inputStyle, width: "100%" }} maxLength={300} value={sched.address} onChange={(e) => setSched({ ...sched, address: e.target.value })} /></Field>}
            {sched.mode === "telephonic" && <Field label="PHONE NUMBER TO CALL" style={{ gridColumn: "1 / -1" }}><input style={{ ...inputStyle, width: "100%" }} value={sched.phone} onChange={(e) => setSched({ ...sched, phone: e.target.value })} /></Field>}
            {sched.r.activeRound === "hr" && <Field label="INTERVIEW TYPE"><select style={{ ...inputStyle, width: "100%" }} value={sched.hrType} onChange={(e) => setSched({ ...sched, hrType: e.target.value })}><option value="standard">Standard HR interview</option><option value="additional">Additional discussion</option></select></Field>}
          </div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 10 }}>{sched.r.activeRound === "technical" && !sched.r.slot.booked ? "The candidate is routed to the matching interview panel automatically. " : ""}The candidate and the interviewers are notified.</div>
          <div style={{ marginTop: 16, display: "flex", gap: 10 }}><Btn disabled={busy} onClick={submitSchedule}>{sched.r.slot.booked ? "Save new time" : "Book interview"}</Btn><Btn kind="ghost" onClick={() => setSched(null)}>Cancel</Btn></div>
        </Modal>
      )}
      {edit && (
        <Modal title={`Edit ${edit.name}`} onClose={() => setEdit(null)} width={720}>
          <MemberForm value={edit} onChange={setEdit} isNew={false} />
          {msg.t && !msg.ok && <div role="alert" style={{ marginTop: 12, color: "#B91C1C", fontSize: 13, fontWeight: 700 }}>{msg.t}</div>}
          <div style={{ marginTop: 16, display: "flex", gap: 10 }}><Btn disabled={busy} onClick={saveEdit}>Save changes</Btn><Btn kind="ghost" onClick={() => setEdit(null)}>Cancel</Btn></div>
        </Modal>
      )}
    </>
  );
}
