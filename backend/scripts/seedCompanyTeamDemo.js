/**
 * Demo hiring data for testing the company dashboard with three logins of ONE company:
 * admin (head admin), HR executive and recruiter.
 *
 *   cd backend
 *   node scripts/seedCompanyTeamDemo.js            add the demo data (run again any time to reset it)
 *   node scripts/seedCompanyTeamDemo.js --clean    remove the demo data
 *
 * Other emails:  --admin=a@x.com --hr=b@x.com --recruiter=c@x.com
 *
 * - Uses MONGO_URI from backend/.env, shows which database and company it found, and asks before writing.
 * - Existing logins and their passwords are never changed. If the HR or recruiter login does not exist, it asks for a password.
 * - Only removes what it created: candidates with an @<company>.talentera-demo.invalid email, and jobs, exam and employees with a DEMO id.
 * - ".invalid" addresses are never emailed (utils/email.js), and demo candidates have no phone number, so nobody real is contacted.
 * - The two demo jobs are closed, so they never show on the public job board.
 */
const path = require("path");
const crypto = require("crypto");
const H = require("../utils/hiringFlow");
const { scoreHrAssessment, hrFlags, HR_CATEGORIES, DEFAULT_HR_CUTOFF } = require("../utils/hrQuestions");
const { makeLetterNo } = require("../utils/offerLetter");

const DEFAULTS = { admin: "dharsin0201@gmail.com", hr: "brandforgedigitalmarketing@gmail.com", recruiter: "branforgeagency@gmail.com" };
const DAY = 86400000, HOUR = 3600000;

const tagOf = (companyId) => String(companyId).slice(-8);
const domainOf = (companyId) => `${tagOf(companyId)}.talentera-demo.invalid`;
const jobPrefix = (companyId) => `DEMO-${tagOf(companyId).toUpperCase()}-`;
const examTitle = "Medical Coding Assessment (Demo)";

// name, city, experienced?, specialty, certificate, job (1 or 2)
const PEOPLE = {
  applied1: ["Aarthi Ramesh", "Chennai", false, "Medical Coding", "CPC-A", 2],
  applied2: ["Karthik Selvam", "Coimbatore", true, "E/M", "CPC", 1],
  applied3: ["Divya Nair", "Kochi", false, "Medical Coding", "", 2],
  selected: ["Mohammed Irfan", "Chennai", true, "HCC / Risk Adjustment", "CRC", 1],
  examPending: ["Sneha Pillai", "Hyderabad", true, "ED Coding", "CPC", 1],
  examFailed: ["Vignesh Kumar", "Madurai", false, "Medical Coding", "", 2],
  techWaiting: ["Lakshmi Priya", "Chennai", true, "Surgery Coding", "COC", 1],
  techScheduled: ["Arun Prakash", "Bengaluru", true, "HCC / Risk Adjustment", "CRC", 1],
  hrSuggested: ["Nivetha Mohan", "Chennai", true, "E/M", "CPC", 1],
  hrNew: ["Sanjay Krishnan", "Chennai", true, "ED Coding", "CPC", 1],
  hrToday: ["Harini Venkat", "Coimbatore", false, "Medical Coding", "CPC-A", 2],
  offerDraft: ["Rahul Dev", "Hyderabad", true, "IP DRG", "CIC", 1],
  offerPending: ["Meera Iyer", "Chennai", true, "HCC / Risk Adjustment", "CRC", 1],
  offerChanges: ["Suresh Babu", "Trichy", true, "E/M", "CPC", 1],
  offerApproved: ["Keerthana Raj", "Chennai", false, "Medical Coding", "CPC-A", 2],
  offerSent: ["Ajith Kumar", "Bengaluru", true, "Surgery Coding", "COC", 1],
  joinSoon: ["Pavithra Sundar", "Chennai", true, "ED Coding", "CPC", 1],
  joined: ["Naveen Raj", "Chennai", false, "Medical Coding", "CPC-A", 2],
  onHold: ["Fathima Begum", "Vellore", true, "E/M", "CPC", 1],
  hrRejected: ["Dinesh Balaji", "Salem", true, "IP DRG", "", 1],
};

/** Builds every demo record in memory. Nothing is written here. */
function buildDemo({ companyId, companyName, hr, recruiter, adminName = "Company admin", panel, passwordHash, now = Date.now() }) {
  const mongoose = require("mongoose");
  const { Types: { ObjectId } } = mongoose;
  const iso = (ms) => new Date(now + ms).toISOString();
  const date = (ms) => new Date(now + ms);
  // interview slots at a normal office hour (IST) on a later day
  const slot = (days, hourIst) => { const d = new Date(now + days * DAY); d.setUTCHours(hourIst - 6, 30, 0, 0); return d.toISOString(); };
  const prefix = jobPrefix(companyId);
  const by = recruiter.name;

  const job = (n, fields) => ({
    _id: new ObjectId(), companyId, jobId: `${prefix}${n}`, published: false, isDraft: false, publishedAt: date(-30 * DAY), closedAt: date(-DAY),
    approvalStatus: "approved", approvedAt: date(-30 * DAY), approvedBy: "Demo data", candidateAlertSentAt: date(-30 * DAY),
    fields: {
      department: "Coding", edumin: ["Bachelor's (life sciences)"], shift: "Day", reqtools: ["Epic", "3M"], languages: ["English", "Tamil"], location: "Chennai", workmode: "On-site",
      probation: "3", notice: "30 days", openings: "5", interviewmode: ["Online"], urgency: "Standard (≤30 days)", musthaves: "ICD-10 and CPT knowledge, good communication", ...fields,
    },
    createdAt: date(-30 * DAY), updatedAt: date(-DAY),
  });
  const jobs = [
    job(1, { roletitle: "Senior Medical Coder (Demo)", level: "Experienced only", expmin: "2", expmax: "6", specialties: ["E/M", "HCC / Risk Adjustment", "ED Coding"], specialty: "E/M, HCC / Risk Adjustment, ED Coding", certs: ["CPC", "CRC", "COC"], compensation: "5–8 LPA" }),
    job(2, { roletitle: "Medical Coder - Fresher (Demo)", level: "Fresher only", specialties: ["E/M"], specialty: "E/M", certs: ["CPC-A", "Non-Certified"], compensation: "3–3.6 LPA" }),
  ];

  const q = (topic, question, options, correct) => ({ topic, question, options, correct });
  const exam = {
    _id: new ObjectId(), companyId, title: examTitle, source: "private", type: "technical", description: "Demo assessment", durationMin: 30, cutoffPct: 65, maxMarks: 100, active: true,
    retakePolicy: { allowed: true, maxAttempts: 2 }, createdByName: "Demo data", createdAt: date(-28 * DAY), updatedAt: date(-28 * DAY),
    questions: [
      q("ICD-10-CM", "What does an ICD-10-CM code describe?", ["A diagnosis", "A drug price", "A room number", "A surgeon"], 0),
      q("ICD-10-CM", "Which code set is used for diagnoses in the US?", ["CPT", "ICD-10-CM", "HCPCS Level II", "CDT"], 1),
      q("CPT", "Which code set reports physician procedures?", ["ICD-10-CM", "NDC", "CPT", "LOINC"], 2),
      q("CPT", "What is the use of a modifier?", ["To replace the code", "To give extra detail about a service", "To set the patient's age", "To close a claim"], 1),
      q("Compliance", "What does HIPAA protect?", ["Hospital buildings", "Software licences", "Staff salaries", "Patient health information"], 3),
    ],
  };
  const topics = [["ICD-10-CM", 2], ["CPT", 2], ["Compliance", 1]];

  const candidates = [], applications = [];
  Object.entries(PEOPLE).forEach(([key, [name, city, experienced, specialty, cert, jobNo]], i) => {
    const candidateId = new ObjectId(), appliedAt = -(24 - i) * DAY;
    candidates.push({
      _id: candidateId, email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@${domainOf(companyId)}`, passwordHash,
      candidateType: experienced ? "experienced" : "fresher", isVerified: false, completedStages: [1, 2], jobAlertEmails: false,
      stage1: { fullName: `${name} (Demo)`, city, preferredCities: ["Chennai"], experience: experienced ? "Experienced" : "Fresher", currentRole: experienced ? "Medical Coder" : "", aadhaarVerified: true },
      stage2: { academyName: "Demo Coding Academy", courseName: "Medical Coding", specialty, domain: "Medical Coding", batch: "Demo" },
      stage3: cert ? { certName: cert, certCode: cert, certStatus: "pending" } : { certName: "Non-Certified" },
      createdAt: date(appliedAt - DAY), updatedAt: date(appliedAt),
    });
    const app = {
      _id: new ObjectId(), candidateId, companyId, jobId: jobs[jobNo - 1].jobId, status: "applied", profileType: experienced ? "experienced" : "fresher", coverNote: "Demo application",
      hiring: { stage: "applied", stageAt: iso(appliedAt), audit: [] }, createdAt: date(appliedAt), updatedAt: date(-HOUR),
    };
    applications.push(app);
    const h = app.hiring;
    const log = (at, who, action, detail = "") => h.audit.push({ at: iso(at), by: who, action, detail });
    // stageAt stays within the last 3 days, so the "stuck candidate" reminder does not fire on demo data
    const stage = (s, at = -DAY) => { h.stage = s; h.stageAt = iso(at); app.status = H.STAGE_TO_STATUS[s]; };

    const select = () => { h.selected = { at: iso(-10 * DAY), by }; log(-10 * DAY, by, "Selected for Stage 2 (assessment)"); };
    const allocateExam = () => {
      select();
      h.exam = { examId: String(exam._id), title: exam.title, source: "private", type: "technical", status: "allocated", allocatedAt: iso(-9 * DAY), expiresAt: iso(5 * DAY), durationMin: 30, cutoffPct: 65, attempt: 1 };
      log(-9 * DAY, by, "Exam allocated", exam.title);
      stage("exam");
    };
    const takeExam = (correct) => { // out of 5
      allocateExam();
      let left = correct;
      const topicBreakdown = topics.map(([topic, total]) => { const c = Math.min(left, total); left -= c; return { topic, correct: c, total }; });
      const answers = {}; exam.questions.forEach((x, n) => { answers[n] = 1; }); // only kept so the attempt counts as answered
      Object.assign(h.exam, { status: "completed", startedAt: iso(-8 * DAY), completedAt: iso(-8 * DAY + 24 * 60000), score: correct * 20, correct, total: 5, passed: correct * 20 >= 65, topicBreakdown, answers });
      log(-8 * DAY, "Candidate", "Exam submitted", `${correct * 20}%`);
    };
    const technicalRound = () => {
      takeExam(3 + (i % 2) + 1);
      stage("technical");
      h.technical = { mode: "virtual" };
    };
    const clearTechnical = (pct) => {
      technicalRound();
      const criteria = { "Technical knowledge": pct / 10, "Coding accuracy": pct / 10, "Problem solving": pct / 10, Communication: pct / 10 };
      const member = (panel.members && panel.members[0] && panel.members[0].name) || "Demo Interviewer";
      h.technical = {
        mode: "virtual", panelId: String(panel._id), panelName: panel.name, panelSpecialty: panel.specialty || "", members: [member], scheduledAt: iso(-5 * DAY), meetingLink: "https://example.com/demo-technical",
        joinedAt: iso(-5 * DAY), interviewCompletedAt: iso(-5 * DAY + 40 * 60000), scores: [{ member, mode: "sliders", criteria, pct, notes: "Good command of the guidelines.", at: iso(-5 * DAY + HOUR) }],
        avgScore: pct, decision: "pass", decisionReason: "Clear on guidelines and accurate in the sample charts.", reasonType: "selection", status: "completed", completedAt: iso(-5 * DAY + HOUR),
      };
      log(-5 * DAY + HOUR, "Panel", "Technical decision", `PASS - panel average ${pct}%`);
    };
    const hrRound = (pct = 78) => {
      clearTechnical(pct);
      stage("hr");
      h.hr = { hrId: String(hr._id), hrMemberId: String(hr._id), hrName: hr.name, hrRole: "HR Executive", allocStatus: "assigned", allocMode: "confirm", status: "pending", proposedHrId: "", proposedHrName: "", proposedReason: "" };
      log(-3 * DAY, adminName, "HR assigned", `${hr.name} (manual)`);
    };
    const scheduleHr = (at, mode = "virtual") => {
      h.hr.interview = {
        mode, modeLabel: mode === "virtual" ? "Virtual (camera on)" : "Telephonic", type: "standard", typeLabel: "Standard HR round", scheduledAt: at,
        meetingLink: mode === "virtual" ? "https://example.com/demo-hr" : "", phone: "", office: "", documentsToCarry: "", scheduledBy: "Recruiter", scheduledOn: iso(-3 * DAY),
      };
      h.hr.questions = { manual: "", manualList: [], categories: HR_CATEGORIES.map((c) => c.id), savedAt: iso(-3 * DAY) };
      log(-3 * DAY, hr.name, "HR interview scheduled");
    };
    const decideHr = (decision, reason, { ctc = experienced ? 6 : 3.4, marks = 8 } = {}) => {
      hrRound(experienced ? 80 : 70);
      scheduleHr(iso(-2 * DAY));
      h.hr.joinedAt = iso(-2 * DAY);
      const scored = scoreHrAssessment({
        categories: {
          salary: { score: marks, currentCtc: experienced ? ctc - 1 : 0, expectedCtc: ctc + 0.3, offeredCtc: decision === "reject" ? null : ctc, remarks: "Within the band." },
          relocation: { score: marks, relocation: "yes" }, shift: { score: marks, shift: "any" }, notice: { score: marks, noticeDays: experienced ? 30 : 0 }, fit: { score: marks, remarks: "Speaks clearly." },
        },
      }).data;
      const cat = scored.categories;
      Object.assign(h.hr, {
        cultureFit: cat.fit.score, noticePeriod: `${cat.notice.noticeDays} days`, currentCtc: cat.salary.currentCtc, expectedCtc: cat.salary.expectedCtc, offeredCtc: cat.salary.offeredCtc, shift: "any", notes: "Demo HR notes", flags: hrFlags(cat),
        decision, decisionReason: reason, reasonType: decision === "hire" ? "selection" : decision === "reject" ? "rejection" : "hold", status: "completed", completedAt: iso(-2 * DAY + HOUR),
        assessment: { ...scored, passMark: DEFAULT_HR_CUTOFF, passed: scored.pct >= DEFAULT_HR_CUTOFF, at: iso(-2 * DAY + HOUR) },
      });
      log(-2 * DAY + HOUR, hr.name, "HR decision", `${decision.toUpperCase()} - HR score ${scored.pct}%`);
    };
    const recommend = (status, extra = {}, bgvStatus = "verified") => {
      decideHr("hire", "Good communication, flexible on shifts and within budget.");
      stage("approval");
      h.hr.offerProposal = {
        designation: experienced ? "Senior Medical Coder" : "Medical Coder", department: "Coding", workLocation: "Chennai", proposedDoj: iso(30 * DAY), validTill: iso(12 * DAY), template: "classic", extraTerms: [], proposedBy: hr.name, at: iso(-2 * DAY),
      };
      h.hr.bgv = { method: "in_person", label: "In-person verification at the company", at: iso(-2 * DAY), status: bgvStatus };
      const p = h.hr.offerProposal;
      // same fields as offerSnapshot() in routes/hiring.js: an approved offer can only be sent if nothing changed since
      const approvedSnapshot = JSON.stringify([p.designation, p.department, p.workLocation, p.proposedDoj, p.validTill, p.template, p.extraTerms, Number(h.hr.offeredCtc)]);
      const history = [];
      if (status !== "draft") history.push({ at: iso(-DAY), by: hr.name, action: "Sent for approval", note: "" });
      if (status === "changes") history.push({ at: iso(-12 * HOUR), by: adminName, action: "Changes requested", note: extra.comment });
      if (["approved", "sent"].includes(status)) history.push({ at: iso(-12 * HOUR), by: adminName, action: "Approved", note: "" });
      if (status === "sent") history.push({ at: iso(-10 * HOUR), by: hr.name, action: "Sent to candidate", note: `${p.designation} - ${h.hr.offeredCtc} LPA` });
      h.offerFlow = { status, version: status === "draft" ? 0 : 1, history, ...(status !== "draft" ? { submittedAt: iso(-DAY), submittedBy: hr.name } : {}), ...(["changes", "approved", "sent"].includes(status) ? { reviewedAt: iso(-12 * HOUR), reviewedBy: adminName } : {}), ...(["approved", "sent"].includes(status) ? { approvedSnapshot } : {}), ...extra };
      if (["approved", "sent"].includes(status)) h.approval = { selected: true, selectedAt: iso(-12 * HOUR), selectedBy: adminName };
      history.forEach((x) => h.audit.push({ at: x.at, by: x.by, action: x.action, detail: x.note }));
    };
    const offer = (status, joinMs = 30 * DAY) => {
      recommend("sent");
      const p = h.hr.offerProposal;
      h.approval = { ...h.approval, decision: "approve", at: iso(-10 * HOUR), by: hr.name };
      h.offer = {
        role: p.designation, ctc: h.hr.offeredCtc, joinDate: iso(joinMs), department: p.department, workLocation: p.workLocation, validTill: p.validTill, template: "classic", extraTerms: [], probationMonths: 3, sentAt: iso(-10 * HOUR),
        status, letterNo: makeLetterNo(companyName, app._id, now), channels: { email: "sent", dashboard: "sent" }, ...(status === "accepted" ? { respondedAt: iso(-6 * HOUR) } : {}),
      };
      stage("offered", -10 * HOUR);
      if (status === "accepted") log(-6 * HOUR, "Candidate", "Offer accepted");
    };
    const reject = (round, reason) => { stage("rejected"); h.rejection = { at: iso(-DAY), round, reason, futurePool: true }; app.rejectionReason = reason; };

    ({
      applied1() {}, applied2() {}, applied3() {},
      selected: select,
      examPending: allocateExam,
      examFailed() { takeExam(2); reject("exam", "Assessment Failed (40% scored, cutoff 65%)"); },
      techWaiting: technicalRound,
      techScheduled() {
        technicalRound();
        h.technical = { mode: "virtual", panelId: String(panel._id), panelName: panel.name, panelSpecialty: panel.specialty || "", members: (panel.members || []).map((m) => m.name), scheduledAt: slot(3, 11), meetingLink: "https://example.com/demo-technical", scores: [], status: "scheduled" };
        app.interviewType = "Virtual"; app.interviewScheduledAt = new Date(h.technical.scheduledAt); app.interviewTimeText = h.technical.scheduledAt; app.interviewMeetingLink = h.technical.meetingLink;
        log(-2 * DAY, by, "Technical round allocated", `${panel.name} - virtual`);
      },
      hrSuggested() {
        hrRound();
        h.audit.pop();
        h.hr = { hrId: "", hrName: "", hrMemberId: "", hrRole: "", status: "pending", allocMode: "confirm", allocStatus: "proposed", proposedHrId: String(hr._id), proposedHrName: hr.name, proposedReason: "Lowest load" };
        log(-DAY, "System", "HR suggested", `${hr.name}; waiting for admin to confirm`);
      },
      hrNew() { hrRound(); },
      hrToday() { hrRound(70); scheduleHr(iso(-2 * HOUR)); h.hr.joinedAt = iso(-2 * HOUR); },
      offerDraft() { recommend("draft", {}, "pending"); },
      offerPending() { recommend("pending"); },
      offerChanges() { recommend("changes", { comment: "Please move the joining date one week earlier." }); },
      offerApproved() { recommend("approved"); },
      offerSent() { offer("sent"); },
      joinSoon() { offer("accepted", 14 * DAY); },
      joined() { offer("accepted", -DAY); h.joining = { status: "joined", joinDate: iso(-DAY), note: "", by, at: iso(-2 * HOUR) }; },
      onHold() { decideHr("hold", "Waiting for the next batch of openings.", { marks: 6 }); stage("hold"); },
      hrRejected() { decideHr("reject", "Cannot work the required shifts.", { marks: 4 }); reject("hr", "Cannot work the required shifts."); },
    })[key]();
  });

  // Referral on one applicant, checked against the demo employee list
  const employees = [["DEMO-E101", "Ganesh Murthy (Demo)", "Coding"], ["DEMO-E102", "Revathi Shankar (Demo)", "Quality"], ["DEMO-E103", "Joseph Raj (Demo)", "HR"]]
    .map(([employeeId, name, department]) => ({ _id: new ObjectId(), companyId, employeeId, name, department, email: "", active: true, createdAt: date(-30 * DAY), updatedAt: date(-30 * DAY) }));
  applications[1].referral = { source: "rcm_company", employeeId: employees[0].employeeId, employeeName: employees[0].name, relationship: "Former colleague", verified: true, employeeRef: employees[0]._id, status: "submitted" };

  const n = (title, message, type, at) => ({ _id: new ObjectId(), recipientType: "company", recipientId: String(companyId), title, message, type, read: false, meta: { source: "company", demoSeed: true }, createdAt: date(at), updatedAt: date(at) });
  const notifications = [
    n("Offer waiting for your approval (Demo)", `${hr.name} sent the offer for Meera Iyer (Demo) for approval.`, "application_update", -DAY),
    n("Offer accepted (Demo)", "Pavithra Sundar (Demo) accepted your offer.", "offer_response", -6 * HOUR),
  ];
  const inboxItem = (id, title, message, at) => ({ id: `demo-${id}`, title, message, at: iso(at), read: false });
  const hrInbox = [
    inboxItem(1, "Offer approved", "The offer for Keerthana Raj (Demo) is approved. Open it and send it to the candidate.", -12 * HOUR),
    inboxItem(2, "Offer needs changes", "Suresh Babu (Demo): Please move the joining date one week earlier.", -12 * HOUR),
    inboxItem(3, "New candidate for your HR round", "Sanjay Krishnan (Demo) is allocated to you. Open Hiring to schedule the interview.", -DAY),
  ];
  return { jobs, exam, candidates, applications, employees, notifications, hrInbox };
}

const models = () => ({
  Company: require("../models/Company"), CompanyUser: require("../models/CompanyUser"), Candidate: require("../models/Candidate"), Application: require("../models/Application"), Job: require("../models/Job"),
  HiringExam: require("../models/HiringExam"), HiringSetup: require("../models/HiringSetup"), Employee: require("../models/Employee"), Notification: require("../models/Notification"),
});

/** Removes only what this script created for this company. */
async function clean(companyId) {
  const M = models();
  const ids = (await M.Candidate.find({ email: { $regex: `@${domainOf(companyId).replace(/\./g, "\\.")}$` } }).select("_id").lean()).map((c) => c._id);
  const out = {
    applications: (await M.Application.deleteMany({ companyId, candidateId: { $in: ids } })).deletedCount,
    candidateNotices: (await M.Notification.deleteMany({ recipientType: "candidate", recipientId: { $in: ids.map(String) } })).deletedCount,
    candidates: (await M.Candidate.deleteMany({ _id: { $in: ids } })).deletedCount,
    jobs: (await M.Job.deleteMany({ companyId, jobId: { $regex: `^${jobPrefix(companyId)}` } })).deletedCount,
    exams: (await M.HiringExam.deleteMany({ companyId, title: examTitle, createdByName: "Demo data" })).deletedCount,
    employees: (await M.Employee.deleteMany({ companyId, employeeId: { $in: ["DEMO-E101", "DEMO-E102", "DEMO-E103"] } })).deletedCount,
    notifications: (await M.Notification.deleteMany({ recipientType: "company", recipientId: String(companyId), "meta.demoSeed": true })).deletedCount,
  };
  await M.CompanyUser.updateMany({ companyId }, { $pull: { inbox: { id: { $regex: "^demo-" } } } });
  await M.HiringSetup.updateOne({ companyId }, { $pull: { panels: { name: "Demo Technical Panel" } } });
  return out;
}

async function findLogin(companyId, email, role) {
  const M = models();
  const asCompany = await M.Company.findOne({ email }).select("_id companyName").lean();
  if (asCompany) throw new Error(`${email} is registered as the head admin of a company ("${asCompany.companyName || "no name"}"), so it cannot be a ${role} login too. Use another email for the ${role}.`);
  const u = await M.CompanyUser.findOne({ email });
  if (u && String(u.companyId) !== String(companyId)) throw new Error(`${email} is a team login of a different company. Remove it there first, or use another email.`);
  if (u && u.role !== role) throw new Error(`${email} exists, but its role is "${u.role}", not "${role}". Change the role in Team Logins, then run this again.`);
  if (u && !u.active) throw new Error(`${email} is switched off. Switch it on in Team Logins, then run this again.`);
  return u;
}

/** Everything after connecting. ask(question) resolves to the typed answer. */
async function run({ emails, cleanOnly = false, ask, print = console.log }) {
  const bcrypt = require("bcryptjs");
  const M = models();
  const company = await M.Company.findOne({ email: emails.admin }).select("companyName contactName email kycStatus kycVerifiedAt").lean();
  if (!company) throw new Error(`No company account found for ${emails.admin}. Register it as a company first (or run scripts/seedCompanyMock.js for a test company), then run this again.`);
  const companyId = company._id;
  print(`Database: ${M.Company.db.host} / ${M.Company.db.name}`);
  print(`Company:  ${company.companyName || "(no name)"} (admin ${company.email})`);

  if (cleanOnly) {
    if (!/^y(es)?$/i.test(await ask("Remove the demo data of this company? (yes/no) "))) { print("Nothing was changed."); return null; }
    const removed = await clean(companyId);
    print(`Removed: ${JSON.stringify(removed)}. The logins were kept.`);
    return { removed };
  }

  const found = { hr: await findLogin(companyId, emails.hr, "hr_member"), recruiter: await findLogin(companyId, emails.recruiter, "recruiter") };
  print(`HR:       ${emails.hr} ${found.hr ? "(login exists)" : "(will be created)"}`);
  print(`Recruiter: ${emails.recruiter} ${found.recruiter ? "(login exists)" : "(will be created)"}`);
  if (!/^y(es)?$/i.test(await ask("Add the demo data to this company? (yes/no) "))) { print("Nothing was changed."); return null; }

  const create = async (email, role, name, designation) => {
    const password = String(await ask(`Choose a password for the new login ${email} (at least 8 characters): `)).trim();
    if (password.length < 8) throw new Error("The password must be at least 8 characters. Nothing was added.");
    return { companyId, role, name, email, designation, branch: "Head office", passwordHash: await bcrypt.hash(password, 10), createdByName: "Demo data" };
  };
  const newHr = found.hr ? null : await create(emails.hr, "hr_member", "Demo HR Executive", "HR Executive");
  const newRecruiter = found.recruiter ? null : await create(emails.recruiter, "recruiter", "Demo Recruiter", "Recruiter");
  const hr = found.hr || (await M.CompanyUser.create(newHr));
  const recruiter = found.recruiter || (await M.CompanyUser.create(newRecruiter));

  await clean(companyId);
  let setup = (await M.HiringSetup.findOne({ companyId })) || new M.HiringSetup({ companyId });
  if (!setup.panels.length) {
    setup.panels.push({ name: "Demo Technical Panel", specialty: "Medical Coding", keywords: "", isFloater: true, members: [{ name: "Demo Interviewer", email: "" }] });
    setup = await setup.save();
  }
  // nobody knows this password: demo candidates are not meant to be logged in to
  const passwordHash = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);
  const d = buildDemo({ companyId, companyName: company.companyName || "Company", hr, recruiter, adminName: company.contactName || "Company admin", panel: setup.panels[0], passwordHash });
  // insertMany skips the save hooks, so no notification or sync is triggered
  const put = (Model, rows) => Model.insertMany(rows, { timestamps: false });
  await put(M.Job, d.jobs);
  await put(M.HiringExam, [d.exam]);
  await put(M.Employee, d.employees);
  await put(M.Candidate, d.candidates);
  await put(M.Application, d.applications);
  await put(M.Notification, d.notifications);
  await M.CompanyUser.updateOne({ _id: hr._id }, { $push: { inbox: { $each: d.hrInbox, $position: 0, $slice: 50 } } });
  print(`Done: ${d.candidates.length} demo candidates, ${d.jobs.length} jobs, 1 assessment, ${d.employees.length} employees.`);
  if (company.kycStatus !== "verified" && !company.kycVerifiedAt) print("Note: this company's KYC is not verified, so candidate details stay locked on some screens until Talentera staff verify it.");
  return { company, hr, recruiter, demo: d };
}

module.exports = { run, clean, buildDemo, DEFAULTS, PEOPLE };

if (require.main === module) {
  (async () => {
    require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
    const args = process.argv.slice(2);
    const emails = { ...DEFAULTS };
    Object.keys(emails).forEach((k) => { const a = args.find((x) => x.startsWith(`--${k}=`)); if (a) emails[k] = a.split("=")[1].toLowerCase().trim(); });
    await require("../config/db")();
    const rl = require("readline").createInterface({ input: process.stdin, output: process.stdout });
    const ask = (question) => new Promise((resolve) => rl.question(question, resolve));
    try { await run({ emails, cleanOnly: args.includes("--clean"), ask }); } finally { rl.close(); await require("mongoose").disconnect(); }
  })().catch((e) => { console.error(`\nStopped: ${e.message}`); process.exit(1); });
}
