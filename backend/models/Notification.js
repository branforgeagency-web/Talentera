const mongoose = require("mongoose");

const NotificationSchema = new mongoose.Schema(
  {
    recipientType: {
      type: String,
      enum: ["company", "staff", "candidate", "college", "academy"],
      required: true,
    },
    recipientId: {
      type: String, // Company ID for company, candidate ID for candidate, or "staff" for staff officers
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    type: {
      type: String,
      enum: [
        "kyc_approved",
        "kyc_revision",
        "kyc_submitted",
        "doc_updated",
        "job_submitted",
        "job_approved",
        "job_rejected",
        "application_submitted",
        "application_shortlisted",
        "interview_scheduled",
        "offer_received",
        "application_update",
        "kyc_verified",
        "assessment_passed",
        "ai_interview_done",
        "resume_ready",
        "retake_approved",
        "retake_rejected",
        "reminder",
        "hiring_update",
        "interview_confirmed",
        "offer_response",
        "assessment_completed",
        "certification_renewal_due",
        "system",
      ],
      default: "system",
    },
    read: {
      type: Boolean,
      default: false,
    },
    meta: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

// Both routes/company.js and routes/staff.js query by
// { recipientType, recipientId } sorted by createdAt on every notification
// bell load - this was previously unindexed.
NotificationSchema.index({ recipientType: 1, recipientId: 1, createdAt: -1 });

// Company notices also go to the tools the company connected (Slack, ATS webhook)
NotificationSchema.post("save", (doc) => { require("../utils/companyHooks").forwardNotice(doc); });

module.exports = mongoose.model("Notification", NotificationSchema);
