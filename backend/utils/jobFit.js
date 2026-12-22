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

// A fresher's line of work is the primary domain they picked in Stage 2. Experienced candidates may
// also move within the work they already do, so their job title and current role count too.
function candidateFamilies(candidate) {
  const s1 = candidate?.stage1 || {};
  const s2 = candidate?.stage2 || {};
  if (!isExperiencedCandidate(candidate)) return familiesOf(s2.domain);
  return familiesOf(`${s2.domain || ""} ${s2.jobTitle || ""} ${s1.currentRole || ""}`);
}

// The title and department say what the job is. Specialty is only a fallback ("E/M / HCC" means coding).
function jobFamilies(fields = {}, title = "") {
  const main = familiesOf(`${title || fields.roletitle || ""} | ${fields.department || fields.project || ""}`);
  return main.length ? main : familiesOf(fields.specialty);
}

// Jobs we cannot place (e.g. Operations, Training) stay open to everyone, and so does a candidate with no domain yet.
function roleFits(candidate, fields, title) {
  const mine = candidateFamilies(candidate);
  const job = jobFamilies(fields, title);
  return !mine.length || !job.length || job.some((f) => mine.includes(f));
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

function cleanLocation(value) {
  let s = String(value || "").replace(/\s+/g, " ").trim();
  for (const [city, re] of ALIAS_RULES) s = s.replace(re, city);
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

module.exports = { familiesOf, candidateFamilies, jobFamilies, roleFits, levelFitsFresher, fresherApplyBlock, cleanLocation, preferredCitiesOf, cityPriority };
