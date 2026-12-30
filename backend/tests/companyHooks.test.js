// 28 Dec: hiring notices go to the company's Slack / ATS webhook, and never to private addresses; login limit and who manages whom
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
jest.mock("../models/Application"); jest.mock("../models/HiringSetup");
jest.mock("../models/Company"); jest.mock("../models/CompanyUser"); jest.mock("../models/Job"); jest.mock("../models/Notification", () => ({ create: jest.fn().mockResolvedValue({}) }));
jest.mock("../models/CompanyRole", () => ({ ...jest.requireActual("../models/CompanyRole"), findOne: () => ({ select: () => ({ lean: async () => null }) }), findById: () => ({ select: () => ({ lean: async () => null }) }), DEFAULT_ROLE_TEMPLATES: jest.requireActual("../models/CompanyRole").DEFAULT_ROLE_TEMPLATES, ALL_PERMISSION_KEYS: jest.requireActual("../models/CompanyRole").ALL_PERMISSION_KEYS }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
let mockUser = null;
jest.mock("../middleware/auth", () => ({ requireCompanyAuth: (req, _r, n) => { req.companyId = "c".repeat(24); if (mockUser) req.companyUser = mockUser; n(); }, requireCompanyHead: (req, res, n) => (req.companyUser ? res.status(403).json({ message: "head" }) : n()), requireStaffAuth: (req, _r, n) => { req.staffName = "Anita"; n(); } }));
const Company = require("../models/Company");
const CompanyUser = require("../models/CompanyUser");
const Notification = require("../models/Notification");
const hooks = require("../utils/companyHooks");
const app = express();
app.use(express.json());
app.use("/tools", require("../routes/companyIntegrations"));
app.use("/finance", require("../routes/companyFinance"));
app.use("/team", require("../routes/companyTeam"));
app.use("/drafts", require("../routes/companyProfileDraft").staffRouter);
const SLACK = "https://hooks.slack.com/services/T0/B0/x";
const ID = "c".repeat(24);
let co;
beforeEach(() => {
  jest.clearAllMocks(); mockUser = null;
  co = { _id: ID, companyName: "Autumn", email: "a@a.in", stage8: {}, seatLimits: {}, completedStages: [], save: jest.fn().mockResolvedValue(), markModified: jest.fn() };
  Company.findById = jest.fn(() => Object.assign(Promise.resolve(co), { select: () => ({ lean: async () => co }) }));
  jest.spyOn(hooks, "postJson").mockResolvedValue({ ok: true, status: 200 });
});

test("only public https addresses are accepted", () => {
  for (const ip of ["127.0.0.1", "10.0.0.5", "192.168.1.4", "172.16.0.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "::ffff:10.0.0.1", "fe80::1"]) expect([ip, hooks.isPublicIp(ip)]).toEqual([ip, false]);
  for (const ip of ["8.8.8.8", "52.94.236.248", "2606:4700::1111"]) expect([ip, hooks.isPublicIp(ip)]).toEqual([ip, true]);
  expect(hooks.urlProblem("https://api.example.com/hook")).toBe("");
  for (const u of ["http://api.example.com", "https://169.254.169.254/latest", "https://localhost/x", "https://[::1]/", "https://a:b@example.com", "https://example.com:8080/", "https://db.internal/", "ftp://x.y", "nonsense"]) expect([u, hooks.urlProblem(u) !== ""]).toEqual([u, true]);
  expect(hooks.urlProblem(SLACK, "slack")).toBe("");
  expect(hooks.urlProblem("https://evil.com/services/x", "slack")).not.toBe("");
});
test("a connection that resolves to a private address is refused when connecting", async () => {
  hooks.postJson.mockRestore();
  const dns = require("dns");
  const spy = jest.spyOn(dns, "lookup").mockImplementation((_h, _o, cb) => cb(null, [{ address: "127.0.0.1", family: 4 }]));
  const r = await hooks.postJson("https://rebind.example.com/x", {});
  spy.mockRestore();
  expect(r).toMatchObject({ ok: false, error: "address is not public" });
});
test("company notices are passed on to both tools; other notices are not", async () => {
  co.stage8 = { integrations: { slackWebhookUrl: SLACK, atsWebhookUrl: "https://api.example.com/hook" } };
  await hooks.forwardNotice({ recipientType: "company", recipientId: ID, type: "hiring_update", title: "Result <b>", message: "82% & up" });
  expect(hooks.postJson.mock.calls).toEqual([[SLACK, { text: "*Result &lt;b&gt;*\n82% &amp; up" }], ["https://api.example.com/hook", expect.objectContaining({ event: "hiring_update", company: "Autumn" })]]);
  await hooks.forwardNotice({ recipientType: "candidate", recipientId: ID, title: "x" });
  expect(hooks.postJson).toHaveBeenCalledTimes(2);
});
test("Technical saves and tests a tool, bad addresses are refused, Talentera is told about requested tools", async () => {
  mockUser = { _id: "t", companyId: ID, role: "technical_admin" };
  expect((await request(app).put("/tools").send({ atsWebhookUrl: "https://10.0.0.1/x" })).status).toBe(400);
  expect((await request(app).post("/tools/test").send({ tool: "slack" })).status).toBe(400); // nothing saved yet
  expect((await request(app).put("/tools").send({ slackWebhookUrl: SLACK, toolsList: ["Zoom"] })).body.integrations.status).toBe("configured");
  expect(Notification.create.mock.calls[0][0]).toMatchObject({ recipientType: "staff", message: expect.stringMatching(/Zoom/) });
  expect((await request(app).post("/tools/test").send({ tool: "slack" })).status).toBe(200);
  hooks.postJson.mockResolvedValue({ ok: false, status: 404 });
  expect((await request(app).post("/tools/test").send({ tool: "slack" })).body.message).toMatch(/404/);
});
test("finance and tools stay with their departments, not HR", async () => {
  mockUser = { _id: "h", companyId: ID, role: "hr_manager" };
  expect((await request(app).get("/tools")).status).toBe(403);
  expect((await request(app).get("/finance/summary")).status).toBe(403);
});
test("the admin asks for more logins and Talentera changes the limit", async () => {
  expect((await request(app).post("/team/more-logins").send({ total: 40 })).status).toBe(400);
  expect((await request(app).post("/team/more-logins").send({ total: 80 })).status).toBe(200);
  expect(Notification.create.mock.calls[0][0].message).toMatch(/80 logins \(now 50\)/);
  expect((await request(app).put(`/drafts/${ID}/login-limit`).send({ total: 80 })).body.company.loginLimit).toBe(80);
  expect(co.seatLimits.totalUsers).toBe(80);
});
test("the admin can switch off someone HR added, but not change or remove them", async () => {
  CompanyUser.exists = jest.fn().mockResolvedValue({ _id: "hr" });
  const u = { _id: "d".repeat(24), role: "panel_member", name: "Tej", active: true, rounds: [], save: jest.fn().mockResolvedValue() };
  CompanyUser.findOne = jest.fn().mockResolvedValue(u);
  expect((await request(app).put(`/team/${u._id}`).send({ name: "X" })).status).toBe(403);
  expect((await request(app).delete(`/team/${u._id}`)).status).toBe(403);
  expect((await request(app).put(`/team/${u._id}`).send({ active: false })).status).not.toBe(403);
  expect(u.active).toBe(false);
});
