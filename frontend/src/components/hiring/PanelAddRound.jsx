import React, { useEffect, useState } from "react";
import companyApi from "../../api/companyClient";

export const MODE_LABELS = { online: "Online (video call)", offline: "In person", phone: "Phone call" };

export const blankExtraRound = () => ({
  on: false, name: "", description: "", mode: "online", durationMin: 30, cutoffPct: 60,
  reason: "", interviewerIds: ["self"], scheduledAt: "", meetingLink: "", phone: "", location: "",
});

/** Why the round cannot be sent yet ("" when it can). */
export function extraRoundProblem(x) {
  if (!x || !x.on) return "";
  if (String(x.name || "").trim().length < 2) return "Give the extra round a name.";
  const dur = Number(x.durationMin), cut = Number(x.cutoffPct);
  if (!Number.isFinite(dur) || dur < 10 || dur > 240) return "The duration must be between 10 and 240 minutes.";
  if (!Number.isFinite(cut) || cut < 1 || cut > 100) return "The pass mark must be between 1 and 100.";
  if (String(x.reason || "").trim().length < 5) return "Say why this candidate needs an extra round (at least 5 characters).";
  if (!x.interviewerIds.length) return "Choose who will conduct the extra round.";
  if (x.scheduledAt && new Date(x.scheduledAt).getTime() <= Date.now()) return "Pick a date and time in the future.";
  return "";
}

/** The body sent to the backend as `addRound`. */
export function extraRoundPayload(x) {
  return {
    name: x.name.trim(), reason: x.reason.trim(), description: x.description.trim(), mode: x.mode, durationMin: Number(x.durationMin), cutoffPct: Number(x.cutoffPct),
    interviewerIds: x.interviewerIds,
    ...(x.scheduledAt ? { scheduledAt: new Date(x.scheduledAt).toISOString(), meetingLink: x.meetingLink.trim(), phone: x.phone.trim(), location: x.location.trim() } : {}),
  };
}

/**
 * Lets a panel member add a one-off extra round for this candidate (no admin approval) and choose who conducts it:
 * themselves or other panel members. Shown while the member is recommending the next round.
 */
export default function PanelAddRound({ value, onChange, allowed = true }) {
  const [members, setMembers] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!value.on || members) return undefined;
    let live = true;
    companyApi.get("/company/hiring/panel/members-directory")
      .then((r) => { if (live) setMembers(r.data.members || []); })
      .catch((e) => { if (live) setErr(e.response?.data?.message || "Could not load panel members."); });
    return () => { live = false; };
  }, [value.on, members]);

  const set = (k, v) => onChange({ ...value, [k]: v });
  const picked = value.interviewerIds;
  const toggle = (id) => set("interviewerIds", picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id].slice(0, 6));
  const me = (members || []).find((m) => m.isMe);
  const canTakeSelf = !me || me.canTakeExtra;

  if (!allowed) return <div className="pd-note">Your admin has turned off adding extra rounds from the Panel Dashboard. The candidate will move to the next configured round.</div>;
  return (
    <div className="pd-addround">
      <label className="pd-addround-toggle">
        <input type="checkbox" checked={value.on} onChange={(e) => set("on", e.target.checked)} />
        <span><b>Add an extra round before the next stage</b><em>Only for this candidate. No admin approval needed. You can conduct it yourself or give it to another panel member.</em></span>
      </label>
      {value.on && (
        <div className="pd-addround-body">
          <div className="pd-addround-grid">
            <div className="pd-addround-wide">
              <div className="pd-label">ROUND NAME *</div>
              <input className="pd-input" maxLength={60} value={value.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Managerial round, Case study, Client round" />
            </div>
            <div>
              <div className="pd-label">MODE</div>
              <select className="pd-input" value={value.mode} onChange={(e) => set("mode", e.target.value)}>
                {Object.entries(MODE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>
            <div>
              <div className="pd-label">MINUTES</div>
              <input className="pd-input" type="number" min="10" max="240" value={value.durationMin} onChange={(e) => set("durationMin", e.target.value)} />
            </div>
            <div>
              <div className="pd-label">PASS MARK %</div>
              <input className="pd-input" type="number" min="1" max="100" value={value.cutoffPct} onChange={(e) => set("cutoffPct", e.target.value)} />
            </div>
            <div className="pd-addround-wide">
              <div className="pd-label">WHY DOES THIS CANDIDATE NEED IT? * (SHOWN TO THE ADMIN)</div>
              <input className="pd-input" maxLength={300} value={value.reason} onChange={(e) => set("reason", e.target.value)} placeholder="e.g. Borderline on coding, needs a manager's view before HR" />
            </div>
            <div className="pd-addround-wide">
              <div className="pd-label">WHAT IT COVERS (OPTIONAL, SHOWN TO THE CANDIDATE)</div>
              <input className="pd-input" maxLength={300} value={value.description} onChange={(e) => set("description", e.target.value)} placeholder="A short line about this round" />
            </div>
          </div>

          <div className="pd-label">WHO CONDUCTS IT *</div>
          {err && <div className="pd-msg bad">{err}</div>}
          <div className="pd-addround-people">
            <label className={`pd-chip${picked.includes("self") ? " on" : ""}${!canTakeSelf ? " off" : ""}`}>
              <input type="checkbox" disabled={!canTakeSelf} checked={picked.includes("self")} onChange={() => toggle("self")} />
              I will conduct it
            </label>
            {(members || []).filter((m) => !m.isMe).map((m) => (
              <label key={m.id} className={`pd-chip${picked.includes(m.id) ? " on" : ""}${!m.canTakeExtra ? " off" : ""}`} title={!m.canTakeExtra ? "This login is not allowed to run extra rounds" : m.limit > 0 ? `${m.assigned} of ${m.limit} interviews` : ""}>
                <input type="checkbox" disabled={!m.canTakeExtra} checked={picked.includes(m.id)} onChange={() => toggle(m.id)} />
                {m.name}{m.designation ? <small> · {m.designation}</small> : null}
              </label>
            ))}
            {!members && !err && <span className="pd-muted">Loading panel members…</span>}
          </div>
          {!canTakeSelf && <div className="pd-note">Your login is not set to run extra rounds, so choose another member (or ask your admin to switch Extra rounds on for you).</div>}

          <div className="pd-label">DATE AND TIME (OPTIONAL, THE CANDIDATE IS NOTIFIED)</div>
          <input className="pd-input" type="datetime-local" value={value.scheduledAt} onChange={(e) => set("scheduledAt", e.target.value)} />
          {value.scheduledAt && value.mode === "online" && <input className="pd-input" style={{ marginTop: 8 }} value={value.meetingLink} onChange={(e) => set("meetingLink", e.target.value)} placeholder="Meeting link https://... (optional, the interviewer can add it later)" />}
          {value.scheduledAt && value.mode === "phone" && <input className="pd-input" style={{ marginTop: 8 }} value={value.phone} onChange={(e) => set("phone", e.target.value)} placeholder="Phone number to call" />}
          {value.scheduledAt && value.mode === "offline" && <input className="pd-input" style={{ marginTop: 8 }} value={value.location} onChange={(e) => set("location", e.target.value)} placeholder="Venue" />}
          {!value.scheduledAt && <div className="pd-note">Without a date the round starts as waiting for a date. You or the admin can set it afterwards.</div>}
        </div>
      )}
    </div>
  );
}
