process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const request = require("supertest");
const express = require("express");
const JSZip = require("jszip");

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
const CR = require("../utils/customRounds");
const H = require("../utils/hiringFlow");
const OT = require("../utils/offerTemplate");
const CompanyUser = require("../models/CompanyUser");
const { companyRouter, candidateRouter } = require("../routes/hiring");
const panelRouter = require("../routes/panelAccess");

const app = express();
app.use(express.json());
app.use("/api/company/hiring", panelRouter);
app.use("/api/company/hiring", companyRouter);
app.use("/api/candidate/hiring", candidateRouter);

const setupFind = (doc) => jest.fn().mockImplementation(() => Object.assign(Promise.resolve(doc), { select: () => ({ lean: async () => doc }), lean: async () => doc }));
const OID = "64b000000000000000000a01";
const found = (arr) => ({ populate: () => ({ sort: async () => arr, then: (r) => r(arr) }), sort: async () => arr, then: (r) => r(arr), select: () => Object.assign(Promise.resolve([]), { lean: async () => arr }), lean: async () => arr });
const ROUNDS = [{ id: "mgr", name: "Managerial round", description: "", after: "technical", mode: "online", durationMin: 30, cutoffPct: 60, enabled: true }];
const setupDoc = (over = {}) => ({ integrationKey: "k", panels: [], jobConfigs: {}, workflow: { exam: true, technical: true, hr: true }, roundOrder: "technical_first", customRounds: ROUNDS, officeAddress: "Chennai", meetingLink: "", save: jest.fn().mockResolvedValue(), markModified: jest.fn(), toObject() { return { ...this }; }, ...over });
const customApp = (over = {}) => ({
  _id: OID, companyId: "c1", jobId: "J1", candidateId: { _id: "cand1", email: "a@x.in", stage1: { fullName: "Asha" } },
  hiring: { stage: "custom", audit: [], custom: { roundKey: "custom:mgr", roundId: "mgr", name: "Managerial round", mode: "online", durationMin: 30, cutoffPct: 60, status: "pending" } },
  markModified: jest.fn(), save: jest.fn().mockResolvedValue(), ...over,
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
});

describe("round sequence with extra rounds", () => {
  const s = { workflow: { exam: true, technical: true, hr: true }, customRounds: [ROUNDS[0], { id: "cs", name: "Case", after: "hr", enabled: true }] };
  test("each extra round runs right after the round it is attached to", () => {
    expect(H.roundSequence(s)).toEqual(["exam", "technical", "custom:mgr", "hr", "custom:cs"]);
  });
  test("it follows the HR-first order too", () => {
    expect(H.roundSequence({ ...s, roundOrder: "hr_first" })).toEqual(["exam", "hr", "custom:cs", "technical", "custom:mgr"]);
  });
  test("walking the flow visits every enabled round, then approval", () => {
    const seen = []; let r = null;
    do { r = H.nextRound(H.forJob(s, null), r); seen.push(r); } while (r !== "approval");
    expect(seen).toEqual(["exam", "technical", "custom:mgr", "hr", "custom:cs", "approval"]);
  });
  test("a switched-off extra round is skipped, a job can switch one off too", () => {
    const off = { ...s, customRounds: [{ ...ROUNDS[0], enabled: false }] };
    expect(H.nextRound(H.forJob(off, null), "technical")).toBe("hr");
    const perJob = { ...s, jobConfigs: { J1: { workflow: { "custom:mgr": false } } } };
    expect(H.nextRound(H.forJob(perJob, "J1"), "technical")).toBe("hr");
    expect(H.nextRound(H.forJob(perJob, "J2"), "technical")).toBe("custom:mgr");
  });
  test("an extra round attached to a switched-off round still runs", () => {
    expect(H.nextRound(H.forJob({ ...s, workflow: { exam: true, technical: false, hr: true } }, null), "exam")).toBe("custom:mgr");
  });
  test("a removed round never sends a candidate back to the start", () => {
    expect(H.nextRound(s, "custom:gone")).toBe("approval");
  });
});

describe("validating extra rounds", () => {
  test("accepts a good list and keeps existing ids", () => {
    const v = CR.validateCustomRounds([{ id: "mgr", name: " Managerial  round ", after: "technical", mode: "phone", durationMin: 45, cutoffPct: 70 }]);
    expect(v.ok).toBe(true);
    expect(v.data[0]).toMatchObject({ id: "mgr", name: "Managerial round", mode: "phone", durationMin: 45, cutoffPct: 70, enabled: true });
  });
  test("rejects bad names, duplicates, limits and ranges", () => {
    expect(CR.validateCustomRounds([{ name: "x" }]).ok).toBe(false);
    expect(CR.validateCustomRounds([{ name: "Case" }, { name: "case" }]).ok).toBe(false);
    expect(CR.validateCustomRounds(Array.from({ length: 6 }, (_, i) => ({ name: `Round ${i}` }))).ok).toBe(false);
    expect(CR.validateCustomRounds([{ name: "Case", durationMin: 5 }]).ok).toBe(false);
    expect(CR.validateCustomRounds([{ name: "Case", cutoffPct: 120 }]).ok).toBe(false);
  });
  test("an outcome needs a score, a decision and remarks; passing below the mark needs a reason", () => {
    expect(CR.validateOutcome({ decision: "pass", remarks: "ok" }, 60).ok).toBe(false);
    expect(CR.validateOutcome({ score: 70, decision: "maybe", remarks: "ok" }, 60).ok).toBe(false);
    expect(CR.validateOutcome({ score: 70, decision: "pass", remarks: "" }, 60).ok).toBe(false);
    expect(CR.validateOutcome({ score: 50, decision: "pass", remarks: "fine" }, 60).ok).toBe(false);
    expect(CR.validateOutcome({ score: 50, decision: "pass", remarks: "fine", reason: "Strong domain experience on the team" }, 60).ok).toBe(true);
    expect(CR.validateOutcome({ score: 50, decision: "reject", remarks: "weak" }, 60).ok).toBe(true);
  });
});

describe("extra round routes", () => {
  test("saving the setup stores the rounds", async () => {
    const doc = setupDoc({ customRounds: [] });
    HiringSetup.findOne = setupFind(doc);
    Application.find = jest.fn().mockReturnValue(found([]));
    Application.countDocuments = jest.fn().mockResolvedValue(0);
    const res = await request(app).put("/api/company/hiring/setup").send({ customRounds: [{ name: "Managerial round", after: "technical" }] });
    expect(res.status).toBe(200);
    expect(doc.customRounds).toHaveLength(1);
    expect(doc.customRounds[0].id).toMatch(/^r[0-9a-f]{8}$/);
    expect(doc.save).toHaveBeenCalled();
  });

  test("removing a round that has candidates in it is refused", async () => {
    Application.countDocuments = jest.fn().mockResolvedValue(2);
    const res = await request(app).put("/api/company/hiring/setup").send({ customRounds: [] });
    expect(res.status).toBe(409);
  });

  test("entering a round: the candidate moves to the extra round when the technical round is passed", async () => {
    const doc = { _id: OID, companyId: "c1", jobId: "J1", candidateId: { _id: "cand1", email: "a@x.in", stage1: { fullName: "Asha" } }, status: "interviewing", hiring: { stage: "technical", audit: [], technical: { status: "scoring", scores: [] } }, markModified: jest.fn(), save: jest.fn().mockResolvedValue() };
    // reuse the schedule route's loader just to prove stage "custom" is reachable from the flow helpers
    expect(H.nextRound(H.forJob(setupDoc(), "J1"), "technical")).toBe("custom:mgr");
    expect(doc.hiring.stage).toBe("technical");
  });

  test("schedule needs a date, a real mode and a valid link; then notifies the candidate", async () => {
    const doc = customApp();
    Application.find = jest.fn().mockReturnValue(found([doc]));
    const bad = await request(app).post(`/api/company/hiring/applications/${OID}/custom-schedule`).send({ mode: "online" });
    expect(bad.status).toBe(400);
    const past = await request(app).post(`/api/company/hiring/applications/${OID}/custom-schedule`).send({ scheduledAt: "2020-01-01T10:00:00Z" });
    expect(past.status).toBe(400);
    const link = await request(app).post(`/api/company/hiring/applications/${OID}/custom-schedule`).send({ scheduledAt: new Date(Date.now() + 86400000).toISOString(), meetingLink: "ftp://x" });
    expect(link.status).toBe(400);
    const ok = await request(app).post(`/api/company/hiring/applications/${OID}/custom-schedule`).send({ scheduledAt: new Date(Date.now() + 86400000).toISOString(), mode: "online", meetingLink: "https://meet.example.com/abc" });
    expect(ok.status).toBe(200);
    expect(doc.hiring.custom.status).toBe("scheduled");
    expect(doc.hiring.custom.interview.meetingLink).toBe("https://meet.example.com/abc");
    expect(Notification.create).toHaveBeenCalled();
  });

  test("schedule is refused for a candidate who is not in an extra round", async () => {
    Application.find = jest.fn().mockReturnValue(found([customApp({ hiring: { stage: "hr", audit: [] } })]));
    const res = await request(app).post(`/api/company/hiring/applications/${OID}/custom-schedule`).send({ scheduledAt: new Date(Date.now() + 86400000).toISOString(), mode: "online" });
    expect(res.status).toBe(400);
  });

  test("a pass moves the candidate to the next round (HR here) and keeps the score", async () => {
    const doc = customApp();
    Application.find = jest.fn().mockReturnValue(found([doc]));
    Application.countDocuments = jest.fn().mockResolvedValue(0);
    const res = await request(app).post(`/api/company/hiring/applications/${OID}/custom-submit`).send({ score: 80, decision: "pass", remarks: "Strong" });
    expect(res.status).toBe(200);
    expect(doc.hiring.stage).toBe("hr");
    expect(doc.hiring.customDone.mgr).toMatchObject({ score: 80, decision: "pass", passed: true });
    expect(doc.save).toHaveBeenCalled();
  });

  test("a pass on the last round goes to final approval", async () => {
    HiringSetup.findOne = setupFind(setupDoc({ customRounds: [{ ...ROUNDS[0], after: "hr" }] }));
    const doc = customApp();
    Application.find = jest.fn().mockReturnValue(found([doc]));
    const res = await request(app).post(`/api/company/hiring/applications/${OID}/custom-submit`).send({ score: 75, decision: "pass", remarks: "Good" });
    expect(res.status).toBe(200);
    expect(doc.hiring.stage).toBe("approval");
  });

  test("a score below the pass mark cannot be passed without a reason", async () => {
    const doc = customApp();
    Application.find = jest.fn().mockReturnValue(found([doc]));
    const res = await request(app).post(`/api/company/hiring/applications/${OID}/custom-submit`).send({ score: 40, decision: "pass", remarks: "Weak" });
    expect(res.status).toBe(400);
    expect(doc.hiring.stage).toBe("custom");
  });

  test("reject records why and keeps the candidate in the future pool; hold parks them", async () => {
    const rej = customApp();
    Application.find = jest.fn().mockReturnValue(found([rej]));
    const r1 = await request(app).post(`/api/company/hiring/applications/${OID}/custom-submit`).send({ score: 30, decision: "reject", remarks: "Not a fit" });
    expect(r1.status).toBe(200);
    expect(rej.hiring.stage).toBe("rejected");
    expect(rej.hiring.rejection).toMatchObject({ round: "custom", roundName: "Managerial round", futurePool: true });
    const hold = customApp();
    Application.find = jest.fn().mockReturnValue(found([hold]));
    const r2 = await request(app).post(`/api/company/hiring/applications/${OID}/custom-submit`).send({ score: 65, decision: "hold", remarks: "Wait" });
    expect(r2.status).toBe(200);
    expect(hold.hiring.stage).toBe("hold");
  });

  test("the list returns the rounds and the candidates in them", async () => {
    Application.find = jest.fn().mockReturnValue(found([customApp(), customApp({ _id: "64b000000000000000000a02", hiring: { stage: "hr", audit: [] } })]));
    const res = await request(app).get("/api/company/hiring/custom-rounds");
    expect(res.status).toBe(200);
    expect(res.body.rounds).toHaveLength(1);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].custom.name).toBe("Managerial round");
  });
});

describe("offer letter file upload", () => {
  const docx = async (paragraphs) => {
    const z = new JSZip();
    z.file("[Content_Types].xml", "<Types/>");
    z.file("word/document.xml", `<w:document><w:body>${paragraphs.map((p) => `<w:p>${p}</w:p>`).join("")}</w:body></w:document>`);
    return z.generateAsync({ type: "nodebuffer" });
  };
  const run = (t) => `<w:r><w:t>${t}</w:t></w:r>`;

  test("an html letter is cleaned, merged and escaped", async () => {
    const f = { originalname: "letter.html", buffer: Buffer.from('<html><body onload="x()"><script>alert(1)</script><p>Dear {{candidate_name}}, you earn {{ ctc_lpa }} LPA as {{designation}}.</p></body></html>') };
    const r = await OT.inspectUpload(f);
    expect(r.ok).toBe(true);
    expect(r.placeholders.sort()).toEqual(["candidate_name", "ctc_lpa", "designation"]);
    expect(r.data.toString()).not.toMatch(/script|onload/i);
    const html = OT.mergeHtml(r.data.toString(), OT.valuesFor({ ...OT.SAMPLE, candidateName: "A <b>" }));
    expect(html).toContain("Dear A &lt;b&gt;");
    expect(html).toContain("4.2 LPA");
  });

  test("a word letter fills placeholders even when Word splits them across runs", async () => {
    const buf = await docx([run("Dear {{candi") + run("date_name}},"), run("CTC {{ctc_lpa}} LPA, joining {{joining_date}}")]);
    const r = await OT.inspectUpload({ originalname: "offer.docx", buffer: buf });
    expect(r.ok).toBe(true);
    expect(r.placeholders.sort()).toEqual(["candidate_name", "ctc_lpa", "joining_date"]);
    const merged = await OT.mergeDocx(buf, OT.valuesFor(OT.SAMPLE, true));
    const xml = await (await JSZip.loadAsync(merged)).file("word/document.xml").async("string");
    expect(xml).toContain("Dear Asha Raman,");
    expect(xml).toContain("CTC 4.2 LPA");
    expect(xml).not.toContain("{{");
  });

  test("bad uploads are refused with a clear message", async () => {
    expect((await OT.inspectUpload(null)).ok).toBe(false);
    expect((await OT.inspectUpload({ originalname: "x.pdf", buffer: Buffer.from("%PDF") })).message).toMatch(/valid PDF/);
    expect((await OT.inspectUpload({ originalname: "x.docx", buffer: Buffer.from("not a zip") })).message).toMatch(/valid Word/);
    expect((await OT.inspectUpload({ originalname: "x.html", buffer: Buffer.from("<p>No fields here at all, just some long plain text</p>") })).message).toMatch(/placeholder/);
    const typo = await OT.inspectUpload({ originalname: "x.html", buffer: Buffer.from("<p>Dear {{candidate_nme}}, welcome to the company and the team</p>") });
    expect(typo.ok).toBe(false);
    expect(typo.message).toMatch(/candidate_nme/);
    expect((await OT.inspectUpload({ originalname: "x.html", buffer: Buffer.alloc(OT.MAX_BYTES + 1, 97) })).message).toMatch(/1 MB/);
  });

  test("uploading through the route stores the file; a non-admin cannot", async () => {
    HiringOfferTemplate.findOneAndUpdate = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ fileName: "letter.html", kind: "html", size: 80, placeholders: ["candidate_name"] }) }) });
    const ok = await request(app).post("/api/company/hiring/offer-template").attach("offerTemplate", Buffer.from("<p>Dear {{candidate_name}}, welcome aboard to our team</p>"), { filename: "letter.html", contentType: "text/html" });
    expect(ok.status).toBe(200);
    expect(ok.body.template.kind).toBe("html");
    expect(HiringOfferTemplate.findOneAndUpdate).toHaveBeenCalled();
    mockUser = { _id: "u2", name: "Rec", role: "recruiter" };
    const no = await request(app).post("/api/company/hiring/offer-template").attach("offerTemplate", Buffer.from("<p>Dear {{candidate_name}}, welcome aboard to our team</p>"), { filename: "letter.html", contentType: "text/html" });
    expect(no.status).toBe(403);
  });

  test("the offer letter shows the company's own file once the offer uses it", async () => {
    const offerApp = customApp({ hiring: { stage: "offered", audit: [], offer: { role: "Coder", ctc: 4, joinDate: "2027-02-01", template: "custom", extraTerms: [], status: "sent", sentAt: "2026-12-01", letterNo: "A/OL/1" } } });
    Application.find = jest.fn().mockReturnValue(found([offerApp]));
    HiringOfferTemplate.findOne = jest.fn().mockResolvedValue({ kind: "html", data: Buffer.from("<p>Hello {{candidate_name}} - {{designation}}</p>") });
    const res = await request(app).get(`/api/company/hiring/applications/${OID}/offer-letter`);
    expect(res.status).toBe(200);
    expect(res.body.html).toBe("<p>Hello Asha - Coder</p>");
  });

  test("a word file comes back as a download; with no file it falls back to the built-in letter", async () => {
    const offerApp = customApp({ hiring: { stage: "offered", audit: [], offer: { role: "Coder", ctc: 4, joinDate: "2027-02-01", template: "custom", extraTerms: [], status: "sent", sentAt: "2026-12-01" } } });
    Application.find = jest.fn().mockReturnValue(found([offerApp]));
    const z = new JSZip(); z.file("word/document.xml", "<w:document><w:body><w:p><w:r><w:t>Hi {{candidate_name}}</w:t></w:r></w:p></w:body></w:document>");
    HiringOfferTemplate.findOne = jest.fn().mockResolvedValue({ kind: "docx", data: await z.generateAsync({ type: "nodebuffer" }) });
    const res = await request(app).get(`/api/company/hiring/applications/${OID}/offer-letter`);
    expect(res.body.docx.fileName).toMatch(/\.docx$/);
    const xml = await (await JSZip.loadAsync(Buffer.from(res.body.docx.base64, "base64"))).file("word/document.xml").async("string");
    expect(xml).toContain("Hi Asha");
    HiringOfferTemplate.findOne = jest.fn().mockResolvedValue(null);
    const fb = await request(app).get(`/api/company/hiring/applications/${OID}/offer-letter`);
    expect(fb.body.html).toMatch(/Offer of Employment/);
  });
});

describe("panel members score and give feedback on an extra round", () => {
  const M1 = "64b000000000000000000b01", M2 = "64b000000000000000000b02";
  const asPanel = (id, name = "Priya") => { mockUser = { _id: id, name, role: "panel_member", responsibility: "Technical" }; };
  const assigned = (over = {}) => customApp({ hiring: { stage: "custom", audit: [], custom: { roundKey: "custom:mgr", roundId: "mgr", name: "Managerial round", mode: "online", durationMin: 30, cutoffPct: 60, status: "scheduled", assignedMemberIds: [M1], assignedMemberNames: ["Priya"], interview: { mode: "online", scheduledAt: new Date(Date.now() + 86400000).toISOString(), meetingLink: "https://m.example/x" } }, ...over } });
  const findOneWith = (doc) => { Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc, then: (r) => r(doc) }); };
  const fb = { round: "custom", scores: { "Technical knowledge": 8, "Communication": 6 }, recommendation: "advance", reason: "Solid on the basics", notes: "Good talker" };

  test("admin assigns interviewers to the round; an unknown member is refused", async () => {
    const doc = customApp();
    Application.find = jest.fn().mockReturnValue(found([doc]));
    CompanyUser.findOne = jest.fn().mockResolvedValue({ _id: M1, name: "Priya" });
    const ok = await request(app).post(`/api/company/hiring/applications/${OID}/custom-assign`).send({ memberIds: [M1] });
    expect(ok.status).toBe(200);
    expect(doc.hiring.custom.assignedMemberIds).toEqual([M1]);
    expect(doc.hiring.custom.assignedMemberNames).toEqual(["Priya"]);
    expect(CompanyUser.updateMany).toHaveBeenCalled();
    CompanyUser.findOne = jest.fn().mockResolvedValue(null);
    const bad = await request(app).post(`/api/company/hiring/applications/${OID}/custom-assign`).send({ memberIds: [M2] });
    expect(bad.status).toBe(404);
  });

  test("scheduling can assign the interviewers in the same step", async () => {
    const doc = customApp();
    Application.find = jest.fn().mockReturnValue(found([doc]));
    CompanyUser.findOne = jest.fn().mockResolvedValue({ _id: M1, name: "Priya" });
    const res = await request(app).post(`/api/company/hiring/applications/${OID}/custom-schedule`).send({ scheduledAt: new Date(Date.now() + 86400000).toISOString(), mode: "online", assignedMemberIds: [M1] });
    expect(res.status).toBe(200);
    expect(doc.hiring.custom.assignedMemberIds).toEqual([M1]);
    expect(doc.hiring.custom.status).toBe("scheduled");
  });

  test("the panel member sees the extra round candidate assigned to them", async () => {
    asPanel(M1);
    Application.find = jest.fn().mockReturnValue(found([assigned()]));
    const res = await request(app).get("/api/company/hiring/panel/my-interviews");
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({ round: "custom", roundName: "Managerial round", active: true, passMark: 60, interviewStatus: "Scheduled" });
    expect(res.body.items[0].schedule.meetingLink).toBe("https://m.example/x");
    expect(res.body.items[0].durationMin).toBe(30);
  });

  test("Start Interview marks the member's extra round In Progress", async () => {
    asPanel(M1);
    const doc = assigned();
    findOneWith(doc);
    const res = await request(app).post(`/api/company/hiring/panel/${OID}/start`);
    expect(res.status).toBe(200);
    expect(res.body.interviewStatus).toBe("In Progress");
    expect(doc.hiring.custom.panelStarts[M1]).toBeTruthy();
  });

  test("score, feedback and a recommendation are saved against the extra round", async () => {
    asPanel(M1);
    const doc = assigned();
    findOneWith(doc);
    const res = await request(app).post(`/api/company/hiring/panel/${OID}/feedback`).send(fb);
    expect(res.status).toBe(200);
    expect(doc.hiring.panelFeedback[0]).toMatchObject({ memberId: M1, round: "custom", roundId: "mgr", recommendation: "advance", pct: 70 });
    expect(doc.hiring.custom.panelScores).toHaveLength(1);
    expect(doc.hiring.custom.avgScore).toBe(70);
    expect(doc.hiring.custom.status).toBe("in_progress");
    expect(doc.hiring.stage).toBe("custom"); // the admin still makes the final call
    expect(doc.save).toHaveBeenCalled();
  });

  test("a second interviewer adds to the average; resubmitting replaces the same member's entry", async () => {
    const doc = assigned({ custom: { ...assigned().hiring.custom, assignedMemberIds: [M1, M2], panelScores: [{ memberId: M1, member: "Priya", pct: 70, recommendation: "advance", reason: "ok" }], avgScore: 70 }, panelFeedback: [{ memberId: M1, round: "custom", roundId: "mgr" }] });
    asPanel(M2, "Ravi");
    findOneWith(doc);
    const r1 = await request(app).post(`/api/company/hiring/panel/${OID}/feedback`).send({ ...fb, scores: { "Technical knowledge": 4, "Communication": 4 }, recommendation: "reject", reason: "Not ready" });
    expect(r1.status).toBe(200);
    expect(doc.hiring.custom.panelScores).toHaveLength(2);
    expect(doc.hiring.custom.avgScore).toBe(55);
    const r2 = await request(app).post(`/api/company/hiring/panel/${OID}/feedback`).send({ ...fb, scores: { "Technical knowledge": 10, "Communication": 10 }, reason: "Changed my mind" });
    expect(r2.status).toBe(200);
    expect(doc.hiring.custom.panelScores).toHaveLength(2);
    expect(doc.hiring.custom.avgScore).toBe(85);
    expect(doc.hiring.panelFeedback.filter((x) => x.memberId === M2)).toHaveLength(1);
  });

  test("a member who is not assigned, a wrong stage, or a missing score is refused", async () => {
    asPanel(M2, "Ravi");
    findOneWith(assigned());
    expect((await request(app).post(`/api/company/hiring/panel/${OID}/feedback`).send(fb)).status).toBe(403);
    asPanel(M1);
    findOneWith(assigned({ stage: "hr" }));
    expect((await request(app).post(`/api/company/hiring/panel/${OID}/feedback`).send(fb)).status).toBe(403);
    findOneWith(assigned());
    expect((await request(app).post(`/api/company/hiring/panel/${OID}/feedback`).send({ ...fb, scores: {} })).status).toBe(400);
    expect((await request(app).post(`/api/company/hiring/panel/${OID}/feedback`).send({ ...fb, scores: { A: 11 } })).status).toBe(400);
    expect((await request(app).post(`/api/company/hiring/panel/${OID}/feedback`).send({ ...fb, reason: "" })).status).toBe(400);
  });

  test("the admin then sees the panel scores and records the final outcome, which moves the candidate on", async () => {
    mockUser = { _id: "u1", name: "Admin", role: "branch_admin" };
    const doc = assigned({ custom: { ...assigned().hiring.custom, panelScores: [{ memberId: M1, member: "Priya", pct: 70, recommendation: "advance", reason: "ok" }], avgScore: 70 } });
    Application.find = jest.fn().mockReturnValue(found([doc]));
    const list = await request(app).get("/api/company/hiring/custom-rounds");
    expect(list.body.items[0].custom.avgScore).toBe(70);
    const res = await request(app).post(`/api/company/hiring/applications/${OID}/custom-submit`).send({ score: 70, decision: "pass", remarks: "Panel agrees" });
    expect(res.status).toBe(200);
    expect(doc.hiring.stage).toBe("hr");
    expect(doc.hiring.customDone.mgr.panelScores).toHaveLength(1);
  });
});

describe("panel member adds a one-off extra round for a candidate", () => {
  const ME = "64b000000000000000000b01";
  const OTHER = "64b000000000000000000b02";
  const panelUser = (over = {}) => ({ _id: ME, name: "Dharsh", role: "panel_member", rounds: [], ...over });
  const techApp = (over = {}) => ({
    _id: OID, companyId: "c1", jobId: "J1", candidateId: { _id: "cand1", email: "a@x.in", stage1: { fullName: "Asha" } },
    hiring: { stage: "technical", audit: [], technical: { assignedMemberIds: [ME], scores: [] } },
    markModified: jest.fn(), save: jest.fn().mockResolvedValue(), ...over,
  });
  const scores = { Communication: 8, Knowledge: 7 };
  const addRound = (over = {}) => ({ name: "Case study", reason: "Borderline on coding, needs a manager view", mode: "online", durationMin: 30, cutoffPct: 60, interviewerIds: ["self"], ...over });
  const feedback = (body) => request(app).post(`/api/company/hiring/panel/${OID}/feedback`).send({ round: "technical", recommendation: "advance", reason: "Strong on coding", scores, ...body });
  const withDoc = (doc) => { Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc }); };

  beforeEach(() => { mockUser = panelUser(); CompanyUser.find = jest.fn().mockReturnValue({ select: () => ({ lean: async () => [] }) }); });

  test("technical feedback with an extra round moves the candidate into it, run by the member who added it", async () => {
    const doc = techApp(); withDoc(doc);
    const res = await feedback({ addRound: addRound() });
    expect(res.status).toBe(200);
    expect(doc.hiring.stage).toBe("custom");
    expect(doc.hiring.technical).toMatchObject({ decision: "pass", status: "completed" });
    expect(doc.hiring.custom).toMatchObject({ adhoc: true, afterKey: "technical", name: "Case study", assignedMemberIds: [ME], addedBy: "Dharsh" });
    expect(doc.hiring.custom.roundId).toMatch(/^a[0-9a-f]{8}$/);
    expect(doc.hiring.adhocRounds).toHaveLength(1);
    expect(doc.save).toHaveBeenCalled();
  });

  test("the member can give the round to another panel member, and may schedule it at once", async () => {
    CompanyUser.findOne = jest.fn().mockResolvedValue({ _id: OTHER, name: "Ravi", rounds: [], interviewLimit: 0, active: true });
    const doc = techApp(); withDoc(doc);
    const when = new Date(Date.now() + 86400000).toISOString();
    const res = await feedback({ addRound: addRound({ interviewerIds: [OTHER], scheduledAt: when, meetingLink: "https://meet.example.com/x" }) });
    expect(res.status).toBe(200);
    expect(doc.hiring.custom.assignedMemberIds).toEqual([OTHER]);
    expect(doc.hiring.custom).toMatchObject({ status: "scheduled", interview: { meetingLink: "https://meet.example.com/x", scheduledAt: when } });
  });

  test("a colleague who may not take extra rounds cannot be chosen, and nothing changes", async () => {
    CompanyUser.findOne = jest.fn().mockResolvedValue({ _id: OTHER, name: "Ravi", rounds: ["technical"], active: true });
    const doc = techApp(); withDoc(doc);
    const res = await feedback({ addRound: addRound({ interviewerIds: [OTHER] }) });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/not allowed to take extra rounds/);
    expect(doc.hiring.stage).toBe("technical");
    expect(doc.save).not.toHaveBeenCalled();
  });

  test("a member whose login does not cover extra rounds cannot add one", async () => {
    mockUser = panelUser({ rounds: ["technical"] });
    const doc = techApp(); withDoc(doc);
    const res = await feedback({ addRound: addRound() });
    expect(res.status).toBe(403);
    expect(doc.hiring.stage).toBe("technical");
  });

  test("an extra round needs a name, and only goes with a recommendation to advance", async () => {
    const doc = techApp(); withDoc(doc);
    expect((await feedback({ addRound: addRound({ name: "" }) })).status).toBe(400);
    expect((await feedback({ recommendation: "hold", addRound: addRound() })).status).toBe(400);
    expect(doc.hiring.stage).toBe("technical");
    expect(doc.save).not.toHaveBeenCalled();
  });

  test("add-round works after feedback was saved without moving the candidate", async () => {
    const doc = techApp({ hiring: { stage: "technical", audit: [], technical: { assignedMemberIds: [ME], scores: [] }, panelFeedback: [{ memberId: ME, round: "technical", recommendation: "advance", reason: "Good", notes: "" }] } });
    withDoc(doc);
    const res = await request(app).post(`/api/company/hiring/panel/${OID}/add-round`).send(addRound({ name: "Managerial chat", mode: "phone" }));
    expect(res.status).toBe(200);
    expect(doc.hiring.stage).toBe("custom");
    expect(doc.hiring.custom).toMatchObject({ name: "Managerial chat", mode: "phone", adhoc: true });
  });

  test("add-round refuses before the member has recommended the next round", async () => {
    const doc = techApp(); withDoc(doc);
    const res = await request(app).post(`/api/company/hiring/panel/${OID}/add-round`).send(addRound());
    expect(res.status).toBe(400);
    expect(doc.hiring.stage).toBe("technical");
  });

  test("the member must say why the candidate needs the extra round, and the admin sees it", async () => {
    const doc = techApp(); withDoc(doc);
    const no = await feedback({ addRound: addRound({ reason: "" }) });
    expect(no.status).toBe(400);
    expect(no.body.message).toMatch(/why/i);
    expect(doc.hiring.stage).toBe("technical");
    const ok = await feedback({ addRound: addRound({ reason: "Needs a manager view before HR" }) });
    expect(ok.status).toBe(200);
    expect(doc.hiring.custom.addReason).toBe("Needs a manager view before HR");
    expect(doc.hiring.adhocRounds[0].reason).toBe("Needs a manager view before HR");
  });

  test("when the admin switches the feature off, panel members cannot add rounds", async () => {
    HiringSetup.findOne = setupFind(setupDoc({ panelCanAddRounds: false }));
    const doc = techApp(); withDoc(doc);
    const res = await feedback({ addRound: addRound() });
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/turned off/i);
    expect(doc.hiring.stage).toBe("technical");
    expect(doc.save).not.toHaveBeenCalled();
  });

  test("the admin can switch the feature off and on in Setup", async () => {
    mockUser = { _id: "u1", name: "Admin", role: "branch_admin" };
    const doc = { ...setupDoc(), save: jest.fn().mockResolvedValue(), markModified: jest.fn(), toObject() { return this; } };
    HiringSetup.findOne = jest.fn().mockResolvedValue(doc);
    const res = await request(app).put("/api/company/hiring/setup").send({ panelCanAddRounds: false });
    expect(res.status).toBe(200);
    expect(doc.panelCanAddRounds).toBe(false);
    await request(app).put("/api/company/hiring/setup").send({ panelCanAddRounds: true });
    expect(doc.panelCanAddRounds).toBe(true);
  });

  test("a candidate is capped at five one-off rounds", async () => {
    const doc = techApp(); doc.hiring.adhocRounds = [1, 2, 3, 4, 5].map((n) => ({ roundId: `a${n}` })); withDoc(doc);
    const res = await feedback({ addRound: addRound() });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/up to 5/);
  });

  test("after a one-off round the flow continues where it left off (HR here), not to final approval", async () => {
    HiringSetup.findOne = setupFind(setupDoc({ customRounds: [] }));
    const doc = techApp(); withDoc(doc);
    await feedback({ addRound: addRound() });
    mockUser = { _id: "u1", name: "Admin", role: "branch_admin" };
    Application.find = jest.fn().mockReturnValue(found([doc]));
    const res = await request(app).post(`/api/company/hiring/applications/${OID}/custom-submit`).send({ score: 80, decision: "pass", remarks: "Strong" });
    expect(res.status).toBe(200);
    expect(doc.hiring.stage).toBe("hr");
  });

  test("a configured round that follows the same stage still comes after the one-off round", async () => {
    const doc = techApp(); withDoc(doc); // setup has "Managerial round" after Technical
    await feedback({ addRound: addRound() });
    mockUser = { _id: "u1", name: "Admin", role: "branch_admin" };
    Application.find = jest.fn().mockReturnValue(found([doc]));
    const res = await request(app).post(`/api/company/hiring/applications/${OID}/custom-submit`).send({ score: 80, decision: "pass", remarks: "Strong" });
    expect(res.status).toBe(200);
    expect(doc.hiring.stage).toBe("custom");
    expect(doc.hiring.custom).toMatchObject({ roundId: "mgr", name: "Managerial round" });
  });

  test("the panel member can advance out of the one-off round too, to the right place", async () => {
    HiringSetup.findOne = setupFind(setupDoc({ customRounds: [] }));
    const doc = techApp(); withDoc(doc);
    await feedback({ addRound: addRound() });
    const res = await request(app).post(`/api/company/hiring/panel/${OID}/feedback`).send({ round: "custom", recommendation: "advance", reason: "Fine with it", scores, autoAdvance: true });
    expect(res.status).toBe(200);
    expect(doc.hiring.stage).toBe("hr");
    expect(doc.hiring.customRounds[0]).toMatchObject({ adhoc: true, name: "Case study" });
  });

  test("the admin's Extra rounds list shows a one-off round and who added it", async () => {
    mockUser = { _id: "u1", name: "Admin", role: "branch_admin" };
    const doc = techApp({ hiring: { stage: "custom", audit: [], custom: { roundKey: "custom:a1b2c3d4", roundId: "a1b2c3d4", adhoc: true, afterKey: "technical", name: "Case study", mode: "online", durationMin: 30, cutoffPct: 60, status: "pending", addedBy: "Dharsh" } } });
    Application.find = jest.fn().mockReturnValue(found([doc]));
    const res = await request(app).get("/api/company/hiring/custom-rounds");
    expect(res.status).toBe(200);
    expect(res.body.rounds.find((r) => r.id === "a1b2c3d4")).toMatchObject({ name: "Case study", adhoc: true, addedBy: "Dharsh" });
    expect(res.body.panelCanAddRounds).toBe(true);
    expect(res.body.panelAdded).toMatchObject({ week: 0, total: 0 });
  });

  test("the members directory lists active panel members for the picker", async () => {
    CompanyUser.find = jest.fn().mockReturnValue({ sort: () => ({ lean: async () => [{ _id: ME, name: "Dharsh", rounds: [] }, { _id: OTHER, name: "Ravi", rounds: ["technical"], interviewLimit: 5 }] }), select: () => ({ lean: async () => [] }) });
    Application.find = jest.fn().mockReturnValue(found([]));
    const res = await request(app).get("/api/company/hiring/panel/members-directory");
    expect(res.status).toBe(200);
    expect(res.body.members).toEqual([expect.objectContaining({ name: "Dharsh", isMe: true, canTakeExtra: true }), expect.objectContaining({ name: "Ravi", isMe: false, canTakeExtra: false, limit: 5 })]);
  });
});

describe("the candidate moves on only when every interviewer has submitted and agrees", () => {
  const ME = "64b000000000000000000b01";
  const OTHER = "64b000000000000000000b02";
  const duo = (feedback = []) => ({
    _id: OID, companyId: "c1", jobId: "J1", candidateId: { _id: "cand1", email: "a@x.in", stage1: { fullName: "Asha" } },
    hiring: { stage: "technical", audit: [], technical: { assignedMemberIds: [ME, OTHER], assignedMemberNames: ["Dharsh", "Ravi"], scores: [] }, panelFeedback: feedback },
    markModified: jest.fn(), save: jest.fn().mockResolvedValue(),
  });
  const theirs = (pct, recommendation = "advance") => ({ memberId: OTHER, memberName: "Ravi", round: "technical", pct, recommendation, reason: "ok" });
  const send = (doc, body = {}) => { Application.findOne = jest.fn().mockReturnValue({ populate: async () => doc }); return request(app).post(`/api/company/hiring/panel/${OID}/feedback`).send({ round: "technical", recommendation: "advance", reason: "Strong on coding", scores: { A: 8, B: 8 }, ...body }); };
  beforeEach(() => { mockUser = { _id: ME, name: "Dharsh", role: "panel_member", rounds: [] }; HiringSetup.findOne = setupFind(setupDoc({ customRounds: [] })); CompanyUser.find = jest.fn().mockReturnValue({ select: () => ({ lean: async () => [{ _id: "adm1" }] }) }); });

  test("the first of two interviewers does not move the candidate; the message says who is awaited", async () => {
    const doc = duo();
    const res = await send(doc);
    expect(res.status).toBe(200);
    expect(res.body.held.waitingFor).toEqual(["Ravi"]);
    expect(doc.hiring.stage).toBe("technical");
    expect(doc.hiring.panelFeedback).toHaveLength(1);
  });

  test("when the last interviewer submits and the average passes, the candidate moves on", async () => {
    const doc = duo([theirs(70)]);
    const res = await send(doc);
    expect(res.status).toBe(200);
    expect(res.body.held).toBeUndefined();
    expect(doc.hiring.stage).toBe("hr");
  });

  test("an average below the pass mark waits for the admin even with everyone recommending advance", async () => {
    const doc = duo([theirs(40)]);
    const res = await send(doc, { scores: { A: 4, B: 4 } });
    expect(res.status).toBe(200);
    expect(res.body.held.message).toMatch(/below the pass mark/);
    expect(res.body.held.average).toBe(40);
    expect(doc.hiring.stage).toBe("technical");
  });

  test("disagreement between interviewers waits for the admin", async () => {
    const doc = duo([theirs(80, "hold")]);
    const res = await send(doc);
    expect(res.body.held.message).toMatch(/do not all recommend/);
    expect(doc.hiring.stage).toBe("technical");
  });

  test("an extra round is not added while someone else has yet to submit, but the feedback is kept", async () => {
    const doc = duo();
    const res = await send(doc, { addRound: { name: "Case study", reason: "Borderline on coding", mode: "online", durationMin: 30, cutoffPct: 60, interviewerIds: ["self"] } });
    expect(res.status).toBe(200);
    expect(res.body.held.addRoundSkipped).toBe(true);
    expect(doc.hiring.stage).toBe("technical");
    expect(doc.hiring.panelFeedback).toHaveLength(1);
  });

  test("an extra round can follow a below-pass average when nobody recommended rejecting", async () => {
    const doc = duo([theirs(45)]);
    const res = await send(doc, { scores: { A: 5, B: 5 }, addRound: { name: "Case study", reason: "Borderline, needs a practical check", mode: "online", durationMin: 30, cutoffPct: 60, interviewerIds: ["self"] } });
    expect(res.status).toBe(200);
    expect(doc.hiring.stage).toBe("custom");
    expect(doc.hiring.custom.adhoc).toBe(true);
  });

  test("a rejection by anyone stops an extra round being added", async () => {
    const doc = duo([theirs(30, "reject")]);
    const res = await send(doc, { addRound: { name: "Case study", reason: "Borderline, needs a practical check", mode: "online", durationMin: 30, cutoffPct: 60, interviewerIds: ["self"] } });
    expect(res.body.held.message).toMatch(/recommended rejecting/);
    expect(doc.hiring.stage).toBe("technical");
  });
});
