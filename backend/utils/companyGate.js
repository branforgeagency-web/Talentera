/**
 * Also every login with its own "Edit access" list.
 * What the department logins (Training Manager, Technical, Finance) and logins with a custom role may open.
 * The other roles keep the rules they already had in middleware/auth.js.
 */
const { effectivePermissions } = require("./companyAccess");

const GATED = ["training_manager", "technical_admin", "finance_admin"];
const isGated = (u) => Boolean(u && (GATED.includes(u.role) || (Array.isArray(u.accessList) && !["panel_member", "hr_member"].includes(u.role)) || (u.customRoleId && !["panel_member", "hr_member"].includes(u.role))));

/** The permission a request needs. null = open (the route checks for itself), "" = never allowed for these logins. */
function permissionFor(method, originalUrl) {
  const path = String(originalUrl || "").split("?")[0].replace(/\/+$/, "").replace(/^\/api\/company/, "") || "/";
  const read = ["GET", "HEAD", "OPTIONS"].includes(method);
  if (/^\/auth\//.test(path) || (read && path === "/me")) return null;
  if (/^\/(finance|integrations|roles|team|profile-review)(\/|$)/.test(path)) return null;
  if (/^\/notifications(\/|$)/.test(path)) return "applicants.view"; // these name candidates
  if (/^\/jobs(\/|$)/.test(path)) return read ? "jobs.view" : "jobs.create";
  if (!read && /^\/(publish-jd|stage\/[67]|upload\/doc\/[679])$/.test(path)) return "jobs.create"; // job description file and scoring rubric
  if (/^\/hiring(\/|$)/.test(path)) {
    if (read) return "applicants.view";
    if (/\/offer\/(review|send)|\/approval(\/|$)/.test(path)) return "offers.approve";
    if (/\/offer/.test(path)) return "offers.draft";
    if (/^\/hiring\/(setup|members\/(create|import)|offer-template)/.test(path)) return "panels.manage";
    if (/^\/hiring\/exams\//.test(path)) return "applicants.shortlist"; // giving an assessment
    if (/assign|allocat|^\/hiring\/members\//.test(path)) return "interviews.assign";
    return "applicants.shortlist";
  }
  if (/^\/(applications|matched-candidates|candidates|employees)(\/|$)/.test(path)) return read ? "applicants.view" : "applicants.shortlist";
  return read ? "applicants.view" : "";
}

/** Express-style check used by requireCompanyAuth. Returns an error message, or "" when the request may go on. */
async function gateProblem(req) {
  if (!isGated(req.companyUser)) return "";
  req.companyPerms = await effectivePermissions(req);
  const need = permissionFor(req.method, req.originalUrl);
  if (need === null || (need && req.companyPerms.has(need))) return "";
  return "Your login does not have access to this. Ask your company admin if you need it.";
}

module.exports = { GATED, isGated, permissionFor, gateProblem };
