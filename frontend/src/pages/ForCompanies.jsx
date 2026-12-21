import React, { useState, useRef } from "react";
import { Link } from "react-router-dom";
import Footer from "../components/Footer.jsx";
import { Ic, useReveal, Head, Faq, FinalCta } from "../components/landing/lpKit.jsx";
import { DpHero, DashWindow, Kpi, Tour, Rail } from "../components/landing/dashKit.jsx";

const STATS = [
  { value: "14 Days", label: "Average time to hire" },
  { value: "88%", label: "Offer acceptance rate" },
  { value: "12,480+", label: "Verified RCM candidates" },
  { value: "\u20B90", label: "Upfront setup cost" },
];

const OLD_WAY = [
  { icon: "doc", title: "200+ Unscreened Resumes", lead: "Too many resumes. Too little certainty.", text: "Recruiters spend valuable hours reviewing candidates who may not match the required RCM skills, experience, or specialty." },
  { icon: "clock", title: "60-Day Time to Fill", lead: "Open positions shouldn't stay open for months.", text: "Long screening and interview cycles can leave critical RCM roles unfilled while your existing team handles increasing workloads." },
  { icon: "award", title: "Unverified Credentials", lead: "Can you trust what's on the resume?", text: "Manually validating AAPC, AHIMA, and other professional credentials takes time and adds another step to your recruitment process." },
  { icon: "coin", title: "20\u201330% Agency Retainers", lead: "Why pay upfront before you hire?", text: "Traditional medical coding recruitment agency models can involve significant upfront fees before you know whether a candidate is the right fit. Talentera's model is designed around paying when you hire." },
];

const LAYERS = [
  { icon: "id", title: "Aadhaar Identity", text: "Aadhaar-based OTP verification helps confirm candidate identity and reduce duplicate or incomplete profiles." },
  { icon: "shield", title: "Credential Verification", text: "Verify relevant AAPC and AHIMA credentials and review available certification details before moving candidates forward in your hiring process." },
  { icon: "code", title: "Proctored Audit Test", text: "Specialty-specific medical coding and billing assessments help evaluate practical knowledge, coding accuracy, and role-relevant skills." },
  { icon: "video", title: "Video & Voice Intro", text: "A 60-second professional introduction gives your hiring team an early view of the candidate's communication skills and professional presence." },
];

const BENEFITS = [
  { icon: "users", title: "5 Hand-Curated Shortlists", text: "Receive up to 5 top-matched, pre-screened candidates within 24 hours instead of sorting through hundreds of unvetted CVs." },
  { icon: "coin", title: "Pay-on-Placement Model", text: "No subscription fees or setup costs. Pay only after a candidate successfully joins, giving you a hiring model aligned with actual placements." },
  { icon: "refresh", title: "90-Day Free Replacement", text: "Get a free replacement if a hired candidate leaves or does not clear probation within 90 days, subject to Talentera's replacement terms." },
  { icon: "moon", title: "US Shift & Commute Ready", text: "Filter candidates based on US night-shift willingness, location, commute preferences, and notice period to improve role compatibility." },
  { icon: "chat", title: "Direct Contact HR Dashboard", text: "Connect with shortlisted candidates directly through WhatsApp, call, or email from your hiring dashboard." },
  { icon: "doc", title: "Audit-Ready Compliance", text: "Access candidate assessment scorecards, chart accuracy reports, credential verification details, and verified profile information to support a more informed hiring decision." },
];

const CANDIDATES = [
  { name: "Priya S.", title: "ED Medical Coder", exp: "4 Yrs Exp", cert: "AAPC CPC Verified", audit: "98% ED Audit Score", shift: "Night Shift Ready", city: "Chennai", spec: "coding" },
  { name: "Karthik R.", title: "Inpatient Coder", exp: "6 Yrs Exp", cert: "AHIMA CCS Verified", audit: "96% IP Audit Score", shift: "Immediate Notice", city: "Hyderabad", spec: "auditing" },
  { name: "Anitha V.", title: "Billing & AR Specialist", exp: "5 Yrs Exp", cert: "RCM Certified", audit: "94% Denial Score", shift: "WFH / Hybrid", city: "Coimbatore", spec: "billing" },
  { name: "Suresh M.", title: "HCC Risk Adjustment", exp: "3 Yrs Exp", cert: "AAPC CRC Verified", audit: "95% Risk Score", shift: "Night Shift Ready", city: "Bangalore", spec: "hcc" },
  { name: "Deepika P.", title: "Surgical Coder", exp: "7 Yrs Exp", cert: "AAPC COC Verified", audit: "99% Surg Score", shift: "15-Day Notice", city: "Mumbai", spec: "coding" },
  { name: "Rahul T.", title: "AR Follow-up Lead", exp: "4 Yrs Exp", cert: "Billing Lead", audit: "93% AR Collection", shift: "Night Shift Ready", city: "Noida", spec: "billing" },
];

const TABS = [
  ["all", "All Specialties"],
  ["coding", "Medical Coding"],
  ["billing", "Medical Billing & AR"],
  ["auditing", "Chart Auditing"],
  ["hcc", "Risk Adjustment (HCC)"],
];

const TESTIMONIALS = [
  { quote: "We filled 12 ED Coder positions in 14 days. Talentera helped us reduce the time spent screening and shortlisting candidates compared with our traditional recruitment process.", who: "Director of Talent Acquisition", role: "Leading RCM Enterprise \u00B7 800+ Coders", ini: "DT" },
  { quote: "The credential verification process gave our hiring team greater confidence in candidate certifications. We were able to review verified AAPC credentials before moving candidates forward.", who: "VP of Global Operations", role: "US Healthcare Billing Services", ini: "VP" },
  { quote: "The pay-on-placement model helped us reduce our upfront recruitment costs. The 90-day replacement support also gave our team additional confidence when making hiring decisions.", who: "Head of Human Resources", role: "Healthcare Solutions Firm \u00B7 Hyderabad", ini: "HR" },
];

const FAQS = [
  { q: "How does Talentera's medical coding recruitment process work?", a: "Talentera helps healthcare companies find verified medical coders and RCM professionals based on role, specialty, experience, skills, shift preference, and other hiring requirements.", example: "If you're hiring 10 ED coders for a US healthcare account, you can share your requirements with Talentera and receive a shortlist of relevant candidates instead of reviewing hundreds of unrelated resumes." },
  { q: "What types of healthcare RCM professionals can we hire through Talentera?", a: "You can find talent across medical coding, medical billing, HCC coding, risk adjustment, AR, denial management, and other US Healthcare RCM roles.", example: "If your organization needs CPC-certified inpatient coders with 3+ years of experience, Talentera can help you identify candidates who match those requirements." },
  { q: "Are Talentera candidates verified before we interview them?", a: "Talentera uses a structured verification process covering identity, education, certifications, skills, assessments, communication, and professional information.", example: "Before scheduling an interview with a medical coder, your hiring team can review available credential information, assessment results, and chart-audit performance through the candidate profile." },
  { q: "Can we hire candidates based on a specific medical coding specialty?", a: "Yes. Talentera is designed for specialty-focused healthcare recruitment, allowing hiring teams to look for candidates based on relevant coding and RCM requirements.", example: "If you're hiring for ED, IP, OP, HCC, risk adjustment, or medical billing roles, you can define the specialty and required skills before candidates are shortlisted." },
  { q: "How quickly can we receive shortlisted candidates?", a: "Talentera aims to provide up to 5 hand-curated, relevant candidates within 24 hours, depending on the role requirements and available talent pool.", example: "If you suddenly need 5 experienced medical coders for a new client account, you can submit the requirement instead of waiting weeks for a traditional recruitment process to build a candidate pipeline." },
  { q: "How does Talentera's pay-on-placement model work?", a: "Talentera's hiring model is designed so companies pay when they successfully hire a candidate, rather than paying subscription or setup fees upfront.", example: "If you review five shortlisted candidates but hire only one, your recruitment cost is tied to the successful placement rather than paying an upfront fee for the entire candidate search." },
  { q: "Does Talentera provide replacement support if a candidate leaves?", a: "Talentera provides 90-day replacement support for eligible placements, subject to the applicable replacement terms.", example: "If a hired medical coder leaves during the eligible replacement period, your company can request a replacement candidate under Talentera's replacement policy instead of starting the entire medical coding recruitment process again." },
];


// The company dashboard sidebar, section by section
const TOUR = [
  { icon: "home", label: "Recruitment Overview", tag: "Your hiring at a glance", title: "See every role and round on one screen",
    desc: "The overview shows how many candidates sit in each round, so you spot a stuck pipeline before it costs you a hire.",
    points: ["Candidates counted round by round", "Open roles, interviews and offers together", "Company trust score from your KYC"],
    mock: { title: "Recruitment Overview", chip: "Live", rows: [["Open roles", "8", ""], ["Candidates in pipeline", "126", "gold"], ["Interviews this week", "14", ""], ["Offers out", "3", "ok"]] } },
  { icon: "briefcase", label: "Job Posts", tag: "Post once", title: "Publish a role and let matching start",
    desc: "Create a job post with the skills, shift and location you need. Talentera matches verified candidates to it.",
    points: ["Specialty, shift and city filters", "Up to 5 matched candidates within 24 hours", "Pay only on placement"],
    mock: { title: "Job Posts", chip: "3 live", rows: [["ED Medical Coder", "Live", "ok"], ["AR Caller", "Live", "ok"], ["HCC Specialist", "Draft", "gold"]] } },
  { icon: "target", label: "Custom Rubric", tag: "Score the same way every time", title: "Interview against your own rubric",
    desc: "Define what good looks like for each role, so every panel member scores candidates on the same criteria.",
    points: ["Criteria and weights per role", "Used by every interviewer on the panel", "Comparable scores across candidates"],
    mock: { title: "Custom Rubric", chip: "Coding role", rows: [["Coding accuracy", "40%", ""], ["Guidelines knowledge", "30%", ""], ["Communication", "20%", ""], ["Shift readiness", "10%", ""]] } },
  { icon: "users", label: "Candidates", tag: "Verified pool", title: "Review verified candidates with proof attached",
    desc: "Every profile shows identity, credential, assessment and chart audit results, so you read evidence instead of claims.",
    points: ["AAPC and AHIMA credential status", "Assessment and chart audit scores", "Shortlist and move candidates into rounds"],
    mock: { title: "Candidates", chip: "Verified", rows: [["Priya S., CPC", "98% audit", "ok"], ["Karthik R., CCS", "96% audit", "ok"], ["Anitha V., RCM", "94% denial score", "ok"]] } },
  { icon: "layers", label: "Hiring Flow", tag: "Rounds in order", title: "Run every round from one flow",
    desc: "Candidates move through the rounds you set: skill exam, technical interview, HR interview and offer approval.",
    points: ["Each round has its own owner", "Auto-allocate interviewers or assign by hand", "Admin approves the offer before it is released"],
    mock: { title: "Hiring Flow", chip: "4 rounds", rows: [["Skill exam", "Auto", ""], ["Technical round", "Panel", "gold"], ["HR round", "HR login", "gold"], ["Offer approval", "Admin", "ok"]] } },
  { icon: "headset", label: "Panel Members", tag: "Separate logins", title: "Give each interviewer and HR their own login",
    desc: "Add panel members and HR executives from the dashboard. Each signs in separately and sees only the round they run.",
    points: ["Technical panel members", "HR executives with their own login", "Feedback goes back to the admin automatically"],
    mock: { title: "Panel Members", chip: "6 active", rows: [["Technical panel", "4", ""], ["HR executives", "2", ""], ["Rounds pending", "5", "gold"]] } },
  { icon: "chart", label: "Reports", tag: "Numbers for leadership", title: "Report on hiring without exporting spreadsheets",
    desc: "See time to hire, offer acceptance and funnel conversion by role, ready to share with your leadership.",
    points: ["Time to hire by role", "Offer acceptance rate", "Funnel conversion by round"],
    mock: { title: "Reports", chip: "This quarter", rows: [["Average time to hire", "14 days", "ok"], ["Offer acceptance", "88%", "ok"], ["Replacements used", "0", ""]] } },
];

const HIRING_FLOW = [
  { icon: "inbox", title: "Application", text: "Candidate applies to your job post." },
  { icon: "shield", title: "Admin review", text: "Your admin approves who moves ahead." },
  { icon: "code", title: "Skill exam", text: "Candidate sits the proctored exam.", tag: "Auto" },
  { icon: "headset", title: "Technical round", text: "Panel member interviews and scores.", tag: "Panel login" },
  { icon: "user", title: "HR round", text: "HR executive recommends with feedback.", tag: "HR login" },
  { icon: "check", title: "Offer approval", text: "Admin approves the offer letter." },
  { icon: "send", title: "Offer released", text: "Offer goes to the candidate." },
];

export default function ForCompanies() {
  const rootRef = useRef(null);
  useReveal(rootRef);
  const [activeTab, setActiveTab] = useState("all");
  const [openFaq, setOpenFaq] = useState(0);
  const shown = CANDIDATES.filter((c) => activeTab === "all" || c.spec === activeTab);

  return (
    <div className="lp" ref={rootRef}>
      <DpHero
        theme="t-comp"
        active={1}
        pill={"For RCM hiring teams \u00B7 India-first"}
        pillIcon="building"
        title={<>Hire RCM talent that&rsquo;s <em>verified.</em></>}
        sub="Stop sifting through 200 resumes to find 1 qualified hire."
        desc="Talentera sends you up to 5 hand-curated, specialty-matched and verified candidates, so your medical coding recruitment moves from weeks to days."
        ctas={[
          { label: "Open company dashboard", to: "/companies/home" },
          { label: "Request a shortlist", to: "/companies/jobs", kind: "line" },
        ]}
        stats={[
          { value: "14 days", label: "Average time to hire" },
          { value: "88%", label: "Offer acceptance" },
          { value: "\u20B90", label: "Upfront cost" },
        ]}
        visual={
          <DashWindow
            light
            title="talentera.in / companies"
            brand="Company dashboard"
            active={0}
            items={[
              { icon: "home", label: "Recruitment Overview" },
              { icon: "briefcase", label: "Job Posts" },
              { icon: "target", label: "Custom Rubric" },
              { icon: "users", label: "Candidates", badge: "126" },
              { icon: "layers", label: "Hiring Flow" },
              { icon: "headset", label: "Panel Members" },
              { icon: "chart", label: "Reports" },
            ]}
          >
            <div className="dpw-head"><div><h4>Recruitment Overview</h4><small>Sample view</small></div><span className="dpw-chip ok">Gold trust</span></div>
            <div className="dpw-grid c3">
              <Kpi label="Open roles" value="8" />
              <Kpi label="Candidates" value="126" tone="blue" />
              <Kpi label="Offers out" value="3" tone="green" />
            </div>
            <div className="dpw-block">
              <div className="dpw-label">Candidates by round</div>
              <div className="dp-funnel">
                {[["Applied", 126, 100], ["Exam passed", 74, 62], ["Technical", 41, 40], ["HR round", 22, 26], ["Offer", 9, 14]].map(([l, n, w]) => (
                  <div key={l}><span>{l}</span><i style={{ width: `${w}%` }} /><b>{n}</b></div>
                ))}
              </div>
            </div>
          </DashWindow>
        }
      />

      {/* company dashboard tour */}
      <section className="lp-section">
        <div className="lp-wrap">
          <Head
            eyebrow="Inside your company dashboard"
            title="One sidebar runs your whole hiring process"
            lead="Pick a section to see what your team gets from it."
          />
          <Tour items={TOUR} layout="top" />
        </div>
      </section>

      {/* hiring flow */}
      <section className="lp-section lp-alt" id="how-it-works">
        <div className="lp-wrap">
          <Head
            eyebrow="How a hire moves through Talentera"
            title="From application to offer letter in seven steps"
            lead="Each round has its own owner and its own login, so nobody sees more than they need to."
          />
          <Rail steps={HIRING_FLOW} variant="h" />
        </div>
      </section>

      {/* the old way vs Talentera */}
      <section className="lp-section">
        <div className="lp-wrap">
          <Head
            eyebrow="The old hiring way vs Talentera"
            title="You have been hiring RCM talent the slow way"
            lead="Traditional medical coding recruitment agencies can leave hiring teams sorting through large resume pools, spending weeks on screening, and manually checking whether a candidate's experience and credentials are real."
          />
          <div className="lp-g4">
            {OLD_WAY.map((o, i) => (
              <div className="lp-feat old lp-rv" key={o.title} style={{ transitionDelay: `${i * 80}ms` }}>
                <div className="ico"><Ic n={o.icon} size={26} /></div>
                <h3>{o.title}</h3>
                <p className="lp-sub">{o.lead}</p>
                <p style={{ marginTop: 10 }}>{o.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* verification layers */}
      <section className="lp-section">
        <div className="lp-wrap">
          <Head
            eyebrow="Our verification engine"
            title="4 layers of verification before a profile reaches you"
            lead="Every candidate goes through structured verification, giving recruiters more visibility into identity, credentials, skills, and professional communication."
          />
          <div className="lp-g4">
            {LAYERS.map((l, i) => (
              <div className="lp-feat lp-rv" key={l.title} style={{ transitionDelay: `${i * 80}ms` }}>
                <span className="num">0{i + 1}</span>
                <div className="ico"><Ic n={l.icon} size={26} /></div>
                <h3>{l.title}</h3>
                <p>{l.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* benefits */}
      <section className="lp-section lp-night lp-dark">
        <div className="lp-wrap">
          <Head
            eyebrow="Why trust Talentera"
            title="Hire faster, scale higher, with more confidence"
            lead="Built for US healthcare RCM, medical coding, billing, and AR operations, Talentera helps hiring teams find and evaluate relevant talent with greater speed and visibility."
          />
          <div className="lp-g3">
            {BENEFITS.map((b, i) => (
              <div className="lp-feat lp-rv" key={b.title} style={{ transitionDelay: `${(i % 3) * 80}ms` }}>
                <div className="ico"><Ic n={b.icon} size={26} /></div>
                <h3>{b.title}</h3>
                <p>{b.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* stats band */}
      <section className="lp-stats">
        <div className="lp-wrap">
          <div className="lp-stats-grid four">
            {STATS.map((s) => <div key={s.label}><strong>{s.value}</strong><span>{s.label}</span></div>)}
          </div>
        </div>
      </section>

      {/* talent directory preview */}
      <section className="lp-section lp-alt">
        <div className="lp-wrap">
          <Head
            eyebrow="Explore the verified pool"
            title="Search 12,480+ pre-vetted RCM professionals"
            lead="Preview verified profiles available for immediate interview across top RCM hubs."
          />
          <div className="lp-center-cta" style={{ marginTop: 0, marginBottom: 34 }}>
            <div className="lp-tabs lp-rv" role="tablist" style={{ marginBottom: 0 }}>
              {TABS.map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={activeTab === k} className={`lp-tab${activeTab === k ? " on" : ""}`} onClick={() => setActiveTab(k)}>{label}</button>
              ))}
            </div>
          </div>
          <div className="lp-g3">
            {shown.map((c) => (
              <div className="lp-cand" key={c.name}>
                <div className="lp-cand-top">
                  <div className="av">{c.name.charAt(0)}</div>
                  <div><h3>{c.name}</h3><p className="meta">{c.title} &middot; {c.exp} &middot; {c.city}</p></div>
                </div>
                <div className="badge"><Ic n="check" size={13} sw={3} /> {c.cert}</div>
                <div className="chips"><span>{c.audit}</span><span>{c.shift}</span></div>
              </div>
            ))}
          </div>
          <div className="lp-center-cta">
            <div className="lp-cta" style={{ justifyContent: "center", marginTop: 0 }}>
              <Link to="/companies/register" className="lp-btn lp-btn-gold">Browse all candidates <Ic n="arrow" size={18} /></Link>
              <Link to="/companies/jobs" className="lp-btn lp-btn-line">Request a shortlist / post a job</Link>
            </div>
          </div>
        </div>
      </section>

      {/* testimonials */}
      <section className="lp-section">
        <div className="lp-wrap">
          <Head eyebrow="Proven corporate results" title="Trusted by healthcare RCM hiring teams" />
          <div className="lp-g3">
            {TESTIMONIALS.map((t, i) => (
              <div className="lp-quote lp-rv" key={t.who} style={{ transitionDelay: `${i * 80}ms` }}>
                <span className="qi"><Ic n="quote" size={30} /></span>
                <p>{t.quote}</p>
                <footer><span className="av">{t.ini}</span><div><b>{t.who}</b><small>{t.role}</small></div></footer>
              </div>
            ))}
          </div>
        </div>
      </section>

      <Faq
        id="faq"
        items={FAQS}
        open={openFaq}
        setOpen={setOpenFaq}
        eyebrow="Company FAQ"
        title="Everything hiring managers ask"
        lead="Straight answers on shortlists, verification, pricing and replacements."
      />

      <FinalCta
        eyebrow={"Pay on placement \u00B7 zero subscription fees \u00B7 90-day guarantee"}
        title="Transform your RCM hiring today"
        lead="Join 342+ US healthcare RCM companies hiring pre-verified medical coders, billers, and AR specialists across India. Active hiring hubs in Chennai, Hyderabad, Bangalore, Coimbatore, Mumbai, Noida and pan-India."
        ctas={[
          { label: "Open company dashboard", to: "/companies/home" },
          { label: "Register your company", to: "/companies/register", kind: "line" },
        ]}
      />

      <Footer />
    </div>
  );
}
