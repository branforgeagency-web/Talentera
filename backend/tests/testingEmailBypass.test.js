// Testing-mode email verification bypass:
// - College student add / bulk upload can omit email by default (COLLEGE_STRICT_UPLOAD=true restores it).
// - College / Company / Academy registration can omit email OTP only while otpOptional() is true (off in production unless DEMO_LOGIN=true).
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");

jest.mock("../models/Academy");
jest.mock("../models/College");
jest.mock("../models/Company");
jest.mock("../models/CompanyUser");
jest.mock("../models/Candidate");
jest.mock("../models/CollegeBulkUpload");
jest.mock("../utils/email", () => ({
  ...jest.requireActual("../utils/email"),
  sendTransactionalEmail: jest.fn().mockResolvedValue({ sent: true }),
}));

const Academy = require("../models/Academy");
const College = require("../models/College");
const Company = require("../models/Company");
const Candidate = require("../models/Candidate");
const CollegeBulkUpload = require("../models/CollegeBulkUpload");
const { sendTransactionalEmail } = require("../utils/email");
const { signToken } = require("../middleware/auth");
const UR = require("../utils/academyUploadRules");

const app = express();
app.use(express.json());
app.use("/api/college", require("../routes/college"));
app.use("/api/company/auth", require("../routes/companyAuth"));
app.use("/api/academy", require("../routes/academy"));

const COLLEGE_ID = "64b000000000000000000c01";
const collegeHeaders = () => ({ Authorization: `Bearer ${signToken(COLLEGE_ID, "college")}` });

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.COLLEGE_STRICT_UPLOAD;
  delete process.env.DEMO_LOGIN;
  process.env.NODE_ENV = "test";

  College.findById = jest.fn().mockResolvedValue({ _id: COLLEGE_ID, name: "Test Medical College", city: "Chennai", state: "Tamil Nadu" });
  College.findOne = jest.fn().mockResolvedValue(null);
  College.create = jest.fn(async (d) => ({ _id: COLLEGE_ID, ...d }));
  Company.findOne = jest.fn().mockResolvedValue(null);
  Company.create = jest.fn(async (d) => ({ _id: "64b000000000000000000e01", ...d }));
  Academy.findOne = jest.fn().mockResolvedValue(null);
  Academy.create = jest.fn(async (d) => ({ _id: "64b000000000000000000a01", ...d }));
  Candidate.findOne = jest.fn().mockResolvedValue(null);
  Candidate.create = jest.fn(async (d) => ({ _id: `cand_${Math.random()}`, ...d }));
  CollegeBulkUpload.create = jest.fn().mockResolvedValue({ _id: "u1" });
});

afterAll(() => {
  delete process.env.COLLEGE_STRICT_UPLOAD;
  delete process.env.DEMO_LOGIN;
  process.env.NODE_ENV = "test";
});

// Registering answers with the admin's access (utils/companyAccess.js headIsViewOnly)
beforeEach(() => {
  require("../models/CompanyUser").exists = jest.fn().mockResolvedValue(null);
  require("../models/Job").exists = jest.fn().mockResolvedValue(null);
});

describe("College dashboard student enrollment email bypass", () => {
  test("upload-rules defaults to emailRequired: false and respects COLLEGE_STRICT_UPLOAD=true", async () => {
    const res = await request(app).get("/api/college/students/upload-rules").set(collegeHeaders());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ emailRequired: false });

    process.env.COLLEGE_STRICT_UPLOAD = "true";
    const strictRes = await request(app).get("/api/college/students/upload-rules").set(collegeHeaders());
    expect(strictRes.body).toEqual({ emailRequired: true });
  });

  test("single student add succeeds without email, uses placeholder, and sends no email", async () => {
    const res = await request(app)
      .post("/api/college/students/add")
      .set(collegeHeaders())
      .send({
        name: "Ananya Reddy",
        mobile: "9876543210",
        gender: "Female",
        dob: "2003-05-12",
        primaryDomain: "Medical Coding",
      });

    expect(res.status).toBe(201);
    expect(UR.isPlaceholderEmail(Candidate.create.mock.calls[0][0].email)).toBe(true);
    expect(Candidate.create.mock.calls[0][0].verificationReadiness.checklist.email).toBe(false);
    expect(sendTransactionalEmail).not.toHaveBeenCalled();
  });

  test("bulk upload accepts students without email when COLLEGE_STRICT_UPLOAD is off, rejects when true", async () => {
    const payload = {
      studentsData: [
        { name: "Karthik Nair", gender: "Male", dob: "2002-08-20" },
        { name: "Sai Kiran", email: "sai@college.edu.in", gender: "Male", dob: "2002-09-10" },
      ],
    };

    const res = await request(app).post("/api/college/students/bulk-upload").set(collegeHeaders()).send(payload);
    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({ total: 2, valid: 2, errors: 0 });
    expect(UR.isPlaceholderEmail(Candidate.create.mock.calls[0][0].email)).toBe(true);
    expect(Candidate.create.mock.calls[1][0].email).toBe("sai@college.edu.in");

    process.env.COLLEGE_STRICT_UPLOAD = "true";
    const strictRes = await request(app).post("/api/college/students/bulk-upload").set(collegeHeaders()).send({
      studentsData: [{ name: "Karthik Nair", gender: "Male", dob: "2002-08-20" }],
    });
    expect(strictRes.body.summary).toMatchObject({ valid: 0, errors: 1 });
  });
});

describe("College / Company / Academy registration email OTP bypass in testing", () => {
  const collegeBody = {
    name: "Test College",
    placementOfficerEmail: "placement@testcollege.edu.in",
    placementOfficerMobile: "9876543210",
    password: "Password123",
  };
  const companyBody = {
    name: "Anita Reddy",
    companyName: "Acme RCM",
    mobile: "9876543211",
    email: "anita@acmercm.com",
    password: "Password123",
  };
  const academyBody = {
    email: "admin@testacademy.in",
    password: "Password123",
    mobile: "9876543212",
  };

  test("allows registration without OTP when NODE_ENV=test", async () => {
    expect((await request(app).post("/api/college/register").send(collegeBody)).status).toBe(201);
    expect((await request(app).post("/api/company/auth/register").send(companyBody)).status).toBe(201);
    expect((await request(app).post("/api/academy/register").send(academyBody)).status).toBe(201);
  });

  test("requires OTP in NODE_ENV=production unless DEMO_LOGIN=true", async () => {
    process.env.NODE_ENV = "production";
    expect((await request(app).post("/api/college/register").send(collegeBody)).status).toBe(400);
    expect((await request(app).post("/api/company/auth/register").send(companyBody)).status).toBe(400);
    expect((await request(app).post("/api/academy/register").send(academyBody)).status).toBe(400);

    process.env.DEMO_LOGIN = "true";
    expect((await request(app).post("/api/college/register").send(collegeBody)).status).toBe(201);
    expect((await request(app).post("/api/company/auth/register").send(companyBody)).status).toBe(201);
    expect((await request(app).post("/api/academy/register").send(academyBody)).status).toBe(201);
  });
});
