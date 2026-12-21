import React, { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import api from "../api/client";
import { useToast } from "../components/Toast.jsx";
import { WIZARD_STAGES, getStage, isStage6Optional, getWizardStages, isExperiencedCandidate, isLiveChartExemptDomain } from "../data/wizardStages";
import WizardSidebar from "../components/WizardSidebar.jsx";
import WizardStagePane from "../components/WizardStagePane.jsx";
import Stage1Aadhaar from "../components/wizard/Stage1Aadhaar.jsx";
import Stage2Training from "../components/wizard/Stage2Training.jsx";
import Stage3Certification from "../components/wizard/Stage3Certification.jsx";
import Stage4Assessment from "../components/wizard/Stage4Assessment.jsx";
import Stage5VideoPitch from "../components/wizard/Stage5VideoPitch.jsx";
import Stage6LiveCharts from "../components/wizard/Stage6LiveCharts.jsx";
import Stage7Resume from "../components/wizard/Stage7Resume.jsx";
import Step9Verified from "./Step9Verified.jsx";
import FresherDashboard from "./FresherDashboard.jsx";
import ExperiencedDashboard from "./ExperiencedDashboard.jsx";
import { getCandidateType } from "../utils/candidateType.js";
import "./CandidateTheme.css";

const STAGE_COMPONENTS = {
  1: Stage1Aadhaar,
  2: Stage2Training,
  3: Stage3Certification,
  4: Stage4Assessment,
  5: Stage5VideoPitch,
  6: Stage6LiveCharts,
  7: Stage7Resume,
};

// Initial Registration = the first three stages only. Career Readiness (4-6) and Resume (7) live in the dashboard.
export const REG_STAGES = [1, 2, 3];
const regComplete = (completed = []) => REG_STAGES.every((n) => completed.includes(n));

export function isStageUnlocked(stageNum, completedStages = [], isSelfTrained = false) {
  if (stageNum <= 1) return true;
  for (let i = 1; i < stageNum; i++) {
    if (isSelfTrained && i === 6) continue;
    if (!completedStages.includes(i)) {
      return false;
    }
  }
  return true;
}

export default function CandidateWizard({ portal } = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const [profile, setProfile] = useState(null);
  const [activeStageId, setActiveStageId] = useState(1);
  const [loading, setLoading] = useState(true);
  const [showDashboard, setShowDashboard] = useState(false);
  const [stage6Preview, setStage6Preview] = useState(null);
  const [showVerifiedPool, setShowVerifiedPool] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        window.scrollTo({ top: 0, behavior: "auto" });
        document.querySelectorAll(".main, .wiz-main, .xp-main, .wizard-stage-pane").forEach((el) => {
          el.scrollTop = 0;
        });
      } catch { /* ignore */ }
    });
    return () => cancelAnimationFrame(id);
  }, [activeStageId, showDashboard, showVerifiedPool]);

  useEffect(() => {
    api
      .get("/candidate/me")
      .then((res) => {
        setProfile(res.data);
        const candidateObj = res.data?.candidate || res.data || {};
        const completed = Array.isArray(candidateObj.completedStages) ? candidateObj.completedStages : [];
        const stageParam = Number(searchParams.get("stage"));
        const viewParam = searchParams.get("view");
        const maxStage = REG_STAGES.length; // Both fresher and experienced complete the 3 initial registration stages first
        const regDone = regComplete(completed);

        if (!regDone) {
          // Only move on to the main dashboard after all 3 initial registration stages are completed
          setShowDashboard(false);
          setShowVerifiedPool(false);
        } else if (viewParam === "verified") {
          setShowVerifiedPool(true);
          setShowDashboard(false);
        } else if (viewParam === "dashboard" || !(stageParam >= 1 && stageParam <= maxStage)) {
          // Initial Registration finished: go straight to My Dashboard
          setShowDashboard(true);
        }

        // Determine the earliest incomplete stage in sequential order
        const isSelf = isStage6Optional(candidateObj);
        let firstIncompleteStage = 1;
        for (let i = 1; i <= maxStage; i++) {
          if (!completed.includes(i)) {
            firstIncompleteStage = i;
            break;
          }
        }
        if (completed.length >= 8) firstIncompleteStage = 7;

        const savedActiveStage = Number(localStorage.getItem("talentera_active_stage"));

        if (
          stageParam >= 1 &&
          stageParam <= maxStage &&
          (isStageUnlocked(stageParam, completed, isSelf) || completed.includes(stageParam))
        ) {
          setActiveStageId(stageParam);
          localStorage.setItem("talentera_active_stage", String(stageParam));
          if (!viewParam) {
            setShowDashboard(false);
            setShowVerifiedPool(false);
          }
        } else if (
          savedActiveStage >= 1 &&
          savedActiveStage <= maxStage &&
          (isStageUnlocked(savedActiveStage, completed, isSelf) || completed.includes(savedActiveStage))
        ) {
          setActiveStageId(savedActiveStage);
        } else {
          setActiveStageId(firstIncompleteStage);
          localStorage.setItem("talentera_active_stage", String(firstIncompleteStage));
        }
      })
      .catch((err) => {
        console.error(err);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const stageParam = Number(searchParams.get("stage"));
    const paramMax = REG_STAGES.length;
    if (stageParam >= 1 && stageParam <= paramMax) {
      setActiveStageId(stageParam);
      try {
        localStorage.setItem("talentera_active_stage", String(stageParam));
      } catch (e) {}
      if (!searchParams.get("view")) {
        setShowDashboard(false);
        setShowVerifiedPool(false);
      }
    }
  }, [searchParams]);

  function handleSelectStage(stageNum) {
    const candidateObj = profile?.candidate || profile || {};
    const completed = Array.isArray(candidateObj.completedStages) ? candidateObj.completedStages : [];
    const isSelf = isStage6Optional(candidateObj);

    const isUnlocked = isStageUnlocked(stageNum, completed, isSelf) || completed.includes(stageNum);
    if (!isUnlocked) {
      let firstMissing = 1;
      for (let i = 1; i < stageNum; i++) {
        if (isSelf && i === 6) continue;
        if (!completed.includes(i)) {
          firstMissing = i;
          break;
        }
      }
      toast(
        `Please complete Stage ${firstMissing} before opening Stage ${stageNum}.`,
        { title: "Stage Locked", type: "warning", glyph: <i className="fa-solid fa-triangle-exclamation" /> }
      );
      return;
    }
    setActiveStageId(stageNum);
    localStorage.setItem("talentera_active_stage", String(stageNum));
  }

  // `advance: false` lets a stage persist its result (score, completedStages,
  // etc.) without immediately being switched away from - used by Stage 5 so
  // its own completion report actually gets shown to the candidate instead
  // of being unmounted the instant the save succeeds (see AiVideoAssessment.jsx's
  // report step + "Continue to Next Stage" button, which re-calls onSaved
  // with advance left at its default true once the candidate is ready).
  function handleStageSaved(data, opts = {}) {
    const { advance = true } = opts;
    let { nextStage } = opts;

    let mergedProfile = profile;
    if (data?.candidate) {
      mergedProfile = data;
    } else if (data) {
      mergedProfile = {
        ...profile,
        candidate: {
          ...(profile?.candidate || profile || {}),
          ...(data?.candidate || data || {}),
        },
      };
    }
    setProfile(mergedProfile);

    const candidateObj = mergedProfile?.candidate || mergedProfile || {};
    const completed = Array.isArray(candidateObj.completedStages) ? candidateObj.completedStages : [];
    const maxStage = REG_STAGES.length;

    // Initial Registration (stages 1-3) done: open My Dashboard directly (for both fresher & experienced)
    if (regComplete(completed)) {
      setShowVerifiedPool(false);
      setShowDashboard(true);
      return;
    }

    if (completed.length >= 8) {
      setShowVerifiedPool(false);
      setShowDashboard(true);
      return;
    }

    if (!advance) return;

    const isSelf = isStage6Optional(candidateObj);
    if (nextStage && (isStageUnlocked(nextStage, completed, isSelf) || completed.includes(nextStage))) {
      setActiveStageId(nextStage);
      localStorage.setItem("talentera_active_stage", String(nextStage));
      return;
    }

    let nextIncomplete = 1;
    for (let i = 1; i <= maxStage; i++) {
      if (!completed.includes(i)) {
        nextIncomplete = i;
        break;
      }
    }
    // The candidate asked for a specific next stage but it is still locked: say why instead of
    // silently landing back on the same page.
    if (nextStage && nextStage > nextIncomplete) {
      toast(
        `Stage ${nextStage} is locked until Stage ${nextIncomplete} is completed.`,
        { title: "Can't continue yet", type: "warning", glyph: <i className="fa-solid fa-triangle-exclamation" /> }
      );
    }

    if (completed.length < 8) {
      setActiveStageId(nextIncomplete);
      localStorage.setItem("talentera_active_stage", String(nextIncomplete));
    }
  }

  async function handleSubmitForVerification() {
    if (!profile) return;
    const candidateObj = profile?.candidate || profile || {};
    const completed = Array.isArray(candidateObj.completedStages) ? candidateObj.completedStages : [];
    const stagesList = getWizardStages(candidateObj);
    const mandatoryStages = stagesList.filter((s) => s.mandatory);
    const missing = mandatoryStages.filter((s) => !completed.includes(s.num));
    if (missing.length > 0) {
      toast(`Finish ${missing.map((s) => s.short).join(", ")} before submitting.`, "!");
      setActiveStageId(missing[0].num);
      return;
    }

    try {
      const res = await api.post("/candidate/submit");
      if (res.data) setProfile(res.data);
    } catch (err) {
      console.warn("Submit endpoint fallback:", err);
    }

    toast("Profile submitted for verification!", "✓");
    setShowVerifiedPool(false);
    setShowDashboard(true);
  }

  function handleSaveExit() {
    const cObj = profile?.candidate || profile || {};
    const done = Array.isArray(cObj.completedStages) ? cObj.completedStages : [];
    if (!regComplete(done)) {
      toast("Please complete all 3 Initial Registration stages before entering the main dashboard.", "!");
      return;
    }
    toast("Progress saved. Returning to your dashboard...", "✓");
    setShowDashboard(true);
  }

  const candidateObj = profile?.candidate || profile;

  if (loading || !profile || !candidateObj) {
    return <div style={{ padding: 40, textAlign: "center" }}>Loading your dashboard…</div>;
  }

  // Each candidate only ever sees their own dashboard: a fresher opening the experienced URL
  // (or the other way round) is sent to the right one, keeping ?stage= / ?tab= intact.
  const candidateType = getCandidateType(candidateObj);
  if (portal && portal !== candidateType) {
    return <Navigate to={`/dashboard${location.search}`} replace />;
  }
  const PortalDashboard = candidateType === "experienced" ? ExperiencedDashboard : FresherDashboard;

  if (showVerifiedPool) {
    return (
      <Step9Verified
        profile={profile}
        onOpenDashboard={() => {
          setShowVerifiedPool(false);
          setShowDashboard(true);
        }}
      />
    );
  }

  if (showDashboard) {
    return (
      <PortalDashboard
        profile={profile}
        onEditStage={(stageNum) => {
          setActiveStageId(stageNum || 1);
          setShowDashboard(false);
          setShowVerifiedPool(false);
        }}
      />
    );
  }

  const isSelfTrained = isStage6Optional(candidateObj);
  const skipStage4 = isExperiencedCandidate(candidateObj);
  const shownStageId = Math.min(Math.max(1, activeStageId), REG_STAGES.length);
  const activeStage = getStage(shownStageId, candidateObj) || WIZARD_STAGES[0];
  const stageKey = `stage${activeStage.num}`;
  const existingData = candidateObj?.[stageKey] || {};
  const completedStages = Array.isArray(candidateObj?.completedStages) ? candidateObj.completedStages : [];
  const isDone = completedStages.includes(activeStage.num);
  const prevStage = WIZARD_STAGES.find((s) => s.num === activeStage.num - 1);
  const StageComponent = STAGE_COMPONENTS[activeStage.num];
  const canViewDashboard = regComplete(completedStages);

  // Base score from the server + live Stage 6 preview delta (typed but not yet saved)
  const baseScore = profile?.score || profile?.earnedPoints || candidateObj?.score || 0;
  const savedS6Pts = (candidateObj?.stage6 && !candidateObj.stage6.skipped && (candidateObj.completedStages || []).includes(6) && typeof candidateObj.stage6.verificationPoints === "number")
    ? Math.round((candidateObj.stage6.verificationPoints / 10) * 20)
    : 0;
  const displayedScore = stage6Preview !== null && shownStageId === 6
    ? Math.min(100, Math.max(0, baseScore - savedS6Pts + stage6Preview))
    : baseScore;

  const stagesCount = completedStages.length;
  const isAadhaarDone = candidateObj?.stage1?.aadhaarVerified === true || candidateObj?.stage1?.aadhaarStatus === "VERIFIED";
  const isCandidateVerified = Boolean(
    candidateObj?.isVerified ||
    candidateObj?.verificationReadiness?.readinessStatus === "VERIFIED" ||
    candidateObj?.verificationReadiness?.readinessStatus === "INTERVIEW_READY" ||
    (candidateObj?.isSubmitted && displayedScore >= 70 && isAadhaarDone) ||
    (stagesCount >= (skipStage4 ? 5 : 6) && candidateObj?.isSubmitted && isAadhaarDone)
  );
  const isCandidateSubmitted = Boolean(candidateObj?.isSubmitted);

  return (
    <div className={`wiz-shell ${skipStage4 ? "theme-experienced" : "theme-fresher"}`}>
      <WizardSidebar
        completedStages={completedStages}
        activeStageId={shownStageId}
        onSelect={handleSelectStage}
        earnedPoints={displayedScore}
        onSubmit={handleSubmitForVerification}
        onSaveExit={handleSaveExit}
        onViewDashboard={canViewDashboard ? () => setShowDashboard(true) : null}
        isSelfTrained={isSelfTrained}
        hiddenStages={[4, 5, 6, 7]}
        registration
        bonusStages={[]}
        stageScores={profile?.stageScores || candidateObj?.stageScores || null}
        experienced={isExperiencedCandidate(candidateObj)}
        isVerified={isCandidateVerified}
        isSubmitted={isCandidateSubmitted}
      />

      {shownStageId >= 1 && shownStageId <= 7 ? (
        <div style={{ flex: 1, minWidth: 0, padding: "20px 28px", overflowY: "auto", height: "100vh" }}>
          {canViewDashboard && (
            <div style={{ marginBottom: 14 }}>
              <button type="button" className="wiz-back-dash-btn" onClick={() => setShowDashboard(true)} style={{ background: "#0A1F3D", color: "#fff", border: 0, borderRadius: 10, padding: "9px 16px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                {"\u2190"} Back to My Dashboard
              </button>
            </div>
          )}
          {shownStageId === 1 ? (
            <Stage1Aadhaar
              stage={activeStage}
              existingData={existingData}
              candidate={candidateObj}
              onSaved={handleStageSaved}
            />
          ) : shownStageId === 2 ? (
            <Stage2Training
              stage={activeStage}
              existingData={existingData}
              candidate={candidateObj}
              onSaved={handleStageSaved}
            />
          ) : shownStageId === 3 ? (
            <Stage3Certification
              stage={activeStage}
              existingData={existingData}
              candidate={candidateObj}
              onSaved={handleStageSaved}
            />
          ) : shownStageId === 4 ? (
            <Stage4Assessment
              stage={activeStage}
              existingData={existingData}
              candidate={candidateObj}
              onSaved={handleStageSaved}
              onSaveExit={handleSaveExit}
            />
          ) : shownStageId === 5 ? (
            <Stage5VideoPitch
              stage={activeStage}
              existingData={existingData}
              candidate={candidateObj}
              onSaved={handleStageSaved}
            />
          ) : shownStageId === 6 ? (
            <Stage6LiveCharts
              stage={activeStage}
              existingData={existingData}
              candidate={candidateObj}
              onSaved={handleStageSaved}
            />
          ) : (
            <Stage7Resume
              stage={activeStage}
              existingData={existingData}
              candidate={candidateObj}
              onSaved={handleStageSaved}
              onNavigateStage={handleSelectStage}
              onGoToDashboard={() => setShowDashboard(true)}
            />
          )}
        </div>
      ) : (
        <WizardStagePane
          stage={activeStage}
          isDone={isDone}
          onPrev={handleSelectStage}
          prevNum={prevStage?.num}
          onBackToDashboard={canViewDashboard ? () => setShowDashboard(true) : null}
        >
          {StageComponent && (
            <StageComponent
              stage={activeStage}
              existingData={existingData}
              candidate={candidateObj}
              onSaved={handleStageSaved}
              onSaveExit={handleSaveExit}
              {...(activeStage?.num === 6 ? { onPreviewPoints: setStage6Preview } : {})}
            />
          )}
        </WizardStagePane>
      )}
    </div>
  );
}
