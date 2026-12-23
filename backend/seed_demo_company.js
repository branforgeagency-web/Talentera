require("dotenv").config({ path: __dirname + "/.env" });
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const Company = require("./models/Company");
const CompanyUser = require("./models/CompanyUser");
const Job = require("./models/Job");
const Candidate = require("./models/Candidate");
const Application = require("./models/Application");
const HiringSetup = require("./models/HiringSetup");
const HiringExam = require("./models/HiringExam");
const Employee = require("./models/Employee");
const Notification = require("./models/Notification");

const ADMIN_EMAIL = "dharsin0201@gmail.com";
const HR_EMAIL = "brandforgedigitalmarketing@gmail.com";
const PANEL_EMAIL = "branforgeagency@gmail.com";

const DEMO_CANDIDATES = [
  {
    email: "demo.hiring.01@talentera.in",
    fullName: "Ananya Krishnan",
    city: "Coimbatore",
    mobile: "9842110001",
    role: "Medical Coder",
    certCode: "CPC",
    certName: "Certified Professional Coder",
    score: 88,
  },
  {
    email: "demo.hiring.02@talentera.in",
    fullName: "Vigneshwaran S",
    city: "Chennai",
    mobile: "9842110002",
    role: "Medical Biller",
    certCode: "NON-CERT",
    certName: "Non-Certified",
    score: 79,
  },
  {
    email: "demo.hiring.03@talentera.in",
    fullName: "Divya Bharathi",
    city: "Coimbatore",
    mobile: "9842110003",
    role: "Medical Coder",
    certCode: "CPC-A",
    certName: "Certified Professional Coder - Apprentice",
    score: 85,
  },
  {
    email: "demo.hiring.04@talentera.in",
    fullName: "Karthik Subramanian",
    city: "Coimbatore",
    mobile: "9842110004",
    role: "Medical Coder",
    certCode: "CPC",
    certName: "Certified Professional Coder",
    score: 91,
  },
  {
    email: "demo.hiring.05@talentera.in",
    fullName: "Sneha Rajagopal",
    city: "Chennai",
    mobile: "9842110005",
    role: "Medical Biller",
    certCode: "CPC",
    certName: "Certified Professional Coder",
    score: 86,
  },
  {
    email: "demo.hiring.06@talentera.in",
    fullName: "Manoj Kumar V",
    city: "Madurai",
    mobile: "9842110006",
    role: "AR Executive",
    certCode: "NON-CERT",
    certName: "Non-Certified",
    score: 81,
  },
  {
    email: "demo.hiring.07@talentera.in",
    fullName: "Keerthana S",
    city: "Coimbatore",
    mobile: "9842110007",
    role: "Medical Coder",
    certCode: "CCS",
    certName: "Certified Coding Specialist",
    score: 90,
  },
  {
    email: "demo.hiring.08@talentera.in",
    fullName: "Harishankar N",
    city: "Coimbatore",
    mobile: "9842110008",
    role: "Junior Coder",
    certCode: "CPC",
    certName: "Certified Professional Coder",
    score: 84,
  },
  {
    email: "demo.hiring.09@talentera.in",
    fullName: "Lavanya Devi",
    city: "Chennai",
    mobile: "9842110009",
    role: "Medical Biller",
    certCode: "CPC",
    certName: "Certified Professional Coder",
    score: 92,
  },
  {
    email: "demo.hiring.10@talentera.in",
    fullName: "Gokulnath R",
    city: "Coimbatore",
    mobile: "9842110010",
    role: "Medical Coder",
    certCode: "CPC",
    certName: "Certified Professional Coder",
    score: 94,
  },
];

function futureDateStr(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 86400000);
  return d.toISOString().slice(0, 10);
}

function futureIso(hoursAhead) {
  return new Date(Date.now() + hoursAhead * 3600000).toISOString();
}

function pastIso(hoursAgo) {
  return new Date(Date.now() - hoursAgo * 3600000).toISOString();
}

function offerSnap(hrObj) {
  const p = hrObj.offerProposal || {};
  return JSON.stringify([
    p.designation || "",
    p.department || "",
    p.workLocation || "",
    p.proposedDoj || "",
    p.validTill || "",
    p.template || "",
    Array.isArray(p.extraTerms) ? p.extraTerms : [],
    Number(hrObj.offeredCtc) || 0,
  ]);
}

async function seed() {
  await connectDB();

  const company = await Company.findOne({ email: ADMIN_EMAIL });
  if (!company) throw new Error(`Company admin ${ADMIN_EMAIL} not found.`);

  const hrUser = await CompanyUser.findOne({ email: HR_EMAIL, companyId: company._id });
  if (!hrUser) throw new Error(`HR Executive ${HR_EMAIL} not found under company.`);

  const panelUser = await CompanyUser.findOne({ email: PANEL_EMAIL, companyId: company._id });
  if (!panelUser) throw new Error(`Panel / technical user ${PANEL_EMAIL} not found under company.`);

  const companyId = company._id;
  const hrId = String(hrUser._id);
  const panelId = String(panelUser._id);

  // 1. Ensure company profile & team metadata are clean for testing
  company.isVerified = true;
  company.kycStatus = "verified";
  company.verifiedAt = company.verifiedAt || new Date();
  company.kycVerifiedAt = company.kycVerifiedAt || new Date();
  if (!company.completedStages || company.completedStages.length < 3) {
    company.completedStages = ["1a", "1b", "2", "3", "4", "5", "6", "7", "8", "9"];
  }
  await company.save();

  hrUser.active = true;
  hrUser.city = hrUser.city || "Coimbatore";
  hrUser.designation = hrUser.designation || "HR Executive";
  hrUser.responsibility = hrUser.responsibility || "HR Round & Offer Management";
  hrUser.rounds = ["hr"];
  hrUser.availability = hrUser.availability || "Mon-Sat, 10am-7pm";
  await hrUser.save();

  panelUser.active = true;
  panelUser.designation = panelUser.designation || "Technical Lead";
  panelUser.responsibility = panelUser.responsibility || "Technical & Specialty Evaluation";
  panelUser.expertise = panelUser.expertise || "Medical Coding (CPC/CCS), Billing & AR";
  panelUser.rounds = [];
  panelUser.availability = panelUser.availability || "Mon-Sat, 9am-7pm";
  await panelUser.save();

  // 2. Publish & enrich the 4 existing approved Jobs under this company
  const existingJobs = await Job.find({ companyId }).sort({ createdAt: 1 });
  const roleDefaults = {
    "TLT-2026-1656": {
      roletitle: "Junior Medical Coder",
      workmode: "Onsite",
      location: "Coimbatore",
      ctclabel: "2.8 - 4.2 LPA",
      experience: "0-2 yrs",
      openings: 12,
      shift: "Day Shift",
    },
    "TLT-2026-3237": {
      roletitle: "Junior Medical Biller",
      workmode: "Hybrid",
      location: "Coimbatore",
      ctclabel: "2.4 - 3.8 LPA",
      experience: "0-2 yrs",
      openings: 8,
      shift: "Day Shift",
    },
    "TLT-2026-3688": {
      roletitle: "AR Caller Executive",
      workmode: "Onsite",
      location: "Chennai",
      ctclabel: "2.5 - 3.6 LPA",
      experience: "0-1 yrs",
      openings: 10,
      shift: "Night Shift",
    },
    "TLT-2026-1556": {
      roletitle: "Junior Coder",
      workmode: "Onsite",
      location: "Coimbatore",
      ctclabel: "2.6 - 3.5 LPA",
      experience: "0-1 yrs",
      openings: 6,
      shift: "Day Shift",
    },
  };
  for (const job of existingJobs) {
    const def = roleDefaults[job.jobId];
    job.published = true;
    job.approvalStatus = "approved";
    if (def) {
      job.fields = {
        ...(job.fields || {}),
        roletitle: def.roletitle,
        workmode: job.fields?.workmode || def.workmode,
        worklocation: job.fields?.worklocation || [def.location],
        city: job.fields?.city || def.location,
        ctcrange: job.fields?.ctcrange || def.ctclabel,
        experience: job.fields?.experience || def.experience,
        openings: job.fields?.openings || def.openings,
        shift: job.fields?.shift || def.shift,
      };
      job.markModified("fields");
    }
    await job.save();
  }

  // 3. Configure HiringSetup + Exam link + Questions
  const examDoc = await HiringExam.findOne({ companyId }).sort({ createdAt: -1 }).lean();
  let setup = await HiringSetup.findOne({ companyId });
  if (!setup) {
    setup = new HiringSetup({ companyId, integrationKey: "demo_" + String(companyId).slice(-8) });
  }
  setup.panels = [
    {
      name: "Medical Coding & Audit Panel",
      specialty: "Medical Coding",
      keywords: "cpc, ccs, icd-10, cpt, coding, audits",
      isFloater: false,
      capacity: 0,
      members: [{ name: panelUser.name, email: panelUser.email }],
    },
    {
      name: "General Floater Panel",
      specialty: "General",
      keywords: "billing, ar, medical coding",
      isFloater: true,
      capacity: 0,
      members: [{ name: panelUser.name, email: panelUser.email }],
    },
  ];
  setup.hrs = [
    {
      name: hrUser.name,
      role: "hr_member",
      city: "Coimbatore",
      specialty: "Medical Coding, Billing & AR",
      email: hrUser.email,
    },
  ];
  setup.workflow = { exam: true, technical: true, hr: true };
  setup.roundOrder = "technical_first";
  setup.panelCanAddRounds = true;
  setup.examCutoffPct = 65;
  setup.technicalCutoffPct = 60;
  setup.hrCutoffPct = 60;
  setup.technicalDurationMin = 45;
  setup.hrDurationMin = 30;
  setup.hrAllocMode = "confirm";
  setup.officeAddress = setup.officeAddress || "142 Avinashi Road, Peelamedu, Coimbatore 641004";
  setup.meetingLink = setup.meetingLink || "https://meet.google.com/tlt-demo-panel";
  setup.documentsToCarry = setup.documentsToCarry || "Aadhaar card, 1 copy of updated resume, AAPC/AHIMA certificate";
  setup.interviewInstructions = setup.interviewInstructions || "Join 5 minutes early with camera on and stable internet.";
  setup.scorecardCriteria = ["ICD-10 / CPT Knowledge", "Coding Accuracy", "Clinical Documentation Review", "Communication"];
  setup.checklistQuestions = [
    "Understands ICD-10-CM official coding guidelines and chapter-specific notes",
    "Accurately applies CPT modifiers (25, 59, XS, 26/TC)",
    "Identifies E/M leveling based on MDM and time criteria",
    "Demonstrates clarity on HIPAA and PHI compliance",
    "Handles denial/rejection root-cause scenarios clearly",
  ];
  setup.qaQuestions = [
    { q: "When do you append Modifier 25 vs Modifier 59?", a: "Modifier 25 applies to a significant, separately identifiable E/M service; Modifier 59 marks distinct procedural services." },
    { q: "How do you validate medical necessity during chart audits?", a: "Verify documented diagnosis links cleanly to CPT procedure billed and payer LCD/NCD policies." },
    { q: "Explain key steps when handling an NCCI bundling edit.", a: "Check indicator (0/1), verify documentation for separate site/session, apply appropriate modifier only when supported." },
  ];
  setup.hrManualQuestions = [
    "Tell me about your career goals in Healthcare RCM over the next 2 years.",
    "Are you comfortable with rotational shifts and Coimbatore/Chennai office reporting?",
  ];
  if (examDoc) setup.defaultExamId = String(examDoc._id);
  setup.rewardWaitDays = 90;
  await setup.save();

  // 4. Upsert 4 Employees for Referral verification & tracking
  const empSpecs = [
    { employeeId: "EMP101", name: "Arjun Menon", email: "arjun.menon@aaaacompany.demo", department: "Medical Coding", active: true },
    { employeeId: "EMP102", name: "Kavya Nair", email: "kavya.nair@aaaacompany.demo", department: "Billing & AR", active: true },
    { employeeId: "EMP103", name: "Siddharth Rao", email: "siddharth.rao@aaaacompany.demo", department: "Quality Audits", active: true },
    { employeeId: "EMP104", name: "Meenakshi Sundaram", email: "meenakshi.s@aaaacompany.demo", department: "HR & Operations", active: true },
  ];
  const empDocs = {};
  for (const e of empSpecs) {
    const doc = await Employee.findOneAndUpdate(
      { companyId, employeeId: e.employeeId },
      { $set: { companyId, ...e } },
      { upsert: true, new: true }
    );
    empDocs[e.employeeId] = doc;
  }

  // 5. Upsert 10 dedicated demo Candidates
  const demoPassHash = await bcrypt.hash("DemoCandidate2026!", 10);
  const candIds = [];
  const candMap = {};
  for (let i = 0; i < DEMO_CANDIDATES.length; i += 1) {
    const c = DEMO_CANDIDATES[i];
    const cand = await Candidate.findOneAndUpdate(
      { email: c.email },
      {
        $set: {
          email: c.email,
          passwordHash: demoPassHash,
          candidateType: "fresher",
          isVerified: true,
          isSubmitted: true,
          submittedAt: new Date(),
          completedStages: [1, 2, 3, 4, 5, 6, 7, 8],
          talenteraScore: c.score,
          referralCode: `TAL-DEMO0${i + 1}`,
          stage1: {
            fullName: c.fullName,
            city: c.city,
            mobile: c.mobile,
            email: c.email,
            currentRole: c.role,
            experience: "Fresher",
            aadhaarVerified: true,
            aadhaarStatus: "VERIFIED",
          },
          stage2: {
            academyName: "Manvi Medical Coding Academy",
            courseName: "CPC & RCM Career Track",
            branch: c.city,
            batch: "JAN-HCC-01",
            verified: true,
            approvedAt: pastIso(240),
          },
          stage3: {
            certCode: c.certCode,
            certName: c.certName,
            certStatus: c.certCode === "NON-CERT" ? "non-certified" : "verified",
            nonCertified: c.certCode === "NON-CERT",
            memberId: c.certCode === "NON-CERT" ? "" : `019482${i}`,
          },
          stage4: {
            foundationScore: c.score,
            score: c.score,
            passed: true,
            medal: c.score >= 90 ? "Gold" : "Silver",
          },
          stage5: {
            overallScore: Math.max(75, c.score - 3),
            aiScore: Math.max(75, c.score - 3),
            verified: true,
            approvedAt: pastIso(180),
          },
          stage6: {
            chartsCompleted: 25,
            totalCharts: 25,
            accuracy: 92,
            overallAccuracy: 92,
          },
          stage8: {
            liveForHiring: true,
            isLive: true,
            employmentStatus: "Job Seeker",
          },
        },
      },
      { upsert: true, new: true }
    );
    candIds.push(cand._id);
    candMap[c.email] = cand;
  }

  // Clean only previous seeded demo applications for this company so re-runs stay idempotent
  await Application.deleteMany({ companyId, candidateId: { $in: candIds } });

  const examIdStr = examDoc ? String(examDoc._id) : "";
  const dojFuture = futureDateStr(25);
  const validFuture = futureDateStr(10);

  // Build 10 applications spanning Admin, Technical Panel (techdharsin), and HR Executive (hrdharsin)
  const lvHr = {
    hrId,
    hrName: hrUser.name,
    hrRole: "hr_member",
    status: "completed",
    enteredAt: pastIso(72),
    completedAt: pastIso(12),
    decision: "hire",
    reason: "Strong communication, CPC verified, flexible with shift & Coimbatore reporting.",
    offeredCtc: 3.8,
    bgv: { method: "digital", label: "Digital verification via Talentera", status: "verified", note: "All KYC & CPC docs confirmed", updatedAt: pastIso(6) },
    scores: { salary: 9, relocation: 9, shift: 8, notice: 10, fit: 9 },
    totalPct: 90,
    passMark: 60,
    passed: true,
    offerProposal: {
      designation: "Junior Medical Biller",
      department: "Billing & AR",
      workLocation: "Coimbatore",
      proposedDoj: dojFuture,
      validTill: validFuture,
      template: "standard",
      extraTerms: ["5-day work week", "Medical insurance from Day 1"],
      proposedBy: hrUser.name,
      at: pastIso(10),
    },
  };

  const gkHr = {
    hrId,
    hrName: hrUser.name,
    hrRole: "hr_member",
    status: "completed",
    enteredAt: pastIso(240),
    completedAt: pastIso(120),
    decision: "hire",
    reason: "Top scorer in Coding assessment and Technical panel; immediate joiner.",
    offeredCtc: 4.2,
    bgv: { method: "digital", label: "Digital verification via Talentera", status: "verified", updatedAt: pastIso(110) },
    scores: { salary: 9, relocation: 9, shift: 9, notice: 10, fit: 9 },
    totalPct: 92,
    passMark: 60,
    passed: true,
    offerProposal: {
      designation: "Junior Medical Coder",
      department: "Medical Coding",
      workLocation: "Coimbatore",
      proposedDoj: futureDateStr(-2),
      validTill: futureDateStr(5),
      template: "standard",
      extraTerms: [],
      proposedBy: hrUser.name,
      at: pastIso(115),
    },
  };

  const appsToSeed = [
    // 1. Applied - ready for Admin to shortlist & allocate assessment (includes unverified RCM Academy referral)
    {
      candidateId: candMap["demo.hiring.01@talentera.in"]._id,
      companyId,
      jobId: "TLT-2026-1656",
      status: "applied",
      coverNote: "CPC certified fresher ready for immediate Medical Coding placement in Coimbatore.",
      hiring: {
        stage: "applied",
        audit: [{ at: pastIso(48), by: "Candidate", action: "Applied", note: "Application submitted" }],
      },
      referral: {
        source: "rcm_academy",
        employeeId: "ACA-204",
        employeeName: "Manvi Coding Academy",
        relationship: "Academy Counselor",
        verified: false,
        status: "submitted",
        confirmedAt: new Date(),
        reward: { status: "none" },
      },
    },
    // 2. Exam in progress / awaiting candidate submit
    {
      candidateId: candMap["demo.hiring.02@talentera.in"]._id,
      companyId,
      jobId: "TLT-2026-3237",
      status: "shortlisted",
      coverNote: "Completed billing foundation; excited to join the Revenue Cycle team.",
      hiring: {
        stage: "exam",
        exam: {
          examId: examIdStr,
          title: examDoc?.title || "Medical Coding - Talentera Library",
          allocatedAt: pastIso(24),
          allocatedBy: "Dharsin (Admin)",
          status: "allocated",
        },
        audit: [
          { at: pastIso(30), by: "Admin", action: "Shortlisted", note: "" },
          { at: pastIso(24), by: "Admin", action: "Exam allocated", note: examDoc?.title || "Assessment" },
        ],
      },
      referral: {
        source: "talentera_employee",
        employeeId: empDocs.EMP101.employeeId,
        employeeName: empDocs.EMP101.name,
        employeeRef: empDocs.EMP101._id,
        relationship: "Colleague",
        verified: true,
        status: "submitted",
        confirmedAt: new Date(),
        reward: { status: "none" },
      },
    },
    // 3. Exam completed (84%) - awaiting Admin evaluation & allocation to Technical Panel
    {
      candidateId: candMap["demo.hiring.03@talentera.in"]._id,
      companyId,
      jobId: "TLT-2026-1656",
      status: "shortlisted",
      coverNote: "CPC-A holder with 85% Talentera score seeking outpatient coding role.",
      hiring: {
        stage: "exam",
        exam: {
          examId: examIdStr,
          title: examDoc?.title || "Medical Coding - Talentera Library",
          allocatedAt: pastIso(36),
          startedAt: pastIso(18),
          completedAt: pastIso(17),
          score: 84,
          passed: true,
          status: "completed",
        },
        audit: [
          { at: pastIso(36), by: "Admin", action: "Exam allocated", note: "" },
          { at: pastIso(17), by: "System", action: "Exam submitted", note: "Score 84%" },
        ],
      },
      referral: {
        source: "rcm_company",
        employeeId: "RCM-EMP45",
        employeeName: "Rajesh K",
        relationship: "Ex-Colleague",
        verified: false,
        status: "submitted",
        confirmedAt: new Date(),
        reward: { status: "none" },
      },
    },
    // 4. Technical round (assigned to techdharsin) - Virtual scheduled tomorrow
    {
      candidateId: candMap["demo.hiring.04@talentera.in"]._id,
      companyId,
      jobId: "TLT-2026-1656",
      status: "interviewing",
      interviewType: "Virtual",
      interviewScheduledAt: new Date(futureIso(20)),
      interviewTimeText: futureIso(20),
      interviewMeetingLink: "https://meet.google.com/tlt-demo-tech-01",
      interviewConfirmed: true,
      hiring: {
        stage: "technical",
        exam: { score: 88, passed: true, allocatedAt: pastIso(72), completedAt: pastIso(48), status: "completed" },
        technical: {
          panelName: "Medical Coding & Audit Panel",
          assignedMemberId: panelId,
          assignedMemberName: panelUser.name,
          assignedMemberIds: [panelId],
          assignedMemberNames: [panelUser.name],
          mode: "virtual",
          scheduledAt: futureIso(20),
          meetingLink: "https://meet.google.com/tlt-demo-tech-01",
          instructions: "Keep camera on; focus on ICD-10-CM & Modifier scenarios.",
          status: "scheduled",
        },
        audit: [
          { at: pastIso(48), by: "System", action: "Exam passed", note: "88%" },
          { at: pastIso(24), by: "Admin", action: "Allocated to panel member", note: `${panelUser.name} (technical)` },
        ],
      },
      referral: {
        source: "talentera_employee",
        employeeId: empDocs.EMP102.employeeId,
        employeeName: empDocs.EMP102.name,
        employeeRef: empDocs.EMP102._id,
        relationship: "Friend",
        verified: true,
        status: "submitted",
        confirmedAt: new Date(),
        reward: { status: "none" },
      },
    },
    // 5. Technical round (assigned to techdharsin) - Walk-in Today / Ready to score
    {
      candidateId: candMap["demo.hiring.05@talentera.in"]._id,
      companyId,
      jobId: "TLT-2026-3237",
      status: "interviewing",
      interviewType: "In-office",
      interviewScheduledAt: new Date(pastIso(0.5)),
      interviewTimeText: pastIso(0.5),
      interviewConfirmed: true,
      hiring: {
        stage: "technical",
        exam: { score: 82, passed: true, allocatedAt: pastIso(60), completedAt: pastIso(36), status: "completed" },
        technical: {
          panelName: "General Floater Panel",
          assignedMemberId: panelId,
          assignedMemberName: panelUser.name,
          assignedMemberIds: [panelId],
          assignedMemberNames: [panelUser.name],
          mode: "offline",
          scheduledAt: pastIso(0.5),
          office: "142 Avinashi Road, Peelamedu, Coimbatore 641004",
          checkinToken: "WALK-8421",
          checkedInAt: pastIso(0.6),
          joinedAt: pastIso(0.5),
          panelJoinedAt: pastIso(0.4),
          status: "in_progress",
        },
        audit: [
          { at: pastIso(24), by: "Admin", action: "Allocated to panel member", note: `${panelUser.name} (technical)` },
          { at: pastIso(0.6), by: "Candidate", action: "Checked in for walk-in", note: "WALK-8421" },
        ],
      },
    },
    // 6. Technical round (assigned to techdharsin) - Unscheduled (for scheduling / adding link test)
    {
      candidateId: candMap["demo.hiring.06@talentera.in"]._id,
      companyId,
      jobId: "TLT-2026-3688",
      status: "interviewing",
      hiring: {
        stage: "technical",
        exam: { score: 78, passed: true, allocatedAt: pastIso(50), completedAt: pastIso(30), status: "completed" },
        technical: {
          panelName: "General Floater Panel",
          assignedMemberId: panelId,
          assignedMemberName: panelUser.name,
          assignedMemberIds: [panelId],
          assignedMemberNames: [panelUser.name],
          status: "pending",
        },
        audit: [
          { at: pastIso(15), by: "Admin", action: "Allocated to panel member", note: `${panelUser.name} (technical)` },
        ],
      },
      referral: {
        source: "registered_candidate",
        employeeId: "TAL-DEMO01",
        employeeName: "Ananya Krishnan",
        relationship: "Classmate",
        verified: false,
        status: "submitted",
        confirmedAt: new Date(),
        reward: { status: "none" },
      },
    },
    // 7. HR round (assigned to hrdharsin) - Technical passed 88%, HR Virtual tomorrow
    {
      candidateId: candMap["demo.hiring.07@talentera.in"]._id,
      companyId,
      jobId: "TLT-2026-1656",
      status: "interviewing",
      interviewType: "Virtual",
      interviewScheduledAt: new Date(futureIso(28)),
      interviewTimeText: futureIso(28),
      interviewMeetingLink: "https://meet.google.com/tlt-demo-hr-01",
      interviewConfirmed: true,
      hiring: {
        stage: "hr",
        exam: { score: 89, passed: true, allocatedAt: pastIso(96), completedAt: pastIso(72), status: "completed" },
        technical: {
          panelName: "Medical Coding & Audit Panel",
          assignedMemberId: panelId,
          assignedMemberName: panelUser.name,
          assignedMemberIds: [panelId],
          assignedMemberNames: [panelUser.name],
          avgScore: 88,
          decision: "pass",
          status: "completed",
          completedAt: pastIso(24),
          scores: [{ member: panelUser.name, mode: "sliders", pct: 88, notes: "Strong inpatient DRG & CPT knowledge.", at: pastIso(24) }],
        },
        hr: {
          hrId,
          hrName: hrUser.name,
          hrRole: "hr_member",
          assignedMemberId: hrId,
          assignedMemberName: hrUser.name,
          assignedMemberIds: [hrId],
          assignedMemberNames: [hrUser.name],
          status: "pending",
          enteredAt: pastIso(20),
          interview: {
            mode: "virtual",
            modeLabel: "Virtual (camera on)",
            type: "standard",
            typeLabel: "Standard HR round",
            scheduledAt: futureIso(28),
            meetingLink: "https://meet.google.com/tlt-demo-hr-01",
            scheduledBy: "Admin",
            scheduledOn: pastIso(18),
          },
          questions: {
            selected: [
              { id: "q1", text: "Tell me about yourself." },
              { id: "q3", text: "Why do you want to join our company?" },
              { id: "q8", text: "Are you willing to work night shifts and rotational shifts?" },
              { id: "q10", text: "How soon can you join?" },
            ],
            manual: ["Expectations on joining Coimbatore delivery floor?"],
          },
        },
        audit: [
          { at: pastIso(24), by: panelUser.name, action: "Panel feedback (technical)", note: "ADVANCE 88%" },
          { at: pastIso(20), by: "Admin", action: "Allocated to HR", note: hrUser.name },
        ],
      },
      referral: {
        source: "talentera_employee",
        employeeId: empDocs.EMP101.employeeId,
        employeeName: empDocs.EMP101.name,
        employeeRef: empDocs.EMP101._id,
        relationship: "Colleague",
        verified: true,
        status: "submitted",
        confirmedAt: new Date(),
        reward: { status: "none" },
      },
    },
    // 8. HR round (assigned to hrdharsin) - Joined today, ready for HR Scorecard + Offer Proposal
    {
      candidateId: candMap["demo.hiring.08@talentera.in"]._id,
      companyId,
      jobId: "TLT-2026-1556",
      status: "interviewing",
      interviewType: "Virtual",
      interviewScheduledAt: new Date(pastIso(1)),
      interviewTimeText: pastIso(1),
      interviewMeetingLink: "https://meet.google.com/tlt-demo-hr-02",
      interviewConfirmed: true,
      hiring: {
        stage: "hr",
        exam: { score: 83, passed: true, allocatedAt: pastIso(90), completedAt: pastIso(65), status: "completed" },
        technical: {
          panelName: "Medical Coding & Audit Panel",
          assignedMemberId: panelId,
          assignedMemberName: panelUser.name,
          assignedMemberIds: [panelId],
          assignedMemberNames: [panelUser.name],
          avgScore: 82,
          decision: "pass",
          status: "completed",
          completedAt: pastIso(28),
          scores: [{ member: panelUser.name, mode: "sliders", pct: 82, notes: "Solid coding fundamentals.", at: pastIso(28) }],
        },
        hr: {
          hrId,
          hrName: hrUser.name,
          hrRole: "hr_member",
          assignedMemberId: hrId,
          assignedMemberName: hrUser.name,
          assignedMemberIds: [hrId],
          assignedMemberNames: [hrUser.name],
          status: "pending",
          enteredAt: pastIso(26),
          joinedAt: pastIso(1),
          panelJoinedAt: pastIso(0.9),
          interview: {
            mode: "virtual",
            modeLabel: "Virtual (camera on)",
            type: "standard",
            typeLabel: "Standard HR round",
            scheduledAt: pastIso(1),
            meetingLink: "https://meet.google.com/tlt-demo-hr-02",
            scheduledBy: hrUser.name,
            scheduledOn: pastIso(25),
          },
          questions: {
            selected: [
              { id: "q1", text: "Tell me about yourself." },
              { id: "q9", text: "Are you comfortable working from the office?" },
              { id: "q10", text: "How soon can you join?" },
            ],
            manual: [],
          },
        },
        audit: [
          { at: pastIso(28), by: panelUser.name, action: "Panel feedback (technical)", note: "ADVANCE 82%" },
          { at: pastIso(1), by: "Candidate", action: "Joined HR interview", note: "" },
        ],
      },
    },
    // 9. Approval stage (Admin Approved Offer!) -> HR (hrdharsin) can immediately click Send Offer
    {
      candidateId: candMap["demo.hiring.09@talentera.in"]._id,
      companyId,
      jobId: "TLT-2026-3237",
      status: "interviewing",
      hiring: {
        stage: "approval",
        exam: { score: 91, passed: true, allocatedAt: pastIso(120), completedAt: pastIso(96), status: "completed" },
        technical: {
          panelName: "General Floater Panel",
          assignedMemberId: panelId,
          assignedMemberName: panelUser.name,
          assignedMemberIds: [panelId],
          assignedMemberNames: [panelUser.name],
          avgScore: 90,
          decision: "pass",
          status: "completed",
          completedAt: pastIso(75),
          scores: [{ member: panelUser.name, mode: "sliders", pct: 90, notes: "Excellent denial management knowledge.", at: pastIso(75) }],
        },
        hr: lvHr,
        offerFlow: {
          status: "approved",
          version: 1,
          submittedAt: pastIso(10),
          submittedBy: hrUser.name,
          reviewedAt: pastIso(4),
          reviewedBy: "Dharsin (Admin)",
          comment: "Approved at 3.8 LPA. Ready for HR to send offer letter.",
          approvedSnapshot: offerSnap(lvHr),
          history: [
            { at: pastIso(10), by: hrUser.name, action: "Sent for approval", note: "Junior Medical Biller - 3.8 LPA" },
            { at: pastIso(4), by: "Dharsin (Admin)", action: "Approved", note: "Approved at 3.8 LPA" },
          ],
        },
        approval: {
          decision: "approve",
          selected: true,
          selectedAt: pastIso(4),
          selectedBy: "Dharsin (Admin)",
        },
        audit: [
          { at: pastIso(12), by: hrUser.name, action: "HR scorecard submitted", note: "90% · Recommended" },
          { at: pastIso(4), by: "Dharsin (Admin)", action: "Offer approved", note: "HR can now send it to the candidate" },
        ],
      },
      referral: {
        source: "talentera_employee",
        employeeId: empDocs.EMP103.employeeId,
        employeeName: empDocs.EMP103.name,
        employeeRef: empDocs.EMP103._id,
        relationship: "Mentor",
        verified: true,
        status: "submitted",
        confirmedAt: new Date(),
        reward: { status: "none" },
      },
    },
    // 10. Offered & Accepted & Joined -> HR sees Joined / Relieving; Admin sees Hired Referral with Eligible Reward
    {
      candidateId: candMap["demo.hiring.10@talentera.in"]._id,
      companyId,
      jobId: "TLT-2026-1656",
      status: "hired",
      hiring: {
        stage: "offered",
        exam: { score: 92, passed: true, allocatedAt: pastIso(300), completedAt: pastIso(260), status: "completed" },
        technical: {
          panelName: "Medical Coding & Audit Panel",
          assignedMemberId: panelId,
          assignedMemberName: panelUser.name,
          assignedMemberIds: [panelId],
          assignedMemberNames: [panelUser.name],
          avgScore: 91,
          decision: "pass",
          status: "completed",
          completedAt: pastIso(245),
          scores: [{ member: panelUser.name, mode: "sliders", pct: 91, notes: "Top technical performer.", at: pastIso(245) }],
        },
        hr: gkHr,
        offerFlow: {
          status: "sent",
          version: 1,
          sentAt: pastIso(100),
          sentBy: hrUser.name,
          reviewedBy: "Dharsin (Admin)",
          approvedSnapshot: offerSnap(gkHr),
          history: [
            { at: pastIso(115), by: hrUser.name, action: "Sent for approval", note: "Junior Medical Coder - 4.2 LPA" },
            { at: pastIso(105), by: "Dharsin (Admin)", action: "Approved", note: "" },
            { at: pastIso(100), by: hrUser.name, action: "Sent to candidate", note: "Junior Medical Coder - 4.2 LPA" },
          ],
        },
        offer: {
          letterNo: "TLT-OFR-DEMO01",
          role: "Junior Medical Coder",
          department: "Medical Coding",
          workLocation: "Coimbatore",
          ctc: 4.2,
          joinDate: futureDateStr(-2),
          sentAt: pastIso(100),
          sentBy: hrUser.name,
          status: "accepted",
          respondedAt: pastIso(80),
        },
        joining: {
          status: "joined",
          joinedAt: pastIso(30),
          markedBy: hrUser.name,
          note: "Joined Coimbatore onboarding batch.",
        },
        audit: [
          { at: pastIso(100), by: hrUser.name, action: "Offer sent", note: "4.2 LPA" },
          { at: pastIso(80), by: "Candidate", action: "Offer accepted", note: "" },
          { at: pastIso(30), by: hrUser.name, action: "Candidate joined", note: "Onboarded" },
        ],
      },
      referral: {
        source: "talentera_employee",
        employeeId: empDocs.EMP102.employeeId,
        employeeName: empDocs.EMP102.name,
        employeeRef: empDocs.EMP102._id,
        relationship: "Colleague",
        verified: true,
        status: "joined",
        hiredAt: new Date(pastIso(80)),
        joinedAt: new Date(pastIso(30)),
        emailSentAt: new Date(pastIso(80)),
        confirmedAt: new Date(pastIso(310)),
        reward: {
          status: "eligible",
          eligibleOn: new Date(pastIso(2)),
          note: "Auto-eligible after 90-day benchmark",
        },
      },
    },
  ];

  await Application.insertMany(appsToSeed);

  // Add inbox notification items for panel & HR logins so their bell/inbox isn't empty
  await CompanyUser.updateOne(
    { _id: panelUser._id },
    {
      $set: {
        inbox: [
          { id: "demo_p1", title: "3 technical interviews assigned", message: "Karthik Subramanian, Sneha Rajagopal & Manoj Kumar V are awaiting your evaluation.", at: new Date().toISOString(), read: false },
        ],
      },
    }
  );
  await CompanyUser.updateOne(
    { _id: hrUser._id },
    {
      $set: {
        inbox: [
          { id: "demo_h1", title: "Offer approved for Lavanya Devi", message: "Admin approved 3.8 LPA offer. Open HR Desk to send offer letter.", at: new Date().toISOString(), read: false },
          { id: "demo_h2", title: "2 HR interviews in your queue", message: "Keerthana S (scheduled) and Harishankar N (joined) are assigned to you.", at: new Date().toISOString(), read: false },
        ],
      },
    }
  );

  // Keep Notification collection clean too
  await Notification.updateOne(
    { recipientType: "company", recipientId: String(companyId), title: "Hiring Demo Data Ready" },
    {
      $set: {
        recipientType: "company",
        recipientId: String(companyId),
        title: "Hiring Demo Data Ready",
        message: "10 demo candidates, 4 published jobs, 4 employees, and referral records seeded across all rounds.",
        type: "system",
        read: false,
      },
    },
    { upsert: true }
  );

  console.log("=== COMPANY DEMO SEED COMPLETE ===");
  console.log("Company:", company.companyName, String(company._id));
  console.log("Admin:", company.email);
  console.log("HR Executive:", hrUser.email, "| id:", hrId, "| role:", hrUser.role);
  console.log("Panel / Tech:", panelUser.email, "| id:", panelId, "| role:", panelUser.role);
  console.log("Seeded jobs published:", existingJobs.length);
  console.log("Seeded employees:", Object.keys(empDocs).length);
  console.log("Seeded demo applications:", appsToSeed.length);

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error("SEED_DEMO_COMPANY_ERROR:", err);
  process.exit(1);
});
