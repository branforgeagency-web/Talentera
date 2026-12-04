/** Who counts as "admin" in the company hiring flow. Panel members and viewers never do; recruiters do not approve. */
const CompanyUser = require("../models/CompanyUser");

// Head admin (no sub-login), branch admin, or a login the head admin named as backup admin.
function canAdmin(req) {
  const u = req.companyUser;
  if (!u) return true;
  return u.role === "branch_admin" || (u.isBackupAdmin === true && ["branch_admin", "recruiter"].includes(u.role));
}

// Add a notification to panel members' inbox (best effort; keeps the latest 50).
async function pushInbox(memberIds, { title, message }) {
  const ids = [...new Set((memberIds || []).map(String).filter(Boolean))];
  if (!ids.length) return;
  const entry = { id: `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, title, message, at: new Date().toISOString(), read: false };
  await CompanyUser.updateMany({ _id: { $in: ids } }, { $push: { inbox: { $each: [entry], $position: 0, $slice: 50 } } }).catch(() => {});
}

module.exports = { canAdmin, pushInbox };
