import React, { useState, useEffect, useRef } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import LiquidNavCapsule from "../components/LiquidNavCapsule";
import Footer from "../components/Footer.jsx";
import "../styles/landing.css";
import "../styles/home.css";
import { Ic } from "../components/landing/lpKit.jsx";
import {
  HERO, FEATURES, JOB_TABS, JOBS, PIPELINE, ADVANTAGES, STAGES, EMPLOYER, ACADEMY, PROG_STATS, FAQS,
} from "../components/landing/landingContent.js";

/* ---------- small hooks ---------- */

// 0 when the top of the element reaches `from` of the viewport height, 1 when its bottom reaches `to`
function useScrollProgress(ref, from = 0.85, to = 0.25) {
  const [p, setP] = useState(0);
  useEffect(() => {
    let raf = 0;
    const calc = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const v = Math.max(0, Math.min(1, (vh * from - r.top) / (vh * (from - to) + r.height)));
      setP((old) => (Math.abs(old - v) > 0.004 ? v : old));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(calc); };
    calc();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ref, from, to]);
  return p;
}

function useAnimatedCount(target, isVisible, duration = 1600) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!isVisible) return undefined;
    let raf;
    let start = null;
    const tick = (ts) => {
      if (start === null) start = ts;
      const p = Math.min((ts - start) / duration, 1);
      setCount(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, isVisible, duration]);
  return count;
}

function StatNum({ value, suffix = "", decimals = 0, visible }) {
  const scale = decimals ? 10 : 1;
  const n = useAnimatedCount(Math.round(value * scale), visible, 1700);
  const shown = decimals ? (n / scale).toFixed(decimals) : n.toLocaleString("en-IN");
  return <>{shown}{suffix}</>;
}

// "Top 5%", "3.8x", "96%", "12,480+": counts up from zero once it scrolls into view
function AnimNum({ text }) {
  const str = String(text);
  const m = str.match(/^(\D*?)(\d[\d,]*(?:\.\d+)?)(.*)$/);
  const ref = useRef(null);
  const [vis, setVis] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === "undefined") { setVis(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVis(true); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const raw = m ? m[2] : "0";
  const decimals = raw.includes(".") ? raw.split(".")[1].length : 0;
  const scale = decimals ? 10 ** decimals : 1;
  const n = useAnimatedCount(Math.round(parseFloat(raw.replace(/,/g, "")) * scale), vis, 1700);
  if (!m) return <span className="an" ref={ref}>{str}</span>;
  const shown = decimals ? (n / scale).toFixed(decimals) : (raw.includes(",") ? n.toLocaleString("en-IN") : String(n));
  return <span className="an" ref={ref}>{m[1]}{shown}{m[3]}</span>;
}

/* ---------- static data ---------- */

const FILTERS = [["ALL", "All"], ["R", "RCM"], ["M", "Medical coding"], ["B", "Billing / AR"]];

const STRIP = ["Medical Coding", "AR Calling", "Denial Management", "Charge Entry", "Risk Adjustment (HCC)", "Chart Audit", "Payment Posting", "Claims Follow-up", "Eligibility & Benefits"];

const MANIFESTO = "Job boards collect resumes. Talentera collects proof. Chart audit scores, AI interview results and verified credentials, together in one profile built only for Healthcare RCM.";

const VS_NO = ["Self-written resumes nobody can check", "Cold phone screens for every applicant", "One search box for every industry", "Weeks between application and offer"];
const VS_YES = ["Aadhaar and AAPC / AHIMA verified profiles", "Proctored chart audit scores recruiters can read", "Built only for Healthcare RCM", "4.2x faster, from test to offer letter"];

const SAMPLE_BARS = [["ICD-10-CM", 96], ["CPT", 92], ["Modifiers", 88], ["HCPCS", 90]];

const ROAD_PTS = PIPELINE.map((_, i) => ({ x: 80 + i * (1040 / (PIPELINE.length - 1)), y: i % 2 === 0 ? 190 : 390 }));
const ROAD_PATH = ROAD_PTS.reduce((d, p, i) => {
  if (i === 0) return `M${p.x},${p.y}`;
  const a = ROAD_PTS[i - 1];
  const mx = (a.x + p.x) / 2;
  return `${d} C${mx},${a.y} ${mx},${p.y} ${p.x},${p.y}`;
}, "");

const cityHubs = [
  { city: "Chennai", num: 110, landmark: "Marina Beach \u00B7 Egmore", state: "TAMIL NADU" },
  { city: "Hyderabad", num: 68, landmark: "Charminar \u00B7 Hi-Tech City", state: "TELANGANA" },
  { city: "Coimbatore", num: 36, landmark: "Manchester of South India", state: "TAMIL NADU" },
  { city: "Bangalore", num: 34, landmark: "Garden City \u00B7 IT Capital", state: "KARNATAKA" },
  { city: "Pune", num: 20, landmark: "Oxford of the East", state: "MAHARASHTRA" },
  { city: "Noida", num: 13, landmark: "NCR Tech Corridor", state: "UTTAR PRADESH" },
  { city: "Trichy", num: 12, landmark: "Rockfort \u00B7 Temple City", state: "TAMIL NADU" },
  { city: "Kerala", num: 11, landmark: "God's Own Country \u00B7 Backwaters", state: "KERALA" },
  { city: "Andhra Pradesh", num: 6, landmark: "Coastal AP \u00B7 Vizag & Tirupathi", state: "ANDHRA PRADESH" },
  { city: "Mumbai", num: 6, landmark: "Gateway of India \u00B7 Financial Capital", state: "MAHARASHTRA" },
  { city: "Other Cities", num: 12, landmark: "Pan-India \u00B7 Across 8 hubs", state: "PAN-INDIA" },
];

const cityCompaniesData = {
  Mumbai: [
    { name: "Atos", type: "R", typeLabel: "RCM" },
    { name: "H2 RCM Healthcare", type: "B", typeLabel: "BILLING/AR" },
    { name: "Health Prime", type: "R", typeLabel: "RCM" },
    { name: "IKS Health Care", type: "B", typeLabel: "BILLING/AR" },
    { name: "Sagility Healthcare", type: "B", typeLabel: "BILLING/AR" },
    { name: "Ascent Business Solutions", type: "R", typeLabel: "RCM" },
  ],
  Chennai: [
    { name: "Access Healthcare", type: "R", typeLabel: "RCM" },
    { name: "Omega Healthcare", type: "M", typeLabel: "MEDICAL CODING" },
    { name: "GeBBS Healthcare Solutions", type: "B", typeLabel: "BILLING/AR" },
    { name: "Vee Technologies", type: "M", typeLabel: "MEDICAL CODING" },
    { name: "AGS Health", type: "R", typeLabel: "RCM" },
    { name: "CareStack", type: "B", typeLabel: "BILLING/AR" },
  ],
  Hyderabad: [
    { name: "Optum Global Solutions", type: "R", typeLabel: "RCM" },
    { name: "CorroHealth", type: "M", typeLabel: "MEDICAL CODING" },
    { name: "Legato Health Technologies", type: "B", typeLabel: "BILLING/AR" },
    { name: "R1 RCM", type: "R", typeLabel: "RCM" },
  ],
};

/* ---------- feature artwork (right side of the candidate section) ---------- */

function FeatureArt({ id }) {
  if (id === "profile") {
    return (
      <div className="hm-art">
        <div className="big"><AnimNum text="98%" /></div>
        <div className="cap">Profile complete &middot; All Star</div>
        <div className="chips">
          {["CPC Certified", "ICD-10-CM", "CPT Coding", "ED Auditing", "E/M Guidelines", "HIPAA"].map((s, i) => <span key={s} style={{ "--i": i }}>{s}</span>)}
        </div>
        <span className="smp">Sample profile</span>
      </div>
    );
  }
  if (id === "assessment") {
    return (
      <div className="hm-art">
        <div className="big"><AnimNum text="Top 5%" /></div>
        <div className="cap">National percentile</div>
        <div className="nums4">
          {SAMPLE_BARS.map(([n, v]) => <div key={n}><b><AnimNum text={`${v}%`} /></b><span>{n}</span></div>)}
        </div>
        <span className="smp">Sample result</span>
      </div>
    );
  }
  if (id === "interview") {
    return (
      <div className="hm-art">
        <div className="big"><AnimNum text="94%" /></div>
        <div className="cap">AI interview score</div>
        <div className="chips">
          {["Terminology", "Clarity", "Pacing", "Confidence"].map((s, i) => <span key={s} style={{ "--i": i }}>{s}</span>)}
        </div>
      </div>
    );
  }
  if (id === "verification") {
    return (
      <div className="hm-art">
        <div className="big"><AnimNum text="100%" /></div>
        <div className="cap">Aadhaar e-KYC verified</div>
        <div className="rows">
          {[["Government ID", "Verified"], ["Proctored audit trail", "Logged"], ["Academy endorsement", "Active"]].map(([a, b], i) => (
            <div key={a} style={{ "--i": i }}>{a}<b>{b}</b></div>
          ))}
        </div>
      </div>
    );
  }
  if (id === "matching") {
    return (
      <div className="hm-art">
        <div className="big"><AnimNum text="96%" /></div>
        <div className="cap">Top job match</div>
        <div className="rows">
          {JOBS.slice(0, 3).map((j, i) => <div key={j.id} style={{ "--i": i }}>{j.title}<b>{j.match}%</b></div>)}
        </div>
      </div>
    );
  }
  return (
    <div className="hm-art">
      <div className="big"><AnimNum text="3.8x" /></div>
      <div className="cap">More recruiter views</div>
      <div className="rows">
        {[["CorroHealth", "Interview invite"], ["Optum Global Solutions", "Viewed profile"], ["Omega Healthcare", "Saved profile"]].map(([a, b], i) => (
          <div key={a} style={{ "--i": i }}>{a}<b>{b}</b></div>
        ))}
      </div>
      <span className="smp">Sample activity</span>
    </div>
  );
}

/* ---------- scroll-lit manifesto ---------- */

function Manifesto() {
  const ref = useRef(null);
  const p = useScrollProgress(ref, 0.88, 0.5);
  const words = MANIFESTO.split(" ");
  const lit = Math.round(p * words.length * 1.05);
  return (
    <p className="hm-big" ref={ref}>
      {words.map((w, i) => (
        <span key={i} className={`hw${i < lit ? " on" : ""}${w.startsWith("proof") ? " gd" : ""}`}>{w}{" "}</span>
      ))}
    </p>
  );
}

/* ---------- the 7-step road ---------- */

function Road() {
  const ref = useRef(null);
  const p = useScrollProgress(ref, 0.8, 0.45);
  const n = PIPELINE.length;
  return (
    <div className="hm-roadbox" ref={ref}>
      <svg viewBox="0 0 1200 560" preserveAspectRatio="none" aria-hidden="true">
        <path className="base" d={ROAD_PATH} />
        <path className="prog" d={ROAD_PATH} pathLength="1" strokeDasharray="1" strokeDashoffset={1 - p} />
      </svg>
      {PIPELINE.map((s, i) => {
        const pt = ROAD_PTS[i];
        const lit = p >= i / (n - 1) - 0.02;
        return (
          <div key={s.title} className={`hm-stop ${i % 2 === 0 ? "up" : "down"}${lit ? " lit" : ""}`} style={{ left: `${(pt.x / 1200) * 100}%`, top: `${(pt.y / 560) * 100}%` }}>
            <span className="hm-node">{i + 1}</span>
            <div className="hm-stoptxt">
              <h4>{s.title}</h4>
              <p>{s.desc}</p>
              <em>{s.tag}</em>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- page ---------- */

export default function Landing() {
  const navigate = useNavigate();
  const location = useLocation();
  const rootRef = useRef(null);
  const statsRef = useRef(null);
  const [aud, setAud] = useState("candidates");
  const [switched, setSwitched] = useState(false);
  const [feat, setFeat] = useState(0);
  const [userPicked, setUserPicked] = useState(false);
  const [jobTab, setJobTab] = useState("ALL");
  const [openFaq, setOpenFaq] = useState(0);
  const [activeCity, setActiveCity] = useState("Chennai");
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [statsVisible, setStatsVisible] = useState(false);

  // scroll to a section when the URL has a hash such as /#faq or /#candidates
  useEffect(() => {
    const id = (location.hash || "").replace("#", "");
    if (!id) return;
    const target = id === "audiences" ? "candidates" : id;
    const el = document.getElementById(target);
    if (el) el.scrollIntoView({ behavior: "smooth" });
  }, [location]);

  // scroll progress bar and hero parallax: written straight to CSS variables, no re-render
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    let raf = 0;
    const upd = () => {
      raf = 0;
      const y = window.scrollY || 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      root.style.setProperty("--sy", String(Math.round(y)));
      root.style.setProperty("--hm-p", Math.min(1, y / max).toFixed(4));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(upd); };
    upd();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); if (raf) cancelAnimationFrame(raf); };
  }, []);

  // reveal on scroll, and start the count-up when the numbers band shows
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const items = root.querySelectorAll(".hm-rv, .hm-obs");
    if (typeof IntersectionObserver === "undefined") {
      items.forEach((el) => el.classList.add("in"));
      setStatsVisible(true);
      return undefined;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add("in");
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.15 });
    items.forEach((el) => io.observe(el));
    const so = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) setStatsVisible(true);
    }, { threshold: 0.3 });
    if (statsRef.current) so.observe(statsRef.current);
    return () => { io.disconnect(); so.disconnect(); };
  }, []);

  // feature list advances by itself until the visitor picks one
  useEffect(() => {
    if (userPicked) return undefined;
    const t = setInterval(() => setFeat((x) => (x + 1) % FEATURES.length), 6500);
    return () => clearInterval(t);
  }, [userPicked]);

  const onHeroMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const el = rootRef.current;
    if (!el) return;
    el.style.setProperty("--mx", (((e.clientX - r.left) / r.width) - 0.5).toFixed(3));
    el.style.setProperty("--my", (((e.clientY - r.top) / r.height) - 0.5).toFixed(3));
  };

  const h = HERO[aud];
  const f = FEATURES[feat];
  const jobs = JOBS.filter((j) => jobTab === "ALL" || j.category === jobTab);
  const hub = cityHubs.find((x) => x.city === activeCity) || cityHubs[0];
  const cityCos = cityCompaniesData[hub.city] || [
    { name: `${hub.city} RCM Solutions`, type: "R", typeLabel: "RCM" },
    { name: `${hub.city} Medical Billing Inc`, type: "B", typeLabel: "BILLING/AR" },
    { name: `Global Healthcare ${hub.city}`, type: "M", typeLabel: "MEDICAL CODING" },
  ];
  const shownCos = cityCos.filter((c) => activeFilter === "ALL" || c.type === activeFilter);
  const companyNames = Object.values(cityCompaniesData).flat().map((c) => c.name).filter((n, i, arr) => arr.indexOf(n) === i);
  const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  return (
    <div className="hm" ref={rootRef}>
      <div className="hm-progress" aria-hidden="true" />

      {/* ============ HERO ============ */}
      <section className="hm-hero" onMouseMove={onHeroMove}>
        <div className="hm-sun" aria-hidden="true" />
        <picture>
          <source media="(max-width: 640px)" srcSet="/landing/hero-interview.jpg" />
          <img className="hm-banner" src="/landing/hero-interview.jpg" alt="" aria-hidden="true" />
        </picture>

        <div className="hm-nav">
          <LiquidNavCapsule
            activeTab={h.tab}
            onTabChange={(idx) => {
              if (idx === 0) { setAud("candidates"); setSwitched(true); }
              else if (idx === 1) { setAud("companies"); setSwitched(true); }
              else if (idx === 2) { setAud("academies"); setSwitched(true); }
              else if (idx === 4) {
                const el = document.getElementById("how-it-works");
                if (el) el.scrollIntoView({ behavior: "smooth" });
              }
            }}
            items={[
              { label: "For Candidates", icon: "fa-solid fa-user", link: "/candidates" },
              { label: "For Companies", icon: "fa-solid fa-briefcase", link: "/companies" },
              { label: "For Academies", icon: "fa-solid fa-landmark", link: "/academy" },
              { label: "College Dashboard", icon: "fa-solid fa-building-columns", link: "/colleges" },
              { label: "How it Works", icon: "fa-solid fa-circle-play", link: "#how-it-works" },
            ]}
          />
        </div>

        <div className="hm-wrap hm-hero-in">
          <div className={switched ? "hm-sw" : ""}>
            <div className="hm-eyebrow" key={`e-${aud}`}><i />{h.eyebrow}</div>
            <h1 className="hm-h1" aria-label="Where talent becomes trusted.">
              <span className="ln" aria-hidden="true"><span className="wd" style={{ "--i": 0 }}>Where</span><span className="wd" style={{ "--i": 1 }}>talent</span></span>
              <span className="ln" aria-hidden="true"><span className="wd" style={{ "--i": 2 }}>becomes</span><span className="wd gd" style={{ "--i": 3 }}>trusted.</span></span>
            </h1>
            <div key={aud}>
              <p className="hm-tag">{h.tagline}</p>
              <p className="hm-hdesc">{h.description}</p>
              <div className="hm-btns">
                <Link to={h.primary.to} className="hm-btn gold">{h.primary.label} <Ic n="arrow" size={18} /></Link>
                <Link to={h.secondary.to} className="hm-btn line">{h.secondary.label}</Link>
              </div>
              <ul className="hm-pts">{h.points.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          </div>

          <div className="hm-hero-art" aria-hidden="true">
            <img src="/landing/claim-form.svg" alt="" />
          </div>
        </div>

        <div className="hm-hero-stats">
          <div className="hm-wrap">
            <div className="st"><strong><AnimNum text="342+" /></strong><span>Verified hiring companies</span></div>
            <div className="st"><strong><AnimNum text="12,480+" /></strong><span>Verified candidates</span></div>
            <div className="st"><strong><AnimNum text="94.2%" /></strong><span>Placement rate</span></div>
            <div className="st"><strong><AnimNum text="100%" /></strong><span>Credential verification</span></div>
          </div>
        </div>
      </section>

      {/* ============ ROLE STRIP ============ */}
      <div className="hm-strip" aria-hidden="true">
        <div className="tr">
          {[...STRIP, ...STRIP, ...STRIP, ...STRIP].map((s, i) => <span key={i}>{s}</span>)}
        </div>
      </div>

      {/* ============ MANIFESTO ============ */}
      <section className="hm-man" id="why">
        <div className="hm-wrap">
          <div className="hm-kicker hm-rv">Why Talentera</div>
          <Manifesto />
        </div>
        <div className="hm-roles hm-rv" aria-hidden="true">
          <div className="tr">
            {[...companyNames, ...companyNames].map((n, i) => <span key={i}>{n}</span>)}
          </div>
        </div>
      </section>

      {/* ============ VERSUS ============ */}
      <section className="hm-vs">
        <div className="hm-wrap">
          <div className="hm-kicker hm-rv">The difference</div>
          <h2 className="hm-h2 hm-rv">Not another <em>job board.</em></h2>
          <div className="hm-vs-grid">
            <div className="hm-vs-col no hm-rv l">
              <h3>The usual way</h3>
              <ul>{VS_NO.map((t, i) => <li key={t}><b>0{i + 1}</b><span>{t}</span></li>)}</ul>
            </div>
            <div className="hm-vs-col yes hm-rv r">
              <h3>The Talentera way</h3>
              <ul>{VS_YES.map((t, i) => <li key={t}><b>0{i + 1}</b><span>{t}</span></li>)}</ul>
            </div>
          </div>
        </div>
      </section>

      {/* ============ CANDIDATE FEATURES ============ */}
      <section className="hm-feat" id="candidates">
        <span id="student-features" />
        <div className="hm-wrap">
          <div className="hm-kicker hm-rv">For candidates</div>
          <h2 className="hm-h2 hm-rv">Everything you need to get <em>hired</em> in one place.</h2>
          <div className="hm-feat-grid">
            <ul className="hm-flist">
              {FEATURES.map((ft, i) => (
                <li key={ft.id} className={`hm-frow${feat === i ? " on" : ""}`}>
                  <button type="button" aria-expanded={feat === i} onClick={() => { setFeat(i); setUserPicked(true); }}>
                    <span className="n">0{i + 1}</span>
                    <span className="t">{ft.title}</span>
                    <span className="pm"><Ic n="plus" size={20} sw={2.6} /></span>
                  </button>
                  <div className="hm-fbody">
                    <div>
                      <p className="d">{ft.desc}</p>
                      <ul>{ft.points.map((pt) => <li key={pt}>{pt}</li>)}</ul>
                      <Link to={ft.cta.to} className="go">{ft.cta.label} <Ic n="arrow" size={18} /></Link>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="hm-stage" aria-hidden="true">
              <FeatureArt key={f.id} id={f.id} />
            </div>
          </div>
        </div>
      </section>

      {/* ============ JOBS ============ */}
      <section className="hm-jobs" id="opportunities">
        <div className="hm-wrap">
          <div className="hm-kicker hm-rv">Live opportunities</div>
          <h2 className="hm-h2 hm-rv">Healthcare RCM roles, <em>matched</em> to your skills.</h2>
          <div className="hm-jobmeta hm-rv">
            <div>420+<span>Open roles</span></div>
            <div>5<span>Role families</span></div>
            <div>8<span>Hiring hubs</span></div>
          </div>
          <div className="hm-tabs" role="tablist">
            {JOB_TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={jobTab === t.id} className={jobTab === t.id ? "on" : ""} onClick={() => setJobTab(t.id)}>
                {t.label}<small>{t.count}</small>
              </button>
            ))}
          </div>
          <div>
            {jobs.map((j, idx) => (
              <Link to="/jobs" key={`${jobTab}-${j.id}`} className="hm-job" style={{ "--i": idx }}>
                <span className="lg">{j.initial}</span>
                <div>
                  <h3>{j.title}</h3>
                  <p className="co">{j.company}</p>
                  <span className="urg">{j.urgency}</span>
                </div>
                <div className="loc">{j.location}<small>{j.workModel} &middot; {j.exp}</small></div>
                <div className="sal">{j.salary}<small>{j.shift}</small></div>
                <div className="mt">{j.match}%<i style={{ "--w": `${j.match}%` }} /></div>
                <span className="ar"><Ic n="arrow" size={22} /></span>
              </Link>
            ))}
          </div>
          <div className="hm-btns">
            <Link to="/jobs" className="hm-btn navy">Explore all Healthcare RCM jobs <Ic n="arrow" size={18} /></Link>
          </div>
        </div>
      </section>

      {/* ============ HOW IT WORKS ============ */}
      <section className="hm-road dk" id="how-it-works">
        <div className="hm-wrap">
          <div className="hm-kicker hm-rv">How it works</div>
          <h2 className="hm-h2 hm-rv">From profile to offer letter in <em>seven steps.</em></h2>
          <p className="hm-lead hm-rv">Scroll down and follow the road. Every step adds proof to your profile.</p>
          <Road />
        </div>
      </section>

      {/* ============ ADVANTAGES ============ */}
      <section className="hm-adv dk" id="student-advantage">
        <div className="hm-wrap">
          <div className="hm-kicker hm-rv">The Talentera advantage</div>
          <h2 className="hm-h2 hm-rv">Eight reasons candidates <em>start here.</em></h2>
          <div className="hm-adv-grid">
            {ADVANTAGES.map((a, i) => (
              <div key={a.title} className="hm-adv-item hm-rv" style={{ "--d": `${(i % 2) * 120}ms` }}>
                <span className="no">0{i + 1}</span>
                <div>
                  <h3>{a.title}</h3>
                  <p>{a.desc}</p>
                  <span className="bd">{a.badge}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ PROGRESSION + NUMBERS ============ */}
      <section className="hm-prog" id="progression">
        <div className="hm-wrap">
          <div className="hm-kicker hm-rv">The verification journey</div>
          <h2 className="hm-h2 hm-rv">Six stages. <em>One verified profile.</em></h2>
          <p className="hm-lead hm-rv">Each stage adds context and credibility that recruiters can see.</p>
          <div className="hm-tl hm-obs">
            {STAGES.map((s) => (
              <div key={s.title} className="st">
                <h4>{s.title}</h4>
                <p>{s.sub}</p>
                <span className="mt">{s.metric}</span>
              </div>
            ))}
          </div>
          <div className="hm-nums" ref={statsRef}>
            {PROG_STATS.map((s) => (
              <div key={s.label}>
                <strong><StatNum value={s.value} suffix={s.suffix} decimals={s.decimals || 0} visible={statsVisible} /></strong>
                <span>{s.label}</span>
                <em>{s.sub}</em>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ EMPLOYERS ============ */}
      <section className="hm-emp hm-emp-simple" id="companies-hiring">
        <div className="hm-wrap">
          <div className="hm-kicker hm-rv">{EMPLOYER.eyebrow}</div>
          <h2 className="hm-h2 hm-rv hm-emp-title">{EMPLOYER.title}</h2>
          <p className="hm-lead hm-rv">{EMPLOYER.lead}</p>
          <ul className="hm-emp-list">
            {EMPLOYER.features.map((x) => (
              <li key={x.title} className="hm-rv">
                <span className="ic"><Ic n={x.icon} size={20} /></span>
                <div><b>{x.title}</b><span>{x.sub}</span></div>
              </li>
            ))}
          </ul>
          <div className="hm-btns">
            <Link to="/companies/register" className="hm-btn navy">Browse Verified Candidates <Ic n="arrow" size={18} /></Link>
            <Link to="/companies" className="hm-btn line ink">How hiring works</Link>
          </div>
        </div>
      </section>

      {/* ============ ACADEMIES ============ */}
      <section className="hm-acad dk" id="academy-partnership">
        <div className="hm-wrap hm-acad-grid">
          <div>
            <div className="hm-kicker hm-rv">{ACADEMY.eyebrow}</div>
            <h2 className="hm-h2 hm-rv" style={{ fontSize: "clamp(32px, 4.2vw, 58px)" }}>{ACADEMY.title}</h2>
            <p className="hm-lead hm-rv">{ACADEMY.lead}</p>
            <ul className="hm-points">
              {ACADEMY.features.map((x) => (
                <li key={x.title} className="hm-rv">
                  <span className="ic"><Ic n={x.icon} size={20} /></span>
                  <div><b>{x.title}</b><span>{x.sub}</span></div>
                </li>
              ))}
            </ul>
            <p className="hm-note"><Ic n="academy" size={18} /> {ACADEMY.note}</p>
            <div className="hm-btns">
              <Link to="/academy" className="hm-btn gold">Partner With Talentera <Ic n="arrow" size={18} /></Link>
              <Link to="/academy/login" className="hm-btn line">Academy Portal Login</Link>
            </div>
          </div>
          <div className="hm-cnt-wrap">
            <div className="hm-batch"><span>{ACADEMY.cockpit.label}</span><span>{ACADEMY.cockpit.batch}</span></div>
            <div className="hm-cnt">
              {ACADEMY.cockpit.rows.map((r, i) => (
                <div key={r.label} className="hm-cnt-row hm-rv" style={{ "--d": `${i * 140}ms` }}>
                  <strong><AnimNum text={(r.value.match(/\(([^)]+)\)/) || [])[1] || `${r.pct}%`} /></strong>
                  <div>
                    <b>{r.label}</b>
                    <span>{(r.value.match(/^[^(]+/) || [""])[0].trim()} students</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ============ HUBS ============ */}
      <section className="hm-hubs" id="locations">
        <div className="hm-wrap">
          <div className="hm-kicker hm-rv">Hiring hubs</div>
          <h2 className="hm-h2 hm-rv">342 RCM companies. <em>14 states.</em></h2>
          <div className="hm-hub-grid">
            <ul className="hm-cities">
              {cityHubs.map((c) => (
                <li key={c.city}>
                  <button type="button" className={activeCity === c.city ? "on" : ""} onClick={() => { setActiveCity(c.city); setActiveFilter("ALL"); }}>
                    <span className="c">{c.city}</span><span className="n">{c.num}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="hm-hubinfo">
              <div className="big" key={hub.city}>{hub.num}</div>
              <div className="sub">Companies hiring &middot; {hub.landmark} &middot; {hub.state}</div>
              <div className="hm-hubfilters">
                {FILTERS.map(([k, l]) => <button key={k} type="button" className={activeFilter === k ? "on" : ""} onClick={() => setActiveFilter(k)}>{l}</button>)}
              </div>
              <div className="hm-cos">
                {shownCos.map((c, i) => (
                  <button key={`${hub.city}-${c.name}`} type="button" className="hm-co" style={{ animationDelay: `${i * 60}ms` }} onClick={() => navigate("/jobs")}>
                    <span className="lg">{initials(c.name)}</span>
                    <div><b>{c.name}</b><em>{c.typeLabel}</em></div>
                  </button>
                ))}
                {shownCos.length === 0 && <p className="hm-lead" style={{ marginTop: 12 }}>No companies listed for this filter yet.</p>}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============ FAQ ============ */}
      <section className="hm-faq" id="faq">
        <div className="hm-wrap hm-faq-grid">
          <div className="hm-faq-side">
            <div className="hm-kicker hm-rv">FAQ</div>
            <h2 className="hm-h2 hm-rv" style={{ fontSize: "clamp(34px, 4.4vw, 60px)" }}>Questions, <em>answered.</em></h2>
          </div>
          <div>
            {FAQS.map((q, i) => (
              <div key={q.q} className={`hm-q${openFaq === i ? " open" : ""}`}>
                <button type="button" aria-expanded={openFaq === i} onClick={() => setOpenFaq(openFaq === i ? -1 : i)}>
                  <span>{q.q}</span>
                  <span className="pm"><Ic n="plus" size={18} sw={2.6} /></span>
                </button>
                <div className="ans"><div><p>{q.a}</p></div></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ FINAL CTA ============ */}
      <section className="hm-end dk">
        <div className="hm-wrap">
          <div className="hm-kicker hm-rv">Join Talentera</div>
          <h2 className="hm-h2 hm-rv">Start where <em>trust</em> begins.</h2>
          <p className="hm-lead hm-rv">Build a verified Healthcare RCM profile, hire pre-verified talent, or partner your institute with Talentera.</p>
          <div className="hm-btns hm-rv">
            <Link to="/register" className="hm-btn gold">Build Your Free Profile <Ic n="arrow" size={18} /></Link>
            <Link to="/companies/register" className="hm-btn line">Browse Verified Candidates</Link>
            <Link to="/academy" className="hm-btn line">Partner With Talentera</Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
