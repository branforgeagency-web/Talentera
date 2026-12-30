import React, { useCallback, useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { useCompanyAuth } from "../../context/CompanyAuthContext.jsx";
import { Btn, Card, Pill, fmtDay } from "../hiring/hiringUi.jsx";
import { csvCell } from "../hiring/InterviewRecords.jsx";
import { invoiceHtml, money } from "../../utils/invoicePrint.js";
import "../../styles/deptDashboard.css";

const VIEWS = [["billing", "Billing overview"], ["plan", "Charges"], ["invoices", "Invoices"], ["payments", "Payments"], ["gst", "GST details"]];
const STATUS = { paid: ["Paid", "#DCFCE7", "#166534"], overdue: ["Overdue", "#FEE2E2", "#B91C1C"], due: ["To pay", "#FEF3C7", "#92400E"], "part paid": ["Part paid", "#FEF3C7", "#92400E"], cancelled: ["Cancelled", "#F1F5F9", "#475569"] };
const METHOD = { upi: "UPI", neft_rtgs: "NEFT / RTGS", card: "Card", razorpay: "Razorpay", stripe: "Stripe", bank_transfer: "Bank transfer", other: "Other" };
const FIELDS = [["legalName", "Legal company name"], ["gstin", "GSTIN", "33AAAAA0000A1Z5"], ["pan", "PAN", "AAAAA0000A"], ["billingEmail", "Billing email"], ["state", "State"], ["address", "Billing address"]];
const Status = ({ s }) => { const t = STATUS[s] || [s, "#F1F5F9", "#475569"]; return <Pill bg={t[1]} color={t[2]}>{t[0]}</Pill>; };

function Kpi({ label, value, sub, tone = "" }) { return <div className={`dp-kpi ${tone}`}><span>{label}</span><b>{value}</b><small>{sub}</small></div>; }

function InvoiceRow({ inv, payments, gst }) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  const mine = payments.filter((p) => String(p.invoiceId) === String(inv._id));
  const print = () => {
    const w = window.open("", "_blank");
    if (!w) { setErr("Your browser blocked the new tab. Allow pop-ups for this site and try again."); return; }
    setErr("");
    w.document.write(invoiceHtml(inv, gst)); w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  };
  return (
    <div className="dp-row">
      <div className="dp-main"><b>{inv.invoiceNumber}</b><span>{[inv.periodLabel, inv.issuedAt && `issued ${fmtDay(inv.issuedAt)}`, inv.dueDate && inv.balance > 0 && `due ${fmtDay(inv.dueDate)}`].filter(Boolean).join(" · ")}</span></div>
      <div style={{ textAlign: "right" }}><div className="dp-num">{money(inv.total)}</div>{inv.balance > 0 && inv.balance !== inv.total && <span className="dp-muted">{money(inv.balance)} left</span>}</div>
      <Status s={inv.status} />
      <Btn small kind="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide" : "Details"}</Btn>
      {open && (
        <div className="dp-detail">
          <div className="dp-scroll">
            <table className="dp-table">
              <thead><tr><th>Charge</th><th className="r">Quantity</th><th className="r">Rate</th><th className="r">Amount</th></tr></thead>
              <tbody>
                {(inv.lineItems || []).map((l, i) => <tr key={i}><td>{l.description}</td><td className="r">{l.quantity}</td><td className="r">{money(l.unitPrice)}</td><td className="r">{money(l.amount)}</td></tr>)}
                <tr><td colSpan={3}>Before GST</td><td className="r">{money(inv.subtotal)}</td></tr>
                {inv.igst > 0 ? <tr><td colSpan={3}>IGST ({inv.gstRate}%)</td><td className="r">{money(inv.igst)}</td></tr>
                  : <><tr><td colSpan={3}>CGST ({inv.gstRate / 2}%)</td><td className="r">{money(inv.cgst)}</td></tr><tr><td colSpan={3}>SGST ({inv.gstRate / 2}%)</td><td className="r">{money(inv.sgst)}</td></tr></>}
                <tr><td colSpan={3}><b>Total</b></td><td className="r"><b>{money(inv.total)}</b></td></tr>
              </tbody>
            </table>
          </div>
          {mine.map((p) => <div key={p._id}>Paid {money(p.amount)} on {fmtDay(p.paidAt)} by {METHOD[p.method] || p.method}{p.referenceId ? ` (reference ${p.referenceId})` : ""}</div>)}
          {inv.notes && <div>{inv.notes}</div>}
          <div className="dp-acts"><Btn small kind="navy" onClick={print}>Print or save as PDF</Btn>{err && <span role="alert" style={{ color: "#B91C1C" }}>{err}</span>}</div>
        </div>
      )}
    </div>
  );
}

function GstForm({ gst, canEdit, onSaved }) {
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try { await companyApi.put("/company/finance/billing-profile", form); await onSaved(); setForm(null); setMsg({ ok: true, t: "Saved. New invoices will use these details." }); }
    catch (x) { setMsg({ ok: false, t: x.response?.data?.message || "Could not save. Please try again." }); }
    setBusy(false);
  };
  const check = async () => {
    setBusy(true); setMsg(null);
    try { const r = await companyApi.post("/company/finance/verify-gst"); await onSaved(); setMsg({ ok: r.data.verified || r.data.formatOk, t: r.data.message }); }
    catch (x) { setMsg({ ok: false, t: x.response?.data?.message || "Could not check the GSTIN. Please try again." }); }
    setBusy(false);
  };
  return (
    <Card title="GST and billing details" right={canEdit && !form && <Btn small kind="navy" onClick={() => { setForm({ ...gst }); setMsg(null); }}>{FIELDS.some(([k]) => !gst[k]) ? "Add missing details" : "Edit"}</Btn>}>
      <p className="dp-muted" style={{ margin: "0 0 14px" }}>Talentera uses these on your invoices. Changing them does not change invoices you already have.</p>
      {msg && <div role={msg.ok ? "status" : "alert"} className={`dp-msg ${msg.ok ? "ok" : "no"}`} style={{ marginBottom: 14 }}>{msg.t}</div>}
      {form ? (
        <form onSubmit={save} className="dp-form">
          {FIELDS.map(([k, label, hint]) => <label key={k} className={k === "address" ? "wide" : ""}>{label}<input className="dp-in" type={k === "billingEmail" ? "email" : "text"} placeholder={hint} value={form[k] || ""} onChange={(e) => setForm({ ...form, [k]: ["gstin", "pan"].includes(k) ? e.target.value.toUpperCase() : e.target.value })} /></label>)}
          <div className="wide dp-acts"><Btn type="submit" kind="navy" disabled={busy}>{busy ? "Saving…" : "Save details"}</Btn><Btn kind="ghost" onClick={(e) => { e.preventDefault(); setForm(null); setMsg(null); }}>Cancel</Btn></div>
        </form>
      ) : <div className="dp-facts">{FIELDS.map(([k, label]) => <div key={k}><span>{label}</span><b>{gst[k] || "Not given"}</b></div>)}</div>}
      {!form && gst.gstin && (
        <div className="dp-acts" style={{ marginTop: 16 }}>
          {gst.gstCheck?.verified ? <Pill bg="#DCFCE7" color="#166534">GST verified on {fmtDay(gst.gstCheck.at)}{gst.gstCheck.legalName ? ` · ${gst.gstCheck.legalName}` : ""}</Pill> : <Pill>GST not verified yet</Pill>}
          {canEdit && <Btn small kind="ghost" disabled={busy} onClick={check}>{busy ? "Checking…" : "Check GSTIN"}</Btn>}
        </div>
      )}
    </Card>
  );
}

/** The screens, from loaded data. */
export function FinanceView({ data, view, canEdit, reload }) {
  const [filter, setFilter] = useState("all");
  const { plan = {}, totals = {}, gstProfile: gst = {}, invoices = [], payments = [] } = data;
  const open = invoices.filter((i) => i.balance > 0).length;
  if (view === "gst") return <div className="dp"><GstForm gst={gst} canEdit={canEdit} onSaved={reload} /></div>;
  if (view === "payments") {
    const download = () => {
      const rows = [["Date", "Invoice", "Amount", "Method", "Reference"], ...payments.map((p) => [fmtDay(p.paidAt), p.invoiceNumber, p.amount, METHOD[p.method] || p.method, p.referenceId])];
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map((x) => x.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
      a.download = "talentera-payments.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    return (
      <div className="dp"><Card title={`Payments (${payments.length})`} right={payments.length > 0 && <Btn small kind="ghost" onClick={download}>Download for Excel</Btn>}>
        {payments.length === 0 ? <div className="dp-muted">No payments yet. Talentera records each payment here after receiving it.</div>
          : payments.map((p) => <div key={p._id} className="dp-row"><div className="dp-main"><b>{p.invoiceNumber || "Payment"}</b><span>{[fmtDay(p.paidAt), METHOD[p.method] || p.method, p.referenceId && `reference ${p.referenceId}`].filter(Boolean).join(" · ")}</span></div><span className="dp-num">{money(p.amount)}</span></div>)}
      </Card></div>
    );
  }
  const next = invoices.filter((i) => i.balance > 0).sort((a, b) => String(a.dueDate || "9").localeCompare(String(b.dueDate || "9")))[0];
  const missing = FIELDS.filter(([k]) => !gst[k]).map(([, l]) => l);
  if (view === "billing") return (
    <div className="dp">
      <div className="dp-kpis">
        <Kpi label="Total invoiced" value={money(totals.totalInvoiced)} sub="GST included" />
        <Kpi label="Total paid" value={money(totals.totalPaid)} sub={`${payments.length} payment${payments.length === 1 ? "" : "s"}`} tone="good" />
        <Kpi label="To pay" value={money(totals.outstanding)} sub={open ? `${open} invoice${open === 1 ? "" : "s"}` : "Nothing to pay"} />
        <Kpi label="Overdue" value={money(totals.overdue)} sub={totals.overdue > 0 ? "Past the due date" : "Nothing overdue"} tone={totals.overdue > 0 ? "bad" : ""} />
        <Kpi label="GST on invoices" value={money(totals.gst)} sub="CGST, SGST and IGST together" />
      </div>
      <div className="dp-two">
        <Card title="Next to pay">{next ? <InvoiceRow inv={next} payments={payments} gst={gst} /> : <div className="dp-muted">Nothing to pay.</div>}</Card>
        <Card title="Latest payments">{payments.length === 0 ? <div className="dp-muted">No payments yet.</div> : payments.slice(0, 4).map((x) => <div key={x._id} className="dp-row"><div className="dp-main"><b>{x.invoiceNumber || "Payment"}</b><span>{[fmtDay(x.paidAt), METHOD[x.method] || x.method].filter(Boolean).join(" · ")}</span></div><span className="dp-num">{money(x.amount)}</span></div>)}</Card>
      </div>
      {missing.length > 0 && <div className="dp-msg no">Missing for your invoices: {missing.join(", ")}. Add them under GST Details.</div>}
    </div>
  );
  if (view === "plan") {
    const charges = {};
    invoices.filter((i) => i.status !== "cancelled").forEach((i) => (i.lineItems || []).forEach((l) => { const c = (charges[l.description] = charges[l.description] || { n: 0, amount: 0 }); c.n += 1; c.amount += Number(l.amount) || 0; }));
    const rows = Object.entries(charges).sort((a, b) => b[1].amount - a[1].amount);
    return (
      <div className="dp">
        <Card title="What Talentera charges">
          <div className="dp-facts">
            <div><span>Plan</span><b>{plan.name || "No plan"}</b></div>
            <div><span>Plan price</span><b>{plan.charging ? `${money(plan.monthlyPriceInr)} a month, before GST` : "Not charged now"}</b></div>
            <div><span>Job posts open at one time</span><b>{plan.maxActiveJobPosts == null || plan.maxActiveJobPosts < 0 ? "No limit" : plan.maxActiveJobPosts}</b></div>
          </div>
          {!plan.charging && <p className="dp-muted" style={{ margin: "14px 0 0" }}>Plan charges are switched off. You pay only what is on your invoices.</p>}
        </Card>
        <Card title="Charges so far">
          {rows.length === 0 ? <div className="dp-muted">No charges yet. They appear here with your first invoice.</div> : (
            <div className="dp-scroll"><table className="dp-table"><thead><tr><th>Charge</th><th className="r">Times charged</th><th className="r">Amount before GST</th></tr></thead>
              <tbody>{rows.map(([name, c]) => <tr key={name}><td>{name}</td><td className="r">{c.n}</td><td className="r">{money(c.amount)}</td></tr>)}</tbody></table></div>
          )}
        </Card>
      </div>
    );
  }
  const list = invoices.filter((i) => filter === "all" || (filter === "open" ? i.balance > 0 : i.status === "paid"));
  return (
    <div className="dp">
      <div className="dp-kpis">
        <Kpi label="To pay" value={money(totals.outstanding)} sub={open ? `${open} invoice${open === 1 ? "" : "s"}` : "Nothing to pay"} tone={totals.outstanding > 0 ? "" : "good"} />
        <Kpi label="Overdue" value={money(totals.overdue)} sub={totals.overdue > 0 ? "Past the due date" : "Nothing overdue"} tone={totals.overdue > 0 ? "bad" : ""} />
        <Kpi label="Talentera plan" value={plan.charging ? `${money(plan.monthlyPriceInr)} a month` : "No plan charge"} sub={plan.charging ? `${plan.name}, before GST` : "You only pay what is on your invoices"} />
      </div>
      <Card title={`Invoices (${list.length})`}>
        {invoices.length === 0 ? <div className="dp-muted">No invoices yet. Talentera&apos;s invoices to your company will appear here.</div> : (
          <>
            <div className="dp-chips" style={{ marginBottom: 8 }}>{[["all", "All"], ["open", "To pay"], ["paid", "Paid"]].map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} className={`dp-chip${filter === k ? " on" : ""}`} onClick={() => setFilter(k)}>{l}</button>)}</div>
            {list.length === 0 ? <div className="dp-muted">None here.</div> : list.map((i) => <InvoiceRow key={i._id} inv={i} payments={payments} gst={gst} />)}
          </>
        )}
      </Card>
    </div>
  );
}

/** Finance department. With `view` the dashboard menu chooses the screen; without it (main admin's Setup) tabs are shown. */
export default function CompanyFinancePanel({ view }) {
  const access = useCompanyAuth().company?.teamUser?.access;
  const canEdit = !Array.isArray(access) || access.includes("finance.pay");
  const [tab, setTab] = useState("billing");
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => companyApi.get("/company/finance/summary").then((r) => { setData(r.data); setErr(""); }).catch((e) => setErr(e.response?.data?.message || "Could not load the billing details.")), []);
  useEffect(() => { load(); }, [load]);
  if (err && !data) return <Card><div role="alert" style={{ color: "#B91C1C", marginBottom: 10 }}>{err}</div><Btn small kind="ghost" onClick={load}>Try again</Btn></Card>;
  if (!data) return <Card>Loading billing details…</Card>;
  return (
    <>
      {!view && <div className="dp-tabs" style={{ marginBottom: 16 }}>{VIEWS.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} className={`dp-chip${tab === k ? " on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}</div>}
      <FinanceView data={data} view={view || tab} canEdit={canEdit} reload={load} />
    </>
  );
}
