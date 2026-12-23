// Panel Member Registration through Excel (client feedback, 23 Dec)
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
const ExcelJS = require("exceljs");
const bcrypt = require("bcryptjs");

jest.mock("../models/Company");
jest.mock("../models/CompanyUser");
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn(), wrapEmailTemplate: (t, b) => b }));
jest.mock("../utils/sms", () => ({ sendTransactionalSms: jest.fn().mockResolvedValue({}) }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock("../middleware/auth", () => ({ requireCompanyAuth: (req, _res, next) => { req.companyId = "c1"; next(); }, requireCompanyHead: (_req, _res, next) => next(), signToken: () => "t" }));

const Company = require("../models/Company");
const CompanyUser = require("../models/CompanyUser");
const { sendTransactionalEmail } = require("../utils/email");
const app = express();
app.use(express.json());
app.use("/api/company/team", require("../routes/companyTeam"));

const q = (v) => Object.assign(Promise.resolve(v), { select: () => q(v), lean: () => q(v), sort: () => q(v) });
let panelCount;
beforeEach(() => {
  jest.clearAllMocks();
  panelCount = 0;
  sendTransactionalEmail.mockResolvedValue({ sent: true });
  Company.find = jest.fn(() => q([]));
  Company.findById = jest.fn(() => q({ companyName: "Sagility" }));
  CompanyUser.find = jest.fn(() => q([{ email: "taken@x.com" }]));
  CompanyUser.countDocuments = jest.fn(async () => panelCount);
  CompanyUser.create = jest.fn(async (d) => ({ _id: "u", ...d }));
});

const template = async () => {
  const res = await request(app).get("/api/company/team/panel/template").buffer().parse((r, cb) => { const c = []; r.on("data", (d) => c.push(d)); r.on("end", () => cb(null, Buffer.concat(c))); });
  expect(res.status).toBe(200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(res.body);
  return wb;
};
const filled = async (rows) => { const wb = await template(); rows.forEach((r) => wb.getWorksheet("Panel Members").addRow(r)); return Buffer.from(await wb.xlsx.writeBuffer()); };
const send = (buf, preview, name = "panel.xlsx") => request(app).post(`/api/company/team/panel/import${preview ? "?preview=1" : ""}`).attach("doc", buf, name);
const PRIYA = ["Priya Sharma", { text: "Priya@X.com", hyperlink: "mailto:priya@x.com" }, 919876543210, "Senior Coder", "", "Technical + HR", "", "", 20];
const RAVI = ["Ravi", "ravi@x.com", "98765 43211", "Lead", "Chennai", "", "", "", ""];

test("the empty template registers nobody", async () => {
  const res = await send(await filled([]), true);
  expect(res.status).toBe(400);
  expect(res.body.message).toMatch(/No panel members found/);
});
test("a check creates nothing; registering creates logins with their own working passwords and emails them", async () => {
  const file = await filled([PRIYA, RAVI]);
  const check = await send(file, true);
  expect(check.body).toMatchObject({ valid: 2, slotsLeft: 10 });
  expect(check.body.rows[0]).toMatchObject({ email: "priya@x.com", mobile: "9876543210", branch: "Head office", rounds: ["technical", "hr"], interviewLimit: 20 });
  expect(CompanyUser.create).not.toHaveBeenCalled();

  const res = await send(file);
  expect(res.status).toBe(201);
  expect(res.body.created.map((c) => c.emailSent)).toEqual([true, true]);
  const docs = CompanyUser.create.mock.calls.map((c) => c[0]);
  docs.forEach((d) => expect(d).toMatchObject({ companyId: "c1", role: "panel_member" }));
  const passwords = sendTransactionalEmail.mock.calls.map((c) => /font-size: 13px;">([^<@]{12})<\/code>/.exec(c[0].html)[1]);
  expect(new Set(passwords).size).toBe(2);
  const mailTo = sendTransactionalEmail.mock.calls.map((c) => c[0].to);
  for (const d of docs) expect(await bcrypt.compare(passwords[mailTo.indexOf(d.email)], d.passwordHash)).toBe(true);
  expect(JSON.stringify(res.body)).not.toContain(passwords[0]);
});
test("rows with a problem are reported and skipped, the rest are registered", async () => {
  const res = await send(await filled([RAVI, ["", "bad", "123", ""], ["Twin", "ravi@x.com", "9876543212", "Lead"], ["Old", "taken@x.com", "9876543213", "Lead"]]));
  expect(res.body.created).toHaveLength(1);
  const text = res.body.failed.map((f) => f.errors.join("; "));
  expect(text[0]).toMatch(/Name is missing.*not valid.*10-digit.*Designation/);
  expect(text[1]).toMatch(/repeated/);
  expect(text[2]).toMatch(/already has a login/);
});
test("the panel member limit is respected", async () => {
  panelCount = 9;
  const res = await send(await filled([PRIYA, RAVI]), true);
  expect(res.body).toMatchObject({ valid: 1, slotsLeft: 1 });
  expect(res.body.rows[1].errors[0]).toMatch(/limit/);
});
test("an email that could not be sent is reported", async () => {
  sendTransactionalEmail.mockResolvedValue({ sent: false });
  expect((await send(await filled([RAVI]))).body.created[0].emailSent).toBe(false);
});
test("wrong files get a clear message", async () => {
  expect((await send(Buffer.from("a,b"), true, "x.csv")).body.message).toMatch(/\.xlsx/);
  expect((await send(Buffer.from("not a zip"), true)).body.message).toMatch(/could not be read/);
  const wb = new ExcelJS.Workbook(); wb.addWorksheet("S").addRow(["Name", "City"]);
  expect((await send(Buffer.from(await wb.xlsx.writeBuffer()), true)).body.message).toMatch(/Email ID, Contact Number, Designation/);
});
