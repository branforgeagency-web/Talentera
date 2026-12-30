/** Who counts as "admin" and permission/branch-scope helpers for the company dashboard & hiring flow. */
const CompanyUser = require("../models/CompanyUser");
const CompanyRole = require("../models/CompanyRole");
const { ALL_PERMISSION_KEYS, DEFAULT_ROLE_TEMPLATES } = CompanyRole;

const ROLE_DEFAULT_PERMS = new Map(DEFAULT_ROLE_TEMPLATES.map((t) => [t.key, t.permissions]));

// Head admin (no sub-login), branch admin, or a login the head admin named as backup admin.
function canAdmin(req) {
  const u = req.companyUser;
  if (!u) return true;
  return ["branch_admin", "hr_manager"].includes(u.role) || (u.isBackupAdmin === true && ["branch_admin", "recruiter"].includes(u.role));
}

/**
 * The main admin sets up the hierarchy and watches the hiring; the HR Manager runs it. So the main admin is view-only when the company
 * has an active HR Manager, and also before the first job (an HR Manager has to be added first). A company that was already hiring
 * without an HR Manager keeps working as before until it adds one.
 */
async function headIsViewOnly(companyId, company = null) {
  if (await CompanyUser.exists({ companyId, role: "hr_manager", active: true })) return true;
  if (company && company.jdPublished) return false;
  return (await require("../models/Job").exists({ companyId })) === null;
}
const HIRING_WRITE = /^\/api\/company\/(jobs|publish-jd|hiring|applications|matched-candidates|stage\/[679])(\/|$)/i;
/** Error message when the main admin tries to change something in the hiring process, or "". */
async function headWriteProblem(req) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method) || !HIRING_WRITE.test(String(req.originalUrl || "").split("?")[0])) return "";
  // It is the company's own account either way, so a failed check must not lock the admin out.
  if (!(await headIsViewOnly(req.companyId).catch(() => false))) return "";
  return "The main admin can only view the hiring process. Your HR Manager posts jobs and runs it (add one under Setup).";
}

/** May this login allocate candidates to interviewers? Admins, and logins given the "assign interviewers" access (Training Manager). */
const canAssign = (req) => canAdmin(req) || Boolean(req.companyPerms && req.companyPerms.has("interviews.assign"));

/** May this login approve candidates and release offers? */
const canDecide = (req) => canAdmin(req) || Boolean(req.companyPerms && req.companyPerms.has("offers.approve"));

/** Resolve effective permission keys for a CompanyUser (or head admin). */
async function effectivePermissions(req) {
  const u = req.companyUser;
  if (!u) return new Set(ALL_PERMISSION_KEYS); // head admin has everything
  if (Array.isArray(u.accessList)) return new Set(u.accessList); // chosen for this person with "Edit access"

  const perms = new Set();
  if (u.customRoleId) {
    const customRole = await CompanyRole.findById(u.customRoleId).select("permissions").lean().catch(() => null);
    if (customRole && Array.isArray(customRole.permissions)) {
      customRole.permissions.forEach((p) => perms.add(p));
    }
  } else if (ROLE_DEFAULT_PERMS.has(u.role)) {
    // The admin may have changed what this role can do (Hierarchy & Custom Roles); otherwise use the standard set.
    const own = await Promise.resolve(CompanyRole.findOne({ companyId: u.companyId, key: u.role }).select("key permissions createdAt updatedAt").lean()).catch(() => null);
    (own && Array.isArray(own.permissions) ? (CompanyRole.permissionsOf ? CompanyRole.permissionsOf(own) : own.permissions) : ROLE_DEFAULT_PERMS.get(u.role)).forEach((p) => perms.add(p));
  }

  if (Array.isArray(u.permissions)) {
    u.permissions.forEach((p) => perms.add(p));
  }
  return perms;
}

/** Check whether the current request has a specific permission key. */
async function hasPermission(req, permissionKey) {
  if (!req.companyUser) return true;
  const perms = await effectivePermissions(req);
  return perms.has(permissionKey);
}

/**
 * Mongo filter snippet to scope queries to the logged-in user's branch.
 * Returns {} for head admin or users with `branchScope === "all_branches"`.
 */
function branchFilter(req, fieldName = "branch") {
  const u = req.companyUser;
  if (!u) return {};
  if (u.branchScope === "all_branches" || u.branch === "ALL") return {};
  if (!u.branch) return {};
  return { [fieldName]: u.branch };
}

// Add a notification to panel members' inbox (best effort; keeps the latest 50).
async function pushInbox(memberIds, { title, message }) {
  const ids = [...new Set((memberIds || []).map(String).filter(Boolean))];
  if (!ids.length) return;
  const entry = {
    id: `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    title,
    message,
    at: new Date().toISOString(),
    read: false,
  };
  await CompanyUser.updateMany(
    { _id: { $in: ids } },
    { $push: { inbox: { $each: [entry], $position: 0, $slice: 50 } } }
  ).catch(() => {});
}

module.exports = {
  canAdmin,
  canAssign,
  canDecide,
  headIsViewOnly,
  headWriteProblem,
  effectivePermissions,
  hasPermission,
  branchFilter,
  pushInbox,
};
