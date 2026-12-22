import React from "react";
import "../styles/logoutButton.css";

/**
 * Log out button for the top navbar. The icon is a small lit doorway: on hover or focus the door swings open
 * and the arrow walks out. `tone`: "dark" on a dark navbar, "light" on a white one.
 */
export default function LogoutButton({ onClick, tone = "dark" }) {
  return (
    <button type="button" className={`tlo tlo-${tone}`} onClick={onClick} aria-label="Log out" title="Log out">
      <span className="tlo-badge" aria-hidden="true">
        <svg viewBox="0 0 32 32" width="22" height="22" fill="none">
          <path className="tlo-glow" d="M6 5h12v22H6z" />
          <path className="tlo-frame" d="M18 11V6.5A1.5 1.5 0 0 0 16.5 5h-9A1.5 1.5 0 0 0 6 6.5v19A1.5 1.5 0 0 0 7.5 27h9a1.5 1.5 0 0 0 1.5-1.5V21" />
          <g className="tlo-door">
            <path d="M6.5 5.5 14 8.2v18.3l-7.5.3z" />
            <circle cx="11.7" cy="17" r="1.1" />
          </g>
          <path className="tlo-arrow" d="M16 16h11M22.8 11.5 27.3 16l-4.5 4.5" />
        </svg>
      </span>
      <span className="tlo-text">Log out</span>
    </button>
  );
}
