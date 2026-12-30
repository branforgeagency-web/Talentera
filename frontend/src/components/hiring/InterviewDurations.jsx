import React, { useState } from "react";
import { Card, Pill, inputStyle, fmtDate } from "./hiringUi.jsx";
import { fmtMinutes } from "../../utils/interviewType";

const cell = { padding: "7px 8px", borderTop: "1px solid #F1F5F9", fontSize: 12.5, verticalAlign: "top" };
const headCell = { padding: "6px 8px", fontSize: 11.5, color: "#64748B", textAlign: "left", whiteSpace: "nowrap" };
const Grid = ({ head, children }) => (
  <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr>{head.map((h) => <th key={h} style={headCell}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
);

/** Duration as text, with the reason when there is none. */
export function DurationText({ x }) {
  if (x.minutes != null) return <b>{fmtMinutes(x.minutes)}</b>;
  return x.status === "running" ? <Pill bg="#DBEAFE" color="#1D4ED8">In progress</Pill> : <span style={{ color: "#94A3B8" }}>Not recorded</span>;
}

/** Admin: how long each recruiter took for each interview round. */
export default function InterviewDurations({ rows = [], summary = [] }) {
  const [who, setWho] = useState("");
  const [round, setRound] = useState("");
  const [all, setAll] = useState(false);
  const people = [...new Map(rows.map((r) => [r.memberId, r.member || "Interviewer"])).entries()];
  const roundKey = (r) => r.roundName;
  const rounds = [...new Set(rows.map(roundKey))];
  const keep = (r) => (!who || r.memberId === who) && (!round || roundKey(r) === round);
  const list = rows.filter(keep);
  const shown = all ? list : list.slice(0, 15);
  return (
    <Card title="Interview duration by recruiter and round" right={rows.length > 0 && (
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <select aria-label="Recruiter" value={who} onChange={(e) => setWho(e.target.value)} style={inputStyle}><option value="">All recruiters</option>{people.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
        <select aria-label="Round" value={round} onChange={(e) => setRound(e.target.value)} style={inputStyle}><option value="">All rounds</option>{rounds.map((r) => <option key={r} value={r}>{r}</option>)}</select>
      </div>
    )}>
      {!rows.length ? <div style={{ fontSize: 13, color: "#64748B" }}>No interviews yet. Durations appear once interviewers start and end their interviews.</div> : (
        <>
          <Grid head={["Recruiter", "Round", "Interviews", "Average time", "Total time", "Longest"]}>
            {summary.filter(keep).map((s) => (
              <tr key={`${s.memberId}-${s.roundName}`}>
                <td style={cell}><b>{s.member || "Interviewer"}</b></td><td style={cell}>{s.roundName}</td>
                <td style={cell}>{s.interviews}{s.timed < s.interviews && <span style={{ color: "#94A3B8" }}> ({s.timed} timed)</span>}</td>
                <td style={cell}><b>{fmtMinutes(s.avgMin)}</b></td><td style={cell}>{s.timed ? fmtMinutes(s.totalMin) : "—"}</td><td style={cell}>{s.timed ? fmtMinutes(s.longestMin) : "—"}</td>
              </tr>
            ))}
          </Grid>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: "var(--t-ink, #1E3A8A)", margin: "18px 0 6px" }}>EACH INTERVIEW ({list.length})</div>
          <Grid head={["Candidate", "Round", "Recruiter", "Started", "Ended", "Duration", "Planned"]}>
            {shown.map((x, i) => (
              <tr key={`${x.id}-${x.memberId}-${x.round}-${x.roundId}-${i}`}>
                <td style={cell}><b>{x.candidate}</b><div style={{ color: "#94A3B8", fontSize: 11 }}>{x.code}{x.jobTitle ? ` · ${x.jobTitle}` : ""}</div></td>
                <td style={cell}>{x.roundName}</td><td style={cell}>{x.member || "Interviewer"}</td>
                <td style={cell}>{fmtDate(x.startedAt)}</td><td style={cell}>{fmtDate(x.endedAt)}{x.endedAt && x.endedBy === "feedback" && <div style={{ color: "#94A3B8", fontSize: 11 }}>when feedback was saved</div>}</td>
                <td style={cell}><DurationText x={x} /></td><td style={cell}>{fmtMinutes(x.plannedMin)}</td>
              </tr>
            ))}
          </Grid>
          {list.length > shown.length && <button type="button" onClick={() => setAll(true)} style={{ background: "none", border: "none", color: "var(--t-acct, #1D4ED8)", fontWeight: 800, fontSize: 12.5, cursor: "pointer", padding: "10px 0 0" }}>Show all {list.length}</button>}
        </>
      )}
    </Card>
  );
}
