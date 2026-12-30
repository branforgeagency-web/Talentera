import DemoOnly, { otpOptional } from "../components/DemoOnly.jsx";
import React, { useState, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useCompanyAuth } from "../context/CompanyAuthContext.jsx";
import { startOtpWidget } from "../utils/msg91Widget.js";
import companyApi from "../api/companyClient";

function PasswordInput({ value, onChange, placeholder, required, minLength, autoFocus, autoComplete }) {
  const [visible, setVisible] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <input
        type={visible ? "text" : "password"}
        className="cauth-input"
        style={{ paddingRight: 44 }}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        required={required}
        minLength={minLength}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        title={visible ? "Hide password" : "Show password"}
        style={{
          position: "absolute",
          right: 10,
          top: "50%",
          transform: "translateY(-50%)",
          background: "transparent",
          border: "none",
          padding: 6,
          cursor: "pointer",
          color: visible ? "#1D4ED8" : "#64748B",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 6,
        }}
      >
        {visible ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
            <line x1="1" y1="1" x2="23" y2="23" />
          </svg>
        )}
      </button>
    </div>
  );
}

export default function CompanyRegister() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { register, login, demoLogin, company } = useCompanyAuth();

  const [activeTab, setActiveTab] = useState(searchParams.get("tab") === "login" ? "login" : "register");
  const rawSource = String(searchParams.get("source") || "").toLowerCase();
  const onboardingSource = rawSource === "pitch" ? "in_person_pitch" : rawSource === "outbound" ? "talentera_outbound" : "inbound_ads";
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Step 1: Registration details
  const [regName, setRegName] = useState("");
  const [regMobile, setRegMobile] = useState("");
  const [regCompany, setRegCompany] = useState("");
  const [regBranch, setRegBranch] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [otpToken, setOtpToken] = useState(null);
  const [testingBypass, setTestingBypass] = useState(false);
  useEffect(() => {
    let live = true;
    otpOptional().then((v) => live && setTestingBypass(v));
    return () => { live = false; };
  }, []);

  // Step 2: Password
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Login form state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Forgot password (OTP to the registered work email)
  const [showForgot, setShowForgot] = useState(false);
  const [fpStep, setFpStep] = useState(1); // 1 = enter email, 2 = enter code + new password
  const [fpEmail, setFpEmail] = useState("");
  const [fpCode, setFpCode] = useState("");
  const [fpPass, setFpPass] = useState("");
  const [fpPass2, setFpPass2] = useState("");
  const [fpBusy, setFpBusy] = useState(false);
  const [fpMsg, setFpMsg] = useState("");
  const [fpErr, setFpErr] = useState("");
  const [fpCooldown, setFpCooldown] = useState(0);
  useEffect(() => {
    if (fpCooldown <= 0) return undefined;
    const t = setTimeout(() => setFpCooldown((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [fpCooldown]);

  const maskEmail = (m) => {
    const [u, d] = String(m || "").split("@");
    if (!d) return m;
    return `${u.slice(0, 2)}${"*".repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}`;
  };

  // The registered email is taken from the sign-in form; no second entry. The code is sent straight away.
  const openForgot = () => {
    const em = loginEmail.trim().toLowerCase();
    if (!em || !em.includes("@")) {
      setError("Enter your registered work email above first, then click Forgot password.");
      return;
    }
    setError("");
    setResetDone(false);
    setShowForgot(true);
    setFpStep(1);
    setFpEmail(em);
    setFpCode("");
    setFpPass("");
    setFpPass2("");
    setFpMsg("");
    setFpErr("");
    sendResetCode(null, em);
  };

  const sendResetCode = async (e, emailOverride) => {
    if (e && e.preventDefault) e.preventDefault();
    const target = (emailOverride || fpEmail).trim().toLowerCase();
    setFpErr("");
    setFpMsg("");
    setFpBusy(true);
    try {
      // Keep the "sending" screen with its loader up for at least 3 seconds so it can be read.
      await Promise.all([
        companyApi.post("/company/auth/forgot-password", { email: target }),
        new Promise((r) => setTimeout(r, 3000)),
      ]);
      setFpMsg(`If an employer account exists for ${maskEmail(target)}, a 6-digit code has been sent to it. The code is valid for 10 minutes.`);
      setFpStep(2);
      setFpCooldown(30);
    } catch (err) {
      setFpErr(err.response?.data?.message || "Could not send the code. Please try again.");
    } finally {
      setFpBusy(false);
    }
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    setFpErr("");
    setFpMsg("");
    if (fpPass.length < 6) return setFpErr("Password must be at least 6 characters.");
    if (fpPass !== fpPass2) return setFpErr("The two passwords do not match.");
    setFpBusy(true);
    try {
      await companyApi.post("/company/auth/reset-password", { email: fpEmail.trim().toLowerCase(), otp: fpCode.trim(), newPassword: fpPass });
      setShowForgot(false);
      setLoginEmail(fpEmail.trim().toLowerCase());
      setLoginPassword("");
      setError("");
      setResetDone(true);
    } catch (err) {
      setFpErr(err.response?.data?.message || "Password reset failed. Please try again.");
    } finally {
      setFpBusy(false);
    }
  };
  const [resetDone, setResetDone] = useState(false);

  // If already logged in, offer quick jump to dashboard
  useEffect(() => {
    if (company && step !== 3) {
      navigate("/companies/dashboard", { replace: true }); // sends finished companies on to /companies/home
    }
  }, [company, navigate, step]);

  const handleStep1Submit = async (e) => {
    e.preventDefault();
    setError("");

    if (!regName.trim() || regName.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }

    if (!regMobile || !/^[6-9]\d{9}$/.test(regMobile)) {
      setError("Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.");
      return;
    }

    if (!regCompany.trim() || regCompany.trim().length < 2) {
      setError("Please enter your registered company name.");
      return;
    }

    if (!regBranch.trim()) {
      setError("Please enter the branch you are registering, for example Hyderabad.");
      return;
    }

    if (!regEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regEmail)) {
      setError("Please enter a valid work email address.");
      return;
    }

    if (testingBypass) {
      setOtpToken(null);
      setStep(2);
      return;
    }

    setSubmitting(true);
    try {
      const accessToken = await startOtpWidget(regEmail, {
        email: regEmail,
        title: "Company Account Verification",
        submitLabel: "Verify & Continue →",
      });
      setOtpToken(accessToken);
      setStep(2);
    } catch (err) {
      setError(err.message || "OTP verification failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStep2Submit = async (e) => {
    e.preventDefault();
    setError("");

    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match. Please re-enter.");
      return;
    }

    setSubmitting(true);
    try {
      const data = await register(
        regName.trim(),
        regMobile.trim(),
        regCompany.trim(),
        regEmail.trim().toLowerCase(),
        password,
        otpToken,
        { onboardingSource, branchName: regBranch.trim() }
      );

      if (data?.token) {
        localStorage.setItem("talentera_company_token", data.token);
        localStorage.setItem("talentera_company_info", JSON.stringify(data.company));
      }

      setStep(3);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Registration failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(loginEmail.trim().toLowerCase(), loginPassword);
      navigate("/companies/dashboard");
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Invalid work email or password.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setError("");
    setSubmitting(true);
    try {
      await demoLogin();
      navigate("/companies/dashboard");
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Demo employer login failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: "var(--cream)" }}>
      <div className="cauth-shell">
        {/* LEFT PANEL — BRAND BANNER */}
        <div className="cauth-brand">
          <div className="cauth-brand-inner">
            {/* Logo */}
            <div className="cauth-brand-logo" onClick={() => navigate("/")} style={{ cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4, marginBottom: 36 }}>
              <img src="/logo-white.png" alt="Talentera — The Era of Talent Begins Here" style={{ height: 38, width: "auto" }} />
              <div className="cauth-brand-tagline" style={{ fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: 9, letterSpacing: "0.14em", color: "var(--gold)", marginTop: 2 }}>
                COMPANY HIRING PORTAL
              </div>
            </div>

            {/* Eyebrow */}
            <div className="cauth-brand-eyebrow">
              <span className="cauth-brand-dot" />
              <span>THE ERA OF TALENT</span>
            </div>

            {/* Headline */}
            <h1 className="cauth-brand-title" style={{ color: "#FFFFFF" }}>
              Hire RCM talent that's <br />
              <em style={{ color: "var(--gold)", fontStyle: "italic" }}>actually verified.</em>
            </h1>

            {/* Subtext */}
            <p className="cauth-brand-sub" style={{ color: "rgba(241, 245, 249, 0.92)" }}>
              5 hand-curated, specialty-precise verified candidates — in 24 hours. Pay only when you hire.
            </p>

            {/* Bullets */}
            <ul className="cauth-brand-bullets">
              <li>
                <span className="cauth-brand-check">✓</span>
                <span>12,480+ verified candidates</span>
              </li>
              <li>
                <span className="cauth-brand-check">✓</span>
                <span>14-day average time-to-hire</span>
              </li>
              <li>
                <span className="cauth-brand-check">✓</span>
                <span>4-layer verification (KYC + cert + assessment + video)</span>
              </li>
              <li>
                <span className="cauth-brand-check">✓</span>
                <span>Cross-company verified backgrounds</span>
              </li>
              <li>
                <span className="cauth-brand-check">✓</span>
                <span>Pay only when you hire — no registration or setup fees</span>
              </li>
              <li>
                <span className="cauth-brand-check">✓</span>
                <span>90-day free replacement guarantee</span>
              </li>
            </ul>

            {/* Login benefits */}
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", color: "var(--gold)", margin: "0 0 4px" }}>
              WHAT YOU GET AFTER LOGIN
            </div>
            <ul className="cauth-brand-bullets">
              <li>
                <span className="cauth-brand-check">✓</span>
                <span>Verified candidate shortlists delivered within 24 hours</span>
              </li>
              <li>
                <span className="cauth-brand-check">✓</span>
                <span>Post jobs and track every applicant from one dashboard</span>
              </li>
              <li>
                <span className="cauth-brand-check">✓</span>
                <span>Candidate scorecards with assessment, video and live chart results</span>
              </li>
              <li>
                <span className="cauth-brand-check">✓</span>
                <span>Schedule interviews and share feedback directly with candidates</span>
              </li>
              <li>
                <span className="cauth-brand-check">✓</span>
                <span>A dedicated Talentera hiring support team</span>
              </li>
            </ul>

            {/* Quote Card */}
            <div className="cauth-brand-quote">
              "We filled 12 ED Coder seats in 14 days — would've taken our team 60 days the old way."
              <div className="cauth-brand-quote-meta">— Director, Talent Acquisition · 800+ coders</div>
            </div>

            {/* Back Links */}
            <div style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
              <Link to="/companies" className="cauth-brand-back">
                ← Back to For Companies
              </Link>
              <Link to="/" className="cauth-brand-back" style={{ opacity: 0.75 }}>
                ← Talentera Home
              </Link>
            </div>
          </div>
        </div>

        {/* RIGHT PANEL — AUTH FORM SIDE */}
        <div className="cauth-form-side">
          <div className="cauth-form-shell">
            {/* Tabs Selector */}
            <div className="cauth-tabs">
              <button
                type="button"
                className={`cauth-tab ${activeTab === "register" ? "active" : ""}`}
                onClick={() => {
                  setActiveTab("register");
                  setError("");
                }}
              >
                Register
              </button>
              <button
                type="button"
                className={`cauth-tab ${activeTab === "login" ? "active" : ""}`}
                onClick={() => {
                  setActiveTab("login");
                  setError("");
                }}
              >
                Login
              </button>
            </div>

            {activeTab === "register" ? (
              /* REGISTRATION WIZARD */
              step === 1 ? (
                <form onSubmit={handleStep1Submit}>
                  <div className="cauth-step-eyebrow">STEP 1 OF 3 · YOUR DETAILS</div>
                  <h2 className="cauth-form-title">Create your hiring account</h2>
                  <p className="cauth-form-sub">
                    Free to register, pay only when you hire. Takes 90 seconds.
                  </p>

                  {error && (
                    <div
                      style={{
                        background: "#FEF2F2",
                        border: "1px solid #FECACA",
                        color: "#B91C1C",
                        padding: "10px 14px",
                        borderRadius: 8,
                        fontSize: 13,
                        marginBottom: 18,
                        lineHeight: 1.4,
                      }}
                    >
                      {error}
                    </div>
                  )}

                  {/* Name */}
                  <div className="cauth-field">
                    <label className="cauth-label">YOUR NAME</label>
                    <input
                      type="text"
                      className="cauth-input"
                      placeholder="e.g. Anita Reddy"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      required
                      autoFocus
                    />
                  </div>

                  {/* Mobile */}
                  <div className="cauth-field">
                    <label className="cauth-label">MOBILE NUMBER</label>
                    <div className="cauth-input-prefix-wrap">
                      <span className="cauth-input-prefix">+91</span>
                      <input
                        type="tel"
                        className="cauth-input"
                        placeholder="10-digit mobile"
                        maxLength={10}
                        value={regMobile}
                        onChange={(e) => setRegMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
                        required
                      />
                    </div>
                  </div>

                  {/* Company Name */}
                  <div className="cauth-field">
                    <label className="cauth-label">COMPANY NAME</label>
                    <input
                      type="text"
                      className="cauth-input"
                      placeholder="e.g. Acme Healthcare Pvt Ltd"
                      value={regCompany}
                      onChange={(e) => setRegCompany(e.target.value)}
                      required
                    />
                  </div>

                  <div className="cauth-field">
                    <label className="cauth-label" htmlFor="reg-branch">BRANCH</label>
                    <input id="reg-branch" type="text" className="cauth-input" placeholder="e.g. Hyderabad" value={regBranch} maxLength={80} onChange={(e) => setRegBranch(e.target.value)} required />
                    <div style={{ fontSize: 12, color: "#64748B", marginTop: 5 }}>Each branch registers separately and has its own admin login.</div>
                  </div>

                  {/* Work Email */}
                  <div className="cauth-field">
                    <label className="cauth-label">WORK EMAIL</label>
                    <input
                      type="email"
                      className="cauth-input"
                      placeholder="anita@acme.com"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      required
                    />
                  </div>

                  <button type="submit" className="cauth-btn" disabled={submitting}>
                    {submitting ? "Sending OTP…" : testingBypass ? "Continue →" : "Send OTP →"}
                  </button>

                  <div style={{ textAlign: "center", marginTop: 18, fontSize: 13, color: "#64748B" }}>
                    Already have an account?{" "}
                    <span
                      style={{ color: "var(--gold)", fontWeight: 700, cursor: "pointer" }}
                      onClick={() => {
                        setActiveTab("login");
                        setError("");
                      }}
                    >
                      Login here
                    </span>
                  </div>
                </form>
              ) : step === 2 ? (
                <form onSubmit={handleStep2Submit}>
                  <div className="cauth-step-eyebrow">STEP 2 OF 3 · SECURITY</div>
                  <h2 className="cauth-form-title">Set account password</h2>
                  <p className="cauth-form-sub">
                    {otpToken ? "Work email verified!" : "Testing mode — email OTP bypassed."} Create a secure password for{" "}
                    <strong style={{ color: "var(--navy)" }}>{regCompany}</strong>.
                  </p>

                  {error && (
                    <div
                      style={{
                        background: "#FEF2F2",
                        border: "1px solid #FECACA",
                        color: "#B91C1C",
                        padding: "10px 14px",
                        borderRadius: 8,
                        fontSize: 13,
                        marginBottom: 18,
                        lineHeight: 1.4,
                      }}
                    >
                      {error}
                    </div>
                  )}

                  <div
                    style={{
                      background: "#F0FDF4",
                      border: "1px solid #BBF7D0",
                      borderRadius: 10,
                      padding: "12px 16px",
                      marginBottom: 18,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ color: "#16A34A", fontSize: 16, fontWeight: 800 }}>✓</span>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: "#166534", textTransform: "uppercase" }}>
                          {otpToken ? "Verified Work Email" : "Work Email"}
                        </div>
                        <div style={{ fontSize: 13, color: "#15803D", fontWeight: 700 }}>{regEmail}</div>
                      </div>
                    </div>
                    <span style={{ fontSize: 11, background: "#DCFCE7", color: "#15803D", padding: "3px 8px", borderRadius: 6, fontWeight: 700 }}>
                      {otpToken ? "OTP Verified" : "Testing Mode"}
                    </span>
                  </div>

                  {/* Password */}
                  <div className="cauth-field">
                    <label className="cauth-label">CREATE PASSWORD</label>
                    <PasswordInput
                      placeholder="At least 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={6}
                      autoFocus
                      autoComplete="new-password"
                    />
                  </div>

                  {/* Confirm Password */}
                  <div className="cauth-field">
                    <label className="cauth-label">CONFIRM PASSWORD</label>
                    <PasswordInput
                      placeholder="Re-enter your password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={6}
                      autoComplete="new-password"
                    />
                  </div>

                  <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setStep(1);
                        setError("");
                      }}
                      style={{
                        padding: "14px 20px",
                        background: "#F1F5F9",
                        border: "1px solid #E2E8F0",
                        borderRadius: 10,
                        fontWeight: 700,
                        fontSize: 14,
                        color: "var(--navy)",
                        cursor: "pointer",
                      }}
                    >
                      ← Back
                    </button>
                    <button
                      type="submit"
                      className="cauth-btn"
                      style={{ flex: 1, marginTop: 0 }}
                      disabled={submitting}
                    >
                      {submitting ? "Creating account…" : "Complete Registration →"}
                    </button>
                  </div>
                </form>
              ) : (
                /* STEP 3 - SUCCESS STATE */
                <div style={{ textAlign: "center", padding: "20px 0" }}>
                  <div
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: "50%",
                      background: "#DCFCE7",
                      color: "#16A34A",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 32,
                      marginBottom: 16,
                    }}
                  >
                    ✓
                  </div>
                  <div className="cauth-step-eyebrow">STEP 3 OF 3 · ACCOUNT READY</div>
                  <h2 className="cauth-form-title">Hiring Account Created!</h2>
                  <p className="cauth-form-sub" style={{ maxWidth: 420, margin: "0 auto 24px" }}>
                    Welcome aboard, <strong style={{ color: "var(--navy)" }}>{regName}</strong>! Your account for{" "}
                    <strong style={{ color: "var(--gold)" }}>{regCompany}</strong> has been registered. Our team will now complete your company profile and email it to you for approval.
                  </p>

                  <button
                    type="button"
                    onClick={() => navigate("/companies/dashboard")}
                    className="cauth-btn"
                    style={{
                      background: "linear-gradient(135deg, var(--gold) 0%, var(--gold-bright) 100%)",
                      color: "var(--navy)",
                      fontSize: 16,
                    }}
                  >
                    Continue →
                  </button>
                </div>
              )
            ) : (
              /* LOGIN TAB FORM */
              <form onSubmit={handleLoginSubmit}>
                <div className="cauth-step-eyebrow">EMPLOYER PORTAL</div>
                <h2 className="cauth-form-title">Welcome back</h2>
                <p className="cauth-form-sub">
                  Sign in to access your candidate pipeline and active requirements.
                </p>

                {resetDone && (
                  <div style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", color: "#166534", padding: "10px 14px", borderRadius: 8, fontSize: 13, marginBottom: 18, lineHeight: 1.4 }}>
                    Password updated. Sign in with your new password.
                  </div>
                )}

                {error && (
                  <div
                    style={{
                      background: "#FEF2F2",
                      border: "1px solid #FECACA",
                      color: "#B91C1C",
                      padding: "10px 14px",
                      borderRadius: 8,
                      fontSize: 13,
                      marginBottom: 18,
                      lineHeight: 1.4,
                    }}
                  >
                    {error}
                  </div>
                )}

                {/* Email */}
                <div className="cauth-field">
                  <label className="cauth-label">WORK EMAIL</label>
                  <input
                    type="email"
                    className="cauth-input"
                    placeholder="anita@acme.com"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    required
                    autoFocus
                  />
                </div>

                {/* Password */}
                <div className="cauth-field">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <label className="cauth-label">PASSWORD</label>
                    <button type="button" onClick={openForgot} style={{ background: "none", border: "none", padding: 0, color: "var(--gold)", fontWeight: 700, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>
                      Forgot password?
                    </button>
                  </div>
                  <PasswordInput
                    placeholder="••••••••"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                  />
                </div>

                <button type="submit" className="cauth-btn" disabled={submitting}>
                  {submitting ? "Signing In…" : "Sign in to Portal →"}
                </button>

                <DemoOnly>
<div style={{ display: "flex", alignItems: "center", gap: 10, margin: "16px 0 12px" }}>
                  <div style={{ flex: 1, height: 1, background: "#E2E8F0" }} />
                  <span style={{ fontSize: 11, fontWeight: 800, color: "#94A3B8", letterSpacing: "0.08em" }}>OR</span>
                  <div style={{ flex: 1, height: 1, background: "#E2E8F0" }} />
                </div>

                <button
                  type="button"
                  onClick={handleDemoLogin}
                  disabled={submitting}
                  style={{
                    width: "100%",
                    padding: "13px",
                    background: "rgba(10,31,61,0.06)",
                    color: "var(--navy)",
                    fontSize: 13,
                    fontWeight: 800,
                    borderRadius: 10,
                    border: "1.5px dashed var(--navy)",
                    cursor: submitting ? "not-allowed" : "pointer",
                    fontFamily: "inherit",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    opacity: submitting ? 0.6 : 1,
                  }}
                  title="1-Click Instant Demo Access as Verified Employer (Access RCM Solutions)"
                >
                  ⚡ Quick Demo Employer Login →
                </button>
</DemoOnly>

                <div style={{ textAlign: "center", marginTop: 18, fontSize: 13, color: "#64748B" }}>
                  Don't have an account yet?{" "}
                  <span
                    style={{ color: "var(--gold)", fontWeight: 700, cursor: "pointer" }}
                    onClick={() => {
                      setActiveTab("register");
                      setError("");
                    }}
                  >
                    Register here
                  </span>
                </div>
              </form>
            )}

          </div>
        </div>
      </div>

      {showForgot && (
        <div onClick={() => setShowForgot(false)} style={{ position: "fixed", inset: 0, background: "rgba(10,31,61,0.6)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: 420, padding: 28, boxShadow: "0 24px 60px rgba(0,0,0,0.3)" }}>
            <div className="cauth-step-eyebrow">EMPLOYER PORTAL</div>
            <h2 className="cauth-form-title" style={{ marginTop: 4 }}>Reset your password</h2>
            <p className="cauth-form-sub">
              {fpStep === 1
                ? "We are sending a 6-digit code to your registered work email."
                : `Enter the code sent to ${maskEmail(fpEmail)} and choose a new password.`}
            </p>
            {fpMsg && <div style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", color: "#166534", padding: "10px 14px", borderRadius: 8, fontSize: 13, marginBottom: 14, lineHeight: 1.4 }}>{fpMsg}</div>}
            {fpErr && <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", padding: "10px 14px", borderRadius: 8, fontSize: 13, marginBottom: 14, lineHeight: 1.4 }}>{fpErr}</div>}
            {fpStep === 1 ? (
              <div style={{ textAlign: "center", padding: "8px 0 4px" }}>
                {fpBusy && (
                  <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
                    <div style={{ width: 38, height: 38, borderRadius: "50%", border: "4px solid #E2E8F0", borderTopColor: "#E5A82E", animation: "fpSpin 0.9s linear infinite" }} />
                  </div>
                )}
                <style>{"@keyframes fpSpin { to { transform: rotate(360deg); } }"}</style>
                <div style={{ fontSize: 13.5, color: "#475569", marginBottom: 12 }}>
                  {fpBusy ? `Sending a code to ${maskEmail(fpEmail)}…` : `We could not send the code to ${maskEmail(fpEmail)}.`}
                </div>
                {!fpBusy && <button type="button" className="cauth-btn" onClick={() => sendResetCode()}>Try again →</button>}
              </div>
            ) : (
              <form onSubmit={resetPassword}>
                <div className="cauth-field">
                  <label className="cauth-label">6-DIGIT CODE</label>
                  <input type="text" inputMode="numeric" maxLength={6} className="cauth-input" placeholder="123456" value={fpCode} onChange={(e) => setFpCode(e.target.value.replace(/\D/g, ""))} required autoFocus />
                </div>
                <div className="cauth-field">
                  <label className="cauth-label">NEW PASSWORD</label>
                  <PasswordInput placeholder="At least 6 characters" value={fpPass} onChange={(e) => setFpPass(e.target.value)} required autoComplete="new-password" />
                </div>
                <div className="cauth-field">
                  <label className="cauth-label">CONFIRM NEW PASSWORD</label>
                  <PasswordInput placeholder="Re-enter the password" value={fpPass2} onChange={(e) => setFpPass2(e.target.value)} required autoComplete="new-password" />
                </div>
                <button type="submit" className="cauth-btn" disabled={fpBusy}>{fpBusy ? "Updating…" : "Update password →"}</button>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, fontSize: 12.5 }}>
                  <span />
                  <button type="button" disabled={fpCooldown > 0 || fpBusy} onClick={() => sendResetCode()} style={{ background: "none", border: "none", padding: 0, color: fpCooldown > 0 ? "#94A3B8" : "var(--gold)", fontWeight: 700, cursor: fpCooldown > 0 ? "default" : "pointer", fontFamily: "inherit" }}>
                    {fpCooldown > 0 ? `Resend code in ${fpCooldown}s` : "Resend code"}
                  </button>
                </div>
              </form>
            )}
            <div style={{ textAlign: "center", marginTop: 16 }}>
              <button type="button" onClick={() => setShowForgot(false)} style={{ background: "none", border: "none", color: "#64748B", fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>Back to sign in</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
