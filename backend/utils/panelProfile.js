/** The complete candidate profile an interviewer sees beside the questions. Built from what the candidate gave Talentera. */
const { buildCandidateProfile } = require("./candidateProfile");

// Never needed to interview someone: identity and bank numbers, file links, internal flags, and family or belief details.
const PRIVATE = /aadha?ar|passport|voter|licen[cs]e|\bpan\b|pan(no|number|card)|uan|bank|account|ifsc|otp|password|token|secret|hash|url|link|docname|filename|photo|image|signature|\bids?$|ids?$|caste|religion|marital|blood|father|mother|parent|guardian|spouse|\bdob\b|dateofbirth|birth|gender|^skipped$|^completed|updated|created|approved|rejected|needsrevision|autoapproved|revision|memberid|certno|consent|declar/i;
const SALARY = /ctc|salary|package|compensation/i;
const norm = (k) => String(k).replace(/[^a-z0-9]/gi, "");
const label = (k) => { const s = String(k).replace(/[-_]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim().toLowerCase(); return (s.charAt(0).toUpperCase() + s.slice(1)).replace(/\b(ctc|hr|cgpa|rcm|ar|cpc)\b/gi, (m) => m.toUpperCase()); };
const text = (v) => {
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  if (typeof v === "string") { const s = v.trim(); return /^https?:\/\//i.test(s) || /^data:/i.test(s) ? "" : s.slice(0, 600); }
  if (Array.isArray(v)) return v.filter((x) => ["string", "number"].includes(typeof x)).map((x) => String(x).trim()).filter(Boolean).slice(0, 25).join(", ");
  return "";
};
function rows(obj, { salary = false, skip = [] } = {}) {
  if (!obj || typeof obj !== "object" || obj.skipped) return [];
  return Object.entries(obj).filter(([k]) => !skip.includes(k) && !PRIVATE.test(norm(k)) && !PRIVATE.test(k) && (salary || !SALARY.test(k)))
    .map(([k, v]) => [label(k), text(v)]).filter(([, v]) => v).slice(0, 30);
}

function panelProfile(c, app, { round, jobTitle = "", setup = null } = {}) {
  const opt = { salary: round === "hr" }; // pay is discussed in the HR round only
  const s1 = c.stage1 || {}, s2 = c.stage2 || {}, s3 = c.stage3 && !c.stage3.skipped ? c.stage3 : {}, s4 = c.stage4 || {};
  const p = buildCandidateProfile(c, [app], { [app.jobId]: jobTitle }, {}, setup);
  const eduKeys = ["degree", "degreeName", "collegeName", "university", "graduationYear", "cgpa", "percentage", "specialization", "branch"];
  const rcm = c.rcmDomainSelection || {};
  const certs = (Array.isArray(s3.certifications) && s3.certifications.length ? s3.certifications : s3.certName || s3.name || s3.certCode ? [s3] : []).slice(0, 15).map((x) => ({
    title: text(x.certName || x.name || x.certCode || x.title) || "Certification",
    sub: [x.certCode && (x.certName || x.name) ? text(x.certCode) : "", text(x.certStatus || x.status), text(x.expiryDate) && `valid till ${text(x.expiryDate)}`].filter(Boolean).join(" · "),
  }));
  const jobs = ((c.experienced && c.experienced.stages && c.experienced.stages[3] && c.experienced.stages[3]["current-previous-employment-entry"]) || (c.stage8 && c.stage8.employmentHistory) || []);
  const exam = p.assessments.companyExams[0];
  const sections = [
    { key: "personal", title: "Personal details", rows: [["Email", c.email || ""], ["Mobile", c.mobile || s1.mobile || ""], ...rows(s1, { ...opt, skip: [...eduKeys, "fullName", "email", "mobile"] })].filter(([, v]) => v) },
    { key: "education", title: "Education", rows: rows(Object.fromEntries(eduKeys.map((k) => [k, s1[k]])), opt) },
    { key: "training", title: "Training and domain", rows: [...(rcm.primaryDomain ? [["Primary domain", rcm.primaryDomain]] : []), ...((rcm.secondaryDomains || []).length ? [["Other domains", rcm.secondaryDomains.join(", ")]] : []), ...rows(s2, opt)] },
    { key: "certifications", title: "Certifications", items: certs, empty: "No certification on the profile" },
    {
      key: "work", title: "Work experience", rows: rows(c.stage8, { ...opt, skip: ["employmentHistory"] }), empty: "No work experience on the profile",
      items: (Array.isArray(jobs) ? jobs : []).slice(0, 15).map((e) => ({ title: text(e.companyName || e["company-name"] || e.company || e.employer) || "Employer", rows: rows(e, { ...opt, skip: ["companyName", "company-name", "company", "employer"] }) })),
    },
    { key: "assessment", title: "Assessment scores", rows: [
      ["Company assessment", exam && exam.score != null ? `${exam.score}% (${exam.result.toLowerCase()}${exam.cutoffPct ? `, pass mark ${exam.cutoffPct}%` : ""})` : ""],
      ["Talentera assessment", s4.score != null ? `${s4.highestScore ?? s4.score}%` : ""],
      ["Talentera score", c.talenteraScore != null ? `${c.talenteraScore} of 100` : ""],
    ].filter(([, v]) => v) },
    { key: "resume", title: "Skills and summary", rows: rows(c.stage7, opt) },
  ];
  return { verified: Boolean(c.isVerified), hasResume: Boolean(require("./resumeAccess").resumeOf(c)), sections: sections.map((s) => ({ items: [], rows: [], ...s })).filter((s) => s.rows.length || s.items.length || s.empty) };
}

module.exports = { panelProfile, rows };
