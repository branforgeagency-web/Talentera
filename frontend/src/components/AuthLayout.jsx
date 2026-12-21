import React from "react";
import { Link } from "react-router-dom";
import AuthAside from "./AuthAside.jsx";

export default function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="tl-auth" style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, position: "relative" }}>
      <div style={{ position: "absolute", top: 24, left: 24, zIndex: 20 }}>
        <Link to="/" className="tl-back">
          ← Back to Home
        </Link>
      </div>

      <AuthAside />

      <div className="tl-auth-card" style={{ maxWidth: 440, width: "100%", color: "#fff" }}>
        <div style={{ textAlign: "center", marginBottom: 22 }}>
          <Link to="/" style={{ textDecoration: "none", display: "inline-block" }}>
            <img src="/logo-white.png" alt="Talentera — The Era of Talent Begins Here" style={{ height: 40, width: "auto" }} />
          </Link>
        </div>
        <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: 24, color: "#FFFFFF", textAlign: "center", marginBottom: 6 }}>{title}</h2>
        <p style={{ fontSize: 13.5, color: "rgba(255,255,255,0.72)", textAlign: "center", marginTop: 0, marginBottom: 24 }}>{subtitle}</p>
        {children}
      </div>
    </div>
  );
}
