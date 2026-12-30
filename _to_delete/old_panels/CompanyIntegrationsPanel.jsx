import React, { useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { useToast } from "../Toast.jsx";

const COMMON_TOOLS = ["Zoho Recruit", "Darwinbox", "Workday", "Greenhouse", "Lever", "Google Calendar", "Microsoft Teams", "Zoom", "SAP SuccessFactors"];

export default function CompanyIntegrationsPanel() {
  const toast = useToast();
  const [form, setForm] = useState({
    atsProvider: "none",
    atsWebhookUrl: "",
    hrisProvider: "none",
    calendarProvider: "none",
    slackWebhookUrl: "",
    ssoEnabled: false,
    apiAccessRequested: false,
    notes: "",
    toolsList: [],
    status: "not_configured",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    companyApi
      .get("/company/integrations")
      .then((res) => setForm((prev) => ({ ...prev, ...(res.data?.integrations || {}) })))
      .catch((err) => setError(err.response?.data?.message || "Could not load technical integrations."))
      .finally(() => setLoading(false));
  }, []);

  function toggleTool(tool) {
    setForm((prev) => ({
      ...prev,
      toolsList: prev.toolsList.includes(tool) ? prev.toolsList.filter((t) => t !== tool) : [...prev.toolsList, tool],
    }));
  }

  const [test, setTest] = useState({}); // result per tool
  async function sendTest(tool) {
    setTest((t) => ({ ...t, [tool]: { busy: true } }));
    try {
      await companyApi.put("/company/integrations", form); // test what is on the screen
      const r = await companyApi.post("/company/integrations/test", { tool });
      setTest((t) => ({ ...t, [tool]: { ok: true, text: r.data.message } }));
    } catch (err) {
      setTest((t) => ({ ...t, [tool]: { ok: false, text: err.response?.data?.message || "Could not send the test." } }));
    }
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await companyApi.put("/company/integrations", form);
      setForm((prev) => ({ ...prev, ...(res.data?.integrations || {}) }));
      toast("Technical integration settings saved.", "✓");
    } catch (err) {
      toast(err.response?.data?.message || "Could not save integrations.", "!");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div style={{ padding: 28, color: "#64748B", fontWeight: 600 }}>Loading Technical Integrations…</div>;
  if (error) return <div style={{ padding: 20, background: "#FEF2F2", color: "#B91C1C", borderRadius: 10, fontWeight: 600 }}>{error}</div>;

  return (
    <form onSubmit={save} style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 14, padding: 22 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10, marginBottom: 18 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 800, color: "#0284C7", textTransform: "uppercase", letterSpacing: "0.08em" }}>Technical Department</div>
          <h3 style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 800, color: "#0F1B3D" }}>Tools, Plug-ins & Integrations</h3>
          <div style={{ fontSize: 12.5, color: "#64748B", marginTop: 2 }}>Send your hiring updates to the tools your team already uses.</div>
        </div>
        <span style={{
          padding: "4px 10px",
          borderRadius: 999,
          fontSize: 11,
          fontWeight: 800,
          textTransform: "uppercase",
          background: form.status === "requested" ? "#DBEAFE" : "#F1F5F9",
          color: form.status === "requested" ? "#1D4ED8" : "#475569",
        }}>
          {{ configured: "Connected", requested: "Requested", not_configured: "Not connected" }[form.status] || "Not connected"}
        </span>
      </div>

      <h4 style={{ fontSize: 15, margin: "0 0 4px", color: "#0F1B3D" }}>Connect now</h4>
      <p style={{ fontSize: 13, color: "#64748B", margin: "0 0 12px" }}>New jobs, applications, interview results and offers are sent there as they happen.</p>
      {[
        ["slack", "slackWebhookUrl", "Slack channel", "https://hooks.slack.com/services/...", "In Slack, create an Incoming Webhook for the channel and paste its address here."],
        ["webhook", "atsWebhookUrl", "Your ATS or another system", "https://api.yourcompany.com/talentera", "We send each update to this address as JSON."],
      ].map(([tool, field, name, hint, help]) => (
        <div key={tool} style={{ border: "1px solid #E2E8F0", borderRadius: 12, padding: 14, marginBottom: 12 }}>
          <label htmlFor={`hook-${tool}`} style={{ fontSize: 13.5, fontWeight: 800, color: "#0F1B3D" }}>{name}</label>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 6 }}>
            <input id={`hook-${tool}`} type="url" value={form[field]} onChange={(e) => { setForm({ ...form, [field]: e.target.value }); setTest((t) => ({ ...t, [tool]: null })); }} placeholder={hint} style={{ flex: "1 1 260px", minWidth: 0, padding: "10px 12px", border: "1.5px solid #CBD5E1", borderRadius: 9, fontSize: 13.5 }} />
            <button type="button" disabled={!form[field].trim() || test[tool]?.busy} onClick={() => sendTest(tool)} style={{ padding: "10px 16px", borderRadius: 9, border: "1.5px solid #0F1B3D", background: "#fff", color: "#0F1B3D", fontWeight: 800, cursor: "pointer", opacity: form[field].trim() ? 1 : 0.5 }}>{test[tool]?.busy ? "Sending…" : "Save and test"}</button>
          </div>
          <div style={{ fontSize: 12.5, color: "#64748B", marginTop: 6 }}>{help}</div>
          {test[tool]?.text && <div role={test[tool].ok ? "status" : "alert"} style={{ fontSize: 13, fontWeight: 700, marginTop: 6, color: test[tool].ok ? "#166534" : "#B91C1C" }}>{test[tool].text}</div>}
        </div>
      ))}

      <h4 style={{ fontSize: 15, margin: "20px 0 4px", color: "#0F1B3D" }}>Ask Talentera to connect a tool</h4>
      <p style={{ fontSize: 13, color: "#64748B", margin: "0 0 12px" }}>These need work from our team. Choose the tools and save, and we will contact you.</p>
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {COMMON_TOOLS.map((tool) => {
            const active = form.toolsList.includes(tool);
            return (
              <button
                key={tool}
                type="button"
                onClick={() => toggleTool(tool)}
                style={{
                  padding: "7px 13px",
                  borderRadius: 999,
                  border: active ? "1.5px solid #0284C7" : "1.5px solid #CBD5E1",
                  background: active ? "#EFF6FF" : "#fff",
                  color: active ? "#0369A1" : "#334155",
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {active ? "✓ " : "+ "}{tool}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginBottom: 14 }}>
        <div>
          <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>ATS Provider</label>
          <select value={form.atsProvider} onChange={(e) => setForm({ ...form, atsProvider: e.target.value })} style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }}>
            <option value="none">None</option>
            <option value="zoho_recruit">Zoho Recruit</option>
            <option value="greenhouse">Greenhouse</option>
            <option value="lever">Lever</option>
          </select>
        </div>
        <div>
          <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>HRIS Provider</label>
          <select value={form.hrisProvider} onChange={(e) => setForm({ ...form, hrisProvider: e.target.value })} style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }}>
            <option value="none">None</option>
            <option value="darwinbox">Darwinbox</option>
            <option value="workday">Workday</option>
            <option value="keka">Keka</option>
            <option value="zoho_people">Zoho People</option>
          </select>
        </div>
        <div>
          <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Interview Calendar</label>
          <select value={form.calendarProvider} onChange={(e) => setForm({ ...form, calendarProvider: e.target.value })} style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }}>
            <option value="none">Manual / None</option>
            <option value="zoom">Zoom</option>
            <option value="google_meet">Google Meet</option>
            <option value="ms_teams">Microsoft Teams</option>
          </select>
        </div>
      </div>

      <div style={{ display: "flex", gap: 20, flexWrap: "wrap", marginBottom: 14 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#1E293B", cursor: "pointer" }}>
          <input type="checkbox" checked={form.ssoEnabled} onChange={(e) => setForm({ ...form, ssoEnabled: e.target.checked })} />
          <span>Request Single Sign-On (SSO)</span>
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#1E293B", cursor: "pointer" }}>
          <input type="checkbox" checked={form.apiAccessRequested} onChange={(e) => setForm({ ...form, apiAccessRequested: e.target.checked })} />
          <span>Request Talentera API Key access</span>
        </label>
      </div>

      <div style={{ marginBottom: 16 }}>
        <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Technical Notes for Talentera Team</label>
        <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Share any custom plug-in requirements, firewall rules, or tech contact details…" style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }} />
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button type="submit" disabled={saving} style={{ padding: "10px 20px", borderRadius: 8, border: "none", background: "#0F1B3D", color: "#fff", fontWeight: 800, cursor: "pointer" }}>
          {saving ? "Saving…" : "Save Integrations"}
        </button>
      </div>
    </form>
  );
}
