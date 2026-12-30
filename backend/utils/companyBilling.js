/** What a company owes on each invoice, worked out from the payments Talentera has recorded. */
const cents = (n) => Math.round((Number(n) || 0) * 100) / 100;
// Due dates are dates in India: an invoice is overdue from the day after.
const indiaDay = (v) => new Date(new Date(v).getTime() + 5.5 * 3600000).toISOString().slice(0, 10);

function billingView(invoices = [], payments = [], now = Date.now()) {
  // A draft is still being prepared by Talentera, so the company does not see it.
  const seen = invoices.filter((i) => i.status !== "draft").map((i) => {
    const paid = cents(payments.filter((p) => String(p.invoiceId) === String(i._id)).reduce((s, p) => s + (Number(p.amount) || 0), 0));
    const open = !["cancelled", "paid"].includes(i.status);
    const balance = open ? Math.max(0, cents(i.total - paid)) : 0;
    const overdue = balance > 0 && (i.status === "overdue" || Boolean(i.dueDate && indiaDay(i.dueDate) < indiaDay(now)));
    const { createdByName, ...rest } = i;
    return { ...rest, paid, balance, status: i.status === "cancelled" ? "cancelled" : balance === 0 ? "paid" : overdue ? "overdue" : paid > 0 ? "part paid" : "due" };
  });
  const live = seen.filter((i) => i.status !== "cancelled");
  const sum = (list, k) => cents(list.reduce((s, i) => s + (Number(i[k]) || 0), 0));
  const number = Object.fromEntries(seen.map((i) => [String(i._id), i.invoiceNumber]));
  return {
    invoices: seen,
    payments: payments.map(({ recordedByName, ...p }) => ({ ...p, invoiceNumber: number[String(p.invoiceId)] || "" })),
    totals: { totalInvoiced: sum(live, "total"), totalPaid: sum(payments, "amount"), outstanding: sum(live, "balance"), overdue: sum(live.filter((i) => i.status === "overdue"), "balance"), gst: cents(sum(live, "cgst") + sum(live, "sgst") + sum(live, "igst")) },
  };
}

module.exports = { billingView };
