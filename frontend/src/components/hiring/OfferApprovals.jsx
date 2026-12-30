import React, { useState } from "react";
import companyApi from "../../api/companyClient";
import { Card, Pill, Btn, Field, Modal, Table, td, inputStyle, fmtDay } from "./hiringUi.jsx";
import { ScoresFeedback } from "./ScoresFeedback.jsx";
import { downloadDocx } from "./ExtraRounds.jsx";

const errMsg = (e, d) => e?.response?.data?.message || d;
const STATUS = {
  draft: ["Draft - not sent for approval", "#F1F5F9", "#334155"],
  pending: ["Waiting for admin approval", "#FEF3C7", "#92400E"],
  changes: ["Changes requested", "#FFEDD5", "#C2410C"],
  approved: ["Approved - ready to send", "#DCFCE7", "#166534"],
  rejected: ["Rejected", "#FEE2E2", "#B91C1C"],
  sent: ["Sent to candidate", "#DBEAFE", "#1D4ED8"],
};
const flowOf = (a) => a.offerFlow || { status: "draft" };
// Background verification shown beside every offer: it decides whether the letter can go out as it is.
const BGV_PILL = {
  verified: ["BGV verified", "#DCFCE7", "#166534"],
  deferred: ["BGV during onboarding", "#DBEAFE", "#1D4ED8"],
  pending: ["BGV pending", "#FEF3C7", "#92400E"],
  in_progress: ["BGV in progress", "#FEF3C7", "#92400E"],
  failed: ["BGV failed", "#FEE2E2", "#B91C1C"],
};
const bgvPill = (a) => { const b = a.hr?.bgv; return b ? (BGV_PILL[b.status] || BGV_PILL.pending) : null; };
/** Is this candidate's offer handled by one of the company's HR executives? If not, the HR Manager releases it in Final approval. */
export const heldByHr = (a, logins) => Boolean(a.hr?.hrId) && (logins || []).some((h) => String(h.id) === String(a.hr.hrId));

/** Background check of one candidate: how it stands, and the buttons to record the result. */
export function BgvStatus({ a, act, busy }) {
  const p = bgvPill(a);
  if (!p) return null;
  const set = (status, text) => {
    const note = status === "failed" ? window.prompt(`What did the background verification of ${a.candidate?.name || "this candidate"} show?`, "") : "";
    if (note === null) return;
    act(() => companyApi.post(`/company/hiring/applications/${a.id}/bgv`, { status, note }), text);
  };
  const open = ["pending", "in_progress"].includes(a.hr.bgv.status || "pending");
  return (
    <div style={{ marginTop: 6 }}>
      <Pill bg={p[1]} color={p[2]}>{p[0]}</Pill>
      {(open || a.hr.bgv.status === "failed") && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
          <Btn small kind="ghost" disabled={busy} onClick={() => set("verified", "Background verification is recorded as verified.")}>Mark verified</Btn>
          {open && <Btn small kind="ghost" disabled={busy} onClick={() => set("failed", "Background verification is recorded as failed.")}>Mark failed</Btn>}
        </div>
      )}
    </div>
  );
}
const dayVal = (v) => (v ? String(v).slice(0, 10) : "");

const viewLetter = async (id, toast) => {
  const w = window.open("", "_blank");
  try {
    const r = await companyApi.get(`/company/hiring/applications/${id}/offer-letter-preview`);
    if (r.data.docx || r.data.pdf) { if (w) w.close(); downloadDocx(r.data.docx || r.data.pdf); }
    else if (w) { w.document.write(r.data.html); w.document.close(); }
  } catch (e) { if (w) w.close(); toast(errMsg(e, "Could not open the letter."), "!"); }
};

function Facts({ a }) {
  const p = a.hr?.offerProposal || {};
  const row = (k, v) => (
    <div style={{ display: "flex", gap: 8, fontSize: 12.5, padding: "3px 0" }}><span style={{ width: 150, color: "#64748B" }}>{k}</span><strong>{v || "-"}</strong></div>
  );
  return (
    <div>
      {row("Candidate", a.candidate?.name)}
      {row("Role", p.designation)}
      {row("Department", p.department)}
      {row("Work location", p.workLocation)}
      {row("Offered CTC", a.hr?.offeredCtc ? `${a.hr.offeredCtc} LPA` : "")}
      {row("Joining date", p.proposedDoj ? fmtDay(p.proposedDoj) : "")}
      {row("Offer valid till", p.validTill ? fmtDay(p.validTill) : "")}
      {row("Scores", `Exam ${a.exam?.score ?? "-"}% · Technical ${a.technical?.avgScore ?? "-"}% · HR ${a.hr?.assessment?.pct ?? "-"}%`)}
      {row("HR", a.hr?.hrName)}
      {a.hr?.bgv && row("Background check", `${a.hr.bgv.label || "BGV"} - ${(BGV_PILL[a.hr.bgv.status] || BGV_PILL.pending)[0]}`)}
      {a.hr?.bgv && !["verified"].includes(a.hr.bgv.status) && <div style={{ fontSize: 12, color: a.hr.bgv.status === "failed" ? "#B91C1C" : "#92400E" }}>{a.hr.bgv.status === "failed" ? "The background check failed, so this offer cannot be sent." : "Not verified yet. The offer can only go out as conditional on background verification."}</div>}
      {a.hr?.decisionReason && row("HR reason", a.hr.decisionReason)}
      {(a.hr?.flags || []).map((x) => <div key={x} style={{ fontSize: 12, color: "#B45309" }}>{x}</div>)}
    </div>
  );
}

function ReviewModal({ app, onClose, act, toast }) {
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const decide = async (decision) => {
    setBusy(true);
    const r = await act(() => companyApi.post(`/company/hiring/applications/${app.id}/offer/review`, { decision, comment }),
      decision === "approve" ? "Offer approved. The HR can now send it to the candidate." : decision === "changes" ? "Sent back to HR with your comment." : "Offer rejected and the candidate closed.");
    setBusy(false);
    if (r) onClose();
  };
  const last = flowOf(app);
  const [scores, setScores] = useState(false);
  return (
    <Modal title={`Review offer - ${app.candidate?.name || "candidate"}`} onClose={onClose} width={scores ? 720 : 620}>
      <Facts a={app} />
      <div style={{ marginTop: 10, display: "flex", gap: 8 }}><Btn small kind="ghost" onClick={() => viewLetter(app.id, toast)}>Preview letter</Btn><Btn small kind="gold" onClick={() => setScores((v) => !v)}>{scores ? "Hide scores and feedback" : "Scores and feedback"}</Btn></div>
      {scores && <div style={{ marginTop: 12 }}><ScoresFeedback app={app} /></div>}
      {last.comment && <div style={{ marginTop: 10, fontSize: 12, color: "#64748B" }}>Last comment: {last.comment}</div>}
      <Field label="COMMENT (REQUIRED FOR CHANGES OR REJECT)" style={{ marginTop: 12 }}>
        <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="e.g. CTC is too high for this role" style={{ ...inputStyle, width: "100%" }} />
      </Field>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14, flexWrap: "wrap" }}>
        <Btn kind="ghost" onClick={onClose}>Close</Btn>
        <Btn kind="red" disabled={busy || comment.trim().length < 5} onClick={() => decide("reject")}>Reject</Btn>
        <Btn kind="gold" disabled={busy || comment.trim().length < 5} onClick={() => decide("changes")}>Request changes</Btn>
        <Btn kind="green" disabled={busy} onClick={() => decide("approve")}>Approve</Btn>
      </div>
    </Modal>
  );
}

function EditModal({ app, onClose, act }) {
  const p = app.hr?.offerProposal || {};
  const [f, setF] = useState({
    designation: p.designation || app.jobTitle || "", department: p.department || "", workLocation: p.workLocation || "",
    proposedDoj: dayVal(p.proposedDoj), validTill: dayVal(p.validTill), template: p.template || "classic",
    extraTerms: Array.isArray(p.extraTerms) ? p.extraTerms.join("\n") : "", ctc: app.hr?.offeredCtc || "",
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const today = new Date().toISOString().slice(0, 10);
  const save = async () => {
    setBusy(true);
    const r = await act(() => companyApi.put(`/company/hiring/applications/${app.id}/offer/edit`, {
      offeredCtc: Number(f.ctc),
      offerProposal: { designation: f.designation, department: f.department, workLocation: f.workLocation, proposedDoj: f.proposedDoj, validTill: f.validTill, template: f.template, extraTerms: f.extraTerms },
    }), "Offer details saved.");
    setBusy(false);
    if (r) onClose();
  };
  const full = { ...inputStyle, width: "100%" };
  return (
    <Modal title={`Offer details - ${app.candidate?.name || "candidate"}`} onClose={onClose} width={640}>
      {flowOf(app).comment && flowOf(app).status === "changes" && (
        <div style={{ background: "#FFEDD5", border: "1px solid #FDBA74", color: "#9A3412", borderRadius: 8, padding: "8px 12px", fontSize: 12.5, marginBottom: 12 }}>
          <strong>Admin asked for changes:</strong> {flowOf(app).comment}
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <Field label="DESIGNATION *"><input value={f.designation} onChange={set("designation")} style={full} /></Field>
        <Field label="DEPARTMENT *"><input value={f.department} onChange={set("department")} style={full} /></Field>
        <Field label="WORK LOCATION *"><input value={f.workLocation} onChange={set("workLocation")} style={full} /></Field>
        <Field label="OFFERED CTC (LPA) *"><input type="number" min="0" step="0.1" value={f.ctc} onChange={set("ctc")} style={full} /></Field>
        <Field label="DATE OF JOINING *"><input type="date" min={today} value={f.proposedDoj} onChange={set("proposedDoj")} style={full} /></Field>
        <Field label="OFFER VALID TILL *"><input type="date" min={today} max={f.proposedDoj || undefined} value={f.validTill} onChange={set("validTill")} style={full} /></Field>
        <Field label="LETTER TEMPLATE">
          <select value={f.template} onChange={set("template")} style={full}>
            <option value="classic">Classic (navy and gold)</option>
            <option value="modern">Modern (clean and bold)</option>
            <option value="minimal">Minimal</option>
            <option value="custom">My own letter file</option>
          </select>
        </Field>
      </div>
      <Field label="EXTRA TERMS (ONE PER LINE, OPTIONAL)" style={{ marginTop: 10 }}><textarea rows={3} value={f.extraTerms} onChange={set("extraTerms")} style={full} /></Field>
      {flowOf(app).status === "approved" && <div style={{ marginTop: 10, fontSize: 12, color: "#92400E" }}>This offer is approved. Saving a change sends it back to the admin for approval.</div>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
        <Btn kind="ghost" onClick={onClose}>Cancel</Btn>
        <Btn kind="navy" disabled={busy} onClick={save}>Save details</Btn>
      </div>
    </Modal>
  );
}

/** Offers after the HR round. HR drafts and sends; the admin approves, asks for changes, or rejects. */
export default function OfferApprovalsTab({ data, byStage, act, busy, isHr, toast }) {
  const list = (byStage.approval || []).filter((a) => isHr || heldByHr(a, data?.hrLogins)).sort((a, b) => String(b.hr?.offerProposal?.at || "").localeCompare(String(a.hr?.offerProposal?.at || "")));
  const [review, setReview] = useState(null);
  const [edit, setEdit] = useState(null);
  const waiting = list.filter((a) => flowOf(a).status === "pending").length;

  const submit = (a) => act(() => companyApi.post(`/company/hiring/applications/${a.id}/offer/submit`), "Sent to the admin for approval.");
  const send = (a) => {
    const bs = a.hr?.bgv?.status;
    if (bs === "failed") { toast("Background verification failed for this candidate, so the offer cannot be sent. Click Mark verified after a re-check, or tell your HR Manager.", "!"); return; }
    const open = bs === "pending" || bs === "in_progress";
    const note = open
      ? "Background verification is not finished. This will go out as a CONDITIONAL offer, subject to satisfactory background verification."
      : bs === "deferred" ? "The letter will say it is subject to background verification during onboarding." : "";
    if (!window.confirm(`Send the offer to ${a.candidate?.name || "the candidate"}? They are emailed and their dashboard shows the offer.${note ? `\n\n${note}` : ""}`)) return;
    act(() => companyApi.post(`/company/hiring/applications/${a.id}/offer/send`, open ? { conditional: true } : {}), open ? "Conditional offer sent to the candidate." : "Offer sent to the candidate.");
  };

  return (
    <>
      <Card title={isHr ? `My offers · ${list.length}` : `Offers waiting for approval · ${waiting} of ${list.length}`}>
        <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 10 }}>
          {isHr
            ? "After the HR round you confirm the details and send the letter to the admin for approval. When it is approved, you send it to the candidate."
            : "HR drafts each letter from the HR form and sends it to you. Approve it, ask HR for changes, or reject. HR sends the approved letter to the candidate."}
        </div>
        <Table head={["CANDIDATE", "ROLE", "CTC", "JOINING", "HR", "STATUS", "ACTION"]} empty="No candidates are waiting for an offer.">
          {list.map((a) => {
            const fl = flowOf(a);
            const st = STATUS[fl.status] || STATUS.draft;
            const p = a.hr?.offerProposal || {};
            return (
              <tr key={a.id}>
                <td style={{ ...td, fontWeight: 800 }}>{a.candidate?.name}<div style={{ fontSize: 11, color: "#64748B", fontWeight: 500 }}>{a.jobTitle}</div></td>
                <td style={td}>{p.designation || "-"}</td>
                <td style={td}>{a.hr?.offeredCtc ? `${a.hr.offeredCtc} LPA` : "-"}</td>
                <td style={td}>{p.proposedDoj ? fmtDay(p.proposedDoj) : "-"}</td>
                <td style={td}>{a.hr?.hrName || "-"}</td>
                <td style={td}>
                  <Pill bg={st[1]} color={st[2]}>{st[0]}</Pill>
                  <BgvStatus a={a} act={act} busy={busy} />
                  {fl.comment && ["changes", "rejected"].includes(fl.status) && <div style={{ fontSize: 11, color: "#64748B", marginTop: 3, maxWidth: 200 }}>{fl.comment}</div>}
                </td>
                <td style={td}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <Btn small kind="ghost" onClick={() => viewLetter(a.id, toast)}>Preview letter</Btn>
                    {isHr && ["draft", "changes", "pending", "approved"].includes(fl.status) && <Btn small kind="ghost" disabled={busy} onClick={() => setEdit(a)}>Edit details</Btn>}
                    {isHr && ["draft", "changes"].includes(fl.status) && <Btn small kind="gold" disabled={busy} onClick={() => submit(a)}>Send for approval</Btn>}
                    {isHr && fl.status === "approved" && <Btn small kind="green" disabled={busy || a.hr?.bgv?.status === "failed"} onClick={() => send(a)}>{["pending", "in_progress"].includes(a.hr?.bgv?.status) ? "Send conditional offer" : "Send offer to candidate"}</Btn>}
                    {!isHr && fl.status === "pending" && <Btn small kind="gold" disabled={busy} onClick={() => setReview(a)}>Review</Btn>}
                  </div>
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>
      {review && <ReviewModal app={review} onClose={() => setReview(null)} act={act} toast={toast} />}
      {edit && <EditModal app={edit} onClose={() => setEdit(null)} act={act} />}
    </>
  );
}
