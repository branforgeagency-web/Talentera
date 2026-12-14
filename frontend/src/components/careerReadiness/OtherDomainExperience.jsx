import React, { useEffect, useMemo, useState } from 'react';
import api from '../../api/client';
import { useToast } from '../Toast.jsx';
import SCHEMA from '../../data/experiencedSchema.json';

// Fresher Career Readiness: optional previous work experience in other domains.
// Reuses the experienced passport's "Secondary Domain" fields so both profiles describe other-domain work the same way.
// Every field is optional; nothing here affects job access.

const SECONDARY_FIELDS = (() => {
  const out = [];
  SCHEMA.forEach((stage) => (stage.sections || []).forEach((sec) => (sec.fields || []).forEach((f) => {
    if (f.group === 'Secondary Domain' && f.key !== 'hasSecondaryDomain' && !out.some((o) => o.key === f.key)) out.push(f);
  })));
  return out;
})();

const tidyLabel = (l = '') => l.replace(/\s*\((secondary|secondary domain)\)\s*/i, ' ').replace(/^Secondary Domain$/i, 'Domain').replace(/\s+/g, ' ').trim();

const FIELDS = [
  { key: 'companyName', label: 'Company / Organisation', type: 'text', placeholder: 'e.g., ABC Solutions' },
  { key: 'designation', label: 'Designation / Role', type: 'text', placeholder: 'e.g., Customer Support Executive' },
  ...SECONDARY_FIELDS.map((f) => ({ ...f, label: tidyLabel(f.label), placeholder: f.key === 'secondaryDomain' ? 'Pick or type any domain' : f.placeholder })),
  { key: 'rolesResponsibilities', label: 'Roles & Responsibilities', type: 'textarea', placeholder: 'What you did in this role (one per line)' },
];

const emptyEntry = () => ({});

function TagsInput({ value, onChange, options, placeholder, listId }) {
  const [text, setText] = useState('');
  const tags = Array.isArray(value) ? value : (value ? String(value).split(',').map((s) => s.trim()).filter(Boolean) : []);
  const add = (t) => {
    const v = String(t || '').trim();
    if (v && !tags.includes(v)) onChange([...tags, v]);
    setText('');
  };
  return (
    <div className="cr-od-tags">
      {tags.map((t) => (
        <span key={t} className="cr-od-tag">{t}<button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}>×</button></span>
      ))}
      <input
        list={listId}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          const v = e.target.value;
          if ((options || []).includes(v)) add(v); else setText(v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); }
          else if (e.key === 'Backspace' && !text && tags.length) onChange(tags.slice(0, -1));
        }}
        onBlur={() => text && add(text)}
      />
      <datalist id={listId}>{(options || []).map((o) => <option key={o} value={o} />)}</datalist>
    </div>
  );
}

function Field({ f, value, onChange, idx }) {
  const id = `od-${idx}-${f.key}`;
  let control;
  if (f.type === 'select') {
    control = (
      <select id={id} value={value || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">Select (optional)</option>
        {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  } else if (f.type === 'textarea') {
    control = <textarea id={id} rows={3} value={value || ''} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
  } else if (f.type === 'multisuggest') {
    control = <TagsInput value={value} onChange={onChange} options={f.options} placeholder={f.placeholder} listId={`${id}-list`} />;
  } else if (f.type === 'combo') {
    control = (
      <>
        <input id={id} list={`${id}-list`} value={value || ''} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />
        <datalist id={`${id}-list`}>{(f.options || []).map((o) => <option key={o} value={o} />)}</datalist>
      </>
    );
  } else {
    control = <input id={id} type={f.type === 'number' ? 'number' : 'text'} min={f.type === 'number' ? 0 : undefined} step={f.type === 'number' ? '0.5' : undefined} value={value ?? ''} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <label className={'cr-od-field' + (f.type === 'textarea' || f.type === 'multisuggest' ? ' wide' : '')} htmlFor={id}>
      <span>{f.label} <em>optional</em></span>
      {control}
    </label>
  );
}

export default function OtherDomainExperience({ candidate, onSaved }) {
  const toast = useToast();
  const saved = useMemo(() => candidate?.otherDomainExperience?.entries || [], [candidate?.otherDomainExperience]);
  const [entries, setEntries] = useState(saved.length ? saved : [emptyEntry()]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => { if (!dirty) setEntries(saved.length ? saved : [emptyEntry()]); }, [saved, dirty]);

  const setField = (i, key, v) => {
    setDirty(true);
    setEntries((list) => list.map((e, n) => (n === i ? { ...e, [key]: v } : e)));
  };
  const addEntry = () => { setDirty(true); setEntries((l) => [...l, emptyEntry()]); };
  const removeEntry = (i) => { setDirty(true); setEntries((l) => (l.length > 1 ? l.filter((_, n) => n !== i) : [emptyEntry()])); };

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.put('/candidate/other-domain-experience', { entries });
      setDirty(false);
      if (toast) toast('Previous work experience saved.', '✓');
      if (onSaved) onSaved(res.data, { advance: false });
    } catch (err) {
      if (toast) toast(err.response?.data?.message || 'Could not save. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="cr-card cr-od">
      <h3>Previous work experience in other domains</h3>
      <p>Worked before in a different field (BPO, sales, teaching, IT, another healthcare process)? Add it here so companies see your full background. Every field is optional and this does not affect job access.</p>

      {entries.map((e, i) => (
        <div key={i} className="cr-od-entry">
          <div className="cr-od-entry-head">
            <b>Experience {i + 1}</b>
            {(entries.length > 1 || Object.keys(e).length > 0) && (
              <button type="button" className="cr-link" onClick={() => removeEntry(i)}>{entries.length > 1 ? 'Remove' : 'Clear'}</button>
            )}
          </div>
          <div className="cr-od-grid">
            {FIELDS.map((f) => <Field key={f.key} f={f} idx={i} value={e[f.key]} onChange={(v) => setField(i, f.key, v)} />)}
          </div>
        </div>
      ))}

      <div className="cr-od-actions">
        {entries.length < 10 && <button type="button" className="cr-link" onClick={addEntry}><i className="fa-solid fa-plus" /> Add another experience</button>}
        <button type="button" className="cr-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  );
}
