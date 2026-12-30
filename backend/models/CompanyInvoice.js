const mongoose = require("mongoose");

const LineItemSchema = new mongoose.Schema(
  {
    description: { type: String, required: true, trim: true },
    quantity: { type: Number, default: 1, min: 0 },
    unitPrice: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

/**
 * GST-ready invoice issued by Talentera Finance Department to a company.
 * Auto-splits GST into CGST+SGST (intra-state) or IGST (inter-state).
 */
const CompanyInvoiceSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    invoiceNumber: { type: String, required: true, unique: true, trim: true },
    periodLabel: { type: String, default: "", trim: true }, // e.g. "Dec 2026"
    lineItems: { type: [LineItemSchema], default: [] },
    subtotal: { type: Number, required: true, default: 0 },
    gstRate: { type: Number, default: 18 },
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    igst: { type: Number, default: 0 },
    total: { type: Number, required: true, default: 0 },
    status: {
      type: String,
      enum: ["draft", "issued", "paid", "overdue", "cancelled"],
      default: "draft",
      index: true,
    },
    dueDate: { type: Date, default: null },
    issuedAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    billingGstin: { type: String, default: "", trim: true },
    billingLegalName: { type: String, default: "", trim: true },
    billingAddress: { type: String, default: "", trim: true },
    billingState: { type: String, default: "", trim: true },
    notes: { type: String, default: "", trim: true },
    createdByName: { type: String, default: "" },
  },
  { timestamps: true }
);

CompanyInvoiceSchema.index({ companyId: 1, createdAt: -1 });

module.exports = mongoose.model("CompanyInvoice", CompanyInvoiceSchema);
