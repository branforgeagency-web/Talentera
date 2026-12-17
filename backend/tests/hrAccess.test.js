// The real company auth middleware: what an HR executive login may and may not open.
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

jest.mock("../models/CompanyUser");
jest.mock("../models/Company");
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const CompanyUser = require("../models/CompanyUser");
const { requireCompanyAuth } = require("../middleware/auth");

const app = express();
app.use(express.json());
app.all("/api/company/*", requireCompanyAuth, (req, res) => res.json({ ok: true }));

const ID = "64b000000000000000000a01";
const tokenFor = (role) => {
  CompanyUser.findById = jest.fn().mockReturnValue({ lean: async () => ({ _id: "u1", companyId: "c1", role, active: true }) });
  return jwt.sign({ id: "c1", role: "company", subId: "u1" }, process.env.JWT_SECRET, { algorithm: "HS256" });
};
const call = (method, path, role) => request(app)[method](path).set("Authorization", `Bearer ${tokenFor(role)}`);

describe("HR executive login: only the HR round and their offers", () => {
  const allowed = [
    ["get", "/api/company/auth/me"],
    ["get", "/api/company/hiring/overview"],
    ["get", "/api/company/hiring/hr/question-bank"],
    ["post", `/api/company/hiring/applications/${ID}/hr-schedule`],
    ["post", `/api/company/hiring/applications/${ID}/hr-submit`],
    ["put", `/api/company/hiring/applications/${ID}/offer/edit`],
    ["post", `/api/company/hiring/applications/${ID}/offer/submit`],
    ["post", `/api/company/hiring/applications/${ID}/offer/send`],
    ["get", `/api/company/hiring/applications/${ID}/offer-letter-preview`],
  ];
  test.each(allowed)("%s %s is open to HR", async (m, p) => {
    expect((await call(m, p, "hr_member")).status).toBe(200);
  });

  const blocked = [
    ["post", "/api/company/hiring/hr/confirm"],
    ["post", "/api/company/hiring/hr/allocate"],
    ["put", "/api/company/hiring/setup"],
    ["post", `/api/company/hiring/applications/${ID}/offer/review`],
    ["post", "/api/company/hiring/approval/bulk"],
    ["post", "/api/company/hiring/approval/select"],
    ["post", "/api/company/hiring/technical/allocate"],
    ["post", "/api/company/hiring/exams/library"],
    ["get", "/api/company/team"],
    ["get", "/api/company/jobs"],
    ["get", "/api/company/hiring/members"],
  ];
  test.each(blocked)("%s %s is closed to HR", async (m, p) => {
    expect((await call(m, p, "hr_member")).status).toBe(403);
  });

  test("a panel member still cannot open the HR screens", async () => {
    expect((await call("post", `/api/company/hiring/applications/${ID}/hr-submit`, "panel_member")).status).toBe(403);
  });

  test("a branch admin is not limited", async () => {
    expect((await call("post", "/api/company/hiring/hr/confirm", "branch_admin")).status).toBe(200);
  });
});
