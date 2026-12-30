const mongoose = require("mongoose");

/**
 * Per-company configurable role & permission template.
 *
 * Every company starts with the default Talentera hierarchy template:
 *   Admin (Founder / Chairman / MD) [locked]
 *     ├── Training Manager / Dept   (specialty-based hiring — NOT training)
 *     ├── Technical Department      (integrations, tools, plug-ins)
 *     └── Finance / Billing Dept    (charges, invoices, payments, GST)
 *   + existing operational roles (branch_admin, recruiter, hr_member, panel_member, viewer).
 *
 * Companies can rename, add, edit, or delete custom roles on their own.
 * Access checks in backend routes and UI menus check `permissions`, not hardcoded role names.
 */
const ALL_PERMISSIONS = [
  // Jobs & Requisitions
  { key: "jobs.view", group: "Jobs", label: "View jobs & requisitions" },
  { key: "jobs.create", group: "Jobs", label: "Create & edit job posts" },
  { key: "jobs.close", group: "Jobs", label: "Close / lock job openings" },
  // Applicants & Hiring Pipeline
  { key: "applicants.view", group: "Hiring", label: "View applicants & profiles" },
  { key: "applicants.shortlist", group: "Hiring", label: "Shortlist & specialty-route candidates" },
  { key: "interviews.assign", group: "Hiring", label: "Assign panel / HR interviewers" },
  { key: "interviews.conduct", group: "Hiring", label: "Conduct assigned interviews & scorecards" },
  { key: "offers.draft", group: "Hiring", label: "Draft & prepare offers" },
  { key: "offers.approve", group: "Hiring", label: "Approve final selections & offers" },
  // Panels & Team Hierarchy
  { key: "panels.manage", group: "Team & Org", label: "Manage panel members & question bank" },
  { key: "team.view", group: "Team & Org", label: "View team logins & org chart" },
  { key: "team.manage", group: "Team & Org", label: "Create / edit / disable sub-logins" },
  { key: "roles.manage", group: "Team & Org", label: "Customize roles, permissions & hierarchy" },
  // Technical Integrations
  { key: "integrations.view", group: "Technical", label: "View tool & API integrations" },
  { key: "integrations.manage", group: "Technical", label: "Configure ATS / HRIS / tool plug-ins" },
  // Finance & Billing
  { key: "finance.view", group: "Finance", label: "View charges, invoices & GST details" },
  { key: "finance.pay", group: "Finance", label: "Manage billing profile & payments" },
  // Company Profile & KYC
  { key: "company.profile", group: "Company", label: "Edit company profile & branches" },
  { key: "company.kyc", group: "Company", label: "Submit & verify GST / KYC documents" },
];

const ALL_PERMISSION_KEYS = ALL_PERMISSIONS.map((p) => p.key);

const DEFAULT_ROLE_TEMPLATES = [
  {
    key: "admin",
    name: "Admin (Founder / MD / Chairman)",
    department: "management",
    scope: "all_branches",
    description: "Full control over company setup, branches, sub-admins, hiring approvals, integrations, and billing.",
    color: "#0F1B3D",
    isSystem: true,
    permissions: ALL_PERMISSION_KEYS,
  },
  {
    key: "training_manager",
    name: "Training Manager (Specialty Hiring)",
    department: "training_hiring",
    scope: "branch",
    description: "Owns specialty-based hiring, candidate routing, and panel coordination (not training delivery).",
    color: "#D97706",
    isSystem: false,
    permissions: [
      "jobs.view",
      "applicants.view",
      "interviews.assign",
    ],
  },
  {
    key: "technical_admin",
    name: "Technical Department",
    department: "technical",
    scope: "all_branches",
    description: "Handles technical integrations, ATS/HRIS webhooks, API keys, and plug-ins into Talentera.",
    color: "#0284C7",
    isSystem: false,
    permissions: [
      "integrations.view",
      "integrations.manage",
      "company.profile",
    ],
  },
  {
    key: "finance_admin",
    name: "Finance / Billing Department",
    department: "finance",
    scope: "all_branches",
    description: "Manages Talentera charges, GST details, invoices, and payment history.",
    color: "#059669",
    isSystem: false,
    permissions: [
      "finance.view",
      "finance.pay",
      "company.kyc",
    ],
  },
  {
    key: "hr_manager",
    name: "HR Manager",
    department: "hr",
    scope: "all_branches",
    description: "Runs the hiring: posts jobs, adds interview panel members and HR executives, allocates candidates, approves and releases offers.",
    color: "#BE185D",
    isSystem: false,
    permissions: ALL_PERMISSION_KEYS.filter((k) => !["team.manage", "roles.manage", "integrations.view", "integrations.manage", "finance.view", "finance.pay", "company.profile", "company.kyc"].includes(k)),
  },
  {
    key: "branch_admin",
    name: "Branch Admin / Branch MD",
    department: "management",
    scope: "branch",
    description: "Manages jobs, applicants, team logins, and hiring approvals for an assigned branch.",
    color: "#4F46E5",
    isSystem: false,
    permissions: [
      "jobs.view",
      "jobs.create",
      "jobs.close",
      "applicants.view",
      "applicants.shortlist",
      "interviews.assign",
      "offers.draft",
      "offers.approve",
      "panels.manage",
      "team.view",
      "team.manage",
      "company.profile",
    ],
  },
  {
    key: "recruiter",
    name: "Recruiter",
    department: "hiring",
    scope: "branch",
    description: "Posts jobs and manages applicant screening.",
    color: "#7C3AED",
    isSystem: false,
    permissions: [
      "jobs.view",
      "jobs.create",
      "applicants.view",
      "applicants.shortlist",
      "interviews.assign",
    ],
  },
  {
    key: "hr_member",
    name: "HR Executive",
    department: "hr",
    scope: "branch",
    description: "Runs assigned HR rounds, fills HR scorecards, and drafts offers.",
    color: "#DB2777",
    isSystem: false,
    permissions: [
      "jobs.view",
      "applicants.view",
      "interviews.conduct",
      "offers.draft",
    ],
  },
  {
    key: "panel_member",
    name: "Interview Panel Member",
    department: "panel",
    scope: "branch",
    description: "Sees only assigned interviews, evaluates candidates, and submits recommendations.",
    color: "#475569",
    isSystem: false,
    permissions: [
      "interviews.conduct",
    ],
  },
  {
    key: "viewer",
    name: "Viewer (Read-only)",
    department: "management",
    scope: "branch",
    description: "Read-only visibility into jobs and applicants.",
    color: "#64748B",
    isSystem: false,
    permissions: [
      "jobs.view",
      "applicants.view",
    ],
  },
];

const CompanyRoleSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    key: { type: String, required: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    department: {
      type: String,
      enum: ["management", "training_hiring", "technical", "finance", "hiring", "hr", "panel", "custom"],
      default: "custom",
    },
    scope: {
      type: String,
      enum: ["branch", "all_branches"],
      default: "branch",
    },
    description: { type: String, default: "", trim: true },
    color: { type: String, default: "#0F1B3D" },
    permissions: { type: [String], default: [] },
    isSystem: { type: Boolean, default: false },
  },
  { timestamps: true }
);

CompanyRoleSchema.index({ companyId: 1, key: 1 }, { unique: true });

const CompanyRole = mongoose.model("CompanyRole", CompanyRoleSchema);

// The Training Manager's first standard access also held HR's work. Companies got a saved copy of it, so a copy nobody edited
// follows today's standard access; one the main admin has changed stays as they set it.
const OLD_TRAINING = ["applicants.shortlist", "applicants.view", "interviews.assign", "jobs.view", "panels.manage", "team.view"];
function permissionsOf(role) {
  const list = (role && role.permissions) || [];
  const edited = !role || !role.createdAt || !role.updatedAt || Math.abs(new Date(role.updatedAt) - new Date(role.createdAt)) > 1000;
  if (role && role.key === "training_manager" && !edited && [...list].sort().join() === OLD_TRAINING.join()) return DEFAULT_ROLE_TEMPLATES.find((t) => t.key === "training_manager").permissions;
  return list;
}

/** Ensure a company has the default role templates seeded (idempotent). */
async function seedDefaultRolesForCompany(companyId) {
  if (!companyId) return [];
  const existing = await CompanyRole.find({ companyId }).lean();
  const existingKeys = new Set(existing.map((r) => r.key));
  const missing = DEFAULT_ROLE_TEMPLATES.filter((t) => !existingKeys.has(t.key)).map((t) => ({
    ...t,
    companyId,
  }));
  if (missing.length) {
    await CompanyRole.insertMany(missing, { ordered: false }).catch(() => {});
  }
  return (await CompanyRole.find({ companyId }).sort({ isSystem: -1, createdAt: 1 }).lean()).map((r) => ({ ...r, permissions: permissionsOf(r) }));
}

module.exports = CompanyRole;
module.exports.permissionsOf = permissionsOf;
module.exports.ALL_PERMISSIONS = ALL_PERMISSIONS;
module.exports.ALL_PERMISSION_KEYS = ALL_PERMISSION_KEYS;
module.exports.DEFAULT_ROLE_TEMPLATES = DEFAULT_ROLE_TEMPLATES;
module.exports.seedDefaultRolesForCompany = seedDefaultRolesForCompany;
