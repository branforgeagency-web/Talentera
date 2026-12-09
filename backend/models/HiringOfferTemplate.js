const mongoose = require("mongoose");

// A company's own offer-letter file (HTML, Word or PDF) with {{placeholders}}. One per company; merged per candidate when an offer is viewed.
const HiringOfferTemplateSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, unique: true },
    fileName: { type: String, default: "" },
    kind: { type: String, enum: ["html", "docx", "pdf"], required: true },
    data: { type: Buffer, required: true },
    size: { type: Number, default: 0 },
    placeholders: { type: [String], default: [] },
    uploadedBy: { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("HiringOfferTemplate", HiringOfferTemplateSchema);
