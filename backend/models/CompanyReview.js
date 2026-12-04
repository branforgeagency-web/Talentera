const mongoose = require("mongoose");

// A candidate's one-line review of a company they have left (one per employment record).
const CompanyReviewSchema = new mongoose.Schema(
  {
    candidateId: { type: mongoose.Schema.Types.ObjectId, ref: "Candidate", required: true, index: true },
    employmentId: { type: String, required: true },
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", default: null, index: true }, // set when the job is Talentera-verified
    companyName: { type: String, default: "" },
    role: { type: String, default: "" },
    rating: { type: Number, min: 1, max: 5, required: true },
    recommend: { type: Boolean, required: true }, // "I would recommend this company"
    oneLine: { type: String, required: true, maxlength: 160 },
    anonymous: { type: Boolean, default: true },
    verified: { type: Boolean, default: false }, // true = the company confirmed this person's employment via Talentera
    authorName: { type: String, default: "" },
  },
  { timestamps: true }
);
CompanyReviewSchema.index({ candidateId: 1, employmentId: 1 }, { unique: true });

module.exports = mongoose.model("CompanyReview", CompanyReviewSchema);
