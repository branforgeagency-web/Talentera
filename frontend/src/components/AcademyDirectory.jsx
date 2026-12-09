import Icon from "./Icon.jsx";
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { CERT_LIBRARY } from '../data/certLibrary';

// Candidate-facing "Academy Directory": verified medical coding / billing academies, their branches,
// departments (training specialties), courses, certifications and institutional details.

const ALL_CERTS = (() => {
  const seen = new Map();
  Object.values(CERT_LIBRARY).forEach((b) => (b.certs || []).forEach((c) => { if (c.code && !seen.has(c.code)) seen.set(c.code, { code: c.code, name: c.name || '' }); }));
  return [...seen.values()];
})();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Certifications an academy prepares for: a known code (e.g. CPC) or full certification name appearing in its courses / syllabus / accreditations.
function certsFor(a) {
  const text = [...(a.courses || []).flatMap((c) => [c.title, c.category, ...(c.syllabus || [])]), ...(a.accreditations || [])].join(' | ');
  if (!text) return [];
  return ALL_CERTS.filter((c) => new RegExp(`(^|[^A-Za-z0-9-])${esc(c.code)}([^A-Za-z0-9-]|$)`).test(text) || (c.name.length > 12 && text.toLowerCase().includes(c.name.toLowerCase())));
}

const lbl = { fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#64748B' };
const chip = { background: '#FAFAF8', border: '1px solid #E2E8F0', borderRadius: 999, padding: '4px 12px', fontSize: 12.5, fontWeight: 700, color: '#0F1B3D' };
const Section = ({ title, children }) => (children ? (<div style={{ marginTop: 14 }}><div style={lbl}>{title}</div><div style={{ marginTop: 6 }}>{children}</div></div>) : null);

export default function AcademyDirectory() {
  const [academies, setAcademies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [spec, setSpec] = useState('All');
  const [city, setCity] = useState('All');
  const [open, setOpen] = useState({});

  useEffect(() => {
    let alive = true;
    api.get('/candidate/academy-directory')
      .then((r) => { if (alive) setAcademies((r.data?.academies || []).map((a) => ({ ...a, certs: certsFor(a) }))); })
      .catch(() => { if (alive) setError('Could not load the academy directory right now. Please try again.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const specialties = useMemo(() => ['All', ...new Set(academies.flatMap((a) => a.specialties))], [academies]);
  const cities = useMemo(() => ['All', ...[...new Set(academies.flatMap((a) => [a.city, ...a.branches.map((b) => b.city)]).filter(Boolean))].sort()], [academies]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return academies.filter((a) => {
      if (spec !== 'All' && !a.specialties.includes(spec)) return false;
      if (city !== 'All' && ![a.city, ...a.branches.map((b) => b.city)].includes(city)) return false;
      if (!q) return true;
      return [a.name, a.city, a.state, ...a.specialties, ...a.branches.flatMap((b) => [b.name, b.city]), ...a.courses.map((c) => c.title), ...a.certs.map((c) => c.code)].join(' ').toLowerCase().includes(q);
    });
  }, [academies, query, spec, city]);

  const sel = { padding: '10px 12px', borderRadius: 10, border: '1.5px solid #E2E8F0', fontSize: 14, background: '#fff' };

  return (
    <div className="page active" id="page-academydirectory">
      <div className="page-head">
        <div className="page-eyebrow">Learn · get certified · get hired</div>
        <h1 className="page-title">Academy Directory</h1>
        <p className="page-sub">Verified medical coding and medical billing academies — branches, courses, certifications and more. Find where to learn next.</p>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 18 }}>
        <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search academy, city, course or certification (e.g. CPC)…" style={{ ...sel, flex: 1, minWidth: 240, maxWidth: 440 }} />
        <select value={spec} onChange={(e) => setSpec(e.target.value)} style={sel} aria-label="Department">{specialties.map((s) => <option key={s} value={s}>{s === 'All' ? 'All departments' : s}</option>)}</select>
        <select value={city} onChange={(e) => setCity(e.target.value)} style={sel} aria-label="City">{cities.map((s) => <option key={s} value={s}>{s === 'All' ? 'All cities' : s}</option>)}</select>
      </div>

      {loading && <div style={{ padding: 30, color: '#64748B' }}>Loading academies…</div>}
      {!loading && error && <div style={{ padding: 30, color: '#B91C1C' }}>{error}</div>}
      {!loading && !error && filtered.length === 0 && <div style={{ padding: 30, textAlign: 'center', color: '#64748B' }}>No academies match your search yet.</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 16 }}>
        {filtered.map((a) => {
          const isOpen = !!open[a.id];
          return (
            <div key={a.id} className="card" style={{ padding: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 44, height: 44, borderRadius: 10, background: '#0F1B3D', color: '#F5B41A', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 18 }}>{(a.name || 'A')[0].toUpperCase()}</div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#0F1B3D' }}>{a.name}</div>
                  <div style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>{[a.city, a.state].filter(Boolean).join(', ')}{a.yearEstablished ? ` · Est. ${a.yearEstablished}` : ''}</div>
                </div>
              </div>
              <div style={{ marginTop: 10, fontSize: 12.5, color: '#166534', fontWeight: 700 }}><Icon n="check" /> Verified partner{a.partnerSince ? ` since ${a.partnerSince}` : ''}</div>

              <Section title="Departments">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{a.specialties.map((s) => <span key={s} style={chip}>{s}</span>)}</div>
              </Section>
              <Section title={`Branches (${a.branches.length})`}>
                {a.branches.length ? a.branches.slice(0, isOpen ? 50 : 3).map((b, i) => (
                  <div key={i} style={{ fontSize: 13, color: '#0F1B3D', lineHeight: 1.5, marginTop: 3 }}>
                    <strong>{b.name || b.city}</strong>{b.city && b.name ? `, ${b.city}` : ''}{b.state ? `, ${b.state}` : ''}
                    {isOpen && b.address ? <div style={{ color: '#64748B', fontSize: 12.5 }}>{b.address}</div> : null}
                  </div>
                )) : null}
                {!isOpen && a.branches.length > 3 ? <div style={{ fontSize: 12, color: '#64748B', marginTop: 3 }}>+ {a.branches.length - 3} more</div> : null}
              </Section>
              <Section title="Certifications you can prepare for">
                {a.certs.length ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{a.certs.map((c) => <span key={c.code} title={c.name} style={{ ...chip, background: '#EEF2FF', borderColor: '#C7D2FE', color: '#3730A3' }}>{c.code}</span>)}</div> : <span style={{ fontSize: 12.5, color: '#64748B' }}>Not listed yet — check the courses below.</span>}
              </Section>
              <Section title={`Courses (${a.courses.length})`}>
                {a.courses.length ? a.courses.slice(0, isOpen ? 50 : 3).map((c, i) => (
                  <div key={i} style={{ fontSize: 13, color: '#0F1B3D', marginTop: 4 }}>
                    <strong>{c.title}</strong>
                    <span style={{ color: '#64748B' }}>{[c.duration, c.totalHrs ? `${c.totalHrs} hrs` : '', c.trainingMode, c.fees ? `₹${Number(c.fees).toLocaleString('en-IN')}` : ''].filter(Boolean).map((x) => ` · ${x}`).join('')}</span>
                  </div>
                )) : <span style={{ fontSize: 12.5, color: '#64748B' }}>Courses not published yet.</span>}
                {!isOpen && a.courses.length > 3 ? <div style={{ fontSize: 12, color: '#64748B', marginTop: 3 }}>+ {a.courses.length - 3} more</div> : null}
              </Section>

              {isOpen && (
                <>
                  <Section title="Institution">
                    <div style={{ fontSize: 13, color: '#0F1B3D', lineHeight: 1.6 }}>
                      {a.registrationType ? <div>Registered as: {a.registrationType}</div> : null}
                      {a.certifiedTrainedCount ? <div>Students certified/trained: {a.certifiedTrainedCount}</div> : null}
                      {a.activeBatchesPerYear ? <div>Active batches per year: {a.activeBatchesPerYear}</div> : null}
                    </div>
                  </Section>
                  {a.accreditations.length > 0 && <Section title="Accreditations"><div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{a.accreditations.map((x) => <span key={x} style={chip}>{x}</span>)}</div></Section>}
                </>
              )}

              <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => setOpen((o) => ({ ...o, [a.id]: !isOpen }))} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontSize: 13, fontWeight: 800, color: '#1D4ED8' }}>{isOpen ? 'Show less' : 'View full profile'}</button>
                {a.website ? <a href={/^https?:\/\//i.test(a.website) ? a.website : `https://${a.website}`} target="_blank" rel="noreferrer" style={{ fontSize: 13, fontWeight: 700, color: '#1D4ED8' }}>Website <Icon n="arrowUpRight" /></a> : null}
                {a.certs.length > 0 && <Link to="/cert-library" style={{ fontSize: 13, fontWeight: 700, color: '#1D4ED8' }}>Explore these certifications →</Link>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
