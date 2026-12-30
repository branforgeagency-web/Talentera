import React, { useState } from "react";
import companyApi from "../../api/companyClient";
import { Btn, Card, Pill, StageBadge, inputStyle } from "./hiringUi.jsx";
import { interviewersFor, specialtyWork } from "../../utils/specialtyWork.js";

const ROUND = { technical: "Technical round", hr: "HR round", custom: "Extra round" };
const many = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

function AllocateRow({ candidate, members, specialty, canAssign, onDone }) {
  const choices = interviewersFor(candidate, members, specialty);
  const first = choices.find((m) => m.match && !m.full);
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const memberId = picked || first?.id || "";
  const allocate = async () => {
    setBusy(true); setErr("");
    try {
      await companyApi.post("/company/hiring/members/assign", { appIds: [candidate.id], memberId });
      await onDone(`${candidate.name} is allocated to ${choices.find((m) => m.id === memberId)?.name}.`);
    } catch (e) { setErr(e.response?.data?.message || "Could not allocate. Please try again."); }
    setBusy(false);
  };
  return (
    <div className="hrd-row">
      <div className="hrd-main"><b>{candidate.name}</b><span>{[candidate.activeRoundName || ROUND[candidate.activeRound], candidate.jobTitle].filter(Boolean).join(" · ")}</span></div>
      {!canAssign ? <span className="hrd-side">Waiting for HR to allocate</span>
        : choices.length === 0 ? <span className="hrd-side">No panel member takes this round</span>
          : (
            <span className="spb-pick">
              <select aria-label={`Interviewer for ${candidate.name}`} value={memberId} onChange={(e) => setPicked(e.target.value)} style={{ ...inputStyle, maxWidth: "100%" }}>
                <option value="">Choose interviewer</option>
                {choices.map((m) => <option key={m.id} value={m.id} disabled={m.full}>{m.name}{m.match ? " · knows this specialty" : ""}{m.full ? " · full" : ""}</option>)}
              </select>
              <Btn small kind="navy" disabled={busy || !memberId} onClick={allocate}>{busy ? "Allocating…" : "Allocate"}</Btn>
            </span>
          )}
      {canAssign && choices.length > 0 && !choices.some((m) => m.match) && <div className="spb-foot" style={{ flexBasis: "100%", margin: 0 }}>No interviewer has this specialty under Expertise. Ask HR to add it.</div>}
      {err && <div role="alert" className="spb-err">{err}</div>}
    </div>
  );
}

/** Specialty-based hiring: choose a specialty, then see and route its candidates. */
export default function SpecialtyBoard({ data, jobs, goto, access, onChanged }) {
  const list = specialtyWork(data, jobs);
  const [sel, setSel] = useState("");
  const [note, setNote] = useState("");
  const can = (k) => !Array.isArray(access) || access.includes(k);
  const cur = list.find((g) => g.key === sel) || list[0];
  if (!cur) return <Card title="Hiring by specialty"><div className="hrd-empty">No candidates or open jobs with a specialty yet. They appear here once HR posts a job and candidates apply.</div></Card>;
  const others = cur.inProcess.filter((c) => !c.needsInterviewer);
  const done = async (text) => { setNote(text); await onChanged?.(); };
  return (
    <section aria-label="Hiring by specialty" className="spb">
      <div className="spb-grid">
        <div className="spb-list">
          {list.map((g) => (
            <button key={g.key} type="button" aria-pressed={g.key === cur.key} className={`spb-item${g.key === cur.key ? " on" : ""}`} onClick={() => { setSel(g.key); setNote(""); }}>
              <b>{g.name}</b>
              <span>{[g.waiting.length && `${g.waiting.length} new`, `${g.inProcess.length} in process`, many(g.jobs.length, "open job")].filter(Boolean).join(" · ")}</span>
              {g.needInterviewer.length > 0 && <Pill bg="#FEF3C7" color="#92400E">{g.needInterviewer.length} {g.needInterviewer.length === 1 ? "needs" : "need"} an interviewer</Pill>}
            </button>
          ))}
        </div>
        <Card title={cur.name}>
          <div className="spb-nums">
            {[["New applicants", cur.waiting.length], ["Need an interviewer", cur.needInterviewer.length], ["In process", cur.inProcess.length], ["Selected", cur.selected]].map(([l, v]) => <div key={l}><b>{v}</b><span>{l}</span></div>)}
          </div>
          {note && <div role="status" className="spb-ok">{note}</div>}

          {cur.waiting.length > 0 && (can("applicants.shortlist")
            ? <div className="spb-foot"><Btn small kind="ghost" onClick={() => goto("hiring", "applicants")}>Review new applicants</Btn></div>
            : <div className="spb-foot">HR shortlists new applicants. Then they appear here for an interviewer.</div>)}

          {cur.needInterviewer.length > 0 && (
            <>
              <h4 className="hrd-sub">Need an interviewer</h4>
              {cur.needInterviewer.map((c) => <AllocateRow key={`${c.id}-${c.activeRound}`} candidate={c} members={data.members} specialty={cur.name} canAssign={can("interviews.assign")} onDone={done} />)}
            </>
          )}

          {others.length > 0 && (
            <>
              <h4 className="hrd-sub">In process</h4>
              {others.slice(0, 8).map((c) => (
                <div key={c.id} className="hrd-row">
                  <div className="hrd-main"><b>{c.name}</b><span>{[c.jobTitle, (c.pendingMembers || []).length > 0 && `with ${c.pendingMembers.join(", ")}`].filter(Boolean).join(" · ")}</span></div>
                  <StageBadge stage={c.stage} />
                </div>
              ))}
              {others.length > 8 && <div className="hrd-foot">and {others.length - 8} more</div>}
            </>
          )}

          <h4 className="hrd-sub">Open jobs</h4>
          <div>{cur.jobs.length ? cur.jobs.map((j) => j.fields?.roletitle || "Untitled role").join(", ") : <span className="hrd-empty">No open job for this specialty.</span>}</div>
        </Card>
      </div>
    </section>
  );
}
