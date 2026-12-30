// 28 Dec: Talentera fills the company profile, the company approves it by email; department access; branch and login counts
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
jest.mock("../models/Company");
jest.mock("../models/CompanyUser");
jest.mock("../models/Job", () => ({ updateMany: jest.fn().mockResolvedValue({}) }));
jest.mock("../models/Notification", () => ({ create: jest.fn().mockResolvedValue({}) }));
jest.mock("../utils/email", () => ({ ...jest.requireActual("../utils/email"), sendTransactionalEmail: jest.fn().mockResolvedValue({ sent: true }) }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
let mockUser = null;
jest.mock("../middleware/auth", () => ({
  requireStaffAuth: (req, _r, n) => { req.staffId = "s1"; req.staffName = "Tejaswini"; n(); },
  requireCompanyAuth: (req, _r, n) => { req.companyId = "c1"; if (mockUser) req.companyUser = mockUser; n(); },
  requireCompanyHead: (_q, _r, n) => n(),
}));
const Company = require("../models/Company");
const CompanyUser = require("../models/CompanyUser");
const Job = require("../models/Job");
const { sendTransactionalEmail } = require("../utils/email");
const { permissionFor, gateProblem } = require("../utils/companyGate");
const R = require("../routes/companyProfileDraft");
const app = express();
app.use(express.json());
app.use("/drafts", R.staffRouter);
app.use("/review", R.companyRouter);
app.use("/team", require("../routes/companyTeam"));

const ID = "a".repeat(24);
const kyc = { gstin: "33aaaaa0000a1z5", pan: "AAAAA0000A", entity: "LLP", signatory: { name: "A", email: "a@a.in" }, kycgst: { docUrl: "/uploads/g.pdf", docName: "g.pdf" }, kycpan: { docUrl: "/uploads/p.pdf", docName: "p.pdf" } };
let co;
beforeEach(() => {
  jest.clearAllMocks(); mockUser = null;
  co = { _id: ID, companyName: "Autumn", contactName: "Ravi", email: "md@autumn.in", mobile: "9999999999", passwordHash: "x", accountStatus: "active", kycStatus: "pending", completedStages: [], stage1a: { legalname: "Autumn" }, branches: [], save: jest.fn().mockResolvedValue(), markModified: jest.fn() };
  Company.findById = jest.fn(() => Object.assign(Promise.resolve(co), { select: () => ({ lean: async () => co }) }));
});
const fill = async () => { await request(app).put(`/drafts/${ID}/1a`).send(kyc); await request(app).put(`/drafts/${ID}/2`).send({ about: "We code" }); };

test("staff fill, send, company approves: details go live only on approval and jobs can be posted", async () => {
  await fill();
  expect(co.stage1a).toEqual({ legalname: "Autumn" }); // nothing live yet
  expect((await request(app).get("/review")).body.stages).toEqual({}); // working copy stays private
  const sent = await request(app).post(`/drafts/${ID}/send`).send({ kycChecked: true });
  expect(sent.status).toBe(200);
  const mail = sendTransactionalEmail.mock.calls[0][0];
  expect(mail.to).toBe("md@autumn.in");
  expect(mail.html).toContain("/companies/review");
  const seen = (await request(app).get("/review")).body;
  expect(seen.stages["2"].about).toBe("We code");
  const ok = await request(app).post("/review/approve").send({ sentAt: seen.draft.sentAt });
  expect(ok.body.kyc).toBe("verified");
  expect(co).toMatchObject({ kycStatus: "verified", kycApprovedBy: "Tejaswini", stage2: { about: "We code" } });
  expect(co.stage1a.gstin).toBe("33AAAAA0000A1Z5");
  expect(Job.updateMany).toHaveBeenCalled();
  expect((await request(app).post("/review/approve").send({})).status).toBe(409);
});
test("without the KYC tick the company is approved but its KYC still goes to a staff check", async () => {
  await fill(); await request(app).post(`/drafts/${ID}/send`).send({});
  expect((await request(app).post("/review/approve").send({})).body.kyc).toBe("under_review");
  expect(co.kycStatus).toBe("under_review");
});
test("changes requested, stale approval, wrong GST and missing documents are handled", async () => {
  await request(app).put(`/drafts/${ID}/1a`).send({ gstin: "123456789012345" });
  expect((await request(app).post(`/drafts/${ID}/send`).send({})).status).toBe(400);
  await request(app).put(`/drafts/${ID}/1a`).send({ gstin: kyc.gstin });
  expect((await request(app).post(`/drafts/${ID}/send`).send({ kycChecked: true })).body.message).toMatch(/PAN card/);
  await request(app).post(`/drafts/${ID}/send`).send({});
  expect((await request(app).post("/review/approve").send({ sentAt: "2020-01-01" })).status).toBe(409);
  await request(app).post("/review/changes").send({ note: "Address is wrong" });
  expect((await request(app).get(`/drafts/${ID}`)).body.draft).toMatchObject({ status: "changes_requested", note: "Address is wrong" });
});
test("a company without a password gets a link to set one first; team logins cannot approve", async () => {
  Object.assign(co, { passwordHash: null, accountStatus: "invited" });
  await fill(); await request(app).post(`/drafts/${ID}/send`).send({});
  expect(sendTransactionalEmail.mock.calls[0][0].html).toMatch(/companies\/activate\?token=[a-f0-9]{48}/);
  mockUser = { _id: "u", role: "branch_admin" };
  expect((await request(app).post("/review/approve").send({})).status).toBe(403);
});
test("the admin corrects details and approves; a changed KYC detail is checked again", async () => {
  await fill(); await request(app).post(`/drafts/${ID}/send`).send({ kycChecked: true });
  let r = await request(app).put("/review/2").send({ about: "We code charts" });
  expect(r.body.draft).toMatchObject({ kycChecked: true, editedByCompany: true, status: "sent" });
  expect(co.stage2).toBeUndefined(); // still only used after approval
  expect((await request(app).put("/review/1a").send({ gstin: "33AAAAA0000A1Z5" })).body.draft.kycChecked).toBe(true); // same value
  r = await request(app).put("/review/1a").send({ gstin: "29AAAAA0000A1Z5" });
  expect(r.body.draft).toMatchObject({ kycChecked: false, kycRecheck: true });
  await request(app).put("/review/1a").send({ entity: "" });
  expect((await request(app).post("/review/approve").send({})).body.message).toMatch(/Type of entity/);
  await request(app).put("/review/1a").send({ entity: "LLP" });
  expect((await request(app).post("/review/approve").send({})).body.kyc).toBe("under_review");
  expect(co).toMatchObject({ stage2: { about: "We code charts" }, kycStatus: "under_review" });
  expect((await request(app).put("/review/2").send({ about: "later" })).status).toBe(409); // only while it waits for approval
  expect((await request(app).post("/review/changes").send({ note: "New address please" })).status).toBe(200); // afterwards it asks
});
test("a verified company's KYC cannot be changed through a draft", async () => {
  co.kycStatus = "verified";
  expect((await request(app).put(`/drafts/${ID}/1a`).send(kyc)).status).toBe(400);
});

test("department logins reach only their own area", async () => {
  const req = (role, method, url) => ({ method, originalUrl: `/api/company${url}`, companyUser: { _id: "u", companyId: "c1", role } });
  for (const [role, method, url, allowed] of [
    ["finance_admin", "GET", "/finance/summary", true], ["finance_admin", "GET", "/applications", false], ["finance_admin", "GET", "/hiring/overview", false], ["finance_admin", "POST", "/jobs", false], ["finance_admin", "GET", "/notifications", false],
    ["technical_admin", "PUT", "/integrations", true], ["technical_admin", "GET", "/matched-candidates?x=1", false], ["technical_admin", "GET", "/me", true],
    ["training_manager", "GET", "/hiring/members/interview-records", true], ["training_manager", "POST", "/hiring/members/assign", true], ["training_manager", "POST", "/hiring/applications/1/offer/review", false], ["training_manager", "POST", "/jobs", false],
    ["recruiter", "POST", "/jobs", true],
  ]) expect([role, url, (await gateProblem(req(role, method, url))) === ""]).toEqual([role, url, allowed]);
  expect(permissionFor("POST", "/api/company/billing/change-plan")).toBe("");
});

describe("main admin sets up and views; the HR Manager runs the hiring", () => {
  const A = require("../utils/companyAccess");
  const head = (method, url) => ({ method, originalUrl: `/api/company${url}`, companyId: "c1" });
  test("admin cannot post jobs or change the hiring once there is an HR Manager, or before the first job", async () => {
    CompanyUser.exists = jest.fn().mockResolvedValue({ _id: "hr" }); Job.exists = jest.fn().mockResolvedValue(null);
    expect(await A.headWriteProblem(head("POST", "/jobs"))).toMatch(/HR Manager/);
    expect(await A.headWriteProblem(head("POST", "/hiring/members/assign"))).not.toBe("");
    for (const [m, u] of [["GET", "/hiring/overview"], ["PUT", "/stage/1a"], ["POST", "/team"]]) expect(await A.headWriteProblem(head(m, u))).toBe("");
    CompanyUser.exists.mockResolvedValue(null);
    expect(await A.headWriteProblem(head("POST", "/jobs"))).not.toBe("");
    Job.exists.mockResolvedValue({ _id: "j" }); // already hiring without an HR Manager: nothing changes for them
    expect(await A.headWriteProblem(head("POST", "/jobs"))).toBe("");
  });
  test("admin adds only the hierarchy; the account's branch is used and branches cannot be created", async () => {
    CompanyUser.exists = jest.fn().mockResolvedValue(null); Job.exists = jest.fn().mockResolvedValue(null); Company.exists = jest.fn().mockResolvedValue(null);
    CompanyUser.countDocuments = jest.fn().mockResolvedValue(0); CompanyUser.create = jest.fn(async (d) => d);
    co.branchName = "Hyderabad";
    const add = (role) => request(app).post("/team").send({ role, name: "Asha", email: "asha@x.in", password: "longenough1" });
    for (const role of ["panel_member", "hr_member", "recruiter", "branch_admin", undefined]) expect((await add(role)).status).toBe(403);
    for (const role of ["hr_manager", "training_manager", "technical_admin", "finance_admin"]) expect((await add(role)).status).toBe(201);
    expect(CompanyUser.create.mock.calls[0][0]).toMatchObject({ role: "hr_manager", branch: "Hyderabad" });
    CompanyUser.findOne = jest.fn().mockResolvedValue(null);
    expect((await request(app).put("/team/branches").send({ branches: [{ name: "Chennai" }] })).status).toBe(404);
  });
  test("the HR Manager counts as admin for the hiring and manages only the hiring team", async () => {
    expect(A.canAdmin({ companyUser: { role: "hr_manager" } })).toBe(true);
    mockUser = { _id: "hr", role: "hr_manager" };
    CompanyUser.find = jest.fn(() => ({ sort: () => ({ lean: async () => [{ _id: "1", role: "panel_member" }, { _id: "2", role: "finance_admin" }] }) }));
    expect((await request(app).get("/team")).body.users.map((u) => u.role)).toEqual(["panel_member"]);
    for (const role of ["finance_admin", "hr_manager", undefined]) expect((await request(app).post("/team").send({ role, name: "x" })).status).toBe(403);
    expect((await request(app).post("/team").send({ role: "panel_member" })).status).toBe(400); // allowed, but no name yet
    CompanyUser.findOne = jest.fn().mockResolvedValue(null);
    expect((await request(app).put("/team/2").send({ name: "y" })).status).toBe(404);
    expect(CompanyUser.findOne).toHaveBeenCalledWith(expect.objectContaining({ role: { $in: ["panel_member", "hr_member", "recruiter"] } }));
  });
});
