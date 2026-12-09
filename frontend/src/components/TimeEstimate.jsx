import React from "react";
import "./TimeEstimate.css";

// "About N minutes" badge used on the registration / onboarding screens of every dashboard.
// A small animated clock sits beside the text; `dark` is for navy backgrounds, the default is for light ones.
export default function TimeEstimate({ children, dark = false, style }) {
  return (
    <span className={"te-box" + (dark ? " te-dark" : "")} style={style}>
      <span className="te-clock" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="30" height="30" fill="none" strokeLinecap="round">
          <circle className="te-ring" cx="12" cy="12" r="9.5" strokeWidth="2" />
          <path className="te-hand te-hour" d="M12 12V7.5" strokeWidth="2" />
          <path className="te-hand te-min" d="M12 12L16 12" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="1.3" className="te-pin" />
        </svg>
      </span>
      <span className="te-text">{children}</span>
    </span>
  );
}
