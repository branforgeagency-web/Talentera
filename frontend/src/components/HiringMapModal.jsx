import React, { useState } from 'react';
import BrowseModal from './BrowseModal.jsx';
import { INDIA_STATES, INDIA_VIEWBOX, cityPoint } from '../data/indiaMap.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Map of the cities that are hiring. `cities`: [{ city, count, companies }]. Picking a city filters the job list.
export function HiringMap({ cities, selected, onPick }) {
  const [hovered, setHovered] = useState('');
  const located = cities.map((c) => ({ ...c, point: cityPoint(c.city) }));
  // Big pins first, so a small one next to it is drawn on top and stays clickable.
  const pins = located.filter((c) => c.point).sort((a, b) => b.count - a.count);
  const max = Math.max(1, ...cities.map((c) => c.count));
  const radius = (n) => 9 + 9 * Math.sqrt(n / max);
  const isOn = (city) => city === hovered || city === selected;
  const hot = pins.find((p) => p.city === hovered);

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
      <svg viewBox={INDIA_VIEWBOX} role="group" aria-label="Map of India with hiring cities" style={{ flex: '1 1 320px', minWidth: 0, maxWidth: 480, width: '100%', height: 'auto' }}>
        {INDIA_STATES.map((s) => <path key={s.name} d={s.d} fill="#E8EEF7" stroke="#FFFFFF" strokeWidth="1.2" />)}
        {pins.map((p) => (
          <g
            key={p.city}
            role="button"
            tabIndex={0}
            aria-label={`${p.city}: ${plural(p.count, 'opening', 'openings')}, ${plural(p.companies, 'company', 'companies')}`}
            onClick={() => onPick(p.city)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(p.city); } }}
            onMouseEnter={() => setHovered(p.city)}
            onMouseLeave={() => setHovered('')}
            onFocus={() => setHovered(p.city)}
            onBlur={() => setHovered('')}
            style={{ cursor: 'pointer', outline: 'none' }}
          >
            <circle cx={p.point.x} cy={p.point.y} r={radius(p.count)} fill={isOn(p.city) ? '#0F1B3D' : '#F5B41A'} stroke="#FFFFFF" strokeWidth="2" />
            <text x={p.point.x} y={p.point.y} dy="0.35em" textAnchor="middle" fontSize="11" fontWeight="800" fill={isOn(p.city) ? '#FFFFFF' : '#0F1B3D'}>{p.count}</text>
          </g>
        ))}
        {hot && (
          <text x={hot.point.x} y={hot.point.y - radius(hot.count) - 7} textAnchor="middle" fontSize="16" fontWeight="800" fill="#0F1B3D" stroke="#FFFFFF" strokeWidth="5" paintOrder="stroke" style={{ pointerEvents: 'none' }}>
            {hot.city}
          </text>
        )}
      </svg>

      <div style={{ flex: '1 1 240px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {[...located].sort((a, b) => b.count - a.count).map((c) => (
          <button
            key={c.city}
            type="button"
            onClick={() => onPick(c.city)}
            onMouseEnter={() => setHovered(c.city)}
            onMouseLeave={() => setHovered('')}
            style={{ textAlign: 'left', background: isOn(c.city) ? '#FFFDF5' : '#FFFFFF', border: `1px solid ${isOn(c.city) ? '#F5B41A' : '#E2E8F0'}`, borderRadius: 10, padding: '10px 14px', cursor: 'pointer', font: 'inherit' }}
          >
            <span style={{ display: 'block', fontSize: 14, fontWeight: 800, color: '#0F1B3D' }}>{c.city}</span>
            <span style={{ display: 'block', fontSize: 12, color: '#64748B', marginTop: 2 }}>
              {plural(c.count, 'opening', 'openings')} · {plural(c.companies, 'company', 'companies')}{c.point ? '' : ' · not shown on the map'}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function HiringMapModal({ cities, selected, onPick, onClose }) {
  return (
    <BrowseModal title="Live hiring map" subtitle="Pick a city to see its openings. Numbers are open positions." onClose={onClose}>
      <HiringMap cities={cities} selected={selected} onPick={onPick} />
    </BrowseModal>
  );
}
