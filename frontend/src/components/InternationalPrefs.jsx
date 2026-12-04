import { useEffect, useState } from 'react';
import api from '../api/client';
import { COUNTRIES } from '../data/countries.js';

// Settings card: opt in to international opportunity alerts (bell + email) and pick preferred countries.
export default function InternationalPrefs() {
  const [optIn, setOptIn] = useState(false);
  const [countries, setCountries] = useState([]);
  const [pick, setPick] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/candidate/international-preferences').then((r) => { setOptIn(!!r.data?.optIn); setCountries(r.data?.countries || []); }).catch(() => {});
  }, []);

  const save = async (body) => {
    setBusy(true); setMsg('');
    try {
      const r = await api.put('/candidate/international-preferences', body);
      setOptIn(!!r.data.optIn); setCountries(r.data.countries || []);
      setMsg(r.data.notified ? `Saved. ${r.data.notified} open international job${r.data.notified === 1 ? '' : 's'} sent to your notifications.` : 'Saved.');
    } catch (e) { setMsg('Could not save. Please try again.'); }
    setBusy(false);
  };

  return (
    <>
      <div className="setting-row">
        <div>
          <div className="setting-label">International Opportunities</div>
          <div className="setting-desc">Get a notification and an email when an overseas company opens a role that matches you.</div>
        </div>
        <div className={'toggle ' + (optIn ? 'on' : '')} style={busy ? { opacity: 0.6, pointerEvents: 'none' } : undefined} onClick={() => save({ optIn: !optIn })}></div>
      </div>
      {optIn && (
        <div style={{ padding: '10px 0 4px' }}>
          <div style={{ fontSize: 12, color: '#64748B', marginBottom: 6 }}>Preferred countries (leave empty to hear about every country)</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {countries.map((c) => (
              <span key={c} style={{ background: '#EEF2FF', borderRadius: 999, padding: '3px 10px', fontSize: 12 }}>
                {c} <button type="button" style={{ border: 0, background: 'none', cursor: 'pointer' }} onClick={() => save({ countries: countries.filter((x) => x !== c) })}>×</button>
              </span>
            ))}
          </div>
          <select value={pick} onChange={(e) => { const v = e.target.value; setPick(''); if (v && !countries.includes(v)) save({ countries: [...countries, v] }); }} style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid #CBD5E1' }}>
            <option value="">+ Add a country</option>
            {COUNTRIES.filter((c) => c !== 'India' && !countries.includes(c)).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      )}
      {msg && <div style={{ fontSize: 12, color: '#166534', padding: '4px 0' }}>{msg}</div>}
    </>
  );
}
