import React, { useState } from "react";

export default function QuickOnboardCompanyModal({ authHeaders = {}, onClose, onCreated, onFill }) {
  const [form, setForm] = useState({
    companyName: "",
    contactName: "",
    email: "",
    mobile: "",
    gstin: "",
    hq: "",
    onboardingSource: "talentera_outbound",
    sendInvite: true,
    branchName: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);

  async function handleSubmit(e, sendInviteOverride) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/staff/companies/quick-onboard", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({
          companyName: form.companyName,
          contactName: form.contactName,
          email: form.email,
          mobile: form.mobile,
          gstin: form.gstin,
          hq: form.hq,
          onboardingSource: form.onboardingSource,
          sendInvite: sendInviteOverride !== undefined ? sendInviteOverride : form.sendInvite,
          branchName: form.branchName.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not create company.");
      setResult(data);
      if (onCreated) onCreated(data.company);
    } catch (err) {
      setError(err.message || "Could not create company.");
    } finally {
      setBusy(false);
    }
  }

  function copyLink() {
    if (!result?.activationUrl) return;
    navigator.clipboard?.writeText(result.activationUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(15,27,61,0.58)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999, padding: 16 }}>
      <div style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: 540, maxHeight: "92vh", overflowY: "auto", padding: 26, boxShadow: "0 20px 50px rgba(0,0,0,0.25)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#D97706", letterSpacing: "0.08em", textTransform: "uppercase" }}>
              Talentera Pre-Fill · Activation Link
            </div>
            <h2 style={{ margin: "2px 0 0", fontSize: 19, fontWeight: 800, color: "#0F1B3D" }}>Quick Onboard Company</h2>
          </div>
          <button type="button" onClick={onClose} style={{ border: "none", background: "#F1F5F9", width: 32, height: 32, borderRadius: "50%", fontWeight: 800, cursor: "pointer" }}>
            ×
          </button>
        </div>

        {result ? (
          <div>
            <div style={{ background: "#ECFDF5", border: "1px solid #A7F3D0", borderRadius: 12, padding: 16, marginBottom: 14 }}>
              <div style={{ fontWeight: 800, color: "#065F46", fontSize: 14.5 }}>{result.message}</div>
              <div style={{ fontSize: 12.5, color: "#047857", marginTop: 6 }}>
                No password was created by staff — the company Admin will set their own password using this single-use link (valid for 7 days).
              </div>
            </div>
            {result.activationUrl && (
              <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: 10, padding: 12, marginBottom: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#475569", marginBottom: 6 }}>Activation Link (for email / WhatsApp / pitch chat)</div>
                <div style={{ display: "flex", gap: 8 }}>
                  <input readOnly value={result.activationUrl} style={{ flex: 1, fontSize: 12, padding: "8px 10px", border: "1px solid #CBD5E1", borderRadius: 6, background: "#fff" }} />
                  <button type="button" onClick={copyLink} style={{ padding: "8px 14px", borderRadius: 6, border: "none", background: "#0F1B3D", color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
                    {copied ? "Copied!" : "Copy"}
                  </button>
                </div>
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
              {onFill && result.company && (
                <button type="button" onClick={() => onFill(result.company._id || result.company.id)} style={{ padding: "10px 20px", borderRadius: 8, border: "none", background: "#E5A82E", color: "#0F1B3D", fontWeight: 800, cursor: "pointer" }}>
                  Fill the full profile
                </button>
              )}
              <button type="button" onClick={onClose} style={{ padding: "10px 20px", borderRadius: 8, border: "none", background: "#0F1B3D", color: "#fff", fontWeight: 800, cursor: "pointer" }}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => handleSubmit(e, true)}>
            {error && (
              <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", padding: "10px 12px", borderRadius: 8, fontSize: 12.5, marginBottom: 12, fontWeight: 600 }}>
                {error}
              </div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Company Name *</label>
                <input required value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} placeholder="e.g. Autumn Healthcare" style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Admin / POC Name</label>
                <input value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} placeholder="Founder / MD / HR" style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }} />
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Work Email *</label>
                <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="admin@company.com" style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Mobile</label>
                <input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder="10-digit mobile" style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }} />
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>GSTIN (optional)</label>
                <input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} placeholder="33AAAAA0000A1Z5" style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Headquarters City</label>
                <input value={form.hq} onChange={(e) => setForm({ ...form, hq: e.target.value })} placeholder="e.g. Hyderabad" style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }} />
              </div>
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Branch * (each branch gets its own account and admin login)</label>
              <input required value={form.branchName} onChange={(e) => setForm({ ...form, branchName: e.target.value })} placeholder="e.g. Hyderabad" style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Acquisition Source</label>
              <select value={form.onboardingSource} onChange={(e) => setForm({ ...form, onboardingSource: e.target.value })} style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }}>
                <option value="talentera_outbound">Talentera Outbound (we approached & pre-filled)</option>
                <option value="in_person_pitch">In-Person / Virtual Pitch (on the spot)</option>
                <option value="inbound_ads">Inbound Ads / Website</option>
              </select>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button type="button" disabled={busy} onClick={(e) => handleSubmit(e, false)} style={{ padding: "9px 16px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#fff", fontWeight: 700, fontSize: 12.5, cursor: "pointer" }}>
                Save, email later
              </button>
              <button type="submit" disabled={busy} style={{ padding: "9px 18px", borderRadius: 8, border: "none", background: "#0F1B3D", color: "#fff", fontWeight: 800, fontSize: 12.5, cursor: "pointer" }}>
                {busy ? "Saving…" : "Save & Send Activation Link"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
