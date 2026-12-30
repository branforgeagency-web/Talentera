import React, { useCallback, useEffect, useRef, useState } from "react";
import OnboardingField from "../company/OnboardingField.jsx";
import { ONBOARDING_STAGES, stageDoneFields, stageTotalFields } from "../../data/companyOnboardingStages";
import { effectivePlan } from "../../utils/billing";

const btn = { padding: "10px 18px", borderRadius: 9, fontWeight: 800, fontSize: 13.5, cursor: "pointer", border: "none" };
const navy = { ...btn, background: "#0F1B3D", color: "#fff" };
const line = { ...btn, background: "#fff", color: "#0F1B3D", border: "1.5px solid #CBD5E1" };
const STATUS = {
  none: ["Not started", "#F1F5F9", "#475569"], draft: ["Draft, not sent", "#FEF3C7", "#92400E"], sent: ["Waiting for the company", "#DBEAFE", "#1D4ED8"],
  approved: ["Approved by the company", "#DCFCE7", "#166534"], changes_requested: ["Company asked for changes", "#FEE2E2", "#B91C1C"],
};

/** How many logins the company may create. Takes effect at once, without the company's approval. */
function LoginLimit({ value, onSave }) {
  const [total, setTotal] = useState(value || 50);
  const [msg, setMsg] = useState(null);
  const save = async () => { setMsg(null); try { setMsg({ ok: true, text: await onSave(Number(total)) }); } catch (e) { setMsg({ ok: false, text: e.message }); } };
  return (
    <div style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 14, padding: 20, marginTop: 18, display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
      <label style={{ fontSize: 14, fontWeight: 700 }}>Logins this company may create
        <input type="number" min="1" max="1000" value={total} onChange={(e) => setTotal(e.target.value)} style={{ display: "block", marginTop: 6, width: 140, padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, fontSize: 14 }} />
      </label>
      <button type="button" style={line} disabled={!Number(total) || Number(total) === value} onClick={save}>Change limit</button>
      {msg && <span role={msg.ok ? "status" : "alert"} style={{ fontSize: 13.5, fontWeight: 700, color: msg.ok ? "#166534" : "#B91C1C" }}>{msg.text}</span>}
    </div>
  );
}

/** A Talentera employee fills in the whole company profile, then sends it to the company's email for approval. */
export default function CompanyProfileFiller({ companyId, authHeaders = {}, onClose, onSent }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [stageId, setStageId] = useState("1a");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);
  const call = useCallback(async (path, options = {}) => {
    const res = await fetch(`/api/staff/company-drafts/${companyId}${path}`, { ...options, headers: { ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...authHeaders, ...(options.headers || {}) } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.message || "That did not work. Please try again.");
    return body;
  }, [companyId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true;
    call("").then((d) => { if (!live) return; setData(d); if (d.company.verified) setStageId("1b"); }).catch((e) => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [call]);

  // Fields save one after another, so two quick edits can never overwrite each other.
  const queue = useRef(Promise.resolve());
  const inOrder = (fn) => { const next = queue.current.catch(() => {}).then(fn); queue.current = next; return next; };
  const save = (stage, itemId, value) => inOrder(async () => {
    setErr("");
    try { setData(await call(`/${stage}`, { method: "PUT", body: JSON.stringify({ [itemId]: value }) })); setSent(null); setChecked(false); }
    catch (e) { setErr(e.message); throw e; }
  });
  const uploadDoc = (file) => { const f = new FormData(); f.append("doc", file); return call("/upload", { method: "POST", body: f }); };
  const send = async () => {
    try { if (document.activeElement?.blur) document.activeElement.blur(); } catch { /* ignore */ }
    setBusy(true); setErr("");
    try { await queue.current; const r = await call("/send", { method: "POST", body: JSON.stringify({ kycChecked: checked }) }); setData(r); setSent({ text: r.message, url: r.reviewUrl || "" }); onSent && onSent(); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const stage = ONBOARDING_STAGES.find((s) => s.id === stageId);
  const asCompany = data ? Object.fromEntries(Object.entries(data.stages).map(([k, v]) => [`stage${k}`, v])) : {};
  const st = STATUS[data?.draft?.status] || STATUS.none;
  const locked = Boolean(data?.company?.verified);

  return (
    <div role="dialog" aria-modal="true" aria-label="Fill company profile" style={{ position: "fixed", inset: 0, zIndex: 9999, background: "#F8FAFC", display: "flex", flexDirection: "column", color: "#0F1B3D" }}>
      <header style={{ background: "#0F1B3D", color: "#fff", padding: "14px 20px", display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 220px", minWidth: 0 }}>
          <strong style={{ fontSize: 17 }}>{[data?.company?.companyName || "Company profile", data?.company?.branchName].filter(Boolean).join(" · ")}</strong>
          <div style={{ fontSize: 12.5, color: "#CBD5E1", overflowWrap: "anywhere" }}>{data?.company?.email}</div>
        </div>
        {data && <span style={{ background: st[1], color: st[2], borderRadius: 999, padding: "5px 12px", fontSize: 12.5, fontWeight: 800 }}>{st[0]}</span>}
        <button type="button" style={line} onClick={onClose}>Close</button>
      </header>
      <div style={{ flex: 1, overflowY: "auto" }}>
        <div style={{ maxWidth: 940, margin: "0 auto", padding: "20px 16px 40px" }}>
          {err && <div role="alert" style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", padding: "11px 14px", borderRadius: 10, fontSize: 13.5, fontWeight: 600, marginBottom: 14 }}>{err}</div>}
          {!data && !err && <div>Loading…</div>}
          {data?.draft?.status === "changes_requested" && <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", padding: "12px 14px", borderRadius: 10, fontSize: 14, marginBottom: 14, whiteSpace: "pre-line" }}><strong>The company asked for this: </strong>{data.draft.note}</div>}
          {data && (
            <>
              <nav aria-label="Sections" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
                {ONBOARDING_STAGES.map((s) => (
                  <button key={s.id} type="button" aria-current={s.id === stageId} onClick={() => setStageId(s.id)} style={{ ...btn, padding: "9px 14px", fontSize: 13, background: s.id === stageId ? "#0F1B3D" : "#fff", color: s.id === stageId ? "#fff" : "#334155", border: "1.5px solid #CBD5E1" }}>
                    {s.name} <span style={{ opacity: 0.75, fontWeight: 600 }}>{stageDoneFields(s.id, asCompany[`stage${s.id}`], asCompany)}/{stageTotalFields(s.id)}</span>
                  </button>
                ))}
              </nav>
              {stageId === "1a" && locked ? (
                <div style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 14, padding: 20, fontSize: 14 }}>This company's KYC is already verified, so these details are locked.</div>
              ) : (
                <div className="conb-field-list" key={stageId}>
                  {stage.items.map((item) => {
                    const target = item.stage || stageId;
                    return (
                      <React.Fragment key={item.id}>
                        {item.section && <div className="conb-section-head"><h3 className="conb-section-title">{item.section}</h3></div>}
                        <OnboardingField item={item} value={(data.stages[target] || {})[item.id]} stageValues={data.stages[target] || {}} stageId={target} companyPlan={effectivePlan(data.company.plan)} registeredAddress={data.stages["1a"]?.regaddress || ""} uploadDoc={uploadDoc} onSave={(id, value) => save(target, id, value)} />
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
              <LoginLimit key={data.company.loginLimit} value={data.company.loginLimit} onSave={async (total) => { const r = await call("/login-limit", { method: "PUT", body: JSON.stringify({ total }) }); setData(r); return r.message; }} />
              <div style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 14, padding: 20, marginTop: 18 }}>
                <h3 style={{ margin: "0 0 6px", fontSize: 16 }}>Send to the company for approval</h3>
                <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "#475569" }}>Fields save as you go. The company gets an email at {data.company.email} and nothing changes on its account until it approves.</p>
                {!locked && (
                  <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 13.5, marginBottom: 14, cursor: data.kycGaps.length ? "not-allowed" : "pointer" }}>
                    <input type="checkbox" checked={checked} disabled={data.kycGaps.length > 0} onChange={(e) => setChecked(e.target.checked)} style={{ marginTop: 3 }} />
                    <span>I have checked the GST and PAN documents, and they are genuine. <span style={{ color: "#64748B" }}>The company can then post jobs as soon as it approves. If you leave this unticked, the KYC goes to the normal KYC check.</span>
                      {data.kycGaps.length > 0 && <span style={{ display: "block", color: "#B45309", marginTop: 4 }}>Still needed: {data.kycGaps.join(", ")}</span>}
                    </span>
                  </label>
                )}
                <button type="button" style={{ ...navy, opacity: busy || data.draft.status === "none" ? 0.6 : 1 }} disabled={busy || data.draft.status === "none"} onClick={send}>{busy ? "Sending…" : data.draft.status === "sent" ? "Send again" : "Send for approval"}</button>
                {sent && <div role="status" style={{ marginTop: 12, fontSize: 13.5, fontWeight: 700, color: sent.url ? "#92400E" : "#166534" }}>{sent.text}{sent.url && <input readOnly aria-label="Approval link" value={sent.url} onFocus={(e) => e.target.select()} style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: 8, padding: "9px 11px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12.5 }} />}</div>}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
