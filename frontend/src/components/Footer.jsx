import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import "../styles/footer.css";

export default function Footer() {
  const [activeModal, setActiveModal] = useState(null); // 'privacy' | 'terms' | null
  const location = useLocation();
  const navigate = useNavigate();

  const handleFaqClick = (e) => {
    if (location.pathname === "/") {
      e.preventDefault();
      const faqEl = document.getElementById("faq");
      if (faqEl) faqEl.scrollIntoView({ behavior: "smooth" });
    } else {
      navigate("/#faq");
    }
  };

  const currentYear = new Date().getFullYear();

  return (
    <>
      <footer className="lp-foot" aria-label="Talentera site footer">
        <div className="lp-foot-in">
          <div className="lp-foot-top">
            <div className="lp-foot-brand">
              <Link to="/" aria-label="Talentera home">
                <img src="/logo-white.png" alt="Talentera" className="lp-foot-logo" />
              </Link>
              <p>India&rsquo;s verified talent platform for Healthcare RCM.</p>
            </div>
            <nav className="lp-foot-links" aria-label="Footer">
              <Link to="/candidates">For Candidates</Link>
              <Link to="/companies">For Companies</Link>
              <Link to="/academy">For Academies</Link>
              <Link to="/colleges">College Dashboard</Link>
              <a href="#faq" onClick={handleFaqClick}>FAQ</a>
              <Link to="/staff/login">Employee Login</Link>
            </nav>
          </div>
          <div className="lp-foot-bottom">
            <span>&copy; {currentYear} Talentera Healthcare Network Private Limited</span>
            <div className="lp-foot-legal">
              <button type="button" onClick={() => setActiveModal("privacy")}>Privacy Policy</button>
              <button type="button" onClick={() => setActiveModal("terms")}>Terms of Service</button>
              <a href="mailto:support@talentera.in">support@talentera.in</a>
            </div>
          </div>
        </div>
      </footer>

      {/* ================================================================
          6. INTERACTIVE LEGAL MODAL: PRIVACY POLICY
          ================================================================ */}
      {activeModal === "privacy" && (
        <div className="tal-modal-overlay" onClick={() => setActiveModal(null)} role="dialog" aria-modal="true">
          <div className="tal-modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="tal-modal-header">
              <h3>
                <i className="fa-solid fa-shield-halved" /> Talentera Privacy Policy
              </h3>
              <button
                type="button"
                className="tal-modal-close-btn"
                onClick={() => setActiveModal(null)}
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>
            <div className="tal-modal-body">
              <h4>1. Overview &amp; Scope</h4>
              <p>
                Talentera Healthcare Network Private Limited ("Talentera", "we", "our") takes candidate data privacy 
                and corporate compliance with paramount responsibility. This policy details our handling of Aadhaar 
                verification, certification records, assessment results, and recruiter communications.
              </p>

              <h4>2. Aadhaar Identity &amp; Masked Data Compliance</h4>
              <p>
                In strict compliance with UIDAI regulations and India's Digital Personal Data Protection Act (DPDP), 
                we do not store your 12-digit Aadhaar number in plaintext. All OTP authentications verify identity 
                directly via authorized UIDAI API partners, and your profile stores only masked credentials 
                (e.g., XXXX XXXX 1234) along with locality details to verify commute readiness.
              </p>

              <h4>3. Candidate Confidentiality &amp; Stealth Mode</h4>
              <p>
                Candidates retain 100% control over their profile visibility. When "Stealth Privacy Mode" is toggled, 
                your current employer and blacklisted entities cannot view your profile or CV in our hiring directory.
              </p>

              <h4>4. HIPAA Compliance &amp; Assessment Test Data</h4>
              <p>
                All sample patient charts and coding audits used in our 7-Stage proctored evaluations are synthetic 
                and de-identified according to the HIPAA Safe Harbor standard (45 CFR § 164.514). No Protected Health 
                Information (PHI) from live hospital systems is ever accepted or stored.
              </p>

              <h4>5. Data Retention &amp; Erasure</h4>
              <p>
                You may request complete erasure of your candidate profile, video intros, and proctored scorecards at 
                any time by submitting a request to <strong>privacy@talentera.in</strong>.
              </p>
            </div>
            <div className="tal-modal-footer">
              <button type="button" className="tal-modal-done-btn" onClick={() => setActiveModal(null)}>
                Got It
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          7. INTERACTIVE LEGAL MODAL: TERMS OF SERVICE
          ================================================================ */}
      {activeModal === "terms" && (
        <div className="tal-modal-overlay" onClick={() => setActiveModal(null)} role="dialog" aria-modal="true">
          <div className="tal-modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="tal-modal-header">
              <h3>
                <i className="fa-solid fa-file-contract" /> Talentera Terms of Service
              </h3>
              <button
                type="button"
                className="tal-modal-close-btn"
                onClick={() => setActiveModal(null)}
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>
            <div className="tal-modal-body">
              <h4>1. Candidate Code of Conduct</h4>
              <p>
                All candidates using Talentera agree to provide truthful credentials. Submission of forged AAPC, 
                AHIMA, or work experience documentation leads to immediate and permanent blacklisting across all 
                partner employer portals.
              </p>

              <h4>2. Zero Fees for Candidates</h4>
              <p>
                Talentera is 100% free for job-seeking medical coders, billers, and RCM specialists. Talentera will 
                never charge candidates any registration fee, interview booking fee, or placement commission.
              </p>

              <h4>3. Employer Terms &amp; 90-Day Guarantee</h4>
              <p>
                Employers utilizing the Talentera hiring network operate under a pay-on-placement schedule with a 
                comprehensive 90-day free candidate replacement guarantee in the event of voluntary resignation 
                or performance probation failure.
              </p>

              <h4>4. Intellectual Property &amp; Platform Security</h4>
              <p>
                All proprietary assessment rubrics, typography styles, chart audit engines, and platform software 
                are copyrighted assets of Talentera Healthcare Network Private Limited. Automated scraping or 
                unauthorized data extraction is strictly prohibited.
              </p>
            </div>
            <div className="tal-modal-footer">
              <button type="button" className="tal-modal-done-btn" onClick={() => setActiveModal(null)}>
                I Understand
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
