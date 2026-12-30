const mongoose = require("mongoose");

/**
 * Extra logins for ONE company account. The company's original account is
 * the "head admin"; the head admin creates these sub-logins (per branch) from
 * the "Team Logins" tab of the company dashboard.
 *
 * A sub-login signs in at the normal company login page and works against
 * the same company data (jobs, applicants, shortlist...), limited by `role`.
 */
const CompanyUserSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    mobile: { type: String, default: "", trim: true },
    designation: { type: String, default: "", trim: true },
    branch: { type: String, required: true, trim: true },
    // hr_manager:       runs the whole hiring process: jobs, panel members, allocation, HR round, offers
    // branch_admin:     manages jobs + applicants for the company/branch
    // training_manager: specialty-based hiring & panel coordination (NOT training delivery)
    // technical_admin:  technical integrations, tools, plug-ins into Talentera
    // finance_admin:    billing, charges, invoices, payments, GST details
    // recruiter:        posts jobs, handles applicants
    // viewer:           read-only
    role: {
      type: String,
      enum: [
        "hr_manager",
        "branch_admin",
        "training_manager",
        "technical_admin",
        "finance_admin",
        "recruiter",
        "viewer",
        "panel_member",
        "hr_member",
      ],
      default: "recruiter",
    },
    department: {
      type: String,
      enum: ["management", "training_hiring", "technical", "finance", "hiring", "hr", "panel", "custom"],
      default: "hiring",
    },
    // Optional per-company customizable role (models/CompanyRole.js)
    customRoleId: { type: mongoose.Schema.Types.ObjectId, ref: "CompanyRole", default: null },
    // Self-referencing manager link for building custom multi-level reporting trees per company
    reportsToUserId: { type: mongoose.Schema.Types.ObjectId, ref: "CompanyUser", default: null },
    // Optional branch visibility override ("branch" sees only assigned branch; "all_branches" sees whole company)
    branchScope: { type: String, enum: ["branch", "all_branches"], default: "branch" },
    // Optional explicit permission overrides on top of the assigned role
    permissions: { type: [String], default: [] },
    // Set by "Edit access": exactly what this login may do, instead of what its role gives. Not set = the role decides.
    accessList: { type: [String], default: undefined },
    // hr_member: HR executive. Sees only the HR-round candidates allocated to them, runs the HR round, drafts the offer, and sends it once the admin approves.
    city: { type: String, default: "", trim: true }, // used to match candidates to an HR by city
    // panel_member: sees only interviews the admin allocated to them (routes/panelAccess.js)
    responsibility: { type: String, default: "", trim: true }, // e.g. "Technical - coding", "HR round"
    rounds: { type: [String], default: [] }, // subset of ["technical", "hr", "custom"]; custom = extra rounds; empty = any round
    interviewLimit: { type: Number, default: 0 }, // max open interviews; 0 = no limit
    expertise: { type: String, default: "", trim: true }, // e.g. "Inpatient coding, audit"
    availability: { type: String, default: "", trim: true }, // e.g. "Mon-Fri, 10am-6pm"
    // Backup admin: the next responsible person who can run the hiring flow (allocation, approvals, offers) when the head admin is unavailable.
    isBackupAdmin: { type: Boolean, default: false },
    // Panel member notifications (allocations, schedule changes, admin instructions), newest first, capped.
    inbox: { type: [{ _id: false, id: String, title: String, message: String, at: String, read: { type: Boolean, default: false } }], default: [] },
    passwordHash: { type: String, required: true },
    active: { type: Boolean, default: true },
    lastLoginAt: { type: Date, default: null },
    createdByName: { type: String, default: "" },
  },
  { timestamps: true }
);

CompanyUserSchema.set("toJSON", {
  transform: (_doc, ret) => {
    delete ret.passwordHash;
    delete ret.inbox;
    return ret;
  },
});

module.exports = mongoose.model("CompanyUser", CompanyUserSchema);
