import React from "react";
import Icon from "../icons/Icon.jsx";
import "../../styles/companyMain.css";

/** The one frame every company login uses: menu on the left, dashboard name on top. Only the colours change (dashboardThemes.css). */
export default function DashShell({ name, sections, current, onOpen, title, sub, person, company, onLogout, foot, children }) {
  return (
    <div className="cm-shell">
      <aside className="cm-side">
        <div className="cm-brand" onClick={() => sections[0] && onOpen(sections[0][0])}>
          <img src="/logo-white.png" alt="Talentera" />
          <small>{name.toUpperCase()}</small>
        </div>
        <div className="cm-eyebrow">WORKSPACE</div>
        {sections.map(([k, label, icon, count]) => (
          <button key={k} type="button" className={`cm-item${current === k ? " on" : ""}`} aria-current={current === k ? "page" : undefined} onClick={() => onOpen(k)}>
            <span className="cm-ico"><Icon name={icon} size={17} /></span><span>{label}</span>{count > 0 && <span className="cm-badge">{count}</span>}
          </button>
        ))}
        {foot && <div className="cm-side-foot"><div className="cm-foot-card"><b>Hiring is a team sport</b>{foot}</div></div>}
      </aside>
      <div className="cm-main">
        <div className="cm-top">
          <div><span className="cm-eyebrow-top">{title.toUpperCase()}</span><h1>{name}</h1><small>{sub}</small></div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="cm-chip"><i>{String(person || "A").charAt(0).toUpperCase()}</i>{person} · {[company?.companyName || "Company", company?.branchName].filter(Boolean).join(", ")}</span>
            <button type="button" className="cm-out" onClick={onLogout}>Logout</button>
          </div>
        </div>
        <div className="cm-body">{children}</div>
      </div>
    </div>
  );
}
