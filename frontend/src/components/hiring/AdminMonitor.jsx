import React, { useCallback, useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { Card, Pill, Btn, Modal, inputStyle, fmtDate, fmtDay } from "./hiringUi.jsx";
import ReferrerBadge from "./ReferrerBadge.jsx";
import { openProtectedFile } from "./openProtectedFile.js";
import { downloadDocx } from "./ExtraRounds.jsx";
import InterviewDurations, { DurationText } from "./InterviewDurations.jsx";

const OUT = { "Rejected": ["#FEE2E2", "#B91C1C"], "On hold": ["#FEF3C7", "#92400E"], "Offer released": ["#DCFCE7", "#166534"], "Selected - offer pending": ["#DBEAFE", "#1D4ED8"], "Awaiting final approval": ["#EDE9FE", "#6D28D9"], "In progress": ["#F1F5F9", "#334155"] };
const REC = { advance: "Next round", hold: "Hold", reject: "Reject" };
const STAGE = { exam: "Assessment", technical: "Technical", hr: "HR", custom: "Extra round", approval: "Final approval", offered: "Offered", hold: "On hold", rejected: "Rejected" };

function Stat({ label, value, tone }) {
  return (
    <div style={{ border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 10, padding: "10px 12px", background: "#fff" }}>
      <div style={{ fontSize: 22, fontWeight: 800, color: tone || "var(--t-ink, #0F1B3D)" }}>{value}</div>
      <div style={{ fontSize: 11.5, color: "#64748B" }}>{label}</div>
    </div>
  );
}

function CandidateDetails({ id, onClose, onChanged, viewOnly }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [ask, setAsk] = useState(""); // "reject" | "hold" while the admin is typing a reason
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    let live = true;
    companyApi.get(`/company/hiring/members/candidate/${id}/history`).then((r) => { if (live) setD(r.data); }).catch((e) => { if (live) setErr(e.response?.data?.message || "Could not load the candidate."); });
    return () => { live = false; };
  }, [id, tick]);
  // Final-approval actions on this one candidate: the same routes the Final approval tab uses.
  const act = async (fn, ok) => {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ ok: true, text: ok }); setAsk(""); setNote(""); setTick((t) => t + 1); if (onChanged) onChanged(); }
    catch (e) { setMsg({ ok: false, text: e.response?.data?.message || "That did not work. Please try again." }); }
    setBusy(false);
  };
  const viewLetter = async () => {
    const w = window.open("", "_blank");
    try {
      const r = await companyApi.get(`/company/hiring/applications/${id}/offer-letter-preview`);
      if (r.data.docx || r.data.pdf) { if (w) w.close(); downloadDocx(r.data.docx || r.data.pdf); } else if (w) { w.document.write(r.data.html); w.document.close(); }
    } catch (e) { if (w) w.close(); setMsg({ ok: false, text: e.response?.data?.message || "Could not open the offer letter." }); }
  };
  const sec = { fontSize: 11.5, fontWeight: 800, color: "var(--t-ink, #1E3A8A)", margin: "14px 0 6px" };
  const c = d?.candidate || {};
  return (
    <Modal title={d ? `${c.name} · ${c.code}` : "Candidate details"} onClose={onClose} width={780}>
      {err && <div style={{ color: "#B91C1C" }}>{err}</div>}
      {!d && !err && <div>Loading…</div>}
      {d && (
        <div style={{ fontSize: 12.5, color: "var(--t-ink, #0F172A)" }}>
          <div style={sec}>CANDIDATE</div>
          <div>{c.email}{c.mobile ? ` · ${c.mobile}` : ""}{c.city ? ` · ${c.city}` : ""}{c.experience ? ` · ${c.experience}` : ""}</div>
          <div style={{ color: "#475569" }}>{[c.degree, c.college, c.specialty, c.academy && `Academy: ${c.academy}${c.batch ? ` (${c.batch})` : ""}`].filter(Boolean).join(" · ") || "No education details on profile"}{c.verified ? " · Verified profile" : ""}</div>
          <div style={{ marginTop: 4 }}>Applied for <b>{d.jobTitle || "—"}</b> · now at <b>{STAGE[d.stage] || d.stage}</b> · {d.offerStatus}</div>
          <ReferrerBadge referral={d.referral} style={{ marginTop: 6 }} />
          <div style={sec}>RESUME &amp; AUTHORIZED DOCUMENTS</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {d.documents?.resume ? <Btn small kind="ghost" onClick={() => openProtectedFile(companyApi, d.documents.resume.fileApi)}>View resume</Btn> : <span style={{ color: "#94A3B8" }}>No resume on file.</span>}
            {d.documents?.education?.locked ? <span style={{ color: "#92400E" }}>Education documents unlock once shortlisted or at the HR round{d.documents.education.count ? ` (${d.documents.education.count} on file)` : ""}.</span> : (d.documents?.education?.docs || []).map((x) => <Btn key={x.id} small kind="ghost" onClick={() => openProtectedFile(companyApi, x.fileApi)}>{x.docType}</Btn>)}
          </div>
          <div style={sec}>ROUND-WISE RESULTS</div>
          {d.rounds.length === 0 ? <div style={{ color: "#94A3B8" }}>No rounds yet.</div> : d.rounds.map((r) => (
            <div key={r.round} style={{ border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 8, padding: 10, marginBottom: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}><b>{r.round}</b><span>{r.result}{r.marks ? ` · ${r.marks}` : ""}</span></div>
              <div style={{ color: "#475569" }}>Interviewer: {r.interviewers.join(", ") || "—"} · Scheduled: {r.scheduledAt ? fmtDate(r.scheduledAt) : "—"} · Completed: {r.at ? fmtDate(r.at) : "—"}</div>
              {r.remarks && <div style={{ marginTop: 3 }}>Remarks / reason: {r.remarks}</div>}
              {(r.panelScores || []).map((x, i) => <div key={i} style={{ color: "#475569", marginTop: 2 }}>· {x.member}: {x.pct != null ? `${x.pct}%` : "—"}{x.recommendation ? ` (${REC[x.recommendation] || x.recommendation})` : ""}{x.notes ? ` - ${x.notes}` : ""}</div>)}
            </div>
          ))}
          <div style={sec}>INTERVIEW DURATION</div>
          {(d.interviewTimes || []).length === 0 ? <div style={{ color: "#94A3B8" }}>No interviews yet.</div> : d.interviewTimes.map((x, i) => <div key={i} style={{ marginBottom: 3 }}>{x.roundName} · {x.member}: <DurationText x={x} /></div>)}
          {(d.jobHistory || []).length > 0 && <><div style={sec}>JOB CHANGES</div>{d.jobHistory.map((x, i) => <div key={i} style={{ marginBottom: 3 }}>{x.fromTitle} → <b>{x.toTitle}</b> · {fmtDate(x.at)} · {x.by}{x.exam?.completedAt ? ` · old assessment: ${x.exam.score}% (${x.exam.passed ? "passed" : "below cutoff"})` : ""}</div>)}</>}
          <div style={sec}>PANEL RECOMMENDATIONS</div>
          {d.feedback.length === 0 ? <div style={{ color: "#94A3B8" }}>None yet.</div> : d.feedback.map((f, i) => (
            <div key={i} style={{ marginBottom: 4 }}><b>{f.member}</b> ({f.round}): {REC[f.recommendation]}{f.pct != null ? ` · ${f.pct}%` : ""}{f.belowPassMark ? " · BELOW PASS MARK" : ""}{f.final ? " · final selection" : ""} - {f.reason} <span style={{ color: "#94A3B8" }}>{f.at ? fmtDate(f.at) : ""}</span></div>
          ))}
          <div style={sec}>OFFER</div>
          {d.proposal && <div>HR proposal: {d.proposal.designation} · {d.proposal.department} · {d.proposal.workLocation} · DOJ {fmtDay(d.proposal.proposedDoj)} · valid till {fmtDay(d.proposal.validTill)}</div>}
          {d.approval && <div>Admin: {d.approval.decision ? d.approval.decision : d.approval.selected ? "final selection approved" : "—"}{d.approval.reason ? ` - ${d.approval.reason}` : ""}{d.approval.by ? ` (${d.approval.by})` : ""}</div>}
          {d.offer && <div>Offer: {d.offer.status} · {d.offer.role} · {d.offer.ctc} LPA · joining {fmtDay(d.offer.joinDate)}{d.offer.validTill ? ` · valid till ${fmtDay(d.offer.validTill)}` : ""}</div>}
          {!d.proposal && !d.approval && !d.offer && <div style={{ color: "#94A3B8" }}>Not at the offer stage yet.</div>}
          {d.rejection && <div style={{ color: "#B91C1C", marginTop: 4 }}>Rejected at {d.rejection.round}: {d.rejection.reason}</div>}
          {(d.stage === "approval" || d.stage === "offered" || (d.stage === "hold" && d.approval?.decision === "hold")) && (
            <div style={{ marginTop: 10, border: "1px solid var(--t-line2, #C7D2FE)", background: "var(--t-tint, #EEF2FF)", borderRadius: 10, padding: 12 }}>
              <div style={{ ...sec, margin: "0 0 8px" }}>{viewOnly ? "FINAL APPROVAL" : "ADMIN · FINAL APPROVAL"}</div>
              <div style={{ color: "#475569", marginBottom: 8 }}>{viewOnly ? "Your HR Manager approves and releases the offer." : "Panel members only recommend. You decide here whether to approve, hold or reject the offer, and nothing reaches the candidate until you release it."}</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {(d.proposal || d.offer) && <Btn small kind="ghost" onClick={viewLetter}>View offer letter</Btn>}
                {!viewOnly && <>
                {d.stage === "approval" && !d.approval?.selected && <Btn small kind="navy" disabled={busy || !d.proposal} onClick={() => act(() => companyApi.post("/company/hiring/approval/select", { applicationIds: [id] }), "Final selection approved. You can release the offer now.")}>Approve offer</Btn>}
                {d.stage === "approval" && d.approval?.selected && <Btn small kind="green" disabled={busy} onClick={() => { if (window.confirm("Release this offer letter to the candidate now? They will be notified on their dashboard and by email.")) act(() => companyApi.post("/company/hiring/approval/bulk", { applicationIds: [id], action: "approve", confirmed: true }), "Offer released. The candidate has been notified."); }}>Release offer to candidate</Btn>}
                {d.stage === "approval" && d.approval?.selected && <Btn small kind="ghost" disabled={busy} onClick={() => act(() => companyApi.post("/company/hiring/approval/select", { applicationIds: [id], undo: true }), "Approval withdrawn.")}>Withdraw approval</Btn>}
                {d.stage === "approval" && <Btn small kind="ghost" disabled={busy} onClick={() => setAsk(ask === "hold" ? "" : "hold")}>Hold temporarily</Btn>}
                {d.stage === "approval" && <Btn small kind="red" disabled={busy} onClick={() => setAsk(ask === "reject" ? "" : "reject")}>Reject offer</Btn>}
                {d.stage === "hold" && <Btn small kind="navy" disabled={busy} onClick={() => act(() => companyApi.post(`/company/hiring/applications/${id}/reconsider`, { to: "approval", note: "Taken off hold from the candidate record" }), "Back in final approval.")}>Take off hold</Btn>}
                </>}
              </div>
              {d.stage === "approval" && !d.proposal && <div style={{ color: "#92400E", marginTop: 6 }}>HR has not entered the offer details yet, so there is nothing to approve.</div>}
              {ask && (
                <div style={{ marginTop: 10 }}>
                  <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={ask === "reject" ? "Reason for rejecting this offer (required)" : "Why is the offer on hold? (optional)"} style={{ ...inputStyle, width: "100%" }} />
                  <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                    <Btn small kind="ghost" onClick={() => { setAsk(""); setNote(""); }}>Cancel</Btn>
                    <Btn small kind={ask === "reject" ? "red" : "navy"} disabled={busy || (ask === "reject" && note.trim().length < 5)} onClick={() => act(() => companyApi.post("/company/hiring/approval/bulk", { applicationIds: [id], action: ask, reason: note.trim(), confirmed: true }), ask === "reject" ? "Offer rejected. The reason is saved in the history." : "Offer put on hold.")}>{ask === "reject" ? "Reject with reason" : "Hold offer"}</Btn>
                  </div>
                </div>
              )}
              {msg && <div style={{ marginTop: 8, fontWeight: 700, color: msg.ok ? "#166534" : "#B91C1C" }}>{msg.text}</div>}
            </div>
          )}
          <div style={sec}>COMPLETE RECRUITMENT HISTORY</div>
          <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 8, padding: 8 }}>
            {d.audit.length === 0 ? <span style={{ color: "#94A3B8" }}>No history yet.</span> : d.audit.map((e, i) => <div key={i} style={{ marginBottom: 3 }}><span style={{ color: "#94A3B8" }}>{fmtDate(e.at)}</span> · <b>{e.by}</b> · {e.action}{e.detail ? ` - ${e.detail}` : ""}</div>)}
          </div>
        </div>
      )}
    </Modal>
  );
}

// Admin monitoring: every panel member's activity, candidate-wise results with reasons, and what is waiting on the admin.
export default function AdminMonitor({ viewOnly = false }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [fJob, setFJob] = useState("");
  const [fMember, setFMember] = useState("");
  const [fRound, setFRound] = useState("");
  const [fDate, setFDate] = useState("");
  const [fOffer, setFOffer] = useState("");
  const [detailId, setDetailId] = useState(null);
  const load = useCallback(() => { companyApi.get("/company/hiring/members/dashboard").then((r) => setD(r.data)).catch((e) => setErr(e.response?.data?.message || "Could not load the dashboard.")); }, []);
  useEffect(() => { load(); }, [load]);
  if (err) return <Card><div style={{ color: "#B91C1C" }}>{err}</div></Card>;
  if (!d) return <Card>Loading…</Card>;
  const t = d.totals;
  const th = { padding: "6px 8px", fontSize: 11.5, color: "#64748B", textAlign: "left" }, td = { padding: "7px 8px", borderTop: "1px solid #F1F5F9", fontSize: 12.5, verticalAlign: "top" };
  const jobs = [...new Map(d.candidates.filter((c) => c.jobId).map((c) => [c.jobId, c.jobTitle || c.jobId])).entries()];
  const offerStates = [...new Set(d.candidates.map((c) => c.offerStatus).filter(Boolean))];
  const localDay = (x) => { const t = new Date(x); return Number.isNaN(t.getTime()) ? "" : t.toLocaleDateString("en-CA"); };
  const needle = q.trim().toLowerCase();
  const extra = (c) => (!needle || `${c.name} ${c.code}`.toLowerCase().includes(needle))
    && (!fJob || c.jobId === fJob) && (!fMember || c.interviewers.includes(fMember))
    && (!fRound || c.rounds.includes(fRound) || c.stage === fRound)
    && (!fDate || (c.interviewDates || []).some((x) => localDay(x) === fDate))
    && (!fOffer || c.offerStatus === fOffer);
  const anyFilter = Boolean(needle || fJob || fMember || fRound || fDate || fOffer || filter !== "all");
  const clearAll = () => { setQ(""); setFJob(""); setFMember(""); setFRound(""); setFDate(""); setFOffer(""); setFilter("all"); };
  const rows = d.candidates.filter(extra).filter((c) => filter === "all" || (filter === "selected" && /Selected|Offer/.test(c.outcome)) || (filter === "rejected" && c.outcome === "Rejected") || (filter === "hold" && c.outcome === "On hold") || (filter === "approval" && c.outcome === "Awaiting final approval") || (filter === "offer" && c.outcome === "Selected - offer pending"));
  return (
    <>
      <Card title="Overall recruitment progress" right={<Btn small kind="ghost" onClick={load}>Refresh</Btn>}>
        <div style={{ height: 10, background: "var(--t-line, #E2E8F0)", borderRadius: 999, overflow: "hidden", marginBottom: 10 }}><div style={{ width: `${t.progressPct}%`, height: "100%", background: "#16A34A" }} /></div>
        <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 10 }}>{t.progressPct}% of {t.candidates} candidates have a final outcome (offer released, rejected or on hold).</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
          <Stat label="Candidates in the flow" value={t.candidates} />
          <Stat label="Allocated to panel members" value={t.allocated} />
          <Stat label="Interviews conducted (feedback given)" value={t.interviewsConducted} />
          <Stat label="Interview sessions completed" value={t.sessionsCompleted} />
          <Stat label="Selected" value={t.selected} tone="#166534" />
          <Stat label="Rejected" value={t.rejected} tone="#B91C1C" />
          <Stat label="On hold" value={t.onHold} tone="#92400E" />
          <Stat label="Waiting for final approval" value={t.awaitingFinalApproval} tone="#6D28D9" />
          <Stat label="Awaiting offer letters" value={t.awaitingOfferLetters} tone="var(--t-acct, #1D4ED8)" />
          <Stat label="Offers released" value={t.offersReleased} tone="#166534" />
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12, fontSize: 12 }}>
          {Object.entries(d.stages).map(([k, v]) => <Pill key={k}>{STAGE[k]}: {v}</Pill>)}
        </div>
        <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 8 }}>Rounds in use: {[d.workflow.exam && "Assessment", d.workflow.technical && "Technical", d.workflow.hr && "HR", "Final approval"].filter(Boolean).join(" → ")}</div>
      </Card>

      <Card title="Panel member activity">
        {!d.members.length ? <div style={{ fontSize: 13, color: "#64748B" }}>No panel members yet.</div> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Member</th><th style={th}>Allocated</th><th style={th}>Limit</th><th style={th}>Interviews conducted</th><th style={th}>Feedback pending</th><th style={th}>Recommended next round</th><th style={th}>Hold</th><th style={th}>Reject</th></tr></thead>
              <tbody>
                {d.members.map((m) => (
                  <tr key={m.id} style={{ opacity: m.active ? 1 : 0.5 }}>
                    <td style={td}><b>{m.name}</b><div style={{ color: "#94A3B8" }}>{m.memberCode} · {m.responsibility}</div></td>
                    <td style={td}>{m.allocated}</td><td style={td}>{m.limit || "∞"}</td><td style={td}>{m.interviewsConducted}</td>
                    <td style={td}>{m.pendingFeedback ? <Pill bg="#FEF3C7" color="#92400E">{m.pendingFeedback}</Pill> : 0}</td>
                    <td style={td}>{m.recommendations.advance}</td><td style={td}>{m.recommendations.hold}</td><td style={td}>{m.recommendations.reject}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <InterviewDurations rows={d.interviewTimes} summary={d.interviewTimeSummary} />

      <Card title={`Candidate-wise results (${rows.length})`} right={
        <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ padding: "5px 8px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12.5 }}>
          <option value="all">All candidates</option><option value="selected">Selected</option><option value="rejected">Rejected</option><option value="hold">On hold</option><option value="approval">Waiting for final approval</option><option value="offer">Awaiting offer letter</option>
        </select>}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or Candidate ID" style={{ ...inputStyle, width: 190 }} />
          <select value={fJob} onChange={(e) => setFJob(e.target.value)} style={inputStyle}><option value="">All job roles</option>{jobs.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select>
          <select value={fMember} onChange={(e) => setFMember(e.target.value)} style={inputStyle}><option value="">All panel members</option>{d.members.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}</select>
          <select value={fRound} onChange={(e) => setFRound(e.target.value)} style={inputStyle}><option value="">All rounds</option><option value="exam">Assessment</option><option value="technical">Technical</option><option value="hr">HR</option><option value="approval">Final approval</option></select>
          <input type="date" value={fDate} onChange={(e) => setFDate(e.target.value)} title="Interview date" style={inputStyle} />
          <select value={fOffer} onChange={(e) => setFOffer(e.target.value)} style={inputStyle}><option value="">Any offer status</option>{offerStates.map((o) => <option key={o} value={o}>{o}</option>)}</select>
          {anyFilter && <Btn small kind="ghost" onClick={clearAll}>Clear filters</Btn>}
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={th}>Candidate</th><th style={th}>Round now</th><th style={th}>Scores</th><th style={th}>Interviewers</th><th style={th}>Panel recommendations and reasons</th><th style={th}>Outcome</th><th style={th}>Offer status</th><th style={th}></th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td style={td} colSpan={8}>No candidates match.</td></tr>}
              {rows.map((c) => (
                <tr key={c.id}>
                  <td style={td}><b>{c.name}</b><div style={{ color: "#94A3B8", fontSize: 11 }}>{c.code}{c.jobTitle ? ` · ${c.jobTitle}` : ""}</div><ReferrerBadge referral={c.referral} style={{ marginTop: 4 }} /></td>
                  <td style={td}>{STAGE[c.stage] || c.stage}</td>
                  <td style={td}>{c.examPct != null ? `Exam ${c.examPct}%` : ""}{c.examPct != null && c.technicalPct != null ? " · " : ""}{c.technicalPct != null ? `Tech ${c.technicalPct}%` : ""}{c.examPct == null && c.technicalPct == null ? "—" : ""}</td>
                  <td style={td}>{c.interviewers.join(", ") || "—"}</td>
                  <td style={td}>{c.recommendations.length === 0 ? <span style={{ color: "#94A3B8" }}>None yet</span> : c.recommendations.map((r, i) => (
                    <div key={i} style={{ marginBottom: 4 }}><b>{r.member}</b> ({r.round}): {REC[r.recommendation]}{r.pct != null ? ` · ${r.pct}%` : ""}{r.final ? " · final selection" : ""}<div style={{ color: "#475569" }}>{r.reason}</div></div>
                  ))}</td>
                  <td style={td}><Pill bg={(OUT[c.outcome] || OUT["In progress"])[0]} color={(OUT[c.outcome] || OUT["In progress"])[1]}>{c.outcome}</Pill>{c.reason && <div style={{ color: "#475569", marginTop: 4 }}>{c.reason}</div>}</td>
                  <td style={td}>{c.offerStatus}</td>
                  <td style={td}><Btn small kind="ghost" onClick={() => setDetailId(c.id)}>View details</Btn></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {detailId && <CandidateDetails viewOnly={viewOnly} id={detailId} onClose={() => setDetailId(null)} onChanged={load} />}
    </>
  );
}
