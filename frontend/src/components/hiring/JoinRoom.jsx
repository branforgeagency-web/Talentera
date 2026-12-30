import React, { useEffect, useState } from "react";
import { Btn, fmtDate } from "./hiringUi.jsx";
import { fmtMinutes } from "../../utils/interviewType";

const MIN = 60 * 1000;
export const POLL_MS = 15000;

/** An interview that could start now: from 30 minutes before its slot until 3 hours after it. */
export const isDueNow = (scheduledAt, now = Date.now()) => {
  const t = scheduledAt ? new Date(scheduledAt).getTime() : NaN;
  return Number.isFinite(t) && now >= t - 30 * MIN && now <= t + 180 * MIN;
};

/** Calls refresh() every 15 seconds while `on`, so "Candidate joined" appears without reloading the page. */
export function useJoinPolling(on, refresh) {
  const latest = React.useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => { if (!document.hidden) latest.current(); }, POLL_MS);
    return () => clearInterval(t);
  }, [on]);
}

const row = { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" };
const small = { fontSize: 11.5, color: "#475569" };

/** A real link, so the browser never blocks it as a pop-up. `onJoin` records the interviewer and starts the clock. */
function RoomLink({ link, onJoin, children, quiet = false }) {
  const look = quiet
    ? { color: "var(--t-acct, #1D4ED8)", fontWeight: 700, fontSize: 11.5 }
    : { display: "inline-block", background: "linear-gradient(135deg,#16A34A,#15803D)", color: "#fff", borderRadius: 8, padding: "7px 12px", fontWeight: 800, fontSize: 12.5, textDecoration: "none" };
  return <a href={link} target="_blank" rel="noreferrer" onClick={onJoin} style={look}>{children}</a>;
}

/**
 * What the interviewer can do with an interview right now.
 *   video:  waiting for the candidate -> "Join interview room" once the candidate has joined -> "End interview"
 *   phone / in person: there is no room to join, so the interviewer starts and ends it by hand
 * `time` is the interviewer's own { startedAt, endedAt, minutes } record, if any.
 */
export default function JoinRoom({ link, mode, scheduledAt, candidateJoinedAt, time, busy, onJoin, onStart, onEnd }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const video = Boolean(link);

  if (time?.endedAt) {
    return (
      <span style={row}>
        {time.minutes != null && <span style={small}>Duration {fmtMinutes(time.minutes)}</span>}
        {video && <RoomLink link={link} quiet>Open room again</RoomLink>}
      </span>
    );
  }
  const joined = candidateJoinedAt ? <span role="status" style={{ fontSize: 11.5, fontWeight: 700, color: "#166534" }}>● Candidate joined {fmtDate(candidateJoinedAt)}</span> : null;
  if (time?.startedAt) {
    return (
      <span style={row}>
        {joined}
        {video && <RoomLink link={link} onJoin={onJoin}>Join interview room</RoomLink>}
        <Btn small kind="ghost" disabled={busy} onClick={onEnd}>End interview</Btn>
      </span>
    );
  }
  if (video) {
    if (joined) return <span style={row}>{joined}<RoomLink link={link} onJoin={onJoin}>Join interview room</RoomLink></span>;
    // The invitation email also carries the link, so a candidate can be in the room without Talentera knowing.
    const slot = scheduledAt ? new Date(scheduledAt).getTime() : NaN;
    const canJoinAnyway = !Number.isFinite(slot) || now >= slot;
    return (
      <span style={row}>
        <span style={small}>Waiting for the candidate to join</span>
        {canJoinAnyway && <RoomLink link={link} onJoin={onJoin} quiet>Join anyway</RoomLink>}
      </span>
    );
  }
  if (["virtual", "online"].includes(mode)) return <span style={small}>Add the meeting link to open the interview room</span>;
  return scheduledAt ? <Btn small kind="ghost" disabled={busy} onClick={onStart}>Start interview</Btn> : null;
}
