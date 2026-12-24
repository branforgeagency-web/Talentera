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
    // branch_admin: manages jobs + applicants for the company
    // recruiter:    posts jobs, handles applicants
    // viewer:       read-only
    role: { type: String, enum: ["branch_admin", "recruiter", "viewer", "panel_member", "hr_member"], default: "recruiter" },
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
