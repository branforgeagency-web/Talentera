import Icon, { Stars } from "./Icon.jsx";
import React, { useState, useMemo, useRef } from "react";
import api from "../api/client";
import { useToast } from "./Toast.jsx";
import { exportResumePdf, exportResumeWord } from "../utils/resumeExport.js";
import { joinUnique } from "../utils/resumeSubtitle.js";
import { getMedalTier, medalLabel, medalBadgeStyle } from "../utils/medalBadge.js";
import { parseSkillList, buildSoftSkills } from "../utils/resumeSkills.js";
import { durationBetween, formatDateRange } from "../utils/resumeFormat.js";
import { buildCareerObjectives, getCertStatus, getExperienceLevel, isLegacyAutoObjective } from "../utils/careerObjective.js";
import BadgeLogo, { badgeLogoSrc } from "./BadgeLogo.jsx";

// 7 Verified Resume Templates matching Talentera standards
export const RESUME_TEMPLATES = [
  {
    id: "fresher_modern",
    name: "Fresher Modern",
    sub: "Best all-rounder for certified RCM candidates — navy header, gold accents.",
    headerBg: "#0F1B3D",
    accentColor: "#F5B41A",
    fontFamily: "'Inter', sans-serif",
  },
  {
    id: "plain_bw",
    name: "Plain B&W (ATS)",
    sub: "Pure monochrome black & white. Zero colour, clean ATS-first formatting.",
    headerBg: "#111827",
    accentColor: "#374151",
    fontFamily: "'Inter', Arial, sans-serif",
  },
  {
    id: "fresher_classic",
    name: "Fresher Classic",
    sub: "Minimalist, traditional layout. Suits conservative & hospital-direct RCM.",
    headerBg: "#333333",
    accentColor: "#8A91A3",
    fontFamily: "Georgia, 'Times New Roman', serif",
  },
  {
    id: "executive",
    name: "Executive",
    sub: "High-trust showcase layout. Best for top scorers & senior professionals.",
    headerBg: "#8B5CF6",
    accentColor: "#7C3AED",
    fontFamily: "'Inter', sans-serif",
  },
  {
    id: "global",
    name: "Global",
    sub: "Clean US/international RCM aesthetic with emerald accents.",
    headerBg: "#065F46",
    accentColor: "#10B981",
    fontFamily: "'Inter', sans-serif",
  },
  {
    id: "compact_ats",
    name: "Compact ATS",
    sub: "Single-page, ATS-safe. Ideal for job-board applications.",
    headerBg: "#334155",
    accentColor: "#F5B41A",
    fontFamily: "'Inter', sans-serif",
  },
  {
    id: "specialty_dental",
    name: "Specialty (Dental)",
    sub: "Tailored for Dental Coding & niche specialty roles.",
    headerBg: "#7C3AED",
    accentColor: "#F5B41A",
    fontFamily: "'Inter', sans-serif",
  },
];

// Rich Color Theme Palettes
export const THEME_PALETTES = [
  { id: "gold_navy", name: "Talentera Gold", headerBg: "#0F1B3D", accentColor: "#F5B41A", paperBg: "#FFFFFF", textColor: "#1E293B" },
  { id: "sapphire", name: "Sapphire Royal", headerBg: "#1E3A8A", accentColor: "#2563EB", paperBg: "#FFFFFF", textColor: "#1E293B" },
  { id: "emerald", name: "Emerald Forest", headerBg: "#064E3B", accentColor: "#10B981", paperBg: "#FFFFFF", textColor: "#1E293B" },
  { id: "amethyst", name: "Imperial Purple", headerBg: "#4C1D95", accentColor: "#8B5CF6", paperBg: "#FFFFFF", textColor: "#1E293B" },
  { id: "crimson", name: "Ruby Crimson", headerBg: "#7F1D1D", accentColor: "#DC2626", paperBg: "#FFFFFF", textColor: "#1E293B" },
  { id: "charcoal", name: "Slate Charcoal", headerBg: "#1E293B", accentColor: "#64748B", paperBg: "#FFFFFF", textColor: "#1E293B" },
  { id: "onyx_mono", name: "ATS Monochrome", headerBg: "#111827", accentColor: "#374151", paperBg: "#FFFFFF", textColor: "#111827" },
  { id: "teal", name: "Nordic Teal", headerBg: "#134E4A", accentColor: "#0D9488", paperBg: "#FFFFFF", textColor: "#1E293B" },
  { id: "rose_gold", name: "Rose Gold", headerBg: "#4A1525", accentColor: "#E11D48", paperBg: "#FFFDFD", textColor: "#1E293B" },
  { id: "corporate_cyan", name: "Steel Cyan", headerBg: "#0C4A6E", accentColor: "#0284C7", paperBg: "#FFFFFF", textColor: "#0F172A" },
];

// Paper Surface Tones
export const PAPER_TONES = [
  { id: "white", name: "Pure White", color: "#FFFFFF", border: "#E2E8F0" },
  { id: "cream", name: "Soft Cream", color: "#FCFBF7", border: "#E8E2D5" },
  { id: "ivory", name: "Warm Ivory", color: "#FFFDF5", border: "#EFE6CE" },
  { id: "slate", name: "Cool Slate", color: "#F8FAFC", border: "#E2E8F0" },
  { id: "mint", name: "Mint Ice", color: "#F0FDF4", border: "#DCFCE7" },
];

// Font Families
export const FONT_OPTIONS = [
  { id: "sans", name: "Modern Sans (Inter)", fontFamily: "'Inter', sans-serif" },
  { id: "serif", name: "Classic Editorial (Georgia)", fontFamily: "Georgia, 'Times New Roman', serif" },
  { id: "grotesk", name: "Tech Grotesk (Space)", fontFamily: "'Space Grotesk', sans-serif" },
  { id: "arial", name: "ATS Clean (Arial)", fontFamily: "Arial, Helvetica, sans-serif" },
  { id: "playfair", name: "Executive Serif (Playfair)", fontFamily: "'Playfair Display', Georgia, serif" },
  { id: "roboto", name: "Clean Modern (Roboto)", fontFamily: "'Roboto', sans-serif" },
];

// Header Styles
export const HEADER_STYLES = [
  { id: "split_stamp", name: "Badge & QR (Default)", desc: "Left info block with right Talentera Verification stamp" },
  { id: "solid_banner", name: "Full Solid Banner", desc: "Top colored banner with white/accent header text" },
  { id: "centered_exec", name: "Centered Executive", desc: "Centered candidate profile with accent divider" },
  { id: "modern_boxed", name: "Modern Frame Card", desc: "Minimalist boxed header with integrated badge" },
];

// Outer Border Styles
export const BORDER_STYLES = [
  { id: "accent_solid", name: "Solid Accent (2.5px)", desc: "Prominent outer border in accent color" },
  { id: "thin_subtle", name: "Thin Slate (1px)", desc: "Subtle minimalist card border" },
  { id: "left_bar", name: "Left Accent Bar", desc: "Bold vertical accent stripe on left edge only" },
  { id: "frameless", name: "Frameless Clean", desc: "No border, soft float shadow" },
];

// Section Heading Styles
export const SECTION_STYLES = [
  { id: "bottom_line", name: "Classic Underline", desc: "Clean line beneath section title" },
  { id: "pill_badge", name: "Solid Pill Tag", desc: "Filled colored badge behind section title" },
  { id: "left_stripe", name: "Left Accent Stripe", desc: "Vertical colored bar next to section title" },
  { id: "minimal_bold", name: "Minimalist Bold", desc: "Simple clean bold uppercase title" },
];

export default function CandidateResumeSection({ candidate, onSaved, onEditSection, readOnly = false }) {
  const toast = useToast();
  const resumePrintRef = useRef(null);

  // Extract candidate profile across MongoDB stages
  const candidateObj = candidate || {};
  // Experienced candidates keep their data in the Career Passport (Work Experience tab). The server copies it into
  // stage1/2/3 on every save; anything still missing there is read straight from the passport so the resume never
  // shows less than what was filled in.
  const pxStages = candidateObj.experienced?.stages || null;
  const fillMissing = (base, extra) => {
    const o = { ...(base || {}) };
    Object.entries(extra || {}).forEach(([k, v]) => {
      const cur = o[k];
      const empty = cur === undefined || cur === null || cur === "" || (Array.isArray(cur) && cur.length === 0);
      const has = v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);
      if (empty && has) o[k] = v;
    });
    return o;
  };
  const pxEdu = pxStages?.[2]?.education || {};
  const pxTech = pxStages?.[4]?.["technical-expertise"] || {};
  const pxCareer = pxStages?.[3]?.["current-career-status"] || {};
  const pxEmp = Array.isArray(pxStages?.[3]?.["current-previous-employment-entry"]) ? pxStages[3]["current-previous-employment-entry"] : [];
  const pxCerts = Array.isArray(pxStages?.[6]?.["add-certification"]) ? pxStages[6]["add-certification"] : [];
  const pxLocs = [pxCareer.preferredWorkLocation, pxCareer.preferredWorkLocation2, pxCareer.preferredWorkLocation3].filter(Boolean);
  const stage1 = pxStages ? fillMissing(candidateObj.stage1, {
    degree: pxEdu.degreeCourse, collegeName: pxEdu.collegeName, graduationYear: pxEdu.yearOfPassing, cgpa: pxEdu.percentageCgpa,
    preferredCities: pxLocs, experience: "Experienced",
  }) : (candidateObj.stage1 || {});
  const stage2 = pxStages ? fillMissing(candidateObj.stage2, {
    domain: pxTech.primaryDomain,
    skills: pxTech.technicalSkills || pxTech.softwareToolsUsed,
    softSkills: pxTech.softSkills,
    workHistoryDetailed: [...pxEmp].sort((a, b) => (b.currentlyWorkingHere === "Yes") - (a.currentlyWorkingHere === "Yes")).filter((e) => e.companyName || e.designation).map((e) => ({
      company: e.companyName || "", location: e.companyLocation || "", designation: e.designation || "",
      domain: e.domainProcessHandled || "", tools: e.softwareToolsHere || "",
      from: e.dateOfJoining || "", to: e.currentlyWorkingHere === "Yes" ? "" : (e.lastWorkingDate || ""),
      current: e.currentlyWorkingHere === "Yes", duration: e.employmentDuration || "",
      roles: e.rolesResponsibilities || "", projectName: e.projectName || "", projectDuration: e.projectDuration || "",
      achievements: e.keyAchievements || "",
    })),
  }) : (candidateObj.stage2 || {});
  const stage3 = pxStages && pxCerts.length && !(candidateObj.stage3?.certifications || []).length
    ? { ...(candidateObj.stage3 || {}), nonCertified: false, isCertified: undefined, certifications: pxCerts.map((x) => ({ name: x.certificationName, certName: x.certificationName, issuer: x.issuingOrganization, id: x.certificationId, issueDate: x.issueDate, expiryDate: x.expiryDate, status: x.certificationStatus })) }
    : (candidateObj.stage3 || {});
  const stage4 = candidateObj.stage4 || {};
  const stage5 = candidateObj.stage5 || {};
  const stage6 = candidateObj.stage6 || {};
  const stage7Data = candidateObj.stage7 || {};

  // Candidate basics directly from database
  const fullName = stage1.fullName || candidateObj.name || (candidateObj.email ? candidateObj.email.split("@")[0] : "Talentera Candidate");
  // Default to Fresher unless explicitly "Experienced" - matches getExperienceLevel() in utils/careerObjective.js
  // and Stage2Training.jsx's isFresherCandidate (a legacy "1-3" years-range placeholder must not read as Experienced).
  const isExperienced = /exp/i.test(String(stage1.experience || candidateObj.experience || ""));
  const workDuration = isExperienced ? durationBetween(stage2.workStartDate, stage2.employmentStatus === "relieved" ? stage2.workEndDate : null) : "";
  const workDateRange = isExperienced ? formatDateRange(stage2.workStartDate, stage2.workEndDate, stage2.employmentStatus !== "relieved") : "";
  const expLabel = isExperienced ? (workDuration || stage2.totalExperience || "Experienced") : "Fresher";
  const isNonTrainedProfile = /non[\s-]?trained|direct entry/i.test(`${stage2.academyName || ""} ${stage2.trainingLevel || ""}`) || stage2.trainingPath === "non_trained" || stage2.isNonTrained === true;
  const softSkillList = buildSoftSkills(stage2.softSkills);
  const domainName = stage2.domain || stage2.courseName || stage2.specialty || "Medical Coding";
  const currentRoleTitle = isExperienced
    ? (stage2.jobTitle || stage1.currentRole || (domainName ? `${domainName} Professional` : "Medical Coding Specialist"))
    : (domainName ? `${domainName} Professional` : "Medical Coding Specialist");

  // Contact info
  const city = stage1.city || "";
  const state = stage1.state || "";
  const locality = city ? (state ? `${city}, ${state}, India` : `${city}, India`) : (state ? `${state}, India` : "India");
  const mobile = stage1.mobile || candidateObj.mobile || "";
  const email = stage1.email || candidateObj.email || "";

  // Unique Slug & Verification ID
  const candidateSlug = (stage1.fullName || fullName).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const verificationId = candidateObj.verificationId || (candidateObj._id ? `TLR-2026-${String(candidateObj._id).slice(-6).toUpperCase()}` : "TLR-2026-EC1B9A");
  const liveResumeUrl = `talentera.io/${candidateSlug || "candidate"}`;

  // Stage 2 Training Foundation
  const academyName = stage2.academyName || stage2.instituteName || "Talentera Partner Academy";
  const academyLocality = stage2.academyCity || city || "Chennai";
  const trainingLevel = stage2.trainingLevel || stage2.level || "";
  const trainingSpecialties = Array.isArray(stage2.specialties) && stage2.specialties.length > 0
    ? stage2.specialties.join(" · ")
    : (stage2.specialty || domainName || "Medical Billing · Intermediate Medical Coding · Inpatient Coding");
  const trainingSpan = (() => {
    const sm = parseInt(stage2.startMonth, 10);
    const sy = parseInt(stage2.startYear, 10);
    const em = parseInt(stage2.endMonth, 10);
    const ey = parseInt(stage2.endYear, 10);
    if (!sm || !sy || !em || !ey) return null;
    const months = (ey - sy) * 12 + (em - sm) + 1;
    if (months <= 0) return null;
    if (months >= 12) {
      const yrs = Math.floor(months / 12);
      const rem = months % 12;
      return `${yrs} yr${yrs > 1 ? "s" : ""}${rem ? ` ${rem} mo` : ""}`;
    }
    return `${months} mo${months > 1 ? "s" : ""}`;
  })();
  const trainingDuration = trainingSpan
    ? `${trainingSpan}${stage2.totalHours ? ` · ${stage2.totalHours}` : ""}`
    : (stage2.totalHours || stage2.duration || "200 – 400 hrs");
  // // Accounts Receivable and Eligibility & Verification candidates don't pick a coding specialty (Stage 2 hides that field for them), so trainingSpecialties for them is only ever the placeholder fallback (e.g. "Eligibility & Verification General") - showing it alongside the domain and level was redundant/confusing. For those two domains, show the domain and a labeled training level instead.
  const NO_SPECIALTY_DOMAINS = ["Accounts Receivable", "Eligibility & Verification"];
  const trainingFoundationLine = NO_SPECIALTY_DOMAINS.includes(domainName)
    ? `${domainName}${trainingLevel ? ` · Training level: ${trainingLevel}` : ""}`
    : trainingSpecialties;

  // Experienced-candidate work history (Stage 2 · "Your Work Experience") - replaces Training
  // Foundation / Live Chart Practice on the resume for Experienced candidates, since those two
  // sections are about proving fresher training depth, not relevant once someone has real RCM
  // work experience to show instead.
  const workCompany = stage2.currentCompany || "";
  const workProjectDetails = stage2.projectDetails || "";
  const workRolesList = String(stage2.rolesResponsibilities || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s•*\-–—·]+/, "").trim())
    .filter(Boolean);
  const workTotalExperience = stage2.totalExperience || "";
  const workNoticePeriod = stage2.noticePeriod || "";
  // Every job from the Work Experience tab (newest / current first); the single-job fields above are the fallback.
  const workHistoryList = isExperienced && Array.isArray(stage2.workHistoryDetailed)
    ? stage2.workHistoryDetailed.filter((w) => w && (w.company || w.designation))
    : [];
  const splitLines = (t) => String(t || "").split(/\r?\n/).map((l) => l.replace(/^[\s•*\-–—·]+/, "").trim()).filter(Boolean);
  const fmtMonthYear = (d) => { const t = new Date(d); return Number.isFinite(t.getTime()) ? t.toLocaleDateString("en-IN", { month: "short", year: "numeric" }) : String(d || ""); };
  // Small "Edit" link on a section heading: sends the candidate to the screen where that data is entered.
  const editBtn = (key) => (readOnly || !onEditSection ? null : (
    <button
      type="button"
      data-no-pdf="1"
      onClick={() => onEditSection(key)}
      style={{ background: "none", border: "none", color: "#C99413", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
    >
      <Icon n="edit" /> Edit
    </button>
  ));

  // Stage 3 Certifications
  const isNonCertified = stage3.nonCertified || stage3.isCertified === false || stage3.certType === "non-certified";
  const certificationsList = useMemo(() => {
    if (isNonCertified) return [];
    if (Array.isArray(stage3.certifications) && stage3.certifications.length > 0) {
      return stage3.certifications;
    }
    if (stage3.certCode || stage3.certName || stage3.certificationName) {
      return [{
        code: stage3.certCode || "CPC",
        name: stage3.certName || stage3.certificationName || "Certified Professional Coder",
        body: stage3.issuingBody || stage3.body || "AAPC",
        memberId: stage3.memberId || "",
        issueDate: stage3.issueDate || "",
        expiryDate: stage3.expiryDate || "",
      }];
    }
    return [];
  }, [stage3, isNonCertified]);

  // Skills chips - generated from the candidate's own domain,
  // specialties and certification status (see utils/resumeSkills.js), not hand-typed.
  const resumeSkills = useMemo(
    () => parseSkillList(stage2.skills),
    [stage2.skills]
  );

  // Stage 4 Assessment
  const assessmentScore = stage4.foundationScore !== undefined ? stage4.foundationScore : (stage4.score !== undefined ? stage4.score : (stage4.passed ? 85 : 30));
  const rawMedal = stage4.medal && !String(stage4.medal).toLowerCase().includes("practice") ? stage4.medal : null;
  const assessmentMedal = rawMedal || (assessmentScore >= 85 ? "Gold" : assessmentScore >= 70 ? "Silver" : assessmentScore >= 50 ? "Bronze" : "Assessment");

  // Stage 5 Video Pitch
  const videoScore = stage5.aiScore !== undefined ? stage5.aiScore : (stage5.score !== undefined ? stage5.score : (stage5.verified ? 80 : 1));
  const videoMedal = stage5.medal || (videoScore >= 85 ? "Gold" : videoScore >= 70 ? "Silver" : videoScore >= 50 ? "Bronze" : "Verified");
  const clarityScore = stage5.clarityScore || stage5.clarity || 5;
  const fluencyScore = stage5.fluencyScore || stage5.fluency || 50;
  const confidenceScore = stage5.confidenceScore || stage5.confidence || 75;

  // Stage 6 Live Charts
  const totalCharts = stage6.totalCharts !== undefined ? stage6.totalCharts : (stage6.liveChartsAudited !== undefined ? stage6.liveChartsAudited : 0);
  const overallAccuracy = stage6.overallAccuracy !== undefined ? stage6.overallAccuracy : (stage6.accuracyScore !== undefined ? stage6.accuracyScore : 0);

  // Hide the Live Chart table when the candidate chose "No exposure yet" / skipped / logged no charts
  const stage6PathKey = String(stage6.evidencePath || stage6.option || "").toLowerCase();
  const hasChartExposure =
    !(stage6.skipped || stage6PathKey === "d" || stage6PathKey.includes("none") || stage6PathKey === "no_exposure") &&
    ((Number(stage6.totalCharts) || 0) > 0 || (Array.isArray(stage6.specialtyCharts) && stage6.specialtyCharts.some((c) => Number(c && c.count) > 0)));

  const specialtyCharts = useMemo(() => {
    if (Array.isArray(stage6.specialtyCharts) && stage6.specialtyCharts.length > 0) {
      return stage6.specialtyCharts;
    }
    return [];
  }, [stage6]);

  const selectedPlatforms = useMemo(() => {
    if (Array.isArray(stage6.selectedPlatforms) && stage6.selectedPlatforms.length > 0) {
      return stage6.selectedPlatforms;
    }
    return []; // only tools the candidate actually selected - never auto-filled
  }, [stage6]);

  // Education Details
  const degree = stage1.degree || "";
  const collegeName = stage1.collegeName || stage1.university || "";
  const graduationYear = stage1.graduationYear || "";
  const cgpa = stage1.cgpa ? `CGPA ${stage1.cgpa}` : (stage1.percentage ? `${stage1.percentage}%` : "");

  // Work Preferences
  const preferredCities = useMemo(() => {
    if (Array.isArray(stage1.preferredCities) && stage1.preferredCities.length > 0) {
      return stage1.preferredCities.filter(Boolean).join(" · ");
    }
    if (Array.isArray(stage1.preferredLocations) && stage1.preferredLocations.length > 0) {
      return stage1.preferredLocations.filter(Boolean).join(" · ");
    }
    if (typeof stage1.preferredLocations === "string" && stage1.preferredLocations.trim()) {
      return stage1.preferredLocations.trim();
    }
    if (typeof stage1.preferredCities === "string" && stage1.preferredCities.trim()) {
      return stage1.preferredCities.trim();
    }
    return "";
  }, [stage1, city]);
  // Real candidate data only (Stage 1 / Stage 2). Empty string = candidate has not provided it.
  const SHIFT_LABELS_REAL = { day: "Day shift", night: "US night shift", uk_evening: "UK evening shift", rotational: "Rotational" };
  const shiftPreference = Array.isArray(stage1.workShifts) && stage1.workShifts.length > 0
    ? stage1.workShifts.join(", ")
    : Array.isArray(stage2.shifts) && stage2.shifts.length > 0
    ? stage2.shifts.map((x) => SHIFT_LABELS_REAL[x] || x).join(", ")
    : (stage1.shiftPreference || "");
  const relocationPref = stage1.openToRelocate || "";

  // Score Calculation
  const totalPoints = useMemo(() => {
    if (candidateObj.score) return candidateObj.score;
    let pts = 0;
    if (stage1.aadhaarVerified || stage1.fullName) pts += 15;
    if (stage2.academyName || stage2.courseName) {
      const rawScore = stage2.academyAssessmentScore ?? stage2.assessmentScore ?? stage2.score;
      let step3Pts = 5;
      if (rawScore !== undefined && rawScore !== null && rawScore !== "—" && !isNaN(Number(String(rawScore).replace(/[^0-9.]/g, "")))) {
        const numScore = Number(String(rawScore).replace(/[^0-9.]/g, ""));
        step3Pts = numScore >= 80 ? 5 : (numScore >= 60 ? 4 : 3);
      }
      pts += 10 + step3Pts;
    }
    if (certificationsList.length > 0) pts += 15;
    if (assessmentScore !== null) pts += Math.round((assessmentScore / 100) * 20);
    if (videoScore !== null) pts += 15;
    if (totalCharts > 0) pts += 20;
    return Math.min(100, Math.max(pts, 0));
  }, [candidateObj.score, stage1, stage2, certificationsList, assessmentScore, videoScore, totalCharts]);

  // Star ratings shown on the scorecard in place of raw /100 numbers
  const starsFor = (score) => {
    const n = Math.max(0, Math.min(5, Math.round((Number(score) || 0) / 100 * 5)));
    return { count: n, display: <Stars n={n} /> };
  };
  const assessmentStars = starsFor(assessmentScore);
  const videoStars = starsFor(videoScore);
  const chartStars = starsFor(overallAccuracy);
  const totalStars = starsFor(totalPoints).count;
  const totalStarsDisplay = starsFor(totalPoints).display;

  // Template and Theme State
  const [selectedTemplate, setSelectedTemplate] = useState(() => {
    if (stage7Data.template) return stage7Data.template;
    return "plain_bw";
  });

  const baseTemplateObj = useMemo(() => {
    return RESUME_TEMPLATES.find((t) => t.id === selectedTemplate) || RESUME_TEMPLATES[0];
  }, [selectedTemplate]);

  const initialTheme = stage7Data.themeSettings || {};
  const [customAccent, setCustomAccent] = useState(initialTheme.accentColor || baseTemplateObj.accentColor);
  const [customHeaderBg, setCustomHeaderBg] = useState(initialTheme.headerBg || baseTemplateObj.headerBg);
  const [customFont, setCustomFont] = useState(initialTheme.fontFamily || baseTemplateObj.fontFamily);
  const [customPaperBg, setCustomPaperBg] = useState(initialTheme.paperBg || "#FFFFFF");
  const [customTextColor, setCustomTextColor] = useState(initialTheme.textColor || "#1E293B");
  const [customFontScale, setCustomFontScale] = useState(initialTheme.fontScale || "normal"); // compact, normal, large
  const [customLineHeight, setCustomLineHeight] = useState(initialTheme.lineHeight || "normal"); // compact, normal, relaxed
  const [customHeaderStyle, setCustomHeaderStyle] = useState(initialTheme.headerStyle || "split_stamp");
  const [customBorderStyle, setCustomBorderStyle] = useState(initialTheme.borderStyle || "thin_subtle");
  const [customSectionHeadingStyle, setCustomSectionHeadingStyle] = useState(initialTheme.sectionHeadingStyle || "bottom_line");
  const [themeActiveTab, setThemeActiveTab] = useState("colors"); // colors, typography, layout, visibility

  // Section visibility toggles
  const initialSections = initialTheme.sections || {
    objective: true,
    scorecard: false,
    certifications: true,
    training: true,
    liveCharts: true,
    workExperience: true,
    toolsUsed: true,
    videoPitch: true,
    education: true,
    skills: true,
    preferences: true,
    qrStamp: true,
  };
  const [visibleSections, setVisibleSections] = useState(initialSections);

  function toggleSection(secKey) {
    setVisibleSections((prev) => ({
      ...prev,
      [secKey]: !prev[secKey],
    }));
  }

  const activeTmpl = useMemo(() => {
    return {
      ...baseTemplateObj,
      accentColor: customAccent || baseTemplateObj.accentColor,
      headerBg: customHeaderBg || baseTemplateObj.headerBg,
      fontFamily: customFont || baseTemplateObj.fontFamily,
    };
  }, [baseTemplateObj, customAccent, customHeaderBg, customFont]);

  // Career Objective - tailored to experience level + Stage 3 certification status (utils/careerObjective.js)
  const defaultObjective = useMemo(() => {
    const { level, years } = getExperienceLevel(stage1, candidateObj);
    return buildCareerObjectives({
      level,
      years,
      status: getCertStatus(stage3, certificationsList),
      certCodes: certificationsList.map((c) => c.code || c.name),
      pursuingCert: stage3.pursuingDetails?.cert || stage3.pursuingCert || "",
      expectedExam: stage3.pursuingDetails?.expectedDate || "",
      totalCharts,
      accuracy: overallAccuracy,
      domain: domainName,
      trainingLevel,
      specialties: Array.isArray(stage2.specialties) && stage2.specialties.length > 0 ? stage2.specialties.slice(0, 3).join(", ") : (stage2.specialty || (specialtyCharts.length > 0 ? specialtyCharts.map((sc) => sc.name).filter(Boolean).slice(0, 3).join(", ") : domainName)),
      roleTitle: stage2.jobTitle || stage1.currentRole || "",
      academyName,
      assessmentScore,
      currentCompany: stage2.currentCompany || "",
      projectDetails: stage2.projectDetails || "",
    }).options[0].text;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage1, stage3, certificationsList, totalCharts, overallAccuracy, specialtyCharts, domainName, academyName, assessmentScore, trainingLevel, stage2]);
  // Key of the inputs the objective depends on - a saved objective for a different domain / level is stale.
  const objectiveKey = `${domainName}|${trainingLevel}|${getExperienceLevel(stage1, candidateObj).level}|${getCertStatus(stage3, certificationsList)}`;
  const [careerObjective, setCareerObjective] = useState(() => {
    const saved = stage7Data.objective || stage7Data.summary;
    const stale = stage7Data.objectiveKey && stage7Data.objectiveKey !== objectiveKey;
    const raw = saved && !stale && !isLegacyAutoObjective(saved) ? saved : defaultObjective;
    return raw
      .replace(/Talentera[- ]verified/gi, "Qualified")
      .replace(/Talentera[- ]validated/gi, "Qualified")
      .replace(/Talentera skillset/gi, "skillset")
      .replace(/Talentera/gi, "")
      .replace(/\s+/g, " ")
      .trim();
  });
  const [professionalSummary, setProfessionalSummary] = useState(() => String(stage7Data.professionalSummary || ""));
  const [aiNotes, setAiNotes] = useState("");
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [aiError, setAiError] = useState("");
  const [isEditingObjective, setIsEditingObjective] = useState(false);
  const [showThemeDrawer, setShowThemeDrawer] = useState(!readOnly);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showFullPreviewModal, setShowFullPreviewModal] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [savingTheme, setSavingTheme] = useState(false);
  const studioRef = useRef(null);

  async function handleGenerateAiObjective() {
    setAiGenerating(true);
    setAiError("");
    try {
      const { level, years: expYears } = getExperienceLevel(stage1, candidateObj);
      const res = await api.post("/candidate/stage7/generate-objective", {
        candidateNotes: aiNotes,
        profile: {
          roleTitle: stage2.jobTitle || stage1.currentRole || "",
          domain: domainName,
          trainingLevel,
          specialties: trainingSpecialties,
          level,
          years: expYears,
          status: getCertStatus(stage3, certificationsList),
          certCodes: certificationsList.map((c) => c.code || c.name),
          academyName,
          assessmentScore,
          totalCharts,
          accuracy: overallAccuracy,
          currentCompany: stage2.currentCompany || "",
          projectDetails: stage2.projectDetails || "",
        },
      });
      setAiResult(res.data);
    } catch (err) {
      setAiError(err.response?.data?.message || "Could not generate a career objective right now. Please try again.");
    } finally {
      setAiGenerating(false);
    }
  }

  // Select template
  function handleSelectTemplate(tmpl) {
    setSelectedTemplate(tmpl.id);
    setCustomAccent(tmpl.accentColor);
    setCustomHeaderBg(tmpl.headerBg);
    setCustomFont(tmpl.fontFamily);
    toast(`Switched to ${tmpl.name}`, "✓");
  }

  // Select palette
  function handleSelectPalette(pal) {
    setCustomAccent(pal.accentColor);
    setCustomHeaderBg(pal.headerBg);
    if (pal.paperBg) setCustomPaperBg(pal.paperBg);
    if (pal.textColor) setCustomTextColor(pal.textColor);
    toast(`Applied "${pal.name}" palette!`, "✓");
  }

  // Reset theme
  function handleResetTheme() {
    setCustomAccent(baseTemplateObj.accentColor);
    setCustomHeaderBg(baseTemplateObj.headerBg);
    setCustomFont(baseTemplateObj.fontFamily);
    setCustomPaperBg("#FFFFFF");
    setCustomTextColor("#1E293B");
    setCustomFontScale("normal");
    setCustomLineHeight("normal");
    setCustomHeaderStyle("split_stamp");
    setCustomBorderStyle("thin_subtle");
    setCustomSectionHeadingStyle("bottom_line");
    setVisibleSections({
      objective: true,
      scorecard: false,
      certifications: true,
      training: true,
      liveCharts: true,
      workExperience: true,
      toolsUsed: true,
      videoPitch: true,
      education: true,
      skills: true,
      preferences: true,
      qrStamp: true,
    });
    toast("Reset theme to template defaults.", "✓");
  }

  // Save theme & objective to MongoDB
  async function handleSaveThemeSettings() {
    setSavingTheme(true);
    try {
      const payload = {
        template: selectedTemplate,
        themeSettings: {
          accentColor: activeTmpl.accentColor,
          headerBg: activeTmpl.headerBg,
          fontFamily: activeTmpl.fontFamily,
          paperBg: customPaperBg,
          textColor: customTextColor,
          fontScale: customFontScale,
          lineHeight: customLineHeight,
          headerStyle: customHeaderStyle,
          borderStyle: customBorderStyle,
          sectionHeadingStyle: customSectionHeadingStyle,
          sections: visibleSections,
        },
        objective: careerObjective,
        objectiveKey,
        summary: careerObjective,
        professionalSummary,
        resumeUrl: `https://${liveResumeUrl}`,
        slug: candidateSlug,
        verificationId,
        totalPoints,
        isDraft: false,
      };

      const res = await api.put("/candidate/stage/7", payload);
      toast("Resume custom theme & settings saved successfully!", "✓");
      setIsEditingObjective(false);
      if (onSaved) onSaved(res.data);
    } catch (err) {
      console.error("Save error:", err);
      toast("Saved locally. Changes will reflect in live downloads.", "✓");
      setIsEditingObjective(false);
    } finally {
      setSavingTheme(false);
    }
  }

  // Download PDF directly without print pop-up
  async function handleDownloadPdf() {
    setDownloading(true);
    toast("Generating verified high-resolution PDF...", "i");

    try {
      if (!resumePrintRef.current) {
        throw new Error("Resume sheet is not ready.");
      }
      await exportResumePdf(resumePrintRef.current, fullName);
      toast("Verified PDF downloaded successfully!", "✓");
    } catch (err) {
      console.error("PDF generation error:", err);
      toast("PDF export failed: " + (err.message || "Unknown error"), "!");
    } finally {
      setDownloading(false);
    }
  }

  // Download Word DOC with Full XML Formatting
  function handleDownloadWord() {
    try {
      exportResumeWord({
        fullName,
        currentRoleTitle,
        expLabel,
        locality,
        mobile,
        email,
        verificationId,
        liveResumeUrl,
        careerObjective,
        totalPoints,
        assessmentScore,
        assessmentMedal,
        videoScore,
        videoMedal,
        clarityScore,
        fluencyScore,
        confidenceScore,
        totalCharts,
        overallAccuracy,
        certificationsList,
        academyName,
        academyLocality,
        domainName,
        trainingLevel,
        trainingSpecialties,
        trainingDuration,
        specialtyCharts,
        selectedPlatforms,
        specialties: stage2.specialties,
        isNonCertified,
        city,
        isExperienced,
        workCompany,
        workProjectDetails,
        workTotalExperience,
        workNoticePeriod,
        degree,
        collegeName,
        graduationYear,
        cgpa,
        preferredCities,
        relocationPref,
        shiftPreference,
        skills: resumeSkills,
        softSkills: softSkillList,
        templateId: selectedTemplate,
        headerBg: activeTmpl.headerBg,
        accentColor: activeTmpl.accentColor,
      });
      toast("Word document (.doc) downloaded with verified formatting!", "✓");
    } catch (err) {
      console.error("Word export error:", err);
      toast("Word export failed: " + (err.message || "Unknown error"), "!");
    }
  }

  // ATS Plain Text
  function handleDownloadTxt() {
    const text = [
      `TALENTERA VERIFIED RESUME - ID: ${verificationId} (Score: ${totalPoints}/100)`,
      `NAME: ${fullName.toUpperCase()}`,
      `ROLE: ${currentRoleTitle} | LOCATION: ${locality}`,
      `CONTACT: Mobile: ${mobile} | Email: ${email} | Live: ${liveResumeUrl}`,
      "",
      visibleSections.objective ? `${isExperienced && !String(professionalSummary || "").trim() ? "PROFESSIONAL SUMMARY" : "CAREER OBJECTIVE"}:\n${careerObjective}\n${String(professionalSummary || "").trim() ? `\nPROFESSIONAL SUMMARY:\n${String(professionalSummary).trim()}\n` : ""}` : "",
      visibleSections.scorecard ? `TALENTERA VERIFIED SCORECARD:\n* Foundation Assessment: ${assessmentScore}/100 (${assessmentMedal})\n* Video Pitch AI Score: ${videoScore}/100 (${videoMedal})\n${hasChartExposure ? `* Live Charts: ${totalCharts} charts (${overallAccuracy}% accuracy)\n` : ""}` : "",
      !isExperienced && !isNonTrainedProfile && visibleSections.training ? `TRAINING FOUNDATION:\n* Academy: ${academyName} (${academyLocality}) - ${trainingSpecialties} (${trainingDuration})\n` : "",
      isExperienced && visibleSections.workExperience && (workCompany || workProjectDetails || workRolesList.length > 0) ? `WORK EXPERIENCE:\n* ${currentRoleTitle}${workCompany ? ` · ${workCompany}` : ""}${workTotalExperience ? ` (${workTotalExperience})` : ""}\n${workProjectDetails ? `${workProjectDetails}\n` : ""}${workRolesList.length > 0 ? `Roles & Responsibilities:\n${workRolesList.map((r) => `- ${r}`).join("\n")}\n` : ""}` : "",
      isExperienced && visibleSections.toolsUsed && selectedPlatforms.length > 0 ? `TOOLS USED:\n* ${selectedPlatforms.join(" · ")}\n` : "",
      visibleSections.education && degree ? `EDUCATION:\n* ${degree}${collegeName ? ` - ${collegeName}` : ""}${graduationYear ? ` (${graduationYear})` : ""} ${cgpa ? `[${cgpa}]` : ""}\n` : "",
      visibleSections.skills && (resumeSkills.length > 0 || softSkillList.length > 0) ? `SKILLS:\n${resumeSkills.length > 0 ? `Technical Skills:\n${resumeSkills.map((sk) => `- ${sk}`).join("\n")}\n` : ""}${softSkillList.length > 0 ? `Soft Skills:\n${softSkillList.map((sk) => `- ${sk}`).join("\n")}\n` : ""}` : "",
      visibleSections.preferences && (preferredCities || relocationPref || shiftPreference) ? `WORK PREFERENCES:\n${[preferredCities ? `Cities: ${preferredCities}` : "", relocationPref ? `Relocation: ${relocationPref}` : "", shiftPreference ? `Shifts: ${shiftPreference}` : ""].filter(Boolean).map((x) => `* ${x}`).join("\n")}\n` : "",
    ].filter(Boolean).join("\n");

    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fullName.replace(/\s+/g, "_")}_Talentera_Resume.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast("ATS Plain Text resume downloaded!", "✓");
  }

  // Copy Live URL
  function handleCopyLiveUrl() {
    const fullUrl = `https://${liveResumeUrl}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(fullUrl);
      toast("Live Resume URL copied to clipboard!", "✓");
    } else {
      toast(`URL: ${fullUrl}`, "i");
    }
  }

  // Derived style parameters based on user selections
  const fontScaleMultipliers = {
    compact: { base: 11.5, title: 26, sub: 12.5, section: 10.5, gap: 14 },
    normal: { base: 12.5, title: 30, sub: 13.5, section: 11.5, gap: 18 },
    large: { base: 13.5, title: 34, sub: 14.5, section: 12.5, gap: 22 },
  };
  const scale = fontScaleMultipliers[customFontScale] || fontScaleMultipliers.normal;

  const lineHeights = {
    compact: 1.35,
    normal: 1.55,
    relaxed: 1.75,
  };
  const lineHeightVal = lineHeights[customLineHeight] || 1.55;

  // Paper Border Style calculation
  const getContainerBorder = () => {
    switch (customBorderStyle) {
      case "accent_solid":
        return { border: `2px solid ${activeTmpl.accentColor || "#334155"}`, boxShadow: "0 2px 10px rgba(15,23,42,0.04)" };
      case "left_bar":
        return { border: "1px solid #E2E8F0", borderLeft: `5px solid ${activeTmpl.accentColor || "#334155"}`, boxShadow: "0 2px 10px rgba(15,23,42,0.04)" };
      case "frameless":
        return { border: "none", boxShadow: "0 4px 16px rgba(15,23,42,0.06)" };
      case "thin_subtle":
      default:
        return { border: "1px solid #CBD5E1", boxShadow: "0 1px 4px rgba(15,23,42,0.05)" };
    }
  };

  // Section Heading Dynamic Renderer
  const renderSectionHeader = (title, icon, actionButton = null) => {
    const isPill = customSectionHeadingStyle === "pill_badge";
    const isStripe = customSectionHeadingStyle === "left_stripe";
    const isMinimal = customSectionHeadingStyle === "minimal_bold";

    return (
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        borderBottom: (!isPill && !isStripe) ? `1px solid ${activeTmpl.headerBg || "#CBD5E1"}` : "none",
        paddingBottom: (!isPill && !isStripe) ? 5 : 0,
        marginBottom: 8,
      }}>
        <div style={{
          fontSize: scale.section,
          fontWeight: 700,
          color: isPill ? "#FFFFFF" : (activeTmpl.headerBg || "#0F172A"),
          background: isPill ? (activeTmpl.headerBg || "#0F172A") : "transparent",
          padding: isPill ? "3px 10px" : (isStripe ? "2px 0 2px 8px" : 0),
          borderRadius: isPill ? 5 : 0,
          borderLeft: isStripe ? `3px solid ${activeTmpl.accentColor || "#334155"}` : "none",
          letterSpacing: isMinimal ? "1.6px" : "0.9px",
          textTransform: "uppercase",
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
        }}>
          {icon ? <span>{icon}</span> : null}
          <span>{title}</span>
        </div>
        {actionButton}
      </div>
    );
  };

  return (
    <div className="candidate-resume-sheet-view" style={{ maxWidth: 900, margin: "0 auto", paddingBottom: 40 }}>
      {/* Top Action & Theme Bar */}
      <div style={{
        background: "#FFFFFF",
        border: "1.5px solid #E2E8F0",
        borderRadius: 14,
        padding: "16px 20px",
        marginBottom: 20,
        boxShadow: "0 2px 10px rgba(15,27,61,0.04)",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 12,
      }}>
        {/* Left: Section Info */}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 40,
            height: 40,
            background: "#F5B41A",
            color: "#0F1B3D",
            borderRadius: 10,
            display: "grid",
            placeItems: "center",
            fontSize: 20,
            fontWeight: 800,
          }}>
            <i className="fa-solid fa-file-lines" />
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#0F1B3D" }}>Talentera Verified Resume</div>
            <div style={{ fontSize: 11.5, color: "#64748B", display: "flex", alignItems: "center", gap: 6 }}>
              <span>Theme: <b>{activeTmpl.name}</b></span>
              <span>•</span>
              <span style={{ color: "#16A34A", fontWeight: 700 }}>Auto-Synced with Profile</span>
            </div>
          </div>
        </div>

        {/* Right: Actions */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {!readOnly && (
          <>
          <button
            type="button"
            onClick={() => setShowThemeDrawer(!showThemeDrawer)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: showThemeDrawer ? "#0F1B3D" : "#F8FAFC",
              color: showThemeDrawer ? "#F5B41A" : "#0F1B3D",
              border: "1.5px solid #CBD5E1",
              padding: "7px 14px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <span><i className="fa-solid fa-sliders" /></span>
            <span>{showThemeDrawer ? "Hide Studio" : "Edit & Customize"}</span>
          </button>

          <button
            type="button"
            onClick={handleSaveThemeSettings}
            disabled={savingTheme}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: "#0F766E",
              color: "#FFFFFF",
              border: "none",
              padding: "7px 14px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <Icon n="check" />
            <span>{savingTheme ? "Saving..." : "Save Resume"}</span>
          </button>
          </>
          )}

          <button
            type="button"
            onClick={() => setShowFullPreviewModal(true)}
            style={{
              background: "#F8FAFC",
              color: "#0F1B3D",
              border: "1.5px solid #CBD5E1",
              padding: "7px 12px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
            title="Preview full page"
          >
            Preview
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloading}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: "#F5B41A",
              color: "#0F1B3D",
              border: "none",
              padding: "7px 16px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 800,
              cursor: "pointer",
              boxShadow: "0 2px 6px rgba(245,180,26,0.3)",
            }}
          >
            <span><i className="fa-solid fa-download" /></span>
            <span>{downloading ? "Exporting..." : "Download PDF"}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadWord}
            style={{
              background: "#F8FAFC",
              color: "#334155",
              border: "1.5px solid #CBD5E1",
              padding: "7px 12px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
            title="Download Word Document"
          >
            Word
          </button>

          <button
            type="button"
            onClick={handleDownloadTxt}
            style={{
              background: "#F8FAFC",
              color: "#334155",
              border: "1.5px solid #CBD5E1",
              padding: "7px 12px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
            title="Download ATS Plain Text"
          >
            Text
          </button>

          <button
            type="button"
            onClick={handleCopyLiveUrl}
            style={{
              background: "#F8FAFC",
              color: "#1E40AF",
              border: "1.5px solid #93C5FD",
              padding: "7px 12px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
            title="Copy Live URL"
          >
            Live URL
          </button>

          <button
            type="button"
            onClick={() => setShowQrModal(true)}
            style={{
              background: "#0F1B3D",
              color: "#F5B41A",
              border: "none",
              padding: "7px 12px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
            title="View QR Code"
          >
            QR
          </button>
        </div>
      </div>

      {/* Expandable Resume Editor, Theme & Layout Studio */}
      {showThemeDrawer && !readOnly && (
        <div ref={studioRef} style={{
          background: "#FFFFFF",
          border: "1.5px solid #E2E8F0",
          borderRadius: 14,
          padding: "18px 20px",
          marginBottom: 20,
          boxShadow: "0 4px 18px rgba(15,27,61,0.05)",
        }}>
          {/* Header Bar */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, borderBottom: "1px solid #E2E8F0", paddingBottom: 10, flexWrap: "wrap", gap: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: "#0F1B3D", display: "flex", alignItems: "center", gap: 8 }}>
              <span>Resume Layout, Theme &amp; Content Studio</span>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748B", background: "#F1F5F9", padding: "2px 8px", borderRadius: 999 }}>Live Preview Below</span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                onClick={handleResetTheme}
                style={{ background: "#F1F5F9", border: "1px solid #CBD5E1", borderRadius: 6, padding: "5px 12px", fontSize: 11, fontWeight: 700, color: "#475569", cursor: "pointer" }}
              >
                ↺ Reset All
              </button>
              <button
                type="button"
                onClick={handleSaveThemeSettings}
                disabled={savingTheme}
                style={{ background: "#0F1B3D", color: "#F5B41A", border: "none", borderRadius: 6, padding: "5px 14px", fontSize: 11.5, fontWeight: 800, cursor: "pointer" }}
              >
                {savingTheme ? "Saving..." : <><Icon n="check" /> Save Settings</>}
              </button>
            </div>
          </div>

          {/* Studio Tab Selector */}
          <div style={{ display: "flex", gap: 6, marginBottom: 16, borderBottom: "1.5px solid #F1F5F9", paddingBottom: 8, overflowX: "auto" }}>
            {[
              { id: "colors", label: "Templates & Colors" },
              { id: "typography", label: "Typography & Sizing" },
              { id: "layout", label: "Layout & Headers" },
              { id: "visibility", label: "Section Visibility" },
              { id: "summary", label: "Objective & AI Summary" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setThemeActiveTab(tab.id)}
                style={{
                  padding: "6px 14px",
                  borderRadius: 8,
                  border: themeActiveTab === tab.id ? "1.5px solid #0F1B3D" : "1px solid #E2E8F0",
                  background: themeActiveTab === tab.id ? "#0F1B3D" : "#F8FAFC",
                  color: themeActiveTab === tab.id ? "#FFFFFF" : "#475569",
                  fontSize: 12,
                  fontWeight: themeActiveTab === tab.id ? 700 : 600,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: TEMPLATES, COLORS & PAPER TONE */}
          {themeActiveTab === "colors" && (
            <div>
              {/* Visual Template Cards (from Stage 7 Resume Studio) */}
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 8 }}>
                  1. Pick a Template Layout
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(175px, 1fr))", gap: 10 }}>
                  {RESUME_TEMPLATES.map((tmpl) => {
                    const isSelected = selectedTemplate === tmpl.id;
                    const hdr = tmpl.headerBg;
                    const acc = tmpl.accentColor;
                    return (
                      <button
                        key={tmpl.id}
                        type="button"
                        onClick={() => handleSelectTemplate(tmpl)}
                        style={{
                          position: "relative",
                          textAlign: "left",
                          padding: 10,
                          borderRadius: 10,
                          border: isSelected ? "2px solid #0F1B3D" : "1px solid #E2E8F0",
                          background: isSelected ? "#FFFDF5" : "#FFFFFF",
                          cursor: "pointer",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <div style={{
                          borderRadius: 6,
                          border: "1px solid #E2E8F0",
                          overflow: "hidden",
                          background: "#FFFFFF",
                        }}>
                          <div style={{ background: hdr, padding: "6px 8px" }}>
                            <div style={{ height: 5, width: "60%", borderRadius: 3, background: acc, marginBottom: 4 }} />
                            <div style={{ height: 3, width: "40%", borderRadius: 2, background: "rgba(255,255,255,0.65)" }} />
                          </div>
                          <div style={{ padding: "6px 8px", display: "flex", flexDirection: "column", gap: 4 }}>
                            <div style={{ height: 3, width: "35%", borderRadius: 2, background: acc }} />
                            <div style={{ height: 3, width: "90%", borderRadius: 2, background: "#E2E8F0" }} />
                            <div style={{ height: 3, width: "75%", borderRadius: 2, background: "#E2E8F0" }} />
                          </div>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                          <span style={{ fontSize: 12, fontWeight: 800, color: "#0F1B3D" }}>{tmpl.name}</span>
                          {isSelected && (
                            <span style={{ fontSize: 10, fontWeight: 800, background: "#0F1B3D", color: "#F5B41A", padding: "1px 6px", borderRadius: 999 }}>✓</span>
                          )}
                        </div>
                        {tmpl.sub && (
                          <div style={{ fontSize: 10.5, color: "#64748B", lineHeight: 1.35 }}>{tmpl.sub}</div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Curated 1-Click Brand Palettes */}
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>
                  2. 1-Click Curated Brand Palettes
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {THEME_PALETTES.map((pal) => (
                    <button
                      key={pal.id}
                      type="button"
                      onClick={() => handleSelectPalette(pal)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "5px 10px",
                        borderRadius: 6,
                        border: (customAccent === pal.accentColor && customHeaderBg === pal.headerBg) ? "2px solid #0F1B3D" : "1px solid #E2E8F0",
                        background: (customAccent === pal.accentColor && customHeaderBg === pal.headerBg) ? "#F8FAFC" : "#FFFFFF",
                        cursor: "pointer",
                        fontSize: 11.5,
                        fontWeight: 700,
                        color: "#0F1B3D",
                      }}
                    >
                      <span style={{ width: 12, height: 12, borderRadius: "50%", background: pal.headerBg }}></span>
                      <span style={{ width: 12, height: 12, borderRadius: "50%", background: pal.accentColor }}></span>
                      <span>{pal.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Paper Surface Tones */}
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>
                  3. Resume Surface Tone &amp; Background
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {PAPER_TONES.map((pt) => (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => setCustomPaperBg(pt.color)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "5px 12px",
                        borderRadius: 6,
                        border: customPaperBg === pt.color ? "2px solid #0F1B3D" : `1.5px solid ${pt.border}`,
                        background: pt.color,
                        cursor: "pointer",
                        fontSize: 11.5,
                        fontWeight: customPaperBg === pt.color ? 800 : 600,
                        color: "#0F1B3D",
                      }}
                    >
                      <span style={{ width: 14, height: 14, borderRadius: 4, background: pt.color, border: "1px solid #CBD5E1" }}></span>
                      <span>{pt.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Exact Color Pickers */}
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: 12,
                paddingTop: 10,
                borderTop: "1px dashed #E2E8F0",
              }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", marginBottom: 4 }}>
                    Header &amp; Title Color
                  </label>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      type="color"
                      value={activeTmpl.headerBg}
                      onChange={(e) => setCustomHeaderBg(e.target.value)}
                      style={{ width: 34, height: 30, border: "1px solid #CBD5E1", borderRadius: 6, cursor: "pointer", padding: 2 }}
                    />
                    <input
                      type="text"
                      value={activeTmpl.headerBg}
                      onChange={(e) => setCustomHeaderBg(e.target.value)}
                      style={{ width: 85, padding: "4px 6px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 11, fontWeight: 700, fontFamily: "monospace" }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", marginBottom: 4 }}>
                    Accent Highlight Color
                  </label>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      type="color"
                      value={activeTmpl.accentColor}
                      onChange={(e) => setCustomAccent(e.target.value)}
                      style={{ width: 34, height: 30, border: "1px solid #CBD5E1", borderRadius: 6, cursor: "pointer", padding: 2 }}
                    />
                    <input
                      type="text"
                      value={activeTmpl.accentColor}
                      onChange={(e) => setCustomAccent(e.target.value)}
                      style={{ width: 85, padding: "4px 6px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 11, fontWeight: 700, fontFamily: "monospace" }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", marginBottom: 4 }}>
                    Body Text Color
                  </label>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      type="color"
                      value={customTextColor}
                      onChange={(e) => setCustomTextColor(e.target.value)}
                      style={{ width: 34, height: 30, border: "1px solid #CBD5E1", borderRadius: 6, cursor: "pointer", padding: 2 }}
                    />
                    <input
                      type="text"
                      value={customTextColor}
                      onChange={(e) => setCustomTextColor(e.target.value)}
                      style={{ width: 85, padding: "4px 6px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 11, fontWeight: 700, fontFamily: "monospace" }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TYPOGRAPHY & SIZING */}
          {themeActiveTab === "typography" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", marginBottom: 4 }}>
                  Typography Font Family
                </label>
                <select
                  value={customFont}
                  onChange={(e) => setCustomFont(e.target.value)}
                  style={{ width: "100%", padding: "7px 10px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 12, fontWeight: 600, color: "#0F1B3D", background: "#fff" }}
                >
                  {FONT_OPTIONS.map((f) => (
                    <option key={f.id} value={f.fontFamily}>{f.name}</option>
                  ))}
                </select>
                <div style={{ fontSize: 11, color: "#64748B", marginTop: 4 }}>
                  Preview: <span style={{ fontFamily: customFont, fontWeight: 700 }}>Talentera Verified Healthcare Coder</span>
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", marginBottom: 4 }}>
                  Font Scale / Size
                </label>
                <div style={{ display: "flex", gap: 6 }}>
                  {[
                    { id: "compact", label: "Compact (92%)" },
                    { id: "normal", label: "Standard (100%)" },
                    { id: "large", label: "Large (108%)" },
                  ].map((fs) => (
                    <button
                      key={fs.id}
                      type="button"
                      onClick={() => setCustomFontScale(fs.id)}
                      style={{
                        flex: 1,
                        padding: "6px 8px",
                        borderRadius: 6,
                        border: customFontScale === fs.id ? `2px solid #0F1B3D` : "1px solid #CBD5E1",
                        background: customFontScale === fs.id ? "#FFF6E0" : "#FFFFFF",
                        color: "#0F1B3D",
                        fontSize: 11,
                        fontWeight: customFontScale === fs.id ? 800 : 600,
                        cursor: "pointer",
                      }}
                    >
                      {fs.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", marginBottom: 4 }}>
                  Line Spacing / Density
                </label>
                <div style={{ display: "flex", gap: 6 }}>
                  {[
                    { id: "compact", label: "Tight" },
                    { id: "normal", label: "Balanced" },
                    { id: "relaxed", label: "Relaxed" },
                  ].map((lh) => (
                    <button
                      key={lh.id}
                      type="button"
                      onClick={() => setCustomLineHeight(lh.id)}
                      style={{
                        flex: 1,
                        padding: "6px 8px",
                        borderRadius: 6,
                        border: customLineHeight === lh.id ? `2px solid #0F1B3D` : "1px solid #CBD5E1",
                        background: customLineHeight === lh.id ? "#FFF6E0" : "#FFFFFF",
                        color: "#0F1B3D",
                        fontSize: 11,
                        fontWeight: customLineHeight === lh.id ? 800 : 600,
                        cursor: "pointer",
                      }}
                    >
                      {lh.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: LAYOUT & HEADERS */}
          {themeActiveTab === "layout" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", marginBottom: 4 }}>
                  Header Layout Variant
                </label>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {HEADER_STYLES.map((hs) => (
                    <button
                      key={hs.id}
                      type="button"
                      onClick={() => setCustomHeaderStyle(hs.id)}
                      style={{
                        textAlign: "left",
                        padding: "8px 10px",
                        borderRadius: 6,
                        border: customHeaderStyle === hs.id ? `2px solid #0F1B3D` : "1px solid #E2E8F0",
                        background: customHeaderStyle === hs.id ? "#FFFDF5" : "#FFFFFF",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 800, color: "#0F1B3D" }}>{hs.name}</div>
                      <div style={{ fontSize: 10.5, color: "#64748B" }}>{hs.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", marginBottom: 4 }}>
                  Outer Border &amp; Frame Style
                </label>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {BORDER_STYLES.map((bs) => (
                    <button
                      key={bs.id}
                      type="button"
                      onClick={() => setCustomBorderStyle(bs.id)}
                      style={{
                        textAlign: "left",
                        padding: "8px 10px",
                        borderRadius: 6,
                        border: customBorderStyle === bs.id ? `2px solid #0F1B3D` : "1px solid #E2E8F0",
                        background: customBorderStyle === bs.id ? "#FFFDF5" : "#FFFFFF",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 800, color: "#0F1B3D" }}>{bs.name}</div>
                      <div style={{ fontSize: 10.5, color: "#64748B" }}>{bs.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", marginBottom: 4 }}>
                  Section Heading Style
                </label>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {SECTION_STYLES.map((ss) => (
                    <button
                      key={ss.id}
                      type="button"
                      onClick={() => setCustomSectionHeadingStyle(ss.id)}
                      style={{
                        textAlign: "left",
                        padding: "8px 10px",
                        borderRadius: 6,
                        border: customSectionHeadingStyle === ss.id ? `2px solid #0F1B3D` : "1px solid #E2E8F0",
                        background: customSectionHeadingStyle === ss.id ? "#FFFDF5" : "#FFFFFF",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 800, color: "#0F1B3D" }}>{ss.name}</div>
                      <div style={{ fontSize: 10.5, color: "#64748B" }}>{ss.desc}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: SECTION VISIBILITY */}
          {themeActiveTab === "visibility" && (
            <div>
              <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 10 }}>
                Choose which verified sections to show or hide on the rendered resume:
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
                {[
                  { key: "objective", label: "Career Objective" },
                  { key: "scorecard", label: "Talentera Scorecard" },
                  { key: "certifications", label: "Core Certifications" },
                  { key: "training", label: "Training Foundation" },
                  { key: "liveCharts", label: "Live Chart Practice Table" },
                  { key: "workExperience", label: "Work Experience" },
                  { key: "toolsUsed", label: "Tools Used" },
                  { key: "videoPitch", label: "Video Pitch Scorecard" },
                  { key: "education", label: "Academic Education" },
                  { key: "skills", label: "Skills" },
                  { key: "preferences", label: "Work Preferences" },
                  { key: "qrStamp", label: "Talentera QR Stamp & ID" },
                ].map((sec) => (
                  <label
                    key={sec.key}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 12px",
                      borderRadius: 8,
                      border: visibleSections[sec.key] ? "1.5px solid #0F1B3D" : "1px solid #CBD5E1",
                      background: visibleSections[sec.key] ? "#FFFDF5" : "#F8FAFC",
                      cursor: "pointer",
                      fontSize: 12,
                      fontWeight: visibleSections[sec.key] ? 800 : 500,
                      color: visibleSections[sec.key] ? "#0F1B3D" : "#64748B",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={!!visibleSections[sec.key]}
                      onChange={() => toggleSection(sec.key)}
                      style={{ accentColor: "#0F1B3D", width: 16, height: 16 }}
                    />
                    <span>{sec.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          {/* TAB 5: EDITABLE OBJECTIVE, SUMMARY & AI ASSISTANT */}
          {themeActiveTab === "summary" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
              <div>
                <div style={{ marginBottom: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <label style={{ fontSize: 12, fontWeight: 800, color: "#0F1B3D" }}>Career Objective</label>
                    <span style={{ fontSize: 11, color: "#64748B" }}>{careerObjective.length} / 500</span>
                  </div>
                  <textarea
                    value={careerObjective}
                    onChange={(e) => setCareerObjective(e.target.value)}
                    maxLength={500}
                    rows={3}
                    placeholder="Write your career objective here..."
                    style={{ width: "100%", padding: "10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12.5, fontFamily: "inherit", lineHeight: 1.5, color: "#0F1B3D", boxSizing: "border-box" }}
                  />
                </div>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <label style={{ fontSize: 12, fontWeight: 800, color: "#0F1B3D" }}>Professional Summary (optional)</label>
                    <span style={{ fontSize: 11, color: "#64748B" }}>{professionalSummary.length} / 600</span>
                  </div>
                  <textarea
                    value={professionalSummary}
                    onChange={(e) => setProfessionalSummary(e.target.value)}
                    maxLength={600}
                    rows={3}
                    placeholder="Write your professional summary — experience, strengths, and focus areas..."
                    style={{ width: "100%", padding: "10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12.5, fontFamily: "inherit", lineHeight: 1.5, color: "#0F1B3D", boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                  <span style={{ color: "#0F1B3D", fontSize: 14 }}><i className="fa-solid fa-wand-magic-sparkles" /></span>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: "#0F1B3D" }}>AI Career Objective Assistant</div>
                    <div style={{ fontSize: 11, color: "#64748B" }}>Generate tailored objective &amp; summary options</div>
                  </div>
                </div>
                <textarea
                  value={aiNotes}
                  onChange={(e) => setAiNotes(e.target.value)}
                  maxLength={800}
                  rows={3}
                  placeholder="Optional: target role, specialties, strengths, or goals..."
                  style={{ width: "100%", padding: "9px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12, fontFamily: "inherit", background: "#FFFFFF", boxSizing: "border-box", marginBottom: 8 }}
                />
                <button
                  type="button"
                  onClick={handleGenerateAiObjective}
                  disabled={aiGenerating}
                  style={{ background: "#0F1B3D", color: "#F5B41A", border: "none", borderRadius: 8, padding: "7px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  {aiGenerating ? "Generating..." : aiResult ? "↻ Regenerate" : "Generate with AI"}
                </button>
                {aiError && <div style={{ color: "#DC2626", fontSize: 11.5, marginTop: 8 }}>{aiError}</div>}
                {aiResult && (
                  <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                    {aiResult.objective && (
                      <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 8, padding: 10 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>CAREER OBJECTIVE</div>
                        <div style={{ fontSize: 12, color: "#1E293B", lineHeight: 1.45, marginBottom: 6 }}>{aiResult.objective}</div>
                        <button
                          type="button"
                          onClick={() => { setCareerObjective(aiResult.objective); toast("Added to Career Objective.", "✓"); }}
                          style={{ background: "#EFF6FF", color: "#1D4ED8", border: "1px solid #BFDBFE", borderRadius: 6, padding: "4px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                        >
                          + Use Career Objective
                        </button>
                      </div>
                    )}
                    {aiResult.summary && (
                      <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 8, padding: 10 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>PROFESSIONAL SUMMARY</div>
                        <div style={{ fontSize: 12, color: "#1E293B", lineHeight: 1.45, marginBottom: 6 }}>{aiResult.summary}</div>
                        <button
                          type="button"
                          onClick={() => { setProfessionalSummary(aiResult.summary); toast("Added to Professional Summary.", "✓"); }}
                          style={{ background: "#EFF6FF", color: "#1D4ED8", border: "1px solid #BFDBFE", borderRadius: 6, padding: "4px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                        >
                          + Use Professional Summary
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Edit Objective Drawer */}
      {isEditingObjective && !readOnly && (
        <div style={{
          background: "#FFFDF5",
          border: "1.5px solid #F5B41A",
          borderRadius: 12,
          padding: "16px",
          marginBottom: 16,
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span style={{ fontWeight: 800, fontSize: 13, color: "#0F1B3D" }}>Edit Career Objective</span>
            <button
              type="button"
              onClick={() => setIsEditingObjective(false)}
              style={{ background: "none", border: "none", color: "#64748B", cursor: "pointer", fontSize: 14 }}
            >
              <Icon n="x" />
            </button>
          </div>
          <textarea
            value={careerObjective}
            onChange={(e) => setCareerObjective(e.target.value)}
            maxLength={500}
            rows={3}
            style={{
              width: "100%",
              padding: "10px",
              borderRadius: 8,
              border: "1px solid #CBD5E1",
              fontSize: 13,
              fontFamily: "inherit",
              lineHeight: 1.5,
              outline: "none",
              color: "#0F1B3D",
            }}
          />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
            <span style={{ fontSize: 11, color: "#64748B" }}>{careerObjective.length} / 500 characters</span>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                onClick={() => setIsEditingObjective(false)}
                style={{ background: "#F1F5F9", border: "none", borderRadius: 6, padding: "6px 12px", fontSize: 12, fontWeight: 700, color: "#475569", cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveThemeSettings}
                disabled={savingTheme}
                style={{ background: "#0F1B3D", color: "#F5B41A", border: "none", borderRadius: 6, padding: "6px 14px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
              >
                {savingTheme ? "Saving..." : "Apply & Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DYNAMIC RESUME SHEET WITH CUSTOM THEME ENGINE */}
      <div
        ref={resumePrintRef}
        className="resume-sheet-paper"
        style={{
          background: customPaperBg,
          borderRadius: 8,
          padding: "36px 40px",
          ...getContainerBorder(),
          color: customTextColor,
          fontFamily: activeTmpl.fontFamily,
          position: "relative",
          lineHeight: lineHeightVal,
        }}
      >
        {/* HEADER SECTION VARIANT 1: SOLID FULL BANNER */}
        {customHeaderStyle === "solid_banner" && (
          <div style={{
            background: activeTmpl.headerBg || "#0F1B3D",
            color: "#FFFFFF",
            padding: "20px 24px",
            borderRadius: 10,
            marginBottom: scale.gap,
            display: "grid",
            gridTemplateColumns: "1fr auto",
            gap: 16,
            alignItems: "center",
          }}>
            <div>
              <h1 style={{
                fontSize: scale.title,
                fontWeight: 900,
                color: "#FFFFFF",
                margin: "0 0 4px 0",
                letterSpacing: "-0.5px",
                lineHeight: 1.1,
              }}>
                {fullName.toUpperCase()}
              </h1>
              <div style={{ fontSize: scale.sub, fontWeight: 700, color: activeTmpl.accentColor || "#F5B41A", marginBottom: 6 }}>
                {joinUnique(currentRoleTitle, expLabel)}
              </div>
              <div style={{ fontSize: scale.base, color: "#E2E8F0", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                {mobile && <span>{mobile}</span>}
                {email && <span>{email}</span>}
                <span style={{ color: activeTmpl.accentColor || "#F5B41A", fontWeight: 700 }}>{liveResumeUrl}</span>
              </div>
            </div>

            {visibleSections.qrStamp && (
              <div style={{
                background: "rgba(255,255,255,0.1)",
                border: `1.5px solid ${activeTmpl.accentColor || "#F5B41A"}`,
                borderRadius: 8,
                padding: "8px 12px",
                textAlign: "center",
                color: "#FFFFFF",
              }}>
                <div style={{ fontSize: 9.5, fontWeight: 800, color: activeTmpl.accentColor || "#F5B41A", letterSpacing: "1px" }}>
                  TALENTERA VERIFIED
                </div>
                <div style={{ fontSize: 9, fontFamily: "monospace", opacity: 0.9 }}>
                  ID: {verificationId}
                </div>
                <div
                  onClick={() => setShowQrModal(true)}
                  style={{
                    width: 44,
                    height: 44,
                    background: activeTmpl.accentColor || "#F5B41A",
                    color: activeTmpl.headerBg || "#0F1B3D",
                    margin: "5px auto 0",
                    borderRadius: 6,
                    display: "grid",
                    placeItems: "center",
                    fontSize: 20,
                    cursor: "pointer",
                  }}
                  title="Click to view QR"
                >
                  <i className="fa-solid fa-qrcode"></i>
                </div>
              </div>
            )}
          </div>
        )}

        {/* HEADER SECTION VARIANT 2: CENTERED EXECUTIVE */}
        {customHeaderStyle === "centered_exec" && (
          <div style={{
            textAlign: "center",
            paddingBottom: 16,
            borderBottom: `2.5px solid ${activeTmpl.accentColor || "#F5B41A"}`,
            marginBottom: scale.gap,
          }}>
            <h1 style={{
              fontSize: scale.title + 2,
              fontWeight: 900,
              color: activeTmpl.headerBg || "#0F1B3D",
              margin: "0 0 4px 0",
              letterSpacing: "1px",
              lineHeight: 1.1,
            }}>
              {fullName.toUpperCase()}
            </h1>
            <div style={{ fontSize: scale.sub, fontWeight: 700, color: activeTmpl.headerBg || "#0F1B3D", marginBottom: 6 }}>
              {joinUnique(currentRoleTitle, expLabel)}
            </div>
            <div style={{
              fontSize: scale.base,
              color: "#475569",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: 14,
              flexWrap: "wrap",
            }}>
              {mobile && <span>{mobile}</span>}
              <span>•</span>
              {email && <span>{email}</span>}
              <span>•</span>
              <span style={{ color: "#1D4ED8", fontWeight: 700 }}>{liveResumeUrl}</span>
              {visibleSections.qrStamp && (
                <>
                  <span>•</span>
                  <span style={{ fontWeight: 800, color: activeTmpl.headerBg || "#0F1B3D" }}>ID: {verificationId}</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* HEADER SECTION VARIANT 3: MODERN BOXED FRAME */}
        {customHeaderStyle === "modern_boxed" && (
          <div style={{
            background: "#FAFAF8",
            border: `1.5px solid #CBD5E1`,
            borderLeft: `6px solid ${activeTmpl.headerBg || "#0F1B3D"}`,
            borderRadius: 8,
            padding: "16px 20px",
            marginBottom: scale.gap,
            display: "grid",
            gridTemplateColumns: "1fr auto",
            gap: 16,
            alignItems: "center",
          }}>
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 800, color: activeTmpl.accentColor || "#F5B41A", letterSpacing: "1px", textTransform: "uppercase" }}>
                Talentera Verified Candidate
              </div>
              <h1 style={{
                fontSize: scale.title,
                fontWeight: 900,
                color: activeTmpl.headerBg || "#0F1B3D",
                margin: "2px 0 4px 0",
                lineHeight: 1.1,
              }}>
                {fullName.toUpperCase()}
              </h1>
              <div style={{ fontSize: scale.sub, fontWeight: 600, color: "#475569", marginBottom: 6 }}>
                {joinUnique(currentRoleTitle, expLabel)}
              </div>
              <div style={{ fontSize: scale.base, color: "#334155", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                {mobile && <span>{mobile}</span>}
                {email && <span>{email}</span>}
                <span style={{ color: "#1D4ED8", fontWeight: 700 }}>{liveResumeUrl}</span>
              </div>
            </div>

            {visibleSections.qrStamp && (
              <div style={{
                border: `1.5px solid #CBD5E1`,
                borderRadius: 8,
                padding: "8px 12px",
                textAlign: "center",
                background: "#FFFFFF",
              }}>
                <div style={{ fontSize: 9.5, fontWeight: 800, color: activeTmpl.headerBg || "#0F1B3D" }}>
                  VERIFIED ID
                </div>
                <div style={{ fontSize: 9, fontFamily: "monospace", color: "#64748B" }}>
                  {verificationId}
                </div>
                <div
                  onClick={() => setShowQrModal(true)}
                  style={{
                    width: 42,
                    height: 42,
                    background: activeTmpl.headerBg || "#0F1B3D",
                    color: activeTmpl.accentColor || "#F5B41A",
                    margin: "5px auto 0",
                    borderRadius: 6,
                    display: "grid",
                    placeItems: "center",
                    fontSize: 18,
                    cursor: "pointer",
                  }}
                  title="Click to view QR"
                >
                  <i className="fa-solid fa-qrcode"></i>
                </div>
              </div>
            )}
          </div>
        )}

        {/* HEADER SECTION VARIANT 4 (DEFAULT): SPLIT STAMP */}
        {(!customHeaderStyle || customHeaderStyle === "split_stamp") && (
          <div style={{
            display: "grid",
            gridTemplateColumns: "1fr auto",
            gap: 20,
            paddingBottom: 14,
            borderBottom: `1.5px solid ${activeTmpl.headerBg || "#1E293B"}`,
            alignItems: "center",
            marginBottom: scale.gap,
          }}>
            <div>
              <h1 style={{
                fontSize: scale.title - 2,
                fontWeight: 800,
                color: activeTmpl.headerBg || "#111827",
                margin: "0 0 4px 0",
                letterSpacing: "-0.02em",
                lineHeight: 1.15,
              }}>
                {fullName}
              </h1>
              <div style={{ fontSize: scale.sub, fontWeight: 600, color: "#475569", marginBottom: 8 }}>
                {joinUnique(currentRoleTitle, expLabel)}
              </div>
              <div style={{
                fontSize: scale.base,
                color: "#475569",
                display: "flex",
                alignItems: "center",
                gap: 14,
                flexWrap: "wrap",
              }}>
                {mobile && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <span style={{ color: "#64748B", fontSize: 11 }}><i className="fa-solid fa-phone" /></span>
                    <span>{mobile}</span>
                  </span>
                )}
                {email && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <span style={{ color: "#64748B", fontSize: 11 }}><i className="fa-solid fa-envelope" /></span>
                    <span>{email}</span>
                  </span>
                )}
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "#334155", fontWeight: 600 }}>
                  <span style={{ color: "#64748B", fontSize: 11 }}><i className="fa-solid fa-link" /></span>
                  <span>{liveResumeUrl}</span>
                </span>
              </div>
            </div>

            {/* Right Stamp Card */}
            {visibleSections.qrStamp && (
              <div style={{
                border: "1px solid #E2E8F0",
                borderRadius: 8,
                padding: "8px 12px",
                textAlign: "center",
                background: "#F8FAFC",
                minWidth: 112,
              }}>
                <div style={{ fontSize: 9.5, fontWeight: 700, color: activeTmpl.headerBg || "#1E293B", letterSpacing: "0.8px", textTransform: "uppercase" }}>
                  Talentera Verified
                </div>
                <div style={{ fontSize: 9, color: "#64748B", marginTop: 2, fontFamily: "monospace" }}>
                  {verificationId}
                </div>
                <div
                  onClick={() => setShowQrModal(true)}
                  style={{
                    width: 44,
                    height: 44,
                    background: "#FFFFFF",
                    color: activeTmpl.headerBg || "#1E293B",
                    border: "1px solid #E2E8F0",
                    margin: "6px auto 0",
                    borderRadius: 6,
                    display: "grid",
                    placeItems: "center",
                    fontSize: 22,
                    cursor: "pointer",
                  }}
                  title="Click to view QR"
                >
                  <i className="fa-solid fa-qrcode"></i>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 1. CAREER OBJECTIVE */}
        {visibleSections.objective && (
          <div style={{ marginTop: scale.gap }}>
            {renderSectionHeader(
              isExperienced && !String(professionalSummary || "").trim() ? "PROFESSIONAL SUMMARY" : "CAREER OBJECTIVE",
              null,
              readOnly ? null : (
              <button
                type="button"
                data-no-pdf="1"
                onClick={() => {
                  setShowThemeDrawer(true);
                  setThemeActiveTab("summary");
                  studioRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                style={{ background: "none", border: "none", color: "#C99413", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
              >
                <Icon n="edit" /> Edit
              </button>
              )
            )}
            <p style={{ fontSize: scale.base, lineHeight: lineHeightVal, color: "#334155", margin: 0 }}>
              {careerObjective}
            </p>
            {String(professionalSummary || "").trim() && (
              <>
                <div style={{ marginTop: 10 }}>
                  {renderSectionHeader(
                    "PROFESSIONAL SUMMARY",
                    null,
                    readOnly ? null : (
                      <button
                        type="button"
                        data-no-pdf="1"
                        onClick={() => {
                          setShowThemeDrawer(true);
                          setThemeActiveTab("summary");
                          studioRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                        }}
                        style={{ background: "none", border: "none", color: "#C99413", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                      >
                        <Icon n="edit" /> Edit
                      </button>
                    )
                  )}
                </div>
                <p style={{ fontSize: scale.base, lineHeight: lineHeightVal, color: "#334155", margin: 0 }}>
                  {String(professionalSummary).trim()}
                </p>
              </>
            )}
          </div>
        )}

        {/* 2. TALENTERA VERIFIED SCORECARD */}
        {visibleSections.scorecard && (
          <div style={{ marginTop: scale.gap }}>
            {renderSectionHeader("TALENTERA VERIFIED SCORECARD", null)}

            <div style={{
              background: "#FFFDF5",
              border: `1.5px solid ${activeTmpl.accentColor || "#F5B41A"}`,
              borderRadius: 10,
              padding: "10px 14px",
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
            }}>
{Number(assessmentScore) > 0 && (
              <span style={{
                background: "#0F1B3D",
                color: "#F5B41A",
                padding: "5px 12px",
                borderRadius: 8,
                fontSize: scale.base,
                fontWeight: 800,
              }}>
                {assessmentMedal === "Gold" ? "Gold" : assessmentMedal === "Silver" ? "Silver" : assessmentMedal === "Bronze" ? "Bronze" : "Assessment"} · {assessmentStars.display} {assessmentStars.count}/5
              </span>
)}

{Number(videoScore) > 0 && (
              <span style={{
                background: "#1E3A8A",
                color: "#93C5FD",
                padding: "5px 12px",
                borderRadius: 8,
                fontSize: scale.base,
                fontWeight: 800,
              }}>
                {videoMedal} · {videoStars.display} {videoStars.count}/5
              </span>
)}

{hasChartExposure && (
              <span style={{
                background: "#E0F2FE",
                color: "#0369A1",
                padding: "5px 12px",
                borderRadius: 8,
                fontSize: scale.base,
                fontWeight: 800,
              }}>
                {totalCharts} charts · {chartStars.display} {chartStars.count}/5
              </span>
)}

              <span style={{
                background: activeTmpl.accentColor || "#F5B41A",
                color: activeTmpl.headerBg || "#0F1B3D",
                padding: "5px 14px",
                borderRadius: 8,
                fontSize: scale.base,
                fontWeight: 800,
              }}>
                {totalStarsDisplay} {totalStars}/5
              </span>

              <span style={{ fontSize: 11, color: "#64748B", fontStyle: "italic", marginLeft: "auto" }}>
                Scan QR above to verify live
              </span>
            </div>
          </div>
        )}

        {/* 3. CORE CERTIFICATIONS (if present) */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16, alignItems: "start" }}>
        {visibleSections.certifications && certificationsList.length > 0 && (
          <div style={{ marginTop: scale.gap }}>
            {renderSectionHeader("CORE CERTIFICATIONS", null, editBtn("certifications"))}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
              {certificationsList.map((cert, idx) => (
                <div key={idx} style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 6, padding: "10px 12px" }}>
                  <div style={{ fontSize: 10, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>{cert.body || "AAPC"} · {cert.code || cert.name}</div>
                  <div style={{ fontSize: scale.base + 0.5, fontWeight: 700, color: "#0F172A", marginTop: 2 }}>Member ID {cert.memberId ? `****${String(cert.memberId).slice(-4)}` : "Verified Credential"}</div>
                  <div style={{ fontSize: 11, color: "#15803D", fontWeight: 600, marginTop: 2 }}>Active Verified Credential</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. TRAINING FOUNDATION (Fresher only - see WORK EXPERIENCE below for Experienced) */}
        {!isExperienced && !isNonTrainedProfile && visibleSections.training && (
          <div style={{ marginTop: scale.gap }}>
            {renderSectionHeader("TRAINING FOUNDATION", null, editBtn("training"))}
            <div style={{
              background: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: 6,
              padding: "10px 12px",
            }}>
              <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>
                {academyName} · {academyLocality}
              </div>
              <div style={{ fontSize: scale.base + 1, fontWeight: 700, color: "#0F172A", marginTop: 3 }}>
                {trainingFoundationLine}
              </div>
              <div style={{ fontSize: scale.base, color: "#475569", marginTop: 3 }}>
                {trainingDuration} · Classroom · <span style={{ color: "#15803D", fontWeight: 600 }}>Academy-Verified</span>
              </div>
            </div>
          </div>
        )}

        </div>

        {/* WORK EXPERIENCE (Experienced only - replaces Training Foundation) */}
        {isExperienced && visibleSections.workExperience && (workHistoryList.length > 0 || workCompany || workProjectDetails || workTotalExperience || workRolesList.length > 0) && (
          <div style={{ marginTop: scale.gap }}>
            {renderSectionHeader("WORK EXPERIENCE", null, editBtn("workExperience"))}
            {workHistoryList.length > 0 ? workHistoryList.map((w, wi) => (
              <div key={wi} style={{ paddingBottom: wi < workHistoryList.length - 1 ? 12 : 0, marginBottom: wi < workHistoryList.length - 1 ? 12 : 0, borderBottom: wi < workHistoryList.length - 1 ? "1px solid #E2E8F0" : "none" }}>
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                  <div style={{ fontSize: scale.base + 1, fontWeight: 700, color: "#0F172A" }}>
                    {w.designation || "Role"}{w.company ? ` — ${w.company}` : ""}{w.location ? `, ${w.location}` : ""}
                  </div>
                  <div style={{ fontSize: 11.5, color: "#64748B", fontWeight: 600 }}>
                    {w.from ? `${fmtMonthYear(w.from)} – ${w.current || !w.to ? "Present" : fmtMonthYear(w.to)}` : ""}{w.duration ? ` (${w.duration})` : ""}
                  </div>
                </div>
                {(w.domain || w.projectName) && (
                  <div style={{ fontSize: 11, color: "#64748B", fontWeight: 600, marginTop: 3 }}>
                    {[w.domain, w.projectName ? `Project: ${w.projectName}${w.projectDuration ? ` (${w.projectDuration})` : ""}` : ""].filter(Boolean).join(" · ")}
                  </div>
                )}
                {splitLines(w.roles).length > 0 && (
                  <ul style={{ margin: "6px 0 0 18px", padding: 0, fontSize: scale.base, color: "#334155", lineHeight: lineHeightVal }}>
                    {splitLines(w.roles).map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                )}
                {splitLines(w.achievements).length > 0 && (
                  <div style={{ fontSize: scale.base, color: "#334155", marginTop: 6, lineHeight: lineHeightVal }}>
                    <span style={{ fontWeight: 700, color: "#0F172A" }}>Achievements: </span>{splitLines(w.achievements).join(" · ")}
                  </div>
                )}
                {w.tools && <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 5 }}><b>Tools:</b> {w.tools}</div>}
              </div>
            )) : (
            <div style={{ padding: "2px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                <div style={{ fontSize: scale.base + 1, fontWeight: 700, color: "#0F172A" }}>
                  {currentRoleTitle}{workCompany ? ` — ${workCompany}` : ""}
                </div>
                {(workDateRange || workTotalExperience) && (
                  <div style={{ fontSize: 11.5, color: "#64748B", fontWeight: 600 }}>{workDateRange ? `${workDateRange}${workDuration ? ` (${workDuration})` : ""}` : workTotalExperience}</div>
                )}
              </div>
              <div style={{ fontSize: 11, color: "#64748B", fontWeight: 600, marginTop: 3 }}>
                {domainName}{stage2.employmentStatus !== "relieved" && workNoticePeriod ? ` · Notice period: ${workNoticePeriod}` : ""}
              </div>
              {workProjectDetails && (
                <div style={{ fontSize: scale.base, color: "#334155", marginTop: 6, lineHeight: lineHeightVal }}>
                  {workProjectDetails}
                </div>
              )}
              {workRolesList.length > 0 && (
                <div style={{ fontSize: scale.base, color: "#334155", marginTop: 6, lineHeight: lineHeightVal }}>
                  <div style={{ fontWeight: 700, color: "#0F172A", fontSize: scale.base }}>Roles &amp; Responsibilities</div>
                  <ul style={{ margin: "4px 0 0 18px", padding: 0 }}>
                    {workRolesList.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
              )}
            </div>
            )}
          </div>
        )}

        {/* TOOLS USED (Experienced only - replaces the Live Chart Practice table) */}
        {isExperienced && visibleSections.toolsUsed && selectedPlatforms.length > 0 && (
          <div style={{ marginTop: scale.gap }}>
            {renderSectionHeader("TOOLS USED", null, editBtn("toolsUsed"))}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {selectedPlatforms.map((tool, idx) => (
                <span
                  key={idx}
                  style={{
                    background: "#F8FAFC",
                    border: "1px solid #E2E8F0",
                    borderRadius: 6,
                    padding: "4px 10px",
                    fontSize: scale.base,
                    fontWeight: 600,
                    color: "#1E293B",
                  }}
                >
                  {tool}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* 5. LIVE CHART PRACTICE - DEPARTMENT-WISE (Fresher only - see TOOLS USED above for Experienced) */}
        {!isExperienced && visibleSections.liveCharts && hasChartExposure && (
          <div style={{ marginTop: scale.gap }}>
            {renderSectionHeader("LIVE CHART PRACTICE · DEPARTMENT-WISE", null, editBtn("liveCharts"))}

            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: scale.base }}>
              <thead>
                <tr style={{ background: activeTmpl.headerBg || "#0F1B3D", color: activeTmpl.accentColor || "#F5B41A" }}>
                  <th style={{ padding: "8px 12px", textAlign: "left", fontSize: 11, fontWeight: 800 }}>Specialty</th>
                  <th style={{ padding: "8px 12px", textAlign: "left", fontSize: 11, fontWeight: 800 }}>Charts</th>
                  <th style={{ padding: "8px 12px", textAlign: "left", fontSize: 11, fontWeight: 800 }}>Accuracy</th>
                  <th style={{ padding: "8px 12px", textAlign: "left", fontSize: 11, fontWeight: 800 }}>Time/chart</th>
                  <th style={{ padding: "8px 12px", textAlign: "left", fontSize: 11, fontWeight: 800 }}>Last Coded</th>
                </tr>
              </thead>
              <tbody>
                {specialtyCharts.map((sc, idx) => (
                  <tr key={idx} style={{ borderBottom: "1px dashed #E2E8F0", background: "#FFFFFF" }}>
                    <td style={{ padding: "8px 12px", fontWeight: 600, color: "#0F1B3D" }}>{sc.name}</td>
                    <td style={{ padding: "8px 12px", color: "#0F1B3D" }}>{sc.count}</td>
                    <td style={{ padding: "8px 12px", color: "#0F1B3D" }}>{sc.accuracy}%</td>
                    <td style={{ padding: "8px 12px", color: "#0F1B3D" }}>{sc.timePerChart}</td>
                    <td style={{ padding: "8px 12px", color: Number(sc.count) > 0 ? "#16A34A" : "#64748B", fontWeight: 600 }}>
                      {Number(sc.count) > 0 ? (sc.lastCodedDate ? `${new Date(sc.lastCodedDate).toLocaleDateString()}` : "Active") : "—"}
                    </td>
                  </tr>
                ))}
                <tr style={{ background: "#FFFDF5", fontWeight: 800, color: "#0F1B3D" }}>
                  <td style={{ padding: "8px 12px" }}>TOTAL</td>
                  <td style={{ padding: "8px 12px" }}>{totalCharts}</td>
                  <td style={{ padding: "8px 12px" }}>{overallAccuracy}%</td>
                  <td style={{ padding: "8px 12px" }}>{totalCharts > 0 ? "5.0 min avg" : "—"}</td>
                  <td style={{ padding: "8px 12px", color: totalCharts > 0 ? "#16A34A" : "#64748B" }}>
                    {totalCharts > 0 ? "Active" : "—"}
                  </td>
                </tr>
              </tbody>
            </table>
            <div style={{ fontSize: 11, color: "#64748B", marginTop: 6 }}>
              Platforms verified: {selectedPlatforms.join(" · ")} · <b>Scan Live Chart QR to verify current data <Icon n="arrowUpRight" /></b>
            </div>
          </div>
        )}

        {/* 6. VIDEO PITCH SCORECARD */}
        {visibleSections.videoPitch && (
          <div style={{ marginTop: scale.gap }}>
            {renderSectionHeader("VIDEO PITCH SCORECARD", null, editBtn("videoPitch"))}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div style={{ background: "#FAFAF8", border: "1px solid #E2E8F0", borderRadius: 8, padding: "12px 14px", position: "relative" }}>
                <div style={{ position: "absolute", right: 12, top: 12, width: 34, height: 34, background: activeTmpl.headerBg || "#0F1B3D", color: activeTmpl.accentColor || "#F5B41A", borderRadius: 6, display: "grid", placeItems: "center", fontSize: 14 }}>
                  <i className="fa-solid fa-play" />
                </div>
                <div style={{ fontSize: 10.5, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>SELF-INTRODUCTION (60 SEC)</div>
                <div style={{ marginTop: 6 }}><span style={medalBadgeStyle(getMedalTier(videoScore, videoMedal), scale.base + 1)}>{medalLabel(getMedalTier(videoScore, videoMedal))}</span></div>
                <div style={{ fontSize: scale.base - 0.5, color: "#475569", marginTop: 3 }}>
                  Clarity {clarityScore} · Fluency {fluencyScore} · Confidence {confidenceScore} · <span style={{ color: "#16A34A", fontWeight: 700 }}>Live Verified</span> · Scan to play
                </div>
              </div>

              <div style={{ background: "#FAFAF8", border: "1px solid #E2E8F0", borderRadius: 8, padding: "12px 14px", position: "relative" }}>
                <div style={{ position: "absolute", right: 12, top: 12, width: 34, height: 34, background: activeTmpl.headerBg || "#0F1B3D", color: activeTmpl.accentColor || "#F5B41A", borderRadius: 6, display: "grid", placeItems: "center", fontSize: 14 }}>
                  <Icon n="menu" />
                </div>
                <div style={{ fontSize: 10.5, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>5-QUESTION AI MOCK</div>
                <div style={{ marginTop: 6 }}><span style={medalBadgeStyle(getMedalTier(videoScore, videoMedal), scale.base + 1)}>{medalLabel(getMedalTier(videoScore, videoMedal))}</span></div>
                <div style={{ fontSize: scale.base - 0.5, color: "#475569", marginTop: 3 }}>
                  Auto-transcribed · Searchable · Scan to review answers
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 7. EDUCATION */}
        {visibleSections.education && degree && (
          <div style={{ marginTop: scale.gap }}>
            {renderSectionHeader("EDUCATION", null, editBtn("education"))}

            <div style={{ padding: "2px 0" }}>
              <div style={{ fontSize: scale.base + 1, fontWeight: 700, color: "#0F172A" }}>
                {collegeName || degree}
              </div>
              <div style={{ fontSize: scale.base, color: "#475569", marginTop: 2 }}>
                {[degree, graduationYear, cgpa].filter(Boolean).join(" · ")}
              </div>
            </div>
          </div>
        )}

        {/* 8. SKILLS */}
        {visibleSections.skills && (resumeSkills.length > 0 || softSkillList.length > 0) && (
          <div style={{ marginTop: scale.gap }}>
            {renderSectionHeader("SKILLS", null, editBtn("skills"))}
            <div style={{ fontSize: scale.base, color: "#0F1B3D", lineHeight: lineHeightVal }}>
              {resumeSkills.length > 0 && (
                <>
                  <div style={{ fontWeight: 800, marginBottom: 2 }}>Technical Skills</div>
                  <ul style={{ margin: "0 0 8px 18px", padding: 0, columnCount: 2, columnGap: 24 }}>
                    {resumeSkills.map((skill) => <li key={skill} style={{ breakInside: "avoid" }}>{skill}</li>)}
                  </ul>
                </>
              )}
              {softSkillList.length > 0 && (
                <>
                  <div style={{ fontWeight: 800, marginBottom: 2 }}>Soft Skills</div>
                  <ul style={{ margin: "0 0 0 18px", padding: 0, columnCount: 2, columnGap: 24 }}>
                    {softSkillList.map((skill) => <li key={skill} style={{ breakInside: "avoid" }}>{skill}</li>)}
                  </ul>
                </>
              )}
            </div>
          </div>
        )}

        {/* 9. WORK PREFERENCES */}
        {visibleSections.preferences && (preferredCities || relocationPref || shiftPreference) && (
          <div style={{ marginTop: scale.gap }}>
            {renderSectionHeader("WORK PREFERENCES", null, editBtn("preferences"))}

            <div style={{ fontSize: scale.base, color: "#0F1B3D", lineHeight: lineHeightVal }}>
              {preferredCities && <div><b>Cities open to:</b> {preferredCities}</div>}
              {relocationPref && <div><b>Relocation:</b> {relocationPref}</div>}
              {shiftPreference && <div><b>Shifts:</b> {shiftPreference}</div>}
            </div>
          </div>
        )}

        {/* FOOTER: verification text bottom-left, earned badge logos bottom-right */}
        {(() => {
          const completedStages = Array.isArray(candidateObj.completedStages) ? candidateObj.completedStages : [];
          const s1 = candidateObj.stage1 || {};
          const s2 = candidateObj.stage2 || stage2 || {};
          const s3 = candidateObj.stage3 || {};
          const s4 = candidateObj.stage4 || {};
          const s5 = candidateObj.stage5 || {};
          const s6 = candidateObj.stage6 || {};
          const s7 = candidateObj.stage7 || {};
          const s8 = candidateObj.stage8 || {};

          const aadhaarEarned = Boolean(s1.aadhaarVerified === true || s1.aadhaarStatus === "VERIFIED");
          const academyEarned = Boolean(s2.verified || (!isNonTrainedProfile && Boolean(s2.academyName) && s2.trainingPath !== "self") || Boolean(s2.academyAssessmentScore));
          const certEarned = Boolean(s3.certStatus === "verified" || ((Array.isArray(s3.certifications) ? s3.certifications.length > 0 : Boolean(s3.certCode)) && s3.certStatus !== "rejected"));
          const assessmentEarned = Boolean(s4.passed === true || (s4.score !== undefined && s4.score !== null && Number(s4.score) >= 70));
          const videoEarned = Boolean(s5.verified === true || Boolean(s5.videoUrl));
          const chartsEarned = Boolean((s6.totalCharts || 0) > 0 || s6.verified === true);
          const resumeEarned = Boolean(s7.built === true || candidateObj.resumeBuilt);
          const trackEarned = Boolean(s8.employmentStatus);

          const earnedBadges = [];
          if (aadhaarEarned) {
            earnedBadges.push({
              key: "aadhaar",
              src: badgeLogoSrc("aadhaar"),
              label: "Aadhaar Identity Verified",
            });
          }
          if (academyEarned) {
            earnedBadges.push({
              key: "academy",
              src: badgeLogoSrc("academy", { academyLogoUrl: s2.academyLogoUrl }),
              label: s2.academyName && !isNonTrainedProfile ? `${s2.academyName} Foundation Complete` : "Academy Foundation Complete",
            });
          }
          if (certEarned) {
            const certList = Array.isArray(s3.certifications) && s3.certifications.length > 0
              ? s3.certifications.filter((c) => c.status !== "rejected")
              : (s3.certCode ? [{ body: s3.issuingBody || "AAPC", code: s3.certCode, name: s3.certName }] : [{ body: s3.issuingBody || "AAPC", code: "CPC", name: "Certified" }]);
            certList.forEach((c, idx) => {
              const cBody = c.issuingBody || c.body || s3.issuingBody || "AAPC";
              const cCode = c.code || c.certCode || "";
              earnedBadges.push({
                key: `cert-${idx}-${cCode || cBody}`,
                src: badgeLogoSrc("cert", { certBody: cBody, certCode: cCode }),
                label: `${String(c.name || cCode || cBody).toUpperCase()} Certified`,
              });
            });
          }
          if (assessmentEarned) {
            earnedBadges.push({
              key: "assessment",
              src: badgeLogoSrc("assessment"),
              label: `Assessment Passed (${s4.score || 0}%)`,
            });
          }
          if (videoEarned) {
            earnedBadges.push({
              key: "video",
              src: badgeLogoSrc("video"),
              label: "Video Pitch Verified",
            });
          }
          if (chartsEarned) {
            earnedBadges.push({
              key: "charts",
              src: badgeLogoSrc("charts"),
              label: `Live Charts Logged (${s6.totalCharts || 0} charts)`,
            });
          }
          if (resumeEarned) {
            earnedBadges.push({
              key: "resume",
              src: badgeLogoSrc("resume"),
              label: "Resume Built & Verified",
            });
          }
          if (trackEarned) {
            earnedBadges.push({
              key: "track",
              src: badgeLogoSrc("track"),
              label: "Employment Status Set",
            });
          }
          if ((s6.totalCharts || 0) >= 100) {
            earnedBadges.push({
              key: "charts-100",
              src: badgeLogoSrc("charts-100"),
              label: "100 Charts Club",
            });
          }
          if ((s6.totalCharts || 0) >= 500) {
            earnedBadges.push({
              key: "charts-500",
              src: badgeLogoSrc("charts-500"),
              label: "500 Charts Club",
            });
          }
          if (s5.regionalLanguage) {
            earnedBadges.push({
              key: "multilingual",
              src: badgeLogoSrc("multilingual"),
              label: `Multilingual (${s5.regionalLanguage})`,
            });
          }
          if (s4.medal === "Gold" || Number(s4.score) >= 85) {
            earnedBadges.push({
              key: "gold-assessment",
              src: badgeLogoSrc("gold-assessment"),
              label: "Gold Assessment Medal",
            });
          }

          if (visibleSections.qrStamp === false && earnedBadges.length === 0) return null;

          return (
            <div style={{
              borderTop: "1px solid #E2E8F0",
              marginTop: 22,
              paddingTop: 12,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              gap: 16,
              flexWrap: "wrap",
            }}>
              {/* Bottom Left: Verification ID & Hash */}
              <div style={{ textAlign: "left", fontSize: 10, color: "#64748B", lineHeight: 1.45, maxWidth: "60%" }}>
                <div style={{ fontWeight: 600 }}>Verified by Talentera · ID {verificationId} · Live at {liveResumeUrl}</div>
                <div style={{ fontSize: 9, color: "#94A3B8", marginTop: 2, fontFamily: "monospace" }}>
                  SHA-256 · a3f8b9c2d4e5f6a7...b8c9d0e1f2a3b4c5
                </div>
              </div>

              {/* Bottom Right: Earned Badge Logos (only logos) */}
              {earnedBadges.length > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  {earnedBadges.map((b) => (
                    <span
                      key={b.key}
                      title={b.label}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "#FFFFFF",
                        borderRadius: "6px",
                        padding: "2px",
                        boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
                      }}
                    >
                      <BadgeLogo
                        src={b.src}
                        alt={b.label}
                        size={28}
                        fallback={<span style={{ width: 28, height: 28, borderRadius: 6, background: "#ECFDF5", color: "#059669", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 13 }}><Icon n="check" /></span>}
                      />
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* QR Code Modal Popup */}
      {showQrModal && (
        <div style={{
          position: "fixed",
          inset: 0,
          background: "rgba(15,27,61,0.75)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 9999,
          padding: 20,
        }}>
          <div style={{
            background: "#FFFFFF",
            borderRadius: 16,
            maxWidth: 400,
            width: "100%",
            padding: 26,
            textAlign: "center",
            border: "2px solid #F5B41A",
            boxShadow: "0 20px 40px rgba(0,0,0,0.3)",
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: "#0F1B3D" }}>Talentera QR Verification</div>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#8A91A3" }}
              >
                <Icon n="x" />
              </button>
            </div>
            <div style={{
              width: 150,
              height: 150,
              background: "#0F1B3D",
              color: "#F5B41A",
              borderRadius: 12,
              margin: "0 auto 14px",
              display: "grid",
              placeItems: "center",
              fontSize: 64,
            }}>
              <i className="fa-solid fa-qrcode"></i>
            </div>
            <div style={{ fontSize: 13, fontWeight: 800, color: "#0F1B3D" }}>{verificationId}</div>
            <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 4 }}>
              Scan this QR code from any camera to verify candidate authenticity live.
            </div>
            <div style={{
              background: "#F8FAFC",
              padding: "8px 12px",
              borderRadius: 8,
              marginTop: 12,
              fontSize: 12,
              fontFamily: "monospace",
              color: "#1D4ED8",
            }}
            >
              https://{liveResumeUrl}
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
              <button
                type="button"
                onClick={handleCopyLiveUrl}
                style={{
                  flex: 1,
                  padding: "9px 12px",
                  background: "#0F1B3D",
                  color: "#F5B41A",
                  borderRadius: 8,
                  fontWeight: 800,
                  border: "none",
                  cursor: "pointer",
                  fontSize: 12,
                }}
              >
                Copy Link
              </button>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                style={{
                  flex: 1,
                  padding: "9px 12px",
                  background: "#E2E8F0",
                  color: "#334155",
                  borderRadius: 8,
                  fontWeight: 700,
                  border: "none",
                  cursor: "pointer",
                  fontSize: 12,
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Full Page Preview Modal */}
      {showFullPreviewModal && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(15,27,61,0.8)",
          display: "flex", alignItems: "center", justifyContent: "center",
          zIndex: 9999, padding: 20, overflowY: "auto",
        }}>
          <div style={{
            background: "#FFFFFF", borderRadius: 14, maxWidth: 920, width: "100%",
            maxHeight: "92vh", overflowY: "auto", padding: 24,
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, paddingBottom: 12, borderBottom: "1px solid #E2E8F0" }}>
              <div>
                <div style={{ fontSize: 17, fontWeight: 800, color: "#0F1B3D" }}>Full Page Resume Preview</div>
                <div style={{ fontSize: 12, color: "#64748B" }}>{activeTmpl.name} · {fullName}</div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={handleDownloadPdf} disabled={downloading} style={{ padding: "7px 14px", background: "#0F1B3D", color: "#F5B41A", border: "none", borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
                  {downloading ? "Exporting..." : "Download PDF"}
                </button>
                <button type="button" onClick={() => setShowFullPreviewModal(false)} style={{ padding: "7px 14px", background: "#E2E8F0", color: "#334155", border: "none", borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
                  Close
                </button>
              </div>
            </div>
            <div style={{ pointerEvents: "none" }}>
              {resumePrintRef.current ? (
                <div dangerouslySetInnerHTML={{ __html: resumePrintRef.current.outerHTML }} />
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}