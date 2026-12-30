const mongoose = require("mongoose");

/**
 * Payment record logged against a CompanyInvoice (NEFT/RTGS/UPI/Razorpay/etc.).
 */
const CompanyPaymentSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: "CompanyInvoice", required: true, index: true },
    amount: { type: Number, required: true, min: 0 },
    method: {
      type: String,
      enum: ["upi", "neft_rtgs", "card", "razorpay", "stripe", "bank_transfer", "other"],
      default: "bank_transfer",
    },
    referenceId: { type: String, default: "", trim: true },
    paidAt: { type: Date, default: Date.now },
    notes: { type: String, default: "", trim: true },
    recordedByName: { type: String, default: "" },
  },
  { timestamps: true }
);

CompanyPaymentSchema.index({ companyId: 1, paidAt: -1 });

module.exports = mongoose.model("CompanyPayment", CompanyPaymentSchema);
