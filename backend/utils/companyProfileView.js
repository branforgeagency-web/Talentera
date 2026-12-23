/**
 * Candidate-facing "Company Full Details": built from what the recruiter entered in the Company Profile stage (Company.stage2),
 * with anything the Talentera team wrote / verified (Company.candidateProfile) taking priority field by field.
 * Recruiter-only entries are marked "pending Talentera verification" until the team verifies them.
 */
const s = (v, max = 2000) => String(v == null ? "" : v).trim().slice(0, max);
const arr = (v, max = 60) => (Array.isArray(v) ? v : String(v || "").split(/[,;\n]/)).map((x) => s(x, 120)).filter(Boolean).slice(0, max);
const addrs = (v) => (Array.isArray(v) ? v : []).map((a) => (typeof a === "string" ? { branch: "", address: s(a, 400) } : { branch: s(a && a.branch, 120), address: s(a && a.address, 400) })).filter((a) => a.address).slice(0, 30);
const first = (...vals) => { for (const v of vals) { if (Array.isArray(v) ? v.length : v) return v; } return Array.isArray(vals[0]) ? [] : ""; };

const hqFrom = (locs) => { const h = (locs || []).find((l) => /head\s*office|headquarter|\bhq\b/i.test(l.branch)) || (locs || [])[0]; return h ? h.branch.replace(/\s*[–-]\s*(head office|headquarters?|hq)\s*$/i, "") : ""; };

function hasRecruiterProfile(st) {
  const x = st || {};
  return Boolean(s(x.about) || s(x.mission) || s(x.vision) || s(x.learning));
}

function buildCandidateProfile(company) {
  const c = company || {};
  const r = c.stage2 || {};
  const t = c.candidateProfile || {};
  const published = Boolean(t.published);
  const name = s(t.displayName) || s(r.brandname) || s(c.companyName);
  if (!name) return null;
  if (!published && !hasRecruiterProfile(r)) return null;
  const ver = t.verification || {};
  const verified = published && Boolean(ver.verified);
  const locs = addrs(r.branchlocs);
  const size = s(first(t.size, r.indiastrength, r.cosizeglobal), 60);
  return {
    id: String(c._id),
    name,
    logo: t.logoUrl || c.stage4?.blogo?.docUrl || c.stage2?.logo?.docUrl || null,
    about: s(first(t.about, r.about)),
    mission: s(first(t.mission, r.mission)),
    vision: s(r.vision),
    learning: s(r.learning),
    departments: arr(first(t.departments, r.departments)),
    size,
    globalSize: s(r.cosizeglobal, 60),
    indiaStrength: s(r.indiastrength, 60),
    focusArea: s(r.focusarea, 120),
    headquarters: s(first(t.headquarters, hqFrom(locs), r.hq), 200),
    branches: arr(first(t.branches, locs.map((l) => l.branch.replace(/\s*[–-]\s*(head office|branch|hq)\s*$/i, "")).filter(Boolean), r.branches)),
    operatingAddresses: addrs(first(t.addresses, locs, c.stage1a?.opaddress)),
    policies: arr(first(t.policies, r.policies)),
    benefitsNote: s(r.benefitsnote, 300),
    // "Medical Coding (CPC)" is the old name of this option, still stored for some companies
    specializations: [...new Set(arr(r.specializations).map((x) => (x === "Medical Coding (CPC)" ? "Medical Coding" : x)))],
    yearEstablished: s(first(t.yearEstablished, r.yearest), 10),
    website: ((w) => (SITE_RE.test(w) ? w : ""))(s(first(t.website, r.website, c.stage1a?.website), 200)),
    culture: s(t.culture),
    workMode: arr(first(r.workmodel, t.workMode ? [t.workMode] : [])).join(" · "),
    shifts: arr(first(r.shifts, t.shifts ? [t.shifts] : [])).join(" · "),
    verified,
    verifiedAt: verified ? ver.verifiedAt || null : null,
    verificationSources: verified ? (ver.sources || []).map((x) => ({ label: x.label || "", url: x.url || "" })) : [],
    verificationNote: verified ? ver.note || "" : "",
  };
}

const LIMITS = { brandname: 100, vision: 200, mission: 300, about: 1500, learning: 600, benefitsnote: 300, hq: 200, focusarea: 120, cosizeglobal: 60, indiastrength: 60, yearest: 4 };
const SITE_RE = /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?([/?#][^\s]*)?$/i;

/** Server-side clean-up of the Company Profile stage (stage 2): enforces the character limits and keeps the website a real web address. */
function sanitizeProfileStage(body) {
  const out = {};
  Object.keys(body || {}).forEach((k) => {
    if (k === "__proto__" || k === "constructor" || k === "prototype" || /^\$|\./.test(k)) return;
    const v = body[k];
    if (k in LIMITS) out[k] = s(v, LIMITS[k]);
    else if (k === "website") { const w = s(v, 200); out[k] = !w || SITE_RE.test(w) ? w : ""; }
    else if (k === "branchlocs") out[k] = addrs(v);
    else out[k] = v;
  });
  return out;
}

module.exports = { buildCandidateProfile, hasRecruiterProfile, sanitizeProfileStage };
