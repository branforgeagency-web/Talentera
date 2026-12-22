// What a shortlisted candidate is told about the employer and the role (Hiring Rounds, notifications and emails).
// Company facts come from the candidate-facing company profile; onboarding data fills the gaps. KYC data and the
// company's internal contacts are never included.
const { buildCandidateProfile } = require("./companyProfileView");
const JD = require("./jobDisplay");

const s = (v, n = 400) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, n) : "");
const list = (v) => JD.asList(v).map((x) => s(x, 120)).filter(Boolean);
const esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function companyDetails(company) {
  if (!company) return null;
  const c = typeof company.toObject === "function" ? company.toObject() : company;
  const p = buildCandidateProfile(c) || {};
  const a = c.stage1a || {}, r = c.stage2 || {};
  const fromList = (v) => (Array.isArray(v) ? v : [v]).map((x) => (x && typeof x === "object" ? { branch: s(x.branch, 120), address: s(x.address) } : { branch: "", address: s(x) })).filter((x) => x.address);
  const addresses = [p.operatingAddresses, fromList(r.branchlocs), fromList(a.opaddress), fromList(a.regaddress)].find((x) => x && x.length) || [];
  return {
    name: p.name || s(c.companyName) || "Employer",
    legalName: s(a.legalname, 200),
    about: p.about || s(r.about, 1500),
    focusArea: p.focusArea || s(r.focusarea, 120),
    specializations: p.specializations || list(r.specializations),
    size: p.size || s(r.indiastrength || r.cosizeglobal, 60),
    yearEstablished: p.yearEstablished || s(r.yearest, 10),
    headquarters: p.headquarters || "",
    addresses: addresses.slice(0, 10),
    website: p.website || "",
    workMode: p.workMode || list(r.workmodel).join(" · "),
    shifts: p.shifts || list(r.shifts).join(" · "),
    benefits: p.policies || list(r.policies),
    verified: Boolean(p.verified),
  };
}

/** `fields` = the job post (Job.fields, or Company.stage9 for the first JD). */
function roleDetails(fields, jobId = "") {
  const f = fields || {};
  if (!s(f.roletitle)) return null;
  const salary = JD.formatSalary(f);
  return {
    jobId: s(jobId, 64),
    title: s(f.roletitle, 200),
    department: s(f.department, 120),
    specialty: list(f.specialties).join(", ") || s(f.specialty, 200),
    location: s(f.location, 200),
    workMode: s(f.workmode, 60),
    jobType: s(f.jobtype, 60),
    experience: JD.formatExperience(f),
    salary: salary === "Not disclosed" ? "" : salary,
    openings: Number(f.openings) || null,
    description: s(f.description, 4000),
    mustHaves: s(f.musthaves, 600),
    certs: list(f.certs),
    details: JD.buildJobDetails(f).map((d) => ({ label: d.label, value: s(d.value) })),
  };
}

const detailRows = (company, role) => [
  ["Company", company && company.name],
  ["Role", role && role.title],
  ["Department", role && role.department],
  ["Specialty", role && role.specialty],
  ["Job location", role && role.location],
  ["Work mode", role && role.workMode],
  ["Experience", role && role.experience],
  ["Salary", role && role.salary],
  ["Company address", company && company.addresses[0] && company.addresses[0].address],
  ["Website", company && company.website],
].filter(([, v]) => v);

/** Table of company and role facts for an email. "" when there is nothing to show. */
function detailsEmailHtml(company, role) {
  const rows = detailRows(company, role);
  if (!rows.length) return "";
  return `<div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:14px 16px;margin:0 0 14px;"><div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#475569;margin-bottom:8px;">Company and role</div><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:13.5px;color:#0F172A;">${rows.map(([k, v]) => `<tr><td style="padding:3px 0;color:#64748B;width:130px;vertical-align:top;">${k}</td><td style="padding:3px 0;font-weight:700;">${esc(v)}</td></tr>`).join("")}</table></div>`;
}

const COMPANY_SELECT = "companyName stage9 jobId jdPublished stage2 candidateProfile stage4.blogo stage1a.legalname stage1a.opaddress stage1a.regaddress stage1a.website";

module.exports = { companyDetails, roleDetails, detailsEmailHtml, COMPANY_SELECT };
