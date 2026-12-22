import React, { useCallback, useEffect, useState } from "react";
import useLive from "../../utils/useLive.js";
import { InterviewLine } from "../HiringProgress.jsx";

const COLUMNS = [
  { id: "shortlisted", label: "Applied / Shortlisted", stages: ["applied", "shortlisted"], color: "#6D28D9", bg: "#FAF5FF" },
  { id: "exam", label: "Assessment", stages: ["exam"], color: "#0369A1", bg: "#F0F9FF" },
  { id: "technical", label: "Technical interview", stages: ["technical", "interview"], color: "#1D4ED8", bg: "#EFF6FF" },
  { id: "hr", label: "HR & extra rounds", stages: ["hr", "custom"], color: "#B45309", bg: "#FFFBEB" },
  { id: "approval", label: "Final approval / On hold", stages: ["approval", "hold"], color: "#C2410C", bg: "#FFF7ED" },
  { id: "offered", label: "Offer", stages: ["offered"], color: "#7C3AED", bg: "#F5F3FF" },
  { id: "joined", label: "Joined", stages: ["joined"], color: "#15803D", bg: "#F0FDF4" },
  { id: "rejected", label: "Not selected", stages: ["rejected"], color: "#DC2626", bg: "#FEF2F2" },
];

/** Every student of this college with every company, by the stage the company set. */
export default function CollegePipeline({ token, onOpenStudent }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/college/hiring-pipeline", { headers: { Authorization: `Bearer ${token}` } });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "Could not load the hiring pipeline.");
      setList(d.applications || []); setError("");
    } catch (err) { setError(err.message); }
  }, [token]);
  useEffect(() => { load(); }, [load]);
  useLive(load);

  if (!list) return <div role={error ? "alert" : undefined} style={{ fontSize: 13, color: error ? "#B91C1C" : "#64748B", padding: 20 }}>{error || "Loading hiring pipeline…"}</div>;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 16 }}>
      {COLUMNS.map((col) => {
        const items = list.filter((v) => col.stages.includes(v.stage));
        return (
          <div key={col.id} style={{ background: col.bg, borderRadius: 12, border: `1.5px solid ${col.color}40`, padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: col.color }}>{col.label}</span>
              <span style={{ fontSize: 12, fontWeight: 900, background: "#FFF", padding: "1px 6px", borderRadius: 4 }}>{items.length}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 460, overflowY: "auto" }}>
              {items.length === 0 && <div style={{ fontSize: 11.5, color: "#64748B", textAlign: "center", padding: "16px 0" }}>No students at this stage</div>}
              {items.map((v) => (
                <button key={v.applicationId} type="button" onClick={() => onOpenStudent(v.candidateId)} style={{ textAlign: "left", fontFamily: "inherit", cursor: "pointer", background: "#FFF", borderRadius: 8, padding: 12, border: "1px solid #E2E8F0" }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: "#0A1F3D" }}>{v.student}</div>
                  <div style={{ fontSize: 11.5, color: "#64748B", margin: "2px 0 6px" }}>{v.role ? `${v.role} · ` : ""}{v.company}</div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: col.color }}>{v.stageLabel}</div>
                  <InterviewLine interview={v.interview} />
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
