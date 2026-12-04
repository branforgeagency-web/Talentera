import React, { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useCompanyAuth } from "../context/CompanyAuthContext.jsx";
import { isFullyOnboarded } from "../data/companyOnboardingStages";
import { safeJson } from "../utils/safeJson.js";

export default function CompanyLogin() {
  const { login, company } = useCompanyAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email || "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Forgot password state
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [resetStep, setResetStep] = useState(1); // 1 = request, 2 = reset password
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [forgotMsg, setForgotMsg] = useState("");
  const [forgotErr, setForgotErr] = useState("");

  useEffect(() => {
    if (company) {
      navigate(company.teamUser || isFullyOnboarded(company) ? "/companies/jobs" : "/companies/dashboard", { replace: true });
    }
  }, [company, navigate]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const loggedInCompany = await login(email, password);
      navigate(loggedInCompany.teamUser || isFullyOnboarded(loggedInCompany) ? "/companies/jobs" : "/companies/dashboard");
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Login failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const handleDemoCompanyLogin = async (e) => {
    if (e) e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/company/auth/demo-login", { method: "POST" });
      const data = await safeJson(res);
      if (res.ok && data.token) {
        localStorage.setItem("talentera_company_token", data.token);
        localStorage.setItem("talentera_company_info", JSON.stringify(data.company));
        navigate(isFullyOnboarded(data.company) ? "/companies/jobs" : "/companies/dashboard");
      } else {
        setError(data.message || "Developer demo login failed.");
      }
    } catch (err) {
      console.error(err);
      setError("Developer demo login error: " + (err.message || "Failed to log in"));
    } finally {
      setSubmitting(false);
    }
  };


  const maskEmail = (m) => {
    const [u, d] = String(m || "").split("@");
    if (!d) return m;
    return `${u.slice(0, 2)}${"*".repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}`;
  };
  const [sending, setSending] = useState(false);

  // The registered email comes from the sign-in form (no second entry) and the code is sent straight away.
  const sendResetCode = async (target) => {
    setForgotErr("");
    setForgotMsg("");
    setSending(true);
    try {
      // Keep the "sending" screen with its loader up for at least 3 seconds.
      const [res] = await Promise.all([
        fetch("/api/company/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: target }),
        }),
        new Promise((r) => setTimeout(r, 3000)),
      ]);
      const data = await safeJson(res);
      if (res.ok) {
        setForgotMsg(`If an employer account exists for ${maskEmail(target)}, a 6-digit code has been sent to it. The code is valid for 10 minutes.`);
        setResetStep(2);
      } else {
        setForgotErr(data.message || "Request failed.");
      }
    } catch (err) {
      console.error(err);
      setForgotErr("Error sending reset request.");
    } finally {
      setSending(false);
    }
  };

  const openForgot = () => {
    const em = email.trim().toLowerCase();
    if (!em || !em.includes("@")) {
      setError("Enter your registered work email above first, then click Forgot password.");
      return;
    }
    setError("");
    setShowForgotModal(true);
    setForgotEmail(em);
    setResetStep(1);
    setResetCode("");
    setNewPassword("");
    setForgotMsg("");
    setForgotErr("");
    sendResetCode(em);
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setForgotErr("");
    setForgotMsg("");
    try {
      const res = await fetch("/api/company/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // FIX: this used to send { email, newPassword } with no code at all,
        // which only "worked" because the backend didn't check one either
        // (see companyAuth.js's reset-password route comment). Now that the
        // backend requires and verifies the OTP, it has to be included here
        // too, or every reset attempt gets a 400.
        body: JSON.stringify({ email: forgotEmail, otp: resetCode, newPassword }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        alert(data.message);
        setShowForgotModal(false);
        setEmail(forgotEmail);
        setPassword(newPassword);
      } else {
        setForgotErr(data.message || "Password reset failed.");
      }
    } catch (err) {
      console.error(err);
      setForgotErr("Error resetting password.");
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "linear-gradient(135deg, #06152A 0%, #0A1F3D 60%, #152A4A 100%)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        position: "relative"
      }}
    >
      <div style={{ position: "absolute", top: 24, left: 24, zIndex: 20 }}>
        <Link
          to="/"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            background: "rgba(255,255,255,0.06)",
            border: "1px solid rgba(255,255,255,0.15)",
            color: "#fff",
            padding: "8px 18px",
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            textDecoration: "none",
            transition: "all 0.2s ease"
          }}
        >
          ← Back to Home
        </Link>
      </div>
      <div
        style={{
          background: "linear-gradient(135deg, #0A1F3D 0%, #1A2F4D 100%)",
          border: "1px solid rgba(255,255,255,0.12)",
          borderRadius: 20,
          padding: "40px 36px",
          maxWidth: 440,
          width: "100%",
          boxShadow: "0 20px 60px rgba(0,0,0,0.5)"
        }}
      >
        <div style={{ textAlign: "center", marginBottom: 24, cursor: "pointer" }} onClick={() => navigate("/")}>
          <img src="/logo-white.png" alt="Talentera — The Era of Talent Begins Here" style={{ height: 40, width: "auto" }} />
        </div>

        <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: 22, color: "#FAF7F0", textAlign: "center", marginBottom: 6 }}>
          Employer Portal Log In
        </h2>
        <p style={{ fontSize: 13, color: "rgba(255,255,255,0.55)", textAlign: "center", marginBottom: 24 }}>
          Sign in to your Talentera company dashboard.
        </p>

        {error && (
          <div style={{ background: "rgba(248,113,113,0.1)", border: "1px solid rgba(248,113,113,0.3)", color: "#F87171", padding: 12, borderRadius: 8, fontSize: 13, marginBottom: 14 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: "block", fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "rgba(255,255,255,0.55)", marginBottom: 6 }}>
              WORK EMAIL
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              required
              style={{ width: "100%", padding: "12px 14px", background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 10, color: "#FAF7F0", fontFamily: "inherit", fontSize: 14, outline: "none", boxSizing: "border-box" }}
            />
          </div>

          <div style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "rgba(255,255,255,0.55)" }}>
                PASSWORD
              </label>
              <button
                type="button"
                onClick={openForgot}
                style={{ background: "none", border: "none", color: "var(--gold)", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
              >
                Forgot password?
              </button>
            </div>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              style={{ width: "100%", padding: "12px 14px", background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 10, color: "#FAF7F0", fontFamily: "inherit", fontSize: 14, outline: "none", boxSizing: "border-box" }}
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            style={{ width: "100%", padding: 14, background: "#E5A82E", color: "#0A1F3D", border: "none", borderRadius: 10, fontWeight: 800, fontSize: 15, cursor: "pointer", fontFamily: "inherit", marginTop: 8 }}
          >
            {submitting ? "Logging in..." : "Log In →"}
          </button>

          {/* Quick Developer Employer Login */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "10px 0 4px" }}>
            <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.12)" }} />
            <span style={{ fontSize: 10, fontWeight: 800, color: "rgba(255,255,255,0.4)", letterSpacing: "0.08em" }}>OR</span>
            <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.12)" }} />
          </div>

          <button
            type="button"
            onClick={handleDemoCompanyLogin}
            disabled={submitting}
            style={{
              width: "100%",
              padding: 13,
              background: "rgba(229,168,46,0.12)",
              color: "var(--gold)",
              border: "1.5px dashed var(--gold)",
              borderRadius: 10,
              fontWeight: 800,
              fontSize: 13,
              cursor: submitting ? "not-allowed" : "pointer",
              fontFamily: "inherit",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
            title="1-Click Developer Demo login as Verified Employer (Access RCM Solutions)"
          >
            ⚡ Quick Developer Employer Login →
          </button>
        </form>

        <div style={{ textAlign: "center", marginTop: 22 }}>
          <span style={{ fontSize: 12.5, color: "rgba(255,255,255,0.5)" }}>New company? </span>
          <Link to="/companies/register" style={{ fontSize: 12.5, color: "var(--gold)", fontWeight: 700, textDecoration: "none" }}>
            Register here
          </Link>
        </div>
      </div>

      {/* FORGOT PASSWORD MODAL */}
      {showForgotModal && (
        <div className="modal-overlay" onClick={() => setShowForgotModal(false)}>
          <div className="modal-content" style={{ maxWidth: 440, background: "#0A1F3D", color: "#fff", border: "1px solid rgba(229,168,46,0.3)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: 32 }}>
              <h3 style={{ fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 800, margin: "0 0 6px 0", color: "#fff" }}>
                Reset Employer Password
              </h3>
              <p style={{ fontSize: 13, color: "rgba(255,255,255,0.65)", marginBottom: 20 }}>
                {resetStep === 1
                  ? "We are sending a 6-digit verification code to your registered work email."
                  : `Enter the verification code sent to ${maskEmail(forgotEmail)} and your new password.`}
              </p>

              {forgotMsg && (
                <div style={{ background: "rgba(34,197,94,0.15)", border: "1px solid rgba(34,197,94,0.3)", color: "#4ADE80", padding: 10, borderRadius: 8, fontSize: 12, marginBottom: 14 }}>
                  {forgotMsg}
                </div>
              )}

              {forgotErr && (
                <div style={{ background: "rgba(248,113,113,0.15)", border: "1px solid rgba(248,113,113,0.3)", color: "#F87171", padding: 10, borderRadius: 8, fontSize: 12, marginBottom: 14 }}>
                  {forgotErr}
                </div>
              )}

              {resetStep === 1 ? (
                <div style={{ textAlign: "center", padding: "6px 0 4px" }}>
                  {sending && (
                    <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
                      <div style={{ width: 38, height: 38, borderRadius: "50%", border: "4px solid rgba(255,255,255,0.15)", borderTopColor: "#E5A82E", animation: "fpSpin 0.9s linear infinite" }} />
                    </div>
                  )}
                  <style>{"@keyframes fpSpin { to { transform: rotate(360deg); } }"}</style>
                  <div style={{ fontSize: 13.5, color: "rgba(255,255,255,0.75)", marginBottom: 14 }}>
                    {sending ? `Sending a code to ${maskEmail(forgotEmail)}…` : `We could not send the code to ${maskEmail(forgotEmail)}.`}
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    <button type="button" onClick={() => setShowForgotModal(false)} style={{ flex: 1, padding: 10, background: "transparent", color: "#fff", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 8, cursor: "pointer" }}>
                      Cancel
                    </button>
                    {!sending && (
                      <button type="button" className="btn-gold" style={{ flex: 1, justifyContent: "center" }} onClick={() => sendResetCode(forgotEmail)}>
                        Try again →
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleResetPassword}>
                  <div style={{ marginBottom: 14 }}>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,0.6)", marginBottom: 6 }}>VERIFICATION CODE</label>
                    <input
                      type="text"
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="6-digit code"
                      required
                      style={{ width: "100%", padding: 12, background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 8, color: "#fff" }}
                    />
                  </div>
                  <div style={{ marginBottom: 20 }}>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,0.6)", marginBottom: 6 }}>NEW PASSWORD</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      required
                      style={{ width: "100%", padding: 12, background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 8, color: "#fff" }}
                    />
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    <button type="button" onClick={() => { setResetStep(1); sendResetCode(forgotEmail); }} style={{ flex: 1, padding: 10, background: "transparent", color: "#fff", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 8, cursor: "pointer" }}>
                      Resend code
                    </button>
                    <button type="submit" className="btn-gold" style={{ flex: 1, justifyContent: "center" }}>
                      Update Password
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
