import React from 'react';
import BrowseModal from './BrowseModal.jsx';

const uniq = (list) => Array.from(new Set(list.filter(Boolean)));

// Every company behind the given jobs, with its open roles and cities. Picking one filters the job list.
export function CompanyDirectory({ jobs, onPick }) {
  const companies = uniq(jobs.map((j) => j.company))
    .map((name) => {
      const own = jobs.filter((j) => j.company === name);
      return { name, openings: own.reduce((n, j) => n + (j.openings || 1), 0), roles: uniq(own.map((j) => j.title)), cities: uniq(own.map((j) => j.location)) };
    })
    .sort((a, b) => b.openings - a.openings);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {companies.map((c) => (
        <div key={c.name} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14, border: '1px solid #E2E8F0', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ width: 42, height: 42, borderRadius: 10, background: '#0F1B3D', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, fontWeight: 800, flexShrink: 0 }}>{c.name[0].toUpperCase()}</div>
          <div style={{ flex: '1 1 240px', minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#0F1B3D' }}>{c.name}</div>
            <div style={{ fontSize: 13, color: '#475569', marginTop: 3 }}>{c.roles.join(', ')}</div>
            {c.cities.length > 0 && <div style={{ fontSize: 12, color: '#64748B', marginTop: 3 }}>{c.cities.join(', ')}</div>}
          </div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#047857' }}>{c.openings} {c.openings === 1 ? 'opening' : 'openings'}</div>
          <button type="button" onClick={() => onPick(c.name)} style={{ background: '#F5B41A', color: '#0F1B3D', border: 'none', borderRadius: 8, padding: '9px 16px', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>
            View jobs
          </button>
        </div>
      ))}
    </div>
  );
}

export default function CompanyDirectoryModal({ jobs, onPick, onClose }) {
  return (
    <BrowseModal title="Companies hiring now" subtitle="Pick a company to see its openings." onClose={onClose}>
      <CompanyDirectory jobs={jobs} onPick={onPick} />
    </BrowseModal>
  );
}
