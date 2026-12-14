import React, { useEffect, useRef, useState } from "react";
import api from "../api/client";
import PasswordField from "./PasswordField.jsx";

const maskEmail = (m) => {
  const [u, d] = String(m || "").split("@");
  if (!d) return m;
  return `${u.slice(0, 2)}${"*".repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}`;
};

// One "Forgot password" window for every login form. The registered email comes from the sign-in
// form, the code is sent as soon as it opens (loader shown for at least 3 seconds), then the person
// enters the 6-digit code and a new password.
//   forgotPath / resetPath: API paths under /api, e.g. "/academy/forgot-password".
//   identKey: body field name for the identifier ("email", or "username" for staff).
export default function ForgotPasswordModal({ open, onClose, identifier, forgotPath, resetPath, identKey = "email", onDone, dark = false }) {
  const [step, setStep] = useState(1);
  const [sending, setSending] = useState(false);
  const [code, setCode] = useState("");
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const started = useRef(false);

  const send = async () => {
    setErr("");
    setMsg("");
    setSending(true);
    try {
      await Promise.all([
        api.post(forgotPath, { [identKey]: String(identifier).trim().toLowerCase() }),
        new Promise((r) => setTimeout(r, 3000)),
      ]);
      setMsg("If an account exists for this email, a 6-digit code has been sent to it. The code is valid for 10 minutes.");
      setStep(2);
      setCooldown(30);
    } catch (e) {
      setErr(e.response?.data?.message || "Could not send the code. Please try again.");
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (open && !started.current) {
      started.current = true;
      setStep(1);
      setCode("");
      setPass("");
      setPass2("");
      send();
    }
    if (!open) started.current = false;
    // eslint-disable-next-line
  }, [open]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  if (!open) return null;

  const reset = async (e) => {
    e.preventDefault();
    setErr("");
    if (pass.length < 6) return setErr("Password must be at least 6 characters.");
    if (pass !== pass2) return setErr("The two passwords do not match.");
    setBusy(true);
    try {
      await api.post(resetPath, { [identKey]: String(identifier).trim().toLowerCase(), otp: code.trim(), newPassword: pass });
      onDone && onDone();
      onClose();
    } catch (e2) {
      setErr(e2.response?.data?.message || "Password reset failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const c = dark
    ? { card: "#0A1F3D", text: "#fff", sub: "rgba(255,255,255,0.65)", input: "rgba(0,0,0,0.4)", border: "rgba(255,255,255,0.2)", ring: "rgba(255,255,255,0.15)" }
    : { card: "#fff", text: "#0F1B3D", sub: "#64748B", input: "#fff", border: "#CBD5E1", ring: "#E2E8F0" };
  const input = { width: "100%", padding: 12, background: c.input, border: `1px solid ${c.border}`, borderRadius: 8, color: c.text, boxSizing: "border-box", fontFamily: "inherit", fontSize: 14 };
  const lbl = { display: "block", fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", color: c.sub, marginBottom: 6 };
  const primary = { width: "100%", padding: 13, background: "#E5A82E", color: "#0A1F3D", border: "none", borderRadius: 10, fontWeight: 800, fontSize: 14.5, cursor: "pointer", fontFamily: "inherit" };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(10,31,61,0.6)", zIndex: 5000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: c.card, color: c.text, borderRadius: 16, width: "100%", maxWidth: 420, padding: 28, boxShadow: "0 24px 60px rgba(0,0,0,0.35)" }}>
        <h3 style={{ margin: "0 0 6px", fontSize: 21, fontWeight: 800 }}>Reset your password</h3>
        <p style={{ margin: "0 0 16px", fontSize: 13, color: c.sub, lineHeight: 1.5 }}>
          {step === 1 ? "We are sending a 6-digit code to your registered email." : `Enter the code sent to ${maskEmail(identifier)} and choose a new password.`}
        </p>
        {msg && <div style={{ background: "rgba(34,197,94,0.14)", border: "1px solid rgba(34,197,94,0.35)", color: dark ? "#4ADE80" : "#166534", padding: "10px 14px", borderRadius: 8, fontSize: 12.5, marginBottom: 14, lineHeight: 1.4 }}>{msg}</div>}
        {err && <div style={{ background: "rgba(248,113,113,0.14)", border: "1px solid rgba(248,113,113,0.35)", color: dark ? "#F87171" : "#B91C1C", padding: "10px 14px", borderRadius: 8, fontSize: 12.5, marginBottom: 14, lineHeight: 1.4 }}>{err}</div>}

        {step === 1 ? (
          <div style={{ textAlign: "center", padding: "6px 0 2px" }}>
            {sending && (
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
                <div style={{ width: 38, height: 38, borderRadius: "50%", border: `4px solid ${c.ring}`, borderTopColor: "#E5A82E", animation: "fpmSpin 0.9s linear infinite" }} />
              </div>
            )}
            <style>{"@keyframes fpmSpin { to { transform: rotate(360deg); } }"}</style>
            <div style={{ fontSize: 13.5, color: c.sub, marginBottom: 12 }}>
              {sending ? `Sending a code to ${maskEmail(identifier)}…` : `We could not send the code to ${maskEmail(identifier)}.`}
            </div>
            {!sending && <button type="button" style={primary} onClick={send}>Try again →</button>}
          </div>
        ) : (
          <form onSubmit={reset}>
            <div style={{ marginBottom: 14 }}>
              <label style={lbl}>6-DIGIT CODE</label>
              <input style={input} inputMode="numeric" maxLength={6} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required autoFocus />
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={lbl}>NEW PASSWORD</label>
              <PasswordField style={input} placeholder="At least 6 characters" value={pass} onChange={(e) => setPass(e.target.value)} required iconColor={c.sub} />
            </div>
            <div style={{ marginBottom: 18 }}>
              <label style={lbl}>CONFIRM NEW PASSWORD</label>
              <PasswordField style={input} placeholder="Re-enter the password" value={pass2} onChange={(e) => setPass2(e.target.value)} required iconColor={c.sub} />
            </div>
            <button type="submit" style={primary} disabled={busy}>{busy ? "Updating…" : "Update password →"}</button>
            <div style={{ textAlign: "right", marginTop: 12, fontSize: 12.5 }}>
              <button type="button" disabled={cooldown > 0 || busy} onClick={() => { setStep(1); send(); }} style={{ background: "none", border: "none", padding: 0, color: cooldown > 0 ? c.sub : "#E5A82E", fontWeight: 700, cursor: cooldown > 0 ? "default" : "pointer", fontFamily: "inherit" }}>
                {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
              </button>
            </div>
          </form>
        )}
        <div style={{ textAlign: "center", marginTop: 14 }}>
          <button type="button" onClick={onClose} style={{ background: "none", border: "none", color: c.sub, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>Back to sign in</button>
        </div>
      </div>
    </div>
  );
}
