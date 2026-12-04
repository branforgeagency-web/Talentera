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
    examCutoffPct: { type: Number, default: 65 },
    technicalCutoffPct: { type: Number, default: 60 },
    hrCutoffPct: { type: Number, default: 60 }, // HR round pass mark (% of total HR marks)
    scorecardCriteria: { type: [String], default: () => ["Technical knowledge", "Coding accuracy", "Problem solving", "Communication"] },
    // Scorecard modes: 1) drag sliders (scorecardCriteria)  2) 10 yes/no checklist  3) interviewer Q&A bank
    checklistQuestions: { type: [String], default: () => [] },
    qaQuestions: { type: [{ _id: false, q: { type: String, default: "" }, a: { type: String, default: "" } }], default: () => [] },
    integrationKey: { type: String, default: "" },
    officeAddress: { type: String, default: "" },
    // Interview scheduling defaults (used when a round is allocated without its own values)
    interviewMode: { type: String, enum: ["virtual", "offline"], default: "virtual" },
    interviewScheduledAt: { type: String, default: "" }, // ISO date-time
    meetingLink: { type: String, default: "" },
    documentsToCarry: { type: String, default: "" },
    interviewInstructions: { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("HiringSetup", HiringSetupSchema);
