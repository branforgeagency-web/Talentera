import Icon, { Stars } from "./Icon.jsx";
import React, { useEffect, useState } from "react";
import api from "../api/client";

// Under each job in the Employment History: company-verified relieving + a one-line review of the company.
export default function EmploymentFeedback({ job, reviews, onSaved }) {
  const mine = (reviews || []).find((r) => r.employmentId === job.id) || null;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ rating: 0, recommend: null, oneLine: "", anonymous: true });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (mine) setF({ rating: mine.rating, recommend: mine.recommend, oneLine: mine.oneLine, anonymous: mine.anonymous }); }, [mine && mine.updatedAt]); // eslint-disable-line
  const left = job.status === "past" || Boolean(job.endDate);
  const rel = job.relieving;
  const save = async () => {
    setMsg("");
    if (!f.rating) return setMsg("Give a star rating.");
    if (f.recommend === null) return setMsg("Say whether you would recommend this company.");
    if (f.oneLine.trim().length < 5) return setMsg("Write a short one-line review.");
    setBusy(true);
    try { await api.post(`/candidate/employment/${job.id}/review`, f); setOpen(false); onSaved && onSaved(); }
    catch (e) { setMsg(e?.response?.data?.message || "Could not save your review."); }
    setBusy(false);
  };
  const chip = (on, label, onClick) => (
    <button type="button" onClick={onClick} style={{ padding: "5px 12px", borderRadius: 999, border: "1px solid " + (on ? "#0A1F3D" : "#CBD5E1"), background: on ? "#0A1F3D" : "#fff", color: on ? "#fff" : "#334155", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{label}</button>
  );
  return (
    <div style={{ marginTop: 8, fontSize: 12.5 }}>
      {job.verified && (
        <div style={{ color: "#166534", fontWeight: 700 }}>
          <Icon n="check" /> Verified by {job.companyName} on Talentera{rel?.status === "notice" ? " · serving notice" : rel?.status === "relieved" ? " · relieved" : ""}
        </div>
      )}
      {rel?.remark && <div style={{ color: "#334155", marginTop: 2 }}>Company remark: “{rel.remark}”</div>}
      {left && !mine && !open && <button type="button" onClick={() => setOpen(true)} style={{ marginTop: 6, border: "none", background: "none", color: "#1D4ED8", fontWeight: 800, cursor: "pointer", padding: 0 }}>Review {job.companyName || "this company"}</button>}
      {mine && !open && (
        <div style={{ marginTop: 6, color: "#475569" }}>
          Your review: <span style={{ color: "#B45309", fontWeight: 800 }}><Stars n={mine.rating} /></span> · {mine.recommend ? "Recommends" : "Does not recommend"} · “{mine.oneLine}”{" "}
          <button type="button" onClick={() => setOpen(true)} style={{ border: "none", background: "none", color: "#1D4ED8", fontWeight: 800, cursor: "pointer" }}>Edit</button>
        </div>
      )}
      {open && (
        <div style={{ marginTop: 8, padding: 12, border: "1px solid #E2E8F0", borderRadius: 10, background: "#F8FAFC" }}>
          <div style={{ fontWeight: 800, marginBottom: 6 }}>Your experience at {job.companyName}</div>
          <div style={{ display: "flex", gap: 4, marginBottom: 8 }}>
            {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} star`} onClick={() => setF({ ...f, rating: n })} style={{ border: "none", background: "none", fontSize: 24, cursor: "pointer", color: n <= f.rating ? "#F59E0B" : "#CBD5E1", padding: 0 }}><Icon n="star" fill={n <= f.rating} /></button>)}
          </div>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            {chip(f.recommend === true, "I recommend this company", () => setF({ ...f, recommend: true }))}
            {chip(f.recommend === false, "I don't recommend", () => setF({ ...f, recommend: false }))}
          </div>
          <input value={f.oneLine} maxLength={150} onChange={(e) => setF({ ...f, oneLine: e.target.value })} placeholder="One line about your experience (max 150 characters)" style={{ width: "100%", padding: "8px 10px", border: "1px solid #CBD5E1", borderRadius: 8, fontSize: 13 }} />
          <label style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 8, fontSize: 12 }}>
            <input type="checkbox" checked={f.anonymous} onChange={(e) => setF({ ...f, anonymous: e.target.checked })} /> Post anonymously (show as “Former employee”)
          </label>
          {!job.verified && <div style={{ fontSize: 11.5, color: "#92400E", marginTop: 6 }}>This job was not confirmed by the company on Talentera, so the review is saved as unverified.</div>}
          {msg && <div style={{ color: "#B91C1C", fontWeight: 700, marginTop: 6 }}>{msg}</div>}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button type="button" disabled={busy} onClick={save} style={{ padding: "7px 16px", borderRadius: 8, border: "none", background: "#0A1F3D", color: "#fff", fontWeight: 800, cursor: "pointer" }}>{busy ? "Saving…" : "Submit review"}</button>
            <button type="button" onClick={() => setOpen(false)} style={{ padding: "7px 16px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#fff", fontWeight: 700, cursor: "pointer" }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
