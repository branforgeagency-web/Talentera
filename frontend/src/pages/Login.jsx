import DemoOnly from "../components/DemoOnly.jsx";
import React, { useState, useEffect } from "react";
import ForgotPasswordModal from "../components/ForgotPasswordModal.jsx";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import AuthLayout from "../components/AuthLayout.jsx";
import PasswordField from "../components/PasswordField.jsx";

import { safeJson } from "../utils/safeJson.js";
import { dashboardPathFor } from "../utils/candidateType.js";

export default function Login() {
  const { login, demoLogin } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectUrl = searchParams.get("redirect") || "/dashboard";
  const emailParam = searchParams.get("email") || "";

  const [email, setEmail] = useState(emailParam);
  const [password, setPassword] = useState("");
  const [showFp, setShowFp] = useState(false);
  const [resetOk, setResetOk] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (emailParam && !email) {
      setEmail(emailParam);
    }
  }, [emailParam]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const loggedIn = await login(email, password);
      // Default landing is the candidate's own dashboard (fresher / experienced).
      navigate(searchParams.get("redirect") ? redirectUrl : dashboardPathFor(loggedIn));
    } catch (err) {
      setError(err.response?.data?.message || "Login failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoLogin() {
    setError("");
    setSubmitting(true);
    try {
      const loggedIn = await demoLogin();
      navigate(searchParams.get("redirect") ? redirectUrl : dashboardPathFor(loggedIn));
    } catch (err) {
      setError(err.response?.data?.message || "Demo login failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const openFp = () => {
    if (!String(email).trim()) {
      setResetOk(false);
      setError("Enter your registered email above first, then click Forgot password.");
      return;
    }
    setError("");
    setResetOk(false);
    setShowFp(true);
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Enter your credentials to access your candidate portal."
    >
      <form onSubmit={handleSubmit}>
        {resetOk && (
          <div style={{ background: "rgba(34,197,94,0.15)", border: "1px solid rgba(34,197,94,0.35)", color: "#16A34A", padding: "10px 14px", borderRadius: 8, fontSize: 13, marginBottom: 14 }}>Password updated. Sign in with your new password.</div>
        )}
        <div className="form-group">
          <label>EMAIL ADDRESS</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
          />
        </div>
        <div className="form-group">
          <label>PASSWORD</label>
          <PasswordField
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
            iconColor="rgba(255,255,255,0.65)"
          />
        </div>
        {error && <div className="error-text">{error}</div>}
        <button type="submit" className="btn btn-gold" style={{ width: "100%", justifyContent: "center", marginTop: 8 }} disabled={submitting}>
          {submitting ? "Logging in…" : "Log In"}
        </button>
      </form>
      <DemoOnly>
<div style={{ display: "flex", alignItems: "center", gap: 10, margin: "18px 0 12px" }}>
        <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.12)" }} />
        <span style={{ fontSize: 10, fontWeight: 800, color: "rgba(255,255,255,0.45)", letterSpacing: "0.08em" }}>OR</span>
        <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.12)" }} />
      </div>
      <button
        type="button"
        onClick={handleDemoLogin}
        disabled={submitting}
        style={{
          width: "100%",
          padding: "12px",
          background: "rgba(229,168,46,0.12)",
          color: "#E5A82E",
          border: "1.5px dashed #E5A82E",
          borderRadius: 10,
          fontWeight: 800,
          fontSize: 13,
          cursor: submitting ? "not-allowed" : "pointer",
          fontFamily: "inherit",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          opacity: submitting ? 0.6 : 1,
        }}
        title="1-Click Instant Demo Access as Verified Candidate"
      >
        ⚡ Quick Demo Candidate Login →
      </button>
</DemoOnly>
      <ForgotPasswordModal
        open={showFp}
        onClose={() => setShowFp(false)}
        identifier={email}
        forgotPath="/auth/forgot-password"
        resetPath="/auth/reset-password"
        identKey="email"
        dark={true}
        onDone={() => { setPassword(""); setResetOk(true); }}
      />
      <p style={{ textAlign: "center", marginTop: 16, fontSize: "0.85rem" }}>
        <button type="button" onClick={openFp} style={{ background: "none", border: "none", padding: 0, color: "rgba(255,255,255,0.75)", fontWeight: 700, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>Forgot password?</button>
      </p>
      <p style={{ textAlign: "center", marginTop: 10, fontSize: "0.9rem", color: "rgba(255,255,255,0.75)" }}>
        New to Talentera? <Link to="/register" style={{ color: "#E5A82E", fontWeight: 700, textDecoration: "none" }}>Create an account</Link>
      </p>
      <div style={{ textAlign: "center", marginTop: 18, paddingTop: 14, borderTop: "1px solid rgba(255,255,255,0.08)" }}>
        <Link to="/" style={{ color: "rgba(255,255,255,0.65)", textDecoration: "none", fontSize: "0.85rem", display: "inline-flex", alignItems: "center", gap: 4 }}>
          ← Back to Home
        </Link>
      </div>
    </AuthLayout>
  );
}
