// 30 Dec: the interviewer sees the complete profile, without identity numbers, private details or other interviewers' marks
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
jest.mock("../models/Application"); jest.mock("../models/Company"); jest.mock("../models/CompanyUser"); jest.mock("../models/HiringSetup"); jest.mock("../models/Job");
jest.mock("../models/Notification", () => ({ create: jest.fn() }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
let mockUser = { _id: "m1", name: "Tej", role: "panel_member", active: true };
jest.mock("../middleware/auth", () => ({ requireCompanyAuth: (req, _r, n) => { req.companyId = "c1"; req.companyUser = mockUser; n(); }, requireCompanyHead: (_q, _r, n) => n(), requireAuth: (_q, _r, n) => n() }));
const Application = require("../models/Application");
const app = express(); app.use("/h", require("../routes/panelAccess"));
const q = (v) => Object.assign(Promise.resolve(v), { select: () => q(v), lean: () => q(v), populate: () => q(v) });
const candidate = {
  _id: "x", email: "asha@x.in", mobile: "9876543210", isVerified: true, talenteraScore: 78,
  stage1: { fullName: "Asha", city: "Coimbatore", experience: "2 years", degree: "B.Sc", collegeName: "PSG", languages: ["Tamil", "English"], aadhaarNumber: "123412341234", panNumber: "AAAAA0000A", dob: "2000-01-01", gender: "F", fatherName: "Raj", photoUrl: "https://x/p.png" },
  stage2: { academyName: "ThoughtFlows", specialty: "Inpatient Coding", certDocName: "a.pdf", academyId: "a1" },
  stage3: { certifications: [{ certName: "Certified Professional Coder", certCode: "CPC", certStatus: "Verified", certNo: "0099" }] },
  stage4: { score: 81 }, stage8: { currentCtc: "3.5", noticePeriod: "30 days", employmentHistory: [{ companyName: "Omega", role: "Coder", salary: "3" }] },
};
const doc = (stage, ids) => ({ _id: "a1", companyId: "c1", jobId: "J1", status: "interviewing", candidateId: candidate, hiring: { stage, exam: { score: 72, cutoffPct: 60 }, technical: { assignedMemberIds: ids, scores: [{ member: "Other", pct: 11 }] }, hr: { assignedMemberIds: ids }, panelFeedback: [{ memberId: "z", memberName: "Other", reason: "Weak in PCS", pct: 11, round: "technical" }] } });
beforeEach(() => { require("../models/Job").find = jest.fn(() => q([])); require("../models/Company").findById = jest.fn(() => q({ companyName: "A" })); require("../models/HiringSetup").findOne = jest.fn(() => q(null)); });
const get = (d) => { Application.findOne = jest.fn(() => q(d)); return request(app).get("/h/panel/aaaaaaaaaaaaaaaaaaaaaaaa/profile"); };

test("complete profile for the interviewer, nothing private", async () => {
  const r = await get(doc("technical", ["m1"]));
  expect(r.status).toBe(200);
  const all = JSON.stringify(r.body);
  for (const t of ["Coimbatore", "PSG", "Tamil, English", "ThoughtFlows", "Certified Professional Coder", "Omega", "30 days", "72% (passed, pass mark 60%)", "78 of 100"]) expect(all).toContain(t);
  for (const t of ["123412341234", "AAAAA0000A", "2000-01-01", "Raj", "https://", "a.pdf", "0099", "Weak in PCS", "3.5"]) expect(all).not.toContain(t);
});
test("pay shows in the HR round only", async () => {
  expect(JSON.stringify((await get(doc("hr", ["m1"]))).body)).toContain('["Current CTC","3.5"]');
});
test("another member's candidate, or a finished round, stays closed", async () => {
  expect((await get(doc("technical", ["m2"]))).status).toBe(403);
  expect((await get(doc("offered", ["m1"]))).status).toBe(403);
});
test("the HR executive opens only the candidates given to them, in the HR round", async () => {
  const member = mockUser; mockUser = { _id: "e1", name: "Priya", role: "hr_member", active: true };
  const hr = (stage, hrId) => { const d = doc(stage, ["m1"]); d.hiring.hr = { ...(d.hiring.hr || {}), hrId }; return d; };
  try {
    expect((await get(hr("hr", "e1"))).status).toBe(200);
    expect((await get(hr("hr", "e2"))).status).toBe(403);
    expect((await get(hr("technical", "e1"))).status).toBe(403);
  } finally { mockUser = member; }
});
