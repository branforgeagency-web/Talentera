/** All Candidates: list rows, filters and the 11-tab profile, built from data the portal already holds (no second database). */
const { candidateCode } = require("./ids");
const { buildCandidateHistory, offerStatusOf } = require("./candidateHistory");
const { resolveRejectionReason } = require("./hiringFlow");

const SECRET = /url|link|password|hash|token|secret|key/i;
/** Plain scalar fields only: no file links, secrets or nested blobs leave the server through a profile tab. */
function plain(obj, max = 40) {
  const out = {};
  if (!obj || typeof obj !== "object" || obj.skipped) return out;
  for (const [k, v] of Object.entries(obj)) {
    if (Object.keys(out).length >= max) break;
    if (SECRET.test(k)) continue;
    if (typeof v === "string") out[k] = v.slice(0, 400);
    else if (typeof v === "number" || typeof v === "boolean") out[k] = v;
  }
  return out;
}

const s1Of = (c) => (c && c.stage1) || {};
const branchOf = (c) => String(s1Of(c).specialization || s1Of(c).branch || s1Of(c).degree || "").trim();

function candidateRow(c, apps = [], titles = {}) {
  const s1 = s1Of(c), s2 = (c && c.stage2) || {};
  const sorted = [...apps].sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const latest = sorted[0];
  return {
    id: String(c._id), code: candidateCode(c._id), name: s1.fullName || String(c.email || "").split("@")[0] || "Candidate",
    email: c.email || "", mobile: c.mobile || s1.mobile || "", city: s1.city || "", experience: s1.experience || "",
    academy: s2.academyName || "", branch: branchOf(c), verified: !!c.isVerified,
    applications: apps.length, jobs: [...new Set(apps.map((a) => titles[a.jobId] || "").filter(Boolean))],
    latestStage: latest && latest.hiring ? latest.hiring.stage || "applied" : "", offerStatus: latest ? offerStatusOf(latest.hiring) : "",
  };
}

/** q: { q, academy, branch, experience, verified: "yes"|"no", city } - every given filter must match. */
function filterRows(rows, q = {}) {
  const needle = String(q.q || "").trim().toLowerCase();
  const digits = needle.replace(/\D/g, "");
  const eq = (a, b) => !b || String(a || "").toLowerCase() === String(b).toLowerCase();
  return rows.filter((r) => {
    if (needle) {
      const hay = `${r.name} ${r.code} ${r.email}`.toLowerCase();
      const phone = digits.length >= 4 && String(r.mobile || "").replace(/\D/g, "").includes(digits);
      if (!hay.includes(needle) && !phone) return false;
    }
    if (!eq(r.academy, q.academy) || !eq(r.branch, q.branch) || !eq(r.experience, q.experience) || !eq(r.city, q.city)) return false;
    if (q.verified === "yes" && !r.verified) return false;
    if (q.verified === "no" && r.verified) return false;
    return true;
  });
}

const facets = (rows) => {
  const uniq = (k) => [...new Set(rows.map((r) => r[k]).filter(Boolean))].sort();
  return { academy: uniq("academy"), branch: uniq("branch"), experience: uniq("experience"), city: uniq("city") };
};

function buildCandidateProfile(c, apps = [], titles = {}, docs = {}, setup = null) {
  const s1 = s1Of(c), s3 = c.stage3, s4 = c.stage4 || {};
  const history = apps.map((a) => { const jc = setup ? require("./hiringFlow").forJob(setup, a.jobId) : {}; return buildCandidateHistory(a, c, titles[a.jobId] || "", { maxes: { technical: jc.technicalMaxMarks, hr: jc.hrMaxMarks } }); });
  const xs = (c.experienced && c.experienced.stages) || {};
  const timeline = (xs[3] && xs[3]["current-previous-employment-entry"]) || [];
  const hist = (c.stage8 && c.stage8.employmentHistory) || [];
  const entries = (Array.isArray(timeline) && timeline.length ? timeline : Array.isArray(hist) ? hist : []).slice(0, 20).map((e) => plain(e, 12));
  const vr = c.verificationReadiness || {};
  const attempts = Array.isArray(s4.attempts) ? s4.attempts : [];
  const exams = apps.filter((a) => a.hiring && a.hiring.exam).map((a) => {
    const ex = a.hiring.exam;
    const failed = ex.score != null && ex.cutoffPct && Number(ex.score) < Number(ex.cutoffPct);
    const isRejected = a.status === "rejected" || a.hiring?.stage === "rejected";
    return {
      job: titles[a.jobId] || "",
      score: ex.score ?? null,
      cutoffPct: ex.cutoffPct ?? null,
      result: ex.score != null && ex.cutoffPct ? (failed ? "Failed" : "Passed") : (ex.status || "Pending"),
      rejectionReason: isRejected ? resolveRejectionReason(a) : "",
      completedAt: ex.completedAt || null,
      attempts: ex.attempts ?? 1,
    };
  });
  const events = [
    c.createdAt && { at: c.createdAt, event: "Registered on Talentera" },
    c.submittedAt && { at: c.submittedAt, event: "Profile submitted for verification" },
    c.staffVerification && c.staffVerification.pushedAt && { at: c.staffVerification.pushedAt, event: `Pushed to verification queue${c.staffVerification.pushedBy ? ` by ${c.staffVerification.pushedBy}` : ""}` },
    vr.verifiedAt && { at: vr.verifiedAt, event: `Verified${vr.verifiedBy ? ` by ${vr.verifiedBy}` : ""}` },
    c.verifiedAt && { at: c.verifiedAt, event: "Talentera profile verified" },
  ].filter(Boolean).sort((x, y) => String(x.at).localeCompare(String(y.at)));
  return {
    candidate: { id: String(c._id), code: candidateCode(c._id), name: s1.fullName || String(c.email || "").split("@")[0] || "Candidate", verified: !!c.isVerified, type: c.candidateType || "" },
    personal: { ...plain(s1, 20), email: c.email || "", mobile: c.mobile || s1.mobile || "" },
    education: { degree: s1.degree || s1.degreeName || "", college: s1.collegeName || s1.university || "", graduationYear: s1.graduationYear || "", cgpa: s1.cgpa || "", percentage: s1.percentage || "", specialization: s1.specialization || s1.branch || "" },
    training: { training: plain(c.stage2, 20), certification: s3 && s3.skipped ? {} : plain(s3, 20) },
    employment: { status: plain(c.stage8, 20), history: entries },
    documents: { education: docs.education || { locked: true, count: 0, docs: [] } },
    resume: docs.resume || null,
    assessments: { foundation: { score: s4.score ?? null, highestScore: s4.highestScore ?? s4.score ?? null, attempts: attempts.length || (s4.score != null ? 1 : 0), completedAt: s4.completedAt || null }, talenteraScore: c.talenteraScore ?? null, companyExams: exams },
    communication: { selfIntro: { status: c.stage5 && !c.stage5.skipped && Object.keys(c.stage5 || {}).length ? "Submitted" : "Pending", ...plain(c.stage5, 10) }, videoResume: { status: (c.videoResume && c.videoResume.status) || "PENDING", duration: (c.videoResume && c.videoResume.duration) || 0, recordedAt: (c.videoResume && c.videoResume.recordedAt) || null } },
    applications: apps.map((a) => ({
      applicationId: String(a._id),
      job: titles[a.jobId] || "",
      status: a.status,
      stage: (a.hiring && a.hiring.stage) || "applied",
      offerStatus: offerStatusOf(a.hiring),
      rejectionReason: (a.status === "rejected" || a.hiring?.stage === "rejected") ? resolveRejectionReason(a) : "",
      appliedAt: a.createdAt || null,
    })),
    interviews: history.map((h) => ({ job: h.jobTitle, stage: h.stage, offerStatus: h.offerStatus, rounds: h.rounds, feedback: h.feedback, audit: h.audit })),
    verification: { isVerified: !!c.isVerified, status: vr.readinessStatus || "", checklist: vr.checklist || {}, events },
  };
}

module.exports = { plain, candidateRow, filterRows, facets, buildCandidateProfile, branchOf };
