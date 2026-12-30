// 30 Dec: "Edit access" - the main admin ticks what one login may do; the server enforces it
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");
jest.mock("../models/Company"); jest.mock("../models/CompanyUser"); jest.mock("../models/Job");
jest.mock("../models/Notification", () => ({ create: jest.fn().mockResolvedValue({}) }));
jest.mock("../models/CompanyRole", () => { const real = jest.requireActual("../models/CompanyRole"); return { DEFAULT_ROLE_TEMPLATES: real.DEFAULT_ROLE_TEMPLATES, ALL_PERMISSIONS: real.ALL_PERMISSIONS, ALL_PERMISSION_KEYS: real.ALL_PERMISSION_KEYS, permissionsOf: real.permissionsOf, seedDefaultRolesForCompany: jest.fn(async () => []), findOne: () => ({ select: () => ({ lean: async () => null }) }) }; });
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn().mockResolvedValue(true), wrapEmailTemplate: () => "" }));
const CompanyUser = require("../models/CompanyUser");
const Company = require("../models/Company");
const { requireCompanyAuth } = require("../middleware/auth");
const { isGated } = require("../utils/companyGate");
const { cleanAccess } = require("../utils/loginAccess");

const CO = "a".repeat(24), ids = { hr: "b".repeat(24), rec: "c".repeat(24), panel: "d".repeat(24), fin: "e".repeat(24) };
let db;
const q = (v) => Object.assign(Promise.resolve(v), { select: () => q(v), lean: () => q(v), sort: () => q(v) });
beforeEach(() => {
  const u = (id, role, x = {}) => ({ _id: id, companyId: CO, name: role, email: `${role}@a.in`, role, active: true, branch: "Main", rounds: [], save: jest.fn().mockResolvedValue(), ...x });
  db = { [ids.hr]: u(ids.hr, "hr_manager"), [ids.rec]: u(ids.rec, "recruiter"), [ids.panel]: u(ids.panel, "panel_member"), [ids.fin]: u(ids.fin, "finance_admin") };
  CompanyUser.findById = jest.fn((id) => q(db[id] || null));
  CompanyUser.findOne = jest.fn((f) => q(db[f._id] || null));
  CompanyUser.find = jest.fn(() => q(Object.values(db)));
  CompanyUser.exists = jest.fn(async () => ({ _id: ids.hr }));
  Company.findById = jest.fn(() => q({ _id: CO, companyName: "Autumn" }));
});
const app = express(); app.use(express.json());
app.use("/api/company/team", require("../routes/companyTeam"));
app.use("/api/company/roles", require("../routes/companyRoles"));
app.use("/api/company", requireCompanyAuth, (_q, r) => r.json({ ok: true })); // any other company page
const as = (sub) => (m, url, body) => request(app)[m](`/api/company${url}`).set("Authorization", `Bearer ${jwt.sign({ id: CO, role: "company", ...(sub ? { subId: sub } : {}) }, process.env.JWT_SECRET)}`).send(body);
const admin = as(null), hr = as(ids.hr), rec = as(ids.rec);
const code = async (p) => (await p).status;

test("HR Manager: what is not ticked is refused by the server at once, the rest keeps working", async () => {
  expect(await code(hr("post", "/hiring/approval/bulk"))).toBe(200); // standard access
  const r = await admin("put", `/team/${ids.hr}`, { access: ["jobs.create", "applicants.shortlist", "finance.view"] });
  expect(r.status).toBe(200);
  expect(db[ids.hr].accessList).toEqual(["jobs.view", "jobs.create", "applicants.view", "applicants.shortlist", "finance.view"]); // "see" comes with "change"
  for (const [m, u, s] of [["get", "/jobs", 200], ["post", "/jobs", 200], ["put", "/stage/6", 200], ["post", "/hiring/applications/select", 200], ["post", "/hiring/exams/1/allocate", 200], ["post", "/hiring/approval/bulk", 403], ["post", "/hiring/members/assign", 403], ["put", "/hiring/setup", 403], ["get", "/team", 403]]) expect([u, await code(hr(m, u))]).toEqual([u, s]);
  await admin("put", `/team/${ids.hr}`, { access: null });
  expect(db[ids.hr].accessList).toBeUndefined();
  expect(await code(hr("post", "/hiring/approval/bulk"))).toBe(200);
});
test("nothing ticked means nothing opens", async () => {
  await admin("put", `/team/${ids.fin}`, { access: [] });
  expect(db[ids.fin].accessList).toEqual([]);
  expect(isGated(db[ids.fin])).toBe(true);
  expect(await code(as(ids.fin)("get", "/jobs"))).toBe(403);
});
test("a login cannot widen its own access, and HR cannot give what HR does not have", async () => {
  expect(await code(hr("put", `/team/${ids.hr}`, { role: "hr_manager", access: ["finance.view"] }))).toBe(403);
  expect(await code(hr("put", `/roles/users/${ids.hr}/assignment`, { permissions: ["finance.view"] }))).toBe(403);
  expect(await code(hr("put", `/team/${ids.rec}`, { access: ["applicants.view", "finance.view", "interviews.assign"] }))).toBe(200);
  expect(db[ids.rec].accessList).toEqual(["applicants.view", "interviews.assign"]);
  expect(await code(rec("put", `/team/${ids.rec}`, { access: ["finance.view"] }))).toBe(403);
});
test("the list for the main admin: standard ticks, own access marked, none for interviewers", async () => {
  db[ids.rec].accessList = ["jobs.view"];
  const { users, accessGroups } = (await admin("get", "/team")).body;
  const of = (id) => users.find((u) => u._id === id);
  expect(accessGroups.map((g) => g.group)).toEqual(["Jobs", "Candidates", "Tools", "Billing"]);
  expect(of(ids.hr).accessInfo).toMatchObject({ custom: false });
  expect(of(ids.hr).accessInfo.access).toEqual(expect.arrayContaining(["offers.approve", "panels.manage"]));
  expect(of(ids.rec).accessInfo).toEqual({ custom: true, access: ["jobs.view"], standard: ["jobs.view", "jobs.create", "applicants.view", "applicants.shortlist"] });
  expect(of(ids.panel).accessInfo).toBeNull();
  expect(await code(admin("put", `/team/${ids.panel}`, { access: ["finance.view"] }))).toBe(400);
  expect(cleanAccess(["roles.manage", "panels.manage", "finance.pay"], "finance_admin")).toEqual(["finance.view", "finance.pay"]); // unknown or unsafe items are dropped
});
test("a new role starts with its standard access", async () => {
  db[ids.fin].accessList = ["jobs.view"];
  await admin("put", `/team/${ids.fin}`, { role: "technical_admin" });
  expect(db[ids.fin].accessList).toBeUndefined();
});
