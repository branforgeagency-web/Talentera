process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
delete process.env.ALLOW_DEMO_AUTH;

const request = require("supertest");
const express = require("express");

jest.mock("../models/Company");
jest.mock("../models/Candidate");
jest.mock("../models/Application");
jest.mock("../models/Notification");
jest.mock("../models/Job");
jest.mock("../models/AcademyActivityEvent");
jest.mock("../models/PlacementConfirmation");
jest.mock("../utils/academyEvents", () => ({ emitAcademyEvent: jest.fn().mockResolvedValue({}) }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const Company = require("../models/Company");
const companyRoutes = require("../routes/company");
const candidateRoutes = require("../routes/candidate");
const { signToken } = require("../middleware/auth");

const app = express();
app.use(express.json());
app.use("/api/candidate", candidateRoutes);
app.use("/api/company/profile-review", require("../routes/companyProfileDraft").companyRouter);
app.use("/api/company", companyRoutes);

const companyId = "60d0fe4f5311236168a109cb";
const candId = "60d0fe4f5311236168a109dd";
const coToken = signToken(companyId, "company");
const caToken = signToken(candId, "candidate");

describe("Company Profile -> Candidate 'Company Full Details' flow", () => {
  let stored;
  beforeEach(() => {
    stored = { _id: companyId, companyName: "Optum Pvt Ltd", kycStatus: "verified", stage2: {}, plan: "free", completedStages: [], markModified: jest.fn(), save: jest.fn().mockResolvedValue(true) };
    Company.findById = jest.fn().mockResolvedValue(stored);
  });

  test("the company cannot fill the profile form; its corrections before approval are saved with limits, bad website dropped", async () => {
    const direct = await request(app).put("/api/company/stage/2").set("Authorization", `Bearer ${coToken}`).send({ about: "x" });
    expect([direct.status, direct.body.code]).toEqual([403, "EMPLOYEE_ONLY"]);
    stored.profileDraft = { status: "sent", sentAt: new Date(), values: { 2: { about: "Draft" } } };
    const res = await request(app).put("/api/company/profile-review/2").set("Authorization", `Bearer ${coToken}`).send({
      vision: "v".repeat(400), mission: "Deliver accuracy.", about: "We do RCM.", website: "javascript:alert(1)",
      workmodel: ["Hybrid"], shifts: ["Day Shift"], yearest: "2011",
      branchlocs: [{ branch: "Chennai – Head Office", address: "Guindy, Chennai" }],
    });
    expect(res.status).toBe(200);
    expect((await request(app).post("/api/company/profile-review/approve").set("Authorization", `Bearer ${coToken}`).send({})).status).toBe(200);
    expect(stored.stage2.vision).toHaveLength(200);
    expect(stored.stage2.website).toBe("");
    expect(stored.stage2.branchlocs[0].branch).toMatch(/Chennai/);
    expect(stored.save).toHaveBeenCalled();
  });

  test("the same entries appear on the candidate side, labelled unverified", async () => {
    Object.assign(stored.stage2, { brandname: "Optum", vision: "Be trusted.", mission: "Deliver accuracy.", about: "We do RCM.", learning: "CPC support", workmodel: ["Hybrid"], shifts: ["Day Shift", "Night Shift"], policies: ["Health Insurance"], yearest: "2011", branchlocs: [{ branch: "Chennai – Head Office", address: "Guindy" }] });
    const chain = { select: () => chain, sort: () => chain, limit: () => chain, lean: async () => [stored] };
    Company.find = jest.fn().mockReturnValue(chain);
    const res = await request(app).get("/api/candidate/company-profiles").set("Authorization", `Bearer ${caToken}`);
    expect(res.status).toBe(200);
    const c = res.body.companies[0];
    expect(c.name).toBe("Optum"); expect(c.vision).toBe("Be trusted."); expect(c.learning).toBe("CPC support");
    expect(c.workMode).toBe("Hybrid"); expect(c.shifts).toBe("Day Shift · Night Shift");
    expect(c.headquarters).toBe("Chennai"); expect(c.verified).toBe(false);
    // only KYC-verified / Talentera-published companies are queried
    expect(JSON.stringify(Company.find.mock.calls[0][0])).toMatch(/kycStatus/);
  });

  test("a company with an empty profile is not listed to candidates", async () => {
    const chain = { select: () => chain, sort: () => chain, limit: () => chain, lean: async () => [{ _id: "x", companyName: "Empty", stage2: {} }] };
    Company.find = jest.fn().mockReturnValue(chain);
    const res = await request(app).get("/api/candidate/company-profiles").set("Authorization", `Bearer ${caToken}`);
    expect(res.body.companies).toEqual([]);
  });
});

describe("authentication hardening", () => {
  test("demo tokens are rejected unless demo auth is explicitly enabled", async () => {
    for (const t of ["demo_company_token_12345", "demo_company_anything"]) {
      const r = await request(app).put("/api/company/stage/2").set("Authorization", `Bearer ${t}`).send({ about: "x" });
      expect(r.status).toBe(401);
    }
    expect((await request(app).get("/api/candidate/company-profiles").set("Authorization", "Bearer demo_candidate_token_12345")).status).toBe(401);
  });
  test("no token and a tampered token are both rejected", async () => {
    expect((await request(app).get("/api/candidate/company-profiles")).status).toBe(401);
    expect((await request(app).get("/api/candidate/company-profiles").set("Authorization", `Bearer ${caToken}x`)).status).toBe(401);
  });
  test("a candidate token cannot be used on company routes (and vice versa)", async () => {
    expect((await request(app).put("/api/company/stage/2").set("Authorization", `Bearer ${caToken}`).send({ about: "x" })).status).toBe(401);
    expect((await request(app).get("/api/candidate/company-profiles").set("Authorization", `Bearer ${coToken}`)).status).toBe(401);
  });
});
