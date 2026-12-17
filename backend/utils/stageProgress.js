// Which of the 8 profile stages a candidate has really finished, for the staff dashboards.
//
// `completedStages` is only appended when a stage's save endpoint runs. The candidate dashboard also treats a
// stage as done when its data exists (a saved video/AI score, a resume, a placement choice...), so a staff view
// based on `completedStages` alone lagged behind what the candidate sees. This returns the union of both.
// It is for DISPLAY only: verification (isVerified) still uses the raw completedStages that staff set.
// Keep the evidence rules in step with FresherDashboard.jsx getScoreBreakdown / backend/utils/verificationScore.js.

const hasNum = (v) => v !== undefined && v !== null && v !== "" && !Number.isNaN(Number(v));

function hasRealCertification(s3 = {}) {
  const type = String(s3.certType || s3.status || "").toLowerCase();
  if (s3.nonCertified === true || s3.isCertified === false || s3.certStatus === "non-certified") return false;
  if (type.includes("non-cert") || type.includes("pursu")) return false;
  if (String(s3.certName || "").toLowerCase().startsWith("pursuing")) return false;
  const code = String(s3.certCode || "").toUpperCase();
  return (Array.isArray(s3.certifications) && s3.certifications.length > 0) || (!!code && code !== "NON-CERT");
}

function hasStage5Evidence(s5 = {}) {
  return !!(
    s5.videoUrl || s5.selfIntroVideoUrl || s5.introVideoUrl || s5.proctoredInterviewVideoUrl || s5.mockInterviewVideoUrl ||
    hasNum(s5.overallScore) || hasNum(s5.aiScore) || hasNum(s5.score) || s5.verified
  );
}

function effectiveStages(candidate) {
  const c = candidate || {};
  const done = new Set((Array.isArray(c.completedStages) ? c.completedStages : []).map(Number).filter((n) => n >= 1 && n <= 8));
  const s1 = c.stage1 || {}, s2 = c.stage2 || {}, s3 = c.stage3 || {}, s4 = c.stage4 || {};
  const s5 = c.stage5 || {}, s6 = c.stage6 || {}, s7 = c.stage7 || {}, s8 = c.stage8 || {};

  if (s1.aadhaarVerified === true || s1.aadhaarStatus === "VERIFIED") done.add(1);
  if (s2.academyName || s2.instituteName || s2.domain) done.add(2);
  if (hasRealCertification(s3)) done.add(3);
  const raw4 = s4.foundationScore !== undefined ? s4.foundationScore : s4.score;
  if (hasNum(raw4)) done.add(4);
  if (hasStage5Evidence(s5) || (s8.aiInterview && s8.aiInterview.videoUrl)) done.add(5);
  const opt6 = String(s6.evidencePath || s6.option || "").toLowerCase();
  const skipped6 = Boolean(s6.skipped) || opt6 === "d" || opt6.includes("none") || opt6 === "no_exposure";
  if (!skipped6 && ((Number(s6.totalCharts) || 0) > 0 || (typeof s6.verificationPoints === "number" && s6.verificationPoints > 0))) done.add(6);
  if (s7.objective || s7.skills || c.manualResume || c.resumeUrl) done.add(7);
  if (typeof s8.liveForHiring === "boolean" || s8.isLive || s8.employmentStatus) done.add(8);
  return [...done].sort((a, b) => a - b);
}

module.exports = { effectiveStages };
