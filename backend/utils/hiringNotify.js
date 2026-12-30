// Tell the hiring team (company bell, branch / backup admins' inbox and, optionally, the HR owner of a candidate).
const CompanyUser = require("../models/CompanyUser");
const Notification = require("../models/Notification");
const { pushInbox } = require("./companyAccess");
const logger = require("./logger");

async function adminIds(companyId) {
  try { return ((await CompanyUser.find({ companyId, active: true, $or: [{ role: { $in: ["branch_admin", "hr_manager"] } }, { isBackupAdmin: true }] }).select("_id").lean()) || []).map((u) => u._id); } catch (_) { return []; }
}

async function notifyHiringTeam(companyId, { title, message, hrId = "", extraIds = [], type = "application_update", meta } = {}) {
  try { await Notification.create({ recipientType: "company", recipientId: String(companyId), title, message, type, ...(meta ? { meta } : {}) }); } catch (e) { logger.warn(`Hiring team notice failed: ${e.message}`); }
  try {
    const ids = [...(await adminIds(companyId)), ...(hrId ? [hrId] : []), ...extraIds];
    if (ids.length) await pushInbox(ids, { title, message });
  } catch (e) { logger.warn(`Hiring team inbox failed: ${e.message}`); }
}

module.exports = { notifyHiringTeam, adminIds };
