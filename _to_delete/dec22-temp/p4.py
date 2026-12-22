def sub(path, pairs):
    s=open(path).read()
    for old,new,*n in pairs:
        want=n[0] if n else 1
        c=s.count(old)
        assert c==want, (path, c, old[:110])
        s=s.replace(old,new)
    open(path,'w').write(s)

s=open('pages/PanelInterviews.jsx').read()
# replace saveMeetingLink function
a=s.index('  const saveMeetingLink = async () => {'); b=s.index('  const [final, setFinal]')
s=s[:a]+'''  const [typeVal, setTypeVal] = useState(typeOfInterview(it.schedule));
  const [addrVal, setAddrVal] = useState(it.schedule?.office || officeAddress);
  const openSchedule = () => {
    // always start from what is saved, so an abandoned edit does not linger
    setTypeVal(typeOfInterview(it.schedule)); setAddrVal(it.schedule?.office || officeAddress);
    setLinkVal(it.schedule?.meetingLink || ""); setWhenVal(toLocalDt(it.schedule?.scheduledAt));
    setLinkMsg(""); setLinkOpen((v) => !v);
  };
  const saveSchedule = async () => {
    const problem = scheduleProblem({ type: typeVal, address: addrVal, link: linkVal, when: whenVal }, toLocalDt(it.schedule?.scheduledAt));
    if (problem) { setLinkMsg(problem); return; }
    setLinkBusy(true); setLinkMsg("");
    try {
      await companyApi.put(`/company/hiring/panel/${it.id}/schedule`, { mode: typeVal, scheduledAt: new Date(whenVal).toISOString(), ...(typeVal === "offline" ? { address: addrVal.trim() } : { meetingLink: linkVal.trim() }) });
      setLinkMsg(`${typeVal === "offline" ? "Direct Walk-in" : "Virtual"} interview saved. The student has been notified and the admin dashboard is updated.`);
      setLinkOpen(false);
      reload();
    } catch (e) {
      setLinkMsg(e.response?.data?.message || "Could not save the interview schedule.");
    } finally {
      setLinkBusy(false);
    }
  };
  const [timeBusy, setTimeBusy] = useState(false);
  const time = it.myTime;
  const timer = async (action) => {
    if (action === "end" && !window.confirm(`End the interview with ${it.candidate.name}? This records its duration.`)) return;
    setTimeBusy(true); setLinkMsg("");
    try { await companyApi.post(`/company/hiring/panel/${it.id}/${action}`); await reload(); } catch (e) { setLinkMsg(e.response?.data?.message || "Could not save the interview time."); }
    setTimeBusy(false);
  };
'''+s[b:]
# replace editor
a=s.index('      {linkOpen && it.active && (\n'); b=s.index('      {it.round === "hr" && it.active && <div style={{ marginTop: 12 }}><HrDocs')
s=s[:a]+'''      {linkOpen && it.active && (
        <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 12, marginTop: 10 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
            <label className="pd-fld"><span>INTERVIEW TYPE *</span>
              <select className="pd-input" value={typeVal} onChange={(e) => { setTypeVal(e.target.value); setLinkMsg(""); }}>
                <option value="">Select interview type</option>
                {INTERVIEW_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            {typeVal && <label className="pd-fld"><span>INTERVIEW DATE &amp; TIME *</span><input className="pd-input" type="datetime-local" value={whenVal} onChange={(e) => setWhenVal(e.target.value)} /></label>}
          </div>
          {typeVal === "offline" && <label className="pd-fld" style={{ display: "block", marginTop: 8 }}><span>ADDRESS *</span><textarea className="pd-input" rows={2} maxLength={300} value={addrVal} onChange={(e) => setAddrVal(e.target.value)} placeholder="Building, street, area, city and PIN code" /></label>}
          {typeVal === "virtual" && <label className="pd-fld" style={{ display: "block", marginTop: 8 }}><span>ZOOM LINK *</span><input className="pd-input" value={linkVal} onChange={(e) => setLinkVal(e.target.value)} placeholder="https://us04web.zoom.us/j/..." /></label>}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button type="button" className="pd-btn gold sm" disabled={linkBusy || !typeVal} onClick={saveSchedule}>{linkBusy ? "Saving…" : "Save & notify student"}</button>
            <button type="button" className="pd-btn ghost sm" disabled={linkBusy} onClick={() => setLinkOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
'''+s[b:]
open('pages/PanelInterviews.jsx','w').write(s)

sub('pages/PanelInterviews.jsx',[
('import { isOverdue, waLink } from "../utils/panelOverdue";','import { isOverdue, waLink } from "../utils/panelOverdue";\nimport { INTERVIEW_TYPES, fmtMinutes, scheduleProblem, typeOfInterview } from "../utils/interviewType";'),
('const MODE = { virtual: "Virtual", offline: "Walk-in", telephonic: "Telephonic" };','const MODE = { virtual: "Virtual", online: "Virtual", offline: "Direct Walk-in", telephonic: "Telephonic", phone: "Telephonic" };'),
('canAddRound = true, reload })','canAddRound = true, officeAddress = "", reload })'),
('{linkMsg.startsWith("Meeting link saved") ? "ok" : "bad"}','{linkMsg.includes("interview saved") ? "ok" : "bad"}') if False else ('linkMsg.startsWith("Meeting link saved")','linkMsg.includes("interview saved")'),
(') : (it.active ? <span className="pd-muted">No Zoom link set yet</span> : null)}\n          {s.office && <div>{s.office}</div>}',
 ') : (it.active && !s.office ? <span className="pd-muted">Interview type not set yet</span> : null)}\n          {s.office && <div style={{ maxWidth: 260, overflowWrap: "anywhere" }}>{s.office}</div>}'),
('{it.active && <button type="button" className="pd-btn ghost sm" onClick={() => { setLinkOpen((v) => !v); setLinkMsg(""); }}>{linkOpen ? "Hide Zoom link" : s.meetingLink ? "Edit Zoom link" : "+ Add Zoom link"}</button>}',
 '''{it.active && <button type="button" className="pd-btn ghost sm" onClick={openSchedule}>{linkOpen ? "Hide interview type" : s.meetingLink || s.office ? "Edit interview type" : "+ Set interview type"}</button>}
        {it.active && !fb && (!time || time.status !== "timed") && !time?.endedAt && <button type="button" className="pd-btn ghost sm" disabled={timeBusy} onClick={() => timer(time ? "end" : "start")}>{time ? "End interview" : "Start interview"}</button>}
        {time?.minutes != null ? <span className="pd-muted">Duration: <b>{fmtMinutes(time.minutes)}</b></span> : time && !time.endedAt ? <span className="pd-muted">Started {timeOf(time.startedAt)}</span> : null}'''),
('  const [fStatus, setFStatus] = useState("");\n','  const [fStatus, setFStatus] = useState("");\n  const [fType, setFType] = useState("");\n'),
('    && (!fRole || i.jobId === fRole)\n','    && (!fRole || i.jobId === fRole)\n    && (!fType || typeOfInterview(i.schedule) === fType)\n'),
('<option value="rejected">Rejected</option></select>\n    </div>','<option value="rejected">Rejected</option></select>\n      <select aria-label="Interview type" value={fType} onChange={(e) => setFType(e.target.value)} style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}><option value="">All interview types</option>{INTERVIEW_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>\n    </div>'),
('canAddRound={data?.canAddRounds !== false} reload={load}','canAddRound={data?.canAddRounds !== false} officeAddress={data?.officeAddress || ""} reload={load}'),
('    companyApi.get("/company/hiring/panel/my-interviews").then((r) => setData(r.data)).catch((e) => setErr(e.response?.data?.message || "Could not load your interviews."));\n    loadNotes();',
 '    loadNotes();\n    return companyApi.get("/company/hiring/panel/my-interviews").then((r) => setData(r.data)).catch((e) => setErr(e.response?.data?.message || "Could not load your interviews."));'),
])

sub('components/hiring/AdminMonitor.jsx',[
('import { downloadDocx } from "./ExtraRounds.jsx";','import { downloadDocx } from "./ExtraRounds.jsx";\nimport InterviewDurations, { DurationText } from "./InterviewDurations.jsx";'),
('      <Card title={`Candidate-wise results','      <InterviewDurations rows={d.interviewTimes} summary={d.interviewTimeSummary} />\n\n      <Card title={`Candidate-wise results'),
('          <div style={sec}>PANEL RECOMMENDATIONS</div>','''          <div style={sec}>INTERVIEW DURATION</div>
          {(d.interviewTimes || []).length === 0 ? <div style={{ color: "#94A3B8" }}>No interviews yet.</div> : d.interviewTimes.map((x, i) => <div key={i} style={{ marginBottom: 3 }}>{x.roundName} · {x.member}: <DurationText x={x} /></div>)}
          {(d.jobHistory || []).length > 0 && <><div style={sec}>JOB CHANGES</div>{d.jobHistory.map((x, i) => <div key={i} style={{ marginBottom: 3 }}>{x.fromTitle} → <b>{x.toTitle}</b> · {fmtDate(x.at)} · {x.by}{x.exam?.completedAt ? ` · old assessment: ${x.exam.score}% (${x.exam.passed ? "passed" : "below cutoff"})` : ""}</div>)}</>}
          <div style={sec}>PANEL RECOMMENDATIONS</div>'''),
])

sub('components/CandidateHiringSection.jsx',[
('import { downloadDocx } from "./hiring/ExtraRounds.jsx";','import { downloadDocx } from "./hiring/ExtraRounds.jsx";\nimport { CompanyDetailsBox, RoleDetailsBox } from "./CompanyRoleDetails.jsx";'),
('              ))}</tbody>\n            </table>\n          </div>\n        </Card>\n        {companyItems.map','              ))}</tbody>\n            </table>\n          </div>\n          <CompanyDetailsBox d={companyItems[0].companyDetails} />\n        </Card>\n        {companyItems.map'),
('            {e && it.stage === "exam" && !e.completedAt && (','            <RoleDetailsBox d={it.roleDetails} />\n\n            {it.stage === "shortlisted" && <div style={{ fontSize: 13, color: "#166534", background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 10, padding: 12 }}><strong>You are shortlisted for {it.role} at {it.company}.</strong> Your first round will appear here as soon as the company schedules it.</div>}\n\n            {e && it.stage === "exam" && !e.completedAt && ('),
])
sub('components/hiring/hiringUi.jsx',[('  exam: { label: "Round 1','  shortlisted: { label: "Shortlisted", bg: "#DCFCE7", color: "#166534" },\n  exam: { label: "Round 1')])

sub('components/hiring/PanelMembers.jsx',[
('phone: f.mode === "telephonic" ? f.phone.trim() : "" });','phone: f.mode === "telephonic" ? f.phone.trim() : "", address: f.mode === "offline" ? f.address.trim() : "" });'),
('mode: f.mode === "offline" ? "offline" : "virtual", meetingLink: f.link.trim() });','mode: f.mode === "offline" ? "offline" : "virtual", meetingLink: f.link.trim(), address: f.mode === "offline" ? f.address.trim() : "" });'),
('phone: sl.phone || "", hrType','phone: sl.phone || "", address: sl.address || dash.officeAddress || "", hrType'),
('            {sched.mode === "telephonic" &&','            {sched.mode === "offline" && (sched.r.activeRound === "hr" || sched.r.slot.booked) && <Field label="ADDRESS" style={{ gridColumn: "1 / -1" }}><input style={{ ...inputStyle, width: "100%" }} maxLength={300} value={sched.address} onChange={(e) => setSched({ ...sched, address: e.target.value })} /></Field>}\n            {sched.mode === "telephonic" &&'),
])

CJ='<ChangeJobButton app={a} toast={toast} reload={reload} />'
sub('pages/CompanyHiring.jsx',[
('import ReferralsTab from','import ChangeJobModal, { ChangeJobButton } from "../components/hiring/ChangeJobModal.jsx";\nimport ReferralsTab from'),
# applicants
('setTab, deptFilter = "", setDeptFilter = () => {} }) {\n  // Stage 1','setTab, deptFilter = "", setDeptFilter = () => {}, toast, reload }) {\n  // Stage 1'),
('"VERIFIED SCORE", "APPLIED"]}','"VERIFIED SCORE", "APPLIED", ""]}'),
('              <td style={td}>{fmtDay(a.appliedAt)}</td>\n            </tr>\n          ))}\n        </Table>\n      </Card>\n    </>\n  );\n}\n\n\n// How','              <td style={td}>{fmtDay(a.appliedAt)}</td>\n              <td style={td}>'+CJ+'</td>\n            </tr>\n          ))}\n        </Table>\n      </Card>\n    </>\n  );\n}\n\n\n// How'),
# results
('                    {e?.completedAt && <StageBadge stage={a.stage} />}\n','                    {e?.completedAt && <StageBadge stage={a.stage} />}\n                    '+CJ+'\n'),
('              <Btn small kind="gold" disabled={busy} onClick={openBulk}>','              {movable.length > 0 && <Btn small kind="navy" disabled={busy} onClick={() => setMoving(movable)}>Change job ({movable.length})</Btn>}\n              <Btn small kind="gold" disabled={busy} onClick={openBulk}>'),
('  const openBulk = () => {','  const movable = tickable.filter((a) => checked[a.id] && a.changeJob?.ok);\n  const [moving, setMoving] = useState(null);\n  const openBulk = () => {'),
('      {bulkPick && (\n','      {moving && <ChangeJobModal apps={moving} toast={toast} reload={async () => { setChecked({}); if (reload) await reload(); }} onClose={() => setMoving(null)} />}\n      {bulkPick && (\n'),
# technical
('function TechnicalTab({ data, byStage, sel, toggle, toggleAll, selIds, act, busy, jobId }) {','function TechnicalTab({ data, byStage, sel, toggle, toggleAll, selIds, act, busy, jobId, reload }) {'),
('when: toLocalInput(t.scheduledAt) })}>Reschedule</Btn>}\n','address: t.office || data.setup?.officeAddress || "", when: toLocalInput(t.scheduledAt) })}>Reschedule</Btn>}\n                    '+CJ+'\n'),
('...(r.mode === "virtual" ? { meetingLink: r.link.trim() } : {}) })','...(r.mode === "virtual" ? { meetingLink: r.link.trim() } : { address: r.address.trim() }) })'),
('          {resched.mode === "virtual" && <Field','          <Field label="INTERVIEW TYPE"><select value={resched.mode} onChange={(e) => setResched({ ...resched, mode: e.target.value })} style={{ ...inputStyle, width: "100%" }}><option value="offline">Direct Walk-in</option><option value="virtual">Virtual</option></select></Field>\n          {resched.mode === "offline" && <Field label="ADDRESS"><input value={resched.address} maxLength={300} onChange={(e) => setResched({ ...resched, address: e.target.value })} style={{ ...inputStyle, width: "100%" }} /></Field>}\n          {resched.mode === "virtual" && <Field'),
('title={`Reschedule · ${resched.app.name}`}','title={`Reschedule · ${resched.app.candidate?.name || "Candidate"}`}'),
('                  {t?.scheduledAt && <div style={{ fontSize: 10.5','                  {t?.mode === "offline" && t.office && <div style={{ fontSize: 10.5, color: "#475569", maxWidth: 220 }}>{t.office}</div>}\n                  {t?.scheduledAt && <div style={{ fontSize: 10.5'),
# hr
('{a.hr.interview.scheduledAt && <div style={{ color: "#475569", marginTop: 3 }}>{fmtDate(a.hr.interview.scheduledAt)}</div>}','{a.hr.interview.scheduledAt && <div style={{ color: "#475569", marginTop: 3 }}>{fmtDate(a.hr.interview.scheduledAt)}</div>}\n                    {a.hr.interview.mode === "offline" && a.hr.interview.office && <div style={{ color: "#475569", marginTop: 3, maxWidth: 200 }}>{a.hr.interview.office}</div>}'),
('"View HR scorecard & offer" : "View HR scorecard"}</Btn></div></td>','"View HR scorecard & offer" : "View HR scorecard"}</Btn>{isHr ? <HrTimer a={a} act={act} busy={busy} /> : '+CJ+'}</div></td>'),
('function HrTab({ data,','''// An HR executive starts and ends the clock on their own interview; the admin dashboard shows the duration.
function HrTimer({ a, act, busy }) {
  const mine = (a.interviewTimes || []).find((x) => x.round === "hr" && x.memberId === String(a.hr?.hrId || ""));
  if (mine?.endedAt) return mine.minutes != null ? <span style={{ fontSize: 11.5, color: "#475569", alignSelf: "center" }}>Duration {fmtMinutes(mine.minutes)}</span> : null;
  const go = (action, ok) => act(() => companyApi.post(`/company/hiring/applications/${a.id}/interview-timer`, { action }), ok);
  return mine
    ? <Btn small kind="ghost" disabled={busy} onClick={() => window.confirm(`End the interview with ${a.candidate.name}? This records its duration.`) && go("end", "Interview ended.")}>End interview</Btn>
    : <Btn small kind="ghost" disabled={busy} onClick={() => go("start", "Interview started.")}>Start interview</Btn>;
}

function HrTab({ data,'''),
('import { ratingGuide } from "../utils/hrRating";','import { ratingGuide } from "../utils/hrRating";\nimport { fmtMinutes } from "../utils/interviewType";'),
('phone: iv0.phone || "" });','phone: iv0.phone || "", address: iv0.office || officeAddress });'),
('meetingLink: iv.link, phone: iv.phone })','meetingLink: iv.link, phone: iv.phone, address: iv.address })'),
('          {iv.mode === "telephonic" && <Field','          {iv.mode === "offline" && <Field label="ADDRESS"><input value={iv.address} onChange={setI("address")} maxLength={300} placeholder="Interview address" style={{ ...inputStyle, width: "100%" }} /></Field>}\n          {iv.mode === "telephonic" && <Field'),
('function HrFormModal({ app, onClose, act, busy })','function HrFormModal({ app, onClose, act, busy, officeAddress = "" })'),
('{form && <HrFormModal app={form} onClose={() => setForm(null)} act={act} busy={busy} />}','{form && <HrFormModal app={form} onClose={() => setForm(null)} act={act} busy={busy} officeAddress={data.setup?.officeAddress || ""} />}'),
])
