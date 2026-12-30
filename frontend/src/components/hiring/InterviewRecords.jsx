import React, { useEffect, useMemo, useState } from "react";
import companyApi from "../../api/companyClient";
import { Btn, Card, Pill, fmtDay } from "./hiringUi.jsx";

const REC = { advance: ["Next round", "#DCFCE7", "#166534"], hold: ["Hold", "#FEF3C7", "#92400E"], reject: ["Not recommended", "#FEE2E2", "#B91C1C"] };
const field = { padding: "9px 12px", border: "1.5px solid #CBD5E1", borderRadius: 10, fontSize: 13, background: "#fff", color: "var(--t-ink, #0F1B3D)" };

/** Text safe to open in Excel: quoted, and never read as a formula. */
export const csvCell = (v) => { const s = String(v ?? "").replace(/\r?\n/g, " "); return `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };

/** Every interview result, kept in one place for the Training Manager and the admins. */
export default function InterviewRecords() {
  const [records, setRecords] = useState(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [job, setJob] = useState("");
  const [rec, setRec] = useState("");
  const [open, setOpen] = useState("");
  useEffect(() => {
    let live = true;
    companyApi.get("/company/hiring/members/interview-records").then((r) => { if (live) setRecords(r.data.records || []); }).catch((e) => { if (live) setErr(e.response?.data?.message || "Could not load the interview records."); });
    return () => { live = false; };
  }, []);
  const jobs = useMemo(() => [...new Set((records || []).map((r) => r.jobTitle).filter(Boolean))].sort(), [records]);
  const list = (records || []).filter((r) => (!job || r.jobTitle === job) && (!rec || r.recommendation === rec) && (!q.trim() || `${r.candidate} ${r.email} ${r.specialty} ${r.interviewer}`.toLowerCase().includes(q.trim().toLowerCase())));
  const download = () => {
    const head = ["Date", "Candidate", "Email", "Specialty", "Job", "Round", "Interviewer", "Score %", "Recommendation", "Reason", "Notes"];
    const rows = list.map((r) => [r.at ? fmtDay(r.at) : "", r.candidate, r.email, r.specialty, r.jobTitle, r.round, r.interviewer, r.pct ?? "", REC[r.recommendation]?.[0] || "", r.reason, r.notes]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + [head, ...rows].map((x) => x.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = "interview-records.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  if (err) return <Card title="Interview records"><div role="alert" style={{ color: "#B91C1C" }}>{err}</div></Card>;
  if (!records) return <Card title="Interview records"><div>Loading…</div></Card>;
  return (
    <Card title={`Interview records (${list.length})`} right={list.length > 0 && <Btn small kind="ghost" onClick={download}>Download for Excel</Btn>}>
      {records.length === 0 ? <div style={{ color: "#64748B", fontSize: 13 }}>No results yet. When an interviewer submits their feedback, it is stored here.</div> : (
        <>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
            <input aria-label="Search" placeholder="Search candidate, specialty or interviewer" value={q} onChange={(e) => setQ(e.target.value)} style={{ ...field, flex: "1 1 220px", minWidth: 0 }} />
            <select aria-label="Job" value={job} onChange={(e) => setJob(e.target.value)} style={{ ...field, maxWidth: "100%" }}><option value="">All jobs</option>{jobs.map((j) => <option key={j}>{j}</option>)}</select>
            <select aria-label="Recommendation" value={rec} onChange={(e) => setRec(e.target.value)} style={field}><option value="">All results</option>{Object.entries(REC).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
          </div>
          {list.length === 0 && <div style={{ color: "#64748B", fontSize: 13 }}>Nothing matches these filters.</div>}
          {list.map((r) => {
            const t = REC[r.recommendation] || [r.recommendation || "—", "#F1F5F9", "#334155"];
            const on = open === r.id;
            return (
              <div key={r.id} style={{ borderTop: "1px solid var(--t-line, #E2E8F0)", padding: "12px 0" }}>
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
                  <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 14, overflowWrap: "anywhere" }}>{r.candidate}</div>
                    <div style={{ fontSize: 12.5, color: "#64748B" }}>{[r.jobTitle, r.specialty].filter(Boolean).join(" · ")}</div>
                  </div>
                  <div style={{ flex: "1 1 170px", fontSize: 12.5, color: "#334155" }}>{r.round}<div style={{ color: "#64748B" }}>{[r.interviewer, r.at && fmtDay(r.at)].filter(Boolean).join(" · ")}</div></div>
                  <strong style={{ fontSize: 16, minWidth: 48, color: r.pct != null && r.passMark && r.pct < r.passMark ? "#B91C1C" : "var(--t-ink, #0F1B3D)" }}>{r.pct != null ? `${r.pct}%` : "—"}</strong>
                  <Pill bg={t[1]} color={t[2]}>{t[0]}</Pill>
                  <Btn small kind="ghost" aria-expanded={on} onClick={() => setOpen(on ? "" : r.id)}>{on ? "Hide" : "Details"}</Btn>
                </div>
                {on && (
                  <div style={{ background: "var(--t-tint, #F8FAFC)", borderRadius: 10, padding: 14, marginTop: 10, fontSize: 13, color: "#334155", overflowWrap: "anywhere" }}>
                    {r.reason && <div><strong>Reason: </strong>{r.reason}</div>}
                    {r.notes && <div style={{ marginTop: 6, whiteSpace: "pre-line" }}><strong>Notes: </strong>{r.notes}</div>}
                    {r.scores.map((s) => <div key={s.label} style={{ display: "flex", justifyContent: "space-between", gap: 12, borderTop: "1px solid var(--t-line, #E2E8F0)", padding: "6px 0", marginTop: 6 }}><span>{s.label}</span><strong style={{ whiteSpace: "nowrap" }}>{s.value} / 10</strong></div>)}
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </Card>
  );
}
