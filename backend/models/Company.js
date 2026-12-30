const mongoose = require("mongoose");

/**
 * Company account + 9-stage onboarding wizard state.
 *
 * Mirrors Candidate.js's shape/style: stage data is kept as loosely-typed
 * Mixed objects on purpose (each stage's field list is defined in
 * frontend/src/data/companyOnboardingStages.js and can evolve there without
 * a schema migration). Stage ids match the prototype's naming: "1A", "1B",
 * "2".."9" (see company_flow_spec.md section 4).
 */
const CompanySchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: function () {
        return !this.accountStatus || this.accountStatus === "active";
      },
      default: null,
    },
    // Account lifecycle: staff-prefilled companies start as "draft" or "invited"
    // with no password until the company admin sets one via the one-time activation link.
    accountStatus: {
      type: String,
      enum: ["draft", "invited", "active"],
      default: "active",
      index: true,
    },
    // Data ownership / acquisition channel
    onboardingSource: {
      type: String,
      enum: ["talentera_outbound", "inbound_ads", "in_person_pitch"],
      default: "inbound_ads",
      index: true,
    },
    prefilledBy: { type: mongoose.Schema.Types.ObjectId, ref: "Staff", default: null },
    prefilledByName: { type: String, default: "" },
    prefilledAt: { type: Date, default: null },
    confirmedByCompanyAt: { type: Date, default: null },
    // Profile a Talentera employee filled in, waiting for the company's approval (utils/companyDraft.js)
    profileDraft: { type: mongoose.Schema.Types.Mixed, default: null },
    // One-time activation link (only SHA-256 hash is stored in DB)
    activationTokenHash: { type: String, default: null, index: true },
    activationExpiresAt: { type: Date, default: null },
    activatedAt: { type: Date, default: null },
    // Optional isolated sample/demo flow toggle for pitches & onboarding previews
    isSampleMode: { type: Boolean, default: false },
    // Optional parent company link when a branch operates under its own GSTIN
    parentCompanyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", default: null },
    // Configured branches under this legal entity
    branches: {
      type: [
        {
          _id: false,
          name: { type: String, trim: true, required: true },
          city: { type: String, trim: true, default: "" },
          state: { type: String, trim: true, default: "" },
          address: { type: String, trim: true, default: "" },
          gstin: { type: String, trim: true, default: "" },
        },
      ],
      default: [],
    },
    // Configurable seat limits (0 = unlimited / use system default)
    seatLimits: {
      totalUsers: { type: Number, default: 0 },
      recruiters: { type: Number, default: 0 },
      panelMembers: { type: Number, default: 0 },
      hrMembers: { type: Number, default: 0 },
      financeUsers: { type: Number, default: 0 },
      technicalUsers: { type: Number, default: 0 },
    },
    contactName: { type: String, default: "" },
    companyName: { type: String, default: "" },
    // Every branch is its own account, with its own admin login, team and hiring process.
    branchName: { type: String, default: "", trim: true },
    mobile: { type: String, default: "" },

    isVerified: {
      type: Boolean,
      default: false,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },

    // Ids of onboarding stages with at least one saved field, e.g. ["1A","1B","2"]
    completedStages: {
      type: [String],
      default: [],
    },

    // Candidate-facing company profile written by the Talentera team (shown in the candidate
    // dashboard "Company Full Details" only when published). See routes/staff.js.
    candidateProfile: { type: mongoose.Schema.Types.Mixed, default: null },
    // The Talentera employee who owns this company relationship (not the company's own contact person).
    // Drives each employee's "Daily Candidate Updates" list.
    talenteraPoc: {
      staffId: { type: String, default: "" },
      name: { type: String, default: "" },
      assignedAt: { type: Date, default: null },
      assignedBy: { type: String, default: "" },
    },
    // Stage 1A: Account & KYC (12 fields)
    stage1a: { type: mongoose.Schema.Types.Mixed, default: null },
    // Stage 1B: Point of Contact (4 fields)
    stage1b: { type: mongoose.Schema.Types.Mixed, default: null },
    // Stage 2: Company Profile (4 fields)
    stage2: { type: mongoose.Schema.Types.Mixed, default: null },
    // Stage 3: Team Setup (6 fields)
    stage3: { type: mongoose.Schema.Types.Mixed, default: null },
    // Stage 4: Company Communication Setup (3 fields)
    stage4: { type: mongoose.Schema.Types.Mixed, default: null },
    // Stage 5: Question Bank (2 fields)
    stage5: { type: mongoose.Schema.Types.Mixed, default: null },
    // Stage 6: Custom Rubric (3 fields)
    stage6: { type: mongoose.Schema.Types.Mixed, default: null },
    // Stage 7: Pre-Candidate Action (7 fields)
    stage7: { type: mongoose.Schema.Types.Mixed, default: null },
    // Stage 8: Settings & Integrations (10 fields)
    stage8: { type: mongoose.Schema.Types.Mixed, default: null },
    // Stage 9: First JD (23 fields) - the site's de-facto job-posting form
    stage9: { type: mongoose.Schema.Types.Mixed, default: null },

    jdPublished: { type: Boolean, default: false },
    jobId: { type: String, default: null },
    jdPublishedAt: { type: Date, default: null },

    // Staff review gate for the legacy "first JD" published from onboarding
    // Stage 9 - mirrors Job.approvalStatus in models/Job.js for posted jobs
    // (see routes/company.js's /publish-jd and routes/staff.js's
    // POST /verify-job). A JD only shows on the public job board
    // (routes/public.js GET /jobs) once jdPublished && jdApprovalStatus
    // === "approved".
    jdApprovalStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    jdApprovedAt: { type: Date, default: null },
    jdApprovedBy: { type: String, default: "" },
    jdRejectionReason: { type: String, default: "" },
    // Candidate email alert for the onboarding "first JD" (see utils/jobAlerts.js); sent once.
    jdCandidateAlertSentAt: { type: Date, default: null },

    // Raw answers from the "Post a Requirement" / "Post a Job" lead-gen
    // wizard (frontend/src/pages/CompanyRegister.jsx) that don't map
    // 1:1 onto a stage's field vocabulary (e.g. team size buckets, hiring
    // frequency). Previously this data was collected on screen and then
    // silently discarded at submit time. It's kept here, unstructured, so
    // ops/staff can see what the company originally asked for even though
    // only a subset of it gets pre-filled into the matching onboarding
    // stage fields (see companyAuth.js's /register handler).
    intakeNotes: { type: mongoose.Schema.Types.Mixed, default: null },

    // Account & KYC Verification fields
    kycStatus: {
      type: String,
      enum: ["pending", "under_review", "verified", "rejected"],
      default: "pending",
    },
    kycSubmittedAt: { type: Date, default: null },
    kycVerifiedAt: { type: Date, default: null },
    kycApprovedBy: { type: String, default: "" }, // name of the Talentera staff member who approved the KYC
    kycNotes: { type: String, default: "" },
    kycRejectionReason: { type: String, default: "" },
    docVerifications: { type: mongoose.Schema.Types.Mixed, default: {} },
    rejectedKycFields: { type: [String], default: [] },

    // Subscription plan - SCAFFOLDING ONLY, no payment gateway wired yet.
    // See backend/config/plans.js and IMPROVEMENT_ROADMAP.md "No plans,
    // seats, or billing." Every company defaults to "free" until staff (or,
    // later, a real checkout flow) assigns a paid plan.
    plan: {
      type: String,
      enum: ["free", "growth", "enterprise"],
      default: "free",
    },
    planAssignedAt: { type: Date, default: null },
    planAssignedBy: { type: String, default: "" }, // staff username, for the audit trail
  },
  { timestamps: true }
);

// Never leak passwordHash or activation token hash in JSON responses
CompanySchema.set("toJSON", {
  transform: (_doc, ret) => {
    delete ret.passwordHash;
    delete ret.activationTokenHash;
    // The filled-in values are only for the review page (routes/companyProfileDraft.js)
    if (ret.profileDraft) ret.profileDraft = { status: ret.profileDraft.status, filledByName: ret.profileDraft.filledByName, sentAt: ret.profileDraft.sentAt };
    return ret;
  },
});

CompanySchema.index({ kycStatus: 1 });

module.exports = mongoose.model("Company", CompanySchema);
