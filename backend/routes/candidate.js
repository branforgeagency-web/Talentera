const express = require("express");
const mongoose = require("mongoose");
const Candidate = require("../models/Candidate");
const Company = require("../models/Company");
const Application = require("../models/Application");
const Job = require("../models/Job");
const InterviewQuestion = require("../models/InterviewQuestion");
const AssessmentQuestion = require("../models/AssessmentQuestion");
const { DEFAULT_ASSESSMENT_QUESTIONS } = require("../data/defaultAssessmentQuestions");
const Notification = require("../models/Notification");
const CompanyReview = require("../models/CompanyReview");
const { validateReview } = require("../utils/employmentLinks");
const { validateEmploymentUpdate, canDeleteEmployment, byJoiningDesc } = require("../utils/employmentEdit");
const StudentInvite = require("../models/StudentInvite");
const Academy = require("../models/Academy");
const RetakeRequest = require("../models/RetakeRequest");
const Employee = require("../models/Employee");
const { normalizeReferralInput, resolveReferralForApplication } = require("../utils/referrals");
const { requireAuth } = require("../middleware/auth");
const { upload, handleUpload } = require("../middleware/upload");
const { EDU_TYPES } = require("../utils/educationDocs");
const { calculateVerificationScore, isExperiencedCandidate } = require("../utils/verificationScore");
const passport = require("../utils/experiencedPassport");
const profileUtil = require("../utils/fresherToExperienced");
const { careerReadiness } = require("../utils/careerReadiness");
const jobFit = require("../utils/jobFit");

// Experienced candidates don't take the Stage 4 Assessment (their score comes from certifications),
// so Stage 4 is marked as not-required/complete for them. Returns true when the document changed.
function ensureStage4ExemptForExperienced(candidate) {
  // Experienced candidates use the 8-stage Career Passport, where Stage 4 is a real stage - never auto-complete it.
  return false;
  // eslint-disable-next-line no-unreachable
  if (!candidate || !isExperiencedCandidate(candidate)) return false;
  let changed = false;
  if (!Array.isArray(candidate.completedStages)) candidate.completedStages = [];
  if (!candidate.completedStages.includes(4)) {
    candidate.completedStages.push(4);
    candidate.markModified("completedStages");
    changed = true;
  }
  const s4 = candidate.stage4 || {};
  if (s4.foundationScore === undefined && s4.score === undefined && !s4.notRequired) {
    candidate.stage4 = { skipped: true, notRequired: true, reason: "Experienced candidate - scored on certifications", completedAt: new Date() };
    candidate.markModified("stage4");
    changed = true;
  }
  return changed;
}
const { parseAadhaarQr } = require("../utils/aadhaarQrDecoder");
const { processAadhaarFile } = require("../utils/ekyc");
const { evaluateAiVideoAssessment } = require("../utils/aiAssessment");
const { transcribeAnswerAudio, MAX_AUDIO_BYTES } = require("../utils/aiTranscribe");
const { lightLimiter } = require("../utils/lightLimiter");
const { getMessiTurn, computeHeuristicAnswerEvaluation, generateCareerObjective } = require("../utils/claudeInterview");
const { buildFreshAiInterviewSession, finalizeAiInterviewSession, getDomainQueryAliases } = require("../utils/aiInterviewSession");
const { applyProctorEvent } = require("../utils/proctorEvents");
const { sendTransactionalEmail, wrapEmailTemplate } = require("../utils/email");
const { emitAcademyEvent } = require("../utils/academyEvents");
const { verifyCertAuthenticity } = require("../utils/certAuthenticityVerifier");
const logger = require("../utils/logger");
const AcademyAssessment = require("../models/AcademyAssessment");
const AcademyAssessmentResult = require("../models/AcademyAssessmentResult");
const { gradeSubmission, recomputeCandidateAcademyScore } = require("../utils/academyAssessment");
const { findDuplicateAadhaarAccount, duplicateAadhaarResponse } = require("../utils/aadhaarDuplicate");
const { computeStage6Result } = require("../utils/stage6Score");
const { isExpiringInOneMonth, dispatchRenewalReminder, checkAndSendRenewalReminders } = require("../utils/membershipRenewalReminder");
const { getAssessmentRetakeStatus, formatRetakeType } = require("../utils/assessmentRetakePolicy");

const { computeExperience, syncExperienceNotifications, opportunityState } = require("../utils/experienceTracker");
const router = express.Router();
router.use(requireAuth); // every route below requires a valid JWT

const VALID_STAGES = [1, 2, 3, 4, 5, 6, 7, 8];
// Stages the candidate is allowed to skip. Matches frontend/src/data/wizardStages.js SKIPPABLE_STAGE_NUMS.
const SKIPPABLE_STAGES = [1, 2, 3, 4, 5, 6, 7];

// Self-trained = chose the self path, the "Non-Trained" level, or named a self-learning source instead of an academy.
// Keep in sync with isSelfTrainedCandidate() in frontend/src/data/wizardStages.js.
const SELF_SOURCE_RE = /self[\s-]?(learning|study|taught|trained)|youtube|udemy|coursera|\bedx\b|online course|aapc official|ahima study|blogs?,? forums|on-the-job/i;
function isSelfTrainedCandidate(candidate) {
  const s2 = (candidate && candidate.stage2) || {};
  const level = String(s2.trainingLevel || s2.level || "");
  const source = String(s2.selfLearningSource || s2.academyName || s2.instituteName || "");
  return Boolean(
    s2.trainingPath === "self" ||
    s2.trainingPath === "non_trained" ||
    s2.trainingPath === "non-trained" ||
    s2.isNonTrained ||
    s2.isSelfTrained ||
    s2.trainingType === "self" ||
    (candidate && (candidate.trainingPath === "self" || candidate.trainingPath === "non_trained" || candidate.trainingPath === "non-trained" || candidate.isSelfTrained || candidate.isNonTrained)) ||
    s2.selfLearningSource ||
    /non[\s-]?trained/i.test(level) ||
    SELF_SOURCE_RE.test(source)
  );
}



// Live Chart (Stage 06) is a coding concept - it doesn't apply to AR Calling or Eligibility &
// Verification work. Keep in sync with LIVE_CHART_EXEMPT_DOMAINS in frontend/src/data/wizardStages.js
// and backend/utils/verificationScore.js.
const LIVE_CHART_EXEMPT_DOMAINS = ["Medical Billing", "AR Calling", "Accounts Receivable", "Eligibility & Verification"];
function isLiveChartExemptDomain(candidate) {
  const domain = (candidate && candidate.stage2 && candidate.stage2.domain) || "";
  return LIVE_CHART_EXEMPT_DOMAINS.includes(domain) || /billing|biller|ar caller|ar calling|accounts? receivable|eligibility|verification/i.test(domain);
}

// Career Readiness (Assessment + Communication & Video for freshers; Employment Timeline + RCM Domain for experienced)
// gates job access and applications. Live Chart (Stage 06) and Previous Work Experience are optional.
function readinessOf(candidate) {
  return careerReadiness(candidate, {
    isExperienced: isExperiencedCandidate(candidate),
    stage6Optional: isSelfTrainedCandidate(candidate) || isLiveChartExemptDomain(candidate),
  });
}

// GET /api/candidate/profile
router.get("/profile", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });
    if (candidate.stage4?.medal && String(candidate.stage4.medal).toLowerCase().includes("practice")) {
      candidate.stage4.medal = "Assessment";
      candidate.save().catch(() => {});
    }
    if (candidate.stage5?.medal && String(candidate.stage5.medal).toLowerCase().includes("practice")) {
      candidate.stage5.medal = "Verified";
      candidate.save().catch(() => {});
    }
    if (ensureStage4ExemptForExperienced(candidate)) {
      candidate.save().catch(() => {});
    }
    const scoring = calculateVerificationScore(candidate.completedStages || [], candidate);
    const idVerified = candidate.stage1?.aadhaarVerified === true || candidate.stage1?.aadhaarStatus === "VERIFIED";
    const stagesCount = (candidate.completedStages || []).length;
    if (candidate.isSubmitted && idVerified && (scoring.score >= 70 || stagesCount >= 5) && !candidate.isVerified) {
      candidate.isVerified = true;
      if (!candidate.verificationReadiness) candidate.verificationReadiness = {};
      candidate.verificationReadiness.readinessStatus = "VERIFIED";
      candidate.verificationReadiness.verifiedAt = candidate.verificationReadiness.verifiedAt || new Date();
      candidate.save().catch(() => {});
    }
    res.json({ success: true, candidate, ...scoring });
  } catch (err) {
    logger.error(`Candidate profile fetch error: ${err.message}`);
    res.status(500).json({ message: "Server error fetching candidate profile." });
  }
});

// GET /api/candidate/me
router.get("/me", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });
    if (candidate.stage4?.medal && String(candidate.stage4.medal).toLowerCase().includes("practice")) {
      candidate.stage4.medal = "Assessment";
      candidate.save().catch(() => {});
    }
    if (candidate.stage5?.medal && String(candidate.stage5.medal).toLowerCase().includes("practice")) {
      candidate.stage5.medal = "Verified";
      candidate.save().catch(() => {});
    }
    if (ensureStage4ExemptForExperienced(candidate)) {
      candidate.save().catch(() => {});
    }
    const scoring = calculateVerificationScore(candidate.completedStages || [], candidate);
    const idVerified = candidate.stage1?.aadhaarVerified === true || candidate.stage1?.aadhaarStatus === "VERIFIED";
    const stagesCount = (candidate.completedStages || []).length;
    if (candidate.isSubmitted && idVerified && (scoring.score >= 70 || stagesCount >= 5) && !candidate.isVerified) {
      candidate.isVerified = true;
      if (!candidate.verificationReadiness) candidate.verificationReadiness = {};
      candidate.verificationReadiness.readinessStatus = "VERIFIED";
      candidate.verificationReadiness.verifiedAt = candidate.verificationReadiness.verifiedAt || new Date();
      candidate.save().catch(() => {});
    }
    res.json({ success: true, candidate, ...scoring });
  } catch (err) {
    logger.error(`Candidate me fetch error: ${err.message}`);
    res.status(500).json({ message: "Server error fetching candidate profile." });
  }
});

// Built-in questions used only when staff haven't configured any interview
// questions yet in the Staff Hub (Interview Questions screen). These are
// deliberately conversational/biographical, not technical recall - Stage 5
// grades COMMUNICATION quality (clarity, fluency, confidence/delivery), not
// answer correctness, so there's no "right answer" to check for. See
// evaluateAiVideoAssessment() in backend/utils/aiAssessment.js.
const DEFAULT_INTERVIEW_QUESTIONS = {
  video: [
    "Tell me about yourself - your background, education, and what led you into Medical Coding / RCM.",
    "Tell me about the course or training program you completed - what did you study, and what did you take away from it?",
    "Tell me a bit about your family background and where you're from.",
    "What would you say are your biggest strengths, and where do you see yourself professionally in the next few years?",
    "Why did you choose a career in Medical Coding / Healthcare RCM specifically?",
  ],
  audio: [
    "Let's start with you - tell me about yourself, your background, and what led you into RCM or medical coding.",
    "Tell me about your training or course - what did you study, and what did you learn from it?",
    "Tell me about a challenge you've faced (personal or professional) and how you handled it.",
    "What are your strengths, and where do you see yourself professionally a few years from now?",
    "Why did you choose a career in Medical Coding / Healthcare RCM specifically?",
  ],
};

// Looks up each { questionId, transcript } pair's real question text from
// the staff-managed InterviewQuestion bank, so grading always uses the
// actual configured question rather than trusting whatever text the
// candidate's browser sent (anti-tamper). questionId can be a Mongo id
// (staff-configured question) or a "default-N" id (built-in fallback
// question). Communication scoring (evaluateAiVideoAssessment) doesn't grade
// against an answer key, so correctAnswer is no longer resolved/used here.
async function enrichQaPairsWithAnswerKey(qaPairs = []) {
  const mongoIds = qaPairs.map((p) => p.questionId).filter((id) => id && /^[a-f0-9]{24}$/i.test(String(id)));
  const dbQuestions = mongoIds.length ? await InterviewQuestion.find({ _id: { $in: mongoIds } }).lean() : [];
  const byId = new Map(dbQuestions.map((q) => [String(q._id), q]));

  // Also query all active InterviewQuestions if questions were matched by text/questionId
  const allDbQuestions = dbQuestions.length === 0 ? await InterviewQuestion.find({ active: true }).lean() : dbQuestions;
  const byTextMap = new Map(allDbQuestions.map((q) => [(q.text || "").trim().toLowerCase(), q]));

  return qaPairs.map((pair) => {
    const dbQuestion = pair.questionId ? byId.get(String(pair.questionId)) : null;
    const textMatchedQuestion = byTextMap.get((pair.question || "").trim().toLowerCase());
    const finalQuestion = dbQuestion || textMatchedQuestion;

    return {
      questionId: pair.questionId,
      question: finalQuestion?.text || pair.question || "",
      correctAnswer: finalQuestion?.correctAnswer || "",
      transcript: pair.transcript || "",
      // "ai" = server-side (Gemini) transcript of the recorded audio; "browser" = live browser transcript
      transcriptSource: pair.transcriptSource === "ai" ? "ai" : "browser",
    };
  });
}

// POST /api/candidate/ekyc/verify - Parses UIDAI e-Aadhaar PDF or Offline e-KYC ZIP package
router.post(
  "/ekyc/verify",
  upload.single("ekycZip"),
  async (req, res) => {
    try {
      const { shareCode, password, mobile, experience, currentRole } = req.body;
      if (!req.file) {
        return res.status(400).json({ message: "Please upload your e-Aadhaar PDF or Offline e-KYC .zip file." });
      }

      // Buffer from memory or disk
      let zipBuffer;
      if (req.file.buffer) {
        zipBuffer = req.file.buffer;
      } else if (req.file.path) {
        const fs = require("fs");
        zipBuffer = fs.readFileSync(req.file.path);
      }

      const pass = shareCode || password || "";
      const decoded = await processAadhaarFile(zipBuffer, req.file.originalname, pass);

      const candidate = await Candidate.findById(req.candidateId);
      if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

      const dupAccount = await findDuplicateAadhaarAccount(req.candidateId, decoded);
      if (dupAccount) return res.status(409).json(duplicateAadhaarResponse(dupAccount));

      candidate.stage1 = {
        ...(candidate.stage1 || {}),
        fullName: decoded.fullName || candidate.stage1?.fullName || "",
        city: decoded.city || candidate.stage1?.city || "",
        mobile: mobile || candidate.stage1?.mobile || candidate.mobile || "",
        experience: experience || candidate.stage1?.experience || "",
        currentRole: currentRole || candidate.stage1?.currentRole || "",
        dob: decoded.dob || candidate.stage1?.dob || "",
        gender: decoded.gender || candidate.stage1?.gender || "",
        address: decoded.address || candidate.stage1?.address || "",
        maskedAadhaar: decoded.maskedAadhaar || candidate.stage1?.maskedAadhaar || "",
        photoBase64: decoded.photoBase64 || candidate.stage1?.photoBase64 || "",
        aadhaarVerified: true,
        verificationMethod: decoded.verificationMethod,
        verifiedAt: decoded.verifiedAt,
      };

      if (!candidate.completedStages.includes(1)) {
        candidate.completedStages.push(1);
      }

      await candidate.save();

      const scoring = calculateVerificationScore(candidate.completedStages, candidate);
      res.json({
        success: true,
        message: "Offline e-KYC ZIP verified successfully!",
        decoded,
        candidate,
        ...scoring,
      });
    } catch (err) {
      logger.error(`Offline e-KYC verification error: ${err.message}`);
      res.status(400).json({ message: err.message || "Failed to process e-KYC ZIP file." });
    }
  }
);

// POST /api/candidate/qr/verify - Decodes scanned/uploaded Aadhaar QR code & verifies Stage 1 identity
router.post("/qr/verify", async (req, res) => {
  try {
    const { qrData, mobile, experience, currentRole } = req.body;
    if (!qrData) {
      return res.status(400).json({ message: "No QR code data provided." });
    }

    const decoded = parseAadhaarQr(qrData);

    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

    const dupAccount = await findDuplicateAadhaarAccount(req.candidateId, decoded);
    if (dupAccount) return res.status(409).json(duplicateAadhaarResponse(dupAccount));

    candidate.stage1 = {
      ...(candidate.stage1 || {}),
      fullName: decoded.fullName || candidate.stage1?.fullName || "",
      city: decoded.city || candidate.stage1?.city || "",
      mobile: mobile || candidate.stage1?.mobile || candidate.mobile || "",
      experience: experience || candidate.stage1?.experience || "",
      currentRole: currentRole || candidate.stage1?.currentRole || "",
      dob: decoded.dob || candidate.stage1?.dob || "",
      gender: decoded.gender || candidate.stage1?.gender || "",
      address: decoded.address || candidate.stage1?.address || "",
      maskedAadhaar: decoded.maskedAadhaar || candidate.stage1?.maskedAadhaar || "",
      photoBase64: decoded.photoBase64 || candidate.stage1?.photoBase64 || "",
      aadhaarVerified: true,
      verificationMethod: decoded.verificationMethod,
      verifiedAt: decoded.verifiedAt,
    };

    if (!candidate.completedStages.includes(1)) {
      candidate.completedStages.push(1);
    }

    await candidate.save();

    const scoring = calculateVerificationScore(candidate.completedStages, candidate);
    res.json({
      success: true,
      message: `Aadhaar QR Code verified successfully (${decoded.format})`,
      decoded,
      candidate,
      ...scoring,
    });
  } catch (err) {
    logger.error(`Aadhaar QR verification error: ${err.message}`);
    res.status(400).json({ message: err.message || "Failed to parse or verify Aadhaar QR code." });
  }
});

// POST /api/candidate/stage/3/verify-credential - Live Real vs Fake verification
// Runs format checks, dummy pattern detection, duplicate collision checks across candidate
// profiles, and verifies the candidate's real credential verification URL / link.
router.post("/stage/3/verify-credential", async (req, res) => {
  try {
    const { body, certCode, memberId, certUrl } = req.body;
    const report = await verifyCertAuthenticity({
      body,
      certCode,
      memberId,
      certUrl,
      candidateId: req.candidateId,
      CandidateModel: Candidate,
    });
    res.json(report);
  } catch (err) {
    logger.error(`Cert verification error: ${err.message}`);
    res.status(500).json({ message: "Failed to verify credential authenticity." });
  }
});

async function enrichApplications(applications) {
  if (!applications || applications.length === 0) return [];
  const jobIds = applications.map((a) => a.jobId).filter(Boolean);
  const jobs = await Job.find({ jobId: { $in: jobIds } }).lean();
  const jobsByJobId = new Map(jobs.map((j) => [j.jobId, j]));

  return applications.map((appDoc) => {
    const app = typeof appDoc.toObject === "function" ? appDoc.toObject() : { ...appDoc };
    const job = jobsByJobId.get(app.jobId);
    const s9 = app.companyId?.stage9 || {};
    const f = job?.fields || {};
    // The raw hiring blob holds internal data (exam answers/order, HR notes + CTC, audit trail,
    // panel notes) - never send it to the candidate. Expose only a safe round summary.
    const h = app.hiring || {};
    delete app.hiring;
    const hiringSummary = h.stage ? {
      stage: h.stage,
      examScore: h.exam?.completedAt ? h.exam.score ?? null : null,
      examPassed: h.exam?.completedAt ? !!h.exam.passed : null,
      techScore: h.technical?.decision ? h.technical.avgScore ?? null : null,
      techPassed: h.technical?.decision ? h.technical.decision === "pass" : null,
      hrDone: h.hr?.status === "completed",
      offerStatus: h.offer?.status || null,
      offer: h.offer ? {
        role: h.offer.role || "",
        ctc: h.offer.ctc ?? h.hr?.offeredCtc ?? null,
        department: h.offer.department || "",
        workLocation: h.offer.workLocation || "",
        validTill: h.offer.validTill || null,
        joinDate: h.offer.joinDate || null,
        probationMonths: h.offer.probationMonths ?? null,
        status: h.offer.status || "",
      } : null,
    } : null;
    // The hiring pipeline is the source of truth: derive the status shown in My Companies from it, so
    // counts and tags stay right even if an older application's status was never synced.
    const STAGE_STATUS = { exam: "shortlisted", technical: "interviewing", hr: "interviewing", approval: "interviewing", offered: "hired", hold: "on_hold", rejected: "rejected" };
    const derivedStatus = h.stage && STAGE_STATUS[h.stage] ? STAGE_STATUS[h.stage] : app.status;
    const offeredCtc = (h.stage === "offered" || h.offer?.status) ? (h.offer?.ctc ?? h.hr?.offeredCtc ?? null) : null;
    return {
      ...app,
      status: derivedStatus,
      hiringSummary,
      offeredCtc,
      roleTitle: (h.offer && h.offer.role) || f.roletitle || s9.roletitle || "Medical Coder",
      location: (h.offer && h.offer.workLocation) || f.location || s9.location || "Hyderabad",
      workMode: f.workmode || s9.workmode || "Onsite",
      compMin: f.compmin ?? s9.compmin ?? null,
      compMax: f.compmax ?? s9.compmax ?? null,
      companyName: app.companyId?.companyName || "Talentera Employer",
      // Full job details for the candidate's "View" popup in My Companies
      jobDetail: (() => {
        const src = job?.fields ? f : s9;
        const jd = require("../utils/jobDisplay");
        return {
          title: src.roletitle || "",
          salary: jd.formatSalary(src),
          experience: jd.formatExperience(src),
          openings: Number(src.openings) || null,
          specialty: jd.asList(src.specialties).join(", ") || src.specialty || "",
          description: src.description || "",
          mustHaves: src.musthaves || "",
          niceToHaves: src.nicetohaves || "",
          certsRequired: jd.asList(src.certs),
          details: jd.buildJobDetails(src),
        };
      })(),
    };
  });
}

// GET /api/candidate/me - full profile
router.get("/me", async (req, res) => {
  const candidate = await Candidate.findById(req.candidateId);
  if (!candidate) return res.status(404).json({ message: "Not found." });

  const rawApplications = await Application.find({ candidateId: req.candidateId })
    .populate("companyId", "companyName stage9 jobId")
    .sort({ createdAt: -1 });

  const applications = await enrichApplications(rawApplications);
  const scoring = calculateVerificationScore(candidate.completedStages, candidate);
  res.json({ candidate, applications, ...scoring });
});

// POST /api/candidate/submit - marks candidate profile as submitted for verification
router.post("/submit", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

    candidate.isSubmitted = true;
    candidate.submittedAt = new Date();

    const scoring = calculateVerificationScore(candidate.completedStages, candidate);
    const idVerified = candidate.stage1?.aadhaarVerified === true || candidate.stage1?.aadhaarStatus === "VERIFIED";
    const stagesCount = (candidate.completedStages || []).length;
    if (idVerified && (scoring.score >= 70 || stagesCount >= 5)) {
      candidate.isVerified = true;
      if (!candidate.verificationReadiness) candidate.verificationReadiness = {};
      candidate.verificationReadiness.readinessStatus = "VERIFIED";
      candidate.verificationReadiness.verifiedAt = new Date();
    }

    await candidate.save();

    const rawApplications = await Application.find({ candidateId: req.candidateId })
      .populate("companyId", "companyName stage9 jobId")
      .sort({ createdAt: -1 });

    const applications = await enrichApplications(rawApplications);
    res.json({ candidate, applications, ...scoring, message: candidate.isVerified ? "Profile verified successfully!" : "Profile submitted for verification." });
  } catch (err) {
    logger.error("Error submitting candidate profile:", err);
    res.status(500).json({ message: "Failed to submit profile for verification." });
  }
});

// ---------------------------------------------------------------------------
// Experienced Career Passport (8 stages) - see utils/experiencedPassport.js
// ---------------------------------------------------------------------------
// With test mode on, every Career Passport stage saves and moves on without the required-field
// checks (stages are still completed in order). Turn OFF (PASSPORT_TEST_MODE=false) before real users.
// ON by default now (no setting needed on the deployed site); set PASSPORT_TEST_MODE=false to bring the checks back.
const passportTestMode = () => String(process.env.PASSPORT_TEST_MODE || "true").toLowerCase() !== "false";

function passportPayload(candidate) {
  const px = candidate.experienced || {};
  const st = px.stages || {};
  const exp = passport.calcExperience(st[3]?.["current-previous-employment-entry"] || []);
  return {
    stages: st,
    completed: px.completed || [],
    published: Boolean(px.published),
    testMode: passportTestMode(),
    publishedAt: px.publishedAt || null,
    uploads: px.uploads || [],
    experience: exp,
    ...calculateVerificationScore(candidate.completedStages, candidate),
  };
}

async function loadExperienced(req, res) {
  const candidate = await Candidate.findById(req.candidateId);
  if (!candidate) { res.status(404).json({ message: "Candidate not found." }); return null; }
  if (!isExperiencedCandidate(candidate)) {
    res.status(403).json({ message: "The Career Passport is for Experienced candidates." });
    return null;
  }
  if (!candidate.experienced) candidate.experienced = { stages: {}, completed: [], uploads: [] };
  return candidate;
}

// POST /api/candidate/profile/switch  { type: "fresher" | "experienced" } - make another profile of this account active
router.post("/profile/switch", async (req, res) => {
  try {
    const type = String(req.body?.type || "").toLowerCase();
    if (!["fresher", "experienced"].includes(type)) return res.status(400).json({ message: "Invalid profile type." });
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    if (!profileUtil.typesOf(candidate).includes(type)) {
      return res.status(400).json({ message: `You don't have a ${type} profile yet. Add it first.` });
    }
    profileUtil.switchProfile(candidate, type);
    await candidate.save();
    res.json({ candidate });
  } catch (err) {
    logger.error(`Profile switch error: ${err.message}`);
    res.status(500).json({ message: "Couldn't switch profile. Please try again." });
  }
});

// POST /api/candidate/profile/add  { type } - logged-in user adds the other profile (Experienced is pre-filled from Fresher data)
router.post("/profile/add", async (req, res) => {
  try {
    const type = String(req.body?.type || "").toLowerCase();
    if (!["fresher", "experienced"].includes(type)) return res.status(400).json({ message: "Invalid profile type." });
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    const result = await profileUtil.addProfile(candidate, type);
    if (!result.added) return res.status(409).json({ message: `You already have a ${type} profile.` });
    await candidate.save();
    res.json({ candidate, prefilledFields: result.prefilledFields });
  } catch (err) {
    logger.error(`Profile add error: ${err.message}`);
    res.status(500).json({ message: "Couldn't add the profile. Please try again." });
  }
});

// GET /api/candidate/passport
router.get("/passport", async (req, res) => {
  try {
    const candidate = await loadExperienced(req, res);
    if (!candidate) return;
    // Sync Initial Registration (Stages 1-3) into experienced passport drafts so Work Experience
    // pre-populates identity/education/certs and recognizes Initial Registration completion.
    const placements = await profileUtil.loadPlacements(candidate);
    const prevDone = JSON.stringify(candidate.experienced?.completed || []);
    const filled = profileUtil.syncInitialRegToExperienced(candidate, placements);
    // Employment History -> Employment Timeline, once: covers accounts switched before this existed and jobs added
    // later. A flag stops it re-adding entries the candidate deliberately removed from the timeline.
    let timelineChanged = false;
    if (!candidate.experienced?.employmentPrefilled) {
      profileUtil.mergeEmploymentIntoPassport(candidate);
      timelineChanged = Boolean(candidate.experienced?.employmentPrefilled);
    }
    if (filled > 0 || timelineChanged || JSON.stringify(candidate.experienced?.completed || []) !== prevDone) {
      await candidate.save();
    }
    res.json(passportPayload(candidate));
  } catch (err) {
    logger.error(`Passport fetch error: ${err.message}`);
    res.status(500).json({ message: "Failed to load your Career Passport." });
  }
});

// POST /api/candidate/passport/upload - multipart "file"; returns a server-issued file reference
router.post("/passport/upload", upload.single("file"), handleUpload({ resourceType: "auto" }), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: "No file uploaded." });
    const candidate = await loadExperienced(req, res);
    if (!candidate) return;
    const ref = {
      id: `up_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      url: req.file.fileUrl,
      name: req.file.originalname,
      size: req.file.size || 0,
      mimetype: req.file.mimetype || "",
      docType: String(req.body.docType || "").slice(0, 60),
      uploadedAt: new Date().toISOString(),
    };
    if (!candidate.experienced) candidate.experienced = { stages: {}, completed: [], uploads: [] };
    candidate.experienced.uploads = [...(candidate.experienced.uploads || []), ref].slice(-200);
    candidate.markModified("experienced");
    // Mirror into the document vault so company-side document views keep working.
    candidate.documentVault = [
      { id: ref.id, title: ref.docType || ref.name, docType: ref.docType || "Career Document", docUrl: ref.url, docName: ref.name,
        fileSize: ref.size, mimetype: ref.mimetype, uploadedAt: ref.uploadedAt, status: "uploaded", verified: false },
      ...(Array.isArray(candidate.documentVault) ? candidate.documentVault : []),
    ];
    candidate.markModified("documentVault");
    await candidate.save();
    res.json({ file: ref, uploads: candidate.experienced.uploads });
  } catch (err) {
    logger.error(`Passport upload error: ${err.message}`);
    res.status(500).json({ message: "Upload failed. Please try again." });
  }
});

// PUT /api/candidate/passport/stage/:n  { data, isDraft }
router.put("/passport/stage/:n", async (req, res) => {
  try {
    const n = Number(req.params.n);
    if (!Number.isInteger(n) || n < 1 || n > 8) return res.status(400).json({ message: "Invalid stage number." });
    if (n === 8) return res.status(400).json({ message: "Use the Publish action for the final stage." });
    const candidate = await loadExperienced(req, res);
    if (!candidate) return;
    const px = candidate.experienced;
    const isDraft = req.body?.isDraft === true;

    const data = passport.normalizeStage(n, req.body?.data, px.uploads);
    passport.enforceIdLock(n, data, px.stages?.[n]); // before validation: a client can never claim "verified"
    const done = new Set(px.completed || []);
    const regDone = [1, 2, 3].every((s) => (candidate.completedStages || []).includes(s));
    if (!isDraft) {
      if (n >= 3 && !regDone && !(done.has(1) && done.has(2))) {
        return res.status(400).json({ message: "Complete all 3 Initial Registration stages before saving Work Experience." });
      }
      if (n < 3) {
        for (let i = 1; i < n; i++) {
          if (!done.has(i)) return res.status(400).json({ message: `Complete Stage ${i} before Stage ${n}.` });
        }
      }
      // validate against the merged view so cross-stage lookups (e.g. stage 3 proof) see the fresh data
      const errors = passportTestMode() ? [] : passport.validateStage(n, data, px.uploads, candidate);
      if (errors.length) return res.status(400).json({ message: errors[0], errors });
    }

    passport.maskSensitive(n, data);
    px.stages = { ...(px.stages || {}), [n]: data };
    if (!isDraft) done.add(n);
    px.completed = [...done].sort((a, b) => a - b);
    // Changing an earlier stage after publishing keeps the passport live but marks it as needing re-publish review.
    candidate.experienced = px;
    candidate.markModified("experienced");
    passport.syncLegacy(candidate);
    await candidate.save();
    res.json({ ...passportPayload(candidate), candidate });
  } catch (err) {
    logger.error(`Passport stage save error: ${err.message}`);
    res.status(500).json({ message: "Failed to save this stage. Please try again." });
  }
});

// POST /api/candidate/passport/publish  { data: stage-8 visibility & consent }
router.post("/passport/publish", async (req, res) => {
  try {
    const candidate = await loadExperienced(req, res);
    if (!candidate) return;
    const px = candidate.experienced;
    const done = new Set(px.completed || []);
    const regDone = [1, 2, 3].every((s) => (candidate.completedStages || []).includes(s));
    if (!regDone && !(done.has(1) && done.has(2))) {
      return res.status(400).json({ message: "Complete all 3 Initial Registration stages before publishing your Career Passport." });
    }
    for (const i of [3, 4, 7]) {
      if (!done.has(i)) return res.status(400).json({ message: `Complete Stage ${i} in Work Experience before publishing your Career Passport.` });
    }
    const data = passport.normalizeStage(8, req.body?.data, px.uploads);
    const errors = passportTestMode() ? [] : passport.validateStage(8, data, px.uploads, candidate);
    if (errors.length) return res.status(400).json({ message: errors[0], errors });

    px.stages = { ...(px.stages || {}), 8: data };
    done.add(8);
    px.completed = [...done].sort((a, b) => a - b);
    px.published = true;
    px.publishedAt = new Date().toISOString();
    candidate.experienced = px;
    candidate.markModified("experienced");
    passport.syncLegacy(candidate);

    candidate.isSubmitted = true;
    candidate.submittedAt = new Date();
    const scoring = calculateVerificationScore(candidate.completedStages, candidate);
    if (scoring.score >= 70) {
      candidate.isVerified = true;
      if (!candidate.verificationReadiness) candidate.verificationReadiness = {};
      candidate.verificationReadiness.readinessStatus = "VERIFIED";
      candidate.verificationReadiness.verifiedAt = new Date();
    }
    await candidate.save();
    res.json({ ...passportPayload(candidate), candidate });
  } catch (err) {
    logger.error(`Passport publish error: ${err.message}`);
    res.status(500).json({ message: "Failed to publish your Career Passport." });
  }
});

// PUT /api/candidate/stage/:n - save-on-advance: persists one stage's form data
router.put("/stage/:n", async (req, res) => {
  try {
    const stageNum = Number(req.params.n);
    if (!VALID_STAGES.includes(stageNum)) {
      return res.status(400).json({ message: "Invalid stage number." });
    }

    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

    if (stageNum > 1 && !candidate.completedStages.includes(1)) {
      return res.status(400).json({ message: "You must complete and save Stage 1 (Identity & Basics) before filling higher stages." });
    }

    // Experienced candidates are exempt from the Talentera Assessment (Stage 4): their proof is their work history.
    if (stageNum === 4 && isExperiencedCandidate(candidate)) {
      return res.status(403).json({ message: "Experienced candidates don't take the assessment." });
    }

    // Strict Per-Stage Field Validation: Block completion if required fields are missing
    if (stageNum === 1) {
      if (!req.body.isDraft) {
        let { fullName, mobile, email, state, city } = req.body;
        if (!fullName || String(fullName).trim().length < 2) {
          return res.status(400).json({ message: "Stage 1 incomplete: Full legal name is required." });
        }
        const cleanMobile = String(mobile || "").replace(/\D/g, "");
        if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
          return res.status(400).json({ message: "Stage 1 incomplete: Valid 10-digit Indian mobile number starting with 6, 7, 8, or 9 is required." });
        }
        if (!email || !String(email).includes("@")) {
          return res.status(400).json({ message: "Stage 1 incomplete: Valid email address is required." });
        }

        const resolvedState = state || req.body.permanentState || req.body.aadhaarLockedData?.state || "";
        if (!resolvedState || String(resolvedState).trim() === "") {
          return res.status(400).json({ message: "Stage 1 incomplete: State selection is required." });
        }
        const resolvedCity = city || req.body.permanentDistrict || req.body.aadhaarLockedData?.district || req.body.aadhaarLockedData?.locality || "";
        if (!resolvedCity || String(resolvedCity).trim() === "") {
          return res.status(400).json({ message: "Stage 1 incomplete: City / Locality is required." });
        }

        // Mandatory Education & Academic Qualifications Enforcement
        const { degree, collegeName, graduationYear } = req.body;
        if (!degree || String(degree).trim().length < 2) {
          return res.status(400).json({ message: "Stage 1 incomplete: Degree Name is required." });
        }
        if (!collegeName || String(collegeName).trim().length < 2) {
          return res.status(400).json({ message: "Stage 1 incomplete: University / College Name is required." });
        }
        const rawGrad = String(graduationYear || "").trim();
        const extractedYear = rawGrad.includes("/") ? rawGrad.split("/").pop() : rawGrad;
        if (!extractedYear || !/^\d{4}$/.test(extractedYear)) {
          return res.status(400).json({ message: "Stage 1 incomplete: Valid 4-digit Graduation Year is required." });
        }
      }
    } else if (stageNum === 2) {
      if (req.body.isDraft) {
        // Draft save - allow without strict validation
      } else {
        const { academyName, specialty, domain, courseName, trainingPath } = req.body;
        const courseOrSpec = courseName || specialty || domain;
        if (!courseOrSpec) {
          return res.status(400).json({ message: "Stage 2 incomplete: Primary Domain or Specialty is required." });
        }
        // The Academy/Self/Non-Trained training-path picker (and its Academy Name field)
        // is only ever shown to FRESHER candidates in the Stage 2 wizard (Stage2Training.jsx
        // renders it inside `{isFresherCandidate && (...)}`). An Experienced candidate never
        // sees or fills an Academy Name field, so this check must mirror that same gating -
        // otherwise an Experienced candidate's default trainingPath ("academy") plus an
        // always-empty academyName incorrectly blocks Stage 2 with an error for a field
        // they were never shown.
        const isFresherCandidate = !isExperiencedCandidate(candidate);
        if (isFresherCandidate && (trainingPath === "academy" || (!trainingPath && academyName))) {
          if (!academyName || String(academyName).trim().length < 2) {
            return res.status(400).json({ message: "Stage 2 incomplete: Academy / Institute name is required." });
          }
        }
      }
    } else if (stageNum === 3) {
      if (req.body.isDraft) {
        // Draft save - allow without blocking validation
      } else {
        const isNonCertified = req.body.isCertified === false || req.body.nonCertified === true || req.body.certType === "non-certified";
        const isPursuing = req.body.pursuing === true;
        if (!isNonCertified && !isPursuing) {
          const certs = Array.isArray(req.body.certifications) && req.body.certifications.length > 0
            ? req.body.certifications
            : [req.body];
          const hasValidCert = certs.some((c) => (c.certName || c.certificationName || c.certCode) && c.memberId);
          if (!hasValidCert && !req.body.memberId && !req.body.certName && !req.body.certificationName) {
            return res.status(400).json({ message: "Stage 3 incomplete: Certification name and Member / Cert ID are required for credential verification." });
          }
        }
      }
    } else if (stageNum === 4) {
      const fScore = req.body.foundationScore !== undefined ? req.body.foundationScore : req.body.score;
      if (candidate.stage4 && (candidate.stage4.foundationScore !== undefined || candidate.stage4.score !== undefined)) {
        let isRetakeAllowed = Boolean(req.body.isRetakeApproved || candidate.stage4.unlockedForRetake || req.body.isPaid);
        if (!isRetakeAllowed) {
          const approvedReq = await RetakeRequest.findOne({ candidateId: candidate._id, stage: 4, status: "APPROVED" });
          if (approvedReq) {
            isRetakeAllowed = true;
            approvedReq.status = "COMPLETED";
            await approvedReq.save();
          }
        }

        // Assessment Retake Policy: 1st retake in 24h, 2nd in 48h, 3rd in 7d, after that paid retakes anytime
        const retakePolicy = getAssessmentRetakeStatus(candidate.stage4);
        if (retakePolicy.isUnlocked || req.body.isPaid) {
          isRetakeAllowed = true;
        }
        if (process.env.NODE_ENV !== "production") {
          isRetakeAllowed = true;
        }

        if (fScore === undefined || fScore === candidate.stage4.foundationScore) {
          // Allow advance without error
        } else if (!isRetakeAllowed) {
          const waitMsg = retakePolicy.isPaid
            ? "Attempt 5+ requires unlocking a paid retake."
            : `Retake locked: ${retakePolicy.typeLabel} cooldown active. Unlocks in ${Math.ceil(retakePolicy.remainingMs / (1000 * 60 * 60))} hours.`;
          return res.status(400).json({
            message: `${waitMsg} You can submit a request for employee audit.`,
            retakePolicy,
          });
        }
      } else if (fScore === undefined) {
        return res.status(400).json({ message: "Stage 4 incomplete: Proctored assessment test must be completed before saving." });
      }

      if (fScore !== undefined) {
        const existingAttempts = Array.isArray(candidate.stage4?.attempts) && candidate.stage4.attempts.length > 0
          ? candidate.stage4.attempts
          : (candidate.stage4 && (candidate.stage4.foundationScore !== undefined || candidate.stage4.score !== undefined)
              ? [{
                  attemptNumber: 1,
                  score: candidate.stage4.foundationScore ?? candidate.stage4.score,
                  medal: candidate.stage4.medal && !String(candidate.stage4.medal).toLowerCase().includes("practice") ? candidate.stage4.medal : (candidate.stage4.score >= 85 ? "Gold" : candidate.stage4.score >= 70 ? "Silver" : "Bronze"),
                  percentile: candidate.stage4.percentile || 68,
                  passed: candidate.stage4.passed ?? (candidate.stage4.score >= 70),
                  completedAt: candidate.stage4.completedAt || candidate.updatedAt || new Date(),
                  sectionScores: candidate.stage4.sectionScores || [],
                  type: "Initial Attempt",
                  isPaid: false,
                }]
              : []);

        const nextAttemptNumber = existingAttempts.length + 1;
        const attemptType = formatRetakeType(nextAttemptNumber);

        const newAttemptRecord = {
          attemptNumber: nextAttemptNumber,
          score: fScore,
          medal: req.body.isAutoSubmitted ? "Assessment" : (fScore >= 85 ? "Gold" : fScore >= 70 ? "Silver" : fScore >= 50 ? "Bronze" : "Assessment"),
          percentile: req.body.percentile || 68,
          passed: req.body.isAutoSubmitted ? false : fScore >= 70,
          completedAt: new Date(),
          sectionScores: req.body.sectionScores || [],
          submissionReason: req.body.submissionReason || (req.body.isAutoSubmitted ? req.body.autoSubmitReason : "Normal Submission"),
          type: attemptType,
          isPaid: nextAttemptNumber >= 5,
        };

        const updatedAttempts = [...existingAttempts, newAttemptRecord];
        const highestScore = Math.max(...updatedAttempts.map((a) => Number(a.score) || 0));

        req.body.attempts = updatedAttempts;
        req.body.attemptNumber = nextAttemptNumber;
        req.body.retakeCount = updatedAttempts.length - 1;
        req.body.totalAttempts = updatedAttempts.length;
        req.body.highestScore = highestScore;
        req.body.latestAttemptScore = fScore;
        req.body.lastAttemptAt = new Date();
        req.body.foundationScore = highestScore; // Best score wins on candidate verified profile
        req.body.score = highestScore;
        req.body.passed = req.body.isAutoSubmitted ? false : highestScore >= 70;
        req.body.verified = req.body.isAutoSubmitted ? false : highestScore >= 70;
        req.body.medal = highestScore >= 85 ? "Gold" : highestScore >= 70 ? "Silver" : highestScore >= 50 ? "Bronze" : "Assessment";
      }

      // Any attempt completion/submission consumes any prior approved retake request
      await RetakeRequest.updateMany(
        { candidateId: candidate._id, stage: 4, status: "APPROVED" },
        { $set: { status: "COMPLETED", completedAt: new Date() } }
      );
      req.body.isRetakeApproved = false;
      req.body.unlockedForRetake = false;
      if (!req.body.isAutoSubmitted) {
        req.body.autoSubmitReason = null;
      }
    } else if (stageNum === 5) {
      if (!req.body.aiScore && !req.body.overallScore && !req.body.score && !req.body.videoUrl && !candidate.stage5?.videoUrl && !req.body.answers) {
        return res.status(400).json({ message: "Stage 5 incomplete: Video Pitch recordings or answers must be submitted." });
      }
    } else if (stageNum === 8) {
      if (req.body.consent !== true) {
        return res.status(400).json({ message: "Stage 8 incomplete: Consent to interview-track auto-capture is required." });
      }
    }


    if (stageNum === 1 && (candidate.stage1?.aadhaarVerified || candidate.stage1?.aadhaarStatus === "VERIFIED")) {
      const prevLocked = candidate.stage1.aadhaarLockedData || {};
      const newLocked = req.body.aadhaarLockedData || {};
      req.body.aadhaarVerified = true;
      req.body.aadhaarStatus = candidate.stage1.aadhaarStatus || "VERIFIED";
      req.body.maskedAadhaar = candidate.stage1.maskedAadhaar || req.body.maskedAadhaar;
      req.body.verificationMethod = candidate.stage1.verificationMethod || req.body.verificationMethod;
      req.body.verifiedAt = candidate.stage1.verifiedAt || req.body.verifiedAt;
      req.body.aadhaarTransactionId = candidate.stage1.aadhaarTransactionId || req.body.aadhaarTransactionId;
      req.body.photoUrl = candidate.stage1.photoUrl || req.body.photoUrl;
      req.body.careOf = candidate.stage1.careOf || req.body.careOf;
      req.body.pincode = candidate.stage1.pincode || req.body.pincode;
      req.body.permanentState = candidate.stage1.permanentState || req.body.permanentState;
      req.body.permanentDistrict = candidate.stage1.permanentDistrict || req.body.permanentDistrict;
      req.body.permanentLocality = candidate.stage1.permanentLocality || req.body.permanentLocality;

      req.body.aadhaarLockedData = {
        fullName: prevLocked.fullName || candidate.stage1.fullName || req.body.fullName || newLocked.fullName,
        dob: prevLocked.dob || candidate.stage1.dob || req.body.dob || newLocked.dob,
        gender: prevLocked.gender || candidate.stage1.gender || req.body.gender || newLocked.gender,
        locality: prevLocked.locality || candidate.stage1.address || candidate.stage1.permanentLocality || req.body.locality || newLocked.locality,
        district: prevLocked.district || candidate.stage1.district || candidate.stage1.city || req.body.district || newLocked.district,
        state: prevLocked.state || candidate.stage1.state || candidate.stage1.permanentState || req.body.state || newLocked.state,
        pincode: prevLocked.pincode || candidate.stage1.pincode || req.body.pincode || newLocked.pincode,
        careOf: prevLocked.careOf || candidate.stage1.careOf || req.body.careOf || newLocked.careOf,
        photoUrl: prevLocked.photoUrl || candidate.stage1.photoUrl || req.body.photoUrl || newLocked.photoUrl,
        maskedAadhaar: prevLocked.maskedAadhaar || candidate.stage1.maskedAadhaar || req.body.maskedAadhaar || newLocked.maskedAadhaar,
        maskedMobile: prevLocked.maskedMobile || candidate.stage1.maskedMobile || req.body.maskedMobile || newLocked.maskedMobile,
      };

      if (!req.body.fullName && (prevLocked.fullName || candidate.stage1.fullName)) {
        req.body.fullName = prevLocked.fullName || candidate.stage1.fullName;
      }
      if (!req.body.dob && (prevLocked.dob || candidate.stage1.dob)) {
        req.body.dob = prevLocked.dob || candidate.stage1.dob;
      }
      if (!req.body.gender && (prevLocked.gender || candidate.stage1.gender)) {
        req.body.gender = prevLocked.gender || candidate.stage1.gender;
      }
    }

    // Fresher / Experienced is chosen once at signup and decides the dashboard, so Stage 1
    // can't contradict it. Older accounts with no signup choice adopt the Stage 1 answer.
    if (stageNum === 1) {
      if (candidate.candidateType) {
        req.body.experience = candidate.candidateType === "experienced" ? "Experienced" : "Fresher";
      } else if (req.body.experience) {
        candidate.candidateType = /exp/i.test(String(req.body.experience)) ? "experienced" : "fresher";
      }
    }

    // The academy's score earns points, so only the academy may set it - never the candidate's own save.
    // It belongs to one academy: moving to another one clears it.
    if (stageNum === 2) {
      ["academyAssessmentScore", "assessmentScore", "score"].forEach((k) => delete req.body[k]);
      const norm = (v) => String(v || "").trim().toLowerCase();
      const prev = candidate.stage2 || {};
      if (norm(prev.academyName) && req.body.academyName !== undefined && norm(req.body.academyName) !== norm(prev.academyName)) {
        candidate.stage2 = { ...prev };
        ["academyAssessmentScore", "assessmentScore", "score"].forEach((k) => delete candidate.stage2[k]);
      }
    }

    const key = `stage${stageNum}`;
    candidate[key] = {
      ...(candidate[key] || {}),
      ...req.body,
    };

    // Certification authenticity is decided by staff, never by the
    // candidate's own request — force certStatus to "pending" on every
    // stage 3 save server-side (ignoring anything the client sent for it)
    // so a direct API call can't self-mark a certificate verified. A
    // resubmission after a rejection also goes back to "pending" here,
    // which is what re-queues it for staff review. See
    // routes/staff.js certificationQueue / POST /verify-certification.
    if (stageNum === 3) {
      const isNonCertified = req.body.isCertified === false || req.body.nonCertified === true || req.body.certType === "non-certified";
      candidate.stage3.certStatus = isNonCertified ? "non-certified" : (candidate.stage3.certStatus || "pending");
      candidate.stage3.certVerifiedAt = candidate.stage3.certStatus === "verified" ? (candidate.stage3.certVerifiedAt || new Date()) : null;
      candidate.stage3.certVerifiedBy = candidate.stage3.certStatus === "verified" ? candidate.stage3.certVerifiedBy : null;
      candidate.stage3.certRejectionReason = candidate.stage3.certStatus === "rejected" ? (candidate.stage3.certRejectionReason || "") : "";

      // Ensure certifications array is stored accurately
      if (Array.isArray(req.body.certifications)) {
        candidate.stage3.certifications = req.body.certifications;
      } else if (!Array.isArray(candidate.stage3.certifications)) {
        candidate.stage3.certifications = [];
      }

      // If certifications array has items, ensure top-level fields match first cert
      const firstCert = candidate.stage3.certifications.length > 0
        ? candidate.stage3.certifications[0]
        : candidate.stage3;

      const isPursuing = !isNonCertified && (req.body.pursuing === true || req.body.certType === "pursuing");
      candidate.stage3.certName = req.body.certName || firstCert.name || firstCert.certName || firstCert.code || firstCert.certCode || (isNonCertified ? "Non-Certified" : isPursuing ? "Pursuing Certification" : "Certified Professional Coder");
      candidate.stage3.certificationName = candidate.stage3.certName;
      candidate.stage3.certCode = req.body.certCode || firstCert.code || firstCert.certCode || (isNonCertified ? "NON-CERT" : "");
      candidate.stage3.issuingBody = req.body.issuingBody || firstCert.body || firstCert.issuingBody || "AAPC";
      candidate.stage3.body = candidate.stage3.issuingBody;
      candidate.stage3.memberId = req.body.memberId || firstCert.memberId || "";
      candidate.stage3.issueDate = req.body.issueDate || firstCert.issueDate || (firstCert.issueYear ? `${firstCert.issueMonth ? firstCert.issueMonth + "/" : ""}${firstCert.issueYear}` : "");
      candidate.stage3.expiryDate = req.body.expiryDate || firstCert.expiryDate || (firstCert.expiryYear ? `${firstCert.expiryMonth ? firstCert.expiryMonth + "/" : ""}${firstCert.expiryYear}` : "");
      candidate.stage3.expiryMonth = req.body.expiryMonth || firstCert.expiryMonth || candidate.stage3.expiryMonth || "";
      candidate.stage3.expiryYear = req.body.expiryYear || firstCert.expiryYear || candidate.stage3.expiryYear || "";
      candidate.stage3.issueMonth = req.body.issueMonth || firstCert.issueMonth || candidate.stage3.issueMonth || "";
      candidate.stage3.issueYear = req.body.issueYear || firstCert.issueYear || candidate.stage3.issueYear || "";
      candidate.stage3.certUrl = req.body.certUrl || firstCert.certUrl || "";
      candidate.stage3.verificationResult = req.body.verificationResult || firstCert.verificationResult || candidate.stage3.verificationResult || null;
      candidate.stage3.isReal = req.body.isReal !== undefined ? req.body.isReal : (firstCert.isReal !== undefined ? firstCert.isReal : candidate.stage3.isReal);
      candidate.stage3.trustScore = req.body.trustScore !== undefined ? req.body.trustScore : (firstCert.trustScore !== undefined ? firstCert.trustScore : candidate.stage3.trustScore);

      // Automated AAPC 1-Month Renewal Check: If certificate expires in 1 month, dispatch notification
      if (candidate.stage3.expiryMonth && candidate.stage3.expiryYear && isExpiringInOneMonth(candidate.stage3.expiryMonth, candidate.stage3.expiryYear)) {
        const cycleKey = `${candidate.stage3.certCode || "CPC"}_${String(candidate.stage3.expiryMonth).padStart(2, "0")}_${candidate.stage3.expiryYear}`;
        const sentCycles = candidate.stage3.renewalReminderSentCycles || [];
        if (!sentCycles.includes(cycleKey)) {
          dispatchRenewalReminder(candidate, {
            certName: candidate.stage3.certName,
            certCode: candidate.stage3.certCode,
            memberId: candidate.stage3.memberId,
            expiryMonth: candidate.stage3.expiryMonth,
            expiryYear: candidate.stage3.expiryYear,
          }).catch((err) => logger.warn(`On-save renewal reminder dispatch failed: ${err.message}`));
          candidate.stage3.renewalReminderSentCycles = [...sentCycles, cycleKey];
          candidate.stage3.renewalReminderSentAt = new Date();
        }
      }

      candidate.markModified("stage3");

      // Sync added certifications into candidate.documentVault
      if (!Array.isArray(candidate.documentVault)) {
        candidate.documentVault = [];
      }

      const allCerts = candidate.stage3.certifications.length > 0
        ? candidate.stage3.certifications
        : (candidate.stage3.certCode && candidate.stage3.memberId ? [candidate.stage3] : []);

      allCerts.forEach((cert, idx) => {
        const cCode = cert.code || cert.certCode || "CPC";
        const cName = cert.name || cert.certName || "Certified Professional Coder";
        const cBody = cert.body || cert.issuingBody || "AAPC";
        const cMemberId = cert.memberId || "";
        const certDocId = `cert_${cCode.toLowerCase()}_${cMemberId || idx}`;

        const existingIdx = candidate.documentVault.findIndex((d) =>
          d.id === certDocId ||
          (d.code === cCode && (cMemberId ? d.memberId === cMemberId : true))
        );

        const vaultItem = {
          id: certDocId,
          title: `${cBody.toUpperCase()} ${cCode} — ${cName}${cMemberId ? ` (ID: ${cMemberId})` : ""}`,
          docType: "AAPC / Professional Certification",
          docUrl: cert.docUrl || candidate.stage3.docUrl || null,
          certUrl: cert.certUrl || candidate.stage3.certUrl || null,
          docName: cert.docName || candidate.stage3.docName || `${cCode}_Certificate.pdf`,
          memberId: cMemberId,
          code: cCode,
          body: cBody,
          issueDate: cert.issueDate || cert.issueYear || "",
          expiryDate: cert.expiryDate || cert.expiryYear || "",
          uploadedAt: cert.uploadedAt || new Date().toISOString(),
          verified: candidate.stage3.certStatus === "verified" || cert.isReal === true,
          status: candidate.stage3.certStatus === "verified" ? "Verified" : (cert.isReal ? "Real · Verified" : (cert.isReal === false ? "Fake · Invalid" : "Pending Review")),
          isReal: cert.isReal !== undefined ? cert.isReal : candidate.stage3.isReal,
          trustScore: cert.trustScore !== undefined ? cert.trustScore : candidate.stage3.trustScore,
          updatedAt: new Date(),
          isRegisteredCert: true,
        };

        if (existingIdx >= 0) {
          candidate.documentVault[existingIdx] = { ...candidate.documentVault[existingIdx], ...vaultItem };
        } else {
          candidate.documentVault.push(vaultItem);
        }
      });
      candidate.markModified("documentVault");
    } else if (stageNum === 2) {
      const s2 = candidate.stage2;
      s2.course = s2.course || s2.domain || "";
      s2.courseName = s2.courseName || (s2.domain ? `${s2.domain}${Array.isArray(s2.specialties) && s2.specialties.length ? ` - ${s2.specialties.join(", ")}` : ""}` : "");
      s2.specialty = Array.isArray(s2.specialties) && s2.specialties.length > 0 ? s2.specialties[0] : (s2.specialty || "");
      s2.batch = s2.batch || s2.batchNumber || s2.rollNumber || "";
      s2.duration = s2.duration || s2.totalHours || "";
      // Link the academy the student picked by name to its real account, so the Stage 2
      // sign-off lands in that academy's approval queue.
      try {
        const pickedName = String(s2.academyName || "").trim();
        if (!s2.academyId && pickedName && !/^non-trained/i.test(pickedName)) {
          const words = pickedName.split(/[^a-z0-9]+/i).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
          const linked = words.length
            ? await Academy.findOne({ name: { $regex: `^[^a-z0-9]*${words.join("[^a-z0-9]*")}[^a-z0-9]*$`, $options: "i" } }, { _id: 1 }).lean()
            : null;
          if (linked) s2.academyId = String(linked._id);
        }
      } catch (e) {
        logger.warn(`Stage 2 academy link lookup failed: ${e.message}`);
      }
      // A student the academy itself uploaded (single add / bulk CSV) was already
      // vouched for by that academy - no Stage 2 sign-off needed. Only students who
      // entered the academy details themselves go to the academy's approval queue.
      try {
        const academyUploaded = await StudentInvite.exists({ candidateId: candidate._id });
        if (academyUploaded && !s2.rejected && !s2.needsRevision && s2.status !== "rejected") {
          s2.verified = true;
          s2.status = "verified";
          s2.autoApproved = true;
          s2.approvedAt = s2.approvedAt || new Date();
          if (!candidate.completedStages.includes(2)) candidate.completedStages.push(2);
          candidate.markModified("completedStages");
        }
      } catch (e) {
        logger.warn(`Stage 2 auto-approve lookup failed: ${e.message}`);
      }
      candidate.markModified("stage2");

      if (candidate.manualResume) {
        candidate.manualResume.training = {
          academyName: s2.academyName || "",
          course: s2.courseName || s2.domain || "",
          duration: s2.duration || "",
          batch: s2.batch || "",
        };
        candidate.markModified("manualResume");
      }
    } else if (stageNum === 4) {
      const fScore = candidate.stage4?.foundationScore ?? candidate.stage4?.score ?? 0;
      candidate.stage4.foundationScore = fScore;
      candidate.stage4.score = fScore;
      candidate.stage4.passed = fScore >= 70;
      candidate.stage4.verified = fScore >= 70;
      candidate.stage4.medal = candidate.stage4.medal && !String(candidate.stage4.medal).toLowerCase().includes("practice") ? candidate.stage4.medal : (fScore >= 85 ? "Gold" : fScore >= 70 ? "Silver" : fScore >= 50 ? "Bronze" : "Assessment");
      candidate.stage4.skipped = false;
      candidate.stage4.completedAt = candidate.stage4.completedAt || new Date();
    } else if (stageNum === 5) {
      const selfIntroScore = typeof req.body.aiScore === "number" ? req.body.aiScore : (typeof candidate.stage5?.aiScore === "number" ? candidate.stage5.aiScore : null);
      const mockScore = typeof req.body.mockScore === "number" ? req.body.mockScore : (typeof candidate.stage5?.mockScore === "number" ? candidate.stage5.mockScore : null);
      let calculatedScore = null;
      if (isExperiencedCandidate(candidate) && selfIntroScore !== null) {
        calculatedScore = selfIntroScore; // experienced: scored completely on the Self-Introduction
      } else if (selfIntroScore !== null && mockScore !== null) {
        calculatedScore = Math.round((selfIntroScore + mockScore) / 2);
      } else if (typeof req.body.score === "number") {
        calculatedScore = req.body.score;
      } else if (typeof req.body.overallScore === "number") {
        calculatedScore = req.body.overallScore;
      } else if (mockScore !== null) {
        calculatedScore = mockScore;
      } else if (selfIntroScore !== null) {
        calculatedScore = selfIntroScore;
      }

      if (selfIntroScore !== null) candidate.stage5.aiScore = selfIntroScore;
      if (mockScore !== null) candidate.stage5.mockScore = mockScore;
      if (calculatedScore !== null) {
        candidate.stage5.score = calculatedScore;
        candidate.stage5.overallScore = calculatedScore;
        candidate.stage5.medal = calculatedScore >= 85 ? "Gold" : calculatedScore >= 70 ? "Silver" : calculatedScore >= 50 ? "Bronze" : "Verified";
        candidate.stage5.verified = calculatedScore >= 70;
      }
      if (req.body.clarityScore || req.body.clarity) candidate.stage5.clarityScore = req.body.clarityScore || req.body.clarity;
      if (req.body.fluencyScore || req.body.fluency) candidate.stage5.fluencyScore = req.body.fluencyScore || req.body.fluency;
      if (req.body.vocabScore || req.body.vocabularyScore || req.body.vocab) candidate.stage5.vocabScore = req.body.vocabScore || req.body.vocabularyScore || req.body.vocab;
      if (req.body.confidenceScore || req.body.confidence) candidate.stage5.confidenceScore = req.body.confidenceScore || req.body.confidence;
      if (req.body.contentScore || req.body.relevanceScore || req.body.content) candidate.stage5.contentScore = req.body.contentScore || req.body.relevanceScore || req.body.content;
      if (calculatedScore !== null) {
        candidate.stage5.completedAt = candidate.stage5.completedAt || new Date();
        candidate.stage5.status = "completed";
        candidate.stage5.skipped = false;
      }
      candidate.stage5.videoUrl = req.body.videoUrl || req.body.introVideoUrl || candidate.stage5.videoUrl || "";
      candidate.stage5.introVideoUrl = req.body.introVideoUrl || req.body.videoUrl || candidate.stage5.introVideoUrl || "";
      candidate.stage5.mockInterviewVideoUrl = req.body.mockInterviewVideoUrl || candidate.stage5.mockInterviewVideoUrl || "";
      candidate.stage5.passionVideoUrl = req.body.passionVideoUrl || candidate.stage5.passionVideoUrl || "";
      candidate.stage5.regionalVideoUrl = req.body.regionalVideoUrl || candidate.stage5.regionalVideoUrl || "";
      candidate.stage5.regionalLanguage = req.body.regionalLanguage || candidate.stage5.regionalLanguage || "";
      candidate.stage5.isLiveVerified = req.body.isLiveVerified !== undefined ? req.body.isLiveVerified : true;
      candidate.stage5.faceMatched = req.body.faceMatched !== undefined ? req.body.faceMatched : true;
    } else if (stageNum === 6) {
      // Stage 6 is scored ONLY from what the candidate entered on Stage 6 itself. The server
      // recomputes totals, tier, score and points from the raw inputs - client-sent aggregates
      // are never trusted.
      const s6 = candidate.stage6 || {};
      const evidencePath = ["A", "B", "C", "D"].includes(req.body.evidencePath)
        ? req.body.evidencePath
        : (["A", "B", "C", "D"].includes(s6.evidencePath) ? s6.evidencePath : (req.body.option === "upload" ? "B" : req.body.option === "declare" ? "C" : req.body.option === "none" ? "D" : "A"));

      const rawRows = Array.isArray(req.body.specialtyCharts) ? req.body.specialtyCharts : (s6.specialtyCharts || []);
      const specialtyCharts = evidencePath === "D" ? [] : rawRows.slice(0, 30).map((r, i) => ({
        id: r.id || i + 1,
        name: String(r.name || "").trim().slice(0, 60),
        icon: r.icon || "📑",
        count: Math.max(0, Math.floor(Number(r.count) || 0)),
        accuracy: Math.min(100, Math.max(0, Number(r.accuracy) || 0)),
        // kept as "N min" text because the resume + academy views render it directly
        timePerChart: `${Math.max(0, parseFloat(r.timePerChart) || 0)} min`,
        timePerChartMin: Math.max(0, parseFloat(r.timePerChart) || 0),
        lastCodedDate: r.lastCodedDate || null,
        active: true,
      }));

      const numOr = (v, fallback) => (v !== undefined && v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : fallback);
      const timePracticedHours = Math.max(0, numOr(req.body.timePracticedHours, numOr(s6.timePracticedHours, 0)));
      const practicePeriodDays = Math.max(0, Math.floor(numOr(req.body.practicePeriodDays, numOr(s6.practicePeriodDays, 0))));

      // Honest verification status: Talentera has no live OAuth/API integration with
      // Practicode/Codivia today, so path "A" is self-reported, not API-verified. Path "B"
      // is only "verified" once a real proof document has actually been uploaded - simply
      // choosing that path does not itself constitute evidence.
      const realDocUrl = req.body.docUrl || req.body.proofDocUrl || s6.docUrl || null;

      // Path "A" (Platform-Reported): a candidate can code live charts across many
      // platforms/tools (picked from the list or added as a custom tool), so instead of
      // one "primary platform" login, keep one account record per platform the candidate
      // added - name, URL, username and profile ID - for Talentera staff (see
      // /api/staff/verify-live-charts) to spot-check manually. This list is independent
      // of the general "Platforms & systems you coded on" checklist in Section 2.
      const selectedPlatformsForA = Array.isArray(req.body.selectedPlatforms) ? req.body.selectedPlatforms : (s6.selectedPlatforms || []);
      const rawPlatformAccounts = Array.isArray(req.body.platformAccounts) ? req.body.platformAccounts : (s6.platformAccounts || []);
      const platformAccounts = evidencePath === "A"
        ? rawPlatformAccounts.slice(0, 15).map((acc) => ({
            platform: String(acc?.platform || "").trim().slice(0, 80),
            url: String(acc?.url || "").trim().slice(0, 300),
            username: String(acc?.username || "").trim().slice(0, 120),
            profileId: String(acc?.profileId || "").trim().slice(0, 120),
          })).filter((acc) => acc.platform)
        : [];

      // Any change to the platform accounts or the chart numbers themselves invalidates
      // a prior staff verification/rejection - it's effectively a new claim that needs a
      // fresh manual check. An unchanged resubmit (e.g. fixing an unrelated field) keeps
      // whatever verification status staff already set.
      const verificationSnapshot = JSON.stringify({
        platformAccounts,
        charts: specialtyCharts.map((r) => ({ name: r.name, count: r.count, accuracy: r.accuracy })),
      });
      const snapshotUnchanged = evidencePath === "A" && s6.evidencePath === "A" && s6.employeeVerificationSnapshot === verificationSnapshot;
      const employeeVerified = snapshotUnchanged && !!s6.employeeVerified;
      const employeeVerificationStatus = evidencePath !== "A" ? "" : snapshotUnchanged ? (s6.employeeVerificationStatus || (employeeVerified ? "verified" : "pending")) : "pending";
      const employeeVerifiedBy = snapshotUnchanged ? (s6.employeeVerifiedBy || "") : "";
      const employeeVerifiedAt = snapshotUnchanged ? (s6.employeeVerifiedAt || null) : null;
      const employeeRejectionReason = snapshotUnchanged ? (s6.employeeRejectionReason || "") : "";

      let verified = false;
      let verificationMethod = "No Charts";
      if (evidencePath === "A") {
        verified = employeeVerified;
        verificationMethod = employeeVerified
          ? "Employee-Verified (Platform)"
          : employeeVerificationStatus === "rejected"
          ? "Platform Verification Rejected"
          : "Self-Reported (Platform) — Pending Verification";
      } else if (evidencePath === "B") {
        verified = !!realDocUrl;
        verificationMethod = realDocUrl ? "Academy-Signed" : "Pending Upload";
      } else if (evidencePath === "C") {
        verificationMethod = "Self-Declared";
        verified = false;
      }

      const result = computeStage6Result({
        evidencePath,
        specialtyCharts,
        timePracticedHours,
        practicePeriodDays,
        hasProofDoc: !!realDocUrl,
        staffVerified: evidencePath === "A" ? employeeVerified : false,
      });
      const { totalCharts, overallAccuracy, tier } = result;

      candidate.stage6 = {
        ...s6,
        ...req.body,
        evidencePath,
        option: evidencePath === "A" ? "practicode" : evidencePath === "B" ? "upload" : evidencePath === "C" ? "declare" : "none",
        selectedPlatforms: selectedPlatformsForA,
        platformAccounts,
        employeeVerified,
        employeeVerificationStatus,
        employeeVerifiedBy,
        employeeVerifiedAt,
        employeeRejectionReason,
        employeeVerificationSnapshot: evidencePath === "A" ? verificationSnapshot : "",
        specialtyCharts,
        timePracticedHours,
        practicePeriodDays,
        chartsPerHour: result.chartsPerHour,
        totalCharts,
        overallAccuracy,
        avgTimePerChart: result.avgTimePerChart,
        tier,
        liveChartsAudited: totalCharts,
        accuracyScore: overallAccuracy,
        accuracy: overallAccuracy,
        stageScore: result.stageScore,
        scoreBreakdown: result.breakdown,
        evidenceMultiplier: result.multiplier,
        verificationPoints: result.points,
        needsReview: result.needsReview,
        isOptional: isSelfTrainedCandidate(candidate) || isLiveChartExemptDomain(candidate),
        verified,
        verificationMethod: (evidencePath === "D" && isLiveChartExemptDomain(candidate)) ? "Not Required (Role)" : (evidencePath === "D" && isSelfTrainedCandidate(candidate)) ? "Optional (Self-Trained)" : verificationMethod,
        skipped: (evidencePath === "D" && Number(totalCharts || 0) === 0) ? Boolean(candidate.stage6?.skipped) : false,
        completedAt: candidate.stage6?.completedAt || new Date(),
      };

      // Only add a Document Vault entry when a real file was actually uploaded (path B).
      // Self-reported (A) and self-declared (C) numbers are not documents, and a "no
      // charts" (D) submission has no proof at all - fabricating a vault record for any
      // of those would misrepresent evidence that was never provided.
      if (!Array.isArray(candidate.documentVault)) {
        candidate.documentVault = [];
      }
      const docVaultId = "live_chart_proof_stage6";
      const existingDocIdx = candidate.documentVault.findIndex((d) => d.id === docVaultId);
      if (evidencePath === "B" && realDocUrl) {
        const proofVaultItem = {
          id: docVaultId,
          title: `Live Chart Proof — ${tier} Tier (${totalCharts} Charts)`,
          docType: "Live Chart Proof",
          docUrl: realDocUrl,
          docName: req.body.docName || req.body.proofDocName || "Academy_Chart_Log.pdf",
          uploadedAt: new Date(),
          verified: true,
          tier,
          totalCharts,
          overallAccuracy,
        };
        if (existingDocIdx >= 0) {
          candidate.documentVault[existingDocIdx] = { ...candidate.documentVault[existingDocIdx], ...proofVaultItem };
        } else {
          candidate.documentVault.push(proofVaultItem);
        }
      } else if (existingDocIdx >= 0) {
        // Evidence path changed away from an uploaded document - remove the stale vault entry.
        candidate.documentVault.splice(existingDocIdx, 1);
      }
      candidate.markModified("documentVault");
      candidate.markModified("stage6");
    } else if (stageNum === 7) {
      const s7 = candidate.stage7 || {};
      const template = req.body.template || s7.template || "fresher_modern";
      const objective = req.body.objective || req.body.summary || s7.objective || s7.summary || "";
      const versionHistory = Array.isArray(req.body.versionHistory) && req.body.versionHistory.length > 0
        ? req.body.versionHistory
        : (s7.versionHistory || [
            {
              version: "v1",
              timestamp: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
              title: `Resume generated (${template.replace(/_/g, " ")})`,
              current: true,
            }
          ]);

      candidate.stage7 = {
        ...s7,
        ...req.body,
        template,
        objective,
        summary: objective,
        versionHistory,
        updatedAt: new Date(),
      };
      candidate.resumeTemplate = template;

      // The "Talentera Verified Resume (<template>)" vault card duplicated the
      // "STAGE 07 - Verified Resume" card the Document Vault already shows from
      // profile.stage7 data - stop creating it, and remove any already-saved copy
      // so a candidate's vault self-heals the next time Stage 07 is saved.
      if (Array.isArray(candidate.documentVault)) {
        const staleResumeIdx = candidate.documentVault.findIndex((d) => d.id === "verified_resume_stage7");
        if (staleResumeIdx >= 0) {
          candidate.documentVault.splice(staleResumeIdx, 1);
          candidate.markModified("documentVault");
        }
      }
      candidate.markModified("stage7");
    } else if (stageNum === 8) {
      const s8 = candidate.stage8 || {};
      // Server-managed fields (verified employment records, unlock state, AI interview result) can never be set from the client.
      const clientS8 = { ...(req.body || {}) };
      ["employmentHistory", "currentEmployment", "opportunitiesUnlockedAt", "aiInterview", "activatedAt"].forEach((k) => delete clientS8[k]);
      candidate.stage8 = {
        ...s8,
        ...clientS8,
        consent: req.body.consent !== undefined ? req.body.consent : true,
        isLive: req.body.isLive !== undefined ? req.body.isLive : true,
        liveForHiring: req.body.isLive !== undefined ? Boolean(req.body.isLive) : true,
        dpdpConsent: true,
        preferences: req.body.preferences || s8.preferences || {},
        activatedAt: s8.activatedAt || new Date(),
      };
      candidate.isSubmitted = true;
      candidate.submittedAt = candidate.submittedAt || new Date();
      candidate.markModified("stage8");
    }

    candidate.markModified(key);

    if (stageNum === 1) {
      candidate.manualResume = {
        ...(candidate.manualResume || {}),
        fullName: req.body.fullName || candidate.stage1?.fullName || "",
        jobTitle: req.body.currentRole || candidate.stage1?.currentRole || "",
        mobile: req.body.mobile || candidate.stage1?.mobile || "",
        email: req.body.email || candidate.stage1?.email || "",
        city: req.body.city || candidate.stage1?.city || "",
        state: req.body.state || candidate.stage1?.state || "",
        country: req.body.country || candidate.stage1?.country || "",
        linkedin: req.body.linkedin || candidate.stage1?.linkedin || "",
        summary: req.body.summary || candidate.stage1?.summary || "",

        certName: candidate.stage3?.certName || candidate.stage3?.certificationName || "",
        issuingBody: candidate.stage3?.issuingBody || "",
        memberId: candidate.stage3?.memberId || "",
        issueDate: candidate.stage3?.issueDate || "",

        codeSets: req.body.codeSets || candidate.stage1?.codeSets || [],
        specializedKnowledge: req.body.specializedKnowledge || candidate.stage1?.specializedKnowledge || [],
        ehrSoftware: req.body.ehrSoftware || candidate.stage1?.ehrSoftware || [],
        coreCompetencies: req.body.coreCompetencies || candidate.stage1?.coreCompetencies || [],

        skills: req.body.skills || candidate.stage1?.skills || [],
        workHistory: req.body.workHistory || candidate.stage1?.workHistory || [],
        education: req.body.education || candidate.stage1?.education || [],
      };
      candidate.markModified("manualResume");
    }

    if (!req.body.isDraft && !candidate.completedStages.includes(stageNum)) {
      candidate.completedStages.push(stageNum);
    }
    ensureStage4ExemptForExperienced(candidate);
    if (isExperiencedCandidate(candidate) && stageNum <= 3) {
      profileUtil.syncInitialRegToExperienced(candidate);
    }
    await candidate.save();

    const scoring = calculateVerificationScore(candidate.completedStages, candidate);
    res.json({ candidate, ...scoring });
  } catch (err) {
    logger.error(`Error saving stage ${req.params.n}: ${err.message}`);
    res.status(500).json({ message: err.message || `Failed to save Stage ${req.params.n}.` });
  }
});

// POST /api/candidate/stage/:n/skip - skip-stage system (any stage 1-7 can be skipped for now)
router.post("/stage/:n/skip", async (req, res) => {
  const stageNum = Number(req.params.n);
  const candidate = await Candidate.findById(req.candidateId);
  if (!candidate) return res.status(404).json({ message: "Not found." });

  const allowedSkip = SKIPPABLE_STAGES.includes(stageNum);
  if (!allowedSkip) {
    return res.status(400).json({ message: `Stage ${stageNum} cannot be skipped.` });
  }

  if (stageNum >= 1 && stageNum <= 3) {
    const key = `stage${stageNum}`;
    const prev = candidate[key] && typeof candidate[key].toObject === "function" ? candidate[key].toObject() : (candidate[key] || {});
    candidate[key] = { ...prev, skipped: true };
    candidate.markModified(key);
  } else if (stageNum === 5) {
    // keep anything already recorded; just mark the stage as skipped
    const prev5 = candidate.stage5 && typeof candidate.stage5.toObject === "function" ? candidate.stage5.toObject() : (candidate.stage5 || {});
    candidate.stage5 = { ...prev5, skipped: true, completedAt: prev5.completedAt || new Date() };
    candidate.markModified("stage5");
  } else if (stageNum === 6 && Number(candidate.stage6?.totalCharts || 0) > 0) {
    // charts already logged: keep them, just move on
    candidate.stage6 = { ...(typeof candidate.stage6.toObject === "function" ? candidate.stage6.toObject() : candidate.stage6), skipped: false };
    candidate.markModified("stage6");
  } else if (stageNum === 6) {
    candidate.stage6 = {
      skipped: true,
      isOptional: true,
      evidencePath: "D",
      option: "none",
      verificationMethod: isLiveChartExemptDomain(candidate) ? "Not Required (Role)" : "Optional (Self-Trained)",
      stageScore: 0,
      verificationPoints: 0,
      completedAt: new Date(),
    };
  } else if (stageNum === 4) {
    // Assessment can be skipped for now. A real score is never wiped, and a skipped stage earns no points
    // (see verificationScore.js) - the candidate can still take the assessment later.
    const prev4 = candidate.stage4 && typeof candidate.stage4.toObject === "function" ? candidate.stage4.toObject() : (candidate.stage4 || {});
    const hasScore = prev4.foundationScore !== undefined || prev4.score !== undefined || prev4.passed !== undefined;
    if (!hasScore) {
      candidate.stage4 = { ...prev4, skipped: true };
      candidate.markModified("stage4");
    }
  } else {
    candidate[`stage${stageNum}`] = { skipped: true };
  }

  if (!candidate.completedStages.includes(stageNum)) {
    candidate.completedStages.push(stageNum);
  }
  candidate.markModified("completedStages");
  await candidate.save();

  const scoring = calculateVerificationScore(candidate.completedStages, candidate);
  res.json({ candidate, ...scoring });
});

// POST /api/candidate/upload/video - Upload candidate video pitch / mock answer recording
router.post("/upload/video", upload.single("video"), handleUpload({ resourceType: "video" }), async (req, res) => {
  try {
    if (!req.file || !req.file.fileUrl) {
      return res.status(400).json({ message: "No video file provided." });
    }
    return res.json({
      success: true,
      fileUrl: req.file.fileUrl,
      filename: req.file.filename,
      mimetype: req.file.mimetype,
      size: req.file.size || req.file.buffer?.length,
    });
  } catch (err) {
    logger.error(`Video upload error: ${err.message}`);
    return res.status(500).json({ message: "Failed to upload video." });
  }
});

// POST /api/candidate/stage5/skip-mock - Finish Stage 5 without the AI Mock Interview.
// Keeps the already-saved Self-Introduction result; the mock interview simply scores 0.
router.post("/stage5/skip-mock", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });
    if (!candidate.completedStages.includes(1)) {
      return res.status(400).json({ message: "You must complete Stage 1 before continuing." });
    }
    candidate.stage5 = {
      ...(candidate.stage5 && typeof candidate.stage5.toObject === "function" ? candidate.stage5.toObject() : (candidate.stage5 || {})),
      skipped: false,
      mockInterviewSkipped: true,
      completedAt: (candidate.stage5 && candidate.stage5.completedAt) || new Date(),
    };
    candidate.markModified("stage5");
    if (!candidate.completedStages.includes(5)) candidate.completedStages.push(5);
    candidate.markModified("completedStages");
    await candidate.save();
    const scoring = calculateVerificationScore(candidate.completedStages, candidate);
    res.json({ success: true, candidate, ...scoring });
  } catch (err) {
    logger.error(`Stage 5 skip mock error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to continue to the next stage." });
  }
});

// POST /api/candidate/video-platform/sync - Sync Ready-Made Assessment Platform Results (Talview, HireVue, InCruiter, iMocha, HackerEarth)
router.post("/video-platform/sync", async (req, res) => {
  try {
    const { platformName, platformId, inviteLink, inviteCode, aiScore, proctoringFlags, videoUrl, transcript, livenessVerified } = req.body;

    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

    if (!candidate.completedStages.includes(1)) {
      return res.status(400).json({ message: "You must complete Stage 1 before syncing Stage 5 Video Assessment." });
    }

    const resolvedVideoUrl = videoUrl || candidate.stage5?.videoUrl;
    if (!resolvedVideoUrl || typeof aiScore !== "number") {
      return res.status(400).json({ message: "Missing real results from the assessment platform (videoUrl and aiScore are required) - cannot sync." });
    }

    const stage5Data = {
      ...(candidate.stage5 || {}),
      platform: platformName || "Talview AI",
      platformId: platformId || "talview",
      inviteLink: inviteLink || "",
      inviteCode: inviteCode || "",
      aiScore,
      proctoringFlags: proctoringFlags || "Not reported by platform",
      videoUrl: resolvedVideoUrl,
      transcript: transcript || "",
      livenessVerified: Boolean(livenessVerified),
      verified: false,
      rejected: false,
      needsRevision: false,
      status: "pending_review",
      skipped: false,
      rejectionReason: "",
      feedback: "",
      syncedAt: new Date(),
    };

    candidate.stage5 = stage5Data;
    candidate.markModified("stage5");

    if (!candidate.completedStages.includes(5)) {
      candidate.completedStages.push(5);
    }

    await candidate.save();

    const scoring = calculateVerificationScore(candidate.completedStages, candidate);
    res.json({
      success: true,
      message: `Assessment results synced successfully from ${platformName || "Talview"}!`,
      stage5Data,
      candidate,
      ...scoring,
    });
  } catch (err) {
    logger.error(`Video platform sync error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to sync platform results." });
  }
});

// GET /api/candidate/assessment-questions?domain=...
// Fetches the 5 syllabus sections and 25 questions tailored to candidate's domain
// Small seeded PRNG + shuffle so a candidate's question paper is stable for one attempt.
function seededRandom(seedStr) {
  let h = 1779033703 ^ String(seedStr).length;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function seededShuffle(list, rand) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

let assessmentSeedChecked = false;
router.get("/assessment-questions", async (req, res) => {
  try {
    let domain = req.query.domain;
    if (!domain) {
      const candidate = await Candidate.findById(req.candidateId).select("stage2").lean();
      domain = candidate?.stage2?.domain || "Medical Coding";
    }

    // Seed the default assessment questions only into an EMPTY bank, once per server process.
    // (It used to delete and re-insert the whole bank whenever it held fewer rows than the defaults -
    // on every candidate's load - which was slow and wiped questions the staff had edited or removed.)
    if (!assessmentSeedChecked && Array.isArray(DEFAULT_ASSESSMENT_QUESTIONS) && DEFAULT_ASSESSMENT_QUESTIONS.length > 0) {
      assessmentSeedChecked = true;
      try {
        const count = await AssessmentQuestion.estimatedDocumentCount();
        if (count === 0) await AssessmentQuestion.insertMany(DEFAULT_ASSESSMENT_QUESTIONS, { ordered: false });
      } catch (e) {
        logger.warn("Auto-seed default assessment questions in candidate route notice:", e.message);
      }
    }

    // The AssessmentQuestion domain enum (and seed data) uses older labels for two
    // domains than what candidates pick in Stage2Training.jsx ("Front Office" vs.
    // "Eligibility & Verification", "AR Calling" vs. "Accounts Receivable") - without
    // this alias lookup, a candidate in one of those domains would match zero DB/seed
    // questions and silently fall through to the tiny Medical Coding default.
    const domainAliases = getDomainQueryAliases(domain);

    let dbQuestions = await AssessmentQuestion.find({ domain: { $in: domainAliases }, active: true })
      .sort({ sectionOrder: 1, order: 1 })
      .lean();

    // Fallback to memory defaults if none in DB for this specific domain
    if (!dbQuestions || dbQuestions.length === 0) {
      dbQuestions = DEFAULT_ASSESSMENT_QUESTIONS.filter((q) => domainAliases.includes(q.domain));
      if (dbQuestions.length === 0) {
        dbQuestions = DEFAULT_ASSESSMENT_QUESTIONS.filter((q) => q.domain === "Medical Coding");
      }
    }

    // Group into 5 syllabus sections
    const sectionsMap = new Map();
    for (const q of dbQuestions) {
      const sKey = q.sectionKey;
      if (!sectionsMap.has(sKey)) {
        sectionsMap.set(sKey, {
          key: sKey,
          name: q.sectionName,
          icon: q.sectionIcon || "🎯",
          sub: q.sectionSub || "",
          order: q.sectionOrder || 1,
          time: "4 min",
          questions: [],
        });
      }
      sectionsMap.get(sKey).questions.push({
        id: String(q._id || q.id || `q_${q.order}`),
        section: q.sectionKey,
        topic: q.topic || "",
        question: q.question,
        options: q.options,
        correct: q.correct,
        explanation: q.explanation || "",
      });
    }

    let sections = Array.from(sectionsMap.values()).sort((a, b) => a.order - b.order);

    // The assessment is always 5 sections x 5 questions = 25. Extra sections / extra questions that
    // ended up in the DB (e.g. a stale 31-question "ICD & CPT" section) must never reach the candidate.
    const defaultKeys = new Set(
      DEFAULT_ASSESSMENT_QUESTIONS.filter((q) => domainAliases.includes(q.domain)).map((q) => q.sectionKey)
    );
    if (defaultKeys.size > 0) {
      const onlyDefaults = sections.filter((sec) => defaultKeys.has(sec.key));
      if (onlyDefaults.length >= 3) sections = onlyDefaults;
    }
    // Each section holds a larger bank (e.g. 25). Show 5 per section, picked with a seed made from the candidate
    // and their attempt number: a refresh mid-test keeps the same paper, a retake gets a different one.
    const seedCand = await Candidate.findById(req.candidateId).select("stage4").lean();
    const attemptNo = Array.isArray(seedCand?.stage4?.attempts) ? seedCand.stage4.attempts.length : 0;
    const rand = seededRandom(`${req.candidateId}:${attemptNo}`);
    sections = sections.slice(0, 5).map((sec) => ({ ...sec, questions: seededShuffle(sec.questions, rand).slice(0, 5) }));

    res.json({
      success: true,
      domain,
      sections,
      questions: sections.flatMap((s) => s.questions),
    });
  } catch (err) {
    logger.error(`Fetch assessment questions error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to load assessment questions." });
  }
});

// GET /api/candidate/interview-questions?mode=video|audio&domain=... - Ordered question
// list for the Stage 5 AI Video Assessment / AI Audio Interview, as configured
// by staff in the Staff Hub. Answer keys are NEVER included here - grading
// happens entirely server-side in /ai-video/assess and /ai-audio/assess.
router.get("/interview-questions", async (req, res) => {
  try {
    const mode = req.query.mode === "video" ? "video" : "audio";
    let domain = req.query.domain;
    if (!domain) {
      const candidate = await Candidate.findById(req.candidateId).select("stage2").lean();
      domain = candidate?.stage2?.domain || "Medical Coding";
    }

    const domainQueryAliases = getDomainQueryAliases(domain);

    const queryFilter = {
      active: true,
      mode: { $in: [mode, "both"] },
    };

    if (domain) {
      queryFilter.$or = [
        { domain: { $in: domainQueryAliases } },
        { domain: "General" },
        { domain: { $exists: false } },
        { domain: null },
      ];
    }

    const rawQuestions = await InterviewQuestion.find(queryFilter)
      .select("_id text domain")
      .lean();

    // Prioritize exact (or aliased) domain matches first
    rawQuestions.sort((a, b) => {
      const aMatch = domainQueryAliases.includes(a.domain) ? 1 : 0;
      const bMatch = domainQueryAliases.includes(b.domain) ? 1 : 0;
      return bMatch - aMatch;
    });

    // Deduplicate by normalized text
    const seenNorms = new Set();
    const deduped = [];
    for (const q of rawQuestions) {
      const norm = String(q.text || "").toLowerCase().replace(/[^a-z0-9]/g, "").trim();
      if (!norm || seenNorms.has(norm)) continue;
      seenNorms.add(norm);
      deduped.push(q);
    }

    // Shuffle slightly while keeping domain priority
    let selected = deduped.slice(0, 5);

    // If fewer than 5 questions, supplement from DEFAULT_INTERVIEW_QUESTIONS without duplicates
    if (selected.length < 5) {
      const defaultPool = DEFAULT_INTERVIEW_QUESTIONS[mode] || [];
      for (let i = 0; i < defaultPool.length && selected.length < 5; i++) {
        const text = defaultPool[i];
        const norm = text.toLowerCase().replace(/[^a-z0-9]/g, "").trim();
        if (!seenNorms.has(norm)) {
          seenNorms.add(norm);
          selected.push({ _id: `default-${i + 1}`, text });
        }
      }
    }

    res.json({ questions: selected.map((q) => ({ id: String(q._id), question: q.text })) });
  } catch (err) {
    logger.error(`Fetch interview questions error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to load interview questions." });
  }
});

// POST /api/candidate/ai-video/transcribe - speech-to-text for the recorded
// self-introduction (Gemini audio input). The browser sends the answer's audio
// as a 16 kHz WAV; we return the transcript only - the audio is not stored.
// The client falls back to its own browser transcript on any failure here.
const transcribeLimiter = lightLimiter({
  windowMs: 10 * 60 * 1000,
  max: 12,
  keyFn: (req) => req.candidateId,
  message: "Too many transcription requests. Please wait a few minutes and try again.",
});
router.post("/ai-video/transcribe", transcribeLimiter, upload.single("video"), async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId).select("completedStages");
    if (!candidate) return res.status(404).json({ success: false, message: "Candidate profile not found." });
    if (!candidate.completedStages.includes(1)) {
      return res.status(400).json({ success: false, message: "You must complete Stage 1 first." });
    }
    if (!req.file?.buffer?.length) {
      return res.status(400).json({ success: false, message: "No audio was received." });
    }
    if (req.file.buffer.length > MAX_AUDIO_BYTES) {
      return res.status(413).json({ success: false, message: "Audio is too large to transcribe." });
    }
    const result = await transcribeAnswerAudio({
      buffer: req.file.buffer,
      question: typeof req.body?.question === "string" ? req.body.question : "",
    });
    return res.json({ success: true, transcript: result.transcript, language: result.language });
  } catch (err) {
    console.warn("ai-video/transcribe failed:", err.message);
    const status = /not configured/i.test(err.message) ? 503 : /unsupported|too large|no audio/i.test(err.message) ? 400 : 502;
    return res.status(status).json({ success: false, message: "Could not transcribe the audio." });
  }
});

// POST /api/candidate/ai-video/assess - Live AI Video Verification & Spoken
// Communication Assessment. Scored entirely by AI on communication quality
// (clarity, fluency, vocabulary/grammar, confidence & delivery) - not
// answer correctness, and not staff-reviewed before the score is final.
router.post(
  "/ai-video/assess",
  upload.single("video"),
  handleUpload({ resourceType: "video" }),
  async (req, res) => {
    try {
      const candidate = await Candidate.findById(req.candidateId);
      if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

      if (!candidate.completedStages.includes(1)) {
        return res.status(400).json({ message: "You must complete Stage 1 before taking Stage 5 Video Assessment." });
      }

      let qaPairs = []; // [{ questionId, question, transcript }] from the browser
      let proctorLogs = {};

      if (req.body.qaPairs) {
        try {
          qaPairs = JSON.parse(req.body.qaPairs);
        } catch (e) {
          // Malformed JSON from the client - leave the field at its default
          // ([] / {}) rather than failing the whole request over it.
        }
      }
      if (req.body.proctorLogs) {
        try {
          proctorLogs = JSON.parse(req.body.proctorLogs);
        } catch (e) {
          // Malformed JSON from the client - leave the field at its default
          // ([] / {}) rather than failing the whole request over it.
        }
      }

      const fileUrl = req.file?.fileUrl || candidate.stage5?.videoUrl;
      if (!fileUrl) {
        return res.status(400).json({ message: "No video was received. Please re-record and submit again." });
      }

      const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
      if (req.file && req.file.size > MAX_VIDEO_BYTES) {
        return res.status(400).json({
          message: `Video file size must be under 100 MB. Your file is ${(req.file.size / (1024 * 1024)).toFixed(2)} MB.`,
        });
      }

      if (proctorLogs?.mode === "pre_recorded_upload" && typeof proctorLogs.durationSeconds === "number" && proctorLogs.durationSeconds < 60) {
        return res.status(400).json({
          message: `Video must be 60 seconds in duration. Your video is only ${proctorLogs.durationSeconds} seconds.`,
        });
      }

      const enrichedPairs = await enrichQaPairsWithAnswerKey(qaPairs);
      const evaluation = await evaluateAiVideoAssessment(enrichedPairs, proctorLogs);
      const selfIntroScore = evaluation.overallScore;
      const hasRealMock = Boolean(
        candidate.stage5?.mockInterviewCompleted && typeof candidate.stage5?.mockScore === "number"
      );
      const mockScore = hasRealMock ? candidate.stage5.mockScore : null;
      // Experienced candidates have no AI Mock Interview: Stage 5 is the Self-Introduction alone.
      const skipMockInterview = isExperiencedCandidate(candidate);
      const isBothCompleted = skipMockInterview ? true : (hasRealMock && mockScore !== null);
      const combinedScore = skipMockInterview ? selfIntroScore : (isBothCompleted ? Math.round((selfIntroScore + mockScore) / 2) : null);

      candidate.stage5 = {
        ...(candidate.stage5 || {}),
        interviewMode: "video",
        videoUrl: fileUrl,
        selfIntroVideoUrl: fileUrl,
        selfIntroCompleted: true,
        qaPairs: evaluation.qaPairs || qaPairs,
        aiScore: selfIntroScore,
        selfIntroScore: selfIntroScore,
        mockInterviewCompleted: hasRealMock,
        mockScore: mockScore,
        score: combinedScore,
        overallScore: combinedScore,
        medal: combinedScore ? (combinedScore >= 85 ? "Gold" : combinedScore >= 70 ? "Silver" : combinedScore >= 50 ? "Bronze" : "Verified") : null,
        rubric: evaluation.rubric,
        clarityScore: evaluation.rubric?.clarity ?? null,
        fluencyScore: evaluation.rubric?.fluency ?? null,
        vocabScore: evaluation.rubric?.vocabularyGrammar ?? null,
        confidenceScore: evaluation.rubric?.confidenceDelivery ?? null,
        contentScore: evaluation.rubric?.contentRelevance ?? null,
        answerNotes: evaluation.answerNotes,
        feedback: evaluation.feedback,
        livenessVerified: evaluation.livenessVerified,
        proctoringDeductions: evaluation.proctoringDeductions,
        skipped: false,
        completedAt: isBothCompleted ? new Date() : (candidate.stage5?.completedAt || null),
      };
      candidate.videoUrl = fileUrl;
      candidate.markModified("stage5");

      if (isBothCompleted) {
        if (!candidate.completedStages.includes(5)) {
          candidate.completedStages.push(5);
        }
      }

      await candidate.save();

      const scoring = calculateVerificationScore(candidate.completedStages, candidate);
      res.json({
        success: true,
        message: `AI Video Interview submitted! Communication Score: ${evaluation.overallScore}%`,
        evaluation,
        videoUrl: fileUrl,
        candidate,
        ...scoring,
      });
    } catch (err) {
      logger.error(`AI Video Assessment error: ${err.message}`);
      res.status(500).json({ message: err.message || "Failed to process AI Video Assessment." });
    }
  }
);

// POST /api/candidate/ai-audio/assess - Live AI Audio Interview (voice-led,
// camera on for proctoring only from interview-start to interview-end).
// Uploads under the "video" field since the recording now carries both
// tracks; graded the same way as the video assessment, against the
// staff-configured answer key.
router.post(
  "/ai-audio/assess",
  upload.single("video"),
  handleUpload({ resourceType: "video" }),
  async (req, res) => {
    try {
      const candidate = await Candidate.findById(req.candidateId);
      if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

      if (!candidate.completedStages.includes(1)) {
        return res.status(400).json({ message: "You must complete Stage 1 before taking the Stage 5 Audio Interview." });
      }

      let qaPairs = []; // [{ questionId, question, transcript }] from the browser
      let proctorLogs = {};

      if (req.body.qaPairs) {
        try {
          qaPairs = JSON.parse(req.body.qaPairs);
        } catch (e) {
          // Malformed JSON from the client - leave the field at its default
          // ([] / {}) rather than failing the whole request over it.
        }
      }
      if (req.body.proctorLogs) {
        try {
          proctorLogs = JSON.parse(req.body.proctorLogs);
        } catch (e) {
          // Malformed JSON from the client - leave the field at its default
          // ([] / {}) rather than failing the whole request over it.
        }
      }

      const fileUrl = req.file?.fileUrl || candidate.stage5?.videoUrl;
      if (!fileUrl) {
        return res.status(400).json({ message: "No recording was received. Please re-record and submit again." });
      }

      const enrichedPairs = await enrichQaPairsWithAnswerKey(qaPairs);
      const evaluation = await evaluateAiVideoAssessment(enrichedPairs, proctorLogs);
      const selfIntroScore = evaluation.overallScore;
      const hasRealMock = Boolean(
        candidate.stage5?.mockInterviewCompleted && typeof candidate.stage5?.mockScore === "number"
      );
      const mockScore = hasRealMock ? candidate.stage5.mockScore : null;
      // Experienced candidates have no AI Mock Interview: Stage 5 is the Self-Introduction alone.
      const skipMockInterview = isExperiencedCandidate(candidate);
      const isBothCompleted = skipMockInterview ? true : (hasRealMock && mockScore !== null);
      const combinedScore = skipMockInterview ? selfIntroScore : (isBothCompleted ? Math.round((selfIntroScore + mockScore) / 2) : null);

      candidate.stage5 = {
        ...(candidate.stage5 || {}),
        interviewMode: "audio",
        videoUrl: fileUrl,
        selfIntroVideoUrl: fileUrl,
        selfIntroCompleted: true,
        qaPairs: evaluation.qaPairs || qaPairs,
        aiScore: selfIntroScore,
        selfIntroScore: selfIntroScore,
        mockInterviewCompleted: hasRealMock,
        mockScore: mockScore,
        score: combinedScore,
        overallScore: combinedScore,
        medal: combinedScore ? (combinedScore >= 85 ? "Gold" : combinedScore >= 70 ? "Silver" : combinedScore >= 50 ? "Bronze" : "Verified") : null,
        rubric: evaluation.rubric,
        clarityScore: evaluation.rubric?.clarity ?? null,
        fluencyScore: evaluation.rubric?.fluency ?? null,
        vocabScore: evaluation.rubric?.vocabularyGrammar ?? null,
        confidenceScore: evaluation.rubric?.confidenceDelivery ?? null,
        contentScore: evaluation.rubric?.contentRelevance ?? null,
        answerNotes: evaluation.answerNotes,
        feedback: evaluation.feedback,
        livenessVerified: evaluation.livenessVerified,
        proctoringDeductions: evaluation.proctoringDeductions,
        skipped: false,
        completedAt: isBothCompleted ? new Date() : (candidate.stage5?.completedAt || null),
      };
      candidate.markModified("stage5");

      if (isBothCompleted) {
        if (!candidate.completedStages.includes(5)) {
          candidate.completedStages.push(5);
        }
      }

      await candidate.save();

      const scoring = calculateVerificationScore(candidate.completedStages, candidate);
      res.json({
        success: true,
        message: `AI Audio Interview submitted! Communication Score: ${evaluation.overallScore}%`,
        evaluation,
        videoUrl: fileUrl,
        candidate,
        ...scoring,
      });
    } catch (err) {
      logger.error(`AI Audio Interview assessment error: ${err.message}`);
      res.status(500).json({ message: err.message || "Failed to process AI Audio Interview." });
    }
  }
);

// ---------------------------------------------------------------------------
// Live AI Technical Mock Interview ("Messi") - Stage 8 Track's optional
// practice tool (frontend/src/components/ClaudeMockInterviewBot.jsx). A full
// live, voice-led, dynamically-generated 5-question interview with natural
// follow-ups - replaces the old shuffle-and-compare bot that used to live at
// /claude-mock-interview and /claude-compare-answer above.
//
// Session state is persisted at candidate.stage8.aiInterview (same
// loosely-typed-Mixed convention every other stage already uses) so a
// browser refresh recovers mid-interview instead of losing progress, and so
// Stage8Track's "Interview Completed / View Result / Retake" card has
// something to read on load. mockScore/mockInterviewCompleted on stage8
// itself are still set on completion, unchanged, so Stage8Track.jsx's
// existing submit payload keeps working exactly as it does today.
// ---------------------------------------------------------------------------

// buildFreshAiInterviewSession / finalizeAiInterviewSession now live in
// ../utils/aiInterviewSession.js (imported above) so the Vapi Custom LLM
// webhook route (routes/vapiInterview.js) can build/finalize sessions the
// exact same way as the routes below, instead of duplicating this logic.

// GET /api/candidate/ai-interview/state - current/last AI Interview session,
// for resume-on-refresh and for the Stage 8 "Interview Completed" card.
router.get("/ai-interview/state", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

    res.json({ session: candidate.stage8?.aiInterview || { status: "NOT_STARTED" } });
  } catch (err) {
    logger.error(`AI Interview state fetch error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to load AI Interview session." });
  }
});

// POST /api/candidate/ai-interview/start - generates (or resumes) a session.
// body: { retake?: boolean } - retake explicitly discards a COMPLETED/STOPPED
// session and starts a fresh one; otherwise an IN_PROGRESS session is simply
// handed back rather than regenerated out from under the candidate.
router.post("/ai-interview/start", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });
    if (!candidate.completedStages.includes(1)) {
      return res.status(400).json({ message: "You must complete Stage 1 before starting the AI Interview." });
    }
    // Experienced candidates have no AI Mock Interview (their Stage 5 is the self-introduction alone).
    if (isExperiencedCandidate(candidate)) {
      return res.status(403).json({ message: "Experienced candidates don't take the AI mock interview." });
    }

    const existing = candidate.stage8?.aiInterview;
    const retake = Boolean(req.body?.retake);

    if (existing && existing.status === "IN_PROGRESS" && !retake) {
      const currentQ = existing.questions[existing.currentQuestionIndex];
      return res.json({
        session: existing,
        messiReply: `Welcome back - let's pick up where we left off. Question ${existing.currentQuestionIndex + 1} of ${existing.questions.length}: ${currentQ?.question || ""}`,
      });
    }

    if (existing && (existing.status === "COMPLETED" || existing.status === "STOPPED") && !retake) {
      return res.json({
        session: existing,
        messiReply: `You have completed this interview with an overall score of ${existing.result?.overallScore ?? 0}/100.`,
      });
    }

    const session = await buildFreshAiInterviewSession(candidate);
    candidate.stage8 = { ...(candidate.stage8 || {}), aiInterview: session };
    candidate.markModified("stage8");
    await candidate.save();

    const firstQ = session.questions[0];
    const totalCount = session.questions.length;
    const messiReply = `Hi ${session.candidateName}! Welcome to your AI Mock Interview. I'm Jessy, your AI interviewer today, and I'll ask you ${totalCount} question${totalCount === 1 ? "" : "s"} from our interview bank. Let's begin with our first question:\n\n${firstQ?.question || ""}`;

    res.json({ session, messiReply });
  } catch (err) {
    logger.error(`AI Interview start error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to start AI Interview." });
  }
});

// POST /api/candidate/ai-interview/turn - body: { candidateUtterance, proctorLogs? }
// Processes one candidate utterance (typed or transcribed) and returns
// Messi's reply plus the updated interview state.
router.post("/ai-interview/turn", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

    const session = candidate.stage8?.aiInterview;
    if (!session || session.status !== "IN_PROGRESS") {
      return res.status(400).json({ message: "No active AI Interview session. Start a new one first." });
    }

    if (req.body?.proctorLogs && typeof req.body.proctorLogs === "object") {
      session.proctorLogs = {
        ...(session.proctorLogs || {}),
        tabSwitches: Number(req.body.proctorLogs.tabSwitches) || session.proctorLogs?.tabSwitches || 0,
        focusLosses: Number(req.body.proctorLogs.focusLosses) || session.proctorLogs?.focusLosses || 0,
      };
    }

    const utterance = String(req.body?.candidateUtterance || "").trim();

    // Guard against stale turn submissions (e.g., if voice already advanced this question)
    if (
      req.body?.expectedQuestionIndex !== undefined &&
      Number(req.body.expectedQuestionIndex) !== session.currentQuestionIndex
    ) {
      const interviewEnded = session.status === "COMPLETED";
      return res.json({
        messiReply: "Question already answered — continuing.",
        nextQuestion: interviewEnded ? null : session.questions[session.currentQuestionIndex],
        progress: { index: session.currentQuestionIndex, total: session.questions.length },
        interviewEnded,
        result: session.result || null,
        session,
      });
    }

    // Guard against duplicate question records
    const alreadyRecorded = session.questionRecords?.some((r) => r.index === session.currentQuestionIndex);
    if (alreadyRecorded) {
      const interviewEnded = session.status === "COMPLETED";
      return res.json({
        messiReply: "Question already recorded — continuing.",
        nextQuestion: interviewEnded ? null : session.questions[session.currentQuestionIndex],
        progress: { index: session.currentQuestionIndex, total: session.questions.length },
        interviewEnded,
        result: session.result || null,
        session,
      });
    }

    const currentIndex = session.currentQuestionIndex;
    const currentQuestion = session.questions[currentIndex];

    const turnResult = await getMessiTurn({ session, candidateUtterance: utterance });

    session.turns.push({
      questionIndex: currentIndex,
      questionText: currentQuestion.question,
      candidateAnswer: utterance,
      intent: turnResult.intent,
      evaluation: turnResult.evaluation,
      score: turnResult.score,
      messiReply: turnResult.messiReply,
      isFollowUp: false,
      flags: turnResult.evaluation === "no_answer" && utterance ? ["very_short_answer"] : [],
      timestamp: new Date(),
    });

    let interviewEnded = false;

    // Per the AI Mock Interview requirements, the candidate cannot manually
    // finish before all 5 questions are answered - a "stop"/"end interview"
    // utterance is acknowledged (see claudeInterview.js's messiReply for
    // that intent) but, like hint/repeat/clarify, does NOT end the session
    // or advance past the current question.
    if (["hint", "repeat", "clarify", "stop"].includes(turnResult.intent)) {
      // Repeat/hint/clarify/stop current question - no advance, no end.
    } else {
      // Record result for this question
      session.questionRecords.push({
        index: currentIndex,
        topic: currentQuestion.topic || ["Introduction", "Education", "Skills", "Projects", "Career Goals"][currentIndex] || `Topic ${currentIndex + 1}`,
        question: currentQuestion.question,
        correctAnswer: currentQuestion.correctAnswer || "",
        expectedConcepts: currentQuestion.expectedConcepts,
        keywords: currentQuestion.keywords || [],
        candidateAnswer: utterance,
        evaluation: turnResult.evaluation,
        score: turnResult.score,
        missingConcepts: turnResult.missingConcepts,
        matchedKeywords: turnResult.matchedKeywords || [],
        missingKeywords: turnResult.missingKeywords || [],
        keywordMatchCount: Number.isFinite(turnResult.keywordMatchCount) ? turnResult.keywordMatchCount : 0,
        totalKeywords: turnResult.totalKeywords || (currentQuestion.keywords || []).length || 3,
        followUp: null,
      });

      // Auto-submit: once the 5th question has been answered, the
      // interview completes on its own - there is no other way to finish.
      if (currentIndex >= session.questions.length - 1) {
        interviewEnded = true;
      } else {
        session.currentQuestionIndex = currentIndex + 1;
        session.followUpCountForCurrent = 0;
      }
    }

    let result = null;
    if (interviewEnded) {
      result = await finalizeAiInterviewSession(candidate, session, "COMPLETED");
    } else {
      candidate.stage8 = { ...(candidate.stage8 || {}), aiInterview: session };
      candidate.markModified("stage8");
    }
    await candidate.save();

    res.json({
      messiReply: turnResult.messiReply,
      nextQuestion: interviewEnded ? null : session.questions[session.currentQuestionIndex],
      progress: { index: session.currentQuestionIndex, total: session.questions.length },
      interviewEnded,
      result,
      session,
    });
  } catch (err) {
    logger.error(`AI Interview turn error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to process AI Interview turn." });
  }
});

// POST /api/candidate/ai-interview/end - safety-valve finalize path, used
// only if a session somehow reaches the last question without /turn having
// auto-finalized it already. Per the AI Mock Interview requirements, the
// candidate can NOT manually finish before all 5 questions are answered -
// this route rejects any attempt to end early instead of offering an
// early-exit "End Interview" button.
router.post("/ai-interview/end", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

    const session = candidate.stage8?.aiInterview;
    if (!session || session.status !== "IN_PROGRESS") {
      return res.status(400).json({ message: "No active AI Interview session to end." });
    }

    const totalQuestions = session.questions?.length || 5;
    if ((session.questionRecords?.length || 0) < totalQuestions) {
      return res.status(400).json({
        message: `You must complete all ${totalQuestions} questions before the AI Mock Interview can be finished. ${session.questionRecords?.length || 0}/${totalQuestions} answered so far.`,
      });
    }

    if (req.body?.proctorLogs && typeof req.body.proctorLogs === "object") {
      session.proctorLogs = {
        ...(session.proctorLogs || {}),
        tabSwitches: Number(req.body.proctorLogs.tabSwitches) || session.proctorLogs?.tabSwitches || 0,
        focusLosses: Number(req.body.proctorLogs.focusLosses) || session.proctorLogs?.focusLosses || 0,
      };
    }

    const result = await finalizeAiInterviewSession(candidate, session, "COMPLETED");
    await candidate.save();

    res.json({ session, result });
  } catch (err) {
    logger.error(`AI Interview end error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to end AI Interview." });
  }
});

// POST /api/candidate/ai-interview/proctor-event - body: { type }
// The browser reports one event per violation episode (someone else in the frame, movement behind the
// candidate, face missing, looking away, tab switch). Counts are stored with the session for the report; once
// the serious ones (extra people, background movement) reach the limit the interview is ended.
router.post("/ai-interview/proctor-event", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });
    const session = candidate.stage8?.aiInterview;
    if (!session || session.status !== "IN_PROGRESS") return res.status(400).json({ message: "No active AI Interview session." });

    const out = applyProctorEvent(session, String(req.body?.type || ""));
    if (!out.recorded) return res.status(400).json({ message: "Unknown proctoring event." });

    let result = null;
    if (out.terminate) {
      session.proctorLogs.terminated = true;
      result = await finalizeAiInterviewSession(candidate, session, "STOPPED");
      if (result) result.proctoringTerminated = true;
      candidate.stage5 = { ...(candidate.stage5 || {}), endedReason: "PROCTORING_VIOLATIONS" };
      candidate.markModified("stage5");
    } else {
      candidate.stage8 = { ...(candidate.stage8 || {}), aiInterview: session };
    }
    candidate.markModified("stage8");
    await candidate.save();
    res.json({ strikes: out.strikes, limit: out.limit, terminate: out.terminate, session: out.terminate ? candidate.stage8.aiInterview : undefined, result });
  } catch (err) {
    logger.error(`AI Interview proctor-event error: ${err.message}`);
    res.status(500).json({ message: "Could not record the proctoring event." });
  }
});

// POST /api/candidate/ai-interview/proctored-submit - Submits proctored mock interview video & telemetry (used on finish or tab-switch auto-submit)
router.post(
  "/ai-interview/proctored-submit",
  upload.single("video"),
  handleUpload({ resourceType: "video" }),
  async (req, res) => {
    try {
      const candidate = await Candidate.findById(req.candidateId);
      if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

      const fileUrl = req.file?.fileUrl || req.body?.videoUrl || null;
      let proctorLogs = {};
      try {
        if (typeof req.body?.proctorLogs === "string") {
          proctorLogs = JSON.parse(req.body.proctorLogs);
        } else if (typeof req.body?.proctorLogs === "object") {
          proctorLogs = req.body.proctorLogs;
        }
      } catch (_err) {
        // Fallback to empty object if proctorLogs is malformed
      }

      const status = req.body?.status || (proctorLogs.tabSwitches > 0 ? "TERMINATED_TAB_SWITCH" : "COMPLETED");
      const isTabSwitch = status === "TERMINATED_TAB_SWITCH" || Boolean(proctorLogs.tabSwitches > 0);

      // Evaluate score directly against database correct answers
      let evaluatedScore = 0;
      let breakdown = [];

      if (!isTabSwitch) {
        // 1. Check if an evaluated score is in the active session
        const sessionScore = candidate.stage8?.aiInterview?.result?.overallScore;
        const requestedScore = Number(req.body?.score);

        if (typeof sessionScore === "number" && !isNaN(sessionScore) && sessionScore > 0) {
          evaluatedScore = sessionScore;
        } else if (req.body?.qaPairs) {
          // If candidate answers were submitted as qaPairs, evaluate against database answers
          let qaPairs = [];
          try {
            qaPairs = typeof req.body.qaPairs === "string" ? JSON.parse(req.body.qaPairs) : req.body.qaPairs;
          } catch (_err) {
            // Fallback to empty array if qaPairs is malformed
          }
          if (Array.isArray(qaPairs) && qaPairs.length > 0) {
            const enrichedPairs = await enrichQaPairsWithAnswerKey(qaPairs);
            let totalPoints = 0;
            const maxPoints = enrichedPairs.length * 10;
            breakdown = enrichedPairs.map((p, idx) => {
              const evalRes = computeHeuristicAnswerEvaluation(p.transcript || "", p.correctAnswer || "", []);
              totalPoints += evalRes.score;
              return {
                index: idx,
                question: p.question,
                correctAnswer: p.correctAnswer,
                candidateAnswer: p.transcript,
                score: evalRes.score,
                evaluation: evalRes.evaluation,
                feedback: evalRes.feedback,
              };
            });
            evaluatedScore = maxPoints > 0 ? Math.round((totalPoints / maxPoints) * 100) : 75;
          }
        } else if (!isNaN(requestedScore) && requestedScore >= 0) {
          evaluatedScore = requestedScore;
        } else {
          evaluatedScore = 75;
        }
      }

      const finalScore = isTabSwitch ? 0 : evaluatedScore;
      const integrityScore = Number(req.body?.integrityScore) || (isTabSwitch ? 0 : 95);

      const parsedQaPairs = breakdown.length > 0
        ? breakdown
        : (req.body?.qaPairs ? (typeof req.body.qaPairs === "string" ? JSON.parse(req.body.qaPairs) : req.body.qaPairs) : []);

      const selfIntroScore = typeof candidate.stage5?.aiScore === "number" ? candidate.stage5.aiScore : null;
      const combinedScore = selfIntroScore !== null ? Math.round((selfIntroScore + finalScore) / 2) : finalScore;

      // 1. Update Candidate Stage 5 record
      candidate.stage5 = {
        ...(candidate.stage5 || {}),
        mockInterviewCompleted: status === "COMPLETED" || status === "STOPPED",
        status: isTabSwitch ? "TERMINATED_TAB_SWITCH" : (status === "STOPPED" ? "STOPPED" : "COMPLETED"),
        endedEarly: status === "STOPPED",
        endedReason: status === "STOPPED" ? "USER_ENDED" : (isTabSwitch ? "TAB_SWITCH" : null),
        mockScore: finalScore,
        score: combinedScore,
        overallScore: combinedScore,
        medal: combinedScore >= 85 ? "Gold" : combinedScore >= 70 ? "Silver" : combinedScore >= 50 ? "Bronze" : "Verified",
        integrityScore: integrityScore,
        qaPairs: parsedQaPairs.length > 0 ? parsedQaPairs : (candidate.stage5?.qaPairs || []),
        proctorLogs: {
          ...proctorLogs,
          tabSwitches: proctorLogs.tabSwitches || (isTabSwitch ? 1 : 0),
          terminatedDueToTabSwitch: isTabSwitch,
        },
        terminatedDueToTabSwitch: isTabSwitch,
        proctoredInterviewVideoUrl: fileUrl || candidate.stage5?.proctoredInterviewVideoUrl || null,
        selfIntroVideoUrl: candidate.stage5?.selfIntroVideoUrl || candidate.stage5?.videoUrl || null,
        videoUrl: candidate.stage5?.selfIntroVideoUrl || candidate.stage5?.videoUrl || fileUrl || null,
        updatedAt: new Date(),
      };

      if (!candidate.videoUrl && fileUrl) {
        candidate.videoUrl = fileUrl;
      }

      // 2. Sync to Stage 8 / AI Interview session history for staff audit
      candidate.stage8 = {
        ...(candidate.stage8 || {}),
        aiInterview: {
          status: isTabSwitch ? "TERMINATED_TAB_SWITCH" : (status === "STOPPED" ? "STOPPED" : "COMPLETED"),
          endedAt: new Date(),
          completedAt: new Date(),
          videoUrl: fileUrl || candidate.stage5?.videoUrl || null,
          proctorLogs: {
            ...proctorLogs,
            tabSwitches: proctorLogs.tabSwitches || (isTabSwitch ? 1 : 0),
            terminatedDueToTabSwitch: isTabSwitch,
          },
          result: {
            overallScore: finalScore,
            integrityScore: integrityScore,
            questionBreakdown: breakdown.length ? breakdown : candidate.stage8?.aiInterview?.result?.questionBreakdown,
            summary: isTabSwitch
              ? "Interview auto-terminated due to candidate browser tab switch violation."
              : "Candidate completed full AI proctored mock interview.",
          },
        },
        mockScore: finalScore,
        mockInterviewCompleted: status === "COMPLETED",
        skipped: status === "COMPLETED" ? false : Boolean(candidate.stage5?.skipped),
      };

      if (status === "COMPLETED" && candidate.stage5.selfIntroCompleted) {
        if (!candidate.completedStages.includes(5)) candidate.completedStages.push(5);
      } else if (isTabSwitch) {
        candidate.completedStages = (candidate.completedStages || []).filter((s) => s !== 5);
      }

      candidate.markModified("stage5");
      candidate.markModified("stage8");
      candidate.markModified("completedStages");
      await candidate.save();

      logger.info(`Candidate ${candidate.email} proctored interview saved. Status: ${status}, Video: ${fileUrl ? "Uploaded" : "None"}`);

      res.json({
        success: true,
        status,
        score: finalScore,
        integrityScore,
        videoUrl: fileUrl,
        candidate,
      });
    } catch (err) {
      logger.error(`AI Interview proctored-submit error: ${err.message}`);
      res.status(500).json({ message: "Failed to submit proctored mock interview." });
    }
  }
);

// POST /api/candidate/upload/video - Stage 5 video introduction (Cloudinary / Local disk)
router.post(
  "/upload/video",
  upload.single("video"),
  handleUpload({ resourceType: "video" }),
  async (req, res) => {
    if (!req.file) return res.status(400).json({ message: "No file uploaded." });

    const candidate = await Candidate.findById(req.candidateId);
    if (candidate && !candidate.completedStages.includes(1)) {
      return res.status(400).json({ message: "You must complete Stage 1 before uploading Stage 5 video." });
    }

    const fileUrl = req.file.fileUrl;

    candidate.stage5 = { ...(candidate.stage5 || {}), videoUrl: fileUrl, skipped: false };
    if (!candidate.completedStages.includes(5)) candidate.completedStages.push(5);
    await candidate.save();

    res.json({ videoUrl: fileUrl, candidate });
  }
);

// GET /api/candidate/vault - Fetch candidate's complete document vault
router.get("/vault", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    let vault = Array.isArray(candidate.documentVault) ? [...candidate.documentVault] : [];

    // Drop the legacy duplicate "Talentera Verified Resume (<template>)" card - it
    // duplicated the "Stage 07 - Verified Resume" card built further below from
    // stage7 data. Filtering here (rather than only when Stage 07 next saves) clears
    // it immediately for candidates whose vault already has the stale record.
    vault = vault.filter((d) => d.id !== "verified_resume_stage7");

    // 1. Stage 1: ID Proofs & Uploaded Resume
    if (candidate.stage1?.idProofUrl && !vault.some(d => d.docUrl === candidate.stage1.idProofUrl || d.id === 's1_id_proof')) {
      vault.push({
        id: "s1_id_proof",
        title: candidate.stage1.idDocType ? `${candidate.stage1.idDocType} Proof` : "Government ID Proof",
        docType: "Government ID Proof",
        docUrl: candidate.stage1.idProofUrl,
        docName: candidate.stage1.idDocName || "Govt_ID_Proof.pdf",
        uploadedAt: candidate.stage1.verifiedAt || candidate.updatedAt || new Date().toISOString(),
        status: candidate.stage1.aadhaarVerified || candidate.stage1.idVerified ? "verified" : "pending",
        verified: !!(candidate.stage1.aadhaarVerified || candidate.stage1.idVerified),
        stage: "Stage 01 · Identity",
      });
    }

    if (candidate.stage1?.degreeCertUrl && !vault.some(d => d.docUrl === candidate.stage1.degreeCertUrl || d.id === 's1_degree_cert')) {
      vault.push({
        id: "s1_degree_cert",
        title: candidate.stage1.degreeName ? `${candidate.stage1.degreeName} Degree Certificate` : "University Degree Certificate",
        docType: "Degree Certificate / Diploma",
        docUrl: candidate.stage1.degreeCertUrl,
        docName: candidate.stage1.degreeDocName || "Degree_Certificate.pdf",
        uploadedAt: candidate.updatedAt || new Date().toISOString(),
        status: "verified",
        verified: true,
        stage: "Stage 01 · Education",
      });
    }

    // 2. Stage 2: Training / Academy Certificate - listed only when a file really was uploaded.
    // (Naming a course in Stage 2, or choosing Non-Trained, is not a certificate.)
    const trainingDocUrl = candidate.stage2?.docUrl || candidate.stage2?.certificateUrl || candidate.stage2?.certDocUrl;
    if (trainingDocUrl && !vault.some(d => d.docUrl === trainingDocUrl || d.id === 's2_training_doc')) {
      vault.push({
        id: "s2_training_doc",
        title: candidate.stage2.course ? `${candidate.stage2.course} — Training Certificate` : "Academy Training Certificate",
        docType: "Training Institute Completion Certificate",
        docUrl: trainingDocUrl,
        docName: candidate.stage2.docName || candidate.stage2.certDocName || "Training_Completion_Certificate.pdf",
        institute: candidate.stage2.academyName || "Healthcare Academy",
        uploadedAt: candidate.stage2.completionDate || candidate.updatedAt || new Date().toISOString(),
        status: "verified",
        verified: true,
        stage: "Stage 02 · Training Foundation",
      });
    }

    // 3. Stage 3: Professional Certifications (AAPC / AHIMA)
    if (candidate.stage3?.docUrl && !vault.some(d => d.docUrl === candidate.stage3.docUrl)) {
      vault.push({
        id: "s3_cert_doc",
        title: candidate.stage3.certName || "Certification Certificate",
        docType: "AAPC / Professional Certification",
        docUrl: candidate.stage3.docUrl,
        docName: candidate.stage3.docName || "certification.pdf",
        uploadedAt: candidate.stage3.certVerifiedAt || candidate.updatedAt || new Date().toISOString(),
        status: candidate.stage3.certStatus || "verified",
        verified: candidate.stage3.certStatus === "verified" || true,
        stage: "Stage 03 · Certification",
      });
    }

    const s3Certs = Array.isArray(candidate.stage3?.certifications) && candidate.stage3.certifications.length > 0
      ? candidate.stage3.certifications
      : (candidate.stage3?.certCode && candidate.stage3?.memberId ? [candidate.stage3] : []);

    s3Certs.forEach((cert, idx) => {
      const cCode = cert.code || cert.certCode || "CPC";
      const cName = cert.name || cert.certName || "Certified Professional Coder";
      const cBody = cert.body || cert.issuingBody || "AAPC";
      const cMemberId = cert.memberId || "";
      const certDocId = `cert_${cCode.toLowerCase()}_${cMemberId || idx}`;

      const alreadyInVault = vault.some((d) =>
        d.id === certDocId ||
        (d.code === cCode && (cMemberId ? d.memberId === cMemberId : true)) ||
        (d.title && d.title.includes(cCode) && (cMemberId ? d.title.includes(cMemberId) : true))
      );

      if (!alreadyInVault) {
        vault.push({
          id: certDocId,
          title: `${cBody.toUpperCase()} ${cCode} — ${cName}${cMemberId ? ` (ID: ${cMemberId})` : ""}`,
          docType: "AAPC / Professional Certification",
          docUrl: cert.docUrl || candidate.stage3?.docUrl || null,
          docName: cert.docName || candidate.stage3?.docName || `${cCode}_Certificate.pdf`,
          memberId: cMemberId,
          code: cCode,
          body: cBody,
          issueDate: cert.issueDate || cert.issueYear || "",
          expiryDate: cert.expiryDate || cert.expiryYear || "",
          uploadedAt: cert.uploadedAt || candidate.stage3?.certVerifiedAt || candidate.updatedAt || new Date().toISOString(),
          status: candidate.stage3?.certStatus === "verified" ? "verified" : (cert.status || "API-Verified"),
          verified: true,
          stage: "Stage 03 · Certification",
          isRegisteredCert: true,
        });
      }
    });

    // 4. Stage 4: Verified Assessment Certificate
    if (candidate.stage4?.score !== undefined || candidate.stage4?.passed) {
      if (!vault.some(d => d.id === 's4_assessment_cert')) {
        vault.push({
          id: "s4_assessment_cert",
          title: `Talentera Verified Medical Coding Assessment (${candidate.stage4?.medal || 'Verified'} Tier · Score ${candidate.stage4?.score || 85}%)`,
          docType: "Verified Assessment Certificate",
          docUrl: candidate.stage4?.reportUrl || null,
          docName: "Talentera_Assessment_Report.pdf",
          score: candidate.stage4?.score || 85,
          percentile: candidate.stage4?.percentile || 92,
          medal: candidate.stage4?.medal || "Gold",
          uploadedAt: candidate.stage4?.completedAt || candidate.updatedAt || new Date().toISOString(),
          status: "verified",
          verified: true,
          stage: "Stage 04 · Assessment",
          isAssessmentProof: true,
        });
      }
    }

    // 5. Stage 5: Video Pitch & Communication Proof
    if (candidate.stage5?.videoUrl || candidate.stage5?.overallScore) {
      if (!vault.some(d => d.id === 's5_video_proof')) {
        vault.push({
          id: "s5_video_proof",
          title: `Verified Video Pitch & Communication Assessment (Score ${candidate.stage5?.overallScore || 90}/100)`,
          docType: "Video Pitch & Media",
          docUrl: candidate.stage5?.videoUrl || null,
          docName: "Candidate_Video_Pitch.mp4",
          uploadedAt: candidate.stage5?.submittedAt || candidate.updatedAt || new Date().toISOString(),
          status: "verified",
          verified: true,
          stage: "Stage 05 · Video Pitch",
          isVideoProof: true,
        });
      }
    }

    // 6. Stage 7 / Master Resume
    if (candidate.resumeUrl || candidate.stage7?.resumeUrl || candidate.resumeFileName) {
      const rUrl = candidate.resumeUrl || candidate.stage7?.resumeUrl;
      const rName = candidate.resumeFileName || candidate.stage7?.resumeFileName || "Candidate_Resume.pdf";
      if (!vault.some(d => d.id === 's7_master_resume' || d.docUrl === rUrl)) {
        vault.push({
          id: "s7_master_resume",
          title: "Talentera Verified Master Resume",
          docType: "Resume / CV",
          docUrl: rUrl,
          docName: rName,
          uploadedAt: candidate.stage7?.updatedAt || candidate.updatedAt || new Date().toISOString(),
          status: "verified",
          verified: true,
          stage: "Stage 07 · Verified Resume",
          isMasterResume: true,
        });
      }
    }

    // 7. Stage 8: Experience & Employment Letters
    if (candidate.stage8?.offerLetterUrl && !vault.some(d => d.docUrl === candidate.stage8.offerLetterUrl)) {
      vault.push({
        id: "s8_offer_letter",
        title: "Company Offer / Appointment Letter",
        docType: "Experience / Relieving Letter",
        docUrl: candidate.stage8.offerLetterUrl,
        docName: "Offer_Letter.pdf",
        uploadedAt: candidate.updatedAt || new Date().toISOString(),
        status: "verified",
        verified: true,
        stage: "Stage 08 · Track",
      });
    }

    // 8. General candidate.documents if any
    if (Array.isArray(candidate.documents)) {
      candidate.documents.forEach((d, idx) => {
        if (!vault.some(v => v.id === (d.id || `gen_doc_${idx}`) || (d.docUrl && v.docUrl === d.docUrl))) {
          vault.push({
            id: d.id || `gen_doc_${idx}`,
            title: d.title || d.docName || `Document #${idx + 1}`,
            docType: d.docType || "Document Proof",
            docUrl: d.docUrl || d.url || null,
            docName: d.docName || d.name || "document.pdf",
            uploadedAt: d.uploadedAt || new Date().toISOString(),
            status: d.verified ? "verified" : (d.status || "pending"),
            verified: !!d.verified,
          });
        }
      });
    }

    res.json({
      success: true,
      documentVault: vault,
      documents: vault,
      vault: vault,
      candidate,
    });
  } catch (err) {
    logger.error(`Fetch vault error: ${err.message}`);
    res.status(500).json({ message: "Failed to retrieve document vault." });
  }
});

// POST /api/candidate/upload/vault-doc - Upload and persist a document directly into the candidate's vault
router.post(
  "/upload/vault-doc",
  upload.single("doc"),
  handleUpload({ resourceType: "auto" }),
  async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ message: "No file uploaded." });
      const fileUrl = req.file.fileUrl;

      const candidate = await Candidate.findById(req.candidateId);
      if (!candidate) return res.status(404).json({ message: "Candidate not found." });

      const docItem = {
        id: `doc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        title: req.body.title || req.file.originalname.replace(/\.[^/.]+$/, ""),
        docType: req.body.docType || "Professional Certification",
        docUrl: fileUrl,
        docName: req.file.originalname,
        fileSize: req.file.size || 0,
        mimetype: req.file.mimetype || "application/octet-stream",
        uploadedAt: new Date().toISOString(),
        status: "verified",
        verified: true,
        issueDate: req.body.issueDate || "",
        expiryDate: req.body.expiryDate || "",
      };
      // Educational documents: shown to a company only after shortlisting / at the HR round.
      const isEdu = EDU_TYPES.includes(docItem.docType);
      if (isEdu) {
        docItem.isEducationDoc = true;
        docItem.status = "uploaded";
        docItem.verified = false;
        docItem.stage = "Education";
      }

      // One marks memo per level: a new upload replaces the earlier one.
      const existingVault = (Array.isArray(candidate.documentVault) ? candidate.documentVault : [])
        .filter((d) => d.id !== "verified_resume_stage7")
        .filter((d) => !(isEdu && docItem.docType !== "Other Educational Document" && d.docType === docItem.docType));
      candidate.documentVault = [docItem, ...existingVault];

      // If this was an AAPC or professional certification, link onto stage 3
      if (req.body.docType?.includes("Certification") || req.body.stageId === "3") {
        candidate.stage3 = {
          ...(candidate.stage3 || {}),
          docUrl: fileUrl,
          docName: req.file.originalname,
        };
        candidate.markModified("stage3");
      }

      candidate.markModified("documentVault");
      await candidate.save();

      res.json({
        success: true,
        message: "Document uploaded to vault successfully!",
        docItem,
        documentVault: candidate.documentVault,
        candidate,
      });
    } catch (err) {
      logger.error(`Document vault upload error: ${err.message}`);
      res.status(500).json({ message: "Failed to upload document." });
    }
  }
);

// DELETE /api/candidate/vault/document/:docId - Remove a document from the vault
router.delete("/vault/document/:docId", async (req, res) => {
  try {
    const { docId } = req.params;
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const currentVault = Array.isArray(candidate.documentVault) ? candidate.documentVault : [];
    candidate.documentVault = currentVault.filter(
      (d) => d.id !== docId && d._id?.toString() !== docId && d.docUrl !== docId && d.id !== "verified_resume_stage7"
    );

    candidate.markModified("documentVault");
    await candidate.save();

    res.json({
      success: true,
      message: "Document removed from vault.",
      documentVault: candidate.documentVault,
      candidate,
    });
  } catch (err) {
    logger.error(`Delete vault document error: ${err.message}`);
    res.status(500).json({ message: "Failed to remove document." });
  }
});

// POST /api/candidate/upload/doc/:n - generic per-stage document upload (Cloudinary / Local disk)
router.post(
  "/upload/doc/:n",
  upload.single("doc"),
  handleUpload({ resourceType: "auto" }),
  async (req, res) => {
    const stageNum = Number(req.params.n);
    if (!VALID_STAGES.includes(stageNum)) {
      return res.status(400).json({ message: "Invalid stage number." });
    }
    if (!req.file) return res.status(400).json({ message: "No file uploaded." });

    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Not found." });

    if (stageNum > 1 && !candidate.completedStages.includes(1)) {
      return res.status(400).json({ message: "You must complete Stage 1 before uploading documents for higher stages." });
    }

    const fileUrl = req.file.fileUrl;
    const key = `stage${stageNum}`;
    candidate[key] = { ...(candidate[key] || {}), docUrl: fileUrl, docName: req.file.originalname };
    await candidate.save();

    res.json({ docUrl: fileUrl, docName: req.file.originalname, candidate });
  }
);

// Lightweight in-memory rate limit for the AI career objective generator - a
// handful of candidate-triggered Claude API calls per minute is expected
// usage; this just guards against accidental rapid double-clicks / retries.
const careerObjectiveHits = new Map();
function tooManyCareerObjectiveRequests(candidateId) {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxHits = 8;
  const hits = (careerObjectiveHits.get(candidateId) || []).filter((t) => now - t < windowMs);
  hits.push(now);
  careerObjectiveHits.set(candidateId, hits);
  return hits.length > maxHits;
}

// POST /api/candidate/stage7/generate-objective - AI (Claude) career objective
// + professional summary generator for the Stage 07 Resume Builder sidebar.
// Candidate supplies free-text notes about themselves/their goals; combined
// with their verified Talentera profile facts, the result is returned for
// the candidate to review and optionally insert into their Career Objective
// textarea themselves (never saved automatically).
router.post("/stage7/generate-objective", async (req, res) => {
  try {
    if (tooManyCareerObjectiveRequests(req.candidateId)) {
      return res.status(429).json({ message: "Please wait a moment before generating again." });
    }

    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Not found." });

    const candidateNotes = String(req.body?.candidateNotes || "").trim().slice(0, 800);
    const p = req.body?.profile && typeof req.body.profile === "object" ? req.body.profile : {};

    const profile = {
      fullName: candidate.stage1?.fullName || candidate.fullName || "",
      roleTitle: String(p.roleTitle || "").slice(0, 120),
      domain: String(p.domain || "").slice(0, 120),
      trainingLevel: String(p.trainingLevel || "").slice(0, 80),
      specialties: String(p.specialties || "").slice(0, 200),
      level: p.level === "experienced" ? "experienced" : "fresher",
      years: Number.isFinite(Number(p.years)) ? Number(p.years) : undefined,
      status: ["certified", "pursuing", "non-certified"].includes(p.status) ? p.status : undefined,
      certCodes: Array.isArray(p.certCodes) ? p.certCodes.map((c) => String(c || "").slice(0, 40)).slice(0, 10) : [],
      academyName: String(p.academyName || "").slice(0, 120),
      // Scores come from the saved candidate record, never from the browser, so the resume text
      // always matches what the dashboard shows (verification score out of 100 + the Stage 4 assessment).
      assessmentScore: (() => {
        const s4 = candidate.stage4 || {};
        const v = s4.foundationScore !== undefined && s4.foundationScore !== null ? s4.foundationScore : s4.score;
        return Number.isFinite(Number(v)) && v !== "" && v !== null ? Math.round(Number(v)) : undefined;
      })(),
      verificationScore: (() => {
        try { const v = calculateVerificationScore(candidate.completedStages || [], candidate).score; return Number.isFinite(Number(v)) ? Math.round(Number(v)) : undefined; } catch { return undefined; }
      })(),
      totalCharts: Number.isFinite(Number(p.totalCharts)) ? Number(p.totalCharts) : undefined,
      accuracy: Number.isFinite(Number(p.accuracy)) ? Number(p.accuracy) : undefined,
      currentCompany: String(p.currentCompany || "").slice(0, 120),
      projectDetails: String(p.projectDetails || "").slice(0, 300),
    };

    const result = await generateCareerObjective({ profile, candidateNotes });
    res.json(result);
  } catch (err) {
    logger.error(`generate-objective error: ${err.message}`);
    res.status(500).json({ message: "Could not generate a career objective right now. Please try again." });
  }
});

// GET /api/candidate/resume-data - locked, verified data the resume templates read from

router.get("/resume-data", async (req, res) => {
  const candidate = await Candidate.findById(req.candidateId);
  if (!candidate) return res.status(404).json({ message: "Not found." });

  const scoring = calculateVerificationScore(candidate.completedStages, candidate);

  res.json({
    id: candidate._id,
    email: candidate.email,
    basicInfo: candidate.stage1 || {},
    training: candidate.stage2 || {},
    certification: candidate.stage3 || {},
    assessment: candidate.stage4 || {},
    videoIntro: candidate.stage5 || {},
    liveCharts: candidate.stage6 || {},
    employmentStatus: candidate.stage8 || {},
    manualResume: candidate.manualResume || null,
    template: candidate.resumeTemplate,
    ...scoring,
  });
});

// PUT /api/candidate/manual-resume - save custom candidate-edited manual resume data
router.put("/manual-resume", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

    candidate.manualResume = req.body;
    candidate.markModified("manualResume");

    if (!candidate.completedStages.includes(7)) {
      candidate.completedStages.push(7);
    }

    await candidate.save();

    const scoring = calculateVerificationScore(candidate.completedStages, candidate);
    res.json({ success: true, candidate, ...scoring });
  } catch (err) {
    logger.error(`Save manual resume error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to save manual resume." });
  }
});

// PUT /api/candidate/other-domain-experience - fresher's optional previous work experience in other domains.
// Every field is optional and it never affects job access or the verification score.
const OTHER_DOMAIN_FIELDS = [
  "companyName", "designation", "secondaryDomain", "secondaryPreviousCurrentDomain", "secondarySpecialtyHandled",
  "secondaryUsHealthcareExperience", "secondaryDomesticInternationalProcess", "secondaryClientPayerProviderExposure",
  "secondarySoftwareToolsUsed", "secondaryYearsInDomain", "rolesResponsibilities",
];
router.put("/other-domain-experience", async (req, res) => {
  try {
    const raw = Array.isArray(req.body?.entries) ? req.body.entries.slice(0, 10) : [];
    const clean = (v) => String(v ?? "").trim().slice(0, 2000);
    const entries = raw
      .map((e) => {
        const out = {};
        OTHER_DOMAIN_FIELDS.forEach((k) => {
          const v = e?.[k];
          if (Array.isArray(v)) {
            const list = v.map(clean).filter(Boolean).slice(0, 50);
            if (list.length) out[k] = list;
          } else if (clean(v)) out[k] = clean(v);
        });
        return out;
      })
      .filter((e) => Object.keys(e).length > 0);

    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });
    candidate.otherDomainExperience = { entries, updatedAt: new Date() };
    candidate.markModified("otherDomainExperience");
    await candidate.save();
    res.json({ success: true, candidate });
  } catch (err) {
    logger.error(`Save other-domain experience error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to save previous work experience." });
  }
});

// PUT /api/candidate/resume-template - switch between 12+ verified resume templates
router.put("/resume-template", async (req, res) => {
  const { template } = req.body;
  const allowed = [
    "classic",
    "modern",
    "minimal",
    "executive",
    "creative",
    "nordic",
    "twocolumn",
    "tech",
    "elegant",
    "bold",
    "portfolio",
    "atspro",
    "monochrome",
    "blackandwhite",
  ];
  if (!allowed.includes(template)) {
    return res.status(400).json({ message: "Invalid template." });
  }
  const candidate = await Candidate.findByIdAndUpdate(
    req.candidateId,
    { resumeTemplate: template },
    { new: true }
  );
  res.json({ candidate });
});

// POST /api/candidate/apply/:jobId - candidate applies to a published company job
router.post("/apply/:jobId", async (req, res) => {
  const { jobId } = req.params;
  const { coverNote } = req.body;

  const candidate = await Candidate.findById(req.candidateId);
  if (!candidate) return res.status(404).json({ message: "Candidate not found." });

  const readiness = readinessOf(candidate);
  if (!readiness.complete) {
    return res.status(403).json({
      code: "CAREER_READINESS_REQUIRED",
      message: `Complete your Career Readiness activities (${readiness.missing.join(", ")}) in your dashboard to unlock job applications.`,
      careerReadiness: readiness,
    });
  }

  // A jobId now resolves against two possible sources: the legacy "first
  // JD" published straight off Company (jdPublished/jobId, from onboarding
  // Stage 9), or a Job document posted afterwards from the Job Posts screen
  // (see routes/company.js POST /jobs). Check the newer source first since
  // it's the one companies use once they're fully onboarded.
  let companyId = null;
  let roleTitle = "the role";
  let jobFields = {};
  const postedJob = await Job.findOne({ jobId, published: true });
  if (postedJob) {
    companyId = postedJob.companyId;
    roleTitle = postedJob.fields?.roletitle || roleTitle;
    jobFields = postedJob.fields || {};
  } else {
    const company = await Company.findOne({ jobId, jdPublished: true });
    if (company) {
      companyId = company._id;
      roleTitle = company.stage9?.roletitle || roleTitle;
      jobFields = company.stage9 || {};
    }
  }
  if (!companyId) {
    return res.status(404).json({ message: "Job posting not found or no longer active." });
  }

  try {
    const existing = await Application.findOne({ candidateId: candidate._id, jobId });
    if (existing) {
      return res.status(400).json({ message: "You have already applied for this job." });
    }

    // Freshers may only apply inside their own domain and level (same rule Browse Jobs uses to list jobs).
    const blocked = jobFit.fresherApplyBlock(candidate, jobFields);
    if (blocked) return res.status(403).json({ code: "JOB_NOT_FOR_PROFILE", message: blocked });

    const refInput = normalizeReferralInput(req.body);
    if (refInput.error) {
      return res.status(400).json({ message: refInput.error });
    }
    let priorReferralApp = null;
    if (refInput.hasInput) {
      try {
        priorReferralApp = await Application.findOne({
          candidateId: candidate._id,
          companyId,
          "referral.employeeId": { $exists: true, $ne: "" },
        });
      } catch (_) {
        priorReferralApp = null;
      }
    }
    const resolvedRef = await resolveReferralForApplication({
      companyId,
      candidateEmail: candidate.email,
      input: refInput,
      priorReferralApp,
      Employee,
    });
    if (resolvedRef.error) {
      return res.status(resolvedRef.statusCode || 400).json({ message: resolvedRef.error });
    }

    const application = await Application.create({
      candidateId: candidate._id,
      companyId,
      jobId,
      coverNote: coverNote || "",
      profileType: profileUtil.activeType(candidate),
      ...(resolvedRef.referral ? { referral: resolvedRef.referral } : {}),
    });

    // Confirmation email - previously an applicant had no proof their
    // application actually went through beyond the in-page toast. See
    // IMPROVEMENT_ROADMAP.md "No candidate-facing email notifications."
    // Best-effort: never blocks the response.
    const applyCompany = await Company.findById(companyId).select("companyName").lean();
    if (candidate.email) {
      sendTransactionalEmail({
        to: candidate.email,
        toName: candidate.stage1?.fullName,
        subject: `Application received: ${roleTitle}`,
        html: wrapEmailTemplate(
          "We've received your application",
          `<p style="color: #475569; font-size: 15px; line-height: 1.5;">Your application for <strong>${roleTitle}</strong> at <strong>${applyCompany?.companyName || "the employer"}</strong> has been submitted.</p>
           <p style="color: #64748B; font-size: 13px;">We'll email you again as soon as the employer updates your application status. You can also check progress any time from the "My Applications" tab on the Jobs page.</p>`
        ),
      }).catch((err) => logger.warn(`Application-received email failed for ${candidate.email}: ${err.message}`));
    }

    // Real "Applied" activity event for the linked academy's Live Activity
    // feed / Interviews Kanban / Batch Heatmap (see backend/utils/academyEvents.js).
    // No-ops silently for a candidate who isn't academy-linked.
    emitAcademyEvent({
      candidate,
      eventType: "applied",
      companyId,
      companyName: applyCompany?.companyName || "Talentera Employer",
      jobTitle: roleTitle,
      applicationId: application._id,
    }).catch(() => {});

    res.json({ message: "Application submitted successfully!", application });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/candidate/stage8/book-slot - Request a Live Interview Track Slot
router.post("/stage8/book-slot", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

    const { preferredDate, preferredTimeSlot, notes } = req.body;
    if (!preferredDate || !preferredTimeSlot) {
      return res.status(400).json({ message: "Preferred date and time slot are required." });
    }

    const slotData = {
      preferredDate,
      preferredTimeSlot,
      notes: notes || "",
      requestedAt: new Date(),
      status: "REQUESTED",
    };

    candidate.stage8 = {
      ...(candidate.stage8 || {}),
      scheduledSlot: `${preferredDate}, ${preferredTimeSlot}`,
      slotReservation: slotData,
    };
    candidate.markModified("stage8");
    await candidate.save();

    const candidateName = candidate.fullName || candidate.stage1?.fullName || "Candidate";
    const candidateEmail = candidate.email;
    const candidateMobile = candidate.mobile || candidate.stage1?.mobile || "Not provided";
    const candidateRole = candidate.stage1?.currentRole || candidate.stage1?.specialty || candidate.manualResume?.jobTitle || "Candidate";
    const candidateExp = candidate.stage1?.experience || "N/A";
    const candidateLocation = [candidate.stage1?.city, candidate.stage1?.state, candidate.stage1?.country].filter(Boolean).join(", ") || "N/A";
    const candidateSkills = Array.isArray(candidate.stage1?.skills) ? candidate.stage1.skills.join(", ") : (candidate.stage1?.skills || candidate.stage1?.codeSets || "N/A");
    const candidateLinkedin = candidate.stage1?.linkedin || "";
    
    const academyName = candidate.stage2?.academyName || candidate.stage2?.instituteName || "Direct / Self-Trained";
    const trainingCourse = candidate.stage2?.specialty || candidate.stage2?.courseName || candidate.stage2?.domain || "N/A";
    
    const certName = candidate.stage3?.certName || candidate.stage3?.certificationName || "Non-certified / Pending";
    const certMemberId = candidate.stage3?.memberId || "N/A";
    const certIssuingBody = candidate.stage3?.issuingBody || candidate.stage3?.body || "N/A";
    const certStatus = candidate.stage3?.certStatus || "Pending";

    const stage4Score = candidate.stage4?.foundationScore !== undefined ? `${candidate.stage4.foundationScore}%` : "Not Attempted";
    const stage5Score = candidate.stage5?.aiScore !== undefined ? `${candidate.stage5.aiScore}%` : "Not Attempted";
    const earnedPoints = candidate.score || 0;

    const replySubject = encodeURIComponent(`Confirmed: Talentera Live Interview Slot - ${preferredDate} (${preferredTimeSlot})`);
    const replyBody = encodeURIComponent(
      `Dear ${candidateName},\n\n` +
      `We are pleased to confirm your Live Interview Track slot on ${preferredDate} at ${preferredTimeSlot}.\n\n` +
      `Meeting Link: [Insert Google Meet / Zoom Link Here]\n` +
      `Interviewer: [Interviewer Name / Title]\n\n` +
      `Please ensure your camera and microphone are tested before joining.\n\n` +
      `Best regards,\n` +
      `Talentera Recruitment Operations Team`
    );
    const replyMailto = `mailto:${candidateEmail}?subject=${replySubject}&body=${replyBody}`;

    const employeeEmail = process.env.OPERATIONS_EMAIL || process.env.BREVO_SENDER_EMAIL || "branforgeagency@gmail.com";

    // 1. Send Rich Notification Email to Employee / Recruiter
    sendTransactionalEmail({
      to: employeeEmail,
      toName: "Talentera Recruitment Operations",
      subject: `[Action Required] Live Interview Slot Request: ${candidateName} (${preferredDate})`,
      html: wrapEmailTemplate(
        "Live Interview Slot Reservation Request",
        `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1E293B; line-height: 1.6;">
          <p style="font-size: 15px; margin-top: 0;">
            A candidate has requested a <strong>Stage 08 Live Interview Track</strong> appointment. Please review the verified profile details below and send a confirmation email manually.
          </p>

          <!-- Appointment Box -->
          <div style="background: #FAF5FF; border: 1.5px solid #C084FC; border-radius: 10px; padding: 16px; margin: 16px 0;">
            <div style="font-size: 12px; font-weight: 800; color: #7E22CE; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">
              Requested Appointment Slot
            </div>
            <div style="font-size: 16px; font-weight: 700; color: #581C87;">
              ${preferredDate} &nbsp;|&nbsp; ${preferredTimeSlot}
            </div>
            ${notes ? `<div style="font-size: 13px; color: #6B21A8; margin-top: 6px;"><strong>Candidate Notes:</strong> ${notes}</div>` : ""}
          </div>

          <!-- Section 1: Candidate Identity & Contact Details -->
          <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 16px; margin-bottom: 14px;">
            <div style="font-size: 13px; font-weight: 800; color: #0F172A; text-transform: uppercase; border-bottom: 1px solid #E2E8F0; padding-bottom: 6px; margin-bottom: 10px;">
              1. Candidate Contact & Identity Details
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
              <tr><td style="padding: 4px 0; font-weight: 700; width: 140px; color: #64748B;">Full Legal Name:</td><td style="font-weight: 700; color: #0F172A;">${candidateName}</td></tr>
              <tr><td style="padding: 4px 0; font-weight: 700; color: #64748B;">Candidate Email:</td><td><a href="mailto:${candidateEmail}" style="color: #2563EB; font-weight: 700; text-decoration: underline;">${candidateEmail}</a></td></tr>
              <tr><td style="padding: 4px 0; font-weight: 700; color: #64748B;">Mobile Number:</td><td style="font-weight: 600;">${candidateMobile}</td></tr>
              <tr><td style="padding: 4px 0; font-weight: 700; color: #64748B;">Location:</td><td>${candidateLocation}</td></tr>
              <tr><td style="padding: 4px 0; font-weight: 700; color: #64748B;">Target Role:</td><td style="font-weight: 600;">${candidateRole} (${candidateExp})</td></tr>
              ${candidateLinkedin ? `<tr><td style="padding: 4px 0; font-weight: 700; color: #64748B;">LinkedIn:</td><td><a href="https://${candidateLinkedin.replace(/^https?:\/\//, "")}" target="_blank" style="color: #2563EB;">${candidateLinkedin}</a></td></tr>` : ""}
              <tr><td style="padding: 4px 0; font-weight: 700; color: #64748B;">Core Skills:</td><td>${candidateSkills}</td></tr>
            </table>
          </div>

          <!-- Section 2: Training & Certification Details -->
          <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 16px; margin-bottom: 14px;">
            <div style="font-size: 13px; font-weight: 800; color: #0F172A; text-transform: uppercase; border-bottom: 1px solid #E2E8F0; padding-bottom: 6px; margin-bottom: 10px;">
              2. Training & Certification Credentials
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
              <tr><td style="padding: 4px 0; font-weight: 700; width: 140px; color: #64748B;">Academy / Institute:</td><td style="font-weight: 600;">${academyName} (${trainingCourse})</td></tr>
              <tr><td style="padding: 4px 0; font-weight: 700; color: #64748B;">Certification:</td><td style="font-weight: 600; color: #0F172A;">${certName}</td></tr>
              <tr><td style="padding: 4px 0; font-weight: 700; color: #64748B;">Member ID / Body:</td><td>${certMemberId} (${certIssuingBody}) - <span style="color: #16A34A; font-weight: 700;">Status: ${certStatus}</span></td></tr>
            </table>
          </div>

          <!-- Section 3: Assessment Performance & Scores -->
          <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 16px; margin-bottom: 20px;">
            <div style="font-size: 13px; font-weight: 800; color: #0F172A; text-transform: uppercase; border-bottom: 1px solid #E2E8F0; padding-bottom: 6px; margin-bottom: 10px;">
              3. Verification & Assessment Performance
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 13.5px;">
              <tr><td style="padding: 4px 0; font-weight: 700; width: 140px; color: #64748B;">Stage 04 Assessment:</td><td style="font-weight: 700; color: #16A34A;">${stage4Score}</td></tr>
              <tr><td style="padding: 4px 0; font-weight: 700; color: #64748B;">Stage 05 AI Video:</td><td style="font-weight: 700; color: #16A34A;">${stage5Score}</td></tr>
              <tr><td style="padding: 4px 0; font-weight: 700; color: #64748B;">Total Trust Points:</td><td style="font-weight: 800; color: #7C3AED;">${earnedPoints} pts</td></tr>
            </table>
          </div>

          <!-- Action Button for Employee -->
          <div style="text-align: center; margin: 24px 0 10px;">
            <a
              href="${replyMailto}"
              style="display: inline-block; background: #7C3AED; color: #FFFFFF; font-weight: 800; font-size: 14px; text-decoration: none; padding: 12px 28px; border-radius: 8px; box-shadow: 0 4px 12px rgba(124, 58, 237, 0.3);"
            >
              Send Confirmation Email to Candidate (${candidateEmail})
            </a>
          </div>
          <p style="text-align: center; font-size: 12px; color: #64748B; margin: 6px 0 0;">
            Clicking the button above opens a pre-composed confirmation template in your email client.
          </p>
        </div>
        `
      ),
    }).catch((err) => logger.warn(`Employee slot notification email failed: ${err.message}`));

    // 2. Send Acknowledgement Email to Candidate
    if (candidateEmail) {
      sendTransactionalEmail({
        to: candidateEmail,
        toName: candidateName,
        subject: `Live Interview Slot Request Received - ${preferredDate} (${preferredTimeSlot})`,
        html: wrapEmailTemplate(
          "Slot Reservation Request Sent",
          `
          <p style="color: #334155; font-size: 15px; line-height: 1.6;">
            Hi <strong>${candidateName}</strong>,
          </p>
          <p style="color: #475569; font-size: 14px; line-height: 1.6;">
            We have received your slot reservation request for your <strong>Live Interview Track</strong>.
          </p>
          <div style="background: #FAF5FF; border: 1px solid #E9D5FF; border-radius: 8px; padding: 14px 18px; margin: 16px 0;">
            <p style="margin: 0 0 6px; font-weight: 700; color: #6B21A8; font-size: 14px;">Requested Appointment:</p>
            <p style="margin: 0; color: #4C1D95; font-size: 14px;"><strong>${preferredDate}</strong> at <strong>${preferredTimeSlot}</strong></p>
          </div>
          <p style="color: #475569; font-size: 13px; line-height: 1.6;">
            Our recruitment operations team will review the schedule and send you a confirmation email with your interview/meeting link manually.
          </p>
          `
        ),
      }).catch((err) => logger.warn(`Candidate slot acknowledgement email failed: ${err.message}`));
    }

    res.json({
      success: true,
      message: "Slot reservation request sent successfully!",
      slotReservation: slotData,
      candidate,
    });
  } catch (err) {
    logger.error(`Slot reservation error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to submit slot reservation request." });
  }
});

// GET /api/candidate/applications - retrieve candidate's applications
router.get("/applications", async (req, res) => {
  const rawApplications = await Application.find({ candidateId: req.candidateId })
    .populate("companyId", "companyName stage9 jobId")
    .sort({ createdAt: -1 });

  // Each dashboard sees only the applications made through its own portal (?profileType=fresher|experienced).
  let visible = rawApplications;
  const wantType = ["fresher", "experienced"].includes(req.query.profileType) ? req.query.profileType : null;
  if (wantType) {
    const cand = await Candidate.findById(req.candidateId);
    const currentType = cand ? profileUtil.activeType(cand) : "fresher";
    visible = rawApplications.filter((a) => (a.profileType || currentType) === wantType);
  }

  const applications = await enrichApplications(visible);
  res.json({ applications });
});

// GET /api/candidate/notifications - retrieve candidate notifications
router.get("/notifications", async (req, res) => {
  try {
    const candidateId = req.candidateId;
    try {
      const expCand = await Candidate.findById(candidateId).select("stage8.employmentHistory").lean();
      await syncExperienceNotifications(candidateId, expCand?.stage8?.employmentHistory);
    } catch (e) { /* milestone sync is best-effort */ }
    const dbNotifications = await Notification.find({
      recipientType: "candidate",
      recipientId: String(candidateId),
    })
      .sort({ createdAt: -1 })
      .lean();

    const formattedDbNotifications = dbNotifications.map((n) => {
      let category = "admin";
      let source = n.meta?.source || "admin";
      if (
        n.meta?.source === "company" ||
        n.meta?.companyId ||
        n.type?.startsWith("application_") ||
        n.type === "interview_scheduled" ||
        n.type === "offer_received"
      ) {
        category = "company";
        source = "company";
      } else {
        category = "admin";
        source = "admin";
      }
      return {
        ...n,
        category,
        source,
        senderName:
          n.meta?.companyName ||
          n.meta?.senderName ||
          (category === "company" ? "Employer" : "Talentera Admin"),
        actionType: n.meta?.actionType || (category === "company" ? "applications" : undefined),
        actionLabel: n.meta?.actionLabel || (category === "company" ? "View Applications" : undefined),
      };
    });

    // Auto-generate notifications based on live applications & completed stages
    const candidate = await Candidate.findById(candidateId).lean();
    const rawApplications = await Application.find({ candidateId })
      .populate("companyId", "companyName")
      .sort({ createdAt: -1 })
      .lean();
    const applications = await enrichApplications(rawApplications);

    const generated = [];

    // 1. Company-driven notifications (Application lifecycle)
    for (const app of applications) {
      const companyName = app.companyName || app.companyId?.companyName || "Employer";
      const role = app.jobTitle || app.role || "Medical Coder";
      const status = app.status || "applied";

      if (status === "shortlisted") {
        generated.push({
          _id: `gen_app_${app._id}_shortlisted`,
          type: "application_shortlisted",
          category: "company",
          source: "company",
          senderName: companyName,
          title: `Shortlisted by ${companyName}!`,
          message: `Great news! Your application for "${role}" has been shortlisted. The hiring team will contact you soon.`,
          actionType: "applications",
          actionLabel: "View in Applications",
          createdAt: app.updatedAt || app.createdAt || new Date(),
          read: false,
        });
      } else if (status === "interview" || status === "interviewing") {
        generated.push({
          _id: `gen_app_${app._id}_interview`,
          type: "interview_scheduled",
          category: "company",
          source: "company",
          senderName: companyName,
          title: `Interview Scheduled with ${companyName}`,
          message: `An interview has been scheduled for your application to "${role}". Check details in your Applications tab.`,
          actionType: "applications",
          actionLabel: "View Interview",
          createdAt: app.updatedAt || app.createdAt || new Date(),
          read: false,
        });
      } else if (status === "offered" || status === "hired") {
        generated.push({
          _id: `gen_app_${app._id}_offered`,
          type: "offer_received",
          category: "company",
          source: "company",
          senderName: companyName,
          title: `Job Offer from ${companyName}!`,
          message: `Congratulations! You have received a formal offer for "${role}" at ${companyName}.`,
          actionType: "applications",
          actionLabel: "View Offer",
          createdAt: app.updatedAt || app.createdAt || new Date(),
          read: false,
        });
      } else if (status === "rejected") {
        generated.push({
          _id: `gen_app_${app._id}_rejected`,
          type: "application_update",
          category: "company",
          source: "company",
          senderName: companyName,
          title: `Application Status: ${companyName}`,
          message: `Your application for "${role}" at ${companyName} was not moved forward. Keep applying to other matching opportunities!`,
          actionType: "applications",
          actionLabel: "View Applications",
          createdAt: app.updatedAt || app.createdAt || new Date(),
          read: false,
        });
      } else {
        generated.push({
          _id: `gen_app_${app._id}_applied`,
          type: "application_submitted",
          category: "company",
          source: "company",
          senderName: companyName,
          title: `Application Sent: ${role}`,
          message: `Your application to ${companyName} for "${role}" was successfully delivered and is under employer review.`,
          actionType: "applications",
          actionLabel: "Track Status",
          createdAt: app.createdAt || new Date(),
          read: false,
        });
      }
    }

    // 2. Admin-driven audit & verification notifications ONLY
    if (candidate) {
      // Admin verification of AAPC / AHIMA credential
      if (candidate.stage3?.certStatus === "verified") {
        generated.push({
          _id: `gen_stage_3_verified`,
          type: "kyc_verified",
          category: "admin",
          source: "admin",
          senderName: "Talentera Admin",
          title: "Credential Audited & Approved",
          message: `Your ${candidate.stage3?.body?.toUpperCase() || "AAPC"} certification has been audited and approved by the Talentera Admin team (+20 points earned).`,
          actionType: "stage_3",
          actionLabel: "View Certificate",
          createdAt: candidate.stage3?.certVerifiedAt || candidate.stage3?.verifiedAt || candidate.updatedAt || new Date(),
          read: false,
        });
      } else if (candidate.stage3?.certStatus === "rejected") {
        generated.push({
          _id: `gen_stage_3_rejected`,
          type: "kyc_revision",
          category: "admin",
          source: "admin",
          senderName: "Talentera Admin",
          title: "Credential Revision Requested",
          message: `Talentera Admin audit team requested revision: ${candidate.stage3?.certRejectionReason || "Please re-upload a clear credential document."}`,
          actionType: "stage_3",
          actionLabel: "Update Certificate",
          createdAt: candidate.stage3?.updatedAt || candidate.updatedAt || new Date(),
          read: false,
        });
      }

      // Admin verification & Gold Badge awarded by Admin
      const completed = Array.isArray(candidate.completedStages) ? candidate.completedStages : [];
      if (completed.includes(8) || candidate.stage5?.verified || candidate.stage5?.verifiedBy) {
        generated.push({
          _id: `gen_admin_profile_verified`,
          type: "kyc_verified",
          category: "admin",
          source: "admin",
          senderName: "Talentera Admin",
          title: "Profile Verified & Gold Trust Badge Awarded!",
          message: "Talentera Admin has audited and verified your candidate profile. Your Gold Trust Badge is active and visible to employers.",
          actionType: "profile",
          actionLabel: "View Profile",
          createdAt: candidate.stage5?.verifiedAt || candidate.updatedAt || new Date(),
          read: false,
        });
      }

      // Admin verification of Stage 4 Assessment
      if (candidate.stage4?.staffVerified) {
        generated.push({
          _id: `gen_stage_4_staff_verified`,
          type: "assessment_passed",
          category: "admin",
          source: "admin",
          senderName: "Talentera Admin",
          title: "Assessment Audited by Admin",
          message: candidate.stage4?.staffVerificationNote
            ? `Talentera Admin verified your Stage 4 assessment: ${candidate.stage4.staffVerificationNote}`
            : "Your proctored foundation assessment has been reviewed and verified by Talentera Staff.",
          actionType: "stage_4",
          actionLabel: "View Scorecard",
          createdAt: candidate.stage4?.staffVerifiedAt || candidate.updatedAt || new Date(),
          read: false,
        });
      }
    }

    // Merge DB notifications and generated notifications
    const combined = [...formattedDbNotifications, ...generated];

    // Strictly enforce: ONLY company and admin categories are returned
    const companyAndAdminNotifications = combined.filter(
      (n) => n.category === "company" || n.category === "admin"
    );

    // Deduplicate by key if both DB and generated exist for same application status
    const seen = new Set();
    const allNotifications = [];
    for (const n of companyAndAdminNotifications) {
      const dedupKey = n.meta?.applicationId
        ? `app_${n.meta.applicationId}_${n.type}`
        : n._id;
      if (!seen.has(dedupKey)) {
        seen.add(dedupKey);
        allNotifications.push(n);
      }
    }

    // Apply candidate's persistent read tracking
    const lastReadAt = candidate?.notificationsLastReadAt
      ? new Date(candidate.notificationsLastReadAt)
      : null;
    const readIds = new Set((candidate?.readNotificationIds || []).map(String));

    allNotifications.forEach((n) => {
      if (
        readIds.has(String(n._id)) ||
        (lastReadAt && new Date(n.createdAt) <= lastReadAt)
      ) {
        n.read = true;
      }
    });

    allNotifications.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const unreadCount = allNotifications.filter((n) => !n.read).length;

    res.json({ notifications: allNotifications, unreadCount });
  } catch (err) {
    logger.error(`Candidate notifications error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch candidate notifications." });
  }
});

// POST /api/candidate/notifications/mark-read - mark all or single notification as read
router.post("/notifications/mark-read", async (req, res) => {
  try {
    const { id } = req.body || {};
    const now = new Date();

    if (id) {
      if (mongoose.Types.ObjectId.isValid(id)) {
        await Notification.updateOne(
          { _id: id, recipientType: "candidate", recipientId: String(req.candidateId) },
          { $set: { read: true } }
        );
      }
      await Candidate.findByIdAndUpdate(req.candidateId, {
        $addToSet: { readNotificationIds: String(id) },
      });
    } else {
      await Notification.updateMany(
        { recipientType: "candidate", recipientId: String(req.candidateId), read: false },
        { $set: { read: true } }
      );
      await Candidate.findByIdAndUpdate(req.candidateId, {
        $set: { notificationsLastReadAt: now },
      });
    }

    res.json({ success: true, message: "Notifications marked as read." });
  } catch (err) {
    logger.error(`Candidate mark read error: ${err.message}`);
    res.status(500).json({ message: "Failed to mark notifications as read." });
  }
});

// POST /api/candidate/retake-request - Candidate submits an assessment retake request with reason
router.post("/retake-request", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) {
      return res.status(404).json({ message: "Candidate profile not found." });
    }

    const { reason, stage = 4, assessmentType } = req.body || {};
    if (!reason || !reason.trim()) {
      return res.status(400).json({ message: "Please provide a reason for requesting a test retake." });
    }

    // Check if there is already an active PENDING request for this candidate
    const existingPending = await RetakeRequest.findOne({
      candidateId: candidate._id,
      stage,
      status: "PENDING",
    });

    if (existingPending) {
      return res.status(400).json({
        message: "You already have a pending retake request awaiting employee review.",
        request: existingPending,
      });
    }

    // Invalidate/consume any stale approved retake requests for this stage
    await RetakeRequest.updateMany(
      { candidateId: candidate._id, stage: Number(stage), status: "APPROVED" },
      { $set: { status: "COMPLETED", completedAt: new Date() } }
    );

    const candidateName = candidate.stage1?.fullName || "Candidate";
    const candidateMobile = candidate.mobile || candidate.stage1?.mobile || "";
    
    let currentScore = null;
    let videoUrl = null;
    let proctorLogs = null;
    let integrityScore = null;

    if (Number(stage) === 5) {
      currentScore = candidate.stage5?.mockScore ?? candidate.stage8?.aiInterview?.result?.overallScore ?? null;
      videoUrl = candidate.stage5?.proctoredInterviewVideoUrl || candidate.stage5?.videoUrl || candidate.stage8?.aiInterview?.videoUrl || null;
      proctorLogs = candidate.stage5?.proctorLogs || candidate.stage8?.aiInterview?.proctorLogs || null;
      integrityScore = candidate.stage5?.integrityScore ?? null;
    } else {
      currentScore = candidate.stage4?.foundationScore ?? null;
    }

    const defaultAssessmentTitle = Number(stage) === 5
      ? "Talentera AI Mock Interview (Stage 5)"
      : "Talentera AAPC / RCM Assessment (Stage 4)";

    const newRequest = await RetakeRequest.create({
      candidateId: candidate._id,
      candidateEmail: candidate.email,
      candidateName,
      candidateMobile,
      stage: Number(stage),
      assessmentType: assessmentType || defaultAssessmentTitle,
      currentScore,
      videoUrl,
      proctorLogs,
      integrityScore,
      reason: reason.trim(),
      status: "PENDING",
    });

    // Notify staff via audit/log
    logger.info(`Candidate ${candidate.email} submitted a retake request (Stage ${stage}, ID: ${newRequest._id})`);

    res.status(201).json({
      success: true,
      message: "Retake request submitted successfully! An employee will review your request.",
      request: newRequest,
    });
  } catch (err) {
    logger.error(`Submit retake request error: ${err.message}`);
    res.status(500).json({ message: "Failed to submit assessment retake request." });
  }
});

// GET /api/candidate/retake-request - Get active retake request for the candidate
router.get("/retake-request", async (req, res) => {
  try {
    const { stage = 4 } = req.query;
    const stageNum = Number(stage);
    const candidate = await Candidate.findById(req.candidateId);

    // Only look for active PENDING or APPROVED requests
    let latestRequest = await RetakeRequest.findOne({
      candidateId: req.candidateId,
      stage: stageNum,
      status: { $in: ["PENDING", "APPROVED"] },
    }).sort({ createdAt: -1 });

    if (latestRequest && latestRequest.status === "APPROVED") {
      const completedAt = stageNum === 5 ? candidate?.stage5?.completedAt : candidate?.stage4?.completedAt;
      const approvalTime = latestRequest.reviewedAt || latestRequest.updatedAt || latestRequest.createdAt;

      // If assessment was completed or auto-submitted at or after this retake was approved,
      // it means this approval has already been consumed by an attempt.
      if (completedAt && new Date(completedAt) >= new Date(approvalTime)) {
        latestRequest.status = "COMPLETED";
        latestRequest.completedAt = new Date();
        await latestRequest.save();
        latestRequest = null;
      }
    }

    const retakePolicy = stageNum === 4 ? getAssessmentRetakeStatus(candidate?.stage4 || {}) : null;

    res.json({
      request: latestRequest || null,
      retakePolicy,
    });
  } catch (err) {
    logger.error(`Get retake request error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch retake request status." });
  }
});

// POST /api/candidate/stage/4/unlock-paid-retake - Unlocks paid retake (attempt 5+)
router.post("/stage/4/unlock-paid-retake", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });

    const s4 = candidate.stage4 || {};
    const retakePolicy = getAssessmentRetakeStatus(s4);
    if (!retakePolicy.isPaid) {
      return res.status(400).json({ message: "Paid retakes are only applicable starting from Attempt 5+." });
    }

    candidate.stage4 = {
      ...s4,
      unlockedForRetake: true,
      paidRetakeUnlockedAt: new Date(),
    };
    candidate.markModified("stage4");
    await candidate.save();

    res.json({
      success: true,
      message: "Paid retake unlocked! You can now take your assessment anytime.",
      retakePolicy: getAssessmentRetakeStatus(candidate.stage4),
    });
  } catch (err) {
    logger.error(`Unlock paid retake error: ${err.message}`);
    res.status(500).json({ message: "Failed to unlock paid retake." });
  }
});

// DELETE /api/candidate/video-assessment (and POST /api/candidate/delete-video-assessment)
// Allows candidates (particularly those who edited their profile from Fresher to Experienced) to delete
// their Stage 5 Video Assessment data, mock interview recordings, and any lingering fresher Stage 4 scores.
const handleDeleteVideoAssessment = async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) {
      return res.status(404).json({ message: "Candidate profile not found." });
    }

    // Clear Stage 5 video assessment data completely
    candidate.stage5 = {
      videoUrl: null,
      introVideoUrl: null,
      selfIntroVideoUrl: null,
      mockInterviewVideoUrl: null,
      passionVideoUrl: null,
      regionalVideoUrl: null,
      selfIntroCompleted: false,
      mockInterviewCompleted: false,
      mockScore: null,
      aiScore: null,
      score: null,
      overallScore: null,
      rubric: null,
      answers: [],
      mockAnswers: {},
      mockVideos: {},
      completedAt: null,
      status: "not_started",
      isLiveVerified: false,
      clarityScore: null,
      fluencyScore: null,
      vocabScore: null,
      confidenceScore: null,
      contentScore: null,
      deletedAt: new Date(),
      deletedReason: "Profile edited to Experienced - assessments no longer required",
    };
    candidate.markModified("stage5");

    // Also clear Stage 4 fresher assessment if candidate is experienced
    if (isExperiencedCandidate(candidate)) {
      candidate.stage4 = {
        skipped: true,
        notRequired: true,
        reason: "Experienced candidate - scored on certifications",
        completedAt: new Date(),
      };
      candidate.markModified("stage4");
    }

    // Remove Stage 5 from completedStages
    if (Array.isArray(candidate.completedStages)) {
      candidate.completedStages = candidate.completedStages.filter((s) => s !== 5);
      candidate.markModified("completedStages");
    }

    // Also clear any stage8 aiInterview mock session
    if (candidate.stage8?.aiInterview) {
      delete candidate.stage8.aiInterview;
      candidate.markModified("stage8");
    }

    // Cancel any pending retake requests for Stage 5
    await RetakeRequest.updateMany(
      { candidateId: candidate._id, stage: 5, status: "PENDING" },
      { $set: { status: "CANCELLED", notes: "Assessment deleted by candidate after switching to Experienced" } }
    );

    // Recalculate verification score
    const scoring = calculateVerificationScore(candidate.completedStages || [], candidate);
    candidate.score = scoring.score;
    candidate.stageScores = scoring.stageScores;
    await candidate.save();

    res.json({
      success: true,
      message: "Video assessment and fresher assessment data deleted successfully from your profile.",
      candidate,
      ...scoring,
    });
  } catch (err) {
    logger.error(`Delete video assessment error: ${err.message}`);
    res.status(500).json({ message: "Failed to delete video assessment." });
  }
};

router.delete("/video-assessment", handleDeleteVideoAssessment);
router.post("/delete-video-assessment", handleDeleteVideoAssessment);

// ═══════════════════════════════════════════════════════════════
// 🎁 3 EARN ENGINES: REFERRAL API ROUTES
// ═══════════════════════════════════════════════════════════════

// GET /api/candidate/academies - Get partner academies from MongoDB
router.get("/academies", async (req, res) => {
  try {
    const Academy = require("../models/Academy");
    let academies = await Academy.find({}).lean();
    
    const formatted = academies.map((acad) => {
      const realCourseList = require("../utils/academyData").stripSeedCourses(acad.courses);
      const primaryCourse = realCourseList.length > 0 ? realCourseList[0] : null;
      return {
        id: acad._id.toString(),
        name: acad.name,
        city: acad.headquarters || (Array.isArray(acad.branches) && acad.branches.length > 0 ? acad.branches[0] : "Pan-India"),
        branches: require("../utils/academyData").realBranches(acad),
        // Public branch locations (name / city / state only) so students can pick their branch in Stage 2.
        branchList: (Array.isArray(acad.kycData && acad.kycData.branches) ? acad.kycData.branches : [])
          .map((b) => ({ name: String((b && b.name) || "").trim(), city: String((b && b.city) || "").trim(), state: String((b && b.state) || "").trim() }))
          .filter((b) => b.name || b.city),
        specialty: acad.specialty || "Medical Coding",
        course: primaryCourse ? primaryCourse.title : (acad.specialty || "Medical Coding"),
        courseDesc: primaryCourse ? `${primaryCourse.duration || '3-6 months'} · ${primaryCourse.category || 'Specialty'} · Fee: ₹30,000 - ₹45,000` : `${acad.specialty || 'Medical Coding'} Training`,
        alumni: acad.totalAlumni || `${acad.studentsUploaded || 100}+ alumni`,
        founded: acad.partnerSince || "2020",
        tier: acad.tier || "Verified Partner",
        bonus: "₹2,500 - ₹4,000",
        bonusNum: 2500,
        paymentMethod: "direct",
        paymentLabel: "Direct pay · 0% fee",
        phone: acad.phone || "",
        email: acad.email || "",
      };
    });

    res.json({ success: true, academies: formatted });
  } catch (err) {
    logger.error(`Get candidate academies error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch academies directory." });
  }
});

// GET /api/candidate/academy-directory - verified medical coding / billing academies with their branches, courses and
// accreditations, for the candidate "Academy Directory" tab. No contact persons or KYC documents are exposed.
router.get("/academy-directory", async (req, res) => {
  try {
    const Academy = require("../models/Academy");
    const { stripSeedCourses, realBranches } = require("../utils/academyData");
    const academies = await Academy.find({ kycStatus: "verified" }).select("-passwordHash -questions -placements").sort({ name: 1 }).limit(300).lean();
    const clip = (v, n = 200) => String(v == null ? "" : v).trim().slice(0, n);
    const list = academies.map((a) => {
      const kyc = a.kycData || {};
      const kycBranches = (Array.isArray(kyc.branches) ? kyc.branches : [])
        .map((b) => ({ name: clip(b && b.name, 120), city: clip(b && b.city, 80), state: clip(b && b.state, 80), address: clip(b && b.address, 300), phone: clip(b && b.phone, 20) }))
        .filter((b) => b.name || b.city || b.address);
      const branches = kycBranches.length ? kycBranches : realBranches(a).map((n) => ({ name: clip(n, 120), city: "", state: "", address: "", phone: "" }));
      const specialties = Array.isArray(kyc.specialties) && kyc.specialties.length ? kyc.specialties : [a.specialty || "Medical Coding"];
      return {
        id: String(a._id),
        name: a.name,
        specialties,
        headquarters: a.headquarters || kyc.city || "",
        city: kyc.city || a.headquarters || "",
        state: kyc.state || "",
        yearEstablished: kyc.yearEstablished || "",
        registrationType: kyc.registrationType || "",
        website: kyc.website || "",
        partnerSince: a.partnerSince || "",
        tier: a.tier || "Verified Partner",
        certifiedTrainedCount: kyc.certifiedTrainedCount || a.totalAlumni || "",
        activeBatchesPerYear: kyc.activeBatchesPerYear || "",
        accreditations: (Array.isArray(kyc.accreditations) ? kyc.accreditations : []).map((x) => clip(typeof x === "string" ? x : (x && (x.name || x.body || x.title)) || "", 120)).filter(Boolean).slice(0, 20),
        branches,
        courses: stripSeedCourses(a.courses).map((c) => ({
          title: clip(c.title, 120), category: clip(c.category, 60), duration: clip(c.duration, 40), totalHrs: c.totalHrs || 0,
          trainingMode: c.trainingMode || "", fees: c.fees == null ? null : c.fees,
          syllabus: (Array.isArray(c.syllabus) ? c.syllabus : []).map((s) => clip(s, 120)).slice(0, 30),
        })),
      };
    });
    res.json({ success: true, academies: list });
  } catch (err) {
    logger.error(`Academy directory error: ${err.message}`);
    res.status(500).json({ message: "Failed to load the academy directory." });
  }
});

// ───────────────────────── CEUs & AAPC local chapter webinars (candidate side) ─────────────────────────
const ChapterEvent = require("../models/ChapterEvent");
const ChapterEventRegistration = require("../models/ChapterEventRegistration");
const zoomApi = require("../utils/zoom");
const CHAPTER_JOIN_OPENS_MIN = 30; // join link opens 30 minutes before start

const shapeChapterEvent = (e, reg, registeredCount, includeSecrets) => {
  const now = Date.now();
  const end = e.endsAt ? new Date(e.endsAt).getTime() : new Date(e.startsAt).getTime() + 2 * 3600 * 1000;
  const deadlinePassed = e.registrationDeadline ? new Date(e.registrationDeadline).getTime() < now : false;
  const full = e.capacity > 0 && registeredCount >= e.capacity;
  const over = end < now;
  const isRegistered = !!reg && reg.status === "registered";
  return {
    id: String(e._id), title: e.title, chapterName: e.chapterName, chapterCity: e.chapterCity, chapterState: e.chapterState, topic: e.topic,
    description: e.description, speaker: e.speaker, startsAt: e.startsAt, endsAt: e.endsAt, mode: e.mode, venue: e.venue,
    ceus: e.ceus, ceuNote: e.ceuNote, fee: e.fee, capacity: e.capacity, spotsLeft: e.capacity > 0 ? Math.max(0, e.capacity - registeredCount) : null,
    registrationDeadline: e.registrationDeadline, cancelled: e.status === "cancelled", over,
    canRegister: e.status === "published" && !over && !deadlinePassed && !full && !isRegistered,
    closedReason: isRegistered ? "" : e.status === "cancelled" ? "Cancelled" : over ? "Ended" : deadlinePassed ? "Registration closed" : full ? "Full" : "",
    registered: isRegistered,
    joinOpen: isRegistered && e.mode === "virtual" && !over && now >= new Date(e.startsAt).getTime() - CHAPTER_JOIN_OPENS_MIN * 60000,
    attended: !!(reg && reg.attended), ceusAwarded: (reg && reg.ceusAwarded) || 0,
    ...(includeSecrets && isRegistered && e.mode === "virtual" ? { hasJoinLink: !!e.joinLink } : {}),
  };
};

// GET /api/candidate/chapter-events - upcoming + recent webinars with my registration state, and my CEU total
router.get("/chapter-events", async (req, res) => {
  try {
    const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    const events = await ChapterEvent.find({ status: { $in: ["published", "cancelled"] }, startsAt: { $gte: since } }).sort({ startsAt: 1 }).limit(200).lean();
    const ids = events.map((e) => e._id);
    const [counts, mine, att] = await Promise.all([
      ChapterEventRegistration.aggregate([{ $match: { eventId: { $in: ids }, status: "registered" } }, { $group: { _id: "$eventId", n: { $sum: 1 } } }]),
      ChapterEventRegistration.find({ eventId: { $in: ids }, candidateId: req.candidateId }).lean(),
      ChapterEventRegistration.find({ candidateId: req.candidateId, attended: true }).populate("eventId", "title chapterName startsAt").lean(),
    ]);
    const cnt = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
    const regBy = Object.fromEntries(mine.map((r) => [String(r.eventId), r]));
    res.json({
      success: true,
      events: events.map((e) => shapeChapterEvent(e, regBy[String(e._id)], cnt[String(e._id)] || 0, true)),
      ceuTotal: att.reduce((s, r) => s + (r.ceusAwarded || 0), 0),
      ceuHistory: att.filter((r) => r.eventId).map((r) => ({ title: r.eventId.title, chapterName: r.eventId.chapterName, date: r.eventId.startsAt, ceus: r.ceusAwarded || 0 })).sort((a, b) => new Date(b.date) - new Date(a.date)),
    });
  } catch (err) {
    logger.error(`Candidate chapter events error: ${err.message}`);
    res.status(500).json({ message: "Failed to load webinars." });
  }
});

// POST /api/candidate/chapter-events/:id/register
router.post("/chapter-events/:id/register", async (req, res) => {
  try {
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ message: "Event not found." });
    const e = await ChapterEvent.findById(req.params.id).lean();
    if (!e || e.status !== "published") return res.status(404).json({ message: "This event is not open for registration." });
    const end = e.endsAt ? new Date(e.endsAt).getTime() : new Date(e.startsAt).getTime() + 2 * 3600 * 1000;
    if (end < Date.now()) return res.status(400).json({ message: "This event has already ended." });
    if (e.registrationDeadline && new Date(e.registrationDeadline) < new Date()) return res.status(400).json({ message: "Registration for this event has closed." });
    let reg = await ChapterEventRegistration.findOne({ eventId: e._id, candidateId: req.candidateId });
    if (reg && reg.status === "registered") return res.json({ message: "You are already registered.", alreadyRegistered: true });
    if (e.capacity > 0) {
      const n = await ChapterEventRegistration.countDocuments({ eventId: e._id, status: "registered" });
      if (n >= e.capacity) return res.status(400).json({ message: "Sorry, this event is full." });
    }
    if (reg) { reg.status = "registered"; reg.registeredAt = new Date(); reg.cancelledAt = null; await reg.save(); }
    else reg = await ChapterEventRegistration.create({ eventId: e._id, candidateId: req.candidateId });
    // Zoom-linked events: register the member on the Zoom meeting with their account email, so Zoom's report names them
    if (e.zoomMeetingId && e.mode === "virtual" && zoomApi.isConfigured() && !reg.zoomRegistrantId) {
      try {
        const cand = await Candidate.findById(req.candidateId).select("email stage1").lean();
        const z = await zoomApi.addRegistrant(e.zoomMeetingId, { email: cand.email, name: (cand.stage1 && cand.stage1.fullName) || "" });
        reg.zoomRegistrantId = z.registrantId; reg.zoomJoinUrl = z.joinUrl; await reg.save();
      } catch (zerr) { logger.error(`Zoom registrant error: ${zerr.message}`); }
    }
    require("../utils/chapterNotify").notifyRegistered(e, reg).catch((err) => logger.warn(`Chapter registration notice failed: ${err.message}`));
    res.json({ message: "You are registered.", registered: true });
  } catch (err) {
    if (err && err.code === 11000) return res.json({ message: "You are already registered.", alreadyRegistered: true });
    logger.error(`Chapter register error: ${err.message}`);
    res.status(500).json({ message: "Could not register. Please try again." });
  }
});

// DELETE /api/candidate/chapter-events/:id/register
router.delete("/chapter-events/:id/register", async (req, res) => {
  try {
    const reg = await ChapterEventRegistration.findOne({ eventId: req.params.id, candidateId: req.candidateId });
    if (!reg || reg.status !== "registered") return res.status(404).json({ message: "You are not registered for this event." });
    if (reg.attended) return res.status(400).json({ message: "Attendance is already recorded for this event." });
    reg.status = "cancelled"; reg.cancelledAt = new Date(); await reg.save();
    res.json({ message: "Registration cancelled." });
  } catch (err) {
    res.status(500).json({ message: "Could not cancel the registration." });
  }
});

// POST /api/candidate/chapter-events/:id/join - returns the join link to registered members once the room opens, and records that they joined
router.post("/chapter-events/:id/join", async (req, res) => {
  try {
    const e = await ChapterEvent.findById(req.params.id).lean();
    const reg = e && (await ChapterEventRegistration.findOne({ eventId: e._id, candidateId: req.candidateId, status: "registered" }));
    if (!e || !reg) return res.status(403).json({ message: "Register for this event to get the join link." });
    if (e.status === "cancelled") return res.status(400).json({ message: "This event has been cancelled." });
    const link = reg.zoomJoinUrl || e.joinLink;
    if (e.mode !== "virtual" || !link) return res.status(400).json({ message: "No join link has been added for this event yet." });
    const start = new Date(e.startsAt).getTime();
    const end = e.endsAt ? new Date(e.endsAt).getTime() : start + 2 * 3600 * 1000;
    if (Date.now() < start - CHAPTER_JOIN_OPENS_MIN * 60000) return res.status(400).json({ message: `The room opens ${CHAPTER_JOIN_OPENS_MIN} minutes before the start.` });
    if (Date.now() > end + 30 * 60000) return res.status(400).json({ message: "This event has ended." });
    if (!reg.joinedAt) { reg.joinedAt = new Date(); await reg.save(); }
    res.json({ joinLink: link });
  } catch (err) {
    res.status(500).json({ message: "Could not open the webinar." });
  }
});

// GET /api/candidate/referrals - Get complete referral metrics & lists
router.get("/referrals", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    // Generate unique referral code if missing
    if (!candidate.referralCode) {
      const shortId = candidate._id.toString().slice(-6).toUpperCase();
      candidate.referralCode = `TAL-${shortId}`;
      await candidate.save();
    }

    res.json({
      success: true,
      referralCode: candidate.referralCode,
      pointsWallet: typeof candidate.pointsWallet === "number" ? candidate.pointsWallet : 50,
      portalReferrals: candidate.portalReferrals || [],
      academyReferrals: candidate.academyReferrals || [],
      employerReferrals: candidate.employerReferrals || [],
      redemptions: candidate.redemptions || [],
      payoutSettings: candidate.payoutSettings || {
        payoutMethod: "upi",
        upiId: "",
        accountHolder: "",
        accountNumber: "",
        ifsc: "",
        bankName: "",
        panNumber: "",
      },
    });
  } catch (err) {
    logger.error(`Get referrals error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch referral data." });
  }
});

// POST /api/candidate/referrals/invite-portal - Invite a candidate peer to portal
router.post("/referrals/invite-portal", async (req, res) => {
  try {
    const { name, email, mobile, note } = req.body;
    if (!name || (!email && !mobile)) {
      return res.status(400).json({ message: "Candidate name and email/mobile are required." });
    }

    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const newInvite = {
      id: "ref_p_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
      name: name.trim(),
      email: (email || "").trim().toLowerCase(),
      mobile: (mobile || "").trim(),
      note: (note || "").trim(),
      status: "INVITED",
      stage: "Invited (Pending Sign Up)",
      pointsAwarded: 100,
      createdAt: new Date(),
    };

    if (!Array.isArray(candidate.portalReferrals)) candidate.portalReferrals = [];
    candidate.portalReferrals.unshift(newInvite);
    candidate.pointsWallet = (candidate.pointsWallet || 0) + 100;

    await candidate.save();

    res.status(201).json({
      success: true,
      message: `Invitation sent to ${newInvite.name}! +100 referral points credited to your wallet.`,
      portalReferrals: candidate.portalReferrals,
      pointsWallet: candidate.pointsWallet,
    });
  } catch (err) {
    logger.error(`Invite portal candidate error: ${err.message}`);
    res.status(500).json({ message: "Failed to send referral invitation." });
  }
});

// POST /api/candidate/referrals/submit-academy - Submit a student lead for Talentera Academy
router.post("/referrals/submit-academy", async (req, res) => {
  try {
    const { studentName, studentEmail, studentMobile, course, batchPreference, notes } = req.body;
    if (!studentName || !studentMobile || !course) {
      return res.status(400).json({ message: "Student name, mobile, and course selection are required." });
    }

    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    // Commission lookup based on course
    let estimatedCommission = "₹2,500";
    if (course.includes("Dental") || course.includes("CDC")) estimatedCommission = "₹2,000";
    else if (course.includes("CIC") || course.includes("Hospital")) estimatedCommission = "₹3,000";
    else if (course.includes("Risk") || course.includes("CRC")) estimatedCommission = "₹2,200";

    const newAcademyLead = {
      id: "ref_acad_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
      studentName: studentName.trim(),
      studentEmail: (studentEmail || "").trim().toLowerCase(),
      studentMobile: studentMobile.trim(),
      course: course.trim(),
      batchPreference: batchPreference || "Flexible",
      commission: estimatedCommission,
      status: "LEAD_SUBMITTED",
      notes: (notes || "").trim(),
      createdAt: new Date(),
    };

    if (!Array.isArray(candidate.academyReferrals)) candidate.academyReferrals = [];
    candidate.academyReferrals.unshift(newAcademyLead);

    await candidate.save();

    res.status(201).json({
      success: true,
      message: `Academy referral for ${newAcademyLead.studentName} logged successfully! Our counselor will reach out within 24 hours.`,
      academyReferrals: candidate.academyReferrals,
    });
  } catch (err) {
    logger.error(`Submit academy referral error: ${err.message}`);
    res.status(500).json({ message: "Failed to submit academy referral lead." });
  }
});

// POST /api/candidate/referrals/submit-employer - Submit a hiring company lead (Direct Pay)
router.post("/referrals/submit-employer", async (req, res) => {
  try {
    const { companyName, contactPerson, designation, workEmail, phone, hiringNeeds, hiringVolume, city, notes } = req.body;
    if (!companyName || !contactPerson || (!workEmail && !phone)) {
      return res.status(400).json({ message: "Company name, contact person, and email or phone are required." });
    }

    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const newEmployerLead = {
      id: "ref_emp_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
      companyName: companyName.trim(),
      contactPerson: contactPerson.trim(),
      designation: (designation || "Hiring Manager").trim(),
      workEmail: (workEmail || "").trim().toLowerCase(),
      phone: (phone || "").trim(),
      hiringNeeds: hiringNeeds || "Medical Coders & Billers",
      hiringVolume: hiringVolume || "5-10 Candidates",
      city: (city || "").trim(),
      notes: (notes || "").trim(),
      status: "LEAD_RECEIVED",
      potentialBounty: "₹10,000 - ₹25,000",
      createdAt: new Date(),
    };

    if (!Array.isArray(candidate.employerReferrals)) candidate.employerReferrals = [];
    candidate.employerReferrals.unshift(newEmployerLead);

    await candidate.save();

    res.status(201).json({
      success: true,
      message: `Employer lead for "${newEmployerLead.companyName}" submitted! Talentera Corporate Partnerships team is initiating outreach.`,
      employerReferrals: candidate.employerReferrals,
    });
  } catch (err) {
    logger.error(`Submit employer referral error: ${err.message}`);
    res.status(500).json({ message: "Failed to submit employer referral lead." });
  }
});

// POST /api/candidate/referrals/redeem - Redeem points for vouchers / UPI cash
router.post("/referrals/redeem", async (req, res) => {
  try {
    const { rewardId, rewardTitle, pointsRequired, valueInr, payoutMethod, payoutDetails } = req.body;
    if (!pointsRequired || pointsRequired <= 0) {
      return res.status(400).json({ message: "Invalid redemption points amount." });
    }

    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const currentPoints = candidate.pointsWallet || 0;
    if (currentPoints < pointsRequired) {
      return res.status(400).json({ message: `Insufficient points balance. You have ${currentPoints} pts, but ${pointsRequired} pts are required.` });
    }

    candidate.pointsWallet = currentPoints - pointsRequired;

    const newRedemption = {
      id: "rdm_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
      rewardId: rewardId || "custom",
      rewardTitle: rewardTitle || `₹${valueInr} Reward Voucher`,
      pointsSpent: Number(pointsRequired),
      valueInr: Number(valueInr || Math.round(pointsRequired / 2)),
      payoutMethod: payoutMethod || "UPI",
      payoutDetails: payoutDetails || candidate.payoutSettings?.upiId || "Registered UPI",
      status: "PROCESSING",
      createdAt: new Date(),
    };

    if (!Array.isArray(candidate.redemptions)) candidate.redemptions = [];
    candidate.redemptions.unshift(newRedemption);

    await candidate.save();

    res.status(201).json({
      success: true,
      message: `Redemption requested successfully! ${pointsRequired} points deducted. We will disburse within 24-48 business hours.`,
      pointsWallet: candidate.pointsWallet,
      redemptions: candidate.redemptions,
    });
  } catch (err) {
    logger.error(`Redeem points error: ${err.message}`);
    res.status(500).json({ message: "Failed to process redemption request." });
  }
});

// POST /api/candidate/referrals/payout-settings - Update direct pay bank/UPI settings
router.post("/referrals/payout-settings", async (req, res) => {
  try {
    const { payoutMethod, upiId, accountHolder, accountNumber, ifsc, bankName, panNumber } = req.body;

    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    candidate.payoutSettings = {
      payoutMethod: payoutMethod || "upi",
      upiId: (upiId || "").trim(),
      accountHolder: (accountHolder || "").trim(),
      accountNumber: (accountNumber || "").trim(),
      ifsc: (ifsc || "").trim().toUpperCase(),
      bankName: (bankName || "").trim(),
      panNumber: (panNumber || "").trim().toUpperCase(),
    };

    await candidate.save();

    res.json({
      success: true,
      message: "Direct pay banking & UPI payout settings saved successfully!",
      payoutSettings: candidate.payoutSettings,
    });
  } catch (err) {
    logger.error(`Update payout settings error: ${err.message}`);
    res.status(500).json({ message: "Failed to update payout settings." });
  }
});

// GET /api/candidate/referrals/leaderboard - Real top referrers from Candidate collection
router.get("/referrals/leaderboard", async (req, res) => {
  try {
    const candidates = await Candidate.find({
      $or: [
        { "portalReferrals.0": { $exists: true } },
        { "academyReferrals.0": { $exists: true } },
        { "employerReferrals.0": { $exists: true } },
        { pointsWallet: { $gt: 0 } },
      ],
    })
      .select("fullname stage1.fullName stage1.fullname stage1.city city pointsWallet portalReferrals employerReferrals academyReferrals")
      .lean();

    const currentCandidateId = String(req.candidateId);

    // Compute scores for each candidate
    const leaderboard = candidates.map((cand) => {
      const name = cand.stage1?.fullName || cand.stage1?.fullname || cand.fullname || "Talentera Member";
      const nameParts = name.trim().split(" ");
      const maskedName = nameParts.length > 1
        ? `${nameParts[0]} ${nameParts[1][0]}.`
        : nameParts[0];
      const city = cand.stage1?.city || cand.city || "India";
      const pts = typeof cand.pointsWallet === "number" ? cand.pointsWallet : 0;
      const refCount = (cand.portalReferrals?.length || 0) + (cand.employerReferrals?.length || 0) + (cand.academyReferrals?.length || 0);
      const isCurrent = String(cand._id) === currentCandidateId;

      return {
        id: cand._id.toString(),
        name: isCurrent ? `${name}` : maskedName,
        city,
        points: pts,
        referralsCount: refCount,
        isCurrent,
      };
    });

    leaderboard.sort((a, b) => b.points - a.points || b.referralsCount - a.referralsCount);

    const ranked = leaderboard.map((item, index) => ({
      ...item,
      rank: index + 1,
    }));

    res.json({
      success: true,
      leaderboard: ranked.slice(0, 10),
      totalReferrers: ranked.length,
    });
  } catch (err) {
    logger.error(`Get referral leaderboard error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch leaderboard." });
  }
});

// GET /api/candidate/jobs - Real database jobs & hiring analytics for Candidate Dashboard
// GET/PUT /api/candidate/international-preferences - opt in to international opportunity alerts
router.get("/international-preferences", async (req, res) => {
  try {
    const c = await Candidate.findById(req.candidateId).select("internationalOptIn internationalCountries").lean();
    res.json({ optIn: !!c?.internationalOptIn, countries: c?.internationalCountries || [] });
  } catch (err) { res.status(500).json({ message: "Could not load preferences." }); }
});
router.put("/international-preferences", async (req, res) => {
  try {
    const set = {};
    if (typeof req.body.optIn === "boolean") set.internationalOptIn = req.body.optIn;
    if (Array.isArray(req.body.countries)) set.internationalCountries = [...new Set(req.body.countries.map((x) => String(x).trim()).filter(Boolean))].slice(0, 30);
    const c = await Candidate.findByIdAndUpdate(req.candidateId, { $set: set }, { new: true }).select("internationalOptIn internationalCountries").lean();
    let sent = 0;
    if (c.internationalOptIn) sent = await require("../utils/internationalAlerts").notifyCandidateOfOpenJobs(req.candidateId);
    res.json({ optIn: !!c.internationalOptIn, countries: c.internationalCountries || [], notified: sent });
  } catch (err) { res.status(500).json({ message: "Could not save preferences." }); }
});
// GET/PUT /api/candidate/internship-preferences - opt in to internship alerts
router.get("/internship-preferences", async (req, res) => {
  try {
    const c = await Candidate.findById(req.candidateId).select("internshipOptIn").lean();
    res.json({ optIn: !!c?.internshipOptIn });
  } catch (err) { res.status(500).json({ message: "Could not load preferences." }); }
});
router.put("/internship-preferences", async (req, res) => {
  try {
    if (typeof req.body.optIn !== "boolean") return res.status(400).json({ message: "optIn must be true or false." });
    const c = await Candidate.findByIdAndUpdate(req.candidateId, { $set: { internshipOptIn: req.body.optIn } }, { new: true }).select("internshipOptIn").lean();
    let sent = 0;
    if (c.internshipOptIn) sent = await require("../utils/internshipAlerts").notifyCandidateOfOpenInternships(req.candidateId);
    res.json({ optIn: !!c.internshipOptIn, notified: sent });
  } catch (err) { res.status(500).json({ message: "Could not save preferences." }); }
});
// GET/PUT /api/candidate/update-preferences - Email / WhatsApp career-update opt-in
router.get("/update-preferences", async (req, res) => {
  try {
    const c = await Candidate.findById(req.candidateId).select("updatesEmail updatesWhatsapp").lean();
    res.json({ email: c?.updatesEmail !== false, whatsapp: c?.updatesWhatsapp !== false });
  } catch (err) {
    res.status(500).json({ message: "Could not load preferences." });
  }
});
router.put("/update-preferences", async (req, res) => {
  try {
    const set = {};
    if (typeof req.body.email === "boolean") set.updatesEmail = req.body.email;
    if (typeof req.body.whatsapp === "boolean") set.updatesWhatsapp = req.body.whatsapp;
    const c = await Candidate.findByIdAndUpdate(req.candidateId, { $set: set }, { new: true }).select("updatesEmail updatesWhatsapp").lean();
    res.json({ email: c?.updatesEmail !== false, whatsapp: c?.updatesWhatsapp !== false });
  } catch (err) {
    res.status(500).json({ message: "Could not save preferences." });
  }
});

router.get("/jobs", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId).lean();
    const candidateMedal = candidate?.stage4?.medal || "Silver";
    const candidateScore = candidate?.stage4?.score || 80;
    const candidateCerts = (candidate?.stage3?.certifications || []).map(c => (c.code || c.certCode || "").toUpperCase());
    if (!jobFit.isCertified(candidate)) candidateCerts.length = 0;
    else if (candidate?.stage3?.certCode) candidateCerts.push(candidate.stage3.certCode.toUpperCase());
    const candidateCity = candidate?.stage1?.city || candidate?.city || "";
    // Ordered "Willing to Work In" list: index 0 = 1st priority city
    const preferredCityList = jobFit.preferredCitiesOf(candidate);
    // 1-based priority of a job location (null when it is not one of the preferred cities)
    const cityPriorityOf = (loc) => jobFit.cityPriority(preferredCityList, loc);

    // 1. Fetch all published jobs from Job collection
    const postedJobs = await Job.find({ published: true, approvalStatus: { $ne: "rejected" } })
      .populate("companyId", "companyName stage1a stage2 stage4 stage9 city kycStatus logo companyLogo")
      .sort({ createdAt: -1 })
      .lean();

    // 2. Fetch all published jobs from Company onboarding (Stage 9)
    const onboardedCompanies = await Company.find({
      jdPublished: true,
      jobId: { $exists: true, $ne: null },
      jdApprovalStatus: { $ne: "rejected" },
    }).lean();

    const formattedJobs = [];
    const seenJobIds = new Set();

    // Helper for company logo
    const getCompLogo = (c) => {
      if (!c) return null;
      return c.companyLogo || c.logo || c.stage4?.blogo?.docUrl || c.stage2?.logo?.docUrl || c.stage2?.logosquare?.docUrl || null;
    };

    // Only ever show what the employer actually entered - no invented defaults.
    const hasVal = (v) => v !== undefined && v !== null && String(v).trim() !== "";
    const asList = (v) => (Array.isArray(v) ? v.filter(hasVal) : hasVal(v) ? [v] : []);
    const formatExperience = (fd) => {
      if (fd.level === "Fresher only") return "Fresher";
      const lo = hasVal(fd.expmin) ? Number(fd.expmin) : null;
      const hi = hasVal(fd.expmax) ? Number(fd.expmax) : null;
      if (lo !== null && hi !== null) return `${lo}-${hi} yrs`;
      if (lo !== null) return `${lo}+ yrs`;
      if (hi !== null) return `Up to ${hi} yrs`;
      return "";
    };
    const formatSalary = (fd) => {
      if (hasVal(fd.compensation)) return String(fd.compensation);
      const lo = hasVal(fd.compmin) ? fd.compmin : null;
      const hi = hasVal(fd.compmax) ? fd.compmax : null;
      if (lo !== null && hi !== null) return `₹${lo} - ₹${hi} LPA`;
      if (lo !== null) return `From ₹${lo} LPA`;
      if (hi !== null) return `Up to ₹${hi} LPA`;
      return "Not disclosed";
    };
    // Extra JD details, listed only when the employer filled them in
    const buildJobDetails = (fd) => {
      const rows = [];
      const add = (label, value) => { if (hasVal(value)) rows.push({ label, value: String(value) }); };
      add("Hiring level", fd.level);
      add("Education", asList(fd.edumin).join(", "));
      add("Shift", fd.shift);
      add("Languages", asList(fd.languages).join(", "));
      const isFresherRole = fd.level === "Fresher only" || fd.level === "Fresher" || String(fd.level || "").toLowerCase().includes("fresher") || (fd.expmin !== undefined && fd.expmin !== null && fd.expmin !== "" && Number(fd.expmin) === 0 && Number(fd.expmax || 0) <= 1);
      if (!isFresherRole) add("Notice period", fd.notice);
      add("Probation", hasVal(fd.probation) ? `${fd.probation} months` : "");
      add("Joining bonus", hasVal(fd.joiningbonus) ? (/^\d+(\.\d+)?$/.test(String(fd.joiningbonus).trim()) ? `₹${fd.joiningbonus}` : fd.joiningbonus) : "");
      const experiencedOnly = String(fd.level || "") === "Experienced only";
      if (!experiencedOnly) add("Age limit", fd.elgage);
      if (isFresherRole || String(fd.level || "") !== "Experienced only") add("Passout year", fd.elgpassout);
      if (!experiencedOnly) add("Backlogs", fd.elgbacklogs);
      add("Mode of interview", asList(fd.interviewmode).join(", "));
      const jdUtil = require("../utils/jobDisplay");
      if (hasVal(fd.interviewStartDate) || hasVal(fd.interviewEndDate)) {
        add("Interview start date & time", jdUtil.formatLocalDateTime(fd.interviewStartDate || fd.interviewdates));
        add("Interview end date & time", jdUtil.formatLocalDateTime(fd.interviewEndDate));
      } else {
        add("Interview date & time", jdUtil.formatLocalDateTime(fd.interviewdates));
      }
      return rows;
    };

    // ---- Real fit checks used by the Browse Jobs quick filters ----
    const candExperienced = isExperiencedCandidate(candidate);
    const hasCandCert = jobFit.isCertified(candidate);
    const isRemoteJob = (location, workMode) =>
      /global|remote/i.test(String(location || "")) || /remote/i.test(String(workMode || ""));
    // roleFit / levelFit / cityFit drive what Browse Jobs lists. The jobs themselves are still returned,
    // because the referral page also uses this list (a friend may work in another domain or city).
    const fitFlags = (fd, title, location, workMode) => ({
      roleFit: jobFit.roleFits(candidate, fd, title),
      levelFit: candExperienced || jobFit.levelFitsFresher(fd),
      cityFit:
        !preferredCityList.length || !location || Boolean(cityPriorityOf(location)) ||
        isRemoteJob(location, workMode) || /^international/i.test(String(fd.intl || "")),
    });
    // "Match my profile": the candidate's own line of work AND level AND certification AND city
    const profileFit = (fd, title, location, workMode) => {
      const level = String(fd.level || "").toLowerCase();
      if (level.includes("fresher") && !level.includes("experienced") && candExperienced) return false;
      if (level.includes("experienced") && !level.includes("fresher") && !candExperienced) return false;
      const certs = (Array.isArray(fd.certs) ? fd.certs : fd.certs ? [fd.certs] : []).map(String);
      if (certs.length && !certs.includes("Non-Certified") && !hasCandCert) return false;
      const fit = fitFlags(fd, title, location, workMode);
      return jobFit.roleMatches(candidate, fd, title) && fit.levelFit && fit.cityFit;
    };

    // Process posted jobs
    for (const j of postedJobs) {
      if (!j.jobId || seenJobIds.has(j.jobId)) continue;
      seenJobIds.add(j.jobId);
      const f = j.fields || {};
      const company = j.companyId || {};
      const compName = company.companyName || (company.stage1a && company.stage1a.legalname) || "Talentera Partner Employer";
      const location = jobFit.cleanLocation(f.location || company.city);
      const specialty = f.specialty || "";
      const openings = Number(f.openings) || 1;
      const minSalary = hasVal(f.compmin) ? f.compmin : null;
      const maxSalary = hasVal(f.compmax) ? f.compmax : null;
      const workMode = f.workmode || "";

      // Match scoring
      let matchScore = 80;
      if (candidateCerts.some(c => (f.certs || []).includes(c) || specialty.toUpperCase().includes(c))) matchScore += 12;
      if (candidateCity && location.toLowerCase().includes(candidateCity.toLowerCase())) matchScore += 8;
      const cityPriority = cityPriorityOf(location);
      if (cityPriority) matchScore += Math.max(0, 7 - cityPriority);
      matchScore = Math.min(99, matchScore);
      const isProfileMatch = profileFit(f, f.roletitle || "Medical Coding Specialist", location, workMode);

      formattedJobs.push({
        id: j._id,
        jobId: j.jobId,
        title: f.roletitle || "Medical Coding Specialist",
        ...fitFlags(f, f.roletitle || "Medical Coding Specialist", location, workMode),
        company: compName,
        companyLogo: getCompLogo(company),
        verifiedEmployer: company.kycStatus === "verified" || true,
        location: location,
        mode: workMode,
        workMode: workMode,
        isInternational: /^international/i.test(String(f.intl || "")),
        isInternship: /intern/i.test(String(f.jobtype || "")),
        internshipDuration: f.internshipduration || "",
        country: f.country || "",
        visa: f.visa || "",
        salary: formatSalary(f),
        compMin: minSalary,
        compMax: maxSalary,
        specialty: specialty,
        projectClient: f.department || f.project || "",
        urgency: f.urgency || "",
        openings: openings,
        experience: formatExperience(f),
        expMin: hasVal(f.expmin) && f.level !== "Fresher only" ? Number(f.expmin) : 0,
        expMax: hasVal(f.expmax) && f.level !== "Fresher only" ? Number(f.expmax) : 0,
        isFresherOnly: f.level === "Fresher only",
        hiringLevel: String(f.level || ""),
        description: f.description || "",
        mustHaves: f.musthaves || "",
        niceToHaves: f.nicetohaves || "",
        certsRequired: asList(f.certs),
        jobDetails: buildJobDetails(f),
        publishedAt: j.createdAt || new Date().toISOString(),
        matchScore,
        cityPriority,
        isProfileMatch,
        isTierMatch: candidateScore >= 70,
        minTierRequired: openings > 10 ? "Verified" : "Silver+",
        isWalkIn: /immediate|critical/i.test(f.urgency || ""),
        isFeatured: openings >= 10,
        isOpenToGlobal: isRemoteJob(location, workMode),
        isEmployerVerified: company.kycStatus === "verified" || Boolean(company.kycVerifiedAt),
      });
    }

    // Process onboarded company jobs
    for (const c of onboardedCompanies) {
      if (!c.jobId || seenJobIds.has(c.jobId)) continue;
      seenJobIds.add(c.jobId);
      const s9 = c.stage9 || {};
      const compName = c.companyName || (c.stage1a && c.stage1a.legalname) || "Talentera Partner Employer";
      const location = jobFit.cleanLocation(s9.location || c.city);
      const specialty = s9.specialty || "";
      const openings = Number(s9.openings) || 1;
      const minSalary = hasVal(s9.compmin) ? s9.compmin : null;
      const maxSalary = hasVal(s9.compmax) ? s9.compmax : null;
      const workMode = s9.workmode || "";

      let matchScore = 85;
      if (candidateCerts.some(cert => (s9.certs || []).includes(cert) || specialty.toUpperCase().includes(cert))) matchScore += 10;
      if (candidateCity && location.toLowerCase().includes(candidateCity.toLowerCase())) matchScore += 5;
      const cityPriority = cityPriorityOf(location);
      if (cityPriority) matchScore += Math.max(0, 6 - cityPriority);
      matchScore = Math.min(99, matchScore);
      const isProfileMatch = profileFit(s9, s9.roletitle || "Senior Medical Coder & Auditor", location, workMode);

      formattedJobs.push({
        id: c._id,
        jobId: c.jobId,
        title: s9.roletitle || "Senior Medical Coder & Auditor",
        ...fitFlags(s9, s9.roletitle || "Senior Medical Coder & Auditor", location, workMode),
        company: compName,
        companyLogo: getCompLogo(c),
        verifiedEmployer: c.kycStatus === "verified" || true,
        location: location,
        mode: workMode,
        workMode: workMode,
        salary: formatSalary(s9),
        compMin: minSalary,
        compMax: maxSalary,
        specialty: specialty,
        projectClient: s9.department || "",
        urgency: s9.urgency || "",
        openings: openings,
        experience: formatExperience(s9),
        expMin: hasVal(s9.expmin) && s9.level !== "Fresher only" ? Number(s9.expmin) : 0,
        expMax: hasVal(s9.expmax) && s9.level !== "Fresher only" ? Number(s9.expmax) : 0,
        isFresherOnly: s9.level === "Fresher only",
        hiringLevel: String(s9.level || ""),
        description: s9.description || "",
        mustHaves: s9.musthaves || "",
        niceToHaves: s9.nicetohaves || "",
        certsRequired: asList(s9.certs),
        jobDetails: buildJobDetails(s9),
        publishedAt: c.jdPublishedAt || c.updatedAt || new Date().toISOString(),
        matchScore,
        cityPriority,
        isProfileMatch,
        isTierMatch: candidateScore >= 70,
        minTierRequired: "Silver+",
        isWalkIn: /immediate|critical/i.test(s9.urgency || ""),
        isFeatured: openings >= 10,
        isInternational: /^international/i.test(String(s9.intl || "")),
        isInternship: /intern/i.test(String(s9.jobtype || "")),
        internshipDuration: s9.internshipduration || "",
        country: s9.country || "",
        visa: s9.visa || "",
        isOpenToGlobal: isRemoteJob(location, workMode),
        isEmployerVerified: c.kycStatus === "verified" || Boolean(c.kycVerifiedAt),
      });
    }

    // Experienced candidates only see experienced-level openings (no fresher-only / open-to-both roles),
    // so the list, counts and stats all match what they can really use.
    if (candExperienced) {
      for (let i = formattedJobs.length - 1; i >= 0; i--) {
        const j = formattedJobs[i];
        const lvl = String(j.hiringLevel || "").toLowerCase();
        const experiencedLevel = lvl.includes("experienced only") || (!lvl && Number(j.expMin || 0) > 0);
        if (!experiencedLevel) formattedJobs.splice(i, 1);
      }
    }

    // Experience fit: compare the candidate's real years of experience (from the employment history and, for
    // experienced profiles, the Work Experience / Career Passport entries) with each job's experience range.
    //   match   - the candidate's years sit inside the range the employer asked for
    //   stretch - the job asks for up to 1 more year than the candidate has
    //   out     - below or above the range
    const histExp = computeExperience(candidate?.stage8?.employmentHistory || []);
    let candYears = histExp.totalDays / 365;
    try {
      const pe = passport.calcExperience(candidate?.experienced?.stages?.[3]?.["current-previous-employment-entry"] || []);
      candYears = Math.max(candYears, Number(pe.totalYears) || 0);
    } catch (e) { /* no passport entries yet */ }
    candYears = Math.round(candYears * 10) / 10;
    const candidateExperience = {
      years: candYears,
      months: Math.round(candYears * 12),
      unlocked: Boolean(histExp.unlocked),
      profileType: candExperienced ? "experienced" : "fresher",
      opportunitiesUnlocked: Boolean(candidate?.stage8?.opportunitiesUnlockedAt),
    };
    if (candExperienced && candYears >= 0.5) {
      formattedJobs.forEach((j) => {
        const lo = Number(j.expMin || 0);
        const hi = Number(j.expMax || 0);
        if (lo <= candYears && (!hi || candYears <= hi + 0.99)) j.expFit = "match";
        else if (lo > candYears && lo <= candYears + 1) j.expFit = "stretch";
        else j.expFit = "out";
      });
    }

    // Rank openings by the candidate's city priority (1st city first); jobs outside the list keep their order
    if (preferredCityList.length) {
      const rankOf = (j) => (j.cityPriority ? j.cityPriority : j.isOpenToGlobal ? 6 : 7);
      formattedJobs
        .map((j, i) => ({ j, i }))
        .sort((x, y) => rankOf(x.j) - rankOf(y.j) || x.i - y.i)
        .forEach((o, k) => { formattedJobs[k] = o.j; });
    }

    // Compute live dynamic stats purely from real database jobs
    const totalOpenings = formattedJobs.reduce((sum, j) => sum + (j.openings || 1), 0);
    const uniqueCompanies = new Set(formattedJobs.map(j => j.company).filter(Boolean)).size;
    const uniqueCities = new Set(formattedJobs.map(j => String(j.location || "").trim().toLowerCase()).filter(Boolean)).size;
    const matchingJobs = formattedJobs.filter(j => j.isProfileMatch).length;

    // City Stats calculation purely from real database jobs (grouped case-insensitively so casing diffs never split a city)
    const cityMap = {};
    formattedJobs.forEach((j) => {
      const city = String(j.location || "").trim() || "Remote";
      const key = city.toLowerCase();
      if (!cityMap[key]) {
        cityMap[key] = { city, jobsCount: 0, companies: new Set(), totalOpenings: 0 };
      }
      cityMap[key].jobsCount += 1;
      cityMap[key].totalOpenings += (j.openings || 1);
      if (j.company) cityMap[key].companies.add(j.company);
    });

    const cityStats = Object.values(cityMap).map(c => ({
      city: c.city,
      jobsCount: c.totalOpenings,
      companyCount: c.companies.size,
    })).sort((a, b) => b.jobsCount - a.jobsCount);

    const now = new Date();
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const newToday = formattedJobs.filter(j => j.publishedAt && new Date(j.publishedAt) >= oneDayAgo).length;
    const newThisWeek = formattedJobs.filter(j => j.publishedAt && new Date(j.publishedAt) >= oneWeekAgo).length;

    // Before Career Readiness is done a fresher only gets a teaser: headline facts, no pay / JD / must-haves.
    const readiness = readinessOf(candidate || {});
    if (!readiness.complete) {
      for (const j of formattedJobs) {
        j.locked = true;
        j.salary = "";
        j.compMin = null;
        j.compMax = null;
        j.description = "";
        j.mustHaves = "";
        j.niceToHaves = "";
        j.jobDetails = [];
      }
    }

    res.json({
      success: true,
      careerReadiness: readiness,
      candidateExperience,
      candidateCertified: hasCandCert,
      jobs: formattedJobs,
      stats: {
        totalOpenings: totalOpenings,
        companiesCount: uniqueCompanies,
        matchingCount: matchingJobs,
        citiesCount: uniqueCities,
        candidateTier: candidateMedal || "Silver",
        newToday: newToday,
        newThisWeek: newThisWeek,
      },
      cityStats,
      preferredCities: (candidate?.stage1?.preferredCities || []).filter(Boolean).slice(0, 5),
    });
  } catch (err) {
    logger.error(`Fetch candidate jobs error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch jobs." });
  }
});

// GET /api/candidate/companies - Real partner employers list
router.get("/companies", async (req, res) => {
  try {
    const companies = await Company.find({ isApproved: true })
      .select("companyName city stage9 logo")
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    res.json({ success: true, companies });
  } catch (err) {
    logger.error(`Fetch candidate companies error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch companies." });
  }
});

// GET /api/candidate/company-profiles - Full company details entered by each company's HR
// (Company Profile onboarding stage) for the candidate "Company Full Details" tab.
router.get("/company-profiles", async (req, res) => {
  try {
    const { buildCandidateProfile } = require("../utils/companyProfileView");
    // Everything the recruiter entered in the Company Profile stage shows here; Talentera's verified edits take priority,
    // and unverified entries are labelled "pending Talentera verification". Only KYC-verified companies (or ones Talentera published) appear.
    const companies = await Company.find({ $or: [{ "candidateProfile.published": true }, { kycStatus: "verified" }, { kycVerifiedAt: { $ne: null } }] })
      .select("companyName candidateProfile stage1a stage2 stage4")
      .sort({ companyName: 1 })
      .limit(500)
      .lean();
    const profiles = companies.map(buildCandidateProfile).filter(Boolean);
    res.json({ success: true, companies: profiles });
  } catch (err) {
    logger.error(`Fetch company profiles error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch company details." });
  }
});

// GET /api/candidate/invites - Real interview invitations
router.get("/invites", async (req, res) => {
  try {
    const apps = await Application.find({
      candidateId: req.candidateId,
      status: { $in: ["shortlisted", "interviewing"] },
    })
      .populate("companyId", "companyName city")
      .sort({ updatedAt: -1 })
      .lean();

    const invites = apps.map((app) => ({
      id: app._id,
      company: app.companyId?.companyName || "Partner Employer",
      role: app.jobTitle || "Medical Coder",
      type: app.interviewType || "Video Call (MS Teams)",
      time: app.interviewScheduledAt ? new Date(app.interviewScheduledAt).toLocaleString("en-IN") : (app.interviewTimeText || "Upcoming"),
      meetingLink: app.interviewMeetingLink || "",
      duration: "45-60 min",
      panel: "Technical Hiring Team",
      status: app.interviewConfirmed ? "confirmed" : "pending",
      logoLetter: (app.companyId?.companyName || "P")[0].toUpperCase(),
      logoBg: "#1A4FB8",
    }));

    res.json({ success: true, invites });
  } catch (err) {
    logger.error(`Fetch candidate invites error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch interview invites." });
  }
});

// POST /api/candidate/invites/:id/confirm - Confirm interview slot
router.post("/invites/:id/confirm", async (req, res) => {
  try {
    const app = await Application.findOne({
      _id: req.params.id,
      candidateId: req.candidateId,
    });
    if (!app) return res.status(404).json({ message: "Interview application not found." });
    if (!["shortlisted", "interviewing"].includes(app.status)) {
      return res.status(400).json({ message: "This interview invite is no longer active." });
    }

    const alreadyConfirmed = app.interviewConfirmed === true;
    app.interviewConfirmed = true;
    app.interviewConfirmedAt = app.interviewConfirmedAt || new Date();
    // Confirming the slot moves the application to the Interviewing stage
    if (app.status === "shortlisted") app.status = "interviewing";
    await app.save();

    // Tell the company (in-app) that the candidate confirmed - best effort
    if (!alreadyConfirmed) {
      try {
        const cand = await Candidate.findById(req.candidateId).select("stage1.fullName email").lean();
        const candName = cand?.stage1?.fullName || cand?.email || "A candidate";
        await Notification.create({
          recipientType: "company",
          recipientId: String(app.companyId),
          title: "Interview slot confirmed",
          message: `${candName} confirmed the interview slot${app.interviewTimeText ? ` (${app.interviewTimeText})` : ""}.`,
          type: "interview_confirmed",
          meta: { source: "candidate", applicationId: String(app._id), candidateId: String(req.candidateId) },
        });
      } catch (notifErr) {
        logger.warn(`Interview confirm notification failed: ${notifErr.message}`);
      }
    }

    res.json({ success: true, status: app.status, message: "Interview slot confirmed successfully!" });
  } catch (err) {
    logger.error(`Confirm interview invite error: ${err.message}`);
    res.status(500).json({ message: "Failed to confirm interview slot." });
  }
});

// POST /api/candidate/employment - Save lifetime employment record
router.post("/employment", async (req, res) => {
  try {
    const { companyName, role, specialty, location, joiningDate, endDate, ctc, employmentType, uan, manager, project } = req.body;

    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const today = new Date().toISOString().split("T")[0];
    const joined = joiningDate || today;
    if (Number.isNaN(new Date(joined).getTime()) || joined > today) {
      return res.status(400).json({ message: "Joining date cannot be in the future." });
    }
    if (endDate) {
      if (Number.isNaN(new Date(endDate).getTime()) || endDate > today) return res.status(400).json({ message: "Last working date cannot be in the future." });
      if (endDate < joined) return res.status(400).json({ message: "Last working date cannot be before the joining date." });
    }

    if (!candidate.stage8) candidate.stage8 = {};
    if (!Array.isArray(candidate.stage8.employmentHistory)) candidate.stage8.employmentHistory = [];
    const isPast = Boolean(endDate);
    const newRecord = {
      id: "emp-" + Date.now(),
      companyName: companyName || "",
      role: role || "",
      specialty: specialty || "",
      location: location || "",
      joiningDate: joined,
      endDate: isPast ? endDate : null,
      ctc: ctc || "",
      employmentType: employmentType || "Full Time",
      uan: uan || "",
      manager: manager || "",
      project: project || "",
      status: isPast ? "past" : "active",
      createdAt: new Date(),
    };

    if (!isPast) {
      // A new current job closes any earlier job that is still open, on the day the new one starts.
      candidate.stage8.employmentHistory = candidate.stage8.employmentHistory.map((j) =>
        j && j.status === "active" && !j.endDate ? { ...j, status: "past", endDate: joined >= String(j.joiningDate || "") ? joined : j.joiningDate } : j
      );
      candidate.stage8.currentEmployment = newRecord;
    }
    candidate.stage8.employmentHistory.unshift(newRecord);
    candidate.stage8.employmentHistory.sort((a, b) => String(b.joiningDate || "").localeCompare(String(a.joiningDate || "")));
    candidate.markModified("stage8");
    await candidate.save();

    syncExperienceNotifications(candidate._id, candidate.stage8.employmentHistory).catch(() => {});

    res.json({
      success: true,
      message: "Employment history record saved to your 30-year Career Passport!",
      employment: newRecord,
    });
  } catch (err) {
    logger.error(`Save candidate employment error: ${err.message}`);
    res.status(500).json({ message: "Failed to save employment record." });
  }
});

// PUT /api/candidate/employment/:id - edit a job in Employment History (any subset of the fields).
// A job confirmed by the employer on Talentera keeps its company, role, dates, CTC and type; see utils/employmentEdit.js.
router.put("/employment/:id", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    const hist = Array.isArray(candidate.stage8?.employmentHistory) ? candidate.stage8.employmentHistory : [];
    const job = hist.find((j) => j && j.id === req.params.id);
    const today = new Date().toISOString().split("T")[0];
    const v = validateEmploymentUpdate(job, req.body, hist, today);
    if (!v.ok) return res.status(v.status).json({ message: v.message });

    const updated = v.data;
    candidate.stage8.employmentHistory = hist.map((j) => (j.id === job.id ? updated : j)).sort(byJoiningDesc);
    const cur = candidate.stage8.currentEmployment;
    if (updated.status === "active") candidate.stage8.currentEmployment = updated;
    else if (cur && cur.id === job.id) candidate.stage8.currentEmployment = null;
    profileUtil.syncJobToPassport(candidate, job.id, updated);
    candidate.markModified("stage8");
    await candidate.save();

    if (!job.verified && (updated.companyName !== job.companyName || updated.role !== job.role)) {
      CompanyReview.updateOne({ candidateId: req.candidateId, employmentId: job.id }, { $set: { companyName: updated.companyName, role: updated.role } }).catch(() => {});
    }
    syncExperienceNotifications(candidate._id, candidate.stage8.employmentHistory).catch(() => {});
    res.json({ success: true, message: "Employment record updated.", employment: updated });
  } catch (err) {
    logger.error(`Edit candidate employment error: ${err.message}`);
    res.status(500).json({ message: "Failed to update employment record." });
  }
});

// DELETE /api/candidate/employment/:id - remove a job from Employment History (not allowed for employer-confirmed jobs)
router.delete("/employment/:id", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    const hist = Array.isArray(candidate.stage8?.employmentHistory) ? candidate.stage8.employmentHistory : [];
    const job = hist.find((j) => j && j.id === req.params.id);
    const can = canDeleteEmployment(job);
    if (!can.ok) return res.status(can.status).json({ message: can.message });

    candidate.stage8.employmentHistory = hist.filter((j) => j.id !== job.id);
    const cur = candidate.stage8.currentEmployment;
    if (cur && cur.id === job.id) {
      candidate.stage8.currentEmployment = candidate.stage8.employmentHistory.find((j) => j && j.status === "active" && !j.endDate) || null;
    }
    profileUtil.syncJobToPassport(candidate, job.id, null);
    candidate.markModified("stage8");
    await candidate.save();

    CompanyReview.deleteOne({ candidateId: req.candidateId, employmentId: job.id }).catch(() => {});
    res.json({ success: true, message: "Employment record deleted." });
  } catch (err) {
    logger.error(`Delete candidate employment error: ${err.message}`);
    res.status(500).json({ message: "Failed to delete employment record." });
  }
});

// PUT /api/candidate/employment/:id/end - mark a job as left (sets the last working date)
router.put("/employment/:id/end", async (req, res) => {
  try {
    const { endDate } = req.body || {};
    const today = new Date().toISOString().split("T")[0];
    if (!endDate || Number.isNaN(new Date(endDate).getTime())) return res.status(400).json({ message: "Please enter your last working date." });
    if (endDate > today) return res.status(400).json({ message: "Last working date cannot be in the future." });

    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    const hist = Array.isArray(candidate.stage8?.employmentHistory) ? candidate.stage8.employmentHistory : [];
    const job = hist.find((j) => j && j.id === req.params.id);
    if (!job) return res.status(404).json({ message: "Employment record not found." });
    if (String(job.joiningDate || "") > endDate) return res.status(400).json({ message: "Last working date cannot be before the joining date." });

    candidate.stage8.employmentHistory = hist.map((j) => (j.id === job.id ? { ...j, endDate, status: "past" } : j));
    if (candidate.stage8.currentEmployment && candidate.stage8.currentEmployment.id === job.id) candidate.stage8.currentEmployment = null;
    candidate.markModified("stage8");
    await candidate.save();
    syncExperienceNotifications(candidate._id, candidate.stage8.employmentHistory).catch(() => {});
    res.json({ success: true, message: "Last working date saved." });
  } catch (err) {
    logger.error(`End candidate employment error: ${err.message}`);
    res.status(500).json({ message: "Failed to update employment record." });
  }
});

// GET /api/candidate/employment/reviews - my reviews of companies I have left
router.get("/employment/reviews", async (req, res) => {
  try {
    const list = await CompanyReview.find({ candidateId: req.candidateId }).lean();
    res.json({ success: true, reviews: list.map((r) => ({ employmentId: r.employmentId, rating: r.rating, recommend: r.recommend, oneLine: r.oneLine, anonymous: r.anonymous, verified: r.verified, updatedAt: r.updatedAt })) });
  } catch (err) { res.status(500).json({ message: "Failed to load your reviews." }); }
});

// POST /api/candidate/employment/:id/review { rating 1-5, recommend: boolean, oneLine, anonymous } - review a company after leaving it
router.post("/employment/:id/review", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId).select("stage1 stage8").lean();
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    const job = (candidate.stage8?.employmentHistory || []).find((j) => j && j.id === req.params.id);
    const v = validateReview(req.body, job);
    if (!v.ok) return res.status(400).json({ message: v.message });
    const doc = await CompanyReview.findOneAndUpdate(
      { candidateId: req.candidateId, employmentId: job.id },
      { $set: { ...v.data, companyId: job.verified && job.companyId ? job.companyId : null, companyName: job.companyName || "", role: job.role || "", verified: Boolean(job.verified && job.companyId), authorName: candidate.stage1?.fullName || "" } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    res.json({ success: true, message: "Thanks - your review is saved.", review: { employmentId: doc.employmentId, rating: doc.rating, recommend: doc.recommend, oneLine: doc.oneLine, anonymous: doc.anonymous, verified: doc.verified } });
  } catch (err) {
    logger.error(`Company review error: ${err.message}`);
    res.status(500).json({ message: "Could not save your review." });
  }
});

// GET /api/candidate/employment/experience - total experience, per-role tenure, unlock state and milestones
router.get("/employment/experience", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId).select("stage8 candidateType candidateTypes").lean();
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    const history = candidate.stage8?.employmentHistory || [];
    await syncExperienceNotifications(req.candidateId, history).catch(() => {});
    const experience = computeExperience(history);
    const unlockedAt = candidate.stage8?.opportunitiesUnlockedAt || null;
    experience.opportunities = {
      state: opportunityState(experience, unlockedAt, candidate.candidateType || "fresher"),
      unlockedAt,
    };
    res.json({ success: true, experience });
  } catch (err) {
    logger.error(`Candidate experience error: ${err.message}`);
    res.status(500).json({ message: "Failed to load experience." });
  }
});

// POST /api/candidate/employment/unlock-opportunities
// Fresher with 6+ months of total experience activates experienced-job access: the Experienced profile is created
// (pre-filled from the fresher data) or switched to, and the employment history is carried across.
router.post("/employment/unlock-opportunities", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const history = Array.isArray(candidate.stage8?.employmentHistory) ? candidate.stage8.employmentHistory : [];
    const exp = computeExperience(history);
    const activeType = profileUtil.activeType(candidate);
    const alreadyUnlocked = Boolean(candidate.stage8?.opportunitiesUnlockedAt);
    if (!alreadyUnlocked && activeType !== "experienced" && !exp.unlocked) {
      return res.status(403).json({ message: "Opportunities unlock after 6 months of total experience." });
    }

    const unlockedAt = candidate.stage8?.opportunitiesUnlockedAt || new Date().toISOString();
    const carried = {
      employmentHistory: history,
      currentEmployment: candidate.stage8?.currentEmployment || null,
      opportunitiesUnlockedAt: unlockedAt,
    };

    if (activeType === "fresher") {
      // stamp the flag on the fresher profile first so it is stashed with it
      candidate.stage8 = { ...(candidate.stage8 || {}), opportunitiesUnlockedAt: unlockedAt };
      candidate.markModified("stage8");
      if (profileUtil.typesOf(candidate).includes("experienced")) profileUtil.switchProfile(candidate, "experienced");
      else await profileUtil.addProfile(candidate, "experienced");
    }
    candidate.stage8 = { ...(candidate.stage8 || {}), ...carried };
    candidate.markModified("stage8");
    // Jobs from Employment History become the (draft) Employment Timeline in the Work Experience tab
    profileUtil.mergeEmploymentIntoPassport(candidate);
    await candidate.save();

    if (!alreadyUnlocked) {
      Notification.create({
        recipientType: "candidate",
        recipientId: String(candidate._id),
        title: "Opportunities unlocked",
        message: "Congratulations! Your 6 months of experience are verified. Experienced-job opportunities are now unlocked on your Experienced dashboard.",
        type: "system",
        meta: { key: `exp:opportunities-unlocked`, source: "admin", senderName: "Talentera Career Passport" },
      }).catch(() => {});
    }
    res.json({ success: true, candidate, state: "completed" });
  } catch (err) {
    logger.error(`Unlock opportunities error: ${err.message}`);
    res.status(500).json({ message: "Couldn't unlock opportunities. Please try again." });
  }
});

// POST /api/candidate/support-ticket - Submit real candidate support ticket
router.post("/support-ticket", async (req, res) => {
  try {
    const { category, message } = req.body;
    const ticketId = "TLN-" + Math.floor(100000 + Math.random() * 900000);

    logger.info(`Support ticket created: ${ticketId} by candidate ${req.candidateId} [${category}]: ${String(message || "").slice(0, 100)}`);

    res.json({
      success: true,
      ticketId,
      message: `Support ticket ${ticketId} received. Our success team will respond within 2-4 hours.`,
    });
  } catch (err) {
    logger.error(`Submit support ticket error: ${err.message}`);
    res.status(500).json({ message: "Failed to submit support ticket." });
  }
});

// POST /api/candidate/renewal-reminders/check - Check & trigger AAPC 1-month renewal reminders
router.post("/renewal-reminders/check", async (req, res) => {
  try {
    const result = await checkAndSendRenewalReminders();
    res.json({ success: true, ...result });
  } catch (err) {
    logger.error(`Renewal reminders trigger error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to run renewal reminder check." });
  }
});

function buildCandidateSettings(candidate) {
  const s8 = candidate?.stage8 || {};
  const ds = candidate?.dashboardSettings || {};
  const liveForHiring = typeof s8.liveForHiring === "boolean"
    ? s8.liveForHiring
    : Boolean(s8.isLive || s8.consent || candidate?.isSubmitted);
  return {
    liveForHiring,
    availableImmediately: ds.availableImmediately !== undefined ? Boolean(ds.availableImmediately) : Boolean(s8.availableImmediately),
    openToRelocation: ds.openToRelocation !== undefined ? Boolean(ds.openToRelocation) : Boolean(s8.openToRelocation),
    usNightShift: ds.usNightShift !== undefined ? Boolean(ds.usNightShift) : Boolean(s8.usNightShift),
    smsOnInterview: ds.smsOnInterview !== undefined ? Boolean(ds.smsOnInterview) : true,
    learningReminders: Boolean(ds.learningReminders),
    dataConsentActive: ds.dataConsentActive !== undefined ? Boolean(ds.dataConsentActive) : true,
    anonymizeRejections: ds.anonymizeRejections !== undefined ? Boolean(ds.anonymizeRejections) : true,
    twoFactorAuth: Boolean(ds.twoFactorAuth),
  };
}

// GET /api/candidate/settings - Read candidate dashboard & hiring settings
router.get("/settings", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    res.json({ success: true, settings: buildCandidateSettings(candidate) });
  } catch (err) {
    logger.error(`Load candidate settings error: ${err.message}`);
    res.status(500).json({ message: "Failed to load settings." });
  }
});

// PUT /api/candidate/settings - Update candidate dashboard & hiring settings
router.put("/settings", async (req, res) => {
  try {
    const {
      liveForHiring,
      preferredCities,
      stealthMode,
      availableImmediately,
      openToRelocation,
      usNightShift,
      smsOnInterview,
      learningReminders,
      dataConsentActive,
      anonymizeRejections,
      twoFactorAuth,
    } = req.body || {};
    const candidate = await Candidate.findById(req.candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    if (!candidate.stage8 || typeof candidate.stage8 !== "object") candidate.stage8 = {};
    if (!candidate.dashboardSettings || typeof candidate.dashboardSettings !== "object") {
      candidate.dashboardSettings = {};
    }

    if (typeof liveForHiring === "boolean") {
      candidate.stage8.liveForHiring = liveForHiring;
      candidate.stage8.isLive = liveForHiring;
    }
    if (typeof stealthMode === "boolean") candidate.stage8.stealthMode = stealthMode;
    if (Array.isArray(preferredCities)) candidate.stage8.preferredCities = preferredCities;

    const settingKeys = [
      "availableImmediately",
      "openToRelocation",
      "usNightShift",
      "smsOnInterview",
      "learningReminders",
      "dataConsentActive",
      "anonymizeRejections",
      "twoFactorAuth",
    ];
    const incoming = {
      availableImmediately,
      openToRelocation,
      usNightShift,
      smsOnInterview,
      learningReminders,
      dataConsentActive,
      anonymizeRejections,
      twoFactorAuth,
    };
    for (const k of settingKeys) {
      if (typeof incoming[k] === "boolean") {
        candidate.dashboardSettings[k] = incoming[k];
      }
    }
    if (typeof availableImmediately === "boolean") candidate.stage8.availableImmediately = availableImmediately;
    if (typeof openToRelocation === "boolean") candidate.stage8.openToRelocation = openToRelocation;
    if (typeof usNightShift === "boolean") candidate.stage8.usNightShift = usNightShift;

    candidate.markModified("stage8");
    candidate.markModified("dashboardSettings");
    await candidate.save();

    res.json({
      success: true,
      message: "Settings saved successfully!",
      settings: buildCandidateSettings(candidate),
      stage8: candidate.stage8,
      dashboardSettings: candidate.dashboardSettings,
    });
  } catch (err) {
    logger.error(`Save candidate settings error: ${err.message}`);
    res.status(500).json({ message: "Failed to save settings." });
  }
});

// ===========================================================================
// ACADEMY ASSESSMENTS - tests built by the candidate's own academy
// ===========================================================================
async function academyIdsForCandidate(candidate) {
  const ids = new Set();
  if (candidate.stage2?.academyId) ids.add(String(candidate.stage2.academyId));
  const invites = await StudentInvite.find({
    $or: [{ candidateId: candidate._id }, { email: String(candidate.email || "").toLowerCase().trim() }],
  }, { academyId: 1 }).lean();
  invites.forEach((i) => i.academyId && ids.add(String(i.academyId)));
  return [...ids];
}

function assessmentVisibleTo(a, candidate) {
  if (a.status !== "published") return false;
  if (!a.batchCodes || a.batchCodes.length === 0) return true;
  const batch = String(candidate.stage2?.batch || "").toLowerCase();
  return a.batchCodes.some((b) => batch && (batch === String(b).toLowerCase() || batch.includes(String(b).toLowerCase())));
}

// GET /api/candidate/academy-assessments
router.get("/academy-assessments", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId).lean();
    if (!candidate) return res.status(404).json({ message: "Candidate profile not found." });
    const academyIds = await academyIdsForCandidate(candidate);
    if (academyIds.length === 0) return res.json({ assessments: [], hasAcademy: false });
    const list = await AcademyAssessment.find({ academyId: { $in: academyIds }, status: "published" }).sort({ createdAt: -1 }).lean();
    const mine = await AcademyAssessmentResult.find({ candidateId: req.candidateId, assessmentId: { $in: list.map((a) => a._id) } }).lean();
    const byAssessment = new Map(mine.map((r) => [String(r.assessmentId), r]));
    res.json({
      hasAcademy: true,
      assessments: list.filter((a) => assessmentVisibleTo(a, candidate)).map((a) => {
        const r = byAssessment.get(String(a._id));
        return {
          _id: a._id,
          title: a.title,
          course: a.course,
          instructions: a.instructions,
          durationMins: a.durationMins,
          passPercentage: a.passPercentage,
          questionCount: a.questions.length,
          totalMarks: a.questions.reduce((sum, q) => sum + (q.marks || 0), 0),
          attempt: r ? { status: r.status, scorePct: r.status === "graded" ? r.scorePct : null, submittedAt: r.createdAt } : null,
        };
      }),
    });
  } catch (err) {
    logger.error(`Candidate academy assessments list error: ${err.message}`);
    res.status(500).json({ message: "Failed to load academy assessments." });
  }
});

// GET /api/candidate/academy-assessments/:id - the paper, with answers stripped
router.get("/academy-assessments/:id", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId).lean();
    const a = await AcademyAssessment.findById(req.params.id).lean();
    if (!candidate || !a) return res.status(404).json({ message: "Assessment not found." });
    const academyIds = await academyIdsForCandidate(candidate);
    if (!academyIds.includes(String(a.academyId)) || !assessmentVisibleTo(a, candidate)) {
      return res.status(404).json({ message: "Assessment not found." });
    }
    const existing = await AcademyAssessmentResult.findOne({ candidateId: req.candidateId, assessmentId: a._id }).lean();
    if (existing) return res.status(409).json({ message: "You have already taken this assessment.", attempt: { status: existing.status, scorePct: existing.status === "graded" ? existing.scorePct : null } });
    res.json({
      assessment: {
        _id: a._id,
        title: a.title,
        instructions: a.instructions,
        durationMins: a.durationMins,
        passPercentage: a.passPercentage,
        questions: a.questions.map((q) => ({ _id: q._id, type: q.type, text: q.text, options: q.type === "mcq" ? q.options : [], marks: q.marks })),
      },
    });
  } catch (err) {
    logger.error(`Candidate academy assessment fetch error: ${err.message}`);
    res.status(500).json({ message: "Failed to load the assessment." });
  }
});

// POST /api/candidate/academy-assessments/:id/submit  body: { answers: [{ questionId, response }] }
router.post("/academy-assessments/:id/submit", async (req, res) => {
  try {
    const candidate = await Candidate.findById(req.candidateId).lean();
    const a = await AcademyAssessment.findById(req.params.id).lean();
    if (!candidate || !a) return res.status(404).json({ message: "Assessment not found." });
    const academyIds = await academyIdsForCandidate(candidate);
    if (!academyIds.includes(String(a.academyId)) || !assessmentVisibleTo(a, candidate)) {
      return res.status(404).json({ message: "Assessment not found." });
    }
    const already = await AcademyAssessmentResult.findOne({ candidateId: req.candidateId, assessmentId: a._id }).lean();
    if (already) return res.status(409).json({ message: "You have already taken this assessment." });

    const { raw, total, needsReview, detail } = gradeSubmission(a, req.body.answers);
    const result = await AcademyAssessmentResult.create({
      academyId: a.academyId,
      assessmentId: a._id,
      assessmentTitle: a.title,
      candidateId: req.candidateId,
      candidateEmail: candidate.email,
      rawScore: raw,
      totalMarks: total,
      scorePct: total > 0 ? Math.round((raw / total) * 100) : 0,
      source: "platform",
      status: needsReview ? "pending_review" : "graded",
      answers: detail,
      conductedOn: new Date(),
    });
    if (!needsReview) await recomputeCandidateAcademyScore(req.candidateId);
    res.json({
      success: true,
      status: result.status,
      scorePct: result.status === "graded" ? result.scorePct : null,
      passed: result.status === "graded" ? result.scorePct >= a.passPercentage : null,
      message: needsReview
        ? "Submitted. Your academy will mark the written answers and your score will appear after that."
        : "Submitted. Your score has been added to your verification.",
    });
  } catch (err) {
    logger.error(`Candidate academy assessment submit error: ${err.message}`);
    res.status(500).json({ message: "Failed to submit the assessment." });
  }
});

module.exports = router;
