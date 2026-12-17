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

const Staff = require("../models/Staff");
const Candidate = require("../models/Candidate");
const College = require("../models/College");
const CollegeBulkUpload = require("../models/CollegeBulkUpload");
const staffRoutes = require("../routes/staff");
const { signToken } = require("../middleware/auth");
const { buildCollegeOverview } = require("../utils/collegeOverview");

const app = express();
app.use(express.json());
app.use("/api/staff", staffRoutes);

const staffId = "60d0fe4f5311236168a109ca";
const collegeId = "60d0fe4f5311236168a109cb";
const token = signToken(staffId, "staff");
const lean = (v) => ({ lean: jest.fn().mockResolvedValue(v) });

const college = {
  _id: collegeId,
  name: "St. Joseph's College",
  departments: [{ name: "Life Sciences", degrees: ["B.Sc"], studentCount: 40 }, { name: "Nursing", degrees: [], studentCount: 10 }],
  totalStudentsCount: 50,
};
const students = [
  { _id: "s1", email: "a@x.in", stage1: { fullName: "Asha" }, studentEnrollment: { department: "life sciences", degree: "M.Sc", graduationYear: "2026" }, placementLifecycle: { currentStatus: "PLACED", placedCompanyName: "Acme", placedRole: "Coder", placedCtc: "3.2 LPA", placedDate: "2026-11-01" } },
  { _id: "s2", email: "b@x.in", studentEnrollment: { department: "Life Sciences", graduationYear: "2026" }, placementLifecycle: { currentStatus: "AVAILABLE" } },
  { _id: "s3", email: "c@x.in", studentEnrollment: { department: "Pharmacy", graduationYear: "2025" }, placementLifecycle: { currentStatus: "PLACED", placedCompanyName: "Beta", placedDate: "2026-12-01" } },
  { _id: "s4", email: "d@x.in" },
];
const uploads = [{ _id: "u1", batchName: "2026 batch", fileName: "a.csv", totalRows: 30, validRows: 28, duplicateRows: 1, errorRows: 1, status: "COMPLETED", createdAt: "2026-10-01" }];

describe("buildCollegeOverview", () => {
  const o = buildCollegeOverview(college, students, uploads);
  test("counts students, placements and rate", () => {
    expect(o.counts).toMatchObject({ totalStudents: 4, declaredStudents: 50, placed: 2, placementRate: 50, batches: 1 });
  });
  test("merges declared and enrolled departments case-insensitively", () => {
    const ls = o.departments.find((d) => d.name === "Life Sciences");
    expect(ls).toMatchObject({ declaredStudents: 40, enrolledStudents: 2, placed: 1 });
    expect(ls.degrees).toEqual(["B.Sc", "M.Sc"]);
    expect(o.departments.map((d) => d.name)).toEqual(expect.arrayContaining(["Nursing", "Pharmacy"]));
    expect(o.counts.departments).toBe(3);
  });
  test("groups graduation years, newest first, unknown last-bucketed by name", () => {
    expect(o.batches.graduationYears.map((y) => [y.graduationYear, y.students, y.placed])).toEqual([["Not specified", 1, 0], ["2026", 2, 1], ["2025", 1, 1]]);
  });
  test("lists placements newest first with a name fallback to email", () => {
    expect(o.placements.map((p) => p.name)).toEqual(["c@x.in", "Asha"]);
    expect(o.placements[1]).toMatchObject({ companyName: "Acme", role: "Coder", ctc: "3.2 LPA" });
  });
  test("handles a college with no data", () => {
    const e = buildCollegeOverview({ departments: [] }, [], []);
    expect(e.counts).toMatchObject({ totalStudents: 0, placed: 0, placementRate: 0, departments: 0 });
    expect(e.placements).toEqual([]);
  });
});

describe("GET /api/staff/colleges/:id/overview", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Staff.findById = jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue(lean({ _id: staffId, name: "Admin" })) });
  });

  test("requires staff login", async () => {
    const res = await request(app).get(`/api/staff/colleges/${collegeId}/overview`);
    expect(res.status).toBe(401);
  });
  test("rejects a malformed id", async () => {
    const res = await request(app).get("/api/staff/colleges/not-an-id/overview").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(400);
  });
  test("404 when the college does not exist", async () => {
    College.findById = jest.fn().mockReturnValue(lean(null));
    const res = await request(app).get(`/api/staff/colleges/${collegeId}/overview`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(404);
  });
  test("returns profile, departments, batches and placements", async () => {
    College.findById = jest.fn().mockReturnValue(lean(college));
    Candidate.find = jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue(lean(students)) });
    CollegeBulkUpload.find = jest.fn().mockReturnValue({ sort: jest.fn().mockReturnValue({ limit: jest.fn().mockReturnValue(lean(uploads)) }) });
    const res = await request(app).get(`/api/staff/colleges/${collegeId}/overview`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.college.name).toBe("St. Joseph's College");
    expect(res.body.counts.placed).toBe(2);
    expect(res.body.batches.uploads).toHaveLength(1);
    expect(Candidate.find).toHaveBeenCalledWith({ collegeId });
  });
});
