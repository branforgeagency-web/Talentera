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
jest.mock("../models/Job");
jest.mock("../models/Notification");
jest.mock("../models/InterviewQuestion");
jest.mock("../models/StaffLead");
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const Staff = require("../models/Staff");
const AuditLog = require("../models/AuditLog");
const Candidate = require("../models/Candidate");
const Company = require("../models/Company");
const Academy = require("../models/Academy");
const College = require("../models/College");
const Application = require("../models/Application");
const Job = require("../models/Job");
const Notification = require("../models/Notification");
const StaffLead = require("../models/StaffLead");
const staffRoutes = require("../routes/staff");
const { signToken } = require("../middleware/auth");

const app = express();
app.use(express.json());
app.use("/api/staff", staffRoutes);

const staffId = "60d0fe4f5311236168a109ca";
const token = signToken(staffId, "staff");
const auth = (r) => r.set("Authorization", `Bearer ${token}`);

// A chainable query stub: .sort/.limit/.select/.populate/.lean all return the same awaitable.
const q = (value) => {
  const o = { sort: () => o, limit: () => o, select: () => o, populate: () => o, lean: () => Promise.resolve(value), then: (res, rej) => Promise.resolve(value).then(res, rej) };
  return o;
};

beforeEach(() => {
  jest.clearAllMocks();
  AuditLog.create = jest.fn().mockResolvedValue({});
  Notification.create = jest.fn().mockResolvedValue({});
  Staff.findById = jest.fn().mockReturnValue({ select: () => ({ lean: () => Promise.resolve({ _id: staffId, name: "Admin Auditor", role: "Lead", badge: "Gold" }) }) });
});

describe("GET /api/staff/dashboard", () => {
  test("returns 200 with live counts in reportsData (regression: used to 500 on a variable used before it was defined)", async () => {
    Candidate.find = jest.fn().mockReturnValue(q([]));
    Company.find = jest.fn().mockReturnValue(q([{ _id: "c1", companyName: "Acme", kycStatus: "verified" }, { _id: "c2", companyName: "Beta", kycStatus: "under_review" }]));
    Job.find = jest.fn().mockReturnValue(q([]));
    StaffLead.find = jest.fn().mockReturnValue(q([]));
    AuditLog.find = jest.fn().mockReturnValue(q([]));
    AuditLog.distinct = jest.fn().mockResolvedValue(["a", "b"]);
    Application.distinct = jest.fn().mockResolvedValue(["x"]);
    Staff.countDocuments = jest.fn().mockResolvedValue(5);
    Candidate.countDocuments = jest.fn().mockResolvedValue(63);
    Company.countDocuments = jest.fn().mockResolvedValue(10);
    Academy.countDocuments = jest.fn().mockResolvedValue(7);
    College.countDocuments = jest.fn().mockResolvedValue(6);

    const res = await auth(request(app).get("/api/staff/dashboard"));
    expect(res.status).toBe(200);
    expect(res.body.reportsData).toMatchObject({ totalCandidates: 63, totalCompanies: 10, totalAcademies: 7, totalColleges: 6, totalEmployees: 5, verifiedCompanies: 1, pendingCompanies: 1 });
    expect(res.body.stats).toMatchObject({ totalAcademies: 7, totalColleges: 6 });
    expect(res.body.pipeline).toHaveLength(7);
    expect(res.body.pipeline[6].count).toBe(63); // every countDocuments is stubbed to 63 here, so "Fully Verified" equals it
  });
});

describe("Mapping Engine", () => {
  test("lists matches with candidate, company, role and staff decision", async () => {
    Application.find = jest.fn().mockReturnValue(q([
      { _id: "a1", jobId: "J1", status: "applied", createdAt: "2026-12-01", candidateId: { _id: "k1", email: "k@x.in", stage1: { fullName: "Kala" } }, companyId: { _id: "c1", companyName: "Acme" } },
      { _id: "a2", jobId: "J2", status: "shortlisted", staffMatch: { decision: "approved", manual: true, byName: "Admin" }, candidateId: { _id: "k2", email: "m@x.in" }, companyId: { _id: "c2", companyName: "Beta" } },
    ]));
    Job.find = jest.fn().mockReturnValue(q([{ jobId: "J1", companyId: "c1", fields: { roletitle: "Medical Coder" } }]));
    Company.find = jest.fn().mockReturnValue(q([{ _id: "c2", jobId: "J2", stage9: { roletitle: "Auditor" } }]));
    const res = await auth(request(app).get("/api/staff/mapping/applications"));
    expect(res.status).toBe(200);
    expect(res.body.applications[0]).toMatchObject({ id: "a1", roleTitle: "Medical Coder", candidate: { name: "Kala" }, company: { name: "Acme" }, staffMatch: { decision: "" } });
    expect(res.body.applications[1]).toMatchObject({ roleTitle: "Auditor", candidate: { name: "m@x.in" }, staffMatch: { decision: "approved", manual: true } });
  });

  test("search filters the list", async () => {
    Application.find = jest.fn().mockReturnValue(q([
      { _id: "a1", jobId: "J1", status: "applied", candidateId: { _id: "k1", email: "k@x.in", stage1: { fullName: "Kala" } }, companyId: { _id: "c1", companyName: "Acme" } },
      { _id: "a2", jobId: "J2", status: "applied", candidateId: { _id: "k2", email: "m@x.in" }, companyId: { _id: "c2", companyName: "Beta" } },
    ]));
    Job.find = jest.fn().mockReturnValue(q([]));
    Company.find = jest.fn().mockReturnValue(q([]));
    const res = await auth(request(app).get("/api/staff/mapping/applications?q=beta"));
    expect(res.body.applications.map((a) => a.id)).toEqual(["a2"]);
  });

  const mkApp = (status = "applied") => ({ _id: "a1", candidateId: "k1", companyId: { _id: "c1", companyName: "Acme" }, jobId: "J1", status, save: jest.fn().mockResolvedValue() });
  const decide = (id, body) => auth(request(app).put(`/api/staff/mapping/applications/${id}/decision`).send(body));

  test("approve shortlists the candidate, records who decided, and notifies candidate and company", async () => {
    const doc = mkApp();
    Application.findById = jest.fn().mockReturnValue({ populate: () => Promise.resolve(doc) });
    Job.find = jest.fn().mockReturnValue(q([{ jobId: "J1", companyId: "c1", fields: { roletitle: "Coder" } }]));
    const res = await decide("a1", { decision: "approve", note: "Strong fit" });
    expect(res.status).toBe(200);
    expect(doc.status).toBe("shortlisted");
    expect(doc.staffMatch).toMatchObject({ decision: "approved", note: "Strong fit", byName: "Admin Auditor" });
    expect(doc.save).toHaveBeenCalled();
    const kinds = Notification.create.mock.calls.map((c) => c[0].recipientType).sort();
    expect(kinds).toEqual(["candidate", "company"]);
    expect(AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({ action: "mapping_approve" }));
  });

  test("hold moves it to on_hold; reject needs a reason and stores it", async () => {
    const held = mkApp();
    Application.findById = jest.fn().mockReturnValue({ populate: () => Promise.resolve(held) });
    Job.find = jest.fn().mockReturnValue(q([]));
    Company.find = jest.fn().mockReturnValue(q([]));
    expect((await decide("a1", { decision: "hold" })).status).toBe(200);
    expect(held.status).toBe("on_hold");

    expect((await decide("a1", { decision: "reject" })).status).toBe(400);
    const rej = mkApp();
    Application.findById = jest.fn().mockReturnValue({ populate: () => Promise.resolve(rej) });
    expect((await decide("a1", { decision: "reject", note: "Location mismatch" })).status).toBe(200);
    expect(rej.status).toBe("rejected");
    expect(rej.rejectionReason).toBe("Location mismatch");
  });

  test("rejects unknown decisions, missing applications and applications already in interview", async () => {
    expect((await decide("a1", { decision: "maybe" })).status).toBe(400);
    Application.findById = jest.fn().mockReturnValue({ populate: () => Promise.resolve(null) });
    expect((await decide("zz", { decision: "approve" })).status).toBe(404);
    Application.findById = jest.fn().mockReturnValue({ populate: () => Promise.resolve(mkApp("interviewing")) });
    const res = await decide("a1", { decision: "approve" });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/interviewing/);
  });

  describe("manual shortlist", () => {
    const post = (body) => auth(request(app).post("/api/staff/mapping/shortlist").send(body));
    test("needs email and job id", async () => {
      expect((await post({ candidateEmail: "", jobId: "J1" })).status).toBe(400);
    });
    test("404 for an unknown candidate or job", async () => {
      Candidate.findOne = jest.fn().mockReturnValue(q(null));
      expect((await post({ candidateEmail: "no@x.in", jobId: "J1" })).status).toBe(404);
      Candidate.findOne = jest.fn().mockReturnValue(q({ _id: "k1", email: "k@x.in" }));
      Job.find = jest.fn().mockReturnValue(q([]));
      Company.find = jest.fn().mockReturnValue(q([]));
      expect((await post({ candidateEmail: "k@x.in", jobId: "NOPE" })).status).toBe(404);
    });
    test("refuses a duplicate application", async () => {
      Candidate.findOne = jest.fn().mockReturnValue(q({ _id: "k1", email: "k@x.in" }));
      Job.find = jest.fn().mockReturnValue(q([{ jobId: "J1", companyId: "c1", fields: { roletitle: "Coder" } }]));
      Company.findById = jest.fn().mockReturnValue(q({ _id: "c1", companyName: "Acme" }));
      Application.findOne = jest.fn().mockReturnValue(q({ _id: "old", status: "applied" }));
      const res = await post({ candidateEmail: "k@x.in", jobId: "J1" });
      expect(res.status).toBe(409);
      expect(Application.create).not.toHaveBeenCalled();
    });
    test("creates a shortlisted application marked as a manual staff add and notifies both sides", async () => {
      Candidate.findOne = jest.fn().mockReturnValue(q({ _id: "k1", email: "k@x.in" }));
      Job.find = jest.fn().mockReturnValue(q([{ jobId: "J1", companyId: "c1", fields: { roletitle: "Coder" } }]));
      Company.findById = jest.fn().mockReturnValue(q({ _id: "c1", companyName: "Acme" }));
      Application.findOne = jest.fn().mockReturnValue(q(null));
      Application.create = jest.fn().mockResolvedValue({ _id: "new1", candidateId: "k1", companyId: "c1", jobId: "J1" });
      const res = await post({ candidateEmail: " K@X.in ", jobId: "J1", note: "Referred by client" });
      expect(res.status).toBe(200);
      expect(Candidate.findOne).toHaveBeenCalledWith({ email: "k@x.in" });
      expect(Application.create).toHaveBeenCalledWith(expect.objectContaining({ candidateId: "k1", companyId: "c1", jobId: "J1", status: "shortlisted", staffMatch: expect.objectContaining({ decision: "approved", manual: true, note: "Referred by client" }) }));
      expect(Notification.create).toHaveBeenCalledTimes(2);
    });
  });
});
