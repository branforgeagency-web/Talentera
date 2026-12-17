const mongoose = require("mongoose");

const EmployeeSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },
    employeeId: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      default: "",
      trim: true,
      lowercase: true,
    },
    department: {
      type: String,
      default: "",
      trim: true,
    },
    active: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

// Unique per company (case-insensitive via normalized collation or normalized lookups)
EmployeeSchema.index({ companyId: 1, employeeId: 1 }, { unique: true });

module.exports = mongoose.model("Employee", EmployeeSchema);
