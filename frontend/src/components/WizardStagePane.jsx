import React from "react";

const STAGE_ICONS = {
  user: <i className="fa-solid fa-user"></i>,
  book: <i className="fa-solid fa-book-open"></i>,
  award: <i className="fa-solid fa-award"></i>,
  clip: <i className="fa-solid fa-clipboard-list"></i>,
  video: <i className="fa-solid fa-video"></i>,
  activity: <i className="fa-solid fa-chart-simple"></i>,
  trend: <i className="fa-solid fa-chart-line"></i>,
};

const RULE_ICONS = {
  why: <i className="fa-solid fa-circle-question"></i>,
  check: <i className="fa-solid fa-circle-check"></i>,
  eye: <i className="fa-solid fa-eye"></i>,
  lock: <i className="fa-solid fa-lock"></i>
};

export default function WizardStagePane({ stage, isDone, children, onPrev, prevNum, onBackToDashboard }) {
  return (
    <div className="wiz-layout-main">
      <main className="wiz-content" style={{ "--st-1": stage.theme.p1, "--st-2": stage.theme.p2 }}>
        {onBackToDashboard && (
          <div style={{ marginBottom: 14 }}>
            <button
              type="button"
              className="wiz-back-dash-btn"
              onClick={onBackToDashboard}
              style={{
                background: "#0A1F3D",
                color: "#FFFFFF",
                border: "none",
                borderRadius: 8,
                padding: "8px 16px",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              ← Back to My Dashboard
            </button>
          </div>
        )}
        <section className="wiz-hero">
          <div className="wiz-hero-icon">{STAGE_ICONS[stage.icon] || "•"}</div>
          <div className="wiz-hero-pills">
            <span className="wiz-meta-pill">STAGE 0{stage.num} OF 07 {!isDone && "· ACTIVE"}</span>
            {stage.pts > 0 ? (
              <span className="wiz-meta-pill wiz-meta-pill-pts">+{stage.pts} POINTS</span>
            ) : (
              <span className="wiz-meta-pill wiz-meta-pill-pts">OUTPUT STAGE</span>
            )}
            <span className="wiz-meta-pill">~{stage.mins} MIN</span>
            {isDone && <span className="wiz-meta-pill wiz-meta-pill-done">✓ COMPLETED</span>}
            {stage.isOptional && <span className="wiz-meta-pill" style={{ background: "#DCFCE7", color: "#15803D", fontWeight: 800 }}>OPTIONAL (SELF-TRAINED)</span>}
          </div>
          <h1 className="wiz-hero-title">{stage.long}</h1>
          <p className="wiz-hero-intro">{stage.intro}</p>
          <div className="wiz-trust-strip">
            {stage.trustChips.map((t) => (
              <div className="wiz-trust-chip" key={t.label}>
                <div className="wiz-trust-chip-num">{t.num}</div>
                <div className="wiz-trust-chip-label">{t.label}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="wiz-rules">
          <div className="wiz-rules-head">
            <div className="wiz-rules-title">Rules &amp; Regulations · Stage 0{stage.num}</div>
            <div className="wiz-rules-sub">WHY THIS EXISTS · WHAT WE VERIFY · WHAT COMPANIES SEE</div>
          </div>
          <div className="wiz-rule-list">
            {stage.rules.map((r) => (
              <div className="wiz-rule" key={r.title}>
                <span className={`wiz-rule-icon wiz-rule-icon-${r.type}`}>{RULE_ICONS[r.type]}</span>
                <div>
                  <div className="wiz-rule-title">{r.title}</div>
                  <div className="wiz-rule-body">{r.body}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="wiz-form-panel">
          <div className="wiz-form-panel-head">
            <div className="wiz-form-panel-title">Your Stage 0{stage.num} information</div>
            <div className="wiz-form-panel-sub">
              {stage.pts > 0 ? `FILL IN · WE VERIFY · YOU EARN +${stage.pts} POINTS` : "FILL IN · WE PACKAGE YOUR VERIFIED CREDENTIALS"}
            </div>
          </div>
          {children}
        </section>

        <div className="wiz-foot">
          {prevNum ? (
            <button type="button" className="btn btn-ghost" onClick={() => onPrev(prevNum)}>← Previous</button>
          ) : <span />}
          <span className="wiz-foot-note">You can jump to any stage from the sidebar at any time.</span>
        </div>
      </main>

    </div>
  );
}

