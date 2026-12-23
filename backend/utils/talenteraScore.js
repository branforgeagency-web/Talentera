const { isExperiencedCandidate, calculateVerificationScore, isNonCertified, hasRealCertification } = require("./verificationScore");
// Centralized 8-stage verification + Talentera Score calculation.
//
// The candidate verification pipeline has 8 stages, but only Stages 1-6 are
// graded - Stage 7 (References) and Stage 8 (Review & Publish) are
// output/delivery stages (they don't add anything to the score, they just
// package + publish what's already been earned). Stage 4 (Assessment) and
// Stage 6 (Live Chart Practice) are the flagship / co-flagship stages and
// carry the most weight. Points sum to exactly 100 across Stages 1-6:
//
//   01 Basic + Aadhaar (Identity)         15
//   02 Academy & Training (Foundation)    15
//   03 Certifications (Certification)     15
//   04 Talentera Assessment (Flagship)    20
//   05 Portfolio Video (Video Pitch)      15
//   06 Live Chart Practice (Co-Flagship)  20
//   07 References (output only)            0
//   08 Review & Publish (output only)      0
//
// This is the SINGLE source of truth for both the stage-completion
// breakdown (used by the 8-dot tracker, approvals queue, etc.) and the
// Talentera Score itself (used across every dashboard: candidates
// directory, scores analytics, live profiles, the candidate's own stage
// progress, and persisted onto the candidate record for anything that
// reads the DB directly). Anywhere else that needs either value should
// import from here rather than recompute its own version.
const STAGE_SCORE_WEIGHTS = {
  1: 15, // Basic + Aadhaar (Identity)
  2: 15, // Academy & Training (Foundation)
  3: 15, // Certifications (Certification)
  4: 20, // Talentera Assessment (Flagship)
  5: 15, // Portfolio Video (Video Pitch)
  6: 20, // Live Chart Practice (Co-Flagship)
  7: 0, // References (output only)
  8: 0, // Review & Publish (output only)
};

// Minimum Talentera Score (out of 100) a candidate needs to be eligible for
// employer matching / interviews. Below this, academies and staff can grant
// the candidate a retake (currently: re-unlock Stage 4, the highest-weighted
// gradable stage) instead of the candidate staying stuck. Keep this in sync
// with TALENTERA_PASS_PERCENTAGE in frontend/src/pages/AcademyPortal.jsx.
const TALENTERA_PASS_PERCENTAGE = 75;

/**
 * Computes the Talentera Score (0-100) from a stage-completion array (as
 * produced by compute8Stages below - each item needs only { stageNumber,
 * isDone }). Pure function, no DB access, so it's safe to call from a
 * read-only .lean() query result or a live Mongoose document either way.
 */
function calculateTalenteraScore(stages, candidate = null) {
  // Option A: Experienced candidates points allocation:
  // Stage 1: 15, Stage 2: 25, Stage 3: 20 (5 pts per cert), Stage 4: 0 (Exempt), Stage 5: 15, Stage 6: 25 (Total = 100)
  const experienced = isExperiencedCandidate(candidate);
  const breakdown = (stages || []).map((st) => {
    let maxPoints = STAGE_SCORE_WEIGHTS[st.stageNumber] || 0;
    if (experienced && st.stageNumber === 2) maxPoints = 25;
    if (experienced && st.stageNumber === 3) maxPoints = 20;
    if (experienced && st.stageNumber === 4) maxPoints = 0;
    if (experienced && st.stageNumber === 6) maxPoints = 25;
    let points = st.isDone ? maxPoints : 0;
    if (st.isDone && st.stageNumber === 2 && candidate && !experienced) {
      const s2 = candidate.stage2 || {};
      const rawScore = s2.academyAssessmentScore !== undefined && s2.academyAssessmentScore !== null && s2.academyAssessmentScore !== "—"
        ? s2.academyAssessmentScore
        : (s2.assessmentScore !== undefined && s2.assessmentScore !== null ? s2.assessmentScore : s2.score);
      if (rawScore !== undefined && rawScore !== null && rawScore !== "—" && !isNaN(Number(String(rawScore).replace(/[^0-9.]/g, "")))) {
        const numScore = Number(String(rawScore).replace(/[^0-9.]/g, ""));
        const step3Pts = numScore >= 80 ? 5 : (numScore >= 60 ? 4 : 3);
        points = (maxPoints - 5) + step3Pts;
      }
    }
    return { stageNumber: st.stageNumber, title: st.title, maxPoints, points, isDone: !!st.isDone };
  });
  const score = breakdown.reduce((sum, b) => sum + b.points, 0);
  return { score, breakdown };
}

// Helper: Compute 8-stage verification details + Talentera Score for a candidate
function compute8Stages(candidate) {
  const completed = candidate.completedStages || [];
  const s1 = candidate.stage1 || {};
  const s2 = candidate.stage2 || {};
  const s3 = candidate.stage3 || {};
  const s4 = candidate.stage4 || {};
  const s5 = candidate.stage5 || {};
  const s6 = candidate.stage6 || {};
  const experienced = isExperiencedCandidate(candidate);

  // Stage 5 only counts when there is real evidence (a recorded video / AI score) or an explicit
  // approval - being marked "completed" without ever recording anything earns nothing.
  const hasNum = (v) => v !== undefined && v !== null && v !== "" && !isNaN(Number(v));
  const s5Evidence = !!(s5.videoUrl || s5.introVideoUrl || s5.proctoredInterviewVideoUrl || s5.mockInterviewVideoUrl || hasNum(s5.overallScore) || hasNum(s5.aiScore) || hasNum(s5.score));
  const stage5Counted = (completed.includes(5) && s5Evidence) || !!s5.verified || !!s5.approvedAt || !!s5.verifiedAt;

  const hasRealAadhaar = !!s1.aadhaarVerified && (!!s1.maskedAadhaar || !!s1.dob || !!s1.gender || !!s1.verificationMethod || !!s1.aadhaarNumber || !!s1.aadhaarDigits || !!s1.verifiedAt);
  // Stage 3 counts for a real certification (cert number or member ID) OR a deliberate "Non-Certified"
  // choice - the same rule the candidate dashboard's score uses.
  const stage3Done = completed.includes(3) && (!!s3.certNo || hasRealCertification(s3) || isNonCertified(s3));
  const stage6ExplicitNoExposure = s6.evidencePath === "D" || ["none", "no_exposure", "no_charts"].includes(String(s6.option || "").toLowerCase());
  const stage6NoExposure = stage6ExplicitNoExposure || s6.skipped === true;
  const stage6HasCharts = Number(s6.chartsCompleted) >= 10 || Number(s6.totalCharts) > 0 || !!s6.accuracy || !!s6.overallAccuracy;
  const stage6Rejected = !!(s6.rejected || s6.needsRevision || s6.status === "rejected");
  const stage6Done = !stage6Rejected && ((completed.includes(6) && (stage6HasCharts || stage6NoExposure)) || stage6ExplicitNoExposure);
  const stage6ChartsCount = Number(s6.chartsCompleted || s6.totalCharts || 0);
  const stage6Accuracy = s6.accuracy ?? s6.overallAccuracy;
  const stages = [
    {
      stageNumber: 1,
      title: "Basic + Aadhaar",
      description: "Real person, Indian ID verified",
      whoDoesIt: "Student",
      isDone: completed.includes(1) && hasRealAadhaar,
      inProgress: !completed.includes(1) || !hasRealAadhaar,
      score: (completed.includes(1) && hasRealAadhaar) ? "Aadhaar Verified ✓" : "Pending Aadhaar Verification",
      meta: hasRealAadhaar ? (s1.city ? `${s1.fullName || "Candidate"} · ${s1.city}` : "Aadhaar Verified") : (s1.fullName ? `${s1.fullName} · ID Verification Pending` : "Identity Verification Pending"),
      needsApproval: false,
    },
    {
      stageNumber: 2,
      title: "Academy & Training",
      description: "Course, hours, Path B assessment",
      whoDoesIt: "Student + Academy validates",
      notRequired: experienced,
      isDone: experienced ? (completed.includes(1) && hasRealAadhaar) : completed.includes(2) && !!s2.verified && !!s2.approvedAt,
      inProgress: experienced ? false : !(completed.includes(2) && s2.verified && s2.approvedAt),
      score: experienced
        ? "Optional for experienced ✓"
        : (completed.includes(2) && s2.verified && s2.approvedAt)
        ? "Academy Approved ✓"
        : (s2.rejected || s2.status === "rejected" || s2.needsRevision)
        ? "Revision Requested"
        : "Pending Training & Sign-off",
      meta: (s2.rejected || s2.status === "rejected" || s2.needsRevision)
        ? `Revision: ${s2.rejectionReason || s2.feedback || "Needs Correction"}`
        : s2.batch ? `${s2.batch} · ${s2.branch || "Training"}` : "Course Training",
      needsApproval: !completed.includes(2) && !!s2.submittedForApproval && !s2.rejected && !s2.needsRevision && s2.status !== "rejected",
    },
    {
      stageNumber: 3,
      title: "Certifications",
      description: "AAPC / AHIMA cert numbers verified",
      whoDoesIt: "Student (auto-verified)",
      isDone: stage3Done,
      inProgress: !stage3Done,
      score: stage3Done ? (isNonCertified(s3) && !hasRealCertification(s3) ? "Non-Certified ✓" : (s3.certCode || s3.certName || "Certified ✓")) : "Pending Certification",
      meta: (s3.certNo || s3.memberId) ? `Cert #${s3.certNo || s3.memberId}` : "AAPC / AHIMA Credential",
      needsApproval: false,
    },
    {
      stageNumber: 4,
      title: "Talentera Assessment",
      description: experienced ? "Not required for experienced candidates (0 pts · exempt)" : "Foundation + specialty MCQ score",
      whoDoesIt: experienced ? "Not required" : "Student (proctored)",
      notRequired: experienced,
      isDone: experienced || (completed.includes(4) && (s4.score !== undefined && s4.score !== null && !isNaN(Number(s4.score)))),
      inProgress: !(completed.includes(4) && s4.score !== undefined && s4.score !== null),
      score: experienced ? "Exempt (0 pts)" : (s4.score !== undefined && s4.score !== null && !isNaN(Number(s4.score))) ? `${s4.score} / 100` : "Not Attempted",
      meta: experienced ? "Experienced · Exempt from assessment" : (s4.score !== undefined && s4.score !== null) ? (s4.score >= 80 ? "Top 10% Quartile" : "Passed") : "Not attempted",
      needsApproval: false,
    },
    {
      stageNumber: 5,
      title: "Portfolio Video",
      description: "2-min self-intro, AI-scored + employee-approved",
      whoDoesIt: "Student → Talentera Employee reviews",
      isDone: stage5Counted && !s5.rejected && !s5.needsRevision && s5.status !== "rejected",
      inProgress: !(stage5Counted && !s5.rejected && !s5.needsRevision && s5.status !== "rejected"),
      score: (stage5Counted && !s5.rejected && !s5.needsRevision && s5.status !== "rejected")
        ? (s5.aiScore ? `AI Score ${(s5.aiScore / 10).toFixed(1)}/10 · Approved ✓` : "Video Approved ✓")
        : (s5.rejected || s5.status === "rejected" || s5.needsRevision)
        ? "Re-take Requested"
        : (s5.videoUrl || s5.proctoredInterviewVideoUrl ? "Video Uploaded (Pending Review)" : "Video Pending"),
      meta: (s5.rejected || s5.status === "rejected" || s5.needsRevision)
        ? `Revision: ${s5.rejectionReason || s5.feedback || "Re-take Required"}`
        : (stage5Counted && !s5.rejected && !s5.needsRevision && s5.status !== "rejected")
        ? "Approved by Talentera Team ✓"
        : (s5.videoUrl || s5.proctoredInterviewVideoUrl ? "Awaiting Talentera Review" : "No Video Uploaded"),
      needsApproval: false,
      videoUrl: s5.videoUrl || s5.proctoredInterviewVideoUrl || "",
    },
    {
      stageNumber: 6,
      title: "Live Chart Practice",
      description: "Sample coded charts uploaded",
      whoDoesIt: "Student",
      isDone: stage6Done,
      inProgress: !stage6Done,
      score: (stage6Done && stage6NoExposure && !stage6HasCharts)
        ? "No Charts (Completed) ✓"
        : (completed.includes(6) && stage6Accuracy)
        ? `${stage6Accuracy}% Accuracy`
        : (completed.includes(6) && stage6ChartsCount)
        ? `${stage6ChartsCount} Charts Audited`
        : "Pending Charts",
      meta: (stage6Done && stage6NoExposure && !stage6HasCharts)
        ? "No chart exposure yet (0 pts)"
        : stage6ChartsCount
        ? `${stage6ChartsCount} Charts Audited`
        : "Medical Charts Practice",
      needsApproval: false,
    },
  ];

  // Per-stage verification status for the academy's 6-Stage Verification Tracker:
  // completed / rejected / in_progress / pending - plus a short plain-language reason.
  const rejectedFlag = (o) => !!(o.rejected || o.needsRevision || o.status === "rejected");
  const hasStr = (v) => v !== undefined && v !== null && String(v).trim() !== "";
  const stage4Started = !!(s4.startedAt || s4.attemptedAt || s4.isAutoSubmitted || (Array.isArray(s4.answers) && s4.answers.length) || s4.score !== undefined);
  const started = {
    1: hasStr(s1.fullName) || hasStr(s1.aadhaarStatus) || !!s1.aadhaarNumber || completed.includes(1),
    2: !!(s2.submittedForApproval || hasStr(s2.batch) || hasStr(s2.academyName) || hasStr(s2.courseName) || completed.includes(2)),
    3: !!(hasStr(s3.certName) || hasStr(s3.certCode) || hasStr(s3.memberId) || (s3.certStatus && s3.certStatus !== "non-certified") || completed.includes(3)),
    4: stage4Started || completed.includes(4),
    5: !!(s5.videoUrl || s5.introVideoUrl || s5.proctoredInterviewVideoUrl || s5.mockInterviewVideoUrl || hasNum(s5.aiScore) || completed.includes(5)),
    6: !!(Number(s6.chartsCompleted) > 0 || hasStr(s6.evidencePath) || hasStr(s6.option) || completed.includes(6)),
  };
  const rejectedByStage = {
    1: s1.aadhaarStatus === "FAILED" || s1.aadhaarStatus === "REJECTED",
    2: rejectedFlag(s2),
    3: s3.certStatus === "rejected" || rejectedFlag(s3),
    4: false,
    5: rejectedFlag(s5),
    6: rejectedFlag(s6) || s6.staffVerificationStatus === "rejected",
  };
  const stageReason = {
    1: ["Aadhaar verified", "Aadhaar verification failed", "Aadhaar verification in progress", "Aadhaar not verified yet"],
    2: ["Academy signed off", `Academy sent back for revision${s2.rejectionReason ? ": " + s2.rejectionReason : ""}`, s2.submittedForApproval ? "Waiting for academy sign-off" : "Training details being filled", "Training details not submitted"],
    3: ["Certification on file", `Certificate rejected${s3.certRejectionReason ? ": " + s3.certRejectionReason : ""}`, "Certification being added / reviewed", "No certification yet"],
    4: ["Assessment score recorded", "Assessment rejected", "Assessment started, not finished", "Assessment not attempted"],
    5: ["Video & AI interview approved", `Video re-take requested${s5.rejectionReason ? ": " + s5.rejectionReason : ""}`, "Video uploaded - awaiting review", "Video not recorded"],
    6: [stage6NoExposure && !stage6HasCharts ? "No chart exposure declared" : "Live charts verified", "Live chart evidence rejected", "Live chart practice in progress", "Live charts not started"],
  };
  stages.forEach((st) => {
    const n = st.stageNumber;
    const r = stageReason[n];
    if (st.isDone) { st.status = "completed"; st.statusLabel = st.notRequired ? "Not required for experienced" : r[0]; }
    else if (rejectedByStage[n]) { st.status = "rejected"; st.statusLabel = r[1]; }
    else if (started[n]) { st.status = "in_progress"; st.statusLabel = r[2]; }
    else { st.status = "pending"; st.statusLabel = r[3]; }
  });

  // Talentera Score is derived from Stages 1-6 only (Stage 7/8 are output-only,
  // 0 points) - compute it now, before building Stage 8's own display text,
  // since Stage 8's "Review & Publish" summary shows this exact number.
  // The score itself comes from calculateVerificationScore - the SAME function the candidate dashboard
  // uses - so the academy dashboard can never disagree with what the candidate sees.
  const verification = calculateVerificationScore(completed, candidate);
  const talenteraScore = verification.score;
  const scoreBreakdown = calculateTalenteraScore(stages, candidate).breakdown.map((b) => {
    const pts = verification.stageScores[b.stageNumber];
    return pts === undefined ? { ...b, points: 0 } : { ...b, points: pts };
  });

  const doneCount = stages.filter((st) => st.isDone).length;
  const pct = Math.round((doneCount / stages.length) * 100);

  return {
    stages,
    doneCount,
    pct,
    talenteraScore,
    scoreBreakdown,
    currentStageNumber: stages.findIndex((st) => !st.isDone) + 1 || stages.length,
    isComplete: doneCount === stages.length,
  };
}

module.exports = { STAGE_SCORE_WEIGHTS, TALENTERA_PASS_PERCENTAGE, calculateTalenteraScore, compute8Stages };
