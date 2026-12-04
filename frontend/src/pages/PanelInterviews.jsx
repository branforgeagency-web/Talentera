import React, { useCallback, useEffect, useState } from "react";
import companyApi from "../api/companyClient";
import { useCompanyAuth } from "../context/CompanyAuthContext.jsx";
import EducationDocsBox from "../components/company/EducationDocsBox.jsx";

const REC = { advance: "Recommend for next round", hold: "Hold", reject: "Reject" };
const box = { background: "#fff", border: "1px solid #E2E8F0", borderRadius: 12, padding: 16, marginBottom: 14 };
const inp = { width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" };

// Student documents (10th / Intermediate / Graduation memos): visible to the HR interviewer during the HR round.
function HrDocs({ id }) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    companyApi.get(`/company/hiring/panel/${id}/education-docs`).then((r) => { if (live) setInfo(r.data); }).catch(() => { if (live) setInfo(null); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id]);
  return <EducationDocsBox info={info} loading={loading} />;
}

function InterviewCard({ it, criteria, reload }) {
  const fb = it.myFeedback;
  const [open, setOpen] = useState(false);
  const [scores, setScores] = useState(() => Object.fromEntries(criteria.map((c) => [c, fb?.scores?.[c] ?? 5])));
  const [notes, setNotes] = useState(fb?.notes || "");
  const [rec, setRec] = useState(fb?.recommendation || "");
  const [reason, setReason] = useState(fb?.reason || "");
  const [final, setFinal] = useState(!!fb?.recommendFinal);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const c = it.candidate, s = it.schedule;

  const save = async () => {
    setBusy(true); setMsg("");
    try {
      await companyApi.post(`/company/hiring/panel/${it.id}/feedback`, { round: it.round, scores: it.round === "technical" ? scores : {}, notes, recommendation: rec, reason, recommendFinal: final });
      setMsg("Feedback saved. The admin can now see your recommendation.");
      reload();
    } catch (e) { setMsg(e.response?.data?.message || "Could not save."); }
    setBusy(false);
  };

  return (
    <div style={box}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 15, color: "#0F1B3D" }}>{c.name}</div>
          <div style={{ fontSize: 12.5, color: "#64748B" }}>{[c.city, c.experience, c.specialty].filter(Boolean).join(" · ")}</div>
          <div style={{ fontSize: 12.5, color: "#64748B" }}>{[c.degree, c.college].filter(Boolean).join(" · ")}</div>
        </div>
        <div style={{ textAlign: "right", fontSize: 12.5 }}>
          <div style={{ fontWeight: 700, color: it.round === "hr" ? "#7C3AED" : "#1D4ED8" }}>{it.round === "hr" ? "HR round" : "Technical round"}</div>
          {s.scheduledAt && <div>{new Date(s.scheduledAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {s.mode || ""}</div>}
          {s.meetingLink && <a href={s.meetingLink} target="_blank" rel="noreferrer" style={{ color: "#2563EB", fontWeight: 700 }}>Join meeting →</a>}
          {s.office && <div>{s.office}</div>}
          {it.examPct != null && <div>Exam score: {it.examPct}</div>}
        </div>
      </div>
      <div style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center" }}>
        {fb ? <span style={{ background: "#DCFCE7", color: "#166534", borderRadius: 999, padding: "2px 10px", fontSize: 12, fontWeight: 700 }}>You: {REC[fb.recommendation]}{fb.recommendFinal ? " + final selection" : ""}</span> : <span style={{ background: "#FEF3C7", color: "#92400E", borderRadius: 999, padding: "2px 10px", fontSize: 12, fontWeight: 700 }}>Feedback pending</span>}
        {it.active && <button type="button" onClick={() => setOpen((v) => !v)} style={{ border: "1px solid #CBD5E1", background: "#fff", borderRadius: 8, padding: "5px 12px", fontWeight: 700, fontSize: 12.5, cursor: "pointer" }}>{open ? "Close" : fb ? "Edit feedback" : "Give feedback"}</button>}
        {!it.active && <span style={{ fontSize: 12, color: "#64748B" }}>Round closed by admin</span>}
      </div>
      {it.round === "hr" && it.active && <div style={{ marginTop: 10 }}><HrDocs id={it.id} /></div>}
      {open && it.active && (
        <div style={{ marginTop: 12, borderTop: "1px solid #E2E8F0", paddingTop: 12 }}>
          {it.round === "technical" && criteria.map((k) => (
            <div key={k} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
              <div style={{ flex: "0 0 190px", fontSize: 13 }}>{k}</div>
              <input type="range" min="0" max="10" value={scores[k]} onChange={(e) => setScores({ ...scores, [k]: Number(e.target.value) })} style={{ flex: 1 }} />
              <b style={{ width: 24 }}>{scores[k]}</b>
            </div>
          ))}
          <div style={{ fontSize: 12, fontWeight: 700, margin: "8px 0 4px" }}>{it.round === "hr" ? "HR feedback" : "Technical feedback"}</div>
          <textarea style={{ ...inp, minHeight: 60 }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What did you observe in the interview?" />
          <div style={{ fontSize: 12, fontWeight: 700, margin: "8px 0 4px" }}>Your recommendation</div>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 13 }}>
            {Object.entries(REC).map(([k, l]) => <label key={k}><input type="radio" name={`rec-${it.id}`} checked={rec === k} onChange={() => setRec(k)} /> {l}</label>)}
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, margin: "8px 0 4px" }}>Reason for {rec === "reject" ? "rejection" : rec === "advance" ? "selection" : "your recommendation"} *</div>
          <textarea style={{ ...inp, minHeight: 50 }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Required - shown to the admin" />
          {rec === "advance" && <label style={{ display: "block", marginTop: 8, fontSize: 13 }}><input type="checkbox" checked={final} onChange={(e) => setFinal(e.target.checked)} /> Also recommend this candidate for final selection</label>}
          <button type="button" disabled={busy || !rec} onClick={save} style={{ marginTop: 10, background: "#0A1F3D", color: "#fff", border: 0, borderRadius: 8, padding: "9px 18px", fontWeight: 800, cursor: "pointer", opacity: busy || !rec ? 0.6 : 1 }}>{busy ? "Saving…" : "Save feedback"}</button>
          {msg && <div style={{ marginTop: 8, fontSize: 12.5, color: msg.startsWith("Feedback") ? "#166534" : "#B91C1C" }}>{msg}</div>}
        </div>
      )}
    </div>
  );
}

const TABS = [
  ["dashboard", "My Dashboard"], ["candidates", "My Candidates"], ["schedule", "Interview Schedule"], ["assessment", "Assessment"],
  ["technical", "Technical Round"], ["hr", "HR Round"], ["evaluation", "Candidate Evaluation"], ["status", "Candidate Status"],
  ["shortlist", "Final Shortlist"], ["notifications", "Notifications"],
];
const MODE = { virtual: "Virtual", offline: "Walk-in", telephonic: "Telephonic" };
const th = { textAlign: "left", fontSize: 11, color: "#64748B", fontWeight: 800, padding: "8px 8px", borderBottom: "1px solid #E2E8F0" };
const td = { padding: "9px 8px", fontSize: 13, borderBottom: "1px solid #F1F5F9", verticalAlign: "top" };
const Tbl = ({ head, children, empty }) => {
  const rows = React.Children.toArray(children);
  return (
    <div style={{ ...box, overflowX: "auto" }}>
      {rows.length === 0 ? <div style={{ fontSize: 13, color: "#64748B" }}>{empty}</div> : (
        <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr>{head.map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead><tbody>{rows}</tbody></table>
      )}
    </div>
  );
};
const pillStyle = (bg, color) => ({ background: bg, color, borderRadius: 999, padding: "2px 10px", fontSize: 12, fontWeight: 800, whiteSpace: "nowrap" });
const STATUS = { selected: ["Selected", "#DCFCE7", "#166534"], rejected: ["Rejected", "#FEE2E2", "#B91C1C"], hold: ["On hold", "#FEF3C7", "#92400E"], pending: ["Pending", "#E0F2FE", "#075985"] };
const StatusPill = ({ s }) => { const [l, bg, c] = STATUS[s] || STATUS.pending; return <span style={pillStyle(bg, c)}>{l}</span>; };
const when = (v) => (v ? new Date(v).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "Not scheduled yet");

export default function PanelInterviews() {
  const { company, logout } = useCompanyAuth();
  const [data, setData] = useState(null);
  const [notes, setNotes] = useState({ unread: 0, notifications: [] });
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("dashboard");
  const loadNotes = useCallback(() => { companyApi.get("/company/hiring/panel/notifications").then((r) => setNotes(r.data)).catch(() => {}); }, []);
  const load = useCallback(() => {
    companyApi.get("/company/hiring/panel/my-interviews").then((r) => setData(r.data)).catch((e) => setErr(e.response?.data?.message || "Could not load your interviews."));
    loadNotes();
  }, [loadNotes]);
  useEffect(() => { load(); }, [load]);

  const items = data?.items || [];
  const crit = data?.criteria || [];
  const cut = data?.cutoffs || {};
  const needsMine = (i) => i.active && !i.myFeedback;
  const counts = {
    assigned: items.length,
    pending: items.filter(needsMine).length,
    done: items.filter((i) => i.myFeedback).length,
    selected: items.filter((i) => i.status === "selected").length,
    rejected: items.filter((i) => i.status === "rejected").length,
    hold: items.filter((i) => i.status === "hold").length,
  };
  const byRound = (r) => items.filter((i) => i.round === r);
  const stat = (label, v, color = "#0F1B3D") => <div style={{ ...box, marginBottom: 0, textAlign: "center" }}><div style={{ fontSize: 26, fontWeight: 900, color }}>{v}</div><div style={{ fontSize: 12, color: "#64748B", fontWeight: 700 }}>{label}</div></div>;
  const none = <div style={box}>No candidates have been allocated to you yet. Your admin will allocate interviews and you will get an email and a notification.</div>;
  const cards = (list) => (list.length ? list.map((it) => <InterviewCard key={it.id + it.round} it={it} criteria={crit} reload={load} />) : none);
  const feedbacks = items.flatMap((i) => (i.allFeedback || []).map((f) => ({ ...f, name: i.candidate.name, id: i.id })));
  const shortlist = items.filter((i) => (i.allFeedback || []).some((f) => f.final) || ["approval", "offered"].includes(i.stage));

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto", padding: "24px 16px", fontFamily: "var(--font-body)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, color: "#0F1B3D" }}>Panel Dashboard</h1>
          <div style={{ fontSize: 13, color: "#64748B" }}>{company?.companyName} · {data?.member?.name}{data?.member?.responsibility ? ` · ${data.member.responsibility}` : ""}{data?.member?.limit ? ` · limit ${data.member.limit}` : ""}</div>
        </div>
        <button type="button" onClick={logout} style={{ border: "1px solid #CBD5E1", background: "#fff", borderRadius: 8, padding: "7px 14px", fontWeight: 700, cursor: "pointer" }}>Sign out</button>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
        {TABS.map(([k, l], i) => (
          <button key={k} type="button" onClick={() => { setTab(k); if (k === "notifications" && notes.unread) companyApi.post("/company/hiring/panel/notifications/read").then(loadNotes).catch(() => {}); }}
            style={{ padding: "7px 12px", borderRadius: 999, border: "1px solid " + (tab === k ? "#E3A82B" : "#E2E8F0"), background: tab === k ? "#E3A82B" : "#fff", fontWeight: 800, fontSize: 12.5, cursor: "pointer", color: "#0F1B3D" }}>
            {i + 1} · {l}{k === "notifications" && notes.unread ? ` (${notes.unread})` : ""}
          </button>
        ))}
      </div>
      {err && <div style={{ ...box, color: "#B91C1C" }}>{err}</div>}

      {tab === "dashboard" && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10, marginBottom: 14 }}>
            {stat("Assigned candidates", counts.assigned)}{stat("Pending interviews", counts.pending, "#B45309")}{stat("Completed evaluations", counts.done, "#166534")}
            {stat("Selected", counts.selected, "#166534")}{stat("On hold", counts.hold, "#92400E")}{stat("Rejected", counts.rejected, "#B91C1C")}
          </div>
          <div style={box}>
            <div style={{ fontWeight: 800, marginBottom: 6 }}>Needs your feedback</div>
            {items.filter(needsMine).length ? items.filter(needsMine).map((i) => <div key={i.id + i.round} style={{ fontSize: 13, padding: "4px 0" }}>{i.candidate.name} · {i.round === "hr" ? "HR round" : "Technical round"} · {when(i.schedule.scheduledAt)}</div>) : <div style={{ fontSize: 13, color: "#64748B" }}>You are all caught up.</div>}
          </div>
        </>
      )}

      {tab === "candidates" && (
        <Tbl head={["CANDIDATE", "PROFILE", "ROUND", "ASSESSMENT", "STATUS"]} empty="No candidates allocated to you yet.">
          {items.map((i) => (
            <tr key={i.id + i.round}>
              <td style={td}><strong>{i.candidate.name}</strong></td>
              <td style={td}>{[i.candidate.city, i.candidate.experience, i.candidate.specialty].filter(Boolean).join(" · ") || "—"}<div style={{ fontSize: 11.5, color: "#64748B" }}>{[i.candidate.degree, i.candidate.college].filter(Boolean).join(" · ")}</div></td>
              <td style={td}>{i.round === "hr" ? "HR" : "Technical"}{!i.active && i.stage !== "rejected" ? <div style={{ fontSize: 11, color: "#64748B" }}>moved on</div> : null}</td>
              <td style={td}>{i.examPct != null ? `${i.examPct}%` : "—"}</td>
              <td style={td}><StatusPill s={i.status} /></td>
            </tr>
          ))}
        </Tbl>
      )}

      {tab === "schedule" && (
        <Tbl head={["DATE & TIME", "CANDIDATE", "ROUND", "MODE", "LINK / PLACE"]} empty="No interviews scheduled yet.">
          {[...items].sort((a, b) => String(a.schedule.scheduledAt || "9").localeCompare(String(b.schedule.scheduledAt || "9"))).map((i) => (
            <tr key={i.id + i.round}>
              <td style={td}>{when(i.schedule.scheduledAt)}</td>
              <td style={td}><strong>{i.candidate.name}</strong></td>
              <td style={td}>{i.round === "hr" ? "HR round" : "Technical round"}</td>
              <td style={td}>{MODE[i.schedule.mode] || i.schedule.mode || "—"}</td>
              <td style={td}>{i.schedule.meetingLink ? <a href={i.schedule.meetingLink} target="_blank" rel="noreferrer" style={{ color: "#2563EB", fontWeight: 700 }}>Join meeting →</a> : i.schedule.office || "—"}</td>
            </tr>
          ))}
        </Tbl>
      )}

      {tab === "assessment" && (
        <>
          <div style={{ fontSize: 12.5, color: "#64748B", marginBottom: 8 }}>Assessments are taken by the candidate on Talentera and graded automatically. Results of your candidates are shown here (pass mark {cut.exam ?? 65}%).</div>
          <Tbl head={["CANDIDATE", "ASSESSMENT SCORE", "RESULT"]} empty="No assessment results for your candidates yet.">
            {items.map((i) => (
              <tr key={i.id + i.round}>
                <td style={td}><strong>{i.candidate.name}</strong></td>
                <td style={td}>{i.examPct != null ? `${i.examPct}%` : "Not taken"}</td>
                <td style={td}>{i.examPct == null ? "—" : <span style={pillStyle(i.examPct >= (cut.exam ?? 65) ? "#DCFCE7" : "#FEE2E2", i.examPct >= (cut.exam ?? 65) ? "#166534" : "#B91C1C")}>{i.examPct >= (cut.exam ?? 65) ? "Cleared" : "Below cutoff"}</span>}</td>
              </tr>
            ))}
          </Tbl>
        </>
      )}

      {tab === "technical" && cards(byRound("technical"))}
      {tab === "hr" && <><div style={{ fontSize: 12.5, color: "#64748B", marginBottom: 8 }}>Student documents (10th, Intermediate, Graduation memos) are visible here for candidates in the HR round.</div>{cards(byRound("hr"))}</>}

      {tab === "evaluation" && (
        <Tbl head={["CANDIDATE", "ROUND", "SCORE", "RECOMMENDATION", "REASON", "SUBMITTED"]} empty="You have not submitted any evaluation yet. Open the Technical or HR round to evaluate.">
          {feedbacks.map((f, k) => (
            <tr key={f.id + f.round + k}>
              <td style={td}><strong>{f.name}</strong></td>
              <td style={td}>{f.round === "hr" ? "HR" : "Technical"}</td>
              <td style={td}>{f.pct != null ? `${f.pct}%` : "—"}</td>
              <td style={td}>{REC[f.recommendation]}{f.final ? " + final" : ""}</td>
              <td style={{ ...td, maxWidth: 260 }}>{f.reason}</td>
              <td style={td}>{when(f.at)}</td>
            </tr>
          ))}
        </Tbl>
      )}

      {tab === "status" && (
        ["selected", "hold", "rejected", "pending"].map((st) => {
          const list = items.filter((i) => i.status === st);
          return (
            <div key={st} style={{ marginBottom: 12 }}>
              <div style={{ margin: "6px 0" }}><StatusPill s={st} /> <span style={{ fontSize: 12.5, color: "#64748B" }}>{list.length} candidate{list.length === 1 ? "" : "s"}</span></div>
              {list.length > 0 && (
                <Tbl head={["CANDIDATE", "REASON", "FINAL APPROVAL / OFFER"]} empty="">
                  {list.map((i) => (
                    <tr key={i.id + i.round}>
                      <td style={td}><strong>{i.candidate.name}</strong></td>
                      <td style={{ ...td, maxWidth: 300 }}>{i.reason || "—"}</td>
                      <td style={td}>{i.finalApproval || "—"}{i.offer ? <div style={{ fontSize: 11.5, color: "#64748B" }}>Offer {i.offer.status}</div> : null}</td>
                    </tr>
                  ))}
                </Tbl>
              )}
            </div>
          );
        })
      )}

      {tab === "shortlist" && (
        <>
          <div style={{ fontSize: 12.5, color: "#64748B", marginBottom: 8 }}>Candidates you recommended for final selection, and where they stand. Final approval and offer letters are released by the admin.</div>
          <Tbl head={["CANDIDATE", "YOUR RECOMMENDATION", "ADMIN APPROVAL", "OFFER LETTER"]} empty="You have not recommended anyone for final selection yet. Tick “Also recommend for final selection” when you recommend a candidate.">
            {shortlist.map((i) => (
              <tr key={i.id + i.round}>
                <td style={td}><strong>{i.candidate.name}</strong></td>
                <td style={td}>{(i.allFeedback || []).some((f) => f.final) ? "Recommended for final selection" : "—"}</td>
                <td style={td}>{i.finalApproval || "In progress"}</td>
                <td style={td}>{i.offer ? `${i.offer.status}${i.offer.joinDate ? ` · joining ${new Date(i.offer.joinDate).toLocaleDateString("en-IN")}` : ""}` : "Not released"}</td>
              </tr>
            ))}
          </Tbl>
        </>
      )}

      {tab === "notifications" && (
        notes.notifications.length ? notes.notifications.map((n) => (
          <div key={n.id} style={{ ...box, borderLeft: "4px solid " + (n.read ? "#E2E8F0" : "#E3A82B") }}>
            <div style={{ fontWeight: 800, fontSize: 13.5 }}>{n.title}</div>
            <div style={{ fontSize: 13, color: "#334155" }}>{n.message}</div>
            <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 4 }}>{when(n.at)}</div>
          </div>
        )) : <div style={box}>No notifications yet. You will see new allocations, schedule changes and admin instructions here.</div>
      )}
    </div>
  );
}
