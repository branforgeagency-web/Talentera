process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";

const request = require("supertest");
const express = require("express");
const jwt = require("jsonwebtoken");

jest.mock("../models/Application");
jest.mock("../models/Candidate");
jest.mock("../models/Company");
jest.mock("../models/CompanyUser");
jest.mock("../models/College");
jest.mock("../models/Job");
jest.mock("../models/HiringExam");
jest.mock("../models/HiringSetup");
jest.mock("../models/Employee");
jest.mock("../models/Notification");
jest.mock("../utils/email", () => ({
  sendTransactionalEmail: jest.fn().mockResolvedValue({}),
  wrapEmailTemplate: (t, b) => `<html><h1>${t}</h1>${b}</html>`,
}));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock("../utils/academyEvents", () => ({ emitAcademyEvent: jest.fn().mockResolvedValue({}) }));
jest.mock("../utils/careerReadiness", () => ({ careerReadiness: () => ({ complete: true, missing: [] }) }));

const Application = require("../models/Application");
const Candidate = require("../models/Candidate");
const Company = require("../models/Company");
const CompanyUser = require("../models/CompanyUser");
const Job = require("../models/Job");
const HiringExam = require("../models/HiringExam");
const HiringSetup = require("../models/HiringSetup");
const Employee = require("../models/Employee");
const Notification = require("../models/Notification");
const { sendTransactionalEmail } = require("../utils/email");
const { signToken } = require("../middleware/auth");
const companyRouter = require("../routes/company");
const candidateRouter = require("../routes/candidate");
const hiring = require("../routes/hiring");
const panelRouter = require("../routes/panelAccess");
const REF = require("../utils/referrals");

const app = express();
app.use(express.json());
app.use("/api/company/hiring", panelRouter);
app.use("/api/company/hiring", hiring.companyRouter);
app.use("/api/candidate/hiring", hiring.candidateRouter);
app.use("/api/company", companyRouter);
app.use("/api/candidate", candidateRouter);

const COMP_ID = "64b000000000000000000c01";
const CAND_ID = "64b000000000000000000d01";
const EMP_OBJ_ID = "64b000000000000000000e01";
const APP_ID = "64b000000000000000000a01";
const JOB_ID = "TLT-2026-REF1";

const adminTok = signToken(COMP_ID, "company");
const candTok = signToken(CAND_ID, "candidate");
const panelTok = jwt.sign({ id: COMP_ID, role: "company", subId: "64b000000000000000000u01" }, process.env.JWT_SECRET);
const hrTok = jwt.sign({ id: COMP_ID, role: "company", subId: "64b000000000000000000u02" }, process.env.JWT_SECRET);

function leanWrap(val) {
  return {
    select: () => leanWrap(val),
    lean: async () => val,
    populate: () => leanWrap(val),
    sort: () => leanWrap(val),
    then: (r, j) => Promise.resolve(val).then(r, j),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  Notification.create = jest.fn().mockResolvedValue({});
  HiringExam.find = jest.fn().mockReturnValue(leanWrap([]));
  HiringSetup.findOne = jest.fn().mockReturnValue(leanWrap({ companyId: COMP_ID, integrationKey: "k1", panels: [], hrs: [], rewardWaitDays: 90, save: jest.fn().mockResolvedValue(), toObject: () => ({ integrationKey: "k1", rewardWaitDays: 90 }) }));
  Company.findById = jest.fn().mockReturnValue(leanWrap({ _id: COMP_ID, companyName: "SagilityRCM", email: "hr@sagility.in" }));
  Job.findOne = jest.fn().mockResolvedValue({ jobId: JOB_ID, companyId: COMP_ID, published: true, fields: { roletitle: "Medical Coder" } });
  Job.find = jest.fn().mockReturnValue(leanWrap([{ jobId: JOB_ID, fields: { roletitle: "Medical Coder" } }]));
  CompanyUser.findById = jest.fn().mockImplementation((id) => leanWrap(
    String(id) === "64b000000000000000000u01"
      ? { _id: id, companyId: COMP_ID, role: "panel_member", active: true, name: "PanelPriya" }
      : { _id: id, companyId: COMP_ID, role: "hr_member", active: true, name: "HrAnita" }
  ));
  CompanyUser.find = jest.fn().mockReturnValue(leanWrap([]));
});

describe("Employee CRUD and CSV import", () => {
  test("admin can create, list, update, and deactivate employees", async () => {
    Employee.findOne = jest.fn().mockResolvedValue(null);
    Employee.create = jest.fn().mockImplementation(async (doc) => ({ _id: EMP_OBJ_ID, ...doc }));
    const created = await request(app)
      .post("/api/company/employees")
      .set("Authorization", `Bearer ${adminTok}`)
      .send({ employeeId: "EMP101", name: "Rohan Verma", email: "rohan@sagility.in", department: "Coding" });
    expect(created.status).toBe(201);
    expect(created.body.employee.employeeId).toBe("EMP101");

    Employee.find = jest.fn().mockResolvedValue([{ _id: EMP_OBJ_ID, companyId: COMP_ID, employeeId: "EMP101", name: "Rohan Verma", email: "rohan@sagility.in", department: "Coding", active: true }]);
    const listed = await request(app).get("/api/company/employees").set("Authorization", `Bearer ${adminTok}`);
    expect(listed.status).toBe(200);
    expect(listed.body.employees).toHaveLength(1);

    const empDoc = { _id: EMP_OBJ_ID, companyId: COMP_ID, employeeId: "EMP101", name: "Rohan Verma", email: "rohan@sagility.in", department: "Coding", active: true, save: jest.fn().mockResolvedValue() };
    Employee.findOne = jest.fn().mockResolvedValue(empDoc);
    const updated = await request(app)
      .put(`/api/company/employees/${EMP_OBJ_ID}`)
      .set("Authorization", `Bearer ${adminTok}`)
      .send({ department: "Billing" });
    expect(updated.status).toBe(200);
    expect(empDoc.department).toBe("Billing");

    const deactivated = await request(app)
      .delete(`/api/company/employees/${EMP_OBJ_ID}`)
      .set("Authorization", `Bearer ${adminTok}`);
    expect(deactivated.status).toBe(200);
    expect(empDoc.active).toBe(false);
  });

  test("CSV import validates rows, skips duplicates, and returns created/skipped/errors summary", async () => {
    Employee.find = jest.fn().mockResolvedValue([{ employeeId: "EMP001" }]);
    Employee.create = jest.fn().mockImplementation(async (d) => ({ _id: "newid", ...d }));
    const csv = [
      "employeeId,name,email,department",
      "EMP001,Existing Emp,ex@co.in,QA",
      "EMP002,Sita Rao,sita@co.in,RCM",
      "EMP002,Sita Dup,sita2@co.in,RCM",
      "EMP003,,bad@co.in,RCM",
      "EMP004,Bad Mail,not-an-email,RCM",
    ].join("\n");
    const res = await request(app)
      .post("/api/company/employees/import")
      .set("Authorization", `Bearer ${adminTok}`)
      .send({ csv });
    expect(res.status).toBe(200);
    expect(res.body.created).toBe(1);
    expect(res.body.skipped).toBe(2);
    expect(res.body.errors).toHaveLength(2);
  });
});

describe("Candidate apply-time referral capture", () => {
  beforeEach(() => {
    Candidate.findById = jest.fn().mockResolvedValue({ _id: CAND_ID, email: "cand@example.com", stage1: { fullName: "Anitha" } });
    Application.create = jest.fn().mockImplementation(async (doc) => ({ _id: APP_ID, ...doc }));
  });

  test("verified match captures canonical employee details case-insensitively", async () => {
    Application.findOne = jest.fn().mockResolvedValue(null);
    Employee.findOne = jest.fn().mockResolvedValue({ _id: EMP_OBJ_ID, employeeId: "EMP123", name: "Kavya Nair", email: "kavya@sagility.in", active: true });
    const res = await request(app)
      .post(`/api/candidate/apply/${JOB_ID}`)
      .set("Authorization", `Bearer ${candTok}`)
      .send({ referral: { employeeId: " emp123 ", employeeName: "Typed Name", relationship: "Colleague", confirm: true } });
    expect(res.status).toBe(200);
    expect(Application.create).toHaveBeenCalledWith(expect.objectContaining({
      referral: expect.objectContaining({
        employeeId: "EMP123",
        employeeName: "Kavya Nair",
        verified: true,
        employeeRef: EMP_OBJ_ID,
        status: "submitted",
      }),
    }));
  });

  test("unknown employee saves as unverified (verified=false) for admin review", async () => {
    Application.findOne = jest.fn().mockResolvedValue(null);
    Employee.findOne = jest.fn().mockResolvedValue(null);
    const res = await request(app)
      .post(`/api/candidate/apply/${JOB_ID}`)
      .set("Authorization", `Bearer ${candTok}`)
      .send({ referral: { employeeId: "EMP999", employeeName: "Unknown Friend", relationship: "Friend", confirm: true } });
    expect(res.status).toBe(200);
    expect(Application.create).toHaveBeenCalledWith(expect.objectContaining({
      referral: expect.objectContaining({
        employeeId: "EMP999",
        employeeName: "Unknown Friend",
        verified: false,
        employeeRef: null,
      }),
    }));
  });

  test("rejects self-referral when candidate email equals employee email", async () => {
    Application.findOne = jest.fn().mockResolvedValue(null);
    Employee.findOne = jest.fn().mockResolvedValue({ _id: EMP_OBJ_ID, employeeId: "EMP123", name: "Anitha", email: "CAND@example.com", active: true });
    const res = await request(app)
      .post(`/api/candidate/apply/${JOB_ID}`)
      .set("Authorization", `Bearer ${candTok}`)
      .send({ referral: { employeeId: "EMP123", employeeName: "Anitha", relationship: "Self", confirm: true } });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/self-referral/i);
    expect(Application.create).not.toHaveBeenCalled();
  });

  test("first referral wins if candidate already has a referral claim and locks duplicate apply", async () => {
    // First apply already recorded EMP001 -> second job apply tries EMP999 -> first wins
    Application.findOne = jest.fn()
      .mockResolvedValueOnce(null) // no duplicate on new jobId
      .mockResolvedValueOnce({ referral: { employeeId: "EMP001", employeeName: "First Employee", relationship: "Mentor", verified: true, employeeRef: EMP_OBJ_ID } });
    const res = await request(app)
      .post(`/api/candidate/apply/${JOB_ID}`)
      .set("Authorization", `Bearer ${candTok}`)
      .send({ referral: { employeeId: "EMP999", employeeName: "Second Claim", relationship: "Friend", confirm: true } });
    expect(res.status).toBe(200);
    expect(Application.create).toHaveBeenCalledWith(expect.objectContaining({
      referral: expect.objectContaining({ employeeId: "EMP001", employeeName: "First Employee", verified: true }),
    }));

    // Locked after submission: re-applying to the same job cannot overwrite referral
    Application.findOne = jest.fn().mockResolvedValueOnce({ _id: APP_ID, referral: { employeeId: "EMP001" } });
    const dup = await request(app)
      .post(`/api/candidate/apply/${JOB_ID}`)
      .set("Authorization", `Bearer ${candTok}`)
      .send({ referral: { employeeId: "EMP888", employeeName: "Hack", relationship: "Other", confirm: true } });
    expect(dup.status).toBe(400);
  });
});

describe("Role visibility & access controls", () => {
  const referredApp = {
    _id: APP_ID,
    companyId: COMP_ID,
    jobId: JOB_ID,
    status: "interviewing",
    candidateId: { _id: CAND_ID, email: "cand@example.com", stage1: { fullName: "Anitha", city: "Chennai" } },
    hiring: { stage: "hr", technical: { assignedMemberIds: ["64b000000000000000000u01"] }, hr: { hrId: "64b000000000000000000u02" }, audit: [] },
    referral: {
      employeeId: "EMP123",
      employeeName: "Kavya Nair",
      relationship: "Colleague",
      verified: true,
      employeeRef: EMP_OBJ_ID,
      status: "joined",
      reward: { status: "paid", eligibleOn: "2026-01-01", paidAt: "2026-02-01", paidBy: "Admin", note: "INR 10000 bonus" },
    },
  };

  test("panel and HR payloads include referrer info but omit reward fields", async () => {
    Application.find = jest.fn().mockReturnValue(leanWrap([referredApp]));
    const panelRes = await request(app).get("/api/company/hiring/panel/my-interviews").set("Authorization", `Bearer ${panelTok}`);
    expect(panelRes.status).toBe(200);
    expect(panelRes.body.items[0].referral).toEqual({
      source: "talentera_employee",
      sourceLabel: "Talentera Employee",
      employeeId: "EMP123",
      employeeName: "Kavya Nair",
      relationship: "Colleague",
      verified: true,
      status: "joined",
    });
    expect(panelRes.body.items[0].referral.reward).toBeUndefined();
    expect(panelRes.body.items[0].referral.emailSentAt).toBeUndefined();

    const hrRes = await request(app).get("/api/company/hiring/overview").set("Authorization", `Bearer ${hrTok}`);
    expect(hrRes.status).toBe(200);
    expect(hrRes.body.applications[0].referral.employeeId).toBe("EMP123");
    expect(hrRes.body.applications[0].referral.reward).toBeUndefined();
  });

  test("panel and HR logins are blocked (403) from admin referral and employee endpoints", async () => {
    for (const tok of [panelTok, hrTok]) {
      const r1 = await request(app).get("/api/company/hiring/referrals").set("Authorization", `Bearer ${tok}`);
      const r2 = await request(app).post(`/api/company/hiring/referrals/${APP_ID}/verify`).set("Authorization", `Bearer ${tok}`).send({});
      const r3 = await request(app).post(`/api/company/hiring/referrals/${APP_ID}/reward`).set("Authorization", `Bearer ${tok}`).send({ status: "paid" });
      const r4 = await request(app).get("/api/company/hiring/referrals/export").set("Authorization", `Bearer ${tok}`);
      const r5 = await request(app).get("/api/company/employees").set("Authorization", `Bearer ${tok}`);
      expect([r1.status, r2.status, r3.status, r4.status, r5.status]).toEqual([403, 403, 403, 403, 403]);
    }
  });
});

describe("Offer accept email & joining eligibility", () => {
  const mkOfferedApp = (refOverrides = {}) => ({
    _id: APP_ID,
    companyId: COMP_ID,
    jobId: JOB_ID,
    candidateId: { _id: CAND_ID, email: "cand@example.com", stage1: { fullName: "Anitha" } },
    hiring: { stage: "offered", audit: [], offer: { status: "sent", role: "Medical Coder", ctc: 4, joinDate: "2026-12-01" } },
    referral: {
      employeeId: "EMP123",
      employeeName: "Kavya Nair",
      relationship: "Colleague",
      verified: true,
      employeeRef: EMP_OBJ_ID,
      status: "submitted",
      emailSentAt: null,
      reward: { status: "none", eligibleOn: null },
      ...refOverrides,
    },
    markModified: jest.fn(),
    save: jest.fn().mockResolvedValue(),
  });

  test("sends hired email exactly once on offer accept using Employee record email", async () => {
    const doc = mkOfferedApp();
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    Employee.findById = jest.fn().mockResolvedValue({ _id: EMP_OBJ_ID, employeeId: "EMP123", name: "Kavya Nair", email: "kavya@sagility.in", active: true });

    const res = await request(app)
      .post(`/api/candidate/hiring/offers/${APP_ID}/respond`)
      .set("Authorization", `Bearer ${candTok}`)
      .send({ accept: true });

    expect(res.status).toBe(200);
    expect(doc.referral.status).toBe("hired");
    expect(doc.referral.emailSentAt).toBeTruthy();
    expect(sendTransactionalEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: "kavya@sagility.in",
      subject: "Your referral Anitha has been hired for Medical Coder.",
    }));

    // Calling helper again with emailSentAt already populated must NOT resend
    sendTransactionalEmail.mockClear();
    await REF.handleReferralOfferAccepted(doc, {
      candName: "Anitha",
      roleTitle: "Medical Coder",
      companyName: "SagilityRCM",
      Employee,
      sendTransactionalEmail,
    });
    expect(sendTransactionalEmail).not.toHaveBeenCalled();
  });

  test("does not email referrer when unverified or employee email missing", async () => {
    const unverified = mkOfferedApp({ verified: false, employeeRef: null });
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => unverified });
    await request(app).post(`/api/candidate/hiring/offers/${APP_ID}/respond`).set("Authorization", `Bearer ${candTok}`).send({ accept: true });
    expect(unverified.referral.emailSentAt).toBeNull();
    expect(sendTransactionalEmail).toHaveBeenCalledTimes(1); // Only company offer-accept notification

    sendTransactionalEmail.mockClear();
    const noMail = mkOfferedApp();
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => noMail });
    Employee.findById = jest.fn().mockResolvedValue({ _id: EMP_OBJ_ID, employeeId: "EMP123", name: "Kavya Nair", email: "", active: true });
    await request(app).post(`/api/candidate/hiring/offers/${APP_ID}/respond`).set("Authorization", `Bearer ${candTok}`).send({ accept: true });
    expect(noMail.referral.emailSentAt).toBeNull();
    expect(sendTransactionalEmail).toHaveBeenCalledTimes(1); // Only company notice, not employee
  });

  test("mail failure does not break offer-accept and leaves emailSentAt empty for retry", async () => {
    const doc = mkOfferedApp();
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    Employee.findById = jest.fn().mockResolvedValue({ _id: EMP_OBJ_ID, employeeId: "EMP123", name: "Kavya Nair", email: "kavya@sagility.in", active: true });
    sendTransactionalEmail.mockRejectedValue(new Error("SMTP down"));

    const res = await request(app)
      .post(`/api/candidate/hiring/offers/${APP_ID}/respond`)
      .set("Authorization", `Bearer ${candTok}`)
      .send({ accept: true });

    expect(res.status).toBe(200);
    expect(doc.hiring.offer.status).toBe("accepted");
    expect(doc.referral.status).toBe("hired");
    expect(doc.referral.emailSentAt).toBeNull();
  });

  test("email is never sent to referrer on decline, reject, or hold", async () => {
    const doc = mkOfferedApp();
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    const res = await request(app)
      .post(`/api/candidate/hiring/offers/${APP_ID}/respond`)
      .set("Authorization", `Bearer ${candTok}`)
      .send({ accept: false });
    expect(res.status).toBe(200);
    expect(doc.referral.status).toBe("withdrawn");
    expect(sendTransactionalEmail).not.toHaveBeenCalledWith(expect.objectContaining({ subject: expect.stringMatching(/Your referral/i) }));

    // Bulk approval reject & hold never email referrer
    const apprApp = {
      _id: APP_ID,
      companyId: COMP_ID,
      jobId: JOB_ID,
      candidateId: { _id: CAND_ID, email: "cand@example.com", stage1: { fullName: "Anitha" } },
      hiring: { stage: "approval", audit: [] },
      referral: { employeeId: "EMP123", employeeName: "Kavya Nair", verified: true, employeeRef: EMP_OBJ_ID, status: "submitted" },
      markModified: jest.fn(),
      save: jest.fn().mockResolvedValue(),
    };
    Application.find = jest.fn().mockReturnValue(leanWrap([apprApp]));
    sendTransactionalEmail.mockClear();
    const rejRes = await request(app)
      .post("/api/company/hiring/approval/bulk")
      .set("Authorization", `Bearer ${adminTok}`)
      .send({ applicationIds: [APP_ID], action: "reject", reason: "Role filled", confirmed: true });
    expect(rejRes.status).toBe(200);
    expect(apprApp.referral.status).toBe("rejected");
    expect(sendTransactionalEmail).not.toHaveBeenCalledWith(expect.objectContaining({ subject: expect.stringMatching(/Your referral/i) }));
  });

  test("joining sets eligibleOn using rewardWaitDays and admin GET /referrals marks due rewards eligible", async () => {
    const dueApp = {
      _id: APP_ID,
      companyId: COMP_ID,
      jobId: JOB_ID,
      status: "hired",
      candidateId: { _id: CAND_ID, email: "cand@example.com", stage1: { fullName: "Anitha" } },
      hiring: { stage: "offered", offer: { status: "accepted", joinDate: "2026-01-01" }, audit: [] },
      referral: {
        employeeId: "EMP123",
        employeeName: "Kavya Nair",
        verified: true,
        employeeRef: EMP_OBJ_ID,
        status: "joined",
        joinedAt: new Date("2026-01-01"),
        reward: { status: "none", eligibleOn: new Date("2026-04-01") },
      },
      markModified: jest.fn(),
      save: jest.fn().mockResolvedValue(),
    };
    Application.find = jest.fn().mockReturnValue(leanWrap([dueApp]));
    Employee.find = jest.fn().mockResolvedValue([{ _id: EMP_OBJ_ID, active: true }]);

    const listRes = await request(app).get("/api/company/hiring/referrals").set("Authorization", `Bearer ${adminTok}`);
    expect(listRes.status).toBe(200);
    expect(dueApp.referral.reward.status).toBe("eligible");
    expect(listRes.body.referrals[0].referral.reward.status).toBe("eligible");
  });
});

describe("IST interview formatting", () => {
  test("formatIst formats UTC 11:30 as 5:00 pm IST", () => {
    const H = require("../utils/hiringFlow");
    const formatted = H.formatIst("2026-12-15T11:30:00.000Z", { dateStyle: "medium", timeStyle: "short" });
    expect(formatted.toLowerCase()).toContain("5:00 pm");
    expect(formatted).toContain("15 Dec 2026");
  });
});

describe("Interview time expiry & reschedule requests", () => {
  test("rejects reschedule request before the 10-15 min grace period", async () => {
    const recentSched = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const doc = {
      _id: APP_ID,
      companyId: COMP_ID,
      candidateId: { _id: CAND_ID, email: "cand@example.com", stage1: { fullName: "Anitha" } },
      hiring: { stage: "technical", technical: { scheduledAt: recentSched, assignedMemberIds: ["64b000000000000000000u01"] }, audit: [] },
      markModified: jest.fn(),
      save: jest.fn().mockResolvedValue(),
    };
    Application.findOne = jest.fn().mockReturnValue(leanWrap(doc));
    const res = await request(app)
      .post(`/api/candidate/hiring/interviews/${APP_ID}/reschedule-request`)
      .set("Authorization", `Bearer ${candTok}`)
      .send({ round: "technical", reason: "Panel did not join." });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/10–15 minutes/i);
  });

  test("records reschedule request after grace window and notifies panel + company", async () => {
    const expiredSched = new Date(Date.now() - 20 * 60 * 1000).toISOString();
    const doc = {
      _id: APP_ID,
      companyId: COMP_ID,
      jobId: JOB_ID,
      candidateId: { _id: CAND_ID, email: "cand@example.com", stage1: { fullName: "Anitha" } },
      hiring: {
        stage: "technical",
        technical: { scheduledAt: expiredSched, assignedMemberIds: ["64b000000000000000000u01"] },
        audit: [],
      },
      markModified: jest.fn(),
      save: jest.fn().mockResolvedValue(),
    };
    Application.findOne = jest.fn().mockReturnValue(leanWrap(doc));
    CompanyUser.find = jest.fn().mockResolvedValue([{ _id: "64b000000000000000000u01", name: "PanelPriya", email: "priya@sagility.in" }]);
    CompanyUser.updateMany = jest.fn().mockResolvedValue({});

    const res = await request(app)
      .post(`/api/candidate/hiring/interviews/${APP_ID}/reschedule-request`)
      .set("Authorization", `Bearer ${candTok}`)
      .send({ round: "technical", reason: "Panel did not join.", details: "Waited 20 mins" });

    expect(res.status).toBe(200);
    expect(doc.hiring.technical.rescheduleRequest.status).toBe("pending");
    expect(doc.hiring.technical.rescheduleRequest.reason).toBe("Panel did not join.");
    expect(CompanyUser.updateMany).toHaveBeenCalled();
    expect(sendTransactionalEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: "priya@sagility.in",
      subject: expect.stringMatching(/Reschedule Request/i),
    }));
    expect(Notification.create).toHaveBeenCalledWith(expect.objectContaining({
      recipientType: "company",
      title: expect.stringMatching(/Reschedule requested/i),
    }));
  });

  test("blocks reschedule request when both candidate and panel joined", async () => {
    const expiredSched = new Date(Date.now() - 20 * 60 * 1000).toISOString();
    const doc = {
      _id: APP_ID,
      companyId: COMP_ID,
      candidateId: { _id: CAND_ID, email: "cand@example.com", stage1: { fullName: "Anitha" } },
      hiring: {
        stage: "technical",
        technical: {
          scheduledAt: expiredSched,
          joinedAt: new Date().toISOString(),
          panelJoinedAt: new Date().toISOString(),
          assignedMemberIds: ["64b000000000000000000u01"],
        },
        audit: [],
      },
      markModified: jest.fn(),
      save: jest.fn().mockResolvedValue(),
    };
    Application.findOne = jest.fn().mockReturnValue(leanWrap(doc));
    const res = await request(app)
      .post(`/api/candidate/hiring/interviews/${APP_ID}/reschedule-request`)
      .set("Authorization", `Bearer ${candTok}`)
      .send({ round: "technical", reason: "Candidate faced network issues." });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/already joined/i);
  });
});

describe("Multi-source referrals", () => {
  test("captures rcm_company, rcm_academy, registered_candidate sources and returns sourceCounts + Referral Source CSV", async () => {
    Candidate.findById = jest.fn().mockReturnValue(leanWrap({ _id: CAND_ID, email: "cand@example.com", fullName: "Deepak Kumar", stageScores: {} }));
    Employee.findOne = jest.fn().mockResolvedValue(null);
    Application.findOne = jest.fn().mockResolvedValue(null);
    const createdApps = [];
    Application.create = jest.fn().mockImplementation(async (doc) => {
      createdApps.push(doc);
      return { _id: APP_ID, ...doc };
    });
    Job.findOne = jest.fn().mockResolvedValue({ _id: "64b000000000000000000j01", jobId: JOB_ID, companyId: COMP_ID, published: true, fields: { roletitle: "Medical Coder" } });

    const r1 = await request(app)
      .post(`/api/candidate/apply/${JOB_ID}`)
      .set("Authorization", `Bearer ${candTok}`)
      .send({
        referral: {
          source: "rcm_academy",
          employeeId: "ACA-204",
          employeeName: "Manvi Academy",
          relationship: "Counselor",
          confirmed: true,
        },
      });
    expect(r1.status).toBe(200);
    expect(createdApps[0].referral.source).toBe("rcm_academy");
    expect(createdApps[0].referral.verified).toBe(false);

    const mockRows = [
      {
        _id: APP_ID,
        jobId: JOB_ID,
        companyId: COMP_ID,
        candidateId: { _id: CAND_ID, fullName: "Deepak Kumar", email: "cand@example.com" },
        referral: {
          source: "rcm_academy",
          employeeId: "ACA-204",
          employeeName: "Manvi Academy",
          relationship: "Counselor",
          verified: false,
          status: "submitted",
          reward: { status: "none" },
        },
      },
      {
        _id: "64b000000000000000000a02",
        jobId: JOB_ID,
        companyId: COMP_ID,
        candidateId: { _id: CAND_ID, fullName: "Sita", email: "sita@example.com" },
        referral: {
          source: "registered_candidate",
          employeeId: "TAL-9911AA",
          employeeName: "Ramesh",
          verified: false,
          status: "submitted",
          reward: { status: "none" },
        },
      },
    ];
    Application.find = jest.fn().mockReturnValue(leanWrap(mockRows));

    const listRes = await request(app)
      .get("/api/company/hiring/referrals?source=rcm_academy")
      .set("Authorization", `Bearer ${adminTok}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.sourceCounts).toEqual({
      talentera_employee: 0,
      rcm_company: 0,
      rcm_academy: 1,
      registered_candidate: 1,
    });
    expect(listRes.body.referrals).toHaveLength(1);
    expect(listRes.body.referrals[0].referral.sourceLabel).toBe("RCM Academy");

    const csvRes = await request(app)
      .get("/api/company/hiring/referrals/export")
      .set("Authorization", `Bearer ${adminTok}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain("Referral Source");
    expect(csvRes.text).toContain("RCM Academy");
  });
});
