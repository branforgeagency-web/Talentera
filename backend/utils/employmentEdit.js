/**
 * Editing and removing a job in a candidate's Employment History (candidate.stage8.employmentHistory).
 * Pure functions so the rules can be unit tested.
 *
 * A job the employer confirmed on Talentera (verified: true, created when a hired candidate is relieved) is a
 * company-attested record, so the candidate may not change who/what/when/how much, and may not delete it. They can
 * still correct the descriptive fields.
 */
const LOCKED_WHEN_VERIFIED = ["companyName", "role", "joiningDate", "endDate", "ctc", "employmentType"];
const EDITABLE_WHEN_VERIFIED = ["specialty", "location", "uan", "manager", "project"];

const text = (v, max = 120) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);
const ymd = (v) => {
  const raw = text(v, 40);
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return Number.isNaN(new Date(raw).getTime()) ? "invalid" : raw;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? "invalid" : d.toISOString().slice(0, 10);
};

const isOpen = (j) => Boolean(j) && j.status === "active" && !j.endDate;

/**
 * @param {object} job      the stored record being edited
 * @param {object} body     what the candidate submitted (any subset of the fields)
 * @param {Array}  history  the whole employment history (to check there is only one current job)
 * @param {string} today    YYYY-MM-DD
 * @returns {{ok: true, data: object} | {ok: false, status: number, message: string}}
 */
function validateEmploymentUpdate(job, body, history, today) {
  if (!job) return { ok: false, status: 404, message: "Employment record not found." };
  const b = body || {};
  const has = (k) => Object.prototype.hasOwnProperty.call(b, k);

  const next = {
    companyName: has("companyName") ? text(b.companyName) : job.companyName || "",
    role: has("role") ? text(b.role) : job.role || "",
    specialty: has("specialty") ? text(b.specialty) : job.specialty || "",
    location: has("location") ? text(b.location) : job.location || "",
    joiningDate: has("joiningDate") ? ymd(b.joiningDate) : job.joiningDate || "",
    endDate: has("endDate") ? ymd(b.endDate) : job.endDate || "",
    ctc: has("ctc") ? text(b.ctc, 20) : job.ctc || "",
    employmentType: has("employmentType") ? text(b.employmentType, 40) : job.employmentType || "Full Time",
    uan: has("uan") ? text(b.uan, 30) : job.uan || "",
    manager: has("manager") ? text(b.manager) : job.manager || "",
    project: has("project") ? text(b.project) : job.project || "",
  };

  if (job.verified) {
    const changed = LOCKED_WHEN_VERIFIED.filter((k) => String(next[k] || "") !== String(job[k] || ""));
    if (changed.length) {
      return {
        ok: false,
        status: 403,
        message: `${job.companyName || "This company"} confirmed this job on Talentera, so the company, role, dates, CTC and employment type can't be changed. You can still update ${EDITABLE_WHEN_VERIFIED.join(", ").replace(/, ([^,]*)$/, " and $1")}.`,
      };
    }
  }

  if (!next.companyName) return { ok: false, status: 400, message: "Company name is required." };
  if (!next.role) return { ok: false, status: 400, message: "Role is required." };
  if (!next.joiningDate || next.joiningDate === "invalid") return { ok: false, status: 400, message: "Enter a valid joining date." };
  if (next.joiningDate > today) return { ok: false, status: 400, message: "Joining date cannot be in the future." };
  if (next.endDate === "invalid") return { ok: false, status: 400, message: "Last working date is not a valid date." };
  if (next.endDate) {
    if (next.endDate > today) return { ok: false, status: 400, message: "Last working date cannot be in the future." };
    if (next.endDate < next.joiningDate) return { ok: false, status: 400, message: "Last working date cannot be before the joining date." };
  }

  const status = next.endDate ? "past" : "active";
  if (status === "active" && !isOpen(job)) {
    // Re-opening a job that had an end date: there can only be one current job.
    const other = (Array.isArray(history) ? history : []).find((j) => j && j.id !== job.id && isOpen(j));
    if (other) {
      return { ok: false, status: 409, message: `${other.companyName || "Another job"} is already marked as your current job. Add its last working date first, then clear this one.` };
    }
  }

  return { ok: true, data: { ...job, ...next, endDate: next.endDate || null, status, updatedAt: new Date() } };
}

/** Can the candidate remove this record? */
function canDeleteEmployment(job) {
  if (!job) return { ok: false, status: 404, message: "Employment record not found." };
  if (job.verified) {
    return { ok: false, status: 403, message: `${job.companyName || "This company"} confirmed this job on Talentera, so it can't be deleted. Contact support if it is wrong.` };
  }
  return { ok: true };
}

const byJoiningDesc = (a, b) => String(b.joiningDate || "").localeCompare(String(a.joiningDate || ""));

module.exports = { validateEmploymentUpdate, canDeleteEmployment, byJoiningDesc, LOCKED_WHEN_VERIFIED, EDITABLE_WHEN_VERIFIED };
