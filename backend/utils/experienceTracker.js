/**
 * Experience tracker for the candidate "Employment History" page.
 *
 * Source of truth: candidate.stage8.employmentHistory[] (records created by POST /candidate/employment).
 * A role runs from joiningDate to endDate; a role without an endDate runs until the next role's
 * joiningDate (or today for the newest one). Total experience counts overlapping periods once.
 * "My Experience" unlocks after 6 months (183 days) of TOTAL experience across jobs (overlaps counted once), and a notification is
 * created (once) for every milestone reached in each role.
 */
const Notification = require("../models/Notification");
const Candidate = require("../models/Candidate");
const logger = require("./logger");

const DAY = 86400000;
const UNLOCK_DAYS = 183;
const MILESTONES = [
  { days: 183, label: "6 months" },
  { days: 365, label: "1 year" },
  { days: 730, label: "2 years" },
  { days: 1095, label: "3 years" },
  { days: 1825, label: "5 years" },
  { days: 3650, label: "10 years" },
];

const toTime = (d) => {
  if (!d) return null;
  const t = new Date(d).getTime();
  return Number.isFinite(t) ? t : null;
};

function computeExperience(history, now = Date.now()) {
  const roles = (Array.isArray(history) ? history : [])
    .map((j) => ({ ...j, _start: toTime(j.joiningDate) }))
    .filter((j) => j._start !== null && j._start <= now)
    .sort((a, b) => b._start - a._start);

  const withTenure = roles.map((r, i) => {
    const explicitEnd = toTime(r.endDate);
    const end = explicitEnd !== null ? Math.min(explicitEnd, now) : i === 0 ? now : roles[i - 1]._start;
    const days = Math.max(0, Math.floor((end - r._start) / DAY));
    return {
      id: r.id, companyName: r.companyName || "", role: r.role || "",
      joiningDate: r.joiningDate, endDate: r.endDate || null,
      current: i === 0 && explicitEnd === null, days,
    };
  });

  const spans = roles
    .map((r, i) => {
      const explicitEnd = toTime(r.endDate);
      return [r._start, explicitEnd !== null ? Math.min(explicitEnd, now) : i === 0 ? now : roles[i - 1]._start];
    })
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cs = null;
  let ce = null;
  spans.forEach(([s, e]) => {
    if (cs === null) { cs = s; ce = e; return; }
    if (s <= ce) ce = Math.max(ce, e);
    else { total += ce - cs; cs = s; ce = e; }
  });
  if (cs !== null) total += ce - cs;

  const bestDays = withTenure.reduce((m, r) => Math.max(m, r.days), 0);
  const cur = withTenure.find((r) => r.current) || null;
  const nextMilestone = cur ? MILESTONES.find((m) => cur.days < m.days) || null : null;
  return {
    roles: withTenure,
    totalDays: Math.floor(total / DAY),
    bestDays,
    unlocked: Math.floor(total / DAY) >= UNLOCK_DAYS,
    unlockDays: UNLOCK_DAYS,
    daysToUnlock: Math.max(0, UNLOCK_DAYS - Math.floor(total / DAY)),
    current: cur,
    nextMilestone: nextMilestone && cur ? { label: nextMilestone.label, daysLeft: nextMilestone.days - cur.days } : null,
  };
}

/** Create (once) a notification for every milestone each role has reached. Idempotent. */
async function syncExperienceNotifications(candidateId, history) {
  const exp = computeExperience(history);
  const created = [];
  for (const r of exp.roles) {
    for (const m of MILESTONES) {
      if (r.days < m.days) continue;
      const key = `exp:${r.id}:${m.days}`;
      const exists = await Notification.exists({ recipientType: "candidate", recipientId: String(candidateId), "meta.key": key });
      if (exists) continue;
      await Notification.create({
        recipientType: "candidate",
        recipientId: String(candidateId),
        title: `${m.label} milestone reached`,
        message: `You have completed ${m.label} as ${r.role || "your role"}${r.companyName ? ` at ${r.companyName}` : ""}. Your total experience is now being tracked in My Profile → Employment History → My Experience.`,
        type: "system",
        meta: { key, source: "admin", senderName: "Talentera Career Passport", actionType: "employment", actionLabel: "View My Experience", roleId: r.id, milestoneDays: m.days },
      });
      created.push(key);
    }
  }
  return created;
}

/**
 * "Unlock Opportunities" button state (fresher -> experienced job access):
 *   locked    - less than 6 months of total experience -> "Unlock available after 6 months"
 *   active    - 6 months completed, not yet unlocked  -> "Unlock Opportunities"
 *   completed - already unlocked (or an Experienced profile) -> "Opportunities Unlocked"
 */
function opportunityState(exp, unlockedAt, profileType) {
  if (unlockedAt || profileType === "experienced") return "completed";
  return exp && exp.unlocked ? "active" : "locked";
}

async function runExperienceSweep() {
  const cursor = Candidate.find({ "stage8.employmentHistory.0": { $exists: true } }).select("_id stage8.employmentHistory").lean().cursor();
  let n = 0;
  for await (const c of cursor) {
    try {
      const made = await syncExperienceNotifications(c._id, c.stage8?.employmentHistory);
      n += made.length;
    } catch (err) {
      logger.warn(`[EXPERIENCE] sweep failed for ${c._id}: ${err.message}`);
    }
  }
  if (n) logger.info(`[EXPERIENCE] created ${n} milestone notification(s)`);
  return n;
}

function initExperienceScheduler() {
  setTimeout(() => runExperienceSweep().catch((e) => logger.warn(`[EXPERIENCE] startup sweep failed: ${e.message}`)), 20000);
  setInterval(() => runExperienceSweep().catch((e) => logger.warn(`[EXPERIENCE] daily sweep failed: ${e.message}`)), 24 * 60 * 60 * 1000).unref();
  logger.info("[EXPERIENCE] Daily experience-milestone notification service initialized.");
}

module.exports = { opportunityState, computeExperience, syncExperienceNotifications, runExperienceSweep, initExperienceScheduler, UNLOCK_DAYS, MILESTONES };
