process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");

jest.mock("../models/Application");
jest.mock("../models/Candidate");
jest.mock("../models/Company");
jest.mock("../models/College");
jest.mock("../models/Job");
jest.mock("../models/HiringExam");
jest.mock("../models/HiringSetup");
jest.mock("../models/HiringOfferTemplate");
jest.mock("../models/CompanyUser");
jest.mock("../models/Notification");
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn().mockResolvedValue({}), wrapEmailTemplate: (t, b) => b }));
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
let mockUser = { _id: "u1", name: "Admin", role: "branch_admin" };
jest.mock("../middleware/auth", () => ({
  requireCompanyAuth: (req, res, next) => { req.companyId = "c1"; req.companyUser = mockUser; next(); },
  requireAuth: (req, res, next) => { req.candidateId = "cand1"; next(); },
  signToken: () => "t",
}));

const Application = require("../models/Application");
const HiringSetup = require("../models/HiringSetup");
const HiringOfferTemplate = require("../models/HiringOfferTemplate");
const Company = require("../models/Company");
const Candidate = require("../models/Candidate");
const Notification = require("../models/Notification");
const Job = require("../models/Job");
const CompanyUser = require("../models/CompanyUser");
const H = require("../utils/hiringFlow");
const OT = require("../utils/offerTemplate");
const { PDFDocument } = require("pdf-lib");
const HQ = require("../utils/hrQuestions");
const { buildCandidateHistory } = require("../utils/candidateHistory");
const { companyRouter, candidateRouter } = require("../routes/hiring");
const panelRouter = require("../routes/panelAccess");

const app = express();
app.use(express.json());
app.use("/api/company/hiring", panelRouter);
app.use("/api/company/hiring", companyRouter);
app.use("/api/candidate/hiring", candidateRouter);

const setupFind = (doc) => jest.fn().mockImplementation(() => Object.assign(Promise.resolve(doc), { select: () => ({ lean: async () => doc }), lean: async () => doc }));
const OID = "64b000000000000000000b01";
const found = (arr) => ({ populate: () => ({ sort: async () => arr, then: (r) => r(arr) }), sort: async () => arr, then: (r) => r(arr), select: () => Object.assign(Promise.resolve([]), { lean: async () => [] }) });
const setupDoc = (over = {}) => ({
  integrationKey: "k", panels: [], hrs: [], jobConfigs: {}, workflow: { exam: true, technical: true, hr: true }, roundOrder: "technical_first", customRounds: [], mandatory: {},
  officeAddress: "", technicalCutoffPct: 60, hrCutoffPct: 60, markModified: jest.fn(), save: jest.fn().mockResolvedValue(), toObject() { return { ...this }; }, ...over,
});
const mkApp = (hiring, over = {}) => ({
  _id: OID, companyId: "c1", jobId: "J1", candidateId: { _id: "cand1", email: "a@x.in", stage1: { fullName: "Asha" } },
  hiring: { audit: [], ...hiring }, markModified: jest.fn(), save: jest.fn().mockResolvedValue(), ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { _id: "u1", name: "Admin", role: "branch_admin" };
  Company.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ companyName: "Acme" }) }) });
  Candidate.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ email: "a@x.in", stage1: { fullName: "Asha" } }) }) });
  Notification.create = jest.fn().mockResolvedValue({});
  CompanyUser.updateMany = jest.fn().mockResolvedValue({});
  Job.find = jest.fn().mockReturnValue({ select: () => ({ lean: async () => [] }) });
  HiringSetup.findOne = setupFind(setupDoc());
  Application.countDocuments = jest.fn().mockResolvedValue(0);
  Application.find = jest.fn().mockReturnValue(found([]));
});

describe("stage order: any order of assessment, technical and HR", () => {
  const base = { workflow: { exam: true, technical: true, hr: true } };
  const walk = (s) => { const seen = []; let r = null; do { r = H.nextRound(H.forJob(s, null), r); seen.push(r); } while (r !== "approval"); return seen; };
  test("all six orders are available and each runs in exactly that sequence, then final approval", () => {
    expect(H.ORDER_KEYS).toHaveLength(6);
    const want = {
      technical_first: ["exam", "technical", "hr"], hr_first: ["exam", "hr", "technical"],
      tech_exam_hr: ["technical", "exam", "hr"], tech_hr_exam: ["technical", "hr", "exam"],
      hr_exam_tech: ["hr", "exam", "technical"], hr_tech_exam: ["hr", "technical", "exam"],
    };
    Object.entries(want).forEach(([k, seq]) => expect(walk({ ...base, roundOrder: k })).toEqual([...seq, "approval"]));
  });
  test("an unknown order falls back to the default, and a switched-off stage is skipped wherever it sits", () => {
    expect(walk({ ...base, roundOrder: "nonsense" })).toEqual(["exam", "technical", "hr", "approval"]);
    expect(walk({ roundOrder: "tech_exam_hr", workflow: { exam: false, technical: true, hr: true } })).toEqual(["technical", "hr", "approval"]);
  });
  test("extra rounds follow the stage they are attached to, wherever that stage now sits", () => {
    const s = { ...base, roundOrder: "hr_tech_exam", customRounds: [{ id: "mgr", name: "M", after: "technical", enabled: true }] };
    expect(H.roundSequence(s)).toEqual(["hr", "technical", "custom:mgr", "exam"]);
  });
  test("a job can have its own order and its own maximum marks", () => {
    const s = { ...base, roundOrder: "technical_first", technicalMaxMarks: 100, jobConfigs: { J1: { roundOrder: "hr_exam_tech", technicalMaxMarks: 50 } } };
    const j = H.forJob(s, "J1");
    expect(j.roundOrder).toBe("hr_exam_tech");
    expect(j.technicalMaxMarks).toBe(50);
    expect(H.forJob(s, "J2").technicalMaxMarks).toBe(100);
  });

  test("selecting applicants sends them to the first stage in the chosen order (technical here, not the assessment)", async () => {
    HiringSetup.findOne = setupFind(setupDoc({ roundOrder: "tech_exam_hr" }));
    const a = mkApp({ stage: "applied" });
    Application.find = jest.fn().mockReturnValue(found([a]));
    const res = await request(app).post("/api/company/hiring/applications/select").send({ applicationIds: [OID] });
    expect(res.status).toBe(200);
    expect(a.hiring.stage).toBe("technical");
  });
  test("with the assessment first, selecting still waits for the assessment to be allocated", async () => {
    const a = mkApp({ stage: "applied" });
    Application.find = jest.fn().mockReturnValue(found([a]));
    const res = await request(app).post("/api/company/hiring/applications/select").send({ applicationIds: [OID] });
    expect(res.status).toBe(200);
    expect(a.hiring.stage).toBe("applied");
    expect(a.hiring.selected).toBeTruthy();
  });
});

describe("setup: order, mandatory stages, maximum marks", () => {
  const put = (body) => request(app).put("/api/company/hiring/setup").send(body);
  test("a new stage order is saved; a made-up one is refused", async () => {
    const doc = setupDoc(); HiringSetup.findOne = setupFind(doc);
    expect((await put({ roundOrder: "hr_tech_exam" })).status).toBe(200);
    expect(doc.roundOrder).toBe("hr_tech_exam");
    expect((await put({ roundOrder: "exam_last_maybe" })).status).toBe(400);
  });
  test("the order cannot change while candidates are sitting in the assessment, technical or HR stage", async () => {
    Application.countDocuments = jest.fn().mockResolvedValue(3);
    const res = await put({ roundOrder: "hr_first" });
    expect(res.status).toBe(409);
    expect(Application.countDocuments.mock.calls[0][0]["hiring.stage"].$in).toEqual(["exam", "technical", "hr"]);
  });
  test("a stage marked mandatory is saved and then cannot be switched off", async () => {
    const doc = setupDoc(); HiringSetup.findOne = setupFind(doc);
    const bad = await put({ mandatory: { exam: true, technical: false, hr: true }, workflow: { exam: false, technical: true, hr: true } });
    expect(bad.status).toBe(400);
    expect(bad.body.message).toMatch(/mandatory/i);
    const doc2 = setupDoc(); HiringSetup.findOne = setupFind(doc2);
    const good = await put({ mandatory: { exam: true, technical: false, hr: true }, workflow: { exam: true, technical: true, hr: true } });
    expect(good.status).toBe(200);
    expect(doc2.mandatory).toEqual({ exam: true, technical: false, hr: true });
  });
  test("a job cannot switch off a mandatory stage, but can switch off an optional one", async () => {
    const doc = setupDoc({ mandatory: { hr: true } }); HiringSetup.findOne = setupFind(doc);
    const no = await request(app).put("/api/company/hiring/setup/job/J1").send({ workflow: { exam: true, technical: true, hr: false } });
    expect(no.status).toBe(400);
    expect(no.body.message).toMatch(/HR interview/);
    const yes = await request(app).put("/api/company/hiring/setup/job/J1").send({ workflow: { exam: false, technical: true, hr: true } });
    expect(yes.status).toBe(200);
    expect(doc.jobConfigs.J1.workflow.exam).toBe(false);
  });
  test("maximum marks are saved for technical and HR, company-wide and per job, within 10-1000", async () => {
    const doc = setupDoc(); HiringSetup.findOne = setupFind(doc);
    expect((await put({ technicalMaxMarks: 50, hrMaxMarks: 200 })).status).toBe(200);
    expect(doc.technicalMaxMarks).toBe(50);
    expect(doc.hrMaxMarks).toBe(200);
    expect((await put({ technicalMaxMarks: 5 })).status).toBe(400);
    expect((await put({ hrMaxMarks: 5000 })).status).toBe(400);
    const job = await request(app).put("/api/company/hiring/setup/job/J1").send({ technicalMaxMarks: 80, hrMaxMarks: 40 });
    expect(job.status).toBe(200);
    expect(doc.jobConfigs.J1).toMatchObject({ technicalMaxMarks: 80, hrMaxMarks: 40 });
    expect((await request(app).put("/api/company/hiring/setup/job/J1").send({ hrMaxMarks: 1 })).status).toBe(400);
  });
  test("default HR manual questions are saved (up to five, blanks dropped)", async () => {
    const doc = setupDoc(); HiringSetup.findOne = setupFind(doc);
    const res = await put({ hrManualQuestions: ["Open to contract-to-hire?", "  ", "Can you work weekends?", "A", "B", "C", "D"] });
    expect(res.status).toBe(200);
    expect(doc.hrManualQuestions).toEqual(["Open to contract-to-hire?", "Can you work weekends?", "A", "B", "C"]);
  });
});

describe("HR round: several manual questions", () => {
  const cat = (extra = {}) => ({
    salary: { score: 7, currentCtc: 3, expectedCtc: 4, offeredCtc: 4, ...extra }, relocation: { score: 8, relocation: "yes" }, shift: { score: 6, shift: "any" },
    notice: { score: 9, noticeDays: 30 }, fit: { score: 8 },
  });
  test("manualsOf reads a list, a saved questions object, or one old-style string", () => {
    expect(HQ.manualsOf(["a", " ", "b"])).toEqual(["a", "b"]);
    expect(HQ.manualsOf({ manual: "old one" })).toEqual(["old one"]);
    expect(HQ.manualsOf({ manual: "x", manualList: ["p", "q"] })).toEqual(["p", "q"]);
    expect(HQ.manualsOf("solo")).toEqual(["solo"]);
    expect(HQ.manualsOf(["1", "2", "3", "4", "5", "6", "7"])).toHaveLength(HQ.MAX_MANUAL);
    expect(HQ.manualsOf(undefined)).toEqual([]);
  });
  test("every manual question must be marked, and each one counts in the total", () => {
    const qs = { manualList: ["Q one", "Q two"] };
    const missing = HQ.scoreHrAssessment({ categories: cat(), manuals: [{ score: 5 }] }, qs);
    expect(missing.ok).toBe(false);
    expect(missing.message).toMatch(/manual question 2/);
    const r = HQ.scoreHrAssessment({ categories: cat(), manuals: [{ score: 5, remarks: "ok" }, { score: 10 }] }, qs);
    expect(r.ok).toBe(true);
    expect(r.data.manuals).toHaveLength(2);
    expect(r.data.manuals[0]).toMatchObject({ question: "Q one", score: 5, remarks: "ok" });
    expect(r.data.outOf).toBe(70);
    expect(r.data.total).toBe(38 + 15);
    expect(r.data.manual.question).toBe("Q one");
  });
  test("older records and older screens still work: one manual question sent as `manual`", () => {
    const r = HQ.scoreHrAssessment({ categories: cat(), manual: { score: 9 } }, "Only question");
    expect(r.ok).toBe(true);
    expect(r.data.manuals).toHaveLength(1);
    expect(r.data.outOf).toBe(60);
    const none = HQ.scoreHrAssessment({ categories: cat() }, undefined);
    expect(none.ok).toBe(true);
    expect(none.data.manuals).toEqual([]);
    expect(none.data.outOf).toBe(50);
  });
  test("HR saves a list of manual questions for a candidate in the HR round", async () => {
    const a = mkApp({ stage: "hr", hr: { status: "pending", hrName: "Hema" } });
    Application.find = jest.fn().mockReturnValue(found([a]));
    const res = await request(app).put(`/api/company/hiring/applications/${OID}/hr-questions`).send({ manualList: ["First?", "", "Second?"] });
    expect(res.status).toBe(200);
    expect(a.hiring.hr.questions.manualList).toEqual(["First?", "Second?"]);
    expect(a.hiring.hr.questions.manual).toBe("First?");
    const legacy = await request(app).put(`/api/company/hiring/applications/${OID}/hr-questions`).send({ manual: "Just one" });
    expect(legacy.status).toBe(200);
    expect(a.hiring.hr.questions.manualList).toEqual(["Just one"]);
  });
});

describe("maximum marks in the candidate history, and extra rounds in it", () => {
  const cand = { _id: "64b000000000000000000c01", stage1: { fullName: "Asha" }, email: "a@x.in" };
  test("technical and HR marks are shown out of the maximum marks the admin set", () => {
    const a = { hiring: { stage: "approval", technical: { avgScore: 72, assignedMemberNames: ["Ravi"], scores: [{ member: "Ravi", pct: 72 }] }, hr: { status: "done", assessment: { total: 40, outOf: 50, pct: 80 }, decision: "hire" } } };
    const plain = buildCandidateHistory(a, cand, "Coder");
    expect(plain.rounds.find((r) => r.round === "Technical interview").marks).toBe("72%");
    expect(plain.rounds.find((r) => r.round === "HR interview").marks).toBe("40/50 (80%)");
    const scaled = buildCandidateHistory(a, cand, "Coder", { maxes: { technical: 50, hr: 200 } });
    const t = scaled.rounds.find((r) => r.round === "Technical interview");
    expect(t.marks).toBe("36/50 (72%)");
    expect(t.panelScores[0].marks).toBe("36/50 (72%)");
    expect(scaled.rounds.find((r) => r.round === "HR interview").marks).toBe("160/200 (80%)");
  });
  test("each extra round keeps its own result, interviewers, marks and remarks", () => {
    const a = { hiring: { stage: "approval", customDone: { mgr: { roundId: "mgr", name: "Managerial round", score: 82, decision: "pass", remarks: "Strong", assignedMemberNames: ["Meera"], interview: { scheduledAt: "2026-12-20T10:00:00Z" }, completedAt: "2026-12-20T11:00:00Z", panelScores: [{ memberName: "Meera", pct: 80, notes: "good" }] } } } };
    const row = buildCandidateHistory(a, cand, "Coder").rounds.find((r) => r.round === "Managerial round");
    expect(row).toMatchObject({ marks: "82/100", result: "Selected", interviewers: ["Meera"], remarks: "Strong" });
    expect(row.panelScores[0].member).toBe("Meera");
  });
  test("the admin's candidate history returns the application id and the scaled marks", async () => {
    HiringSetup.findOne = setupFind(setupDoc({ technicalMaxMarks: 50 }));
    const doc = mkApp({ stage: "technical", technical: { avgScore: 60, scores: [] } });
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc });
    const res = await request(app).get(`/api/company/hiring/members/candidate/${OID}/history`);
    expect(res.status).toBe(200);
    expect(res.body.applicationId).toBe(OID);
    expect(res.body.rounds.find((r) => r.round === "Technical interview").marks).toBe("30/50 (60%)");
  });
});

describe("final approval from inside the candidate record", () => {
  const approvalApp = (extra = {}) => mkApp({ stage: "approval", hr: { offeredCtc: 4.5, offerProposal: { designation: "Medical Coder", department: "RCM", workLocation: "Chennai", proposedDoj: "2027-02-01", validTill: "2027-01-20", template: "classic", extraTerms: [] } }, ...extra });
  test("approve the final selection, then withdraw it", async () => {
    const a = approvalApp();
    Application.find = jest.fn().mockReturnValue(found([a]));
    const ok = await request(app).post("/api/company/hiring/approval/select").send({ applicationIds: [OID] });
    expect(ok.status).toBe(200);
    expect(a.hiring.approval.selected).toBe(true);
    const undo = await request(app).post("/api/company/hiring/approval/select").send({ applicationIds: [OID], undo: true });
    expect(undo.body.undo).toBe(true);
    expect(a.hiring.approval.selected).toBe(false);
  });
  test("rejecting an offer needs a reason; only the admin can decide", async () => {
    Application.find = jest.fn().mockReturnValue(found([approvalApp()]));
    const none = await request(app).post("/api/company/hiring/approval/bulk").send({ applicationIds: [OID], action: "reject", reason: "no" });
    expect(none.status).toBe(400);
    expect(none.body.message).toMatch(/reason/i);
    mockUser = { _id: "u9", name: "Recruiter", role: "recruiter" };
    const blocked = await request(app).post("/api/company/hiring/approval/select").send({ applicationIds: [OID] });
    expect(blocked.status).toBe(403);
  });
  test("an offer cannot be released before the final selection is approved", async () => {
    Application.find = jest.fn().mockReturnValue(found([approvalApp()]));
    const res = await request(app).post("/api/company/hiring/approval/bulk").send({ applicationIds: [OID], action: "approve", confirmed: true });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/approve the final selection first/i);
  });
  test("the admin can view the letter as HR proposed it before approving; nothing is saved", async () => {
    const a = approvalApp();
    Application.find = jest.fn().mockReturnValue(found([a]));
    HiringOfferTemplate.findOne = jest.fn().mockResolvedValue(null);
    const res = await request(app).get(`/api/company/hiring/applications/${OID}/offer-letter-preview`);
    expect(res.status).toBe(200);
    expect(res.body.html).toContain("Medical Coder");
    expect(a.hiring.offer).toBeUndefined();
    expect(a.save).not.toHaveBeenCalled();
  });
  test("no preview until HR has entered the offer details", async () => {
    Application.find = jest.fn().mockReturnValue(found([mkApp({ stage: "approval", hr: {} })]));
    const res = await request(app).get(`/api/company/hiring/applications/${OID}/offer-letter-preview`);
    expect(res.status).toBe(404);
  });
});

describe("the candidate's progress follows the company's stage order", () => {
  const withCompany = (hiring) => mkApp(hiring, { companyId: { _id: "c1", companyName: "Acme" }, profileType: "fresher" });
  test("steps come back in the configured order, leaving out switched-off stages, and an extra round maps to the stage it follows", async () => {
    HiringSetup.findOne = setupFind(setupDoc({ roundOrder: "hr_tech_exam", workflow: { exam: true, technical: true, hr: true }, customRounds: [{ id: "mgr", name: "Managerial", after: "technical", enabled: true, mode: "online", durationMin: 30, cutoffPct: 60 }] }));
    Application.find = jest.fn().mockReturnValue(found([withCompany({ stage: "custom", custom: { roundKey: "custom:mgr", roundId: "mgr", name: "Managerial", status: "pending" } })]));
    const res = await request(app).get("/api/candidate/hiring/");
    expect(res.status).toBe(200);
    expect(res.body.items[0].progress).toEqual({ steps: ["hr", "technical", "exam"], at: "technical" });
    HiringSetup.findOne = setupFind(setupDoc({ roundOrder: "tech_exam_hr", workflow: { exam: false, technical: true, hr: true } }));
    Application.find = jest.fn().mockReturnValue(found([withCompany({ stage: "technical", technical: {} })]));
    const off = await request(app).get("/api/candidate/hiring/");
    expect(off.body.items[0].progress).toEqual({ steps: ["technical", "hr"], at: "technical" });
  });
});

describe("offer letter upload: PDF", () => {
  const blankPdf = async () => { const d = await PDFDocument.create(); d.addPage([595, 842]).drawText("Offer of employment", { x: 50, y: 780, size: 16 }); return Buffer.from(await d.save()); };
  const formPdf = async (names) => {
    const d = await PDFDocument.create(); const p = d.addPage([595, 842]); const f = d.getForm();
    names.forEach((n, i) => { const t = f.createTextField(n); t.addToPage(p, { x: 50, y: 760 - i * 40, width: 300, height: 24 }); });
    return Buffer.from(await d.save());
  };
  const sample = () => OT.valuesFor(OT.SAMPLE, true);
  test("a plain PDF is accepted as a fixed letter; fields named like the placeholders are picked up", async () => {
    const plain = await OT.inspectUpload({ originalname: "Letter.PDF", buffer: await blankPdf() });
    expect(plain).toMatchObject({ ok: true, kind: "pdf", fixed: true, placeholders: [] });
    const form = await OT.inspectUpload({ originalname: "form.pdf", buffer: await formPdf(["candidate_name", "{{designation}}", "Some Other Field"]) });
    expect(form).toMatchObject({ ok: true, kind: "pdf", fixed: false });
    expect(form.placeholders.sort()).toEqual(["candidate_name", "designation"]);
  });
  test("bad PDFs are refused: not a PDF, damaged, empty, or too big", async () => {
    expect((await OT.inspectUpload({ originalname: "x.pdf", buffer: Buffer.from("hello world, not a pdf") })).message).toMatch(/valid PDF/);
    expect((await OT.inspectUpload({ originalname: "x.pdf", buffer: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("garbage garbage garbage")]) })).ok).toBe(false);
    const big = Buffer.concat([await blankPdf(), Buffer.alloc(3 * 1024 * 1024 + 10)]);
    expect((await OT.inspectUpload({ originalname: "big.pdf", buffer: big })).message).toMatch(/3 MB/);
    expect((await OT.inspectUpload({ originalname: "x.txt", buffer: Buffer.from("x") })).message).toMatch(/PDF/);
  });
  test("a fillable PDF is filled in and locked; a plain PDF gets an offer-details page added", async () => {
    const filled = await OT.mergePdf(await formPdf(["candidate_name", "designation"]), sample());
    const d1 = await PDFDocument.load(filled);
    expect(d1.getPageCount()).toBe(1);
    expect(d1.getForm().getFields()).toHaveLength(0);
    const orig = await blankPdf();
    const fixed = await PDFDocument.load(await OT.mergePdf(orig, sample()));
    expect(fixed.getPageCount()).toBe(2);
  });
  test("names that the PDF's built-in fonts cannot draw do not break the letter", async () => {
    const v = { ...sample(), candidate_name: "அசா Raman", extra_terms: "Joining bonus \u20B95,000\nRelocation support" };
    const out = await PDFDocument.load(await OT.mergePdf(await blankPdf(), v));
    expect(out.getPageCount()).toBe(2);
    const filled = await PDFDocument.load(await OT.mergePdf(await formPdf(["candidate_name"]), v));
    expect(filled.getPageCount()).toBe(1);
  });
  test("uploading a PDF through the route works, and the offer comes back as a PDF download once released", async () => {
    HiringOfferTemplate.findOneAndUpdate = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ fileName: "letter.pdf", kind: "pdf", size: 900, placeholders: [] }) }) });
    const ok = await request(app).post("/api/company/hiring/offer-template").attach("offerTemplate", await blankPdf(), { filename: "letter.pdf", contentType: "application/pdf" });
    expect(ok.status).toBe(200);
    expect(ok.body.template).toMatchObject({ kind: "pdf", fixed: true });
    expect(HiringOfferTemplate.findOneAndUpdate.mock.calls[0][1].kind).toBe("pdf");
    const offerApp = mkApp({ stage: "offered", offer: { role: "Coder", ctc: 4, joinDate: "2027-02-01", template: "custom", extraTerms: [], status: "sent", sentAt: "2026-12-01", letterNo: "A/OL/1" } });
    Application.find = jest.fn().mockReturnValue(found([offerApp]));
    HiringOfferTemplate.findOne = jest.fn().mockResolvedValue({ kind: "pdf", data: await blankPdf() });
    const res = await request(app).get(`/api/company/hiring/applications/${OID}/offer-letter`);
    expect(res.status).toBe(200);
    expect(res.body.pdf.fileName).toMatch(/\.pdf$/);
    expect(Buffer.from(res.body.pdf.base64, "base64").slice(0, 5).toString()).toBe("%PDF-");
    const prev = await request(app).get("/api/company/hiring/offer-template/preview");
    expect(prev.status).toBe(200);
    expect(prev.body.pdf.fileName).toBe("Offer_Letter_Sample.pdf");
  });
});

// ---------------------------------------------------------------- Set Assessment Type
describe("assessment type in the workflow", () => {
  const HiringExam = require("../models/HiringExam");
  const EXAM = "64b000000000000000000e01";
  const exam = (type) => ({ _id: EXAM, companyId: "c1", title: "Spoken English", type, source: "private", durationMin: 20, cutoffPct: 60, maxMarks: 100, active: true, questions: [] });
  const waiting = () => mkApp({ stage: "exam" });
  const future = () => new Date(Date.now() + 3 * 86400000).toISOString();
  const allocate = (body = {}) => request(app).post(`/api/company/hiring/exams/${EXAM}/allocate`).send({ applicationIds: [OID], deadline: future(), ...body });

  test("the type is saved company-wide and per job; anything but the three types is refused; blank means any", async () => {
    const doc = setupDoc(); HiringSetup.findOne = setupFind(doc);
    expect((await request(app).put("/api/company/hiring/setup").send({ assessmentType: "communication" })).status).toBe(200);
    expect(doc.assessmentType).toBe("communication");
    expect((await request(app).put("/api/company/hiring/setup").send({ assessmentType: "quiz" })).status).toBe(400);
    expect((await request(app).put("/api/company/hiring/setup").send({ assessmentType: "" })).status).toBe(200);
    expect(doc.assessmentType).toBe("");
    const job = await request(app).put("/api/company/hiring/setup/job/J1").send({ assessmentType: "ai_video" });
    expect(job.status).toBe(200);
    expect(doc.jobConfigs.J1.assessmentType).toBe("ai_video");
    expect(H.forJob(doc, "J1").assessmentType).toBe("ai_video");
    expect((await request(app).put("/api/company/hiring/setup/job/J1").send({ assessmentType: "nope" })).status).toBe(400);
    expect((await request(app).put("/api/company/hiring/setup/job/J1").send({ assessmentType: "" })).status).toBe(200);
    expect(doc.jobConfigs.J1.assessmentType).toBeUndefined();
  });

  test("a job without its own type follows the company type", () => {
    const s = setupDoc({ assessmentType: "technical", jobConfigs: { J2: { assessmentType: "communication" } } });
    expect(H.forJob(s, "J1").assessmentType).toBe("technical");
    expect(H.forJob(s, "J2").assessmentType).toBe("communication");
  });

  test("an assessment of another type cannot be allocated when the workflow names a type", async () => {
    HiringSetup.findOne = setupFind(setupDoc({ assessmentType: "communication" }));
    require("../models/HiringExam").findOne = jest.fn().mockResolvedValue(exam("technical"));
    Application.find = jest.fn().mockReturnValue(found([waiting()]));
    const res = await allocate();
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Communication/);
    expect(res.body.message).toMatch(/Technical/);
  });

  test("an assessment of the right type is allocated; with no type set, any assessment works", async () => {
    HiringSetup.findOne = setupFind(setupDoc({ assessmentType: "communication" }));
    HiringExam.findOne = jest.fn().mockResolvedValue(exam("communication"));
    const a1 = waiting(); Application.find = jest.fn().mockReturnValue(found([a1]));
    expect((await allocate()).status).toBe(200);
    expect(a1.hiring.exam.examId).toBeTruthy();
    HiringSetup.findOne = setupFind(setupDoc());
    HiringExam.findOne = jest.fn().mockResolvedValue(exam("ai_video"));
    const a2 = waiting(); Application.find = jest.fn().mockReturnValue(found([a2]));
    expect((await allocate()).status).toBe(200);
  });

  test("a job's own type beats the company type", async () => {
    HiringSetup.findOne = setupFind(setupDoc({ assessmentType: "technical", jobConfigs: { J1: { assessmentType: "ai_video" } } }));
    HiringExam.findOne = jest.fn().mockResolvedValue(exam("technical"));
    Application.find = jest.fn().mockReturnValue(found([waiting()]));
    expect((await allocate()).status).toBe(400);
    HiringExam.findOne = jest.fn().mockResolvedValue(exam("ai_video"));
    Application.find = jest.fn().mockReturnValue(found([waiting()]));
    expect((await allocate()).status).toBe(200);
  });

  test("'allocate to all' skips openings that need a different type, and says so when nobody is left", async () => {
    HiringSetup.findOne = setupFind(setupDoc({ jobConfigs: { J1: { assessmentType: "communication" } } }));
    HiringExam.findOne = jest.fn().mockResolvedValue(exam("technical"));
    Application.find = jest.fn().mockReturnValue(found([waiting()]));
    expect((await allocate({ applicationIds: undefined, all: true })).status).toBe(400);
  });
});

// ---------------------------------------------------------------- panel workload includes extra rounds
describe("panel workload counts extra-round candidates", () => {
  const PW = require("../utils/panelWorkload");
  const M1 = "64b000000000000000000c01";
  const inCustom = (over = {}) => mkApp({ stage: "custom", custom: { roundId: "r1", name: "Culture fit", assignedMemberIds: [M1], assignedMemberNames: ["Meena"] }, panelFeedback: [], ...over });
  const inTech = () => mkApp({ stage: "technical", technical: { assignedMemberIds: [M1] }, panelFeedback: [] }, { _id: "64b000000000000000000b02" });

  test("a member holding candidates in Technical, HR and an extra round is counted for all of them", () => {
    const hr = mkApp({ stage: "hr", hr: { assignedMemberId: M1 } });
    expect(PW.loadMap([inTech(), hr, inCustom(), mkApp({ stage: "exam" })])[M1]).toBe(3);
    expect(PW.workloadIds(mkApp({ stage: "approval", custom: { assignedMemberIds: [M1] } }))).toEqual([]);
  });

  test("feedback for the extra round is told apart from feedback for another extra round", () => {
    const a = inCustom({ panelFeedback: [{ memberId: M1, round: "custom", roundId: "other" }] });
    expect(PW.hasFeedback(a, M1)).toBe(false);
    a.hiring.panelFeedback.push({ memberId: M1, round: "custom", roundId: "r1" });
    expect(PW.hasFeedback(a, M1)).toBe(true);
  });

  test("the admin dashboard counts them as allocated and pending until feedback is given", async () => {
    const user = { _id: M1, name: "Meena", role: "panel_member", active: true, interviewLimit: 0 };
    CompanyUser.find = jest.fn().mockReturnValue({ lean: async () => [user] });
    const a = inCustom();
    Application.find = jest.fn().mockReturnValue({ populate: async () => [a, inTech()] });
    let res = await request(app).get("/api/company/hiring/members/dashboard");
    expect(res.status).toBe(200);
    expect(res.body.members[0]).toMatchObject({ allocated: 2, pendingFeedback: 2 });
    expect(res.body.candidates.find((c) => c.stage === "custom")).toMatchObject({ activeRound: "custom", activeRoundName: "Culture fit", pendingMembers: ["Meena"] });
    expect(res.body.totals.allocated).toBe(2);
    a.hiring.panelFeedback.push({ memberId: M1, round: "custom", roundId: "r1", recommendation: "advance" });
    res = await request(app).get("/api/company/hiring/members/dashboard");
    expect(res.body.members[0]).toMatchObject({ allocated: 2, pendingFeedback: 1 });
    expect(res.body.candidates.find((c) => c.stage === "custom").pendingMembers).toEqual([]);
  });

  test("an interviewer's limit covers extra-round candidates when choosing interviewers for another one", async () => {
    const member = { _id: M1, name: "Meena", role: "panel_member", active: true, interviewLimit: 1 };
    CompanyUser.findOne = jest.fn().mockResolvedValue(member);
    const target = inCustom({ custom: { roundId: "r2", name: "Culture fit" } });
    target.hiring.custom.assignedMemberIds = [];
    const holding = mkApp({ stage: "custom", custom: { roundId: "r1", assignedMemberIds: [M1] } }, { _id: "64b000000000000000000b09" });
    Application.find = jest.fn().mockImplementation((q) => (q["hiring.stage"] && q["hiring.stage"].$in ? { select: async () => [holding, target] } : found([target])));
    const res = await request(app).post(`/api/company/hiring/applications/${OID}/custom-assign`).send({ memberIds: [M1] });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/limit/);
    member.interviewLimit = 2;
    expect((await request(app).post(`/api/company/hiring/applications/${OID}/custom-assign`).send({ memberIds: [M1] })).status).toBe(200);
  });
});
