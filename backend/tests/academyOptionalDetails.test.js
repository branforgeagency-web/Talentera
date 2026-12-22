// Temporary testing rule: Aadhaar and email are optional when an academy adds students (ACADEMY_STRICT_UPLOAD=true restores them).
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
jest.mock("../models/Academy");
jest.mock("../models/AcademyBatch");
jest.mock("../models/AcademyActivityEvent");
jest.mock("../models/Candidate");
jest.mock("../models/StudentInvite");
jest.mock("../models/StudentUpload");
jest.mock("../utils/email", () => ({ ...jest.requireActual("../utils/email"), sendTransactionalEmail: jest.fn().mockResolvedValue({}) }));

const Academy = require("../models/Academy");
const AcademyBatch = require("../models/AcademyBatch");
const AcademyActivityEvent = require("../models/AcademyActivityEvent");
const Candidate = require("../models/Candidate");
const StudentInvite = require("../models/StudentInvite");
const StudentUpload = require("../models/StudentUpload");
const { sendTransactionalEmail } = require("../utils/email");
const { signToken } = require("../middleware/auth");
const UR = require("../utils/academyUploadRules");

const app = express();
app.use(express.json());
app.use("/api/academy", require("../routes/academy"));
const ID = "64b000000000000000000a01";
const post = (path, body) => request(app).post(`/api/academy/students/${path}`).set("Authorization", `Bearer ${signToken(ID, "academy")}`).send(body);

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.ACADEMY_STRICT_UPLOAD;
  Academy.findById = jest.fn().mockResolvedValue({ _id: ID, name: "Manvi", studentsUploaded: 0, save: jest.fn() });
  Candidate.find = jest.fn(() => ({ lean: async () => [{ email: "taken@x.in" }] }));
  Candidate.findOne = jest.fn().mockResolvedValue(null);
  Candidate.create = jest.fn(async (d) => ({ _id: `c${Math.random()}`, ...d }));
  StudentInvite.findOne = jest.fn().mockResolvedValue(null);
  StudentInvite.create = jest.fn(async (d) => ({ inviteToken: "t", ...d }));
  StudentUpload.create = jest.fn().mockResolvedValue({ _id: "u1" });
  AcademyBatch.findOne = jest.fn().mockResolvedValue(null);
  AcademyBatch.create = jest.fn(); AcademyActivityEvent.create = jest.fn();
});
afterAll(() => { delete process.env.ACADEMY_STRICT_UPLOAD; });

const rows = [{ name: "Ananya Reddy", email: "a@x.in" }, { name: "Karthik Nair" }, { name: "Sai Kiran", email: "s@example.com" }];

test("rows without Aadhaar or email are accepted", async () => {
  const { body } = await post("upload-csv", { students: rows });
  expect(body).toMatchObject({ accepted_count: 3, rejected_count: 0 });
});
test("real problems are still caught", async () => {
  const { body } = await post("upload-csv", { students: [{ name: "Bad Mail", email: "nope" }, { name: "Taken One", email: "taken@x.in" }, { name: "Short Id", email: "q@x.in", aadhaar: "12" }, { name: "Same Name" }, { name: "Same Name" }] });
  expect(body.preview_rows.map((r) => r.isValid)).toEqual([false, false, false, true, false]);
});
test("strict mode makes both mandatory again", async () => {
  process.env.ACADEMY_STRICT_UPLOAD = "true";
  expect((await post("upload-csv", { students: rows })).body.accepted_count).toBe(0);
  expect((await post("add-single", { name: "Asha Rani", batchCode: "B1", email: "a@x.in" })).status).toBe(400);
  expect((await post("add-single", { name: "Asha Rani", batchCode: "B1", aadhaar: "1234" })).status).toBe(400);
});
test("confirm adds everyone with a unique placeholder and emails only real addresses", async () => {
  const res = await post("upload-confirm", { rows_to_accept: [...rows, { name: "Second Blank" }].map((r) => ({ ...r, batchCode: "B1" })) });
  expect(res.body.accepted).toBe(4);
  const mails = Candidate.create.mock.calls.map((c) => c[0].email);
  expect(new Set(mails).size).toBe(4);
  expect(mails.filter(UR.isPlaceholderEmail)).toHaveLength(2);
  expect(sendTransactionalEmail.mock.calls.map((c) => c[0].to)).toEqual(["a@x.in"]);
  expect(res.body.message).toMatch(/1 invite\(s\) sent; 3 added without/);
});
test("uploading the same no-email student twice reuses the record", async () => {
  const doc = { _id: "c1", email: UR.placeholderEmail(), stage1: {}, stage2: {}, completedStages: [2], save: jest.fn() };
  Candidate.findOne = jest.fn().mockResolvedValue(doc);
  await post("upload-confirm", { rows_to_accept: [{ name: "Karthik Nair", batchCode: "B1" }] });
  expect(Candidate.create).not.toHaveBeenCalled();
  expect((await post("add-single", { name: "Karthik Nair", batchCode: "B1" })).status).toBe(400);
});
test("a single student can be added with only a name and batch", async () => {
  const res = await post("add-single", { name: "Karthik Nair", batchCode: "B1" });
  expect(res.status).toBe(200);
  expect(sendTransactionalEmail).not.toHaveBeenCalled();
});
test("the mailer refuses placeholder addresses", async () => {
  expect(await jest.requireActual("../utils/email").sendTransactionalEmail({ to: UR.placeholderEmail(), subject: "x", html: "x" })).toEqual({ sent: false, reason: "placeholder_recipient" });
});
