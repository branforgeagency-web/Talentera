process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";

const request = require("supertest");
const express = require("express");

jest.mock("../models/Staff");
jest.mock("../models/AuditLog");
jest.mock("../models/Candidate");
jest.mock("../models/Company");
jest.mock("../models/Academy");
jest.mock("../models/College");
jest.mock("../models/CollegeBulkUpload");
jest.mock("../models/AcademyBatch");
jest.mock("../models/Application");
jest.mock("../models/HiringSetup");
jest.mock("../models/Job");
jest.mock("../models/Notification");
jest.mock("../models/InterviewQuestion");
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const Staff = require("../models/Staff");
const AuditLog = require("../models/AuditLog");
const Candidate = require("../models/Candidate");
const Company = require("../models/Company");
const Application = require("../models/Application");
const HiringSetup = require("../models/HiringSetup");
const staffRoutes = require("../routes/staff");
const { signToken } = require("../middleware/auth");
const { buildDailyUpdates, finalRoundKey, dayKey } = require("../utils/dailyUpdates");

const DAY = "2026-12-17";
// 10:30 IST on the day = 05:00Z; 23:30 IST the day before = 18:00Z the day before
const onDay = "2026-12-17T05:00:00.000Z";
const dayBefore = "2026-12-16T18:00:00.000Z";
const companies = [{ _id: "c1", companyName: "Acme Health", talenteraPoc: { staffId: "s1", name: "Anitha" } }, { _id: "c2", companyName: "Beta RCM" }];
const names = new Map([["k1", "Kala S"], ["k2", "Mani R"], ["k3", "Lee P"]]);

describe("dayKey / finalRoundKey", () => {
  test("uses the Indian day, not UTC", () => {
    expect(dayKey("2026-12-16T20:00:00Z")).toBe("2026-12-17");
    expect(dayKey("2026-12-16T18:00:00Z")).toBe("2026-12-16");
    expect(dayKey("garbage")).toBe("");
  });
  test("the final round is the last interview round the company runs", () => {
    expect(finalRoundKey({})).toBe("hr");
    expect(finalRoundKey({ roundOrder: "hr_first" })).toBe("technical");
    expect(finalRoundKey({ workflow: { hr: false } })).toBe("technical");
    expect(finalRoundKey({ workflow: { hr: false, technical: false } })).toBe(null);
  });
});

describe("buildDailyUpdates", () => {
  const apps = [
    { candidateId: "k1", companyId: "c1", jobId: "J1", hiring: { hr: { scheduledAt: onDay, joinedAt: "x" }, technical: { scheduledAt: onDay } } },
    { candidateId: "k2", companyId: "c1", jobId: "J1", hiring: { hr: { interview: { scheduledAt: onDay }, completedAt: "y" } } },
    { candidateId: "k3", companyId: "c1", jobId: "J1", hiring: { hr: { scheduledAt: dayBefore }, offer: { sentAt: onDay, role: "Coder", ctc: 3.2 } } },
    { candidateId: "k3", companyId: "c2", jobId: "J2", hiring: { offer: { sentAt: dayBefore } } },
  ];
  const out = buildDailyUpdates({ date: DAY, companies, applications: apps, setups: [], names });
  const acme = out.rows.find((r) => r.companyId === "c1");
  test("counts final-round discussions on the day and ignores the technical round when HR is last", () => {
    expect(acme.finalDiscussions).toMatchObject({ scheduled: 2, joined: 2, completed: 1 });
    expect(acme.finalDiscussions.candidates.map((c) => c.name)).toEqual(["Kala S", "Mani R"]);
    expect(acme.finalRounds).toEqual(["HR round"]);
  });
  test("counts offers sent that Indian day only", () => {
    expect(acme.offers.sent).toBe(1);
    expect(acme.offers.candidates[0]).toMatchObject({ name: "Lee P", role: "Coder" });
    expect(out.rows.find((r) => r.companyId === "c2").offers.sent).toBe(0);
  });
  test("keeps the point of contact and totals across companies", () => {
    expect(acme.poc).toEqual({ staffId: "s1", name: "Anitha" });
    expect(out.rows.find((r) => r.companyId === "c2").poc).toBeNull();
    expect(out.totals).toEqual({ companies: 2, finalDiscussions: 2, joined: 2, offers: 1 });
    expect(out.rows[0].companyId).toBe("c1"); // busiest company first
  });
  test("a company with technical last counts the technical round instead", () => {
    const o = buildDailyUpdates({ date: DAY, companies: [companies[0]], applications: [apps[0]], setups: [{ companyId: "c1", roundOrder: "hr_first" }], names });
    expect(o.rows[0].finalDiscussions.scheduled).toBe(1);
    expect(o.rows[0].finalRounds).toEqual(["Technical round"]);
  });
  test("handles nothing at all", () => {
    expect(buildDailyUpdates({ date: DAY }).totals).toEqual({ companies: 0, finalDiscussions: 0, joined: 0, offers: 0 });
  });
});

describe("daily updates routes", () => {
  const app = express();
  app.use(express.json());
  app.use("/api/staff", staffRoutes);
  const staffId = "60d0fe4f5311236168a109ca";
  const token = signToken(staffId, "staff");
  const auth = (r) => r.set("Authorization", `Bearer ${token}`);
  const q = (v) => { const o = { sort: () => o, limit: () => o, select: () => o, lean: () => Promise.resolve(v), then: (a, b) => Promise.resolve(v).then(a, b) }; return o; };

  beforeEach(() => {
    jest.clearAllMocks();
    AuditLog.create = jest.fn().mockResolvedValue({});
    Staff.findById = jest.fn().mockReturnValue({ select: () => ({ lean: () => Promise.resolve({ _id: staffId, name: "Anitha", role: "Exec", badge: "x" }) }) });
  });

  test("my companies only: filters by the logged-in employee and returns the staff list", async () => {
    Company.find = jest.fn().mockReturnValue(q([{ _id: "c1", companyName: "Acme Health", talenteraPoc: { staffId, name: "Anitha" } }]));
    Staff.find = jest.fn().mockReturnValue(q([{ _id: "s1", name: "Anitha", role: "Exec" }]));
    Application.find = jest.fn().mockReturnValue(q([{ candidateId: "k1", companyId: "c1", jobId: "J1", hiring: { hr: { scheduledAt: onDay }, offer: { sentAt: onDay } } }]));
    HiringSetup.find = jest.fn().mockReturnValue(q([]));
    Candidate.find = jest.fn().mockReturnValue(q([{ _id: "k1", email: "k@x.in", stage1: { fullName: "Kala S" } }]));
    const res = await auth(request(app).get(`/api/staff/daily-updates?date=${DAY}`));
    expect(res.status).toBe(200);
    expect(Company.find).toHaveBeenCalledWith({ "talenteraPoc.staffId": staffId });
    expect(res.body.totals).toMatchObject({ finalDiscussions: 1, offers: 1 });
    expect(res.body.rows[0].finalDiscussions.candidates[0].name).toBe("Kala S");
    expect(res.body.staff[0]).toMatchObject({ id: "s1", name: "Anitha" });
  });
  test("scope=all does not filter by employee; a bad date falls back to today", async () => {
    Company.find = jest.fn().mockReturnValue(q([]));
    Staff.find = jest.fn().mockReturnValue(q([]));
    const res = await auth(request(app).get("/api/staff/daily-updates?scope=all&date=nope"));
    expect(res.status).toBe(200);
    expect(Company.find).toHaveBeenCalledWith({});
    expect(res.body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(res.body.rows).toEqual([]);
  });
  test("requires staff login", async () => {
    expect((await request(app).get("/api/staff/daily-updates")).status).toBe(401);
  });

  describe("PUT /companies/:id/poc", () => {
    const cid = "60d0fe4f5311236168a109cb";
    const sid = "60d0fe4f5311236168a109cc";
    const put = (body, id = cid) => auth(request(app).put(`/api/staff/companies/${id}/poc`).send(body));
    test("assigns an active employee and audits it", async () => {
      Company.findById = jest.fn().mockReturnValue(q({ _id: cid, companyName: "Acme" }));
      Company.updateOne = jest.fn().mockResolvedValue({});
      Staff.findById = jest.fn()
        .mockReturnValueOnce({ select: () => ({ lean: () => Promise.resolve({ _id: staffId, name: "Anitha" }) }) })
        .mockReturnValueOnce(q({ _id: sid, name: "Ravi", active: true }));
      const res = await put({ staffId: sid });
      expect(res.status).toBe(200);
      expect(res.body.poc).toEqual({ staffId: sid, name: "Ravi" });
      expect(Company.updateOne).toHaveBeenCalledWith({ _id: cid }, { $set: { talenteraPoc: expect.objectContaining({ staffId: sid, name: "Ravi" }) } });
      expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: "assign_company_poc" }));
    });
    test("an empty staffId clears the assignment", async () => {
      Company.findById = jest.fn().mockReturnValue(q({ _id: cid, companyName: "Acme" }));
      Company.updateOne = jest.fn().mockResolvedValue({});
      const res = await put({ staffId: "" });
      expect(res.status).toBe(200);
      expect(Company.updateOne).toHaveBeenCalledWith({ _id: cid }, { $set: { talenteraPoc: expect.objectContaining({ staffId: "", name: "" }) } });
    });
    test("rejects bad ids, missing companies and inactive employees", async () => {
      expect((await put({ staffId: sid }, "bad")).status).toBe(400);
      Company.findById = jest.fn().mockReturnValue(q(null));
      expect((await put({ staffId: sid })).status).toBe(404);
      Company.findById = jest.fn().mockReturnValue(q({ _id: cid, companyName: "Acme" }));
      expect((await put({ staffId: "nope" })).status).toBe(400);
      Staff.findById = jest.fn()
        .mockReturnValueOnce({ select: () => ({ lean: () => Promise.resolve({ _id: staffId, name: "Anitha" }) }) })
        .mockReturnValueOnce(q({ _id: sid, name: "Ravi", active: false }));
      expect((await put({ staffId: sid })).status).toBe(404);
    });
  });
});
