import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getCandidateType } from "../utils/candidateType";

/**
 * One login, two profiles. With both profiles it shows a Fresher | Experienced switch; a Fresher-only account gets
 * a "+ Add Experienced profile" button (pre-filled from the fresher data). Switching swaps the sections on the same dashboard.
 */
export default function ProfileSwitcher() {
  const { candidate, switchProfile, addProfile } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  if (!candidate) return null;

  const active = getCandidateType(candidate);
  const types = Array.isArray(candidate.candidateTypes) ? candidate.candidateTypes : [];
  const hasBoth = types.includes("fresher") && types.includes("experienced");

  async function go(fn, type) {
    setBusy(true);
    setMsg("");
    try {
      await fn(type);
      navigate("/dashboard");
    } catch (err) {
      setMsg(err.response?.data?.message || "Couldn't switch profile.");
    } finally {
      setBusy(false);
    }
  }

  const pill = (type, label) => (
    <button
      key={type}
      type="button"
      disabled={busy}
      onClick={() => active !== type && go(switchProfile, type)}
      className={`ps-pill${active === type ? " on" : ""}`}
      style={{ cursor: active === type ? "default" : "pointer" }}
    >
      {label}
    </button>
  );

  if (hasBoth) {
    return (
      <div title={msg || "Switch between your Fresher and Experienced profiles"} className="ps-seg">
        {pill("fresher", "Fresher")}
        {pill("experienced", "Experienced")}
      </div>
    );
  }
  if (active === "fresher") {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => go(addProfile, "experienced")}
        title={msg || "Create an Experienced profile with the same login. Your details are filled in from your Fresher profile."}
        className="ps-add"
      >
        {busy ? "Adding…" : "+ Add Experienced profile"}
      </button>
    );
  }
  return null;
}
