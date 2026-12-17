// Edit / delete of a job in Employment History (tester feedback: "no option to modify or delete once updated").
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
delete process.env.ALLOW_DEMO_AUTH;

const request = require("supertest");
const express = require("express");

jest.mock("../models/Company");
jest.mock("../models/Candidate");
jest.mock("../models/Application");
jest.mock("../models/Notification");
jest.mock("../models/Job");
jest.mock("../models/CompanyReview");
jest.mock("../models/AcademyActivityEvent");
jest.mock("../models/PlacementConfirmation");
jest.mock("../utils/academyEvents", () => ({ emitAcademyEvent: jest.fn().mockResolvedValue({}) }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock("../utils/experienceTracker", () => ({ ...jest.requireActual("../utils/experienceTracker"), syncExperienceNotifications: jest.fn().mockResolvedValue() }));

const Candidate = require("../models/Candidate");
const CompanyReview = require("../models/CompanyReview");
const { validateEmploymentUpdate, canDeleteEmployment } = require("../utils/employmentEdit");
const candidateRoutes = require("../routes/candidate");
const { signToken } = require("../middleware/auth");

const TODAY = "2026-12-17";
const job = (over = {}) => ({ id: "emp-1", companyName: "S2M", role: "HCC Coder", specialty: "HCC", location: "Coimbatore", joiningDate: "2026-03-09", endDate: null, ctc: "6.9", employmentType: "Full Time", uan: "", manager: "Suriya", project: "UHC", status: "active", ...over });

describe("validateEmploymentUpdate", () => {
  test("changes only what was sent and keeps the rest", () => {
    const r = validateEmploymentUpdate(job(), { role: "Senior Coder", ctc: "8.2" }, [job()], TODAY);
    expect(r.ok).toBe(true);
    expect(r.data).toMatchObject({ role: "Senior Coder", ctc: "8.2", companyName: "S2M", manager: "Suriya", status: "active", endDate: null });
  });
  test("a last working date makes it a past job", () => {
    const r = validateEmploymentUpdate(job(), { endDate: "2026-11-30" }, [job()], TODAY);
    expect(r.data).toMatchObject({ status: "past", endDate: "2026-11-30" });
  });
  test.each([
    [{ companyName: "  " }, /Company name/],
    [{ role: "" }, /Role/],
    [{ joiningDate: "" }, /joining date/i],
    [{ joiningDate: "2027-01-01" }, /future/],
    [{ endDate: "2027-01-01" }, /future/],
    [{ endDate: "2026-01-01" }, /before the joining date/],
    [{ endDate: "not a date" }, /not a valid date/],
  ])("rejects %j", (body, msg) => {
    const r = validateEmploymentUpdate(job(), body, [job()], TODAY);
    expect(r.ok).toBe(false);
    expect(r.status).toBe(400);
    expect(r.message).toMatch(msg);
  });
  test("re-opening a past job is refused while another job is current", () => {
    const past = job({ id: "emp-2", companyName: "Old Co", status: "past", endDate: "2025-12-01", joiningDate: "2024-01-01" });
    const r = validateEmploymentUpdate(past, { endDate: "" }, [job(), past], TODAY);
    expect(r.ok).toBe(false);
    expect(r.status).toBe(409);
    expect(r.message).toMatch(/S2M/);
  });
  test("re-opening works when no other job is current", () => {
    const past = job({ id: "emp-2", status: "past", endDate: "2025-12-01", joiningDate: "2024-01-01" });
    const r = validateEmploymentUpdate(past, { endDate: "" }, [past], TODAY);
    expect(r.ok).toBe(true);
    expect(r.data).toMatchObject({ status: "active", endDate: null });
  });
  test("an unknown record is a 404", () => {
    expect(validateEmploymentUpdate(undefined, {}, [], TODAY)).toMatchObject({ ok: false, status: 404 });
  });
  test("text is trimmed and capped", () => {
    const r = validateEmploymentUpdate(job(), { manager: `  ${"x".repeat(300)}  ` }, [job()], TODAY);
    expect(r.data.manager.length).toBe(120);
  });
});

describe("employer-confirmed jobs", () => {
  const verified = job({ verified: true, companyId: "co1", applicationId: "a1" });
  test("company, role, dates, CTC and type are locked", () => {
    for (const body of [{ companyName: "Other" }, { role: "CEO" }, { joiningDate: "2026-01-01" }, { endDate: "2026-12-01" }, { ctc: "99" }, { employmentType: "Contract" }]) {
      const r = validateEmploymentUpdate(verified, body, [verified], TODAY);
      expect(r.ok).toBe(false);
      expect(r.status).toBe(403);
    }
  });
  test("sending the unchanged values back is fine, and descriptive fields can change", () => {
    const r = validateEmploymentUpdate(verified, { companyName: "S2M", role: "HCC Coder", ctc: "6.9", manager: "New Manager", location: "Chennai", uan: "123456789012" }, [verified], TODAY);
    expect(r.ok).toBe(true);
    expect(r.data).toMatchObject({ manager: "New Manager", location: "Chennai", verified: true, companyId: "co1" });
  });
  test("cannot be deleted", () => {
    expect(canDeleteEmployment(verified)).toMatchObject({ ok: false, status: 403 });
    expect(canDeleteEmployment(job())).toEqual({ ok: true });
    expect(canDeleteEmployment(undefined)).toMatchObject({ ok: false, status: 404 });
  });
});

describe("routes", () => {
  const candId = "60d0fe4f5311236168a109dd";
  const token = signToken(candId, "candidate");
  const app = express();
  app.use(express.json());
  app.use("/api/candidate", candidateRoutes);
  const auth = (r) => r.set("Authorization", `Bearer ${token}`);

  let cand;
  const mk = (history, extra = {}) => ({
    _id: candId,
    stage8: { employmentHistory: history, currentEmployment: history.find((j) => j.status === "active") || null },
    experienced: { stages: { 3: { "current-previous-employment-entry": history.map((j) => ({ id: j.id, companyName: j.companyName, designation: j.role })) } } },
    markModified: jest.fn(), save: jest.fn().mockResolvedValue(),
    ...extra,
  });
  beforeEach(() => {
    jest.clearAllMocks();
    CompanyReview.updateOne = jest.fn().mockResolvedValue({});
    CompanyReview.deleteOne = jest.fn().mockResolvedValue({});
    const hist = [job(), job({ id: "emp-2", companyName: "Old Co", role: "Biller", status: "past", joiningDate: "2024-01-01", endDate: "2025-12-01" }), job({ id: "emp-3", companyName: "Verified Co", verified: true, companyId: "co9", status: "past", joiningDate: "2022-01-01", endDate: "2023-12-01" })];
    cand = mk(hist);
    Candidate.findById = jest.fn().mockResolvedValue(cand);
  });

  test("PUT edits the job, keeps order, updates the current job and the passport entry", async () => {
    const res = await auth(request(app).put("/api/candidate/employment/emp-1")).send({ role: "Senior Coder", ctc: "8.2" });
    expect(res.status).toBe(200);
    expect(res.body.employment).toMatchObject({ id: "emp-1", role: "Senior Coder", ctc: "8.2" });
    expect(cand.stage8.employmentHistory.map((j) => j.id)).toEqual(["emp-1", "emp-2", "emp-3"]);
    expect(cand.stage8.employmentHistory[0].role).toBe("Senior Coder");
    expect(cand.stage8.currentEmployment).toMatchObject({ id: "emp-1", role: "Senior Coder" });
    expect(cand.experienced.stages[3]["current-previous-employment-entry"].find((e) => e.id === "emp-1").designation).toBe("Senior Coder");
    expect(cand.save).toHaveBeenCalled();
  });

  test("PUT with a last working date on the current job clears the current employer", async () => {
    const res = await auth(request(app).put("/api/candidate/employment/emp-1")).send({ endDate: "2026-12-01" });
    expect(res.status).toBe(200);
    expect(cand.stage8.currentEmployment).toBeNull();
    expect(cand.stage8.employmentHistory[0]).toMatchObject({ status: "past", endDate: "2026-12-01" });
  });

  test("PUT renaming an unverified job updates the review's company name", async () => {
    await auth(request(app).put("/api/candidate/employment/emp-2")).send({ companyName: "Old Company Pvt Ltd" });
    expect(CompanyReview.updateOne).toHaveBeenCalledWith({ candidateId: candId, employmentId: "emp-2" }, { $set: { companyName: "Old Company Pvt Ltd", role: "Biller" } });
  });

  test("PUT on an employer-confirmed job: locked fields are refused, nothing saved", async () => {
    const res = await auth(request(app).put("/api/candidate/employment/emp-3")).send({ role: "Director" });
    expect(res.status).toBe(403);
    expect(cand.save).not.toHaveBeenCalled();
  });

  test("PUT validation errors come back as 400 and nothing is saved", async () => {
    const res = await auth(request(app).put("/api/candidate/employment/emp-1")).send({ joiningDate: "2030-01-01" });
    expect(res.status).toBe(400);
    expect(cand.save).not.toHaveBeenCalled();
  });

  test("PUT on an unknown id is 404", async () => {
    expect((await auth(request(app).put("/api/candidate/employment/nope")).send({ role: "x" })).status).toBe(404);
  });

  test("DELETE removes the job, its review and its passport entry", async () => {
    const res = await auth(request(app).delete("/api/candidate/employment/emp-2"));
    expect(res.status).toBe(200);
    expect(cand.stage8.employmentHistory.map((j) => j.id)).toEqual(["emp-1", "emp-3"]);
    expect(cand.experienced.stages[3]["current-previous-employment-entry"].map((e) => e.id)).toEqual(["emp-1", "emp-3"]);
    expect(CompanyReview.deleteOne).toHaveBeenCalledWith({ candidateId: candId, employmentId: "emp-2" });
    expect(cand.stage8.currentEmployment.id).toBe("emp-1");
  });

  test("DELETE of the current job clears the current employer", async () => {
    await auth(request(app).delete("/api/candidate/employment/emp-1"));
    expect(cand.stage8.currentEmployment).toBeNull();
    expect(cand.stage8.employmentHistory.map((j) => j.id)).toEqual(["emp-2", "emp-3"]);
  });

  test("DELETE of an employer-confirmed job is refused", async () => {
    const res = await auth(request(app).delete("/api/candidate/employment/emp-3"));
    expect(res.status).toBe(403);
    expect(cand.stage8.employmentHistory).toHaveLength(3);
    expect(cand.save).not.toHaveBeenCalled();
    expect(CompanyReview.deleteOne).not.toHaveBeenCalled();
  });

  test("needs a candidate login", async () => {
    expect((await request(app).delete("/api/candidate/employment/emp-2")).status).toBe(401);
    expect((await request(app).put("/api/candidate/employment/emp-2").send({})).status).toBe(401);
  });
});
