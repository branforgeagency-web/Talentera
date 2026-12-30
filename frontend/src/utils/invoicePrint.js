export const money = (n) => `₹${(Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(Number(n) || 0) ? 0 : 2, maximumFractionDigits: 2 })}`;
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const day = (v) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

/** One invoice as a page to print or save as PDF. Bill-to details are those on the invoice, not today's. */
export function invoiceHtml(inv, gst = {}) {
  const row = (a, b, strong) => `<tr${strong ? ' class="t"' : ""}><td colspan="3">${esc(a)}</td><td class="r">${esc(money(b))}</td></tr>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(inv.invoiceNumber)}</title><style>
body{font:14px/1.5 Arial,sans-serif;color:#0A1F3D;margin:40px;max-width:760px}h1{font-size:24px;margin:0}table{width:100%;border-collapse:collapse;margin:24px 0}th,td{text-align:left;padding:9px 6px;border-bottom:1px solid #d5dbe5}.r{text-align:right}.t td{font-weight:bold}.top{display:flex;justify-content:space-between;gap:30px;margin-bottom:24px}.m{color:#475569}</style></head><body>
<div class="top"><div><h1>Talentera</h1><div class="m">Invoice</div></div><div class="r"><b>${esc(inv.invoiceNumber)}</b><br>${inv.issuedAt ? `Issued ${esc(day(inv.issuedAt))}<br>` : ""}${inv.dueDate ? `Due ${esc(day(inv.dueDate))}<br>` : ""}${esc(inv.periodLabel)}</div></div>
<div><span class="m">Billed to</span><br><b>${esc(inv.billingLegalName || gst.legalName)}</b><br>${esc(inv.billingAddress)}${inv.billingState ? `<br>${esc(inv.billingState)}` : ""}${inv.billingGstin ? `<br>GSTIN ${esc(inv.billingGstin)}` : ""}</div>
<table><thead><tr><th>Charge</th><th class="r">Quantity</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>
${(inv.lineItems || []).map((l) => `<tr><td>${esc(l.description)}</td><td class="r">${esc(l.quantity)}</td><td class="r">${esc(money(l.unitPrice))}</td><td class="r">${esc(money(l.amount))}</td></tr>`).join("")}
${row("Before GST", inv.subtotal)}${inv.igst > 0 ? row(`IGST (${inv.gstRate}%)`, inv.igst) : row(`CGST (${inv.gstRate / 2}%)`, inv.cgst) + row(`SGST (${inv.gstRate / 2}%)`, inv.sgst)}${row("Total", inv.total, true)}${inv.paid > 0 ? row("Paid", inv.paid) + row("Left to pay", inv.balance, true) : ""}
</tbody></table>${inv.notes ? `<p>${esc(inv.notes)}</p>` : ""}</body></html>`;
}
