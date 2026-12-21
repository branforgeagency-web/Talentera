// Homepage copy. Every line here comes from the existing Talentera homepage.
// Icon names refer to the inline icon set in components/landing/lpKit.jsx.

export const HERO = {
  candidates: {
    tab: 0,
    eyebrow: "For medical coders & healthcare professionals",
    pillIcon: "shield",
    tagline: "Build Your Profile. Prove Your Skills. Get Discovered by Top Healthcare Companies.",
    description: "Join India's #1 Healthcare RCM talent platform. Verify your AAPC/AHIMA credentials, prove your skills with hospital chart audits, practice AI mock interviews, and connect with 342+ verified hiring companies.",
    primary: { label: "Build Your Free Profile", to: "/register" },
    secondary: { label: "Explore Healthcare RCM Jobs", to: "/jobs" },
    points: ["Free for Candidates", "Verified Talent Profiles", "Healthcare RCM Opportunities"],
    main: { pill: "Skills verified", initials: "AK", name: "Arun Kumar", spec: "Medical Coding Pro", meta: "Chennai \u00B7 CPC \u00B7 92% Match" },
    side: { pill: "AI interview 94%", initials: "PS", name: "Priya S.", spec: "HCC & Risk Audit", meta: "Hyderabad \u00B7 Ready to Hire" },
  },
  companies: {
    tab: 1,
    eyebrow: "Enterprise healthcare RCM hiring",
    pillIcon: "building",
    tagline: "Hire Verified Healthcare RCM Talent With Greater Confidence.",
    description: "Discover structured candidate profiles with deeper visibility into clinical skills, AAPC/AHIMA verification, and chart audit performance \u2014 pay only on successful placement.",
    primary: { label: "Browse Verified Candidates", to: "/companies/register" },
    secondary: { label: "Post a Requirement", to: "/companies/jobs" },
    points: ["Free for Candidates", "Verified Talent Profiles", "Healthcare RCM Opportunities"],
    main: { pill: "Top employer", initials: "OG", name: "Optum Healthcare", spec: "12 Coders Hired in 14 Days", meta: "OMR Chennai \u00B7 800+ Coders" },
    side: { pill: "Live AAPC / AHIMA API", initials: "AP", name: "Verified Credentials", spec: "Zero Fake Resumes", meta: "100% Audit-Ready Profiles" },
  },
  academies: {
    tab: 2,
    eyebrow: "Trusted by India's medical institutes",
    pillIcon: "shield",
    tagline: "Your Students. Their Careers. One Powerful Medical Coding Institute Partnership.",
    description: "Partner with India's #1 RCM talent platform. Upload student batches, verify AAPC/AHIMA credentials, assess candidate readiness, and connect qualified graduates with 342+ verified hiring companies.",
    primary: { label: "Partner With Talentera", to: "/academy" },
    secondary: { label: "Academy Portal Login", to: "/academy/login" },
    points: ["1-Click Batch Upload", "AAPC & AHIMA Verification", "\u20B92,500 Placement Reward"],
    main: { pill: "Cohort cockpit", initials: "AC", name: "Apex RCM Academy", spec: "Batch #24 \u00B7 48 Students", meta: "46 / 48 Certified (96%)" },
    side: { pill: "Campus placement", initials: "PL", name: "Partner Placement Drive", spec: "85.4% Placement Rate", meta: "Direct Partner Placements" },
  },
};

export const FEATURES = [
  {
    id: "profile", icon: "user", tab: "Build Your Profile", tag: "Interactive profile",
    title: "Build Your Profile",
    desc: "Create a professional profile that goes beyond a traditional resume.",
    points: [
      "Interactive digital portfolio with verified clinical chart experience",
      "Aadhaar e-KYC instant verification & employer trust badge",
      "Dynamic specialty credentials (CPC, CRC, CPB, Inpatient & ED)",
      "Shareable verified link with 1-click direct recruiter applications",
    ],
    cta: { label: "Create Your Free Profile", to: "/register" },
  },
  {
    id: "assessment", icon: "chart", tab: "Skill Assessment", tag: "Real job benchmarks",
    title: "Skill Assessment",
    desc: "Test your knowledge and understand your professional strengths.",
    points: [
      "Real-world chart audit scenarios based on hospital benchmarks",
      "Instant national percentile ranking against 12,480+ peer candidates",
      "Automated sub-skill breakdown: ICD-10-CM, CPT, Modifiers & HCPCS",
      "Actionable skill gap roadmap with focused improvement guides",
    ],
    cta: { label: "Take Free Assessment", to: "/register" },
  },
  {
    id: "interview", icon: "mic", tab: "AI Mock Interview", tag: "Instant AI feedback",
    title: "AI Mock Interview",
    desc: "Practice realistic interviews and improve your professional confidence.",
    points: [
      "Conversational AI simulates real technical RCM & coding rounds",
      "Real-time evaluation of terminology accuracy, clarity & pacing",
      "Audio voice response analysis with confidence metrics",
      "Question-by-question model answers and targeted coaching",
    ],
    cta: { label: "Practice AI Interview", to: "/register" },
  },
  {
    id: "verification", icon: "award", tab: "Skill Verification", tag: "Skill & profile verification",
    title: "Skill Verification",
    desc: "Add structured proof to the skills behind your professional profile.",
    points: [
      "Tamper-proof digital credentials verified with Government ID",
      "Proctored assessment audit trail with anti-cheating verification",
      "Endorsed by leading healthcare training academies & institutes",
      "Ranked among top verified talent pipelines across India",
    ],
    cta: { label: "Get Verified Now", to: "/register" },
  },
  {
    id: "matching", icon: "target", tab: "Job Matching", tag: "AI match scores",
    title: "Job Matching",
    desc: "Discover Healthcare RCM jobs relevant to your skills and profile.",
    points: [
      "Algorithmic matching against 140+ active hiring companies",
      "Transparent match percentage scores for every job opening",
      "Specialty filters for Medical Coding, Billing, AR & Chart Auditing",
      "Clear salary transparency, shift details & work-from-home options",
    ],
    cta: { label: "Explore Matched Jobs", to: "/jobs" },
  },
  {
    id: "discovered", icon: "search", tab: "Get Discovered", tag: "Recruiter visibility",
    title: "Get Discovered",
    desc: "Make your verified profile visible to relevant hiring companies.",
    points: [
      "Direct recruiter search & filter spotlight for verified graduates",
      "Receive direct interview invitations skipping basic initial screenings",
      "4.2x faster hiring turnaround from application to offer letter",
      "Real-time alerts when top healthcare companies view your profile",
    ],
    cta: { label: "Get Discovered by Recruiters", to: "/register" },
  },
];

export const JOB_TABS = [
  { id: "ALL", label: "All Roles", count: "420+" },
  { id: "CODING", label: "Medical Coding", count: "184" },
  { id: "AR", label: "AR Calling", count: "96" },
  { id: "BILLING", label: "Billing & Claims", count: "78" },
  { id: "AUDIT", label: "Quality Audit", count: "34" },
  { id: "HCC", label: "Risk Adjustment (HCC)", count: "28" },
];

export const JOBS = [
  { id: "job-1", category: "CODING", title: "Medical Coder (CPC / CIC)", company: "Optum Global Solutions", initial: "OG", location: "Chennai (OMR)", workModel: "Hybrid", exp: "2-4 Yrs", shift: "US Night Shift", salary: "\u20B94.8L - \u20B96.5L / yr", match: 96, urgency: "High Demand", skills: ["ICD-10-CM", "CPT-4", "ED Coding", "AAPC CPC"], reasons: ["AAPC CPC Verified Credential", "96% Proctored Chart Audit", "Epic EHR Certified"] },
  { id: "job-2", category: "AR", title: "AR Caller & Denial Specialist", company: "Omega Healthcare", initial: "OH", location: "Bangalore (Whitefield)", workModel: "On-site", exp: "1-3 Yrs", shift: "US Night Shift", salary: "\u20B93.8L - \u20B95.2L / yr", match: 92, urgency: "Fast Track", skills: ["AR Calling", "Payer Rules", "Denial Resolution", "Communication"], reasons: ["AI Voice Readiness 94%", "A/R Aging Resolution Certified", "US Payer Portal Ready"] },
  { id: "job-3", category: "BILLING", title: "Medical Biller & Claims Lead", company: "Access Healthcare", initial: "AH", location: "Hyderabad (HITEC City)", workModel: "Full Time", exp: "3-5 Yrs", shift: "Flexible Shift", salary: "\u20B94.5L - \u20B96.0L / yr", match: 95, urgency: "Immediate Joiner", skills: ["Charge Entry", "Claims", "Payment Posting", "AthenaHealth"], reasons: ["Zero Claims Error History", "Clearinghouse EDI 837/835", "98% Clean Claim Rate"] },
  { id: "job-4", category: "AUDIT", title: "IP-DRG Chart Quality Auditor", company: "GeBBS Healthcare", initial: "GH", location: "Mumbai (Andheri)", workModel: "Hybrid", exp: "4-6 Yrs", shift: "Day Shift (India)", salary: "\u20B96.5L - \u20B98.8L / yr", match: 91, urgency: "Premium Role", skills: ["Inpatient DRG", "AHIMA CCS", "Clinical Audit", "3M 360"], reasons: ["AHIMA CCS Active Standing", "98% IP Audit Accuracy", "Surgical Coding Depth"] },
  { id: "job-5", category: "HCC", title: "HCC Risk Adjustment Specialist", company: "Episource Healthcare", initial: "EH", location: "Coimbatore", workModel: "Remote / WFH", exp: "2-5 Yrs", shift: "Flexible Shift", salary: "\u20B94.2L - \u20B95.8L / yr", match: 94, urgency: "Remote Friendly", skills: ["HCC / RAF", "AAPC CRC", "MEAT Criteria", "Risk Adjustment"], reasons: ["CRC Verified Credential", "Risk Score Optimization", "100% Home Office Ready"] },
  { id: "job-6", category: "CODING", title: "Surgery & Anesthesia Coder", company: "R1 RCM Global", initial: "R1", location: "Noida / Delhi NCR", workModel: "Hybrid", exp: "3-5 Yrs", shift: "US Shift", salary: "\u20B95.5L - \u20B97.5L / yr", match: 89, urgency: "High Package", skills: ["Surgical Coding", "Anesthesia CPT", "ASA Modifiers", "Cerner"], reasons: ["ASA Crosswalk Mastery", "Op-Note Interpretation", "Proctored Test Verified"] },
];

export const PIPELINE = [
  { icon: "user", title: "Create Profile", desc: "Build your professional identity and create the foundation for your career journey.", tag: "2 min setup" },
  { icon: "chart", title: "Benchmark Audit", desc: "Measure your knowledge and understand how your skills compare.", tag: "National rank" },
  { icon: "mic", title: "AI Mock Voice", desc: "Practice professional communication and prepare for real interview conversations.", tag: "Audio coach" },
  { icon: "award", title: "Verify Skills", desc: "Demonstrate your capabilities and add more credibility to your profile.", tag: "Gold badge" },
  { icon: "target", title: "AI Job Match", desc: "Discover Healthcare RCM opportunities matched to your skills and profile.", tag: "94%+ accuracy" },
  { icon: "video", title: "Fast Interview", desc: "Move forward with relevant opportunities and connect with hiring companies.", tag: "Direct invite" },
  { icon: "check", title: "Get Hired", desc: "Take the next step towards your Healthcare RCM career opportunity.", tag: "Offer secured", last: true },
];

export const ADVANTAGES = [
  { icon: "user", badge: "100% free", title: "Free Lifetime Profile", desc: "Create and build your professional Healthcare RCM profile without registration fees." },
  { icon: "shield", badge: "KYC verified", title: "Tamper-Proof Badging", desc: "Add structured verification and credibility to your professional journey." },
  { icon: "mic", badge: "AI evaluator", title: "AI Mock Interviews", desc: "Practice realistic interview scenarios and improve professional confidence." },
  { icon: "target", badge: "Skill match", title: "Clinical Job Matching", desc: "Discover relevant Healthcare RCM and medical coding job opportunities." },
  { icon: "eye", badge: "3.8x radar", title: "Priority Recruiter Radar", desc: "Increase your profile visibility with relevant hiring companies." },
  { icon: "zap", badge: "Fast track", title: "Skip Basic Phone Screens", desc: "Help recruiters understand more about your profile before the first conversation." },
  { icon: "chart", badge: "Percentile", title: "Career Readiness Score", desc: "Get a clearer view of your professional readiness and development journey." },
  { icon: "briefcase", badge: "Direct hires", title: "Direct Placement Drives", desc: "Access relevant hiring opportunities across the Healthcare RCM industry." },
];

export const STAGES = [
  { icon: "id", tag: "Aadhaar KYC", title: "Profile & KYC", sub: "Build a verified professional profile with authenticated identity details.", metric: "< 2 mins" },
  { icon: "chart", tag: "Benchmark", title: "Chart Audit Test", sub: "Demonstrate your medical coding knowledge through structured assessment.", metric: "Top 5% rank" },
  { icon: "mic", tag: "AI interview", title: "AI Voice Round", sub: "Practice communication and prepare for professional interview scenarios.", metric: "92% ready" },
  { icon: "award", tag: "Badged", title: "Verified Badges", sub: "Add visible proof and credibility to your professional profile.", metric: "Gold tier" },
  { icon: "eye", tag: "Spotlight", title: "Recruiter Radar", sub: "Increase visibility among relevant Healthcare RCM hiring companies.", metric: "3.8x views" },
  { icon: "check", tag: "Hired", title: "Job Offer Issued", sub: "Move forward with relevant opportunities and take the next step in your career.", metric: "4.2x faster", last: true },
];

export const EMPLOYER = {
  eyebrow: "For healthcare & RCM employers",
  title: "Hire Pre-Verified, Benchmarked Talent in Record Time.",
  lead: "Stop filtering unverified resumes. Access clinical chart audit scores, AI interview voice evaluations, and Aadhaar-verified credentials before your first meeting.",
  features: [
    { icon: "shield", title: "100% Verified Profiles", sub: "Aadhaar KYC & credentials verified" },
    { icon: "target", title: "Skill-Based Matching", sub: "Algorithmic match against job specs" },
    { icon: "chart", title: "Proctored Audit Scores", sub: "Hospital benchmark chart testing" },
    { icon: "mic", title: "AI Voice Readiness", sub: "Instant audio interview evaluation" },
  ],
  note: "Over 140+ active enterprise employers",
  radar: {
    label: "Talentera recruiter radar", badge: "34 new today",
    cands: [
      { ini: "DR", name: "Deepika R.", role: "Senior ED Chart Auditor \u00B7 Chennai", match: "96% Match", tags: ["CPC Certified", "Chart Audit: 94%", "Immediate Joiner"] },
      { ini: "KM", name: "Karthik M.", role: "Risk Adjustment Specialist \u00B7 Hyd", match: "92% Match", tags: ["HCC & Risk", "AI Interview: 91%", "Aadhaar Verified"] },
    ],
    foot: ["Zero Unverified Profiles", "70% Faster Pipeline"],
  },
};

export const ACADEMY = {
  eyebrow: "Institute partnership ecosystem",
  title: "A Medical Coding Institute Partnership Built for Student Placement and Career Growth.",
  lead: "From classroom to career \u2014 partner with India's #1 RCM talent platform. Upload student batches, verify AAPC/AHIMA credentials, assess candidate readiness, and connect qualified graduates with 342+ verified hiring companies.",
  features: [
    { icon: "upload", title: "1-Click Batch Upload", sub: "50+ student profiles in seconds" },
    { icon: "shield", title: "AAPC & AHIMA Verification", sub: "Automated credential verification" },
    { icon: "building", title: "Direct Recruiter Access", sub: "Connect with 342+ hiring employers" },
    { icon: "coin", title: "\u20B92,500 Placement Reward", sub: "Earn for every eligible candidate hired" },
  ],
  note: "68 Partner Institutes Across India",
  cockpit: {
    label: "Academy cohort cockpit", batch: "Batch #24 (48 students)",
    rows: [
      { label: "Proctored Chart Audit Completion", value: "46 / 48 (96%)", pct: 96 },
      { label: "AI Mock Interview Readiness", value: "44 / 48 (91%)", pct: 91 },
      { label: "Placement Offers Secured", value: "41 / 48 (85.4%)", pct: 85 },
    ],
    foot: "Institutional Credential Network", rate: "85.4% Placement",
  },
};

export const PROG_STATS = [
  { value: 12480, suffix: "+", label: "Verified candidates", sub: "18% monthly growth" },
  { value: 140, suffix: "+", label: "Hiring employers", sub: "Across 8 major hubs" },
  { value: 68, suffix: "", label: "Partner academies", sub: "Industry aligned syllabus" },
  { value: 94.2, suffix: "%", label: "Placement rate", sub: "Direct offers issued", decimals: 1 },
  { value: 4.2, suffix: "x", label: "Faster turnaround", sub: "From test to offer letter", decimals: 1 },
];

export const FAQS = [
  { q: "What is Talentera?", a: "Talentera is a verified talent ecosystem for the Healthcare RCM industry, connecting candidates, hiring companies, and academies through a structured verification journey." },
  { q: "Is Talentera a job portal?", a: "Talentera goes beyond a traditional job portal. Candidates build structured profiles and demonstrate their journey, helping companies understand talent with greater context." },
  { q: "How does Talentera verification work?", a: "Candidates progress through structured stages including profile information, training, certifications, assessments, practical evaluation, and professional profile building. Each stage adds more context and credibility." },
  { q: "Is Talentera free for candidates?", a: "Yes. Candidates can register and begin building their professional profile on Talentera for free." },
  { q: "How can I find Healthcare RCM jobs on Talentera?", a: "Candidates can build their profile, complete relevant verification stages, and explore Healthcare RCM job opportunities based on their skills and professional journey." },
  { q: "What is a Talentera Verified Resume?", a: "A Talentera Verified Resume is generated using structured information from a candidate's professional and verification journey, creating a profile that goes beyond self-written claims." },
  { q: "How can Healthcare RCM companies hire through Talentera?", a: "Companies can discover structured candidate profiles, review relevant verification information, shortlist suitable talent, and hire based on their requirements." },
];
