const express = require("express");
const Candidate = require("../models/Candidate");
const Company = require("../models/Company");
const Academy = require("../models/Academy");
const College = require("../models/College");
const HiringSetup = require("../models/HiringSetup");
const CollegeBulkUpload = require("../models/CollegeBulkUpload");
const { buildCollegeOverview } = require("../utils/collegeOverview");
const { effectiveStages } = require("../utils/stageProgress");
const { buildDailyUpdates, todayKey } = require("../utils/dailyUpdates");
const AcademyBatch = require("../models/AcademyBatch");
const AcademyActivityEvent = require("../models/AcademyActivityEvent");
const Application = require("../models/Application");
const Job = require("../models/Job");
const Staff = require("../models/Staff");
const Notification = require("../models/Notification");
const InterviewQuestion = require("../models/InterviewQuestion");
const AssessmentQuestion = require("../models/AssessmentQuestion");
const { DEFAULT_ASSESSMENT_QUESTIONS } = require("../data/defaultAssessmentQuestions");
const AuditLog = require("../models/AuditLog");
const StaffLead = require("../models/StaffLead");
const { stripSeedCourses, stripSeedQuestions, realBranches } = require("../utils/academyData");
const crypto = require("crypto");
const { validateAadhaarNumber } = require("../utils/verhoeffBackend");
const RetakeRequest = require("../models/RetakeRequest");
const { sendRetakeApprovedEmail, sendRetakeRejectedEmail } = require("../utils/emailService");
const bcrypt = require("bcryptjs");
const { requireStaffAuth, signToken } = require("../middleware/auth");
const { authLimiter, otpLimiter } = require("../middleware/rateLimit");
const { mountResetRoutes } = require("../utils/accountReset");
const { getPlan, PLANS } = require("../config/plans");
const logger = require("../utils/logger");
const fs = require("fs");
const path = require("path");
const { announcePostedJob, announceOnboardingJd } = require("../utils/jobAlerts");
const { isCloudinaryConfigured, uploadBufferToCloudinary } = require("../config/cloudinary");
const { startLiveVerifySession, captureLiveVerifyResult, closeLiveVerifySession } = require("../utils/liveVerifySession");
const { computeStage6Result } = require("../utils/stage6Score");

const router = express.Router();

// Records a staff action to the audit trail. Best-effort: a logging failure
// should never block the underlying action from completing, so this only
// logs a warning rather than throwing. See IMPROVEMENT_ROADMAP.md "No audit
// trail on staff actions."
async function recordAudit(req, { action, targetType, targetId, summary, meta }) {
  try {
    await AuditLog.create({
      staffId: req.staffId,
      staffName: req.staffName || "",
      action,
      targetType: targetType || "other",
      targetId: targetId ? String(targetId) : "",
      summary: summary || "",
      meta: meta || {},
    });
  } catch (err) {
    logger.warn(`Failed to record audit log entry (${action}): ${err.message}`);
  }
}

function toStr(val, fallback = "") {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  if (typeof val === "object") {
    if (val.name && typeof val.name === "string") return val.name;
    if (val.email && typeof val.email === "string") return val.email;
    if (val.label && typeof val.label === "string") return val.label;
    if (val.title && typeof val.title === "string") return val.title;
    try {
      return JSON.stringify(val);
    } catch {
      return fallback;
    }
  }
  return String(val);
}

// The one hardcoded sandbox account behind StaffLogin.jsx's "Quick Demo
// Auditor Sandbox Login" button. Auto-provisioned on first use ONLY for
// this exact email+password pair - never for an arbitrary unknown username.
const DEMO_STAFF_EMAIL = "anita.reddy@talentera.in";
const DEMO_STAFF_PASSWORD = "Password123";

// POST /api/staff/login - Staff login with real DB verification & JWT token
//
// SECURITY FIX (2026-08-21 bug audit): this route used to (1) silently
// auto-create AND log in as a brand-new staff/admin account for ANY
// username that didn't already exist, with no password required at all
// (defaulting to "Password123" if none was sent), and (2) for a username
// that DID exist, skip the bcrypt check entirely whenever the request
// simply omitted the password field. Together those meant anyone who could
// reach this endpoint - no browser, no invite, nothing - could hand
// themselves a valid staff JWT, which now gates KYC verification, the
// interview answer-key bank, the audit log, and billing/plan assignment.
// Staff accounts must be provisioned deliberately (see backend/seed.js);
// this route never creates one except for the one demo sandbox account
// below, and a password is always required and always verified.
router.post("/login", authLimiter, async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ message: "Staff ID/Email and password are required." });
  }

  try {
    const cleanUser = username.trim().toLowerCase();
    // The demo account has a publicly known password, so it cannot sign in where demo logins are off.
    if (cleanUser === DEMO_STAFF_EMAIL && password === DEMO_STAFF_PASSWORD && !require("../middleware/auth").demoLoginOn()) {
      return res.status(401).json({ message: "Invalid username or password." });
    }
    let staff = await Staff.findOne({
      $or: [{ username: cleanUser }, { email: cleanUser }],
    });

    if (!staff) {
      if (cleanUser !== DEMO_STAFF_EMAIL || password !== DEMO_STAFF_PASSWORD) {
        // Same message as a wrong password below - never reveal whether a
        // username exists to an unauthenticated caller.
        return res.status(401).json({ message: "Invalid username or password." });
      }
      staff = await Staff.create({
        username: DEMO_STAFF_EMAIL,
        email: DEMO_STAFF_EMAIL,
        passwordHash: await bcrypt.hash(DEMO_STAFF_PASSWORD, 10),
        name: "Anita Reddy",
        role: "Senior Operations Auditor",
        badge: "Gold Certified Lead",
      });
    } else {
      if (!staff.active) {
        return res.status(401).json({ message: "This staff account has been deactivated." });
      }
      const isMatch = await bcrypt.compare(password, staff.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ message: "Invalid username or password." });
      }
    }

    const token = signToken(staff._id, "staff");

    res.json({
      token,
      staff: {
        id: staff._id,
        username: staff.username,
        email: staff.email,
        role: staff.role,
        name: staff.name,
        badge: staff.badge,
      },
    });
  } catch (err) {
    logger.error(`Staff login error: ${err.message}`);
    res.status(500).json({ message: "Failed to authenticate staff account." });
  }
});

// POST /api/staff/demo-login - 1-Click Sandbox Staff/Auditor Login
router.post("/demo-login", (req, res, next) => require("../middleware/auth").demoLoginGate(req, res, next), async (req, res) => {
  try {
    let staff = await Staff.findOne({
      $or: [{ username: DEMO_STAFF_EMAIL }, { email: DEMO_STAFF_EMAIL }],
    });

    if (!staff) {
      staff = await Staff.create({
        username: DEMO_STAFF_EMAIL,
        email: DEMO_STAFF_EMAIL,
        passwordHash: await bcrypt.hash(DEMO_STAFF_PASSWORD, 10),
        name: "Anita Reddy",
        role: "Senior Operations Auditor",
        badge: "Gold Certified Lead",
      });
    }

    const token = signToken(staff._id, "staff");

    res.json({
      token,
      staff: {
        id: staff._id,
        username: staff.username,
        email: staff.email,
        role: staff.role,
        name: staff.name,
        badge: staff.badge,
      },
      message: "Logged in as Demo Staff Sandbox.",
    });
  } catch (err) {
    logger.error(`Demo staff login error: ${err.message}`);
    res.status(500).json({ message: "Failed to launch demo staff sandbox." });
  }
});

function timeAgo(d) {
  const ms = Date.now() - new Date(d).getTime();
  if (!isFinite(ms) || ms < 0) return "Recently";
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

// GET /api/staff/dashboard - Staff Operations Hub metrics (Protected)
router.get("/dashboard", requireStaffAuth, async (req, res) => {
  try {
    // Capped rather than truly paginated for now - this dashboard's queues
    // (incomingBucket, companyKycQueue, videoIntrosQueue, etc.) are all
    // derived in-memory from the full candidate/company lists, so real
    // pagination needs those derivations restructured around a paged query
    // instead of a full-collection fetch. Capping at a high bound at least
    // turns the previously fully-unbounded `.find()` into a bounded one -
    // see IMPROVEMENT_ROADMAP.md "No pagination on list endpoints."
    const DASHBOARD_FETCH_CAP = 1000;
    const now = new Date();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const verifyActions = ["verify_candidate", "verify_video_intro", "verify_certification"];

    const [
      candidates,
      companies,
      totalStaff,
      postedJobsForQueue,
      monthlyVerifyLogs,
      recentLeadDocs,
      realTotalCandidates,
      realTotalCompanies,
      realTotalAcademies,
      realTotalColleges,
      realVerifiedColleges,
      realPendingColleges,
      realFullyVerified,
      realAwaitingAudit,
      realActiveCandidates,
      realCompanyKycReview,
      verifiedTodayIds,
      placedThisMonthIds,
      ...stageCounts
    ] = await Promise.all([
      Candidate.find()
        .select("email mobile createdAt updatedAt completedStages staffVerification.pushedAt stage1.fullName stage1.mobile stage1.city stage1.currentRole stage2.academyName stage2.batch stage2.domain stage2.courseName stage3 stage4 stage5 stage8.aiInterview.videoUrl videoUrl documentVault")
        .sort({ createdAt: -1 })
        .limit(DASHBOARD_FETCH_CAP)
        .lean(),
      Company.find()
        .select("companyName contactName email mobile kycStatus kycSubmittedAt kycRejectionReason plan docVerifications jdPublished jobId jdPublishedAt jdApprovalStatus jdRejectionReason stage1a stage1b.pocname stage1b.pocmobile stage2.logosquare stage9.roletitle stage9.specialty stage9.location stage9.workmode stage9.openings")
        .limit(DASHBOARD_FETCH_CAP)
        .lean(),
      Staff.countDocuments(),
      Job.find()
        .select("companyId jobId publishedAt createdAt approvalStatus rejectionReason fields.roletitle fields.specialty fields.location fields.workmode fields.openings")
        .limit(DASHBOARD_FETCH_CAP)
        .lean(),
      AuditLog.find({
        action: { $in: verifyActions },
        createdAt: { $gte: new Date(now.getFullYear(), now.getMonth() - 4, 1) },
      }).select("createdAt").lean(),
      StaffLead.find().sort({ createdAt: -1 }).limit(50).lean(),
      Candidate.countDocuments({}),
      Company.countDocuments({}),
      Academy.countDocuments({}),
      College.countDocuments({}),
      College.countDocuments({ verificationStatus: "VERIFIED" }),
      College.countDocuments({ verificationStatus: { $in: ["PENDING", "UNDER_REVIEW"] } }),
      Candidate.countDocuments({ "completedStages.7": { $exists: true } }),
      Candidate.countDocuments({
        "completedStages.7": { $exists: false },
        $or: [
          { "completedStages.5": { $exists: true } },
          { "stage1.aadhaarVerified": true },
          { aadhaarVerified: true },
          { isSubmitted: true },
          { "staffVerification.pushedAt": { $ne: null } },
        ],
      }),
      Candidate.countDocuments({
        "stage8.liveForHiring": { $ne: false },
        $or: [{ isSubmitted: true }, { "stage8.liveForHiring": true }, { "stage8.isLive": true }],
      }),
      Company.countDocuments({ kycStatus: "under_review" }),
      AuditLog.distinct("targetId", { action: "verify_candidate", createdAt: { $gte: todayStart } }),
      Application.distinct("candidateId", { status: "hired", updatedAt: { $gte: thisMonthStart } }),
      ...[1, 2, 3, 4, 5, 6].map((n) => Candidate.countDocuments({ completedStages: n })),
    ]);

    const incomingBucket = candidates.map((c) => {
      const s1 = c.stage1 || {};
      const s2 = c.stage2 || {};
      const s3 = c.stage3 || {};
      const s4 = c.stage4 || {};
      const fullName = toStr(s1.fullName || (c.email ? c.email.split("@")[0] : "Candidate"), "Candidate");
      const initials = fullName
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2) || "CD";

      const stagesCount = (c.completedStages || []).length;
      const isVerified = stagesCount >= 8;
      const isAssessment = stagesCount >= 4;

      return {
        id: c._id,
        avatar: initials,
        name: fullName,
        studentName: fullName,
        academy: toStr(s2.academyName, "Not specified"),
        batch: toStr(s2.batch, ""),
        specialty: toStr(s1.currentRole || s2.domain, ""),
        course: toStr(s1.currentRole || s2.courseName, ""),
        cert: toStr(s3.certName || s3.name, c.completedStages?.includes(3) ? "Certified" : "Not certified"),
        location: toStr(s1.city, "—"),
        time: c.createdAt ? timeAgo(c.createdAt) : "Recently",
        createdAt: c.createdAt || null,
        pushed: !!(c.staffVerification && c.staffVerification.pushedAt),
        isVerifiedFinal: isVerified,
        score: s4.score ?? null,
        status: isVerified ? "Verified" : "Pending Verification",
        stage: isVerified ? "VERIFIED" : (c.staffVerification && c.staffVerification.pushedAt) ? "IN VERIFICATION QUEUE" : isAssessment ? "IN ASSESSMENT" : "PROFILE PENDING",
        stageColor: isVerified ? "#15803D" : (c.staffVerification && c.staffVerification.pushedAt) ? "#6D28D9" : isAssessment ? "#B45309" : "#475569",
        stageBg: isVerified ? "#DCFCE7" : (c.staffVerification && c.staffVerification.pushedAt) ? "#EDE9FE" : isAssessment ? "#FEF3C7" : "#F1F5F9",
      };
    });

    // Company Account & KYC queue
    const companyKycQueue = companies.map((comp) => {
      const s1a = comp.stage1a || {};
      const s1b = comp.stage1b || {};
      const s2 = comp.stage2 || {};

      const rawDocs = [
        { id: "kycgst", label: "GST Certificate", val: s1a.kycgst },
        { id: "kycpan", label: "PAN Card", val: s1a.kycpan },
        { id: "kycincorp", label: "Certificate of Incorporation", val: s1a.kycincorp },
        { id: "kyccheque", label: "Cancelled Cheque", val: s1a.kyccheque },
        { id: "msme", label: "MSME Certificate", val: s1a.msme },
        { id: "logosquare", label: "Company Logo", val: s2.logosquare },
      ];

      const docVerifications = comp.docVerifications || {};

      const docs = rawDocs.map((d) => {
        let docUrl = null;
        let docName = null;
        if (d.val) {
          if (typeof d.val === "string") {
            docUrl = d.val;
            docName = d.label;
          } else if (typeof d.val === "object") {
            docUrl = d.val.docUrl || d.val.url || d.val.fileUrl || null;
            docName = d.val.docName || d.val.name || d.label;
          }
        }
        const vState = docVerifications[d.id] || null;
        return {
          id: d.id,
          label: d.label,
          docUrl: toStr(docUrl, null),
          docName: toStr(docName, null),
          uploaded: Boolean(docUrl),
          isValid: vState ? Boolean(vState.isValid) : null,
          verificationNote: vState ? toStr(vState.note, "") : "",
        };
      });

      return {
        id: comp._id,
        companyName: toStr(comp.companyName || s1a.legalname, "Unnamed Company"),
        contactName: toStr(comp.contactName || s1b.pocname, "N/A"),
        email: toStr(comp.email, ""),
        mobile: toStr(comp.mobile || s1b.pocmobile, "N/A"),
        legalName: toStr(s1a.legalname, "Not provided"),
        gstin: toStr(s1a.gstin, "Not provided"),
        pan: toStr(s1a.pan, "Not provided"),
        entity: toStr(s1a.entity, "Not specified"),
        signatory: toStr(s1a.signatory, "Not specified"),
        docs,
        kycGst: toStr(s1a.kycgst, null),
        kycPan: toStr(s1a.kycpan, null),
        kycIncorp: toStr(s1a.kycincorp, null),
        kycStatus: toStr(comp.kycStatus, "pending"),
        kycSubmittedAt: comp.kycSubmittedAt || null,
        kycRejectionReason: toStr(comp.kycRejectionReason, ""),
        plan: toStr(comp.plan, "free"),
      };
    });

    // Priority KYC Audit Sorting: Enterprise (Express) -> Growth (Priority) -> Free (Standard)
    const PLAN_PRIORITY = { enterprise: 1, growth: 2, free: 3 };
    companyKycQueue.sort((a, b) => {
      const pA = PLAN_PRIORITY[a.plan] || 3;
      const pB = PLAN_PRIORITY[b.plan] || 3;
      if (pA !== pB) return pA - pB;
      const tA = a.kycSubmittedAt ? new Date(a.kycSubmittedAt).getTime() : 0;
      const tB = b.kycSubmittedAt ? new Date(b.kycSubmittedAt).getTime() : 0;
      return tB - tA;
    });

    // Video Introductions Queue - candidate self-introductions and AI proctored mock interview recordings
    const videoIntrosQueue = candidates
      .filter((c) => {
        const s5 = c.stage5 || {};
        const videoUrl = s5.selfIntroVideoUrl || s5.videoUrl || s5.proctoredInterviewVideoUrl || s5.url || s5.fileUrl || s5.videoFileName || c.stage8?.aiInterview?.videoUrl || c.videoUrl || "";
        if (!videoUrl || s5.skipped) return false;
        if (c.email && c.email.includes("test.candidate.")) return false;
        return true;
      })
      .map((c) => {
        const s1 = c.stage1 || {};
        const s5 = c.stage5 || {};
        const videoPath = s5.selfIntroVideoUrl || s5.videoUrl || s5.proctoredInterviewVideoUrl || s5.url || s5.fileUrl || s5.videoFileName || c.stage8?.aiInterview?.videoUrl || c.videoUrl || "";

        const noteQuestions = Array.isArray(s5.answerNotes) ? s5.answerNotes : [];
        const legacyScoredQuestions = Array.isArray(s5.questionScores) ? s5.questionScores : [];
        const rawPairs = Array.isArray(s5.qaPairs) ? s5.qaPairs : [];
        const questions = noteQuestions.length
          ? noteQuestions.map((q, idx) => ({
              question: toStr(q.question || rawPairs[idx]?.question, `Question ${idx + 1}`),
              answerTranscript: toStr(q.translatedTranscript || q.transcript || rawPairs[idx]?.translatedTranscript || rawPairs[idx]?.transcript, ""),
              note: toStr(q.note, ""),
              answered: q.answered !== undefined ? Boolean(q.answered) : undefined,
              legacyMarks: null,
            }))
          : legacyScoredQuestions.length
          ? legacyScoredQuestions.map((q, idx) => ({
              question: toStr(q.question || rawPairs[idx]?.question, `Question ${idx + 1}`),
              answerTranscript: toStr(q.translatedTranscript || q.transcript || rawPairs[idx]?.translatedTranscript || rawPairs[idx]?.transcript, ""),
              note: toStr(q.feedback, ""),
              answered: q.answered !== undefined ? Boolean(q.answered) : undefined,
              legacyMarks: typeof q.marks === "number" ? q.marks : null,
            }))
          : rawPairs.map((p, idx) => ({
              question: toStr(p.question, `Question ${idx + 1}`),
              answerTranscript: toStr(p.translatedTranscript || p.transcript, ""),
              note: "",
              answered: undefined,
              legacyMarks: null,
            }));

        return {
          id: c._id,
          studentName: toStr(s1.fullName || (c.email ? c.email.split("@")[0] : "Candidate"), "Candidate"),
          email: toStr(c.email, ""),
          mobile: toStr(s1.mobile || c.mobile, "N/A"),
          role: toStr(s1.currentRole, "Medical Coding Specialist"),
          videoUrl: toStr(videoPath, ""),
          interviewMode: toStr(s5.interviewMode, "video"),
          duration: toStr(s5.duration, "1m 30s"),
          status: s5.verified ? "Verified" : "Pending Audit",
          verified: Boolean(s5.verified),
          aiScore: typeof s5.aiScore === "number" ? s5.aiScore : (s5.score || null),
          rubric: s5.rubric || null,
          questions,
          submittedAt: s5.completedAt || c.createdAt,
        };
      });

    // Text Assessment (Stage 4) Log - candidates who submitted the proctored
    // MCQ test. Grading is deterministic (multiple choice against a fixed
    // answer key) and final the instant the candidate submits - the score is
    // already shown to the candidate (see PUT /candidate/stage/4 and
    // AssessmentRunner.jsx) and doesn't need staff review. This list is for
    // reference/audit only; "verified"/staffVerified is an optional internal
    // flag, not a gate on anything.
    const textAssessmentQueue = candidates
      .filter((c) => {
        const s4 = c.stage4 || {};
        return s4 && s4.foundationScore !== undefined && !s4.skipped;
      })
      .map((c) => {
        const s1 = c.stage1 || {};
        const s4 = c.stage4 || {};
        return {
          id: c._id,
          studentName: toStr(s1.fullName || (c.email ? c.email.split("@")[0] : "Candidate"), "Candidate"),
          email: toStr(c.email, ""),
          mobile: toStr(s1.mobile || c.mobile, "N/A"),
          role: toStr(s1.currentRole, "Medical Coding Specialist"),
          assessmentType: toStr(s4.assessmentType, "Proctored Assessment"),
          topic: toStr(s4.topic, ""),
          foundationScore: s4.foundationScore,
          correctCount: s4.correctCount !== undefined ? s4.correctCount : null,
          totalQuestions: s4.totalQuestions !== undefined ? s4.totalQuestions : (Array.isArray(s4.answers) ? s4.answers.length : null),
          autoSubmittedReason: toStr(s4.autoSubmittedReason, null),
          submittedAt: s4.completedAt || c.updatedAt,
          verified: Boolean(s4.staffVerified),
          answers: Array.isArray(s4.answers) ? s4.answers : [],
        };
      })
      .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));

    // Certification (Stage 3) Document Audit Queue - candidates who
    // submitted a professional certification claim (AAPC/AHIMA etc.) with
    // an uploaded certificate document, so staff can confirm it's genuine
    // before the candidate's profile shows it as verified. Training (2) and
    // Certification (3) stopped being skippable in 2026-08 - this queue is
    // the actual verification step that makes Stage 3 mean something,
    // mirroring the existing Company Account & KYC queue below and the
    // textAssessmentQueue pattern above.
    const certificationQueue = candidates
      .filter((c) => {
        const s3 = c.stage3 || {};
        const hasCert = s3 && !s3.skipped && (s3.certName || s3.memberId || s3.name || (Array.isArray(s3.certifications) && s3.certifications.length > 0));
        const hasVaultCert = Array.isArray(c.documentVault) && c.documentVault.some((d) => d.docType && d.docType.startsWith("cert"));
        return hasCert || hasVaultCert;
      })
      .map((c) => {
        const s1 = c.stage1 || {};
        const s3 = c.stage3 || {};
        const firstCert = Array.isArray(s3.certifications) && s3.certifications.length > 0 ? s3.certifications[0] : {};
        return {
          id: c._id,
          studentName: toStr(s1.fullName || (c.email ? c.email.split("@")[0] : "Candidate"), "Candidate"),
          email: toStr(c.email, ""),
          mobile: toStr(s1.mobile || c.mobile, "N/A"),
          issuingBody: toStr(s3.issuingBody || s3.body || firstCert.body, "AAPC"),
          certName: toStr(s3.certName || s3.name || firstCert.name || firstCert.code, "CPC Certified"),
          memberId: toStr(s3.memberId || firstCert.memberId, ""),
          issueDate: toStr(s3.issueDate || firstCert.issueDate, ""),
          certifications: Array.isArray(s3.certifications) ? s3.certifications : [],
          documentVault: Array.isArray(c.documentVault) ? c.documentVault : [],
          docUrl: toStr(s3.docUrl, null),
          docName: toStr(s3.docName, null),
          certStatus: toStr(s3.certStatus, "pending"),
          certRejectionReason: toStr(s3.certRejectionReason, ""),
          liveVerificationEvidenceUrl: toStr(s3.liveVerificationEvidenceUrl, null),
          liveVerificationText: toStr(s3.liveVerificationText, ""),
          liveVerificationCapturedAt: s3.liveVerificationCapturedAt || null,
          liveVerificationCapturedBy: toStr(s3.liveVerificationCapturedBy, ""),
          liveVerificationSourceUrl: toStr(s3.liveVerificationSourceUrl, ""),
          submittedAt: c.updatedAt,
        };
      })
      .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));

    // Job Post Approval Queue - every job a company has submitted (the
    // legacy onboarding "first JD" on Company, or an additional posting
    // from the Job Posts screen in the Job collection) that isn't
    // discoverable to candidates yet. Combines both sources into one list
    // with a `source` discriminator so POST /verify-job below knows which
    // document to update - mirrors the companyKycQueue/certificationQueue
    // pattern above: nothing here counts as "live" until a staff member
    // reviews it (see routes/public.js GET /jobs, which now requires
    // approvalStatus === "approved").
    const jobApprovalQueue = [];
    for (const comp of companies) {
      if (comp.jdPublished && comp.jobId) {
        const s9 = comp.stage9 || {};
        jobApprovalQueue.push({
          source: "onboarding",
          id: String(comp._id), // companyId - the target for /verify-job on this source
          jobId: comp.jobId,
          companyName: comp.companyName || (comp.stage1a && comp.stage1a.legalname) || "Unnamed Company",
          companyEmail: comp.email,
          roleTitle: s9.roletitle || "Untitled role",
          specialty: s9.specialty || "",
          location: s9.location || "",
          workMode: s9.workmode || "",
          openings: s9.openings ?? null,
          submittedAt: comp.jdPublishedAt,
          approvalStatus: comp.jdApprovalStatus || "pending",
          rejectionReason: comp.jdRejectionReason || "",
        });
      }
    }
    if (postedJobsForQueue.length > 0) {
      const companiesById = new Map(companies.map((c) => [String(c._id), c]));
      for (const job of postedJobsForQueue) {
        const comp = companiesById.get(String(job.companyId)) || {};
        const f = job.fields || {};
        jobApprovalQueue.push({
          source: "posted",
          id: String(job._id), // Job _id - the target for /verify-job on this source
          jobId: job.jobId,
          companyName: comp.companyName || (comp.stage1a && comp.stage1a.legalname) || "Unnamed Company",
          companyEmail: comp.email || "",
          roleTitle: f.roletitle || "Untitled role",
          specialty: f.specialty || "",
          location: f.location || "",
          workMode: f.workmode || "",
          openings: f.openings ?? null,
          submittedAt: job.publishedAt || job.createdAt,
          approvalStatus: job.approvalStatus || "pending",
          rejectionReason: job.rejectionReason || "",
        });
      }
    }
    jobApprovalQueue.sort((a, b) => new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0));

    const monthLabels = [];
    for (let i = 4; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthLabels.push({ key: `${d.getFullYear()}-${d.getMonth()}`, month: d.toLocaleString("en-US", { month: "short" }) });
    }
    const monthlyVerifications = monthLabels.map(({ key, month }) => {
      const count = monthlyVerifyLogs.filter((log) => {
        const d = new Date(log.createdAt);
        return `${d.getFullYear()}-${d.getMonth()}` === key;
      }).length;
      return { month, count };
    });

    const pipeline = [
      { stage: "Basic Info", count: stageCounts[0], hint: "Completed Stage 1 · Identity & basics" },
      { stage: "Training Claim", count: stageCounts[1], hint: "Completed Stage 2 · Training / experience" },
      { stage: "Certification", count: stageCounts[2], hint: "Completed Stage 3 · Certification" },
      { stage: "Assessment", count: stageCounts[3], hint: "Completed Stage 4 · Skills assessment" },
      { stage: "Video Intro", count: stageCounts[4], hint: "Completed Stage 5 · Video pitch & AI interview" },
      { stage: "Live Charts", count: stageCounts[5], hint: "Completed Stage 6 · Live charts (skipped by some roles)" },
      { stage: "Fully Verified", count: realFullyVerified, isPlaced: true, hint: "All 8 stages complete and verified by staff" },
    ];

    // Built only after the exact counts above exist. (It used to sit before them, which threw "Cannot access
    // 'realTotalCandidates' before initialization" and made this whole endpoint return 500 - the Candidate Pipeline
    // card and Reports & Metrics then showed nothing / zeros.)
    const reportsData = {
      totalCandidates: realTotalCandidates,
      totalCompanies: realTotalCompanies,
      totalAcademies: realTotalAcademies,
      totalColleges: realTotalColleges,
      verifiedColleges: realVerifiedColleges,
      pendingColleges: realPendingColleges,
      totalEmployees: totalStaff,
      verifiedCompanies: companies.filter((c) => c.kycStatus === "verified").length,
      pendingCompanies: companies.filter((c) => c.kycStatus === "under_review" || c.kycStatus === "pending").length,
      verifiedCandidates: realFullyVerified,
      pendingCandidatesCount: Math.max(0, realTotalCandidates - realFullyVerified),
      placementRate: realTotalCandidates > 0 ? `${Math.round((realFullyVerified / realTotalCandidates) * 100)}%` : "0%",
      monthlyVerifications,
    };

    const recentLeads = recentLeadDocs.map((l) => ({
      id: String(l._id),
      name: l.name,
      avatar: (l.name || "L").split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2) || "L",
      email: l.email,
      academy: l.institute || "Direct lead",
      specialty: "",
      time: timeAgo(l.createdAt),
      createdAt: l.createdAt,
      addedBy: l.createdByName || "",
    }));

    const verifiedTodayCount = verifiedTodayIds.length;
    const placedThisMonthCount = placedThisMonthIds.length;

    res.json({
      liveQueueCount:
        incomingBucket.length +
        companyKycQueue.filter((c) => c.kycStatus === "under_review" || c.kycStatus === "pending").length +
        certificationQueue.filter((c) => c.certStatus === "pending").length,
      stats: {
        pendingVerifications: realAwaitingAudit + realCompanyKycReview,
        pendingCandidateAudits: realAwaitingAudit,
        verifiedToday: verifiedTodayCount,
        activeCandidates: realActiveCandidates,
        totalAcademies: realTotalAcademies,
        totalColleges: realTotalColleges,
        verifiedColleges: realVerifiedColleges,
        pendingColleges: realPendingColleges,
        totalEmployees: totalStaff,
        placedThisMonth: placedThisMonthCount,
        pendingCompanyKycs: companyKycQueue.filter((c) => c.kycStatus === "under_review" || c.kycStatus === "pending").length,
        verifiedCompanies: companyKycQueue.filter((c) => c.kycStatus === "verified").length,
        pendingCertifications: certificationQueue.filter((c) => c.certStatus === "pending").length,
        pendingJobApprovals: 0,
      },
      pipeline,
      incomingBucket,
      recentLeads,
      companyKycQueue,
      videoIntrosQueue,
      textAssessmentQueue,
      certificationQueue,
      jobApprovalQueue,
      reportsData,
      // Real logged-in staff identity (from requireStaffAuth's Staff
      // lookup) - the sidebar used to show a hardcoded "Anita Reddy" for
      // every staff member regardless of who was actually logged in.
      staffProfile: { name: req.staffName || "", role: req.staffRole || "", badge: req.staffBadge || "" },
    });
  } catch (err) {
    logger.error(`Staff dashboard error: ${err.message}`);
    res.status(500).json({ message: "Error fetching staff dashboard." });
  }
});

// POST /api/staff/verify-candidate - Perform candidate verification action (Protected)
router.post("/verify-candidate", requireStaffAuth, async (req, res) => {
  try {
    const { candidateId, action } = req.body;
    const candidate = await Candidate.findById(candidateId);
    if (candidate) {
      if (action === "verify") {
        candidate.completedStages = Array.from(new Set([...(candidate.completedStages || []), 1, 2, 3, 4, 5, 6, 7, 8]));
        candidate.stage5 = { ...(candidate.stage5 || {}), verified: true, verifiedAt: new Date() };
        await candidate.save();

        try {
          await Notification.create({
            recipientType: "candidate",
            recipientId: String(candidateId),
            title: "Profile Verified & Gold Trust Badge Awarded!",
            message: "Talentera Admin has audited and verified your candidate profile. Your Gold Trust Badge is active and visible to employers.",
            type: "kyc_verified",
            meta: { source: "admin", action: "verify_candidate", actionType: "profile", actionLabel: "View Profile" },
          });
        } catch (notifErr) {
          logger.warn(`Candidate notification create failed: ${notifErr.message}`);
        }
      }
    }

    await recordAudit(req, {
      action: action === "verify" ? "verify_candidate" : "skip_candidate_verification",
      targetType: "candidate",
      targetId: candidateId,
      summary: `Candidate ${candidate?.email || candidateId} ${action === "verify" ? "verified & gold-badged" : "skipped"} by staff.`,
    });

    res.json({
      message: `Candidate successfully ${action === "verify" ? "Verified & Gold-Badged" : "Skipped"}.`,
    });
  } catch (err) {
    logger.error(`Verify candidate error: ${err.message}`);
    res.status(500).json({ message: "Verification action failed." });
  }
});

// Helper to dispatch audit result email to company POC
async function sendKycAuditEmail({ to, companyName, action, notes, rejectionReason, rejectedFields }) {
  logger.info("==================================================================");
  logger.info(`[AUDIT EMAIL DISPATCHED TO: ${to}]`);
  if (action === "verify") {
    logger.info(`SUBJECT: [Talentera] Account & KYC Verification Approved - Gold Trust Badge Active!`);
    logger.info(
      `BODY:\nDear ${companyName} Hiring Team,\n\nWe are pleased to inform you that your Account & KYC Verification details have been audited and APPROVED by Talentera Staff.\n\nAudit Notes: ${notes || "Verified by Staff Auditor"}\nStatus: VERIFIED (Gold Trust Badge Active)\n\nYou can now post live JDs and contact verified candidates directly.\n\nBest regards,\nTalentera Verification Audit Team`
    );
  } else {
    logger.info(`SUBJECT: [Talentera] Action Required: Account & KYC Verification Revision Requested`);
    logger.info(
      `BODY:\nDear ${companyName} Hiring Team,\n\nOur Staff Auditors reviewed your Account & KYC submission and noted that revision is required before approval.\n\nReason / Audit Notes: ${rejectionReason || notes || "Document revision required"}\nAffected Document(s): ${rejectedFields ? rejectedFields.join(", ") : "KYC Certificates"}\n\nPlease log in to your Company Dashboard to re-upload the requested documents.\n\nBest regards,\nTalentera Verification Audit Team`
    );
  }
  logger.info("==================================================================");
}

// POST /api/staff/verify-company - Perform company Account & KYC verification action (Protected)
router.post("/verify-company", requireStaffAuth, async (req, res) => {
  try {
    const { companyId, action, notes, rejectionReason } = req.body;
    const company = await Company.findById(companyId);
    if (!company) return res.status(404).json({ message: "Company not found." });

    // Jobs that this KYC approval is about to make live (they were waiting on approval)
    let jobsGoingLive = [];
    let jdGoingLive = false;
    if (action === "verify") {
      jobsGoingLive = await Job.find({ companyId: company._id, published: true, approvalStatus: { $ne: "approved" } }).select("_id").lean();
      jdGoingLive = !!company.jdPublished && company.jdApprovalStatus !== "approved";
    }

    if (action === "verify") {
      const auditorName = req.staffName || req.body.approvedBy || "Anita Reddy";
      company.kycStatus = "verified";
      company.isVerified = true;
      company.kycVerifiedAt = new Date();
      company.kycApprovedBy = auditorName;
      company.kycNotes = notes || "Account & KYC documents audited and verified by Staff Auditor.";
      company.kycRejectionReason = "";
      company.rejectedKycFields = [];
      if (!company.completedStages.includes("1a")) {
        company.completedStages.push("1a");
      }

      // Automatically verify all uploaded KYC document certificates
      const s1a = company.stage1a || {};
      const dVer = company.docVerifications || {};
      const docKeys = ["kycgst", "kycpan", "kycincorp", "kyccheque", "msme"];
      docKeys.forEach((key) => {
        if (s1a[key]) {
          dVer[key] = {
            isValid: true,
            verifiedAt: new Date(),
            verifiedBy: auditorName,
            note: "Verified during Company KYC audit approval.",
          };
        }
      });
      company.docVerifications = dVer;
      company.markModified("docVerifications");

      // Verified companies do not need separate job approvals
      if (company.jdPublished) {
        company.jdApprovalStatus = "approved";
        company.jdApprovedAt = new Date();
        company.jdApprovedBy = auditorName;
      }
      await Job.updateMany(
        { companyId: company._id },
        { approvalStatus: "approved", approvedAt: new Date(), approvedBy: auditorName }
      );
    } else if (action === "reject") {
      company.kycStatus = "rejected";
      company.kycRejectionReason = rejectionReason || "Account & KYC documents require revision. Please verify GSTIN/PAN details.";
      company.kycNotes = notes || "";

      // Gather invalid doc keys
      const dVer = company.docVerifications || {};
      const invalidKeys = Object.keys(dVer).filter((key) => dVer[key] && dVer[key].isValid === false);
      company.rejectedKycFields = invalidKeys.length > 0 ? invalidKeys : ["kycgst", "kycpan"];
    }

    await company.save();

    // KYC approval made these jobs live in candidates' Browse Jobs - email candidates (once each, in the background)
    if (action === "verify") {
      jobsGoingLive.forEach((j) => announcePostedJob(j._id));
      if (jdGoingLive) announceOnboardingJd(company._id);
    }

    // Dispatch email notification to company email POC
    await sendKycAuditEmail({
      to: company.email,
      companyName: company.companyName || "Employer",
      action,
      notes: company.kycNotes,
      rejectionReason: company.kycRejectionReason,
      rejectedFields: company.rejectedKycFields,
    });

    // Create In-App Notification for Company
    await Notification.create({
      recipientType: "company",
      recipientId: String(company._id),
      title: action === "verify" ? "Account & KYC Verification Approved" : "KYC Verification Revision Requested",
      message:
        action === "verify"
          ? "Your Account & KYC details have been verified by Staff Auditor. Gold Trust Badge is now active!"
          : `Revision required for your KYC submission: ${company.kycRejectionReason}`,
      type: action === "verify" ? "kyc_approved" : "kyc_revision",
      meta: { action, companyId: String(company._id) },
    });

    await recordAudit(req, {
      action: action === "verify" ? "verify_company" : "reject_company",
      targetType: "company",
      targetId: companyId,
      summary: `Company ${company.companyName || company.email} ${action === "verify" ? "KYC verified" : "KYC rejected"}.`,
      meta: { rejectionReason: company.kycRejectionReason || undefined },
    });

    res.json({
      message: `Company ${company.companyName || "account"} successfully ${action === "verify" ? "Verified & KYC Approved" : "Marked for Revision"}. Notification email sent to ${company.email}.`,
      company,
      emailSent: true,
      emailRecipient: company.email,
    });
  } catch (err) {
    logger.error(`Verify company error: ${err.message}`);
    res.status(500).json({ message: "Company verification action failed." });
  }
});

// POST /api/staff/quick-add - capture a candidate / lead with duplicate protection (Protected)
// Aadhaar + email are mandatory for candidate-type entries so the same person
// cannot be entered twice (by email, phone, or Aadhaar).
router.post("/quick-add", requireStaffAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const kind = ["quick_add", "upload", "lead", "visit"].includes(body.kind) ? body.kind : "quick_add";
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const phoneDigits = String(body.phone || "").replace(/\D/g, "");
    const phoneKey = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : "";
    const institute = String(body.institute || "").trim();
    const notes = String(body.notes || "").trim();
    const needsIdentity = kind !== "visit";

    if (!name) return res.status(400).json({ message: "Name is required." });
    if (needsIdentity) {
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ message: "A valid email address is required." });
      }
    }
    if (phoneDigits && !phoneKey) {
      return res.status(400).json({ message: "Phone number must have at least 10 digits." });
    }

    let aadhaarHash = "";
    let aadhaarLast4 = "";
    if (needsIdentity) {
      const check = validateAadhaarNumber(body.aadhaar);
      if (!check.valid) return res.status(400).json({ message: check.error });
      const pepper = process.env.AADHAAR_HASH_PEPPER || process.env.JWT_SECRET || "talentera-aadhaar";
      aadhaarHash = crypto.createHash("sha256").update(check.cleanDigits + pepper).digest("hex");
      aadhaarLast4 = check.cleanDigits.slice(-4);
    }

    if (needsIdentity) {
      // 1) Already a registered candidate?
      const phoneRe = phoneKey ? new RegExp(phoneKey.split("").join("\\s*") + "$") : null;
      const candOr = [{ email }];
      if (phoneRe) candOr.push({ mobile: phoneRe }, { "stage1.mobile": phoneRe });
      const existingCand = await Candidate.findOne({ $or: candOr }).select("email mobile stage1.fullName").lean();
      if (existingCand) {
        const by = existingCand.email === email ? "email address" : "phone number";
        return res.status(409).json({
          message: `Duplicate: a registered candidate (${toStr(existingCand.stage1 && existingCand.stage1.fullName, existingCand.email)}) already uses this ${by}.`,
          duplicateOf: { type: "candidate", field: by },
        });
      }
      // Aadhaar is stored masked on candidates ("XXXX XXXX 1234") so we can only match
      // last-4 together with the same name.
      const nameRe = new RegExp("^" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i");
      const aadhaarCand = await Candidate.findOne({
        "stage1.maskedAadhaar": new RegExp(aadhaarLast4 + "$"),
        "stage1.fullName": nameRe,
      }).select("email stage1.fullName").lean();
      if (aadhaarCand) {
        return res.status(409).json({
          message: `Duplicate: a registered candidate named ${toStr(aadhaarCand.stage1 && aadhaarCand.stage1.fullName, name)} already has this Aadhaar (ending ${aadhaarLast4}).`,
          duplicateOf: { type: "candidate", field: "Aadhaar" },
        });
      }
      // 2) Already captured as a lead?
      const leadOr = [{ email }, { aadhaarHash }];
      if (phoneKey) leadOr.push({ phoneKey });
      const existingLead = await StaffLead.findOne({ $or: leadOr, kind: { $ne: "visit" } }).lean();
      if (existingLead) {
        const field = existingLead.aadhaarHash === aadhaarHash ? "Aadhaar number" : existingLead.email === email ? "email address" : "phone number";
        return res.status(409).json({
          message: `Duplicate: ${existingLead.name} was already added as a lead (same ${field})${existingLead.createdByName ? " by " + existingLead.createdByName : ""}.`,
          duplicateOf: { type: "lead", field },
        });
      }
    }

    const lead = await StaffLead.create({
      kind,
      name,
      email,
      phone: String(body.phone || "").trim(),
      phoneKey,
      aadhaarHash,
      aadhaarLast4,
      institute,
      notes,
      createdBy: req.staffId,
      createdByName: req.staffName || "",
    });
    await recordAudit(req, {
      action: "quick_add",
      targetType: "other",
      targetId: lead._id,
      summary: `Quick-added ${kind === "visit" ? "visit" : "candidate/lead"} ${name}`,
      meta: { kind, aadhaarLast4 },
    });
    res.status(201).json({ message: "Saved.", lead: { id: String(lead._id), name: lead.name } });
  } catch (err) {
    logger.error(`Staff quick-add error: ${err.message}`);
    res.status(500).json({ message: "Failed to save the record." });
  }
});

// POST /api/staff/push-verification - push candidate(s) into the verification queue (Protected)
router.post("/push-verification", requireStaffAuth, async (req, res) => {
  try {
    const mongoose = require("mongoose");
    const ids = (Array.isArray(req.body && req.body.candidateIds) ? req.body.candidateIds : [])
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .slice(0, 500);
    if (ids.length === 0) return res.status(400).json({ message: "No candidates selected." });
    const result = await Candidate.updateMany(
      {
        _id: { $in: ids },
        "completedStages.7": { $exists: false },
        $or: [{ "staffVerification.pushedAt": null }, { "staffVerification.pushedAt": { $exists: false } }],
      },
      { $set: { "staffVerification.pushedAt": new Date(), "staffVerification.pushedBy": req.staffName || String(req.staffId || "") } }
    );
    const pushed = result.modifiedCount || 0;
    await recordAudit(req, {
      action: "push_verification",
      targetType: "candidate",
      targetId: ids.length === 1 ? ids[0] : "",
      summary: `Pushed ${pushed} candidate(s) to the verification queue`,
      meta: { requested: ids.length, pushed },
    });
    res.json({ message: pushed ? `Pushed ${pushed} candidate(s) to verification.` : "Already in the verification queue or fully verified.", pushed, skipped: ids.length - pushed });
  } catch (err) {
    logger.error(`Staff push-verification error: ${err.message}`);
    res.status(500).json({ message: "Failed to push to verification." });
  }
});

// GET /api/staff/notifications - Fetch staff notifications (Protected)
router.get("/notifications", requireStaffAuth, async (req, res) => {
  try {
    const notifications = await Notification.find({ recipientType: "staff" })
      .sort({ createdAt: -1 })
      .limit(30);

    const unreadCount = notifications.filter((n) => !n.read).length;
    res.json({ notifications, unreadCount });
  } catch (err) {
    logger.error(`Fetch staff notifications error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch staff notifications." });
  }
});

// POST /api/staff/notifications/mark-read - Mark staff notifications as read (Protected)
router.post("/notifications/mark-read", requireStaffAuth, async (req, res) => {
  try {
    await Notification.updateMany({ recipientType: "staff", read: false }, { $set: { read: true } });
    res.json({ message: "Staff notifications marked as read." });
  } catch (err) {
    logger.error(`Mark staff notifications read error: ${err.message}`);
    res.status(500).json({ message: "Failed to mark staff notifications as read." });
  }
});

// POST /api/staff/verify-document - Mark individual document image as valid or invalid by employee auditor (Protected)
router.post("/verify-document", requireStaffAuth, async (req, res) => {
  try {
    const { companyId, docId, isValid, note } = req.body;
    const company = await Company.findById(companyId);
    if (!company) return res.status(404).json({ message: "Company not found." });

    const current = company.docVerifications || {};
    current[docId] = {
      isValid: Boolean(isValid),
      verifiedAt: new Date(),
      verifiedBy: req.staffName || "",
      note: note || (isValid ? "Uploaded document image verified as valid." : "Uploaded document image is invalid or unreadable."),
    };

    const rejectedList = new Set(company.rejectedKycFields || []);
    if (!isValid) {
      rejectedList.add(docId);
    } else {
      rejectedList.delete(docId);
    }
    company.rejectedKycFields = Array.from(rejectedList);

    company.docVerifications = current;
    company.markModified("docVerifications");
    await company.save();

    await recordAudit(req, {
      action: "verify_document",
      targetType: "company",
      targetId: companyId,
      summary: `Document "${docId}" for ${company.companyName || company.email} marked ${isValid ? "VALID" : "INVALID"}.`,
    });

    res.json({
      message: `Document (${docId}) image marked as ${isValid ? "VALID ✓" : "INVALID"}.`,
      company,
    });
  } catch (err) {
    logger.error(`Verify document error: ${err.message}`);
    res.status(500).json({ message: "Document image verification failed." });
  }
});

// POST /api/staff/verify-assessment - Mark a Stage 4 text assessment as reviewed by staff (Protected)
router.post("/verify-assessment", requireStaffAuth, async (req, res) => {
  try {
    const { candidateId, note } = req.body;
    const candidate = await Candidate.findById(candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    if (!candidate.stage4) return res.status(400).json({ message: "This candidate has no Stage 4 assessment submission yet." });

    candidate.stage4 = {
      ...(candidate.stage4 || {}),
      staffVerified: true,
      staffVerifiedAt: new Date(),
      staffVerificationNote: note || "",
    };
    candidate.markModified("stage4");
    await candidate.save();

    try {
      await Notification.create({
        recipientType: "candidate",
        recipientId: String(candidateId),
        title: "Assessment Audited by Admin",
        message: note
          ? `Talentera Admin has reviewed and verified your assessment: ${note}`
          : "Talentera Admin has reviewed and verified your clinical assessment.",
        type: "assessment_passed",
        meta: { source: "admin", action: "verify_assessment", actionType: "stage_4", actionLabel: "View Scorecard" },
      });
    } catch (notifErr) {
      logger.warn(`Candidate notification create failed: ${notifErr.message}`);
    }

    await recordAudit(req, {
      action: "verify_assessment",
      targetType: "candidate",
      targetId: candidateId,
      summary: `Stage 4 assessment for ${candidate.email} marked reviewed & verified.`,
    });

    res.json({ message: "Assessment marked as reviewed & verified." });
  } catch (err) {
    logger.error(`Verify assessment error: ${err.message}`);
    res.status(500).json({ message: "Failed to verify assessment." });
  }
});

// POST /api/staff/verify-certification - Approve or reject a candidate's
// Stage 3 certification claim after a staff member reviews the uploaded
// certificate document. This is the actual authenticity check: candidates
// can no longer self-declare a certification as verified (see
// candidate.js PUT /stage/3, which always forces certStatus back to
// "pending" server-side). Mirrors POST /verify-company below.
router.post("/verify-certification", requireStaffAuth, async (req, res) => {
  try {
    const { candidateId, action, notes, rejectionReason } = req.body;
    if (!["verify", "reject"].includes(action)) {
      return res.status(400).json({ message: "Action must be \"verify\" or \"reject\"." });
    }

    const candidate = await Candidate.findById(candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    if (!candidate.stage3 || candidate.stage3.skipped) {
      return res.status(400).json({ message: "This candidate has no certification submission to review." });
    }

    if (action === "verify") {
      candidate.stage3.certStatus = "verified";
      candidate.stage3.certVerifiedAt = new Date();
      candidate.stage3.certVerifiedBy = req.staffName || "";
      candidate.stage3.certRejectionReason = "";
    } else {
      candidate.stage3.certStatus = "rejected";
      candidate.stage3.certVerifiedAt = null;
      candidate.stage3.certVerifiedBy = "";
      candidate.stage3.certRejectionReason =
        rejectionReason || "Certificate could not be confirmed as genuine. Please re-upload a clear, valid document.";
    }
    candidate.markModified("stage3");
    await candidate.save();

    try {
      if (action === "verify") {
        await Notification.create({
          recipientType: "candidate",
          recipientId: String(candidateId),
          title: "Credential Audited & Approved",
          message: `Your ${candidate.stage3?.body?.toUpperCase() || "AAPC"} certification has been audited and approved by the Talentera Admin team.`,
          type: "kyc_verified",
          meta: { source: "admin", action: "verify_certification", actionType: "stage_3", actionLabel: "View Certificate" },
        });
      } else {
        await Notification.create({
          recipientType: "candidate",
          recipientId: String(candidateId),
          title: "Credential Revision Requested",
          message: `Talentera Admin audit team requested revision for your certification: ${candidate.stage3.certRejectionReason}`,
          type: "kyc_revision",
          meta: { source: "admin", action: "reject_certification", actionType: "stage_3", actionLabel: "Update Certificate" },
        });
      }
    } catch (notifErr) {
      logger.warn(`Candidate notification create failed: ${notifErr.message}`);
    }

    logger.info(
      `[CERT AUDIT] ${candidate.email}: Stage 3 certification ${action === "verify" ? "VERIFIED" : "REJECTED"}` +
        (notes ? ` — ${notes}` : "") +
        (action === "reject" ? ` (reason: ${candidate.stage3.certRejectionReason})` : "")
    );

    await recordAudit(req, {
      action: action === "verify" ? "verify_certification" : "reject_certification",
      targetType: "candidate",
      targetId: candidateId,
      summary: `Stage 3 certification (${candidate.stage3.certName || "certification"}) for ${candidate.email} ${action === "verify" ? "verified" : "rejected"} by staff.`,
      meta: { rejectionReason: candidate.stage3.certRejectionReason || undefined },
    });

    res.json({
      message: `Certification ${action === "verify" ? "verified" : "marked for revision"}.`,
      candidate,
    });
  } catch (err) {
    logger.error(`Verify certification error: ${err.message}`);
    res.status(500).json({ message: "Failed to verify certification." });
  }
});
// POST /api/staff/verify-live-charts - a candidate can report coding live charts
// across many platforms (Practicode, Codivia, 3M 360 Encompass, etc.); there's no
// public API to confirm those claims automatically, so Path A ("Platform-Reported")
// stays self-reported with one account record per platform (name, URL, username,
// profile ID - see candidate.stage6.platformAccounts) until a Talentera staff member
// actually checks it here. Full Stage 6 credit (the evidence-trust multiplier) is
// only applied once verified - see evidenceMultiplier() in utils/stage6Score.js -
// so an unverified claim never silently scores as if it were confirmed.
router.post("/verify-live-charts", requireStaffAuth, async (req, res) => {
  try {
    const { candidateId, action, rejectionReason, notes } = req.body;
    if (!["verify", "reject"].includes(action)) {
      return res.status(400).json({ message: "Action must be \"verify\" or \"reject\"." });
    }

    const candidate = await Candidate.findById(candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    const s6 = candidate.stage6 || {};
    if (s6.evidencePath !== "A") {
      return res.status(400).json({ message: "This candidate's Stage 6 submission isn't on the Platform-Reported evidence path - nothing to verify here." });
    }
    if (!Array.isArray(s6.specialtyCharts) || s6.specialtyCharts.length === 0) {
      return res.status(400).json({ message: "This candidate has no live chart submission to review." });
    }

    const employeeVerified = action === "verify";
    const result = computeStage6Result({
      evidencePath: "A",
      specialtyCharts: s6.specialtyCharts || [],
      timePracticedHours: s6.timePracticedHours || 0,
      practicePeriodDays: s6.practicePeriodDays || 0,
      hasProofDoc: false,
      staffVerified: employeeVerified,
    });
    const { totalCharts, overallAccuracy, tier } = result;

    candidate.stage6 = {
      ...s6,
      employeeVerified,
      employeeVerificationStatus: employeeVerified ? "verified" : "rejected",
      employeeVerifiedBy: employeeVerified ? (req.staffName || "") : "",
      employeeVerifiedAt: employeeVerified ? new Date() : null,
      employeeRejectionReason: employeeVerified ? "" : (rejectionReason || "Platform account details could not be confirmed. Please double-check the platform, username and profile ID for each platform and resubmit."),
      verified: employeeVerified,
      verificationMethod: employeeVerified ? "Employee-Verified (Platform)" : "Platform Verification Rejected",
      overallAccuracy,
      totalCharts,
      liveChartsAudited: totalCharts,
      accuracyScore: overallAccuracy,
      accuracy: overallAccuracy,
      tier,
      stageScore: result.stageScore,
      scoreBreakdown: result.breakdown,
      evidenceMultiplier: result.multiplier,
      verificationPoints: result.points,
      needsReview: result.needsReview,
    };
    candidate.markModified("stage6");
    await candidate.save();

    try {
      if (employeeVerified) {
        await Notification.create({
          recipientType: "candidate",
          recipientId: String(candidateId),
          title: "Live Charts Verified",
          message: `Talentera staff verified your platform account details - your Stage 6 Live Charts submission (${totalCharts} charts, ${tier} tier) now counts at full credit.`,
          type: "kyc_verified",
          meta: { source: "admin", action: "verify_live_charts", actionType: "stage_6", actionLabel: "View Live Charts" },
        });
      } else {
        await Notification.create({
          recipientType: "candidate",
          recipientId: String(candidateId),
          title: "Live Charts Verification Needs Attention",
          message: `Talentera staff could not verify your platform account details: ${candidate.stage6.employeeRejectionReason}`,
          type: "kyc_revision",
          meta: { source: "admin", action: "reject_live_charts", actionType: "stage_6", actionLabel: "Update Live Charts" },
        });
      }
    } catch (notifErr) {
      logger.warn(`Candidate notification create failed: ${notifErr.message}`);
    }

    logger.info(
      `[LIVE CHARTS AUDIT] ${candidate.email}: Stage 6 platform claim ${employeeVerified ? "VERIFIED" : "REJECTED"}` +
        (notes ? ` — ${notes}` : "") +
        (!employeeVerified ? ` (reason: ${candidate.stage6.employeeRejectionReason})` : "")
    );

    await recordAudit(req, {
      action: employeeVerified ? "verify_live_charts" : "reject_live_charts",
      targetType: "candidate",
      targetId: candidateId,
      summary: `Stage 6 live-chart platform claim for ${candidate.email} ${employeeVerified ? "verified" : "rejected"} by staff.`,
      meta: { rejectionReason: candidate.stage6.employeeRejectionReason || undefined },
    });

    res.json({
      message: `Live charts ${employeeVerified ? "verified - full credit applied" : "marked for revision"}.`,
      candidate,
    });
  } catch (err) {
    logger.error(`Verify live charts error: ${err.message}`);
    res.status(500).json({ message: "Failed to verify live charts." });
  }
});


// POST /api/staff/verify-video - Approve (or send back) a candidate's Stage
// 5 self-introduction video after a staff member actually watches it. This
// is the real gate behind the "Assessment + Video" department view: a
// candidate's video/aiScore is never marked verified just because it was
// uploaded (see candidate.js stage5 save routes), only when staff confirms
// it here. Deliberately scoped to stage5 only - does NOT touch other
// stages or grant a full gold badge (that's the separate, broader
// /verify-candidate action).
router.post("/verify-video", requireStaffAuth, async (req, res) => {
  try {
    const { candidateId, action, notes } = req.body;
    if (!["verify", "reject"].includes(action)) {
      return res.status(400).json({ message: "Action must be \"verify\" or \"reject\"." });
    }

    const candidate = await Candidate.findById(candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    const s5 = candidate.stage5 || {};
    const hasVideo = s5.proctoredInterviewVideoUrl || s5.videoUrl || s5.url || s5.fileUrl || s5.videoFileName || candidate.stage8?.aiInterview?.videoUrl || candidate.videoUrl;
    if (!hasVideo) {
      return res.status(400).json({ message: "This candidate has no video recording to review." });
    }

    if (action === "verify") {
      candidate.stage5 = {
        ...s5,
        verified: true,
        status: "verified",
        approvedAt: new Date(),
        verifiedAt: new Date(),
        verifiedBy: req.staffName || "Talentera Employee",
        rejected: false,
        needsRevision: false,
        rejectionReason: "",
        feedback: "",
      };
      if (!Array.isArray(candidate.completedStages)) {
        candidate.completedStages = [];
      }
      if (!candidate.completedStages.includes(5)) {
        candidate.completedStages.push(5);
      }
      candidate.markModified("completedStages");
    } else {
      candidate.stage5 = {
        ...s5,
        verified: false,
        status: "rejected",
        rejected: true,
        needsRevision: true,
        rejectionReason: notes || "Video requires re-recording.",
        feedback: notes || "Video requires re-recording.",
        verifiedAt: null,
        approvedAt: null,
        verifiedBy: "",
      };
      if (Array.isArray(candidate.completedStages)) {
        candidate.completedStages = candidate.completedStages.filter((st) => st !== 5);
        candidate.markModified("completedStages");
      }
    }
    candidate.markModified("stage5");
    await candidate.save();

    try {
      if (action === "verify") {
        await Notification.create({
          recipientType: "candidate",
          recipientId: String(candidateId),
          title: "Video Introduction Approved",
          message: "Talentera Admin has audited and approved your Stage 5 video introduction.",
          type: "kyc_verified",
          meta: { source: "admin", action: "verify_video", actionType: "stage_5", actionLabel: "View Profile" },
        });
      } else {
        await Notification.create({
          recipientType: "candidate",
          recipientId: String(candidateId),
          title: "Video Introduction Revision Requested",
          message: notes
            ? `Talentera Admin requested re-recording of your video: ${notes}`
            : "Your Stage 5 video introduction was sent back for re-recording by Talentera Admin.",
          type: "kyc_revision",
          meta: { source: "admin", action: "reject_video", actionType: "stage_5", actionLabel: "Re-record Video" },
        });
      }
    } catch (notifErr) {
      logger.warn(`Candidate notification create failed: ${notifErr.message}`);
    }

    await recordAudit(req, {
      action: action === "verify" ? "verify_video_intro" : "reject_video_intro",
      targetType: "candidate",
      targetId: candidateId,
      summary: `Stage 5 video introduction for ${candidate.email} ${action === "verify" ? "verified" : "sent back for re-record"} by staff.` + (notes ? ` — ${notes}` : ""),
    });

    res.json({
      message: `Video introduction ${action === "verify" ? "verified" : "sent back for re-record"}.`,
    });
  } catch (err) {
    logger.error(`Verify video error: ${err.message}`);
    res.status(500).json({ message: "Failed to update video verification status." });
  }
});

// POST /api/staff/certification/:candidateId/live-verify/start - opens a
// REAL, human-operated remote browser session on the candidate's issuing
// body's official verification page (see utils/liveVerifySession.js for
// why this can't be done unattended - reCAPTCHA - and why an earlier
// "auto-verify" feature that pretended to do this automatically was
// removed as a fabrication). Staff drives the session themselves from the
// live view URL this returns; nothing here changes certStatus.
router.post("/certification/:candidateId/live-verify/start", requireStaffAuth, async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.params.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    if (!candidate.stage3 || candidate.stage3.skipped) {
      return res.status(400).json({ message: "This candidate has no certification submission to verify." });
    }

    const s1 = candidate.stage1 || {};
    const s3 = candidate.stage3 || {};
    const fullName = (s1.fullName || "").trim();
    const lastName = fullName ? fullName.split(/\s+/).pop() : "";

    const result = await startLiveVerifySession({
      candidateId: candidate._id.toString(),
      body: s3.body || "aapc",
      memberId: s3.memberId || "",
      lastName,
    });

    res.json({ success: true, ...result });
  } catch (err) {
    logger.error(`Live verify start error: ${err.message}`);
    res.status(400).json({ message: err.message || "Could not start a live verification session." });
  }
});

// POST /api/staff/certification/live-verify/:sessionId/capture - takes a
// screenshot + the visible page text from the staff member's in-progress
// live session and saves both onto the candidate's stage3 record as
// evidence. This is evidence for a human to read, not a verdict - staff
// still uses the existing POST /verify-certification to actually mark the
// certification verified or rejected.
router.post("/certification/live-verify/:sessionId/capture", requireStaffAuth, async (req, res) => {
  try {
    const { candidateId, pageText, screenshotBuffer, currentUrl } = await captureLiveVerifyResult(req.params.sessionId);

    let evidenceUrl = null;
    if (isCloudinaryConfigured()) {
      const uploaded = await uploadBufferToCloudinary(screenshotBuffer, {
        folder: `talentera/live-verify-evidence/${candidateId}`,
        resource_type: "image",
      });
      evidenceUrl = uploaded.secure_url;
    } else {
      const dir = path.join(__dirname, "..", "uploads", "live-verify-evidence", String(candidateId));
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const filename = `${Date.now()}.png`;
      fs.writeFileSync(path.join(dir, filename), screenshotBuffer);
      evidenceUrl = `/uploads/live-verify-evidence/${candidateId}/${filename}`;
    }

    const candidate = await Candidate.findById(candidateId);
    if (candidate) {
      candidate.stage3 = {
        ...(candidate.stage3 || {}),
        liveVerificationEvidenceUrl: evidenceUrl,
        liveVerificationText: pageText,
        liveVerificationCapturedAt: new Date(),
        liveVerificationCapturedBy: req.staffName || "",
        liveVerificationSourceUrl: currentUrl,
      };
      candidate.markModified("stage3");
      await candidate.save();

      await recordAudit(req, {
        action: "capture_live_certification_evidence",
        targetType: "candidate",
        targetId: candidateId,
        summary: `Captured live verification evidence for ${candidate.email}'s Stage 3 certification from ${currentUrl}.`,
      });
    }

    res.json({
      success: true,
      capturedAt: new Date().toISOString(),
      currentUrl,
      pageText,
      evidenceUrl,
    });
  } catch (err) {
    logger.error(`Live verify capture error: ${err.message}`);
    res.status(400).json({ message: err.message || "Could not capture the verification result." });
  }
});

// POST /api/staff/certification/live-verify/:sessionId/close - staff is
// done with (or abandoning) a live session; releases the remote browser.
// Sessions also self-expire after 10 minutes if this is never called.
router.post("/certification/live-verify/:sessionId/close", requireStaffAuth, async (req, res) => {
  await closeLiveVerifySession(req.params.sessionId);
  res.json({ success: true });
});

// POST /api/staff/verify-job - Approve or reject a company's job post
// before it can appear on the public job board (routes/public.js GET
// /jobs). Handles both job sources - the legacy onboarding "first JD" on
// Company (source: "onboarding", id = companyId) and an additional
// posting from the Job Posts screen (source: "posted", id = Job _id) - see
// GET /dashboard's jobApprovalQueue for how the two get merged into one
// list for the Staff Hub. Mirrors POST /verify-company / verify-certification.
router.post("/verify-job", requireStaffAuth, async (req, res) => {
  try {
    const { source, id, action, rejectionReason } = req.body;
    if (!["verify", "reject"].includes(action)) {
      return res.status(400).json({ message: "Action must be \"verify\" or \"reject\"." });
    }
    if (!["onboarding", "posted"].includes(source)) {
      return res.status(400).json({ message: "Source must be \"onboarding\" or \"posted\"." });
    }

    let companyId, jobId, roleTitle;

    if (source === "onboarding") {
      const company = await Company.findById(id);
      if (!company || !company.jdPublished) {
        return res.status(404).json({ message: "Job post not found." });
      }
      companyId = company._id;
      jobId = company.jobId;
      roleTitle = (company.stage9 || {}).roletitle || "Untitled role";

      if (action === "verify") {
        company.jdApprovalStatus = "approved";
        company.jdApprovedAt = new Date();
        company.jdApprovedBy = req.staffName || "";
        company.jdRejectionReason = "";
      } else {
        company.jdApprovalStatus = "rejected";
        company.jdApprovedAt = null;
        company.jdApprovedBy = "";
        company.jdRejectionReason = rejectionReason || "Job post did not meet Talentera's listing guidelines. Please review and resubmit.";
      }
      await company.save();
    } else {
      const job = await Job.findById(id);
      if (!job) return res.status(404).json({ message: "Job post not found." });
      companyId = job.companyId;
      jobId = job.jobId;
      roleTitle = (job.fields || {}).roletitle || "Untitled role";

      if (action === "verify") {
        job.approvalStatus = "approved";
        job.approvedAt = new Date();
        job.approvedBy = req.staffName || "";
        job.rejectionReason = "";
      } else {
        job.approvalStatus = "rejected";
        job.approvedAt = null;
        job.approvedBy = "";
        job.rejectionReason = rejectionReason || "Job post did not meet Talentera's listing guidelines. Please review and resubmit.";
      }
      await job.save();
    }

    // An approved job is now live in candidates' Browse Jobs - email them (once, in the background)
    if (action === "verify") {
      if (source === "onboarding") announceOnboardingJd(id);
      else announcePostedJob(id);
    }

    // Notify the company through the in-app notification bell (see
    // GET /api/company/notifications, consumed today by
    // CompanyDashboardSetup.jsx) - the same channel POST /verify-company
    // uses for KYC results.
    await Notification.create({
      recipientType: "company",
      recipientId: String(companyId),
      title: action === "verify" ? "Job Post Approved" : "Job Post Rejected",
      message:
        action === "verify"
          ? `Your job post "${roleTitle}" (${jobId}) has been approved by Talentera staff and is now live on the job board.`
          : `Your job post "${roleTitle}" (${jobId}) was not approved: ${rejectionReason || "it did not meet Talentera's listing guidelines."} Update it and resubmit from Job Posts.`,
      type: action === "verify" ? "job_approved" : "job_rejected",
      meta: { source, jobId, action },
    });

    await recordAudit(req, {
      action: action === "verify" ? "verify_job" : "reject_job",
      targetType: "job",
      targetId: source === "onboarding" ? String(companyId) : String(id),
      summary: `Job post "${roleTitle}" (${jobId}) ${action === "verify" ? "approved" : "rejected"} by staff.`,
      meta: { source, rejectionReason: action === "reject" ? rejectionReason : undefined },
    });

    res.json({
      message: `Job post ${action === "verify" ? "approved and now live on the job board" : "rejected"}.`,
    });
  } catch (err) {
    logger.error(`Verify job error: ${err.message}`);
    res.status(500).json({ message: "Failed to verify job post." });
  }
});

// ---------------------------------------------------------------------------
// Interview Questions (Stage 5 AI Video Assessment / AI Audio Interview bank)
// ---------------------------------------------------------------------------
// Staff manage the exact questions the AI asks candidates, and the correct
// answer used to grade them - see backend/models/InterviewQuestion.js and
// GET /api/candidate/interview-questions in routes/candidate.js. The correct
// answer never leaves this staff-only surface.

// GET /api/staff/interview-questions - list all questions (any mode, active or not, optionally filter by domain)
router.get("/interview-questions", requireStaffAuth, async (req, res) => {
  try {
    const filter = {};
    if (req.query.domain && req.query.domain !== "all") {
      filter.domain = req.query.domain;
    }
    // Make sure every domain has the built-in 10+ questions so staff can see / edit them.
    await require("../utils/aiInterviewSession").ensureDefaultInterviewBank();
    const questions = await InterviewQuestion.find(filter).sort({ domain: 1, mode: 1, order: 1, createdAt: 1 }).lean();
    res.json({ questions });
  } catch (err) {
    logger.error(`List interview questions error: ${err.message}`);
    res.status(500).json({ message: "Failed to load interview questions." });
  }
});

// POST /api/staff/interview-questions - create a new question
router.post("/interview-questions", requireStaffAuth, async (req, res) => {
  try {
    const { text, correctAnswer, mode, order, active, domain, topic, keywords } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ message: "Question text is required." });
    }
    if (!correctAnswer || !correctAnswer.trim()) {
      return res.status(400).json({ message: "A correct answer is required so the AI can grade responses to this question." });
    }

    const trimmedText = text.trim();
    const existing = await InterviewQuestion.findOne({
      text: { $regex: new RegExp(`^${trimmedText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
    });
    if (existing) {
      return res.status(400).json({ message: "An interview question with this exact text already exists in the question bank." });
    }

    const question = await InterviewQuestion.create({
      text: trimmedText,
      correctAnswer: correctAnswer.trim(),
      mode: ["video", "audio", "both"].includes(mode) ? mode : "both",
      order: Number.isFinite(Number(order)) ? Number(order) : 0,
      active: active !== false,
      domain: ["Medical Coding", "Medical Billing", "Accounts Receivable", "Front Office", "Eligibility & Verification", "General"].includes(domain) ? domain : "Medical Coding",
      topic: (topic || "").trim(),
      keywords: Array.isArray(keywords) && keywords.length === 3 ? keywords : undefined,
    });

    await recordAudit(req, {
      action: "create_interview_question",
      targetType: "interview_question",
      targetId: question._id,
      summary: `Created interview question (${question.domain} - ${question.mode}): "${question.text.slice(0, 80)}"`,
    });

    res.status(201).json({ question });
  } catch (err) {
    logger.error(`Create interview question error: ${err.message}`);
    res.status(500).json({ message: "Failed to create interview question." });
  }
});

// The AI Mock Interview asks 5 questions, so each candidate-facing domain must always keep at least 5 ACTIVE
// questions in the bank. Disabling, deleting or moving a question out of a domain is refused below that.
const MIN_ACTIVE_INTERVIEW_QUESTIONS = 5;
const MIN_ACTIVE_DOMAINS = ["Medical Coding", "Medical Billing", "Accounts Receivable", "Front Office", "Eligibility & Verification"];

async function wouldDropBelowMinimum(domain, excludeId) {
  if (!MIN_ACTIVE_DOMAINS.includes(domain)) return false;
  const { getDomainQueryAliases } = require("../utils/aiInterviewSession");
  const remaining = await InterviewQuestion.countDocuments({
    _id: { $ne: excludeId },
    active: true,
    domain: { $in: getDomainQueryAliases(domain) },
  });
  return remaining < MIN_ACTIVE_INTERVIEW_QUESTIONS;
}

const MIN_ACTIVE_MESSAGE = `Each domain must keep at least ${MIN_ACTIVE_INTERVIEW_QUESTIONS} active questions for the AI mock interview. Add or enable another question in this domain first.`;

// PUT /api/staff/interview-questions/:id - edit an existing question
router.put("/interview-questions/:id", requireStaffAuth, async (req, res) => {
  try {
    const { text, correctAnswer, mode, order, active, domain, topic, keywords } = req.body;
    const question = await InterviewQuestion.findById(req.params.id);
    if (!question) return res.status(404).json({ message: "Interview question not found." });

    // Minimum-5 guard: refuse if this edit takes the question out of its domain's active set.
    const origActive = question.active !== false;
    const origDomain = question.domain;
    const nextActive = active !== undefined ? Boolean(active) : origActive;
    const nextDomain = domain !== undefined && MIN_ACTIVE_DOMAINS.concat("General").includes(domain) ? domain : origDomain;
    const { getDomainQueryAliases: aliasesOf } = require("../utils/aiInterviewSession");
    const movesAway = !aliasesOf(origDomain).includes(nextDomain);
    if (origActive && (!nextActive || movesAway) && (await wouldDropBelowMinimum(origDomain, question._id))) {
      return res.status(400).json({ message: MIN_ACTIVE_MESSAGE });
    }

    if (text !== undefined) {
      const trimmedText = text.trim();
      if (!trimmedText) return res.status(400).json({ message: "Question text is required." });
      if (trimmedText.toLowerCase() !== (question.text || "").toLowerCase()) {
        const duplicate = await InterviewQuestion.findOne({
          _id: { $ne: req.params.id },
          text: { $regex: new RegExp(`^${trimmedText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
        });
        if (duplicate) {
          return res.status(400).json({ message: "Another interview question with this exact text already exists in the question bank." });
        }
      }
      question.text = trimmedText;
    }
    if (correctAnswer !== undefined) question.correctAnswer = correctAnswer.trim();
    if (mode !== undefined && ["video", "audio", "both"].includes(mode)) question.mode = mode;
    if (order !== undefined && Number.isFinite(Number(order))) question.order = Number(order);
    if (active !== undefined) question.active = Boolean(active);
    if (domain !== undefined && ["Medical Coding", "Medical Billing", "Accounts Receivable", "Front Office", "Eligibility & Verification", "General"].includes(domain)) {
      question.domain = domain;
    }
    if (topic !== undefined) question.topic = topic.trim();
    if (Array.isArray(keywords) && keywords.length === 3) question.keywords = keywords;

    if (!question.correctAnswer) return res.status(400).json({ message: "A correct answer is required so the AI can grade responses to this question." });

    await question.save();

    await recordAudit(req, {
      action: "update_interview_question",
      targetType: "interview_question",
      targetId: question._id,
      summary: `Updated interview question (${question.domain} - ${question.mode}): "${question.text.slice(0, 80)}"`,
    });

    res.json({ question });
  } catch (err) {
    logger.error(`Update interview question error: ${err.message}`);
    res.status(500).json({ message: "Failed to update interview question." });
  }
});

// DELETE /api/staff/interview-questions/:id - remove a question
router.delete("/interview-questions/:id", requireStaffAuth, async (req, res) => {
  try {
    const toDelete = await InterviewQuestion.findById(req.params.id).lean();
    if (!toDelete) return res.status(404).json({ message: "Interview question not found." });
    if (toDelete.active !== false && (await wouldDropBelowMinimum(toDelete.domain, toDelete._id))) {
      return res.status(400).json({ message: MIN_ACTIVE_MESSAGE });
    }
    const deleted = await InterviewQuestion.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: "Interview question not found." });

    await recordAudit(req, {
      action: "delete_interview_question",
      targetType: "interview_question",
      targetId: req.params.id,
      summary: `Deleted interview question: "${(deleted.text || "").slice(0, 80)}"`,
    });

    res.json({ message: "Interview question deleted.", id: req.params.id });
  } catch (err) {
    logger.error(`Delete interview question error: ${err.message}`);
    res.status(500).json({ message: "Failed to delete interview question." });
  }
});

// ---------------------------------------------------------------------------
// Stage 4 Assessment Questions (Multiple-Choice Questions by Domain)
// ---------------------------------------------------------------------------

// Helper: auto-seed defaults if DB has fewer questions than the 25-per-domain standard (100 total)
async function ensureDefaultAssessmentQuestions() {
  const count = await AssessmentQuestion.countDocuments();
  if (count < DEFAULT_ASSESSMENT_QUESTIONS.length && Array.isArray(DEFAULT_ASSESSMENT_QUESTIONS) && DEFAULT_ASSESSMENT_QUESTIONS.length > 0) {
    try {
      await AssessmentQuestion.deleteMany({});
      await AssessmentQuestion.insertMany(DEFAULT_ASSESSMENT_QUESTIONS, { ordered: false });
      logger.info(`Auto-seeded ${DEFAULT_ASSESSMENT_QUESTIONS.length} default Stage 4 assessment questions.`);
    } catch (e) {
      logger.warn("Auto-seed default assessment questions notice:", e.message);
    }
  }
}

// GET /api/staff/assessment-questions - List MCQs (filter by ?domain=)
router.get("/assessment-questions", requireStaffAuth, async (req, res) => {
  try {
    await ensureDefaultAssessmentQuestions();
    const filter = {};
    if (req.query.domain && req.query.domain !== "all") {
      filter.domain = req.query.domain;
    }
    const questions = await AssessmentQuestion.find(filter)
      .sort({ domain: 1, sectionOrder: 1, order: 1, createdAt: 1 })
      .lean();
    res.json({ questions });
  } catch (err) {
    logger.error(`List assessment questions error: ${err.message}`);
    res.status(500).json({ message: "Failed to load assessment questions." });
  }
});

// POST /api/staff/assessment-questions - Create a new MCQ
router.post("/assessment-questions", requireStaffAuth, async (req, res) => {
  try {
    const {
      domain,
      sectionKey,
      sectionName,
      sectionIcon,
      sectionSub,
      sectionOrder,
      topic,
      question,
      options,
      correct,
      explanation,
      order,
      active,
    } = req.body;

    if (!question || !question.trim()) {
      return res.status(400).json({ message: "Question text is required." });
    }
    if (!Array.isArray(options) || options.length < 2) {
      return res.status(400).json({ message: "At least 2 options are required." });
    }
    const validCorrect = Number(correct);
    if (isNaN(validCorrect) || validCorrect < 0 || validCorrect >= options.length) {
      return res.status(400).json({ message: `Correct answer index must be between 0 and ${options.length - 1}.` });
    }

    const created = await AssessmentQuestion.create({
      domain: domain || "Medical Coding",
      sectionKey: (sectionKey || "custom").trim(),
      sectionName: (sectionName || "General Section").trim(),
      sectionIcon: sectionIcon || "🎯",
      sectionSub: (sectionSub || "").trim(),
      sectionOrder: Number(sectionOrder) || 1,
      topic: (topic || "").trim(),
      question: question.trim(),
      options: options.map((opt) => String(opt).trim()),
      correct: validCorrect,
      explanation: (explanation || "").trim(),
      order: Number(order) || 1,
      active: active !== false,
    });

    await recordAudit(req, {
      action: "create_assessment_question",
      targetType: "assessment_question",
      targetId: created._id,
      summary: `Created Stage 4 assessment question (${created.domain} - ${created.sectionName}): "${created.question.slice(0, 60)}"`,
    });

    res.status(201).json({ question: created });
  } catch (err) {
    logger.error(`Create assessment question error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to create assessment question." });
  }
});

// PUT /api/staff/assessment-questions/:id - Update an existing MCQ
router.put("/assessment-questions/:id", requireStaffAuth, async (req, res) => {
  try {
    const qDoc = await AssessmentQuestion.findById(req.params.id);
    if (!qDoc) return res.status(404).json({ message: "Assessment question not found." });

    const fields = [
      "domain",
      "sectionKey",
      "sectionName",
      "sectionIcon",
      "sectionSub",
      "sectionOrder",
      "topic",
      "question",
      "options",
      "correct",
      "explanation",
      "order",
      "active",
    ];

    fields.forEach((f) => {
      if (req.body[f] !== undefined) {
        if (f === "options") {
          if (Array.isArray(req.body.options) && req.body.options.length >= 2) {
            qDoc.options = req.body.options.map((o) => String(o).trim());
          }
        } else if (f === "correct") {
          const c = Number(req.body.correct);
          if (!isNaN(c) && c >= 0) qDoc.correct = c;
        } else if (f === "order" || f === "sectionOrder") {
          qDoc[f] = Number(req.body[f]) || 1;
        } else if (f === "active") {
          qDoc.active = Boolean(req.body.active);
        } else if (typeof req.body[f] === "string") {
          qDoc[f] = req.body[f].trim();
        }
      }
    });

    await qDoc.save();

    await recordAudit(req, {
      action: "update_assessment_question",
      targetType: "assessment_question",
      targetId: qDoc._id,
      summary: `Updated Stage 4 assessment question (${qDoc.domain}): "${qDoc.question.slice(0, 60)}"`,
    });

    res.json({ question: qDoc });
  } catch (err) {
    logger.error(`Update assessment question error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to update assessment question." });
  }
});

// DELETE /api/staff/assessment-questions/:id - Delete an MCQ
router.delete("/assessment-questions/:id", requireStaffAuth, async (req, res) => {
  try {
    const deleted = await AssessmentQuestion.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: "Assessment question not found." });

    await recordAudit(req, {
      action: "delete_assessment_question",
      targetType: "assessment_question",
      targetId: req.params.id,
      summary: `Deleted Stage 4 assessment question: "${(deleted.question || "").slice(0, 60)}"`,
    });

    res.json({ message: "Assessment question deleted.", id: req.params.id });
  } catch (err) {
    logger.error(`Delete assessment question error: ${err.message}`);
    res.status(500).json({ message: "Failed to delete assessment question." });
  }
});

// POST /api/staff/assessment-questions/reset-defaults - Re-populate with 100 standard domain questions (25 per domain)
router.post("/assessment-questions/reset-defaults", requireStaffAuth, async (req, res) => {
  try {
    const domain = req.body.domain;
    let filter = {};
    let defaultsToInsert = DEFAULT_ASSESSMENT_QUESTIONS;
    if (domain && domain !== "all") {
      filter.domain = domain;
      defaultsToInsert = DEFAULT_ASSESSMENT_QUESTIONS.filter((q) => q.domain === domain);
    }

    await AssessmentQuestion.deleteMany(filter);
    if (defaultsToInsert.length > 0) {
      await AssessmentQuestion.insertMany(defaultsToInsert, { ordered: false });
    }

    await recordAudit(req, {
      action: "reset_default_assessment_questions",
      targetType: "assessment_question",
      summary: `Reset default Stage 4 assessment questions${domain ? ` for domain: ${domain}` : ""}.`,
    });

    const refreshed = await AssessmentQuestion.find(filter)
      .sort({ domain: 1, sectionOrder: 1, order: 1 })
      .lean();

    res.json({
      success: true,
      message: `Reset complete. Loaded ${refreshed.length} default questions.`,
      questions: refreshed,
    });
  } catch (err) {
    logger.error(`Reset assessment questions error: ${err.message}`);
    res.status(500).json({ message: "Failed to reset assessment questions." });
  }
});

// ---------------------------------------------------------------------------
// Audit trail
// ---------------------------------------------------------------------------

// GET /api/staff/audit-log - recent staff actions, newest first (paginated)
router.get("/audit-log", requireStaffAuth, async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));

    const [entries, total] = await Promise.all([
      AuditLog.find()
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AuditLog.countDocuments(),
    ]);

    res.json({ entries, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    logger.error(`Fetch audit log error: ${err.message}`);
    res.status(500).json({ message: "Failed to load audit log." });
  }
});

// ---------------------------------------------------------------------------
// Billing scaffolding - plan assignment (no live payment gateway wired; see
// backend/config/plans.js and IMPROVEMENT_ROADMAP.md "No plans, seats, or
// billing.")
// ---------------------------------------------------------------------------

// GET /api/staff/plans - the static plan catalog, for the assignment UI
router.get("/plans", requireStaffAuth, async (req, res) => {
  res.json({ plans: Object.values(PLANS) });
});

// POST /api/staff/companies/:id/assign-plan - manually set a company's plan
// (stand-in for a real checkout flow, which doesn't exist yet by design -
// see IMPROVEMENT_ROADMAP.md).
router.post("/companies/:id/assign-plan", requireStaffAuth, async (req, res) => {
  try {
    const { plan } = req.body;
    if (!["free", "growth", "enterprise"].includes(plan)) {
      return res.status(400).json({ message: "Invalid plan. Must be one of: free, growth, enterprise." });
    }

    const company = await Company.findById(req.params.id);
    if (!company) return res.status(404).json({ message: "Company not found." });

    const previousPlan = company.plan;
    company.plan = plan;
    company.planAssignedAt = new Date();
    company.planAssignedBy = req.staffId ? String(req.staffId) : "";
    await company.save();

    await recordAudit(req, {
      action: "assign_plan",
      targetType: "company",
      targetId: company._id,
      summary: `Plan changed for ${company.companyName || company.email}: ${previousPlan} -> ${plan}.`,
    });

    res.json({ message: `Plan updated to "${getPlan(plan).label}".`, company });
  } catch (err) {
    logger.error(`Assign plan error: ${err.message}`);
    res.status(500).json({ message: "Failed to assign plan." });
  }
});

// ---------------------------------------------------------------------------
// Master Data Directories: Candidates, Companies, and Academies (Full Data)
// ---------------------------------------------------------------------------

// GET /api/staff/candidates - Full Candidate Directory with filter & search
router.get("/candidates", requireStaffAuth, async (req, res) => {
  try {
    const { search, status, academy, limit = 500, page = 1 } = req.query;
    const query = {};

    if (search && search.trim()) {
      const q = search.trim();
      const regex = new RegExp(q, "i");
      query.$or = [
        { email: regex },
        { mobile: regex },
        { "stage1.fullName": regex },
        { "stage1.mobile": regex },
        { "stage1.city": regex },
        { "stage1.currentRole": regex },
        { "stage2.academyName": regex },
        { "stage2.batch": regex },
        { "stage3.certName": regex },
        { "stage3.name": regex },
      ];
    }

    if (academy && academy.trim()) {
      query["stage2.academyName"] = new RegExp(academy.trim(), "i");
    }

    if (status === "verified") {
      query.completedStages = { $all: [1, 2, 3, 4, 5, 6, 7, 8] };
    } else if (status === "pending") {
      query.$or = [
        { completedStages: { $size: 0 } },
        { completedStages: { $not: { $all: [1, 2, 3, 4, 5, 6, 7, 8] } } },
      ];
    } else if (status === "assessment") {
      query.completedStages = { $in: [4] };
    }

    const maxLimit = Math.min(1000, Math.max(1, Number(limit) || 100));
    const skip = (Math.max(1, Number(page)) - 1) * maxLimit;

    const [rawCandidates, total] = await Promise.all([
      Candidate.find(query)
        .select("-passwordHash -stage1.aadhaarLockedData")
        .sort({ updatedAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(maxLimit)
        .lean(),
      Candidate.countDocuments(query),
    ]);
    const candidateIds = rawCandidates.map((c) => c._id);
    const applications = candidateIds.length > 0
      ? await Application.find({ candidateId: { $in: candidateIds } }).select("candidateId jobId status createdAt").lean()
      : [];

    const appsByCand = new Map();
    for (const app of applications) {
      const cid = String(app.candidateId);
      if (!appsByCand.has(cid)) appsByCand.set(cid, []);
      appsByCand.get(cid).push(app);
    }

    const candidates = rawCandidates.map((c) => {
      const cid = String(c._id);
      const candApps = appsByCand.get(cid) || [];
      const s1 = c.stage1 || {};
      const s2 = c.stage2 || {};
      const s3 = c.stage3 || {};
      const s4 = c.stage4 || {};
      const s5 = c.stage5 || {};
      const s6 = c.stage6 || {};
      const s7 = c.stage7 || {};
      const s8 = c.stage8 || {};
      const stages = c.completedStages || [];
      const shownStages = effectiveStages(c);
      const fullName = toStr(s1.fullName || (c.email ? c.email.split("@")[0] : "Candidate"), "Candidate");

      const applicationMetrics = {
        total: candApps.length,
        applied: candApps.filter((a) => a.status === "applied").length,
        shortlisted: candApps.filter((a) => a.status === "shortlisted").length,
        interviewing: candApps.filter((a) => a.status === "interviewing").length,
        offered: candApps.filter((a) => a.status === "offered" || a.status === "offer_extended").length,
        hired: candApps.filter((a) => a.status === "hired").length,
        rejected: candApps.filter((a) => a.status === "rejected").length,
      };

      return {
        _id: c._id,
        id: c._id,
        email: c.email,
        mobile: c.mobile || s1.mobile || "",
        fullName,
        city: s1.city || "",
        experience: s1.experience || "",
        currentRole: s1.currentRole || s2.domain || "Medical Coder",
        aadhaarVerified: Boolean(s1.aadhaarVerified),
        completedStages: stages,
        // Stages the candidate really finished (saved stages plus stages with data), as the Candidate Dashboard shows them.
        displayStages: shownStages,
        isVerified: stages.length >= 8,
        stageProgressPct: Math.round((shownStages.length / 8) * 100),
        stage1: s1,
        stage2: s2,
        stage3: s3,
        stage4: s4,
        stage5: {
          ...s5,
          videoUrl: s5.selfIntroVideoUrl || s5.videoUrl || s5.proctoredInterviewVideoUrl || s5.url || s5.fileUrl || s5.videoFileName || c.stage8?.aiInterview?.videoUrl || c.videoUrl || null,
        },
        videoUrl: s5.selfIntroVideoUrl || s5.videoUrl || s5.proctoredInterviewVideoUrl || s5.url || s5.fileUrl || s5.videoFileName || c.stage8?.aiInterview?.videoUrl || c.videoUrl || null,
        stage6: s6,
        stage7: s7,
        stage8: s8,
        manualResume: c.manualResume || null,
        resumeUrl: c.resumeUrl || null,
        resumeFileName: c.resumeFileName || null,
        resumeTemplate: c.resumeTemplate || "executive",
        applicationsCount: candApps.length,
        applicationMetrics,
        applications: candApps,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      };
    });

    res.json({
      candidates,
      total,
      page: Number(page),
      totalPages: Math.ceil(total / maxLimit),
      verifiedCount: candidates.filter((c) => c.isVerified).length,
      pendingCount: candidates.filter((c) => !c.isVerified).length,
    });
  } catch (err) {
    logger.error(`List candidates error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch candidate directory." });
  }
});

// GET /api/staff/candidates/:id - Get single candidate full top-to-bottom detail & application history
router.get("/candidates/:id", requireStaffAuth, async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.params.id).select("-passwordHash").lean();
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const rawApplications = await Application.find({ candidateId: candidate._id })
      .populate("companyId", "companyName email mobile stage1a.legalname stage9 jobId")
      .sort({ createdAt: -1 })
      .lean();

    // Resolve job titles from Job collection or company stage9
    const jobIds = [...new Set(rawApplications.map((a) => a.jobId).filter(Boolean))];
    const postedJobs = jobIds.length > 0 ? await Job.find({ jobId: { $in: jobIds } }).lean() : [];
    const jobTitleMap = new Map();
    for (const pj of postedJobs) {
      jobTitleMap.set(pj.jobId, pj.fields?.roletitle || pj.fields?.roleTitle || pj.fields?.specialty || "Specialist Role");
    }

    const applications = rawApplications.map((app) => {
      const comp = app.companyId || {};
      const resolvedTitle =
        jobTitleMap.get(app.jobId) ||
        (comp.jobId === app.jobId ? comp.stage9?.roletitle : null) ||
        `Role #${app.jobId}`;

      return {
        ...app,
        companyName: comp.companyName || comp.stage1a?.legalname || "Employer",
        companyEmail: comp.email || "",
        companyMobile: comp.mobile || "",
        jobTitle: resolvedTitle,
      };
    });

    const metrics = {
      total: applications.length,
      applied: applications.filter((a) => a.status === "applied").length,
      shortlisted: applications.filter((a) => a.status === "shortlisted").length,
      interviewing: applications.filter((a) => a.status === "interviewing").length,
      offered: applications.filter((a) => a.status === "offered" || a.status === "offer_extended").length,
      hired: applications.filter((a) => a.status === "hired").length,
      rejected: applications.filter((a) => a.status === "rejected").length,
    };

    const s5 = candidate.stage5 || {};
    const resolvedVideoUrl = s5.selfIntroVideoUrl || s5.videoUrl || s5.proctoredInterviewVideoUrl || s5.url || s5.fileUrl || s5.videoFileName || candidate.stage8?.aiInterview?.videoUrl || candidate.videoUrl || null;

    res.json({
      candidate: {
        ...candidate,
        stage5: {
          ...s5,
          videoUrl: resolvedVideoUrl,
        },
        videoUrl: resolvedVideoUrl,
        fullName: candidate.stage1?.fullName || candidate.fullName || (candidate.email ? candidate.email.split("@")[0] : "Candidate"),
        applicationMetrics: metrics,
        applicationsCount: applications.length,
      },
      applications,
      applicationMetrics: metrics,
    });
  } catch (err) {
    logger.error(`Get candidate detail error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch candidate details." });
  }
});

// PUT /api/staff/candidates/:id/reset-password - Reset a candidate's password (Protected)
router.put("/candidates/:id/reset-password", requireStaffAuth, async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: "New password must be at least 6 characters." });
    }

    const candidate = await Candidate.findById(req.params.id);
    if (!candidate) {
      return res.status(404).json({ message: "Candidate not found." });
    }

    candidate.passwordHash = await bcrypt.hash(newPassword, 10);
    await candidate.save();

    await recordAudit(req, {
      action: "reset_candidate_password",
      targetType: "candidate",
      targetId: candidate._id,
      summary: `Password was reset for candidate account "${candidate.fullName || candidate.email}" (${candidate.email}).`,
    });

    res.json({
      message: `Password for "${candidate.fullName || candidate.email}" reset successfully.`,
    });
  } catch (err) {
    logger.error(`Reset candidate password error: ${err.message}`);
    res.status(500).json({ message: "Failed to reset candidate password." });
  }
});

// GET /api/staff/companies - Full Company Directory with plan, KYC & job post details
router.get("/companies", requireStaffAuth, async (req, res) => {
  try {
    const { search, kycStatus, plan, limit = 500, page = 1 } = req.query;
    const query = {};

    if (search && search.trim()) {
      const q = search.trim();
      const regex = new RegExp(q, "i");
      query.$or = [
        { companyName: regex },
        { email: regex },
        { contactName: regex },
        { mobile: regex },
        { "stage1a.legalname": regex },
        { "stage1a.gstin": regex },
        { "stage1a.pan": regex },
        { "stage1a.regaddress": regex },
        { "stage1b.pocname": regex },
        { "stage1b.pocemail": regex },
      ];
    }

    if (kycStatus && kycStatus.trim()) {
      query.kycStatus = kycStatus.trim();
    }

    if (plan && plan.trim()) {
      query.plan = plan.trim();
    }

    const maxLimit = Math.min(1000, Math.max(1, Number(limit) || 100));
    const skip = (Math.max(1, Number(page)) - 1) * maxLimit;

    const [rawCompanies, total, jobs, applications] = await Promise.all([
      Company.find(query)
        .select("-passwordHash -activationTokenHash -profileDraft.values")
        .sort({ updatedAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(maxLimit)
        .lean(),
      Company.countDocuments(query),
      Job.find().lean(),
      Application.find()
        .populate("candidateId", "email mobile stage1 stage4 stage7 resumeUrl resumeFileName completedStages manualResume")
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const jobsByComp = new Map();
    for (const job of jobs) {
      const cid = String(job.companyId);
      if (!jobsByComp.has(cid)) jobsByComp.set(cid, []);
      jobsByComp.get(cid).push(job);
    }

    const appsByComp = new Map();
    for (const app of applications) {
      const cid = String(app.companyId);
      if (!appsByComp.has(cid)) appsByComp.set(cid, []);
      appsByComp.get(cid).push(app);
    }

    const companies = rawCompanies.map((comp) => {
      const cid = String(comp._id);
      const compJobs = jobsByComp.get(cid) || [];
      const compApps = appsByComp.get(cid) || [];
      const s1a = comp.stage1a || {};
      const s1b = comp.stage1b || {};
      const s2 = comp.stage2 || {};
      const s9 = comp.stage9 || {};

      const jobTitleByJobId = {};
      if (comp.jdPublished && comp.jobId) {
        jobTitleByJobId[comp.jobId] = s9.roletitle || "Onboarding Job Requisition";
      }
      for (const j of compJobs) {
        jobTitleByJobId[j.jobId] = (j.fields || {}).roletitle || (j.fields || {}).jobTitle || "Job Requisition";
      }

      const formattedApps = compApps.map((app) => {
        const cand = app.candidateId || null;
        const s1 = cand?.stage1 || {};
        const s4 = cand?.stage4 || {};
        const s7 = cand?.stage7 || {};
        const mr = cand?.manualResume || {};
        const fullName = s1.fullName || mr.fullName || (cand ? `Candidate #${String(cand._id || cand.id).slice(-4)}` : `Applicant #${String(app._id || app.id).slice(-4)}`);
        const email = cand?.email || "N/A";
        const mobile = s1.mobile || mr.mobile || cand?.mobile || "N/A";
        const city = s1.city || mr.location || "India";
        const experience = s1.experience || mr.experience || "N/A";
        const currentRole = s1.currentRole || mr.currentRole || "Medical Coding";
        const jobTitle = jobTitleByJobId[app.jobId] || s9.roletitle || `Role #${app.jobId}`;
        const mcqScore = s4.score !== undefined ? `${s4.score}%` : null;
        const resumeUrl = cand?.resumeUrl || s7.resumeUrl || null;

        return {
          _id: app._id,
          id: app._id,
          jobId: app.jobId,
          jobTitle,
          status: app.status || "applied",
          coverNote: app.coverNote || "",
          createdAt: app.createdAt,
          updatedAt: app.updatedAt,
          candidate: {
            _id: cand?._id || app.candidateId,
            id: cand?._id || app.candidateId,
            email,
            fullName,
            mobile,
            city,
            experience,
            currentRole,
            completedStages: cand?.completedStages || [],
            mcqScore,
            resumeUrl,
            rawCandidate: cand,
          },
        };
      });

      return {
        _id: comp._id,
        id: comp._id,
        companyName: comp.companyName || s1a.legalname || "Unnamed Company",
        legalName: s1a.legalname || "Not provided",
        contactName: comp.contactName || s1b.pocname || "N/A",
        email: comp.email,
        mobile: comp.mobile || s1b.pocmobile || "N/A",
        plan: comp.plan || "free",
        planAssignedAt: comp.planAssignedAt || null,
        planAssignedBy: comp.planAssignedBy || "",
        kycStatus: comp.kycStatus || "pending",
        branchName: comp.branchName || "",
        profileDraft: comp.profileDraft ? { status: comp.profileDraft.status } : null,
        kycSubmittedAt: comp.kycSubmittedAt || null,
        kycVerifiedAt: comp.kycVerifiedAt || null,
        kycApprovedBy: comp.kycApprovedBy || "",
        kycNotes: comp.kycNotes || "",
        kycRejectionReason: comp.kycRejectionReason || "",
        docVerifications: comp.docVerifications || {},
        rejectedKycFields: comp.rejectedKycFields || [],
        completedStages: comp.completedStages || [],
        stage1a: s1a,
        stage1b: s1b,
        stage2: s2,
        stage3: comp.stage3 || {},
        stage4: comp.stage4 || {},
        stage5: comp.stage5 || {},
        stage6: comp.stage6 || {},
        stage7: comp.stage7 || {},
        stage8: comp.stage8 || {},
        stage9: s9,
        intakeNotes: comp.intakeNotes || null,
        jdPublished: Boolean(comp.jdPublished),
        jobId: comp.jobId || null,
        jdPublishedAt: comp.jdPublishedAt || null,
        jdApprovalStatus: comp.jdApprovalStatus || "pending",
        jdApprovedAt: comp.jdApprovedAt || null,
        jdApprovedBy: comp.jdApprovedBy || "",
        jdRejectionReason: comp.jdRejectionReason || "",
        jobs: compJobs,
        jobsCount: compJobs.length + (comp.jdPublished ? 1 : 0),
        applications: formattedApps,
        applicationsCount: formattedApps.length,
        createdAt: comp.createdAt,
        updatedAt: comp.updatedAt,
      };
    });

    res.json({
      companies,
      total,
      page: Number(page),
      totalPages: Math.ceil(total / maxLimit),
      verifiedCount: companies.filter((c) => c.kycStatus === "verified").length,
      pendingKycCount: companies.filter((c) => c.kycStatus === "under_review" || c.kycStatus === "pending").length,
    });
  } catch (err) {
    logger.error(`List companies error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch company directory." });
  }
});

// GET /api/staff/companies/:id - Get single company full detail with all posted jobs and applicants
router.get("/companies/:id", requireStaffAuth, async (req, res) => {
  try {
    const company = await Company.findById(req.params.id).select("-passwordHash -activationTokenHash -profileDraft").lean();
    if (!company) return res.status(404).json({ message: "Company not found." });

    const [jobs, applications] = await Promise.all([
      Job.find({ companyId: company._id }).sort({ createdAt: -1 }).lean(),
      Application.find({ companyId: company._id })
        .populate("candidateId", "email mobile stage1 stage2 stage3 stage4 stage5 stage6 stage7 stage8 resumeUrl resumeFileName completedStages manualResume documentVault")
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const jobTitleByJobId = {};
    if (company && company.jdPublished && company.jobId) {
      jobTitleByJobId[company.jobId] = (company.stage9 || {}).roletitle || "Onboarding Job Requisition";
    }
    for (const job of jobs) {
      jobTitleByJobId[job.jobId] = (job.fields || {}).roletitle || (job.fields || {}).jobTitle || "Job Requisition";
    }

    const formattedApplications = applications.map((app) => {
      const candidate = app.candidateId || null;
      const s1 = candidate?.stage1 || {};
      const s4 = candidate?.stage4 || {};
      const s7 = candidate?.stage7 || {};
      const mr = candidate?.manualResume || {};
      const fullName = s1.fullName || mr.fullName || (candidate ? `Candidate #${String(candidate._id || candidate.id).slice(-4)}` : `Applicant #${String(app._id || app.id).slice(-4)}`);
      const email = candidate?.email || "N/A";
      const mobile = s1.mobile || mr.mobile || candidate?.mobile || "N/A";
      const city = s1.city || mr.location || "India";
      const experience = s1.experience || mr.experience || "N/A";
      const currentRole = s1.currentRole || mr.currentRole || "Medical Coding";
      const jobTitle = jobTitleByJobId[app.jobId] || (company.stage9 || {}).roletitle || `Role #${app.jobId}`;
      const mcqScore = s4.score !== undefined ? `${s4.score}%` : null;
      const resumeUrl = candidate?.resumeUrl || s7.resumeUrl || null;

      return {
        _id: app._id,
        id: app._id,
        jobId: app.jobId,
        jobTitle,
        status: app.status || "applied",
        coverNote: app.coverNote || "",
        createdAt: app.createdAt,
        updatedAt: app.updatedAt,
        candidate: {
          _id: candidate?._id || app.candidateId,
          id: candidate?._id || app.candidateId,
          email,
          fullName,
          mobile,
          city,
          experience,
          currentRole,
          completedStages: candidate?.completedStages || [],
          mcqScore,
          resumeUrl,
          rawCandidate: candidate,
        },
      };
    });

    res.json({
      company,
      jobs,
      applications: formattedApplications,
      applicationsCount: formattedApplications.length,
    });
  } catch (err) {
    logger.error(`Get company detail error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch company details." });
  }
});

// PUT /api/staff/companies/:id/reset-password - Reset a company's password (Protected)
// PUT /api/staff/companies/:id/candidate-profile - the Talentera team writes the company profile
// candidates see under "Company Full Details". Only published profiles reach candidates.
router.put("/companies/:id/candidate-profile", requireStaffAuth, async (req, res) => {
  try {
    const company = await Company.findById(req.params.id);
    if (!company) return res.status(404).json({ message: "Company not found." });
    const b = req.body || {};
    const str = (v, max = 2000) => String(v == null ? "" : v).trim().slice(0, max);
    const list = (v) => (Array.isArray(v) ? v : String(v || "").split(/[,;\n]/)).map((x) => str(x, 120)).filter(Boolean).slice(0, 60);
    const addresses = (Array.isArray(b.addresses) ? b.addresses : [])
      .map((a) => ({ branch: str(a && a.branch, 120), address: str(a && a.address, 400) }))
      .filter((a) => a.address)
      .slice(0, 30);
    const profile = {
      about: str(b.about),
      mission: str(b.mission),
      departments: list(b.departments),
      size: str(b.size, 60),
      headquarters: str(b.headquarters, 200),
      branches: list(b.branches),
      addresses,
      policies: list(b.policies),
      yearEstablished: str(b.yearEstablished, 10),
      website: str(b.website, 200),
      culture: str(b.culture),
      workMode: str(b.workMode, 120),
      shifts: str(b.shifts, 200),
      logoUrl: str(b.logoUrl, 500),
      internalNote: str(b.internalNote, 1000),
      published: Boolean(b.published),
      updatedAt: new Date(),
      updatedBy: req.staffName || "Talentera team",
    };
    if (profile.published && !profile.about && !profile.mission) {
      return res.status(400).json({ message: "Add the about / mission text before publishing." });
    }
    // Verification: what Talentera checked and against which sources (shown to candidates as "Verified by Talentera").
    const vb = b.verification && typeof b.verification === "object" ? b.verification : {};
    const vSources = (Array.isArray(vb.sources) ? vb.sources : [])
      .map((x) => ({ label: str(x && x.label, 80), url: str(x && x.url, 300) }))
      .filter((x) => x.label || x.url)
      .slice(0, 12);
    const verified = Boolean(vb.verified);
    if (verified && !vSources.length) {
      return res.status(400).json({ message: "Add at least one source you used to verify (company website, registry, LinkedIn, a call with HR…) before marking the profile verified." });
    }
    if (profile.published && !verified) {
      return res.status(400).json({ message: "Verify the details (tick \"Verified by Talentera\" and list your sources) before publishing to candidates." });
    }
    profile.verification = {
      verified,
      sources: vSources,
      note: str(vb.note, 600),
      verifiedAt: verified ? new Date() : null,
      verifiedBy: verified ? (req.staffName || "Talentera team") : "",
    };
    company.candidateProfile = profile;
    company.markModified("candidateProfile");
    await company.save();
    await recordAudit(req, {
      action: "update_company_candidate_profile",
      targetType: "company",
      targetId: company._id,
      summary: `${profile.published ? "Published" : "Saved (unpublished)"} candidate-facing profile for "${company.companyName || company.email}".`,
    });
    res.json({ message: profile.published ? "Profile published to candidates." : "Draft saved. Candidates will not see it until you publish.", candidateProfile: profile });
  } catch (err) {
    logger.error(`Save candidate profile error: ${err.message}`);
    res.status(500).json({ message: "Failed to save the company profile." });
  }
});

router.put("/companies/:id/reset-password", requireStaffAuth, async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: "New password must be at least 6 characters." });
    }

    const company = await Company.findById(req.params.id);
    if (!company) {
      return res.status(404).json({ message: "Company not found." });
    }

    company.passwordHash = await bcrypt.hash(newPassword, 10);
    await company.save();

    await recordAudit(req, {
      action: "reset_company_password",
      targetType: "company",
      targetId: company._id,
      summary: `Password was reset for company account "${company.companyName || company.email}" (${company.email}).`,
    });

    res.json({
      message: `Password for "${company.companyName || company.email}" reset successfully.`,
    });
  } catch (err) {
    logger.error(`Reset company password error: ${err.message}`);
    res.status(500).json({ message: "Failed to reset company password." });
  }
});

// PUT /api/staff/academies/:id/reset-password - Reset an academy's login password (Protected)
router.put("/academies/:id/reset-password", requireStaffAuth, async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: "New password must be at least 6 characters." });
    }
    const academy = await Academy.findById(req.params.id);
    if (!academy) {
      return res.status(404).json({ message: "Academy not found." });
    }
    academy.passwordHash = await bcrypt.hash(newPassword, 10);
    await academy.save();

    await recordAudit(req, {
      action: "reset_academy_password",
      targetType: "academy",
      targetId: academy._id,
      summary: `Password was reset for academy account "${academy.name || academy.email}" (${academy.email}).`,
    });

    res.json({ message: `Password for "${academy.name || academy.email}" reset successfully.` });
  } catch (err) {
    logger.error(`Reset academy password error: ${err.message}`);
    res.status(500).json({ message: "Failed to reset academy password." });
  }
});

// PUT /api/staff/applications/:id/status - Staff update candidate application status
router.put("/applications/:id/status", requireStaffAuth, async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ["applied", "shortlisted", "interviewing", "hired", "rejected"];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: "Invalid application status." });
    }
    const app = await Application.findById(req.params.id).populate("companyId", "companyName");
    if (!app) return res.status(404).json({ message: "Application not found." });
    app.status = status;
    if (status === "rejected") {
      app.rejectionReason = req.body.reason || req.body.rejectionReason || app.rejectionReason || "";
      app.rejectionDetails = req.body.details || req.body.rejectionDetails || app.rejectionDetails || "";
    }
    await app.save();

    try {
      const companyName = app.companyId?.companyName || "Employer";
      const roleTitle = app.jobTitle || "Role";
      let notifTitle = `Application Status: ${companyName}`;
      let notifMsg = `Your application for "${roleTitle}" at ${companyName} has been updated to "${status}".`;
      let notifType = "application_update";

      if (status === "shortlisted") {
        notifTitle = `Shortlisted by ${companyName}!`;
        notifMsg = `Great news! Your application for "${roleTitle}" has been shortlisted.`;
        notifType = "application_shortlisted";
      } else if (status === "interviewing") {
        notifTitle = `Interview Scheduled with ${companyName}`;
        notifMsg = `An interview has been scheduled with ${companyName} for "${roleTitle}".`;
        notifType = "interview_scheduled";
      } else if (status === "hired") {
        notifTitle = `Job Offer from ${companyName}!`;
        notifMsg = `Congratulations! You have received a formal offer from ${companyName} for "${roleTitle}".`;
        notifType = "offer_received";
      }

      await Notification.create({
        recipientType: "candidate",
        recipientId: String(app.candidateId),
        title: notifTitle,
        message: notifMsg,
        type: notifType,
        meta: {
          source: "company",
          companyName,
          applicationId: String(app._id),
          actionType: "applications",
          actionLabel: "View in Applications",
        },
      });
    } catch (notifErr) {
      logger.warn(`Candidate notification create failed: ${notifErr.message}`);
    }

    res.json({ message: `Application status updated to ${status}.`, application: app });
  } catch (err) {
    logger.error(`Update application status error: ${err.message}`);
    res.status(500).json({ message: "Failed to update application status." });
  }
});

// ---------------------------------------------------------------------------
// Daily Candidate Updates: per company, candidates in the final discussion and offers sent on a day,
// for the companies each employee owns (Talentera point of contact).
// ---------------------------------------------------------------------------

// GET /api/staff/daily-updates?date=YYYY-MM-DD&scope=mine|all
router.get("/daily-updates", requireStaffAuth, async (req, res) => {
  try {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || "")) ? String(req.query.date) : todayKey();
    const scope = req.query.scope === "all" ? "all" : "mine";
    const query = scope === "mine" ? { "talenteraPoc.staffId": String(req.staffId) } : {};
    const [companies, staffList] = await Promise.all([
      Company.find(query).select("companyName talenteraPoc").sort({ companyName: 1 }).limit(500).lean(),
      Staff.find({ active: true }).select("name role").sort({ name: 1 }).lean(),
    ]);
    const ids = (companies || []).map((c) => c._id);
    let applications = [];
    let setups = [];
    let names = new Map();
    if (ids.length) {
      [applications, setups] = await Promise.all([
        Application.find({ companyId: { $in: ids }, "hiring.stage": { $exists: true } }).select("candidateId companyId jobId hiring").limit(5000).lean(),
        HiringSetup.find({ companyId: { $in: ids } }).lean(),
      ]);
      const candIds = [...new Set((applications || []).map((a) => String(a.candidateId)))];
      if (candIds.length) {
        const cands = await Candidate.find({ _id: { $in: candIds } }).select("email stage1.fullName").lean();
        names = new Map((cands || []).map((c) => [String(c._id), (c.stage1 && c.stage1.fullName) || c.email || "Candidate"]));
      }
    }
    const out = buildDailyUpdates({ date, companies: companies || [], applications: applications || [], setups: setups || [], names });
    return res.json({
      success: true,
      scope,
      ...out,
      staff: (staffList || []).map((s) => ({ id: String(s._id), name: s.name, role: s.role })),
      me: { id: String(req.staffId || ""), name: req.staffName || "" },
    });
  } catch (err) {
    logger.error(`Daily updates error: ${err.message}`);
    return res.status(500).json({ message: "Could not load the daily candidate updates." });
  }
});

// PUT /api/staff/companies/:id/poc { staffId } - set (or clear with "") the Talentera point of contact for a company
router.put("/companies/:id/poc", requireStaffAuth, async (req, res) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(String(req.params.id))) return res.status(400).json({ message: "Invalid company id." });
    const staffId = String((req.body && req.body.staffId) || "").trim();
    const company = await Company.findById(req.params.id).select("companyName").lean();
    if (!company) return res.status(404).json({ message: "Company not found." });
    let poc = { staffId: "", name: "", assignedAt: null, assignedBy: "" };
    if (staffId) {
      if (!/^[a-f\d]{24}$/i.test(staffId)) return res.status(400).json({ message: "Invalid employee id." });
      const person = await Staff.findById(staffId).select("name active").lean();
      if (!person || person.active === false) return res.status(404).json({ message: "Employee not found or inactive." });
      poc = { staffId, name: person.name || "", assignedAt: new Date(), assignedBy: String(req.staffName || req.staffId || "") };
    }
    await Company.updateOne({ _id: company._id }, { $set: { talenteraPoc: poc } });
    await recordAudit(req, { action: "assign_company_poc", targetType: "company", targetId: company._id, summary: staffId ? `Assigned ${poc.name} as Talentera point of contact for ${company.companyName}.` : `Cleared the Talentera point of contact for ${company.companyName}.` });
    return res.json({ success: true, poc: { staffId: poc.staffId, name: poc.name } });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// ---------------------------------------------------------------------------
// Mapping Engine: staff manual match approval / override for candidate -> company shortlists
// ---------------------------------------------------------------------------
const MAPPING_DECISIONS = {
  approve: { decision: "approved", status: "shortlisted" },
  hold: { decision: "held", status: "on_hold" },
  reject: { decision: "rejected", status: "rejected" },
};

// Role title for a jobId, from the posted Job or the company's onboarding JD.
async function mappingJobInfo(jobIds) {
  const ids = [...new Set((jobIds || []).filter(Boolean).map(String))];
  const out = new Map();
  if (!ids.length) return out;
  const jobs = await Job.find({ jobId: { $in: ids } }).select("jobId companyId fields").lean();
  for (const j of jobs || []) out.set(String(j.jobId), { companyId: String(j.companyId), roleTitle: (j.fields && j.fields.roletitle) || "" });
  const missing = ids.filter((id) => !out.has(id));
  if (missing.length) {
    const comps = await Company.find({ jobId: { $in: missing } }).select("jobId stage9").lean();
    for (const c of comps || []) out.set(String(c.jobId), { companyId: String(c._id), roleTitle: (c.stage9 && c.stage9.roletitle) || "" });
  }
  return out;
}

async function notifyMappingDecision(app, decisionKey, { companyName, roleTitle, note }) {
  const role = roleTitle || "the role";
  const copy = {
    approve: { title: `Shortlisted for ${role}`, message: `Talentera has matched you with ${companyName} for "${role}" and added you to their shortlist.`, type: "application_shortlisted" },
    hold: { title: `Application on hold: ${companyName}`, message: `Your application for "${role}" at ${companyName} is on hold while Talentera reviews the match.`, type: "application_update" },
    reject: { title: `Application update: ${companyName}`, message: `Your application for "${role}" at ${companyName} was not taken forward.${note ? ` ${note}` : ""}`, type: "application_update" },
  }[decisionKey];
  await Notification.create({
    recipientType: "candidate",
    recipientId: String(app.candidateId),
    title: copy.title,
    message: copy.message,
    type: copy.type,
    meta: { source: "staff", companyName, applicationId: String(app._id), actionType: "applications", actionLabel: "View in Applications" },
  });
  if (decisionKey === "approve") {
    await Notification.create({
      recipientType: "company",
      recipientId: String(app.companyId),
      title: `New shortlisted match: ${role}`,
      message: `Talentera staff approved a candidate for "${role}". Open Applications to review.`,
      type: "application_shortlisted",
      meta: { source: "staff", applicationId: String(app._id) },
    });
  }
}

// GET /api/staff/mapping/applications?status=&q=&jobId= - candidate -> job matches staff can review
router.get("/mapping/applications", requireStaffAuth, async (req, res) => {
  try {
    const { status, q, jobId } = req.query;
    const query = {};
    if (status && status !== "all") query.status = String(status);
    if (jobId) query.jobId = String(jobId);
    const apps = await Application.find(query).sort({ createdAt: -1 }).limit(300).populate("candidateId", "email stage1.fullName").populate("companyId", "companyName").lean();
    const info = await mappingJobInfo((apps || []).map((a) => a.jobId));
    let rows = (apps || []).map((a) => {
      const cand = a.candidateId || {};
      const comp = a.companyId || {};
      const sm = a.staffMatch || {};
      return {
        id: String(a._id),
        candidate: { id: String(cand._id || ""), name: (cand.stage1 && cand.stage1.fullName) || cand.email || "Candidate", email: cand.email || "" },
        company: { id: String(comp._id || ""), name: comp.companyName || "Company" },
        jobId: a.jobId,
        roleTitle: (info.get(String(a.jobId)) || {}).roleTitle || "",
        status: a.status,
        appliedAt: a.createdAt,
        staffMatch: { decision: sm.decision || "", note: sm.note || "", manual: !!sm.manual, byName: sm.byName || "", at: sm.at || null },
      };
    });
    if (q && String(q).trim()) {
      const needle = String(q).trim().toLowerCase();
      rows = rows.filter((r) => [r.candidate.name, r.candidate.email, r.company.name, r.roleTitle, r.jobId].some((v) => String(v || "").toLowerCase().includes(needle)));
    }
    return res.json({ success: true, applications: rows });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// PUT /api/staff/mapping/applications/:id/decision { decision: approve|hold|reject, note } - manual override
router.put("/mapping/applications/:id/decision", requireStaffAuth, async (req, res) => {
  try {
    const key = String((req.body && req.body.decision) || "");
    const rule = MAPPING_DECISIONS[key];
    if (!rule) return res.status(400).json({ message: "Decision must be approve, hold or reject." });
    const note = String((req.body && req.body.note) || "").trim().slice(0, 300);
    if (key === "reject" && note.length < 3) return res.status(400).json({ message: "Add a short reason for rejecting this match." });
    const app = await Application.findById(req.params.id).populate("companyId", "companyName");
    if (!app) return res.status(404).json({ message: "Application not found." });
    if (["interviewing", "hired"].includes(app.status)) {
      return res.status(400).json({ message: `This candidate is already ${app.status}. Manage it from the company's hiring flow.` });
    }
    app.status = rule.status;
    if (key === "reject") app.rejectionReason = note;
    app.staffMatch = { ...(app.staffMatch && app.staffMatch.toObject ? app.staffMatch.toObject() : app.staffMatch || {}), decision: rule.decision, note, byId: String(req.staffId || ""), byName: req.staffName || "", at: new Date() };
    await app.save();

    const info = await mappingJobInfo([app.jobId]);
    const companyName = (app.companyId && app.companyId.companyName) || "Employer";
    const roleTitle = (info.get(String(app.jobId)) || {}).roleTitle || "";
    try { await notifyMappingDecision(app, key, { companyName, roleTitle, note }); } catch (e) { logger.warn(`Mapping decision notification failed: ${e.message}`); }
    await recordAudit(req, { action: `mapping_${key}`, targetType: "application", targetId: app._id, summary: `Mapping Engine: ${key} match for job ${app.jobId} at ${companyName}.${note ? ` Note: ${note}` : ""}` });
    return res.json({ success: true, message: `Match ${rule.decision}.`, status: app.status });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/staff/mapping/shortlist { candidateEmail, jobId, note } - staff adds a candidate to a job's shortlist
router.post("/mapping/shortlist", requireStaffAuth, async (req, res) => {
  try {
    const email = String((req.body && req.body.candidateEmail) || "").trim().toLowerCase();
    const jobId = String((req.body && req.body.jobId) || "").trim();
    const note = String((req.body && req.body.note) || "").trim().slice(0, 300);
    if (!email || !jobId) return res.status(400).json({ message: "Enter the candidate's email and the job ID." });
    const candidate = await Candidate.findOne({ email }).select("email stage1.fullName").lean();
    if (!candidate) return res.status(404).json({ message: "No candidate is registered with that email." });
    const info = await mappingJobInfo([jobId]);
    const job = info.get(jobId);
    if (!job) return res.status(404).json({ message: "No job found with that job ID." });
    const company = await Company.findById(job.companyId).select("companyName").lean();
    if (!company) return res.status(404).json({ message: "The company for this job could not be found." });
    const existing = await Application.findOne({ candidateId: candidate._id, jobId }).select("_id status");
    if (existing) return res.status(409).json({ message: `This candidate already has an application for this job (${existing.status}). Review it in the list and approve it there.` });
    const app = await Application.create({
      candidateId: candidate._id,
      companyId: company._id,
      jobId,
      status: "shortlisted",
      coverNote: "Added to the shortlist by Talentera staff (Mapping Engine).",
      staffMatch: { decision: "approved", note, manual: true, byId: String(req.staffId || ""), byName: req.staffName || "", at: new Date() },
    });
    try { await notifyMappingDecision(app, "approve", { companyName: company.companyName || "Employer", roleTitle: job.roleTitle, note }); } catch (e) { logger.warn(`Mapping shortlist notification failed: ${e.message}`); }
    await recordAudit(req, { action: "mapping_manual_shortlist", targetType: "application", targetId: app._id, summary: `Mapping Engine: manually shortlisted ${email} for job ${jobId} at ${company.companyName || "company"}.` });
    return res.json({ success: true, message: "Candidate added to the company's shortlist.", id: String(app._id) });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// GET /api/staff/academies - Full Academy Directory with courses, batches, and candidate enrollments
router.get("/academies", requireStaffAuth, async (req, res) => {
  try {
    const { search, kycStatus, limit = 500, page = 1 } = req.query;
    const query = {};

    if (kycStatus && kycStatus.trim()) {
      query.kycStatus = kycStatus.trim();
    }

    if (search && search.trim()) {
      const q = search.trim();
      const regex = new RegExp(q, "i");
      query.$or = [
        { name: regex },
        { email: regex },
        { contactName: regex },
        { primaryAdmin: regex },
        { phone: regex },
        { specialty: regex },
        { headquarters: regex },
        { branches: regex },
      ];
    }

    const maxLimit = Math.min(1000, Math.max(1, Number(limit) || 100));
    const skip = (Math.max(1, Number(page)) - 1) * maxLimit;

    const [rawAcademies, total, batches, candidates, allAcademies] = await Promise.all([
      Academy.find(query).sort({ updatedAt: -1, createdAt: -1 }).skip(skip).limit(maxLimit).lean(),
      Academy.countDocuments(query),
      AcademyBatch.find().sort({ createdAt: -1 }).lean(),
      Candidate.find({ "stage2.academyName": { $exists: true } })
        .select("_id email stage1 stage2 completedStages createdAt")
        .lean(),
      Academy.find({}).select("kycStatus").lean(),
    ]);

    const batchesByAcademy = new Map();
    for (const b of batches) {
      const aid = String(b.academyId);
      if (!batchesByAcademy.has(aid)) batchesByAcademy.set(aid, []);
      batchesByAcademy.get(aid).push(b);
    }

    const studentsByAcademy = new Map();
    for (const cand of candidates) {
      const s2 = cand.stage2 || {};
      const aid = s2.academyId ? String(s2.academyId) : null;
      const aname = s2.academyName ? String(s2.academyName).trim().toLowerCase() : null;

      if (aid) {
        if (!studentsByAcademy.has(aid)) studentsByAcademy.set(aid, []);
        studentsByAcademy.get(aid).push(cand);
      }
      if (aname) {
        if (!studentsByAcademy.has(aname)) studentsByAcademy.set(aname, []);
        studentsByAcademy.get(aname).push(cand);
      }
    }

    const academies = rawAcademies.map((ac) => {
      const aid = String(ac._id);
      const acBatches = batchesByAcademy.get(aid) || [];
      const acCandidates = studentsByAcademy.get(aid) || studentsByAcademy.get(ac.name.trim().toLowerCase()) || [];

      const kd = ac.kycData || {};
      return {
        _id: ac._id,
        id: ac._id,
        name: ac.name,
        email: ac.email,
        contactName: ac.contactName || "",
        primaryAdmin: kd.signatoryName || ac.primaryAdmin || ac.contactName || "",
        phone: ac.phone || kd.signatoryMobile || "",
        specialty: kd.primarySpecialty || ac.specialty || "",
        headquarters: kd.city || ac.headquarters || "",
        branches: realBranches(ac),
        yearEstablished: kd.yearEstablished || "",
        tier: ac.tier || "Verified Partner",
        totalAlumni: (ac.totalAlumni && ac.totalAlumni !== "35,000+" ? ac.totalAlumni : "") || kd.certifiedTrainedCount || "",
        partnerSince: ac.createdAt ? new Date(ac.createdAt).toLocaleDateString("en-IN", { month: "short", year: "numeric" }) : "",
        studentsUploaded: ac.studentsUploaded || acCandidates.length,
        verifiedPct: (ac.placements || []).length ? (ac.verifiedPct || null) : null,
        isVerified: Boolean(ac.isVerified || ac.kycStatus === "verified"),
        kycStatus: ac.kycStatus || "pending",
        kycSubmittedAt: ac.kycSubmittedAt || null,
        kycVerifiedAt: ac.kycVerifiedAt || null,
        kycNotes: ac.kycNotes || "",
        kycRejectionReason: ac.kycRejectionReason || "",
        kycData: ac.kycData || {},
        courses: stripSeedCourses(ac.courses),
        coursesCount: stripSeedCourses(ac.courses).length,
        questions: stripSeedQuestions(ac.questions),
        questionsCount: stripSeedQuestions(ac.questions).length,
        placements: ac.placements || [],
        placementsCount: (ac.placements || []).length,
        batches: acBatches,
        batchesCount: acBatches.length,
        enrolledCandidatesCount: acCandidates.length,
        candidates: acCandidates,
        createdAt: ac.createdAt,
        updatedAt: ac.updatedAt,
      };
    });

    const verifiedKycCount = allAcademies.filter((a) => a.kycStatus === "verified").length;
    const pendingKycCount = allAcademies.filter((a) => a.kycStatus === "under_review" || a.kycStatus === "pending").length;
    const rejectedKycCount = allAcademies.filter((a) => a.kycStatus === "rejected").length;

    res.json({
      academies,
      total,
      page: Number(page),
      totalPages: Math.ceil(total / maxLimit),
      totalBatches: batches.length,
      verifiedKycCount,
      pendingKycCount,
      rejectedKycCount,
    });
  } catch (err) {
    logger.error(`List academies error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch academy directory." });
  }
});

// GET /api/staff/academies/:id - Get single academy full detail with all batches and registered candidates
router.get("/academies/:id", requireStaffAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.params.id).lean();
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    const [batches, students] = await Promise.all([
      AcademyBatch.find({ academyId: academy._id }).sort({ createdAt: -1 }).lean(),
      Candidate.find({
        $or: [
          { "stage2.academyId": String(academy._id) },
          { "stage2.academyName": academy.name },
        ],
      })
        .select("-passwordHash")
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    res.json({
      academy: { ...academy, courses: stripSeedCourses(academy.courses), questions: stripSeedQuestions(academy.questions), branches: realBranches(academy) },
      batches,
      students,
    });
  } catch (err) {
    logger.error(`Get academy detail error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch academy details." });
  }
});

// POST /api/staff/verify-academy - Approve or reject Academy KYC (Protected)
router.post("/verify-academy", requireStaffAuth, async (req, res) => {
  try {
    const { academyId, action, notes, rejectionReason, tier } = req.body;
    const academy = await Academy.findById(academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    if (action === "verify") {
      academy.kycStatus = "verified";
      academy.isVerified = true;
      academy.kycVerifiedAt = new Date();
      academy.kycNotes = notes || "Institutional KYC audited and approved by Staff Auditor.";
      academy.kycRejectionReason = "";
      if (tier) academy.tier = tier;
    } else if (action === "reject") {
      academy.kycStatus = "rejected";
      academy.isVerified = false;
      academy.kycRejectionReason = rejectionReason || "Institutional KYC documents require revision. Please update details.";
      academy.kycNotes = notes || "";
    } else {
      return res.status(400).json({ message: "Invalid action. Must be 'verify' or 'reject'." });
    }

    await academy.save();

    await recordAudit(req, {
      action: action === "verify" ? "verify_academy_kyc" : "reject_academy_kyc",
      targetType: "academy",
      targetId: academy._id,
      summary: `${action === "verify" ? "Approved" : "Rejected"} KYC for academy "${academy.name}" (${academy.email}). Status: ${academy.kycStatus}`,
      meta: { action, notes, rejectionReason, tier },
    });

    try {
      await AcademyActivityEvent.create({
        academyId: academy._id,
        actionType: action === "verify" ? "kyc_approved" : "kyc_rejected",
        description:
          action === "verify"
            ? `Institutional KYC approved by Staff Auditor (${req.staffName || "Staff"}). Full candidate deployment unlocked.`
            : `Institutional KYC rejected / revision requested by Staff Auditor (${req.staffName || "Staff"}). Reason: ${rejectionReason || "Revision required"}`,
        metadata: {
          staffName: req.staffName || "Staff Auditor",
          verifiedAt: new Date(),
          notes: notes || "",
          rejectionReason: rejectionReason || "",
        },
      });
    } catch (actErr) {
      logger.warn(`Failed to create AcademyActivityEvent on KYC verify: ${actErr.message}`);
    }

    res.json({
      success: true,
      message: `Academy KYC ${action === "verify" ? "approved" : "rejected"} successfully.`,
      academy,
    });
  } catch (err) {
    logger.error(`Verify academy KYC error: ${err.message}`);
    res.status(500).json({ message: "Failed to verify academy KYC." });
  }
});

// GET /api/staff/employees - List all staff/employees (Protected)
router.get("/employees", requireStaffAuth, async (req, res) => {
  try {
    const { q, status } = req.query;
    const filter = {};

    if (status === "active") {
      filter.active = true;
    } else if (status === "inactive") {
      filter.active = false;
    }

    if (q && q.trim()) {
      const regex = new RegExp(q.trim(), "i");
      filter.$or = [
        { name: regex },
        { username: regex },
        { email: regex },
        { role: regex },
        { badge: regex },
      ];
    }

    const employees = await Staff.find(filter)
      .select("-passwordHash")
      .sort({ createdAt: -1 })
      .lean();

    const totalEmployees = await Staff.countDocuments();
    const activeCount = await Staff.countDocuments({ active: true });

    res.json({
      employees,
      stats: {
        total: totalEmployees,
        active: activeCount,
        inactive: totalEmployees - activeCount,
      },
    });
  } catch (err) {
    logger.error(`List employees error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch employees list." });
  }
});

// POST /api/staff/employees - Create new employee credentials (Protected)
router.post("/employees", requireStaffAuth, async (req, res) => {
  try {
    const { username, password, email, name, role, badge } = req.body;

    if (!username || !username.trim()) {
      return res.status(400).json({ message: "Employee username is required." });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters." });
    }
    if (!email || !email.trim()) {
      return res.status(400).json({ message: "Email is required." });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      return res.status(400).json({ message: "Please provide a valid email address." });
    }

    const cleanUsername = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();

    const usernameRegex = /^[a-z0-9._-]+$/;
    if (!usernameRegex.test(cleanUsername)) {
      return res.status(400).json({
        message: "Username can only contain lowercase letters, numbers, dots, hyphens, and underscores.",
      });
    }

    // Check if employee with same username or email already exists
    const existing = await Staff.findOne({
      $or: [{ username: cleanUsername }, { email: cleanEmail }],
    });

    if (existing) {
      if (existing.username === cleanUsername) {
        return res.status(409).json({ message: `Username "${cleanUsername}" is already taken.` });
      }
      return res.status(409).json({ message: `Email "${cleanEmail}" is already registered to an employee.` });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const newStaff = await Staff.create({
      username: cleanUsername,
      email: cleanEmail,
      passwordHash,
      name: name && name.trim() ? name.trim() : "Staff Auditor",
      role: role && role.trim() ? role.trim() : "Senior Operations Auditor",
      badge: badge && badge.trim() ? badge.trim() : "Gold Certified Lead",
      active: true,
    });

    await recordAudit(req, {
      action: "create_employee_account",
      targetType: "staff",
      targetId: newStaff._id,
      summary: `Created employee account "${newStaff.username}" (${newStaff.name}, ${newStaff.role}).`,
      meta: {
        username: newStaff.username,
        email: newStaff.email,
        role: newStaff.role,
        badge: newStaff.badge,
      },
    });

    const staffObj = newStaff.toObject();
    delete staffObj.passwordHash;

    res.status(201).json({
      message: `Employee account for "${newStaff.name}" created successfully.`,
      employee: staffObj,
    });
  } catch (err) {
    logger.error(`Create employee error: ${err.message}`);
    res.status(500).json({ message: "Failed to create employee account." });
  }
});

// PUT /api/staff/employees/:id/status - Toggle employee active/inactive status (Protected)
router.put("/employees/:id/status", requireStaffAuth, async (req, res) => {
  try {
    const { active } = req.body;
    const targetId = req.params.id;

    if (String(req.staffId) === String(targetId) && active === false) {
      return res.status(400).json({ message: "You cannot deactivate your own active employee account." });
    }

    const staff = await Staff.findById(targetId);
    if (!staff) {
      return res.status(404).json({ message: "Employee not found." });
    }

    staff.active = Boolean(active);
    await staff.save();

    await recordAudit(req, {
      action: active ? "activate_employee_account" : "deactivate_employee_account",
      targetType: "staff",
      targetId: staff._id,
      summary: `Employee account "${staff.username}" (${staff.name}) was ${active ? "activated" : "deactivated"}.`,
    });

    const staffObj = staff.toObject();
    delete staffObj.passwordHash;

    res.json({
      message: `Employee account successfully ${active ? "activated" : "deactivated"}.`,
      employee: staffObj,
    });
  } catch (err) {
    logger.error(`Update employee status error: ${err.message}`);
    res.status(500).json({ message: "Failed to update employee status." });
  }
});

// PUT /api/staff/employees/:id/reset-password - Reset an employee's password (Protected)
router.put("/employees/:id/reset-password", requireStaffAuth, async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: "New password must be at least 6 characters." });
    }

    const staff = await Staff.findById(req.params.id);
    if (!staff) {
      return res.status(404).json({ message: "Employee not found." });
    }

    staff.passwordHash = await bcrypt.hash(newPassword, 10);
    await staff.save();

    await recordAudit(req, {
      action: "reset_employee_password",
      targetType: "staff",
      targetId: staff._id,
      summary: `Password was reset for employee account "${staff.username}" (${staff.name}).`,
    });

    res.json({
      message: `Password for "${staff.name}" (${staff.username}) reset successfully.`,
    });
  } catch (err) {
    logger.error(`Reset employee password error: ${err.message}`);
    res.status(500).json({ message: "Failed to reset employee password." });
  }
});

// =========================================================================
// CANDIDATE ASSESSMENT RETAKE REQUESTS (Employee Dashboard Review & Actions)
// =========================================================================

// GET /api/staff/retake-requests - List all candidate assessment retake requests
router.get("/retake-requests", requireStaffAuth, async (req, res) => {
  try {
    const { status } = req.query;
    const filter = {};
    if (status && status !== "all") {
      filter.status = status.toUpperCase();
    }

    const [requests, pendingCount, approvedCount, rejectedCount] = await Promise.all([
      RetakeRequest.find(filter).sort({ createdAt: -1 }).lean(),
      RetakeRequest.countDocuments({ status: "PENDING" }),
      RetakeRequest.countDocuments({ status: "APPROVED" }),
      RetakeRequest.countDocuments({ status: "REJECTED" }),
    ]);

    res.json({
      requests,
      counts: {
        total: requests.length,
        pending: pendingCount,
        approved: approvedCount,
        rejected: rejectedCount,
      },
    });
  } catch (err) {
    logger.error(`Fetch retake requests error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch assessment retake requests." });
  }
});

// PUT /api/staff/retake-requests/:id/approve - Employee accepts retake request, resets stage 4 test, and sends approval email
router.put("/retake-requests/:id/approve", requireStaffAuth, async (req, res) => {
  try {
    const { notes } = req.body || {};
    const retakeReq = await RetakeRequest.findById(req.params.id);
    if (!retakeReq) {
      return res.status(404).json({ message: "Retake request not found." });
    }

    const candidate = await Candidate.findById(retakeReq.candidateId);
    if (!candidate) {
      return res.status(404).json({ message: "Candidate profile not found." });
    }

    // 1. Update RetakeRequest status
    retakeReq.status = "APPROVED";
    retakeReq.reviewedBy = req.staffName || req.staffEmail || "Staff Auditor";
    retakeReq.reviewedAt = new Date();
    retakeReq.reviewNotes = notes || "Approved for assessment retake.";
    await retakeReq.save();

    let assessmentTitle = "Talentera AAPC / RCM Assessment (Stage 4)";
    let retakeRedirectPath = "/wizard/stage/4";

    // 2. Unlock & reset Assessment on Candidate document
    if (Number(retakeReq.stage) === 5) {
      assessmentTitle = "Talentera AI Mock Interview (Stage 5)";
      retakeRedirectPath = "/wizard/stage/5?mode=start_mock";

      if (candidate.stage5) {
        candidate.stage5.mockInterviewCompleted = false;
        candidate.stage5.status = null;
        candidate.stage5.endedEarly = false;
        candidate.stage5.endedReason = null;
        candidate.stage5.mockScore = null;
        candidate.stage5.terminatedDueToTabSwitch = false;
        candidate.stage5.proctorLogs = null;
        candidate.stage5.proctoredInterviewVideoUrl = null;
      }
      if (candidate.stage8) {
        candidate.stage8.aiInterview = null;
      }
      candidate.completedStages = (candidate.completedStages || []).filter((s) => s !== 5);
      candidate.markModified("stage5");
      candidate.markModified("stage8");
      candidate.markModified("completedStages");
      await candidate.save();
    } else {
      if (candidate.stage4) {
        candidate.stage4.isRetakeApproved = true;
        candidate.stage4.unlockedForRetake = true;
        candidate.stage4.isAutoSubmitted = false;
        candidate.stage4.autoSubmitReason = null;
        candidate.stage4.submissionReason = null;
      }
      candidate.completedStages = (candidate.completedStages || []).filter((s) => s !== 4);
      candidate.markModified("stage4");
      candidate.markModified("completedStages");
      await candidate.save();
    }

    // 3. Generate direct login & retake redirect URL
    const retakeUrl = `${require("../utils/appUrl").appUrl()}${retakeRedirectPath}`;

    // 4. Send Approval Email to candidate's logged-in email
    try {
      await sendRetakeApprovedEmail({
        toEmail: candidate.email,
        candidateName: candidate.stage1?.fullName || "Candidate",
        retakeUrl,
        employeeNotes: notes || "",
        assessmentType: assessmentTitle,
      });
      logger.info(`Retake approval email sent to candidate: ${candidate.email} for ${assessmentTitle}`);
    } catch (emailErr) {
      logger.warn(`Failed to send retake approval email: ${emailErr.message}`);
    }

    // 4b. In-App Notification (shows up in the candidate's own notification bell)
    try {
      await Notification.create({
        recipientType: "candidate",
        recipientId: String(candidate._id),
        title: "Retake Approved",
        message: `Your request to retake the ${assessmentTitle} has been approved${notes ? `: ${notes}` : "."} Log back in to your dashboard to attempt it again.`,
        type: "retake_approved",
        meta: {
          source: "admin",
          action: "approve_assessment_retake",
          actionType: Number(retakeReq.stage) === 5 ? "stage_5" : "stage_4",
          actionLabel: "Retake Now",
        },
      });
    } catch (notifErr) {
      logger.warn(`Candidate notification create failed: ${notifErr.message}`);
    }

    // 5. Audit Log
    await recordAudit(req, {
      action: "approve_assessment_retake",
      targetType: "candidate",
      targetId: candidate._id,
      summary: `Approved assessment retake request for candidate ${candidate.email} (${candidate.stage1?.fullName || "Candidate"}). ${assessmentTitle} unlocked & email dispatched.`,
      meta: { retakeRequestId: retakeReq._id, stage: retakeReq.stage, notes },
    });

    res.json({
      success: true,
      message: `Retake request approved! ${assessmentTitle} unlocked and notification email dispatched to ${candidate.email}.`,
      request: retakeReq,
    });
  } catch (err) {
    logger.error(`Approve retake request error: ${err.message}`);
    res.status(500).json({ message: "Failed to approve assessment retake request." });
  }
});

// PUT /api/staff/retake-requests/:id/reject - Employee rejects retake request with reason
router.put("/retake-requests/:id/reject", requireStaffAuth, async (req, res) => {
  try {
    const { notes } = req.body || {};
    const retakeReq = await RetakeRequest.findById(req.params.id);
    if (!retakeReq) {
      return res.status(404).json({ message: "Retake request not found." });
    }

    retakeReq.status = "REJECTED";
    retakeReq.reviewedBy = req.staffName || req.staffEmail || "Staff Auditor";
    retakeReq.reviewedAt = new Date();
    retakeReq.reviewNotes = notes || "Retake request declined.";
    await retakeReq.save();

    // Send rejection notice email
    try {
      await sendRetakeRejectedEmail({
        toEmail: retakeReq.candidateEmail,
        candidateName: retakeReq.candidateName,
        employeeNotes: notes || "",
      });
    } catch (emailErr) {
      logger.warn(`Failed to send retake rejection email: ${emailErr.message}`);
    }

    try {
      await Notification.create({
        recipientType: "candidate",
        recipientId: String(retakeReq.candidateId),
        title: "Retake Request Declined",
        message: `Your assessment retake request was declined.${notes ? ` Reason: ${notes}` : ""}`,
        type: "retake_rejected",
        meta: { source: "admin", action: "reject_assessment_retake", actionType: "stage_4", actionLabel: "View Assessment" },
      });
    } catch (notifErr) {
      logger.warn(`Candidate notification create failed: ${notifErr.message}`);
    }

    await recordAudit(req, {
      action: "reject_assessment_retake",
      targetType: "candidate",
      targetId: retakeReq.candidateId,
      summary: `Rejected assessment retake request for candidate ${retakeReq.candidateEmail}. Reason/Notes: ${notes || "None"}`,
      meta: { retakeRequestId: retakeReq._id, notes },
    });

    res.json({
      success: true,
      message: `Retake request declined and update email sent to ${retakeReq.candidateEmail}.`,
      request: retakeReq,
    });
  } catch (err) {
    logger.error(`Reject retake request error: ${err.message}`);
    res.status(500).json({ message: "Failed to reject assessment retake request." });
  }
});

// ---------------------------------------------------------------------------
// 🎓 College Placement Ecosystem Management for Staff Admins
// ---------------------------------------------------------------------------

// GET /api/staff/colleges - List registered colleges
router.get("/colleges", requireStaffAuth, async (req, res) => {
  try {
    const { status, search } = req.query;
    const query = {};
    if (status && status !== "ALL") query.verificationStatus = status;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: "i" } },
        { city: { $regex: search, $options: "i" } },
        { placementOfficerEmail: { $regex: search, $options: "i" } },
      ];
    }

    let colleges = await College.find(query).sort({ createdAt: -1 }).lean();

    // Older registrations were auto-filled with a sample department list (4 depts / 470 students)
    // that the college never entered. Strip that exact sample so only real data is ever shown.
    const SAMPLE_DEPTS = { "life sciences & biotechnology": 120, "allied health sciences": 90, "commerce & management": 150, "computer science & it": 110 };
    const isSampleDepts = (deps) => Array.isArray(deps) && deps.length === 4 && deps.every((d) => SAMPLE_DEPTS[String(d.name || "").trim().toLowerCase()] === Number(d.studentCount));
    const seeded = colleges.filter((c) => isSampleDepts(c.departments));
    if (seeded.length) {
      await College.updateMany({ _id: { $in: seeded.map((c) => c._id) } }, { $set: { departments: [] } });
      colleges = colleges.map((c) => (isSampleDepts(c.departments) ? { ...c, departments: [] } : c));
    }
    return res.json({ success: true, colleges });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// GET /api/staff/colleges/:id/overview - everything staff need to review one college:
// profile, KYC state, upload batches, departments / courses and placements.
router.get("/colleges/:id/overview", requireStaffAuth, async (req, res) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(String(req.params.id))) return res.status(400).json({ message: "Invalid college id." });
    const college = await College.findById(req.params.id).lean();
    if (!college) return res.status(404).json({ message: "College not found." });
    const [students, uploads] = await Promise.all([
      Candidate.find({ collegeId: college._id })
        .select("email stage1.fullName studentEnrollment placementLifecycle")
        .lean(),
      CollegeBulkUpload.find({ collegeId: college._id }).sort({ createdAt: -1 }).limit(100).lean(),
    ]);
    return res.json({ success: true, college, ...buildCollegeOverview(college, students, uploads) });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// PUT /api/staff/colleges/:id/verify - Approve or reject college KYC
router.put("/colleges/:id/verify", requireStaffAuth, async (req, res) => {
  try {
    const { status, tier, rejectionReason } = req.body;
    const college = await College.findById(req.params.id);
    if (!college) return res.status(404).json({ message: "College not found." });

    college.verificationStatus = status || "VERIFIED";
    if (tier) college.tier = tier;
    if (rejectionReason) college.rejectionReason = rejectionReason;
    if (status === "VERIFIED") {
      college.verifiedAt = new Date();
      college.verifiedBy = req.staffId;
    }

    await college.save();

    await recordAudit(req, {
      action: "verify_college",
      targetType: "college",
      targetId: college._id,
      summary: `Updated college ${college.name} status to ${college.verificationStatus}. Tier: ${college.tier}`,
    });

    return res.json({ success: true, message: `College status updated to ${college.verificationStatus}.`, college });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// GET /api/staff/colleges/analytics - Campus RCM hiring platform metrics
router.get("/colleges/analytics", requireStaffAuth, async (req, res) => {
  try {
    const [totalColleges, verifiedColleges, totalStudents, placedStudents] = await Promise.all([
      College.countDocuments(),
      College.countDocuments({ verificationStatus: "VERIFIED" }),
      Candidate.countDocuments({ isCollegeStudent: true }),
      Candidate.countDocuments({ isCollegeStudent: true, "placementLifecycle.currentStatus": "PLACED" }),
    ]);

    return res.json({
      success: true,
      analytics: {
        totalColleges,
        verifiedColleges,
        totalStudents,
        placedStudents,
        overallPlacementRate: totalStudents > 0 ? Math.round((placedStudents / totalStudents) * 100) : 0,
      },
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Forgot password (email OTP) for Talentera staff / employee logins.
mountResetRoutes(router, {
  accountType: "staff",
  label: "employee",
  limiter: otpLimiter,
  findAccount: async (ident) => {
    const staff = await Staff.findOne({ $or: [{ username: ident }, { email: ident }] });
    if (!staff || !staff.active || !staff.email) return null;
    return { email: staff.email, name: staff.name, setPassword: async (h) => { staff.passwordHash = h; await staff.save(); } };
  },
});

// ───────────────────────── CEUs & AAPC local chapter webinars ─────────────────────────
const ChapterEvent = require("../models/ChapterEvent");
const ChapterEventRegistration = require("../models/ChapterEventRegistration");

const eventBody = (b) => {
  const str = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
  const date = (v) => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
  return {
    title: str(b.title, 200), chapterName: str(b.chapterName, 120), chapterCity: str(b.chapterCity, 80), chapterState: str(b.chapterState, 80),
    topic: str(b.topic, 120), description: str(b.description, 3000), speaker: str(b.speaker, 160),
    startsAt: date(b.startsAt), endsAt: date(b.endsAt), mode: b.mode === "in-person" ? "in-person" : "virtual",
    joinLink: str(b.joinLink, 500), venue: str(b.venue, 300),
    ceus: Math.max(0, Math.min(50, Number(b.ceus) || 0)), ceuNote: str(b.ceuNote, 300),
    minAttendancePct: b.minAttendancePct === "" || b.minAttendancePct == null ? 75 : Math.max(0, Math.min(100, Number(b.minAttendancePct) || 0)),
    fee: Math.max(0, Number(b.fee) || 0), capacity: Math.max(0, Math.floor(Number(b.capacity) || 0)),
    registrationDeadline: date(b.registrationDeadline),
  };
};
const eventError = (e) => {
  if (!e.title || !e.chapterName) return "Event title and chapter name are required.";
  if (!e.startsAt) return "Set the event date and time.";
  if (e.endsAt && e.endsAt <= e.startsAt) return "The end time must be after the start time.";
  if (e.mode === "virtual" && e.joinLink && !/^https?:\/\/\S+$/i.test(e.joinLink)) return "The join link must start with https://";
  return null;
};

const { summary: attendanceSummary, matchParticipants, parseReportCsv } = require("../utils/chapterAttendance");
const zoom = require("../utils/zoom");

// Create / update the Zoom meeting for a virtual event when Talentera manages it (zoomMode: "create") or link an existing one ("link").
async function applyZoom(ev, body) {
  if (ev.mode !== "virtual") return null;
  const mode = body.zoomMode;
  if (mode === "create" && !ev.zoomMeetingId) {
    if (!zoom.isConfigured()) throw Object.assign(new Error("Zoom is not connected yet. Add ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET to the server settings, or paste a join link instead."), { status: 400 });
    const m = await zoom.createMeeting({ topic: ev.title, startsAt: ev.startsAt, endsAt: ev.endsAt, agenda: ev.description });
    ev.zoomMeetingId = m.meetingId; ev.zoomManaged = true; ev.joinLink = m.joinUrl;
  } else if (mode === "link") {
    const id = String(body.zoomMeetingId || "").replace(/\D/g, "");
    if (!id) throw Object.assign(new Error("Enter the Zoom meeting ID (numbers only) to link."), { status: 400 });
    ev.zoomMeetingId = id; ev.zoomManaged = false;
  } else if (ev.zoomMeetingId && ev.zoomManaged && zoom.isConfigured()) {
    await zoom.updateMeeting(ev.zoomMeetingId, { topic: ev.title, startsAt: ev.startsAt, endsAt: ev.endsAt }).catch(() => {});
  }
  return null;
}

// GET /api/staff/chapter-events - all events with registration / attendance counts
router.get("/chapter-events", requireStaffAuth, async (req, res) => {
  try {
    const events = await ChapterEvent.find({}).sort({ startsAt: -1 }).limit(300).lean();
    const counts = await ChapterEventRegistration.aggregate([
      { $match: { status: "registered" } },
      { $group: { _id: "$eventId", registered: { $sum: 1 }, attended: { $sum: { $cond: ["$attended", 1, 0] } } } },
    ]);
    const byId = Object.fromEntries(counts.map((c) => [String(c._id), c]));
    res.json({ events: events.map((e) => ({ ...e, registered: (byId[String(e._id)] || {}).registered || 0, attended: (byId[String(e._id)] || {}).attended || 0 })) });
  } catch (err) {
    logger.error(`Staff chapter events error: ${err.message}`);
    res.status(500).json({ message: "Failed to load events." });
  }
});

// POST /api/staff/chapter-events { ...event, publish? }
router.post("/chapter-events", requireStaffAuth, async (req, res) => {
  try {
    const e = eventBody(req.body || {});
    const bad = eventError(e);
    if (bad) return res.status(400).json({ message: bad });
    const ev = new ChapterEvent({ ...e, status: req.body.publish ? "published" : "draft", createdBy: req.staffName || "Talentera team", updatedBy: req.staffName || "Talentera team" });
    await applyZoom(ev, req.body);
    await ev.save();
    res.json({ message: ev.status === "published" ? "Event published to candidates." : "Draft saved.", event: ev });
  } catch (err) {
    logger.error(`Create chapter event error: ${err.message}`);
    res.status(err.status || 500).json({ message: err.status ? err.message : "Could not save the event." });
  }
});

// PUT /api/staff/chapter-events/:id { ...event, status? }
router.put("/chapter-events/:id", requireStaffAuth, async (req, res) => {
  try {
    const ev = await ChapterEvent.findById(req.params.id);
    if (!ev) return res.status(404).json({ message: "Event not found." });
    const e = eventBody(req.body || {});
    const bad = eventError(e);
    if (bad) return res.status(400).json({ message: bad });
    const timeChanged = ev.status === "published" && (String(ev.startsAt) !== String(e.startsAt) || ev.joinLink !== e.joinLink || ev.venue !== e.venue);
    Object.assign(ev, e, { updatedBy: req.staffName || "Talentera team" });
    await applyZoom(ev, req.body);
    if (["draft", "published", "cancelled"].includes(req.body.status)) ev.status = req.body.status;
    await ev.save();
    if (ev.status === "cancelled" && ev.zoomManaged && ev.zoomMeetingId && zoom.isConfigured()) zoom.deleteMeeting(ev.zoomMeetingId).catch(() => {});
    // Tell registered members when the schedule or link changes, or the event is cancelled
    if (ev.status === "cancelled" || timeChanged) {
      const regs = await ChapterEventRegistration.find({ eventId: ev._id, status: "registered" }).lean();
      const when = ev.startsAt.toLocaleString("en-IN", { dateStyle: "full", timeStyle: "short", timeZone: "Asia/Kolkata" });
      await Notification.insertMany(regs.map((r) => ({
        recipientType: "candidate", recipientId: String(r.candidateId), type: "reminder",
        title: ev.status === "cancelled" ? `Cancelled: ${ev.title}` : `Updated: ${ev.title}`,
        message: ev.status === "cancelled" ? `The event "${ev.title}" by ${ev.chapterName} has been cancelled.` : `"${ev.title}" is now on ${when}. Open CEUs & Webinars for the latest details and join link.`,
        meta: { source: "admin", senderName: "Talentera CEUs & Webinars", actionLabel: "View webinars" },
      }))).catch(() => {});
    }
    res.json({ message: "Event saved.", event: ev });
  } catch (err) {
    logger.error(`Update chapter event error: ${err.message}`);
    res.status(err.status || 500).json({ message: err.status ? err.message : "Could not save the event." });
  }
});

// DELETE /api/staff/chapter-events/:id - remove an event. Blocked once attendance/CEUs were recorded (cancel it instead).
router.delete("/chapter-events/:id", requireStaffAuth, async (req, res) => {
  try {
    const ev = await ChapterEvent.findById(req.params.id);
    if (!ev) return res.status(404).json({ message: "Event not found." });
    if (await ChapterEventRegistration.exists({ eventId: ev._id, attended: true })) {
      return res.status(400).json({ message: "Attendance and CEUs are already recorded for this event, so it can't be deleted. Cancel it instead to keep the CEU records." });
    }
    const regs = await ChapterEventRegistration.find({ eventId: ev._id, status: "registered" }).lean();
    if (ev.status === "published" && regs.length && ev.startsAt > new Date()) {
      await Notification.insertMany(regs.map((r) => ({
        recipientType: "candidate", recipientId: String(r.candidateId), type: "reminder",
        title: `Cancelled: ${ev.title}`, message: `The event "${ev.title}" by ${ev.chapterName} has been cancelled.`,
        meta: { source: "admin", senderName: "Talentera CEUs & Webinars", actionLabel: "View webinars" },
      }))).catch(() => {});
    }
    if (ev.zoomManaged && ev.zoomMeetingId && zoom.isConfigured()) zoom.deleteMeeting(ev.zoomMeetingId).catch(() => {});
    await ChapterEventRegistration.deleteMany({ eventId: ev._id });
    await ev.deleteOne();
    res.json({ message: "Event deleted." });
  } catch (err) {
    logger.error(`Delete chapter event error: ${err.message}`);
    res.status(500).json({ message: "Could not delete the event." });
  }
});

// GET /api/staff/chapter-events/:id/registrations
router.get("/chapter-events/:id/registrations", requireStaffAuth, async (req, res) => {
  try {
    const evDoc = await ChapterEvent.findById(req.params.id).lean();
    const regs = await ChapterEventRegistration.find({ eventId: req.params.id, status: "registered" }).populate("candidateId", "email stage1").sort({ registeredAt: 1 }).lean();
    res.json({ zoomLinked: !!(evDoc && evDoc.zoomMeetingId), registrations: regs.map((r) => ({ ...(evDoc ? attendanceSummary(evDoc, r.zoomSeconds) : {}), id: r._id, name: (r.candidateId && r.candidateId.stage1 && r.candidateId.stage1.fullName) || "Candidate", email: (r.candidateId && r.candidateId.email) || "", registeredAt: r.registeredAt, joinedAt: r.joinedAt, zoomSyncedAt: r.zoomSyncedAt, attended: r.attended, ceusAwarded: r.ceusAwarded })) });
  } catch (err) {
    res.status(500).json({ message: "Failed to load registrations." });
  }
});

// Saves matched seconds onto registrations; returns a summary for the staff screen.
async function saveZoomSeconds(ev, rows) {
  const regs = await ChapterEventRegistration.find({ eventId: ev._id, status: "registered" }).populate("candidateId", "email");
  const { seconds, unmatched } = matchParticipants(rows, regs.map((r) => ({ id: r._id, email: r.candidateId && r.candidateId.email, registrantId: r.zoomRegistrantId })));
  let matched = 0;
  for (const r of regs) {
    const s = seconds.get(String(r._id));
    r.zoomSeconds = s || 0; r.zoomSyncedAt = new Date();
    if (s) { matched += 1; if (!r.joinedAt) r.joinedAt = r.zoomSyncedAt; }
    await r.save();
  }
  return { registered: regs.length, matched, notMatched: regs.length - matched, unmatchedEmails: [...new Set(unmatched.map((u) => u.email).filter(Boolean))].slice(0, 20) };
}

// POST /api/staff/chapter-events/:id/zoom-sync - pull the Zoom participant report and match it to registrations
router.post("/chapter-events/:id/zoom-sync", requireStaffAuth, async (req, res) => {
  try {
    const ev = await ChapterEvent.findById(req.params.id).lean();
    if (!ev) return res.status(404).json({ message: "Event not found." });
    if (!ev.zoomMeetingId) return res.status(400).json({ message: "This event has no Zoom meeting linked. Edit the event and create or link one, or import the Zoom report file instead." });
    if (!zoom.isConfigured()) return res.status(400).json({ message: "Zoom is not connected on the server yet (ZOOM_ACCOUNT_ID / ZOOM_CLIENT_ID / ZOOM_CLIENT_SECRET)." });
    if (new Date(ev.endsAt || ev.startsAt) > new Date(Date.now() + 60 * 60 * 1000)) return res.status(400).json({ message: "The session has not finished yet. Sync after it ends (Zoom publishes the report a few minutes later)." });
    const parts = await zoom.getParticipants(ev.zoomMeetingId);
    const rows = parts.map((p) => ({ email: p.user_email || "", registrantId: p.registrant_id || "", join: Date.parse(p.join_time), leave: Date.parse(p.leave_time), seconds: p.duration })).filter((p) => !Number.isNaN(p.join) && !Number.isNaN(p.leave));
    const out = await saveZoomSeconds(ev, rows);
    res.json({ message: `Zoom report synced: ${out.matched} of ${out.registered} registered members found in the meeting.`, ...out });
  } catch (err) {
    logger.error(`Zoom sync error: ${err.message}`);
    res.status(err.status && err.status < 500 ? 400 : 500).json({ message: err.message || "Could not sync from Zoom." });
  }
});

// POST /api/staff/chapter-events/:id/import-report { csv } - for meetings hosted on someone else's Zoom: paste/upload the participant report they export
router.post("/chapter-events/:id/import-report", requireStaffAuth, async (req, res) => {
  try {
    const ev = await ChapterEvent.findById(req.params.id).lean();
    if (!ev) return res.status(404).json({ message: "Event not found." });
    const rows = parseReportCsv(req.body && req.body.csv);
    if (!rows.length) return res.status(400).json({ message: "Could not read any participants. Use the participant report exported from Zoom (it needs the email, join time, leave time or duration columns)." });
    const out = await saveZoomSeconds(ev, rows);
    res.json({ message: `Report imported: ${out.matched} of ${out.registered} registered members found.`, ...out });
  } catch (err) {
    logger.error(`Import report error: ${err.message}`);
    res.status(500).json({ message: "Could not import the report." });
  }
});

// POST /api/staff/chapter-events/:id/attendance { registrationIds?: [], allQualified?: true, attended: true|false }
router.post("/chapter-events/:id/attendance", requireStaffAuth, async (req, res) => {
  try {
    const ev = await ChapterEvent.findById(req.params.id).lean();
    if (!ev) return res.status(404).json({ message: "Event not found." });
    const attended = req.body.attended !== false;
    const filter = { eventId: ev._id, status: "registered" };
    if (req.body.allQualified) filter.zoomSyncedAt = { $ne: null }; // synced from Zoom, then narrowed below to those who stayed long enough
    else if (Array.isArray(req.body.registrationIds) && req.body.registrationIds.length) filter._id = { $in: req.body.registrationIds };
    else return res.status(400).json({ message: "Choose who attended." });
    let regs = await ChapterEventRegistration.find(filter);
    if (req.body.allQualified) regs = regs.filter((r) => attendanceSummary(ev, r.zoomSeconds).qualifies);
    for (const r of regs) {
      r.attended = attended; r.attendedAt = attended ? new Date() : null; r.ceusAwarded = attended ? ev.ceus || 0 : 0;
      await r.save();
      if (attended && (ev.ceus || 0) > 0) {
        await Notification.create({
          recipientType: "candidate", recipientId: String(r.candidateId), type: "system",
          title: `${ev.ceus} CEU${ev.ceus === 1 ? "" : "s"} recorded`, message: `Your attendance at "${ev.title}" is confirmed. ${ev.ceus} CEU${ev.ceus === 1 ? " has" : "s have"} been added to your CEU record.${ev.ceuNote ? " " + ev.ceuNote : ""}`,
          meta: { key: `ceu:${ev._id}:${r.candidateId}`, source: "admin", senderName: "Talentera CEUs & Webinars", actionLabel: "View my CEUs" },
        }).catch(() => {});
      }
    }
    res.json({ message: `${regs.length} attendance record${regs.length === 1 ? "" : "s"} updated.`, updated: regs.length });
  } catch (err) {
    logger.error(`Chapter attendance error: ${err.message}`);
    res.status(500).json({ message: "Could not update attendance." });
  }
});

// ============================================================
// COMPANY QUICK ONBOARD (TALENTERA PRE-FILL + ACTIVATION LINK)
// ============================================================
const { sendTransactionalEmail, wrapEmailTemplate } = require("../utils/email");
const K = require("../utils/emailKit");
const { appUrl } = require("../utils/appUrl");

const ACTIVATION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function createActivationToken() {
  const raw = crypto.randomBytes(24).toString("hex");
  const hash = crypto.createHash("sha256").update(raw).digest("hex");
  return { raw, hash, expiresAt: new Date(Date.now() + ACTIVATION_TTL_MS) };
}

async function sendCompanyActivationEmail({ email, contactName, companyName, activationUrl, prefilledByName }) {
  const html = wrapEmailTemplate(
    `Activate ${K.esc(companyName)} on Talentera`,
    `${K.hello(contactName || "Team", "Admin")}${K.para(
      `<strong>${K.esc(prefilledByName || "The Talentera team")}</strong> has pre-filled your company profile for <strong>${K.esc(companyName)}</strong> so you can get started in under a minute.`
    )}${K.details("Account ready to activate", [
      ["Company", companyName],
      ["Work Email", email],
      ["Link valid for", "7 days (single use)"],
    ])}${K.steps(
      "What happens next",
      [
        "Click the button below to review your pre-filled company details.",
        "Set your own Admin password (Founder / MD / Chairman login).",
        "Add your branch admins, Training Manager, Technical Team, and Finance login.",
      ],
      { ordered: true }
    )}`,
    { cta: { label: "Activate Company Account", url: activationUrl }, preheader: `Set your password to activate ${companyName} on Talentera` }
  );
  const mail = await sendTransactionalEmail({
    to: email,
    toName: contactName || companyName,
    subject: `Activate your ${companyName} account on Talentera`,
    html,
  });
  return Boolean(mail && mail.sent);
}

// POST /api/staff/companies/quick-onboard - Staff pre-fills company & optionally sends activation invite link
router.post("/companies/quick-onboard", requireStaffAuth, async (req, res) => {
  try {
    const companyName = String(req.body.companyName || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const contactName = String(req.body.contactName || "").trim();
    const mobile = String(req.body.mobile || "").trim();
    const gstin = String(req.body.gstin || "").trim().toUpperCase();
    const hq = String(req.body.hq || "").trim();
    const onboardingSource = ["talentera_outbound", "inbound_ads", "in_person_pitch"].includes(req.body.onboardingSource)
      ? req.body.onboardingSource
      : "talentera_outbound";
    const sendInvite = req.body.sendInvite !== false;
    const isSampleMode = Boolean(req.body.isSampleMode);
    const branchName = String(req.body.branchName || "").trim().slice(0, 80);
    const branches = branchName
      ? [{ name: branchName, city: hq || branchName }]
      : Array.isArray(req.body.branches)
      ? req.body.branches
          .map((b) => ({
            name: String(b?.name || "").trim(),
            city: String(b?.city || "").trim(),
            state: String(b?.state || "").trim(),
            address: String(b?.address || "").trim(),
            gstin: String(b?.gstin || "").trim().toUpperCase(),
          }))
          .filter((b) => b.name)
      : [];

    if (!companyName || companyName.length < 2) {
      return res.status(400).json({ message: "Company name is required." });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: "A valid work email is required." });
    }

    const existing = await Company.findOne({ email });
    if (existing) {
      return res.status(409).json({ message: "A company with this email already exists on Talentera." });
    }

    const { raw, hash, expiresAt } = createActivationToken();
    const activationUrl = `${appUrl()}/companies/activate?token=${raw}`;
    const staffName = req.staffName || "Talentera Team";

    const company = await Company.create({
      email,
      passwordHash: null,
      companyName,
      contactName,
      mobile,
      isVerified: false,
      accountStatus: sendInvite ? "invited" : "draft",
      onboardingSource,
      prefilledBy: req.staffId || null,
      prefilledByName: staffName,
      prefilledAt: new Date(),
      activationTokenHash: hash,
      activationExpiresAt: expiresAt,
      isSampleMode,
      branchName,
      branches,
      completedStages: ["1a", "1b"].filter(() => Boolean(contactName || gstin)),
      stage1a: { legalname: companyName, ...(gstin ? { gstin } : {}) },
      stage1b: { pocname: contactName, pocemail: email, pocmobile: mobile },
      stage2: hq ? { hq } : null,
    });

    let inviteSent = false;
    if (sendInvite) {
      inviteSent = await sendCompanyActivationEmail({
        email,
        contactName,
        companyName,
        activationUrl,
        prefilledByName: staffName,
      }).catch((err) => {
        logger.warn(`[QUICK ONBOARD] Activation email failed for ${email}: ${err.message}`);
        return false;
      });
    }

    await recordAudit(req, {
      action: "company_quick_onboard",
      targetType: "company",
      targetId: company._id,
      summary: `Quick-onboarded ${companyName} (${onboardingSource}, status=${company.accountStatus}, inviteSent=${inviteSent}).`,
    });

    res.status(201).json({
      company,
      activationUrl,
      inviteSent,
      message: sendInvite
        ? inviteSent
          ? `Company pre-filled and activation email sent to ${email}.`
          : `Company pre-filled. Email could not be sent — copy and share the activation link directly.`
        : `Company saved as draft. You can send the activation link when ready.`,
    });
  } catch (err) {
    logger.error(`Company quick onboard error: ${err.message}`);
    res.status(500).json({ message: err.message || "Could not quick-onboard company." });
  }
});

// POST /api/staff/companies/:id/resend-invite - Issue fresh single-use activation link (revokes old one)
router.post("/companies/:id/resend-invite", requireStaffAuth, async (req, res) => {
  try {
    const company = await Company.findById(req.params.id);
    if (!company) return res.status(404).json({ message: "Company not found." });
    if (company.accountStatus === "active" && company.passwordHash) {
      return res.status(400).json({ message: "This company account is already active." });
    }

    const { raw, hash, expiresAt } = createActivationToken();
    const activationUrl = `${appUrl()}/companies/activate?token=${raw}`;
    company.activationTokenHash = hash;
    company.activationExpiresAt = expiresAt;
    company.accountStatus = "invited";
    await company.save();

    const inviteSent = await sendCompanyActivationEmail({
      email: company.email,
      contactName: company.contactName,
      companyName: company.companyName,
      activationUrl,
      prefilledByName: req.staffName || "Talentera Team",
    }).catch((err) => {
      logger.warn(`[RESEND INVITE] Failed for ${company.email}: ${err.message}`);
      return false;
    });

    res.json({
      activationUrl,
      inviteSent,
      message: inviteSent
        ? `New activation link emailed to ${company.email}.`
        : "Fresh activation link generated. Copy and share it directly.",
    });
  } catch (err) {
    logger.error(`Resend company invite error: ${err.message}`);
    res.status(500).json({ message: "Could not resend activation invite." });
  }
});

// PUT /api/staff/companies/:id/settings - Update source tag, branches, seat limits, sample mode
router.put("/companies/:id/settings", requireStaffAuth, async (req, res) => {
  try {
    const company = await Company.findById(req.params.id);
    if (!company) return res.status(404).json({ message: "Company not found." });

    if (["talentera_outbound", "inbound_ads", "in_person_pitch"].includes(req.body.onboardingSource)) {
      company.onboardingSource = req.body.onboardingSource;
    }
    if (typeof req.body.isSampleMode === "boolean") {
      company.isSampleMode = req.body.isSampleMode;
    }
    if (Array.isArray(req.body.branches)) {
      company.branches = req.body.branches
        .map((b) => ({
          name: String(b?.name || "").trim(),
          city: String(b?.city || "").trim(),
          state: String(b?.state || "").trim(),
          address: String(b?.address || "").trim(),
          gstin: String(b?.gstin || "").trim().toUpperCase(),
        }))
        .filter((b) => b.name);
    }
    if (req.body.seatLimits && typeof req.body.seatLimits === "object") {
      const s = req.body.seatLimits;
      const num = (v) => Math.max(0, parseInt(v, 10) || 0);
      company.seatLimits = {
        totalUsers: num(s.totalUsers),
        recruiters: num(s.recruiters),
        panelMembers: num(s.panelMembers),
        hrMembers: num(s.hrMembers),
        financeUsers: num(s.financeUsers),
        technicalUsers: num(s.technicalUsers),
      };
    }

    await company.save();
    res.json({ company, message: "Company settings updated." });
  } catch (err) {
    logger.error(`Update company settings error: ${err.message}`);
    res.status(500).json({ message: "Could not update company settings." });
  }
});

// ============================================================
// STAFF FINANCE DEPARTMENT: COMPANY INVOICES, GST & PAYMENTS
// ============================================================
const CompanyInvoice = require("../models/CompanyInvoice");
const CompanyPayment = require("../models/CompanyPayment");

// GET /api/staff/companies/:id/invoices - List invoices & payments for a company
router.get("/companies/:id/invoices", requireStaffAuth, async (req, res) => {
  try {
    const [invoices, payments] = await Promise.all([
      CompanyInvoice.find({ companyId: req.params.id }).sort({ createdAt: -1 }).lean(),
      CompanyPayment.find({ companyId: req.params.id }).sort({ paidAt: -1 }).lean(),
    ]);
    res.json({ invoices, payments });
  } catch (err) {
    logger.error(`Fetch company invoices error: ${err.message}`);
    res.status(500).json({ message: "Could not load invoices." });
  }
});

// POST /api/staff/companies/:id/invoices - Create & optionally issue a GST invoice (auto CGST/SGST vs IGST)
router.post("/companies/:id/invoices", requireStaffAuth, async (req, res) => {
  try {
    const company = await Company.findById(req.params.id).lean();
    if (!company) return res.status(404).json({ message: "Company not found." });

    const rawItems = Array.isArray(req.body.lineItems) ? req.body.lineItems : [];
    const lineItems = rawItems
      .map((it) => {
        const qty = Math.max(0, Number(it.quantity ?? 1));
        const unit = Math.max(0, Number(it.unitPrice ?? 0));
        return {
          description: String(it.description || "").trim(),
          quantity: qty,
          unitPrice: unit,
          amount: Math.round(qty * unit * 100) / 100,
        };
      })
      .filter((it) => it.description && it.amount >= 0);

    if (!lineItems.length) {
      return res.status(400).json({ message: "Add at least one invoice line item." });
    }

    const subtotal = Math.round(lineItems.reduce((s, it) => s + it.amount, 0) * 100) / 100;
    const gstRate = Number(req.body.gstRate ?? 18);
    const homeState = String(process.env.TALENTERA_HOME_STATE || "Telangana").toLowerCase();
    const billingState = String(req.body.billingState || company.stage8?.billingProfile?.state || company.stage1a?.state || "").trim();
    const isIntraState = billingState && billingState.toLowerCase() === homeState;
    const gstAmount = Math.round(((subtotal * gstRate) / 100) * 100) / 100;
    const cgst = isIntraState ? Math.round((gstAmount / 2) * 100) / 100 : 0;
    const sgst = isIntraState ? Math.round((gstAmount - cgst) * 100) / 100 : 0;
    const igst = isIntraState ? 0 : gstAmount;
    const total = Math.round((subtotal + gstAmount) * 100) / 100;

    const invCount = await CompanyInvoice.countDocuments();
    const invoiceNumber = `TLT-INV-${new Date().getFullYear()}-${String(invCount + 1).padStart(4, "0")}`;
    const issueNow = req.body.status === "issued";

    const invoice = await CompanyInvoice.create({
      companyId: company._id,
      invoiceNumber,
      periodLabel: String(req.body.periodLabel || "").trim(),
      lineItems,
      subtotal,
      gstRate,
      cgst,
      sgst,
      igst,
      total,
      status: issueNow ? "issued" : "draft",
      issuedAt: issueNow ? new Date() : null,
      dueDate: req.body.dueDate ? new Date(req.body.dueDate) : null,
      billingGstin: String(req.body.billingGstin || company.stage8?.billingProfile?.gstin || company.stage1a?.gstin || "").trim().toUpperCase(),
      billingLegalName: String(req.body.billingLegalName || company.stage8?.billingProfile?.legalName || company.stage1a?.legalname || company.companyName || "").trim(),
      billingAddress: String(req.body.billingAddress || company.stage8?.billingProfile?.address || company.stage1a?.regaddress || "").trim(),
      billingState,
      notes: String(req.body.notes || "").trim(),
      createdByName: req.staffName || "Finance Team",
    });

    await recordAudit(req, {
      action: "company_invoice_created",
      targetType: "company",
      targetId: company._id,
      summary: `Created ${invoice.status} invoice ${invoice.invoiceNumber} for ${company.companyName} (₹${invoice.total}).`,
    });

    res.status(201).json({ invoice, message: `Invoice ${invoice.invoiceNumber} created.` });
  } catch (err) {
    logger.error(`Create invoice error: ${err.message}`);
    res.status(500).json({ message: err.message || "Could not create invoice." });
  }
});

// POST /api/staff/invoices/:invoiceId/payments - Record a received payment against an invoice
router.post("/invoices/:invoiceId/payments", requireStaffAuth, async (req, res) => {
  try {
    const invoice = await CompanyInvoice.findById(req.params.invoiceId);
    if (!invoice) return res.status(404).json({ message: "Invoice not found." });

    const amount = Number(req.body.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ message: "Enter a valid payment amount." });
    }

    const payment = await CompanyPayment.create({
      companyId: invoice.companyId,
      invoiceId: invoice._id,
      amount: Math.round(amount * 100) / 100,
      method: req.body.method || "bank_transfer",
      referenceId: String(req.body.referenceId || "").trim(),
      paidAt: req.body.paidAt ? new Date(req.body.paidAt) : new Date(),
      notes: String(req.body.notes || "").trim(),
      recordedByName: req.staffName || "Finance Team",
    });

    const allPayments = await CompanyPayment.find({ invoiceId: invoice._id }).lean();
    const totalPaid = allPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    if (totalPaid >= invoice.total) {
      invoice.status = "paid";
      invoice.paidAt = new Date();
    } else if (invoice.status === "draft") {
      invoice.status = "issued";
      invoice.issuedAt = invoice.issuedAt || new Date();
    }
    await invoice.save();

    res.status(201).json({ payment, invoice, message: `Payment of ₹${payment.amount} recorded.` });
  } catch (err) {
    logger.error(`Record payment error: ${err.message}`);
    res.status(500).json({ message: "Could not record payment." });
  }
});

module.exports = router;
