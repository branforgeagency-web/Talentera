import React, { useState, useRef } from "react";
import { Link } from "react-router-dom";
import Footer from "../components/Footer.jsx";
import { Ic, useReveal, Head, Faq, FinalCta } from "../components/landing/lpKit.jsx";
import { DpHero, DashWindow, Kpi, Tour, Rail } from "../components/landing/dashKit.jsx";

const PAIN = [
  { icon: "inbox", title: "50+ Unread Applications", lead: "You apply. Then you wait.", text: "Your resume gets buried among hundreds of applications with little to no visibility into your application status." },
  { icon: "eyeOff", title: "0 Feedback From Recruiters", lead: "Interview done. Response? Nothing.", text: "You spend time preparing for interviews, only to be left waiting without clear feedback or knowing what happens next." },
  { icon: "warning", title: "500+ Fake / Scam Jobs", lead: "Not every job posting is worth your time.", text: "Unverified recruiters and third-party consultancies can make it difficult to know which opportunities are genuine, especially when you're searching for US healthcare jobs for medical coders." },
  { icon: "eye", title: "0 Salary Transparency", lead: "What does the job actually offer?", text: "Candidates often struggle to find clear information about salary ranges, night-shift allowances, work-from-home options, and other important job details before applying." },
];

const STAGES = [
  { num: "01", icon: "id", name: "Identity Verification", desc: "Verify your identity through Aadhaar-based OTP verification and create a candidate profile with verified identity information." },
  { num: "02", icon: "academy", name: "Education & Training", desc: "Showcase your degrees, diplomas, and healthcare RCM training so employers can understand your educational and professional background." },
  { num: "03", icon: "award", name: "Certifications", desc: "Add relevant AAPC and AHIMA credentials, including CPC, CIC, and COC certifications, to your professional profile." },
  { num: "04", icon: "code", name: "Skill Assessment", desc: "Demonstrate your knowledge through medical coding and billing assessments based on relevant healthcare RCM skills." },
  { num: "05", icon: "video", name: "Audio / Video Introduction", desc: "Record a 60-second professional introduction to give employers a quick understanding of your communication and professional presence." },
  { num: "06", icon: "chart", name: "Live Chart Auditing", desc: "Demonstrate practical coding ability through ED, IP, and OP chart audit evaluations and receive an accuracy score." },
  { num: "07", icon: "doc", name: "ATS Resume Score", desc: "Build an ATS-friendly medical coding resume that clearly highlights your experience, certifications, skills, and professional strengths." },
];

const BENEFITS = [
  { tag: "Get seen by the right recruiters", icon: "target", title: "Let Your Profile Do the Talking", desc: "Stop sending the same resume everywhere and hoping the right recruiter notices you. Your Talentera profile brings together your medical coding skills, certifications, experience, and assessment results, helping relevant healthcare recruiters understand your profile faster." },
  { tag: "Show what you really know", icon: "code", title: "Don't Just List Your Skills. Show Them.", desc: "Anyone can add \u201CMedical Coding\u201D to a resume. Talentera lets you showcase your coding assessments, chart audit performance, verified credentials, and professional experience, giving employers more information than a traditional resume alone." },
  { tag: "Spend less time on irrelevant applications", icon: "search", title: "Find Opportunities That Match Your Profile", desc: "Your time matters. A complete profile helps present your skills, certifications, experience, and career preferences when you're exploring medical coding and US Healthcare RCM opportunities." },
  { tag: "Explore more ways to work", icon: "home", title: "Remote, Hybrid & On-Site RCM Opportunities", desc: "Looking for flexibility? Depending on the employer and role, explore remote, hybrid, and on-site opportunities across medical coding, medical billing, risk adjustment, HCC coding, and other healthcare RCM roles." },
  { tag: "Make your profile stand out", icon: "shield", title: "Earn Your Verified Candidate Badge", desc: "Complete all 8 verification stages and 100 verification points to earn your Talentera Verified Profile Badge. It gives employers a quick way to recognize that you've completed Talentera's verification process." },
  { tag: "Your profile. Your privacy.", icon: "lock", title: "Stay in Control of Your Information", desc: "Exploring a new opportunity while you're currently employed? Use Talentera's available privacy controls to manage how your professional information is shared while you search for your next career opportunity." },
];

const CITY_HUBS = [
  { city: "Chennai", num: 110 }, { city: "Hyderabad", num: 68 }, { city: "Coimbatore", num: 36 }, { city: "Bangalore", num: 34 },
  { city: "Pune", num: 20 }, { city: "Noida", num: 13 }, { city: "Trichy", num: 12 }, { city: "Kerala", num: 11 },
  { city: "Andhra Pradesh", num: 6 }, { city: "Mumbai", num: 6 },
];

const CITY_COMPANIES = {
  Chennai: [
    { name: "Access Healthcare", type: "RCM" }, { name: "Omega Healthcare", type: "MEDICAL CODING" }, { name: "GeBBS Healthcare Solutions", type: "BILLING/AR" },
    { name: "Vee Technologies", type: "MEDICAL CODING" }, { name: "AGS Health", type: "RCM" }, { name: "CareStack", type: "BILLING/AR" },
  ],
  Hyderabad: [
    { name: "Optum Global Solutions", type: "RCM" }, { name: "CorroHealth", type: "MEDICAL CODING" }, { name: "Legato Health Technologies", type: "BILLING/AR" },
    { name: "R1 RCM", type: "RCM" }, { name: "Cognizant Healthcare", type: "MEDICAL CODING" }, { name: "Episource", type: "RCM" },
  ],
  Mumbai: [
    { name: "Atos", type: "RCM" }, { name: "H2 RCM Healthcare", type: "BILLING/AR" }, { name: "Health Prime", type: "RCM" },
    { name: "IKS Health Care", type: "BILLING/AR" }, { name: "Sagility Healthcare", type: "BILLING/AR" }, { name: "Ascent Business Solutions", type: "RCM" },
  ],
  Bangalore: [
    { name: "Ajuba Solutions", type: "RCM" }, { name: "Guidehouse Healthcare", type: "MEDICAL CODING" },
    { name: "Navigant RCM", type: "BILLING/AR" }, { name: "Firstsource Solutions", type: "RCM" },
  ],
};

const TESTIMONIALS = [
  { quote: "Got placed within days of completing my verification on Talentera. My verified profile helped corporate recruiters see my AAPC certification and experience without going through a consultancy.", name: "Priya Sharma", role: "CPC Certified Coder \u00B7 Placed at Access Healthcare", badge: "Verified & placed", ini: "PS" },
  { quote: "My live chart audit score gave Optum hiring managers a clear view of my ED coding accuracy before the technical round. The hiring process was quick and straightforward.", name: "Karthik R.", role: "Inpatient Coder \u00B7 Placed at Optum Global Solutions", badge: "Remote WFH", ini: "KR" },
  { quote: "No more wasting time on random agency calls. Talentera verified my experience and connected me with genuine billing opportunities at CorroHealth.", name: "Anitha V.", role: "AR Lead \u00B7 Placed at CorroHealth", badge: "Verified lead", ini: "AV" },
];

const FAQS = [
  { q: "Who can create a candidate profile on Talentera?", a: "Medical coders, medical billers, HCC coders, risk adjustment professionals, AR professionals, and other US Healthcare RCM professionals can create a Talentera candidate profile." },
  { q: "Do I need an AAPC or AHIMA certification to register?", a: "Not necessarily. You can create a profile based on your education, experience, and skills. If you have credentials such as CPC, CIC, COC, or AHIMA certifications, you can add them to your profile for verification." },
  { q: "What does Talentera verify?", a: "Talentera verifies key parts of your professional profile through a 7-stage, 100-point verification process, including identity, education, certifications, skills, communication, chart auditing, resume quality, and your verified profile." },
  { q: "How can I prove my medical coding skills to employers?", a: "You can demonstrate your knowledge through skill assessments and live chart auditing. Your results can become part of your verified professional profile, giving employers more insight than a resume alone." },
  { q: "Can I find US healthcare jobs for medical coders on Talentera?", a: "Yes. Talentera helps candidates discover relevant US Healthcare RCM opportunities, including medical coding, medical billing, HCC, risk adjustment, AR, and other related roles." },
  { q: "Can I use Talentera while I am currently working?", a: "Yes. If you are looking for your next opportunity while employed, you can use Talentera's available privacy controls to manage how your professional information is shared." },
  { q: "Does getting verified guarantee me a job?", a: "No. Verification does not guarantee a job, interview, or specific salary. It helps you present your verified credentials, skills, experience, and assessment results to potential employers. Final hiring decisions depend on the employer and role requirements." },
];


// What the candidate dashboard sidebar offers, tab by tab
const TOUR = [
  { icon: "user", label: "My Profile", tag: "Profile score out of 100", title: "One profile that scores your progress",
    desc: "Your dashboard opens on your profile. Every verified stage adds points, so you always know what to finish next.",
    points: ["Profile score out of 100 on the sidebar", "Identity, training, certification and assessment details in one place", "Edit your registration any time from the dashboard"],
    mock: { title: "My Profile", chip: "92 / 100", pctLabel: "Profile score", pct: 92, rows: [["Aadhaar identity", "Verified", "ok"], ["Certification", "Verified", "ok"], ["Assessment", "Passed", "ok"], ["Resume", "In progress", "gold"]] } },
  { icon: "target", label: "Career Readiness", tag: "Assessment, communication and live chart", title: "Prove you are ready, with real tests",
    desc: "Career Readiness groups the three things employers ask about: your skill assessment, your communication on video, and your live chart audit.",
    points: ["Skill assessment for your coding or billing track", "Short audio and video introduction", "Live chart audit with an accuracy score"],
    mock: { title: "Career Readiness", chip: "2 of 3 done", pctLabel: "Completed", pct: 67, rows: [["Skill assessment", "94 / 100", "ok"], ["Communication and video", "Recorded", "ok"], ["Live chart audit", "Start", "gold"]] } },
  { icon: "briefcase", label: "Work Experience", tag: "For experienced candidates", title: "Keep your work history verified",
    desc: "Experienced candidates log where they worked, and My Companies lists every employer so feedback and verification stay attached to your profile.",
    points: ["Work experience tracker", "My Companies lists every employer you have worked with", "Employment verification and employer feedback"],
    mock: { title: "Work Experience", chip: "Experienced", rows: [["Current employer", "Added", "ok"], ["Previous employers", "3", "gold"], ["Employment verification", "Requested", "gold"], ["Employer feedback", "Received", "ok"]] } },
  { icon: "search", label: "Browse Jobs", tag: "Jobs matched to you", title: "Browse jobs with the filters that matter",
    desc: "See openings from verified companies with role, shift, work model and salary details, then apply from the same screen.",
    points: ["Filter by specialty, location and work model", "Apply with your verified profile", "No agency calls in between"],
    mock: { title: "Browse Jobs", chip: "Open roles", rows: [["Medical Coder (CPC)", "96% match", "ok"], ["AR Caller", "92% match", "ok"], ["HCC Specialist", "94% match", "ok"], ["Filters", "City, shift, model", "gold"]] } },
  { icon: "users", label: "Hiring Rounds", tag: "Every application tracked", title: "See exactly where each application stands",
    desc: "Hiring Rounds shows each application moving through the company's process, with feedback when you are not selected.",
    points: ["Applied, shortlisted, interviewing and offer stages", "Accept or decline your offer on the dashboard", "Feedback when a round does not go your way"],
    mock: { title: "Hiring Rounds", chip: "3 active", rows: [["Optum Global", "Interviewing", "gold"], ["Access Healthcare", "Shortlisted", "gold"], ["CorroHealth", "Offer", "ok"], ["GeBBS", "Applied", ""]] } },
  { icon: "academy", label: "Learning", tag: "Training and mock tests", title: "Build skills before the interview",
    desc: "Training, mock tests, certifications and mock interviews live in one Learning tab, so you can close skill gaps while you apply.",
    points: ["Training and certification library", "Mock tests for your track", "Practice interviews"],
    mock: { title: "Learning", chip: "In progress", pctLabel: "Course progress", pct: 64, rows: [["ICD-10-CM module", "Done", "ok"], ["CPT and modifiers", "In progress", "gold"], ["Mock interview", "Scheduled", ""]] } },
  { icon: "chart", label: "Career Analytics", tag: "Your numbers", title: "Know how your profile is performing",
    desc: "Career Analytics turns your activity into numbers: profile views, applications, and how far each one has moved.",
    points: ["Profile views from companies", "Applications and outcomes", "Where to improve next"],
    mock: { title: "Career Analytics", chip: "This month", rows: [["Profile views", "24", "ok"], ["Applications", "6", ""], ["Interviews", "2", "gold"], ["Offers", "1", "ok"]] } },
  { icon: "coin", label: "Refer and Earn", tag: "Points wallet", title: "Earn points for bringing others in",
    desc: "Refer friends and colleagues from the dashboard and collect points in your wallet.",
    points: ["Personal referral link", "Points wallet on the sidebar", "Track who has joined"],
    mock: { title: "Refer and Earn", chip: "Points", rows: [["Wallet balance", "50 pts", "gold"], ["Referrals sent", "4", ""], ["Joined", "2", "ok"]] } },
];

const BADGES = [
  ["id", "Aadhaar Identity Verified"], ["academy", "Academy Foundation Complete"], ["award", "Certification Verified"], ["code", "Assessment Passed"],
  ["video", "Video Pitch Verified"], ["doc", "Live Charts Logged"], ["sheet", "Resume Built"], ["pin", "Employment Status Set"],
];

const initials = (n) => n.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export default function ForCandidates() {
  const rootRef = useRef(null);
  useReveal(rootRef);
  const [activeCity, setActiveCity] = useState("Chennai");
  const [openFaq, setOpenFaq] = useState(0);

  const hub = CITY_HUBS.find((h) => h.city === activeCity) || CITY_HUBS[0];
  const companies = CITY_COMPANIES[activeCity] || [
    { name: `${activeCity} RCM Solutions`, type: "RCM" },
    { name: `${activeCity} Medical Billing Inc`, type: "BILLING/AR" },
    { name: `Global Healthcare ${activeCity}`, type: "MEDICAL CODING" },
    { name: `Apex Coding Hub ${activeCity}`, type: "RCM" },
  ];

  return (
    <div className="lp" ref={rootRef}>
      <DpHero
        theme="t-cand"
        active={0}
        pill="For medical coders & billers"
        pillIcon="user"
        title={<>Your career, <em>on one dashboard.</em></>}
        sub="Verify your profile, prove your skills and track every application in one place."
        desc="Complete the 7-stage verification, prove your skills with real chart audits, and open the door to US healthcare jobs for medical coders. Zero fees. Full privacy."
        ctas={[
          { label: "Start your candidate journey", to: "/register" },
          { label: "Login to portal", to: "/login", kind: "line" },
        ]}
        stats={[
          { value: "342+", label: "Companies hiring" },
          { value: "1,800+", label: "Candidates placed" },
          { value: "\u20B90", label: "Platform fees" },
        ]}
        visual={
          <div className="cdh-stage">
          <DashWindow
            title="talentera.in / dashboard"
            brand="Candidate portal"
            active={0}
            items={[
              { icon: "user", label: "My Profile", badge: "92/100" },
              { icon: "target", label: "Career Readiness", badge: "5/8" },
              { icon: "building", label: "My Companies" },
              { icon: "search", label: "Browse Jobs", badge: "24" },
              { icon: "users", label: "Hiring Rounds" },
              { icon: "academy", label: "Learning" },
              { icon: "chart", label: "Career Analytics" },
              { icon: "coin", label: "Refer and Earn" },
            ]}
          >
            <div className="dpw-head"><div><h4>Welcome back, Arun</h4><small>Sample view</small></div><span className="dpw-chip ok">Almost verified</span></div>
            <div className="dpw-score">
              <div className="dpw-ring" style={{ "--v": 92 }}><b>92<small>/100</small></b></div>
              <div><h5>Profile score</h5><p>Finish your resume to reach 100 points.</p></div>
            </div>
            <div className="dpw-grid c3 dpw-block">
              <Kpi label="Applications" value="6" sub="2 shortlisted" />
              <Kpi label="Interviews" value="2" sub="1 this week" tone="gold" />
              <Kpi label="Offers" value="1" sub="Awaiting reply" tone="green" />
            </div>
            <div className="dpw-block">
              <div className="dpw-label">Badges earned</div>
              <div className="dpw-badges">
                {["Aadhaar", "Academy", "Certification", "Assessment", "Video"].map((b) => <span key={b}><Ic n="check" size={11} sw={3} /> {b}</span>)}
                <span className="todo">Resume</span>
              </div>
            </div>
          </DashWindow>
          <div className="cdh-chip c1">
            <span className="ci"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" /><path d="M9 12l2 2 4-4" /></svg></span>
            <span><b>Profile verified</b><small>Aadhaar and certificate checked</small></span>
          </div>
          <div className="cdh-chip c2">
            <span className="ci"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg></span>
            <span><b>Interview invite</b><small>Fri, 11:00 AM with an RCM team</small></span>
          </div>
          <div className="cdh-chip c3">
            <span className="ci"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.4 6.8 19.2l1-5.9L3.5 9.2l5.9-.8L12 3z" /></svg></span>
            <span><b>Offer received</b><small>Medical coder, accept in 48 hrs</small></span>
          </div>
          <svg className="cdh-path" viewBox="0 0 600 200" fill="none" aria-hidden="true"><path d="M10 170 C 120 170, 140 60, 260 80 S 430 150, 590 30" /><circle r="5"><animateMotion dur="5s" repeatCount="indefinite" path="M10 170 C 120 170, 140 60, 260 80 S 430 150, 590 30" /></circle></svg>
          </div>
        }
      />

      {/* old way */}
      <section className="lp-section lp-alt">
        <div className="lp-wrap">
          <Head
            eyebrow="The old way vs the Talentera way"
            title="Tired of the same old job search?"
            lead="Finding US healthcare jobs for medical coders shouldn't mean endlessly applying, waiting for replies, or wondering whether a job is even genuine. Traditional job portals and agencies are built for everyone. Your healthcare RCM career needs a more focused approach."
          />
          <div className="lp-g4">
            {PAIN.map((p, i) => (
              <div className="lp-feat old lp-rv" key={p.title} style={{ transitionDelay: `${i * 80}ms` }}>
                <div className="ico"><Ic n={p.icon} size={26} /></div>
                <h3>{p.title}</h3>
                <p className="lp-sub">{p.lead}</p>
                <p style={{ marginTop: 10 }}>{p.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* dashboard tour */}
      <section className="lp-section" id="dashboard-tour">
        <div className="lp-wrap">
          <Head
            eyebrow="Inside your candidate dashboard"
            title="Everything you need sits in the sidebar"
            lead="Pick a tab to see what each part of the dashboard does for your job search."
          />
          <Tour items={TOUR} layout="side" />
        </div>
      </section>

      {/* 7 stages */}
      <section className="lp-section lp-alt" id="how-it-works">
        <div className="lp-wrap dp-split">
          <div className="dp-sticky lp-rv">
            <div className="lp-eyebrow">The 7-stage verification process</div>
            <h2 className="lp-h2">7 stages. 100 verification points. One trusted profile.</h2>
            <p className="lp-lead">Talentera&rsquo;s verification covers your identity, education, certifications, skills, communication, coding ability and resume, helping you present your qualifications with greater clarity to hiring teams.</p>
            <div className="lp-cta">
              <Link to="/register" className="lp-btn lp-btn-gold">Complete your 100-point verification <Ic n="arrow" size={18} /></Link>
            </div>
          </div>
          <Rail steps={STAGES.map((st) => ({ icon: st.icon, title: st.name, text: st.desc, tag: `Stage ${st.num}` }))} />
        </div>
      </section>

      {/* benefits */}
      <section className="lp-section lp-night lp-dark">
        <div className="lp-wrap">
          <Head
            eyebrow="Why get verified"
            title="Because your next opportunity should see more than your resume"
            lead="Show employers your skills, credentials, experience, and what you're ready to do next."
          />
          <div className="lp-g3">
            {BENEFITS.map((b, i) => (
              <div className="lp-feat lp-rv" key={b.title} style={{ transitionDelay: `${(i % 3) * 80}ms` }}>
                <span className="tagline">{b.tag}</span>
                <div className="ico"><Ic n={b.icon} size={26} /></div>
                <h3>{b.title}</h3>
                <p>{b.desc}</p>
              </div>
            ))}
          </div>
          <div className="lp-center-cta">
            <Link to="/register" className="lp-btn lp-btn-gold">Get verified &amp; build your profile <Ic n="arrow" size={18} /></Link>
          </div>
        </div>
      </section>

      {/* badges and the two dashboards */}
      <section className="lp-section">
        <div className="lp-wrap">
          <Head
            eyebrow="Badges on your dashboard"
            title="Collect a badge for every stage you verify"
            lead="Each badge is visible to hiring companies, so your profile shows proof instead of claims."
          />
          <div className="dp-badges">
            {BADGES.map(([ic, name], i) => (
              <div className="dp-badge lp-rv" key={name} style={{ transitionDelay: `${(i % 4) * 70}ms` }}>
                <div className="seal"><Ic n={ic} size={26} /></div>
                <h4>{name}</h4>
              </div>
            ))}
          </div>
          <div className="dp-twin">
            <div>
              <h4>Fresher dashboard</h4>
              <p>For graduates and trainees starting out in healthcare RCM.</p>
              <ul>
                {["Academy foundation and training first", "Mock tests and certifications to build skills", "Career Readiness checklist toward your first job"].map((p) => <li key={p}><span className="lp-tick"><Ic n="check" size={12} sw={3} /></span>{p}</li>)}
              </ul>
            </div>
            <div className="dark">
              <h4>Experienced dashboard</h4>
              <p>For working coders and billers looking for the next role.</p>
              <ul>
                {["Work experience tracker and My Companies", "Employment verification and employer feedback", "Privacy controls while you are still employed"].map((p) => <li key={p}><span className="lp-tick"><Ic n="check" size={12} sw={3} /></span>{p}</li>)}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* hubs */}
      <section className="lp-section lp-hubs" id="locations">
        <div className="lp-wrap">
          <Head eyebrow="Pan-India reach" title="342 companies. 14 states. One platform." lead="Connect with US healthcare RCM employers in major hubs and tier-2 cities across India." />
          <div className="lp-cities lp-rv">
            {CITY_HUBS.map((h) => (
              <button key={h.city} type="button" className={`lp-city${activeCity === h.city ? " on" : ""}`} onClick={() => setActiveCity(h.city)}>
                <Ic n="pin" size={16} /> {h.city} <small>{h.num}</small>
              </button>
            ))}
          </div>
          <div className="lp-hub-panel lp-rv">
            <div className="lp-hub-info">
              <h3>{hub.city}</h3>
              <p>Talentera hiring hub</p>
              <div className="n">{hub.num}</div>
              <div className="nl">companies hiring</div>
            </div>
            <div className="lp-hub-list">
              <div className="lp-cos">
                {companies.map((c) => (
                  <div key={c.name} className="lp-co" style={{ cursor: "default" }}>
                    <span className="lg">{initials(c.name)}</span>
                    <span><b>{c.name}</b><span>{c.type}</span></span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="lp-center-cta">
            <Link to="/register" className="lp-btn lp-btn-navy">View all 342 hiring companies <Ic n="arrow" size={18} /></Link>
          </div>
        </div>
      </section>

      {/* results */}
      <section className="lp-section">
        <div className="lp-wrap">
          <Head eyebrow="Proven results" title="Verified, matched, placed" lead="Read how medical coders and billers moved their RCM careers forward on Talentera." />
          <div className="lp-g3">
            {TESTIMONIALS.map((t, i) => (
              <div className="lp-quote lp-rv" key={t.name} style={{ transitionDelay: `${i * 80}ms` }}>
                <span className="qi"><Ic n="quote" size={30} /></span>
                <p>{t.quote}</p>
                <footer>
                  <span className="av">{t.ini}</span>
                  <div><b>{t.name}</b><small>{t.role}</small></div>
                </footer>
                <div className="lp-cand"><div className="badge" style={{ marginTop: 0 }}><Ic n="check" size={13} sw={3} /> {t.badge}</div></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* recruiter view */}
      <section className="lp-section lp-alt">
        <div className="lp-wrap">
          <Head eyebrow="Recruiter visibility" title="This is what a hiring manager sees about you" lead="Your profile highlights verified test scores, AAPC credential status, chart audit accuracy, and your video intro." />
          <div className="lp-resume-grid" style={{ position: "relative", zIndex: 2 }}>
            <div className="lp-rv">
              <ul className="lp-list" style={{ marginTop: 0 }}>
                {[
                  ["Verified Aadhaar & AAPC badges", "Zero doubt on your identity or credential authenticity."],
                  ["Audited chart accuracy score", "Shows 98%+ accuracy on real ED & surgical charts."],
                  ["1-click direct shortlist", "Recruiters invite you directly for final interview rounds."],
                ].map(([t, d]) => (
                  <li key={t}><span className="lp-tick"><Ic n="check" size={13} sw={3} /></span><span><b style={{ display: "block", color: "var(--lp-navy)" }}>{t}</b>{d}</span></li>
                ))}
              </ul>
              <div className="lp-cta"><Link to="/register" className="lp-btn lp-btn-gold">Build your verified profile <Ic n="arrow" size={18} /></Link></div>
            </div>
            <div className="lp-card lp-profile lp-rv" style={{ animation: "none", margin: "0 auto" }}>
              <div className="lp-profile-top">
                <div className="lp-avatar"><Ic n="user" size={26} /></div>
                <div><h3>Priya Sharma, CPC</h3><p>Medical Coder &middot; 4 yrs experience</p></div>
                <span className="lp-sample" style={{ background: "#e8f7ee", borderColor: "#bfe6cf", color: "#14804a" }}>Verified</span>
              </div>
              <ul className="lp-mini">
                <li><span>Chart audit score</span><b>98%</b></li>
                <li><span>CPC credential</span><b>AAPC</b></li>
                <li><span>Skill test score</span><b>94/100</b></li>
                <li><span>Identity verified</span><b>UIDAI</b></li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <Faq
        id="faq"
        items={FAQS}
        open={openFaq}
        setOpen={setOpenFaq}
        eyebrow="Frequently asked questions"
        title="Everything you want to ask first"
        lead="Quick answers about profiles, verification and jobs."
      />

      <FinalCta
        eyebrow="The era of talent begins with you"
        title="Join 1,800+ verified coders & billers who landed RCM jobs"
        ctas={[
          { label: "Register now", to: "/register" },
          { label: "Log in", to: "/login", kind: "line" },
        ]}
      />

      <Footer />
    </div>
  );
}
