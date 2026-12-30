/**
 * Company profile filled in by a Talentera employee, waiting for the company's approval.
 * It is kept apart (company.profileDraft) and copied into the real profile only when the company approves it.
 */
const { sanitizeProfileStage } = require("./companyProfileView");

const DRAFT_STAGES = ["1a", "1b", "2", "3", "4", "8"];
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const isVerified = (c) => c.kycStatus === "verified" || Boolean(c.kycVerifiedAt);
const filled = (v) => (isObj(v) ? Object.values(v).some((x) => String(x ?? "").trim()) : Array.isArray(v) ? v.length > 0 : String(v ?? "").trim() !== "");
const hasFile = (v) => (isObj(v) ? Boolean(v.docUrl || v.url || v.fileUrl) : filled(v));

/** Keep only plain field names; stage 2 gets the same clean-up the company's own form has. */
function cleanStage(stageId, values) {
  const out = {};
  Object.entries(isObj(values) ? values : {}).forEach(([k, v]) => {
    if (/^[a-z][a-z0-9]{0,40}$/i.test(k) && k !== "constructor" && k !== "billingProfile") out[k] = v;
  });
  ["gstin", "pan"].forEach((k) => { if (typeof out[k] === "string") out[k] = out[k].trim().toUpperCase(); });
  return stageId === "2" ? sanitizeProfileStage(out) : out;
}

/** The profile as it would look after approval: { "1a": {...}, ... }. Basic registration details fill the gaps. */
function mergedStages(company) {
  const draft = (company.profileDraft && company.profileDraft.values) || {};
  const out = {};
  DRAFT_STAGES.forEach((id) => { out[id] = { ...(company[`stage${id}`] || {}), ...(draft[id] || {}) }; });
  if (!filled(out["1a"].legalname)) out["1a"].legalname = company.companyName || "";
  if (!filled(out["1b"].pocname)) out["1b"].pocname = company.contactName || "";
  if (!filled(out["1b"].pocemail)) out["1b"].pocemail = company.email || "";
  if (!filled(out["1b"].pocmobile)) out["1b"].pocmobile = company.mobile || "";
  return out;
}

/** Wrong GST / PAN numbers must not reach the company. Returns a message, or "". */
function formatProblem(stages) {
  const { gstin, pan } = stages["1a"] || {};
  if (filled(gstin) && !GSTIN_RE.test(String(gstin).trim().toUpperCase())) return "The GST number is not valid. It must look like 33AAAAA0000A1Z5.";
  if (filled(pan) && !PAN_RE.test(String(pan).trim().toUpperCase())) return "The PAN is not valid. It must look like AAAAA0000A.";
  const signatory = (stages["1a"] || {}).signatory;
  if (isObj(signatory) && filled(signatory.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(signatory.email).trim())) return "The authorized signatory's email address is not valid.";
  return "";
}

/** What is still needed before the employee may mark the KYC as checked. */
function kycGaps(stages) {
  const s = stages["1a"] || {};
  const gaps = [];
  if (!filled(s.legalname)) gaps.push("Company legal name");
  if (!filled(s.gstin)) gaps.push("GSTIN");
  if (!filled(s.pan)) gaps.push("PAN");
  if (!filled(s.entity)) gaps.push("Type of entity");
  if (!filled(s.signatory)) gaps.push("Authorized signatory");
  if (!hasFile(s.kycgst)) gaps.push("GST certificate");
  if (!hasFile(s.kycpan)) gaps.push("PAN card");
  return gaps;
}

/**
 * The company approved: copy the draft into the live profile. Returns "verified" when the employee had checked the KYC documents
 * (jobs can be posted at once), "under_review" when the KYC still needs a staff check, or "pending" when details are missing.
 */
function applyDraft(company, now = new Date()) {
  const stages = mergedStages(company);
  const d = company.profileDraft;
  const already = isVerified(company);
  DRAFT_STAGES.forEach((id) => {
    if (id === "1a" && already) return; // verified KYC details are locked
    if (!Object.values(stages[id]).some(filled)) return;
    company[`stage${id}`] = stages[id];
    if (typeof company.markModified === "function") company.markModified(`stage${id}`);
    if (!company.completedStages.includes(id)) company.completedStages.push(id);
  });
  company.confirmedByCompanyAt = now;
  if (already) return "verified";
  const gaps = kycGaps(stages);
  if (d.kycChecked && !gaps.length) {
    company.kycStatus = "verified";
    company.isVerified = true;
    company.kycVerifiedAt = now;
    company.kycApprovedBy = d.filledByName || "Talentera Team";
    company.kycNotes = "Documents checked by the Talentera employee who filled the profile, and approved by the company.";
    company.kycRejectionReason = "";
    company.rejectedKycFields = [];
    return "verified";
  }
  if (!gaps.length) {
    company.kycStatus = "under_review";
    company.kycSubmittedAt = now;
    company.kycRejectionReason = "";
    return "under_review";
  }
  return "pending";
}

/** Details the KYC check is about: if the company changes one, the employee's check no longer covers it. */
const KYC_FIELDS = ["legalname", "gstin", "pan", "entity", "signatory", "kycgst", "kycpan", "kycincorp"];

module.exports = { KYC_FIELDS, DRAFT_STAGES, GSTIN_RE, PAN_RE, isVerified, cleanStage, mergedStages, formatProblem, kycGaps, applyDraft };
