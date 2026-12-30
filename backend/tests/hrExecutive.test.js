// HR executive logins: allocation (auto / suggest-and-confirm / manual), HR-only scope, and the offer approval flow (HR drafts, admin approves, HR sends).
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
let mockUser = { _id: "64b000000000000000000b01", name: "Admin", role: "branch_admin" };
jest.mock("../middleware/auth", () => ({
  requireCompanyAuth: (req, res, next) => { req.companyId = "c1"; req.companyUser = mockUser; next(); },
  requireAuth: (req, res, next) => { req.candidateId = "cand1"; next(); },
  signToken: () => "t",
}));

const Application = require("../models/Application");
const HiringSetup = require("../models/HiringSetup");
const HiringExam = require("../models/HiringExam");
const Company = require("../models/Company");
const CompanyUser = require("../models/CompanyUser");
const Notification = require("../models/Notification");
const Job = require("../models/Job");
const HRA = require("../utils/hrAllocation");
const { companyRouter } = require("../routes/hiring");
const panelRouter = require("../routes/panelAccess");

const app = express();
app.use(express.json());
app.use("/api/company/hiring", panelRouter);
app.use("/api/company/hiring", companyRouter);

const ADMIN = "64b000000000000000000b01";
const HR1 = "64b000000000000000000d01"; // Coimbatore, billing
const HR2 = "64b000000000000000000d02"; // Chennai
const APP1 = "64b000000000000000000a01";
const APP2 = "64b000000000000000000a02";
const TECH = "64b000000000000000000c01";

const hr1 = { _id: HR1, name: "Dharsin", role: "hr_member", city: "Coimbatore", expertise: "billing", interviewLimit: 0, active: true };
const hr2 = { _id: HR2, name: "Meena", role: "hr_member", city: "Chennai", expertise: "coding", interviewLimit: 0, active: true };
const cand = (city = "Coimbatore", name = "Asha") => ({ _id: "cand1", email: "a@x.in", stage1: { fullName: name, city }, stage2: { specialty: "Medical billing" } });
const mkApp = (id, hiring, over = {}) => ({
  _id: id, companyId: "c1", jobId: "J1", candidateId: cand(), hiring: { audit: [], ...hiring },
  markModified: jest.fn(), save: jest.fn().mockResolvedValue(), ...over,
});
// Application.find(...) serves both loadApps (populate/sort) and the HR load count (select)
const found = (arr, loadRows = []) => ({ populate: () => ({ sort: async () => arr }), sort: async () => arr, select: () => Object.assign(Promise.resolve(loadRows), { lean: async () => loadRows }) });
const setupDoc = (over = {}) => ({
  hrs: [], panels: [], jobConfigs: {}, workflow: { exam: true, technical: true, hr: true }, roundOrder: "exam_first", customRounds: [], hrAllocMode: "confirm",
  hrCutoffPct: 60, markModified: jest.fn(), save: jest.fn().mockResolvedValue(), toObject() { return { ...this }; }, ...over,
});
const setupFind = (doc) => jest.fn().mockImplementation(() => Object.assign(Promise.resolve(doc), { select: () => ({ lean: async () => doc }), lean: async () => doc }));
const logins = (arr) => { CompanyUser.find = jest.fn().mockReturnValue({ lean: async () => arr, select: () => ({ lean: async () => arr }) }); };

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { _id: ADMIN, name: "Admin", role: "branch_admin" };
  Company.findById = jest.fn().mockReturnValue({ select: () => ({ lean: async () => ({ companyName: "Carecode", jobId: "J1", jdPublished: false }) }) });
  Notification.create = jest.fn().mockResolvedValue({});
  CompanyUser.updateMany = jest.fn().mockResolvedValue({});
  Job.find = jest.fn().mockReturnValue({ select: () => ({ lean: async () => [] }) });
  HiringSetup.findOne = setupFind(setupDoc());
  HiringExam.find = jest.fn().mockReturnValue({ sort: () => ({ lean: async () => [] }) });
  logins([hr1, hr2]);
  Application.find = jest.fn().mockReturnValue(found([]));
});

describe("choosing an HR login", () => {
  test("a city match beats a lighter load", () => {
    const pick = HRA.pickHrLogin(cand("Coimbatore"), [hr1, hr2], { [HR1]: 3, [HR2]: 0 });
    expect(String(pick.user._id)).toBe(HR1);
    expect(pick.reason).toMatch(/City match/);
  });
  test("with no city or specialty match the lightest load wins", () => {
    const pick = HRA.pickHrLogin(cand("Salem"), [{ ...hr1, expertise: "" }, { ...hr2, expertise: "" }], { [HR1]: 2, [HR2]: 1 });
    expect(String(pick.user._id)).toBe(HR2);
    expect(pick.reason).toBe("Lowest load");
  });
  test("an HR at their interview limit is skipped, and nobody free gives no pick", () => {
    const full = { ...hr1, interviewLimit: 2 };
    expect(String(HRA.pickHrLogin(cand("Coimbatore"), [full, hr2], { [HR1]: 2 }).user._id)).toBe(HR2);
    expect(HRA.pickHrLogin(cand("Coimbatore"), [full], { [HR1]: 2 })).toBeNull();
  });
});

describe("allocation when the candidate enters the HR round", () => {
  const entering = () => mkApp(APP1, { stage: "hr", hr: {} });
  test("automatic mode assigns an HR straight away and tells them", async () => {
    const a = entering();
    const handled = await HRA.allocateOnEntry(a, "c1", setupDoc({ hrAllocMode: "auto" }), "Carecode");
    expect(handled).toBe(true);
    expect(a.hiring.hr.hrId).toBe(HR1);
    expect(a.hiring.hr.allocStatus).toBe("assigned");
    expect(CompanyUser.updateMany).toHaveBeenCalled();
  });
  test("suggest-and-confirm mode only proposes: nobody is assigned or notified", async () => {
    const a = entering();
    await HRA.allocateOnEntry(a, "c1", setupDoc({ hrAllocMode: "confirm" }), "Carecode");
    expect(a.hiring.hr.hrId).toBe("");
    expect(a.hiring.hr.allocStatus).toBe("proposed");
    expect(a.hiring.hr.proposedHrId).toBe(HR1);
    expect(CompanyUser.updateMany).not.toHaveBeenCalled();
  });
  test("manual mode leaves the candidate unassigned", async () => {
    const a = entering();
    await HRA.allocateOnEntry(a, "c1", setupDoc({ hrAllocMode: "manual" }), "Carecode");
    expect(a.hiring.hr.allocStatus).toBe("unassigned");
    expect(a.hiring.hr.proposedHrId).toBe("");
  });
  test("a company with no HR logins keeps the older behaviour", async () => {
    logins([]);
    const a = entering();
    expect(await HRA.allocateOnEntry(a, "c1", setupDoc(), "Carecode")).toBe(false);
  });
  test("when the technical specialist clicks Move to HR the candidate is proposed an HR", async () => {
    mockUser = { _id: TECH, name: "Specialist", role: "panel_member", rounds: ["technical"] };
    const a = mkApp(APP1, { stage: "technical", technical: { assignedMemberIds: [TECH], scores: [{ member: "Specialist", pct: 80 }], mode: "virtual" }, panelFeedback: [] });
    Application.findOne = jest.fn().mockReturnValue({ populate: async () => a });
    const res = await request(app).post(`/api/company/hiring/panel/${APP1}/move-to-hr`).send({ reason: "Strong on billing" });
    expect(res.status).toBe(200);
    expect(a.hiring.stage).toBe("hr");
    expect(a.hiring.hr.allocStatus).toBe("proposed");
    expect(a.hiring.hr.proposedHrName).toBe("Dharsin");
  });
});

describe("admin allocation: preview and confirm", () => {
  const waiting = () => [mkApp(APP1, { stage: "hr", hr: { allocStatus: "proposed", proposedHrId: HR1 } }), mkApp(APP2, { stage: "hr", hr: {} }, { candidateId: cand("Chennai", "Ravi") })];

  test("preview suggests an HR per candidate and saves nothing", async () => {
    const list = waiting();
    Application.find = jest.fn().mockReturnValue(found(list));
    const res = await request(app).post("/api/company/hiring/hr/preview").send({});
    expect(res.status).toBe(200);
    expect(res.body.items.map((i) => i.hrName)).toEqual(["Dharsin", "Meena"]);
    expect(res.body.hrs).toHaveLength(2);
    expect(list[0].save).not.toHaveBeenCalled();
  });

  test("preview says so when the company has no HR logins", async () => {
    logins([]);
    const res = await request(app).post("/api/company/hiring/hr/preview").send({});
    expect(res.status).toBe(400);
  });

  test("confirm assigns the chosen HR, lets the admin change the suggestion, and notifies", async () => {
    const list = waiting();
    Application.find = jest.fn().mockReturnValue(found(list));
    const res = await request(app).post("/api/company/hiring/hr/confirm").send({ assignments: [{ applicationId: APP1, hrId: HR2 }, { applicationId: APP2, hrId: HR2 }] });
    expect(res.status).toBe(200);
    expect(res.body.assigned).toBe(2);
    expect(list[0].hiring.hr.hrId).toBe(HR2);
    expect(list[0].hiring.hr.allocStatus).toBe("assigned");
    expect(list[0].save).toHaveBeenCalled();
    expect(CompanyUser.updateMany).toHaveBeenCalled();
  });

  test("a recruiter cannot allocate", async () => {
    mockUser = { _id: "u9", name: "Rec", role: "recruiter" };
    const res = await request(app).post("/api/company/hiring/hr/confirm").send({ assignments: [{ applicationId: APP1, hrId: HR1 }] });
    expect(res.status).toBe(403);
  });

  test("going over an HR's interview limit needs a second, forced confirmation", async () => {
    logins([{ ...hr1, interviewLimit: 1 }, hr2]);
    const list = waiting();
    Application.find = jest.fn().mockReturnValue(found(list, [{ hiring: { hr: { hrId: HR1 } } }]));
    const first = await request(app).post("/api/company/hiring/hr/confirm").send({ assignments: [{ applicationId: APP1, hrId: HR1 }] });
    expect(first.status).toBe(409);
    expect(first.body.needsForce).toBe(true);
    const forced = await request(app).post("/api/company/hiring/hr/confirm").send({ assignments: [{ applicationId: APP1, hrId: HR1 }], force: true });
    expect(forced.status).toBe(200);
  });

  test("the HR cannot be changed once the HR decision is made", async () => {
    const list = [mkApp(APP1, { stage: "hr", hr: { hrId: HR1, assessment: { pct: 80 } } })];
    Application.find = jest.fn().mockReturnValue(found(list));
    const res = await request(app).post("/api/company/hiring/hr/confirm").send({ assignments: [{ applicationId: APP1, hrId: HR2 }] });
    expect(res.status).toBe(400);
  });

  test("the allocation mode is a setting, and a wrong value is refused", async () => {
    const setup = setupDoc();
    HiringSetup.findOne = setupFind(setup);
    const ok = await request(app).put("/api/company/hiring/setup").send({ hrAllocMode: "auto" });
    expect(ok.status).toBe(200);
    expect(setup.hrAllocMode).toBe("auto");
    const bad = await request(app).put("/api/company/hiring/setup").send({ hrAllocMode: "whatever" });
    expect(bad.status).toBe(400);
  });
});

describe("an HR executive sees only their own candidates", () => {
  test("the pipeline is limited to candidates allocated to that HR", async () => {
    mockUser = { _id: HR1, name: "Dharsin", role: "hr_member" };
    const mine = mkApp(APP1, { stage: "hr", hr: { hrId: HR1 } });
    const theirs = mkApp(APP2, { stage: "hr", hr: { hrId: HR2 } });
    Application.find = jest.fn().mockReturnValue(found([mine, theirs]));
    const res = await request(app).get("/api/company/hiring/overview");
    expect(res.status).toBe(200);
    expect(res.body.applications.map((x) => String(x.id))).toEqual([APP1]);
  });

  test("another HR's candidate cannot be opened or changed", async () => {
    mockUser = { _id: HR1, name: "Dharsin", role: "hr_member" };
    Application.findOne = jest.fn().mockReturnValue({ select: async () => ({ hiring: { hr: { hrId: HR2 } } }) });
    const res = await request(app).post(`/api/company/hiring/applications/${APP2}/hr-schedule`).send({ mode: "virtual", scheduledAt: "2099-01-01T10:00:00Z" });
    expect(res.status).toBe(403);
  });
});

describe("offer approval: HR drafts, admin approves, HR sends", () => {
  const soon = (days) => new Date(Date.now() + days * 86400000).toISOString();
  const proposal = () => ({ designation: "Medical Coder", department: "Coding", workLocation: "Coimbatore", proposedDoj: soon(30), validTill: soon(10), template: "classic", extraTerms: [] });
  const waitingOffer = (flow, hrExtra = {}) => mkApp(APP1, {
    stage: "approval", hr: { hrId: HR1, hrName: "Dharsin", offeredCtc: 4.2, offerProposal: proposal(), assessment: { pct: 80 }, ...hrExtra }, ...(flow ? { offerFlow: flow } : {}),
  });
  const use = (a) => { Application.find = jest.fn().mockReturnValue(found([a])); Application.findOne = jest.fn().mockReturnValue({ select: async () => ({ hiring: { hr: { hrId: HR1 } } }) }); };
  const asHr = () => { mockUser = { _id: HR1, name: "Dharsin", role: "hr_member" }; };

  test("HR sends the drafted letter for approval", async () => {
    const a = waitingOffer({ status: "draft", version: 0, history: [] });
    use(a); asHr();
    const res = await request(app).post(`/api/company/hiring/applications/${APP1}/offer/submit`).send({});
    expect(res.status).toBe(200);
    expect(a.hiring.offerFlow.status).toBe("pending");
    expect(a.hiring.offerFlow.version).toBe(1);
  });

  test("an incomplete letter cannot be sent for approval", async () => {
    const a = waitingOffer({ status: "draft" }, { offeredCtc: 0 });
    use(a); asHr();
    const res = await request(app).post(`/api/company/hiring/applications/${APP1}/offer/submit`).send({});
    expect(res.status).toBe(400);
  });

  test("the admin approves, and the offer is not sent to the candidate yet", async () => {
    const a = waitingOffer({ status: "pending", version: 1, history: [] });
    use(a);
    const res = await request(app).post(`/api/company/hiring/applications/${APP1}/offer/review`).send({ decision: "approve" });
    expect(res.status).toBe(200);
    expect(a.hiring.offerFlow.status).toBe("approved");
    expect(a.hiring.stage).toBe("approval");
    expect(a.hiring.offer).toBeUndefined();
  });

  test("changes need a comment, and the letter goes back to HR", async () => {
    const a = waitingOffer({ status: "pending", version: 1, history: [] });
    use(a);
    const none = await request(app).post(`/api/company/hiring/applications/${APP1}/offer/review`).send({ decision: "changes" });
    expect(none.status).toBe(400);
    const ok = await request(app).post(`/api/company/hiring/applications/${APP1}/offer/review`).send({ decision: "changes", comment: "CTC is too high" });
    expect(ok.status).toBe(200);
    expect(a.hiring.offerFlow.status).toBe("changes");
    expect(a.hiring.offerFlow.comment).toBe("CTC is too high");
  });

  test("rejecting needs a reason and closes the candidate", async () => {
    const a = waitingOffer({ status: "pending", version: 1, history: [] });
    use(a);
    const res = await request(app).post(`/api/company/hiring/applications/${APP1}/offer/review`).send({ decision: "reject", comment: "Budget frozen for this role" });
    expect(res.status).toBe(200);
    expect(a.hiring.stage).toBe("rejected");
    expect(a.hiring.offerFlow.status).toBe("rejected");
  });

  test("only the admin can approve: HR cannot approve their own letter", async () => {
    const a = waitingOffer({ status: "pending", version: 1, history: [] });
    use(a); asHr();
    const res = await request(app).post(`/api/company/hiring/applications/${APP1}/offer/review`).send({ decision: "approve" });
    expect(res.status).toBe(403);
    expect(a.hiring.offerFlow.status).toBe("pending");
  });

  test("HR cannot send a letter that is not approved", async () => {
    for (const status of ["draft", "pending", "changes"]) {
      const a = waitingOffer({ status, version: 1, history: [] });
      use(a); asHr();
      const res = await request(app).post(`/api/company/hiring/applications/${APP1}/offer/send`).send({});
      expect(res.status).toBe(400);
      expect(a.hiring.offer).toBeUndefined();
    }
  });

  test("the admin cannot send the offer", async () => {
    const a = waitingOffer({ status: "approved", version: 1, history: [] });
    use(a);
    const res = await request(app).post(`/api/company/hiring/applications/${APP1}/offer/send`).send({});
    expect(res.status).toBe(403);
    expect(a.hiring.offer).toBeUndefined();
  });

  test("after approval HR sends the offer and the candidate is notified", async () => {
    const a = waitingOffer({ status: "pending", version: 1, history: [] });
    use(a);
    await request(app).post(`/api/company/hiring/applications/${APP1}/offer/review`).send({ decision: "approve" });
    asHr();
    const res = await request(app).post(`/api/company/hiring/applications/${APP1}/offer/send`).send({});
    expect(res.status).toBe(200);
    expect(a.hiring.stage).toBe("offered");
    expect(a.hiring.offer.status).toBe("sent");
    expect(a.hiring.offer.role).toBe("Medical Coder");
    expect(a.hiring.offerFlow.status).toBe("sent");
    expect(JSON.stringify(Notification.create.mock.calls)).toContain("Offer of Employment");
  });

  test("a letter changed after approval needs approval again and cannot be sent", async () => {
    const a = waitingOffer({ status: "pending", version: 1, history: [] });
    use(a);
    await request(app).post(`/api/company/hiring/applications/${APP1}/offer/review`).send({ decision: "approve" });
    asHr();
    const edit = await request(app).put(`/api/company/hiring/applications/${APP1}/offer/edit`).send({ offerProposal: { ...proposal(), designation: "Senior Coder" }, offeredCtc: 5 });
    expect(edit.status).toBe(200);
    expect(a.hiring.offerFlow.status).toBe("pending");
    const send = await request(app).post(`/api/company/hiring/applications/${APP1}/offer/send`).send({});
    expect(send.status).toBe(400);
    expect(a.hiring.offer).toBeUndefined();
  });

  describe("background verification (BGV) gates the offer", () => {
    const approved = (bgv) => waitingOffer({ status: "approved", version: 1, history: [] }, bgv ? { bgv } : {});
    const send = (body = {}) => request(app).post(`/api/company/hiring/applications/${APP1}/offer/send`).send(body);
    const snap = (a) => { a.hiring.offerFlow.approvedSnapshot = JSON.stringify([a.hiring.hr.offerProposal.designation || "", a.hiring.hr.offerProposal.department || "", a.hiring.hr.offerProposal.workLocation || "", a.hiring.hr.offerProposal.proposedDoj || "", a.hiring.hr.offerProposal.validTill || "", a.hiring.hr.offerProposal.template || "", Array.isArray(a.hiring.hr.offerProposal.extraTerms) ? a.hiring.hr.offerProposal.extraTerms : [], Number(a.hiring.hr.offeredCtc) || 0]); return a; };

    test("a failed background check blocks the offer completely", async () => {
      const a = snap(approved({ method: "in_person", label: "In-person", status: "failed" })); use(a); asHr();
      const res = await send({ conditional: true });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("BGV_FAILED");
      expect(a.hiring.offer).toBeUndefined();
    });

    test("a pending check blocks the offer unless HR deliberately sends it as conditional", async () => {
      const a = snap(approved({ method: "in_person", label: "In-person", status: "pending" })); use(a); asHr();
      const blocked = await send();
      expect(blocked.status).toBe(409);
      expect(blocked.body.code).toBe("BGV_PENDING");
      expect(a.hiring.offer).toBeUndefined();
      const ok = await send({ conditional: true });
      expect(ok.status).toBe(200);
      expect(a.hiring.offer.bgvConditional).toBe(true);
      expect(a.hiring.offer.extraTerms.join(" ")).toMatch(/subject to satisfactory completion of background verification/);
    });

    test("a verified check sends a normal offer with no extra condition", async () => {
      const a = snap(approved({ method: "digital", label: "Digital", status: "verified" })); use(a); asHr();
      const res = await send();
      expect(res.status).toBe(200);
      expect(a.hiring.offer.bgvConditional).toBeUndefined();
      expect(a.hiring.offer.extraTerms).toEqual([]);
    });

    test("verification deferred to onboarding goes out subject to BGV without extra confirmation", async () => {
      const a = snap(approved({ method: "onboarding", label: "Onboarding", status: "deferred" })); use(a); asHr();
      const res = await send();
      expect(res.status).toBe(200);
      expect(a.hiring.offer.bgvConditional).toBe(true);
      expect(a.hiring.offer.extraTerms.join(" ")).toMatch(/during onboarding/);
    });

    test("older records with no BGV information are not blocked", async () => {
      const a = snap(approved(null)); use(a); asHr();
      expect((await send()).status).toBe(200);
    });

    test("a letter with a failed check cannot even be sent for approval", async () => {
      const a = waitingOffer({ status: "draft", version: 0, history: [] }, { bgv: { method: "in_person", status: "failed" } }); use(a); asHr();
      const res = await request(app).post(`/api/company/hiring/applications/${APP1}/offer/submit`).send({});
      expect(res.status).toBe(409);
      expect(a.hiring.offerFlow.status).toBe("draft");
    });
  });

  test("an offer held by an HR executive cannot be released in bulk", async () => {
    const a = waitingOffer({ status: "approved", version: 1, history: [] });
    use(a);
    const res = await request(app).post("/api/company/hiring/approval/bulk").send({ action: "approve", applicationIds: [APP1] });
    expect(res.status).toBe(403);
  });

  test("a panel member did the HR round: the HR Manager can release that offer, even when the company has HR executives", async () => {
    const a = waitingOffer(null, {});
    a.hiring.hr = { ...a.hiring.hr, hrId: "", hrName: "" };
    a.hiring.approval = { selected: true };
    use(a);
    const res = await request(app).post("/api/company/hiring/approval/bulk").send({ action: "approve", applicationIds: [APP1], offer: { joinDate: new Date(Date.now() + 20 * 86400000).toISOString(), ctc: 4 } });
    expect([res.status, res.body.message]).toEqual([200, undefined]);
    expect(a.hiring.stage).toBe("offered");
  });

  test("a company without HR logins can still release offers the old way", async () => {
    logins([]);
    const a = waitingOffer(null, {});
    a.hiring.approval = { selected: true };
    use(a);
    const res = await request(app).post("/api/company/hiring/approval/bulk").send({ action: "approve", applicationIds: [APP1] });
    expect(res.status).toBe(200);
    expect(a.hiring.offer.status).toBe("sent");
  });
});
