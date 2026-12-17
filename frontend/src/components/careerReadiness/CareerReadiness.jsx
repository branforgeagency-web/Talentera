import React, { useEffect, useState } from 'react';
import Stage4Assessment from '../wizard/Stage4Assessment.jsx';
import Stage5VideoPitch from '../wizard/Stage5VideoPitch.jsx';
import Stage6LiveCharts from '../wizard/Stage6LiveCharts.jsx';
import PracticeActivity from './PracticeActivity.jsx';
import OtherDomainExperience from './OtherDomainExperience.jsx';
import { getStage, isExperiencedCandidate, isLiveChartExemptDomain } from '../../data/wizardStages';
import { careerReadinessStatus, experiencedJobAccess, CAREER_READINESS_LABEL, CAREER_READINESS_LABEL_EXPERIENCED } from '../../utils/careerReadiness.js';
import './CareerReadiness.css';

const SUB_BY_STAGE = { 4: 'assessment', 5: 'video', 6: 'live' };

function scrollStageToTop() {
  try {
    window.scrollTo({ top: 0, behavior: 'auto' });
    document.querySelectorAll('.main, .xp-main, .wiz-main').forEach((el) => {
      el.scrollTop = 0;
    });
  } catch { /* ignore */ }
}

/**
 * Career Readiness (the old stages 4-6) as its own section of the candidate dashboard.
 * The three activities are the existing stage screens, unchanged; only where they live has moved.
 */
export default function CareerReadiness({ candidate, initialSub, onProfileChange, onOpenResume, onOpenJobs, onOpenRegistration, onOpenWorkExperience, passportCompleted, onExit }) {
  const [sub, setSub] = useState(initialSub || 'assessment');
  useEffect(() => { if (initialSub) setSub(initialSub); }, [initialSub]);
  useEffect(() => {
    const id = requestAnimationFrame(scrollStageToTop);
    return () => cancelAnimationFrame(id);
  }, [sub]);

  const status = careerReadinessStatus(candidate);
  const experienced = isExperiencedCandidate(candidate);
  const exempt = isLiveChartExemptDomain(candidate);
  const regDone = [1, 2, 3].every((n) => (candidate?.completedStages || []).includes(n));
  const itemFor = (key) => status.items.find((i) => i.key === key);
  // Experienced candidates unlock jobs through Work Experience (Employment Timeline + RCM Domain), not the fresher activities.
  const accessLoaded = !experienced || Array.isArray(passportCompleted);
  const access = experienced ? experiencedJobAccess(passportCompleted) : status;

  const handleSaved = async (data, opts = {}) => {
    try { if (onProfileChange) await onProfileChange(data); } catch { /* the stage already shows its own result */ }
    const { advance = true, nextStage } = opts;
    if (!advance || !nextStage) return;
    if (SUB_BY_STAGE[nextStage]) { setSub(SUB_BY_STAGE[nextStage]); scrollStageToTop(); }
    else if (nextStage >= 7 && onOpenResume) { scrollStageToTop(); onOpenResume(); }
  };

  const header = (
    <div className="cr-head">
      <div className="cr-head-main">
        <div className="page-eyebrow">After registration · before jobs</div>
        <h1 className="page-title">{experienced ? CAREER_READINESS_LABEL_EXPERIENCED : CAREER_READINESS_LABEL}</h1>
        <p className="page-sub">{experienced
          ? 'Your work history is your proof. Save your Employment Timeline and RCM Domain & Technical Expertise to unlock full job details and applications. A self-introduction video is an optional extra.'
          : 'Prove your skills here instead of during registration: finish the domain assessment and communication video to unlock full job details and applications. Live chart practice and previous work experience are optional extras.'}</p>
      </div>
      {accessLoaded && (
        <div className={'cr-lock ' + (access.complete ? 'open' : '')}>
          <i className={'fa-solid ' + (access.complete ? 'fa-lock-open' : 'fa-lock')} />
          <div>
            <b>{access.complete ? 'Jobs unlocked' : 'Jobs locked'}</b>
            <span>{access.completed}/{access.total} {experienced ? 'Work Experience sections saved' : 'required activities done'}</span>
          </div>
          {access.complete && onOpenJobs && <button type="button" className="cr-lock-btn" onClick={onOpenJobs}>Browse jobs</button>}
        </div>
      )}
    </div>
  );

  const common = { candidate, onSaved: handleSaved };
  const stageProps = (n) => ({ ...common, stage: getStage(n, candidate), existingData: candidate?.[`stage${n}`] || {} });

  if (experienced) {
    const expSub = sub === 'video' ? sub : 'jobs';
    const expTabs = [
      { key: 'jobs', label: 'Job access', icon: 'fa-lock-open', done: accessLoaded && access.complete, optional: false },
      { key: 'video', label: 'Self-introduction Video', icon: 'fa-video', done: Boolean(itemFor('video')?.done), optional: true },
    ];
    return (
      <div className="page active cr-page" id="page-readiness">
        {header}
        <div className="cr-tabs" role="tablist">
          {expTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={expSub === t.key}
              className={'cr-tab ' + (expSub === t.key ? 'on' : '') + (t.done ? ' done' : '')}
              onClick={() => setSub(t.key)}
            >
              <i className={'fa-solid ' + (t.done ? 'fa-circle-check' : t.icon)} />
              <span>{t.label}</span>
              {t.optional && <em>optional</em>}
            </button>
          ))}
        </div>
        <div className="cr-stage">
          {expSub === 'jobs' && (
            <div className="cr-card">
              <h3>Unlock jobs through Work Experience</h3>
              <p>There is no fresher assessment for you. Save these two sections and you will see full job details and can apply to roles that fit your years of experience.</p>
              {!accessLoaded ? <p>Loading your progress…</p> : (
                <div className="cr-checks">
                  {access.items.map((i) => (
                    <div key={i.key} className={'cr-check ' + (i.done ? 'done' : '')}>
                      <i className={'fa-solid ' + (i.done ? 'fa-circle-check' : 'fa-circle')} />
                      <span>{i.label}</span>
                      <em>{i.done ? 'Saved' : 'Not saved yet'}</em>
                      {onOpenWorkExperience && <button type="button" className="cr-link" onClick={() => onOpenWorkExperience(i.stage)}>{i.done ? 'Edit' : 'Open'}</button>}
                    </div>
                  ))}
                </div>
              )}
              {accessLoaded && access.complete && onOpenJobs && <button type="button" className="cr-primary" onClick={onOpenJobs}>Browse jobs</button>}
            </div>
          )}
          {expSub === 'video' && <Stage5VideoPitch {...stageProps(5)} />}
        </div>
      </div>
    );
  }

  if (!regDone) {
    return (
      <div className="page active cr-page" id="page-readiness">
        {header}
        <div className="cr-card">
          <h3>Finish Initial Registration first</h3>
          <p>Career Readiness opens once Basic Info, Foundation and Certification are completed.</p>
          <button type="button" className="cr-primary" onClick={onOpenRegistration}>Continue registration</button>
        </div>
      </div>
    );
  }

  const tabs = [
    { key: 'assessment', label: 'Assessment', icon: 'fa-clipboard-list', item: itemFor('assessment') },
    { key: 'video', label: 'Communication & Video', icon: 'fa-video', item: itemFor('video') },
    { key: 'live', label: exempt ? 'Practice Activity' : 'Live Chart', icon: exempt ? 'fa-dumbbell' : 'fa-laptop-code', item: itemFor('live') },
    // Optional: previous work in other domains. Not part of careerReadinessStatus, so it never gates jobs.
    { key: 'otherexp', label: 'Previous Work Experience', icon: 'fa-briefcase', item: { required: false, done: (candidate?.otherDomainExperience?.entries || []).length > 0 } },
  ];

  return (
    <div className="page active cr-page" id="page-readiness">
      {header}
      <div className="cr-tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={sub === t.key}
            className={'cr-tab ' + (sub === t.key ? 'on' : '') + (t.item?.done ? ' done' : '')}
            onClick={() => setSub(t.key)}
          >
            <i className={'fa-solid ' + (t.item?.done ? 'fa-circle-check' : t.icon)} />
            <span>{t.label}</span>
            {!t.item?.required && <em>optional</em>}
          </button>
        ))}
      </div>

      <div className="cr-stage">
        {sub === 'assessment' && <Stage4Assessment {...stageProps(4)} onSaveExit={onExit} />}
        {sub === 'video' && <Stage5VideoPitch {...stageProps(5)} />}
        {sub === 'otherexp' && <OtherDomainExperience candidate={candidate} onSaved={handleSaved} />}
        {sub === 'live' && (exempt ? <PracticeActivity domain={candidate?.stage2?.domain} /> : <Stage6LiveCharts {...stageProps(6)} />)}
      </div>
    </div>
  );
}
