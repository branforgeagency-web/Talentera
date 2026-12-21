import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Ic, SiteNav } from "./lpKit.jsx";
import "../../styles/landingDash.css";

// Building blocks for the four audience landing pages. Each page is built around the dashboard
// that audience actually uses, so these pieces draw small versions of those dashboards.

function Cta({ c, theme }) {
  const primary = c.kind !== "line";
  const cls = primary ? (theme === "t-acad" || theme === "t-comp" ? "lp-btn-navy" : "lp-btn-gold") : "lp-btn-line";
  const inner = <>{c.label} {primary && <Ic n="arrow" size={18} />}</>;
  return c.href
    ? <a href={c.href} className={`lp-btn ${cls}`}>{inner}</a>
    : <Link to={c.to} className={`lp-btn ${cls}`}>{inner}</Link>;
}

// Hero for an audience page. `theme` picks the colour and layout: t-cand, t-comp, t-acad or t-coll.
export function DpHero({ theme, active, pill, pillIcon = "shield", title, sub, desc, ctas = [], stats = [], visual, below }) {
  const dark = theme === "t-cand" || theme === "t-coll";
  return (
    <section className={`dp-hero ${theme}${dark ? " lp-dark" : ""}`}>
      <div className="dp-fx" aria-hidden="true"><i /><i /><i /></div>
      <SiteNav active={active} dark={dark} />
      <div className="lp-wrap dp-hero-in">
        <div className="dp-copy">
          <div className="dp-pill"><Ic n={pillIcon} size={15} /> {pill}</div>
          <h1 className="dp-title">{title}</h1>
          {sub && <p className="dp-sub">{sub}</p>}
          {desc && <p className="dp-desc">{desc}</p>}
          {ctas.length > 0 && <div className="dp-cta">{ctas.map((c) => <Cta key={c.label} c={c} theme={theme} />)}</div>}
          {stats.length > 0 && (
            <div className="dp-stats">
              {stats.map((s) => <div key={s.label}><strong>{s.value}</strong><span>{s.label}</span></div>)}
            </div>
          )}
        </div>
        <div className="dp-vis" aria-hidden="true">{visual}</div>
      </div>
      {below}
    </section>
  );
}

// A small app window: title bar, sidebar of modules and a content area
export function DashWindow({ title = "talentera.in", brand, items = [], active = 0, children, light = false }) {
  return (
    <div className={`dpw${light ? " light" : ""}`}>
      <div className="dpw-bar"><i /><i /><i /><span>{title}</span></div>
      <div className="dpw-body">
        <aside className="dpw-side">
          {brand && <div className="dpw-brand">{brand}</div>}
          {items.map((it, i) => (
            <div key={it.label} className={`dpw-item${i === active ? " on" : ""}`}>
              <Ic n={it.icon} size={15} /><span>{it.label}</span>{it.badge && <b>{it.badge}</b>}
            </div>
          ))}
        </aside>
        <div className="dpw-main">{children}</div>
      </div>
    </div>
  );
}

export function Kpi({ label, value, sub, tone = "navy" }) {
  return (
    <div className={`dpk ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  );
}

export function Meter({ label, value, pct }) {
  return (
    <div className="dpm">
      <div><span>{label}</span><b>{value}</b></div>
      <div className="t"><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

// A generic "what this screen shows" card used inside tours: a title and rows of label and value
function Mock({ mock }) {
  return (
    <div className="dp-mock">
      <div className="dp-mock-h"><b>{mock.title}</b>{mock.chip && <span>{mock.chip}</span>}</div>
      {mock.pct != null && <div className="dpm"><div><span>{mock.pctLabel}</span><b>{mock.pct}%</b></div><div className="t"><i style={{ width: `${mock.pct}%` }} /></div></div>}
      <ul>
        {mock.rows.map(([l, v, tone]) => (
          <li key={l}><span>{l}</span><b className={tone || ""}>{v}</b></li>
        ))}
      </ul>
    </div>
  );
}

// Tour of dashboard modules. layout "side": module list on the left. layout "top": tabs across the top.
export function Tour({ items, layout = "side" }) {
  const [i, setI] = useState(0);
  const it = items[i];
  return (
    <div className={`dp-tour ${layout}`}>
      <div className="dp-tour-nav" role="tablist">
        {items.map((x, n) => (
          <button key={x.label} type="button" role="tab" aria-selected={n === i} className={n === i ? "on" : ""} onClick={() => setI(n)}>
            <span className="ic"><Ic n={x.icon} size={17} /></span><span>{x.label}</span>
          </button>
        ))}
      </div>
      <div className="dp-tour-panel" key={it.label}>
        <div className="dp-tour-copy">
          <span className="dp-tag">{it.tag}</span>
          <h3>{it.title}</h3>
          <p>{it.desc}</p>
          <ul>
            {it.points.map((p) => (
              <li key={p}><span className="lp-tick"><Ic n="check" size={12} sw={3} /></span>{p}</li>
            ))}
          </ul>
        </div>
        <Mock mock={it.mock} />
      </div>
    </div>
  );
}

// Steps of a flow. "v" is a vertical rail with a line, "h" is a row of numbered steps.
export function Rail({ steps, variant = "v" }) {
  return (
    <ol className={`dp-rail ${variant}`}>
      {steps.map((s, n) => (
        <li key={s.title} className="lp-rv" style={{ transitionDelay: `${(n % 4) * 70}ms` }}>
          <span className="dot">{String(n + 1).padStart(2, "0")}</span>
          <div className="card">
            <span className="ic"><Ic n={s.icon} size={20} /></span>
            <h4>{s.title}</h4>
            <p>{s.text}</p>
            {s.tag && <em>{s.tag}</em>}
          </div>
        </li>
      ))}
    </ol>
  );
}
