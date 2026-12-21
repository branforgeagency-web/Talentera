import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import LiquidNavCapsule from "../LiquidNavCapsule";
import "../../styles/landing.css";

// Shared pieces for the Talentera landing pages (home, candidates, companies, academy, college).
// Icons are inline SVG only (the site uses no emojis).
export const PATHS = {
  arrow: "M5 12h14M13 6l6 6-6 6",
  arrowLeft: "M19 12H5M11 6l-6 6 6 6",
  check: "M5 13l4 4L19 7",
  shield: "M12 3l8 3v6c0 4.5-3.2 8.3-8 9-4.8-.7-8-4.5-8-9V6l8-3zM9 12l2 2 4-4",
  user: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.6-7 8-7s8 3 8 7",
  users: "M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2 20c0-3.3 3-6 7-6s7 2.7 7 6M17 5a3 3 0 010 6M19 14c2 .7 3 2.3 3 4",
  briefcase: "M3 8h18v11H3zM9 8V5h6v3M3 13h18",
  academy: "M2 9l10-5 10 5-10 5zM6 11.5V17c0 1.5 2.7 3 6 3s6-1.5 6-3v-5.5M22 9v6",
  chart: "M4 20V10M10 20V4M16 20v-7M21 20H3",
  doc: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  mic: "M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4",
  headset: "M4 14v-2a8 8 0 0116 0v2M4 14h3v5H5a1 1 0 01-1-1zM20 14h-3v5h2a1 1 0 001-1zM17 19c0 1.5-2 2-5 2",
  clock: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2",
  pin: "M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z",
  plus: "M12 5v14M5 12h14",
  zap: "M13 2L4 14h7l-1 8 9-12h-7l1-8z",
  award: "M12 14a6 6 0 100-12 6 6 0 000 12zM8.5 13L7 22l5-3 5 3-1.5-9",
  search: "M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3",
  code: "M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z",
  card: "M3 6h18v12H3zM3 10h18M7 15h4",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z",
  eyeOff: "M3 3l18 18M10.6 6.2A9.6 9.6 0 0112 6c6 0 10 6 10 6a17 17 0 01-3.2 3.8M6.2 7.6C3.6 9.4 2 12 2 12s4 7 10 7c1.4 0 2.7-.3 3.9-.8M9.9 9.9a3 3 0 004.2 4.2",
  building: "M4 21V4h10v17M14 9h6v12M8 8h2M8 12h2M8 16h2M3 21h18",
  lock: "M6 11h12v10H6zM8 11V8a4 4 0 018 0v3",
  upload: "M12 16V4M7 9l5-5 5 5M4 20h16",
  rupee: "M7 5h10M7 9h10M7 5c5 0 7 2 7 4s-2 4-7 4l7 7",
  video: "M3 6h12v12H3zM15 10l6-3v10l-6-3",
  refresh: "M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5",
  moon: "M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z",
  chat: "M4 5h16v11H9l-5 4zM8 9h8M8 12h5",
  coin: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v10M9.5 9.5C9.5 8.5 10.7 8 12 8s2.5.5 2.5 1.5S13 11 12 11s-2.5.5-2.5 1.5S10.7 14 12 14s2.5-.5 2.5-1.5",
  id: "M3 5h18v14H3zM8 11a2 2 0 100-4 2 2 0 000 4zM5 16c0-1.5 1.5-2.5 3-2.5S11 14.5 11 16M14 9h4M14 13h4",
  trend: "M3 17l6-6 4 4 8-8M15 7h6v6",
  layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17l9 5 9-5",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  target: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 16a4 4 0 100-8 4 4 0 000 8z",
  home: "M3 11l9-8 9 8M5 10v10h14V10",
  warning: "M12 3l10 18H2zM12 10v5M12 17.5h.01",
  login: "M15 4h5v16h-5M10 7l5 5-5 5M15 12H4",
  sheet: "M4 4h16v16H4zM4 10h16M4 15h16M10 4v16",
  inbox: "M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5",
  send: "M21 3L3 11l7 3 3 7zM10 14l11-11",
  quote: "M7 7h4v5H7c0 2 1 3 3 3M15 7h4v5h-4c0 2 1 3 3 3",
  mail: "M3 5h18v14H3zM3 7l9 7 9-7",
  spinner: "M12 3a9 9 0 109 9",
};

export function Ic({ n, size = 20, sw = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[n]} />
    </svg>
  );
}

// Fade sections in as they scroll into view (elements with the lp-rv class inside rootRef)
export function useReveal(rootRef) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const items = root.querySelectorAll(".lp-rv");
    if (typeof IntersectionObserver === "undefined") {
      items.forEach((el) => el.classList.add("in"));
      return undefined;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add("in");
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.1 });
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [rootRef]);
}

export const NAV_ITEMS = [
  { label: "For Candidates", icon: "fa-solid fa-user", link: "/candidates" },
  { label: "For Companies", icon: "fa-solid fa-briefcase", link: "/companies" },
  { label: "For Academies", icon: "fa-solid fa-landmark", link: "/academy" },
  { label: "College Dashboard", icon: "fa-solid fa-building-columns", link: "/colleges" },
  { label: "How it Works", icon: "fa-solid fa-circle-play", link: "/#how-it-works" },
];

// Top of every landing page: the floating nav capsule with the right tab lit up
export function SiteNav({ active, dark = false }) {
  return <LiquidNavCapsule activeTab={active} items={NAV_ITEMS} tone={dark ? "dark" : "light"} />;
}

// Hero used by the audience pages. `visual` is any node drawn on the right.
export function PageHero({ active, pill, pillIcon = "shield", title, sub, desc, ctas = [], proof = [], visual }) {
  return (
    <section className="lp-hero">
      <div className="lp-hero-bars" aria-hidden="true"><i className="b1" /><i className="b2" /></div>
      <SiteNav active={active} />
      <div className="lp-wrap">
        <div className="lp-hero-grid">
          <div>
            <div className="lp-pill"><b><Ic n={pillIcon} size={14} /></b> {pill}</div>
            <h1 className="lp-title lp-title-sm">{title}</h1>
            {sub && <p className="lp-hero-sub">{sub}</p>}
            {desc && <p className="lp-hero-desc">{desc}</p>}
            {ctas.length > 0 && (
              <div className="lp-cta">
                {ctas.map((c) => (
                  c.href ? (
                    <a key={c.label} href={c.href} className={`lp-btn ${c.kind === "line" ? "lp-btn-line" : "lp-btn-gold"}`}>{c.label} <Ic n="arrow" size={18} /></a>
                  ) : (
                    <Link key={c.label} to={c.to} className={`lp-btn ${c.kind === "line" ? "lp-btn-line" : "lp-btn-gold"}`}>{c.label} <Ic n="arrow" size={18} /></Link>
                  )
                ))}
              </div>
            )}
            {proof.length > 0 && (
              <div className="lp-proof">
                {proof.map((p) => <div key={p.label}><strong>{p.value}</strong><span>{p.label}</span></div>)}
              </div>
            )}
          </div>
          <div className="lp-vis" aria-hidden="true">{visual}</div>
        </div>
      </div>
    </section>
  );
}

export function Head({ eyebrow, title, lead, center = true, dark = false }) {
  return (
    <div className={`lp-head lp-rv${center ? " center" : ""}`}>
      <div className="lp-eyebrow">{eyebrow}</div>
      <h2 className="lp-h2">{title}</h2>
      {lead && <p className="lp-lead">{lead}</p>}
    </div>
  );
}

// Accordion in the same style as the homepage FAQ
export function Faq({ items, open, setOpen, title = "Questions, answered", lead, eyebrow = "FAQ", id }) {
  return (
    <section className="lp-section lp-faq" id={id}>
      <div className="lp-wrap lp-faq-grid">
        <div className="lp-faq-side lp-rv">
          <div className="lp-eyebrow">{eyebrow}</div>
          <h2 className="lp-h2">{title}</h2>
          {lead && <p className="lp-lead">{lead}</p>}
        </div>
        <div className="lp-acc">
          {items.map((f, i) => (
            <div key={f.q} className={`lp-qa${open === i ? " open" : ""}`}>
              <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
                <span>{f.q}</span>
                <span className="pm"><Ic n="plus" size={18} sw={2.6} /></span>
              </button>
              <div className="ans">
                <div>
                  <p>{f.a}</p>
                  {f.example && <p className="lp-ex"><b>Example</b>{f.example}</p>}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FinalCta({ eyebrow, title, lead, ctas }) {
  return (
    <section className="lp-final lp-dark">
      <div className="lp-wrap">
        <div className="lp-eyebrow" style={{ justifyContent: "center" }}>{eyebrow}</div>
        <h2 className="lp-h2">{title}</h2>
        {lead && <p className="lp-lead">{lead}</p>}
        <div className="lp-cta">
          {ctas.map((c) => (
            <Link key={c.label} to={c.to} className={`lp-btn ${c.kind === "line" ? "lp-btn-line" : "lp-btn-gold"}`}>
              {c.label} {c.kind !== "line" && <Ic n="arrow" size={18} />}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
