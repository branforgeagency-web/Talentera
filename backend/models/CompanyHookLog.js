const mongoose = require("mongoose");

/** One delivery of a hiring notice to a company's own tool. Only the title is kept, never the address; removed after 30 days. */
const CompanyHookLogSchema = new mongoose.Schema({
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true },
  tool: { type: String, enum: ["slack", "webhook"], required: true },
  title: { type: String, default: "", maxlength: 200 },
  test: { type: Boolean, default: false },
  ok: { type: Boolean, default: false },
  status: { type: Number, default: 0 },
  at: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 30 },
});
CompanyHookLogSchema.index({ companyId: 1, at: -1 });

module.exports = mongoose.model("CompanyHookLog", CompanyHookLogSchema);
