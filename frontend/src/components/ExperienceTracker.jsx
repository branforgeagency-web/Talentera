import Icon from "./Icon.jsx";
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";

function fmt(days) {
  if (days < 1) return "Less than a day";
  const y = Math.floor(days / 365);
  const m = Math.floor((days % 365) / 30);
  const d = Math.floor((days % 365) % 30);
  const parts = [];
  if (y) parts.push(`${y} yr${y > 1 ? "s" : ""}`);
  if (m) parts.push(`${m} mo`);
  if (!y && !m) parts.push(`${d} day${d === 1 ? "" : "s"}`);
  return parts.join(" ");
}

/**
 * "My Experience" panel for the Employment History page. All numbers come from the backend
 * (GET /candidate/employment/experience) so the dashboard, the notification bell and the daily
 * milestone job always agree. `reloadKey` refetches after the employment list changes;
 * `onChanged` lets the page refresh its profile after a job is closed.
 */
export default function ExperienceTracker({ reloadKey, onChanged, onToast, onOpenJobs }) {
  const [exp, setExp] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(null);
  const [endDate, setEndDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmUnlock, setConfirmUnlock] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const { setCandidate, candidate } = useAuth();
  const navigate = useNavigate();

  const load = useCallback(async () => {
    try {
      const res = await api.get("/candidate/employment/experience");
      setExp(res.data?.experience || null);
      setError("");
    } catch (e) {
      setError(e?.response?.data?.message || "Could not load your experience right now.");
    }
  }, []);

  useEffect(() => { load(); }, [load, reloadKey]);

  const saveEnd = async () => {
    if (!leaving) return;
    if (!endDate) { onToast?.("Please enter your last working date."); return; }
    setSaving(true);
    try {
      await api.put(`/candidate/employment/${leaving}/end`, { endDate });
      onToast?.("Last working date saved.");
      setLeaving(null);
      setEndDate("");
      await load();
      onChanged?.();
    } catch (e) {
      onToast?.(e?.response?.data?.message || "Could not save the last working date.");
    } finally {
      setSaving(false);
    }
  };

  const openJobs = () => {
    if (onOpenJobs) onOpenJobs();
    else navigate("/dashboard", { state: { openTab: "jobs" } });
  };

  const unlockOpportunities = async () => {
    setUnlocking(true);
    try {
      const res = await api.post("/candidate/employment/unlock-opportunities");
      if (res.data?.candidate) setCandidate(res.data.candidate);
      onToast?.("Opportunities unlocked! Complete your experienced profile inside Work Experience.");
      navigate("/dashboard", { state: { openTab: "workexp" } });
    } catch (e) {
      onToast?.(e?.response?.data?.message || "Couldn't unlock opportunities. Please try again.");
    } finally {
      setUnlocking(false);
      setConfirmUnlock(false);
    }
  };

  if (error && !exp) {
    return <div style={{ marginTop: 20, fontSize: 13, color: "#B91C1C" }}>{error}</div>;
  }
  if (!exp) return null;

  const unlocked = exp.unlocked;
  const cur = exp.current;
  const today = new Date().toISOString().split("T")[0];

  return (
    <div style={{ marginTop: 20 }}>
      <button
        type="button"
        onClick={() => unlocked && setOpen((o) => !o)}
        aria-disabled={!unlocked}
        style={{ width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 14, padding: "16px 20px", borderRadius: 14, border: `1px solid ${unlocked ? "#E5A82E" : "var(--border, #E2E8F0)"}`, background: unlocked ? "linear-gradient(135deg,#FFF8E6,#FFFFFF)" : "#F8FAFC", cursor: unlocked ? "pointer" : "not-allowed", fontFamily: "inherit" }}
      >
        <span style={{ fontSize: 22 }}>{unlocked ? <Icon n="medal" /> : <Icon n="lock" />}</span>
        <span style={{ flex: 1 }}>
          <span style={{ display: "block", fontWeight: 800, fontSize: 15, color: "var(--navy, #0A2540)" }}>My Experience</span>
          <span style={{ display: "block", fontSize: 12.5, color: "#64748B", marginTop: 2 }}>
            {unlocked
              ? `Total experience: ${fmt(exp.totalDays)} · tap to ${open ? "hide" : "view"} your experience and milestones`
              : exp.totalDays > 0
                ? `Unlocks after 6 months of total experience · ${exp.daysToUnlock} day${exp.daysToUnlock === 1 ? "" : "s"} to go (you have ${fmt(exp.totalDays)} so far)`
                : "Unlocks after 6 months of total experience. Add your employment to start tracking."}
          </span>
        </span>
        {unlocked && <span style={{ fontSize: 14, color: "#B7791F" }}>{open ? "▲" : "▼"}</span>}
      </button>

      {!unlocked && exp.totalDays > 0 && (
        <div style={{ height: 6, background: "#E2E8F0", borderRadius: 999, marginTop: 8, overflow: "hidden" }}>
          <div style={{ width: `${Math.min(100, Math.round((exp.totalDays / exp.unlockDays) * 100))}%`, height: "100%", background: "#E5A82E" }} />
        </div>
      )}

      {unlocked && open && (
        <div style={{ marginTop: 10, background: "#fff", border: "1px solid var(--border, #E2E8F0)", borderRadius: 14, padding: "18px 22px" }}>
          <div style={{ fontSize: 13, color: "#64748B", fontWeight: 700, letterSpacing: ".4px" }}>TOTAL EXPERIENCE</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: "var(--navy, #0A2540)", margin: "2px 0 14px" }}>{fmt(exp.totalDays)}</div>

          <div style={{ fontSize: 13, color: "#64748B", fontWeight: 700, letterSpacing: ".4px", marginBottom: 6 }}>EXPERIENCE BY ROLE</div>
          {exp.roles.map((r, i) => (
            <div key={r.id || i} style={{ padding: "8px 0", borderTop: i ? "1px solid #F1F5F9" : "none", fontSize: 13.5 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <span style={{ color: "var(--navy, #0A2540)", fontWeight: 700 }}>{r.role || "Role"}{r.companyName ? ` · ${r.companyName}` : ""}{r.current ? " (current)" : ""}</span>
                <span style={{ color: "#475569", whiteSpace: "nowrap" }}>{fmt(r.days)}</span>
              </div>
              {r.current && (
                leaving === r.id ? (
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
                    <label style={{ fontSize: 12, color: "#475569" }}>Last working date</label>
                    <input type="date" value={endDate} max={today} min={String(r.joiningDate || "").slice(0, 10)} onChange={(e) => setEndDate(e.target.value)} style={{ padding: "6px 8px", border: "1px solid #CBD5E1", borderRadius: 8 }} />
                    <button type="button" disabled={saving} onClick={saveEnd} style={{ padding: "6px 12px", borderRadius: 8, border: "none", background: "#0A2540", color: "#fff", fontWeight: 700, cursor: "pointer" }}>{saving ? "Saving…" : "Save"}</button>
                    <button type="button" onClick={() => { setLeaving(null); setEndDate(""); }} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#fff", cursor: "pointer" }}>Cancel</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => { setLeaving(r.id); setEndDate(""); }} style={{ marginTop: 6, border: "none", background: "none", color: "#4F46E5", fontWeight: 700, fontSize: 12, cursor: "pointer", padding: 0, fontFamily: "inherit" }}>I have left this job</button>
                )
              )}
            </div>
          ))}

          <div style={{ fontSize: 13, color: "#64748B", fontWeight: 700, letterSpacing: ".4px", margin: "16px 0 6px" }}>EXPERIENCE NOTIFICATIONS</div>
          {exp.roles.filter((r) => r.days >= 183).length === 0 && !exp.nextMilestone && <div style={{ fontSize: 13, color: "#64748B" }}>No milestones yet.</div>}
          {exp.roles.filter((r) => r.days >= 183).map((r) => {
            const reached = [{ d: 3650, l: "10 years" }, { d: 1825, l: "5 years" }, { d: 1095, l: "3 years" }, { d: 730, l: "2 years" }, { d: 365, l: "1 year" }, { d: 183, l: "6 months" }].find((m) => r.days >= m.d);
            return (
              <div key={r.id} style={{ display: "flex", gap: 10, background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 10, padding: "9px 12px", marginBottom: 6, fontSize: 13, color: "#78350F" }}>
                <span><Icon n="sparkles" /></span><span>You have completed {reached?.l} as {r.role || "your role"}{r.companyName ? ` at ${r.companyName}` : ""}.</span>
              </div>
            );
          })}
          {exp.nextMilestone && (
            <div style={{ display: "flex", gap: 10, background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: "9px 12px", fontSize: 13, color: "#475569" }}>
              <span><Icon n="hourglass" /></span><span>{exp.nextMilestone.daysLeft} day{exp.nextMilestone.daysLeft === 1 ? "" : "s"} to your {exp.nextMilestone.label} milestone in your current role. You will get a notification when you reach it.</span>
            </div>
          )}
        </div>
      )}

      {(() => {
        const st = exp.opportunities?.state || "locked";
        const isFresher = (candidate?.candidateType || "fresher") !== "experienced";
        const cfg = {
          locked: { icon: <Icon n="lock" />, label: "Unlock available after 6 months", bg: "#F1F5F9", color: "#64748B", border: "#E2E8F0" },
          active: { icon: <Icon n="unlock" />, label: "Unlock Opportunities", bg: "linear-gradient(135deg,#0A2540,#1E3A8A)", color: "#fff", border: "#0A2540" },
          completed: { icon: <Icon n="checkCircle" />, label: "Opportunities Unlocked", bg: "#ECFDF5", color: "#047857", border: "#A7F3D0" },
        }[st];
        return (
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              disabled={st === "locked" || unlocking}
              onClick={() => (st === "completed" ? openJobs() : isFresher ? setConfirmUnlock(true) : unlockOpportunities())}
              style={{ width: "100%", padding: "14px 18px", borderRadius: 12, border: `1px solid ${cfg.border}`, background: cfg.bg, color: cfg.color, fontWeight: 800, fontSize: 14.5, fontFamily: "inherit", cursor: st === "locked" ? "default" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}
            >
              <span>{cfg.icon}</span><span>{unlocking ? "Unlocking…" : cfg.label}{st === "completed" ? " →" : ""}</span>
            </button>
            {st === "completed" && <div style={{ fontSize: 12, color: "#64748B", textAlign: "center", marginTop: 6 }}>Tap the button to open Browse Jobs and see the experienced openings.</div>}
            {st === "active" && confirmUnlock && (
              <div style={{ marginTop: 8, background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 12, padding: "12px 16px", fontSize: 13, color: "#1E3A8A" }}>
                This opens your <b>Experienced Candidate Job Dashboard</b>, pre-filled from your Fresher profile, with your employment history carried across. Your Fresher profile stays saved and you can switch back anytime.
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <button type="button" disabled={unlocking} onClick={unlockOpportunities} style={{ padding: "7px 16px", borderRadius: 8, border: "none", background: "#0A2540", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Yes, unlock</button>
                  <button type="button" onClick={() => setConfirmUnlock(false)} style={{ padding: "7px 16px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#fff", cursor: "pointer" }}>Not now</button>
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
