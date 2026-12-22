import DemoOnly, { otpOptional } from "../components/DemoOnly.jsx";
import React, { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import Footer from "../components/Footer.jsx";
import { startOtpWidget } from "../utils/msg91Widget.js";
import { safeJson } from "../utils/safeJson.js";
import { Ic, useReveal, Head, Faq } from "../components/landing/lpKit.jsx";
import { DpHero, DashWindow, Kpi, Rail } from "../components/landing/dashKit.jsx";

const STEPS = [
  { icon: "building", title: "Create your academy account", text: "Sign up with your email and mobile number and verify with a one-time code." },
  { icon: "sheet", title: "Upload your student batch", text: "Add your students from an Excel or CSV file instead of filling forms one by one." },
  { icon: "award", title: "Verify and assess", text: "Credentials are verified and students complete skill assessments, so employers see proof." },
  { icon: "briefcase", title: "Connect with employers", text: "Ready graduates are matched with verified hiring companies, and eligible placements earn your reward." },
];

export default function ForAcademies() {
  const navigate = useNavigate();
  const [authMode, setAuthMode] = useState("signup"); // "signup" | "login"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mobile, setMobile] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [testingBypass, setTestingBypass] = useState(false);

  useEffect(() => {
    let live = true;
    otpOptional().then((v) => live && setTestingBypass(v));
    return () => { live = false; };
  }, []);

  const handlePartnerAuth = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const cleanEmailStr = email.trim().toLowerCase();
    if (!cleanEmailStr || !cleanEmailStr.includes("@")) {
      setError("A valid email address is required.");
      setLoading(false);
      return;
    }

    try {
      if (authMode === "signup") {
        if (!password || password.length < 6) {
          throw new Error("Password must be at least 6 characters.");
        }
        const cleanMobile = mobile.replace(/\D/g, "").slice(-10);
        if (!cleanMobile || !/^[6-9]\d{9}$/.test(cleanMobile)) {
          throw new Error("Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.");
        }

        const accessToken = testingBypass
          ? null
          : await startOtpWidget(cleanEmailStr, {
              email: cleanEmailStr,
              title: "Academy Account Verification",
              submitLabel: "Verify & Create Account →",
            });

        const res = await fetch("/api/academy/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accessToken,
            email: cleanEmailStr,
            password,
            mobile: cleanMobile,
          }),
        });

        const data = await safeJson(res);
        if (res.ok && data.token) {
          localStorage.setItem("talentera_academy_token", data.token);
          localStorage.setItem("talentera_academy_info", JSON.stringify(data.academy));
          navigate("/academy/dashboard");
        } else {
          setError(data.message || "Registration failed. Please try again.");
        }
      } else {
        // Log in
        if (!password) {
          throw new Error("Please enter your password.");
        }

        const res = await fetch("/api/academy/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: cleanEmailStr,
            password,
          }),
        });

        const data = await safeJson(res);
        if (res.ok && data.token) {
          localStorage.setItem("talentera_academy_token", data.token);
          localStorage.setItem("talentera_academy_info", JSON.stringify(data.academy));
          navigate("/academy/dashboard");
        } else {
          setError(data.message || "Login failed. Please check your email and password.");
        }
      }
    } catch (err) {
      console.error(err);
      setError(err.message || "Authentication failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/academy/demo-login", { method: "POST" });
      const data = await safeJson(res);
      if (!res.ok || !data.token) throw new Error(data.message || "Demo academy login failed.");
      localStorage.setItem("talentera_academy_token", data.token);
      localStorage.setItem("talentera_academy_info", JSON.stringify(data.academy));
      localStorage.removeItem("talentera_coordinator_info");
      navigate("/academy/dashboard");
    } catch (err) {
      setError(err.message || "Demo academy login failed.");
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    document.title = "Medical Coding Institute Partnership | Talentera";
  }, []);

  const faqs = [
    {
      q: "1. What is a medical coding institute partnership?",
      a: "A medical coding institute partnership connects your academy with Talentera's healthcare talent and hiring ecosystem, helping qualified students move from training and certification toward verified employment opportunities."
    },
    {
      q: "2. How can my medical coding institute partner with Talentera?",
      a: "Your institute can partner with Talentera to onboard student batches, verify credentials, assess candidate readiness, and connect eligible medical coding professionals with verified healthcare employers."
    },
    {
      q: "3. Can Talentera help with medical coding student placements?",
      a: "Yes. Talentera helps create a structured pathway between medical coding students and healthcare employers, giving qualified candidates access to relevant medical coding and US healthcare RCM opportunities."
    },
    {
      q: "4. Can we upload an entire student batch at once?",
      a: "Yes. Partner institutes can use batch upload to add multiple student profiles through supported Excel or CSV formats, reducing manual data entry and simplifying student onboarding."
    },
    {
      q: "5. Does Talentera verify AAPC and AHIMA certifications?",
      a: "Talentera's verification process is designed to help validate relevant AAPC and AHIMA credentials, giving employers greater confidence when evaluating certified medical coding candidates."
    },
    {
      q: "6. What types of healthcare roles can our students find?",
      a: "Depending on qualifications and employer requirements, students may find opportunities across medical coding, medical billing, US healthcare RCM, risk adjustment, HCC coding, and related healthcare operations."
    },
    {
      q: "7. Why should a medical coding academy partner with Talentera?",
      a: "A medical coding academy partnership with Talentera can help strengthen your placement ecosystem by combining batch onboarding, candidate verification, assessments, employer connections, and structured medical coding placement opportunities."
    }
  ];
  const [openFaq, setOpenFaq] = useState(0);

  const rootRef = useRef(null);
  useReveal(rootRef);
  const faqItems = faqs.map((f) => ({ ...f, q: f.q.replace(/^\d+\.\s*/, "") }));

  return (
    <div className="lp" ref={rootRef}>
      <DpHero
        theme="t-acad"
        active={2}
        pill="Medical coding institute partnership"
        pillIcon="academy"
        title={<>Your students. Their careers. <em>One partnership.</em></>}
        sub="Partner with India's RCM talent platform and move your graduates from classroom to career."
        desc="Upload student batches, verify AAPC and AHIMA credentials, assess candidate readiness, and connect qualified graduates with 342+ verified hiring companies."
        ctas={[
          { label: "Partner with Talentera", href: "#partner-form" },
          { label: "See the dashboard", href: "#control-room", kind: "line" },
        ]}
        stats={[
          { value: "\u20B92,500", label: "Reward per placement" },
          { value: "342+", label: "Verified hiring companies" },
          { value: "1-click", label: "Batch profile upload" },
        ]}
        visual={
          <DashWindow
            title="talentera.in / academy"
            brand="Academy partner dashboard"
            active={0}
            items={[
              { icon: "home", label: "Home" },
              { icon: "upload", label: "Upload and invites" },
              { icon: "check", label: "Approvals", badge: "6" },
              { icon: "users", label: "Candidates" },
              { icon: "video", label: "Interviews" },
              { icon: "briefcase", label: "Placements" },
              { icon: "academy", label: "Courses" },
              { icon: "doc", label: "Reports" },
            ]}
          >
            <div className="dpw-head"><div><h4>Batch overview</h4><small>Sample view</small></div><span className="dpw-chip ok">Partner verified</span></div>
            <div className="dpw-grid c6">
              <Kpi label="Total candidates" value="52" sub="21 placed" />
              <Kpi label="Verification progress" value="38 / 52" tone="blue" />
              <Kpi label="Awaiting approval" value="6" sub="Stage 2 sign-offs" tone="gold" />
              <Kpi label="Inactive students" value="4" sub="Inactive for 5+ days" tone="red" />
              <Kpi label="Profiles live" value="31" sub="Visible to employers" tone="green" />
              <Kpi label="Active interviews" value="12" sub="In hiring pipeline" tone="blue" />
            </div>
            <div className="dpw-block">
              <div className="dpw-label">Interview pipeline</div>
              <div className="dp-kan">
                {[["Invited", ["Meera K.", "Rohit S."]], ["Screening", ["Divya P."]], ["Technical", ["Arjun N.", "Sana F."]], ["Offer", ["Lakshmi R."]]].map(([h, names]) => (
                  <div key={h}><h6>{h}<span>{names.length}</span></h6>{names.map((n) => <p key={n}>{n}</p>)}</div>
                ))}
              </div>
            </div>
          </DashWindow>
        }
      />

      {/* control room */}
      <section className="lp-section lp-alt" id="control-room">
        <div className="lp-wrap">
          <Head
            eyebrow="Your academy control room"
            title="A partnership built for student placement and career growth"
            lead="Every tool your placement team needs sits in one partner dashboard."
          />
          <div className="dp-bento">
            <div className="dp-bt w4 navy lp-rv">
              <div className="ic"><Ic n="upload" size={22} /></div>
              <h3>Upload and invites engine</h3>
              <p>Upload 50+ medical coding student profiles through Excel or CSV in seconds. Talentera sends each student an invite, so nobody fills forms one by one.</p>
              <div className="kv"><span>Excel or CSV</span><span>Automatic invites</span><span>Duplicate checks</span></div>
            </div>
            <div className="dp-bt lp-rv" style={{ transitionDelay: "80ms" }}>
              <div className="ic"><Ic n="check" size={22} /></div>
              <h3>Approvals queue</h3>
              <p>Sign off Stage 2 academy verification for each student, in one list.</p>
            </div>
            <div className="dp-bt w3 lp-rv">
              <div className="ic"><Ic n="shield" size={22} /></div>
              <h3>AAPC and AHIMA verification</h3>
              <p>Automated credential verification helps healthcare employers identify qualified and certified medical coding professionals.</p>
              <div className="dp-dots" aria-hidden="true">{[1, 1, 1, 1, 1, 1, 0, 0].map((d, i) => <i key={i} className={d ? "on" : ""} />)}</div>
              <div className="kv"><span>8-stage student tracker</span></div>
            </div>
            <div className="dp-bt w3 gold lp-rv" style={{ transitionDelay: "80ms" }}>
              <div className="ic"><Ic n="coin" size={22} /></div>
              <h3>{"\u20B92,500"} placement reward</h3>
              <p>Strengthen your placement program and earn {"\u20B92,500"} for every eligible candidate hired through your academy partnership.</p>
            </div>
            <div className="dp-bt lp-rv">
              <div className="ic"><Ic n="video" size={22} /></div>
              <h3>Interviews board</h3>
              <p>Follow every student through invitations, rounds and offers.</p>
            </div>
            <div className="dp-bt lp-rv" style={{ transitionDelay: "80ms" }}>
              <div className="ic"><Ic n="building" size={22} /></div>
              <h3>Direct recruiter access</h3>
              <p>Connect your academy with verified employers actively hiring US healthcare RCM professionals.</p>
            </div>
            <div className="dp-bt lp-rv" style={{ transitionDelay: "160ms" }}>
              <div className="ic"><Ic n="doc" size={22} /></div>
              <h3>Reports and certificates</h3>
              <p>Monthly reports and placement certificates for your records.</p>
            </div>
          </div>
        </div>
      </section>

      {/* how it works */}
      <section className="lp-section" id="how-it-works">
        <div className="lp-wrap">
          <Head eyebrow="From classroom to career" title="Four steps from enrolment to offer letter" />
          <Rail steps={STEPS.map((st) => ({ icon: st.icon, title: st.title, text: st.text }))} variant="h4" />
        </div>
      </section>

      {/* stats band */}
      <section className="lp-stats">
        <div className="lp-wrap">
          <div className="lp-stats-grid four">
            <div><strong>{"\u20B92,500"}</strong><span>Placement reward per candidate</span></div>
            <div><strong>342+</strong><span>Verified hiring companies</span></div>
            <div><strong>1-click</strong><span>Batch profile upload</span></div>
            <div><strong>AAPC</strong><span>and AHIMA verification</span></div>
          </div>
        </div>
      </section>

      {/* sign up / log in */}
      <section id="partner-form" className="lp-section lp-night lp-dark">
        <div className="lp-wrap">
          <Head
            eyebrow="Academy account"
            title="Start your verification journey"
            lead="Create your academy account or log in to manage your batches and placements."
          />
          <div className="lp-formcard lp-rv">
            <div style={{ textAlign: "center", marginBottom: 20, cursor: "pointer" }} onClick={() => navigate("/")}>
              <img src="/logo.png" alt="Talentera" style={{ height: 38, width: "auto" }} />
            </div>
            <div className="lp-seg" role="tablist">
              <button type="button" role="tab" aria-selected={authMode === "login"} className={authMode === "login" ? "on" : ""} onClick={() => { setAuthMode("login"); setError(""); }}>Log in</button>
              <button type="button" role="tab" aria-selected={authMode === "signup"} className={authMode === "signup" ? "on" : ""} onClick={() => { setAuthMode("signup"); setError(""); }}>Sign up</button>
            </div>

            {error && (
              <div className="lp-err" role="alert"><Ic n="warning" size={18} /><span>{error}</span></div>
            )}

            <form onSubmit={handlePartnerAuth}>
              <label className="lp-field">
                <span>Email</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" required />
              </label>
              <label className="lp-field">
                <span>Password {authMode === "signup" && <small style={{ fontWeight: 600, color: "#52627a" }}>(min 6 characters)</small>}</span>
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} placeholder="Enter your password" required />
              </label>
              {authMode === "signup" && (
                <label className="lp-field">
                  <span>Mobile (10 digits)</span>
                  <input type="tel" required maxLength={10} value={mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="+91  98765 43210" />
                </label>
              )}
              <button type="submit" disabled={loading} className="lp-btn lp-btn-gold" style={{ opacity: loading ? 0.6 : 1 }}>
                {loading ? "Processing..." : authMode === "signup" ? (testingBypass ? "Create account" : "Verify email & create account") : "Log in"}
                {!loading && <Ic n="arrow" size={18} />}
              </button>
            </form>
            <DemoOnly>
<button type="button" onClick={handleDemoLogin} disabled={loading} style={{ width: "100%", marginTop: 12, padding: 12, background: "#FFF9EA", color: "#8A5A00", border: "1.5px dashed #E5A82E", borderRadius: 10, fontWeight: 800, fontSize: 13.5, fontFamily: "inherit", cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.6 : 1 }}>
              Quick Demo Academy Login →
            </button>
</DemoOnly>
            <div style={{ textAlign: "center", marginTop: 16 }}>
              <Link to="/" style={{ color: "#52627a", fontSize: 13, fontWeight: 700 }}>Back to home</Link>
            </div>
          </div>
        </div>
      </section>

      <Faq
        id="faq"
        items={faqItems}
        open={openFaq}
        setOpen={setOpenFaq}
        eyebrow="Frequently asked questions"
        title="Institute partnership, answered"
        lead="Everything an academy asks before it partners with Talentera."
      />

      <Footer />
    </div>
  );
}
