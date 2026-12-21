const mongoose = require("mongoose");

// Per-company hiring-flow setup: Round-2 specialty panels, HR round owners and cutoffs.
const HiringSetupSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, unique: true },
    panels: [
      {
        name: { type: String, required: true },
        specialty: { type: String, default: "" },
        keywords: { type: String, default: "" }, // comma separated: "hcc, risk adjustment"
        isFloater: { type: Boolean, default: false }, // catches multi-skill / unmatched candidates
        capacity: { type: Number, default: 0 }, // max candidates for the technical round; 0 = no limit
        members: [{ name: String, email: String }],
      },
    ],
    hrs: [
      {
        name: { type: String, required: true },
        role: { type: String, default: "" },
        city: { type: String, default: "" },
        specialty: { type: String, default: "" },
        email: { type: String, default: "" },
      },
    ],
    // Which rounds this company runs, in the fixed order exam -> technical -> hr -> final approval.
    workflow: {
      exam: { type: Boolean, default: true },
      technical: { type: Boolean, default: true },
      hr: { type: Boolean, default: true },
    },
    // Order of the two interview rounds that follow the assessment: technical then HR (default) or HR then technical.
    // Order of the three built-in stages (see utils/hiringFlow.js ORDERS). technical_first / hr_first keep the assessment first.
    roundOrder: { type: String, enum: ["technical_first", "hr_first", "tech_exam_hr", "tech_hr_exam", "hr_exam_tech", "hr_tech_exam"], default: "technical_first" },
    // A mandatory stage can never be switched off (company-wide or for a single job). Everything else is optional.
    mandatory: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    // Maximum marks shown for each interview round (scores are still stored as a percentage and scaled to these marks).
    // Manual HR questions every HR interview starts with (up to 5). The five standard categories are fixed by Talentera.
    hrManualQuestions: { type: [String], default: () => [] },
    // Which kind of assessment the Assessment round uses: "" (any), "technical", "communication" or "ai_video". Per job via jobConfigs.
    assessmentType: { type: String, enum: ["", "technical", "communication", "ai_video"], default: "" },
    defaultExamId: { type: String, default: "" },
    autoAllocateExam: { type: Boolean, default: false },
    technicalMaxMarks: { type: Number, default: 100 },
    hrMaxMarks: { type: Number, default: 100 },
    // Per-job-opening overrides, keyed by jobId: { workflow, roundOrder, examCutoffPct, technicalCutoffPct, hrCutoffPct, technicalDurationMin, hrDurationMin }.
    // Anything not set for a job falls back to the company-wide value above.
    jobConfigs: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Extra interview rounds the company defines: [{ id, name, description, after: exam|technical|hr, mode, durationMin, cutoffPct, enabled }].
    // See utils/customRounds.js. They run after the built-in round named in `after`.
    customRounds: { type: mongoose.Schema.Types.Mixed, default: () => [] },
    // Whether panel members may add a one-off extra round for a single candidate (with a reason) from their own dashboard.
    panelCanAddRounds: { type: Boolean, default: true },
    examCutoffPct: { type: Number, default: 65 },
    technicalCutoffPct: { type: Number, default: 60 },
    technicalDurationMin: { type: Number, default: 45 }, // planned interview length per candidate
    hrDurationMin: { type: Number, default: 30 },
    hrCutoffPct: { type: Number, default: 60 }, // HR round pass mark (% of total HR marks)
    scorecardCriteria: { type: [String], default: () => ["Technical knowledge", "Coding accuracy", "Problem solving", "Communication"] },
    // Scorecard modes: 1) drag sliders (scorecardCriteria)  2) 10 yes/no checklist  3) interviewer Q&A bank
    checklistQuestions: { type: [String], default: () => [] },
    qaQuestions: { type: [{ _id: false, q: { type: String, default: "" }, a: { type: String, default: "" } }], default: () => [] },
    integrationKey: { type: String, default: "" },
    officeAddress: { type: String, default: "" },
    // Interview scheduling defaults (used when a round is allocated without its own values)
    interviewMode: { type: String, enum: ["virtual", "offline"], default: "virtual" },
    // How a candidate reaches an HR login when the Technical round ends: auto-assign, suggest then admin confirms, or admin picks by hand.
    hrAllocMode: { type: String, enum: ["auto", "confirm", "manual"], default: "confirm" },
    interviewScheduledAt: { type: String, default: "" }, // ISO date-time
    meetingLink: { type: String, default: "" },
    documentsToCarry: { type: String, default: "" },
    interviewInstructions: { type: String, default: "" },
    rewardWaitDays: { type: Number, default: 90 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("HiringSetup", HiringSetupSchema);
