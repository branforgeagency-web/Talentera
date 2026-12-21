import React, { useCallback, useEffect, useRef, useState } from "react";
import companyApi from "../../api/companyClient";
import { useToast } from "../Toast.jsx";
import { Btn, Card, Field, Modal, Pill, Table, td, inputStyle, fmtDate } from "./hiringUi.jsx";
import { fetchPanelMembers } from "./panelMembersStore.js";

const REC = { advance: "Recommends next round", hold: "Hold", reject: "Reject" };
const REC_COLOR = { advance: ["#DCFCE7", "#166534"], hold: ["#FEF3C7", "#92400E"], reject: ["#FEE2E2", "#B91C1C"] };

const API = "/company/hiring";
const AFTER = [["exam", "the Assessment"], ["technical", "the Technical round"], ["hr", "the HR round"]];
const MODES = { online: "Online (video call)", offline: "In person", phone: "Phone call" };
const errMsg = (e, d) => e?.response?.data?.message || d;
const toLocalInput = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const blank = () => ({ id: "", name: "", description: "", after: "hr", mode: "online", durationMin: 30, cutoffPct: 60, enabled: true });

/** Download a Word or PDF file the server merged for a candidate (base64 in the JSON). */
export function downloadDocx({ fileName, base64 }) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: /\.pdf$/i.test(fileName || "") ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
  const a = document.createElement("a");
  a.href = url; a.download = fileName || "Offer_Letter.docx";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Setup card: define the extra interview rounds, where they sit and whether they are on. */
export function ExtraRoundsSetup({ setup, act, busy }) {
  const [rows, setRows] = useState((setup?.customRounds || []).map((r) => ({ ...r })));
  useEffect(() => { setRows((setup?.customRounds || []).map((r) => ({ ...r }))); }, [setup?.customRounds]);
  const up = (i, k, v) => setRows((l) => l.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const move = (i, d) => setRows((l) => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const [panelAdd, setPanelAdd] = useState(setup?.panelCanAddRounds !== false);
  useEffect(() => { setPanelAdd(setup?.panelCanAddRounds !== false); }, [setup?.panelCanAddRounds]);
  const save = () => act(() => companyApi.put(`${API}/setup`, { panelCanAddRounds: panelAdd, customRounds: rows.map((r) => ({ ...r, durationMin: Number(r.durationMin), cutoffPct: Number(r.cutoffPct) })) }), "Extra rounds saved.");
  return (
    <Card title="Extra interview rounds" right={rows.length < 5 && <Btn small kind="ghost" onClick={() => setRows((l) => [...l, blank()])}>+ Add a round</Btn>}>
      <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 10 }}>
        Add your own rounds (for example a Managerial round or a Case study). Each one runs right after the round you choose, in the order listed here,
        and is run like an interview: you set the date, then record a score and a decision. Up to 5.
      </div>
      <label style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", marginBottom: 12, background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, cursor: "pointer" }}>
        <input type="checkbox" checked={panelAdd} onChange={(e) => setPanelAdd(e.target.checked)} style={{ marginTop: 3 }} />
        <span style={{ fontSize: 12.5, color: "#334155", lineHeight: 1.5 }}>
          <b>Let panel members add a one-off extra round for a single candidate</b> from their own dashboard. They give a reason, choose who conducts it, and you see it in the Extra rounds tab.
          Use this for exceptions; put rounds most candidates need in the list below.
        </span>
      </label>
      {rows.length === 0 && <div style={{ fontSize: 12.5, color: "#94A3B8", padding: "10px 0" }}>No extra rounds yet. Candidates go Assessment, Technical and HR only.</div>}
      {rows.map((r, i) => (
        <div key={r.id || `n${i}`} style={{ border: "1px solid #E2E8F0", borderRadius: 12, padding: 12, marginBottom: 10, background: r.enabled === false ? "#F8FAFC" : "#fff" }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            <Field label="ROUND NAME" style={{ flex: "1 1 200px" }}><input value={r.name} maxLength={60} onChange={(e) => up(i, "name", e.target.value)} placeholder="e.g. Managerial round" style={{ ...inputStyle, width: "100%" }} /></Field>
            <Field label="RUNS AFTER"><select value={r.after} onChange={(e) => up(i, "after", e.target.value)} style={inputStyle}>{AFTER.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="MODE"><select value={r.mode} onChange={(e) => up(i, "mode", e.target.value)} style={inputStyle}>{Object.entries(MODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="MINUTES"><input type="number" min="10" max="240" value={r.durationMin} onChange={(e) => up(i, "durationMin", e.target.value)} style={{ ...inputStyle, width: 80 }} /></Field>
            <Field label="PASS MARK %"><input type="number" min="1" max="100" value={r.cutoffPct} onChange={(e) => up(i, "cutoffPct", e.target.value)} style={{ ...inputStyle, width: 90 }} /></Field>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13, paddingBottom: 8 }}><input type="checkbox" checked={r.enabled !== false} onChange={(e) => up(i, "enabled", e.target.checked)} />On</label>
          </div>
          <Field label="WHAT IT COVERS (OPTIONAL)" style={{ marginTop: 8 }}><input value={r.description} maxLength={300} onChange={(e) => up(i, "description", e.target.value)} placeholder="Shown to the candidate" style={{ ...inputStyle, width: "100%" }} /></Field>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <Btn small kind="ghost" disabled={i === 0} onClick={() => move(i, -1)}>Move up</Btn>
            <Btn small kind="ghost" disabled={i === rows.length - 1} onClick={() => move(i, 1)}>Move down</Btn>
            <Btn small kind="red" onClick={() => setRows((l) => l.filter((_, j) => j !== i))}>Remove</Btn>
          </div>
        </div>
      ))}
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <Btn disabled={busy} onClick={save}>Save extra rounds</Btn>
        <span style={{ fontSize: 11.5, color: "#64748B" }}>Candidates already in a round carry on. A round with candidates in it cannot be removed; switch it off instead.</span>
      </div>
    </Card>
  );
}

/** Setup card: upload the company's own offer letter (Word or HTML with {{fields}}). */
export function OfferLetterFile() {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const load = useCallback(async () => {
    try { const r = await companyApi.get(`${API}/offer-template`); setInfo(r.data.template); setFields(r.data.fields || {}); } catch { /* shown empty */ }
  }, []);
  useEffect(() => { load(); }, [load]);
  const upload = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    const fd = new FormData();
    fd.append("offerTemplate", f);
    setBusy(true);
    try { const r = await companyApi.post(`${API}/offer-template`, fd); setInfo(r.data.template); toast("Offer letter file saved.", "✓"); }
    catch (err) { toast(errMsg(err, "Could not upload the file."), "!"); }
    finally { setBusy(false); }
  };
  const preview = async () => {
    const w = window.open("", "_blank");
    try {
      const r = await companyApi.get(`${API}/offer-template/preview`);
      if (r.data.docx || r.data.pdf) { if (w) w.close(); downloadDocx(r.data.docx || r.data.pdf); }
      else if (w) { w.document.write(r.data.html); w.document.close(); }
    } catch (err) { if (w) w.close(); toast(errMsg(err, "Could not build the preview."), "!"); }
  };
  const remove = async () => {
    setBusy(true);
    try { await companyApi.delete(`${API}/offer-template`); setInfo(null); toast("Offer letter file removed.", "✓"); }
    catch (err) { toast(errMsg(err, "Could not remove the file."), "!"); }
    finally { setBusy(false); }
  };
  return (
    <Card title="Your own offer letter file">
      <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 10 }}>
        Upload your company&apos;s offer letter as a Word (.docx), HTML or PDF file. In Word or HTML, type a field name in double curly brackets wherever a candidate&apos;s detail goes,
        for example <code>{"{{candidate_name}}"}</code>. A PDF works two ways: a fillable PDF whose form fields are named like the fields below is filled in for each candidate,
        and a plain PDF is sent as it is with an &quot;Offer details&quot; page added at the end. When HR picks &quot;My own file&quot; for an offer, each candidate gets your letter with their details. Max 1 MB (3 MB for a PDF).
      </div>
      {info ? (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
          <Pill bg="#DCFCE7" color="#166534">{info.fileName}</Pill>
          <span style={{ fontSize: 12, color: "#64748B" }}>{info.kind === "docx" ? "Word" : info.kind === "pdf" ? "PDF" : "HTML"} · {Math.round((info.size || 0) / 1024)} KB · {info.fixed ? "no fillable fields" : `uses ${(info.placeholders || []).length} field${(info.placeholders || []).length === 1 ? "" : "s"}`}</span>
          {info.fixed && <span style={{ fontSize: 12, color: "#92400E", background: "#FEF3C7", borderRadius: 6, padding: "3px 8px" }}>This PDF is sent as it is; each candidate&apos;s details are added on an extra last page.</span>}
          <Btn small kind="ghost" onClick={preview}>Preview with sample details</Btn>
          <Btn small kind="red" disabled={busy} onClick={remove}>Remove</Btn>
        </div>
      ) : <div style={{ fontSize: 12.5, color: "#94A3B8", marginBottom: 10 }}>No file uploaded. Offers use the built-in layouts.</div>}
      <input ref={fileRef} type="file" accept=".docx,.html,.htm,.pdf" onChange={upload} style={{ display: "none" }} />
      <Btn disabled={busy} onClick={() => fileRef.current && fileRef.current.click()}>{info ? "Replace the file" : "Upload offer letter file"}</Btn>
      <details style={{ marginTop: 12 }}>
        <summary style={{ cursor: "pointer", fontSize: 12.5, fontWeight: 800, color: "#0A1F3D" }}>Fields you can use</summary>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 4, marginTop: 8, fontSize: 12 }}>
          {Object.entries(fields).map(([k, l]) => <div key={k}><code>{`{{${k}}}`}</code> <span style={{ color: "#64748B" }}>{l}</span></div>)}
        </div>
      </details>
    </Card>
  );
}

/** The "Extra rounds" tab: who is in each extra round, schedule it, record the outcome. */
export default function ExtraRoundsTab({ onChanged }) {
  const toast = useToast();
  const [d, setD] = useState({ rounds: [], items: [] });
  const [loaded, setLoaded] = useState(false);
  const [sched, setSched] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const r = await companyApi.get(`${API}/custom-rounds`); setD(r.data); } catch (e) { toast(errMsg(e, "Could not load the extra rounds."), "!"); }
    setLoaded(true);
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  const done = async () => { setSched(null); setOutcome(null); await load(); if (onChanged) onChanged(); };

  if (!loaded) return <div style={{ padding: 30, color: "#64748B" }}>Loading…</div>;
  const pa = d.panelAdded || { week: 0, total: 0, byMember: [] };
  const paBar = pa.total > 0 ? (
    <div style={{ fontSize: 12.5, color: "#334155", background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8, padding: "8px 12px", marginBottom: 12 }}>
      Panel members added <b>{pa.week}</b> one-off round{pa.week === 1 ? "" : "s"} in the last 7 days ({pa.total} in total){pa.byMember.length ? `: ${pa.byMember.map((m) => `${m.name} ${m.count}`).join(", ")}` : ""}.
      If the same round keeps coming up, add it as a standard round under Setup.
    </div>
  ) : null;
  if (!d.rounds.length) return <Card title="Extra rounds"><div style={{ fontSize: 13, color: "#475569" }}>You have not added any extra interview rounds. Add them under <b>Setup → Extra interview rounds</b>.</div></Card>;
  return (
    <>
      {paBar}
      {d.rounds.map((r) => {
        const list = d.items.filter((a) => a.custom?.roundId === r.id);
        return (
          <Card key={r.id} title={`${r.name}${r.adhoc ? " (added by a panel member for one candidate)" : ""}${r.enabled === false ? " (switched off)" : ""}`} right={<Pill>{list.length} candidate{list.length === 1 ? "" : "s"}</Pill>} style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, color: "#64748B", marginBottom: 8 }}>{MODES[r.mode]} · {r.durationMin} min · pass mark {r.cutoffPct}%{r.adhoc && r.addedBy ? ` · added by ${r.addedBy}` : ""}{r.description ? ` · ${r.description}` : ""}</div>
            <Table head={["CANDIDATE", "ROLE", "INTERVIEWERS", "SCHEDULE", "PANEL FEEDBACK", "STATUS", "ACTION"]} empty="No candidates are in this round right now.">
              {list.map((a) => {
                const iv = a.custom?.interview;
                return (
                  <tr key={a.id}>
                    <td style={td}><b>{a.candidate.name}</b><div style={{ fontSize: 11, color: "#64748B" }}>{a.candidate.email}</div>{a.custom?.adhoc && a.custom?.addReason ? <div style={{ fontSize: 11, color: "#92400E", marginTop: 3 }}>Added by {a.custom.addedBy || "a panel member"}: {a.custom.addReason}</div> : null}</td>
                    <td style={td}>{a.jobTitle}</td>
                    <td style={td}>{(a.custom?.assignedMemberNames || []).length ? a.custom.assignedMemberNames.join(", ") : <span style={{ color: "#94A3B8" }}>Not assigned</span>}</td>
                    <td style={td}>{iv ? <><div>{fmtDate(iv.scheduledAt)}</div><div style={{ fontSize: 11, color: "#64748B" }}>{iv.modeLabel}</div></> : <span style={{ color: "#94A3B8" }}>Not scheduled</span>}</td>
                    <td style={td}>
                      {(a.custom?.panelScores || []).length ? (
                        <>
                          {a.custom.panelScores.map((x) => (
                            <div key={x.memberId} style={{ fontSize: 11.5, marginBottom: 3 }}>
                              <b>{x.member}</b> · {x.pct}% <Pill bg={(REC_COLOR[x.recommendation] || [])[0]} color={(REC_COLOR[x.recommendation] || [])[1]}>{REC[x.recommendation] || x.recommendation}</Pill>
                            </div>
                          ))}
                          <div style={{ fontSize: 11, color: "#64748B" }}>Average {a.custom.avgScore}%</div>
                        </>
                      ) : <span style={{ color: "#94A3B8" }}>None yet</span>}
                    </td>
                    <td style={td}><Pill bg={iv ? "#DBEAFE" : "#FEF3C7"} color={iv ? "#1D4ED8" : "#92400E"}>{iv ? "Scheduled" : "Waiting for a date"}</Pill></td>
                    <td style={td}>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                        <Btn small kind="ghost" onClick={() => setSched({ a, r })}>{iv ? "Reschedule" : "Set date"}</Btn>
                        <span style={{ fontSize: 11.5, color: iv?.avgScore != null ? "#0F172A" : "#64748B", fontWeight: iv?.avgScore != null ? 700 : 400 }}>
                          {iv?.avgScore != null ? `Panel score: ${iv.avgScore}% (view-only)` : "Evaluated by Panel Member"}
                        </span>
                        <Btn small kind="ghost" onClick={() => setOutcome({ a, r })}>Fallback outcome</Btn>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </Table>
          </Card>
        );
      })}
      {sched && <ScheduleModal {...sched} busy={busy} setBusy={setBusy} onClose={() => setSched(null)} onDone={done} toast={toast} />}
      {outcome && <OutcomeModal {...outcome} busy={busy} setBusy={setBusy} onClose={() => setOutcome(null)} onDone={done} toast={toast} />}
    </>
  );
}

function ScheduleModal({ a, r, busy, setBusy, onClose, onDone, toast }) {
  const iv = a.custom?.interview || {};
  const [f, setF] = useState({ scheduledAt: toLocalInput(iv.scheduledAt), mode: iv.mode || r.mode, meetingLink: iv.meetingLink || "", phone: iv.phone || "", location: iv.location || "" });
  const [members, setMembers] = useState([]);
  const [picked, setPicked] = useState(a.custom?.assignedMemberIds || []);
  useEffect(() => { fetchPanelMembers(false).then((d) => setMembers((d.members || []).filter((m) => m.active !== false))).catch(() => {}); }, []);
  const toggle = (id) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const save = async () => {
    if (!f.scheduledAt) { toast("Pick the date and time.", "!"); return; }
    setBusy(true);
    try {
      await companyApi.post(`${API}/applications/${a.id}/custom-schedule`, { ...f, scheduledAt: new Date(f.scheduledAt).toISOString(), assignedMemberIds: picked });
      toast("Scheduled. The candidate has been notified.", "✓");
      await onDone();
    } catch (e) { toast(errMsg(e, "Could not schedule."), "!"); } finally { setBusy(false); }
  };
  return (
    <Modal title={`${r.name} · ${a.candidate.name}`} onClose={onClose} width={520}>
      <div style={{ display: "grid", gap: 10 }}>
        <Field label="DATE AND TIME"><input type="datetime-local" value={f.scheduledAt} onChange={(e) => setF({ ...f, scheduledAt: e.target.value })} style={{ ...inputStyle, width: "100%" }} /></Field>
        <Field label="MODE"><select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })} style={{ ...inputStyle, width: "100%" }}>{Object.entries(MODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="PANEL INTERVIEWERS (THEY SCORE AND GIVE FEEDBACK FROM THEIR OWN LOGIN)">
          {members.length === 0 ? <div style={{ fontSize: 12, color: "#94A3B8" }}>No active panel members yet. Add them under Panel members.</div> : (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {members.map((m) => <label key={m.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700 }}><input type="checkbox" checked={picked.includes(m.id)} onChange={() => toggle(m.id)} />{m.name}{m.designation ? <span style={{ fontWeight: 400, color: "#64748B" }}> · {m.designation}</span> : null}</label>)}
            </div>
          )}
        </Field>
        {f.mode === "online" && <Field label="MEETING LINK (OPTIONAL IF SET IN SETUP)"><input value={f.meetingLink} onChange={(e) => setF({ ...f, meetingLink: e.target.value })} placeholder="https://" style={{ ...inputStyle, width: "100%" }} /></Field>}
        {f.mode === "phone" && <Field label="PHONE NUMBER TO CALL"><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} style={{ ...inputStyle, width: "100%" }} /></Field>}
        {f.mode === "offline" && <Field label="VENUE (OPTIONAL IF OFFICE ADDRESS IS SET)"><input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} style={{ ...inputStyle, width: "100%" }} /></Field>}
        <div style={{ display: "flex", gap: 10 }}><Btn disabled={busy} onClick={save}>Save and notify the candidate</Btn><Btn kind="ghost" onClick={onClose}>Cancel</Btn></div>
      </div>
    </Modal>
  );
}

function OutcomeModal({ a, r, busy, setBusy, onClose, onDone, toast }) {
  const panel = a.custom?.panelScores || [];
  const [f, setF] = useState({ score: a.custom?.avgScore != null && panel.length ? String(a.custom.avgScore) : "", decision: "pass", remarks: "", reason: "" });
  const below = f.score !== "" && Number(f.score) < Number(a.custom?.cutoffPct || r.cutoffPct);
  const save = async () => {
    setBusy(true);
    try {
      const res = await companyApi.post(`${API}/applications/${a.id}/custom-submit`, { ...f, score: f.score === "" ? undefined : Number(f.score) });
      toast(f.decision === "pass" ? "Passed. The candidate moves to the next round." : f.decision === "hold" ? "Candidate put on hold." : "Candidate not taken forward.", "✓");
      void res;
      await onDone();
    } catch (e) { toast(errMsg(e, "Could not save the outcome."), "!"); } finally { setBusy(false); }
  };
  return (
    <Modal title={`${r.name} outcome · ${a.candidate.name}`} onClose={onClose} width={520}>
      <div style={{ display: "grid", gap: 10 }}>
        {panel.length > 0 && (
          <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 10, fontSize: 12.5 }}>
            <b>Panel feedback</b> (average {a.custom.avgScore}% is filled in as the score; change it if you need to)
            {panel.map((x) => <div key={x.memberId} style={{ marginTop: 6 }}><b>{x.member}</b> · {x.pct}% · {REC[x.recommendation] || x.recommendation}<div style={{ color: "#475569" }}>{x.reason}{x.notes ? ` · ${x.notes}` : ""}</div></div>)}
          </div>
        )}
        <Field label={`SCORE OUT OF 100 (PASS MARK ${a.custom?.cutoffPct || r.cutoffPct})`}><input type="number" min="0" max="100" value={f.score} onChange={(e) => setF({ ...f, score: e.target.value })} style={{ ...inputStyle, width: 120 }} /></Field>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[["pass", "Pass"], ["hold", "Hold"], ["reject", "Reject"]].map(([k, l]) => <button key={k} type="button" className={`ac-ptab${f.decision === k ? " on" : ""}`} onClick={() => setF({ ...f, decision: k })}>{l}</button>)}
        </div>
        <Field label="REMARKS"><textarea rows={3} value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} style={{ ...inputStyle, width: "100%", resize: "vertical" }} /></Field>
        {f.decision === "pass" && below && <Field label="REASON FOR PASSING BELOW THE PASS MARK (AT LEAST 15 CHARACTERS)"><textarea rows={2} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} style={{ ...inputStyle, width: "100%", resize: "vertical" }} /></Field>}
        <div style={{ display: "flex", gap: 10 }}><Btn disabled={busy} onClick={save}>Save outcome</Btn><Btn kind="ghost" onClick={onClose}>Cancel</Btn></div>
      </div>
    </Modal>
  );
}
