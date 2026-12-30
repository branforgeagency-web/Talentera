import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FinanceView } from "../src/components/company/CompanyFinancePanel.jsx";
import { ToolsView, toolState } from "../src/components/company/CompanyIntegrationsPanel.jsx";
import { companyRecord } from "../src/utils/companyRecord.js";
import { toggleAccess } from "../src/components/company/AccessEditor.jsx";
import { sectionsFor } from "../src/pages/CompanyMain.jsx";
import CandidateSide from "../src/components/hiring/CandidateSide.jsx";
import { invoiceHtml, money } from "../src/utils/invoicePrint.js";

const noop = () => {};
const inv = { _id: "a", invoiceNumber: "TLT-1", status: "overdue", subtotal: 1000, gstRate: 18, cgst: 0, sgst: 0, igst: 180, total: 1180, paid: 180, balance: 1000, dueDate: "2026-12-01", billingLegalName: "Autumn <Ltd>", lineItems: [{ description: "Hiring <b>", quantity: 1, unitPrice: 1000, amount: 1000 }] };
const data = { plan: { name: "Enterprise Tier", monthlyPriceInr: 19999, charging: false }, totals: { outstanding: 1000, overdue: 1000, totalPaid: 180, gst: 180, totalInvoiced: 1180 }, gstProfile: { legalName: "Autumn" }, invoices: [inv], payments: [{ _id: "p", invoiceId: "a", invoiceNumber: "TLT-1", amount: 180, paidAt: "2026-12-02", method: "upi" }] };
const fin = (view, over = {}) => renderToStaticMarkup(<FinanceView data={{ ...data, ...over }} view={view} open={noop} canEdit reload={noop} />);
const base = { toolsList: [], slackWebhookUrl: "", atsWebhookUrl: "" };
const tools = (view, saved, log = [], canEdit = true) => renderToStaticMarkup(<ToolsView saved={{ ...base, ...saved }} log={log} view={view} open={noop} canEdit={canEdit} save={noop} runTest={noop} />);

describe("Finance dashboard", () => {
  it("shows what to pay, and no plan price while plan charges are off", () => {
    const html = fin("invoices");
    expect(html).toContain("₹1,000"); expect(html).toContain("Overdue"); expect(fin("gst")).toContain("Add missing details");
    expect(html).toContain("No plan charge"); expect(html).not.toContain("19,999");
    expect(fin("invoices", { plan: { ...data.plan, charging: true } })).toContain("19,999");
  });
  it("has its own invoice, payment and GST screens", () => {
    expect(fin("invoices")).toContain("₹1,000 left"); expect(fin("payments")).toContain("UPI"); expect(fin("gst")).toContain("Not given");
  });
  it("prints a safe invoice", () => {
    const html = invoiceHtml(inv);
    expect(html).toContain("Hiring &lt;b&gt;"); expect(html).toContain("Autumn &lt;Ltd&gt;"); expect(html).toContain("IGST (18%)"); expect(html).toContain("Left to pay");
    expect(money(1234567.5)).toBe("₹12,34,567.50");
  });
});
describe("Technical dashboard", () => {
  const bad = { id: "1", tool: "slack", title: "New application", ok: false, status: 404, at: "2026-12-30T04:00:00Z" };
  it("tells whether each tool works", () => {
    expect(toolState("", [bad], "slack").key).toBe("off");
    expect(toolState("https://x", [bad], "slack").key).toBe("failing");
    expect(toolState("https://x", [{ ...bad, ok: true }, bad], "slack").key).toBe("on");
    const html = tools("connect", { slackWebhookUrl: "https://x" }, [bad]);
    expect(html).toContain("Last update failed"); expect(html).toContain("error 404");
  });
  it("cannot be changed by a login with view access only", () => {
    expect(tools("connect", {})).toContain("Save and test");
    expect(tools("connect", {}, [], false)).not.toContain("Save and test");
    expect(tools("toolrequests", { toolsList: ["Zoom"] }, [], false)).not.toContain("Send request");
  });
});

describe("Interview screen", () => {
  const it0 = { id: "1", round: "technical", active: true, jobTitle: "Coder", candidate: { name: "Asha", experience: "Fresher", hasResume: true } };
  const show = (it, loaded) => renderToStaticMarkup(<CandidateSide it={it} loaded={loaded} />);
  it("shows every section of the profile on the left, for students too", () => {
    const html = show(it0, { verified: true, sections: [{ key: "a", title: "Education", rows: [["Degree", "B.Sc"]], items: [] }, { key: "b", title: "Certifications", rows: [], items: [], empty: "No certification on the profile" }] });
    ["Student profile", "Verified by Talentera", "Open resume", "Education", "B.Sc", "No certification on the profile"].forEach((t) => expect(html).toContain(t));
  });
  it("closes the full profile once the round is over", () => {
    const html = show({ ...it0, active: false });
    expect(html).toContain("only while the candidate is in your round"); expect(html).not.toContain("Open resume");
  });
});

describe("screens from the company dashboard requirements", () => {
  it("Billing overview and Charges show what Talentera charges", () => {
    const inv = { _id: "9", invoiceNumber: "T-9", total: 1180, balance: 1180, status: "due", dueDate: "2027-01-05", lineItems: [{ description: "Per hire fee", quantity: 1, unitPrice: 1000, amount: 1000 }] };
    const over = { invoices: [inv], payments: [], gstProfile: { legalName: "A" } };
    expect(fin("billing", over)).toContain("T-9");
    expect(fin("billing", over)).toContain("Missing for your invoices: GSTIN");
    expect(fin("plan", over)).toContain("Per hire fee");
    expect(fin("plan", { invoices: [], payments: [] })).toContain("No charges yet");
  });
  it("Tools overview and Delivery log show failures", () => {
    const log = [{ id: "1", tool: "slack", title: "New application", ok: false, status: 404, at: "2026-12-30T05:00:00Z" }];
    expect(tools("tools", { slackWebhookUrl: "https://x" }, log)).toContain("Last update failed");
    expect(tools("toollog", {}, log)).toContain("answered with error 404");
  });
  it("Company Details says what is done, what is needed and why", () => {
    const r = companyRecord({ company: { onboardingSource: "talentera_outbound" }, users: [{ role: "hr_manager" }, { role: "panel_member", active: false }], limit: 50 });
    const of = (k) => r.need.find((n) => n.key === k);
    expect(of("users").now).toBe("2 of 50 logins used"); // a switched-off login still takes a place
    expect(of("team").done).toBe(true);
    expect(of("panel").done).toBe(false); // a switched-off member does not count
    expect(of("tools").optional).toBe(true);
    expect(r).toMatchObject({ ready: 2, outOf: 6 });
    expect(r.source).toContain("Talentera contacted your company");
  });
});

describe("Edit access", () => {
  const groups = [{ group: "Billing", items: [{ key: "finance.view", label: "See" }, { key: "finance.pay", label: "Change", needs: "finance.view" }] }];
  it("ticks 'see' with 'change', and unticks 'change' with 'see'", () => {
    expect(toggleAccess([], "finance.pay", groups).sort()).toEqual(["finance.pay", "finance.view"]);
    expect(toggleAccess(["finance.view", "finance.pay"], "finance.view", groups)).toEqual([]);
    expect(toggleAccess(["finance.view", "finance.pay"], "finance.pay", groups)).toEqual(["finance.view"]);
  });
  it("the menu follows the ticks", () => {
    const keys = (role, access) => sectionsFor({ role, access }).map(([k]) => k);
    expect(keys("hr_manager", ["jobs.view", "jobs.create"])).toEqual(["jobs", "rubric"]);
    expect(keys("hr_manager", ["applicants.view", "finance.view"])).toEqual(["overview", "candidates", "hiring", "panel", "records", "progress", "notifications", "billing", "plan", "invoices", "payments", "gst"]);
    expect(keys("recruiter", ["applicants.view"])).not.toContain("panel");
    expect(keys("finance_admin", [])).toEqual([]);
  });
});
