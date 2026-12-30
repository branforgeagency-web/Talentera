import React, { useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { useToast } from "../Toast.jsx";

export default function CompanyFinancePanel() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingGst, setEditingGst] = useState(false);
  const [gstForm, setGstForm] = useState({});
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const res = await companyApi.get("/company/finance/summary");
      setData(res.data);
      setGstForm(res.data.gstProfile || {});
    } catch (err) {
      setError(err.response?.data?.message || "Could not load finance & billing details.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function saveGst(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await companyApi.put("/company/finance/billing-profile", gstForm);
      toast("Billing & GST profile updated.", "✓");
      setEditingGst(false);
      await load();
    } catch (err) {
      toast(err.response?.data?.message || "Could not save billing details.", "!");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div style={{ padding: 28, color: "#64748B", fontWeight: 600 }}>Loading Finance & Billing details…</div>;
  if (error) return <div style={{ padding: 20, background: "#FEF2F2", color: "#B91C1C", borderRadius: 10, fontWeight: 600 }}>{error}</div>;

  const { plan, totals, gstProfile, invoices = [], payments = [] } = data || {};
  const fmt = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Summary KPIs */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
        {[
          { label: "Current Plan", value: plan?.name || "Free Tier", sub: `${fmt(plan?.monthlyPriceInr)} / month`, color: "#0F1B3D" },
          { label: "Total Invoiced", value: fmt(totals?.totalInvoiced), sub: `${invoices.length} invoice(s)`, color: "#0284C7" },
          { label: "Total Paid", value: fmt(totals?.totalPaid), sub: `${payments.length} payment(s)`, color: "#059669" },
          { label: "Outstanding Balance", value: fmt(totals?.outstanding), sub: totals?.outstanding > 0 ? "Payment due" : "All cleared", color: totals?.outstanding > 0 ? "#D97706" : "#059669" },
        ].map((k) => (
          <div key={k.label} style={{ background: "#fff", border: "1px solid #E2E8F0", borderTop: `4px solid ${k.color}`, borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", textTransform: "uppercase" }}>{k.label}</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: "#0F1B3D", marginTop: 4 }}>{k.value}</div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>{k.sub}</div>
          </div>
        ))}
      </div>

      {/* GST & Billing Profile */}
      <div style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 14, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: "#0F1B3D" }}>GST & Billing Profile</h3>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>Used on all Talentera tax invoices (CGST/SGST or IGST auto-calculated).</div>
          </div>
          <button
            type="button"
            onClick={() => setEditingGst((v) => !v)}
            style={{ padding: "7px 14px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#F8FAFC", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
          >
            {editingGst ? "Cancel" : "Edit GST Details"}
          </button>
        </div>

        {editingGst ? (
          <form onSubmit={saveGst} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: "#334155" }}>Legal Entity Name</label>
              <input value={gstForm.legalName || ""} onChange={(e) => setGstForm({ ...gstForm, legalName: e.target.value })} style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }} />
            </div>
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: "#334155" }}>GSTIN</label>
              <input value={gstForm.gstin || ""} onChange={(e) => setGstForm({ ...gstForm, gstin: e.target.value.toUpperCase() })} placeholder="36AAAAA0000A1Z5" style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }} />
            </div>
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: "#334155" }}>PAN</label>
              <input value={gstForm.pan || ""} onChange={(e) => setGstForm({ ...gstForm, pan: e.target.value.toUpperCase() })} style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }} />
            </div>
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: "#334155" }}>State (for GST split)</label>
              <input value={gstForm.state || ""} onChange={(e) => setGstForm({ ...gstForm, state: e.target.value })} placeholder="e.g. Telangana" style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }} />
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: "#334155" }}>Billing Address</label>
              <input value={gstForm.address || ""} onChange={(e) => setGstForm({ ...gstForm, address: e.target.value })} style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }} />
            </div>
            <div style={{ gridColumn: "1 / -1", display: "flex", justifyContent: "flex-end" }}>
              <button type="submit" disabled={saving} style={{ padding: "9px 18px", borderRadius: 8, border: "none", background: "#0F1B3D", color: "#fff", fontWeight: 800, cursor: "pointer" }}>
                {saving ? "Saving…" : "Save Billing Profile"}
              </button>
            </div>
          </form>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, fontSize: 13 }}>
            <div><strong style={{ color: "#64748B", fontSize: 11 }}>LEGAL NAME</strong><div style={{ fontWeight: 700, color: "#0F1B3D", marginTop: 2 }}>{gstProfile?.legalName || "—"}</div></div>
            <div><strong style={{ color: "#64748B", fontSize: 11 }}>GSTIN</strong><div style={{ fontWeight: 700, color: "#0F1B3D", marginTop: 2 }}>{gstProfile?.gstin || "Not provided"}</div></div>
            <div><strong style={{ color: "#64748B", fontSize: 11 }}>PAN</strong><div style={{ fontWeight: 700, color: "#0F1B3D", marginTop: 2 }}>{gstProfile?.pan || "—"}</div></div>
            <div><strong style={{ color: "#64748B", fontSize: 11 }}>BILLING EMAIL</strong><div style={{ fontWeight: 700, color: "#0F1B3D", marginTop: 2 }}>{gstProfile?.billingEmail || "—"}</div></div>
            <div><strong style={{ color: "#64748B", fontSize: 11 }}>STATE</strong><div style={{ fontWeight: 700, color: "#0F1B3D", marginTop: 2 }}>{gstProfile?.state || "—"}</div></div>
            <div><strong style={{ color: "#64748B", fontSize: 11 }}>KYC STATUS</strong><div style={{ fontWeight: 800, color: gstProfile?.kycStatus === "verified" ? "#059669" : "#D97706", marginTop: 2, textTransform: "uppercase" }}>{gstProfile?.kycStatus || "pending"}</div></div>
          </div>
        )}
      </div>

      {/* Invoices Table */}
      <div style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 14, padding: 20 }}>
        <h3 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 800, color: "#0F1B3D" }}>Invoices</h3>
        {invoices.length === 0 ? (
          <div style={{ padding: 20, textAlign: "center", color: "#64748B", fontSize: 13 }}>No invoices issued yet. Talentera Finance will post your GST invoices here.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "#F8FAFC", textAlign: "left" }}>
                  <th style={{ padding: "10px 12px", borderBottom: "1px solid #E2E8F0" }}>Invoice #</th>
                  <th style={{ padding: "10px 12px", borderBottom: "1px solid #E2E8F0" }}>Period</th>
                  <th style={{ padding: "10px 12px", borderBottom: "1px solid #E2E8F0" }}>Subtotal</th>
                  <th style={{ padding: "10px 12px", borderBottom: "1px solid #E2E8F0" }}>GST</th>
                  <th style={{ padding: "10px 12px", borderBottom: "1px solid #E2E8F0" }}>Total</th>
                  <th style={{ padding: "10px 12px", borderBottom: "1px solid #E2E8F0" }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv._id}>
                    <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9", fontWeight: 700, fontFamily: "monospace" }}>{inv.invoiceNumber}</td>
                    <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9" }}>{inv.periodLabel || "—"}</td>
                    <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9" }}>{fmt(inv.subtotal)}</td>
                    <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9" }}>
                      {inv.igst > 0 ? `IGST ${fmt(inv.igst)}` : `CGST ${fmt(inv.cgst)} + SGST ${fmt(inv.sgst)}`}
                    </td>
                    <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9", fontWeight: 800 }}>{fmt(inv.total)}</td>
                    <td style={{ padding: "10px 12px", borderBottom: "1px solid #F1F5F9" }}>
                      <span style={{
                        padding: "3px 9px",
                        borderRadius: 999,
                        fontSize: 11,
                        fontWeight: 800,
                        textTransform: "uppercase",
                        background: inv.status === "paid" ? "#DCFCE7" : inv.status === "overdue" ? "#FEE2E2" : "#FEF3C7",
                        color: inv.status === "paid" ? "#15803D" : inv.status === "overdue" ? "#B91C1C" : "#B45309",
                      }}>
                        {inv.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Payments Table */}
      <div style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 14, padding: 20 }}>
        <h3 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 800, color: "#0F1B3D" }}>Payment History</h3>
        {payments.length === 0 ? (
          <div style={{ padding: 16, textAlign: "center", color: "#64748B", fontSize: 13 }}>No payments recorded yet.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {payments.map((p) => (
              <div key={p._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", background: "#F8FAFC", borderRadius: 8, fontSize: 13 }}>
                <div>
                  <strong style={{ color: "#0F1B3D" }}>{fmt(p.amount)}</strong> · <span style={{ color: "#475569", textTransform: "uppercase", fontSize: 11.5 }}>{p.method}</span>
                  {p.referenceId && <span style={{ color: "#64748B", marginLeft: 8, fontFamily: "monospace", fontSize: 11.5 }}>Ref: {p.referenceId}</span>}
                </div>
                <div style={{ color: "#64748B", fontSize: 12 }}>{p.paidAt ? new Date(p.paidAt).toLocaleDateString("en-IN") : ""}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
