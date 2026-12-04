import React, { useState, useEffect } from 'react';
import CandidateReferralPortalSection from './CandidateReferralPortalSection.jsx';
import CandidateEmployerReferralsSection from './CandidateEmployerReferralsSection.jsx';
import CandidateAcademyReferralsSection from './CandidateAcademyReferralsSection.jsx';

export default function CandidateReferAndEarnSection({
  candidate,
  referralsData,
  jobs = [],
  onRefresh,
  triggerToast,
  initialEngine = 'portal',
}) {
  const [activeEngine, setActiveEngine] = useState(() => {
    if (initialEngine === 'employer-referrals' || initialEngine === 'employer') return 'employer';
    if (initialEngine === 'academy-referrals' || initialEngine === 'academy') return 'academy';
    return 'portal';
  });

  useEffect(() => {
    if (initialEngine === 'employer-referrals' || initialEngine === 'employer') setActiveEngine('employer');
    else if (initialEngine === 'academy-referrals' || initialEngine === 'academy') setActiveEngine('academy');
    else if (initialEngine === 'refer' || initialEngine === 'portal') setActiveEngine('portal');
  }, [initialEngine]);

  const pointsWallet = referralsData?.pointsWallet ?? candidate?.pointsWallet ?? 50;
  const academyPaidCount = referralsData?.academyReferrals?.filter(r => r.status === 'PAID')?.length || 0;
  const academyPaidText = academyPaidCount > 0 ? `₹${(academyPaidCount * 2500).toLocaleString()}` : '₹0';

  const engines = [
    {
      id: 'portal',
      title: 'Refer to Portal',
      subtitle: 'Invite Friends & Peers',
      icon: 'fa-solid fa-gift',
      iconColor: '#F5A623',
      badgeText: `${pointsWallet.toLocaleString()} pts`,
      badgeType: 'gold',
    },
    {
      id: 'employer',
      title: 'Employer Referrals',
      subtitle: 'Share Company Openings',
      icon: 'fa-solid fa-building',
      iconColor: '#3B82F6',
      badgeText: 'Direct pay',
      badgeType: 'blue',
    },
    {
      id: 'academy',
      title: 'Academy Referrals',
      subtitle: 'Recommend Training Institutes',
      icon: 'fa-solid fa-school',
      iconColor: '#10B981',
      badgeText: academyPaidText,
      badgeType: 'green',
    }
  ];

  return (
    <div className="page active" id="page-refer-and-earn">
      {/* UNIFIED PAGE HEADER */}
      <div className="page-head" style={{ marginBottom: '18px' }}>
        <div className="page-eyebrow">
          <i className="fa-solid fa-gift" style={{ marginRight: 6, color: 'var(--gold)' }} />
          Talentera Earn · 3 Integrated Referral Engines
        </div>
        <h1 className="page-title">Refer and Earn</h1>
        <p className="page-sub">
          Turn your professional network into direct earnings, loyalty points, and career rewards. Choose an engine below to refer friends to the portal, share openings from hiring employers, or recommend partner training academies.
        </p>
      </div>

      {/* 3-ENGINE TAB SWITCHER */}
      <div
        className="refer-earn-tabs-container"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '12px',
          background: 'var(--white)',
          padding: '10px',
          borderRadius: '16px',
          border: '1.5px solid var(--border)',
          boxShadow: '0 2px 12px rgba(10, 37, 64, 0.04)',
          marginBottom: '20px'
        }}
      >
        {engines.map((eng) => {
          const isActive = activeEngine === eng.id;
          return (
            <button
              key={eng.id}
              type="button"
              onClick={() => setActiveEngine(eng.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '13px 18px',
                borderRadius: '12px',
                background: isActive ? 'linear-gradient(135deg, var(--navy), #14365D)' : '#F8FAFC',
                color: isActive ? '#FFFFFF' : 'var(--navy)',
                border: isActive ? '1.5px solid var(--navy-lite)' : '1.5px solid #E2E8F0',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                boxShadow: isActive ? '0 6px 18px rgba(10,37,64,0.18)' : 'none',
                position: 'relative'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '10px',
                    background: isActive ? 'rgba(255,255,255,0.12)' : '#FFFFFF',
                    border: isActive ? '1px solid rgba(255,255,255,0.2)' : '1px solid #E2E8F0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '18px',
                    color: isActive ? '#FFFFFF' : eng.iconColor,
                    flexShrink: 0
                  }}
                >
                  <i className={eng.icon} />
                </div>
                <div>
                  <div style={{ fontSize: '14.5px', fontWeight: '800', lineHeight: 1.2, color: isActive ? '#FFFFFF' : 'var(--navy)' }}>
                    {eng.title}
                  </div>
                  <div style={{ fontSize: '11px', color: isActive ? 'rgba(255,255,255,0.7)' : 'var(--gray-mute)', marginTop: '3px' }}>
                    {eng.subtitle}
                  </div>
                </div>
              </div>

              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    fontSize: '11.5px',
                    fontWeight: '800',
                    background: isActive
                      ? (eng.badgeType === 'gold' ? 'rgba(245,166,35,0.25)' : eng.badgeType === 'blue' ? 'rgba(59,130,246,0.3)' : 'rgba(16,185,129,0.3)')
                      : (eng.badgeType === 'gold' ? '#FEF3C7' : eng.badgeType === 'blue' ? '#EFF6FF' : '#ECFDF5'),
                    color: isActive
                      ? (eng.badgeType === 'gold' ? '#FDE047' : eng.badgeType === 'blue' ? '#93C5FD' : '#6EE7B7')
                      : (eng.badgeType === 'gold' ? '#B45309' : eng.badgeType === 'blue' ? '#1D4ED8' : '#047857'),
                    border: isActive
                      ? (eng.badgeType === 'gold' ? '1px solid rgba(245,166,35,0.5)' : eng.badgeType === 'blue' ? '1px solid rgba(59,130,246,0.5)' : '1px solid rgba(16,185,129,0.5)')
                      : (eng.badgeType === 'gold' ? '1px solid #FDE68A' : eng.badgeType === 'blue' ? '1px solid #BFDBFE' : '1px solid #A7F3D0')
                  }}
                >
                  {eng.badgeText}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* RENDER THE SELECTED REFERRAL ENGINE */}
      <div className="refer-earn-content-surface">
        {activeEngine === 'portal' && (
          <CandidateReferralPortalSection
            candidate={candidate}
            referralsData={referralsData}
            onRefresh={onRefresh}
            triggerToast={triggerToast}
            hideHeader={true}
          />
        )}

        {activeEngine === 'employer' && (
          <CandidateEmployerReferralsSection
            candidate={candidate}
            referralsData={referralsData}
            jobs={jobs}
            onRefresh={onRefresh}
            triggerToast={triggerToast}
            hideHeader={true}
          />
        )}

        {activeEngine === 'academy' && (
          <CandidateAcademyReferralsSection
            candidate={candidate}
            referralsData={referralsData}
            onRefresh={onRefresh}
            triggerToast={triggerToast}
            hideHeader={true}
          />
        )}
      </div>
    </div>
  );
}
