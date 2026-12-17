/**
 * Company onboarding wizard — 5 stages (Question Bank removed; Custom Rubric + Pre-Candidate Action moved to the main dashboard), ported field-for-field from the
 * prototype (see /home/claude/work/company_flow_spec.md section 4.2).
 *
 * Each stage: { id, name, sub, color, items: [ {id, name, desc?, tag, input, placeholder?, options?, maxlength?} ] }
 * `tag`: "must" | "opt" | "cond" (cond = conditionally required, shown as COND)
 * `input`: text | gstin | pan | email | url | number | phone | date | select
 *          | textarea | multi | file | name-email
 *
 * Field ids are stored as keys on the company's `stage{id}` Mixed object in
 * the backend (see backend/routes/company.js) — keep them stable once used.
 */

import { COMPANY_SPECIALTIES } from "./companySpecialties.js";
import { COUNTRIES } from "./countries.js";

export const CITY_OPTIONS = [
  "Chennai", "Hyderabad", "Bangalore", "Coimbatore", "Pune", "Mumbai", "Noida",
  "Trichy", "Kerala", "Vizag", "Ahmedabad", "Jaipur", "Delhi NCR", "Kolkata", "Other",
];

const CODING_SPECIALTIES = [
  "E/M", "HCC / Risk Adjustment", "ED Coding", "IP-DRG", "OP", "Surgery",
  "Anesthesia", "Radiology", "Pathology", "Cardiology", "Home Health / HHC", "Wound Care",
];

const BILLING_SPECIALTIES = [
  "Charge Entry", "Payment Posting", "Claims Submission", "Denial Management",
  "AR Calling", "Pre-Authorization", "Credentialing", "Eligibility & Benefits",
];

const EHR_TOOLS = [
  "Epic", "Cerner", "3M", "AthenaHealth", "NextGen", "Allscripts",
  "eClinicalWorks", "Optum", "McKesson", "Other",
];

const ROLE_TITLES = [
  "Junior Coder", "Senior Coder", "QA Auditor", "AR Caller", "Team Lead",
  "Trainer", "Denial Specialist", "Manager",
];

export const ONBOARDING_STAGES = [
  {
    id: "1a",
    key: "1",
    name: "Account & KYC",
    sub: "Legal, compliance & financial documents",
    items: [
      { id: "legalname", name: "Company legal name", desc: "Exact registered name as on GST", tag: "must", input: "text", placeholder: "e.g. Acme Healthcare Pvt Ltd" },
      { id: "gstin", name: "GSTIN", desc: "15-char GST registration number", tag: "must", input: "gstin", placeholder: "33AAAAA0000A1Z5" },
      { id: "pan", name: "PAN", desc: "10-char company PAN", tag: "must", input: "pan", placeholder: "AAAAA0000A" },
      { id: "entity", name: "Type of entity", tag: "must", input: "select", options: ["Private Limited", "LLP", "Public Limited", "Sole Proprietorship", "Partnership Firm", "OPC"] },
      { id: "cosize", name: "Company size", tag: "must", input: "select", options: ["1–50", "51–200", "201–500", "501–1,000", "1,001–5,000", "5,000+"] },
      { id: "regaddress", name: "Registered address", desc: "Address as on GST certificate", tag: "must", input: "textarea" },
      { id: "opaddress", name: "Operating address", desc: "Add one address per branch - use the add button for each extra branch", tag: "must", input: "address-list" },
      { id: "signatory", name: "Authorized signatory", desc: "Person who signs MOU + invoices", tag: "must", input: "name-email" },
      { id: "kycgst", name: "KYC: GST certificate", desc: "PDF/JPG ≤ 2MB", tag: "must", input: "file" },
      { id: "kycpan", name: "KYC: PAN card", desc: "PDF/JPG ≤ 2MB", tag: "must", input: "file" },
      { id: "kycincorp", name: "KYC: Certificate of Incorporation", desc: "Optional — Pvt Ltd / LLP only", tag: "opt", input: "file" },
    ],
  },
  {
    id: "1b",
    key: "2",
    name: "Point of Contact",
    sub: "Person we engage with daily",
    items: [
      { id: "pocname", name: "POC name", tag: "must", input: "text" },
      { id: "pocdesig", name: "POC designation", tag: "must", input: "text", placeholder: "e.g. Head of TA" },
      { id: "pocemail", name: "POC email", desc: "OTP-verified", tag: "must", input: "email" },
      { id: "pocmobile", name: "POC mobile", desc: "OTP-verified · +91", tag: "must", input: "phone" },
      { id: "poc2name", name: "Second POC name", desc: "Optional — alternate contact if the primary POC is unavailable", section: "Second POC (optional)", extra: true, tag: "opt", input: "text" },
      { id: "poc2desig", name: "Second POC designation", tag: "opt", extra: true, input: "text", placeholder: "e.g. HR Executive" },
      { id: "poc2email", name: "Second POC email", tag: "opt", extra: true, input: "email" },
      { id: "poc2mobile", name: "Second POC mobile", desc: "+91", tag: "opt", extra: true, input: "phone" },
    ],
  },
  {
    id: "2",
    key: "3",
    name: "Company Profile",
    sub: "Shown to candidates in Company Full Details",
    items: [
      { id: "brandname", name: "Brand / Display Name", section: "Basic Company Information", sectionIcon: "", sectionDesc: "Core details that candidates see first. Establishment year, size, work model and shifts build credibility.", tag: "opt", input: "text", placeholder: "e.g. Optum" },
      { id: "yearest", name: "Establishment Year", desc: "Year the company started operations in India", tag: "must", input: "select", options: Array.from({ length: 80 }, (_, i) => String(new Date().getFullYear() - i)) },
      { id: "cosizeglobal", name: "Company Size (Global)", tag: "must", input: "select", options: ["1 – 50 employees", "51 – 200 employees", "201 – 500 employees", "501 – 1,000 employees", "1,001 – 5,000 employees", "5,000+ employees"] },
      { id: "indiastrength", name: "Employee Strength in India", desc: "Helps candidates understand scale of India operations", tag: "must", input: "select", options: ["1 – 50", "51 – 200", "201 – 500", "501 – 1,000", "1,001 – 3,000", "3,000+"] },
      { id: "website", name: "Company Website", tag: "opt", input: "url", placeholder: "https://www.yourcompany.com" },
      { id: "focusarea", name: "Primary Focus Area", tag: "opt", input: "select", options: ["Revenue Cycle Management (RCM)", "Medical Coding", "AR Calling / Follow-up", "Medical Billing", "Denial Management", "Mixed / Multiple"] },
      { id: "workmodel", name: "Work Model", tag: "must", input: "multi", options: ["Work from Office", "Hybrid", "Remote / Work from Home"] },
      { id: "shifts", name: "Shift Support (select all that apply)", desc: "Critical for RCM roles – candidates filter by shift preference", tag: "must", input: "multi", options: ["Day Shift", "Evening Shift", "Night Shift", "Rotational"] },
      { id: "specializations", name: "RCM Specializations (select all that apply)", tag: "opt", input: "multi", options: ["Medical Coding (CPC)", "AR Follow-up", "Denial Management", "Payment Posting", "Billing & Claims", "HCC / Risk Adjustment", "ED / Facility Coding"] },
      { id: "vision", name: "Vision", desc: "Recommended: 1–2 sentences · Max 200 characters", section: "Vision & Mission", sectionIcon: "", sectionDesc: "These statements appear on your public company profile. Keep them clear and candidate-friendly.", tag: "opt", input: "textarea", maxlength: 200 },
      { id: "mission", name: "Mission", desc: "Recommended: 2–3 sentences · Max 300 characters", tag: "opt", input: "textarea", maxlength: 300 },
      { id: "branchlocs", name: "Branch / Office Locations", desc: "Add each office as a label (e.g. “Chennai – Head Office”) and its full address.", section: "Branch / Office Locations", sectionIcon: "", sectionDesc: "List all offices where candidates may work or report. You can add more later.", tag: "opt", input: "address-list" },
      { id: "about", name: "About the Company", desc: "Max 150–180 words recommended", section: "About the Company", sectionIcon: "", sectionDesc: "Short introduction that appears on your company page. Helps candidates understand culture and work style.", tag: "must", input: "textarea", maxlength: 1500 },
      { id: "learning", name: "Learning & Growth", desc: "2–4 short points or a short paragraph", section: "Learning & Growth", sectionIcon: "", sectionDesc: "What learning support do you provide? This is highly valued by fresher and experienced RCM talent.", tag: "opt", input: "textarea", maxlength: 600 },
      { id: "policies", name: "Benefits Highlight", section: "Benefits Highlight", sectionIcon: "", sectionDesc: "Select or list the top benefits candidates care about most. Keep it honest and specific.", tag: "opt", input: "multi", options: ["Health Insurance", "Night Shift Allowance", "Certification Reimbursement", "PF / ESI", "Performance Bonus", "Cab / Transport", "Meal Allowance", "Work from Home (selected days)", "Learning Stipend", "Referral Bonus"] },
      { id: "benefitsnote", name: "Additional benefits note (optional)", tag: "opt", input: "text" },
      { id: "departments", name: "Departments you hire for", section: "More details (optional)", sectionIcon: "", sectionDesc: "Used for matching candidates to your openings.", tag: "opt", input: "dept-groups" },
      { id: "projects", name: "Projects", desc: "Pick a domain, tick one or more projects (or Select all), or add your own under Other", tag: "opt", input: "projects-list" },
    ],
  },
  {
    id: "3",
    key: "4",
    name: "Team & Communication Setup",
    sub: "Your hiring team and the official channels used for screening, interviews & candidate updates",
    items: [
      { section: "Team", id: "tadmin", name: "Admin user details", tag: "must", input: "name-email" },
      { id: "trecruiters", name: "Recruiters", desc: "Add each recruiter's name, designation, email and contact number", tag: "opt", input: "people-list" },
      { id: "thiringmanagers", name: "Hiring Managers", desc: "Add each hiring manager's name, designation, email and contact number", tag: "opt", input: "people-list" },
      { stage: "4", section: "Company Communication", id: "blogo", name: "Company logo", desc: "PNG, JPG or WEBP image · shown on your job posts", tag: "opt", input: "file", accept: "image/png,image/jpeg,image/webp" },
      {
        stage: "4",
        id: "officialemail",
        name: "Official Email Address",
        desc: "For interview, screening and official communication",
        tag: "must",
        input: "email",
        placeholder: "e.g. careers@company.com",
      },
      {
        stage: "4",
        id: "bsignature",
        name: "Email Signature",
        desc: "Official signature block appended to candidate communication",
        tag: "must",
        input: "textarea",
        maxlength: 500,
        placeholder: "e.g. Best regards,\nTalent Acquisition Team\nAcme Healthcare",
      },
      { stage: "4", id: "bsignaturelogo", name: "Email signature logo", desc: "Upload your logo as an image (PNG, JPG or WEBP) — shown in your email signature", tag: "opt", input: "file", accept: "image/png,image/jpeg,image/webp" },
    ],
  },
  {
    id: "8",
    key: "5",
    name: "Settings & Integrations",
    sub: "Plug Talentera into your existing stack · all optional except billing",
    items: [
      { id: "scalendar", name: "Calendar integration", desc: "Applies to your entire dashboard", tag: "opt", input: "select", options: ["Google Calendar", "Outlook", "Other", "None"], manualEntryPlaceholder: "Enter your calendar platform (e.g. Zoho Calendar, Apple Calendar)" },
      { id: "sslack", name: "Slack webhook URL", tag: "opt", input: "url" },
      { id: "sats", name: "ATS connection", tag: "opt", input: "select", options: ["Workday", "Greenhouse", "SAP SuccessFactors", "Lever", "Zoho Recruit", "Other", "None"], manualEntryPlaceholder: "Enter your ATS name" },
      { id: "swebhook", name: "Custom webhook URL", tag: "opt", input: "url" },
      { id: "spaymethod", name: "Default payment method", tag: "must", input: "select", options: ["NEFT", "IMPS", "RTGS", "Cheque", "UPI", "Credit card"] },
      { id: "sinvemail", name: "Invoice email", tag: "must", input: "email" },
      { id: "scostctr", name: "Cost centre / budget code", tag: "opt", input: "text" },
      { id: "spo", name: "PO required for invoices", tag: "opt", input: "select", options: ["Yes", "No"] },
      { id: "sapproval", name: "Invoice approval workflow", tag: "opt", input: "select", options: ["POC-only", "POC + Finance", "Multi-approver"] },
    ],
  },
];

// Custom Rubric (main dashboard, next to Job Posts): the old onboarding sections 6 "Custom Rubric" and
// 7 "Pre-Candidate Action", clubbed into one place. Data stays on company.stage6 / company.stage7.
export const CUSTOM_RUBRIC_STAGES = [
  {
    id: "6",
    key: "R1",
    name: "Scoring Rubric",
    sub: "Optional — set the criteria and weightage used to analyse student profiles",
    items: [
      { id: "rroles", name: "Roles needing custom scoring weights", desc: "Optional — pick the roles whose scoring should differ from the Talentera default", tag: "opt", input: "multi", options: ROLE_TITLES },
      { id: "rweights", name: "Scoring weightage per role", desc: "Add the criteria you want to score students on and split 100 points across them — one block for all roles, plus one for each role you picked above", tag: "opt", input: "rubric" },
      { id: "rprofile", name: "Student profile factors to analyse", desc: "Which parts of a student's profile should Talentera look at when ranking candidates for you?", tag: "opt", input: "multi", options: [
        "Education & academy", "Course / training completion", "Certifications (CPC, CCS, etc.)", "Aptitude test score", "Mock interview score",
        "AI video pitch score", "Typing speed & accuracy", "Communication score", "Resume quality", "Experience / internships",
        "Preferred location", "Expected CTC", "Notice period / availability", "Other",
      ] },
      { id: "rcutoff", name: "Minimum overall score to shortlist (%)", desc: "Candidates scoring below this are not shortlisted for you", tag: "opt", input: "digits", placeholder: "e.g. 60" },
      { id: "rexperience", name: "Experience level to score", tag: "opt", input: "select", options: ["Freshers only", "Experienced only", "Both"] },
      {
        id: "rpolicy",
        name: "Override approval policy",
        tag: "opt",
        input: "select",
        options: ["Auto-any", "HR Head", "Hiring Manager", "Both", "Manual Entry"],
        allowManualEntry: true,
        manualEntryPlaceholder: "Designation who approves overrides (e.g. VP of Talent Acquisition)",
      },
    ],
  },
  {
    id: "7",
    key: "R2",
    name: "Pre-Candidate Action",
    sub: "Final pre-flight before candidates start landing in your inbox",
    items: [
      { id: "pcpreview", name: "Hiring page review", desc: "Check how your company hiring page looks to candidates before it goes live", tag: "must", input: "select", options: ["Looks good — ready to go", "Needs changes first", "Send me the preview link"] },
      { id: "pcchannels", name: "Notification channels", desc: "How should candidates be notified? Select all that apply", tag: "must", input: "multi", options: ["Email", "SMS", "WhatsApp", "Other"] },
      { id: "pcduration", name: "Default interview duration", tag: "must", input: "select", options: ["30 min", "45 min", "60 min", "90 min"] },
      { id: "pccooling", name: "Cooling-off period (days)", desc: "Optional — leave blank if you don't need a cooling-off period", tag: "opt", input: "digits", placeholder: "e.g. 30 (optional)" },
      { id: "pcautoreject", name: "Auto-reject filters", tag: "opt", input: "multi", options: [
        "Education Mismatch (Life Science / Non Lifescience/Both)",
        "Missing mandatory keywords (CPC / ICD-10 / CPT / HCPCS)",
        "Experience (0–2 years for fresher drives)",
        "Location (preferred cities only)",
        "Education Mismatch: Life Science Only",
        "Education Mismatch: Non-Life Science Only",
        "Missing mandatory keyword: CPC",
        "Missing mandatory keyword: ICD-10",
        "Missing mandatory keyword: CPT",
        "Missing mandatory keyword: HCPCS",
        "Below min experience",
        "Missing certification",
        "Wrong location",
        "Notice period exceeds limit",
        "Below compensation floor",
        "Already rejected in last 6mo",
        "Other",
      ] },
      { id: "pctemplate", name: "First-touch email template", tag: "opt", input: "textarea", maxlength: 1000, placeholder: "Hi {{candidate_first_name}}, we'd love to talk about the {{role_title}} role at {{company_name}}. {{recruiter_name}} will reach out within {{sla_hours}} hours." },
      { id: "pcgolive", name: "Go-live confirmation", tag: "must", input: "select", options: ["Yes — open up", "Hold", "Pause"] },
    ],
  },
];

export const JOB_POSTING_STAGE = {
  id: "9",
  key: "JD",
  name: "Job Requisition / JD",
  sub: "Create and publish job requirements whenever you have active vacancies",
  items: [
    { id: "roletitle", name: "Role title", tag: "must", input: "text" },
    { id: "department", name: "Department", tag: "opt", input: "select", options: ["Coding", "Billing", "AR calling", "Quality / QA", "Operations", "Training", "Other"] },
    { id: "specialties", name: "Primary specialty", tag: "must", input: "multi", options: [...CODING_SPECIALTIES.slice(0, 6), ...BILLING_SPECIALTIES.slice(0, 4), "Other"] },
    { id: "level", name: "Hiring level", tag: "must", input: "select", options: ["Fresher only", "Experienced only", "Open to both"] },
    { id: "expmin", name: "Experience — minimum (yrs)", tag: "opt", input: "number" },
    { id: "expmax", name: "Experience — maximum (yrs)", tag: "opt", input: "number" },
    { id: "edumin", name: "Education minimum", tag: "opt", input: "multi", desc: "Select one or more", options: ["Any", "12th pass", "Diploma", "Bachelor's (any)", "Bachelor's (life sciences)", "Bachelor's (nursing/paramedical)", "Master's"] },
    { id: "shift", name: "Shift", tag: "must", input: "select", options: ["Day", "Night", "Rotational", "Flexible"] },
    { id: "certs", name: "Certifications (optional)", tag: "opt", input: "multi", options: [
      "CPC", "CPC-A", "COC", "CRC", "CPB", "CPMA", "CDEO", "CPCO", "CPPM",
      "CCS", "CCA", "CIC", "CDIP", "CCDS", "CCS-P", "RHIT", "RHIA",
      "CRCR", "CHFP", "CMRS", "CBCS", "CHAA", "CHAM", "CPCS", "CPMSM",
      "Non-Certified", "Other",
    ] },
    { id: "reqtools", name: "Tools / EHR required", tag: "opt", input: "multi", options: EHR_TOOLS },
    { id: "languages", name: "Languages required", tag: "must", input: "multi", options: ["English", "Hindi", "Tamil", "Telugu", "Kannada", "Malayalam", "Marathi", "Bengali", "Other"] },
    { id: "location", name: "Location", tag: "must", input: "text" },
    { id: "workmode", name: "Work mode", tag: "must", input: "select", options: ["Onsite", "Hybrid", "Remote"] },
    { id: "jobtype", name: "Job type", tag: "opt", input: "select", options: ["Full-time", "Contract"] },
    { id: "openings", name: "Number of openings", tag: "must", input: "number" },
    { id: "notice", name: "Notice period accepted", tag: "opt", input: "select", options: ["Immediate", "15 days", "30 days", "60 days", "90 days", "Negotiable"] },
    { id: "compensation", section: "Salary & Probation Period", name: "Compensation offered", desc: "Type it in your own words — for freshers and experienced hires", tag: "must", input: "text", placeholder: "e.g. Freshers 3.2 LPA · Experienced 5–7 LPA" },
    { id: "probation", name: "Probation (months)", tag: "opt", input: "number", placeholder: "3" },
    { id: "joiningbonus", name: "Joining bonus (₹)", tag: "opt", input: "text", placeholder: "e.g. ₹10,000 or one month's salary" },
    { id: "intl", name: "Hiring type", desc: "Choose Domestic or International hiring", section: "Hiring Type", tag: "opt", input: "select", options: ["Domestic (India)", "International"] },
    { id: "country", name: "Country", desc: "Country where the candidate will work", tag: "opt", input: "select", options: COUNTRIES.filter((c) => c !== "India") },
    { id: "visa", name: "Visa / relocation support", tag: "opt", input: "select", options: ["Visa sponsored by employer", "Relocation assistance provided", "Visa + relocation provided", "Candidate arranges own visa", "Remote from India"] },
    { id: "elgage", name: "Age limit", section: "Eligibility", tag: "opt", input: "text", placeholder: "e.g. 21–30 yrs or up to 28" },
    { id: "elgpassout", name: "Passout year (freshers)", tag: "opt", input: "text", placeholder: "e.g. 2024, 2025" },
    { id: "elgbacklogs", name: "Backlogs", tag: "opt", input: "select", options: ["No backlogs allowed", "Backlogs allowed", "Not applicable"] },
    { id: "interviewmode", name: "Mode of interview", desc: "Pick one or more - e.g. Online for round 1 and Offline (walk-in) for round 2", tag: "opt", input: "multi", options: ["Online", "Offline (walk-in)", "Hybrid", "Other"] },
    { id: "urgency", name: "Hiring urgency", section: "Hiring timeline", tag: "must", input: "select", options: ["Critical (≤7 days)", "Standard (≤30 days)", "Flex"] },
    { id: "interviewStartDate", name: "Interview start date & time", desc: "Pick interview window start date & time (MM/DD/YYYY, HH:MM AM/PM)", tag: "opt", input: "datetime" },
    { id: "interviewEndDate", name: "Interview end date & time", desc: "Pick interview window end date & time (MM/DD/YYYY, HH:MM AM/PM)", tag: "opt", input: "datetime" },
    { id: "serviceproof", name: "Service agreement / certificate (proof)", desc: "Optional — upload a service agreement or certificate as proof (PDF, JPG or PNG)", tag: "opt", input: "file", accept: "application/pdf,image/png,image/jpeg,image/webp" },
    { id: "hiringmanager", name: "Hiring manager", tag: "must", input: "text" },
    { id: "panel", name: "Interview panel members", desc: "Pick from your Team Setup recruiters and hiring managers, or add a member manually", tag: "opt", input: "multi", options: [] },
    { id: "musthaves", name: "Mandatory must-haves", tag: "opt", input: "textarea", maxlength: 400, placeholder: "Comma-separated, e.g. 2+ yrs ICD-10 coding, CPC certified" },
    { id: "autoreject", name: "Auto-reject filters", tag: "opt", input: "multi", options: [
      "Education Mismatch (Life Science / Non Lifescience/Both)",
      "Missing mandatory keywords (CPC / ICD-10 / CPT / HCPCS)",
      "Experience (0–2 years for fresher drives)",
      "Location (preferred cities only)",
      "Education Mismatch: Life Science Only",
      "Education Mismatch: Non-Life Science Only",
      "Missing mandatory keyword: CPC",
      "Missing mandatory keyword: ICD-10",
      "Missing mandatory keyword: CPT",
      "Missing mandatory keyword: HCPCS",
      "Below min experience",
      "Missing certification",
      "Wrong location",
      "Notice period exceeds limit",
      "Below compensation floor",
      "Already rejected in last 6mo",
      "Other",
    ] },
    { id: "nicetohaves", name: "Nice-to-haves", tag: "opt", input: "textarea", maxlength: 400 },
    { id: "recruiternote", name: "Recruiter's note", desc: "Optional — any extra note for the team or candidates", tag: "opt", input: "textarea", maxlength: 500, placeholder: "e.g. Walk-ins welcome on weekdays after 2 PM" },
  ],
};

export const STAGE_ORDER = ONBOARDING_STAGES.map((s) => s.id);

export const STAGE_COLORS = {
  "1a": "#4F8BFF", "1b": "#22C55E", "2": "#E5A82E", "3": "#8B5CF6",
  "4": "#F43F5E", "5": "#F97316", "6": "#14B8A6", "7": "#06B6D4",
  "8": "#94A3B8", "9": "#DC2626",
};

export const STAGE_BANNERS = {
  "1a": { icon: "fa-solid fa-shield-halved", title: "Verify your business once. Get trusted forever.", desc: "Companies with verified KYC get a permanent trust badge. Candidates apply 3× more often to verified profiles.", unlocks: ["Permanent trust badge", "Fraud protection guaranteed", "Save drafts & multi-user access", "Pay-on-hire pricing locked"] },
  "1b": { icon: "fa-solid fa-phone", title: "We notify you the moment shortlists land.", desc: "Your point of contact gets real-time alerts the second a verified candidate matches.", unlocks: ["Real-time SMS + email alerts", "Direct candidate phone numbers", "Two-way candidate chat", "WhatsApp Business integration"] },
  "2": { icon: "fa-solid fa-building", title: "Stand out to top candidates. 3× more applications.", desc: "A complete company profile is what candidates see before they apply — make it count.", unlocks: ["Public branded hiring page", "Custom URL talentera.in/co/your-name", "Higher candidate match scores", "Featured listings"] },
  "3": { icon: "fa-solid fa-users", title: "Hire as a team. Talk to candidates officially.", desc: "Bring recruiters and hiring managers in, and set the official email and signature candidates will see.", unlocks: ["Multi-user collaboration", "Role-based permissions (Admin/Recruiter/HM)", "Activity audit log", "Per-user calendar sync"] },
  "4": { icon: "fa-solid fa-envelope-open-text", title: "Official hiring communication that candidates trust.", desc: "Use verified professional email addresses and official signatures for all candidate screening and interview coordination.", unlocks: ["Official interview invites", "Auto-signed email signatures", "Anti-phishing verification", "Direct candidate outreach"] },
  "5": { icon: "fa-solid fa-circle-question", title: "1,500 questions ready. Or upload your own.", desc: "Defaults work for 80% of roles — customize only if you need to.", unlocks: ["1,500-question default bank", "Specialty-tagged questions", "Difficulty-calibrated rotation", "Anti-leak shuffling"] },
  "6": { icon: "fa-solid fa-scale-balanced", title: "Score by what matters most to you.", desc: "Only needed if the default scoring weights don't fit a particular role.", unlocks: ["Per-role rubric weights", "Override approval workflow", "Calibration reports", "Bias detection alerts"] },
  "7": { icon: "fa-solid fa-sliders", title: "Going live in minutes — let's tighten the bolts.", desc: "Final settings before candidates start landing in your inbox.", unlocks: ["Live preview link", "SLA-tracked alerts", "Auto-reject filter chain", "Cooling-off enforcement"] },
  "8": { icon: "fa-solid fa-plug", title: "Plug into your existing stack.", desc: "All optional except billing — connect calendars, chat and your ATS whenever you're ready.", unlocks: ["Auto calendar holds", "Slack hire alerts", "ATS bidirectional sync", "PO + invoicing automation"] },
  "9": { icon: "fa-solid fa-clipboard-list", title: "First JD live → 5 candidates in 24 hours.", desc: "This is the requisition Talentera's matching engine runs against the verified pool.", unlocks: ["Auto-match <24hrs", "Verified-only shortlists", "Specialty-deep filter stack", "First-click candidate exclusivity"] },
};

export function getStage(id) {
  if (String(id).toLowerCase() === "9") return JOB_POSTING_STAGE;
  const key = String(id).toLowerCase();
  return ONBOARDING_STAGES.find((s) => s.id === key) || CUSTOM_RUBRIC_STAGES.find((s) => s.id === key);
}

export function stageTotalFields(id) {
  const stage = getStage(id);
  return stage ? stage.items.filter((i) => !i.extra).length : 0;
}

// Value of an item, reading from its own stage when it lives on another one (item.stage).
// `company` is optional; without it only items of `id` itself can be read.
export function itemValue(id, item, savedData, company) {
  if (item.stage && item.stage !== String(id)) return company ? (company[`stage${item.stage}`] || {})[item.id] : undefined;
  return (savedData || {})[item.id];
}

export function stageDoneFields(id, savedData, company) {
  const stage = getStage(id);
  if (!stage || (!savedData && !company)) return 0;
  return stage.items.filter((item) => !item.extra).filter((item) => {
    const v = itemValue(id, item, savedData, company);
    if (v === undefined || v === null) return false;
    if (typeof v === "string") return v.trim() !== "";
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === "object") {
      if (item.input === "name-email") return !!(v.name && String(v.name).trim() && v.email && String(v.email).trim());
      if (item.input === "file") return !!(v.docName || v.docUrl || v.url || v.fileUrl || v.name);
      return !!(v.docName || v.docUrl || v.url || v.fileUrl || v.name || v.email || Object.keys(v).length > 0);
    }
    return true;
  }).length;
}

export const TOTAL_FIELDS = ONBOARDING_STAGES.reduce((sum, s) => sum + s.items.filter((i) => !i.extra).length, 0);

// A company that has filled every one of the TOTAL_FIELDS onboarding
// fields AND been KYC-verified shouldn't have to see the 9-section wizard
// every time it opens the dashboard - CompanyLogin/ForCompanies route it
// straight to the Job Posts screen (/companies/jobs) instead, and
// CompanyDashboardSetup shows a banner pointing there rather than defaulting
// back into the wizard. Centralized here since it's the same "done" math
// stageDoneFields/TOTAL_FIELDS already do per-stage.
export function isFullyOnboarded(company) {
  if (!company || (company.kycStatus !== "verified" && !company.kycVerifiedAt)) return false;
  const totalDone = ONBOARDING_STAGES.reduce((sum, s) => sum + stageDoneFields(s.id, company[`stage${s.id}`], company), 0);
  return totalDone >= TOTAL_FIELDS;
}
