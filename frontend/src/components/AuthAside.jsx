import React from "react";

const SVG = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };

const POINTS = [
  {
    t: "Verified credentials",
    s: "AAPC and AHIMA certificates checked at the source.",
    icon: (
      <svg {...SVG}>
        <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    ),
  },
  {
    t: "Skills that are proven",
    s: "Hospital chart audits and AI proctored assessments.",
    icon: (
      <svg {...SVG}>
        <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />
      </svg>
    ),
  },
  {
    t: "Discovered by employers",
    s: "342+ verified healthcare RCM companies are hiring.",
    icon: (
      <svg {...SVG}>
        <circle cx="11" cy="11" r="6.5" />
        <path d="M20 20l-4.2-4.2" />
      </svg>
    ),
  },
];

export default function AuthAside() {
  return (
    <aside className="tl-aside" aria-hidden="false">
      <span className="tl-aside-kicker">
        <i /> For medical coders and healthcare professionals
      </span>
      <h2 className="tl-aside-title">
        Where talent
        <br />
        becomes <em>trusted.</em>
      </h2>
      <p className="tl-aside-lead">One platform for candidates, employers and institutes across healthcare revenue cycle management.</p>
      <ul className="tl-aside-list">
        {POINTS.map((p) => (
          <li key={p.t}>
            <span className="tl-aside-ic">{p.icon}</span>
            <span>
              <b>{p.t}</b>
              <small>{p.s}</small>
            </span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
