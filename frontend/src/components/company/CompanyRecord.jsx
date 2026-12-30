import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import companyApi from "../../api/companyClient";
import { Btn, Card, Pill } from "../hiring/hiringUi.jsx";
import { companyRecord } from "../../utils/companyRecord.js";
import "../../styles/deptDashboard.css";

export function CompanyRecordView({ goto, ...data }) {
  const r = companyRecord(data);
  return (
    <div className="dp">
      <Card title="What your company gives" right={<Pill bg={r.ready === r.outOf ? "#DCFCE7" : "#FEF3C7"} color={r.ready === r.outOf ? "#166534" : "#92400E"}>{r.ready} of {r.outOf} ready</Pill>}>
        <p className="dp-muted" style={{ margin: "0 0 6px" }}>Only you can give these. They show candidates that your company and its jobs are genuine.</p>
        {r.need.map((n) => (
          <div key={n.key} className="dp-row">
            <div className="dp-main" style={{ flexBasis: 300 }}><b>{n.name}</b><span>{n.why}</span></div>
            <div style={{ flex: "1 1 200px", minWidth: 0, overflowWrap: "anywhere" }}>{n.now}</div>
            <Pill bg={n.done ? "#DCFCE7" : n.optional ? "#F1F5F9" : "#FEF3C7"} color={n.done ? "#166534" : n.optional ? "#475569" : "#92400E"}>{n.done ? "Done" : n.optional ? "Optional" : "Needed"}</Pill>
            {n.goto ? <Btn small kind="ghost" onClick={() => goto(...n.goto)}>{n.button}</Btn> : <Link to="/companies/review"><Btn small kind="ghost">View profile</Btn></Link>}
          </div>
        ))}
      </Card>
      <Card title="What Talentera fills in" right={<Link to="/companies/review"><Btn small kind="navy">View company profile</Btn></Link>}>
        <p className="dp-muted" style={{ margin: "0 0 6px" }}>{r.source} You can check everything and ask for a change.</p>
        {r.stages.map((s) => (
          <div key={s.id} className="dp-row">
            <div className="dp-main"><b>{s.name}</b></div>
            <div style={{ flex: "1 1 160px", height: 8, borderRadius: 99, background: "var(--t-line)", overflow: "hidden" }} aria-hidden="true"><i style={{ display: "block", height: "100%", width: `${s.total ? Math.round((s.done / s.total) * 100) : 0}%`, background: "var(--t-ink)" }} /></div>
            <span className="dp-num">{s.done} of {s.total} filled</span>
          </div>
        ))}
      </Card>
    </div>
  );
}

/** Main admin: everything Talentera holds about the company, who fills it in, and what is still missing. */
export default function CompanyRecord({ goto }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true;
    setErr("");
    Promise.all([companyApi.get("/company/me"), companyApi.get("/company/team"), companyApi.get("/company/jobs"), companyApi.get("/company/integrations").catch(() => ({ data: {} }))])
      .then(([me, team, jobs, tools]) => { if (live) setData({ company: me.data.company || {}, users: team.data.users || [], limit: team.data.limits?.total || 0, jobs: jobs.data.jobs || [], tools: tools.data.integrations || null }); })
      .catch((e) => { if (live) setErr(e.response?.data?.message || "Could not load the company details."); });
    return () => { live = false; };
  }, [again]);
  if (err) return <Card><div role="alert" style={{ color: "#B91C1C", marginBottom: 10 }}>{err}</div><Btn small kind="ghost" onClick={() => setAgain(again + 1)}>Try again</Btn></Card>;
  if (!data) return <Card>Loading company details…</Card>;
  return <CompanyRecordView {...data} goto={goto} />;
}
