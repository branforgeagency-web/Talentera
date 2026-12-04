import { useEffect, useState } from 'react';
import api from '../api/client';

// Settings row: opt in to internship alerts (bell + email).
export default function InternshipPrefs() {
  const [optIn, setOptIn] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/candidate/internship-preferences').then((r) => setOptIn(!!r.data?.optIn)).catch(() => {}); }, []);
  const toggle = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await api.put('/candidate/internship-preferences', { optIn: !optIn });
      setOptIn(!!r.data.optIn);
      setMsg(r.data.notified ? `Saved. ${r.data.notified} open internship${r.data.notified === 1 ? '' : 's'} sent to your notifications.` : 'Saved.');
    } catch { setMsg('Could not save. Please try again.'); }
    setBusy(false);
  };
  return (
    <>
      <div className="setting-row">
        <div>
          <div className="setting-label">Internship Opportunities</div>
          <div className="setting-desc">Get a notification and an email when a company opens an internship you can apply for.</div>
        </div>
        <div className={'toggle ' + (optIn ? 'on' : '')} style={busy ? { opacity: 0.6, pointerEvents: 'none' } : undefined} onClick={toggle}></div>
      </div>
      {msg && <div style={{ fontSize: 12, color: '#166534', padding: '4px 0' }}>{msg}</div>}
    </>
  );
}
