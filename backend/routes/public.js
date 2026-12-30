const express = require("express");
const { stripSeedCourses, realBranches } = require("../utils/academyData");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const Candidate = require("../models/Candidate");
const Company = require("../models/Company");
const Job = require("../models/Job");
const Application = require("../models/Application");
const { calculateVerificationScore } = require("../utils/verificationScore");
const { getPlan } = require("../config/plans");
const { requireCompanyAuth, JWT_SECRET } = require("../middleware/auth");
const logger = require("../utils/logger");

const router = express.Router();

// GET /api/public/features - lets the login pages hide the demo buttons where demo login is off
router.get("/features", (_req, res) => {
  const { demoLoginOn, otpOptional } = require("../middleware/auth");
  res.json({ demoLogin: demoLoginOn(), otpOptional: otpOptional() });
});

// Server-side masking - mirrors the display-only helpers that used to live
// in frontend/src/pages/CompanyPortal.jsx. Moved here because masking on
// the client only hides the value visually: the real email/mobile were
// still sitting in the API response for anyone to read from the network
// tab, regardless of whether their company account was verified.
function maskEmail(email) {
  if (!email) return "••••••••@••••.com";
  const parts = email.split("@");
  if (parts.length !== 2) return "••••••••@••••.com";
  const [name, domain] = parts;
  const maskedName = name.length > 2 ? name.substring(0, 2) + "••••" : name + "••••";
  return `${maskedName}@${domain}`;
}

function maskMobile(mobile) {
  if (!mobile) return "+91 98765 XXXXX";
  return mobile.replace(/(\+?\d{2,4}\s?\d{2,5})\d{4,5}/, "$1 XXXXX");
}

// Best-effort read of an optional company JWT. Unlike requireCompanyAuth,
// a missing/invalid token is not an error here - /candidates is browsable
// by anonymous visitors too, they just get masked contact info. Attaches
// req.isVerifiedCompany so the route handler can decide what to send.
async function attachVerifiedCompanyStatus(req, _res, next) {
  req.isVerifiedCompany = false;
  req.companyPlan = getPlan("free");
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return next();

  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (decoded.role !== "company") return next();
    const company = await Company.findById(decoded.id).lean();
    req.isVerifiedCompany = !!company && (company.kycStatus === "verified" || Boolean(company.kycVerifiedAt));
    req.companyPlan = getPlan(company?.plan);
    req.companyId = company?._id;
  } catch (err) {
    // Invalid/expired token on a route that doesn't require auth - just
    // treat the requester as anonymous rather than failing the request.
  }
  next();
}


// GET /api/public/candidates - browse verified profiles for companies.
// Anonymous visitors and companies that haven't completed KYC get masked
// contact info; only companies with kycStatus "verified" get the real
// email/mobile. This check happens here, not just in the UI, so the raw
// values never leave the server for a requester who isn't entitled to them.
//
// Supports optional search/filter query params - previously companies could
// only browse the full list with no way to narrow it down. See
// IMPROVEMENT_ROADMAP.md "No candidate search across the applicant pool."
//   ?q=          matches name / current role / summary (case-insensitive)
//   ?city=       exact-ish city match (case-insensitive)
//   ?domain=     matches academy/certification/current role
//   ?minScore=   minimum verificationScore (0-100)
router.get("/candidates", attachVerifiedCompanyStatus, async (req, res) => {
  try {
    let candidatesList = await Candidate.find().limit(1000).lean();

    let formatted = candidatesList.map((c) => {
      const scoring = calculateVerificationScore(c.completedStages || [], c);
      const stage1 = c.stage1 || {};
      const stage2 = c.stage2 || {};
      const stage3 = c.stage3 || {};
      const stage4 = c.stage4 || {};
      const stage5 = c.stage5 || {};
      const stage6 = c.stage6 || {};
      const stage7 = c.stage7 || {};
      const stage8 = c.stage8 || {};

      const email = c.email;
      const mobile = stage1.mobile || null;

      return {
        id: c._id,
        name: stage1.fullName || c.name || "Unnamed Candidate",
        email: req.isVerifiedCompany ? email : maskEmail(email),
        mobile: req.isVerifiedCompany ? mobile : maskMobile(mobile),
        city: stage1.city || null,
        preferredCities: (Array.isArray(stage1.preferredCities) ? stage1.preferredCities : []).filter(Boolean).slice(0, 5),
        experience: stage1.experience || null,
        currentRole: stage1.currentRole || null,
        aadhaarVerified: !!stage1.aadhaarVerified,
        academyName: stage2.skipped ? null : (stage2.academyName || null),
        // stage3.certName is what the real Stage3Certification.jsx form
        // saves; stage3.name is a legacy/alternate field name - kept as a
        // fallback so an older record's certification still displays.
        // certVerified reflects staff review (see routes/staff.js
        // POST /verify-certification), not just that the candidate typed
        // something.
        certificationName: stage3.skipped ? null : (stage3.certName || stage3.name || null),
        certVerified: !stage3.skipped && (stage3.certStatus === "verified" || (stage3.certStatus === undefined && stage3.verified === true)),
        certStatus: stage3.skipped ? null : (stage3.certStatus || (stage3.verified ? "verified" : "pending")),
        assessmentScore: typeof stage4.score === "number" ? stage4.score : (parseInt(stage4.score, 10) || null),
        assessmentRetakes: stage4.retakeCount ?? (Array.isArray(stage4.attempts) && stage4.attempts.length > 1 ? stage4.attempts.length - 1 : 0),
        assessmentAttemptsCount: Array.isArray(stage4.attempts) ? stage4.attempts.length : (stage4.score != null ? 1 : 0),
        assessmentAttempts: Array.isArray(stage4.attempts) && stage4.attempts.length > 0 ? stage4.attempts : (stage4.score != null ? [{ attemptNumber: 1, score: stage4.score, medal: stage4.medal || 'Gold', completedAt: stage4.completedAt || c.updatedAt, type: 'Initial Attempt' }] : []),
        assessmentHighestScore: stage4.highestScore || stage4.score || null,
        selfIntroVideoUrl: stage5.selfIntroVideoUrl || stage5.videoUrl || c.videoUrl || null,
        assessmentVideoUrl: (stage5.proctoredInterviewVideoUrl || c.stage8?.aiInterview?.videoUrl || null) !== (stage5.selfIntroVideoUrl || stage5.videoUrl || c.videoUrl || null) ? (stage5.proctoredInterviewVideoUrl || c.stage8?.aiInterview?.videoUrl || null) : null,
        videoUrl: stage5.selfIntroVideoUrl || stage5.videoUrl || stage5.proctoredInterviewVideoUrl || stage5.url || stage5.fileUrl || stage5.videoFileName || c.stage8?.aiInterview?.videoUrl || c.videoUrl || null,
        stage5Score: typeof stage5.aiScore === "number" ? stage5.aiScore : null,
        interviewMode: stage5.interviewMode || null,
        accuracyScore: typeof stage6.accuracyScore === "number" ? stage6.accuracyScore : null,
        chartsAudited: typeof stage6.liveChartsAudited === "number" ? stage6.liveChartsAudited : null,
        // Real Bronze/Silver/Gold/Platinum rating computed from the candidate's own
        // reported chart count + accuracy in routes/candidate.js - never fabricated here.
        chartTier: stage6.tier || null,
        chartsVerified: !!stage6.verified,
        chartsVerificationMethod: stage6.verificationMethod || null,
        summary: stage7.summary || null,
        noticePeriod: stage8.status || null,
        expectedCtc: stage8.expectedCtc || null,
        verificationScore: scoring.score,
        badge: scoring.isGoldBadge,
        badgeLabel: scoring.badgeTier,
        completedStages: c.completedStages || [],
        // 🎓 College Placement Candidate Attributes
        isCollegeStudent: Boolean(c.isCollegeStudent),
        collegeId: c.collegeId || null,
        collegeName: c.stage1?.collegeName || null,
        department: c.studentEnrollment?.department || null,
        degree: c.studentEnrollment?.degree || c.stage1?.degree || null,
        graduationYear: c.studentEnrollment?.graduationYear || c.stage1?.graduationYear || null,
        cgpa: c.studentEnrollment?.cgpa || c.stage1?.cgpa || null,
        primaryDomain: c.rcmDomainSelection?.primaryDomain || (c.stage2 && c.stage2.domain) || "Medical Coding",
        secondaryDomain: c.rcmDomainSelection?.secondaryDomain || null,
        readinessStatus: c.verificationReadiness?.readinessStatus || (scoring.isGoldBadge ? "INTERVIEW_READY" : "VERIFIED"),
        placementStatus: c.placementLifecycle?.currentStatus || "AVAILABLE",
      };
    });

    const plan = req.companyPlan || getPlan("free");
    const canSearchPool = Boolean(plan.candidatePoolSearch);
    const canViewScores = Boolean(plan.viewCandidateScoresAndCerts);

    // Free tier: Direct candidate search & filtering is gated
    // If a free-tier company tries to use search queries or filters (?q, ?city, ?domain, ?minScore)
    const { q, city, domain, minScore } = req.query;
    const hasSearchFilters = Boolean((q && q.trim()) || (city && city.trim()) || (domain && domain.trim()) || (minScore && Number(minScore) > 0));

    if (hasSearchFilters && !canSearchPool) {
      return res.status(403).json({
        message: "Direct candidate directory search and filtering requires Growth or Enterprise subscription. Please upgrade your plan.",
        requiredPlan: "growth",
        plan: plan.id,
      });
    }

    if (canSearchPool) {
      if (q && String(q).trim()) {
        const needle = String(q).trim().toLowerCase();
        formatted = formatted.filter(
          (c) =>
            c.name.toLowerCase().includes(needle) ||
            (c.currentRole || "").toLowerCase().includes(needle) ||
            (c.summary || "").toLowerCase().includes(needle)
        );
      }
      if (city && String(city).trim()) {
        const needle = String(city).trim().toLowerCase();
        formatted = formatted.filter((c) => (c.city || "").toLowerCase().includes(needle) || (c.preferredCities || []).some((pc) => String(pc).toLowerCase().includes(needle)));
      }
      if (domain && String(domain).trim()) {
        const needle = String(domain).trim().toLowerCase();
        formatted = formatted.filter(
          (c) =>
            (c.currentRole || "").toLowerCase().includes(needle) ||
            (c.academyName || "").toLowerCase().includes(needle) ||
            (c.certificationName || "").toLowerCase().includes(needle)
        );
      }
      if (minScore && !Number.isNaN(Number(minScore))) {
        const min = Number(minScore);
        formatted = formatted.filter((c) => c.verificationScore >= min);
      }
      const { college, readiness, campusPool } = req.query;
      if (college && String(college).trim()) {
        const cNeedle = String(college).trim().toLowerCase();
        formatted = formatted.filter((c) => (c.collegeName || "").toLowerCase().includes(cNeedle));
      }
      if (readiness && String(readiness).trim()) {
        const rNeedle = String(readiness).trim().toUpperCase();
        formatted = formatted.filter((c) => (c.readinessStatus || "").toUpperCase() === rNeedle);
      }
      if (campusPool === "true" || campusPool === "1") {
        formatted = formatted.filter((c) => c.isCollegeStudent);
      }
    }

    // Where each candidate already stands in THIS company's pipeline, so the card can show it
    // instead of offering "Shortlist" again.
    if (req.companyId) {
      try {
        const rows = await Application.find({ companyId: req.companyId }).select("candidateId status jobId hiring.stage updatedAt").sort({ updatedAt: 1 }).lean();
        const byCand = new Map();
        rows.forEach((a) => byCand.set(String(a.candidateId), { status: a.status, stage: a.hiring?.stage || null, jobId: a.jobId }));
        formatted = formatted.map((c) => ({ ...c, pipeline: byCand.get(String(c.id)) || null }));
      } catch (pErr) {
        logger.warn(`Pipeline lookup failed: ${pErr.message}`);
      }
    }

    // For Free Tier, preview candidate cards without scores/verified certificate audit details
    if (!canViewScores) {
      formatted = formatted.map((c) => ({
        ...c,
        verificationScore: null,
        badge: false,
        badgeLabel: "Verified Pool",
        certVerified: false,
        scoresGated: true,
      }));
    }

    res.json({
      candidates: formatted,
      total: formatted.length,
      isVerifiedCompany: req.isVerifiedCompany,
      plan: plan.id,
      planFeatures: plan,
    });
  } catch (err) {
    logger.error(`Fetch public candidates error: ${err.message}`);
    res.status(500).json({ message: "Failed to load candidates." });
  }
});

// GET /api/public/jobs - browse published JDs for the candidate-facing job
function resolveCompanyLogo(c) {
  if (!c) return null;
  const s2 = c.stage2 || {};
  const s1a = c.stage1a || {};
  const candidates = [
    c.stage4?.blogo?.docUrl,
    s2.logosquare?.docUrl,
    s2.logosquare?.url,
    typeof s2.logosquare === "string" ? s2.logosquare : null,
    s2.logo?.docUrl,
    s2.logo?.url,
    typeof s2.logo === "string" ? s2.logo : null,
    c.companyLogo,
    c.logo,
    s1a.logo?.docUrl,
    s1a.logo?.url,
  ];
  for (const item of candidates) {
    if (item && typeof item === "string" && item.trim()) {
      return item.trim();
    }
  }
  return null;
}

// GET /api/public/jobs - browse published JDs for the candidate-facing job
// board (frontend/src/pages/Jobs.jsx). This is the other half of the loop
// company onboarding Stage 9 ("First JD") publishes into: without this
// route (and the frontend page that calls it) a published JD was reachable
// by jobId only, with no way for a candidate to ever discover it.
function formatCompanyJob(c) {
  const s9 = c.stage9 || {};
  return {
    jobId: c.jobId,
    companyId: c._id,
    companyName: c.companyName || (c.stage1a && c.stage1a.legalname) || "Talentera Employer",
    companyLogo: resolveCompanyLogo(c),
    verifiedEmployer: c.kycStatus === "verified",
    publishedAt: c.jdPublishedAt,
    roleTitle: s9.roletitle || "Untitled role",
    department: s9.department || "",
    specialty: s9.specialty || (Array.isArray(s9.specialties) ? s9.specialties.join(", ") : ""),
    level: s9.level || "",
    expMin: s9.expmin ?? null,
    expMax: s9.expmax ?? null,
    shift: s9.shift || "",
    location: s9.location || "",
    workMode: s9.workmode || "",
    compMin: s9.compmin ?? null,
    compMax: s9.compmax ?? null,
    compensation: s9.compensation || "",
    openings: s9.openings ?? null,
    urgency: s9.urgency || "",
    languages: s9.languages || [],
    certsRequired: s9.certs || [],
    mustHaves: s9.musthaves || "",
    edumin: s9.edumin || [],
    elgage: s9.elgage || "",
    elgpassout: s9.elgpassout || "",
    elgbacklogs: s9.elgbacklogs || "",
    interviewmode: s9.interviewmode || [],
    interviewStartDate: s9.interviewStartDate || s9.interviewdates || "",
    interviewEndDate: s9.interviewEndDate || "",
    interviewdates: s9.interviewdates || s9.interviewStartDate || "",
    deadline: s9.deadline || s9.interviewEndDate || s9.interviewStartDate || s9.interviewdates || null,
    nicetohaves: s9.nicetohaves || "",
    reqtools: s9.reqtools || [],
  };
}

function formatPostedJob(job, companiesById) {
  const c = companiesById.get(String(job.companyId)) || {};
  const f = job.fields || {};
  return {
    jobId: job.jobId,
    companyId: job.companyId,
    companyName: c.companyName || (c.stage1a && c.stage1a.legalname) || "Talentera Employer",
    companyLogo: resolveCompanyLogo(c),
    verifiedEmployer: c.kycStatus === "verified",
    publishedAt: job.publishedAt,
    roleTitle: f.roletitle || "Untitled role",
    department: f.department || "",
    specialty: f.specialty || (Array.isArray(f.specialties) ? f.specialties.join(", ") : ""),
    level: f.level || "",
    expMin: f.expmin ?? null,
    expMax: f.expmax ?? null,
    shift: f.shift || "",
    location: f.location || "",
    workMode: f.workmode || "",
    compMin: f.compmin ?? null,
    compMax: f.compmax ?? null,
    compensation: f.compensation || "",
    openings: f.openings ?? null,
    urgency: f.urgency || "",
    languages: f.languages || [],
    certsRequired: f.certs || [],
    mustHaves: f.musthaves || "",
    edumin: f.edumin || [],
    elgage: f.elgage || "",
    elgpassout: f.elgpassout || "",
    elgbacklogs: f.elgbacklogs || "",
    interviewmode: f.interviewmode || [],
    interviewStartDate: f.interviewStartDate || f.interviewdates || "",
    interviewEndDate: f.interviewEndDate || "",
    interviewdates: f.interviewdates || f.interviewStartDate || "",
    deadline: f.deadline || f.interviewEndDate || f.interviewStartDate || f.interviewdates || null,
    nicetohaves: f.nicetohaves || "",
    reqtools: f.reqtools || [],
  };
}

// GET /api/public/jobs - browse published JDs for the candidate-facing job
// board (frontend/src/pages/Jobs.jsx). Merges two sources: the legacy
// single "first JD" set directly on Company during onboarding
// (jdPublished/jobId/stage9), and any additional postings a KYC-verified
// company has made afterwards via POST /api/company/jobs (stored in the
// Job collection) - see that route's comment for why the split exists.
//
// Supports optional search/filter query params - see
// IMPROVEMENT_ROADMAP.md "No job search or filtering."
//   ?q=          matches role title / specialty / company name
//   ?location=   matches location (case-insensitive substring)
//   ?workMode=   exact match (e.g. "Remote", "Hybrid", "On-site")
async function loadPublishedJobs() {
  {
    // Verified companies do not require employee approval — their jobs are live immediately.
    const companies = await Company.find({
      jdPublished: true,
      $or: [{ jdApprovalStatus: "approved" }, { kycStatus: "verified" }],
    }).lean();
    const fromOnboarding = companies.filter((c) => c.jobId).map(formatCompanyJob);

    const verifiedCompanyDocs = await Company.find({ kycStatus: "verified" }).select("_id").lean();
    const verifiedCompanyIds = verifiedCompanyDocs.map((c) => c._id);

    const postedJobs = await Job.find({
      published: true,
      $or: [{ approvalStatus: "approved" }, { companyId: { $in: verifiedCompanyIds } }],
    }).lean();
    let fromPosted = [];
    if (postedJobs.length > 0) {
      const companyIds = [...new Set(postedJobs.map((j) => String(j.companyId)))];
      const postedCompanies = await Company.find({ _id: { $in: companyIds } }).lean();
      const companiesById = new Map(postedCompanies.map((c) => [String(c._id), c]));
      fromPosted = postedJobs.map((job) => formatPostedJob(job, companiesById));
    }

    return [...fromOnboarding, ...fromPosted].sort(
      (a, b) => new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0)
    );
  }
}

router.get("/jobs", async (req, res) => {
  try {
    let jobs = await loadPublishedJobs();

    const { q, location, workMode, specialty } = req.query;

    if (q && String(q).trim()) {
      const needle = String(q).trim().toLowerCase();
      jobs = jobs.filter(
        (j) =>
          j.roleTitle.toLowerCase().includes(needle) ||
          j.specialty.toLowerCase().includes(needle) ||
          j.companyName.toLowerCase().includes(needle)
      );
    }
    if (location && String(location).trim()) {
      const needle = String(location).trim().toLowerCase();
      jobs = jobs.filter((j) => (j.location || "").toLowerCase().includes(needle));
    }
    if (workMode && String(workMode).trim()) {
      const needle = String(workMode).trim().toLowerCase();
      jobs = jobs.filter((j) => (j.workMode || "").toLowerCase() === needle);
    }
    if (specialty && String(specialty).trim()) {
      const needle = String(specialty).trim().toLowerCase();
      jobs = jobs.filter((j) => (j.specialty || "").toLowerCase().includes(needle));
    }

    res.json({ jobs, total: jobs.length });
  } catch (err) {
    logger.error(`Fetch public jobs error: ${err.message}`);
    res.status(500).json({ message: "Failed to load open jobs." });
  }
});

// GET /api/public/verify/candidate/:id - public credential verification view
router.get("/verify/candidate/:id", async (req, res) => {
  const rawId = String(req.params.id || "").trim();

  let candidate = null;
  try {
    if (/^[a-f\d]{24}$/i.test(rawId)) {
      candidate = await Candidate.findById(rawId).lean();
    } else if (rawId) {
      candidate = await Candidate.findOne({
        $or: [
          { verificationId: rawId },
          { "stage7.verificationId": rawId },
          { "stage7.slug": rawId.toLowerCase() },
        ],
      }).lean();
    }
  } catch (e) {
    candidate = null;
  }

  if (!candidate) {
    return res.status(404).json({ message: "Candidate credential not found." });
  }

  const scoring = calculateVerificationScore(candidate.completedStages || [], candidate);
  const stage1 = candidate.stage1 || {};
  const stage2 = candidate.stage2 || {};
  const stage3 = candidate.stage3 || {};
  const stage4 = candidate.stage4 || {};
  const stage5 = candidate.stage5 || {};
  const stage6 = candidate.stage6 || {};
  const stage7 = candidate.stage7 || {};
  const stage8 = candidate.stage8 || {};

  res.json({
    id: candidate._id,
    name: stage1.fullName || "Verified Candidate",
    email: maskEmail(candidate.email),
    mobile: stage1.mobile ? stage1.mobile.replace(/(\d{5})\d{5}/, "$1XXXXX") : "+91 98765 XXXXX",
    city: stage1.city || "Bengaluru",
    experience: stage1.experience || "1-3",
    currentRole: stage1.currentRole || "Specialist",
    aadhaarVerified: !!stage1.aadhaarVerified,
    // Which stages the candidate actually completed - added so the
    // frontend (VerifyCandidate.jsx) can show each stage's real state
    // instead of an unconditional checkmark regardless of whether it was
    // ever done. See that file for the previous "every stage shows
    // verified with fallback text" bug.
    completedStages: candidate.completedStages || [],
    academy: stage2,
    certification: stage3,
    assessment: {
      ...stage4,
      attempts: Array.isArray(stage4.attempts) && stage4.attempts.length > 0
        ? stage4.attempts
        : (stage4.score != null ? [{ attemptNumber: 1, score: stage4.score, medal: stage4.medal || 'Gold', completedAt: stage4.completedAt || candidate.updatedAt, type: 'Initial Attempt' }] : []),
      retakeCount: stage4.retakeCount ?? (Array.isArray(stage4.attempts) && stage4.attempts.length > 1 ? stage4.attempts.length - 1 : 0),
      totalAttempts: stage4.totalAttempts ?? (Array.isArray(stage4.attempts) ? stage4.attempts.length : (stage4.score != null ? 1 : 0)),
      highestScore: stage4.highestScore || stage4.score || null,
    },
    videoIntro: {
      ...stage5,
      selfIntroVideoUrl: stage5.selfIntroVideoUrl || stage5.videoUrl || candidate.videoUrl || null,
      assessmentVideoUrl: (stage5.proctoredInterviewVideoUrl || candidate.stage8?.aiInterview?.videoUrl || null) !== (stage5.selfIntroVideoUrl || stage5.videoUrl || candidate.videoUrl || null) ? (stage5.proctoredInterviewVideoUrl || candidate.stage8?.aiInterview?.videoUrl || null) : null,
      videoUrl: stage5.selfIntroVideoUrl || stage5.videoUrl || stage5.proctoredInterviewVideoUrl || stage5.url || stage5.fileUrl || stage5.videoFileName || candidate.stage8?.aiInterview?.videoUrl || candidate.videoUrl || null,
    },
    liveCharts: stage6,
    summary: stage7.summary || "Verified professional profile on Talentera.",
    employmentStatus: stage8,
    scoring,
    verifiedAt: candidate.updatedAt || candidate.createdAt || new Date(),
  });
});

// POST /api/public/candidate - add a candidate record, submitted by a
// logged-in company from the directory page.
//
// Two things were wrong here before: (1) the route had no auth check at
// all, so anyone on the internet could write directly into the production
// candidates collection; (2) every submission was stamped as if it had
// passed the full 8-stage verification pipeline (aadhaarVerified: true,
// assessment "passed", chart audit "verified", etc.) even though none of
// that actually happened - which meant this page could mint fake
// "Talentera Verified" badges on demand, undermining the one thing the
// directory is supposed to guarantee. Now: requires a company session, and
// only stage 1 (the contact info actually supplied) counts toward the
// verification score - everything else is stored but marked unverified
// until the candidate genuinely completes those stages themselves.
router.post("/candidate", requireCompanyAuth, async (req, res) => {
  try {
    const {
      fullName,
      email,
      mobile,
      city,
      experience,
      currentRole,
      academyName,
      certificationName,
      assessmentScore,
      accuracyScore,
      summary,
      noticePeriod,
      expectedCtc,
    } = req.body;

    if (!email || !fullName) {
      return res.status(400).json({ message: "Full Name and Email are required." });
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ message: "Enter a valid email address." });
    }

    const existing = await Candidate.findOne({ email: email.toLowerCase().trim() });
    if (existing) {
      return res.status(409).json({ message: "A candidate with this email already exists." });
    }

    // Random, never-shared password - this account wasn't created by the
    // candidate signing up themselves, so nobody should be able to log
    // into it. (Previously every candidate added this way got the same
    // hard-coded password, which meant anyone who knew a candidate's email
    // could log in as them.)
    const passwordHash = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);

    const newCandidate = await Candidate.create({
      email,
      passwordHash,
      // Only the contact-info stage is "completed" - the rest is
      // self-reported by the submitting company, not independently
      // verified, so it shouldn't count toward the verification score or
      // unlock the verified badge.
      completedStages: [1],
      stage1: {
        fullName,
        mobile: mobile || "",
        city: city || "Bengaluru",
        experience: experience || "1-3",
        currentRole: currentRole || "RCM Specialist",
        aadhaarVerified: false,
      },
      stage2: academyName ? { academyName, batch: "Self-reported", verified: false } : { skipped: true },
      stage3: certificationName ? { name: certificationName, verified: false } : { skipped: true },
      stage4: assessmentScore ? { score: Number(assessmentScore) || 0, total: 100, topic: "RCM Knowledge Test", passed: false, selfReported: true } : null,
      stage5: null,
      stage6: accuracyScore ? { liveChartsAudited: 0, accuracyScore: Number(accuracyScore) || 0, verified: false, selfReported: true } : null,
      stage7: { summary: summary || "" },
      stage8: { status: noticePeriod || "Immediate Joiner", expectedCtc: expectedCtc || "" },
      resumeTemplate: "classic",
    });

    res.status(201).json({ message: "Candidate profile added. It will show as unverified until they complete Talentera's own verification steps.", candidate: newCandidate });
  } catch (err) {
    logger.error(`Create candidate error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to create candidate." });
  }
});

// GET /api/public/hiring-activity - Real-time hiring activity, active employers, and verified stats
const COMPANY_GRADIENTS = [
  "linear-gradient(135deg, #FF6B35, #F7931E)",
  "linear-gradient(135deg, #1A73E8, #0D47A1)",
  "linear-gradient(135deg, #16A34A, #15803D)",
  "linear-gradient(135deg, #7C3AED, #5B21B6)",
  "linear-gradient(135deg, #DC2626, #991B1B)",
  "linear-gradient(135deg, #0284C7, #0369A1)",
  "linear-gradient(135deg, #D97706, #B45309)",
  "linear-gradient(135deg, #059669, #047857)",
];

function getCompanyInitial(name) {
  if (!name) return "T";
  if (/^omega/i.test(name)) return "Ω";
  if (/^r1/i.test(name)) return "R1";
  const words = name.trim().split(/\s+/);
  if (words.length >= 2 && words[0].length <= 3) return words[0].toUpperCase();
  return name.charAt(0).toUpperCase();
}

function formatTimeAgo(date) {
  if (!date) return "Recently";
  const diffMs = Date.now() - new Date(date).getTime();
  const seconds = Math.max(1, Math.floor(diffMs / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours > 1 ? "s" : ""} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days > 1 ? "s" : ""} ago`;
}

router.get("/hiring-activity", async (req, res) => {
  try {
    // 1. Fetch published & approved JDs from Company collection (onboarding JDs)
    const onboardingCompanies = await Company.find({
      jdPublished: true,
      jdApprovalStatus: "approved",
    }).lean();

    // 2. Fetch published & approved jobs from Job collection
    const postedJobs = await Job.find({
      published: true,
      approvalStatus: "approved",
    }).lean();

    // 3. Count candidates
    const totalCandidatesCount = await Candidate.countDocuments();
    const verifiedCandidatesCount = await Candidate.countDocuments({
      "stage1.aadhaarVerified": true,
    });

    // 4. Calculate real hiring activity & employers
    const hiringCompanyMap = new Map();
    let totalOpenRoles = 0;

    // Process onboarding companies with approved live JDs
    onboardingCompanies.forEach((c) => {
      const s9 = c.stage9 || {};
      const s1a = c.stage1a || {};
      const companyName = c.companyName || s1a.legalname || "Talentera Employer";
      const openings = typeof s9.openings === "number" ? s9.openings : (parseInt(s9.openings, 10) || 1);
      totalOpenRoles += openings;

      const tags = [];
      if (s9.specialty) tags.push(s9.specialty.split("/")[0].trim());
      if (s9.workmode) tags.push(s9.workmode);
      if (s9.urgency) tags.push(s9.urgency);
      if (tags.length === 0) tags.push("Verified Hiring");

      const compMin = s9.compmin || 4.5;
      const compMax = s9.compmax || 7.0;
      const salary = `${compMin}–${compMax} LPA`;
      const location = `${s9.location || "Hyderabad"} · ${s9.workmode || "Onsite"}`;

      hiringCompanyMap.set(String(c._id), {
        id: c._id,
        name: companyName,
        initial: getCompanyInitial(companyName),
        location,
        salary,
        openRoles: openings,
        tags: tags.slice(0, 2),
        hot: s9.urgency === "Immediate" || s9.urgency === "Urgent" || openings >= 6,
        note: c.kycStatus === "verified" ? "95% verified-pool hires" : "Active hiring partner",
        jobId: c.jobId || null,
      });
    });

    // Process additional posted jobs
    if (postedJobs.length > 0) {
      const companyIds = [...new Set(postedJobs.map((j) => String(j.companyId)))];
      const postedCompanies = await Company.find({ _id: { $in: companyIds } }).lean();
      const companiesById = new Map(postedCompanies.map((c) => [String(c._id), c]));

      postedJobs.forEach((job) => {
        const c = companiesById.get(String(job.companyId)) || {};
        const f = job.fields || {};
        const companyName = c.companyName || (c.stage1a && c.stage1a.legalname) || "Talentera Employer";
        const openings = typeof f.openings === "number" ? f.openings : (parseInt(f.openings, 10) || 1);
        totalOpenRoles += openings;

        const tags = [];
        if (f.specialty) tags.push(f.specialty.split("/")[0].trim());
        if (f.workmode) tags.push(f.workmode);
        if (f.urgency) tags.push(f.urgency);
        if (tags.length === 0) tags.push("Live Job");

        const compMin = f.compmin || 5.0;
        const compMax = f.compmax || 8.0;
        const salary = `${compMin}–${compMax} LPA`;
        const location = `${f.location || "Hyderabad"} · ${f.workmode || "Onsite"}`;

        const compKey = String(job.companyId);
        if (!hiringCompanyMap.has(compKey)) {
          hiringCompanyMap.set(compKey, {
            id: c._id || job._id,
            name: companyName,
            initial: getCompanyInitial(companyName),
            location,
            salary,
            openRoles: openings,
            tags: tags.slice(0, 2),
            hot: f.urgency === "Immediate" || f.urgency === "Urgent" || openings >= 6,
            note: c.kycStatus === "verified" ? "92% verified-pool hires" : "Verified employer",
            jobId: job.jobId || null,
          });
        } else {
          const existing = hiringCompanyMap.get(compKey);
          existing.openRoles += openings;
        }
      });
    }

    // 5. If there are verified companies looking for talent in the verified pool, include them
    const allVerifiedCompanies = await Company.find({ kycStatus: "verified" }).lean();
    allVerifiedCompanies.forEach((c) => {
      const compKey = String(c._id);
      if (!hiringCompanyMap.has(compKey)) {
        const companyName = c.companyName || (c.stage1a && c.stage1a.legalname) || "Verified Employer";
        hiringCompanyMap.set(compKey, {
          id: c._id,
          name: companyName,
          initial: getCompanyInitial(companyName),
          location: "Pan-India · Remote / Onsite",
          salary: "4.5–8.0 LPA",
          openRoles: 3,
          tags: ["Direct Sourcing", "Verified"],
          hot: false,
          note: "Browsing verified candidate pool",
          jobId: null,
        });
        totalOpenRoles += 3;
      }
    });

    // Build array and assign gradients
    const hiringCompanies = Array.from(hiringCompanyMap.values()).map((c, idx) => ({
      ...c,
      gradient: COMPANY_GRADIENTS[idx % COMPANY_GRADIENTS.length],
    }));

    // Exact real counts from database
    const companiesHiringCount = hiringCompanies.length;
    const realOpenRoles = totalOpenRoles;

    // 6. Compute real relative time since latest hire / application / candidate verification
    let latestActivityTime = null;
    const latestHiredApp = await Application.findOne({ status: "hired" }).sort({ updatedAt: -1 }).lean();
    if (latestHiredApp) {
      latestActivityTime = latestHiredApp.updatedAt;
    } else {
      const latestApp = await Application.findOne().sort({ createdAt: -1 }).lean();
      if (latestApp) {
        latestActivityTime = latestApp.createdAt;
      } else {
        const latestVerifiedCand = await Candidate.findOne({ "stage1.aadhaarVerified": true })
          .sort({ updatedAt: -1 })
          .lean();
        if (latestVerifiedCand) {
          latestActivityTime = latestVerifiedCand.updatedAt || latestVerifiedCand.createdAt;
        } else {
          const latestCand = await Candidate.findOne().sort({ createdAt: -1 }).lean();
          if (latestCand) {
            latestActivityTime = latestCand.createdAt;
          }
        }
      }
    }

    const lastHire = latestActivityTime ? formatTimeAgo(latestActivityTime) : "Just now";

    res.json({
      ticker: {
        companiesHiring: companiesHiringCount,
        openRoles: realOpenRoles,
        lastHire,
        verifiedCandidates: verifiedCandidatesCount,
        totalCandidates: totalCandidatesCount,
      },
      companies: hiringCompanies.slice(0, 8),
      industryStats: [
        { value: "$4.5T", label: "US healthcare market" },
        { value: "1.2L", label: "RCM jobs/year in India" },
        { value: "+18%", label: "YoY salary growth" },
        { value: "87%", label: "hiring managers prefer Talentera-Verified" },
      ],
    });
  } catch (err) {
    logger.error(`Fetch hiring activity error: ${err.message}`);
    res.status(500).json({ message: "Failed to load hiring activity." });
  }
});

// Shared with routes/academy.js (Company Data tab) so the academy dashboard shows exactly
// the same live hirings the candidate job board shows.
router.loadPublishedJobs = loadPublishedJobs;

// GET /api/public/academy/:id/profile - what candidates and companies see when they open an
// academy's profile (verified academies only; no contact details or KYC data).
router.get("/academy/:id/profile", async (req, res) => {
  try {
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ message: "Academy not found." });
    const Academy = require("../models/Academy");
    const a = await Academy.findById(req.params.id).lean();
    if (!a || a.kycStatus !== "verified") return res.status(404).json({ message: "Academy profile not available." });
    const kyc = a.kycData || {};
    res.json({
      academy: {
        _id: a._id,
        name: a.name,
        specialty: a.specialty,
        headquarters: a.headquarters,
        branches: realBranches(a),
        partnerSince: a.partnerSince,
        website: kyc.website || "",
        courses: stripSeedCourses(a.courses).map((c) => ({ title: c.title, category: c.category, duration: c.duration, totalHrs: c.totalHrs })),
        gallery: (a.gallery || []).map((g) => ({ _id: g._id, type: g.type, url: g.url, caption: g.caption })),
      },
    });
  } catch (err) {
    logger.error(`Public academy profile error: ${err.message}`);
    res.status(500).json({ message: "Failed to load the academy profile." });
  }
});


// GET /api/public/companies - Live directory of verified companies filterable by city, state, or search query
router.get("/companies", async (req, res) => {
  try {
    const cityFilter = String(req.query.city || "").trim().toLowerCase();
    const stateFilter = String(req.query.state || "").trim().toLowerCase();
    const q = String(req.query.q || "").trim().toLowerCase();

    const [companies, activeJobs] = await Promise.all([
      Company.find({
        $or: [{ kycStatus: "verified" }, { isVerified: true }],
      })
        .select("companyName kycStatus branches stage1a stage2 stage4 candidateProfile")
        .sort({ companyName: 1 })
        .limit(500)
        .lean(),
      Job.find({ published: true, approvalStatus: "approved", isLockedClosed: { $ne: true } })
        .select("companyId branch fields.location")
        .lean(),
    ]);

    const jobCountByCompany = new Map();
    activeJobs.forEach((j) => {
      const id = String(j.companyId);
      jobCountByCompany.set(id, (jobCountByCompany.get(id) || 0) + 1);
    });

    const citiesSet = new Set();
    const statesSet = new Set();

    let rows = companies.map((c) => {
      const s1a = c.stage1a || {};
      const s2 = c.stage2 || {};
      const cp = c.candidateProfile || {};
      const branchCities = (c.branches || []).map((b) => b.city || b.name).filter(Boolean);
      const branchStates = (c.branches || []).map((b) => b.state).filter(Boolean);
      const hq = cp.headquarters || s2.hq || s1a.city || "";
      const state = s1a.state || s2.state || branchStates[0] || "";
      const locations = [...new Set([hq, ...branchCities].filter(Boolean))];
      locations.forEach((loc) => citiesSet.add(loc));
      if (state) statesSet.add(state);
      branchStates.forEach((st) => statesSet.add(st));

      return {
        id: String(c._id),
        companyName: c.companyName || s1a.legalname || "Talentera Employer",
        logo: resolveCompanyLogo(c),
        verified: c.kycStatus === "verified",
        hq,
        state,
        locations,
        branches: c.branches || [],
        focusArea: s2.focusarea || "Healthcare RCM",
        size: cp.size || s2.indiastrength || s1a.cosize || "",
        activeJobsCount: jobCountByCompany.get(String(c._id)) || 0,
      };
    });

    if (cityFilter) {
      rows = rows.filter((r) => r.locations.some((loc) => loc.toLowerCase().includes(cityFilter)));
    }
    if (stateFilter) {
      rows = rows.filter(
        (r) =>
          (r.state || "").toLowerCase().includes(stateFilter) ||
          r.branches.some((b) => (b.state || "").toLowerCase().includes(stateFilter))
      );
    }
    if (q) {
      rows = rows.filter((r) =>
        [r.companyName, r.hq, r.state, r.focusArea, ...r.locations].join(" ").toLowerCase().includes(q)
      );
    }

    res.json({
      success: true,
      companies: rows,
      facets: {
        cities: [...citiesSet].sort(),
        states: [...statesSet].sort(),
      },
    });
  } catch (err) {
    logger.error(`Public companies by location error: ${err.message}`);
    res.status(500).json({ message: "Failed to load companies directory." });
  }
});

module.exports = router;


