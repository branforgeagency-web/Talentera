import React, { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import "../styles/liquidNavCapsule.css";

// Inline SVG icons (the site uses no emojis / icon fonts here).
const ICON = {
  candidates: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  companies: "M3 7h18v13H3zM9 7V4h6v3M3 13h18",
  academies: "M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 21h18",
  colleges: "M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5",
  how: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM10 8.5l5 3.5-5 3.5z",
  login: "M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3",
  arrow: "M5 12h14M13 6l6 6-6 6",
};
const SUB = {
  candidates: "Build your profile and get discovered",
  companies: "Hire verified, benchmarked talent",
  academies: "Place students with RCM employers",
  colleges: "Track placement readiness",
  how: "See the hiring flow, step by step",
};
const kindOf = (item) => {
  const t = `${item.label} ${item.link || ""}`.toLowerCase();
  if (t.includes("candidate")) return "candidates";
  if (t.includes("compan")) return "companies";
  if (t.includes("academ")) return "academies";
  if (t.includes("college")) return "colleges";
  return "how";
};
function Svg({ d, size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export default function LiquidNavCapsule({
  activeTab = 0,
  onTabChange,
  tone = "dark", // "dark" = sits on a dark hero (white logo); "light" = sits on a light hero
  items = [
    { label: "For Candidates", link: "/candidates" },
    { label: "For Companies", link: "/companies" },
    { label: "For Academies", link: "/academy" },
    { label: "College Dashboard", link: "/colleges" },
    { label: "How it Works", link: "#how-it-works" },
  ],
}) {
  const navigate = useNavigate();
  const [selected, setSelected] = useState(activeTab);
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const rootRef = useRef(null);

  // The bar is fixed to the top. It has no background over the hero, and picks up a dark glass
  // background once the page scrolls so the logo and menu stay readable over any section.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const handleSelect = (index, item) => {
    setSelected(index);
    setOpen(false);
    if (item.link) {
      if (item.link.startsWith("#")) {
        const el = document.querySelector(item.link);
        if (el) el.scrollIntoView({ behavior: "smooth" });
      } else {
        navigate(item.link);
      }
    }
    if (onTabChange) onTabChange(index, item);
  };

  const dashboards = items.map((item, idx) => ({ item, idx, kind: kindOf(item) })).filter((x) => x.kind !== "how");
  const explore = items.map((item, idx) => ({ item, idx, kind: kindOf(item) })).filter((x) => x.kind === "how");

  const row = ({ item, idx, kind }, n) => (
    <button
      key={item.label}
      type="button"
      role="menuitem"
      style={{ "--i": n }}
      className={`ln-row k-${kind} ${selected === idx ? "is-active" : ""}`}
      onClick={() => handleSelect(idx, item)}
    >
      <span className="ln-ic"><Svg d={ICON[kind]} /></span>
      <span className="ln-txt">
        <b>{item.label}</b>
        <small>{SUB[kind]}</small>
      </span>
      <span className="ln-go"><Svg d={ICON.arrow} size={16} /></span>
    </button>
  );

  return (
    <div className={`liquid-nav-scene sticky-liquid-nav tone-${tone}`} ref={rootRef}>
      <div className={`liquid-bar ${scrolled ? "is-scrolled" : ""}`}>
      <div className="liquid-capsule-shell">
        <div className="liquid-nav-left" onClick={() => navigate("/")}>
          <img src={tone === "dark" || scrolled ? "/logo-white.png" : "/logo.png"} alt="Talentera Logo" className="liquid-nav-logo" />
        </div>

        <button
          type="button"
          className={`ln-menu-btn ${open ? "is-open" : ""}`}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="ln-menu-text">{open ? "Close" : "Menu"}</span>
          <span className="ln-orb" aria-hidden="true">
            <span className="ln-dots">
              {Array.from({ length: 9 }, (_, i) => <i key={i} className={`d${i + 1}`} />)}
            </span>
          </span>
        </button>

        {open && (
          <div className="ln-drop" role="menu">
            <div className="ln-head">
              <b>Choose your dashboard</b>
              <small>One platform for candidates, employers and institutes</small>
            </div>
            {dashboards.map((x, n) => row(x, n))}
            {explore.length > 0 && <div className="ln-cap">Explore</div>}
            {explore.map((x, n) => row(x, dashboards.length + n))}
            <div className="ln-foot">
              <Link to="/staff/login" className="ln-login" onClick={() => setOpen(false)}>
                <Svg d={ICON.login} size={16} /> Employee Login
              </Link>
              <Link to="/companies/directory" className="ln-cta" onClick={() => setOpen(false)}>
                Hire Verified Talent <Svg d={ICON.arrow} size={16} />
              </Link>
            </div>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
