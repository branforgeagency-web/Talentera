import Icon from "./Icon.jsx";
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../api/client';

// Candidate-facing "CEUs & Webinars": AAPC local chapter webinars/meetings added by the Talentera team.
// Members browse upcoming events, register here, join the webinar from here and see the CEUs recorded for them.
const fmtDate = (v) => new Date(v).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const lbl = { fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#64748B' };
const pill = (bg, color) => ({ background: bg, color, borderRadius: 999, padding: '3px 10px', fontSize: 12, fontWeight: 800 });
const primary = { border: 'none', background: '#0F1B3D', color: '#fff', borderRadius: 8, padding: '9px 16px', fontWeight: 800, fontSize: 13, cursor: 'pointer' };

export default function ChapterWebinars() {
  const [data, setData] = useState({ events: [], ceuTotal: 0, ceuHistory: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busyId, setBusyId] = useState('');
  const [view, setView] = useState('upcoming'); // upcoming | mine | past
  const [query, setQuery] = useState('');

  const load = useCallback(() => api.get('/candidate/chapter-events')
    .then((r) => { setData(r.data); setError(''); })
    .catch(() => setError('Could not load webinars right now. Please try again.'))
    .finally(() => setLoading(false)), []);
  useEffect(() => { load(); }, [load]);

  const act = async (id, fn, okMsg) => {
    setBusyId(id); setMsg('');
    try { const r = await fn(); setMsg(okMsg || r?.data?.message || 'Done.'); await load(); return r; }
    catch (e) { setMsg(e.response?.data?.message || 'Something went wrong. Please try again.'); }
    finally { setBusyId(''); }
  };
  const join = async (id) => {
    setBusyId(id); setMsg('');
    try { const r = await api.post(`/candidate/chapter-events/${id}/join`); window.open(r.data.joinLink, '_blank', 'noopener'); load(); }
    catch (e) { setMsg(e.response?.data?.message || 'Could not open the webinar.'); }
    finally { setBusyId(''); }
  };

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.events.filter((e) => {
      if (view === 'upcoming' && (e.over || e.cancelled)) return false;
      if (view === 'mine' && !e.registered) return false;
      if (view === 'past' && !e.over) return false;
      return !q || [e.title, e.chapterName, e.chapterCity, e.topic, e.speaker].join(' ').toLowerCase().includes(q);
    });
  }, [data.events, view, query]);

  const tab = (k, label) => (
    <button key={k} type="button" onClick={() => setView(k)} style={{ border: '1px solid ' + (view === k ? '#0F1B3D' : '#E2E8F0'), background: view === k ? '#0F1B3D' : '#fff', color: view === k ? '#fff' : '#334155', borderRadius: 999, padding: '7px 16px', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>{label}</button>
  );

  return (
    <div className="page active" id="page-ceuwebinars">
      <div className="page-head">
        <div className="page-eyebrow">Continuing education</div>
        <h1 className="page-title">CEUs &amp; Webinars</h1>
        <p className="page-sub">Webinars and meetings from AAPC local chapters. See topics, schedules and CEUs, register here and join straight from Talentera.</p>
      </div>

      <div className="card" style={{ padding: 16, display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <div><div style={lbl}>My CEUs recorded</div><div style={{ fontSize: 28, fontWeight: 800, color: '#0F1B3D' }}>{data.ceuTotal || 0}</div></div>
        <div style={{ flex: 1, minWidth: 240, fontSize: 12.5, color: '#64748B', lineHeight: 1.5 }}>
          Talentera records your attendance once it is confirmed. For official AAPC CEU credit, follow the certificate note shown on each event.
          {data.ceuHistory.length > 0 && (
            <div style={{ marginTop: 6, color: '#334155' }}>{data.ceuHistory.slice(0, 3).map((h, i) => <div key={i}><Icon n="check" /> {h.title} · {h.ceus} CEU · {new Date(h.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</div>)}</div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        {tab('upcoming', 'Upcoming')}{tab('mine', 'My registrations')}{tab('past', 'Past')}
        <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search chapter, topic or speaker…" style={{ flex: 1, minWidth: 220, maxWidth: 360, padding: '9px 12px', borderRadius: 10, border: '1.5px solid #E2E8F0', fontSize: 13.5 }} />
      </div>
      {msg && <div role="status" style={{ marginBottom: 12, padding: '9px 12px', borderRadius: 8, background: '#EEF2FF', color: '#3730A3', fontSize: 13, fontWeight: 700 }}>{msg}</div>}

      {loading && <div style={{ padding: 30, color: '#64748B' }}>Loading webinars…</div>}
      {!loading && error && <div style={{ padding: 30, color: '#B91C1C' }}>{error}</div>}
      {!loading && !error && list.length === 0 && <div style={{ padding: 30, textAlign: 'center', color: '#64748B' }}>{view === 'mine' ? 'You have not registered for any event yet.' : 'No events here yet. New chapter webinars are added regularly.'}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 16 }}>
        {list.map((e) => (
          <div key={e.id} className="card" style={{ padding: 20, opacity: e.cancelled ? 0.7 : 1 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              <span style={pill('#EEF2FF', '#3730A3')}>{e.mode === 'virtual' ? 'Webinar' : 'In person'}</span>
              {e.ceus > 0 && <span style={pill('#FEF3C7', '#92400E')}>{e.ceus} CEU{e.ceus === 1 ? '' : 's'}</span>}
              <span style={pill(e.fee > 0 ? '#F1F5F9' : '#DCFCE7', e.fee > 0 ? '#334155' : '#15803D')}>{e.fee > 0 ? `₹${Number(e.fee).toLocaleString('en-IN')}` : 'Free'}</span>
              {e.cancelled && <span style={pill('#FEE2E2', '#B91C1C')}>Cancelled</span>}
              {e.registered && !e.cancelled && <span style={pill('#DCFCE7', '#15803D')}><Icon n="check" /> Registered</span>}
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#0F1B3D' }}>{e.title}</div>
            <div style={{ fontSize: 12.5, color: '#64748B', fontWeight: 600, marginTop: 2 }}>{e.chapterName}{e.chapterCity ? ` · ${e.chapterCity}` : ''}</div>
            <div style={{ marginTop: 10, fontSize: 13.5, color: '#0F1B3D', fontWeight: 700 }}>{fmtDate(e.startsAt)}{e.endsAt ? ` – ${new Date(e.endsAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : ''}</div>
            {e.topic && <div style={{ marginTop: 8 }}><div style={lbl}>Topic</div><div style={{ fontSize: 13.5, color: '#0F1B3D' }}>{e.topic}</div></div>}
            {e.speaker && <div style={{ marginTop: 8 }}><div style={lbl}>Speaker</div><div style={{ fontSize: 13.5, color: '#0F1B3D' }}>{e.speaker}</div></div>}
            {e.mode === 'in-person' && e.venue && <div style={{ marginTop: 8 }}><div style={lbl}>Venue</div><div style={{ fontSize: 13.5, color: '#0F1B3D' }}>{e.venue}</div></div>}
            {e.description && <div style={{ marginTop: 8, fontSize: 13, color: '#475569', lineHeight: 1.55 }}>{e.description}</div>}
            {e.ceuNote && <div style={{ marginTop: 8, fontSize: 12.5, color: '#64748B' }}>CEU certificate: {e.ceuNote}</div>}
            <div style={{ marginTop: 8, fontSize: 12.5, color: '#64748B' }}>
              {e.registrationDeadline ? `Register by ${new Date(e.registrationDeadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}
              {e.spotsLeft != null ? `${e.registrationDeadline ? ' · ' : ''}${e.spotsLeft} seat${e.spotsLeft === 1 ? '' : 's'} left` : ''}
            </div>

            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
              {e.attended ? <span style={{ fontWeight: 800, color: '#15803D', fontSize: 13 }}><Icon n="check" /> Attended · {e.ceusAwarded} CEU recorded</span>
                : e.registered && !e.cancelled && !e.over ? (
                  <>
                    {e.mode === 'virtual' && <button type="button" disabled={busyId === e.id || !e.joinOpen} onClick={() => join(e.id)} style={{ ...primary, opacity: e.joinOpen ? 1 : 0.55 }} title={e.joinOpen ? '' : 'The room opens 30 minutes before the start'}>{e.joinOpen ? 'Join webinar →' : 'Join opens 30 min before'}</button>}
                    <button type="button" disabled={busyId === e.id} onClick={() => act(e.id, () => api.delete(`/candidate/chapter-events/${e.id}/register`), 'Registration cancelled.')} style={{ border: 'none', background: 'none', color: '#B91C1C', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Cancel registration</button>
                  </>
                ) : e.canRegister ? <button type="button" disabled={busyId === e.id} onClick={() => act(e.id, () => api.post(`/candidate/chapter-events/${e.id}/register`))} style={primary}>{busyId === e.id ? 'Registering…' : 'Register'}</button>
                  : e.closedReason ? <span style={{ fontSize: 13, fontWeight: 700, color: '#64748B' }}>{e.closedReason}</span> : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
