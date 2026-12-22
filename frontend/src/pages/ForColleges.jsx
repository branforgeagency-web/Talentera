import DemoOnly, { otpOptional } from "../components/DemoOnly.jsx";
import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import Footer from "../components/Footer.jsx";
import { Ic, useReveal, Head, Faq } from "../components/landing/lpKit.jsx";
import { DpHero, DashWindow, Kpi, Meter } from "../components/landing/dashKit.jsx";
import { useToast } from "../components/Toast.jsx";
import { safeJson } from "../utils/safeJson.js";

const COLLEGE_TYPES = [
  "Arts & Science",
  "Engineering & Technology",
  "Pharmacy",
  "Allied Health Sciences",
  "Nursing",
  "Medical",
  "Management & Commerce",
  "Polytechnic",
  "Autonomous University",
  "Other",
];

const REGLABEL = { display: "block", fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "rgba(255,255,255,0.65)", marginBottom: 6 };
const REGINPUT = { width: "100%", padding: "11px 14px", background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 10, color: "#FAF7F0", fontFamily: "inherit", fontSize: 13.5, outline: "none", boxSizing: "border-box" };

const MODULES = [
  { icon: "building", title: "College Profile", text: "Your institution, departments and placement officers in one verified profile." },
  { icon: "chart", title: "Placement KPI Dashboard", text: "Enrolled, assessed, interviewed and placed students, with package ranges, on one screen." },
  { icon: "users", title: "Students Directory", text: "Search every student, open their profile and follow their verification progress." },
  { icon: "sheet", title: "Add Students", text: "Upload entire rosters from CSV or Excel in 1 click, or add a single student. Duplicates are caught and IDs are issued automatically." },
  { icon: "layers", title: "Library", text: "Curated modules for Medical Coding, Medical Billing and AR Calling, plus training and certifications." },
  { icon: "award", title: "Talentera Assessments", text: "Proctored assessments, chart audits and mock interviews that give employers proof of skill." },
  { icon: "briefcase", title: "Placements & Drives", text: "Run corporate drives, track interviews and keep offer letters in one place." },
  { icon: "doc", title: "NAAC & NBA Reports", text: "Verified placement logs, package distributions and department percentages, ready for accreditation." },
];

const PIPELINE = [
  { step: "01", icon: "sheet", title: "Roster Enrollment", desc: "Placement Cell registers institution and uploads graduating batch via Excel or manual entry." },
  { step: "02", icon: "target", title: "Domain Selection", desc: "Students build verified profiles and specialize in Medical Coding, Billing, or AR Calling." },
  { step: "03", icon: "shield", title: "Proctored Assessments", desc: "Candidates complete AAPC/AHIMA verification, coding chart audits, and mock interview simulations." },
  { step: "04", icon: "briefcase", title: "Corporate Drives & Offers", desc: "200+ healthcare employers interview pre-verified talent, issue offers, and dispatch joining letters." },
];

export default function ForColleges() {
  const navigate = useNavigate();
  const toast = useToast();

  const [authMode, setAuthMode] = useState("login"); // "login" | "register"
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Login form state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Register form state
  // Registration only collects the essentials (college name, email, mobile, OTP, password).
  // Type, affiliation, city, state, placement head etc. are filled in the College Profile tab after login.
  const [regData, setRegData] = useState({
    name: "",
    placementOfficerEmail: "",
    placementOfficerMobile: "",
    otp: "",
    password: "",
    confirmPassword: "",
  });
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [testingBypass, setTestingBypass] = useState(false);
  useEffect(() => {
    let live = true;
    otpOptional().then((v) => live && setTestingBypass(v));
    return () => { live = false; };
  }, []);

  async function handleSendOtp() {
    setError("");
    const email = regData.placementOfficerEmail.trim().toLowerCase();
    if (!email || !email.includes("@")) {
      setError("Enter a valid placement email first, then click Send OTP.");
      return;
    }
    setSendingOtp(true);
    try {
      const res = await fetch("/api/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.message || "Could not send OTP.");
      setOtpSent(true);
      toast(`OTP sent to ${email}`, "✓");
    } catch (err) {
      setError(err.message);
      toast(err.message, "!");
    } finally {
      setSendingOtp(false);
    }
  }

  const updateRegField = (k, v) => setRegData((prev) => ({ ...prev, [k]: v }));

  // Handle Login
  async function handleLogin(e) {
    if (e) e.preventDefault();
    setError("");

    const cleanEmail = loginEmail.trim().toLowerCase();
    if (!cleanEmail || !loginPassword) {
      setError("Please enter your placement officer email and password.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/college/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail, password: loginPassword }),
      });

      const data = await safeJson(res);
      if (!res.ok) {
        throw new Error(data.message || "Failed to log in.");
      }

      localStorage.setItem("talentera_college_token", data.token);
      localStorage.setItem("talentera_college_info", JSON.stringify(data.college));
      toast(`Welcome back, ${data.college.placementOfficerName || data.college.name}!`, "✓");
      navigate("/college/dashboard");
    } catch (err) {
      setError(err.message);
      toast(err.message, "!");
    } finally {
      setLoading(false);
    }
  }

  // Handle Demo Login
  async function handleDemoLogin() {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/college/demo-login", { method: "POST" });
      const data = await safeJson(res);
      if (res.ok && data.token) {
        localStorage.setItem("talentera_college_token", data.token);
        localStorage.setItem("talentera_college_info", JSON.stringify(data.college));
        toast("Logged in as Demo Placement Officer", "✓");
        navigate("/college/dashboard");
      } else {
        const msg = data.message || "Demo college login failed.";
        setError(msg);
        toast(msg, "!");
      }
    } catch (err) {
      const msg = err.message || "Demo college login failed.";
      setError(msg);
      toast(msg, "!");
    } finally {
      setLoading(false);
    }
  }

  // Handle Register
  async function handleRegister(e) {
    if (e) e.preventDefault();
    setError("");

    if (!regData.name.trim()) {
      setError("Please provide your College / University name.");
      return;
    }

    if (!regData.placementOfficerEmail.trim()) {
      setError("Please provide your email.");
      return;
    }

    if (regData.placementOfficerMobile.replace(/\D/g, "").length !== 10) {
      setError("Enter your 10-digit mobile number.");
      return;
    }

    if (!testingBypass && (!otpSent || !/^\d{6}$/.test(regData.otp.trim()))) {
      setError("Click Send OTP and enter the 6-digit code sent to your email.");
      return;
    }

    if (regData.password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    if (regData.password !== regData.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const payload = {
        name: regData.name.trim(),
        placementOfficerEmail: regData.placementOfficerEmail.trim().toLowerCase(),
        placementOfficerMobile: regData.placementOfficerMobile.replace(/\D/g, ""),
        otp: regData.otp.trim(),
        password: regData.password,
      };

      const res = await fetch("/api/college/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await safeJson(res);
      if (!res.ok) {
        throw new Error(data.message || "Failed to register college.");
      }

      localStorage.setItem("talentera_college_token", data.token);
      localStorage.setItem("talentera_college_info", JSON.stringify(data.college));
      toast("Institutional onboarding completed! Welcome to Talentera Campus OS.", "✓");
      navigate("/college/dashboard");
    } catch (err) {
      setError(err.message);
      toast(err.message, "!");
    } finally {
      setLoading(false);
    }
  }

  // FAQ Accordion State
  const [openFaq, setOpenFaq] = useState(0);

  const faqs = [
    {
      q: "1. How does Talentera help college placement cells?",
      a: "Talentera provides an end-to-end institutional operating system connecting placement officers, academic departments, and graduating students directly with 200+ verified healthcare RCM employers. We enable 1-click batch Excel onboarding, domain skill matching, proctored assessments, and direct corporate interview drives."
    },
    {
      q: "2. Which student streams are eligible for US Healthcare RCM placements?",
      a: "Students from Life Sciences (Biotechnology, Microbiology, Biochemistry), Allied Health Sciences, Nursing, Pharmacy, Commerce (B.Com, BBA), and Computer Science/IT are eligible. Tracks are automatically matched: Life Sciences to Medical Coding, Commerce to Billing/AR, and CS/IT to RCM Systems."
    },
    {
      q: "3. Can we upload our entire student graduating roster at once?",
      a: "Yes. Our 1-Click Excel/CSV Bulk Onboarding parses hundreds of student records instantly, generates candidate profiles, and provisions verified login credentials for every enrolled student automatically."
    },
    {
      q: "4. Is there any registration fee for colleges or placement cells?",
      a: "No. Institutional registration, student batch enrollment, proctored assessments, and corporate matching on Talentera Campus OS are 100% free for educational institutions."
    },
    {
      q: "5. How do NAAC and NBA accreditation audits benefit from Talentera?",
      a: "Talentera automatically compiles verified placement records, salary distribution matrices (₹3 LPA - ₹6 LPA), domain-wise hiring logs, and employer offer letters for seamless submission during NAAC Criterion 5 and NBA audits."
    }
  ];

  const rootRef = useRef(null);
  useReveal(rootRef);
  const faqItems = faqs.map((f) => ({ ...f, q: f.q.replace(/^\d+\.\s*/, "") }));

  return (
    <div className="lp" ref={rootRef}>
      <DpHero
        theme="t-coll"
        active={3}
        pill="Talentera campus placement ecosystem"
        pillIcon="academy"
        title={<>Bridge your students to <em>US healthcare RCM</em> careers</>}
        sub="One placement portal for your colleges, your departments and your graduating batch."
        desc="Empower Life Sciences, Allied Health, Commerce & IT graduates with structured RCM domain pathways, proctored assessments, and direct campus-to-corporate hiring drives with 200+ healthcare employers."
        ctas={[
          { label: "Access placement portal", href: "#college-portal-auth" },
          { label: "See the 8 modules", href: "#why-colleges", kind: "line" },
        ]}
        stats={[
          { value: "200+", label: "Verified RCM employers" },
          { value: "1-click", label: "Excel roster upload" },
          { value: "NAAC / NBA", label: "Audit-ready reports" },
        ]}
        visual={
          <DashWindow
            title="talentera.in / college"
            brand={"College OS \u00B7 Placement"}
            active={1}
            items={[
              { icon: "building", label: "College Profile" },
              { icon: "chart", label: "Placement KPI" },
              { icon: "users", label: "Students" },
              { icon: "sheet", label: "Add Students" },
              { icon: "layers", label: "Library" },
              { icon: "award", label: "Assessments" },
              { icon: "briefcase", label: "Placements" },
              { icon: "doc", label: "NAAC & NBA" },
            ]}
          >
            <div className="dpw-head"><div><h4>Placement KPI Dashboard</h4><small>Sample view, graduating batch</small></div><span className="dpw-chip ok">Verified</span></div>
            <div className="dpw-grid c3">
              <Kpi label="Students enrolled" value="240" />
              <Kpi label="Assessments cleared" value="168" tone="blue" />
              <Kpi label="Offers issued" value="96" tone="green" />
            </div>
            <div className="dpw-block">
              <div className="dpw-label">Placement progress</div>
              <Meter label="Assessed" value="70%" pct={70} />
              <Meter label="Placed" value="40%" pct={40} />
              <Meter label={"Package range \u20B93.2 - \u20B96 LPA"} value="Offers" pct={55} />
            </div>
          </DashWindow>
        }
      />

      {/* EMBEDDED AUTH SECTION (LOGIN & REGISTER) */}
      <section id="college-portal-auth" className="lp-section lp-alt">
        <div className="lp-wrap" style={{ display: "flex", justifyContent: "center" }}>
        <div
          style={{
            width: "100%",
            maxWidth: authMode === "login" ? 460 : 660,
            background: "linear-gradient(135deg, #0A1F3D 0%, #1A2F4D 100%)",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: 20,
            padding: "36px 36px",
            boxShadow: "0 25px 60px rgba(0,0,0,0.6)",
            transition: "max-width 0.3s ease",
          }}
        >
          {/* Header Brand */}
          <div style={{ textAlign: "center", marginBottom: 20 }}>
            <div style={{ cursor: "pointer", display: "inline-block", marginBottom: 12 }} onClick={() => navigate("/")}>
              <img src="/logo-white.png" alt="Talentera" style={{ height: 38, width: "auto" }} />
            </div>
            <div
              style={{
                color: "#E5A82E",
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
              }}
            >
              COLLEGE PLACEMENT PORTAL
            </div>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontWeight: 800,
                fontSize: 21,
                color: "#FAF7F0",
                margin: "6px 0 4px",
              }}
            >
              {authMode === "login" ? "Placement Cell Sign In" : "Register Your College Cell"}
            </h2>
            <p style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", margin: 0 }}>
              {authMode === "login"
                ? "Access student batches, proctored exams, and corporate placement drives."
                : "Join the Talentera network to empower your graduates with RCM careers."}
            </p>
          </div>

          {/* Pill Tab Switcher */}
          <div
            style={{
              display: "flex",
              gap: 4,
              background: "rgba(0,0,0,0.3)",
              padding: 4,
              borderRadius: 10,
              marginBottom: 22,
            }}
          >
            <div
              onClick={() => {
                setAuthMode("login");
                setError("");
              }}
              style={{
                flex: 1,
                padding: "9px",
                textAlign: "center",
                cursor: "pointer",
                borderRadius: 8,
                fontWeight: 700,
                fontSize: 13.5,
                color: authMode === "login" ? "#FAF7F0" : "rgba(255,255,255,0.5)",
                background: authMode === "login" ? "#1A2F4D" : "transparent",
                transition: "all 0.2s",
                boxShadow: authMode === "login" ? "0 2px 6px rgba(0,0,0,0.3)" : "none",
              }}
            >
              <i className="fa-solid fa-right-to-bracket" style={{ marginRight: 6 }}></i> Log In
            </div>
            <div
              onClick={() => {
                setAuthMode("register");
                setError("");
              }}
              style={{
                flex: 1,
                padding: "9px",
                textAlign: "center",
                cursor: "pointer",
                borderRadius: 8,
                fontWeight: 700,
                fontSize: 13.5,
                color: authMode === "register" ? "#FAF7F0" : "rgba(255,255,255,0.5)",
                background: authMode === "register" ? "#1A2F4D" : "transparent",
                transition: "all 0.2s",
                boxShadow: authMode === "register" ? "0 2px 6px rgba(0,0,0,0.3)" : "none",
              }}
            >
              <i className="fa-solid fa-graduation-cap" style={{ marginRight: 6 }}></i> Register College
            </div>
          </div>

          {/* Error Banner */}
          {error && (
            <div
              style={{
                background: "rgba(248,113,113,0.1)",
                border: "1px solid rgba(248,113,113,0.3)",
                color: "#F87171",
                padding: "11px 14px",
                borderRadius: 8,
                fontSize: 13,
                marginBottom: 16,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <i className="fa-solid fa-triangle-exclamation"></i>
              <span>{error}</span>
            </div>
          )}

          {/* TAB 1: LOGIN FORM */}
          {authMode === "login" ? (
            <form onSubmit={handleLogin}>
              <div style={{ marginBottom: 16 }}>
                <label
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: "rgba(255,255,255,0.65)",
                    marginBottom: 6,
                  }}
                >
                  PLACEMENT OFFICER EMAIL <span style={{ color: "#F87171" }}>*</span>
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="placement@college.edu.in"
                  style={{
                    width: "100%",
                    padding: "12px 14px",
                    background: "rgba(0,0,0,0.3)",
                    border: "1px solid rgba(255,255,255,0.15)",
                    borderRadius: 10,
                    color: "#FAF7F0",
                    fontFamily: "inherit",
                    fontSize: 14,
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <div style={{ marginBottom: 20 }}>
                <label
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: "rgba(255,255,255,0.65)",
                    marginBottom: 6,
                  }}
                >
                  PASSWORD <span style={{ color: "#F87171" }}>*</span>
                </label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  style={{
                    width: "100%",
                    padding: "12px 14px",
                    background: "rgba(0,0,0,0.3)",
                    border: "1px solid rgba(255,255,255,0.15)",
                    borderRadius: 10,
                    color: "#FAF7F0",
                    fontFamily: "inherit",
                    fontSize: 14,
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                style={{
                  width: "100%",
                  padding: "13px",
                  background: "#E5A82E",
                  color: "#0A1F3D",
                  border: "none",
                  borderRadius: 10,
                  fontWeight: 800,
                  fontSize: 14.5,
                  cursor: loading ? "not-allowed" : "pointer",
                  fontFamily: "inherit",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                {loading ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin"></i> Authenticating…
                  </>
                ) : (
                  <>
                    Sign In to Dashboard <i className="fa-solid fa-arrow-right"></i>
                  </>
                )}
              </button>

            </form>
          ) : (
            /* TAB 2: REGISTER FORM */
            <form onSubmit={handleRegister} autoComplete="off">
              <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 14, marginBottom: 14 }}>
                <div>
                  <label style={REGLABEL}>
                    COLLEGE / UNIVERSITY NAME <span style={{ color: "#F87171" }}>*</span>
                  </label>
                  <input
                    type="text"
                    name="college-org-name"
                    autoComplete="off"
                    required
                    value={regData.name}
                    onChange={(e) => updateRegField("name", e.target.value)}
                    placeholder="e.g. PSG College of Technology"
                    style={REGINPUT}
                  />
                </div>

                <div>
                  <label style={REGLABEL}>
                    EMAIL ID <span style={{ color: "#F87171" }}>*</span>
                  </label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      type="email"
                      name="college-contact-email"
                      autoComplete="off"
                      required
                      value={regData.placementOfficerEmail}
                      onChange={(e) => { updateRegField("placementOfficerEmail", e.target.value); if (otpSent) { setOtpSent(false); updateRegField("otp", ""); } }}
                      placeholder="placement@college.edu.in"
                      style={{ ...REGINPUT, flex: 1 }}
                    />
                    <button
                      type="button"
                      onClick={handleSendOtp}
                      disabled={sendingOtp}
                      style={{ padding: "0 16px", background: "rgba(229,168,46,0.15)", color: "#E5A82E", border: "1px solid rgba(229,168,46,0.5)", borderRadius: 10, fontWeight: 800, fontSize: 12.5, cursor: sendingOtp ? "not-allowed" : "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}
                    >
                      {sendingOtp ? "Sending…" : otpSent ? "Resend OTP" : "Send OTP"}
                    </button>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <label style={REGLABEL}>
                      MOBILE NUMBER <span style={{ color: "#F87171" }}>*</span>
                    </label>
                    <input
                      type="text"
                      name="college-contact-mobile-number"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={10}
                      required
                      value={regData.placementOfficerMobile}
                      onChange={(e) => updateRegField("placementOfficerMobile", e.target.value.replace(/\D/g, "").slice(0, 10))}
                      placeholder="10-digit mobile number"
                      style={REGINPUT}
                    />
                  </div>
                  <div>
                    <label style={REGLABEL}>
                      EMAIL OTP {testingBypass ? <span style={{ color: "#93C5FD", fontWeight: 600, fontSize: 10 }}>(Optional · Testing)</span> : <span style={{ color: "#F87171" }}>*</span>}
                    </label>
                    <input
                      type="text"
                      name="college-email-otp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required={!testingBypass}
                      disabled={!testingBypass && !otpSent}
                      value={regData.otp}
                      onChange={(e) => updateRegField("otp", e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder={testingBypass ? "Optional in testing" : otpSent ? "6-digit code" : "Click Send OTP first"}
                      style={{ ...REGINPUT, opacity: testingBypass || otpSent ? 1 : 0.6 }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <label style={REGLABEL}>
                      CREATE PASSWORD <span style={{ color: "#F87171" }}>*</span>
                    </label>
                    <input
                      type="password"
                      name="college-new-password"
                      autoComplete="new-password"
                      required
                      value={regData.password}
                      onChange={(e) => updateRegField("password", e.target.value)}
                      placeholder="Min 6 chars"
                      style={REGINPUT}
                    />
                  </div>
                  <div>
                    <label style={REGLABEL}>
                      CONFIRM PASSWORD <span style={{ color: "#F87171" }}>*</span>
                    </label>
                    <input
                      type="password"
                      name="college-confirm-password"
                      autoComplete="new-password"
                      required
                      value={regData.confirmPassword}
                      onChange={(e) => updateRegField("confirmPassword", e.target.value)}
                      placeholder="Repeat password"
                      style={REGINPUT}
                    />
                  </div>
                </div>
                <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.55)", lineHeight: 1.5 }}>
                  College type, affiliation, city, state and placement head details are added inside your portal after you log in.
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                style={{
                  width: "100%",
                  padding: "13px",
                  background: "#E5A82E",
                  color: "#0A1F3D",
                  border: "none",
                  borderRadius: 10,
                  fontWeight: 800,
                  fontSize: 14.5,
                  cursor: loading ? "not-allowed" : "pointer",
                  fontFamily: "inherit",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                {loading ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin"></i> Registering Institution…
                  </>
                ) : (
                  <>
                    Complete Institutional Onboarding <i className="fa-solid fa-check"></i>
                  </>
                )}
              </button>
            </form>
          )}
              {/* Quick Demo Access */}
              <DemoOnly>
<div style={{ display: "flex", alignItems: "center", gap: 10, margin: "18px 0 12px" }}>
                <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.12)" }} />
                <span style={{ fontSize: 10, fontWeight: 800, color: "rgba(255,255,255,0.4)", letterSpacing: "0.08em" }}>OR</span>
                <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,0.12)" }} />
              </div>

              <button
                type="button"
                onClick={handleDemoLogin}
                style={{
                  width: "100%",
                  padding: "11px",
                  background: "rgba(229,168,46,0.12)",
                  color: "#E5A82E",
                  border: "1.5px dashed #E5A82E",
                  borderRadius: 10,
                  fontWeight: 800,
                  fontSize: 13,
                  cursor: "pointer",
                  fontFamily: "inherit",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <i className="fa-solid fa-bolt"></i> Instant Demo College Access (1-Click)
              </button>
</DemoOnly>
        </div>
        </div>
      </section>

      {/* why colleges */}
      <section id="why-colleges" className="lp-section">
        <div className="lp-wrap">
          <Head
            eyebrow="Inside the college dashboard"
            title="Eight modules, built for placement officers"
            lead="A complete end-to-end framework for placement officers, department heads and students."
          />
          <div className="dp-mods">
            {MODULES.map((m, i) => (
              <div className="dp-mod lp-rv" key={m.title} style={{ transitionDelay: `${(i % 4) * 70}ms` }}>
                <span className="n">{String(i + 1).padStart(2, "0")}</span>
                <div className="ic"><Ic n={m.icon} size={22} /></div>
                <h3>{m.title}</h3>
                <p>{m.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* pipeline */}
      <section className="lp-section lp-night lp-dark" id="how-it-works">
        <div className="lp-wrap">
          <Head
            eyebrow="Campus to corporate flow"
            title="How Talentera Campus OS powers placements"
            lead="A proven 4-stage pipeline that moves college students into corporate RCM professionals."
          />
          <div className="lp-g4">
            {PIPELINE.map((p, i) => (
              <div className="lp-feat lp-rv" key={p.title} style={{ transitionDelay: `${i * 80}ms` }}>
                <span className="tagline">Phase {p.step}</span>
                <div className="ico"><Ic n={p.icon} size={26} /></div>
                <h3>{p.title}</h3>
                <p>{p.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* stats band */}
      <section className="lp-stats">
        <div className="lp-wrap">
          <div className="lp-stats-grid four">
            <div><strong>{"\u20B93.2-6"}</strong><span>LPA campus packages</span></div>
            <div><strong>200+</strong><span>Verified RCM employers</span></div>
            <div><strong>1-click</strong><span>Excel roster upload</span></div>
            <div><strong>100%</strong><span>NAAC / NBA audit compliant</span></div>
          </div>
        </div>
      </section>

      <Faq
        id="faq"
        items={faqItems}
        open={openFaq}
        setOpen={setOpenFaq}
        eyebrow="Frequently asked questions"
        title="Placement cells ask, we answer"
        lead="What colleges want to know before they onboard."
      />

      <Footer />
    </div>
  );
}
