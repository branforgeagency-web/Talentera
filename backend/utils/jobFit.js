// Which jobs suit a candidate: their line of work (billing / AR / coding / eligibility) and their cities.
// One set of rules for Browse Jobs, the apply endpoint and the new-job emails.
const { isExperiencedCandidate } = require("./verificationScore");

// ---- Line of work ----
const ROLE_FAMILIES = {
  billing: /billing|biller|charge (entry|capture)|payment posting|claims? (submission|processing)|denial/i,
  ar: /\bar\b|a\/r|accounts? receivable|ar calling|ar follow/i,
  coding: /\bcod(er|ers|ing)\b|hcc|cpc|ccs|icd|cpt|drg|risk adjustment|auditor|e\/m|surgery coding/i,
  eligibility: /eligibility|verification|prior auth|benefits/i,
};
const FAMILY_LABELS = { billing: "Medical Billing", ar: "Accounts Receivable", coding: "Medical Coding", eligibility: "Eligibility & Verification" };
const familiesOf = (text) => Object.keys(ROLE_FAMILIES).filter((k) => ROLE_FAMILIES[k].test(String(text || "")));

// A fresher's line of work is the primary domain they picked in Stage 2 (or college enrollment domain). Experienced candidates may
// also move within the work they already do, so their job title and current role count too.
function candidateFamilies(candidate) {
  const s1 = candidate?.stage1 || {};
  const s2 = candidate?.stage2 || {};
  const fresherTrack =
    s2.domain ||
    candidate?.rcmDomainSelection?.primaryDomain ||
    s2.course ||
    s2.courseName ||
    (/medical\s*(coding|billing)|ar\s*call/i.test(s1.currentRole || "") ? s1.currentRole : "");
  if (!isExperiencedCandidate(candidate)) return familiesOf(fresherTrack);
  return familiesOf(`${fresherTrack || ""} ${s2.jobTitle || ""} ${s1.currentRole || ""}`);
}

// The title and department say what the job is. Specialty and required certs are fallbacks ("E/M / HCC" or "CPC" means coding).
function jobFamilies(fields = {}, title = "") {
  const main = familiesOf(`${title || fields.roletitle || ""} | ${fields.department || fields.project || ""}`);
  if (main.length) return main;
  const spec = familiesOf(fields.specialty);
  if (spec.length) return spec;
  const certs = Array.isArray(fields.certs) ? fields.certs.join(" ") : String(fields.certs || "");
  return familiesOf(certs);
}

// Jobs we cannot place (e.g. Operations, Training) stay open to everyone, and so does a candidate with no domain yet.
function roleFits(candidate, fields, title) {
  const mine = candidateFamilies(candidate);
  const job = jobFamilies(fields, title);
  return !mine.length || !job.length || job.some((f) => mine.includes(f));
}

// Stricter than roleFits, for the "Match my profile" filter: the job must positively be in the candidate's line of work.
function roleMatches(candidate, fields, title) {
  const mine = candidateFamilies(candidate);
  return !mine.length || jobFamilies(fields, title).some((f) => mine.includes(f));
}

// Holds a certification. Pursuing, Non-Certified (saved with the code "NON-CERT"), skipped and rejected ones do not count.
function isCertified(candidate) {
  const s3 = candidate?.stage3 || {};
  if (s3.skipped || s3.pursuing === true || s3.nonCertified === true || s3.isCertified === false) return false;
  if (["non-certified", "rejected"].includes(s3.certStatus)) return false;
  if (/non[\s-]*cert|pursu/i.test(`${s3.certType || ""} ${s3.status || ""}`)) return false;
  const real = (v) => Boolean(String(v || "").trim()) && !/non[\s-]*cert|not\s+certified|trainee|pursuing|^none$|^n\/a$/i.test(String(v).trim());
  if (Array.isArray(s3.certifications) && s3.certifications.length) return s3.certifications.some((c) => real(c?.certName || c?.name || c?.certCode || c?.code || c?.memberId));
  return real(s3.certName || s3.name || s3.certCode);
}

// Freshers cannot use "Experienced only" roles, nor level-less roles that ask for 1+ years.
function levelFitsFresher(fields = {}) {
  const lvl = String(fields.level || "").toLowerCase();
  if (lvl.includes("experienced only")) return false;
  if (lvl.includes("fresher") || lvl.includes("both")) return true;
  return !(Number(fields.expmin || 0) > 0);
}

// Why a fresher may not apply to this job ("" when they may).
function fresherApplyBlock(candidate, fields = {}, title = "") {
  if (isExperiencedCandidate(candidate)) return "";
  if (!roleFits(candidate, fields, title)) {
    const job = jobFamilies(fields, title).map((f) => FAMILY_LABELS[f]).join(" / ");
    const mine = candidate?.stage2?.domain;
    return `This is a ${job} role and your profile is set to ${mine}, so you can only apply to ${mine} jobs. To switch, change your primary domain in Stage 2 (Training).`;
  }
  if (!levelFitsFresher(fields)) return "This role is for experienced candidates only.";
  return "";
}

// ---- Cities ----
// Employers type the city by hand, so "HYD", "hyderabad " and "Hyderabad" must count as one place.
// Canonical names match frontend/src/data/indianCities.js.
const CITY_ALIASES = {
  Hyderabad: ["hyd", "hydrabad", "hyderbad", "hyderabad"],
  Tirupati: ["tirupathi", "thirupathi", "thirupati", "tirupati"],
  Bengaluru: ["bangalore", "banglore", "bengalore", "blr", "bengaluru"],
  Chennai: ["madras", "chennai"],
  Coimbatore: ["kovai", "cbe", "coimbatore"],
  Tiruchirappalli: ["trichy", "tiruchi", "tiruchirapalli", "tiruchirappalli"],
  Mumbai: ["bombay", "mumbai"],
  Kolkata: ["calcutta", "kolkata"],
  Kochi: ["cochin", "kochi"],
  Thiruvananthapuram: ["trivandrum", "tvm", "thiruvananthapuram"],
  Kozhikode: ["calicut", "kozhikode"],
  Thrissur: ["trichur", "thrissur"],
  Visakhapatnam: ["vizag", "vishakhapatnam", "visakhapatnam"],
  Mysuru: ["mysore", "mysuru"],
  Mangaluru: ["mangalore", "mangaluru"],
  Gurugram: ["gurgaon", "gurugram"],
  Puducherry: ["pondicherry", "pondy", "puducherry"],
  Tiruppur: ["tirupur", "tiruppur"],
  Thoothukudi: ["tuticorin", "thoothukudi"],
  Vadodara: ["baroda", "vadodara"],
};
const ALIAS_RULES = Object.entries(CITY_ALIASES).map(([city, names]) => [city, new RegExp(`\\b(?:${names.join("|")})\\b`, "gi")]);

const STATE_OR_COUNTRY = /^(india|telangana|ts|andhra pradesh|ap|tamil ?nadu|tn|karnataka|kerala|maharashtra|gujarat|rajasthan|punjab|haryana|uttar pradesh|up|madhya pradesh|west bengal|odisha|bihar|assam|goa)$/i;

function cleanLocation(value) {
  let s = String(value || "").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ").trim().replace(/[\s,.]+$/, "");
  for (const [city, re] of ALIAS_RULES) s = s.replace(re, city);
  // "Hyderabad, Telangana" and "HYD, Hyderabad" are both just Hyderabad
  const parts = s.split(/\s*,\s*/);
  s = parts.filter((p, i) => (i === 0 || !STATE_OR_COUNTRY.test(p)) && parts.indexOf(p) === i).join(", ");
  return /^[a-z ]+$/.test(s) ? s.replace(/\b[a-z]/g, (c) => c.toUpperCase()) : s;
}

const preferredCitiesOf = (candidate) =>
  (Array.isArray(candidate?.stage1?.preferredCities) ? candidate.stage1.preferredCities : []).map(cleanLocation).filter(Boolean).slice(0, 5);

// 1-based position of a job's city in the candidate's ordered "Willing to Work In" list, or null.
function cityPriority(preferred, location) {
  const loc = cleanLocation(location);
  if (!loc) return null;
  const idx = preferred.findIndex((c) => new RegExp(`(^|[^a-z])${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z])`, "i").test(loc));
  return idx >= 0 ? idx + 1 : null;
}

module.exports = { roleMatches, isCertified, familiesOf, candidateFamilies, jobFamilies, roleFits, levelFitsFresher, fresherApplyBlock, cleanLocation, preferredCitiesOf, cityPriority };
