import React, { useState } from "react";
import companyApi from "../../api/companyClient";

import Icon from "../Icon.jsx";
function getAssetUrl(url) {
  if (!url) return "";
  if (url.startsWith("http") || url.startsWith("blob:") || url.startsWith("data:")) return url;
  const base = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/api\/?$/, "");
  return `${base}${url.startsWith("/") ? url : "/" + url}`;
}

// Candidate's educational documents as seen by a recruiter. Locked until the candidate is
// shortlisted by the company or reaches the HR round (the backend decides; this only displays).
export default function EducationDocsBox({ info, loading = false }) {
  const [opening, setOpening] = useState("");
  // Files are protected: fetch with the recruiter's login, then show in a new tab.
  const openDoc = async (d) => {
    setOpening(d.id);
    try {
      const r = await companyApi.get(d.fileApi, { responseType: "blob" });
      window.open(URL.createObjectURL(r.data), "_blank", "noopener");
    } catch (e) {
      let m = "Could not open the document.";
      try { m = JSON.parse(await e.response.data.text()).message || m; } catch { /* keep default */ }
      window.alert(m);
    }
    setOpening("");
  };
  const box = { background: "var(--t-tint, #F8FAFC)", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 10, padding: 12, marginBottom: 14 };
  const head = { fontSize: 12, fontWeight: 800, color: "var(--t-ink, #0F1B3D)", letterSpacing: "0.06em", marginBottom: 8 };
  if (loading) return <div style={box}><div style={head}>EDUCATIONAL DOCUMENTS</div><div style={{ fontSize: 12.5, color: "#64748B" }}>Loading…</div></div>;
  if (!info) return null;
  if (info.locked) {
    return (
      <div style={box}>
        <div style={head}>EDUCATIONAL DOCUMENTS</div>
        <div style={{ fontSize: 12.5, color: "#92400E", background: "#FEF3C7", borderRadius: 8, padding: "8px 10px" }}>
          <Icon name="lock" gap />Locked{info.count ? ` · ${info.count} document${info.count === 1 ? "" : "s"} on file` : ""}. Visible once you shortlist this candidate or when they reach the HR round.
        </div>
      </div>
    );
  }
  return (
    <div style={box}>
      <div style={head}>EDUCATIONAL DOCUMENTS</div>
      {info.docs.length === 0 ? (
        <div style={{ fontSize: 12.5, color: "#64748B" }}>The candidate has not uploaded any educational documents yet.</div>
      ) : info.docs.map((d) => (
        <div key={d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "6px 0", borderTop: "1px solid var(--t-line, #E2E8F0)" }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--t-ink, #0F1B3D)" }}>{d.docType}</div>
            <div style={{ fontSize: 11.5, color: "#64748B" }}>{d.title !== d.docType ? `${d.title} · ` : ""}{d.docName}</div>
          </div>
          <button type="button" disabled={opening === d.id || !d.fileApi} onClick={() => openDoc(d)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--t-acct, #2563EB)", fontWeight: 700, fontSize: 12.5, whiteSpace: "nowrap" }}>{opening === d.id ? "Opening…" : "View →"}</button>
        </div>
      ))}
    </div>
  );
}
