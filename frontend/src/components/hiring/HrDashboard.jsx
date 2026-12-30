import React, { useCallback, useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { Btn, Card, Pill } from "./hiringUi.jsx";
import { hrWork } from "../../utils/hrWork.js";
import SpecialtyBoard from "./SpecialtyBoard.jsx";
import "../../styles/hrDashboard.css";

const time = (v) => new Date(v).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const day = (v) => new Date(v).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

function Interviews({ list, showDay = false }) {
  return list.map((x, i) => (
    <div key={`${x.id}-${x.at}-${i}`} className="hrd-row">
      <strong className="hrd-time">{showDay && <span>{day(x.at)}</span>}{time(x.at)}</strong>
      <div className="hrd-main"><b>{x.name}</b><span>{[x.round, x.jobTitle].filter(Boolean).join(" · ")}</span></div>
      <span className="hrd-side">{x.interviewers.length ? x.interviewers.join(", ") : "No interviewer yet"}</span>
    </div>
  ));
}

/** The dashboard itself, from loaded data. */
export function HrDashboardView({ data, jobs, goto, now, mode = "hr", access, onChanged }) {
  const w = hrWork(data, now);
  if (mode === "training") return (
    <div className="hrd">
      <SpecialtyBoard data={data} jobs={jobs} goto={goto} access={access} onChanged={onChanged} />
      <Card title={`Today's interviews (${w.today.length})`}>
        {w.today.length ? <Interviews list={w.today} /> : <div className="hrd-empty">No interviews today.</div>}
        {w.week.length > 0 && <><h4 className="hrd-sub">Next 7 days</h4><Interviews list={w.week.slice(0, 5)} showDay /></>}
      </Card>
    </div>
  );
  const open = jobs.filter((j) => j.published && !j.closedAt);
  const admin = mode === "admin";
  const members = [...(data.members || [])].filter((m) => m.active !== false).sort((a, b) => (b.pendingFeedback || 0) - (a.pendingFeedback || 0));
  // A recruiter handles the applicants; allocation and decisions are the HR Manager's.
  const needs = { applicants: "applicants.shortlist", allocate: "interviews.assign", schedule: "interviews.assign", late: "interviews.assign", approve: "offers.approve", offers: "offers.approve" };
  // Only the tasks this login may do. Without its own access list, a recruiter handles the applicants only.
  const todo = Array.isArray(access) ? w.todo.filter((t) => access.includes(needs[t.key])) : mode === "recruiter" ? w.todo.filter((t) => t.key === "applicants") : w.todo;
  const max = Math.max(1, ...w.funnel.map(([, n]) => n));
  return (
    <div className="hrd">
      {admin ? (
        <Card title="Hiring so far" right={<Btn small kind="navy" onClick={() => goto("progress")}>See every candidate</Btn>}>
          <div className="spb-nums">
            {[["Open jobs", open.length], ["New applicants", data.newApplicants || 0], ["Candidates in process", data.totals?.candidates || 0], ["Interviews done", data.totals?.sessionsCompleted || 0], ["Waiting for final approval", data.totals?.awaitingFinalApproval || 0], ["Offers released", data.totals?.offersReleased || 0]].map(([l, v]) => <div key={l}><b>{v}</b><span>{l}</span></div>)}
          </div>
        </Card>
      ) : (
        <section aria-label="Your work now">
          <h2 className="hrd-h">Your work now</h2>
          {todo.length === 0
            ? <Card><div className="hrd-empty">Nothing is waiting for you.{open.length === 0 ? " Post a job to start getting applicants." : ""}</div></Card>
            : (
              <div className="hrd-tasks">
                {todo.map((t) => (
                  <button key={t.key} type="button" className="hrd-task" onClick={() => goto(...t.to)}>
                    <b>{t.count}</b>
                    <span className="hrd-main"><strong>{t.label}</strong><span>{t.help}</span></span>
                    <em>{t.button}</em>
                  </button>
                ))}
              </div>
            )}
        </section>
      )}

      <div className="hrd-two">
        <Card title={`Today's interviews (${w.today.length})`} right={mode === "hr" && <Btn small kind="ghost" onClick={() => goto("panel", "scheduling")}>All interviews</Btn>}>
          {w.today.length ? <Interviews list={w.today} /> : <div className="hrd-empty">No interviews today.</div>}
          {w.week.length > 0 && <><h4 className="hrd-sub">Next 7 days</h4><Interviews list={w.week.slice(0, 5)} showDay /></>}
        </Card>
        <Card title="Candidates by stage" right={!admin && <Btn small kind="ghost" onClick={() => goto("candidates", "all")}>All candidates</Btn>}>
          {w.funnel.map(([label, n]) => (
            <div key={label} className="hrd-stage"><span>{label}</span><i><u style={{ width: `${n ? Math.max(4, Math.round((n / max) * 100)) : 0}%` }} /></i><b>{n}</b></div>
          ))}
          <div className="hrd-foot">{data.totals?.onHold || 0} on hold · {data.totals?.rejected || 0} rejected</div>
        </Card>
      </div>

      <div className={mode === "hr" ? "hrd-two" : undefined}>
      <Card title={`Open jobs (${open.length})`} right={!admin && <Btn small kind="gold" onClick={() => goto("jobs")}>{open.length ? "Post or manage jobs" : "Post a job"}</Btn>}>
        {open.length === 0 && <div className="hrd-empty">No open jobs. Candidates can apply as soon as {admin ? "your HR Manager posts one" : "you post one"}.</div>}
        {open.slice(0, 6).map((j) => (
          <div key={j.jobId} className="hrd-row">
            <div className="hrd-main"><b>{j.fields?.roletitle || "Untitled role"}</b><span>{[[].concat(j.fields?.location || []).join(", "), j.fields?.openings && `${j.fields.openings} opening${Number(j.fields.openings) === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</span></div>
            <span className="hrd-side"><b>{j.applicantsCount || 0}</b> applicant{j.applicantsCount === 1 ? "" : "s"}</span>
          </div>
        ))}
        {open.length > 6 && <div className="hrd-foot">and {open.length - 6} more</div>}
      </Card>
      {mode === "hr" && (
        <Card title={`Panel members (${members.length})`} right={<Btn small kind="ghost" onClick={() => goto("panel", "register")}>Add panel member</Btn>}>
          {members.length === 0 && <div className="hrd-empty">No panel members yet. Add the people who will interview candidates.</div>}
          {members.slice(0, 6).map((m) => {
            const full = m.limit > 0 && m.allocated >= m.limit;
            return (
              <div key={m.id} className="hrd-row">
                <div className="hrd-main"><b>{m.name}</b><span>{m.expertise || m.responsibility || "Interviewer"}</span></div>
                <span className="hrd-side">{m.allocated || 0}{m.limit > 0 ? ` of ${m.limit}` : ""} allocated</span>
                {m.pendingFeedback > 0 ? <Pill bg="#FEF3C7" color="#92400E">{m.pendingFeedback} pending</Pill> : full ? <Pill>Full</Pill> : <Pill bg="#DCFCE7" color="#166534">Free</Pill>}
              </div>
            );
          })}
          {members.length > 6 && <div className="hrd-foot">and {members.length - 6} more</div>}
        </Card>
      )}
      </div>
    </div>
  );
}

/** First page of every login that follows candidates. mode: hr | recruiter | admin (view only) | training. */
export default function HrDashboard({ goto, mode = "hr", access }) {
  const [data, setData] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    setErr("");
    return Promise.all([companyApi.get("/company/hiring/members/dashboard"), companyApi.get("/company/jobs")])
      .then(([a, b]) => { setData(a.data); setJobs(b.data?.jobs || []); })
      .catch((e) => setErr(e.response?.data?.message || "Could not load your dashboard."));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (err) return <Card><div role="alert" style={{ color: "#B91C1C", marginBottom: 10 }}>{err}</div><Btn small kind="ghost" onClick={load}>Try again</Btn></Card>;
  if (!data) return <Card>Loading your dashboard…</Card>;
  return <HrDashboardView data={data} jobs={jobs} goto={goto} mode={mode} access={access} onChanged={load} />;
}
