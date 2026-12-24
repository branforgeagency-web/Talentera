// 24 Dec: the head admin can correct a panel member's email (it is their login ID)
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
jest.mock("../models/Company");
jest.mock("../models/CompanyUser");
jest.mock("../utils/email", () => ({ ...jest.requireActual("../utils/email"), sendTransactionalEmail: jest.fn().mockResolvedValue({ sent: true }) }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock("../middleware/auth", () => ({ requireCompanyAuth: (req, _r, n) => { req.companyId = "c1"; n(); }, requireCompanyHead: (_q, _r, n) => n() }));
const Company = require("../models/Company");
const CompanyUser = require("../models/CompanyUser");
const { sendTransactionalEmail } = require("../utils/email");
const app = express();
app.use(express.json());
app.use("/team", require("../routes/companyTeam"));

let user;
beforeEach(() => {
  jest.clearAllMocks();
  user = { _id: "u1", name: "Tej", email: "tej@old.in", role: "panel_member", passwordHash: "h", active: true, rounds: [], save: jest.fn().mockResolvedValue() };
  CompanyUser.findOne = jest.fn().mockResolvedValue(user);
  CompanyUser.exists = jest.fn().mockResolvedValue(null);
  Company.exists = jest.fn().mockResolvedValue(null);
  Company.findById = jest.fn(() => ({ select: () => ({ lean: async () => ({ companyName: "Acme" }) }) }));
});
const put = (body) => request(app).put("/team/u1").send(body);

test("the email is changed, the password is kept, and both addresses are told", async () => {
  const res = await put({ name: "Tej", email: " Tej@New.in " });
  expect(res.status).toBe(200);
  expect(res.body.message).toMatch(/logs in with tej@new\.in and the same password/);
  expect(user).toMatchObject({ email: "tej@new.in", passwordHash: "h" });
  const mails = Object.fromEntries(sendTransactionalEmail.mock.calls.map(([m]) => [m.to, m.html]));
  expect(Object.keys(mails).sort()).toEqual(["tej@new.in", "tej@old.in"]);
  expect(mails["tej@old.in"]).toContain("te***@new.in");
  expect(mails["tej@old.in"]).not.toContain("tej@new.in");
});
test("saving other details with the same email sends nothing", async () => {
  await put({ email: "TEJ@old.in", designation: "Lead" });
  expect(user).toMatchObject({ email: "tej@old.in", designation: "Lead" });
  expect(sendTransactionalEmail).not.toHaveBeenCalled();
});
test("an invalid email or one that already has a login is refused", async () => {
  expect((await put({ email: "tej" })).status).toBe(400);
  Company.exists.mockResolvedValue({ _id: "x" });
  expect((await put({ email: "head@x.in" })).status).toBe(409);
  Company.exists.mockResolvedValue(null);
  user.save.mockRejectedValue(Object.assign(new Error("dup"), { code: 11000 }));
  expect((await put({ email: "race@x.in" })).status).toBe(409);
});
test("the Extra rounds choice is saved", async () => {
  await put({ rounds: ["technical", "custom", "bogus"] });
  expect(user.rounds).toEqual(["technical", "custom"]);
});
