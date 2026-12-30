/** The access the main admin can allow or deny for one login, in plain words. Every item here is enforced by utils/companyGate.js. */
const { effectivePermissions } = require("./companyAccess");

const ACCESS_GROUPS = [
  { group: "Jobs", items: [
    { key: "jobs.view", label: "See job posts" },
    { key: "jobs.create", label: "Post, edit and close jobs", needs: "jobs.view" },
  ] },
  { group: "Candidates", items: [
    { key: "applicants.view", label: "See candidates, interview results and reports" },
    { key: "applicants.shortlist", label: "Shortlist, reject and move candidates", needs: "applicants.view" },
    { key: "interviews.assign", label: "Allocate candidates to interviewers", needs: "applicants.view" },
    { key: "offers.draft", label: "Prepare offers", needs: "applicants.view" },
    { key: "offers.approve", label: "Approve candidates and send offers", needs: "applicants.view" },
    { key: "panels.manage", label: "Add panel members and change interview rounds", needs: "applicants.view", roles: ["hr_manager"] },
  ] },
  { group: "Tools", items: [
    { key: "integrations.view", label: "See connected tools" },
    { key: "integrations.manage", label: "Connect and disconnect tools", needs: "integrations.view" },
  ] },
  { group: "Billing", items: [
    { key: "finance.view", label: "See charges, invoices, payments and GST" },
    { key: "finance.pay", label: "Change billing and GST details", needs: "finance.view" },
  ] },
];
// Interviewers and HR executives reach only the candidates given to them, so there is nothing to tick for them.
const NO_LIST = ["panel_member", "hr_member"];
const hasAccessList = (role) => !NO_LIST.includes(role);
const itemsFor = (role) => ACCESS_GROUPS.flatMap((g) => g.items).filter((i) => !i.roles || i.roles.includes(role));

/** What a login can do now, and what its role gives by default. */
async function accessOf(user) {
  const keys = itemsFor(user.role).map((i) => i.key);
  const only = (perms) => keys.filter((k) => perms.has(k));
  const role = await effectivePermissions({ companyUser: { ...user, accessList: undefined } });
  if (user.role === "recruiter" && !user.customRoleId) role.delete("interviews.assign"); // the HR Manager allocates, unless it is ticked for this person
  const standard = only(role);
  const custom = Array.isArray(user.accessList);
  return { custom, standard, access: custom ? only(new Set(user.accessList)) : standard };
}

/** The ticks as they are saved: known items only, never more than `allowed`, and "change" always comes with "see". */
function cleanAccess(list, role, allowed = null) {
  const items = itemsFor(role);
  const want = new Set((Array.isArray(list) ? list : []).filter((k) => items.some((i) => i.key === k) && (!allowed || allowed.has(k))));
  items.forEach((i) => { if (want.has(i.key) && i.needs) want.add(i.needs); });
  return items.map((i) => i.key).filter((k) => want.has(k));
}

module.exports = { ACCESS_GROUPS, hasAccessList, accessOf, cleanAccess };
