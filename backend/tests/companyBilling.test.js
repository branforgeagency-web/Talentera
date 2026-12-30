// 30 Dec: Finance sees what is owed per invoice, never drafts; GST details are checked; Technical sees deliveries
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
jest.mock("../models/Company"); jest.mock("../models/CompanyUser"); jest.mock("../models/CompanyInvoice"); jest.mock("../models/CompanyPayment"); jest.mock("../models/CompanyHookLog"); jest.mock("../models/Job");
jest.mock("../models/Notification", () => ({ create: jest.fn().mockResolvedValue({}) }));
jest.mock("../models/CompanyRole", () => { const real = jest.requireActual("../models/CompanyRole"); return { DEFAULT_ROLE_TEMPLATES: real.DEFAULT_ROLE_TEMPLATES, ALL_PERMISSION_KEYS: real.ALL_PERMISSION_KEYS, findOne: () => ({ select: () => ({ lean: async () => null }) }) }; });
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
let mockUser;
jest.mock("../middleware/auth", () => ({ requireCompanyAuth: (req, _r, n) => { req.companyId = "c1"; req.companyUser = mockUser; n(); } }));
const Company = require("../models/Company");
const { billingView } = require("../utils/companyBilling");
jest.mock("../utils/cashfreeVerificationService", () => ({ cashfreeVerificationService: { isProduction: true, baseUrl: "https://api.cashfree.com/verification", verifyGstin: jest.fn() } }));
const { cashfreeVerificationService: cf } = require("../utils/cashfreeVerificationService");
const app = express();
app.use(express.json());
app.use("/finance", require("../routes/companyFinance"));
app.use("/tools", require("../routes/companyIntegrations"));

const now = new Date("2026-12-30T06:00:00Z").getTime();
const inv = (id, over) => ({ _id: id, invoiceNumber: `N-${id}`, status: "issued", total: 1180, igst: 180, createdByName: "Staff", ...over });
const chain = (v) => ({ sort: () => ({ limit: () => ({ lean: async () => v }), lean: async () => v }) });
let co;
beforeEach(() => {
  mockUser = { _id: "f", role: "finance_admin" };
  co = { companyName: "Autumn", email: "a@a.in", plan: "growth", stage8: {}, stage1a: {}, save: jest.fn().mockResolvedValue(), markModified: jest.fn() };
  Company.findById = jest.fn(() => Object.assign(Promise.resolve(co), { select: () => ({ lean: async () => co }) }));
});

test("each invoice shows what is still owed", () => {
  const v = billingView([
    inv("a", { dueDate: "2026-12-29T00:00:00Z" }), inv("b", { dueDate: "2026-12-30T00:00:00Z" }), inv("c", { status: "paid" }), inv("d", { status: "draft" }), inv("e", { status: "cancelled" }),
  ], [{ invoiceId: "b", amount: 180, recordedByName: "Staff" }, { invoiceId: "c", amount: 1180 }], now);
  expect(v.invoices.map((i) => [i._id, i.status, i.balance])).toEqual([["a", "overdue", 1180], ["b", "part paid", 1000], ["c", "paid", 0], ["e", "cancelled", 0]]);
  expect(v.totals).toEqual({ totalInvoiced: 3540, totalPaid: 1360, outstanding: 2180, overdue: 1180, gst: 540 });
  expect(v.payments[0]).toEqual({ invoiceId: "b", amount: 180, invoiceNumber: "N-b" });
  expect(v.invoices[0].createdByName).toBeUndefined();
});
test("the finance login gets its summary without drafts", async () => {
  require("../models/CompanyInvoice").find = jest.fn(() => chain([inv("a"), inv("d", { status: "draft" })])); require("../models/CompanyPayment").find = jest.fn(() => chain([]));
  const r = await request(app).get("/finance/summary");
  expect(r.status).toBe(200);
  expect(r.body.invoices).toHaveLength(1);
  expect(r.body.totals.outstanding).toBe(1180);
  expect(r.body.plan.charging).toBe(false); // plan charges are off, so the screen must not show a monthly price
});
test("wrong GST details are refused with the reason", async () => {
  const put = (b) => request(app).put("/finance/billing-profile").send(b);
  expect((await put({ gstin: "123" })).body.message).toMatch(/GSTIN is not valid/);
  expect((await put({ gstin: "33AAAAA0000A1Z5", pan: "BBBBB0000B" })).body.message).toMatch(/does not match/);
  expect((await put({ billingEmail: "x" })).status).toBe(400);
  expect(co.save).not.toHaveBeenCalled();
  expect((await put({ gstin: "33aaaaa0000a1z5", pan: "AAAAA0000A", billingEmail: "ac@a.in" })).status).toBe(200);
});
test("Technical sees the deliveries, Finance does not", async () => {
  require("../models/CompanyHookLog").find = jest.fn(() => chain([{ _id: "l", tool: "slack", title: "New application", ok: false, status: 404, at: "2026-12-30" }]));
  expect((await request(app).get("/tools/activity")).status).toBe(403);
  mockUser = { _id: "t", role: "technical_admin" };
  expect((await request(app).get("/tools/activity")).body.activity[0]).toMatchObject({ tool: "slack", ok: false, status: 404 });
});

test("the GST check never shows an example answer as verified, and is dropped when the number changes", async () => {
  mockUser = null; // main admin
  const check = () => request(app).post("/finance/verify-gst");
  expect((await check()).status).toBe(400); // no GSTIN yet
  co.stage8 = { billingProfile: { gstin: "33AAAAA0000A1Z5", legalName: "Autumn" } };
  cf.verifyGstin.mockResolvedValue({ verified: true, provider: "cashfree_simulator", status: "Active" });
  expect((await check()).body).toMatchObject({ verified: false, formatOk: true });
  expect(co.stage8.billingProfile.gstCheck).toBeUndefined();
  // The test service answers like the real one, but with test data
  cf.verifyGstin.mockResolvedValue({ verified: true, provider: "cashfree", status: "Active", legalName: "Test" });
  cf.isProduction = false;
  expect((await check()).body).toMatchObject({ verified: false, formatOk: true });
  cf.isProduction = true; cf.baseUrl = "https://sandbox.cashfree.com/verification";
  expect((await check()).body.verified).toBe(false);
  cf.baseUrl = "https://api.cashfree.com/verification";
  expect(co.stage8.billingProfile.gstCheck).toBeUndefined();
  cf.verifyGstin.mockResolvedValue({ verified: true, provider: "cashfree", status: "Cancelled" });
  expect((await check()).status).toBe(400);
  cf.verifyGstin.mockResolvedValue({ verified: true, provider: "cashfree", status: "Active", legalName: "Autumn Pvt Ltd" });
  expect((await check()).body.verified).toBe(true);
  expect(co.stage8.billingProfile.gstCheck.legalName).toBe("Autumn Pvt Ltd");
  await request(app).put("/finance/billing-profile").send({ gstin: "33AAAAA0000A1Z5" });
  expect(co.stage8.billingProfile.gstCheck).toBeTruthy();
  await request(app).put("/finance/billing-profile").send({ gstin: "29AAAAA0000A1Z5" });
  expect(co.stage8.billingProfile.gstCheck).toBeUndefined();
});
