import DemoOnly from "../components/DemoOnly.jsx";
import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { startOtpWidget } from "../utils/msg91Widget.js";
import api from "../api/client";
import ForgotPasswordModal from "../components/ForgotPasswordModal.jsx";
import PasswordField from "../components/PasswordField.jsx";
import AuthAside from "../components/AuthAside.jsx";
import { dashboardPathFor } from "../utils/candidateType.js";

export default function Register() {
  const { register, login, demoLogin } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get("invite") || "";

  const [authMode, setAuthMode] = useState("signup"); // "signup" or "login"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mobile, setMobile] = useState("");
  // "fresher" | "experienced" - chosen at signup; decides which dashboard opens after login.
  const [candidateType, setCandidateType] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showFp, setShowFp] = useState(false);

  // Invite prefill: a student who clicked the "Activate my profile" link
  // from their academy's invite email (routes/academy.js sendInviteEmail)
  // lands here with ?invite=<token>. Pull their details from the invite so
  // they don't retype what the academy already gave us, and skip the OTP
  // widget entirely below - the academy vouching for them at upload time is
  // the trust signal for this path (see routes/auth.js /register).
  const [invite, setInvite] = useState(null);
  const [inviteError, setInviteError] = useState("");
  const [inviteLoading, setInviteLoading] = useState(Boolean(inviteToken));

  useEffect(() => {
    if (!inviteToken) return;
    setAuthMode("signup");
    api
      .get(`/academy/invite/${inviteToken}`)
      .then((res) => {
        setInvite(res.data);
        setEmail(res.data.email || "");
        setMobile((res.data.mobile || "").replace(/\D/g, "").slice(-10));
      })
      .catch((err) => {
        setInviteError(err.response?.data?.message || "This invite link is invalid or has expired.");
      })
      .finally(() => setInviteLoading(false));
  }, [inviteToken]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setSubmitting(true);
    try {
      if (inviteToken) {
        if (!mobile || !/^[6-9]\d{9}$/.test(mobile)) {
          throw new Error("Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.");
        }
        // Academy-invited students skip the OTP widget - the academy
        // already vouched for them when they were uploaded/added.
        const invited = await register(email, password, mobile, null, inviteToken);
        navigate(dashboardPathFor(invited));
      } else if (authMode === "signup") {
        if (!mobile || !/^[6-9]\d{9}$/.test(mobile)) {
          throw new Error("Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.");
        }
        if (!candidateType) {
          throw new Error("Please choose whether you are a Fresher or Experienced.");
        }

        const accessToken = await startOtpWidget(email, {
          email,
          title: "Student Account Verification",
          submitLabel: "Verify & Create Account →",
        });

        const created = await register(email, password, mobile, accessToken, undefined, candidateType);
        navigate(dashboardPathFor(created));
      } else {
        const loggedIn = await login(email, password);
        navigate(dashboardPathFor(loggedIn));
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Authentication failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoLogin() {
    setError("");
    setSuccessMsg("");
    setSubmitting(true);
    try {
      const loggedIn = await demoLogin();
      navigate(dashboardPathFor(loggedIn));
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Demo login failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const openFp = () => {
    if (!String(email).trim()) {
      setSuccessMsg("");
      setError("Enter your registered email above first, then click Forgot password.");
      return;
    }
    setError("");
    setSuccessMsg("");
    setShowFp(true);
  };

  const isExpReg = !inviteToken && candidateType === "experienced";
  return (
    <div className="tl-auth"
      style={{
        minHeight: "100vh",
        background: isExpReg
          ? "linear-gradient(135deg, #041A15 0%, #073229 58%, #0D4D3F 100%)"
          : "linear-gradient(135deg, #0E296B 0%, #1741A8 56%, #0369A1 100%)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        position: "relative",
        overflow: "hidden",
        transition: "background 0.25s ease",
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

      <AuthAside />

      {/* Background Orbs */}
      <div
        style={{
          position: "absolute",
          top: "-100px",
          left: "-80px",
          width: 380,
          height: 380,
          borderRadius: "50%",
          background: isExpReg
            ? "radial-gradient(circle, rgba(52,211,153,0.24) 0%, transparent 60%)"
            : "radial-gradient(circle, rgba(251,191,36,0.24) 0%, transparent 60%)",
          pointerEvents: "none"
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: "-120px",
          right: "-50px",
          width: 460,
          height: 460,
          borderRadius: "50%",
          background: isExpReg
            ? "radial-gradient(circle, rgba(16,185,129,0.2) 0%, transparent 60%)"
            : "radial-gradient(circle, rgba(56,189,248,0.22) 0%, transparent 60%)",
          pointerEvents: "none"
        }}
      />

      {/* Main Centered Auth Modal Card */}
      <div className="tl-auth-card"
        style={{
          background: isExpReg
            ? "linear-gradient(135deg, #062820 0%, #0B4437 100%)"
            : "linear-gradient(135deg, #0E296B 0%, #163C8C 100%)",
          border: isExpReg
            ? "1px solid rgba(110,231,183,0.25)"
            : "1px solid rgba(147,197,253,0.25)",
          borderRadius: 20,
          padding: "40px 36px",
          maxWidth: 440,
          width: "100%",
          boxShadow: "0 20px 60px rgba(0,0,0,0.45)",
          position: "relative",
          zIndex: 5,
          textAlign: "left"
        }}
      >
        {/* Brand Logo Header */}
        <div style={{ textAlign: "center", marginBottom: 24, cursor: "pointer" }} onClick={() => navigate("/")}>
          <img src="/logo-white.png" alt="Talentera — The Era of Talent Begins Here" style={{ height: 40, width: "auto" }} />
        </div>

        {/* Title & Subtitle */}
        <h2
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 800,
            fontSize: 22,
            color: "#FAF7F0",
            textAlign: "center",
            marginBottom: 6,
            letterSpacing: "-0.01em"
          }}
        >
          {inviteToken ? "Activate your profile" : "Start your verification journey"}
        </h2>
        <p style={{ fontSize: 13, color: "rgba(255,255,255,0.55)", textAlign: "center", marginBottom: 24 }}>
          {inviteToken
            ? invite
              ? `${invite.academyName} added you to Talentera. Set a password to continue.`
              : "Loading your invite..."
            : "Create your account or log in to begin."}
        </p>

        {/* Invite banner */}
        {inviteToken && invite && (
          <div
            style={{
              background: "rgba(229,168,46,0.12)",
              border: "1px solid rgba(229,168,46,0.35)",
              color: "#E5A82E",
              padding: "10px 14px",
              borderRadius: 8,
              fontSize: 12.5,
              marginBottom: 16,
              lineHeight: 1.5
            }}
          >
            Hi {invite.name}! Batch <strong>{invite.batchCode}</strong> · {invite.course}. Your identity verification (Stage 1) is still required after you log in - the academy has only vouched for your training record.
          </div>
        )}
        {inviteToken && inviteError && (
          <div
            style={{
              background: "rgba(248,113,113,0.1)",
              border: "1px solid rgba(248,113,113,0.3)",
              color: "#F87171",
              padding: 12,
              borderRadius: 8,
              fontSize: 13,
              marginBottom: 16
            }}
          >
            {inviteError} You can still <Link to="/register" style={{ color: "#F87171", textDecoration: "underline" }}>sign up normally</Link>.
          </div>
        )}

        {/* Tab Pill Switcher - hidden for an invite link: that path is signup-only */}
        {!inviteToken && (
        <div
          style={{
            display: "flex",
            gap: 4,
            background: "rgba(0,0,0,0.25)",
            padding: 4,
            borderRadius: 10,
            marginBottom: 20
          }}
        >
          <div
            onClick={() => {
              setAuthMode("login");
              setError("");
            }}
            style={{
              flex: 1,
              padding: "10px",
              textAlign: "center",
              cursor: "pointer",
              borderRadius: 7,
              fontWeight: 700,
              fontSize: 14,
              color: authMode === "login" ? "#FAF7F0" : "rgba(255,255,255,0.55)",
              background: authMode === "login" ? "#1A2F4D" : "transparent",
              transition: "all 0.2s"
            }}
          >
            Log in
          </div>
          <div
            onClick={() => {
              setAuthMode("signup");
              setError("");
            }}
            style={{
              flex: 1,
              padding: "10px",
              textAlign: "center",
              cursor: "pointer",
              borderRadius: 7,
              fontWeight: 700,
              fontSize: 14,
              color: authMode === "signup" ? "#FAF7F0" : "rgba(255,255,255,0.55)",
              background: authMode === "signup" ? "#1A2F4D" : "transparent",
              transition: "all 0.2s"
            }}
          >
            Sign up
          </div>
        </div>
        )}

        {/* Success Message */}
        {successMsg && (
          <div
            style={{
              background: "rgba(34,197,94,0.15)",
              border: "1px solid rgba(34,197,94,0.3)",
              color: "#4ADE80",
              padding: 12,
              borderRadius: 8,
              fontSize: 13,
              marginBottom: 14
            }}
          >
            {successMsg}
          </div>
        )}

        {/* Error Message */}
        {error && (
          <div
            style={{
              background: "rgba(248,113,113,0.1)",
              border: "1px solid rgba(248,113,113,0.3)",
              color: "#F87171",
              padding: 12,
              borderRadius: 8,
              fontSize: 13,
              marginBottom: 14
            }}
          >
            {error}
          </div>
        )}

        {/* Auth Form */}
        <form onSubmit={handleSubmit}>
          {/* EMAIL */}
          <div style={{ marginBottom: 16 }}>
            <label
              style={{
                display: "block",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "rgba(255,255,255,0.55)",
                marginBottom: 6
              }}
            >
              EMAIL
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              required
              readOnly={Boolean(inviteToken && invite)}
              style={{
                width: "100%",
                padding: "12px 14px",
                background: "rgba(0,0,0,0.3)",
                border: "1px solid rgba(255,255,255,0.12)",
                borderRadius: 10,
                color: inviteToken && invite ? "rgba(250,247,240,0.6)" : "#FAF7F0",
                fontFamily: "inherit",
                fontSize: 14,
                outline: "none",
                boxSizing: "border-box"
              }}
            />
          </div>

          {/* PASSWORD */}
          <div style={{ marginBottom: authMode === "signup" ? 16 : 20 }}>
            <label
              style={{
                display: "block",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "rgba(255,255,255,0.55)",
                marginBottom: 6
              }}
            >
              PASSWORD <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 400, color: "rgba(255,255,255,0.4)" }}>(min 6 chars)</span>
            </label>
            <PasswordField
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              placeholder="••••••••"
              required
              iconColor="rgba(255,255,255,0.65)"
              style={{
                width: "100%",
                padding: "12px 14px",
                background: "rgba(0,0,0,0.3)",
                border: "1px solid rgba(255,255,255,0.12)",
                borderRadius: 10,
                color: "#FAF7F0",
                fontFamily: "inherit",
                fontSize: 14,
                outline: "none",
                boxSizing: "border-box"
              }}
            />
            {authMode === "signup" && !inviteToken && (
              <div style={{ marginTop: 6, fontSize: 11.5, color: "rgba(255,255,255,0.5)", lineHeight: 1.5 }}>
                Already registered with this email as {candidateType === "experienced" ? "a Fresher" : "Experienced"}? Enter your
                existing password to add this profile to the same account{candidateType === "experienced" ? " - your details will be filled in for you" : ""}.
              </div>
            )}
          </div>

          {/* MOBILE (signup only) */}
          {authMode === "signup" && (
            <div style={{ marginBottom: 20 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "rgba(255,255,255,0.55)",
                  marginBottom: 6
                }}
              >
                MOBILE (10 DIGITS) <span style={{ color: "#E5A82E" }}>*</span>
              </label>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  background: "rgba(0,0,0,0.3)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: 10,
                  padding: "0 14px"
                }}
              >
                <span style={{ fontSize: 13, color: "rgba(255,255,255,0.5)" }}>+91</span>
                <input
                  type="tel"
                  required
                  maxLength={10}
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  placeholder="98765 43210"
                  style={{
                    flex: 1,
                    padding: "12px 0",
                    background: "transparent",
                    border: "none",
                    color: "#FAF7F0",
                    fontFamily: "inherit",
                    fontSize: 14,
                    outline: "none",
                    boxSizing: "border-box"
                  }}
                />
              </div>
            </div>
          )}

          {/* FRESHER / EXPERIENCED (signup only, not for academy invite links) */}
          {authMode === "signup" && !inviteToken && (
            <div style={{ marginBottom: 20 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "rgba(255,255,255,0.55)",
                  marginBottom: 6
                }}
              >
                I AM A <span style={{ color: "#E5A82E" }}>*</span>
              </label>
              <div style={{ display: "flex", gap: 10 }}>
                {[
                  { key: "fresher", title: "Fresher", sub: "New to RCM / Medical Coding" },
                  { key: "experienced", title: "Experienced", sub: "Experienced in RCM domain" }
                ].map((opt) => {
                  const selected = candidateType === opt.key;
                  const accent = opt.key === "experienced" ? "#34D399" : "#FBBF24";
                  const tint = opt.key === "experienced" ? "rgba(16,185,129,0.18)" : "rgba(251,191,36,0.16)";
                  return (
                    <div
                      key={opt.key}
                      role="radio"
                      aria-checked={selected}
                      tabIndex={0}
                      onClick={() => { setCandidateType(opt.key); setError(""); }}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setCandidateType(opt.key); setError(""); } }}
                      style={{
                        flex: 1,
                        padding: "12px 10px",
                        textAlign: "center",
                        cursor: "pointer",
                        borderRadius: 10,
                        border: selected ? `1.5px solid ${accent}` : "1px solid rgba(255,255,255,0.14)",
                        background: selected ? tint : "rgba(0,0,0,0.28)",
                        transition: "all 0.2s"
                      }}
                    >
                      <div style={{ fontWeight: 800, fontSize: 14, color: selected ? accent : "#FAF7F0" }}>
                        {selected ? "✓ " : ""}{opt.title}
                      </div>
                      <div style={{ fontSize: 11, color: "rgba(255,255,255,0.62)", marginTop: 3 }}>{opt.sub}</div>
                    </div>
                  );
                })}
              </div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.48)", marginTop: 6 }}>
                This decides your dashboard and verification steps. It can't be changed later.
              </div>
            </div>
          )}

          {/* SUBMIT BUTTON */}
          <button
            type="submit"
            disabled={submitting || (Boolean(inviteToken) && (inviteLoading || Boolean(inviteError)))}
            style={{
              width: "100%",
              padding: 14,
              background: isExpReg
                ? "linear-gradient(135deg, #6EE7B7 0%, #10B981 100%)"
                : "linear-gradient(135deg, #FDE047 0%, #F59E0B 100%)",
              color: isExpReg ? "#041A15" : "#0E296B",
              border: "none",
              borderRadius: 10,
              fontWeight: 800,
              fontSize: 15,
              cursor: "pointer",
              fontFamily: "inherit",
              marginTop: 4,
              transition: "all 0.2s",
              opacity: submitting || (inviteToken && (inviteLoading || inviteError)) ? 0.6 : 1,
            }}
          >
            {submitting
              ? "Processing..."
              : inviteToken
              ? inviteLoading
                ? "Loading invite..."
                : "Set Password & Activate →"
              : authMode === "signup"
              ? "Verify Email & Create Account →"
              : "Log In"}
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

        {authMode === "login" && (
          <>
            <p style={{ textAlign: "center", marginTop: 14 }}>
              <button type="button" onClick={openFp} style={{ background: "none", border: "none", padding: 0, color: "rgba(255,255,255,0.8)", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", textDecoration: "underline" }}>Forgot password?</button>
            </p>
            <ForgotPasswordModal
              open={showFp}
              onClose={() => setShowFp(false)}
              identifier={email}
              forgotPath="/auth/forgot-password"
              resetPath="/auth/reset-password"
              identKey="email"
              dark={true}
              onDone={() => { setPassword(""); setSuccessMsg("Password updated. Sign in with your new password."); }}
            />
          </>
        )}

        {/* Back to landing */}
        <div style={{ textAlign: "center", marginTop: 18 }}>
          <button
            type="button"
            onClick={() => navigate("/")}
            style={{
              background: "none",
              border: "none",
              color: "rgba(255,255,255,0.5)",
              fontSize: 12,
              cursor: "pointer",
              fontFamily: "inherit",
              textDecoration: "underline"
            }}
          >
            Back to landing
          </button>
        </div>
      </div>
    </div>
  );
}
