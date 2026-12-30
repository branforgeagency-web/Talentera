import React, { useCallback, useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { useCompanyAuth } from "../../context/CompanyAuthContext.jsx";
import { Btn, Card, Pill } from "../hiring/hiringUi.jsx";
import "../../styles/deptDashboard.css";

const VIEWS = [["tools", "Overview"], ["connect", "Connect tools"], ["toolrequests", "Tool requests"], ["toollog", "Delivery log"]];
const TOOLS = [
  ["slack", "slackWebhookUrl", "Slack channel", "https://hooks.slack.com/services/...", "In Slack, create an Incoming Webhook for the channel and paste its address here."],
  ["webhook", "atsWebhookUrl", "Your ATS or another system", "https://api.yourcompany.com/talentera", "We send each update to this address as JSON (see the example below)."],
];
const ASK = ["Zoho Recruit", "Darwinbox", "Workday", "Greenhouse", "Lever", "Google Calendar", "Microsoft Teams", "Zoom", "SAP SuccessFactors"];
const REQUEST_FIELDS = ["toolsList", "ssoEnabled", "apiAccessRequested", "notes"];
const EXAMPLE = `{
  "event": "hiring_update",
  "title": "New application",
  "message": "Asha applied for Medical Coder",
  "company": "Your company",
  "at": "2026-12-30T04:15:00.000Z"
}`;
const when = (v) => new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Connected or not, and whether the last update got through. */
export function toolState(url, log, tool) {
  const last = (log || []).find((l) => l.tool === tool);
  if (!url) return { key: "off", label: "Not connected", bg: "#F1F5F9", color: "#475569", last: null };
  if (last && !last.ok) return { key: "failing", label: "Last update failed", bg: "#FEE2E2", color: "#B91C1C", last };
  return { key: "on", label: last ? "Working" : "Connected", bg: "#DCFCE7", color: "#166534", last: last || null };
}
const reason = (l) => (l.status ? `the other side answered with error ${l.status}` : "the address could not be reached");

/** The screens, from loaded data. */
export function ToolsView({ saved, log, view, canEdit, save, runTest }) {
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState({});
  useEffect(() => { setForm(saved); }, [saved]);
  const act = async (key, fn, okText) => {
    setBusy(key); setNote({});
    try { const t = await fn(); setNote({ [key]: { ok: true, t: t || okText } }); } catch (e) { setNote({ [key]: { ok: false, t: e.response?.data?.message || "That did not work. Please try again." } }); }
    setBusy("");
  };
  const Note = ({ k }) => (note[k] ? <div role={note[k].ok ? "status" : "alert"} className={`dp-msg ${note[k].ok ? "ok" : "no"}`} style={{ marginTop: 10 }}>{note[k].t}</div> : null);

  if (view === "connect") return (
    <div className="dp">
      {!canEdit && <div className="dp-msg no">You can view these settings. Ask your main admin if you need to change them.</div>}
      {TOOLS.map(([tool, field, name, hint, help]) => {
        const st = toolState(saved[field], log, tool);
        const value = form[field] || "";
        return (
          <Card key={tool} title={name} right={<Pill bg={st.bg} color={st.color}>{st.label}</Pill>}>
            <label htmlFor={`hook-${tool}`} style={{ fontWeight: 700 }}>Webhook address</label>
            <input id={`hook-${tool}`} className="dp-in" type="url" disabled={!canEdit} value={value} placeholder={hint} onChange={(e) => setForm({ ...form, [field]: e.target.value })} style={{ margin: "6px 0" }} />
            <div className="dp-muted">{help}</div>
            {st.key === "on" && <div className="dp-muted" style={{ marginTop: 6 }}>{st.last ? `Last update delivered ${when(st.last.at)}` : "Nothing sent yet. New jobs, applications and results go there as they happen."}</div>}
            {st.key === "failing" && <div className="dp-muted" style={{ marginTop: 6, color: "#B91C1C" }}>The last update failed because {reason(st.last)}. Check the address and test it again.</div>}
            {canEdit && (
              <div className="dp-acts" style={{ marginTop: 12 }}>
                <Btn small kind="navy" disabled={!value.trim() || Boolean(busy)} onClick={() => act(tool, async () => { await save({ [field]: value }); return runTest(tool); })}>{busy === tool ? "Sending…" : "Save and test"}</Btn>
                {saved[field] && <Btn small kind="ghost" disabled={Boolean(busy)} onClick={() => { if (window.confirm(`Disconnect ${name}? Updates will stop going there.`)) act(tool, () => save({ [field]: "" }).then(() => ""), "Disconnected."); }}>Disconnect</Btn>}
              </div>
            )}
            <Note k={tool} />
          </Card>
        );
      })}
      <details className="dp-dev"><summary>Example for your developer</summary><p className="dp-muted">Each update is one POST request with this JSON. Answer with any 2xx code within 6 seconds.</p><pre>{EXAMPLE}</pre></details>
    </div>
  );

  if (view === "tools") {
    const asks = [...(saved.toolsList || []), ...(saved.ssoEnabled ? ["Single sign-on (SSO)"] : []), ...(saved.apiAccessRequested ? ["Talentera API key"] : [])];
    const on = TOOLS.filter(([, f]) => saved[f]).length;
    const failed = log.filter((l) => !l.ok).length;
    return (
      <div className="dp">
        <div className="dp-kpis">
          {[["Tools connected", `${on} of ${TOOLS.length}`, on ? "good" : ""], ["Requested from Talentera", asks.length, ""], ["Updates delivered", log.length - failed, "good"], ["Updates failed", failed, failed ? "bad" : ""]].map(([l, v, t]) => <div key={l} className={`dp-kpi ${t}`}><span>{l}</span><b>{v}</b><small>{/^Updates/.test(l) ? "Latest 100, last 30 days" : " "}</small></div>)}
        </div>
        <Card title="Connected tools">
          {TOOLS.map(([tool, field, name]) => { const st = toolState(saved[field], log, tool); return <div key={tool} className="dp-row"><div className="dp-main"><b>{name}</b><span>{st.last ? `Last update ${when(st.last.at)}` : saved[field] ? "Nothing sent yet" : "Add its address under Connect Tools"}</span></div><Pill bg={st.bg} color={st.color}>{st.label}</Pill></div>; })}
        </Card>
        <Card title="Requested from Talentera">{asks.length === 0 ? <div className="dp-muted">Nothing requested. Ask for Zoom, Google Calendar and other tools under Tool Requests.</div> : <div className="dp-chips">{asks.map((a) => <Pill key={a}>{a}</Pill>)}</div>}</Card>
      </div>
    );
  }
  if (view === "toollog") return (
    <div className="dp"><Card title={`Delivery log (${log.length})`}>
      <p className="dp-muted" style={{ margin: "0 0 10px" }}>The latest 100 updates sent to your tools in the last 30 days.</p>
      {log.length === 0 ? <div className="dp-muted">Nothing sent yet. Updates appear here once a tool is connected.</div> : (
        <div className="dp-scroll"><table className="dp-table"><thead><tr><th>When</th><th>Tool</th><th>Update</th><th>Result</th></tr></thead>
          <tbody>{log.map((l) => <tr key={l.id}><td style={{ whiteSpace: "nowrap" }}>{when(l.at)}</td><td>{(TOOLS.find(([k]) => k === l.tool) || [])[2] || l.tool}</td><td>{l.title}{l.test ? " (test)" : ""}</td><td>{l.ok ? <Pill bg="#DCFCE7" color="#166534">Delivered</Pill> : <><Pill bg="#FEE2E2" color="#B91C1C">Failed</Pill> <span className="dp-muted">{reason(l)}</span></>}</td></tr>)}</tbody></table></div>
      )}
    </Card></div>
  );

  const changed = REQUEST_FIELDS.some((k) => JSON.stringify(form[k]) !== JSON.stringify(saved[k]));
  const toggle = (t) => setForm({ ...form, toolsList: form.toolsList.includes(t) ? form.toolsList.filter((x) => x !== t) : [...form.toolsList, t] });
  return (
    <div className="dp">
      <Card title="Ask Talentera to connect a tool">
        <p className="dp-muted" style={{ margin: "0 0 12px" }}>These need work from our team. Choose what you need and send it; we will contact you.</p>
        <div className="dp-chips">{ASK.map((t) => <button key={t} type="button" disabled={!canEdit} aria-pressed={form.toolsList.includes(t)} className={`dp-chip${form.toolsList.includes(t) ? " on" : ""}`} onClick={() => toggle(t)}>{t}</button>)}</div>
        <div style={{ display: "flex", gap: 20, flexWrap: "wrap", margin: "16px 0" }}>
          {[["ssoEnabled", "Single sign-on (SSO)"], ["apiAccessRequested", "Talentera API key"]].map(([k, l]) => <label key={k} style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 700 }}><input type="checkbox" disabled={!canEdit} checked={Boolean(form[k])} onChange={(e) => setForm({ ...form, [k]: e.target.checked })} />{l}</label>)}
        </div>
        <div className="dp-form">
          <label className="wide">Notes for the Talentera team<textarea className="dp-in" rows={3} maxLength={1000} disabled={!canEdit} value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Anything we should know, such as firewall rules or who to contact" /></label>
        </div>
        {canEdit && <div className="dp-acts" style={{ marginTop: 14 }}><Btn kind="navy" disabled={!changed || Boolean(busy)} onClick={() => act("req", () => save(Object.fromEntries(REQUEST_FIELDS.map((k) => [k, form[k]]))).then(() => ""), "Saved. The Talentera team can see your request.")}>{busy === "req" ? "Sending…" : "Send request"}</Btn></div>}
        <Note k="req" />
      </Card>
    </div>
  );
}

/** Technical department. With `view` the dashboard menu chooses the screen; without it (main admin's Setup) tabs are shown. */
export default function CompanyIntegrationsPanel({ view }) {
  const access = useCompanyAuth().company?.teamUser?.access;
  const canEdit = !Array.isArray(access) || access.includes("integrations.manage");
  const [tab, setTab] = useState("tools");
  const [saved, setSaved] = useState(null);
  const [log, setLog] = useState([]);
  const [err, setErr] = useState("");
  const loadLog = useCallback(() => companyApi.get("/company/integrations/activity").then((r) => setLog(r.data.activity || [])).catch(() => {}), []);
  const load = useCallback(() => { loadLog(); return companyApi.get("/company/integrations").then((r) => { setSaved({ toolsList: [], ...r.data.integrations }); setErr(""); }).catch((e) => setErr(e.response?.data?.message || "Could not load your tools.")); }, [loadLog]);
  useEffect(() => { load(); }, [load]);
  if (err && !saved) return <Card><div role="alert" style={{ color: "#B91C1C", marginBottom: 10 }}>{err}</div><Btn small kind="ghost" onClick={load}>Try again</Btn></Card>;
  if (!saved) return <Card>Loading your tools…</Card>;
  const save = (change) => companyApi.put("/company/integrations", { ...saved, ...change }).then((r) => setSaved({ toolsList: [], ...r.data.integrations }));
  const runTest = async (tool) => { try { return (await companyApi.post("/company/integrations/test", { tool })).data.message; } finally { setTimeout(loadLog, 400); } };
  return (
    <>
      {!view && <div className="dp-tabs" style={{ marginBottom: 16 }}>{VIEWS.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} className={`dp-chip${tab === k ? " on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}</div>}
      <ToolsView saved={saved} log={log} view={view || tab} canEdit={canEdit} save={save} runTest={runTest} />
    </>
  );
}
