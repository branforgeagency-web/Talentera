import StaffChapterEvents from "../components/staff/StaffChapterEvents.jsx";
import CollegeKycPanel from "../components/staff/CollegeKycPanel.jsx";
import CompanyProfileFiller from "../components/staff/CompanyProfileFiller.jsx";
import QuickOnboardCompanyModal from "../components/staff/QuickOnboardCompanyModal.jsx";
import MappingEnginePanel from "../components/staff/MappingEnginePanel.jsx";
import DailyUpdatesPanel from "../components/staff/DailyUpdatesPanel.jsx";
import React, { useState, useEffect, useRef } from "react";
import CandidateProfileEditor from "../components/staff/CandidateProfileEditor.jsx";
import StaffEnquiries from "../components/StaffEnquiries.jsx";
import { useNavigate } from "react-router-dom";
import { safeJson } from "../utils/safeJson.js";
import { CERT_ID_PATTERNS, CERT_LIBRARY } from "../data/certLibrary.js";
import "../styles/staffHub.css";

import CandidateResumeSection from "../components/CandidateResumeSection.jsx";
import { normalizeAddresses } from "../components/company/AddressListField.jsx";
import SvgIcon from "../components/Icon.jsx";
function isPdfUrl(url = "", fileName = "") {
  const lowerUrl = String(url || "").toLowerCase();
  const lowerName = String(fileName || "").toLowerCase();
  return lowerUrl.includes(".pdf") || lowerName.includes(".pdf");
}

function toStr(val, fallback = "") {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  if (typeof val === "object") {
    if (val.name && typeof val.name === "string") return val.name;
    if (val.email && typeof val.email === "string") return val.email;
    if (val.label && typeof val.label === "string") return val.label;
    if (val.title && typeof val.title === "string") return val.title;
    try {
      return JSON.stringify(val);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function getAssetUrl(url) {
  if (!url) return "#";
  if (url.startsWith("http") || url.startsWith("blob:") || url.startsWith("data:")) return url;
  const base = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/api\/?$/, "");
  return `${base}${url.startsWith("/") ? url : "/" + url}`;
}

// Feather-style icon paths, ported verbatim from the Talentera design mockup's
// staff-dashboard ("Employee Dashboard" / Talent Track) screen.
const ICON_PATHS = {
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  shieldCheck: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>',
  award: '<circle cx="12" cy="8" r="6"/><path d="m9 14-1 8 4-3 4 3-1-8"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  alertTriangle: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  chartBar: '<line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/>',
  graduation: '<path d="m22 10-10-5L2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="8" y1="22" x2="16" y2="22"/>',
  video: '<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  checklist: '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="22" y1="11" x2="22" y2="5"/><polyline points="16 8 22 5 22 11"/>',
  buildingGrid: '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/>',
  settingsGear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
  trendingUp: '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
  logOut: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  kebab: '<circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/>',
  palette: '<circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
  columns: '<path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7m0-18H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7m0-18v18"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  externalLink: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
};

function Icon({ name, size = 18, sw = 2, style, className }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ display: "inline-block", verticalAlign: "middle", flexShrink: 0, ...style }}
      dangerouslySetInnerHTML={{ __html: ICON_PATHS[name] || "" }}
    />
  );
}

// Department directory shown behind the sidebar's "6 Departments" nav
// items. Only icon/title/description/isMine live here - those are just
// evergreen text describing what each team does, not data. Every number,
// team roster, and action used to be hardcoded here too (fake headcounts,
// fake staff names, a "Message Team" button with no messaging backend) -
// those are now computed live from real dashData in getDeptLiveData()
// below, or dropped entirely where no real backend data exists at all
// (there is no staff-directory or matching-engine-metrics API yet).
const DEPARTMENTS = {
  dept_candidate_acquisition: {
    icon: <i className="fa-solid fa-users" />, title: "Candidate Acquisition", isMine: true,
    description: "Sources candidates from partner academies, colleges, walk-ins, and referrals, then onboards their profiles into the verification pipeline.",
  },
  dept_company_relations: {
    icon: <i className="fa-solid fa-building" />, title: "Company Relations",
    description: "Owns hiring-company relationships: onboarding new employers, KYC follow-up, and matching verified candidates to open roles.",
  },
  dept_mapping_engine: {
    icon: <i className="fa-solid fa-arrows-rotate" />, title: "Mapping Engine",
    description: "Maintains the matching logic that pairs verified candidates with company job requisitions by specialty, certification, location, and score.",
  },
  dept_assessment_video: {
    icon: <i className="fa-solid fa-video" />, title: "Assessment + Video",
    description: "Reviews text assessments and video introductions flagged by the AI grading pipeline, and maintains the interview question bank.",
  },
  dept_crm_data: {
    icon: <i className="fa-solid fa-chart-line" />, title: "CRM + Data",
    description: "Keeps candidate and company records clean, monitors pipeline data quality, and builds the operational reports leadership reviews weekly.",
  },
  dept_success_revenue: {
    icon: <i className="fa-solid fa-sack-dollar" />, title: "Success + Revenue",
    description: "Tracks candidates who complete verification and are placed, and the platform's overall placement rate.",
  },
};

// Real, per-department numbers computed from the same dashData every other
// tab already uses - no invented headcounts, match rates, or revenue
// figures. Returns null stats/hero for a department with no real backing
// data at all (there's no matching-engine metrics or revenue/commission
// tracking anywhere in the app yet), so the page can show an honest empty
// state instead of a fabricated number.
function getDeptLiveData(deptId, dashData) {
  const stats = dashData?.stats || {};
  const reports = dashData?.reportsData || {};
  switch (deptId) {
    case "dept_candidate_acquisition":
      return {
        hero: { label: "Awaiting Review", value: stats.pendingVerifications ?? 0, unit: "profiles" },
        tiles: [
          { label: "Pending Verifications", value: stats.pendingVerifications ?? 0, icon: "userPlus", cls: "tt-kpi-1" },
          { label: "Active Candidates", value: stats.activeCandidates ?? 0, icon: "clock", cls: "tt-kpi-2" },
          { label: "Placed This Month", value: stats.placedThisMonth ?? 0, icon: "award", cls: "tt-kpi-3" },
        ],
        actions: [],
      };
    case "dept_company_relations":
      return {
        hero: { label: "Active Companies", value: reports.totalCompanies ?? 0, unit: "on platform" },
        tiles: [
          { label: "Total Companies", value: reports.totalCompanies ?? 0, icon: "buildingGrid", cls: "tt-kpi-1" },
          { label: "Verified (Gold KYC)", value: stats.verifiedCompanies ?? 0, icon: "shieldCheck", cls: "tt-kpi-2" },
          { label: "Pending KYC", value: stats.pendingCompanyKycs ?? 0, icon: "clock", cls: "tt-kpi-3" },
        ],
        actions: [
          { title: "Company KYC Queue", desc: "Browse companies and their KYC status.", icon: "buildingGrid", cls: "sf-a2", modalNav: "kyc" },
        ],
      };
    case "dept_mapping_engine":
      return { hero: null, tiles: [], actions: [] };
    case "dept_crm_data":
      return {
        hero: { label: "Total Records", value: (reports.totalCandidates ?? 0) + (reports.totalCompanies ?? 0), unit: "candidates + companies" },
        tiles: [
          { label: "Total Candidates", value: reports.totalCandidates ?? 0, icon: "database", cls: "tt-kpi-1" },
          { label: "Total Companies", value: reports.totalCompanies ?? 0, icon: "buildingGrid", cls: "tt-kpi-2" },
          { label: "Verified Candidates", value: reports.verifiedCandidates ?? 0, icon: "shieldCheck", cls: "tt-kpi-3" },
        ],
        actions: [
          { title: "Reports & Metrics", desc: "Open the operations analytics dashboard.", icon: "chartBar", cls: "sf-a2", modalNav: "reports" },
        ],
      };
    case "dept_success_revenue":
      return {
        hero: { label: "Placed This Month", value: stats.placedThisMonth ?? 0, unit: "candidates" },
        tiles: [
          { label: "Placed This Month", value: stats.placedThisMonth ?? 0, icon: "award", cls: "tt-kpi-1" },
          { label: "Total Verified & Placed", value: reports.verifiedCandidates ?? 0, icon: "trendingUp", cls: "tt-kpi-2" },
          { label: "Placement Rate", value: reports.placementRate ?? "0%", icon: "shieldCheck", cls: "tt-kpi-3" },
        ],
        actions: [],
      };
    default:
      return { hero: null, tiles: [], actions: [] };
  }
}

// Light themes only - bright content area so all data stays easy to read.
const STAFF_THEMES = [
  { id: "coral", name: "Sunset Coral Ops", color: "#FFF7F4", accent: "#EA580C", desc: "Warm terracotta coral & slate" },
  { id: "ivory", name: "Ivory & Gold", color: "#FFFDF8", accent: "#B7791F", desc: "Warm ivory, gold accents" },
  { id: "sky", name: "Sky Light", color: "#EEF6FD", accent: "#0284C7", desc: "Fresh, airy blue" },
  { id: "mint", name: "Mint Fresh", color: "#ECF8F2", accent: "#059669", desc: "Calm, clean green" },
  { id: "blush", name: "Blush Rose", color: "#FDF1F3", accent: "#BE185D", desc: "Soft rose and white" },
  { id: "nordic", name: "Nordic Crisp Light", color: "#FFFFFF", accent: "#0284C7", desc: "Porcelain minimalist slate" },
  { id: "navy", name: "Executive Navy & Gold", color: "#0A1F3D", accent: "#FAB12F", desc: "Light content, navy sidebar" },
];
const LIGHT_SIDEBAR_THEMES = ["coral", "ivory", "sky", "mint", "blush", "nordic"];

// --- CREDENTIAL VERIFICATION PANEL (3-SIGNAL AUDIT) ---
function CertAuditVerificationPanel({
  selectedCert,
  processingId,
  startLiveVerify,
  handleAuditCertification,
  getAssetUrl,
}) {
  const [registryChecked, setRegistryChecked] = useState(false);
  const [docChecked, setDocChecked] = useState(false);
  const [auditNotes, setAuditNotes] = useState("");

  // Reset local checks whenever active cert switches
  useEffect(() => {
    setRegistryChecked(Boolean(selectedCert?.liveVerificationEvidenceUrl));
    setDocChecked(false);
    setAuditNotes("");
  }, [selectedCert?.id, selectedCert?.liveVerificationEvidenceUrl]);

  // Determine official registry link & ID pattern
  const rawBody = String(selectedCert?.issuingBody || "aapc").toLowerCase().trim();
  const bodyKey = rawBody.includes("ahima")
    ? "ahima"
    : rawBody.includes("himaa")
    ? "himaa"
    : rawBody.includes("specialty") || rawBody.includes("bmsc") || rawBody.includes("amba") || rawBody.includes("pmi")
    ? "specialty"
    : "aapc";

  const patternMeta = CERT_ID_PATTERNS[bodyKey] || CERT_ID_PATTERNS.aapc;
  const officialMeta = CERT_LIBRARY[bodyKey] || CERT_LIBRARY.aapc;
  const rawMemberId = String(selectedCert?.memberId || "").trim();

  const idFormatValid = patternMeta?.regex ? patternMeta.regex.test(rawMemberId) : Boolean(rawMemberId);
  const hasLiveCapture = Boolean(selectedCert?.liveVerificationEvidenceUrl);

  const isVerified = selectedCert?.certStatus === "verified";
  const isRejected = selectedCert?.certStatus === "rejected";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* SECTION 1: UPLOADED DOCUMENT PROOF */}
      <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 14, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <h4 style={{ fontSize: 14, fontWeight: 800, color: "#0F172A", margin: 0 }}>
            <><i className="fa-solid fa-folder" style={{ marginRight: 8 }}></i> 1. Uploaded Certificate Document</>
          </h4>
          <span style={{ fontSize: 11, fontWeight: 700, color: "#64748B" }}>
            Candidate Evidence
          </span>
        </div>
        <div style={{ fontSize: 12.5, color: "#64748B", marginBottom: 14 }}>
          Document File: <strong style={{ color: "#0F172A" }}>{toStr(selectedCert.docName, "Certificate proof file")}</strong>
        </div>
        {selectedCert.docUrl ? (
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <a
              href={getAssetUrl(selectedCert.docUrl)}
              target="_blank"
              rel="noreferrer"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                background: "#9333EA",
                color: "#FFFFFF",
                padding: "10px 18px",
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 700,
                textDecoration: "none",
                boxShadow: "0 2px 8px rgba(147,51,234,0.2)",
              }}
            >
              <><i className="fa-solid fa-file-pdf" style={{ marginRight: 8 }}></i> View / Download Certificate PDF</>
            </a>
            <span style={{ fontSize: 12, color: "#475569" }}>
              (Confirm name, body seal, credential code, and member ID match)
            </span>
          </div>
        ) : (
          <div style={{ padding: "10px 14px", borderRadius: 8, background: "#FEF2F2", border: "1px solid #FEE2E2", color: "#DC2626", fontSize: 12.5, fontWeight: 600 }}>
            <><i className="fa-solid fa-triangle-exclamation" style={{ marginRight: 8, color: "#F59E0B" }}></i> No certificate document file attached to this claim.</>
          </div>
        )}
      </div>

      {/* SECTION 2: OFFICIAL REGISTRY LOOKUP & LIVE SESSION */}
      <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 14, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <h4 style={{ fontSize: 14, fontWeight: 800, color: "#0F172A", margin: 0 }}>
            <><i className="fa-solid fa-globe" style={{ marginRight: 8 }}></i> 2. Issuing Body Official Registry Lookup</>
          </h4>
          {officialMeta?.verifyUrl && (
            <a
              href={officialMeta.verifyUrl}
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: 12, fontWeight: 700, color: "#2563EB", textDecoration: "none" }}
            >
              Direct Link ↗
            </a>
          )}
        </div>
        <p style={{ fontSize: 12.5, color: "#64748B", margin: "0 0 14px 0", lineHeight: 1.5 }}>
          AAPC and AHIMA prohibit unattended bot scraping (via reCAPTCHA). The verified protocol is to check the official registry directly. Use our live remote browser session or open the registry URL to verify candidate records.
        </p>

        {selectedCert.liveVerificationEvidenceUrl && (
          <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 14, marginBottom: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#047857", textTransform: "uppercase", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
              <span><i className="fa-solid fa-check" style={{ color: "#10B981", marginRight: 5 }}></i> Evidence captured</span>
              {selectedCert.liveVerificationCapturedAt && `(${new Date(selectedCert.liveVerificationCapturedAt).toLocaleString()})`}
              {selectedCert.liveVerificationCapturedBy && `by ${selectedCert.liveVerificationCapturedBy}`}
            </div>
            <a
              href={getAssetUrl(selectedCert.liveVerificationEvidenceUrl)}
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: 12.5, fontWeight: 700, color: "#2563EB", display: "inline-block" }}
            >
              <><i className="fa-solid fa-image" style={{ marginRight: 6 }}></i> View captured registry screenshot ↗</>
            </a>
            {selectedCert.liveVerificationText && (
              <details style={{ marginTop: 8 }}>
                <summary style={{ fontSize: 12, color: "#64748B", cursor: "pointer", fontWeight: 600 }}>
                  Show captured registry page text
                </summary>
                <pre style={{ whiteSpace: "pre-wrap", fontSize: 11, color: "#334155", marginTop: 6, maxHeight: 160, overflowY: "auto", background: "#FFFFFF", padding: 10, borderRadius: 6, border: "1px solid #E2E8F0" }}>
                  {selectedCert.liveVerificationText}
                </pre>
              </details>
            )}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => startLiveVerify(selectedCert)}
            style={{
              background: "#0F172A",
              color: "#FFFFFF",
              border: "none",
              padding: "10px 18px",
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 700,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <><i className="fa-solid fa-video" style={{ marginRight: 6 }}></i> Start Live Remote Verification</>
          </button>
          {officialMeta?.verifyUrl && (
            <a
              href={officialMeta.verifyUrl}
              target="_blank"
              rel="noreferrer"
              style={{
                background: "#F1F5F9",
                color: "#1E293B",
                border: "1px solid #CBD5E1",
                padding: "9px 16px",
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 700,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <><i className="fa-solid fa-arrow-up-right-from-square" style={{ marginRight: 6 }}></i> Open {officialMeta.name} Portal in New Tab ↗</>
            </a>
          )}
        </div>
      </div>

      {/* SECTION 3: 3-SIGNAL VERIFICATION CHECKLIST */}
      <div style={{ background: "#FAF5FF", border: "1.5px solid #D8B4FE", borderRadius: 14, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h4 style={{ fontSize: 14, fontWeight: 800, color: "#581C87", margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <span><i className="fa-solid fa-circle-check" style={{ color: "#10B981", marginRight: 6 }}></i></span> Verification Quality Checklist
          </h4>
          <span style={{ fontSize: 10.5, fontWeight: 800, textTransform: "uppercase", background: "#E9D5FF", color: "#6B21A8", padding: "3px 10px", borderRadius: 999 }}>
            Anti-Fraud Protocol
          </span>
        </div>
        <p style={{ fontSize: 12, color: "#6B21A8", margin: "0 0 16px 0", lineHeight: 1.4 }}>
          Medical-coding credentials must be audited against official issuing authorities before confirming on candidate profile.
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {/* Check 1: Member ID Pattern Validation */}
          <div style={{ display: "flex", alignItems: "flex-start", gap: 10, background: "#FFFFFF", padding: "10px 14px", borderRadius: 10, border: idFormatValid ? "1px solid #BBF7D0" : "1px solid #FED7AA" }}>
            <div style={{ width: 22, height: 22, borderRadius: "50%", background: idFormatValid ? "#DCFCE7" : "#FFEDD5", color: idFormatValid ? "#15803D" : "#C2410C", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 12, flexShrink: 0, marginTop: 1 }}>
              {idFormatValid ? <i className="fa-solid fa-check" /> : <i className="fa-solid fa-exclamation" />}
            </div>
            <div style={{ flex: 1, fontSize: 12.5 }}>
              <div style={{ fontWeight: 700, color: "#0F172A" }}>
                1. Member / Credential ID Format Check (Automated)
              </div>
              <div style={{ color: "#64748B", marginTop: 2, fontSize: 11.5 }}>
                {idFormatValid ? (
                  <span style={{ color: "#15803D", fontWeight: 600 }}>
                    <><i className="fa-solid fa-check" style={{ color: "#10B981", marginRight: 5 }}></i> ID &quot;{rawMemberId || "N/A"}&quot; matches {patternMeta?.description || "expected format"} for {officialMeta?.name || "body"}.</>
                  </span>
                ) : (
                  <span style={{ color: "#C2410C", fontWeight: 600 }}>
                    <><i className="fa-solid fa-triangle-exclamation" style={{ color: "#F59E0B", marginRight: 5 }}></i> ID &quot;{rawMemberId}&quot; does not conform to expected {patternMeta?.description} for {officialMeta?.name}.</>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Check 2: Official Registry Confirmation */}
          <label style={{ display: "flex", alignItems: "flex-start", gap: 10, background: "#FFFFFF", padding: "10px 14px", borderRadius: 10, border: registryChecked ? "1px solid #BBF7D0" : "1px solid #E2E8F0", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={registryChecked}
              onChange={(e) => setRegistryChecked(e.target.checked)}
              style={{ marginTop: 3, width: 16, height: 16, accentColor: "#9333EA", cursor: "pointer" }}
            />
            <div style={{ flex: 1, fontSize: 12.5 }}>
              <div style={{ fontWeight: 700, color: "#0F172A" }}>
                2. Official Registry Verified
              </div>
              <div style={{ color: "#64748B", marginTop: 2, fontSize: 11.5 }}>
                {hasLiveCapture ? <><i className="fa-solid fa-check" style={{ color: "#10B981", marginRight: 5 }}></i> Evidence captured via Live Remote Browser Session.</> : `Audited on official ${officialMeta?.name || "body"} registry (status active, credential valid for candidate name).`}
              </div>
            </div>
          </label>

          {/* Check 3: Document Review */}
          <label style={{ display: "flex", alignItems: "flex-start", gap: 10, background: "#FFFFFF", padding: "10px 14px", borderRadius: 10, border: docChecked ? "1px solid #BBF7D0" : "1px solid #E2E8F0", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={docChecked}
              onChange={(e) => setDocChecked(e.target.checked)}
              style={{ marginTop: 3, width: 16, height: 16, accentColor: "#9333EA", cursor: "pointer" }}
            />
            <div style={{ flex: 1, fontSize: 12.5 }}>
              <div style={{ fontWeight: 700, color: "#0F172A" }}>
                3. Certificate Document Authentic & Consistent
              </div>
              <div style={{ color: "#64748B", marginTop: 2, fontSize: 11.5 }}>
                Certificate PDF shows genuine seals, matches candidate identity, and aligns with registry record.
              </div>
            </div>
          </label>
        </div>

        {/* Auditor Notes Input */}
        <div style={{ marginTop: 14 }}>
          <label style={{ display: "block", fontSize: 11.5, fontWeight: 700, color: "#581C87", marginBottom: 4 }}>
            Auditor Internal Notes (Optional — saved to audit trail):
          </label>
          <input
            type="text"
            placeholder="e.g., Verified on AAPC registry: Active CPC through Dec 2026"
            value={auditNotes}
            onChange={(e) => setAuditNotes(e.target.value)}
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "8px 12px",
              borderRadius: 8,
              border: "1px solid #D8B4FE",
              fontSize: 12.5,
              background: "#FFFFFF",
              color: "#0F172A",
              outline: "none",
            }}
          />
        </div>
      </div>

      {/* SECTION 4: AUDIT DECISION ACTIONS */}
      <div style={{ display: "flex", gap: 12, borderTop: "1px solid #F1F5F9", paddingTop: 16, alignItems: "center", flexWrap: "wrap" }}>
        <button
          type="button"
          disabled={processingId === selectedCert.id}
          onClick={() => handleAuditCertification(selectedCert.id, "verify", "", auditNotes)}
          style={{
            background: "#10B981",
            color: "#FFFFFF",
            border: "none",
            padding: "12px 24px",
            borderRadius: 10,
            fontWeight: 800,
            fontSize: 14,
            cursor: processingId === selectedCert.id ? "not-allowed" : "pointer",
            boxShadow: "0 4px 12px rgba(16,185,129,0.3)",
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            opacity: processingId === selectedCert.id ? 0.7 : 1,
          }}
        >
          {processingId === selectedCert.id ? "Processing…" : <><i className="fa-solid fa-check" style={{ marginRight: 6 }}></i> Approve & Verify Certification</>}
        </button>

        <button
          type="button"
          disabled={processingId === selectedCert.id}
          onClick={() => {
            const defaultReason = !idFormatValid
              ? `Member ID format does not match ${officialMeta?.name || "issuing body"} records. Please re-check and upload an authentic certificate.`
              : "Certificate could not be verified on the official registry. Please upload official certificate copy.";
            const reason = prompt("Enter rejection reason for candidate:", defaultReason);
            if (reason) handleAuditCertification(selectedCert.id, "reject", reason, auditNotes);
          }}
          style={{
            background: "#EF4444",
            color: "#FFFFFF",
            border: "none",
            padding: "12px 24px",
            borderRadius: 10,
            fontWeight: 800,
            fontSize: 14,
            cursor: processingId === selectedCert.id ? "not-allowed" : "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            opacity: processingId === selectedCert.id ? 0.7 : 1,
          }}
        >
          <><i className="fa-solid fa-xmark" style={{ marginRight: 6 }}></i> Reject Certification Claim</>
        </button>

        {isVerified && (
          <span style={{ fontSize: 12, fontWeight: 700, color: "#15803D" }}>
            <><i className="fa-solid fa-check" style={{ color: "#10B981", marginRight: 6 }}></i> Currently marked verified in database</>
          </span>
        )}
        {isRejected && (
          <span style={{ fontSize: 12, fontWeight: 700, color: "#B91C1C" }}>
            <><i className="fa-solid fa-xmark" style={{ color: "#EF4444", marginRight: 6 }}></i> Currently rejected in database</>
          </span>
        )}
      </div>
    </div>
  );
}

export default function StaffHub() {
  const navigate = useNavigate();
  const [activeNav, setActiveNav] = useState("overview"); 
  const [dashData, setDashData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState(null);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [previewVideo, setPreviewVideo] = useState(null);

  // --- MULTI-THEME STATE ---
  const [staffTheme, setStaffTheme] = useState(() => {
    try {
      const saved = localStorage.getItem("talentera_staff_theme");
      // Dark themes were removed - anyone who had one saved lands on the light default.
      return STAFF_THEMES.some((t) => t.id === saved) ? saved : "coral";
    } catch {
      return "coral";
    }
  });
  const [themeDropdownOpen, setThemeDropdownOpen] = useState(false);
  const themeRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (themeRef.current && !themeRef.current.contains(e.target)) {
        setThemeDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const changeStaffTheme = (themeId) => {
    setStaffTheme(themeId);
    try {
      localStorage.setItem("talentera_staff_theme", themeId);
    } catch {}
    setThemeDropdownOpen(false);
  };

  // --- CANDIDATE ACQUISITION ENHANCEMENTS ---
  const [candidateView, setCandidateView] = useState("table"); // "table" | "pipeline" | "grid"
  const [candidateQuickFilter, setCandidateQuickFilter] = useState("all");

  // --- COMPANY RELATIONS ENHANCEMENTS ---
  const [companyView, setCompanyView] = useState("table"); // "table" | "pipeline" | "grid"
  const [companyQuickFilter, setCompanyQuickFilter] = useState("all");
  const [showQuickOnboardModal, setShowQuickOnboardModal] = useState(false);
  const [fillCompanyId, setFillCompanyId] = useState("");

  // --- CLIPBOARD & CSV EXPORT HELPERS ---
  const copyToClipboard = (text, label) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    showToast(`Copied ${label || text} to clipboard!`);
  };

  const exportCandidatesCSV = (list) => {
    if (!list || list.length === 0) {
      showToast("No candidates to export.");
      return;
    }
    const headers = ["Name", "Email", "Mobile", "City", "Role", "Academy", "Aadhaar Verified", "Stage Progress", "MCQ Score", "Verified Status", "Jobs Applied", "Hired"];
    const rows = list.map((c) => [
      `"${(c.fullName || "").replace(/"/g, '""')}"`,
      `"${(c.email || "").replace(/"/g, '""')}"`,
      `"${c.mobile || ""}"`,
      `"${(c.city || "").replace(/"/g, '""')}"`,
      `"${(c.currentRole || "").replace(/"/g, '""')}"`,
      `"${(c.stage2?.academyName || "").replace(/"/g, '""')}"`,
      c.aadhaarVerified || c.stage1?.aadhaarVerified ? "Yes" : "No",
      `${(c.displayStages || c.completedStages || []).length}/8 (${c.stageProgressPct || 0}%)`,
      c.stage4?.score || c.stage4?.foundationScore || "N/A",
      c.isVerified ? "Verified (Gold)" : "Pending",
      c.applicationsCount || c.applicationMetrics?.total || 0,
      c.applicationMetrics?.hired || 0,
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `talentera_candidates_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("Candidate roster exported successfully!");
  };

  const exportCompaniesCSV = (list) => {
    if (!list || list.length === 0) {
      showToast("No companies to export.");
      return;
    }
    const headers = ["Company Name", "Legal Name", "Email", "POC Name", "POC Mobile", "GSTIN", "PAN", "Plan", "KYC Status", "Jobs Count", "Applicants Count"];
    const rows = list.map((c) => [
      `"${(c.companyName || "").replace(/"/g, '""')}"`,
      `"${(c.legalName || "").replace(/"/g, '""')}"`,
      `"${(c.email || "").replace(/"/g, '""')}"`,
      `"${(c.contactName || c.stage1b?.pocname || "").replace(/"/g, '""')}"`,
      `"${c.mobile || c.stage1b?.pocmobile || ""}"`,
      `"${c.stage1a?.gstin || ""}"`,
      `"${c.stage1a?.pan || ""}"`,
      `"${c.plan || "Free"}"`,
      `"${c.kycStatus || "pending"}"`,
      c.jobsCount || 0,
      c.applicationsCount || 0,
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `talentera_companies_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("Company directory exported successfully!");
  };

  const [selectedKycId, setSelectedKycId] = useState(null);
  const [kycQueueType, setKycQueueType] = useState("company"); // "company" | "academy" | "college" - which KYC queue the KYC Verification tab shows
  const [selectedCertId, setSelectedCertId] = useState(null);
  const [selectedJobId, setSelectedJobId] = useState(null);

  const [auditModal, setAuditModal] = useState(null);
  const [certAuditModal, setCertAuditModal] = useState(null);
  const [liveVerifyModal, setLiveVerifyModal] = useState(null);
  const [jobAuditModal, setJobAuditModal] = useState(null);
  const [staffNotifications, setStaffNotifications] = useState([]);
  const [staffUnreadCount, setStaffUnreadCount] = useState(0);
  const [showStaffNotif, setShowStaffNotif] = useState(false);

  const [activityEntries, setActivityEntries] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityLoaded, setActivityLoaded] = useState(false);
  const [activityPage, setActivityPage] = useState(1);
  const [activityTotalPages, setActivityTotalPages] = useState(1);

  const [interviewQuestions, setInterviewQuestions] = useState([]);
  const [questionsLoading, setQuestionsLoading] = useState(true);
  const [questionSearch, setQuestionSearch] = useState("");
  const [questionModeFilter, setQuestionModeFilter] = useState("all");
  const [questionStatusFilter, setQuestionStatusFilter] = useState("all");
  const [questionModalOpen, setQuestionModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [questionForm, setQuestionForm] = useState({
    domain: "Medical Coding",
    text: "",
    correctAnswer: "",
    mode: "both",
    order: 0,
    active: true,
  });
  const [questionSubmitting, setQuestionSubmitting] = useState(false);
  const [questionError, setQuestionError] = useState("");
  const [questionDeleteConfirmId, setQuestionDeleteConfirmId] = useState(null);

  // Stage 4 Proctored Assessment MCQ Bank State
  const [questionBankTab, setQuestionBankTab] = useState("stage4"); // "stage4" (Assessment MCQs) or "stage5" (Interview)
  const [assessmentDomain, setAssessmentDomain] = useState("Medical Coding");
  const [assessmentQuestions, setAssessmentQuestions] = useState([]);
  const [assessmentLoading, setAssessmentLoading] = useState(false);
  const [assessmentModalOpen, setAssessmentModalOpen] = useState(false);
  const [editingAssessmentQ, setEditingAssessmentQ] = useState(null);
  const [assessmentForm, setAssessmentForm] = useState({
    domain: "Medical Coding",
    sectionKey: "anatomy",
    sectionName: "Anatomy & Physiology",
    sectionIcon: "fa-bullseye",
    sectionSub: "",
    sectionOrder: 1,
    topic: "",
    question: "",
    options: ["", "", "", ""],
    correct: 0,
    explanation: "",
    order: 1,
    active: true,
  });
  const [assessmentSubmitting, setAssessmentSubmitting] = useState(false);
  const [assessmentError, setAssessmentError] = useState("");
  const [assessmentDeleteConfirmId, setAssessmentDeleteConfirmId] = useState(null);
  const [interviewDomainFilter, setInterviewDomainFilter] = useState("all");

  // --- EMPLOYEE DASHBOARD INTERACTIVE STATE (CANDIDATE & COMPANY THEME UNIFIED) ---
  // These start empty rather than seeded with fictional names/academies -
  // partnerBucket is synced from the real dashData.incomingBucket below;
  // todayTasksList has no backend at all yet (see the "My Tasks" tab's own
  // "not yet synced to a shared backend" note), so it should read as a
  // genuinely empty to-do list rather than someone else's fake schedule.
  const [partnerBucket, setPartnerBucket] = useState([]);

  const [todayTasksList, setTodayTasksList] = useState([]);

  const [recentUploadsList, setRecentUploadsList] = useState([]);

  const [activeModal, setActiveModal] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [toastMsg, setToastMsg] = useState("");
  const [modalForm, setModalForm] = useState({ name: "", email: "", aadhaar: "", phone: "", role: "", company: "", notes: "" });
  const [modalSaving, setModalSaving] = useState(false);
  const [modalError, setModalError] = useState("");
  const [pushingIds, setPushingIds] = useState([]);
  const [notifDept, setNotifDept] = useState("all");

  // --- MASTER DIRECTORIES STATE (ALL DATA: CANDIDATES, COMPANIES, ACADEMIES) ---
  const [candidatesList, setCandidatesList] = useState([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [candidateSearch, setCandidateSearch] = useState("");
  const [candidateStatusFilter, setCandidateStatusFilter] = useState("all");
  const [candidateCertFilter, setCandidateCertFilter] = useState("all");
  const [candidateContactSearch, setCandidateContactSearch] = useState("");
  const [candidateDomainFilter, setCandidateDomainFilter] = useState("all");
  const [candidateExpFilter, setCandidateExpFilter] = useState("all");
  const [candidateReadinessFilter, setCandidateReadinessFilter] = useState("all");
  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const [candidateModalTab, setCandidateModalTab] = useState("identity");
  const candidateTabsRef = useRef(null);

  const scrollCandidateTabs = (direction) => {
    if (candidateTabsRef.current) {
      candidateTabsRef.current.scrollBy({
        left: direction === "left" ? -280 : 280,
        behavior: "smooth",
      });
    }
  };

  const [companiesList, setCompaniesList] = useState([]);
  const [companiesLoading, setCompaniesLoading] = useState(false);
  const [companySearch, setCompanySearch] = useState("");
  const [companyKycFilter, setCompanyKycFilter] = useState("all");
  const [companyPlanFilter, setCompanyPlanFilter] = useState("all");
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [companyModalTab, setCompanyModalTab] = useState("legal");
  const [assigningPlan, setAssigningPlan] = useState("");
  const [applicantSearch, setApplicantSearch] = useState("");
  const [applicantStatusFilter, setApplicantStatusFilter] = useState("all");
  const [applicantJobFilter, setApplicantJobFilter] = useState("all");

  const [academiesList, setAcademiesList] = useState([]);
  const [academiesLoading, setAcademiesLoading] = useState(false);
  const [academySearch, setAcademySearch] = useState("");
  const [collegesList, setCollegesList] = useState([]);
  const [collegesLoading, setCollegesLoading] = useState(false);
  const [collegeSearch, setCollegeSearch] = useState("");
  const [collegeStatusFilter, setCollegeStatusFilter] = useState("ALL");
  const [selectedAcademy, setSelectedAcademy] = useState(null);
  const [academyModalTab, setAcademyModalTab] = useState("profile");
  const [academyAuditNotes, setAcademyAuditNotes] = useState("");
  const [academyRejectionReason, setAcademyRejectionReason] = useState("");
  const [academyTierSelect, setAcademyTierSelect] = useState("Verified Partner");

  // CRM + Data Department state
  const [crmSearch, setCrmSearch] = useState("");
  const [crmActionFilter, setCrmActionFilter] = useState("all");

  // Success + Revenue Department state
  const [revTab, setRevTab] = useState("placed"); // "placed" | "subscriptions"
  const [placedSearch, setPlacedSearch] = useState("");
  const [placedStatusFilter, setPlacedStatusFilter] = useState("all");
  const [revPlanFilter, setRevPlanFilter] = useState("all");
  const [revCompanySearch, setRevCompanySearch] = useState("");

  // Employee Directory & Account Creation states
  const [employeesList, setEmployeesList] = useState([]);
  const [employeesLoading, setEmployeesLoading] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [employeeStatusFilter, setEmployeeStatusFilter] = useState("all");
  const [employeeStats, setEmployeeStats] = useState({ total: 0, active: 0, inactive: 0 });
  const [createEmployeeForm, setCreateEmployeeForm] = useState({
    name: "",
    username: "",
    email: "",
    password: "",
    role: "Senior Operations Auditor",
    badge: "Gold Certified Lead",
  });
  const [createEmployeeSubmitting, setCreateEmployeeSubmitting] = useState(false);
  const [createEmployeeError, setCreateEmployeeError] = useState("");
  const [showEmployeePassword, setShowEmployeePassword] = useState(false);
  const [resetPasswordEmployee, setResetPasswordEmployee] = useState(null);
  const [newPasswordForReset, setNewPasswordForReset] = useState("");
  const [resetPasswordSubmitting, setResetPasswordSubmitting] = useState(false);
  const [resetPasswordError, setResetPasswordError] = useState("");

  // --- COMPANY PASSWORD RESET STATE ---
  const [resetPasswordCompany, setResetPasswordCompany] = useState(null);
  const [newCompanyPasswordForReset, setNewCompanyPasswordForReset] = useState("");
  const [showCompanyPassword, setShowCompanyPassword] = useState(false);
  const [resetCompanyPasswordSubmitting, setResetCompanyPasswordSubmitting] = useState(false);
  const [resetCompanyPasswordError, setResetCompanyPasswordError] = useState("");

  // --- CANDIDATE PASSWORD RESET STATE ---
  const [resetPasswordCandidate, setResetPasswordCandidate] = useState(null);
  const [newCandidatePasswordForReset, setNewCandidatePasswordForReset] = useState("");
  const [showCandidatePassword, setShowCandidatePassword] = useState(false);
  const [resetCandidatePasswordSubmitting, setResetCandidatePasswordSubmitting] = useState(false);
  const [resetCandidatePasswordError, setResetCandidatePasswordError] = useState("");

  // --- ACADEMY PASSWORD RESET STATE ---
  const [resetPasswordAcademy, setResetPasswordAcademy] = useState(null);
  const [newAcademyPasswordForReset, setNewAcademyPasswordForReset] = useState("");
  const [showAcademyPassword, setShowAcademyPassword] = useState(false);
  const [resetAcademyPasswordSubmitting, setResetAcademyPasswordSubmitting] = useState(false);
  const [resetAcademyPasswordError, setResetAcademyPasswordError] = useState("");

  // --- ASSESSMENT RETAKES STATE ---
  const [enquiryCounts, setEnquiryCounts] = useState({ open: 0, replied: 0, closed: 0, total: 0 });
  const [retakeRequestsList, setRetakeRequestsList] = useState([]);
  const [retakeRequestsLoading, setRetakeRequestsLoading] = useState(false);
  const [retakeStatusFilter, setRetakeStatusFilter] = useState("ALL");
  const [retakeSearch, setRetakeSearch] = useState("");
  const [retakeCounts, setRetakeCounts] = useState({ pending: 0, approved: 0, rejected: 0, total: 0 });
  const [selectedRetakeModal, setSelectedRetakeModal] = useState(null);
  const [retakeReviewNotes, setRetakeReviewNotes] = useState("");
  const [retakeActionSubmitting, setRetakeActionSubmitting] = useState(false);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 3200);
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setActiveModal("search");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const getAuthHeader = () => {
    const token = localStorage.getItem("talentera_staff_token");
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchRetakeRequests = async (status = "ALL") => {
    setRetakeRequestsLoading(true);
    try {
      const url = status && status !== "ALL" ? `/api/staff/retake-requests?status=${status}` : "/api/staff/retake-requests";
      const res = await fetch(url, { headers: { ...getAuthHeader() } });
      if (res.ok) {
        const data = await safeJson(res);
        setRetakeRequestsList(data.requests || []);
        if (data.counts) {
          setRetakeCounts(data.counts);
        }
      }
    } catch (err) {
      console.error("Error fetching retake requests:", err);
    } finally {
      setRetakeRequestsLoading(false);
    }
  };

  const handleApproveRetake = async (requestId, notes) => {
    setRetakeActionSubmitting(true);
    try {
      const res = await fetch(`/api/staff/retake-requests/${requestId}/approve`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ notes }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        showToast(data.message || "Failed to approve retake request");
      } else {
        showToast("Retake approved! Notification email sent to candidate.");
        setSelectedRetakeModal(null);
        setRetakeReviewNotes("");
        fetchRetakeRequests(retakeStatusFilter);
      }
    } catch (err) {
      console.error(err);
      showToast("An error occurred while approving the request");
    } finally {
      setRetakeActionSubmitting(false);
    }
  };

  const handleRejectRetake = async (requestId, notes) => {
    setRetakeActionSubmitting(true);
    try {
      const res = await fetch(`/api/staff/retake-requests/${requestId}/reject`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ notes }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        showToast(data.message || "Failed to reject retake request");
      } else {
        showToast("Retake request rejected. Candidate notified.");
        setSelectedRetakeModal(null);
        setRetakeReviewNotes("");
        fetchRetakeRequests(retakeStatusFilter);
      }
    } catch (err) {
      console.error(err);
      showToast("An error occurred while rejecting the request");
    } finally {
      setRetakeActionSubmitting(false);
    }
  };

  useEffect(() => {
    // Load only what the initial Overview screen and sidebar badges need immediately.
    // Heavy directories (candidates, companies, academies, colleges, employees, interview bank, audit log)
    // load on demand when their tab is opened (via the activeNav effect below).
    fetchDashboard();
    fetchStaffNotifications();
    fetchRetakeRequests();
    fetch("/api/staff/enquiries", { headers: { ...getAuthHeader() } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && d.counts) setEnquiryCounts(d.counts); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (activeNav === "activity" && !activityLoaded) {
      fetchActivityLog(1);
    }
    if (activeNav === "retakes") {
      fetchRetakeRequests(retakeStatusFilter);
    }
    if (activeNav === "questions" && !interviewQuestions.length) {
      fetchInterviewQuestions();
    }
    if (activeNav === "dept_crm_data") {
      if (!activityLoaded) fetchActivityLog(1);
      if (!candidatesList.length) fetchCandidates(candidateSearch, candidateStatusFilter);
      if (!companiesList.length) fetchCompanies(companySearch, companyKycFilter);
    }
    if (activeNav === "dept_success_revenue") {
      if (!candidatesList.length) fetchCandidates(candidateSearch, candidateStatusFilter);
      if (!companiesList.length) fetchCompanies(companySearch, companyKycFilter);
    }
    if (activeNav === "candidates" || activeNav === "dept_candidate_acquisition") {
      if (!candidatesList.length) fetchCandidates(candidateSearch, candidateStatusFilter);
    }
    if (activeNav === "companies" || activeNav === "dept_company_relations") {
      if (!companiesList.length) fetchCompanies(companySearch, companyKycFilter);
    }
    if (activeNav === "academies" && !academiesList.length) {
      fetchAcademies(academySearch);
    }
    if (activeNav === "colleges" && !collegesList.length) {
      fetchColleges(collegeSearch, collegeStatusFilter);
    }
    if (activeNav === "kyc") {
      if (!collegesList.length) fetchColleges();
      if (!academiesList.length) fetchAcademies();
    }
    if (activeNav === "employees" && !employeesList.length) {
      fetchEmployees(employeeSearch, employeeStatusFilter);
    }
  }, [activeNav]);

  // Keep the candidate stage progress in step with the Candidate Dashboard: refresh quietly every minute while a
  // candidate page is open and the tab is visible, and again when the staff member comes back to the tab.
  useEffect(() => {
    const onCandidatePage = activeNav === "candidates" || activeNav === "dept_candidate_acquisition" || activeNav === "dept_crm_data";
    if (!onCandidatePage) return undefined;
    const refresh = () => { if (document.visibilityState === "visible") fetchCandidates(candidateSearch, candidateStatusFilter, true); };
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [activeNav, candidateSearch, candidateStatusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchDashboard = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/staff/dashboard", { headers: { ...getAuthHeader() } });
      if (res.status === 401) {
        navigate("/staff/login");
        return;
      }
      const data = await safeJson(res);
      setDashData(data);
      const incoming = Array.isArray(data?.incomingBucket) ? data.incomingBucket : [];
      setPartnerBucket(incoming.slice(0, 5));
      const candidateRows = incoming.map((c) => ({
        id: c.id,
        kind: "candidate",
        avatar: c.avatar || "CD",
        name: c.name || "Candidate",
        timeAgo: c.time || "Recently",
        createdAt: c.createdAt || null,
        source: c.academy || "Unspecified",
        specialty: c.specialty || "—",
        stage: c.stage || "PROFILE PENDING",
        stageColor: c.stageColor || "#475569",
        stageBg: c.stageBg || "#F1F5F9",
        pushed: !!c.pushed,
        verified: !!c.isVerifiedFinal,
      }));
      const leadRows = (Array.isArray(data?.recentLeads) ? data.recentLeads : []).map((l) => ({
        id: "lead_" + l.id,
        kind: "lead",
        avatar: l.avatar || "L",
        name: l.name,
        timeAgo: l.time || "Recently",
        createdAt: l.createdAt || null,
        source: l.academy || "Direct lead",
        specialty: "—",
        stage: "LEAD · NOT REGISTERED",
        stageColor: "#0369A1",
        stageBg: "#E0F2FE",
        pushed: false,
        verified: false,
      }));
      setRecentUploadsList(
        [...candidateRows, ...leadRows].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      );
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchStaffNotifications = async () => {
    try {
      const res = await fetch("/api/staff/notifications", { headers: { ...getAuthHeader() } });
      if (res.ok) {
        const data = await safeJson(res);
        setStaffNotifications(data.notifications || []);
        setStaffUnreadCount(data.unreadCount || 0);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const markStaffNotifRead = async () => {
    try {
      // NOTE: the backend route is /mark-read, not /read — fixed a mismatch here
      // that was silently 404ing on every call.
      await fetch("/api/staff/notifications/mark-read", { method: "POST", headers: { ...getAuthHeader() } });
      setStaffUnreadCount(0);
      setStaffNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (err) {
      console.error(err);
    }
  };

  const fetchActivityLog = async (page) => {
    setActivityLoading(true);
    try {
      const res = await fetch(`/api/staff/audit-log?page=${page}&limit=25`, { headers: { ...getAuthHeader() } });
      if (res.status === 401) {
        navigate("/staff/login");
        return;
      }
      const data = await safeJson(res);
      setActivityEntries(data.entries || []);
      setActivityPage(data.page || 1);
      setActivityTotalPages(data.totalPages || 1);
      setActivityLoaded(true);
    } catch (err) {
      console.error(err);
    } finally {
      setActivityLoading(false);
    }
  };

  const fetchAssessmentQuestions = async (domain = assessmentDomain) => {
    setAssessmentLoading(true);
    try {
      let url = "/api/staff/assessment-questions";
      if (domain && domain !== "all") {
        url += `?domain=${encodeURIComponent(domain)}`;
      }
      const res = await fetch(url, { headers: { ...getAuthHeader() } });
      if (res.status === 401) {
        navigate("/staff/login");
        return;
      }
      const data = await safeJson(res);
      setAssessmentQuestions(data.questions || []);
    } catch (err) {
      console.error("fetchAssessmentQuestions error:", err);
    } finally {
      setAssessmentLoading(false);
    }
  };

  const handleResetAssessmentDefaults = async () => {
    if (!window.confirm(`Reset Stage 4 assessment questions for "${assessmentDomain}" to standard curriculum defaults? Any custom changes for this domain will be restored.`)) {
      return;
    }
    setAssessmentLoading(true);
    try {
      const res = await fetch("/api/staff/assessment-questions/reset-defaults", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ domain: assessmentDomain }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.message || "Failed to reset questions.");
      showToast(data.message || "Standard domain questions reset successfully!");
      fetchAssessmentQuestions(assessmentDomain);
    } catch (err) {
      showToast("Error resetting: " + err.message);
    } finally {
      setAssessmentLoading(false);
    }
  };

  const handleOpenAddAssessmentQ = () => {
    setEditingAssessmentQ(null);
    setAssessmentForm({
      domain: assessmentDomain,
      sectionKey: "custom_section",
      sectionName: "General Knowledge",
      sectionIcon: "fa-bullseye",
      sectionSub: "",
      sectionOrder: 1,
      topic: "",
      question: "",
      options: ["", "", "", ""],
      correct: 0,
      explanation: "",
      order: assessmentQuestions.length + 1,
      active: true,
    });
    setAssessmentError("");
    setAssessmentModalOpen(true);
  };

  const handleOpenEditAssessmentQ = (q) => {
    setEditingAssessmentQ(q);
    const opts = Array.isArray(q.options) && q.options.length >= 2 ? [...q.options] : ["", "", "", ""];
    while (opts.length < 4) opts.push("");
    setAssessmentForm({
      domain: q.domain || assessmentDomain,
      sectionKey: q.sectionKey || "custom_section",
      sectionName: q.sectionName || "Section",
      sectionIcon: q.sectionIcon || "fa-bullseye",
      sectionSub: q.sectionSub || "",
      sectionOrder: q.sectionOrder || 1,
      topic: q.topic || "",
      question: q.question || "",
      options: opts,
      correct: typeof q.correct === "number" ? q.correct : 0,
      explanation: q.explanation || "",
      order: q.order ?? 1,
      active: q.active !== false,
    });
    setAssessmentError("");
    setAssessmentModalOpen(true);
  };

  const handleSaveAssessmentQ = async (e) => {
    if (e) e.preventDefault();
    if (!assessmentForm.question.trim()) {
      setAssessmentError("Question text is required.");
      return;
    }
    const cleanOptions = assessmentForm.options.map((o) => String(o).trim()).filter(Boolean);
    if (cleanOptions.length < 2) {
      setAssessmentError("At least 2 non-empty options are required.");
      return;
    }
    setAssessmentSubmitting(true);
    setAssessmentError("");

    try {
      const isEdit = Boolean(editingAssessmentQ && (editingAssessmentQ._id || editingAssessmentQ.id));
      const qId = editingAssessmentQ?._id || editingAssessmentQ?.id;
      const url = isEdit ? `/api/staff/assessment-questions/${qId}` : "/api/staff/assessment-questions";
      const method = isEdit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeader(),
        },
        body: JSON.stringify({
          domain: assessmentForm.domain,
          sectionKey: assessmentForm.sectionKey.trim(),
          sectionName: assessmentForm.sectionName.trim(),
          sectionIcon: assessmentForm.sectionIcon || "fa-bullseye",
          sectionSub: assessmentForm.sectionSub.trim(),
          sectionOrder: Number(assessmentForm.sectionOrder) || 1,
          topic: assessmentForm.topic.trim(),
          question: assessmentForm.question.trim(),
          options: cleanOptions,
          correct: Math.min(cleanOptions.length - 1, Math.max(0, Number(assessmentForm.correct) || 0)),
          explanation: assessmentForm.explanation.trim(),
          order: Number(assessmentForm.order) || 1,
          active: Boolean(assessmentForm.active),
        }),
      });

      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.message || "Failed to save assessment question.");

      showToast(isEdit ? "Assessment question updated successfully!" : "New Stage 4 MCQ added to bank!");
      setAssessmentModalOpen(false);
      fetchAssessmentQuestions(assessmentDomain);
    } catch (err) {
      setAssessmentError(err.message || "An error occurred while saving.");
    } finally {
      setAssessmentSubmitting(false);
    }
  };

  const handleToggleAssessmentQActive = async (q) => {
    const qId = q._id || q.id;
    try {
      const res = await fetch(`/api/staff/assessment-questions/${qId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ active: !q.active }),
      });
      if (!res.ok) throw new Error("Failed to toggle status.");
      showToast(`Question status updated to ${!q.active ? "Active" : "Inactive"}.`);
      setAssessmentQuestions((prev) =>
        prev.map((item) => ((item._id || item.id) === qId ? { ...item, active: !item.active } : item))
      );
    } catch (err) {
      showToast("Error updating status: " + err.message);
    }
  };

  const handleDeleteAssessmentQ = async (qId) => {
    try {
      const res = await fetch(`/api/staff/assessment-questions/${qId}`, {
        method: "DELETE",
        headers: { ...getAuthHeader() },
      });
      if (!res.ok) throw new Error("Failed to delete MCQ.");
      showToast("Question removed from bank.");
      setAssessmentDeleteConfirmId(null);
      setAssessmentQuestions((prev) => prev.filter((item) => (item._id || item.id) !== qId));
    } catch (err) {
      showToast("Error deleting question: " + err.message);
    }
  };

  const fetchInterviewQuestions = async () => {
    setQuestionsLoading(true);
    try {
      const res = await fetch("/api/staff/interview-questions", { headers: { ...getAuthHeader() } });
      if (res.status === 401) {
        navigate("/staff/login");
        return;
      }
      const data = await safeJson(res);
      setInterviewQuestions(data.questions || []);
    } catch (err) {
      console.error(err);
    } finally {
      setQuestionsLoading(false);
    }
  };

  const handleOpenAddQuestion = () => {
    setEditingQuestion(null);
    setQuestionForm({
      domain: interviewDomainFilter !== "all" ? interviewDomainFilter : "Medical Coding",
      text: "",
      correctAnswer: "",
      mode: "both",
      order: interviewQuestions.length + 1,
      active: true,
    });
    setQuestionError("");
    setQuestionModalOpen(true);
  };

  const handleOpenEditQuestion = (q) => {
    setEditingQuestion(q);
    setQuestionForm({
      domain: q.domain || "Medical Coding",
      text: q.text || "",
      correctAnswer: q.correctAnswer || "",
      mode: q.mode || "both",
      order: q.order ?? 0,
      active: q.active !== false,
    });
    setQuestionError("");
    setQuestionModalOpen(true);
  };

  const handleSaveQuestion = async (e) => {
    if (e) e.preventDefault();
    if (!questionForm.text.trim()) {
      setQuestionError("Question text is required.");
      return;
    }
    if (!questionForm.correctAnswer.trim()) {
      setQuestionError("Expected model answer is required so the AI can evaluate responses.");
      return;
    }
    setQuestionSubmitting(true);
    setQuestionError("");

    try {
      const isEdit = Boolean(editingQuestion && (editingQuestion._id || editingQuestion.id));
      const qId = editingQuestion?._id || editingQuestion?.id;
      const url = isEdit ? `/api/staff/interview-questions/${qId}` : "/api/staff/interview-questions";
      const method = isEdit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeader(),
        },
        body: JSON.stringify({
          domain: questionForm.domain || "Medical Coding",
          text: questionForm.text.trim(),
          correctAnswer: questionForm.correctAnswer.trim(),
          mode: questionForm.mode,
          order: Number(questionForm.order) || 0,
          active: Boolean(questionForm.active),
        }),
      });

      const data = await safeJson(res);
      if (!res.ok) {
        throw new Error(data.message || "Failed to save interview question.");
      }

      showToast(isEdit ? "Interview question updated successfully!" : "New interview question added to bank!");
      setQuestionModalOpen(false);
      fetchInterviewQuestions();
    } catch (err) {
      setQuestionError(err.message || "An unexpected error occurred.");
    } finally {
      setQuestionSubmitting(false);
    }
  };

  const handleToggleQuestionActive = async (q) => {
    const qId = q._id || q.id;
    try {
      const res = await fetch(`/api/staff/interview-questions/${qId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeader(),
        },
        body: JSON.stringify({ active: !q.active }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.message || "Failed to toggle question status.");
      }
      showToast(`Question status updated to ${!q.active ? "Active" : "Inactive"}.`);
      setInterviewQuestions((prev) =>
        prev.map((item) => ((item._id || item.id) === qId ? { ...item, active: !item.active } : item))
      );
    } catch (err) {
      showToast("Error updating question status: " + err.message);
    }
  };

  const handleDeleteQuestion = async (qId) => {
    try {
      const res = await fetch(`/api/staff/interview-questions/${qId}`, {
        method: "DELETE",
        headers: { ...getAuthHeader() },
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        setQuestionDeleteConfirmId(null);
        throw new Error(errBody.message || "Failed to delete interview question.");
      }
      showToast("Interview question removed from bank.");
      setQuestionDeleteConfirmId(null);
      setInterviewQuestions((prev) => prev.filter((item) => (item._id || item.id) !== qId));
    } catch (err) {
      showToast("Error deleting question: " + err.message);
    }
  };

  const fetchCandidates = async (search = "", status = "", silent = false) => {
    if (!silent) setCandidatesLoading(true);
    try {
      let url = "/api/staff/candidates?limit=500";
      if (search) url += `&search=${encodeURIComponent(search)}`;
      if (status && status !== "all") url += `&status=${encodeURIComponent(status)}`;
      const res = await fetch(url, { headers: { ...getAuthHeader() } });
      if (res.status === 401) {
        navigate("/staff/login");
        return;
      }
      const data = await safeJson(res);
      setCandidatesList(data.candidates || []);
    } catch (err) {
      console.error(err);
    } finally {
      if (!silent) setCandidatesLoading(false);
    }
  };

  const fetchCompanies = async (search = "", kyc = "") => {
    setCompaniesLoading(true);
    try {
      let url = "/api/staff/companies?limit=500";
      if (search) url += `&search=${encodeURIComponent(search)}`;
      if (kyc && kyc !== "all") url += `&kycStatus=${encodeURIComponent(kyc)}`;
      const res = await fetch(url, { headers: { ...getAuthHeader() } });
      if (res.status === 401) {
        navigate("/staff/login");
        return;
      }
      const data = await safeJson(res);
      setCompaniesList(data.companies || []);
    } catch (err) {
      console.error(err);
    } finally {
      setCompaniesLoading(false);
    }
  };

  const fetchAcademies = async (search = "") => {
    setAcademiesLoading(true);
    try {
      let url = "/api/staff/academies?limit=500";
      if (search) url += `&search=${encodeURIComponent(search)}`;
      const res = await fetch(url, { headers: { ...getAuthHeader() } });
      if (res.status === 401) {
        navigate("/staff/login");
        return;
      }
      const data = await safeJson(res);
      setAcademiesList(data.academies || []);
    } catch (err) {
      console.error(err);
    } finally {
      setAcademiesLoading(false);
    }
  };

  const fetchColleges = async (search = "", status = "ALL") => {
    setCollegesLoading(true);
    try {
      const params = new URLSearchParams();
      if (search && search.trim()) params.append("search", search.trim());
      if (status && status !== "ALL") params.append("status", status);
      const qs = params.toString();
      const res = await fetch(`/api/staff/colleges${qs ? `?${qs}` : ""}`, { headers: { ...getAuthHeader() } });
      if (res.status === 401) {
        navigate("/staff/login");
        return;
      }
      const data = await safeJson(res);
      setCollegesList(Array.isArray(data?.colleges) ? data.colleges : []);
    } catch (err) {
      console.error(err);
    } finally {
      setCollegesLoading(false);
    }
  };

  const updateCollegeStatus = async (college, status) => {
    let rejectionReason = "";
    if (status === "REJECTED") {
      rejectionReason = window.prompt(`Reason for rejecting ${college.name}?`) || "";
      if (!rejectionReason.trim()) return;
    }
    try {
      const res = await fetch(`/api/staff/colleges/${college._id}/verify`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ status, rejectionReason }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data?.message || "Update failed");
      showToast(data?.message || "College updated.");
      fetchColleges(collegeSearch, collegeStatusFilter);
      fetchDashboard();
    } catch (err) {
      showToast(err.message || "Could not update college.");
    }
  };

  const fetchEmployees = async (search = "", status = "all") => {
    setEmployeesLoading(true);
    try {
      let url = "/api/staff/employees";
      const params = new URLSearchParams();
      if (search && search.trim()) params.append("q", search.trim());
      if (status && status !== "all") params.append("status", status);
      const queryStr = params.toString();
      if (queryStr) url += `?${queryStr}`;

      const res = await fetch(url, { headers: { ...getAuthHeader() } });
      if (res.status === 401) {
        navigate("/staff/login");
        return;
      }
      const data = await safeJson(res);
      if (res.ok) {
        setEmployeesList(data.employees || []);
        if (data.stats) {
          setEmployeeStats(data.stats);
        }
      }
    } catch (err) {
      console.error("fetchEmployees error:", err);
    } finally {
      setEmployeesLoading(false);
    }
  };

  const generateRandomPassword = () => {
    const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$";
    let pass = "";
    for (let i = 0; i < 10; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setCreateEmployeeForm((prev) => ({ ...prev, password: pass }));
    setShowEmployeePassword(true);
  };

  const handleCreateEmployee = async (e) => {
    e.preventDefault();
    setCreateEmployeeError("");
    setCreateEmployeeSubmitting(true);

    try {
      const res = await fetch("/api/staff/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify(createEmployeeForm),
      });

      const data = await safeJson(res);
      if (!res.ok) {
        setCreateEmployeeError(data.message || "Failed to create employee account.");
        return;
      }

      showToast(`Employee "${data.employee?.name || createEmployeeForm.name}" created successfully!`);
      setActiveModal(null);
      setCreateEmployeeForm({
        name: "",
        username: "",
        email: "",
        password: "",
        role: "Senior Operations Auditor",
        badge: "Gold Certified Lead",
      });
      fetchEmployees(employeeSearch, employeeStatusFilter);
      fetchDashboard();
    } catch (err) {
      setCreateEmployeeError("Network error: Failed to create employee account.");
    } finally {
      setCreateEmployeeSubmitting(false);
    }
  };

  const handleToggleEmployeeStatus = async (emp) => {
    try {
      const targetActive = !emp.active;
      const res = await fetch(`/api/staff/employees/${emp._id}/status`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ active: targetActive }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        showToast(data.message || "Failed to update employee status.");
        return;
      }
      showToast(`Employee "${emp.name}" is now ${targetActive ? "Active" : "Deactivated"}.`);
      fetchEmployees(employeeSearch, employeeStatusFilter);
    } catch (err) {
      showToast("Error updating employee status.");
    }
  };

  const handleResetEmployeePassword = async (e) => {
    e.preventDefault();
    if (!newPasswordForReset || newPasswordForReset.length < 6) {
      setResetPasswordError("Password must be at least 6 characters.");
      return;
    }
    setResetPasswordError("");
    setResetPasswordSubmitting(true);
    try {
      const res = await fetch(`/api/staff/employees/${resetPasswordEmployee._id}/reset-password`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ newPassword: newPasswordForReset }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setResetPasswordError(data.message || "Failed to reset password.");
        return;
      }
      showToast(`Password reset successfully for ${resetPasswordEmployee.name}!`);
      setActiveModal(null);
      setResetPasswordEmployee(null);
      setNewPasswordForReset("");
    } catch (err) {
      setResetPasswordError("Network error resetting password.");
    } finally {
      setResetPasswordSubmitting(false);
    }
  };

  const handleResetCompanyPassword = async (e) => {
    e.preventDefault();
    if (!newCompanyPasswordForReset || newCompanyPasswordForReset.length < 6) {
      setResetCompanyPasswordError("Password must be at least 6 characters.");
      return;
    }
    setResetCompanyPasswordError("");
    setResetCompanyPasswordSubmitting(true);
    try {
      const cid = resetPasswordCompany._id || resetPasswordCompany.id;
      const res = await fetch(`/api/staff/companies/${cid}/reset-password`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ newPassword: newCompanyPasswordForReset }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setResetCompanyPasswordError(data.message || "Failed to reset company password.");
        return;
      }
      showToast(`Password reset successfully for ${resetPasswordCompany.companyName || resetPasswordCompany.email}!`);
      setActiveModal(null);
      setResetPasswordCompany(null);
      setNewCompanyPasswordForReset("");
    } catch (err) {
      setResetCompanyPasswordError("Network error resetting company password.");
    } finally {
      setResetCompanyPasswordSubmitting(false);
    }
  };

  const handleResetCandidatePassword = async (e) => {
    e.preventDefault();
    if (!newCandidatePasswordForReset || newCandidatePasswordForReset.length < 6) {
      setResetCandidatePasswordError("Password must be at least 6 characters.");
      return;
    }
    setResetCandidatePasswordError("");
    setResetCandidatePasswordSubmitting(true);
    try {
      const cid = resetPasswordCandidate._id || resetPasswordCandidate.id;
      const res = await fetch(`/api/staff/candidates/${cid}/reset-password`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ newPassword: newCandidatePasswordForReset }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setResetCandidatePasswordError(data.message || "Failed to reset candidate password.");
        return;
      }
      showToast(`Password reset successfully for ${resetPasswordCandidate.fullName || resetPasswordCandidate.email}!`);
      setActiveModal(null);
      setResetPasswordCandidate(null);
      setNewCandidatePasswordForReset("");
    } catch (err) {
      setResetCandidatePasswordError("Network error resetting candidate password.");
    } finally {
      setResetCandidatePasswordSubmitting(false);
    }
  };

  const handleResetAcademyPassword = async (e) => {
    e.preventDefault();
    if (!newAcademyPasswordForReset || newAcademyPasswordForReset.length < 6) {
      setResetAcademyPasswordError("Password must be at least 6 characters.");
      return;
    }
    setResetAcademyPasswordError("");
    setResetAcademyPasswordSubmitting(true);
    try {
      const cid = resetPasswordAcademy._id || resetPasswordAcademy.id;
      const res = await fetch(`/api/staff/academies/${cid}/reset-password`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ newPassword: newAcademyPasswordForReset }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setResetAcademyPasswordError(data.message || "Failed to reset academy password.");
        return;
      }
      showToast(`Password reset successfully for ${resetPasswordAcademy.name || resetPasswordAcademy.email}!`);
      setActiveModal(null);
      setResetPasswordAcademy(null);
      setNewAcademyPasswordForReset("");
    } catch (err) {
      setResetAcademyPasswordError("Network error resetting academy password.");
    } finally {
      setResetAcademyPasswordSubmitting(false);
    }
  };

  const handleAssignPlan = async (companyId, newPlan) => {
    if (!newPlan) return;
    try {
      const res = await fetch(`/api/staff/companies/${companyId}/assign-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ plan: newPlan }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(`Plan changed to ${newPlan.toUpperCase()} successfully!`);
        fetchCompanies(companySearch, companyKycFilter);
        if (selectedCompany && (selectedCompany._id === companyId || selectedCompany.id === companyId)) {
          setSelectedCompany((prev) => ({ ...prev, plan: newPlan }));
        }
      } else {
        showToast(data.message || "Failed to update plan.");
      }
    } catch (err) {
      console.error(err);
      showToast("Error updating plan.");
    }
  };

  const openCompanyDetail = async (company, initialTab = "legal") => {
    setSelectedCompany(company);
    setCompanyModalTab(initialTab);
    const cid = company._id || company.id;
    if (!cid) return;
    try {
      const res = await fetch(`/api/staff/companies/${cid}`, { headers: { ...getAuthHeader() } });
      if (res.ok) {
        const data = await safeJson(res);
        if (data.company) {
          setSelectedCompany((prev) => ({
            ...prev,
            ...data.company,
            jobs: data.jobs || prev?.jobs || [],
            applications: data.applications || prev?.applications || [],
            applicationsCount: data.applicationsCount || (data.applications || []).length,
          }));
        }
      }
    } catch (err) {
      console.error("Failed to load company detail:", err);
    }
  };

  const handleUpdateApplicantStatus = async (applicationId, newStatus) => {
    try {
      const res = await fetch(`/api/staff/applications/${applicationId}/status`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(`Applicant status updated to ${newStatus.toUpperCase()}`);
        setSelectedCompany((prev) => {
          if (!prev) return prev;
          const updated = (prev.applications || []).map((a) =>
            (a._id === applicationId || a.id === applicationId) ? { ...a, status: newStatus } : a
          );
          return { ...prev, applications: updated };
        });
      } else {
        showToast(data.message || "Failed to update status.");
      }
    } catch (err) {
      console.error(err);
      showToast("Error updating application status.");
    }
  };

  const openCandidateDetail = async (candidate, initialTab = "identity") => {
    setSelectedCandidate(candidate);
    setCandidateModalTab(initialTab);
    try {
      const cid = candidate._id || candidate.id;
      const res = await fetch(`/api/staff/candidates/${cid}`, { headers: { ...getAuthHeader() } });
      if (res.ok) {
        const data = await safeJson(res);
        if (data.candidate) {
          setSelectedCandidate({
            ...candidate,
            ...data.candidate,
            applications: data.applications || [],
            applicationMetrics: data.applicationMetrics || candidate.applicationMetrics || {},
          });
        }
      }
    } catch (err) {
      console.error("Failed to load candidate top-to-bottom details:", err);
    }
  };

  const handleVerifyCandidate = async (candidateId, action = "verify") => {
    setProcessingId(candidateId);
    try {
      const res = await fetch("/api/staff/verify-candidate", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ candidateId, action }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(data.message || (action === "verify" ? "Candidate Verified & Gold-Badged!" : "Candidate Skipped."));
        fetchCandidates(candidateSearch, candidateStatusFilter);
        fetchDashboard();
        if (selectedCandidate && (selectedCandidate._id === candidateId || selectedCandidate.id === candidateId)) {
          setSelectedCandidate((prev) => ({
            ...prev,
            isVerified: action === "verify",
            completedStages: action === "verify" ? [1, 2, 3, 4, 5, 6, 7, 8] : prev.completedStages,
          }));
        }
      } else {
        showToast(data.message || "Failed verification action.");
      }
    } catch (err) {
      console.error(err);
      showToast("Verification action error.");
    } finally {
      setProcessingId(null);
    }
  };

  const handlePartnerAction = (id, actionType) => {
    const student = partnerBucket.find((p) => p.id === id);
    setPartnerBucket((prev) => prev.filter((p) => p.id !== id));
    if (student && actionType === "verify") {
      showToast(`${student.name} sent to verification pipeline!`);
    } else if (student) {
      showToast(`Skipped ${student.name}.`);
    }
  };

  const toggleTaskCompletion = (id) => {
    setTodayTasksList((prev) =>
      prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t))
    );
  };

  const [newTaskText, setNewTaskText] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState("MED");
  const addTask = () => {
    const title = newTaskText.trim();
    if (!title) return;
    const priorityColor = { HIGH: "#EF4444", MED: "#F59E0B", LOW: "#2563EB" };
    setTodayTasksList((prev) => [
      ...prev,
      {
        id: "t" + Date.now(),
        time: "Flexible",
        title,
        detail: "Added manually",
        priority: newTaskPriority,
        color: priorityColor[newTaskPriority],
        completed: false,
      },
    ]);
    setNewTaskText("");
    showToast("Task added.");
  };
  const removeTask = (id) => {
    setTodayTasksList((prev) => prev.filter((t) => t.id !== id));
  };

  const handleFormSubmit = async (e, modalName) => {
    e.preventDefault();
    if (modalSaving) return;
    setModalError("");
    setModalSaving(true);
    try {
      const res = await fetch("/api/staff/quick-add", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({
          kind: String(modalName || "quick_add").toLowerCase(),
          name: modalForm.name,
          email: modalForm.email,
          aadhaar: modalForm.aadhaar,
          phone: modalForm.phone,
          institute: modalForm.company,
          notes: modalForm.notes,
        }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        setModalError(data?.message || "Could not save this record.");
        return;
      }
      showToast("Saved. No duplicate found - record added.");
      setActiveModal(null);
      setModalForm({ name: "", email: "", aadhaar: "", phone: "", role: "", company: "", notes: "" });
      fetchDashboard(true);
    } catch (err) {
      console.error(err);
      setModalError("Network error - please try again.");
    } finally {
      setModalSaving(false);
    }
  };

  // Push candidate(s) into the staff verification queue (Recent Uploads -> Push).
  const pushToVerification = async (ids) => {
    const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
    if (list.length === 0) {
      showToast("Nothing to push - everyone is already in the verification queue.");
      return;
    }
    setPushingIds((prev) => [...prev, ...list]);
    try {
      const res = await fetch("/api/staff/push-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ candidateIds: list }),
      });
      const data = await safeJson(res);
      if (!res.ok) {
        showToast(data?.message || "Could not push to verification.");
        return;
      }
      showToast(data?.message || "Pushed to verification.");
      fetchDashboard(true);
    } catch (err) {
      console.error(err);
      showToast("Network error - could not push to verification.");
    } finally {
      setPushingIds((prev) => prev.filter((id) => !list.includes(id)));
    }
  };

  // 25th Oct 2026
  const formatOrdinalDate = (value) => {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    const day = d.getDate();
    const suffix = day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th";
    return `${day}${suffix} ${d.toLocaleDateString("en-GB", { month: "short" })} ${d.getFullYear()}`;
  };

  const handleAuditKyc = async (companyId, action, rejectionReason = "") => {
    setProcessingId(companyId);
    try {
      const staffInfo = (() => {
        try { return JSON.parse(localStorage.getItem("talentera_staff_info") || "{}"); } catch { return {}; }
      })();
      const auditorName = staffInfo.name || "Anita Reddy";
      const res = await fetch("/api/staff/verify-company", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ companyId, action, rejectionReason, approvedBy: auditorName }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        if (data?.company) {
          setSelectedCompany(data.company);
        } else if (selectedCompany) {
          setSelectedCompany((prev) => ({
            ...prev,
            kycStatus: action === "verify" ? "verified" : "rejected",
            isVerified: action === "verify",
            kycApprovedBy: auditorName,
            kycVerifiedAt: new Date().toISOString(),
          }));
        }
        setAuditModal(null);
        fetchDashboard();
        showToast(`Company KYC ${action === "verify" ? "Approved & Verified" : "Marked for Revision"}.`);
      } else {
        showToast(data?.message || "KYC update failed.");
      }
    } catch (err) {
      console.error(err);
      showToast("KYC update failed.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleAuditAcademyKyc = async (academyId, action) => {
    if (action === "reject" && !academyRejectionReason.trim()) {
      showToast("Please provide a rejection / revision reason.");
      return;
    }
    setProcessingId(academyId);
    try {
      const res = await fetch("/api/staff/verify-academy", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({
          academyId,
          action,
          notes: academyAuditNotes,
          rejectionReason: academyRejectionReason,
          tier: academyTierSelect,
        }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(`Academy KYC ${action === "verify" ? "Approved & Verified" : "Revision Requested"}.`);
        fetchAcademies(academySearch);
        if (selectedAcademy && (selectedAcademy._id === academyId || selectedAcademy.id === academyId)) {
          setSelectedAcademy((prev) => ({
            ...prev,
            kycStatus: action === "verify" ? "verified" : "rejected",
            isVerified: action === "verify",
            kycNotes: academyAuditNotes,
            kycRejectionReason: action === "reject" ? academyRejectionReason : "",
            kycVerifiedAt: action === "verify" ? new Date().toISOString() : null,
            tier: action === "verify" ? academyTierSelect : prev.tier,
          }));
        }
      } else {
        showToast(data.message || "Failed to update Academy KYC.");
      }
    } catch (err) {
      console.error(err);
      showToast("Failed to update Academy KYC.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleVerifyDoc = async (companyId, docId, isValid) => {
    try {
      const staffInfo = (() => {
        try { return JSON.parse(localStorage.getItem("talentera_staff_info") || "{}"); } catch { return {}; }
      })();
      const auditorName = staffInfo.name || "Anita Reddy";
      const res = await fetch("/api/staff/verify-document", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ companyId, docId, isValid }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        if (data?.company) {
          setSelectedCompany(data.company);
        } else {
          setSelectedCompany((prev) => {
            if (!prev) return prev;
            const updatedDocs = { ...(prev.docVerifications || {}) };
            updatedDocs[docId] = { isValid, verifiedAt: new Date(), verifiedBy: auditorName };
            return { ...prev, docVerifications: updatedDocs };
          });
        }
        fetchDashboard();
        showToast(`Document marked as ${isValid ? "Verified ✓" : "Invalid"}`);
      } else {
        showToast(data?.message || "Document verification update failed.");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleVerifyVideo = async (candidateId, action) => {
    setProcessingId(candidateId);
    try {
      const res = await fetch("/api/staff/verify-video", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ candidateId, action }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        fetchDashboard();
        showToast(data.message || (action === "verify" ? "Video verified." : "Video sent back for re-record."));
      } else {
        showToast(data.message || "Could not update video verification status.");
      }
    } catch (err) {
      console.error(err);
      showToast("Could not update video verification status.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleVerifyLiveCharts = async (candidateId, action) => {
    setProcessingId(candidateId);
    try {
      const res = await fetch("/api/staff/verify-live-charts", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ candidateId, action }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        fetchDashboard();
        showToast(data.message || (action === "verify" ? "Live charts verified." : "Live charts sent back for revision."));
      } else {
        showToast(data.message || "Could not update live-charts verification status.");
      }
    } catch (err) {
      console.error(err);
      showToast("Could not update live-charts verification status.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleAuditCertification = async (candidateId, action, rejectionReason = "", notes = "") => {
    setProcessingId(candidateId);
    try {
      const res = await fetch("/api/staff/verify-certification", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ candidateId, action, rejectionReason, notes }),
      });
      if (res.ok) {
        const okData = await safeJson(res);
        // Refresh the open candidate profile so the approver's name + date show immediately
        if (okData?.candidate?.stage3) setSelectedCandidate((prev) => (prev && String(prev._id) === String(candidateId) ? { ...prev, stage3: okData.candidate.stage3 } : prev));
        setCertAuditModal(null);
        fetchDashboard();
        showToast(`Certification ${action === "verify" ? "Verified & Approved" : "Rejected"}.`);
      } else {
        const data = await safeJson(res);
        showToast(data.message || "Certification update failed.");
      }
    } catch (err) {
      console.error(err);
      showToast("Certification update failed.");
    } finally {
      setProcessingId(null);
    }
  };

  // Opens a real, human-operated remote browser session on the candidate's
  // issuing body's official verification page (Staff Hub "Live Verify" -
  // see backend/utils/liveVerifySession.js for why this needs a human:
  // AAPC's real verify page is reCAPTCHA-protected, so no script can
  // submit it). Staff solves the CAPTCHA and reads the result themselves
  // inside the embedded live view; capturing just saves that as evidence -
  // Approve/Reject above is still what actually decides certStatus.
  const startLiveVerify = async (cert) => {
    setLiveVerifyModal({ candidateId: cert.id, loading: true });
    try {
      const res = await fetch(`/api/staff/certification/${cert.id}/live-verify/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
      });
      const data = await safeJson(res);
      if (res.ok) {
        setLiveVerifyModal({
          candidateId: cert.id,
          loading: false,
          sessionId: data.sessionId,
          liveViewUrl: data.liveViewUrl,
          verifyUrl: data.verifyUrl,
          issuingBodyName: data.issuingBodyName,
          memberId: data.memberId,
          lastName: data.lastName,
        });
      } else {
        setLiveVerifyModal({ candidateId: cert.id, loading: false, error: data.message || "Could not start live verification." });
      }
    } catch (err) {
      console.error(err);
      setLiveVerifyModal({ candidateId: cert.id, loading: false, error: "Could not start live verification." });
    }
  };

  const captureLiveVerify = async () => {
    if (!liveVerifyModal?.sessionId) return;
    setLiveVerifyModal((m) => ({ ...m, capturing: true, error: null }));
    try {
      const res = await fetch(`/api/staff/certification/live-verify/${liveVerifyModal.sessionId}/capture`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
      });
      const data = await safeJson(res);
      if (res.ok) {
        setLiveVerifyModal((m) => ({ ...m, capturing: false, captured: data }));
        fetchDashboard();
      } else {
        setLiveVerifyModal((m) => ({ ...m, capturing: false, error: data.message || "Could not capture the result." }));
      }
    } catch (err) {
      console.error(err);
      setLiveVerifyModal((m) => ({ ...m, capturing: false, error: "Could not capture the result." }));
    }
  };

  const closeLiveVerify = () => {
    const sessionId = liveVerifyModal?.sessionId;
    setLiveVerifyModal(null);
    if (sessionId) {
      fetch(`/api/staff/certification/live-verify/${sessionId}/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
      }).catch(() => {});
    }
  };

  const handleAuditJob = async (job, decision) => {
    setProcessingId(job.id);
    try {
      const res = await fetch("/api/staff/verify-job", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({
          source: job.source,
          id: job.id,
          action: decision === "approve" ? "verify" : "reject",
          rejectionReason: decision === "reject" ? "Rejected by staff auditor." : "",
        }),
      });
      if (res.ok) {
        setJobAuditModal(null);
        fetchDashboard();
        showToast("Job status updated successfully.");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setProcessingId(null);
    }
  };

  if (loading) return <div style={{ padding: 40, textAlign: "center", fontFamily: "var(--font-body, 'Manrope', sans-serif)", color: "var(--navy, #0A1F3D)" }}>Loading Talentera Operations Console...</div>;

  const { companyKycQueue, certificationQueue, jobApprovalQueue, videoIntrosQueue, textAssessmentQueue } = dashData || {};

  const videoCounts = {
    pending: (videoIntrosQueue || []).filter((v) => !v.verified).length,
    verified: (videoIntrosQueue || []).filter((v) => v.verified).length,
  };

  const kycCounts = {
    pending: (companyKycQueue || []).filter((c) => c.kycStatus === "pending" || c.kycStatus === "under_review").length,
    verified: (companyKycQueue || []).filter((c) => c.kycStatus === "verified").length,
    rejected: (companyKycQueue || []).filter((c) => c.kycStatus === "rejected").length,
  };
  const academyKycCounts = {
    pending: (academiesList || []).filter((a) => !a.kycStatus || a.kycStatus === "pending" || a.kycStatus === "under_review").length,
    verified: (academiesList || []).filter((a) => a.kycStatus === "verified").length,
    rejected: (academiesList || []).filter((a) => a.kycStatus === "rejected").length,
  };
  const collegeKycCounts = {
    pending: (collegesList || []).filter((c) => c.verificationStatus === "PENDING" || c.verificationStatus === "UNDER_REVIEW").length,
    verified: (collegesList || []).filter((c) => c.verificationStatus === "VERIFIED").length,
    rejected: (collegesList || []).filter((c) => c.verificationStatus === "REJECTED").length,
  };
  const certCounts = {
    pending: (certificationQueue || []).filter((c) => c.certStatus === "pending").length,
    verified: (certificationQueue || []).filter((c) => c.certStatus === "verified").length,
    rejected: (certificationQueue || []).filter((c) => c.certStatus === "rejected").length,
  };
  const jobCounts = {
    pending: (jobApprovalQueue || []).filter((j) => j.approvalStatus === "pending").length,
    approved: (jobApprovalQueue || []).filter((j) => j.approvalStatus === "approved").length,
    rejected: (jobApprovalQueue || []).filter((j) => j.approvalStatus === "rejected").length,
  };

  // --- MY TASKS: auto-fetched from the live queues + the staff member's own to-dos.
  // The sidebar badge, the My Tasks tab KPIs and the list all read from these
  // same values so the numbers can never drift apart.
  const autoTasks = [
    { id: "auto_audit", count: dashData?.stats?.pendingCandidateAudits || 0, noun: "candidate profile", tail: "awaiting verification audit", where: "Candidate Acquisition", priority: "HIGH", nav: "dept_candidate_acquisition" },
    { id: "auto_kyc", count: kycCounts.pending, noun: "company KYC", tail: "to review", where: "KYC Verification", priority: "HIGH", nav: "kyc" },
    { id: "auto_jobs", count: jobCounts.pending, noun: "job posting", tail: "awaiting approval", where: "Company Relations", priority: "MED", nav: "dept_company_relations" },
    { id: "auto_certs", count: certCounts.pending, noun: "certificate", tail: "to verify", where: "Certifications", priority: "MED", nav: "certifications" },
    { id: "auto_videos", count: videoCounts.pending, noun: "self-intro video", tail: "to review", where: "Assessment + Video", priority: "MED", nav: "dept_assessment_video" },
    { id: "auto_retakes", count: retakeCounts.pending, noun: "assessment retake request", tail: "pending", where: "Assessment Retakes", priority: "MED", nav: "retakes" },
    { id: "auto_enq", count: enquiryCounts.open, noun: "candidate enquiry", tail: "open", where: "Candidate Enquiries", priority: "LOW", nav: "enquiries" },
  ]
    .filter((t) => t.count > 0)
    .map((t) => ({ ...t, title: `${t.count} ${t.noun}${t.count === 1 ? "" : "s"} ${t.tail}`, detail: `Auto-fetched · ${t.where}` }));
  const manualPending = todayTasksList.filter((t) => !t.completed).length;
  const myTasksPendingTotal = autoTasks.length + manualPending;

  // --- DEPARTMENT NOTIFICATIONS: live items computed from the same data plus the
  // stored staff notifications, grouped per department.
  const DEPT_NOTIF_ORDER = ["dept_candidate_acquisition", "dept_company_relations", "dept_mapping_engine", "dept_assessment_video", "dept_crm_data", "dept_success_revenue"];
  const deptOfNotifType = (type) => {
    if (["job_submitted", "job_approved", "job_rejected", "kyc_submitted", "kyc_approved", "kyc_revision", "kyc_verified", "doc_updated"].includes(type)) return "dept_company_relations";
    if (["assessment_passed", "ai_interview_done", "retake_approved", "retake_rejected"].includes(type)) return "dept_assessment_video";
    if (["application_submitted", "application_shortlisted", "interview_scheduled", "offer_received", "application_update"].includes(type)) return "dept_success_revenue";
    if (["resume_ready"].includes(type)) return "dept_candidate_acquisition";
    return "dept_crm_data";
  };
  const deptNotifItems = (deptId) => {
    const live = [];
    const push = (id, title, message, icon, nav, time) => live.push({ id, title, message, icon, nav, time: time || null, live: true });
    const stats = dashData?.stats || {};
    if (deptId === "dept_candidate_acquisition") {
      if ((stats.pendingCandidateAudits || 0) > 0) push("l_audit", `${stats.pendingCandidateAudits} candidate profile${stats.pendingCandidateAudits === 1 ? "" : "s"} awaiting verification audit`, "Open the candidate directory to review and push them forward.", "userPlus", "dept_candidate_acquisition");
      (dashData?.recentLeads || []).slice(0, 3).forEach((l) => push("l_lead_" + l.id, `New lead added: ${l.name}`, `${l.academy}${l.addedBy ? " · added by " + l.addedBy : ""}`, "plus", null, l.createdAt));
      (dashData?.incomingBucket || []).slice(0, 3).forEach((c) => push("l_cand_" + c.id, `New candidate registered: ${c.name}`, `${c.stage}${c.academy && c.academy !== "Not specified" ? " · " + c.academy : ""}`, "user", "dept_candidate_acquisition", c.createdAt));
    }
    if (deptId === "dept_company_relations") {
      if (kycCounts.pending > 0) push("l_kyc", `${kycCounts.pending} company KYC submission${kycCounts.pending === 1 ? "" : "s"} waiting for review`, "Verify documents so companies can start hiring.", "eye", "kyc");
      if (jobCounts.pending > 0) push("l_jobs", `${jobCounts.pending} job posting${jobCounts.pending === 1 ? "" : "s"} awaiting approval`, "Approve or send back for revision.", "briefcase", "dept_company_relations");
    }
    if (deptId === "dept_assessment_video") {
      if (videoCounts.pending > 0) push("l_vid", `${videoCounts.pending} self-intro video${videoCounts.pending === 1 ? "" : "s"} pending review`, "Watch and verify in the Assessment + Video dashboard.", "video", "dept_assessment_video");
      if (certCounts.pending > 0) push("l_cert", `${certCounts.pending} certificate${certCounts.pending === 1 ? "" : "s"} pending verification`, "Open Certifications to approve or reject.", "graduation", "certifications");
      if (retakeCounts.pending > 0) push("l_retake", `${retakeCounts.pending} assessment retake request${retakeCounts.pending === 1 ? "" : "s"} pending`, "Candidates are waiting for a decision.", "zap", "retakes");
    }
    if (deptId === "dept_crm_data") {
      if (enquiryCounts.open > 0) push("l_enq", `${enquiryCounts.open} open candidate enquir${enquiryCounts.open === 1 ? "y" : "ies"}`, "Reply from Candidate Enquiries.", "message", "enquiries");
    }
    if (deptId === "dept_success_revenue") {
      if ((stats.placedThisMonth || 0) > 0) push("l_placed", `${stats.placedThisMonth} candidate${stats.placedThisMonth === 1 ? "" : "s"} placed this month`, "Placements recorded from accepted offers.", "award", null);
    }
    const stored = (staffNotifications || [])
      .filter((n) => deptOfNotifType(n.type) === deptId)
      .map((n) => ({ id: n._id, title: n.title || n.message, message: n.title ? n.message : "", icon: ({ job_submitted: "briefcase", job_approved: "check", job_rejected: "alertTriangle", kyc_submitted: "eye", kyc_approved: "shieldCheck", kyc_revision: "alertTriangle", doc_updated: "doc" })[n.type] || "bell", time: n.createdAt, unread: !n.read, live: false }));
    return [...live, ...stored];
  };
  const renderDeptNotifs = (deptId) => {
    const items = deptNotifItems(deptId);
    const dept = DEPARTMENTS[deptId];
    return (
      <div className="tt-content" style={{ paddingBottom: 0 }}>
        <div className="tt-card">
          <div className="tt-card-head">
            <div>
              <div className="tt-card-title">{dept ? dept.title : "Department"} · Notifications{items.length > 0 ? ` (${items.length})` : ""}</div>
              <div className="tt-card-sub">Alerts that belong to this dashboard only</div>
            </div>
            <span className="tt-card-link" onClick={() => { setNotifDept(deptId); setActiveNav("notifications"); }}>All notifications →</span>
          </div>
          <div style={{ padding: "2px 0 4px" }}>
            {items.length === 0 ? (
              <div style={{ padding: "18px 22px", color: "var(--text-muted)", fontSize: 13 }}>No notifications for this dashboard right now.</div>
            ) : (
              items.slice(0, 5).map((n) => (
                <div key={n.id} className="sf-feed-item" style={{ padding: "10px 22px", cursor: n.nav ? "pointer" : "default", background: n.unread ? "rgba(229,168,46,0.06)" : "transparent" }} onClick={() => n.nav && setActiveNav(n.nav)}>
                  <div className="sf-feed-icon" style={{ background: "rgba(229,168,46,0.15)", color: "#B47E0E" }}><Icon name={n.icon || "bell"} size={15} /></div>
                  <div className="sf-feed-info">
                    <div className="sf-feed-text" style={{ fontWeight: 600 }}>{n.title}</div>
                    {n.message && <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>{n.message}</div>}
                    {n.time && <div className="sf-feed-time">{new Date(n.time).toLocaleString()}</div>}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  };

  function StatPill({ count, label, tone }) {
    const tones = {
      pending: { bg: "linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)", border: "rgba(245, 158, 11, 0.3)", color: "#92400E", dot: "#F59E0B" },
      good: { bg: "linear-gradient(135deg, #F0FDF4 0%, #DCFCE7 100%)", border: "rgba(34, 197, 94, 0.3)", color: "#15803D", dot: "#22C55E" },
      bad: { bg: "linear-gradient(135deg, #FEF2F2 0%, #FEE2E2 100%)", border: "rgba(239, 68, 68, 0.3)", color: "#B91C1C", dot: "#EF4444" },
    };
    const t = tones[tone] || tones.pending;
    return (
      <div style={{ background: t.bg, border: `1px solid ${t.border}`, borderRadius: 14, padding: "10px 18px", textAlign: "center", minWidth: 96 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 3, justifyContent: "center" }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: t.dot, display: "inline-block" }} />
          <span style={{ fontSize: 9.5, fontWeight: 800, color: t.color, letterSpacing: "0.08em", textTransform: "uppercase", fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)" }}>{label}</span>
        </div>
        <div style={{ fontSize: 22, fontWeight: 800, color: t.color, fontFamily: "var(--font-display, 'Bricolage Grotesque', sans-serif)", lineHeight: 1.1 }}>{count}</div>
      </div>
    );
  }

  function QueuePageHeader({ icon, title, subtitle, accent = "var(--navy, #0A1F3D)", pills }) {
    return (
      <div style={{ background: "#FFFFFF", borderRadius: 18, border: "1px solid var(--border-light, #E2E8F0)", padding: "20px 24px", position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 4, background: `linear-gradient(90deg, ${accent} 0%, ${accent}66 100%)` }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 20 }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 16, maxWidth: 640 }}>
            <div style={{ width: 52, height: 52, flexShrink: 0, borderRadius: 14, background: `${accent}1A`, border: `1px solid ${accent}33`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24 }}>
              {icon}
            </div>
            <div>
              <span style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: accent, background: `${accent}12`, padding: "2px 8px", borderRadius: 999, fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)" }}>
                Staff Moderation Console
              </span>
              <h2 style={{ fontFamily: "var(--font-heading, 'Space Grotesk', sans-serif)", fontSize: 22, fontWeight: 800, color: "var(--navy, #0A1F3D)", margin: "4px 0 0", letterSpacing: "-0.01em" }}>
                {title}
              </h2>
              <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted, #4A5568)", lineHeight: 1.5, fontFamily: "var(--font-body, 'Manrope', sans-serif)" }}>
                {subtitle}
              </p>
            </div>
          </div>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>{pills}</div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="staff-dashboard"
      data-staff-theme={staffTheme}
      style={{
        minHeight: "100vh",
        background: "var(--st-bg-shell, #06152B)",
        fontFamily: "'Manrope', sans-serif",
        color: "var(--st-text-body, #0A1F3D)",
      }}
    >
      {/* Toast Notification */}
      {toastMsg && (
        <div style={{ position: "fixed", top: 20, right: 20, background: "var(--navy-deep, #06152A)", color: "var(--gold, #E5A82E)", border: "1px solid rgba(229,168,46,0.3)", padding: "12px 20px", borderRadius: 10, fontSize: 13, fontWeight: 700, boxShadow: "0 10px 25px rgba(0,0,0,0.3)", zIndex: 10000, display: "flex", alignItems: "center", gap: 8, fontFamily: "var(--font-body, 'Manrope', sans-serif)" }}>
          <><i className="fa-solid fa-wand-magic-sparkles" style={{ color: "var(--gold, #E5A82E)", marginRight: 6 }}></i> {toastMsg}</>
        </div>
      )}

      {/* Main Layout Shell */}
      <div className="staff-shell" data-staff-theme={staffTheme}>

        {/* LEFT SIDEBAR (DARK NAVY BRAND THEME - Matching Candidate & Company Dashboards) */}
        <aside className="staff-sidebar">
          <div className="staff-sidebar-brand">
            <img className="staff-sidebar-logo" src={LIGHT_SIDEBAR_THEMES.includes(staffTheme) ? "/logo.png" : "/logo-white.png"} alt="Talentera" />
            {/* <div className="staff-sidebar-tag" style={{ marginTop: 0, fontSize: 10 }}>STAFF OPERATIONS</div> */}
          </div>

          <div className="staff-live-pill">
            <span className="live-dot" />
            <span>Platform live</span>
            <span className="staff-live-pill-num">847 active</span>
          </div>

          {/* MIDDLE SCROLLABLE NAV CONTAINER */}
          <div className="staff-sidebar-nav-scroll">
            {/* SECTION: MAIN */}
            <div className="staff-nav-section">Main</div>
            <nav className="staff-nav">
              <button type="button" className={`staff-nav-item${activeNav === "overview" ? " active" : ""}`} onClick={() => setActiveNav("overview")}>
                <Icon name="grid" size={18} className="staff-nav-icon" style={{ color: "inherit" }} />
                <span style={{ flex: 1 }}>Dashboard</span>
              </button>
              <button type="button" className={`staff-nav-item${activeNav === "my_tasks" ? " active" : ""}`} onClick={() => setActiveNav("my_tasks")}>
                <Icon name="checklist" size={18} style={{ color: "inherit" }} />
                <span style={{ flex: 1 }}>My Tasks</span>
                {myTasksPendingTotal > 0 && <span className="staff-nav-badge">{myTasksPendingTotal}</span>}
              </button>
              <button type="button" className={`staff-nav-item${activeNav === "notifications" ? " active" : ""}`} onClick={() => setActiveNav("notifications")}>
                <Icon name="bell" size={18} style={{ color: "inherit" }} />
                <span style={{ flex: 1 }}>Notifications</span>
                {staffUnreadCount > 0 && <span className="staff-nav-badge">{staffUnreadCount}</span>}
              </button>
            </nav>

            {/* SECTION: MASTER DIRECTORIES (ALL DATA) */}
            <div className="staff-nav-section">Master Directories</div>
            <nav className="staff-nav">
              <button
                type="button"
                className={`staff-nav-item${activeNav === "employees" ? " active" : ""}`}
                onClick={() => setActiveNav("employees")}
              >
                <Icon name="userPlus" size={18} style={{ color: "inherit" }} />
                <span style={{ flex: 1 }}>All Employees</span>
                <span className="staff-nav-badge">{employeeStats.total || employeesList.length || dashData?.stats?.totalEmployees || 0}</span>
              </button>
              <button
                type="button"
                className={`staff-nav-item${activeNav === "academies" ? " active" : ""}`}
                onClick={() => setActiveNav("academies")}
              >
                <Icon name="graduation" size={18} style={{ color: "inherit" }} />
                <span style={{ flex: 1 }}>All Academies</span>
                <span className="staff-nav-badge">{dashData?.reportsData?.totalAcademies || dashData?.stats?.totalAcademies || academiesList.length || 0}</span>
              </button>
              <button
                type="button"
                className={`staff-nav-item${activeNav === "colleges" ? " active" : ""}`}
                onClick={() => setActiveNav("colleges")}
              >
                <Icon name="graduation" size={18} style={{ color: "inherit" }} />
                <span style={{ flex: 1 }}>All Colleges</span>
                <span className="staff-nav-badge">{dashData?.reportsData?.totalColleges ?? collegesList.length ?? 0}</span>
              </button>
            </nav>

            {/* SECTION: 6 DEPARTMENTS */}
            <div className="staff-nav-section">6 Departments</div>
            <nav className="staff-nav">
              {[
                {
                  id: "dept_candidate_acquisition",
                  icon: "user",
                  label: "Candidate Acquisition",
                  badge: String(dashData?.reportsData?.totalCandidates || candidatesList.length || 0),
                },
                {
                  id: "dept_company_relations",
                  icon: "buildingGrid",
                  label: "Company Relations",
                  badge: String(dashData?.reportsData?.totalCompanies || companiesList.length || 0),
                },
                { id: "dept_mapping_engine", icon: "settingsGear", label: "Mapping Engine" },
                { id: "dept_assessment_video", icon: "video", label: "Assessment + Video", badge: videoCounts.pending > 0 ? String(videoCounts.pending) : null, muted: true },
                {
                  id: "dept_crm_data",
                  icon: "database",
                  label: "CRM + Data",
                  badge: String((dashData?.reportsData?.totalCandidates || candidatesList.length || 0) + (dashData?.reportsData?.totalCompanies || companiesList.length || 0)),
                },
                {
                  id: "dept_success_revenue",
                  icon: "trendingUp",
                  label: "Success + Revenue",
                  badge: dashData?.reportsData?.placementRate || (dashData?.stats?.placedThisMonth ? `${dashData.stats.placedThisMonth} mo` : null),
                },
              ].map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={`staff-nav-item dept${activeNav === d.id ? " active" : ""}`}
                  onClick={() => setActiveNav(d.id)}
                >
                  <Icon name={d.icon} size={16} style={{ color: "inherit" }} />
                  <span style={{ flex: 1 }}>{d.label}</span>
                  {d.badge && <span className={`staff-nav-badge${d.muted ? " muted" : ""}`}>{d.badge}</span>}
                </button>
              ))}
            </nav>

            {/* SECTION: MODERATION QUEUES */}
            <div className="staff-nav-section">Moderation Queues</div>
            <nav className="staff-nav">
              {[
                { id: "kyc", icon: "eye", label: "KYC Verification", count: kycCounts.pending },
                { id: "certifications", icon: "graduation", label: "Certifications", count: certCounts.pending },
                { id: "retakes", icon: "zap", label: "Assessment Retakes", count: retakeCounts.pending },
                { id: "enquiries", icon: "message", label: "Candidate Enquiries", count: enquiryCounts.open },
                { id: "daily_updates", icon: "calendar", label: "Daily Candidate Updates" },
                { id: "questions", icon: "mic", label: "Interview Questions" },
                { id: "chapterEvents", icon: "graduation", label: "CEUs & Webinars" },
                { id: "reports", icon: "chartBar", label: "Reports & Metrics" },
                { id: "activity", icon: "clock", label: "Activity Log" },
              ].map((m) => (
                <button key={m.id} type="button" className={`staff-nav-item dept${activeNav === m.id ? " active" : ""}`} onClick={() => setActiveNav(m.id)}>
                  <Icon name={m.icon} size={16} style={{ color: "inherit" }} />
                  <span style={{ flex: 1 }}>{m.label}</span>
                  {m.count > 0 && <span className="staff-nav-badge">{m.count}</span>}
                </button>
              ))}
            </nav>
          </div>

          {/* USER PROFILE FOOTER */}
          <div className="staff-sidebar-user">
            <div className="staff-user-card">
              <div className="staff-user-avatar">
                {(dashData?.staffProfile?.name || "?")
                  .split(" ")
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join("")
                  .toUpperCase() || "?"}
              </div>
              <div className="staff-user-info">
                <div className="staff-user-name">{dashData?.staffProfile?.name || "Staff Auditor"}</div>
                <div className="staff-user-role">{dashData?.staffProfile?.role || "Operations Team"}</div>
              </div>
              <span className="staff-user-action"><Icon name="kebab" size={16} /></span>
            </div>
            <button
              type="button"
              className="staff-logout-btn"
              onClick={() => {
                localStorage.removeItem("talentera_staff_token");
                localStorage.removeItem("talentera_staff_info");
                navigate("/staff/login");
              }}
            >
              <Icon name="logOut" size={14} /> Sign out
            </button>
          </div>
        </aside>

        {/* RIGHT MAIN CONTENT AREA */}
        <div className="staff-main-area">
          <header className="staff-topbar-v2">
            <div className="staff-search" onClick={() => setActiveModal("search")}>
              <Icon name="search" size={16} style={{ color: "#94A3B8" }} sw={2} />
              <span className="staff-search-placeholder">Search candidates, companies, academies…</span>
              <span className="staff-search-shortcut">⌘ K</span>
            </div>
            <div className="staff-topbar-actions">
              {/* THEME SWITCHER */}
              <div className="sf-theme-switcher-wrapper" ref={themeRef}>
                <button
                  type="button"
                  className="sf-theme-btn"
                  onClick={() => setThemeDropdownOpen(!themeDropdownOpen)}
                  title="Switch Dashboard Theme"
                >
                  <span
                    className="sf-theme-dot"
                    style={{
                      background: STAFF_THEMES.find((t) => t.id === staffTheme)?.accent || "#FAB12F",
                      color: STAFF_THEMES.find((t) => t.id === staffTheme)?.accent || "#FAB12F",
                    }}
                  />
                  <span>Theme: {STAFF_THEMES.find((t) => t.id === staffTheme)?.name.split(" ")[0] || "Theme"}</span>
                  <span style={{ fontSize: 9, opacity: 0.7 }}>▼</span>
                </button>

                {themeDropdownOpen && (
                  <div className="sf-theme-dropdown">
                    <div className="sf-theme-menu-title">Select Executive Theme</div>
                    {STAFF_THEMES.map((theme) => {
                      const isActive = staffTheme === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          className={`sf-theme-option ${isActive ? "active" : ""}`}
                          onClick={() => changeStaffTheme(theme.id)}
                        >
                          <div className="sf-theme-option-left">
                            <div
                              className="sf-theme-swatch-box"
                              style={{
                                background: theme.color,
                                borderColor: theme.accent,
                              }}
                            >
                              <div style={{ width: 7, height: 7, borderRadius: "50%", background: theme.accent }} />
                            </div>
                            <div>
                              <div className="sf-theme-option-name">{theme.name}</div>
                              <div className="sf-theme-option-desc">{theme.desc}</div>
                            </div>
                          </div>
                          {isActive && <span style={{ color: theme.accent, fontWeight: 800 }}><i className="fa-solid fa-check"></i></span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <button type="button" className="staff-icon-btn" title="Notifications" onClick={() => setActiveNav("notifications")}>
                <Icon name="bell" size={18} />
                <span className="badge-dot" />
              </button>
              <button type="button" className="staff-icon-btn" title="Messages" onClick={() => showToast("Chat window initialized.")}>
                <Icon name="message" size={18} />
              </button>
              <button
                type="button"
                className="staff-create-emp-topbar-btn"
                title="Create New Employee"
                onClick={() => {
                  setCreateEmployeeError("");
                  setCreateEmployeeForm({
                    name: "",
                    username: "",
                    email: "",
                    password: "",
                    role: "Senior Operations Auditor",
                    badge: "Gold Certified Lead",
                  });
                  setShowEmployeePassword(false);
                  setActiveModal("create_employee");
                }}
              >
                <Icon name="userPlus" size={14} sw={2.4} /> + Create Employee
              </button>
              <button type="button" className="staff-quick-btn" onClick={() => { setModalError(""); setActiveModal("quick_add"); }}>
                <Icon name="plus" size={14} sw={2.4} /> Quick Add
              </button>
            </div>
          </header>

          <main style={{ minWidth: 0, flex: 1, transition: "background 0.3s ease" }}>

          {/* OVERVIEW TAB CONTENT */}
          {activeNav === "overview" && (
            <div className="tt-content">

              {/* WELCOME BANNER CARD (TALENTERA BRAND NAVY + GOLD) */}
              <div className="sf-welcome">
                <div className="sf-welcome-row">
                  <div className="sf-welcome-info">
                    <div className="sf-greet">Hello, {String(dashData?.staffProfile?.name || "").trim().split(/\s+/)[0] || "there"}!</div>
                    {(dashData?.staffProfile?.role || dashData?.staffProfile?.badge) && (
                      <div className="sf-meta">
                        {dashData?.staffProfile?.role && <span className="sf-meta-pill">{String(dashData.staffProfile.role).toUpperCase()}</span>}
                        {dashData?.staffProfile?.badge && <span className="sf-day-pill">{String(dashData.staffProfile.badge).toUpperCase()}</span>}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* PARTNER ACADEMY UPLOADS ALERT CARD */}
              <div className="sf-incoming-card">
                <span className="sf-incoming-badge">NEW</span>
                <div className="sf-incoming-title"><Icon name="zap" size={22} sw={2.4} /> {partnerBucket.length} new student{partnerBucket.length !== 1 ? "s" : ""} from your Academy partners</div>
                <div className="sf-incoming-sub">These were just uploaded by partner academies. Review and push them into the verification pipeline (assessment + video + Aadhaar).</div>
                <div className="sf-incoming-list">
                  {partnerBucket.map((item) => (
                    <div key={item.id} className="sf-incoming-item">
                      <div className="sf-mini-avatar" style={{ background: "var(--navy-deep)", color: "var(--gold)" }}>{item.avatar}</div>
                      <div className="sf-incoming-info">
                        <div className="sf-incoming-name">{item.name}</div>
                        <div className="sf-incoming-source">
                          <span className="sf-incoming-source-pill">{item.academy}</span>
                          <span>{item.specialty} · {item.cert} · {item.location} · {item.time}</span>
                        </div>
                      </div>
                      <div className="sf-incoming-actions">
                        <button type="button" className="sf-verify-btn" onClick={() => handlePartnerAction(item.id, "verify")}>
                          <Icon name="zap" size={12} sw={2.2} /> Send to Verify
                        </button>
                        <button type="button" className="sf-skip-btn" onClick={() => handlePartnerAction(item.id, "skip")}>Skip</button>
                      </div>
                    </div>
                  ))}
                  {partnerBucket.length === 0 && (
                    <div style={{ textAlign: "center", color: "#78350F", padding: 12, fontSize: 12, fontWeight: 600 }}>
                      <><i className="fa-solid fa-circle-check" style={{ color: "#10B981", marginRight: 6 }}></i> All academy partner uploads reviewed for today!</>
                    </div>
                  )}
                </div>
              </div>

              {/* 4 TOP KPI CARDS GRID - all real, from dashData.stats
                  (staff.js GET /dashboard), no invented targets/commissions */}
              <div className="tt-kpi-grid">
                {[
                  { title: "Pending Verifications", value: dashData?.stats?.pendingVerifications ?? 0, icon: "user", cls: "tt-kpi-1" },
                  { title: "Active Candidates", value: dashData?.stats?.activeCandidates ?? 0, icon: "clock", cls: "tt-kpi-3" },
                  { title: "Verified Today", value: dashData?.stats?.verifiedToday ?? 0, icon: "shieldCheck", cls: "tt-kpi-2" },
                  { title: "Placed This Month", value: dashData?.stats?.placedThisMonth ?? 0, icon: "award", cls: "tt-kpi-4" },
                ].map((kpi, idx) => (
                  <div key={idx} className="tt-kpi">
                    <div className={`tt-kpi-icon ${kpi.cls}`}><Icon name={kpi.icon} size={18} /></div>
                    <div className="tt-kpi-label">{kpi.title}</div>
                    <div className="tt-kpi-value">{kpi.value}</div>
                  </div>
                ))}
              </div>

              {/* ADMIN MASTER DIRECTORIES JUMP CARDS */}
              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", color: "#64748B", textTransform: "uppercase", marginBottom: 12, fontFamily: "var(--font-mono, monospace)" }}>
                  Admin Master Data Directories
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {[
                    {
                      key: "candidates",
                      icon: "fa-users",
                      count: dashData?.reportsData?.totalCandidates || candidatesList.length || 0,
                      title: "Candidate Acquisition",
                      desc: "Full details across Stages 1–8, Aadhaar, AAPC certs, MCQ test, AI video, and placement track.",
                      badge: `${dashData?.reportsData?.verifiedCandidates ?? 0} VERIFIED`,
                      badgeBg: "#DCFCE7", badgeColor: "#15803D",
                      cta: "Open Candidate Acquisition →",
                      onClick: () => { setActiveNav("dept_candidate_acquisition"); fetchCandidates(candidateSearch, candidateStatusFilter); },
                    },
                    {
                      key: "companies",
                      icon: "fa-building",
                      count: dashData?.reportsData?.totalCompanies || companiesList.length || 0,
                      title: "Company Relations",
                      desc: "Legal entity details, GSTIN, PAN, KYC docs, plans, posted jobs, and applicant pipelines.",
                      badge: `${dashData?.stats?.pendingCompanyKycs ?? 0} PENDING KYC`,
                      badgeBg: "#FEF3C7", badgeColor: "#B45309",
                      cta: "Open Company Relations →",
                      onClick: () => { setActiveNav("dept_company_relations"); fetchCompanies(companySearch, companyKycFilter); },
                    },
                    {
                      key: "academies",
                      icon: "fa-graduation-cap",
                      count: dashData?.reportsData?.totalAcademies || dashData?.stats?.totalAcademies || academiesList.length || 0,
                      title: "All Academies Directory",
                      desc: "Partner academies, student batches, course catalogs, enrolled trainees, and alumni placements.",
                      badge: "PARTNER NETWORK",
                      badgeBg: "#EDE9FE", badgeColor: "#6D28D9",
                      cta: "Browse All Academies →",
                      onClick: () => { setActiveNav("academies"); fetchAcademies(academySearch); },
                    },
                    {
                      key: "colleges",
                      icon: "fa-school",
                      count: dashData?.reportsData?.totalColleges ?? collegesList.length ?? 0,
                      title: "All Colleges Directory",
                      desc: "Partner colleges, placement officers, departments, student strength, MOU status, and campus hiring.",
                      badge: `${dashData?.stats?.pendingColleges ?? 0} PENDING KYC`,
                      badgeBg: "#E0F2FE", badgeColor: "#0369A1",
                      cta: "Browse All Colleges →",
                      onClick: () => { setActiveNav("colleges"); fetchColleges(collegeSearch, collegeStatusFilter); },
                    },
                  ].map((row) => (
                    <div
                      key={row.key}
                      className="sf-dir-row"
                      role="button"
                      tabIndex={0}
                      onClick={row.onClick}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") row.onClick(); }}
                    >
                      <div className="sf-dir-icon"><i className={`fa-solid ${row.icon}`}></i></div>
                      <div className="sf-dir-count">{row.count}</div>
                      <div className="sf-dir-text">
                        <div className="sf-dir-title">{row.title}</div>
                        <div className="sf-dir-desc">{row.desc}</div>
                      </div>
                      <span className="sf-dir-badge" style={{ background: row.badgeBg, color: row.badgeColor }}>{row.badge}</span>
                      <div className="sf-dir-cta">{row.cta}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 2-COLUMN LOWER GRID */}
              <div className="tt-row">

                {/* LEFT COLUMN: Recent Uploads & Activity */}
                <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>

                  {/* MY RECENT UPLOADS TABLE */}
                  <div className="tt-card">
                    <div className="tt-card-head">
                      <div>
                        <div className="tt-card-title">My Recent Uploads</div>
                        <div className="tt-card-sub">Candidates you brought in · Click any to view full pipeline</div>
                      </div>
                      <span className="tt-card-link" onClick={() => showToast("Viewing all candidate uploads.")}>View all →</span>
                    </div>
                    <div className="sf-table-wrap">
                      <table className="sf-table">
                        <thead>
                          <tr>
                            <th>Candidate</th>
                            <th>Source</th>
                            <th>Specialty</th>
                            <th>Stage</th>
                            <th style={{ textAlign: "right" }}>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {recentUploadsList.length === 0 ? (
                            <tr><td colSpan={5} style={{ textAlign: "center", padding: 24, color: "var(--text-muted, #4A5568)" }}>No recent candidate uploads.</td></tr>
                          ) : (
                            recentUploadsList.slice(0, 15).map((row) => (
                              <tr key={row.id}>
                                <td>
                                  <div className="sf-name-cell">
                                    <div className="sf-mini-avatar">{row.avatar}</div>
                                    <div>
                                      <div style={{ fontWeight: 600 }}>{row.name}</div>
                                      <div style={{ fontSize: 11, color: "#94A3B8" }}>{row.timeAgo}</div>
                                    </div>
                                  </div>
                                </td>
                                <td style={{ color: "var(--text-muted)" }}>{row.source}</td>
                                <td>{row.specialty}</td>
                                <td><span className="sf-stage-pill" style={{ background: row.stageBg, color: row.stageColor }}>{row.stage}</span></td>
                                <td style={{ textAlign: "right" }}>
                                  {row.kind === "lead" ? (
                                    <span style={{ fontSize: 11, color: "#64748B", fontWeight: 600 }}>Awaiting signup</span>
                                  ) : row.verified ? (
                                    <span style={{ fontSize: 12, color: "#15803D", fontWeight: 700 }}>Verified ✓</span>
                                  ) : row.pushed ? (
                                    <span style={{ fontSize: 12, color: "#6D28D9", fontWeight: 700 }}>Pushed ✓</span>
                                  ) : (
                                    <button
                                      type="button"
                                      className="sf-action-btn outline"
                                      disabled={pushingIds.includes(row.id)}
                                      onClick={() => pushToVerification([row.id])}
                                    >
                                      {pushingIds.includes(row.id) ? "Pushing…" : "Push →"}
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* RECENT ACTIVITY FEED */}
                  <div className="tt-card">
                    <div className="tt-card-head">
                      <div>
                        <div className="tt-card-title">Recent Activity</div>
                        <div className="tt-card-sub">Live feed · Your candidates and companies</div>
                      </div>
                    </div>
                    <div style={{ padding: "4px 22px 18px" }}>
                      {activityEntries.length === 0 ? (
                        <div style={{ textAlign: "center", color: "var(--text-muted, #4A5568)", fontSize: 12, padding: "12px 0" }}>
                          No staff activity recorded yet.
                        </div>
                      ) : (
                        activityEntries.slice(0, 5).map((act) => (
                          <div key={act._id} className="sf-feed-item">
                            <div className="sf-feed-icon" style={{ background: "rgba(229,168,46,0.15)", color: "#B47E0E" }}>●</div>
                            <div className="sf-feed-info">
                              <div className="sf-feed-text">{act.staffName ? `${act.staffName}: ` : ""}{act.summary}</div>
                              <div className="sf-feed-time">{new Date(act.createdAt).toLocaleString()}</div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                </div>

                {/* RIGHT COLUMN: Today's Tasks & Leaderboard */}
                <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>

                  {/* TODAY'S TASKS CARD */}
                  <div className="tt-card">
                    <div className="tt-card-head">
                      <div>
                        <div className="tt-card-title">Today's Tasks</div>
                        <div className="tt-card-sub">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })}</div>
                      </div>
                    </div>
                    <div style={{ padding: "4px 22px 18px" }}>
                      {todayTasksList.length === 0 && autoTasks.length === 0 && (
                        <div style={{ padding: "18px 0", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>No pending tasks.</div>
                      )}
                      {autoTasks.map((task) => {
                        const pillCls = task.priority === "HIGH" ? "sf-task-p1" : task.priority === "MED" ? "sf-task-p2" : "sf-task-p3";
                        return (
                          <div key={task.id} className="sf-task" style={{ cursor: "pointer" }} onClick={() => setActiveNav(task.nav)}>
                            <div className="sf-task-time">Auto</div>
                            <div className="sf-task-info">
                              <div className="sf-task-title">{task.title}</div>
                              <div className="sf-task-meta">{task.detail}</div>
                            </div>
                            <span className={`sf-task-pill ${pillCls}`}>{task.priority === "HIGH" ? "High" : task.priority === "MED" ? "Med" : "Low"}</span>
                          </div>
                        );
                      })}
                      {todayTasksList.map((task) => {
                        const pillCls = task.priority === "HIGH" ? "sf-task-p1" : task.priority === "MED" ? "sf-task-p2" : "sf-task-p3";
                        return (
                          <div key={task.id} className="sf-task" style={{ opacity: task.completed ? 0.5 : 1 }} onClick={() => toggleTaskCompletion(task.id)}>
                            <div className="sf-task-time">{task.time}</div>
                            <div className="sf-task-info">
                              <div className={`sf-task-title${task.completed ? " done" : ""}`}>{task.title}</div>
                              <div className="sf-task-meta">{task.detail}</div>
                            </div>
                            <span className={`sf-task-pill ${pillCls}`}>{task.priority === "HIGH" ? "High" : task.priority === "MED" ? "Med" : "Low"}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                </div>

              </div>

            </div>
          )}

          {/* =========================================================================
              TAB MODULE: CANDIDATE ACQUISITION (ALL CANDIDATE DETAILS & PIPELINE)
             ========================================================================= */}
          {/* Per-department notifications, shown at the top of every department dashboard */}
          {activeNav.startsWith("dept_") && DEPARTMENTS[activeNav] && renderDeptNotifs(activeNav)}

          {(activeNav === "candidates" || activeNav === "dept_candidate_acquisition") && (() => {
            const filteredCandidates = candidatesList.filter((c) => {
              const m = c.applicationMetrics || {};
              // Standard dropdown status filter
              if (candidateStatusFilter === "verified" && !c.isVerified) return false;
              if (candidateStatusFilter === "pending" && c.isVerified) return false;
              if (candidateStatusFilter === "assessment" && (!c.completedStages || !c.completedStages.includes(4))) return false;
              if (candidateStatusFilter === "has_applications" && (c.applicationsCount || m.total || 0) === 0) return false;
              if (candidateStatusFilter === "shortlisted" && (m.shortlisted || 0) === 0) return false;
              if (candidateStatusFilter === "interviewing" && (m.interviewing || 0) === 0) return false;
              if (candidateStatusFilter === "hired" && (m.hired || 0) === 0) return false;

              // Quick chip filter
              if (candidateQuickFilter === "verified" && !c.isVerified) return false;
              if (candidateQuickFilter === "assessment" && (!c.completedStages?.includes(4) && !c.stage4?.score)) return false;
              if (candidateQuickFilter === "aadhaar" && !(c.aadhaarVerified || c.stage1?.aadhaarVerified)) return false;
              if (candidateQuickFilter === "pending_audit" && c.isVerified) return false;
              if (candidateQuickFilter === "hired" && (m.hired || 0) === 0) return false;
              if (candidateQuickFilter === "high_score") {
                const sc = Number(c.stage4?.score || c.stage4?.foundationScore || 0);
                if (sc < 75) return false;
              }

              // Text search across all fields
              if (candidateSearch && candidateSearch.trim()) {
                const q = candidateSearch.trim().toLowerCase();
                const nameMatch = (c.fullName || "").toLowerCase().includes(q);
                const emailMatch = (c.email || "").toLowerCase().includes(q);
                const mobileMatch = (c.mobile || "").toLowerCase().includes(q);
                const academyMatch = (c.stage2?.academyName || "").toLowerCase().includes(q);
                const roleMatch = (c.currentRole || "").toLowerCase().includes(q);
                const cityMatch = (c.city || c.stage1?.city || "").toLowerCase().includes(q);
                const qd = q.replace(/\D/g, "");
                const mobileDigitMatch = qd.length >= 4 && [c.mobile, c.stage1?.mobile].filter(Boolean).some((v) => String(v).replace(/\D/g, "").includes(qd));
                if (!nameMatch && !emailMatch && !mobileMatch && !mobileDigitMatch && !academyMatch && !roleMatch && !cityMatch) return false;
              }

              // Contact number / email lookup (digits-only match for phone numbers, so +91 / spaces / dashes don't matter)
              if (candidateContactSearch && candidateContactSearch.trim()) {
                const raw = candidateContactSearch.trim().toLowerCase();
                const qDigits = raw.replace(/\D/g, "");
                const emails = [c.email, c.stage1?.email].filter(Boolean).map((v) => String(v).toLowerCase());
                const phones = [c.mobile, c.stage1?.mobile, c.stage1?.alternateMobile, c.stage1?.whatsapp].filter(Boolean).map((v) => String(v).replace(/\D/g, ""));
                const isEmailQuery = raw.includes("@") || /[a-z]/.test(raw);
                const hit = isEmailQuery
                  ? emails.some((e) => e.includes(raw))
                  : qDigits.length > 0 && phones.some((ph) => ph.includes(qDigits) || (qDigits.length >= 10 && ph.endsWith(qDigits.slice(-10))));
                if (!hit) return false;
              }

              // Domain filter (stage 2 training domain)
              if (candidateDomainFilter !== "all") {
                const dom = (c.stage2?.domain || c.stage1?.domain || "").toLowerCase();
                if (dom !== candidateDomainFilter.toLowerCase()) return false;
              }

              // Experience filter (Fresher / Experienced)
              if (candidateExpFilter !== "all") {
                const exp = String(c.stage1?.experience || c.experience || "").toLowerCase();
                if (candidateExpFilter === "fresher" && exp !== "fresher") return false;
                if (candidateExpFilter === "experienced" && exp !== "experienced") return false;
              }

              // Certification filter
              if (candidateCertFilter !== "all") {
                const certStr = (c.cert || c.stage3?.certName || c.stage3?.certCode || c.stage3?.certificationName || c.certification || "").toLowerCase();
                const hasCert = c.completedStages?.includes(3) || (certStr !== "" && certStr !== "—" && !certStr.includes("non") && !certStr.includes("pending") && !certStr.includes("none"));
                if (candidateCertFilter === "certified") {
                  if (!hasCert) return false;
                } else if (candidateCertFilter === "non_certified") {
                  if (hasCert) return false;
                } else {
                  if (!certStr.includes(candidateCertFilter.toLowerCase())) return false;
                }
              }

              // Job Readiness filter
              if (candidateReadinessFilter !== "all") {
                const rStatus = (c.verificationReadiness?.readinessStatus || "").toUpperCase();
                const isHired = (m.hired || 0) > 0 || c.stage8?.placementStatus?.toLowerCase().includes("placed");
                const isInterviewReady = rStatus === "INTERVIEW_READY" || c.isVerified || (c.completedStages?.length >= 6) || (m.shortlisted || 0) > 0 || (m.interviewing || 0) > 0;
                const isAssessmentPending = rStatus === "ASSESSMENT_PENDING" || (!c.completedStages?.includes(4) && !c.stage4?.score);
                const isInProgress = rStatus === "TRAINING_IN_PROGRESS" || rStatus === "VERIFICATION_PENDING" || (c.completedStages?.length >= 2 && c.completedStages?.length < 6);
                const isEarly = rStatus === "ENROLLED" || !c.completedStages || c.completedStages.length < 2;

                if (candidateReadinessFilter === "interview_ready" && (!isInterviewReady || isHired)) return false;
                if (candidateReadinessFilter === "in_progress" && (!isInProgress || isHired)) return false;
                if (candidateReadinessFilter === "assessment_pending" && (!isAssessmentPending || isHired)) return false;
                if (candidateReadinessFilter === "early_onboarding" && (!isEarly || isHired)) return false;
                if (candidateReadinessFilter === "placed" && !isHired) return false;
              }

              return true;
            });

            const domainOptions = Array.from(new Set(candidatesList.map((c) => c.stage2?.domain || c.stage1?.domain).filter(Boolean))).sort();
            const verifiedTotal = candidatesList.filter((c) => c.isVerified).length;
            const aadhaarTotal = candidatesList.filter((c) => c.aadhaarVerified || c.stage1?.aadhaarVerified).length;
            const inAssessmentTotal = candidatesList.filter((c) => (c.completedStages?.includes(4) || c.stage4?.score) && !c.isVerified).length;
            const pendingTotal = candidatesList.filter((c) => !c.isVerified).length;
            const pendingAuditTotal = candidatesList.filter((c) => (c.completedStages?.length >= 6 || c.aadhaarVerified) && !c.isVerified).length;
            const totalShortlistedSum = candidatesList.reduce((sum, c) => sum + (c.applicationMetrics?.shortlisted || 0), 0);
            const totalInterviewingSum = candidatesList.reduce((sum, c) => sum + (c.applicationMetrics?.interviewing || 0), 0);
            const totalHiredSum = candidatesList.reduce((sum, c) => sum + (c.applicationMetrics?.hired || 0), 0);

            return (
              <div className="tt-content">
                {/* EXECUTIVE HERO BANNER */}
                <div className="sf-premium-hero">
                  <div className="sf-hero-top-row">
                    <div>
                      <div className="sf-hero-badge-capsule">
                        <span className="sf-hero-pulse" />
                        <span>Candidate Acquisition &amp; Verification Pipeline</span>
                      </div>
                      <h1 className="sf-hero-title" style={{ color: "#ffffff" }}>Candidate Acquisition HQ</h1>
                      <p className="sf-hero-desc" style={{ color: "rgba(255, 255, 255, 0.92)" }}>
                        Sources talent from partner academies, colleges, and referrals. Audits and orchestrates candidate profiles across all 8 verification stages: Aadhaar KYC, AAPC certifications, proctored MCQ &amp; AI video assessments, and corporate placement matching.
                      </p>
                    </div>
                    <div className="sf-hero-actions">
                      <button
                        type="button"
                        className="sf-hero-btn glass"
                        onClick={() => exportCandidatesCSV(filteredCandidates)}
                        title="Export current candidate roster to CSV"
                      >
                        <Icon name="download" size={14} /> Export CSV ({filteredCandidates.length})
                      </button>
                      <button
                        type="button"
                        className="sf-hero-btn primary"
                        onClick={() => fetchCandidates(candidateSearch, candidateStatusFilter)}
                        disabled={candidatesLoading}
                      >
                        {candidatesLoading ? "Refreshing..." : <><i className="fa-solid fa-arrows-rotate" style={{ marginRight: 6 }}></i> Refresh Directory</>}
                      </button>
                    </div>
                  </div>
                </div>

                {/* BENTO KPI METRICS FUNNEL (5 INTERACTIVE TILES) */}
                <div className="sf-funnel-grid">
                  <div className="sf-bento-kpi">
                    <div className="sf-bento-kpi-top">
                      <div className="sf-bento-kpi-icon"><Icon name="user" size={18} /></div>
                      <span className="sf-bento-kpi-badge" style={{ background: "rgba(10,31,61,0.08)", color: "var(--st-text-heading, #0A1F3D)" }}>TOTAL SOURCED</span>
                    </div>
                    <div>
                      <div className="sf-bento-kpi-val">{candidatesList.length}</div>
                      <div className="sf-bento-kpi-label">Talent Pool</div>
                      <div className="sf-bento-kpi-sub">Across all partner academies &amp; colleges</div>
                    </div>
                  </div>

                  <div className="sf-bento-kpi">
                    <div className="sf-bento-kpi-top">
                      <div className="sf-bento-kpi-icon" style={{ background: "rgba(34,197,94,0.12)", color: "#15803D" }}><Icon name="shieldCheck" size={18} /></div>
                      <span className="sf-bento-kpi-badge" style={{ background: "#DCFCE7", color: "#15803D" }}>STAGE 1 GOV KYC</span>
                    </div>
                    <div>
                      <div className="sf-bento-kpi-val">{aadhaarTotal}</div>
                      <div className="sf-bento-kpi-label">Aadhaar Identity KYC</div>
                      <div className="sf-bento-kpi-sub">{candidatesList.length > 0 ? Math.round((aadhaarTotal / candidatesList.length) * 100) : 0}% profiles identity cleared</div>
                    </div>
                  </div>

                  <div className="sf-bento-kpi">
                    <div className="sf-bento-kpi-top">
                      <div className="sf-bento-kpi-icon" style={{ background: "rgba(59,130,246,0.12)", color: "#2563EB" }}><Icon name="chartBar" size={18} /></div>
                      <span className="sf-bento-kpi-badge" style={{ background: "#EFF6FF", color: "#2563EB" }}>STAGES 4 &amp; 5</span>
                    </div>
                    <div>
                      <div className="sf-bento-kpi-val">{inAssessmentTotal}</div>
                      <div className="sf-bento-kpi-label">Assessment Passed</div>
                      <div className="sf-bento-kpi-sub">MCQ tested &amp; AI video evaluated</div>
                    </div>
                  </div>

                  <div className="sf-bento-kpi">
                    <div className="sf-bento-kpi-top">
                      <div className="sf-bento-kpi-icon" style={{ background: "rgba(250,177,47,0.15)", color: "#B45309" }}><Icon name="award" size={18} /></div>
                      <span className="sf-bento-kpi-badge" style={{ background: "#FEF3C7", color: "#B45309" }}>STAGE 8 AUDIT</span>
                    </div>
                    <div>
                      <div className="sf-bento-kpi-val">{verifiedTotal}</div>
                      <div className="sf-bento-kpi-label">Gold Verified Talent</div>
                      <div className="sf-bento-kpi-sub">Complete 7-stage verified profiles</div>
                    </div>
                  </div>

                  <div className="sf-bento-kpi">
                    <div className="sf-bento-kpi-top">
                      <div className="sf-bento-kpi-icon" style={{ background: "rgba(168,85,247,0.12)", color: "#7C3AED" }}><Icon name="trendingUp" size={18} /></div>
                      <span className="sf-bento-kpi-badge" style={{ background: "#FAF5FF", color: "#7C3AED" }}>PLACEMENTS</span>
                    </div>
                    <div>
                      <div className="sf-bento-kpi-val">{totalHiredSum}</div>
                      <div className="sf-bento-kpi-label">Placed This Season</div>
                      <div className="sf-bento-kpi-sub">{totalInterviewingSum} currently in final interviews</div>
                    </div>
                  </div>
                </div>

                {/* UNIFIED CONTROL TOOLBAR: SEARCH + STATUS + VIEW TOGGLE + QUICK CHIPS */}
                <div className="sf-control-toolbar">
                  <div className="sf-toolbar-row-main">
                    <div className="sf-search-input-wrap">
                      <Icon name="search" size={16} />
                      <input
                        type="text"
                        placeholder="Search by name, academy, role, city..."
                        value={candidateSearch}
                        onChange={(e) => setCandidateSearch(e.target.value)}
                      />
                      {candidateSearch && (
                        <button
                          type="button"
                          className="sf-clear-btn"
                          onClick={() => setCandidateSearch("")}
                          title="Clear search"
                        >
                          <i className="fa-solid fa-xmark"></i>
                        </button>
                      )}
                    </div>

                    <div className="sf-search-input-wrap">
                      <Icon name="search" size={16} />
                      <input
                        type="text"
                        placeholder="Find by contact number or email..."
                        aria-label="Contact number or email"
                        value={candidateContactSearch}
                        onChange={(e) => setCandidateContactSearch(e.target.value)}
                      />
                      {candidateContactSearch && (
                        <button type="button" className="sf-clear-btn" onClick={() => setCandidateContactSearch("")} title="Clear">
                          <i className="fa-solid fa-xmark"></i>
                        </button>
                      )}
                    </div>

                    <select
                      className="staff-filter-select"
                      aria-label="Domain Filter"
                      value={candidateDomainFilter}
                      onChange={(e) => setCandidateDomainFilter(e.target.value)}
                    >
                      <option value="all">Domain: All</option>
                      {domainOptions.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>

                    <select
                      className="staff-filter-select"
                      aria-label="Experience Filter"
                      value={candidateExpFilter}
                      onChange={(e) => setCandidateExpFilter(e.target.value)}
                    >
                      <option value="all">Experience: All</option>
                      <option value="fresher">Fresher</option>
                      <option value="experienced">Experienced</option>
                    </select>

                    <select
                      className="staff-filter-select"
                      value={candidateStatusFilter}
                      onChange={(e) => setCandidateStatusFilter(e.target.value)}
                    >
                      <option value="all">All Statuses ({candidatesList.length})</option>
                      <option value="verified">Fully Verified ({verifiedTotal})</option>
                      <option value="assessment">In Assessment ({inAssessmentTotal})</option>
                      <option value="pending">Pending Verification ({pendingTotal})</option>
                      <option value="has_applications">Has Applied Jobs ({candidatesList.filter(c => (c.applicationsCount || c.applicationMetrics?.total || 0) > 0).length})</option>
                      <option value="shortlisted">Shortlisted Candidates ({totalShortlistedSum})</option>
                      <option value="interviewing">Interviewing ({totalInterviewingSum})</option>
                      <option value="hired">Hired Candidates ({totalHiredSum})</option>
                    </select>

                    <select
                      className="staff-filter-select"
                      aria-label="Certification Filter"
                      value={candidateCertFilter}
                      onChange={(e) => setCandidateCertFilter(e.target.value)}
                    >
                      <option value="all">Certification: All</option>
                      <option value="certified">Certified (AAPC/AHIMA)</option>
                      <option value="non_certified">Non-Certified / Pursuing</option>
                      <option value="cpc">CPC / CPC-A</option>
                      <option value="ccs">CCS / CCS-P</option>
                      <option value="crc">CRC (Risk Adjustment)</option>
                      <option value="cic">CIC / COC</option>
                      <option value="cpb">CPB (Billing)</option>
                    </select>

                    <select
                      className="staff-filter-select"
                      aria-label="Job Readiness Filter"
                      value={candidateReadinessFilter}
                      onChange={(e) => setCandidateReadinessFilter(e.target.value)}
                    >
                      <option value="all">Job Readiness: All</option>
                      <option value="interview_ready">Interview Ready (Gold / 80%+)</option>
                      <option value="in_progress">In Training / In Progress</option>
                      <option value="assessment_pending">Assessment Pending</option>
                      <option value="early_onboarding">Early Onboarding (&lt; 25%)</option>
                      <option value="placed">Placed &amp; Hired</option>
                    </select>

                    {/* VIEW TOGGLE */}
                    <div className="sf-view-toggle">
                      <button
                        type="button"
                        className={`sf-view-btn ${candidateView === "table" ? "active" : ""}`}
                        onClick={() => setCandidateView("table")}
                        title="Table View"
                      >
                        <Icon name="checklist" size={14} /> Table
                      </button>
                      <button
                        type="button"
                        className={`sf-view-btn ${candidateView === "pipeline" ? "active" : ""}`}
                        onClick={() => setCandidateView("pipeline")}
                        title="Pipeline Funnel (Kanban)"
                      >
                        <Icon name="columns" size={14} /> Pipeline
                      </button>
                      <button
                        type="button"
                        className={`sf-view-btn ${candidateView === "grid" ? "active" : ""}`}
                        onClick={() => setCandidateView("grid")}
                        title="Showcase Cards Grid"
                      >
                        <Icon name="grid" size={14} /> Cards
                      </button>
                    </div>
                  </div>

                  {/* QUICK FILTER CHIPS */}
                  <div className="sf-quick-chips-row">
                    <span style={{ fontSize: 11, fontWeight: 700, color: "var(--st-text-muted, #64748B)", textTransform: "uppercase", letterSpacing: "0.05em", marginRight: 4 }}>
                      Quick Filter:
                    </span>
                    <button
                      type="button"
                      className={`sf-chip-btn ${candidateQuickFilter === "all" ? "active" : ""}`}
                      onClick={() => setCandidateQuickFilter("all")}
                    >
                      All ({candidatesList.length})
                    </button>
                    <button
                      type="button"
                      className={`sf-chip-btn ${candidateQuickFilter === "verified" ? "active" : ""}`}
                      onClick={() => setCandidateQuickFilter("verified")}
                    >
                      <><i className="fa-solid fa-circle-check" style={{ color: "#10B981", marginRight: 5 }}></i> Verified (Gold) ({verifiedTotal})</>
                    </button>
                    <button
                      type="button"
                      className={`sf-chip-btn ${candidateQuickFilter === "assessment" ? "active" : ""}`}
                      onClick={() => setCandidateQuickFilter("assessment")}
                    >
                      <><i className="fa-solid fa-chart-simple" style={{ color: "#2563EB", marginRight: 5 }}></i> In Assessment ({inAssessmentTotal})</>
                    </button>
                    <button
                      type="button"
                      className={`sf-chip-btn ${candidateQuickFilter === "aadhaar" ? "active" : ""}`}
                      onClick={() => setCandidateQuickFilter("aadhaar")}
                    >
                      <><i className="fa-solid fa-shield-halved" style={{ color: "#059669", marginRight: 5 }}></i> Aadhaar Verified ({aadhaarTotal})</>
                    </button>
                    <button
                      type="button"
                      className={`sf-chip-btn ${candidateQuickFilter === "pending_audit" ? "active" : ""}`}
                      onClick={() => setCandidateQuickFilter("pending_audit")}
                    >
                      <SvgIcon name="hourglass" gap />Awaiting Audit ({pendingAuditTotal})
                    </button>
                    <button
                      type="button"
                      className={`sf-chip-btn ${candidateQuickFilter === "hired" ? "active" : ""}`}
                      onClick={() => setCandidateQuickFilter("hired")}
                    >
                      <><i className="fa-solid fa-award" style={{ color: "#10B981", marginRight: 5 }}></i> Placed ({totalHiredSum})</>
                    </button>
                    <button
                      type="button"
                      className={`sf-chip-btn ${candidateQuickFilter === "high_score" ? "active" : ""}`}
                      onClick={() => setCandidateQuickFilter("high_score")}
                    >
                      <SvgIcon name="star" gap />High Scorers (≥75%)
                    </button>
                  </div>
                </div>

                {/* VIEW 1: EXECUTIVE TABLE VIEW */}
                {candidateView === "table" && (
                  <div className="tt-card" style={{ padding: 0, overflow: "hidden" }}>
                    <div className="sf-table-wrap">
                      <table className="sf-table">
                        <thead>
                          <tr>
                            <th>Candidate Profile</th>
                            <th>Identity &amp; Aadhaar</th>
                            <th>Partner Academy</th>
                            <th>Specialty / Role</th>
                            <th>7-Stage Progress</th>
                            <th>Proctored Score</th>
                            <th>Job Pipeline</th>
                            <th>Status</th>
                            <th style={{ textAlign: "right" }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCandidates.map((c) => {
                            const initials = (c.fullName || "CD")
                              .split(" ")
                              .map((w) => w[0])
                              .slice(0, 2)
                              .join("")
                              .toUpperCase();
                            const stages = c.displayStages || c.completedStages || [];
                            const score = c.stage4?.score || c.stage4?.foundationScore || null;
                            const m = c.applicationMetrics || {
                              total: c.applicationsCount || 0,
                              applied: 0,
                              shortlisted: 0,
                              interviewing: 0,
                              offered: 0,
                              hired: 0,
                              rejected: 0,
                            };
                            const isAadhaarDone = Boolean(c.aadhaarVerified || c.stage1?.aadhaarVerified);

                            return (
                              <tr key={c._id || c.id}>
                                <td>
                                  <div className="sf-name-cell">
                                    <div
                                      className="sf-mini-avatar"
                                      style={{
                                        background: c.isVerified ? "#DCFCE7" : "var(--st-accent-subtle, #F1F5F9)",
                                        color: c.isVerified ? "#15803D" : "var(--st-text-heading, #0A1F3D)",
                                        fontWeight: 800,
                                        border: `1.5px solid ${c.isVerified ? "#86EFAC" : "var(--st-accent-border, #E2E8F0)"}`,
                                      }}
                                    >
                                      {initials}
                                    </div>
                                    <div>
                                      <div
                                        style={{ fontWeight: 800, color: "var(--st-text-heading, #0A1F3D)", fontSize: 13, cursor: "pointer" }}
                                        onClick={() => openCandidateDetail(c, "identity")}
                                        title="Click to view dossier"
                                      >
                                        {c.fullName}
                                      </div>
                                      <div style={{ fontSize: 11, color: "var(--st-text-muted, #64748B)" }}>{c.email}</div>
                                      {c.mobile && (
                                        <div style={{ fontSize: 10.5, color: "var(--st-text-muted, #94A3B8)", display: "flex", alignItems: "center", gap: 4 }}>
                                          <span><i className="fa-solid fa-phone" style={{ marginRight: 5 }}></i> {c.mobile}</span>
                                          <button
                                            type="button"
                                            className="sf-copy-chip"
                                            onClick={() => copyToClipboard(c.mobile, "Mobile number")}
                                            title="Copy phone"
                                          >
                                            copy
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                    <span
                                      style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 4,
                                        fontSize: 10.5,
                                        fontWeight: 800,
                                        color: isAadhaarDone ? "#15803D" : "#B45309",
                                        background: isAadhaarDone ? "#DCFCE7" : "#FEF3C7",
                                        padding: "2px 8px",
                                        borderRadius: 6,
                                        width: "fit-content",
                                      }}
                                    >
                                      {isAadhaarDone ? <><i className="fa-solid fa-check" style={{ color: "#10B981", marginRight: 4 }}></i> Aadhaar Verified</> : <><i className="fa-solid fa-hourglass-half" style={{ color: "#F59E0B", marginRight: 4 }}></i> Aadhaar Pending</>}
                                    </span>
                                    <span style={{ fontSize: 11, color: "var(--st-text-muted, #64748B)" }}>
                                      <><i className="fa-solid fa-location-dot" style={{ marginRight: 4 }}></i> {c.city || c.stage1?.city || "India"} {c.experience || c.stage1?.experience ? `· ${c.experience || c.stage1?.experience} yrs exp` : ""}</>
                                    </span>
                                  </div>
                                </td>
                                <td>
                                  <div style={{ fontWeight: 700, color: "var(--st-text-heading, #0A1F3D)", fontSize: 12 }}>
                                    {c.stage2?.academyName || "Independent Trainee"}
                                  </div>
                                  <div style={{ fontSize: 10.5, color: "var(--st-text-muted, #64748B)" }}>
                                    {c.stage2?.batch || c.stage2?.courseName || "Medical Coding Trainee"}
                                  </div>
                                </td>
                                <td>
                                  <span
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 700,
                                      color: "var(--st-text-heading, #0A1F3D)",
                                      background: "var(--st-table-header-bg, #F8FAFC)",
                                      border: "1px solid var(--st-border-card, #E2E8F0)",
                                      padding: "3px 8px",
                                      borderRadius: 6,
                                      display: "inline-block",
                                    }}
                                  >
                                    {c.currentRole || c.stage1?.currentRole || "Medical Coder"}
                                  </span>
                                </td>
                                <td>
                                  <div>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                                      <span style={{ fontSize: 11, fontWeight: 800, color: c.isVerified ? "#15803D" : "var(--st-text-heading, #0A1F3D)" }}>
                                        Stage {stages.length}/8
                                      </span>
                                      <span style={{ fontSize: 10, color: "var(--st-text-muted, #64748B)" }}>({c.stageProgressPct || Math.round((stages.length / 8) * 100)}%)</span>
                                    </div>
                                    <div className="staff-stages-bar">
                                      {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => {
                                        const isDone = stages.includes(s);
                                        return (
                                          <div
                                            key={s}
                                            className="staff-stage-dot"
                                            title={`Stage ${s}`}
                                            style={{
                                              background: isDone ? "#DCFCE7" : "var(--st-table-header-bg, #F1F5F9)",
                                              color: isDone ? "#15803D" : "var(--st-text-muted, #94A3B8)",
                                              border: `1px solid ${isDone ? "#86EFAC" : "var(--st-border-card, #E2E8F0)"}`,
                                            }}
                                          >
                                            {s}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  {score !== null || c.stage5?.mockScore !== undefined || c.stage5?.integrityScore !== undefined ? (
                                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                      {score !== null && (
                                        <span
                                          style={{
                                            fontSize: 11,
                                            fontWeight: 800,
                                            padding: "3px 8px",
                                            borderRadius: 6,
                                            background: Number(score) >= 70 ? "#DCFCE7" : "#FEE2E2",
                                            color: Number(score) >= 70 ? "#15803D" : "#B91C1C",
                                          }}
                                        >
                                          {score}% MCQ
                                        </span>
                                      )}
                                      {c.stage5?.aiScore && (
                                        <span style={{ fontSize: 11, fontWeight: 800, padding: "3px 8px", borderRadius: 6, background: "#EDE9FE", color: "#6D28D9" }}>
                                          {c.stage5.aiScore}% Video
                                        </span>
                                      )}
                                      {c.stage5?.mockScore !== undefined && c.stage5?.mockScore !== null && (
                                        <span style={{ fontSize: 11, fontWeight: 800, padding: "3px 8px", borderRadius: 6, background: "#E0F2FE", color: "#0369A1" }}>
                                          {c.stage5.mockScore}% Mock
                                        </span>
                                      )}
                                      {c.stage5?.integrityScore !== undefined && c.stage5?.integrityScore !== null && (
                                        <span
                                          style={{
                                            fontSize: 10.5,
                                            fontWeight: 800,
                                            padding: "2px 7px",
                                            borderRadius: 6,
                                            background: c.stage5.integrityScore >= 80 ? "rgba(16, 185, 129, 0.15)" : c.stage5.integrityScore >= 50 ? "rgba(245, 158, 11, 0.15)" : "rgba(239, 68, 68, 0.15)",
                                            color: c.stage5.integrityScore >= 80 ? "#059669" : c.stage5.integrityScore >= 50 ? "#D97706" : "#DC2626",
                                            border: `1px solid ${c.stage5.integrityScore >= 80 ? "rgba(16, 185, 129, 0.3)" : c.stage5.integrityScore >= 50 ? "rgba(245, 158, 11, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: 3,
                                          }}
                                          title="AI Proctoring Integrity Score"
                                        >
                                          <Icon name="shield" size={10} />
                                          {c.stage5.integrityScore}% Integrity
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span style={{ fontSize: 11, color: "var(--st-text-muted, #94A3B8)" }}>Not tested</span>
                                  )}
                                </td>
                                <td>
                                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                                      <span style={{ fontSize: 12, fontWeight: 800, color: "var(--st-text-heading, #0A1F3D)" }}>
                                        {m.total} Job{m.total !== 1 ? "s" : ""}
                                      </span>
                                      {m.hired > 0 && (
                                        <span style={{ fontSize: 10, fontWeight: 800, background: "#DCFCE7", color: "#15803D", padding: "1px 6px", borderRadius: 4 }}>
                                          <><i className="fa-solid fa-award" style={{ color: "#10B981", marginRight: 4 }}></i> {m.hired} Hired</>
                                        </span>
                                      )}
                                      {m.offered > 0 && (
                                        <span style={{ fontSize: 10, fontWeight: 800, background: "#FEF3C7", color: "#B45309", padding: "1px 6px", borderRadius: 4 }}>
                                          <><i className="fa-solid fa-scroll" style={{ color: "#F59E0B", marginRight: 4 }}></i> {m.offered} Offered</>
                                        </span>
                                      )}
                                    </div>
                                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", fontSize: 10 }}>
                                      <span style={{ color: "#2563EB", fontWeight: 700 }}>{m.applied || 0} applied</span>
                                      <span style={{ color: "var(--st-text-muted, #94A3B8)" }}>·</span>
                                      <span style={{ color: "#7C3AED", fontWeight: 700 }}>{m.shortlisted || 0} shortlisted</span>
                                      <span style={{ color: "var(--st-text-muted, #94A3B8)" }}>·</span>
                                      <span style={{ color: "#0D9488", fontWeight: 700 }}>{m.interviewing || 0} interviewing</span>
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <span
                                    className="sf-stage-pill"
                                    style={{
                                      background: c.isVerified ? "#DCFCE7" : stages.length >= 4 ? "#FEF3C7" : "var(--st-table-header-bg, #F1F5F9)",
                                      color: c.isVerified ? "#15803D" : stages.length >= 4 ? "#B45309" : "var(--st-text-muted, #475569)",
                                      fontWeight: 800,
                                    }}
                                  >
                                    {c.isVerified ? "VERIFIED" : stages.length >= 4 ? "IN ASSESSMENT" : "PENDING"}
                                  </span>
                                </td>
                                <td style={{ textAlign: "right" }}>
                                  <div className="sf-action-btn-group">
                                    <button
                                      type="button"
                                      className="sf-action-btn gold"
                                      onClick={() => openCandidateDetail(c, "identity")}
                                      title="View candidate dossier & identity verification"
                                    >
                                      Dossier ↗
                                    </button>
                                    <button
                                      type="button"
                                      className="sf-action-btn blue"
                                      onClick={() => openCandidateDetail(c, "placement")}
                                      title="View all jobs applied, shortlisted, interviews and hiring"
                                    >
                                      <><i className="fa-solid fa-briefcase" style={{ color: "#2563EB", marginRight: 4 }}></i> Jobs ({m.total})</>
                                    </button>
                                    {c.isVerified ? (
                                      <button
                                        type="button"
                                        className="sf-action-btn green"
                                        onClick={() => openCandidateDetail(c, "stages")}
                                        title="Candidate is Gold Verified"
                                      >
                                        <><i className="fa-solid fa-check" style={{ color: "#10B981", marginRight: 4 }}></i> Verified</>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        className="sf-action-btn amber"
                                        disabled={processingId === c._id}
                                        onClick={() => handleVerifyCandidate(c._id, "verify")}
                                        title="Verify candidate"
                                      >
                                        <><i className="fa-solid fa-check" style={{ marginRight: 4 }}></i> Verify</>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="sf-action-btn"
                                      style={{ background: "#EDE9FE", color: "#6D28D9", border: "1px solid #DDD6FE", fontWeight: 700 }}
                                      onClick={() => {
                                        setResetPasswordCandidate(c);
                                        setNewCandidatePasswordForReset("");
                                        setResetCandidatePasswordError("");
                                        setShowCandidatePassword(false);
                                        setActiveModal("reset_candidate_password");
                                      }}
                                      title={`Reset login password for ${c.fullName || c.email}`}
                                    >
                                      <><i className="fa-solid fa-key" style={{ marginRight: 4 }}></i> Reset PW</>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                          {filteredCandidates.length === 0 && (
                            <tr>
                              <td colSpan={9} style={{ textAlign: "center", padding: "48px 20px", color: "var(--st-text-muted, #64748B)" }}>
                                <div style={{ fontSize: 28, marginBottom: 8, color: "#94A3B8" }}><i className="fa-solid fa-magnifying-glass"></i></div>
                                <div style={{ fontWeight: 800, color: "var(--st-text-heading, #0A1F3D)", fontSize: 15 }}>No candidates found</div>
                                <div style={{ fontSize: 12, marginTop: 4 }}>Try clearing search keywords or status filters.</div>
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* VIEW 2: KANBAN PIPELINE FUNNEL VIEW */}
                {candidateView === "pipeline" && (() => {
                  const pipeColumns = [
                    {
                      id: "stg_1_2",
                      title: "1. Sourced & Aadhaar",
                      color: "#64748B",
                      items: filteredCandidates.filter((c) => (c.displayStages || c.completedStages || []).length <= 2 && !c.isVerified),
                    },
                    {
                      id: "stg_3",
                      title: "2. Training & AAPC Cert",
                      color: "#2563EB",
                      items: filteredCandidates.filter((c) => (c.displayStages || c.completedStages || []).includes(3) && (c.displayStages || c.completedStages || []).length < 4 && !c.isVerified),
                    },
                    {
                      id: "stg_4_5",
                      title: "3. Proctored Assessment",
                      color: "#7C3AED",
                      items: filteredCandidates.filter((c) => ((c.displayStages || c.completedStages || []).includes(4) || (c.displayStages || c.completedStages || []).includes(5)) && (c.displayStages || c.completedStages || []).length < 6 && !c.isVerified),
                    },
                    {
                      id: "stg_6_7",
                      title: "4. Ready for Gold Audit",
                      color: "#D97706",
                      items: filteredCandidates.filter((c) => (c.displayStages || c.completedStages || []).length >= 6 && !c.isVerified),
                    },
                    {
                      id: "stg_8_placed",
                      title: "5. Verified & Placed",
                      color: "#15803D",
                      items: filteredCandidates.filter((c) => c.isVerified || (c.applicationMetrics?.hired || 0) > 0),
                    },
                  ];

                  return (
                    <div className="sf-pipeline-board">
                      {pipeColumns.map((col) => (
                        <div key={col.id} className="sf-pipeline-col">
                          <div className="sf-pipeline-col-header">
                            <span className="sf-pipeline-col-title">
                              <span style={{ width: 8, height: 8, borderRadius: "50%", background: col.color }} />
                              {col.title}
                            </span>
                            <span className="sf-pipeline-count-badge">{col.items.length}</span>
                          </div>
                          <div className="sf-pipeline-cards-list">
                            {col.items.map((c) => {
                              const initials = (c.fullName || "CD")
                                .split(" ")
                                .map((w) => w[0])
                                .slice(0, 2)
                                .join("")
                                .toUpperCase();
                              const score = c.stage4?.score || c.stage4?.foundationScore || null;

                              return (
                                <div
                                  key={c._id || c.id}
                                  className="sf-pipeline-card"
                                  onClick={() => openCandidateDetail(c, "identity")}
                                >
                                  <div className="sf-pipeline-card-header">
                                    <div className="sf-pipeline-avatar">{initials}</div>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      <div className="sf-pipeline-name" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                        {c.fullName}
                                      </div>
                                      <div className="sf-pipeline-meta" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                        {c.currentRole || "Medical Coder"} · {c.city || "India"}
                                      </div>
                                    </div>
                                  </div>

                                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 8 }}>
                                    <span style={{ fontSize: 9.5, fontWeight: 800, padding: "2px 6px", borderRadius: 4, background: c.aadhaarVerified ? "#DCFCE7" : "#FEF3C7", color: c.aadhaarVerified ? "#15803D" : "#B45309" }}>
                                      {c.aadhaarVerified ? <><i className="fa-solid fa-check" style={{ color: "#10B981", marginRight: 4 }}></i> Aadhaar</> : <><i className="fa-solid fa-hourglass-half" style={{ color: "#F59E0B", marginRight: 4 }}></i> Aadhaar Pending</>}
                                    </span>
                                    {score && (
                                      <span style={{ fontSize: 9.5, fontWeight: 800, padding: "2px 6px", borderRadius: 4, background: "#EFF6FF", color: "#2563EB" }}>
                                        {score}% MCQ
                                      </span>
                                    )}
                                    <span style={{ fontSize: 9.5, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "var(--st-table-header-bg, #F1F5F9)", color: "var(--st-text-muted, #64748B)" }}>
                                      Stage {(c.displayStages || c.completedStages || []).length}/8
                                    </span>
                                  </div>

                                  <div className="sf-pipeline-footer">
                                    <span style={{ fontSize: 10.5, color: "var(--st-text-muted, #64748B)" }}>
                                      {c.stage2?.academyName || "Academy Partner"}
                                    </span>
                                    <span style={{ fontSize: 11, fontWeight: 700, color: "var(--st-accent, #B45309)" }}>
                                      Dossier ↗
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                            {col.items.length === 0 && (
                              <div style={{ textAlign: "center", padding: "24px 12px", color: "var(--st-text-muted, #94A3B8)", fontSize: 12 }}>
                                No candidates in this stage.
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {/* VIEW 3: BENTO SHOWCASE CARD GRID */}
                {candidateView === "grid" && (
                  <div className="sf-bento-cards-grid">
                    {filteredCandidates.map((c) => {
                      const initials = (c.fullName || "CD")
                        .split(" ")
                        .map((w) => w[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase();
                      const stages = c.displayStages || c.completedStages || [];
                      const score = c.stage4?.score || c.stage4?.foundationScore || null;
                      const m = c.applicationMetrics || {};

                      return (
                        <div key={c._id || c.id} className="sf-profile-card">
                          <div>
                            <div className="sf-profile-card-top">
                              <div
                                className="sf-profile-avatar-lg"
                                style={{
                                  background: c.isVerified ? "#DCFCE7" : "var(--st-accent-subtle, #F1F5F9)",
                                  color: c.isVerified ? "#15803D" : "var(--st-text-heading, #0A1F3D)",
                                  border: `2px solid ${c.isVerified ? "#86EFAC" : "var(--st-accent-border, #E2E8F0)"}`,
                                }}
                              >
                                {initials}
                              </div>
                              <div className="sf-profile-info">
                                <div className="sf-profile-name">{c.fullName}</div>
                                <div className="sf-profile-sub">
                                  {c.currentRole || "Medical Coder"} · {c.city || "India"}
                                </div>
                                <div style={{ fontSize: 11, color: "var(--st-text-muted, #94A3B8)", marginTop: 2 }}>
                                  {c.email}
                                </div>
                              </div>
                            </div>

                            <div className="sf-profile-badge-row">
                              <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: c.isVerified ? "#DCFCE7" : "#FEF3C7", color: c.isVerified ? "#15803D" : "#B45309" }}>
                                {c.isVerified ? "VERIFIED GOLD" : "PENDING AUDIT"}
                              </span>
                              <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: c.aadhaarVerified ? "#DCFCE7" : "#FEE2E2", color: c.aadhaarVerified ? "#15803D" : "#B91C1C" }}>
                                {c.aadhaarVerified ? "Aadhaar OK" : "Aadhaar Missing"}
                              </span>
                              {score && (
                                <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "#EFF6FF", color: "#2563EB" }}>
                                  {score}% MCQ Score
                                </span>
                              )}
                            </div>

                            <div className="sf-profile-stats-box">
                              <div>
                                <div style={{ fontSize: 10, textTransform: "uppercase", color: "var(--st-text-muted, #64748B)", fontWeight: 700 }}>Stage Completion</div>
                                <div style={{ fontSize: 13, fontWeight: 800, color: "var(--st-text-heading, #0A1F3D)", marginTop: 2 }}>
                                  {stages.length}/8 Stages ({c.stageProgressPct || Math.round((stages.length / 8) * 100)}%)
                                </div>
                              </div>
                              <div style={{ textAlign: "right" }}>
                                <div style={{ fontSize: 10, textTransform: "uppercase", color: "var(--st-text-muted, #64748B)", fontWeight: 700 }}>Applications</div>
                                <div style={{ fontSize: 13, fontWeight: 800, color: "var(--st-text-heading, #0A1F3D)", marginTop: 2 }}>
                                  {c.applicationsCount || m.total || 0} Jobs
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="sf-profile-actions">
                            <button
                              type="button"
                              className="sf-action-btn gold"
                              style={{ flex: 1, textAlign: "center" }}
                              onClick={() => openCandidateDetail(c, "identity")}
                            >
                              View Dossier ↗
                            </button>
                            <button
                              type="button"
                              className="sf-action-btn blue"
                              onClick={() => openCandidateDetail(c, "placement")}
                              title="Jobs and applications"
                            >
                              <i className="fa-solid fa-briefcase"></i>
                            </button>
                            {c.isVerified ? (
                              <button
                                type="button"
                                className="sf-action-btn green"
                                onClick={() => openCandidateDetail(c, "stages")}
                                title="Gold Verified"
                              >
                                <i className="fa-solid fa-check"></i>
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="sf-action-btn amber"
                                disabled={processingId === c._id}
                                onClick={() => handleVerifyCandidate(c._id, "verify")}
                                title="Verify candidate"
                              >
                                <><i className="fa-solid fa-check" style={{ marginRight: 4 }}></i> Verify</>
                              </button>
                            )}
                            <button
                              type="button"
                              className="sf-action-btn"
                              style={{ background: "#EDE9FE", color: "#6D28D9", border: "1px solid #DDD6FE", fontWeight: 700 }}
                              onClick={() => {
                                setResetPasswordCandidate(c);
                                setNewCandidatePasswordForReset("");
                                setResetCandidatePasswordError("");
                                setShowCandidatePassword(false);
                                setActiveModal("reset_candidate_password");
                              }}
                              title={`Reset login password for ${c.fullName || c.email}`}
                            >
                              <i className="fa-solid fa-key"></i>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {filteredCandidates.length === 0 && (
                      <div style={{ gridColumn: "1 / -1", textAlign: "center", padding: "48px 20px", color: "var(--st-text-muted, #64748B)" }}>
                        <div style={{ fontSize: 28, marginBottom: 8, color: "#94A3B8" }}><i className="fa-solid fa-magnifying-glass"></i></div>
                        <div style={{ fontWeight: 800, color: "var(--st-text-heading, #0A1F3D)", fontSize: 15 }}>No candidates found</div>
                        <div style={{ fontSize: 12, marginTop: 4 }}>Try clearing search keywords or status filters.</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* =========================================================================
              TAB MODULE: COMPANY RELATIONS (ALL COMPANY DETAILS & REQUISITIONS)
             ========================================================================= */}
          {(activeNav === "companies" || activeNav === "dept_company_relations") && (() => {
            const filteredCompanies = companiesList.filter((comp) => {
              // Standard dropdown filters
              if (companyKycFilter !== "all" && comp.kycStatus !== companyKycFilter) return false;
              if (companyPlanFilter !== "all" && comp.plan !== companyPlanFilter) return false;

              // Quick chip filter
              if (companyQuickFilter === "verified" && comp.kycStatus !== "verified") return false;
              if (companyQuickFilter === "under_review" && comp.kycStatus !== "under_review") return false;
              if (companyQuickFilter === "pending" && comp.kycStatus !== "pending") return false;
              if (companyQuickFilter === "enterprise" && comp.plan !== "enterprise") return false;
              if (companyQuickFilter === "growth" && comp.plan !== "growth") return false;
              if (companyQuickFilter === "jobs" && (comp.jobsCount || 0) === 0) return false;

              // Text search across all fields
              if (companySearch && companySearch.trim()) {
                const q = companySearch.trim().toLowerCase();
                const nameMatch = (comp.companyName || "").toLowerCase().includes(q);
                const legalMatch = (comp.legalName || "").toLowerCase().includes(q);
                const emailMatch = (comp.email || "").toLowerCase().includes(q);
                const gstinMatch = (comp.stage1a?.gstin || "").toLowerCase().includes(q);
                const panMatch = (comp.stage1a?.pan || "").toLowerCase().includes(q);
                const pocMatch = (comp.contactName || comp.stage1b?.pocname || "").toLowerCase().includes(q);
                const cityMatch = (comp.city || comp.stage1a?.city || "").toLowerCase().includes(q);
                if (!nameMatch && !legalMatch && !emailMatch && !gstinMatch && !panMatch && !pocMatch && !cityMatch) return false;
              }
              return true;
            });

            const verifiedCount = companiesList.filter((c) => c.kycStatus === "verified").length;
            const reviewCount = companiesList.filter((c) => c.kycStatus === "under_review").length;
            const pendingCount = companiesList.filter((c) => c.kycStatus === "pending" || !c.kycStatus).length;
            const enterpriseCount = companiesList.filter((c) => c.plan === "enterprise").length;
            const growthCount = companiesList.filter((c) => c.plan === "growth").length;
            const totalActiveJobs = companiesList.reduce((acc, c) => acc + (c.jobsCount || 0), 0);
            const totalCompAppsSum = companiesList.reduce((acc, c) => acc + (c.applicationsCount || 0), 0);

            return (
              <div className="tt-content">
                {/* EXECUTIVE HERO BANNER */}
                <div className="sf-premium-hero">
                  <div className="sf-hero-top-row">
                    <div>
                      <div className="sf-hero-badge-capsule">
                        <span className="sf-hero-pulse" />
                        <span>Corporate Relations &amp; Employer Onboarding HQ</span>
                      </div>
                      <h1 className="sf-hero-title" style={{ color: "#ffffff" }}>Company Relations Command</h1>
                      <p className="sf-hero-desc" style={{ color: "rgba(255, 255, 255, 0.92)" }}>
                        Directs hiring-employer partnerships: corporate GSTIN/PAN and cancelled cheque compliance audits, subscription tier assignments, posted job requisitions, and end-to-end applicant tracking.
                      </p>
                    </div>
                    <div className="sf-hero-actions">
                      <button
                        type="button"
                        className="sf-hero-btn primary"
                        style={{ background: "#D97706", borderColor: "#D97706" }}
                        onClick={() => setShowQuickOnboardModal(true)}
                        title="Pre-fill a company profile and send a one-time activation link"
                      >
                        + Quick Onboard
                      </button>
                      <button
                        type="button"
                        className="sf-hero-btn glass"
                        onClick={() => exportCompaniesCSV(filteredCompanies)}
                        title="Export company directory to CSV"
                      >
                        <Icon name="download" size={14} /> Export CSV ({filteredCompanies.length})
                      </button>
                      <button
                        type="button"
                        className="sf-hero-btn primary"
                        onClick={() => fetchCompanies(companySearch, companyKycFilter)}
                        disabled={companiesLoading}
                      >
                        {companiesLoading ? "Refreshing..." : <><i className="fa-solid fa-arrows-rotate" style={{ marginRight: 6 }}></i> Refresh Directory</>}
                      </button>
                    </div>
                  </div>

                  {/* HERO STATS PILL ROW */}
                  <div className="sf-hero-stats-row">
                    <div className="sf-hero-pill-stat">
                      <span className="sf-hero-pill-val">{companiesList.length}</span>
                      <span className="sf-hero-pill-lbl">Partner Companies</span>
                    </div>
                    <div className="sf-hero-pill-stat">
                      <span className="sf-hero-pill-val">{verifiedCount}</span>
                      <span className="sf-hero-pill-lbl">Gold KYC Verified</span>
                    </div>
                    <div className="sf-hero-pill-stat">
                      <span className="sf-hero-pill-val" style={{ color: "#F59E0B" }}>{reviewCount + pendingCount}</span>
                      <span className="sf-hero-pill-lbl">KYC Review Queue</span>
                    </div>
                    <div className="sf-hero-pill-stat">
                      <span className="sf-hero-pill-val">{enterpriseCount}</span>
                      <span className="sf-hero-pill-lbl">Enterprise Tier</span>
                    </div>
                    <div className="sf-hero-pill-stat">
                      <span className="sf-hero-pill-val">{totalActiveJobs}</span>
                      <span className="sf-hero-pill-lbl">Live Requisitions</span>
                    </div>
                    <div className="sf-hero-pill-stat">
                      <span className="sf-hero-pill-val">{totalCompAppsSum}</span>
                      <span className="sf-hero-pill-lbl">Talent Applications</span>
                    </div>
                  </div>
                </div>

                {/* CORPORATE BENTO KPI TILES */}
                <div className="sf-funnel-grid">
                  <div className="sf-bento-kpi">
                    <div className="sf-bento-kpi-top">
                      <div className="sf-bento-kpi-icon"><Icon name="buildingGrid" size={18} /></div>
                      <span className="sf-bento-kpi-badge" style={{ background: "rgba(10,31,61,0.08)", color: "var(--st-text-heading, #0A1F3D)" }}>NETWORK</span>
                    </div>
                    <div>
                      <div className="sf-bento-kpi-val">{companiesList.length}</div>
                      <div className="sf-bento-kpi-label">Partner Employers</div>
                      <div className="sf-bento-kpi-sub">Across hospitals, clinics &amp; revenue teams</div>
                    </div>
                  </div>

                  <div className="sf-bento-kpi">
                    <div className="sf-bento-kpi-top">
                      <div className="sf-bento-kpi-icon" style={{ background: "rgba(34,197,94,0.12)", color: "#15803D" }}><Icon name="shieldCheck" size={18} /></div>
                      <span className="sf-bento-kpi-badge" style={{ background: "#DCFCE7", color: "#15803D" }}>GOLD KYC</span>
                    </div>
                    <div>
                      <div className="sf-bento-kpi-val">{verifiedCount}</div>
                      <div className="sf-bento-kpi-label">Verified Enterprises</div>
                      <div className="sf-bento-kpi-sub">Tax ID, GSTIN &amp; Cheque verified</div>
                    </div>
                  </div>

                  <div className="sf-bento-kpi">
                    <div className="sf-bento-kpi-top">
                      <div className="sf-bento-kpi-icon" style={{ background: "rgba(245,158,11,0.14)", color: "#B45309" }}><Icon name="clock" size={18} /></div>
                      <span className="sf-bento-kpi-badge" style={{ background: "#FEF3C7", color: "#B45309" }}>URGENT AUDIT</span>
                    </div>
                    <div>
                      <div className="sf-bento-kpi-val">{reviewCount + pendingCount}</div>
                      <div className="sf-bento-kpi-label">Pending Compliance</div>
                      <div className="sf-bento-kpi-sub">{reviewCount} in active review, {pendingCount} awaiting docs</div>
                    </div>
                  </div>

                  <div className="sf-bento-kpi">
                    <div className="sf-bento-kpi-top">
                      <div className="sf-bento-kpi-icon" style={{ background: "rgba(59,130,246,0.12)", color: "#2563EB" }}><Icon name="briefcase" size={18} /></div>
                      <span className="sf-bento-kpi-badge" style={{ background: "#EFF6FF", color: "#2563EB" }}>HIRING ROLES</span>
                    </div>
                    <div>
                      <div className="sf-bento-kpi-val">{totalActiveJobs}</div>
                      <div className="sf-bento-kpi-label">Active Job Posts</div>
                      <div className="sf-bento-kpi-sub">{totalCompAppsSum} total candidate applications</div>
                    </div>
                  </div>
                </div>

                {/* UNIFIED CONTROL TOOLBAR */}
                <div className="sf-control-toolbar">
                  <div className="sf-toolbar-row-main">
                    <div className="sf-search-input-wrap">
                      <Icon name="search" size={16} />
                      <input
                        type="text"
                        placeholder="Search company by name, legal name, GSTIN, PAN, email, POC..."
                        value={companySearch}
                        onChange={(e) => setCompanySearch(e.target.value)}
                      />
                      {companySearch && (
                        <button
                          type="button"
                          className="sf-clear-btn"
                          onClick={() => setCompanySearch("")}
                          title="Clear search"
                        >
                          <i className="fa-solid fa-xmark"></i>
                        </button>
                      )}
                    </div>

                    <select
                      className="staff-filter-select"
                      value={companyKycFilter}
                      onChange={(e) => setCompanyKycFilter(e.target.value)}
                    >
                      <option value="all">All KYC Statuses ({companiesList.length})</option>
                      <option value="verified">Verified ({verifiedCount})</option>
                      <option value="under_review">Under Review ({reviewCount})</option>
                      <option value="pending">Pending ({pendingCount})</option>
                      <option value="rejected">Rejected / Revision</option>
                    </select>

                    <select
                      className="staff-filter-select"
                      value={companyPlanFilter}
                      onChange={(e) => setCompanyPlanFilter(e.target.value)}
                    >
                      <option value="all">All Subscription Plans</option>
                      <option value="free">Free Tier</option>
                      <option value="growth">Growth Plan ({growthCount})</option>
                      <option value="enterprise">Enterprise Plan ({enterpriseCount})</option>
                    </select>

                    {/* VIEW TOGGLE */}
                    <div className="sf-view-toggle">
                      <button
                        type="button"
                        className={`sf-view-btn ${companyView === "table" ? "active" : ""}`}
                        onClick={() => setCompanyView("table")}
                        title="Table View"
                      >
                        <Icon name="checklist" size={14} /> Table
                      </button>
                      <button
                        type="button"
                        className={`sf-view-btn ${companyView === "pipeline" ? "active" : ""}`}
                        onClick={() => setCompanyView("pipeline")}
                        title="KYC Compliance Funnel"
                      >
                        <Icon name="columns" size={14} /> KYC Pipeline
                      </button>
                      <button
                        type="button"
                        className={`sf-view-btn ${companyView === "grid" ? "active" : ""}`}
                        onClick={() => setCompanyView("grid")}
                        title="Showcase Cards Grid"
                      >
                        <Icon name="grid" size={14} /> Accounts
                      </button>
                    </div>
                  </div>

                  {/* QUICK FILTER CHIPS */}
                  <div className="sf-quick-chips-row">
                    <span style={{ fontSize: 11, fontWeight: 700, color: "var(--st-text-muted, #64748B)", textTransform: "uppercase", letterSpacing: "0.05em", marginRight: 4 }}>
                      Quick Filter:
                    </span>
                    <button
                      type="button"
                      className={`sf-chip-btn ${companyQuickFilter === "all" ? "active" : ""}`}
                      onClick={() => setCompanyQuickFilter("all")}
                    >
                      All ({companiesList.length})
                    </button>
                    <button
                      type="button"
                      className={`sf-chip-btn ${companyQuickFilter === "verified" ? "active" : ""}`}
                      onClick={() => setCompanyQuickFilter("verified")}
                    >
                      <><i className="fa-solid fa-shield-check" style={{ color: "#10B981", marginRight: 4 }}></i> KYC Verified ({verifiedCount})</>
                    </button>
                    <button
                      type="button"
                      className={`sf-chip-btn ${companyQuickFilter === "under_review" ? "active" : ""}`}
                      onClick={() => setCompanyQuickFilter("under_review")}
                    >
                      <><i className="fa-solid fa-triangle-exclamation" style={{ color: "#F59E0B", marginRight: 4 }}></i> Under Review ({reviewCount})</>
                    </button>
                    <button
                      type="button"
                      className={`sf-chip-btn ${companyQuickFilter === "pending" ? "active" : ""}`}
                      onClick={() => setCompanyQuickFilter("pending")}
                    >
                      <SvgIcon name="hourglass" gap />Pending Docs ({pendingCount})
                    </button>
                    <button
                      type="button"
                      className={`sf-chip-btn ${companyQuickFilter === "enterprise" ? "active" : ""}`}
                      onClick={() => setCompanyQuickFilter("enterprise")}
                    >
                      <><i className="fa-solid fa-crown" style={{ color: "#E5A82E", marginRight: 4 }}></i> Enterprise ({enterpriseCount})</>
                    </button>
                    <button
                      type="button"
                      className={`sf-chip-btn ${companyQuickFilter === "growth" ? "active" : ""}`}
                      onClick={() => setCompanyQuickFilter("growth")}
                    >
                      <><i className="fa-solid fa-bolt" style={{ color: "#3B82F6", marginRight: 4 }}></i> Growth ({growthCount})</>
                    </button>
                    <button
                      type="button"
                      className={`sf-chip-btn ${companyQuickFilter === "jobs" ? "active" : ""}`}
                      onClick={() => setCompanyQuickFilter("jobs")}
                    >
                      <><i className="fa-solid fa-briefcase" style={{ marginRight: 4 }}></i> Has Active Jobs</>
                    </button>
                  </div>
                </div>

                {/* VIEW 1: ENTERPRISE DATA TABLE */}
                {companyView === "table" && (
                  <div className="tt-card" style={{ padding: 0, overflow: "hidden" }}>
                    <div className="sf-table-wrap">
                      <table className="sf-table">
                        <thead>
                          <tr>
                            <th>Enterprise Company</th>
                            <th>Point of Contact (POC)</th>
                            <th>Tax &amp; Legal Identity</th>
                            <th>Plan Tier</th>
                            <th>KYC Status</th>
                            <th>Requisitions &amp; Apps</th>
                            <th style={{ textAlign: "right" }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCompanies.map((comp) => {
                            const initials = (comp.companyName || "CP")
                              .split(" ")
                              .map((w) => w[0])
                              .slice(0, 2)
                              .join("")
                              .toUpperCase();
                            const s1a = comp.stage1a || {};
                            const s1b = comp.stage1b || {};
                            const kycBg =
                              comp.kycStatus === "verified" ? "#DCFCE7" : comp.kycStatus === "under_review" ? "#FEF3C7" : comp.kycStatus === "rejected" ? "#FEE2E2" : "var(--st-table-header-bg, #F1F5F9)";
                            const kycColor =
                              comp.kycStatus === "verified" ? "#15803D" : comp.kycStatus === "under_review" ? "#B45309" : comp.kycStatus === "rejected" ? "#B91C1C" : "var(--st-text-muted, #475569)";

                            return (
                              <tr key={comp._id || comp.id}>
                                <td>
                                  <div className="sf-name-cell">
                                    <div
                                      className="sf-mini-avatar"
                                      style={{
                                        background: "var(--st-accent-subtle, rgba(10,31,61,0.08))",
                                        color: "var(--st-text-heading, #0A1F3D)",
                                        fontWeight: 800,
                                        border: "1.5px solid var(--st-accent-border, #E2E8F0)",
                                      }}
                                    >
                                      {initials}
                                    </div>
                                    <div>
                                      <div
                                        style={{ fontWeight: 800, color: "var(--st-text-heading, #0A1F3D)", fontSize: 13, cursor: "pointer" }}
                                        onClick={() => openCompanyDetail(comp, "legal")}
                                        title="Click to view company details"
                                      >
                                        {comp.companyName}{comp.branchName ? ` · ${comp.branchName}` : ""}
                                      </div>
                                      {comp.legalName && comp.legalName !== comp.companyName && (
                                        <div style={{ fontSize: 11, color: "var(--st-text-muted, #64748B)" }}>Legal: {comp.legalName}</div>
                                      )}
                                      <div style={{ fontSize: 11, color: "var(--st-text-muted, #94A3B8)", display: "flex", alignItems: "center", gap: 4 }}>
                                        <span>{comp.email}</span>
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <div style={{ fontWeight: 700, color: "var(--st-text-heading, #0A1F3D)", fontSize: 12 }}>
                                    {comp.contactName || s1b.pocname || "Not assigned"}
                                  </div>
                                  <div style={{ fontSize: 11, color: "var(--st-text-muted, #64748B)", display: "flex", alignItems: "center", gap: 4 }}>
                                    <span>{comp.mobile || s1b.pocmobile || "No phone"}</span>
                                    {(comp.mobile || s1b.pocmobile) && (
                                      <button
                                        type="button"
                                        className="sf-copy-chip"
                                        onClick={() => copyToClipboard(comp.mobile || s1b.pocmobile, "POC Phone")}
                                        title="Copy phone"
                                      >
                                        copy
                                      </button>
                                    )}
                                  </div>
                                  {s1b.pocdesig && <div style={{ fontSize: 10.5, color: "var(--st-text-muted, #94A3B8)" }}>{s1b.pocdesig}</div>}
                                </td>
                                <td>
                                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                                    <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--st-text-heading, #0A1F3D)", display: "flex", alignItems: "center", gap: 5 }}>
                                      <span>GSTIN:</span>
                                      <span style={{ fontFamily: "var(--font-mono, monospace)" }}>{s1a.gstin || "Not provided"}</span>
                                      {s1a.gstin && (
                                        <button
                                          type="button"
                                          className="sf-copy-chip"
                                          onClick={() => copyToClipboard(s1a.gstin, "GSTIN")}
                                          title="Copy GSTIN"
                                        >
                                          copy
                                        </button>
                                      )}
                                    </div>
                                    <div style={{ fontSize: 11, color: "var(--st-text-muted, #64748B)", display: "flex", alignItems: "center", gap: 5 }}>
                                      <span>PAN:</span>
                                      <span style={{ fontFamily: "var(--font-mono, monospace)" }}>{s1a.pan || "Not provided"}</span>
                                      {s1a.pan && (
                                        <button
                                          type="button"
                                          className="sf-copy-chip"
                                          onClick={() => copyToClipboard(s1a.pan, "PAN")}
                                          title="Copy PAN"
                                        >
                                          copy
                                        </button>
                                      )}
                                    </div>
                                    {s1a.entity && <div style={{ fontSize: 10.5, color: "var(--st-text-muted, #94A3B8)" }}>{s1a.entity}</div>}
                                  </div>
                                </td>
                                <td>
                                  <span
                                    style={{
                                      display: "inline-block",
                                      fontSize: 10.5,
                                      fontWeight: 800,
                                      padding: "3px 9px",
                                      borderRadius: 6,
                                      textTransform: "uppercase",
                                      background:
                                        comp.plan === "enterprise"
                                          ? "linear-gradient(135deg, #1E1B4B 0%, #312E81 100%)"
                                          : comp.plan === "growth"
                                          ? "#EDE9FE"
                                          : "var(--st-table-header-bg, #F1F5F9)",
                                      color:
                                        comp.plan === "enterprise"
                                          ? "var(--gold, #E5A82E)"
                                          : comp.plan === "growth"
                                          ? "#6D28D9"
                                          : "var(--st-text-muted, #475569)",
                                      border: comp.plan === "enterprise" ? "1px solid rgba(229,168,46,0.3)" : "1px solid var(--st-border-card, #E2E8F0)",
                                      cursor: "pointer",
                                    }}
                                    onClick={() => openCompanyDetail(comp, "plan")}
                                    title="Click to manage subscription plan"
                                  >
                                    <>{comp.plan || "Free"} <i className="fa-solid fa-gear" style={{ marginLeft: 4 }}></i></>
                                  </span>
                                </td>
                                <td>
                                  <span
                                    className="sf-stage-pill"
                                    style={{
                                      background: kycBg,
                                      color: kycColor,
                                      fontWeight: 800,
                                    }}
                                  >
                                    {comp.kycStatus === "verified"
                                      ? "VERIFIED"
                                      : comp.kycStatus === "under_review"
                                      ? "UNDER REVIEW"
                                      : comp.kycStatus === "rejected"
                                      ? "REVISION REQ"
                                      : "PENDING"}
                                  </span>
                                </td>
                                <td>
                                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                    <span style={{ fontSize: 12, fontWeight: 700, color: "var(--st-text-heading, #0A1F3D)" }}>
                                      {comp.jobsCount || 0} Job Post{(comp.jobsCount || 0) !== 1 ? "s" : ""}
                                    </span>
                                    <span style={{ fontSize: 11, color: "var(--st-text-muted, #64748B)" }}>
                                      {comp.applicationsCount || 0} applicant{(comp.applicationsCount || 0) !== 1 ? "s" : ""}
                                    </span>
                                  </div>
                                </td>
                                <td style={{ textAlign: "right" }}>
                                  <div className="sf-action-btn-group">
                                    <button
                                      type="button"
                                      className="sf-action-btn gold"
                                      onClick={() => openCompanyDetail(comp, "legal")}
                                      title="Manage company dossier & compliance"
                                    >
                                      Manage ↗
                                    </button>
                                    <button
                                      type="button"
                                      className="sf-action-btn"
                                      onClick={() => setFillCompanyId(comp._id || comp.id)}
                                      title="Fill in the company profile and send it for approval"
                                    >
                                      Fill profile{{ draft: " · draft", sent: " · sent", changes_requested: " · changes asked", approved: " ✓" }[comp.profileDraft?.status] || ""}
                                    </button>
                                    <button
                                      type="button"
                                      className="sf-action-btn blue"
                                      onClick={() => openCompanyDetail(comp, "applicants")}
                                      title="Review company applicants"
                                    >
                                      <><i className="fa-solid fa-users" style={{ marginRight: 4 }}></i> ({comp.applicationsCount || 0})</>
                                    </button>
                                    {comp.kycStatus === "verified" ? (
                                      <button
                                        type="button"
                                        className="sf-action-btn green"
                                        onClick={() => openCompanyDetail(comp, "legal")}
                                        title="Company is Gold KYC Verified"
                                      >
                                        <><i className="fa-solid fa-check" style={{ color: "#10B981", marginRight: 4 }}></i> Verified</>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        className="sf-action-btn amber"
                                        onClick={() => openCompanyDetail(comp, "legal")}
                                        title="Audit KYC documents"
                                      >
                                        Audit KYC
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="sf-action-btn"
                                      style={{ background: "#EDE9FE", color: "#6D28D9", border: "1px solid #DDD6FE", fontWeight: 700 }}
                                      onClick={() => {
                                        setResetPasswordCompany(comp);
                                        setNewCompanyPasswordForReset("");
                                        setResetCompanyPasswordError("");
                                        setShowCompanyPassword(false);
                                        setActiveModal("reset_company_password");
                                      }}
                                      title={`Reset login password for ${comp.companyName || comp.email}`}
                                    >
                                      <><i className="fa-solid fa-key" style={{ marginRight: 4 }}></i> Reset Pass</>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                          {filteredCompanies.length === 0 && (
                            <tr>
                              <td colSpan={7} style={{ textAlign: "center", padding: "48px 20px", color: "var(--st-text-muted, #64748B)" }}>
                                <div style={{ fontSize: 28, marginBottom: 8, color: "#94A3B8" }}><i className="fa-solid fa-magnifying-glass"></i></div>
                                <div style={{ fontWeight: 800, color: "var(--st-text-heading, #0A1F3D)", fontSize: 15 }}>No companies found</div>
                                <div style={{ fontSize: 12, marginTop: 4 }}>Try clearing search keywords or KYC filters.</div>
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* VIEW 2: KYC COMPLIANCE PIPELINE FUNNEL */}
                {companyView === "pipeline" && (() => {
                  const kycCols = [
                    {
                      id: "kyc_pending",
                      title: "1. Pending Submission",
                      color: "#64748B",
                      items: filteredCompanies.filter((c) => c.kycStatus === "pending" || !c.kycStatus),
                    },
                    {
                      id: "kyc_under_review",
                      title: "2. Under Staff Audit",
                      color: "#D97706",
                      items: filteredCompanies.filter((c) => c.kycStatus === "under_review"),
                    },
                    {
                      id: "kyc_verified",
                      title: "3. Gold Verified Partners",
                      color: "#15803D",
                      items: filteredCompanies.filter((c) => c.kycStatus === "verified"),
                    },
                    {
                      id: "kyc_rejected",
                      title: "4. Revisions Required",
                      color: "#B91C1C",
                      items: filteredCompanies.filter((c) => c.kycStatus === "rejected"),
                    },
                  ];

                  return (
                    <div className="sf-pipeline-board">
                      {kycCols.map((col) => (
                        <div key={col.id} className="sf-pipeline-col">
                          <div className="sf-pipeline-col-header">
                            <span className="sf-pipeline-col-title">
                              <span style={{ width: 8, height: 8, borderRadius: "50%", background: col.color }} />
                              {col.title}
                            </span>
                            <span className="sf-pipeline-count-badge">{col.items.length}</span>
                          </div>
                          <div className="sf-pipeline-cards-list">
                            {col.items.map((comp) => {
                              const initials = (comp.companyName || "CP")
                                .split(" ")
                                .map((w) => w[0])
                                .slice(0, 2)
                                .join("")
                                .toUpperCase();
                              const s1a = comp.stage1a || {};
                              const s1b = comp.stage1b || {};

                              return (
                                <div
                                  key={comp._id || comp.id}
                                  className="sf-pipeline-card"
                                  onClick={() => openCompanyDetail(comp, "legal")}
                                >
                                  <div className="sf-pipeline-card-header">
                                    <div className="sf-pipeline-avatar">{initials}</div>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      <div className="sf-pipeline-name" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                        {comp.companyName}{comp.branchName ? ` · ${comp.branchName}` : ""}
                                      </div>
                                      <div className="sf-pipeline-meta" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                        POC: {comp.contactName || s1b.pocname || "N/A"}
                                      </div>
                                    </div>
                                  </div>

                                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 8 }}>
                                    <span style={{ fontSize: 9.5, fontWeight: 800, padding: "2px 6px", borderRadius: 4, background: "var(--st-table-header-bg, #F1F5F9)", color: "var(--st-text-heading, #0A1F3D)" }}>
                                      {comp.plan || "Free"} Plan
                                    </span>
                                    {s1a.gstin && (
                                      <span style={{ fontSize: 9.5, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "#EFF6FF", color: "#2563EB", fontFamily: "var(--font-mono, monospace)" }}>
                                        <>GSTIN <i className="fa-solid fa-check" style={{ color: "#10B981", marginLeft: 4 }}></i></>
                                      </span>
                                    )}
                                    <span style={{ fontSize: 9.5, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "#FEF3C7", color: "#B45309" }}>
                                      {comp.jobsCount || 0} Open Jobs
                                    </span>
                                  </div>

                                  <div className="sf-pipeline-footer">
                                    <span style={{ fontSize: 10.5, color: "var(--st-text-muted, #64748B)" }}>
                                      {comp.email}
                                    </span>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                      <button
                                        type="button"
                                        style={{
                                          background: "rgba(109,40,217,0.1)",
                                          border: "1px solid rgba(109,40,217,0.25)",
                                          color: "#6D28D9",
                                          borderRadius: 4,
                                          fontSize: 10,
                                          fontWeight: 800,
                                          padding: "2px 6px",
                                          cursor: "pointer",
                                        }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setResetPasswordCompany(comp);
                                          setNewCompanyPasswordForReset("");
                                          setResetCompanyPasswordError("");
                                          setShowCompanyPassword(false);
                                          setActiveModal("reset_company_password");
                                        }}
                                        title={`Reset login password for ${comp.companyName || comp.email}`}
                                      >
                                        <><i className="fa-solid fa-key" style={{ marginRight: 4 }}></i> Pass</>
                                      </button>
                                      <span style={{ fontSize: 11, fontWeight: 700, color: "var(--st-accent, #B45309)" }}>
                                        Manage ↗
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                            {col.items.length === 0 && (
                              <div style={{ textAlign: "center", padding: "24px 12px", color: "var(--st-text-muted, #94A3B8)", fontSize: 12 }}>
                                No companies in this stage.
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {/* VIEW 3: ACCOUNT SHOWCASE BENTO CARDS */}
                {companyView === "grid" && (
                  <div className="sf-bento-cards-grid">
                    {filteredCompanies.map((comp) => {
                      const initials = (comp.companyName || "CP")
                        .split(" ")
                        .map((w) => w[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase();
                      const s1a = comp.stage1a || {};
                      const s1b = comp.stage1b || {};

                      return (
                        <div key={comp._id || comp.id} className="sf-profile-card">
                          <div>
                            <div className="sf-profile-card-top">
                              <div
                                className="sf-profile-avatar-lg"
                                style={{
                                  background: "var(--st-accent-subtle, rgba(10,31,61,0.08))",
                                  color: "var(--st-text-heading, #0A1F3D)",
                                  border: "2px solid var(--st-accent-border, #E2E8F0)",
                                }}
                              >
                                {initials}
                              </div>
                              <div className="sf-profile-info">
                                <div className="sf-profile-name">{comp.companyName}</div>
                                {comp.legalName && comp.legalName !== comp.companyName && (
                                  <div className="sf-profile-sub">Legal: {comp.legalName}</div>
                                )}
                                <div style={{ fontSize: 11, color: "var(--st-text-muted, #94A3B8)", marginTop: 2 }}>
                                  {comp.email}
                                </div>
                              </div>
                            </div>

                            <div className="sf-profile-badge-row">
                              <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: comp.kycStatus === "verified" ? "#DCFCE7" : comp.kycStatus === "under_review" ? "#FEF3C7" : "#F1F5F9", color: comp.kycStatus === "verified" ? "#15803D" : comp.kycStatus === "under_review" ? "#B45309" : "#475569" }}>
                                KYC: {(comp.kycStatus || "PENDING").toUpperCase()}
                              </span>
                              <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: comp.plan === "enterprise" ? "#1E1B4B" : comp.plan === "growth" ? "#EDE9FE" : "#F1F5F9", color: comp.plan === "enterprise" ? "#E5A82E" : comp.plan === "growth" ? "#6D28D9" : "#475569" }}>
                                {comp.plan || "Free"} Tier
                              </span>
                            </div>

                            <div className="sf-profile-stats-box">
                              <div>
                                <div style={{ fontSize: 10, textTransform: "uppercase", color: "var(--st-text-muted, #64748B)", fontWeight: 700 }}>Point of Contact</div>
                                <div style={{ fontSize: 12.5, fontWeight: 800, color: "var(--st-text-heading, #0A1F3D)", marginTop: 2 }}>
                                  {comp.contactName || s1b.pocname || "Not assigned"}
                                </div>
                                <div style={{ fontSize: 10.5, color: "var(--st-text-muted, #64748B)" }}>
                                  {comp.mobile || s1b.pocmobile || "No phone"}
                                </div>
                              </div>
                              <div style={{ textAlign: "right" }}>
                                <div style={{ fontSize: 10, textTransform: "uppercase", color: "var(--st-text-muted, #64748B)", fontWeight: 700 }}>Requisitions</div>
                                <div style={{ fontSize: 13, fontWeight: 800, color: "var(--st-text-heading, #0A1F3D)", marginTop: 2 }}>
                                  {comp.jobsCount || 0} Jobs
                                </div>
                                <div style={{ fontSize: 10.5, color: "var(--st-text-muted, #64748B)" }}>
                                  {comp.applicationsCount || 0} apps
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="sf-profile-actions">
                            <button
                              type="button"
                              className="sf-action-btn gold"
                              style={{ flex: 1, textAlign: "center" }}
                              onClick={() => openCompanyDetail(comp, "legal")}
                            >
                              Manage Account ↗
                            </button>
                            <button
                              type="button"
                              className="sf-action-btn blue"
                              onClick={() => openCompanyDetail(comp, "applicants")}
                              title="Applicants"
                            >
                              <i className="fa-solid fa-users"></i>
                            </button>
                            <button
                              type="button"
                              className="sf-action-btn amber"
                              onClick={() => openCompanyDetail(comp, "plan")}
                              title="Assign Subscription Plan"
                            >
                              <><i className="fa-solid fa-gear" style={{ marginRight: 4 }}></i> Plan</>
                            </button>
                            <button
                              type="button"
                              className="sf-action-btn"
                              style={{ background: "#EDE9FE", color: "#6D28D9", border: "1px solid #DDD6FE", fontWeight: 700 }}
                              onClick={() => {
                                setResetPasswordCompany(comp);
                                setNewCompanyPasswordForReset("");
                                setResetCompanyPasswordError("");
                                setShowCompanyPassword(false);
                                setActiveModal("reset_company_password");
                              }}
                              title={`Reset login password for ${comp.companyName || comp.email}`}
                            >
                              <><i className="fa-solid fa-key" style={{ marginRight: 4 }}></i> Reset Pass</>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {filteredCompanies.length === 0 && (
                      <div style={{ gridColumn: "1 / -1", textAlign: "center", padding: "48px 20px", color: "var(--st-text-muted, #64748B)" }}>
                        <div style={{ fontSize: 28, marginBottom: 8, color: "#94A3B8" }}><i className="fa-solid fa-magnifying-glass"></i></div>
                        <div style={{ fontWeight: 800, color: "var(--st-text-heading, #0A1F3D)", fontSize: 15 }}>No companies found</div>
                        <div style={{ fontSize: 12, marginTop: 4 }}>Try clearing search keywords or KYC filters.</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* =========================================================================
              TAB MODULE: MASTER DIRECTORY - ALL ACADEMIES
             ========================================================================= */}
          {activeNav === "colleges" && (() => {
            const statusStyle = {
              VERIFIED: { bg: "#DCFCE7", color: "#15803D", label: "Verified" },
              UNDER_REVIEW: { bg: "#DBEAFE", color: "#1E40AF", label: "Under review" },
              REJECTED: { bg: "#FEE2E2", color: "#B91C1C", label: "Rejected" },
              PENDING: { bg: "#FEF3C7", color: "#B45309", label: "Pending" },
            };
            const totalStudents = collegesList.reduce((sum, c) => sum + (Number(c.totalStudentsCount) || (c.departments || []).reduce((a, d) => a + (Number(d.studentCount) || 0), 0)), 0);
            return (
              <div className="tt-content">
                <QueuePageHeader
                  icon={<i className="fa-solid fa-school" style={{ color: "#0369A1" }}></i>}
                  accent="var(--navy, #0A1F3D)"
                  title="Colleges Master Directory"
                  subtitle="Registered partner colleges with placement officers, departments, student strength, MOU status and verification."
                  pills={
                    <>
                      <StatPill count={collegesList.length} label="COLLEGES" tone="good" />
                      <StatPill count={collegesList.filter((c) => c.verificationStatus === "VERIFIED").length} label="VERIFIED" tone="good" />
                      <StatPill count={collegesList.filter((c) => c.verificationStatus === "PENDING" || c.verificationStatus === "UNDER_REVIEW").length} label="PENDING KYC" tone="pending" />
                      <StatPill count={collegesList.filter((c) => c.mouSigned).length} label="MOU SIGNED" tone="good" />
                      <StatPill count={totalStudents} label="STUDENTS" tone="good" />
                    </>
                  }
                />

                <div className="staff-search-filter-bar" style={{ marginTop: 20 }}>
                  <input
                    type="text"
                    className="staff-filter-input"
                    placeholder="Search college by name, city or placement officer email..."
                    value={collegeSearch}
                    onChange={(e) => setCollegeSearch(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") fetchColleges(collegeSearch, collegeStatusFilter); }}
                  />
                  <select
                    className="staff-filter-input"
                    style={{ maxWidth: 190 }}
                    value={collegeStatusFilter}
                    onChange={(e) => { setCollegeStatusFilter(e.target.value); fetchColleges(collegeSearch, e.target.value); }}
                  >
                    <option value="ALL">All statuses</option>
                    <option value="PENDING">Pending</option>
                    <option value="UNDER_REVIEW">Under review</option>
                    <option value="VERIFIED">Verified</option>
                    <option value="REJECTED">Rejected</option>
                  </select>
                  <button
                    type="button"
                    className="sf-action-btn"
                    onClick={() => fetchColleges(collegeSearch, collegeStatusFilter)}
                    style={{ background: "var(--navy, #0A1F3D)", color: "#fff", border: "none", padding: "9px 16px" }}
                  >
                    {collegesLoading ? "Refreshing..." : <><i className="fa-solid fa-arrows-rotate" style={{ marginRight: 6 }}></i> Refresh Directory</>}
                  </button>
                </div>

                <div className="tt-card" style={{ padding: 0, overflow: "hidden" }}>
                  <div className="sf-table-wrap">
                    <table className="sf-table">
                      <thead>
                        <tr>
                          <th>College</th>
                          <th>Placement officer</th>
                          <th>Location</th>
                          <th>Students &amp; departments</th>
                          <th>Verification</th>
                          <th>MOU</th>
                          <th style={{ textAlign: "right" }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {collegesList.map((c) => {
                          const st = statusStyle[c.verificationStatus] || statusStyle.PENDING;
                          const deptCount = (c.departments || []).length;
                          const students = Number(c.totalStudentsCount) || (c.departments || []).reduce((a, d) => a + (Number(d.studentCount) || 0), 0);
                          return (
                            <tr key={c._id}>
                              <td>
                                <div style={{ fontWeight: 800, color: "var(--navy, #0A1F3D)", fontSize: 13 }}>{c.name}</div>
                                <div style={{ fontSize: 11, color: "#64748B" }}>{[c.code, c.type].filter(Boolean).join(" · ")}</div>
                                {c.affiliation && <div style={{ fontSize: 10.5, color: "#94A3B8" }}>{c.affiliation}{c.yearEstablished ? ` · Est. ${c.yearEstablished}` : ""}</div>}
                              </td>
                              <td>
                                <div style={{ fontWeight: 700, color: "var(--navy, #0A1F3D)", fontSize: 12 }}>{c.placementOfficerName || "—"}</div>
                                <div style={{ fontSize: 11, color: "#64748B" }}>{c.placementOfficerEmail}</div>
                                {c.placementOfficerMobile && <div style={{ fontSize: 10.5, color: "#94A3B8" }}>{c.placementOfficerMobile}</div>}
                              </td>
                              <td>
                                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--navy, #0A1F3D)" }}>{[c.city, c.state].filter(Boolean).join(", ") || "—"}</div>
                                {c.website && <div style={{ fontSize: 10.5, color: "#94A3B8" }}>{c.website}</div>}
                              </td>
                              <td>
                                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--navy, #0A1F3D)" }}>{students} students</div>
                                <div style={{ fontSize: 11, color: "#64748B" }}>{deptCount} department{deptCount === 1 ? "" : "s"}</div>
                              </td>
                              <td>
                                <span style={{ fontSize: 10, fontWeight: 800, padding: "3px 8px", borderRadius: 6, textTransform: "uppercase", background: st.bg, color: st.color }}>{st.label}</span>
                                {c.tier && <div style={{ fontSize: 10.5, color: "#64748B", marginTop: 4 }}>{c.tier}</div>}
                                {c.verificationStatus === "REJECTED" && c.rejectionReason && <div style={{ fontSize: 10.5, color: "#B91C1C", marginTop: 4 }}>{c.rejectionReason}</div>}
                              </td>
                              <td>
                                <span style={{ fontSize: 11, fontWeight: 700, color: c.mouSigned ? "#15803D" : "#94A3B8" }}>{c.mouSigned ? "Signed" : "Not signed"}</span>
                              </td>
                              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                {c.verificationStatus !== "VERIFIED" && (
                                  <button type="button" className="sf-action-btn green" onClick={() => updateCollegeStatus(c, "VERIFIED")}>Verify</button>
                                )}
                                {c.verificationStatus !== "REJECTED" && (
                                  <button type="button" className="sf-action-btn outline" style={{ marginLeft: 6 }} onClick={() => updateCollegeStatus(c, "REJECTED")}>Reject</button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        {!collegesLoading && collegesList.length === 0 && (
                          <tr>
                            <td colSpan={7} style={{ textAlign: "center", padding: 28, color: "#64748B", fontSize: 13 }}>
                              No colleges found{collegeSearch || collegeStatusFilter !== "ALL" ? " for these filters" : " yet"}.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {activeNav === "academies" && (() => {
            const filteredAcademies = academiesList.filter((ac) => {
              if (academySearch && academySearch.trim()) {
                const q = academySearch.trim().toLowerCase();
                const nameMatch = (ac.name || "").toLowerCase().includes(q);
                const emailMatch = (ac.email || "").toLowerCase().includes(q);
                const adminMatch = (ac.primaryAdmin || ac.contactName || "").toLowerCase().includes(q);
                const hqMatch = (ac.headquarters || "").toLowerCase().includes(q);
                if (!nameMatch && !emailMatch && !adminMatch && !hqMatch) return false;
              }
              return true;
            });

            const totalBatches = academiesList.reduce((acc, a) => acc + (a.batchesCount || 0), 0);
            const totalEnrolled = academiesList.reduce((acc, a) => acc + (a.enrolledCandidatesCount || a.studentsUploaded || 0), 0);
            const totalCourses = academiesList.reduce((acc, a) => acc + (a.coursesCount || (a.courses || []).length || 0), 0);

            return (
              <div className="tt-content">
                <QueuePageHeader
                  icon={<i className="fa-solid fa-graduation-cap" style={{ color: "#4F46E5" }}></i>}
                  accent="var(--navy, #0A1F3D)"
                  title="Academies Master Directory"
                  subtitle="Comprehensive database of partner training institutions, student batches, specialized healthcare courses, affiliated trainees, question banks, and placement track record."
                  pills={
                    <>
                      <StatPill count={academiesList.length} label="PARTNER ACADEMIES" tone="good" />
                      <StatPill count={academiesList.filter((a) => a.kycStatus === "verified").length} label="KYC VERIFIED" tone="good" />
                      <StatPill count={academiesList.filter((a) => a.kycStatus === "under_review" || a.kycStatus === "pending").length} label="PENDING KYC" tone="pending" />
                      <StatPill count={totalBatches} label="ACTIVE BATCHES" tone="pending" />
                      <StatPill count={totalEnrolled} label="STUDENT TRAINEES" tone="good" />
                    </>
                  }
                />

                {/* SEARCH AND FILTER CONTROLS */}
                <div className="staff-search-filter-bar" style={{ marginTop: 20 }}>
                  <input
                    type="text"
                    className="staff-filter-input"
                    placeholder="Search academy by name, contact person, headquarters, email..."
                    value={academySearch}
                    onChange={(e) => setAcademySearch(e.target.value)}
                  />
                  <button
                    type="button"
                    className="sf-action-btn"
                    onClick={() => fetchAcademies(academySearch)}
                    style={{ background: "var(--navy, #0A1F3D)", color: "#fff", border: "none", padding: "9px 16px" }}
                  >
                    {academiesLoading ? "Refreshing..." : <><i className="fa-solid fa-arrows-rotate" style={{ marginRight: 6 }}></i> Refresh Directory</>}
                  </button>
                </div>

                {/* ACADEMIES DATA TABLE */}
                <div className="tt-card" style={{ padding: 0, overflow: "hidden" }}>
                  <div className="sf-table-wrap">
                    <table className="sf-table">
                      <thead>
                        <tr>
                          <th>Academy</th>
                          <th>Contact &amp; Admin</th>
                          <th>Campus &amp; Branches</th>
                          <th>Batches &amp; Trainees</th>
                          <th>KYC Verification</th>
                          <th>Courses &amp; Placements</th>
                          <th>Partner Since</th>
                          <th style={{ textAlign: "right" }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredAcademies.map((ac) => {
                          const initials = (ac.name || "AC")
                            .split(" ")
                            .map((w) => w[0])
                            .slice(0, 2)
                            .join("")
                            .toUpperCase();
                          const branches = ac.branches || [];

                          return (
                            <tr key={ac._id || ac.id}>
                              <td>
                                <div className="sf-name-cell">
                                  <div
                                    className="sf-mini-avatar"
                                    style={{
                                      background: "#EDE9FE",
                                      color: "#6D28D9",
                                      fontWeight: 800,
                                    }}
                                  >
                                    {initials}
                                  </div>
                                  <div>
                                    <div style={{ fontWeight: 800, color: "var(--navy, #0A1F3D)", fontSize: 13 }}>
                                      {ac.name}
                                    </div>
                                    <div style={{ display: "flex", gap: 6, marginTop: 3 }}>
                                      <span
                                        style={{
                                          fontSize: 9.5,
                                          fontWeight: 800,
                                          background: "#DCFCE7",
                                          color: "#15803D",
                                          padding: "2px 6px",
                                          borderRadius: 4,
                                        }}
                                      >
                                        {ac.tier || "Verified Partner"}
                                      </span>
                                      <span style={{ fontSize: 10.5, color: "#64748B" }}>{ac.specialty || "Medical Coding"}</span>
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td>
                                <div style={{ fontWeight: 700, color: "var(--navy, #0A1F3D)", fontSize: 12 }}>
                                  {ac.primaryAdmin || ac.contactName || "Academy Lead"}
                                </div>
                                <div style={{ fontSize: 11, color: "#64748B" }}>{ac.email}</div>
                                {ac.phone && <div style={{ fontSize: 10.5, color: "#94A3B8" }}><i className="fa-solid fa-phone" style={{ marginRight: 4 }}></i> {ac.phone}</div>}
                              </td>
                              <td>
                                <div style={{ fontWeight: 700, color: "var(--navy, #0A1F3D)", fontSize: 12 }}>
                                  HQ: {ac.headquarters || "Not specified"}
                                </div>
                                <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 3 }}>
                                  {branches.slice(0, 3).map((b, idx) => (
                                    <span
                                      key={idx}
                                      style={{
                                        fontSize: 9.5,
                                        background: "#F1F5F9",
                                        color: "#475569",
                                        padding: "1px 6px",
                                        borderRadius: 4,
                                      }}
                                    >
                                      {b}
                                    </span>
                                  ))}
                                  {branches.length > 3 && (
                                    <span style={{ fontSize: 9.5, color: "#94A3B8" }}>+{branches.length - 3}</span>
                                  )}
                                </div>
                              </td>
                              <td>
                                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                  <span style={{ fontSize: 12, fontWeight: 700, color: "var(--navy, #0A1F3D)" }}>
                                    {ac.batchesCount || (ac.batches || []).length} Active Batch{(ac.batchesCount || 0) !== 1 ? "es" : ""}
                                  </span>
                                  <span style={{ fontSize: 11, color: "#64748B" }}>
                                    {ac.enrolledCandidatesCount || ac.studentsUploaded || 0} enrolled trainees
                                  </span>
                                  <span style={{ fontSize: 10, color: "#15803D", fontWeight: 700 }}>
                                    {ac.verifiedPct != null ? `${ac.verifiedPct}% verified rate` : ""}
                                  </span>
                                </div>
                              </td>
                              <td>
                                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                  <span
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                      fontSize: 10,
                                      fontWeight: 800,
                                      padding: "3px 8px",
                                      borderRadius: 6,
                                      textTransform: "uppercase",
                                      width: "fit-content",
                                      background:
                                        ac.kycStatus === "verified"
                                          ? "#DCFCE7"
                                          : ac.kycStatus === "under_review"
                                          ? "#DBEAFE"
                                          : ac.kycStatus === "rejected"
                                          ? "#FEE2E2"
                                          : "#FEF3C7",
                                      color:
                                        ac.kycStatus === "verified"
                                          ? "#15803D"
                                          : ac.kycStatus === "under_review"
                                          ? "#1E40AF"
                                          : ac.kycStatus === "rejected"
                                          ? "#B91C1C"
                                          : "#B45309",
                                    }}
                                  >
                                    <i
                                      className={`fa-solid ${
                                        ac.kycStatus === "verified"
                                          ? "fa-shield-check"
                                          : ac.kycStatus === "under_review"
                                          ? "fa-clock"
                                          : ac.kycStatus === "rejected"
                                          ? "fa-triangle-exclamation"
                                          : "fa-shield"
                                      }`}
                                    ></i>
                                    {ac.kycStatus === "verified"
                                      ? "VERIFIED"
                                      : ac.kycStatus === "under_review"
                                      ? "UNDER REVIEW"
                                      : ac.kycStatus === "rejected"
                                      ? "REVISION REQ"
                                      : "PENDING"}
                                  </span>
                                  {ac.kycSubmittedAt && (
                                    <span style={{ fontSize: 9.5, color: "#64748B" }}>
                                      Submitted: {new Date(ac.kycSubmittedAt).toLocaleDateString()}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td>
                                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                  <span style={{ fontSize: 12, fontWeight: 700, color: "var(--navy, #0A1F3D)" }}>
                                    {ac.coursesCount || (ac.courses || []).length} Course{(ac.coursesCount || 0) !== 1 ? "s" : ""}
                                  </span>
                                  <span style={{ fontSize: 11, color: "#64748B" }}>
                                    {ac.placementsCount || (ac.placements || []).length} Reported Placements
                                  </span>
                                </div>
                              </td>
                              <td>
                                <span style={{ fontSize: 11.5, color: "#64748B" }}>{ac.partnerSince || "2025"}</span>
                              </td>
                              <td style={{ textAlign: "right" }}>
                                <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                                  <button
                                    type="button"
                                    className="sf-action-btn"
                                    style={{ background: "#EDE9FE", color: "#6D28D9", border: "1px solid #DDD6FE", fontWeight: 700, padding: "6px 10px", fontSize: 11.5 }}
                                    onClick={() => {
                                      setResetPasswordAcademy(ac);
                                      setNewAcademyPasswordForReset("");
                                      setResetAcademyPasswordError("");
                                      setShowAcademyPassword(false);
                                      setActiveModal("reset_academy_password");
                                    }}
                                    title={`Reset login password for ${ac.name || ac.email}`}
                                  >
                                    <><i className="fa-solid fa-key" style={{ marginRight: 4 }}></i> Reset Pass</>
                                  </button>
                                  <button
                                    type="button"
                                    className="sf-action-btn"
                                    onClick={() => {
                                      setSelectedAcademy(ac);
                                      setAcademyModalTab(ac.kycStatus === "under_review" ? "kyc" : "profile");
                                      setAcademyAuditNotes(ac.kycNotes || "");
                                      setAcademyRejectionReason(ac.kycRejectionReason || "");
                                      setAcademyTierSelect(ac.tier || "Verified Partner");
                                    }}
                                    style={{
                                      background: ac.kycStatus === "under_review" ? "linear-gradient(135deg, #1E40AF 0%, #2563EB 100%)" : "var(--navy, #0A1F3D)",
                                      color: "#fff",
                                      border: "none",
                                      padding: "6px 12px",
                                      fontSize: 11.5,
                                    }}
                                  >
                                    {ac.kycStatus === "under_review" ? (
                                      <><i className="fa-solid fa-clipboard-check" style={{ marginRight: 5 }}></i> Audit KYC</>
                                    ) : (
                                      "View Details"
                                    )}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {filteredAcademies.length === 0 && (
                          <tr>
                            <td colSpan={8} style={{ textAlign: "center", padding: "48px 20px", color: "#64748B" }}>
                              <div style={{ fontSize: 28, marginBottom: 8, color: "#94A3B8" }}><i className="fa-solid fa-magnifying-glass"></i></div>
                              <div style={{ fontWeight: 800, color: "var(--navy, #0A1F3D)", fontSize: 15 }}>No academies found</div>
                              <div style={{ fontSize: 12, marginTop: 4 }}>Try clearing search keywords.</div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* =========================================================================
              TAB MODULE: MASTER DIRECTORY - ALL EMPLOYEES & STAFF CREDENTIALS
             ========================================================================= */}
          {activeNav === "employees" && (() => {
            const filteredEmployees = employeesList.filter((emp) => {
              if (employeeStatusFilter === "active" && !emp.active) return false;
              if (employeeStatusFilter === "inactive" && emp.active) return false;

              if (employeeSearch && employeeSearch.trim()) {
                const q = employeeSearch.trim().toLowerCase();
                const nameMatch = (emp.name || "").toLowerCase().includes(q);
                const userMatch = (emp.username || "").toLowerCase().includes(q);
                const emailMatch = (emp.email || "").toLowerCase().includes(q);
                const roleMatch = (emp.role || "").toLowerCase().includes(q);
                const badgeMatch = (emp.badge || "").toLowerCase().includes(q);
                if (!nameMatch && !userMatch && !emailMatch && !roleMatch && !badgeMatch) return false;
              }
              return true;
            });

            const activeTotal = employeesList.filter((e) => e.active).length;
            const inactiveTotal = employeesList.filter((e) => !e.active).length;

            return (
              <div className="tt-content">
                <QueuePageHeader
                  icon={<i className="fa-solid fa-shield-halved" style={{ color: "#2563EB" }}></i>}
                  accent="var(--navy, #0A1F3D)"
                  title="Employee Directory & Credentials Management"
                  subtitle="Create employee username and password credentials, assign operations roles, control access status, and maintain internal staff accounts."
                  pills={
                    <>
                      <StatPill count={employeesList.length} label="TOTAL EMPLOYEES" tone="pending" />
                      <StatPill count={activeTotal} label="ACTIVE" tone="good" />
                      {inactiveTotal > 0 && <StatPill count={inactiveTotal} label="INACTIVE" tone="bad" />}
                      <button
                        type="button"
                        onClick={() => {
                          setCreateEmployeeError("");
                          setCreateEmployeeForm({
                            name: "",
                            username: "",
                            email: "",
                            password: "",
                            role: "Senior Operations Auditor",
                            badge: "Gold Certified Lead",
                          });
                          setShowEmployeePassword(false);
                          setActiveModal("create_employee");
                        }}
                        style={{
                          background: "linear-gradient(135deg, var(--navy, #0A1F3D) 0%, #15325B 100%)",
                          color: "var(--gold, #E5A82E)",
                          border: "1.5px solid var(--gold, #E5A82E)",
                          borderRadius: 14,
                          padding: "10px 18px",
                          fontWeight: 800,
                          fontSize: 13,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                          cursor: "pointer",
                          boxShadow: "0 4px 14px rgba(10, 31, 61, 0.2)",
                        }}
                      >
                        <Icon name="userPlus" size={16} sw={2.4} />
                        <span>+ Create Employee</span>
                      </button>
                    </>
                  }
                />

                {/* SEARCH AND FILTER CONTROLS */}
                <div className="staff-search-filter-bar" style={{ marginTop: 20 }}>
                  <input
                    type="text"
                    className="staff-filter-input"
                    placeholder="Search employees by name, username, email, role..."
                    value={employeeSearch}
                    onChange={(e) => setEmployeeSearch(e.target.value)}
                  />
                  <select
                    className="staff-filter-select"
                    value={employeeStatusFilter}
                    onChange={(e) => setEmployeeStatusFilter(e.target.value)}
                  >
                    <option value="all">All Statuses ({employeesList.length})</option>
                    <option value="active">Active Only ({activeTotal})</option>
                    <option value="inactive">Inactive Only ({inactiveTotal})</option>
                  </select>
                  <button
                    type="button"
                    className="staff-filter-btn"
                    onClick={() => fetchEmployees(employeeSearch, employeeStatusFilter)}
                  >
                    Refresh
                  </button>
                </div>

                {/* EMPLOYEES TABLE */}
                <div style={{ marginTop: 20, background: "#FFFFFF", borderRadius: 16, border: "1px solid var(--border-light, #E2E8F0)", overflow: "hidden" }}>
                  <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border-light, #E2E8F0)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ fontWeight: 800, fontSize: 14, color: "var(--navy, #0A1F3D)" }}>
                      Registered Employees & Auditors ({filteredEmployees.length})
                    </div>
                    <div style={{ fontSize: 12, color: "#64748B" }}>
                      Sign-in URL: <code style={{ background: "#F1F5F9", padding: "2px 6px", borderRadius: 4, fontFamily: "var(--font-mono, monospace)" }}>/employee/login</code>
                    </div>
                  </div>

                  <div style={{ overflowX: "auto" }}>
                    <table className="staff-table" style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ background: "#F8FAFC", textAlign: "left", fontSize: 11, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                          <th style={{ padding: "12px 20px" }}>Employee</th>
                          <th style={{ padding: "12px 16px" }}>Username</th>
                          <th style={{ padding: "12px 16px" }}>Email</th>
                          <th style={{ padding: "12px 16px" }}>Role & Badge</th>
                          <th style={{ padding: "12px 16px" }}>Status</th>
                          <th style={{ padding: "12px 16px" }}>Created</th>
                          <th style={{ padding: "12px 20px", textAlign: "right" }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredEmployees.map((emp) => {
                          const initials = (emp.name || "Staff")
                            .split(" ")
                            .filter(Boolean)
                            .slice(0, 2)
                            .map((w) => w[0])
                            .join("")
                            .toUpperCase();

                          return (
                            <tr key={emp._id || emp.id} style={{ borderBottom: "1px solid #F1F5F9", fontSize: 13 }}>
                              <td style={{ padding: "14px 20px" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                                  <div
                                    style={{
                                      width: 38,
                                      height: 38,
                                      borderRadius: 10,
                                      background: "linear-gradient(135deg, #0A1F3D 0%, #15325B 100%)",
                                      color: "var(--gold, #E5A82E)",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      fontWeight: 800,
                                      fontSize: 13,
                                      flexShrink: 0,
                                    }}
                                  >
                                    {initials}
                                  </div>
                                  <div>
                                    <div style={{ fontWeight: 800, color: "var(--navy, #0A1F3D)" }}>{emp.name}</div>
                                    <div style={{ fontSize: 11, color: "#94A3B8" }}>ID: {String(emp._id || "").slice(-6)}</div>
                                  </div>
                                </div>
                              </td>
                              <td style={{ padding: "14px 16px" }}>
                                <span className="emp-username-chip">
                                  <span>@</span>{emp.username}
                                </span>
                              </td>
                              <td style={{ padding: "14px 16px", color: "#475569" }}>
                                {emp.email}
                              </td>
                              <td style={{ padding: "14px 16px" }}>
                                <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                                  <span className="emp-role-badge">
                                    <Icon name="award" size={12} /> {emp.role || "Staff Auditor"}
                                  </span>
                                  {emp.badge && (
                                    <span className="emp-badge-tag">
                                      <><i className="fa-solid fa-shield-halved" style={{ marginRight: 4, color: "#2563EB" }}></i> {emp.badge}</>
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td style={{ padding: "14px 16px" }}>
                                <span className={`emp-status-badge ${emp.active ? "active" : "inactive"}`}>
                                  <span className={`emp-status-dot ${emp.active ? "active" : "inactive"}`} />
                                  {emp.active ? "Active" : "Deactivated"}
                                </span>
                              </td>
                              <td style={{ padding: "14px 16px", color: "#64748B", fontSize: 12 }}>
                                {emp.createdAt ? new Date(emp.createdAt).toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" }) : "N/A"}
                              </td>
                              <td style={{ padding: "14px 20px", textAlign: "right" }}>
                                <div style={{ display: "inline-flex", gap: 8 }}>
                                  <button
                                    type="button"
                                    className="emp-table-action-btn"
                                    title="Reset Password"
                                    onClick={() => {
                                      setResetPasswordEmployee(emp);
                                      setNewPasswordForReset("");
                                      setResetPasswordError("");
                                      setActiveModal("reset_employee_password");
                                    }}
                                  >
                                    <><i className="fa-solid fa-key" style={{ marginRight: 4 }}></i> Reset PW</>
                                  </button>
                                  <button
                                    type="button"
                                    className={`emp-table-action-btn ${emp.active ? "danger" : "success"}`}
                                    onClick={() => handleToggleEmployeeStatus(emp)}
                                  >
                                    {emp.active ? "Deactivate" : "Activate"}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}

                        {filteredEmployees.length === 0 && (
                          <tr>
                            <td colSpan={7} style={{ textAlign: "center", padding: "48px 20px", color: "#64748B" }}>
                              <div style={{ fontSize: 32, marginBottom: 8, color: "#94A3B8" }}><i className="fa-solid fa-users"></i></div>
                              <div style={{ fontWeight: 800, color: "var(--navy, #0A1F3D)", fontSize: 16 }}>No employees found</div>
                              <div style={{ fontSize: 12, marginTop: 4, color: "#64748B" }}>
                                {employeeSearch ? "No employees match your search criteria." : "Create your first employee account to grant platform access."}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setCreateEmployeeError("");
                                  setCreateEmployeeForm({
                                    name: "",
                                    username: "",
                                    email: "",
                                    password: "",
                                    role: "Senior Operations Auditor",
                                    badge: "Gold Certified Lead",
                                  });
                                  setShowEmployeePassword(false);
                                  setActiveModal("create_employee");
                                }}
                                style={{
                                  marginTop: 16,
                                  background: "var(--navy, #0A1F3D)",
                                  color: "var(--gold, #E5A82E)",
                                  border: "none",
                                  borderRadius: 10,
                                  padding: "10px 18px",
                                  fontSize: 13,
                                  fontWeight: 800,
                                  cursor: "pointer",
                                }}
                              >
                                + Create Employee
                              </button>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* TAB MODULE: MY TASKS */}
          {activeNav === "my_tasks" && (() => {
            const pending = myTasksPendingTotal;
            const done = todayTasksList.filter((t) => t.completed).length;
            const highPriority = autoTasks.filter((t) => t.priority === "HIGH").length + todayTasksList.filter((t) => !t.completed && t.priority === "HIGH").length;
            const total = autoTasks.length + todayTasksList.length;
            return (
              <div className="tt-content">
                {/* WELCOME-STYLE HERO BANNER */}
                <div className="sf-welcome">
                  <div className="sf-welcome-row">
                    <div className="sf-welcome-info">
                      <div className="sf-greet" style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <Icon name="checklist" size={26} sw={2.2} /> My Tasks
                      </div>
                      <div className="sf-meta">
                        <span className="sf-day-pill">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" }).toUpperCase()}</span>
                        <span className="sf-meta-pill">TO-DO LIST</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>Auto-fetched from your live queues + your own to-dos</span>
                      </div>
                    </div>
                    <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                      <div style={{ fontSize: 11, opacity: 0.7, letterSpacing: "0.06em", fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Today</div>
                      <div style={{ fontFamily: "'Bricolage Grotesque', sans-serif", fontSize: 32, fontWeight: 700, color: "var(--gold)", lineHeight: 1 }}>
                        {done}<span style={{ color: "rgba(255,255,255,0.4)", fontSize: 20 }}>/{total}</span>
                      </div>
                      <div style={{ fontSize: 11, opacity: 0.7, marginTop: 4 }}>tasks done</div>
                    </div>
                  </div>
                </div>

                {/* KPI TILES */}
                <div className="tt-kpi-grid">
                  {[
                    { title: "Pending", value: pending, icon: "clock", cls: "tt-kpi-3" },
                    { title: "Completed", value: done, icon: "shieldCheck", cls: "tt-kpi-2" },
                    { title: "High Priority", value: highPriority, icon: "alertTriangle", cls: "tt-kpi-1" },
                    { title: "Total Today", value: total, icon: "checklist", cls: "tt-kpi-4" },
                  ].map((kpi, idx) => (
                    <div key={idx} className="tt-kpi">
                      <div className={`tt-kpi-icon ${kpi.cls}`}><Icon name={kpi.icon} size={18} /></div>
                      <div className="tt-kpi-label">{kpi.title}</div>
                      <div className="tt-kpi-value">{kpi.value}</div>
                    </div>
                  ))}
                </div>

                <div className="tt-card">
                  <div className="tt-card-head">
                    <div>
                      <div className="tt-card-title">Add a Task</div>
                      <div className="tt-card-sub">Quick add — shows up in today's list and on your Dashboard tab.</div>
                    </div>
                  </div>
                  <div className="sf-add-task-form">
                    <input
                      type="text"
                      className="sf-task-input"
                      value={newTaskText}
                      onChange={(e) => setNewTaskText(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") addTask(); }}
                      placeholder="e.g. Call Apollo Coding Institute about new batch"
                    />
                    <select
                      className="sf-task-select"
                      value={newTaskPriority}
                      onChange={(e) => setNewTaskPriority(e.target.value)}
                    >
                      <option value="HIGH">High priority</option>
                      <option value="MED">Medium priority</option>
                      <option value="LOW">Low priority</option>
                    </select>
                    <button type="button" className="staff-quick-btn" onClick={addTask}>
                      <Icon name="plus" size={14} sw={2.4} /> Add Task
                    </button>
                  </div>
                </div>

                <div className="tt-card">
                  <div className="tt-card-head">
                    <div>
                      <div className="tt-card-title">Today's List</div>
                      <div className="tt-card-sub">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })}</div>
                    </div>
                  </div>
                  <div style={{ padding: "4px 22px 18px" }}>
                    {todayTasksList.length === 0 && autoTasks.length === 0 && (
                      <div style={{ padding: "32px 0", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>You&apos;re all caught up — no pending queue items. Add your own task above.</div>
                    )}
                    {autoTasks.map((task) => {
                      const pillCls = task.priority === "HIGH" ? "sf-task-p1" : task.priority === "MED" ? "sf-task-p2" : "sf-task-p3";
                      return (
                        <div key={task.id} className="sf-task" style={{ cursor: "pointer" }} onClick={() => setActiveNav(task.nav)} title="Open this queue">
                          <div className="sf-task-time">Auto</div>
                          <div className="sf-task-info">
                            <div className="sf-task-title">{task.title}</div>
                            <div className="sf-task-meta">{task.detail}</div>
                          </div>
                          <span className={`sf-task-pill ${pillCls}`}>{task.priority === "HIGH" ? "High" : task.priority === "MED" ? "Med" : "Low"}</span>
                          <span style={{ fontSize: 12, fontWeight: 700, color: "var(--gold, #B47E0E)", marginLeft: 8 }}>Open →</span>
                        </div>
                      );
                    })}
                    {todayTasksList.map((task) => {
                      const pillCls = task.priority === "HIGH" ? "sf-task-p1" : task.priority === "MED" ? "sf-task-p2" : "sf-task-p3";
                      return (
                        <div key={task.id} className="sf-task" style={{ opacity: task.completed ? 0.5 : 1 }}>
                          <input
                            type="checkbox"
                            className="sf-task-check"
                            checked={task.completed}
                            onChange={() => toggleTaskCompletion(task.id)}
                          />
                          <div className="sf-task-time">{task.time}</div>
                          <div className="sf-task-info">
                            <div className={`sf-task-title${task.completed ? " done" : ""}`}>{task.title}</div>
                            <div className="sf-task-meta">{task.detail}</div>
                          </div>
                          <span className={`sf-task-pill ${pillCls}`}>{task.priority === "HIGH" ? "High" : task.priority === "MED" ? "Med" : "Low"}</span>
                          <button
                            type="button"
                            className="sf-task-del-btn"
                            onClick={(e) => { e.stopPropagation(); removeTask(task.id); }}
                            title="Remove task"
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* TAB MODULE: NOTIFICATIONS */}
          {activeNav === "notifications" && (() => {
            const jobPostingCount = staffNotifications.filter((n) => n.type === "job_submitted" || n.type === "job_approved" || n.type === "job_rejected").length;
            return (
            <div className="tt-content">
              {/* WELCOME-STYLE HERO BANNER */}
              <div className="sf-welcome">
                <div className="sf-welcome-row">
                  <div className="sf-welcome-info">
                    <div className="sf-greet" style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <Icon name="bell" size={26} sw={2.2} /> Notifications
                    </div>
                    <div className="sf-meta">
                      <span className="sf-day-pill">{staffUnreadCount > 0 ? "NEW ACTIVITY" : "ALL CAUGHT UP"}</span>
                      <span className="sf-meta-pill">NOTIFICATIONS QUEUE</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>Operational alerts and system updates</span>
                    </div>
                  </div>
                  <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                    <div style={{ fontSize: 11, opacity: 0.7, letterSpacing: "0.06em", fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Unread</div>
                    <div style={{ fontFamily: "'Bricolage Grotesque', sans-serif", fontSize: 32, fontWeight: 700, color: "var(--gold)", lineHeight: 1 }}>
                      {staffUnreadCount}
                    </div>
                    <div style={{ fontSize: 11, opacity: 0.7, marginTop: 4 }}>new notifications</div>
                  </div>
                </div>
              </div>

              {/* KPI TILES */}
              <div className="tt-kpi-grid tt-kpi-grid-3">
                {[
                  { title: "Unread", value: staffUnreadCount, icon: "bell", cls: "tt-kpi-1" },
                  { title: "Total Notifications", value: staffNotifications.length, icon: "database", cls: "tt-kpi-3" },
                  { title: "Job Postings", value: jobPostingCount, icon: "briefcase", cls: "tt-kpi-2" },
                ].map((kpi, idx) => (
                  <div key={idx} className="tt-kpi">
                    <div className={`tt-kpi-icon ${kpi.cls}`}><Icon name={kpi.icon} size={18} /></div>
                    <div className="tt-kpi-label">{kpi.title}</div>
                    <div className="tt-kpi-value">{kpi.value}</div>
                  </div>
                ))}
              </div>

              {/* Department filter chips */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "0 0 14px" }}>
                {[{ id: "all", label: "All", count: staffNotifications.length }, ...DEPT_NOTIF_ORDER.map((id) => ({ id, label: DEPARTMENTS[id].title, count: deptNotifItems(id).length }))].map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setNotifDept(chip.id)}
                    style={{
                      padding: "7px 14px", borderRadius: 999, fontSize: 12.5, fontWeight: 700, cursor: "pointer",
                      border: notifDept === chip.id ? "1px solid var(--gold, #B47E0E)" : "1px solid #CBD5E1",
                      background: notifDept === chip.id ? "rgba(229,168,46,0.18)" : "#FFFFFF",
                      color: notifDept === chip.id ? "#7A5206" : "#475569",
                    }}
                  >
                    {chip.label} <span style={{ opacity: 0.7 }}>({chip.count})</span>
                  </button>
                ))}
              </div>

              {notifDept !== "all" && (
                <div className="tt-card" style={{ marginBottom: 16 }}>
                  <div className="tt-card-head">
                    <div>
                      <div className="tt-card-title">{DEPARTMENTS[notifDept]?.title} notifications</div>
                      <div className="tt-card-sub">Only this dashboard&apos;s alerts</div>
                    </div>
                  </div>
                  <div style={{ padding: "4px 0" }}>
                    {deptNotifItems(notifDept).length === 0 ? (
                      <div style={{ padding: "24px 22px", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>Nothing pending for this department.</div>
                    ) : (
                      deptNotifItems(notifDept).map((n) => (
                        <div key={n.id} className="sf-feed-item" style={{ padding: "12px 22px", cursor: n.nav ? "pointer" : "default", background: n.unread ? "rgba(229,168,46,0.06)" : "transparent" }} onClick={() => n.nav && setActiveNav(n.nav)}>
                          <div className="sf-feed-icon" style={{ background: "rgba(229,168,46,0.15)", color: "#B47E0E" }}><Icon name={n.icon || "bell"} size={15} /></div>
                          <div className="sf-feed-info">
                            <div className="sf-feed-text" style={{ fontWeight: 600 }}>{n.title}</div>
                            {n.message && <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>{n.message}</div>}
                            {n.time && <div className="sf-feed-time">{new Date(n.time).toLocaleString()}</div>}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {notifDept === "all" && (
              <div className="tt-card">
                <div className="tt-card-head">
                  <div>
                    <div className="tt-card-title">All Notifications</div>
                    <div className="tt-card-sub">Newest first</div>
                  </div>
                  {staffUnreadCount > 0 && (
                    <span className="tt-card-link" onClick={markStaffNotifRead}>Mark all as read</span>
                  )}
                </div>
                <div style={{ padding: "4px 0 4px" }}>
                  {staffNotifications.length === 0 ? (
                    <div style={{ padding: "32px 22px", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                      No notifications yet. You'll see updates here when companies post or resubmit jobs.
                    </div>
                  ) : (
                    staffNotifications.map((n) => {
                      const typeIcon = {
                        job_submitted: "briefcase",
                        job_approved: "check",
                        job_rejected: "alertTriangle",
                        kyc_submitted: "eye",
                        kyc_approved: "shieldCheck",
                        kyc_revision: "alertTriangle",
                        doc_updated: "doc",
                        system: "bell",
                      }[n.type] || "bell";
                      return (
                        <div
                          key={n._id}
                          className="sf-feed-item"
                          style={{ padding: "14px 22px", background: n.read ? "transparent" : "rgba(229,168,46,0.06)", cursor: "default" }}
                        >
                          <div className="sf-feed-icon" style={{ background: n.read ? "#F1F5F9" : "rgba(229,168,46,0.15)", color: n.read ? "#64748B" : "#B47E0E" }}>
                            <Icon name={typeIcon} size={15} />
                          </div>
                          <div className="sf-feed-info">
                            <div className="sf-feed-text" style={{ fontWeight: n.read ? 500 : 700 }}>{n.title || n.message}</div>
                            {n.title && n.message && <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>{n.message}</div>}
                            <div className="sf-feed-time">{n.createdAt ? new Date(n.createdAt).toLocaleString() : ""}</div>
                          </div>
                          {!n.read && <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--gold, #E5A82E)", flexShrink: 0, marginTop: 6 }} />}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
              )}
            </div>
            );
          })()}

          {/* TAB MODULE: DEPARTMENT PAGES - Assessment + Video gets a real-data
              view built from dashData.videoIntrosQueue / textAssessmentQueue
              (both genuinely computed server-side in staff.js) instead of the
              illustrative DEPARTMENTS config used by the other five
              departments below, which have no real staff-directory API yet. */}
          {activeNav === "dept_assessment_video" && (() => {
            const dept = DEPARTMENTS.dept_assessment_video;
            const videoQueue = videoIntrosQueue || [];
            const textQueue = textAssessmentQueue || [];
            const scored = videoQueue.filter((v) => typeof v.aiScore === "number");
            const avgAiScore = scored.length > 0 ? Math.round((scored.reduce((s, v) => s + v.aiScore, 0) / scored.length) * 10) / 10 : null;
            return (
              <div className="tt-content">
                {/* WELCOME-STYLE HERO BANNER */}
                <div className="sf-welcome">
                  <div className="sf-welcome-row">
                    <div className="sf-welcome-info">
                      <div className="sf-greet" style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span style={{ fontSize: 26, lineHeight: 1 }}>{dept.icon}</span> {dept.title}
                      </div>
                      <div className="sf-meta">
                        <span className="sf-meta-pill">{videoQueue.length} SELF-INTRO VIDEOS</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, maxWidth: 520 }}>{dept.description}</span>
                      </div>
                    </div>
                    <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                      <div style={{ fontSize: 11, opacity: 0.7, letterSpacing: "0.06em", fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>Pending Review</div>
                      <div style={{ fontFamily: "'Bricolage Grotesque', sans-serif", fontSize: 32, fontWeight: 700, color: "var(--gold)", lineHeight: 1 }}>
                        {videoCounts.pending}
                      </div>
                      <div style={{ fontSize: 11, opacity: 0.7, marginTop: 4 }}>videos</div>
                    </div>
                  </div>
                </div>

                {/* KPI TILES - all real */}
                <div className="tt-kpi-grid tt-kpi-grid-3">
                  <div className="tt-kpi">
                    <div className="tt-kpi-icon tt-kpi-1"><Icon name="video" size={18} /></div>
                    <div className="tt-kpi-label">Self-Intro Videos Submitted</div>
                    <div className="tt-kpi-value">{videoQueue.length}</div>
                  </div>
                  <div className="tt-kpi">
                    <div className="tt-kpi-icon tt-kpi-2"><Icon name="clock" size={18} /></div>
                    <div className="tt-kpi-label">Avg. AI Score</div>
                    <div className="tt-kpi-value">{avgAiScore !== null ? avgAiScore : "—"}</div>
                  </div>
                  <div className="tt-kpi">
                    <div className="tt-kpi-icon tt-kpi-3"><Icon name="mic" size={18} /></div>
                    <div className="tt-kpi-label">Question Bank Size</div>
                    <div className="tt-kpi-value">{interviewQuestions.length}</div>
                  </div>
                </div>

                {/* QUICK ACTION - real, wired to the actual question bank view */}
                <div className="sf-actions-grid" style={{ gridTemplateColumns: "1fr" }}>
                  <button type="button" className="sf-action" onClick={() => setActiveNav("questions")}>
                    <div className="sf-action-icon sf-a2"><Icon name="mic" size={22} /></div>
                    <div className="sf-action-title">Question Bank</div>
                    <div className="sf-action-desc">Open the interview question bank.</div>
                    <div className="sf-action-cta">Open →</div>
                  </button>
                </div>

                {/* REAL VIDEO REVIEW LIST - actual <video> players over each
                    candidate's real recorded videoUrl, with a genuine
                    staff-verify action (POST /api/staff/verify-video). */}
                <div className="tt-card">
                  <div className="tt-card-head">
                    <div>
                      <div className="tt-card-title">Self-Introduction Videos</div>
                      <div className="tt-card-sub">Recorded candidate self-introduction videos · review and verify</div>
                    </div>
                  </div>
                  <div style={{ padding: "4px 22px 18px", display: "flex", flexDirection: "column", gap: 16 }}>
                    {videoQueue.length === 0 ? (
                      <div style={{ padding: "24px 0", textAlign: "center", color: "var(--text-muted, #4A5568)", fontSize: 13 }}>
                        No candidates have submitted a self-introduction video yet.
                      </div>
                    ) : (
                      videoQueue.map((v) => (
                        <div key={v.id} style={{ display: "grid", gridTemplateColumns: "260px 1fr", gap: 18, border: "1px solid var(--border-light, #E2E8F0)", borderRadius: 14, padding: 16 }}>
                          <div>
                            {v.videoUrl ? (
                              <>
                                <video
                                  src={getAssetUrl(v.videoUrl)}
                                  controls
                                  playsInline
                                  preload="metadata"
                                  style={{ width: "100%", borderRadius: 10, background: "#000", display: "block", aspectRatio: "16/9" }}
                                />
                                <div style={{ marginTop: 6, textAlign: "right" }}>
                                  <a
                                    href={getAssetUrl(v.videoUrl)}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{ fontSize: 11, color: "var(--navy, #0A1F3D)", textDecoration: "none", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4 }}
                                  >
                                    <span>↗ Open video</span>
                                  </a>
                                </div>
                              </>
                            ) : (
                              <div style={{ width: "100%", aspectRatio: "16/9", borderRadius: 10, background: "rgba(10,31,61,0.05)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "var(--text-muted, #4A5568)" }}>
                                No playable file
                              </div>
                            )}
                          </div>
                          <div>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                              <div>
                                <div style={{ fontWeight: 700, color: "var(--navy, #0A1F3D)" }}>{v.studentName}</div>
                                <div style={{ fontSize: 12, color: "var(--text-muted, #4A5568)" }}>{v.role} · {v.email}</div>
                              </div>
                              <span className="sf-stage-pill" style={{ background: v.verified ? "#DCFCE7" : "#FEF3C7", color: v.verified ? "#15803D" : "#B45309" }}>
                                {v.verified ? "Verified" : "Pending Audit"}
                              </span>
                            </div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 16, marginTop: 10, fontSize: 12, color: "var(--text-muted, #4A5568)" }}>
                              <span>Mode: {v.interviewMode}</span>
                              {typeof v.aiScore === "number" && <span>AI Score: {v.aiScore}</span>}
                              <span>Duration: {v.duration}</span>
                              {v.questions && v.questions.length > 0 && <span>{v.questions.length} question(s) answered</span>}
                            </div>
                            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                              {!v.verified ? (
                                <button type="button" className="sf-action-btn" disabled={processingId === v.id} onClick={() => handleVerifyVideo(v.id, "verify")}>
                                  {processingId === v.id ? "Processing…" : <><i className="fa-solid fa-check" style={{ marginRight: 4 }}></i> Verify</>}
                                </button>
                              ) : (
                                <button type="button" className="sf-action-btn outline" disabled={processingId === v.id} onClick={() => handleVerifyVideo(v.id, "reject")}>
                                  {processingId === v.id ? "Processing…" : "Send back for re-record"}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* REAL TEXT ASSESSMENT LOG */}
                <div className="tt-card">
                  <div className="tt-card-head">
                    <div>
                      <div className="tt-card-title">Text Assessment Log</div>
                      <div className="tt-card-sub">Proctored knowledge assessments submitted by candidates (auto-graded, reference only)</div>
                    </div>
                  </div>
                  <div className="sf-table-wrap">
                    <table className="sf-table">
                      <thead>
                        <tr>
                          <th>Candidate</th>
                          <th>Topic</th>
                          <th>Score</th>
                          <th>Submitted</th>
                        </tr>
                      </thead>
                      <tbody>
                        {textQueue.length === 0 ? (
                          <tr><td colSpan={4} style={{ textAlign: "center", padding: 24, color: "var(--text-muted, #4A5568)" }}>No assessments submitted yet.</td></tr>
                        ) : (
                          textQueue.map((t) => (
                            <tr key={t.id}>
                              <td>
                                <div className="sf-name-cell">
                                  <div className="sf-mini-avatar">{(t.studentName || "C").slice(0, 2).toUpperCase()}</div>
                                  <div style={{ fontWeight: 600 }}>{t.studentName}</div>
                                </div>
                              </td>
                              <td>{t.topic || t.assessmentType}</td>
                              <td>{t.foundationScore != null ? `${t.foundationScore} / 100` : "—"}</td>
                              <td style={{ color: "var(--text-muted, #4A5568)" }}>{t.submittedAt ? new Date(t.submittedAt).toLocaleDateString() : "—"}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* TAB MODULE: DEPARTMENT CRM + DATA */}
          {activeNav === "dept_crm_data" && (() => {
            // CRM Data aggregates & metrics
            const totalCands = dashData?.reportsData?.totalCandidates || candidatesList.length || 0;
            const totalComps = dashData?.reportsData?.totalCompanies || companiesList.length || 0;
            const totalAcademies = dashData?.reportsData?.totalAcademies || academiesList.length || dashData?.stats?.totalAcademies || 0;
            const verifiedCands = dashData?.reportsData?.verifiedCandidates || candidatesList.filter((c) => c.isVerified || (c.completedStages || []).length >= 8).length || 0;
            const verifiedComps = dashData?.reportsData?.verifiedCompanies || companiesList.filter((c) => c.kycStatus === "verified").length || 0;
            const totalRecords = totalCands + totalComps + totalAcademies;

            // Platform Data Hygiene metrics
            const candMobilePct = totalCands > 0 ? Math.round((candidatesList.filter((c) => c.mobile).length / Math.max(candidatesList.length, 1)) * 100) : 0;
            const candAadhaarPct = totalCands > 0 ? Math.round((candidatesList.filter((c) => c.aadhaarVerified).length / Math.max(candidatesList.length, 1)) * 100) : 0;
            const candResumePct = totalCands > 0 ? Math.round((candidatesList.filter((c) => c.resumeUrl || c.manualResume).length / Math.max(candidatesList.length, 1)) * 100) : 0;

            const compGstinPct = totalComps > 0 ? Math.round((companiesList.filter((c) => c.stage1a?.gstin || c.gstin).length / Math.max(companiesList.length, 1)) * 100) : 0;
            const compPocPct = totalComps > 0 ? Math.round((companiesList.filter((c) => c.pocName || c.contactName || c.stage1b?.pocname).length / Math.max(companiesList.length, 1)) * 100) : 0;
            const compJobsPct = totalComps > 0 ? Math.round((companiesList.filter((c) => (c.jobsCount || 0) > 0).length / Math.max(companiesList.length, 1)) * 100) : 0;

            // Pipeline stages - real per-stage counts come from the backend (dashData.pipeline).
            // If that response hasn't arrived yet, show honest zeros rather than a fabricated
            // funnel shape guessed from arbitrary percentages of totalCands.
            const pipelineStages = dashData?.pipeline || [
              { stage: "Basic Info", count: 0 },
              { stage: "Training Claim", count: 0 },
              { stage: "Certification", count: 0 },
              { stage: "Assessment", count: 0 },
              { stage: "Video Intro", count: 0 },
              { stage: "Live Charts", count: 0 },
              { stage: "Placed", count: 0, isPlaced: true },
            ];


            return (
              <div className="tt-content">
                <QueuePageHeader
                  icon={<i className="fa-solid fa-chart-line" style={{ color: "#059669" }}></i>}
                  accent="#0284C7"
                  title="CRM + Data Operations"
                  subtitle="Monitors cross-platform master database hygiene, candidate-to-employer pipeline conversion, data completeness ratios, and the live staff verification audit trail."
                  pills={
                    <>
                      <StatPill count={totalRecords} label="TOTAL CRM RECORDS" tone="pending" />
                      <StatPill count={verifiedCands} label="CANDIDATES VERIFIED" tone="good" />
                      <StatPill count={verifiedComps} label="COMPANIES VERIFIED" tone="good" />
                    </>
                  }
                />

                {/* KPI TILES GRID */}
                <div className="tt-kpi-grid" style={{ gridTemplateColumns: "repeat(4, 1fr)", marginTop: 16 }}>
                  <div className="tt-kpi">
                    <div className="tt-kpi-icon" style={{ background: "linear-gradient(135deg, #0284C7, #0369A1)" }}>
                      <Icon name="database" size={18} />
                    </div>
                    <div className="tt-kpi-label">Candidate Profiles</div>
                    <div className="tt-kpi-value">{totalCands}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted, #4A5568)", marginTop: 4 }}>
                      {verifiedCands} fully verified ({totalCands > 0 ? Math.round((verifiedCands / totalCands) * 100) : 0}%)
                    </div>
                  </div>
                  <div className="tt-kpi">
                    <div className="tt-kpi-icon" style={{ background: "linear-gradient(135deg, #10B981, #059669)" }}>
                      <Icon name="buildingGrid" size={18} />
                    </div>
                    <div className="tt-kpi-label">Registered Employers</div>
                    <div className="tt-kpi-value">{totalComps}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted, #4A5568)", marginTop: 4 }}>
                      {verifiedComps} Gold KYC verified ({totalComps > 0 ? Math.round((verifiedComps / totalComps) * 100) : 0}%)
                    </div>
                  </div>
                  <div className="tt-kpi">
                    <div className="tt-kpi-icon" style={{ background: "linear-gradient(135deg, #F59E0B, #D97706)" }}>
                      <Icon name="graduation" size={18} />
                    </div>
                    <div className="tt-kpi-label">Partner Academies</div>
                    <div className="tt-kpi-value">{totalAcademies}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted, #4A5568)", marginTop: 4 }}>
                      Direct candidate sourcing channels
                    </div>
                  </div>
                  <div className="tt-kpi">
                    <div className="tt-kpi-icon" style={{ background: "linear-gradient(135deg, #8B5CF6, #6D28D9)" }}>
                      <Icon name="award" size={18} />
                    </div>
                    <div className="tt-kpi-label">Platform Placement Index</div>
                    <div className="tt-kpi-value">{dashData?.reportsData?.placementRate || "0%"}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted, #4A5568)", marginTop: 4 }}>
                      {dashData?.stats?.placedThisMonth || 0} placed this calendar month
                    </div>
                  </div>
                </div>

                {/* PIPELINE DATA FUNNEL & DROP-OFF */}
                <div className="tt-card" style={{ marginTop: 20 }}>
                  <div className="tt-card-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--border-light, #E2E8F0)", paddingBottom: 14, marginBottom: 18 }}>
                    <div>
                      <div className="tt-card-title" style={{ fontSize: 16, fontWeight: 700, color: "var(--navy, #0A1F3D)" }}>Candidate Verification Pipeline Health</div>
                      <div className="tt-card-sub" style={{ fontSize: 12, color: "var(--text-muted, #4A5568)" }}>Live distribution of candidate records across the 7 verification and placement gates</div>
                    </div>
                    <span style={{ fontSize: 11, background: "#EFF6FF", color: "#1D4ED8", padding: "4px 10px", borderRadius: 999, fontWeight: 700 }}>
                      {totalCands} Total Pipeline Candidates
                    </span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 12 }}>
                    {pipelineStages.map((stg, i) => {
                      const pctOfTotal = totalCands > 0 ? Math.round(((stg.count || 0) / totalCands) * 100) : 0;
                      const isPlaced = stg.isPlaced || i === pipelineStages.length - 1;
                      return (
                        <div key={i} style={{ background: isPlaced ? "linear-gradient(135deg, #F0FDF4, #DCFCE7)" : "#F8FAFC", border: isPlaced ? "1px solid #86EFAC" : "1px solid #E2E8F0", borderRadius: 12, padding: "14px 12px", textAlign: "center", position: "relative" }}>
                          <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", color: isPlaced ? "#15803D" : "#64748B", letterSpacing: "0.05em", marginBottom: 4 }}>
                            Gate {i + 1}
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: isPlaced ? "#166534" : "var(--navy, #0A1F3D)", marginBottom: 8 }}>
                            {stg.stage}
                          </div>
                          <div style={{ fontSize: 22, fontWeight: 800, color: isPlaced ? "#15803D" : "#0284C7", fontFamily: "'Bricolage Grotesque', sans-serif" }}>
                            {stg.count || 0}
                          </div>
                          <div style={{ marginTop: 8, background: isPlaced ? "#BBF7D0" : "#E2E8F0", borderRadius: 999, height: 6, overflow: "hidden" }}>
                            <div style={{ background: isPlaced ? "#16A34A" : "#3B82F6", height: "100%", width: `${Math.min(pctOfTotal, 100)}%`, borderRadius: 999 }} />
                          </div>
                          <div style={{ fontSize: 10.5, color: isPlaced ? "#166534" : "#64748B", marginTop: 6, fontWeight: 600 }}>
                            {pctOfTotal}% conversion
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* DATA HYGIENE & RECORD INTEGRITY CARDS */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 20 }}>
                  {/* Candidate Profile Completeness */}
                  <div className="tt-card" style={{ padding: 20 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
                      <div style={{ width: 36, height: 36, borderRadius: 10, background: "#EFF6FF", color: "#2563EB", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <Icon name="user" size={18} />
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--navy, #0A1F3D)" }}>Candidate Data Completeness</div>
                        <div style={{ fontSize: 11.5, color: "var(--text-muted, #4A5568)" }}>Profile attribute verification & document attachment rates</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                          <span>Mobile Contact Captured</span>
                          <span>{candMobilePct}% ({candidatesList.filter((c) => c.mobile).length} / {candidatesList.length || 1})</span>
                        </div>
                        <div style={{ background: "#E2E8F0", height: 7, borderRadius: 999, overflow: "hidden" }}>
                          <div style={{ background: "#3B82F6", height: "100%", width: `${candMobilePct}%` }} />
                        </div>
                      </div>
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                          <span>Aadhaar Identity Verified (OTP KYC)</span>
                          <span>{candAadhaarPct}% ({candidatesList.filter((c) => c.aadhaarVerified).length} / {candidatesList.length || 1})</span>
                        </div>
                        <div style={{ background: "#E2E8F0", height: 7, borderRadius: 999, overflow: "hidden" }}>
                          <div style={{ background: "#10B981", height: "100%", width: `${candAadhaarPct}%` }} />
                        </div>
                      </div>
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                          <span>Resume Uploaded / Structured CV</span>
                          <span>{candResumePct}% ({candidatesList.filter((c) => c.resumeUrl || c.manualResume).length} / {candidatesList.length || 1})</span>
                        </div>
                        <div style={{ background: "#E2E8F0", height: 7, borderRadius: 999, overflow: "hidden" }}>
                          <div style={{ background: "#F59E0B", height: "100%", width: `${candResumePct}%` }} />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Employer Account Completeness */}
                  <div className="tt-card" style={{ padding: 20 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
                      <div style={{ width: 36, height: 36, borderRadius: 10, background: "#F0FDF4", color: "#16A34A", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <Icon name="buildingGrid" size={18} />
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--navy, #0A1F3D)" }}>Employer Data Completeness</div>
                        <div style={{ fontSize: 11.5, color: "var(--text-muted, #4A5568)" }}>Tax documents, point of contact, and requisition activity</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                          <span>GSTIN & Corporate PAN Captured</span>
                          <span>{compGstinPct}% ({companiesList.filter((c) => c.stage1a?.gstin || c.gstin).length} / {companiesList.length || 1})</span>
                        </div>
                        <div style={{ background: "#E2E8F0", height: 7, borderRadius: 999, overflow: "hidden" }}>
                          <div style={{ background: "#10B981", height: "100%", width: `${compGstinPct}%` }} />
                        </div>
                      </div>
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                          <span>Designated POC Contact Available</span>
                          <span>{compPocPct}% ({companiesList.filter((c) => c.pocName || c.contactName || c.stage1b?.pocname).length} / {companiesList.length || 1})</span>
                        </div>
                        <div style={{ background: "#E2E8F0", height: 7, borderRadius: 999, overflow: "hidden" }}>
                          <div style={{ background: "#3B82F6", height: "100%", width: `${compPocPct}%` }} />
                        </div>
                      </div>
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                          <span>Active Job Requisitions Posted</span>
                          <span>{compJobsPct}% ({companiesList.filter((c) => (c.jobsCount || 0) > 0).length} / {companiesList.length || 1})</span>
                        </div>
                        <div style={{ background: "#E2E8F0", height: 7, borderRadius: 999, overflow: "hidden" }}>
                          <div style={{ background: "#8B5CF6", height: "100%", width: `${compJobsPct}%` }} />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            );
          })()}

          {/* TAB MODULE: DEPARTMENT SUCCESS + REVENUE */}
          {activeNav === "dept_success_revenue" && (() => {
            // Compute revenue & plan statistics
            const freeComps = companiesList.filter((c) => !c.plan || c.plan === "free");
            const growthComps = companiesList.filter((c) => c.plan === "growth");
            const enterpriseComps = companiesList.filter((c) => c.plan === "enterprise");

            const GROWTH_PRICE = 4999;
            const ENTERPRISE_PRICE = 19999;
            const monthlyRevenue = growthComps.length * GROWTH_PRICE + enterpriseComps.length * ENTERPRISE_PRICE;
            const annualRunRate = monthlyRevenue * 12;

            // Candidates placed or in final hiring stages
            const placedCandidates = candidatesList.filter((c) => {
              const isCompleted = (c.completedStages || []).length >= 8;
              const isHired = (c.applicationMetrics?.hired || 0) > 0;
              const isOffered = (c.applicationMetrics?.offered || 0) > 0;
              return isCompleted || isHired || isOffered || c.currentStage >= 8 || c.isVerified;
            });

            const totalPlacedCount = dashData?.reportsData?.verifiedCandidates || placedCandidates.filter((c) => (c.completedStages || []).length >= 8 || (c.applicationMetrics?.hired || 0) > 0).length || 0;
            const placedThisMonth = dashData?.stats?.placedThisMonth || 0;
            const placementRate = dashData?.reportsData?.placementRate || "0%";

            // Filters for Placed candidates tab
            const filteredPlaced = placedCandidates.filter((c) => {
              if (placedStatusFilter === "hired") {
                if ((c.applicationMetrics?.hired || 0) <= 0 && (c.completedStages || []).length < 8) return false;
              } else if (placedStatusFilter === "offered") {
                if ((c.applicationMetrics?.offered || 0) <= 0) return false;
              } else if (placedStatusFilter === "verified") {
                if (!c.isVerified && (c.completedStages || []).length < 8) return false;
              }

              if (placedSearch.trim()) {
                const q = placedSearch.trim().toLowerCase();
                const nameMatch = (c.fullName || "").toLowerCase().includes(q);
                const roleMatch = (c.currentRole || "").toLowerCase().includes(q);
                const emailMatch = (c.email || "").toLowerCase().includes(q);
                const cityMatch = (c.city || "").toLowerCase().includes(q);
                if (!nameMatch && !roleMatch && !emailMatch && !cityMatch) return false;
              }
              return true;
            });

            // Filters for Companies subscription tab
            const filteredCompaniesSub = companiesList.filter((comp) => {
              if (revPlanFilter !== "all") {
                const p = comp.plan || "free";
                if (p !== revPlanFilter) return false;
              }
              if (revCompanySearch.trim()) {
                const q = revCompanySearch.trim().toLowerCase();
                const nameMatch = (comp.companyName || "").toLowerCase().includes(q);
                const legalMatch = (comp.legalName || "").toLowerCase().includes(q);
                const emailMatch = (comp.email || "").toLowerCase().includes(q);
                if (!nameMatch && !legalMatch && !emailMatch) return false;
              }
              return true;
            });

            return (
              <div className="tt-content">
                <QueuePageHeader
                  icon={<i className="fa-solid fa-sack-dollar" style={{ color: "#D97706" }}></i>}
                  accent="#059669"
                  title="Success + Revenue"
                  subtitle="Tracks candidate placement velocity, hiring outcomes, employer subscriptions, and platform Monthly Recurring Revenue (MRR)."
                  pills={
                    <>
                      <StatPill count={`₹${monthlyRevenue.toLocaleString("en-IN")}`} label="EST. MRR" tone="good" />
                      <StatPill count={totalPlacedCount} label="TOTAL PLACED" tone="good" />
                      <StatPill count={placedThisMonth} label="PLACED THIS MONTH" tone="pending" />
                      <StatPill count={growthComps.length + enterpriseComps.length} label="PAID SUBSCRIBERS" tone="good" />
                    </>
                  }
                />

                {/* REVENUE & PLACEMENT TOP STATS */}
                <div className="tt-kpi-grid" style={{ gridTemplateColumns: "repeat(4, 1fr)", marginTop: 16 }}>
                  <div className="tt-kpi">
                    <div className="tt-kpi-icon" style={{ background: "linear-gradient(135deg, #059669, #047857)" }}>
                      <Icon name="trendingUp" size={18} />
                    </div>
                    <div className="tt-kpi-label">Estimated MRR</div>
                    <div className="tt-kpi-value">₹{monthlyRevenue.toLocaleString("en-IN")}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted, #4A5568)", marginTop: 4 }}>
                      Annual Run Rate: ₹{(annualRunRate / 100000).toFixed(1)} Lakhs ARR
                    </div>
                  </div>

                  <div className="tt-kpi">
                    <div className="tt-kpi-icon" style={{ background: "linear-gradient(135deg, #D97706, #B45309)" }}>
                      <Icon name="award" size={18} />
                    </div>
                    <div className="tt-kpi-label">Placement Success Rate</div>
                    <div className="tt-kpi-value">{placementRate}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted, #4A5568)", marginTop: 4 }}>
                      {totalPlacedCount} placed out of {candidatesList.length || dashData?.reportsData?.totalCandidates || 0} candidates
                    </div>
                  </div>

                  <div className="tt-kpi">
                    <div className="tt-kpi-icon" style={{ background: "linear-gradient(135deg, #2563EB, #1D4ED8)" }}>
                      <Icon name="clock" size={18} />
                    </div>
                    <div className="tt-kpi-label">Placed This Month</div>
                    <div className="tt-kpi-value">{placedThisMonth}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted, #4A5568)", marginTop: 4 }}>
                      Verified immediate joiners placed
                    </div>
                  </div>

                  <div className="tt-kpi">
                    <div className="tt-kpi-icon" style={{ background: "linear-gradient(135deg, #7C3AED, #6D28D9)" }}>
                      <Icon name="shieldCheck" size={18} />
                    </div>
                    <div className="tt-kpi-label">Paying Employers</div>
                    <div className="tt-kpi-value">{growthComps.length + enterpriseComps.length}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted, #4A5568)", marginTop: 4 }}>
                      {growthComps.length} Growth, {enterpriseComps.length} Enterprise
                    </div>
                  </div>
                </div>

                {/* PLAN SUBSCRIPTION TIERS CARDS */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginTop: 20 }}>
                  {/* Free Plan */}
                  <div className="tt-card" style={{ padding: 18, borderTop: "4px solid #94A3B8" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div>
                        <span style={{ fontSize: 10.5, fontWeight: 800, textTransform: "uppercase", background: "#F1F5F9", color: "#475569", padding: "3px 8px", borderRadius: 6 }}>
                          STARTER
                        </span>
                        <div style={{ fontSize: 17, fontWeight: 800, color: "var(--navy, #0A1F3D)", marginTop: 6 }}>Free Tier</div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: 18, fontWeight: 800, color: "#64748B" }}>₹0</div>
                        <div style={{ fontSize: 10, color: "#94A3B8" }}>per month</div>
                      </div>
                    </div>
                    <div style={{ margin: "12px 0", fontSize: 12, color: "#64748B" }}>
                      Includes 1 active job post, basic candidate matching.
                    </div>
                    <div style={{ padding: "8px 12px", background: "#F8FAFC", borderRadius: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: "#475569" }}>Active Accounts</span>
                      <span style={{ fontSize: 14, fontWeight: 800, color: "var(--navy, #0A1F3D)" }}>{freeComps.length}</span>
                    </div>
                  </div>

                  {/* Growth Plan */}
                  <div className="tt-card" style={{ padding: 18, borderTop: "4px solid #3B82F6" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div>
                        <span style={{ fontSize: 10.5, fontWeight: 800, textTransform: "uppercase", background: "#EFF6FF", color: "#1D4ED8", padding: "3px 8px", borderRadius: 6 }}>
                          PROFESSIONAL
                        </span>
                        <div style={{ fontSize: 17, fontWeight: 800, color: "var(--navy, #0A1F3D)", marginTop: 6 }}>Growth Tier</div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: 18, fontWeight: 800, color: "#2563EB" }}>₹4,999</div>
                        <div style={{ fontSize: 10, color: "#94A3B8" }}>per month</div>
                      </div>
                    </div>
                    <div style={{ margin: "12px 0", fontSize: 12, color: "#64748B" }}>
                      Up to 5 active job posts + candidate pool database search.
                    </div>
                    <div style={{ padding: "8px 12px", background: "#EFF6FF", borderRadius: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: "#1E40AF" }}>Active Accounts ({growthComps.length})</span>
                      <span style={{ fontSize: 14, fontWeight: 800, color: "#1D4ED8" }}>₹{(growthComps.length * GROWTH_PRICE).toLocaleString("en-IN")}/mo</span>
                    </div>
                  </div>

                  {/* Enterprise Plan */}
                  <div className="tt-card" style={{ padding: 18, borderTop: "4px solid #E5A82E" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div>
                        <span style={{ fontSize: 10.5, fontWeight: 800, textTransform: "uppercase", background: "#FEF3C7", color: "#92400E", padding: "3px 8px", borderRadius: 6 }}>
                          UNLIMITED
                        </span>
                        <div style={{ fontSize: 17, fontWeight: 800, color: "var(--navy, #0A1F3D)", marginTop: 6 }}>Enterprise Tier</div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: 18, fontWeight: 800, color: "#B45309" }}>₹19,999</div>
                        <div style={{ fontSize: 10, color: "#94A3B8" }}>per month</div>
                      </div>
                    </div>
                    <div style={{ margin: "12px 0", fontSize: 12, color: "#64748B" }}>
                      Unlimited active job posts + dedicated account manager & priority audit.
                    </div>
                    <div style={{ padding: "8px 12px", background: "#FFFBEB", borderRadius: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: "#92400E" }}>Active Accounts ({enterpriseComps.length})</span>
                      <span style={{ fontSize: 14, fontWeight: 800, color: "#B45309" }}>₹{(enterpriseComps.length * ENTERPRISE_PRICE).toLocaleString("en-IN")}/mo</span>
                    </div>
                  </div>
                </div>

                {/* VIEW TABS SELECTOR */}
                <div style={{ display: "flex", gap: 8, marginTop: 24, borderBottom: "2px solid #E2E8F0", paddingBottom: 1 }}>
                  <button
                    type="button"
                    onClick={() => setRevTab("placed")}
                    style={{
                      background: revTab === "placed" ? "#FFFFFF" : "transparent",
                      border: "none",
                      borderBottom: revTab === "placed" ? "3px solid #059669" : "3px solid transparent",
                      padding: "10px 18px",
                      fontWeight: 700,
                      fontSize: 13.5,
                      color: revTab === "placed" ? "#059669" : "#64748B",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      borderRadius: "6px 6px 0 0",
                    }}
                  >
                    <><i className="fa-solid fa-graduation-cap" style={{ marginRight: 6 }}></i> Placed & Hired Candidates</>
                    <span style={{ fontSize: 11, background: revTab === "placed" ? "#DCFCE7" : "#E2E8F0", color: revTab === "placed" ? "#166534" : "#475569", padding: "2px 7px", borderRadius: 999 }}>
                      {placedCandidates.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRevTab("subscriptions")}
                    style={{
                      background: revTab === "subscriptions" ? "#FFFFFF" : "transparent",
                      border: "none",
                      borderBottom: revTab === "subscriptions" ? "3px solid #2563EB" : "3px solid transparent",
                      padding: "10px 18px",
                      fontWeight: 700,
                      fontSize: 13.5,
                      color: revTab === "subscriptions" ? "#2563EB" : "#64748B",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      borderRadius: "6px 6px 0 0",
                    }}
                  >
                    <><i className="fa-solid fa-building" style={{ marginRight: 6 }}></i> Employer Subscriptions & Monetization</>
                    <span style={{ fontSize: 11, background: revTab === "subscriptions" ? "#DBEAFE" : "#E2E8F0", color: revTab === "subscriptions" ? "#1E40AF" : "#475569", padding: "2px 7px", borderRadius: 999 }}>
                      {companiesList.length}
                    </span>
                  </button>
                </div>

                {/* TAB CONTENT: PLACED CANDIDATES */}
                {revTab === "placed" && (
                  <div className="tt-card" style={{ marginTop: 14 }}>
                    {/* Filters */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
                      <div style={{ display: "flex", gap: 10, flex: 1, minWidth: 260 }}>
                        <input
                          type="text"
                          placeholder="Search placed candidate by name, role, email, city..."
                          value={placedSearch}
                          onChange={(e) => setPlacedSearch(e.target.value)}
                          className="sf-search-input"
                          style={{ flex: 1, padding: "8px 12px", fontSize: 13, border: "1px solid var(--border-light, #E2E8F0)", borderRadius: 8 }}
                        />
                        <select
                          value={placedStatusFilter}
                          onChange={(e) => setPlacedStatusFilter(e.target.value)}
                          style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid var(--border-light, #E2E8F0)", fontSize: 13, background: "#fff", color: "var(--navy, #0A1F3D)", fontWeight: 600 }}
                        >
                          <option value="all">All Placement Stages</option>
                          <option value="hired">Hired / Placed (Stage 8)</option>
                          <option value="offered">Offer Extended</option>
                          <option value="verified">Fully Verified (Gold Badge)</option>
                        </select>
                      </div>
                      <div style={{ fontSize: 12, color: "#64748B" }}>
                        Showing {filteredPlaced.length} candidates
                      </div>
                    </div>

                    {/* Table */}
                    <div className="sf-table-wrap">
                      <table className="staff-table" style={{ width: "100%", borderCollapse: "collapse" }}>
                        <thead>
                          <tr style={{ background: "#F8FAFC", borderBottom: "1px solid var(--border-light, #E2E8F0)" }}>
                            <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Candidate</th>
                            <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Role & City</th>
                            <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Academy / Source</th>
                            <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Verification Status</th>
                            <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Placement / Hiring Status</th>
                            <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Expected CTC</th>
                            <th style={{ padding: "10px 14px", textAlign: "right", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredPlaced.length === 0 ? (
                            <tr>
                              <td colSpan={7} style={{ textAlign: "center", padding: 36, color: "var(--text-muted, #4A5568)" }}>
                                No placed candidates matched the filter criteria.
                              </td>
                            </tr>
                          ) : (
                            filteredPlaced.map((cand) => {
                              const isFullyVerified = cand.isVerified || (cand.completedStages || []).length >= 8;
                              const hiredCount = cand.applicationMetrics?.hired || 0;
                              const offeredCount = cand.applicationMetrics?.offered || 0;
                              const ctc = cand.stage8?.expectedCtc || cand.stage1?.expectedSalary || cand.stage1?.currentSalary || "As per industry";

                              return (
                                <tr key={cand._id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                                  <td style={{ padding: "12px 14px" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                      <div style={{ width: 34, height: 34, borderRadius: "50%", background: "#0A1F3D", color: "#E5A82E", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 12 }}>
                                        {(cand.fullName || "C").slice(0, 2).toUpperCase()}
                                      </div>
                                      <div>
                                        <div style={{ fontWeight: 700, fontSize: 13, color: "var(--navy, #0A1F3D)" }}>{cand.fullName}</div>
                                        <div style={{ fontSize: 11, color: "#64748B" }}>{cand.email}</div>
                                      </div>
                                    </div>
                                  </td>
                                  <td style={{ padding: "12px 14px" }}>
                                    <div style={{ fontWeight: 600, fontSize: 12.5, color: "#1E293B" }}>{cand.currentRole || "Medical Coding Specialist"}</div>
                                    <div style={{ fontSize: 11, color: "#64748B" }}>{cand.city || "Pan India"}</div>
                                  </td>
                                  <td style={{ padding: "12px 14px", fontSize: 12, color: "#475569" }}>
                                    {cand.stage2?.academyName || cand.stage2?.institute || "Direct Onboarding"}
                                  </td>
                                  <td style={{ padding: "12px 14px" }}>
                                    {isFullyVerified ? (
                                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "#FEF3C7", color: "#92400E", padding: "3px 8px", borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
                                        <><i className="fa-solid fa-star" style={{ color: "#E5A82E", marginRight: 5 }}></i> Gold Certified (8/8)</>
                                      </span>
                                    ) : (
                                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "#EFF6FF", color: "#1E40AF", padding: "3px 8px", borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
                                        Stage {(cand.displayStages || cand.completedStages || []).length}/8 Complete
                                      </span>
                                    )}
                                  </td>
                                  <td style={{ padding: "12px 14px" }}>
                                    {hiredCount > 0 ? (
                                      <span style={{ background: "#DCFCE7", color: "#166534", padding: "3px 8px", borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
                                        <><i className="fa-solid fa-check" style={{ color: "#10B981", marginRight: 5 }}></i> Hired & Placed</>
                                      </span>
                                    ) : offeredCount > 0 ? (
                                      <span style={{ background: "#E0E7FF", color: "#3730A3", padding: "3px 8px", borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
                                        <><i className="fa-solid fa-star" style={{ color: "#F59E0B", marginRight: 5 }}></i> Offer Extended</>
                                      </span>
                                    ) : (
                                      <span style={{ background: "#FEF3C7", color: "#92400E", padding: "3px 8px", borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
                                        Ready for Immediate Joining
                                      </span>
                                    )}
                                  </td>
                                  <td style={{ padding: "12px 14px", fontSize: 12, fontWeight: 600, color: "#0F172A" }}>
                                    {ctc}
                                  </td>
                                  <td style={{ padding: "12px 14px", textAlign: "right" }}>
                                    <button
                                      type="button"
                                      className="sf-action-btn outline"
                                      style={{ fontSize: 11.5, padding: "5px 10px" }}
                                      onClick={() => {
                                        setSelectedCandidate(cand);
                                        setCandidateModalTab("identity");
                                      }}
                                    >
                                      Inspect Profile →
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* TAB CONTENT: EMPLOYER SUBSCRIPTIONS & MONETIZATION */}
                {revTab === "subscriptions" && (
                  <div className="tt-card" style={{ marginTop: 14 }}>
                    {/* Filters */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
                      <div style={{ display: "flex", gap: 10, flex: 1, minWidth: 260 }}>
                        <input
                          type="text"
                          placeholder="Search company by name, legal name, email..."
                          value={revCompanySearch}
                          onChange={(e) => setRevCompanySearch(e.target.value)}
                          className="sf-search-input"
                          style={{ flex: 1, padding: "8px 12px", fontSize: 13, border: "1px solid var(--border-light, #E2E8F0)", borderRadius: 8 }}
                        />
                        <select
                          value={revPlanFilter}
                          onChange={(e) => setRevPlanFilter(e.target.value)}
                          style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid var(--border-light, #E2E8F0)", fontSize: 13, background: "#fff", color: "var(--navy, #0A1F3D)", fontWeight: 600 }}
                        >
                          <option value="all">All Subscription Plans</option>
                          <option value="enterprise">Enterprise Tier (₹19,999/mo)</option>
                          <option value="growth">Growth Tier (₹4,999/mo)</option>
                          <option value="free">Free Starter Tier (₹0)</option>
                        </select>
                      </div>
                      <div style={{ fontSize: 12, color: "#64748B" }}>
                        Showing {filteredCompaniesSub.length} employer accounts
                      </div>
                    </div>

                    {/* Table */}
                    <div className="sf-table-wrap">
                      <table className="staff-table" style={{ width: "100%", borderCollapse: "collapse" }}>
                        <thead>
                          <tr style={{ background: "#F8FAFC", borderBottom: "1px solid var(--border-light, #E2E8F0)" }}>
                            <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Company Name</th>
                            <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Current Plan</th>
                            <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Monthly Value</th>
                            <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>KYC Status</th>
                            <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Active Job Posts</th>
                            <th style={{ padding: "10px 14px", textAlign: "right", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Assign / Change Plan</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCompaniesSub.length === 0 ? (
                            <tr>
                              <td colSpan={6} style={{ textAlign: "center", padding: 36, color: "var(--text-muted, #4A5568)" }}>
                                No employer accounts matched the subscription criteria.
                              </td>
                            </tr>
                          ) : (
                            filteredCompaniesSub.map((comp) => {
                              const planId = comp.plan || "free";
                              const isGrowth = planId === "growth";
                              const isEnt = planId === "enterprise";
                              const planPrice = isEnt ? ENTERPRISE_PRICE : isGrowth ? GROWTH_PRICE : 0;
                              const planBadgeStyle = isEnt
                                ? { bg: "#FEF3C7", text: "#92400E", border: "#FCD34D", label: "Enterprise" }
                                : isGrowth
                                ? { bg: "#EFF6FF", text: "#1E40AF", border: "#93C5FD", label: "Growth" }
                                : { bg: "#F1F5F9", text: "#475569", border: "#CBD5E1", label: "Free" };

                              return (
                                <tr key={comp._id || comp.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                                  <td style={{ padding: "12px 14px" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                      <div style={{ width: 34, height: 34, borderRadius: 8, background: "#0A1F3D", color: "#E5A82E", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 13 }}>
                                        {(comp.companyName || comp.legalName || "C").slice(0, 2).toUpperCase()}
                                      </div>
                                      <div>
                                        <div style={{ fontWeight: 700, fontSize: 13, color: "var(--navy, #0A1F3D)" }}>{comp.companyName || comp.legalName || "Unnamed Company"}</div>
                                        <div style={{ fontSize: 11, color: "#64748B" }}>{comp.email}</div>
                                      </div>
                                    </div>
                                  </td>
                                  <td style={{ padding: "12px 14px" }}>
                                    <span style={{ display: "inline-block", padding: "3px 10px", borderRadius: 999, fontSize: 11, fontWeight: 800, background: planBadgeStyle.bg, color: planBadgeStyle.text, border: `1px solid ${planBadgeStyle.border}` }}>
                                      {planBadgeStyle.label}
                                    </span>
                                  </td>
                                  <td style={{ padding: "12px 14px", fontSize: 13, fontWeight: 700, color: planPrice > 0 ? "#059669" : "#64748B" }}>
                                    ₹{planPrice.toLocaleString("en-IN")}/mo
                                  </td>
                                  <td style={{ padding: "12px 14px" }}>
                                    {comp.kycStatus === "verified" ? (
                                      <span style={{ fontSize: 11, fontWeight: 700, color: "#166534", background: "#DCFCE7", padding: "3px 8px", borderRadius: 6 }}>
                                        <><i className="fa-solid fa-shield-check" style={{ color: "#10B981", marginRight: 5 }}></i> KYC Verified</>
                                      </span>
                                    ) : (
                                      <span style={{ fontSize: 11, fontWeight: 700, color: "#92400E", background: "#FEF3C7", padding: "3px 8px", borderRadius: 6 }}>
                                        KYC {comp.kycStatus || "Pending"}
                                      </span>
                                    )}
                                  </td>
                                  <td style={{ padding: "12px 14px", fontSize: 12.5, fontWeight: 600, color: "#334155" }}>
                                    {comp.jobsCount || 0} {isEnt ? "(Unlimited slot)" : isGrowth ? "/ 5 slots" : "/ 1 slot"}
                                  </td>
                                  <td style={{ padding: "12px 14px", textAlign: "right" }}>
                                    <select
                                      value={planId}
                                      onChange={(e) => handleAssignPlan(comp._id || comp.id, e.target.value)}
                                      style={{
                                        padding: "5px 10px",
                                        borderRadius: 6,
                                        border: "1px solid var(--border-light, #E2E8F0)",
                                        fontSize: 12,
                                        fontWeight: 700,
                                        background: "#FFFFFF",
                                        color: "var(--navy, #0A1F3D)",
                                        cursor: "pointer",
                                      }}
                                    >
                                      <option value="free">Switch to Free</option>
                                      <option value="growth">Switch to Growth (₹4,999)</option>
                                      <option value="enterprise">Switch to Enterprise (₹19,999)</option>
                                    </select>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* TAB MODULE: OTHER DEPARTMENTS FALLBACK */}
          {activeNav.startsWith("dept_") &&
            !["dept_candidate_acquisition", "dept_company_relations", "dept_assessment_video", "dept_crm_data", "dept_success_revenue"].includes(activeNav) &&
            DEPARTMENTS[activeNav] && (() => {
            const dept = DEPARTMENTS[activeNav];
            const live = getDeptLiveData(activeNav, dashData);
            return (
              <div className="tt-content">
                {/* WELCOME-STYLE HERO BANNER */}
                <div className="sf-welcome">
                  <div className="sf-welcome-row">
                    <div className="sf-welcome-info">
                      <div className="sf-greet" style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span style={{ fontSize: 26, lineHeight: 1 }}>{dept.icon}</span> {dept.title}
                      </div>
                      <div className="sf-meta">
                        {dept.isMine && <span className="sf-day-pill">YOUR TEAM</span>}
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, maxWidth: 520 }}>{dept.description}</span>
                      </div>
                    </div>
                    {live.hero && (
                      <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                        <div style={{ fontSize: 11, opacity: 0.7, letterSpacing: "0.06em", fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>{live.hero.label}</div>
                        <div style={{ fontFamily: "'Bricolage Grotesque', sans-serif", fontSize: 32, fontWeight: 700, color: "var(--gold)", lineHeight: 1 }}>
                          {live.hero.value}
                        </div>
                        {live.hero.unit && <div style={{ fontSize: 11, opacity: 0.7, marginTop: 4 }}>{live.hero.unit}</div>}
                      </div>
                    )}
                  </div>
                </div>

                {/* KPI TILES - real, from dashData (see getDeptLiveData) */}
                {live.tiles.length > 0 ? (
                  <div className="tt-kpi-grid tt-kpi-grid-3">
                    {live.tiles.map((s, idx) => (
                      <div key={idx} className="tt-kpi">
                        <div className={`tt-kpi-icon ${s.cls}`}><Icon name={s.icon} size={18} /></div>
                        <div className="tt-kpi-label">{s.label}</div>
                        <div className="tt-kpi-value">{s.value}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="tt-card" style={{ padding: 24, textAlign: "center", color: "var(--text-muted, #4A5568)", fontSize: 13 }}>
                    No live metrics are wired up for this department yet.
                  </div>
                )}

                {/* QUICK ACTION CARDS - only real, working actions */}
                {live.actions && live.actions.length > 0 && (
                  <div className="sf-actions-grid" style={{ gridTemplateColumns: `repeat(${live.actions.length}, 1fr)` }}>
                    {live.actions.map((act, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className="sf-action"
                        onClick={() => setActiveNav(act.modalNav)}
                      >
                        <div className={`sf-action-icon ${act.cls}`}><Icon name={act.icon} size={22} /></div>
                        <div className="sf-action-title">{act.title}</div>
                        <div className="sf-action-desc">{act.desc}</div>
                        <div className="sf-action-cta">Open →</div>
                      </button>
                    ))}
                  </div>
                )}

                {/* MAPPING ENGINE: manual match approval / override for candidate -> company shortlists */}
                {activeNav === "dept_mapping_engine" && <MappingEnginePanel getAuthHeader={getAuthHeader} showToast={showToast} />}
              </div>
            );
          })()}

          {/* DAILY CANDIDATE UPDATES: company-wise final discussions and offers per day, by Talentera point of contact */}
          {activeNav === "daily_updates" && (
            <div className="tt-content">
              <QueuePageHeader
                icon={<i className="fa-solid fa-calendar-day" style={{ color: "#5B21B6" }}></i>}
                accent="#5B21B6"
                title="Daily Candidate Updates"
                subtitle="Company-wise view of candidates attending final discussions and receiving offers each day, for the companies you handle as Talentera point of contact."
              />
              <DailyUpdatesPanel getAuthHeader={getAuthHeader} showToast={showToast} />
            </div>
          )}

          {/* TAB MODULE 2: KYC VERIFICATION */}
          {activeNav === "kyc" && (
            <div className="tt-content">
              <QueuePageHeader
                icon={<i className="fa-solid fa-magnifying-glass" style={{ color: "#2563EB" }}></i>}
                accent="var(--navy, #0A1F3D)"
                title="KYC Verification"
                subtitle={
                  kycQueueType === "college"
                    ? "Review the colleges registered with Talentera: profile, KYC verification, student batches, departments and placements."
                    : kycQueueType === "academy"
                    ? "Audit institutional registration, GSTIN, PAN, and KYC certificates submitted by partner academies before granting the Verified Partner tier."
                    : "Audit business registration, GSTIN, PAN, and KYC certificates submitted by employer accounts before granting the Gold Trust Badge."
                }
                pills={
                  <>
                    <StatPill count={kycQueueType === "college" ? collegeKycCounts.pending : kycQueueType === "academy" ? academyKycCounts.pending : kycCounts.pending} label="PENDING" tone="pending" />
                    <StatPill count={kycQueueType === "college" ? collegeKycCounts.verified : kycQueueType === "academy" ? academyKycCounts.verified : kycCounts.verified} label="VERIFIED" tone="good" />
                    <StatPill count={kycQueueType === "college" ? collegeKycCounts.rejected : kycQueueType === "academy" ? academyKycCounts.rejected : kycCounts.rejected} label="REJECTED" tone="bad" />
                  </>
                }
              />

              {/* KYC SOURCE TOGGLE: Company KYC vs Academy KYC */}
              <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                <button
                  type="button"
                  onClick={() => setKycQueueType("company")}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "10px 18px",
                    borderRadius: 10,
                    border: kycQueueType === "company" ? "1px solid var(--navy, #0A1F3D)" : "1px solid #E2E8F0",
                    background: kycQueueType === "company" ? "var(--navy, #0A1F3D)" : "#fff",
                    color: kycQueueType === "company" ? "#fff" : "#475569",
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  <i className="fa-solid fa-building"></i> Company KYC
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      padding: "1px 7px",
                      borderRadius: 999,
                      background: kycQueueType === "company" ? "rgba(255,255,255,0.18)" : "#EEF2F7",
                      color: kycQueueType === "company" ? "#fff" : "var(--navy, #0A1F3D)",
                    }}
                  >
                    {kycCounts.pending}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setKycQueueType("academy")}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "10px 18px",
                    borderRadius: 10,
                    border: kycQueueType === "academy" ? "1px solid var(--navy, #0A1F3D)" : "1px solid #E2E8F0",
                    background: kycQueueType === "academy" ? "var(--navy, #0A1F3D)" : "#fff",
                    color: kycQueueType === "academy" ? "#fff" : "#475569",
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  <i className="fa-solid fa-graduation-cap"></i> Academy KYC
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      padding: "1px 7px",
                      borderRadius: 999,
                      background: kycQueueType === "academy" ? "rgba(255,255,255,0.18)" : "#EEF2F7",
                      color: kycQueueType === "academy" ? "#fff" : "var(--navy, #0A1F3D)",
                    }}
                  >
                    {academyKycCounts.pending}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => { setKycQueueType("college"); fetchColleges(); }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "10px 18px",
                    borderRadius: 10,
                    border: kycQueueType === "college" ? "1px solid var(--navy, #0A1F3D)" : "1px solid #E2E8F0",
                    background: kycQueueType === "college" ? "var(--navy, #0A1F3D)" : "#fff",
                    color: kycQueueType === "college" ? "#fff" : "#475569",
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  <i className="fa-solid fa-school"></i> College KYC
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      padding: "1px 7px",
                      borderRadius: 999,
                      background: kycQueueType === "college" ? "rgba(255,255,255,0.18)" : "#EEF2F7",
                      color: kycQueueType === "college" ? "#fff" : "var(--navy, #0A1F3D)",
                    }}
                  >
                    {collegeKycCounts.pending}
                  </span>
                </button>
              </div>

              {/* COLLEGE KYC - colleges registered with Talentera; opens a detail view with 5 sections */}
              {kycQueueType === "college" && (
                <CollegeKycPanel colleges={collegesList} loading={collegesLoading} getAuthHeader={getAuthHeader} onVerify={updateCollegeStatus} />
              )}

              {/* ACADEMY KYC QUEUE - simple list; opens the existing Academy detail
                  modal (KYC tab) for the full audit + approve/reject workflow. */}
              {kycQueueType === "academy" && (
                <div style={{ background: "#fff", borderRadius: 18, border: "1px solid var(--border-light, #E2E8F0)", overflow: "hidden" }}>
                  {!(academiesList && academiesList.length) ? (
                    <div style={{ padding: 40, textAlign: "center", color: "var(--text-muted, #4A5568)", fontSize: 13 }}>
                      No partner academies found.
                    </div>
                  ) : (
                    <div>
                      <div style={{ padding: "14px 16px", borderBottom: "1px solid #EEF0F3", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <h3 style={{ fontFamily: "var(--font-heading, 'Space Grotesk', sans-serif)", fontSize: 12.5, fontWeight: 800, color: "var(--navy)", margin: 0, textTransform: "uppercase" }}>
                          Registered Academies
                        </h3>
                        <span style={{ background: "#EEF2F7", color: "var(--navy, #0A1F3D)", fontSize: 10, fontWeight: 800, padding: "3px 8px", borderRadius: 999, fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)" }}>
                          {academiesList.length}
                        </span>
                      </div>
                      <div style={{ overflowY: "auto", maxHeight: 600 }}>
                        {academiesList.map((ac) => {
                          const isVerified = ac.kycStatus === "verified";
                          const isRejected = ac.kycStatus === "rejected";
                          const isUnderReview = ac.kycStatus === "under_review";
                          return (
                            <button
                              key={ac._id || ac.id}
                              type="button"
                              onClick={() => {
                                setSelectedAcademy(ac);
                                setAcademyModalTab("kyc");
                              }}
                              style={{
                                width: "100%",
                                textAlign: "left",
                                padding: "14px 16px",
                                border: "none",
                                borderBottom: "1px solid #F5F6F8",
                                background: "transparent",
                                cursor: "pointer",
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 12,
                                fontFamily: "var(--font-body, 'Manrope', sans-serif)"
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 700, fontSize: 13.5, color: "var(--navy)", marginBottom: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                  {toStr(ac.name, "Unnamed Academy")}
                                </div>
                                <div style={{ fontSize: 11, color: "#64748B" }}>{toStr(ac.email, "N/A")} · {toStr(ac.headquarters, "India")}</div>
                              </div>
                              <span style={{ flexShrink: 0, fontSize: 9.5, fontWeight: 800, padding: "3px 8px", borderRadius: 4, background: isVerified ? "#DCFCE7" : isRejected ? "#FEE2E2" : isUnderReview ? "#DBEAFE" : "#FEF3C7", color: isVerified ? "#15803D" : isRejected ? "#B91C1C" : isUnderReview ? "#1E40AF" : "#B45309", fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)", textTransform: "uppercase" }}>
                                {toStr(ac.kycStatus, "pending")}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {kycQueueType === "company" && (
              <div style={{ background: "#fff", borderRadius: 18, border: "1px solid var(--border-light, #E2E8F0)", overflow: "hidden" }}>
                {!(companyKycQueue && companyKycQueue.length) ? (
                  <div style={{ padding: 40, textAlign: "center", color: "var(--text-muted, #4A5568)", fontSize: 13 }}>
                    No companies in the verification queue.
                  </div>
                ) : (() => {
                  const selectedComp = companyKycQueue.find((c) => c.id === selectedKycId) || companyKycQueue[0];
                  return (
                    <div style={{ display: "grid", gridTemplateColumns: "300px 1fr", minHeight: 560 }}>
                      <div style={{ borderRight: "1px solid #EEF0F3", display: "flex", flexDirection: "column" }}>
                        <div style={{ padding: "14px 16px", borderBottom: "1px solid #EEF0F3", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <h3 style={{ fontFamily: "var(--font-heading, 'Space Grotesk', sans-serif)", fontSize: 12.5, fontWeight: 800, color: "var(--navy)", margin: 0, textTransform: "uppercase" }}>
                            Registered Companies
                          </h3>
                          <span style={{ background: "#EEF2F7", color: "var(--navy, #0A1F3D)", fontSize: 10, fontWeight: 800, padding: "3px 8px", borderRadius: 999, fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)" }}>
                            {companyKycQueue.length}
                          </span>
                        </div>
                        <div style={{ overflowY: "auto", maxHeight: 600 }}>
                          {companyKycQueue.map((comp) => {
                            const isSelected = selectedComp && selectedComp.id === comp.id;
                            const isVerified = comp.kycStatus === "verified";
                            const isRejected = comp.kycStatus === "rejected";
                            return (
                              <button
                                key={comp.id}
                                type="button"
                                onClick={() => setSelectedKycId(comp.id)}
                                style={{
                                  width: "100%",
                                  textAlign: "left",
                                  padding: "14px 16px",
                                  border: "none",
                                  borderLeft: isSelected ? "3px solid var(--navy)" : "3px solid transparent",
                                  borderBottom: "1px solid #F5F6F8",
                                  background: isSelected ? "#F5F7FB" : "transparent",
                                  cursor: "pointer",
                                  display: "block",
                                  fontFamily: "var(--font-body, 'Manrope', sans-serif)"
                                }}
                              >
                                <div style={{ fontWeight: 700, fontSize: 13.5, color: "var(--navy)", marginBottom: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                  {toStr(comp.companyName, "Unnamed Company")}
                                </div>
                                <div style={{ fontSize: 11, color: "#64748B", marginBottom: 6 }}>{toStr(comp.contactName, "N/A")} · {toStr(comp.entity, "Company")}</div>
                                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                  <span style={{ fontSize: 9.5, fontWeight: 800, padding: "3px 8px", borderRadius: 4, background: isVerified ? "#DCFCE7" : isRejected ? "#FEE2E2" : "#FEF3C7", color: isVerified ? "#15803D" : isRejected ? "#B91C1C" : "#B45309", fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)", textTransform: "uppercase" }}>
                                    {toStr(comp.kycStatus, "pending")}
                                  </span>
                                  {comp.plan === "enterprise" && (
                                    <span style={{ fontSize: 9, fontWeight: 800, padding: "2px 6px", borderRadius: 4, background: "#FEF3C7", color: "#92400E", border: "1px solid #FDE68A" }}>
                                      <><i className="fa-solid fa-bolt" style={{ color: "#E5A82E", marginRight: 4 }}></i> EXPRESS AUDIT</>
                                    </span>
                                  )}
                                  {comp.plan === "growth" && (
                                    <span style={{ fontSize: 9, fontWeight: 800, padding: "2px 6px", borderRadius: 4, background: "#EFF6FF", color: "#1E40AF", border: "1px solid #BFDBFE" }}>
                                      <><i className="fa-solid fa-bolt" style={{ color: "#3B82F6", marginRight: 4 }}></i> PRIORITY</>
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* MAIN DETAILS PANEL */}
                      <div style={{ padding: 24, overflowY: "auto", maxHeight: 620 }}>
                        {selectedComp && (
                          <div>
                            {/* COMPANY HEADER */}
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginBottom: 20, paddingBottom: 16, borderBottom: "1px solid #F1F5F9" }}>
                              <div>
                                <span style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "#64748B" }}>
                                  EMPLOYER AUDIT DOSSIER
                                </span>
                                <h2 style={{ fontSize: 22, fontWeight: 800, color: "#0F172A", margin: "2px 0 4px 0" }}>{toStr(selectedComp.companyName, "Unnamed Company")}</h2>
                                <p style={{ fontSize: 13, color: "#64748B", margin: 0 }}>
                                  Legal Entity: <strong>{toStr(selectedComp.legalName, "Not provided")}</strong> ({toStr(selectedComp.entity, "Private Limited")})
                                </p>
                              </div>
                              <span style={{ fontSize: 11, fontWeight: 800, padding: "6px 14px", borderRadius: 999, background: selectedComp.kycStatus === "verified" ? "#DCFCE7" : selectedComp.kycStatus === "rejected" ? "#FEE2E2" : "#FEF3C7", color: selectedComp.kycStatus === "verified" ? "#15803D" : selectedComp.kycStatus === "rejected" ? "#B91C1C" : "#B45309", textTransform: "uppercase" }}>
                                {selectedComp.kycStatus === "verified" ? "GOLD BADGE VERIFIED" : selectedComp.kycStatus === "rejected" ? "REVISION REQUESTED" : "PENDING STAFF AUDIT"}
                              </span>
                            </div>

                            {/* DETAILS GRID */}
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 14, marginBottom: 24, background: "#F8FAFC", padding: 18, borderRadius: 14, border: "1px solid #E2E8F0" }}>
                              <div>
                                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>GSTIN Number</div>
                                <div style={{ fontSize: 14, fontWeight: 700, color: "#0F172A", marginTop: 2, fontFamily: "monospace" }}>{toStr(selectedComp.gstin, "Not provided")}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>PAN Card Number</div>
                                <div style={{ fontSize: 14, fontWeight: 700, color: "#0F172A", marginTop: 2, fontFamily: "monospace" }}>{toStr(selectedComp.pan, "Not provided")}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>Primary Contact Person</div>
                                <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A", marginTop: 2 }}>{toStr(selectedComp.contactName, "N/A")}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>Contact Email & Mobile</div>
                                <div style={{ fontSize: 13, color: "#0F172A", marginTop: 2 }}>{toStr(selectedComp.email, "")} · {toStr(selectedComp.mobile, "")}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>Authorized Signatory</div>
                                <div style={{ fontSize: 13, color: "#0F172A", marginTop: 2 }}>{toStr(selectedComp.signatory, "Not specified")}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>Subscription Plan Tier</div>
                                <div style={{ fontSize: 13, fontWeight: 700, color: selectedComp.plan === "enterprise" ? "#B45309" : selectedComp.plan === "growth" ? "#1D4ED8" : "#475569", marginTop: 2, textTransform: "uppercase" }}>
                                  {toStr(selectedComp.plan, "Free")} Tier {selectedComp.plan === "enterprise" ? "(Express Audit)" : selectedComp.plan === "growth" ? "(Priority Audit)" : ""}
                                </div>
                              </div>
                            </div>

                            {/* REJECTION REASON BANNER */}
                            {selectedComp.kycRejectionReason && (
                              <div style={{ background: "#FEF2F2", border: "1px solid #FCA5A5", borderRadius: 10, padding: "12px 16px", marginBottom: 20, color: "#991B1B", fontSize: 13 }}>
                                <strong>Rejection Reason:</strong> {toStr(selectedComp.kycRejectionReason, "")}
                              </div>
                            )}

                            {/* UPLOADED DOCUMENTS AUDIT GRID */}
                            <h3 style={{ fontSize: 15, fontWeight: 800, color: "#0F172A", marginBottom: 12 }}>
                              KYC Verification Documents ({selectedComp.docs ? selectedComp.docs.filter((d) => d.uploaded).length : 0}/6 Uploaded)
                            </h3>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12, marginBottom: 24 }}>
                              {(selectedComp.docs || []).map((doc) => (
                                <div key={doc.id} style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 12, padding: 14, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                                  <div>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                                      <span style={{ fontWeight: 700, fontSize: 13, color: "#0F172A" }}>{toStr(doc.label, "")}</span>
                                      <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 6px", borderRadius: 4, background: doc.uploaded ? "#DCFCE7" : "#F1F5F9", color: doc.uploaded ? "#15803D" : "#94A3B8" }}>
                                        {doc.uploaded ? "UPLOADED" : "MISSING"}
                                      </span>
                                    </div>
                                    <div style={{ fontSize: 11, color: "#64748B", marginBottom: 10, wordBreak: "break-all" }}>
                                      {toStr(doc.docName || doc.docUrl, "No document file uploaded")}
                                    </div>
                                  </div>
                                  {doc.uploaded && (
                                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                      {doc.docUrl && (
                                        <a
                                          href={getAssetUrl(doc.docUrl)}
                                          target="_blank"
                                          rel="noreferrer"
                                          style={{ background: "#F1F5F9", color: "#0F172A", padding: "5px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700, textDecoration: "none" }}
                                        >
                                          <><i className="fa-solid fa-file-pdf" style={{ marginRight: 5 }}></i> View PDF / File</>
                                        </a>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleVerifyDoc(selectedComp.id, doc.id, true)}
                                        style={{ background: doc.isValid === true ? "#DCFCE7" : "#F8FAFC", color: doc.isValid === true ? "#15803D" : "#475569", border: "1px solid #CBD5E1", padding: "5px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                                      >
                                        <>Valid <i className="fa-solid fa-check" style={{ color: "#10B981", marginLeft: 4 }}></i></>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleVerifyDoc(selectedComp.id, doc.id, false)}
                                        style={{ background: doc.isValid === false ? "#FEE2E2" : "#F8FAFC", color: doc.isValid === false ? "#B91C1C" : "#475569", border: "1px solid #CBD5E1", padding: "5px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                                      >
                                        <>Invalid <i className="fa-solid fa-xmark" style={{ color: "#EF4444", marginLeft: 4 }}></i></>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>

                            {/* AUDIT ACTION BUTTONS */}
                            <div style={{ display: "flex", gap: 12, borderTop: "1px solid #F1F5F9", paddingTop: 20 }}>
                              <button
                                type="button"
                                disabled={processingId === selectedComp.id}
                                onClick={() => handleAuditKyc(selectedComp.id, "verify")}
                                style={{ background: "#10B981", color: "#FFFFFF", border: "none", padding: "12px 24px", borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: "pointer", boxShadow: "0 4px 12px rgba(16,185,129,0.3)" }}
                              >
                                {processingId === selectedComp.id ? "Processing…" : <><i className="fa-solid fa-check" style={{ marginRight: 6 }}></i> Approve KYC & Activate Gold Badge</>}
                              </button>
                              <button
                                type="button"
                                disabled={processingId === selectedComp.id}
                                onClick={() => {
                                  const reason = prompt("Enter rejection reason / document revision note:");
                                  if (reason) handleAuditKyc(selectedComp.id, "reject", reason);
                                }}
                                style={{ background: "#EF4444", color: "#FFFFFF", border: "none", padding: "12px 24px", borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: "pointer" }}
                              >
                                <><i className="fa-solid fa-xmark" style={{ marginRight: 6 }}></i> Reject & Request Revision</>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
              )}
            </div>
          )}

          {/* TAB MODULE 3: CERTIFICATIONS */}
          {activeNav === "certifications" && (
            <div className="tt-content">
              <QueuePageHeader
                icon={<i className="fa-solid fa-graduation-cap" style={{ color: "#4F46E5" }}></i>}
                accent="#9333EA"
                title="Certifications Review Queue"
                subtitle="Audit AAPC, AHIMA, and professional coding credentials uploaded by candidates before verifying on candidate profile."
                pills={
                  <>
                    <StatPill count={certCounts.pending} label="PENDING" tone="pending" />
                    <StatPill count={certCounts.verified} label="VERIFIED" tone="good" />
                    <StatPill count={certCounts.rejected} label="REJECTED" tone="bad" />
                  </>
                }
              />
              <div style={{ background: "#fff", borderRadius: 18, border: "1px solid var(--border-light, #E2E8F0)", overflow: "hidden" }}>
                {!(certificationQueue && certificationQueue.length) ? (
                  <div style={{ padding: 40, textAlign: "center", color: "var(--text-muted, #4A5568)", fontSize: 13 }}>
                    No certification claims pending review.
                  </div>
                ) : (() => {
                  const selectedCert = certificationQueue.find((c) => c.id === selectedCertId) || certificationQueue[0];
                  return (
                    <div style={{ display: "grid", gridTemplateColumns: "300px 1fr", minHeight: 520 }}>
                      {/* LEFT LIST COLUMN */}
                      <div style={{ borderRight: "1px solid #EEF0F3", display: "flex", flexDirection: "column" }}>
                        <div style={{ padding: "14px 16px", borderBottom: "1px solid #EEF0F3", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <h3 style={{ fontSize: 12.5, fontWeight: 800, color: "var(--navy)", margin: 0, textTransform: "uppercase" }}>
                            Submissions ({certificationQueue.length})
                          </h3>
                        </div>
                        <div style={{ overflowY: "auto", maxHeight: 560 }}>
                          {certificationQueue.map((cert) => {
                            const isSelected = selectedCert && selectedCert.id === cert.id;
                            const isVerified = cert.certStatus === "verified";
                            const isRejected = cert.certStatus === "rejected";
                            return (
                              <button
                                key={cert.id}
                                type="button"
                                onClick={() => setSelectedCertId(cert.id)}
                                style={{
                                  width: "100%",
                                  textAlign: "left",
                                  padding: "14px 16px",
                                  border: "none",
                                  borderLeft: isSelected ? "3px solid #9333EA" : "3px solid transparent",
                                  borderBottom: "1px solid #F5F6F8",
                                  background: isSelected ? "#F3E8FF" : "transparent",
                                  cursor: "pointer",
                                  display: "block",
                                }}
                              >
                                <div style={{ fontWeight: 700, fontSize: 13.5, color: "#0F172A", marginBottom: 3 }}>
                                  {toStr(cert.studentName || cert.candidateName, "Candidate")}
                                </div>
                                <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 6 }}>
                                  {toStr(cert.issuingBody, "AAPC")} · {toStr(cert.certName, "Certification")}
                                </div>
                                <span style={{ fontSize: 9.5, fontWeight: 800, padding: "3px 8px", borderRadius: 4, background: isVerified ? "#DCFCE7" : isRejected ? "#FEE2E2" : "#FEF3C7", color: isVerified ? "#15803D" : isRejected ? "#B91C1C" : "#B45309", textTransform: "uppercase" }}>
                                  {toStr(cert.certStatus, "pending")}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* MAIN DETAILS PANEL */}
                      <div style={{ padding: 24, overflowY: "auto", maxHeight: 580 }}>
                        {selectedCert && (
                          <div>
                            {/* HEADER */}
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginBottom: 20, paddingBottom: 16, borderBottom: "1px solid #F1F5F9" }}>
                              <div>
                                <span style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "#9333EA" }}>
                                  CANDIDATE CREDENTIAL AUDIT
                                </span>
                                <h2 style={{ fontSize: 22, fontWeight: 800, color: "#0F172A", margin: "2px 0 4px 0" }}>{toStr(selectedCert.studentName || selectedCert.candidateName, "Candidate")}</h2>
                                <p style={{ fontSize: 13, color: "#64748B", margin: 0 }}>
                                  Email: {toStr(selectedCert.email, "")} · Mobile: {toStr(selectedCert.mobile, "")}
                                </p>
                              </div>
                              <span style={{ fontSize: 11, fontWeight: 800, padding: "6px 14px", borderRadius: 999, background: selectedCert.certStatus === "verified" ? "#DCFCE7" : selectedCert.certStatus === "rejected" ? "#FEE2E2" : "#FEF3C7", color: selectedCert.certStatus === "verified" ? "#15803D" : selectedCert.certStatus === "rejected" ? "#B91C1C" : "#B45309", textTransform: "uppercase" }}>
                                {selectedCert.certStatus === "verified" ? "VERIFIED ON PROFILE" : selectedCert.certStatus === "rejected" ? "REJECTED" : "PENDING AUDIT"}
                              </span>
                            </div>

                            {/* CERTIFICATION DETAILS CARD */}
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 14, marginBottom: 24, background: "#FAF5FF", padding: 20, borderRadius: 14, border: "1px solid #E9D5FF" }}>
                              <div>
                                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>Issuing Body</div>
                                <div style={{ fontSize: 16, fontWeight: 800, color: "#9333EA", marginTop: 2 }}>{toStr(selectedCert.issuingBody, "AAPC")}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>Credential Title</div>
                                <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A", marginTop: 2 }}>{toStr(selectedCert.certName, "CPC")}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>Member / Certification ID</div>
                                <div style={{ fontSize: 14, fontWeight: 700, color: "#0F172A", marginTop: 2, fontFamily: "monospace" }}>{toStr(selectedCert.memberId, "N/A")}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 700, textTransform: "uppercase" }}>Issue Date</div>
                                <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A", marginTop: 2 }}>{toStr(selectedCert.issueDate, "N/A")}</div>
                              </div>
                            </div>

                            {/* 3-SIGNAL VERIFICATION PANEL (DOCUMENT + REGISTRY + CHECKLIST + DECISION) */}
                            <CertAuditVerificationPanel
                              selectedCert={selectedCert}
                              processingId={processingId}
                              startLiveVerify={startLiveVerify}
                              handleAuditCertification={handleAuditCertification}
                              getAssetUrl={getAssetUrl}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}



          {/* TAB MODULE: ASSESSMENT RETAKE REQUESTS */}
          {activeNav === "enquiries" && (
            <StaffEnquiries getAuthHeader={getAuthHeader} showToast={showToast} onCounts={setEnquiryCounts} />
          )}

          {activeNav === "retakes" && (() => {
            const filteredRequests = retakeRequestsList.filter((req) => {
              if (retakeStatusFilter !== "ALL" && req.status !== retakeStatusFilter) return false;
              if (retakeSearch.trim()) {
                const s = retakeSearch.toLowerCase();
                const name = (req.candidateName || "").toLowerCase();
                const email = (req.candidateEmail || "").toLowerCase();
                const reason = (req.reason || "").toLowerCase();
                return name.includes(s) || email.includes(s) || reason.includes(s);
              }
              return true;
            });

            return (
              <div className="tt-content">
                <QueuePageHeader
                  icon={<i className="fa-solid fa-bolt" style={{ color: "#D97706" }}></i>}
                  accent="#F59E0B"
                  title="Assessment Retake Requests"
                  subtitle="Review and process candidate requests to retake the Talentera Stage 4 Assessment. Approving will automatically send an email with a direct login & retake link to the candidate's logged-in email."
                  pills={
                    <>
                      <StatPill count={retakeCounts.pending || 0} label="PENDING" tone="pending" />
                      <StatPill count={retakeCounts.approved || 0} label="APPROVED" tone="good" />
                      <StatPill count={retakeCounts.rejected || 0} label="REJECTED" tone="bad" />
                    </>
                  }
                />

                {/* Filter and Search Bar */}
                <div style={{
                  background: "#fff",
                  borderRadius: 14,
                  border: "1px solid var(--border-light, #E2E8F0)",
                  padding: "12px 18px",
                  marginBottom: 16,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12
                }}>
                  {/* Status Tabs */}
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {[
                      { id: "ALL", label: "All Requests", count: retakeCounts.total || retakeRequestsList.length },
                      { id: "PENDING", label: "Pending", count: retakeCounts.pending || 0 },
                      { id: "APPROVED", label: "Approved", count: retakeCounts.approved || 0 },
                      { id: "REJECTED", label: "Rejected", count: retakeCounts.rejected || 0 },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setRetakeStatusFilter(tab.id);
                          fetchRetakeRequests(tab.id);
                        }}
                        style={{
                          padding: "6px 14px",
                          borderRadius: 20,
                          fontSize: 12,
                          fontWeight: 700,
                          border: retakeStatusFilter === tab.id ? "1.5px solid #0A1F3D" : "1px solid #E2E8F0",
                          background: retakeStatusFilter === tab.id ? "#0A1F3D" : "#F8FAFC",
                          color: retakeStatusFilter === tab.id ? "#fff" : "#475569",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          transition: "all 0.15s ease"
                        }}
                      >
                        <span>{tab.label}</span>
                        <span style={{
                          background: retakeStatusFilter === tab.id ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.06)",
                          padding: "1px 6px",
                          borderRadius: 10,
                          fontSize: 10.5
                        }}>
                          {tab.count}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Search and Refresh */}
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{ position: "relative", minWidth: 240 }}>
                      <input
                        type="text"
                        placeholder="Search candidate, email, or reason…"
                        value={retakeSearch}
                        onChange={(e) => setRetakeSearch(e.target.value)}
                        style={{
                          width: "100%",
                          padding: "7px 12px 7px 32px",
                          fontSize: 12.5,
                          borderRadius: 8,
                          border: "1px solid #CBD5E1",
                          outline: "none"
                        }}
                      />
                      <span style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }}>
                        <Icon name="search" size={14} />
                      </span>
                      {retakeSearch && (
                        <button
                          type="button"
                          onClick={() => setRetakeSearch("")}
                          style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", border: "none", background: "none", cursor: "pointer", color: "#94A3B8", fontSize: 13 }}
                        >
                          <i className="fa-solid fa-xmark"></i>
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => fetchRetakeRequests(retakeStatusFilter)}
                      disabled={retakeRequestsLoading}
                      style={{
                        padding: "7px 12px",
                        fontSize: 12,
                        fontWeight: 600,
                        borderRadius: 8,
                        border: "1px solid #CBD5E1",
                        background: "#fff",
                        color: "#334155",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 4
                      }}
                      title="Refresh requests"
                    >
                      <Icon name="clock" size={13} />
                      {retakeRequestsLoading ? "Refreshing..." : "Refresh"}
                    </button>
                  </div>
                </div>

                {/* Table / List Content */}
                <div style={{ background: "#fff", borderRadius: 16, border: "1px solid var(--border-light, #E2E8F0)", overflow: "hidden" }}>
                  {retakeRequestsLoading ? (
                    <div style={{ padding: "60px 20px", textAlign: "center", color: "#64748B" }}>
                      <div style={{ fontSize: 28, marginBottom: 10 }}><SvgIcon name="hourglass" /></div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>Loading retake requests...</div>
                    </div>
                  ) : filteredRequests.length === 0 ? (
                    <div style={{ padding: "60px 20px", textAlign: "center", color: "#64748B" }}>
                      <div style={{ fontSize: 36, marginBottom: 10, color: "#94A3B8" }}><i className="fa-solid fa-clipboard-list"></i></div>
                      <div style={{ fontWeight: 700, fontSize: 15, color: "#1E293B", marginBottom: 4 }}>No retake requests found</div>
                      <div style={{ fontSize: 13 }}>
                        {retakeStatusFilter !== "ALL"
                          ? `There are currently no ${retakeStatusFilter.toLowerCase()} retake requests.`
                          : "No candidate has requested an assessment retake yet."}
                      </div>
                    </div>
                  ) : (
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 13 }}>
                        <thead>
                          <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", color: "#475569", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 800 }}>
                            <th style={{ padding: "14px 18px" }}>Candidate & Logged-in Email</th>
                            <th style={{ padding: "14px 18px" }}>Assessment / Stage</th>
                            <th style={{ padding: "14px 18px" }}>Current Score</th>
                            <th style={{ padding: "14px 18px", minWidth: 260 }}>Reason for Retake</th>
                            <th style={{ padding: "14px 18px" }}>Submitted</th>
                            <th style={{ padding: "14px 18px" }}>Status</th>
                            <th style={{ padding: "14px 18px", textAlign: "right" }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRequests.map((req) => {
                            const isPending = req.status === "PENDING";
                            const isApproved = req.status === "APPROVED";
                            const isRejected = req.status === "REJECTED";
                            const initials = (req.candidateName || req.candidateEmail || "C")
                              .split(" ")
                              .map((n) => n[0])
                              .slice(0, 2)
                              .join("")
                              .toUpperCase();

                            return (
                              <tr
                                key={req._id}
                                style={{
                                  borderBottom: "1px solid #F1F5F9",
                                  transition: "background 0.15s ease",
                                }}
                                onMouseEnter={(e) => (e.currentTarget.style.background = "#F8FAFC")}
                                onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                              >
                                {/* Candidate Details */}
                                <td style={{ padding: "14px 18px", verticalAlign: "middle" }}>
                                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    <div style={{
                                      width: 36,
                                      height: 36,
                                      borderRadius: "50%",
                                      background: "linear-gradient(135deg, #0A1F3D 0%, #1E3A8A 100%)",
                                      color: "#E5A82E",
                                      fontWeight: 800,
                                      fontSize: 12,
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      flexShrink: 0
                                    }}>
                                      {initials}
                                    </div>
                                    <div>
                                      <div style={{ fontWeight: 700, color: "#0F172A", fontSize: 13.5 }}>
                                        {req.candidateName || "Candidate"}
                                      </div>
                                      <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 2 }}>
                                        <span style={{ color: "#0284C7", fontSize: 12, fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)" }}>
                                          {req.candidateEmail}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => copyToClipboard(req.candidateEmail, "Candidate Email")}
                                          style={{ border: "none", background: "none", cursor: "pointer", color: "#94A3B8", padding: 2, display: "flex", alignItems: "center" }}
                                          title="Copy candidate email"
                                        >
                                          <Icon name="copy" size={11} />
                                        </button>
                                      </div>
                                      {req.candidateMobile && (
                                        <div style={{ fontSize: 11, color: "#64748B", marginTop: 1 }}>
                                          <><i className="fa-solid fa-phone" style={{ marginRight: 4 }}></i> {req.candidateMobile}</>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>

                                {/* Assessment & Stage */}
                                <td style={{ padding: "14px 18px", verticalAlign: "middle" }}>
                                  <div style={{ fontWeight: 600, color: "#1E293B", fontSize: 12.5 }}>
                                    {req.assessmentType || (req.stage === 5 ? "Talentera AI Mock Interview (Stage 5)" : "Talentera Assessment")}
                                  </div>
                                  <div style={{ fontSize: 11, color: "#64748B", marginTop: 2, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                    <span>Stage {req.stage || 4} • Medical Coding</span>
                                    {req.proctorLogs?.tabSwitches > 0 && (
                                      <span style={{ background: "#FEE2E2", color: "#B91C1C", padding: "1px 6px", borderRadius: 4, fontWeight: 700, fontSize: 10 }}>
                                        <><i className="fa-solid fa-triangle-exclamation" style={{ color: "#EF4444", marginRight: 4 }}></i> Tab Switch ({req.proctorLogs.tabSwitches})</>
                                      </span>
                                    )}
                                  </div>
                                  {req.videoUrl && (
                                    <div style={{ marginTop: 6 }}>
                                      <a
                                        href={req.videoUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        style={{
                                          display: "inline-flex",
                                          alignItems: "center",
                                          gap: 4,
                                          fontSize: 11,
                                          fontWeight: 700,
                                          color: "#2563EB",
                                          textDecoration: "none",
                                          background: "#EFF6FF",
                                          padding: "3px 8px",
                                          borderRadius: 6,
                                          border: "1px solid #BFDBFE",
                                        }}
                                      >
                                        <Icon name="video" size={11} />
                                        <span>Watch Proctor Video</span>
                                      </a>
                                    </div>
                                  )}
                                </td>

                                {/* Score */}
                                <td style={{ padding: "14px 18px", verticalAlign: "middle" }}>
                                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                    <span style={{
                                      display: "inline-block",
                                      padding: "3px 8px",
                                      borderRadius: 6,
                                      fontSize: 12,
                                      fontWeight: 700,
                                      background: req.currentScore !== undefined && req.currentScore !== null ? (req.currentScore >= 70 ? "#DCFCE7" : "#FEF3C7") : "#F1F5F9",
                                      color: req.currentScore !== undefined && req.currentScore !== null ? (req.currentScore >= 70 ? "#166534" : "#92400E") : "#64748B",
                                      fontFamily: "var(--font-mono, monospace)"
                                    }}>
                                      {req.currentScore !== undefined && req.currentScore !== null ? `${req.currentScore}% Score` : "0% (Terminated)"}
                                    </span>
                                    {req.integrityScore !== undefined && req.integrityScore !== null && (
                                      <span style={{
                                        fontSize: 10.5,
                                        fontWeight: 800,
                                        padding: "2px 6px",
                                        borderRadius: 4,
                                        background: req.integrityScore >= 80 ? "#DCFCE7" : req.integrityScore >= 50 ? "#FEF3C7" : "#FEE2E2",
                                        color: req.integrityScore >= 80 ? "#15803D" : req.integrityScore >= 50 ? "#B45309" : "#B91C1C",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 3,
                                        fontFamily: "var(--font-mono, monospace)"
                                      }}>
                                        <Icon name="shield" size={10} />
                                        {req.integrityScore}% Integrity
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {/* Reason */}
                                <td style={{ padding: "14px 18px", verticalAlign: "middle" }}>
                                  <div style={{
                                    background: "#F8FAFC",
                                    border: "1px solid #E2E8F0",
                                    borderRadius: 8,
                                    padding: "8px 12px",
                                    fontSize: 12,
                                    color: "#334155",
                                    lineHeight: 1.45,
                                    maxHeight: 90,
                                    overflowY: "auto"
                                  }}>
                                    <span style={{ fontWeight: 700, color: "#0A1F3D", marginRight: 4 }}>"</span>
                                    {req.reason}
                                    <span style={{ fontWeight: 700, color: "#0A1F3D", marginLeft: 4 }}>"</span>
                                  </div>
                                  {req.reviewNotes && (
                                    <div style={{ fontSize: 11, color: "#64748B", marginTop: 4, fontStyle: "italic" }}>
                                      Staff Note: {req.reviewNotes} ({req.reviewedBy || "Staff"})
                                    </div>
                                  )}
                                </td>

                                {/* Submitted Date */}
                                <td style={{ padding: "14px 18px", verticalAlign: "middle", whiteSpace: "nowrap" }}>
                                  <div style={{ color: "#334155", fontSize: 12, fontWeight: 500 }}>
                                    {new Date(req.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                                  </div>
                                  <div style={{ color: "#94A3B8", fontSize: 11 }}>
                                    {new Date(req.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                                  </div>
                                </td>

                                {/* Status */}
                                <td style={{ padding: "14px 18px", verticalAlign: "middle" }}>
                                  {isPending && (
                                    <span style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                      background: "#FFFBEB",
                                      color: "#B45309",
                                      border: "1px solid #FCD34D",
                                      padding: "4px 10px",
                                      borderRadius: 12,
                                      fontSize: 11,
                                      fontWeight: 800,
                                      letterSpacing: "0.04em"
                                    }}>
                                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#F59E0B" }} />
                                      PENDING
                                    </span>
                                  )}
                                  {isApproved && (
                                    <span style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                      background: "#F0FDF4",
                                      color: "#15803D",
                                      border: "1px solid #86EFAC",
                                      padding: "4px 10px",
                                      borderRadius: 12,
                                      fontSize: 11,
                                      fontWeight: 800,
                                      letterSpacing: "0.04em"
                                    }}>
                                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#22C55E" }} />
                                      APPROVED
                                    </span>
                                  )}
                                  {isRejected && (
                                    <span style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                      background: "#FEF2F2",
                                      color: "#B91C1C",
                                      border: "1px solid #FCA5A5",
                                      padding: "4px 10px",
                                      borderRadius: 12,
                                      fontSize: 11,
                                      fontWeight: 800,
                                      letterSpacing: "0.04em"
                                    }}>
                                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#EF4444" }} />
                                      REJECTED
                                    </span>
                                  )}
                                </td>

                                {/* Action Buttons */}
                                <td style={{ padding: "14px 18px", verticalAlign: "middle", textAlign: "right", whiteSpace: "nowrap" }}>
                                  {isPending ? (
                                    <div style={{ display: "inline-flex", gap: 6, justifyContent: "flex-end" }}>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedRetakeModal({ ...req, actionType: "APPROVE" });
                                          setRetakeReviewNotes("");
                                        }}
                                        style={{
                                          background: "linear-gradient(135deg, #10B981 0%, #059669 100%)",
                                          color: "#fff",
                                          border: "none",
                                          borderRadius: 8,
                                          padding: "7px 12px",
                                          fontSize: 12,
                                          fontWeight: 700,
                                          cursor: "pointer",
                                          display: "inline-flex",
                                          alignItems: "center",
                                          gap: 5,
                                          boxShadow: "0 2px 4px rgba(16,185,129,0.2)"
                                        }}
                                        title="Approve retake & send mail with retake link"
                                      >
                                        <Icon name="check" size={13} />
                                        Accept & Send Mail
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedRetakeModal({ ...req, actionType: "REJECT" });
                                          setRetakeReviewNotes("");
                                        }}
                                        style={{
                                          background: "#FFF",
                                          color: "#DC2626",
                                          border: "1px solid #FCA5A5",
                                          borderRadius: 8,
                                          padding: "7px 11px",
                                          fontSize: 12,
                                          fontWeight: 600,
                                          cursor: "pointer",
                                          display: "inline-flex",
                                          alignItems: "center",
                                          gap: 4
                                        }}
                                        title="Reject retake request"
                                      >
                                        Reject
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedRetakeModal({ ...req, actionType: "VIEW" });
                                      }}
                                      style={{
                                        background: "#F1F5F9",
                                        color: "#475569",
                                        border: "1px solid #CBD5E1",
                                        borderRadius: 8,
                                        padding: "6px 12px",
                                        fontSize: 12,
                                        fontWeight: 600,
                                        cursor: "pointer"
                                      }}
                                    >
                                      View Details
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

{/* TAB MODULE 5: QUESTION BANKS (STAGE 4 MCQS + STAGE 5/8 INTERVIEW) */}
          {activeNav === "questions" && (() => {
            // Stage 4 metrics
            const stage4ActiveCount = assessmentQuestions.filter((q) => q.active !== false).length;
            const uniqueSections = [...new Set(assessmentQuestions.map((q) => q.sectionName || q.sectionKey).filter(Boolean))];

            // Filtered Stage 4 questions
            const filteredAssessmentQs = assessmentQuestions.filter((q) => {
              if (questionStatusFilter === "active" && q.active === false) return false;
              if (questionStatusFilter === "inactive" && q.active !== false) return false;
              if (questionSearch.trim()) {
                const term = questionSearch.toLowerCase();
                const inQ = (q.question || "").toLowerCase().includes(term);
                const inTopic = (q.topic || "").toLowerCase().includes(term);
                const inSec = (q.sectionName || "").toLowerCase().includes(term);
                const inOpts = Array.isArray(q.options) && q.options.some((opt) => String(opt).toLowerCase().includes(term));
                if (!inQ && !inTopic && !inSec && !inOpts) return false;
              }
              return true;
            });

            // Stage 5 & 8 metrics
            const activeInterviewCount = interviewQuestions.filter((q) => q.active).length;
            const videoCount = interviewQuestions.filter((q) => q.mode === "both" || q.mode === "video").length;
            const audioCount = interviewQuestions.filter((q) => q.mode === "both" || q.mode === "audio").length;

            // "Eligibility & Verification" is the current label; some older
            // questions may still be tagged with the legacy "Front Office"
            // label they shared a domain with - treat them as the same
            // bucket so filtering by the tab doesn't hide older rows.
            const domainFilterAliases = interviewDomainFilter === "Eligibility & Verification"
              ? ["Eligibility & Verification", "Front Office"]
              : [interviewDomainFilter];
            const filteredInterviewQs = interviewQuestions.filter((q) => {
              if (interviewDomainFilter !== "all" && !domainFilterAliases.includes(q.domain || "General")) return false;
              if (questionModeFilter !== "all" && q.mode !== questionModeFilter) return false;
              if (questionStatusFilter === "active" && !q.active) return false;
              if (questionStatusFilter === "inactive" && q.active) return false;
              if (questionSearch.trim()) {
                const term = questionSearch.toLowerCase();
                const inText = (q.text || "").toLowerCase().includes(term);
                const inAns = (q.correctAnswer || "").toLowerCase().includes(term);
                if (!inText && !inAns) return false;
              }
              return true;
            });

            const domainTabs = [
              { id: "Medical Coding", label: "Medical Coding", icon: "fa-stethoscope" },
              { id: "Medical Billing", label: "Medical Billing", icon: "fa-file-invoice-dollar" },
              { id: "Accounts Receivable", label: "Accounts Receivable", icon: "fa-chart-line" },
              { id: "Eligibility & Verification", label: "Eligibility & Verification", icon: "fa-hospital-user" },
              { id: "General", label: "General Healthcare", icon: "fa-notes-medical" },
            ];

            return (
              <div className="tt-content">
                <QueuePageHeader
                  icon={<i className="fa-solid fa-graduation-cap" style={{ color: "#2563EB" }}></i>}
                  accent="#2563EB"
                  title="Comprehensive Question Banks"
                  subtitle="Manage domain-specific Stage 4 Proctored Assessment MCQs & Stage 5/8 AI Mock Interview Questions."
                  pills={
                    <>
                      <StatPill
                        count={questionBankTab === "stage4" ? assessmentQuestions.length : interviewQuestions.length}
                        label="TOTAL IN BANK"
                        tone="good"
                      />
                      <StatPill
                        count={questionBankTab === "stage4" ? stage4ActiveCount : activeInterviewCount}
                        label="ACTIVE ITEMS"
                        tone="good"
                      />
                      {questionBankTab === "stage4" ? (
                        <StatPill count={uniqueSections.length} label="CURRICULUM SECTIONS" tone="pending" />
                      ) : (
                        <>
                          <StatPill count={videoCount} label="VIDEO" tone="pending" />
                          <StatPill count={audioCount} label="AUDIO" tone="pending" />
                        </>
                      )}
                    </>
                  }
                />

                {/* DUAL-TAB SWITCHER */}
                <div
                  style={{
                    display: "flex",
                    gap: 12,
                    borderBottom: "2px solid #E2E8F0",
                    marginBottom: 20,
                    paddingBottom: 2,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setQuestionBankTab("stage4")}
                    style={{
                      background: "none",
                      border: "none",
                      borderBottom: questionBankTab === "stage4" ? "3px solid #2563EB" : "3px solid transparent",
                      padding: "12px 18px",
                      fontSize: 14,
                      fontWeight: 800,
                      color: questionBankTab === "stage4" ? "#2563EB" : "#64748B",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      transition: "all 0.15s ease",
                      marginBottom: -2,
                    }}
                  >
                    <i className="fa-solid fa-bullseye"></i>
                    Stage 4: Proctored Assessment MCQs ({assessmentQuestions.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setQuestionBankTab("stage5")}
                    style={{
                      background: "none",
                      border: "none",
                      borderBottom: questionBankTab === "stage5" ? "3px solid #059669" : "3px solid transparent",
                      padding: "12px 18px",
                      fontSize: 14,
                      fontWeight: 800,
                      color: questionBankTab === "stage5" ? "#059669" : "#64748B",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      transition: "all 0.15s ease",
                      marginBottom: -2,
                    }}
                  >
                    <i className="fa-solid fa-microphone"></i>
                    Stage 5 &amp; 8: AI Spoken &amp; Mock Interview ({interviewQuestions.length})
                  </button>
                </div>

                {/* =========================================================================
                    SUB-TAB 1: STAGE 4 PROCTORED ASSESSMENT MCQ BANK
                   ========================================================================= */}
                {questionBankTab === "stage4" && (
                  <div>
                    {/* DOMAIN SELECTION BAR */}
                    <div
                      style={{
                        background: "#FFFFFF",
                        borderRadius: 16,
                        border: "1px solid #E2E8F0",
                        padding: "14px 18px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 12,
                        marginBottom: 16,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 12, fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.05em", marginRight: 4 }}>
                          Domain Syllabus:
                        </span>
                        {domainTabs.map((dt) => {
                          const isSel = assessmentDomain === dt.id;
                          return (
                            <button
                              key={dt.id}
                              type="button"
                              onClick={() => {
                                setAssessmentDomain(dt.id);
                                fetchAssessmentQuestions(dt.id);
                              }}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 7,
                                padding: "8px 14px",
                                borderRadius: 10,
                                fontSize: 13,
                                fontWeight: 700,
                                border: isSel ? "1.5px solid #2563EB" : "1px solid #E2E8F0",
                                background: isSel ? "#EFF6FF" : "#FFFFFF",
                                color: isSel ? "#1D4ED8" : "#475569",
                                cursor: "pointer",
                                transition: "all 0.15s ease",
                              }}
                            >
                              <i className={`fa-solid ${dt.icon}`} style={{ fontSize: 12, color: isSel ? "#2563EB" : "#94A3B8" }}></i>
                              {dt.label}
                            </button>
                          );
                        })}
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <button
                          type="button"
                          onClick={handleResetAssessmentDefaults}
                          disabled={assessmentLoading}
                          title="Restore pre-configured standard curriculum questions for this domain"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "9px 14px",
                            borderRadius: 10,
                            border: "1px solid #CBD5E1",
                            background: "#F8FAFC",
                            color: "#475569",
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          <i className="fa-solid fa-arrows-rotate"></i>
                          Reset {assessmentDomain} Defaults
                        </button>
                        <button
                          type="button"
                          onClick={handleOpenAddAssessmentQ}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "9px 16px",
                            borderRadius: 10,
                            border: "none",
                            background: "#2563EB",
                            color: "#FFFFFF",
                            fontSize: 13,
                            fontWeight: 800,
                            cursor: "pointer",
                            boxShadow: "0 4px 12px rgba(37,99,235,0.25)",
                          }}
                        >
                          <i className="fa-solid fa-plus"></i>
                          Add MCQ to {assessmentDomain}
                        </button>
                      </div>
                    </div>

                    {/* SEARCH & FILTERS FOR ASSESSMENT MCQS */}
                    <div
                      style={{
                        background: "#FFFFFF",
                        borderRadius: 14,
                        border: "1px solid #E2E8F0",
                        padding: "12px 18px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 12,
                        marginBottom: 18,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 260 }}>
                        <div style={{ position: "relative", width: "100%", maxWidth: 360 }}>
                          <i className="fa-solid fa-magnifying-glass" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#94A3B8", fontSize: 13 }}></i>
                          <input
                            type="text"
                            placeholder="Search MCQs by question, section, or topic…"
                            value={questionSearch}
                            onChange={(e) => setQuestionSearch(e.target.value)}
                            style={{
                              width: "100%",
                              padding: "8px 12px 8px 34px",
                              borderRadius: 8,
                              border: "1px solid #CBD5E1",
                              fontSize: 13,
                              outline: "none",
                              color: "#0F172A",
                            }}
                          />
                        </div>

                        <select
                          value={questionStatusFilter}
                          onChange={(e) => setQuestionStatusFilter(e.target.value)}
                          style={{
                            padding: "8px 12px",
                            borderRadius: 8,
                            border: "1px solid #CBD5E1",
                            fontSize: 13,
                            fontWeight: 600,
                            color: "#334155",
                            outline: "none",
                            background: "#FFFFFF",
                          }}
                        >
                          <option value="all">All Statuses</option>
                          <option value="active">Active Only</option>
                          <option value="inactive">Inactive Only</option>
                        </select>
                      </div>

                      <div style={{ fontSize: 12.5, color: "#64748B", fontWeight: 600 }}>
                        Showing <strong>{filteredAssessmentQs.length}</strong> of <strong>{assessmentQuestions.length}</strong> questions in <strong>{assessmentDomain}</strong>
                      </div>
                    </div>

                    {/* ASSESSMENT MCQS LIST */}
                    {assessmentLoading ? (
                      <div style={{ background: "#FFFFFF", borderRadius: 16, padding: 48, textAlign: "center", border: "1px solid #E2E8F0" }}>
                        <i className="fa-solid fa-circle-notch fa-spin" style={{ fontSize: 28, color: "#2563EB", marginBottom: 12 }}></i>
                        <div style={{ fontWeight: 700, color: "#334155" }}>Loading Stage 4 MCQs for {assessmentDomain}…</div>
                      </div>
                    ) : filteredAssessmentQs.length === 0 ? (
                      <div style={{ background: "#FFFFFF", borderRadius: 16, padding: 48, textAlign: "center", border: "1px solid #E2E8F0" }}>
                        <i className="fa-solid fa-bullseye" style={{ fontSize: 36, color: "#94A3B8", marginBottom: 12 }}></i>
                        <h3 style={{ fontSize: 16, fontWeight: 800, color: "#0F172A", margin: "0 0 6px" }}>
                          No assessment MCQs found for {assessmentDomain}
                        </h3>
                        <p style={{ fontSize: 13, color: "#64748B", margin: "0 0 18px", maxWidth: 440, marginLeft: "auto", marginRight: "auto" }}>
                          You can populate the curriculum with the standard questions or write your own custom MCQs.
                        </p>
                        <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
                          <button
                            type="button"
                            onClick={handleResetAssessmentDefaults}
                            style={{
                              background: "#2563EB",
                              color: "#FFFFFF",
                              border: "none",
                              padding: "9px 18px",
                              borderRadius: 10,
                              fontWeight: 700,
                              fontSize: 13,
                              cursor: "pointer",
                            }}
                          >
                            <i className="fa-solid fa-arrows-rotate" style={{ marginRight: 6 }}></i>
                            Load Standard {assessmentDomain} MCQs
                          </button>
                          <button
                            type="button"
                            onClick={handleOpenAddAssessmentQ}
                            style={{
                              background: "#F1F5F9",
                              color: "#334155",
                              border: "1px solid #CBD5E1",
                              padding: "9px 18px",
                              borderRadius: 10,
                              fontWeight: 700,
                              fontSize: 13,
                              cursor: "pointer",
                            }}
                          >
                            <i className="fa-solid fa-plus" style={{ marginRight: 6 }}></i>
                            Create New MCQ
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                        {filteredAssessmentQs.map((q, idx) => {
                          const qId = q._id || q.id;
                          const isConfirmingDelete = assessmentDeleteConfirmId === qId;
                          const opts = Array.isArray(q.options) ? q.options : [];
                          const correctIdx = typeof q.correct === "number" ? q.correct : 0;

                          return (
                            <div
                              key={qId}
                              style={{
                                background: "#FFFFFF",
                                borderRadius: 16,
                                border: q.active !== false ? "1px solid #E2E8F0" : "1px dashed #CBD5E1",
                                boxShadow: "0 2px 6px rgba(0,0,0,0.02)",
                                padding: "18px 22px",
                                opacity: q.active !== false ? 1 : 0.8,
                              }}
                            >
                              {/* CARD HEADER */}
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 12,
                                  flexWrap: "wrap",
                                  borderBottom: "1px solid #F1F5F9",
                                  paddingBottom: 10,
                                  marginBottom: 12,
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                  <span
                                    style={{
                                      background: "#EFF6FF",
                                      color: "#1D4ED8",
                                      fontWeight: 800,
                                      fontSize: 11,
                                      padding: "3px 9px",
                                      borderRadius: 6,
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                    }}
                                  >
                                    <i className="fa-solid fa-layer-group"></i>
                                    {q.sectionName || "Section"}
                                  </span>

                                  {q.topic && (
                                    <span
                                      style={{
                                        background: "#F8FAFC",
                                        border: "1px solid #E2E8F0",
                                        color: "#475569",
                                        fontWeight: 700,
                                        fontSize: 11,
                                        padding: "3px 9px",
                                        borderRadius: 6,
                                      }}
                                    >
                                      {q.topic}
                                    </span>
                                  )}

                                  <span style={{ fontSize: 11, color: "#94A3B8", fontWeight: 600 }}>
                                    Item #{q.order || idx + 1}
                                  </span>

                                  {q.active === false && (
                                    <span
                                      style={{
                                        background: "#FEF2F2",
                                        color: "#DC2626",
                                        fontWeight: 700,
                                        fontSize: 10.5,
                                        padding: "2px 8px",
                                        borderRadius: 6,
                                      }}
                                    >
                                      Inactive
                                    </span>
                                  )}
                                </div>

                                {/* CARD ACTION BUTTONS */}
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleAssessmentQActive(q)}
                                    style={{
                                      background: q.active !== false ? "#F0FDF4" : "#F1F5F9",
                                      color: q.active !== false ? "#15803D" : "#64748B",
                                      border: `1px solid ${q.active !== false ? "#BBF7D0" : "#CBD5E1"}`,
                                      borderRadius: 8,
                                      padding: "5px 10px",
                                      fontSize: 11,
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                  >
                                    <i className={`fa-solid ${q.active !== false ? "fa-toggle-on" : "fa-toggle-off"}`} style={{ marginRight: 5 }}></i>
                                    {q.active !== false ? "Active" : "Inactive"}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditAssessmentQ(q)}
                                    style={{
                                      background: "#F8FAFC",
                                      color: "#334155",
                                      border: "1px solid #CBD5E1",
                                      borderRadius: 8,
                                      padding: "5px 10px",
                                      fontSize: 11,
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                  >
                                    <i className="fa-solid fa-pen-to-square" style={{ marginRight: 5 }}></i>
                                    Edit
                                  </button>

                                  {isConfirmingDelete ? (
                                    <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteAssessmentQ(qId)}
                                        style={{
                                          background: "#DC2626",
                                          color: "#FFFFFF",
                                          border: "none",
                                          borderRadius: 8,
                                          padding: "5px 10px",
                                          fontSize: 11,
                                          fontWeight: 800,
                                          cursor: "pointer",
                                        }}
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setAssessmentDeleteConfirmId(null)}
                                        style={{
                                          background: "#F1F5F9",
                                          color: "#475569",
                                          border: "none",
                                          borderRadius: 8,
                                          padding: "5px 8px",
                                          fontSize: 11,
                                          cursor: "pointer",
                                        }}
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setAssessmentDeleteConfirmId(qId)}
                                      style={{
                                        background: "#FFF1F2",
                                        color: "#E11D48",
                                        border: "1px solid #FECDD3",
                                        borderRadius: 8,
                                        padding: "5px 10px",
                                        fontSize: 11,
                                        fontWeight: 700,
                                        cursor: "pointer",
                                      }}
                                    >
                                      <i className="fa-solid fa-trash-can" style={{ marginRight: 5 }}></i>
                                      Delete
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* QUESTION PROMPT */}
                              <div style={{ fontSize: 14.5, fontWeight: 700, color: "#0F172A", lineHeight: 1.5, marginBottom: 12 }}>
                                {q.question}
                              </div>

                              {/* OPTIONS GRID */}
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
                                {opts.map((optText, oIdx) => {
                                  const isCorrect = oIdx === correctIdx;
                                  const letter = String.fromCharCode(65 + oIdx);
                                  return (
                                    <div
                                      key={oIdx}
                                      style={{
                                        display: "flex",
                                        alignItems: "flex-start",
                                        gap: 10,
                                        padding: "10px 14px",
                                        borderRadius: 10,
                                        border: isCorrect ? "1.5px solid #10B981" : "1px solid #E2E8F0",
                                        background: isCorrect ? "#F0FDF4" : "#F8FAFC",
                                      }}
                                    >
                                      <span
                                        style={{
                                          width: 22,
                                          height: 22,
                                          borderRadius: "50%",
                                          background: isCorrect ? "#10B981" : "#E2E8F0",
                                          color: isCorrect ? "#FFFFFF" : "#475569",
                                          fontSize: 11,
                                          fontWeight: 800,
                                          display: "inline-flex",
                                          alignItems: "center",
                                          justifyContent: "center",
                                          flexShrink: 0,
                                        }}
                                      >
                                        {letter}
                                      </span>
                                      <div style={{ flex: 1 }}>
                                        <div style={{ fontSize: 13, color: isCorrect ? "#065F46" : "#334155", fontWeight: isCorrect ? 700 : 500 }}>
                                          {optText}
                                        </div>
                                        {isCorrect && (
                                          <div style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 4, fontSize: 11, fontWeight: 800, color: "#059669" }}>
                                            <i className="fa-solid fa-check"></i> Correct Answer
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>

                              {/* EXPLANATION */}
                              {q.explanation && (
                                <div
                                  style={{
                                    background: "#F8FAFC",
                                    border: "1px solid #E2E8F0",
                                    borderRadius: 8,
                                    padding: "8px 12px",
                                    fontSize: 12,
                                    color: "#64748B",
                                    display: "flex",
                                    alignItems: "flex-start",
                                    gap: 8,
                                  }}
                                >
                                  <i className="fa-solid fa-circle-info" style={{ color: "#2563EB", marginTop: 2 }}></i>
                                  <div>
                                    <strong style={{ color: "#334155" }}>Rationale: </strong>
                                    {q.explanation}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* =========================================================================
                    SUB-TAB 2: STAGE 5 & 8 INTERVIEW QUESTIONS BANK
                   ========================================================================= */}
                {questionBankTab === "stage5" && (
                  <div>
                    {/* BANNER & ADD BUTTON */}
                    <div
                      style={{
                        background: "linear-gradient(135deg, #ECFDF5 0%, #F0FDF4 100%)",
                        border: "1.5px solid #A7F3D0",
                        borderRadius: 16,
                        padding: "16px 22px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 16,
                        flexWrap: "wrap",
                        marginBottom: 20,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 260, flex: 1 }}>
                        <div
                          style={{
                            width: 42,
                            height: 42,
                            borderRadius: 12,
                            background: "#059669",
                            color: "#FFFFFF",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 18,
                            flexShrink: 0,
                          }}
                        >
                          <i className="fa-solid fa-microphone"></i>
                        </div>
                        <div>
                          <div style={{ fontSize: 14.5, fontWeight: 800, color: "#065F46" }}>
                            AI Spoken &amp; Mock Interview Evaluation Bank
                          </div>
                          <div style={{ fontSize: 12.5, color: "#047857", marginTop: 2 }}>
                            Questions presented during Stage 5 assessment and Stage 8 AI Mock Interview. Evaluated against model answers.
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleOpenAddQuestion}
                        style={{
                          background: "#059669",
                          color: "#FFFFFF",
                          border: "none",
                          borderRadius: 10,
                          padding: "10px 18px",
                          fontWeight: 800,
                          fontSize: 13,
                          cursor: "pointer",
                          boxShadow: "0 4px 12px rgba(5,150,105,0.25)",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <i className="fa-solid fa-plus"></i>
                        Add Interview Question
                      </button>
                    </div>

                    {/* FILTERS & SEARCH */}
                    <div
                      style={{
                        background: "#FFFFFF",
                        border: "1px solid #E2E8F0",
                        borderRadius: 14,
                        padding: "12px 18px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 12,
                        marginBottom: 20,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", flex: 1 }}>
                        {/* SEARCH */}
                        <div style={{ position: "relative", minWidth: 240, flex: 1, maxWidth: 360 }}>
                          <i className="fa-solid fa-magnifying-glass" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#94A3B8", fontSize: 13 }}></i>
                          <input
                            type="text"
                            placeholder="Search question prompt or model answer…"
                            value={questionSearch}
                            onChange={(e) => setQuestionSearch(e.target.value)}
                            style={{
                              width: "100%",
                              padding: "8px 12px 8px 34px",
                              borderRadius: 8,
                              border: "1px solid #CBD5E1",
                              fontSize: 13,
                              color: "#0F172A",
                              outline: "none",
                            }}
                          />
                        </div>

                        {/* DOMAIN FILTER */}
                        <select
                          value={interviewDomainFilter}
                          onChange={(e) => setInterviewDomainFilter(e.target.value)}
                          style={{
                            padding: "8px 12px",
                            borderRadius: 8,
                            border: "1px solid #CBD5E1",
                            fontSize: 13,
                            fontWeight: 600,
                            color: "#334155",
                            outline: "none",
                            background: "#FFFFFF",
                          }}
                        >
                          <option value="all">All Domains</option>
                          <option value="Medical Coding">Medical Coding</option>
                          <option value="Medical Billing">Medical Billing</option>
                          <option value="Accounts Receivable">Accounts Receivable</option>
                          <option value="Eligibility & Verification">Eligibility & Verification</option>
                          <option value="General">General RCM</option>
                        </select>

                        {/* MODE FILTER */}
                        <select
                          value={questionModeFilter}
                          onChange={(e) => setQuestionModeFilter(e.target.value)}
                          style={{
                            padding: "8px 12px",
                            borderRadius: 8,
                            border: "1px solid #CBD5E1",
                            fontSize: 13,
                            fontWeight: 600,
                            color: "#334155",
                            outline: "none",
                            background: "#FFFFFF",
                          }}
                        >
                          <option value="all">All Modes</option>
                          <option value="both">Both (Video &amp; Audio)</option>
                          <option value="video">Video Only</option>
                          <option value="audio">Audio Only</option>
                        </select>

                        {/* STATUS FILTER */}
                        <select
                          value={questionStatusFilter}
                          onChange={(e) => setQuestionStatusFilter(e.target.value)}
                          style={{
                            padding: "8px 12px",
                            borderRadius: 8,
                            border: "1px solid #CBD5E1",
                            fontSize: 13,
                            fontWeight: 600,
                            color: "#334155",
                            outline: "none",
                            background: "#FFFFFF",
                          }}
                        >
                          <option value="all">All Statuses</option>
                          <option value="active">Active Only</option>
                          <option value="inactive">Inactive Only</option>
                        </select>

                        {(questionSearch || interviewDomainFilter !== "all" || questionModeFilter !== "all" || questionStatusFilter !== "all") && (
                          <button
                            type="button"
                            onClick={() => {
                              setQuestionSearch("");
                              setInterviewDomainFilter("all");
                              setQuestionModeFilter("all");
                              setQuestionStatusFilter("all");
                            }}
                            style={{
                              background: "none",
                              border: "none",
                              fontSize: 12.5,
                              fontWeight: 700,
                              color: "#64748B",
                              cursor: "pointer",
                            }}
                          >
                            Reset Filters
                          </button>
                        )}
                      </div>

                      <div style={{ fontSize: 12.5, color: "#64748B", fontWeight: 600 }}>
                        Showing <strong>{filteredInterviewQs.length}</strong> of <strong>{interviewQuestions.length}</strong> questions
                      </div>
                    </div>

                    {/* QUESTIONS LIST */}
                    {questionsLoading ? (
                      <div style={{ background: "#FFFFFF", borderRadius: 16, padding: 48, textAlign: "center", border: "1px solid #E2E8F0" }}>
                        <i className="fa-solid fa-circle-notch fa-spin" style={{ fontSize: 28, color: "#059669", marginBottom: 12 }}></i>
                        <div style={{ fontWeight: 700, color: "#334155" }}>Loading questions bank…</div>
                      </div>
                    ) : filteredInterviewQs.length === 0 ? (
                      <div style={{ background: "#FFFFFF", borderRadius: 16, padding: 48, textAlign: "center", border: "1px solid #E2E8F0" }}>
                        <i className="fa-solid fa-microphone" style={{ fontSize: 36, color: "#94A3B8", marginBottom: 12 }}></i>
                        <h3 style={{ fontSize: 16, fontWeight: 800, color: "#0F172A", margin: "0 0 6px" }}>
                          {interviewQuestions.length === 0 ? "No interview questions in bank" : "No matching questions found"}
                        </h3>
                        <p style={{ fontSize: 13, color: "#64748B", margin: "0 0 18px", maxWidth: 440, marginLeft: "auto", marginRight: "auto" }}>
                          {interviewQuestions.length === 0
                            ? "Add questions and their model answers so the AI can present them to candidates during Stage 5 and Stage 8 assessments."
                            : "Try adjusting your search terms or filter selection to view more questions."}
                        </p>
                        <button
                          type="button"
                          onClick={interviewQuestions.length === 0 ? handleOpenAddQuestion : () => { setQuestionSearch(""); setInterviewDomainFilter("all"); setQuestionModeFilter("all"); setQuestionStatusFilter("all"); }}
                          style={{
                            background: "#059669",
                            color: "#FFFFFF",
                            border: "none",
                            padding: "10px 20px",
                            borderRadius: 10,
                            fontWeight: 700,
                            fontSize: 13,
                            cursor: "pointer",
                          }}
                        >
                          {interviewQuestions.length === 0 ? "+ Add Your First Question" : "Clear Filters"}
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                        {filteredInterviewQs.map((q, idx) => {
                          const qId = q._id || q.id;
                          const isConfirmingDelete = questionDeleteConfirmId === qId;

                          return (
                            <div
                              key={qId}
                              style={{
                                background: "#FFFFFF",
                                borderRadius: 16,
                                border: q.active ? "1px solid #E2E8F0" : "1px dashed #CBD5E1",
                                boxShadow: "0 2px 8px rgba(0,0,0,0.03)",
                                padding: "20px 22px",
                                opacity: q.active ? 1 : 0.82,
                                transition: "all 0.2s ease",
                              }}
                            >
                              {/* TOP CARD HEADER */}
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 12,
                                  flexWrap: "wrap",
                                  borderBottom: "1px solid #F1F5F9",
                                  paddingBottom: 12,
                                  marginBottom: 14,
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                  <span
                                    style={{
                                      background: "var(--navy, #0A1F3D)",
                                      color: "#FFFFFF",
                                      fontWeight: 800,
                                      fontSize: 11,
                                      padding: "3px 9px",
                                      borderRadius: 6,
                                    }}
                                  >
                                    #{q.order ?? idx + 1}
                                  </span>

                                  {/* DOMAIN BADGE */}
                                  <span
                                    style={{
                                      background: "#F1F5F9",
                                      color: "#334155",
                                      border: "1px solid #CBD5E1",
                                      fontWeight: 700,
                                      fontSize: 11,
                                      padding: "3px 9px",
                                      borderRadius: 6,
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                    }}
                                  >
                                    <i className="fa-solid fa-stethoscope" style={{ fontSize: 10, color: "#2563EB" }}></i>
                                    {q.domain || "General"}
                                  </span>

                                  {/* MODE BADGE */}
                                  <span
                                    style={{
                                      background: q.mode === "video" ? "#EEF2FF" : q.mode === "audio" ? "#FEF3C7" : "#ECFDF5",
                                      color: q.mode === "video" ? "#4338CA" : q.mode === "audio" ? "#92400E" : "#065F46",
                                      fontWeight: 700,
                                      fontSize: 11.5,
                                      padding: "3px 10px",
                                      borderRadius: 6,
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                    }}
                                  >
                                    <i className={`fa-solid ${q.mode === "video" ? "fa-video" : q.mode === "audio" ? "fa-microphone" : "fa-arrows-split-up-and-left"}`}></i>
                                    {q.mode === "video" ? "Video Only" : q.mode === "audio" ? "Audio Only" : "Video + Audio"}
                                  </span>

                                  {/* ACTIVE / INACTIVE BADGE */}
                                  <span
                                    style={{
                                      background: q.active ? "#F0FDF4" : "#F1F5F9",
                                      color: q.active ? "#15803D" : "#64748B",
                                      fontWeight: 700,
                                      fontSize: 11.5,
                                      padding: "3px 10px",
                                      borderRadius: 6,
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                    }}
                                  >
                                    <span style={{ display: "inline-block", width: 6, height: 6, borderRadius: "50%", background: q.active ? "#15803D" : "#94A3B8" }}></span>
                                    {q.active ? "Active" : "Inactive"}
                                  </span>
                                </div>

                                {/* CARD CONTROLS */}
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleQuestionActive(q)}
                                    title={q.active ? "Deactivate question" : "Activate question"}
                                    style={{
                                      background: "#F8FAFC",
                                      color: "#334155",
                                      border: "1px solid #CBD5E1",
                                      borderRadius: 8,
                                      padding: "6px 12px",
                                      fontSize: 11.5,
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                  >
                                    <i className={`fa-solid ${q.active ? "fa-toggle-on" : "fa-toggle-off"}`} style={{ marginRight: 5 }}></i>
                                    {q.active ? "Disable" : "Enable"}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditQuestion(q)}
                                    title="Edit question text and expected answer"
                                    style={{
                                      background: "#F8FAFC",
                                      color: "#334155",
                                      border: "1px solid #CBD5E1",
                                      borderRadius: 8,
                                      padding: "6px 12px",
                                      fontSize: 11.5,
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                  >
                                    <i className="fa-solid fa-pen-to-square" style={{ marginRight: 5 }}></i>
                                    Edit
                                  </button>

                                  {isConfirmingDelete ? (
                                    <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteQuestion(qId)}
                                        style={{
                                          background: "#DC2626",
                                          color: "#FFFFFF",
                                          border: "none",
                                          borderRadius: 8,
                                          padding: "6px 12px",
                                          fontSize: 11.5,
                                          fontWeight: 800,
                                          cursor: "pointer",
                                        }}
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setQuestionDeleteConfirmId(null)}
                                        style={{
                                          background: "#F1F5F9",
                                          color: "#475569",
                                          border: "none",
                                          borderRadius: 8,
                                          padding: "6px 10px",
                                          fontSize: 11.5,
                                          cursor: "pointer",
                                        }}
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setQuestionDeleteConfirmId(qId)}
                                      title="Delete question"
                                      style={{
                                        background: "#FFF1F2",
                                        color: "#E11D48",
                                        border: "1px solid #FECDD3",
                                        borderRadius: 8,
                                        padding: "6px 12px",
                                        fontSize: 11.5,
                                        fontWeight: 700,
                                        cursor: "pointer",
                                      }}
                                    >
                                      <i className="fa-solid fa-trash-can" style={{ marginRight: 5 }}></i>
                                      Delete
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* QUESTION TEXT */}
                              <div style={{ marginBottom: 14 }}>
                                <div style={{ fontSize: 11, color: "#64748B", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 4 }}>
                                  Question Prompt
                                </div>
                                <div style={{ fontSize: 15.5, fontWeight: 700, color: "#0F172A", lineHeight: 1.5 }}>
                                  {q.text}
                                </div>
                              </div>

                              {/* MODEL / EXPECTED ANSWER BOX */}
                              <div
                                style={{
                                  background: "#F8FAFC",
                                  border: "1.5px solid #E2E8F0",
                                  borderRadius: 12,
                                  padding: "14px 18px",
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6, flexWrap: "wrap", gap: 8 }}>
                                  <span
                                    style={{
                                      fontSize: 11.5,
                                      fontWeight: 800,
                                      color: "#059669",
                                      textTransform: "uppercase",
                                      letterSpacing: "0.04em",
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 6,
                                    }}
                                  >
                                    <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: "#059669" }}></span>
                                    Expected / Model Answer (For AI Evaluation)
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(q.correctAnswer, "Expected Answer")}
                                    style={{
                                      background: "none",
                                      border: "none",
                                      color: "#64748B",
                                      fontSize: 11.5,
                                      cursor: "pointer",
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 5,
                                      padding: 0,
                                      fontWeight: 600,
                                    }}
                                  >
                                    <i className="fa-solid fa-clipboard"></i> Copy
                                  </button>
                                </div>
                                <div style={{ fontSize: 13.5, color: "#1E293B", lineHeight: 1.65, whiteSpace: "pre-wrap" }}>
                                  {q.correctAnswer || (
                                    <span style={{ color: "#94A3B8", fontStyle: "italic" }}>
                                      No expected model answer recorded yet. Click &ldquo;Edit&rdquo; above to provide the grading key.
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
          {/* TAB MODULE 6: REPORTS */}
          {activeNav === "reports" && (() => {
            const rp = dashData?.reportsData || {};
            const maxMonthly = Math.max(1, ...((rp.monthlyVerifications || []).map((m) => m.count)));
            return (
              <div className="tt-content">
                <QueuePageHeader
                  icon={<i className="fa-solid fa-chart-pie" style={{ color: "#D97706" }}></i>}
                  accent="#D97706"
                  title="Operations Analytics & Reports"
                  subtitle="Real counts pulled straight from the candidate, company, and audit-log records - no simulated figures."
                />
                <div className="tt-kpi-grid">
                  <div className="tt-kpi">
                    <div className="tt-kpi-icon tt-kpi-1"><Icon name="user" size={18} /></div>
                    <div className="tt-kpi-label">Total Candidates</div>
                    <div className="tt-kpi-value">{rp.totalCandidates ?? 0}</div>
                  </div>
                  <div className="tt-kpi">
                    <div className="tt-kpi-icon tt-kpi-2"><Icon name="shieldCheck" size={18} /></div>
                    <div className="tt-kpi-label">Verified Candidates</div>
                    <div className="tt-kpi-value">{rp.verifiedCandidates ?? 0}</div>
                  </div>
                  <div className="tt-kpi">
                    <div className="tt-kpi-icon tt-kpi-3"><Icon name="buildingGrid" size={18} /></div>
                    <div className="tt-kpi-label">Total Companies</div>
                    <div className="tt-kpi-value">{rp.totalCompanies ?? 0}</div>
                  </div>
                  <div className="tt-kpi">
                    <div className="tt-kpi-icon tt-kpi-4"><Icon name="award" size={18} /></div>
                    <div className="tt-kpi-label">Placement Rate</div>
                    <div className="tt-kpi-value">{rp.placementRate ?? "0%"}</div>
                  </div>
                </div>

                <div className="tt-card">
                  <div className="tt-card-head">
                    <div>
                      <div className="tt-card-title">Verifications Per Month</div>
                      <div className="tt-card-sub">Real staff verify actions (candidate + video + certification), from the audit log</div>
                    </div>
                  </div>
                  <div style={{ padding: "8px 22px 22px", display: "flex", alignItems: "flex-end", gap: 18, minHeight: 140 }}>
                    {(rp.monthlyVerifications || []).length === 0 ? (
                      <div style={{ color: "var(--text-muted, #4A5568)", fontSize: 13 }}>No verification activity recorded yet.</div>
                    ) : (
                      rp.monthlyVerifications.map((m, idx) => (
                        <div key={idx} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flex: 1 }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--navy, #0A1F3D)" }}>{m.count}</div>
                          <div style={{ width: "100%", maxWidth: 36, height: Math.max(6, (m.count / maxMonthly) * 90), background: "var(--gold, #E5A82E)", borderRadius: "6px 6px 0 0" }} />
                          <div style={{ fontSize: 11, color: "var(--text-muted, #4A5568)" }}>{m.month}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="tt-card">
                  <div className="tt-card-head">
                    <div>
                      <div className="tt-card-title">Company Accounts</div>
                      <div className="tt-card-sub">Real KYC status breakdown</div>
                    </div>
                  </div>
                  <div style={{ padding: "4px 22px 18px", display: "flex", gap: 24, flexWrap: "wrap", fontSize: 13 }}>
                    <div><strong style={{ color: "#15803D" }}>{rp.verifiedCompanies ?? 0}</strong> verified</div>
                    <div><strong style={{ color: "#B45309" }}>{rp.pendingCompanies ?? 0}</strong> pending</div>
                    <div><strong style={{ color: "var(--navy, #0A1F3D)" }}>{rp.totalCompanies ?? 0}</strong> total</div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* TAB MODULE: CEUs & AAPC LOCAL CHAPTER WEBINARS */}
          {activeNav === "chapterEvents" && (
            <div className="tt-content">
              <StaffChapterEvents getAuthHeader={getAuthHeader} showToast={showToast} />
            </div>
          )}

          {/* TAB MODULE 7: ACTIVITY LOG */}
          {activeNav === "activity" && (() => {
            // Filtered audit activity entries
            const filteredActivities = activityEntries.filter((act) => {
              if (crmActionFilter !== "all") {
                if (crmActionFilter === "candidate" && !act.action?.includes("candidate") && act.targetType !== "Candidate") return false;
                if (crmActionFilter === "company" && !act.action?.includes("company") && act.targetType !== "Company" && !act.action?.includes("kyc")) return false;
                if (crmActionFilter === "plan" && !act.action?.includes("plan")) return false;
                if (crmActionFilter === "video" && !act.action?.includes("video")) return false;
                if (crmActionFilter === "cert" && !act.action?.includes("cert")) return false;
              }
              if (crmSearch.trim()) {
                const q = crmSearch.trim().toLowerCase();
                const staffMatch = (act.staffName || "").toLowerCase().includes(q);
                const summaryMatch = (act.summary || "").toLowerCase().includes(q);
                const actionMatch = (act.action || "").toLowerCase().includes(q);
                if (!staffMatch && !summaryMatch && !actionMatch) return false;
              }
              return true;
            });
            return (
            <div className="tt-content">
              <QueuePageHeader
                icon={<i className="fa-solid fa-clipboard-list" style={{ color: "#4B5563" }}></i>}
                accent="#4B5563"
                title="Activity Log"
                subtitle="Platform operations audit trail: staff verifications, plan changes and entity status transitions."
              />
                <div className="tt-card" style={{ marginTop: 0 }}>
                  <div className="tt-card-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14, borderBottom: "1px solid var(--border-light, #E2E8F0)", paddingBottom: 14, marginBottom: 14 }}>
                    <div>
                      <div className="tt-card-title" style={{ fontSize: 16, fontWeight: 700, color: "var(--navy, #0A1F3D)" }}>
                        Platform Operations Audit Trail
                      </div>
                      <div className="tt-card-sub" style={{ fontSize: 12, color: "var(--text-muted, #4A5568)" }}>
                        Immutable chronological record of staff verifications, plan modifications, and entity status transitions
                      </div>
                    </div>
                    <button
                      type="button"
                      className="sf-action-btn outline"
                      style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, padding: "6px 12px" }}
                      onClick={() => fetchActivityLog(1)}
                      disabled={activityLoading}
                    >
                      <><i className="fa-solid fa-arrows-rotate" style={{ marginRight: 6 }}></i> {activityLoading ? "Refreshing..." : "Refresh Audit Log"}</>
                    </button>
                  </div>

                  {/* Filters bar */}
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
                    <div style={{ flex: 1, minWidth: 220, position: "relative" }}>
                      <input
                        type="text"
                        placeholder="Search audit trail by staff name, action, or summary..."
                        value={crmSearch}
                        onChange={(e) => setCrmSearch(e.target.value)}
                        className="sf-search-input"
                        style={{ width: "100%", padding: "8px 12px 8px 32px", fontSize: 13, border: "1px solid var(--border-light, #E2E8F0)", borderRadius: 8 }}
                      />
                      <i className="fa-solid fa-magnifying-glass" style={{ position: "absolute", left: 10, top: 12, color: "var(--text-muted, #4A5568)" }}></i>
                    </div>
                    <select
                      value={crmActionFilter}
                      onChange={(e) => setCrmActionFilter(e.target.value)}
                      style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid var(--border-light, #E2E8F0)", fontSize: 13, background: "#fff", color: "var(--navy, #0A1F3D)", fontWeight: 600 }}
                    >
                      <option value="all">All Audit Actions</option>
                      <option value="candidate">Candidate Verifications</option>
                      <option value="company">Company KYC Audits</option>
                      <option value="plan">Plan & Billing Changes</option>
                      <option value="video">Video Reviews</option>
                      <option value="cert">Certification Audits</option>
                    </select>
                  </div>

                  {/* Audit Trail Table */}
                  <div className="sf-table-wrap" style={{ maxHeight: 460, overflowY: "auto" }}>
                    <table className="staff-table" style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ background: "#F8FAFC", borderBottom: "1px solid var(--border-light, #E2E8F0)" }}>
                          <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Timestamp</th>
                          <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Staff Auditor</th>
                          <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Action Type</th>
                          <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Target Entity</th>
                          <th style={{ padding: "10px 14px", textAlign: "left", fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>Summary & Details</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activityLoading ? (
                          <tr><td colSpan={5} style={{ textAlign: "center", padding: 30, color: "var(--text-muted, #4A5568)" }}>Loading audit records...</td></tr>
                        ) : filteredActivities.length === 0 ? (
                          <tr><td colSpan={5} style={{ textAlign: "center", padding: 30, color: "var(--text-muted, #4A5568)" }}>No audit activity records matched the filter criteria.</td></tr>
                        ) : (
                          filteredActivities.map((act) => {
                            const actionColor = act.action?.includes("reject")
                              ? { bg: "#FEE2E2", text: "#991B1B" }
                              : act.action?.includes("plan")
                              ? { bg: "#FEF3C7", text: "#92400E" }
                              : act.action?.includes("company")
                              ? { bg: "#E0E7FF", text: "#3730A3" }
                              : { bg: "#DCFCE7", text: "#166534" };

                            return (
                              <tr key={act._id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                                <td style={{ padding: "10px 14px", fontSize: 12, color: "#64748B", whiteSpace: "nowrap" }}>
                                  {act.createdAt ? new Date(act.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—"}
                                </td>
                                <td style={{ padding: "10px 14px" }}>
                                  <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                                    <span style={{ width: 24, height: 24, borderRadius: "50%", background: "#0A1F3D", color: "#E5A82E", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700 }}>
                                      {(act.staffName || "S").slice(0, 2).toUpperCase()}
                                    </span>
                                    <div>
                                      <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--navy, #0A1F3D)" }}>{act.staffName || "Staff Admin"}</div>
                                      {act.staffEmail && <div style={{ fontSize: 10.5, color: "#94A3B8" }}>{act.staffEmail}</div>}
                                    </div>
                                  </div>
                                </td>
                                <td style={{ padding: "10px 14px" }}>
                                  <span style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", padding: "3px 8px", borderRadius: 6, background: actionColor.bg, color: actionColor.text }}>
                                    {act.action?.replace(/_/g, " ") || "AUDIT EVENT"}
                                  </span>
                                </td>
                                <td style={{ padding: "10px 14px", fontSize: 12, fontWeight: 600, color: "#334155" }}>
                                  {act.targetType ? `${act.targetType} #${(act.targetId || "").slice(-6)}` : "System"}
                                </td>
                                <td style={{ padding: "10px 14px", fontSize: 12.5, color: "#1E293B", maxWidth: 360 }}>
                                  {act.summary || "Action logged by staff."}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination bar */}
                  {activityTotalPages > 1 && (
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14, paddingTop: 10, borderTop: "1px solid #F1F5F9" }}>
                      <span style={{ fontSize: 12, color: "var(--text-muted, #4A5568)" }}>
                        Page {activityPage} of {activityTotalPages}
                      </span>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          type="button"
                          className="sf-action-btn outline"
                          disabled={activityPage <= 1 || activityLoading}
                          onClick={() => fetchActivityLog(activityPage - 1)}
                          style={{ padding: "4px 10px", fontSize: 11.5 }}
                        >
                          ← Previous
                        </button>
                        <button
                          type="button"
                          className="sf-action-btn outline"
                          disabled={activityPage >= activityTotalPages || activityLoading}
                          onClick={() => fetchActivityLog(activityPage + 1)}
                          style={{ padding: "4px 10px", fontSize: 11.5 }}
                        >
                          Next →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
            </div>
            );
          })()}

          </main>
        </div>
      </div>

      {/* ADD / EDIT INTERVIEW QUESTION MODAL — rendered at top level so position:fixed
          is not clipped by the sticky topbar's backdrop-filter stacking context */}
      {questionModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 10000,
            padding: 20,
            fontFamily: "var(--font-body, 'Manrope', sans-serif)",
          }}
        >
          <div
            style={{
              background: "#FFFFFF",
              borderRadius: 18,
              width: "100%",
              maxWidth: 620,
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 20px 45px rgba(0,0,0,0.2)",
              border: "1px solid #E2E8F0",
            }}
          >
            {/* MODAL HEADER */}
            <div
              style={{
                padding: "18px 24px",
                borderBottom: "1px solid #E2E8F0",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                background: "#F8FAFC",
                borderTopLeftRadius: 18,
                borderTopRightRadius: 18,
              }}
            >
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: "#0F172A", margin: "0 0 3px" }}>
                  {editingQuestion ? "Edit Interview Question & Answer" : "Add New Interview Question"}
                </h3>
                <p style={{ fontSize: 12, color: "#64748B", margin: 0 }}>
                  This question will be presented in Stage 5 Assessments and Stage 8 AI Mock Interviews.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuestionModalOpen(false)}
                style={{
                  background: "#E2E8F0",
                  border: "none",
                  borderRadius: "50%",
                  width: 32,
                  height: 32,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  fontWeight: 700,
                  color: "#475569",
                  fontSize: 14,
                }}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            {/* MODAL BODY */}
            <form onSubmit={handleSaveQuestion} style={{ padding: "20px 24px" }}>
              {questionError && (
                <div
                  style={{
                    background: "#FEF2F2",
                    border: "1px solid #FECACA",
                    borderRadius: 10,
                    padding: "10px 14px",
                    color: "#B91C1C",
                    fontSize: 12.5,
                    fontWeight: 600,
                    marginBottom: 16,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <i className="fa-solid fa-triangle-exclamation"></i>
                  <span>{questionError}</span>
                </div>
              )}

              {/* DOMAIN SELECTION */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 12.5, fontWeight: 800, color: "#1E293B", marginBottom: 6 }}>
                  Healthcare Domain <span style={{ color: "#EF4444" }}>*</span>
                </label>
                <select
                  value={questionForm.domain || "Medical Coding"}
                  onChange={(e) => setQuestionForm({ ...questionForm, domain: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: 10,
                    border: "1px solid #CBD5E1",
                    fontSize: 13.5,
                    color: "#0F172A",
                    outline: "none",
                    background: "#FFFFFF",
                  }}
                >
                  <option value="Medical Coding">Medical Coding</option>
                  <option value="Medical Billing">Medical Billing</option>
                  <option value="Accounts Receivable">Accounts Receivable</option>
                  <option value="Eligibility & Verification">Eligibility & Verification</option>
                  <option value="General">General RCM</option>
                </select>
                <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 4 }}>
                  Candidates whose primary domain matches will receive this question.
                </div>
              </div>

              {/* QUESTION TEXT */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 12.5, fontWeight: 800, color: "#1E293B", marginBottom: 6 }}>
                  Question Prompt <span style={{ color: "#EF4444" }}>*</span>
                </label>
                <textarea
                  rows={3}
                  placeholder="e.g. What is the difference between ICD-10-CM diagnosis codes and CPT procedure codes?"
                  value={questionForm.text}
                  onChange={(e) => setQuestionForm({ ...questionForm, text: e.target.value })}
                  required
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: 10,
                    border: "1px solid #CBD5E1",
                    fontSize: 13.5,
                    lineHeight: 1.5,
                    color: "#0F172A",
                    outline: "none",
                    boxSizing: "border-box",
                    fontFamily: "inherit",
                    resize: "vertical",
                  }}
                />
                <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 4 }}>
                  Keep questions clear and focused on conversational technical/industry knowledge.
                </div>
              </div>

              {/* EXPECTED MODEL ANSWER */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 12.5, fontWeight: 800, color: "#1E293B", marginBottom: 6 }}>
                  Expected / Model Answer (Grading Reference) <span style={{ color: "#EF4444" }}>*</span>
                </label>
                <textarea
                  rows={4}
                  placeholder="e.g. ICD-10-CM codes describe why the patient received care (diagnosis), while CPT codes describe what service, test, or procedure was performed..."
                  value={questionForm.correctAnswer}
                  onChange={(e) => setQuestionForm({ ...questionForm, correctAnswer: e.target.value })}
                  required
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: 10,
                    border: "1px solid #CBD5E1",
                    fontSize: 13.5,
                    lineHeight: 1.5,
                    color: "#0F172A",
                    outline: "none",
                    boxSizing: "border-box",
                    fontFamily: "inherit",
                    resize: "vertical",
                  }}
                />
                <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 4 }}>
                  The AI will evaluate candidates' spoken and transcribed answers against this model answer.
                </div>
              </div>

              {/* ROW: MODE & ORDER */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 16 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12.5, fontWeight: 800, color: "#1E293B", marginBottom: 6 }}>
                    Target Interview Mode
                  </label>
                  <select
                    value={questionForm.mode}
                    onChange={(e) => setQuestionForm({ ...questionForm, mode: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: 10,
                      border: "1px solid #CBD5E1",
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#0F172A",
                      outline: "none",
                      background: "#FFFFFF",
                    }}
                  >
                    <option value="both">Both (Video &amp; Audio)</option>
                    <option value="video">Video Assessment Only</option>
                    <option value="audio">Audio Interview Only</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12.5, fontWeight: 800, color: "#1E293B", marginBottom: 6 }}>
                    Sequence Order (Priority)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={questionForm.order}
                    onChange={(e) => setQuestionForm({ ...questionForm, order: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: 10,
                      border: "1px solid #CBD5E1",
                      fontSize: 13,
                      color: "#0F172A",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                  <div style={{ fontSize: 11, color: "#64748B", marginTop: 3 }}>Lower numbers are asked first.</div>
                </div>
              </div>

              {/* ACTIVE CHECKBOX */}
              <div
                style={{
                  background: "#F8FAFC",
                  border: "1px solid #E2E8F0",
                  borderRadius: 10,
                  padding: "12px 16px",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  marginBottom: 22,
                  cursor: "pointer",
                }}
                onClick={() => setQuestionForm({ ...questionForm, active: !questionForm.active })}
              >
                <input
                  type="checkbox"
                  checked={questionForm.active}
                  onChange={(e) => setQuestionForm({ ...questionForm, active: e.target.checked })}
                  style={{ width: 18, height: 18, cursor: "pointer" }}
                />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>
                    Active in Assessment &amp; AI Mock Interviews
                  </div>
                  <div style={{ fontSize: 11.5, color: "#64748B" }}>
                    When enabled, candidates will receive this question during their live sessions.
                  </div>
                </div>
              </div>

              {/* MODAL ACTIONS */}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setQuestionModalOpen(false)}
                  style={{
                    background: "#F1F5F9",
                    color: "#475569",
                    border: "none",
                    padding: "10px 18px",
                    borderRadius: 10,
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={questionSubmitting}
                  style={{
                    background: "#059669",
                    color: "#FFFFFF",
                    border: "none",
                    padding: "10px 22px",
                    borderRadius: 10,
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: "pointer",
                    boxShadow: "0 4px 12px rgba(5,150,105,0.25)",
                    opacity: questionSubmitting ? 0.7 : 1,
                  }}
                >
                  {questionSubmitting ? "Saving…" : editingQuestion ? "Update Question" : "Save to Bank"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT STAGE 4 ASSESSMENT MCQ MODAL */}
      {assessmentModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 10000,
            padding: 20,
            fontFamily: "var(--font-body, 'Manrope', sans-serif)",
          }}
        >
          <div
            style={{
              background: "#FFFFFF",
              borderRadius: 18,
              width: "100%",
              maxWidth: 660,
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 20px 45px rgba(0,0,0,0.2)",
              border: "1px solid #E2E8F0",
            }}
          >
            {/* MODAL HEADER */}
            <div
              style={{
                padding: "18px 24px",
                borderBottom: "1px solid #E2E8F0",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                background: "#F8FAFC",
                borderTopLeftRadius: 18,
                borderTopRightRadius: 18,
              }}
            >
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: "#0F172A", margin: "0 0 3px" }}>
                  {editingAssessmentQ ? "Edit Stage 4 Assessment MCQ" : "Add New Stage 4 Assessment MCQ"}
                </h3>
                <p style={{ fontSize: 12, color: "#64748B", margin: 0 }}>
                  Multiple-choice question with 4 options and 1 verified correct answer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssessmentModalOpen(false)}
                style={{
                  background: "#E2E8F0",
                  border: "none",
                  borderRadius: "50%",
                  width: 32,
                  height: 32,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  fontWeight: 700,
                  color: "#475569",
                  fontSize: 14,
                }}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            {/* MODAL BODY */}
            <form onSubmit={handleSaveAssessmentQ} style={{ padding: "20px 24px" }}>
              {assessmentError && (
                <div
                  style={{
                    background: "#FEF2F2",
                    border: "1px solid #FECACA",
                    borderRadius: 10,
                    padding: "10px 14px",
                    color: "#B91C1C",
                    fontSize: 12.5,
                    fontWeight: 600,
                    marginBottom: 16,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <i className="fa-solid fa-triangle-exclamation"></i>
                  <span>{assessmentError}</span>
                </div>
              )}

              {/* DOMAIN & SECTION */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 16 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12.5, fontWeight: 800, color: "#1E293B", marginBottom: 6 }}>
                    Domain <span style={{ color: "#EF4444" }}>*</span>
                  </label>
                  <select
                    value={assessmentForm.domain}
                    onChange={(e) => setAssessmentForm({ ...assessmentForm, domain: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: 10,
                      border: "1px solid #CBD5E1",
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#0F172A",
                      outline: "none",
                      background: "#FFFFFF",
                    }}
                  >
                    <option value="Medical Coding">Medical Coding</option>
                    <option value="Medical Billing">Medical Billing</option>
                    <option value="Accounts Receivable">Accounts Receivable</option>
                    <option value="Front Office">Front Office</option>
                    <option value="General">General RCM</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12.5, fontWeight: 800, color: "#1E293B", marginBottom: 6 }}>
                    Syllabus Section Name <span style={{ color: "#EF4444" }}>*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Anatomy &amp; Physiology"
                    value={assessmentForm.sectionName}
                    onChange={(e) => setAssessmentForm({ ...assessmentForm, sectionName: e.target.value })}
                    required
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: 10,
                      border: "1px solid #CBD5E1",
                      fontSize: 13,
                      color: "#0F172A",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
              </div>

              {/* TOPIC & ORDER */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 16 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12.5, fontWeight: 800, color: "#1E293B", marginBottom: 6 }}>
                    Topic (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Cardiovascular System"
                    value={assessmentForm.topic}
                    onChange={(e) => setAssessmentForm({ ...assessmentForm, topic: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: 10,
                      border: "1px solid #CBD5E1",
                      fontSize: 13,
                      color: "#0F172A",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12.5, fontWeight: 800, color: "#1E293B", marginBottom: 6 }}>
                    Question Order / Number
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={assessmentForm.order}
                    onChange={(e) => setAssessmentForm({ ...assessmentForm, order: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: 10,
                      border: "1px solid #CBD5E1",
                      fontSize: 13,
                      color: "#0F172A",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
              </div>

              {/* QUESTION TEXT */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 12.5, fontWeight: 800, color: "#1E293B", marginBottom: 6 }}>
                  Question Prompt <span style={{ color: "#EF4444" }}>*</span>
                </label>
                <textarea
                  rows={3}
                  placeholder="Enter the MCQ question statement…"
                  value={assessmentForm.question}
                  onChange={(e) => setAssessmentForm({ ...assessmentForm, question: e.target.value })}
                  required
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: 10,
                    border: "1px solid #CBD5E1",
                    fontSize: 13.5,
                    lineHeight: 1.5,
                    color: "#0F172A",
                    outline: "none",
                    boxSizing: "border-box",
                    fontFamily: "inherit",
                    resize: "vertical",
                  }}
                />
              </div>

              {/* 4 OPTIONS WITH RADIO BUTTON FOR CORRECT */}
              <div style={{ marginBottom: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <label style={{ fontSize: 12.5, fontWeight: 800, color: "#1E293B" }}>
                    Options &amp; Correct Answer <span style={{ color: "#EF4444" }}>*</span>
                  </label>
                  <span style={{ fontSize: 11, color: "#64748B" }}>Select the radio button next to the correct answer</span>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {[0, 1, 2, 3].map((optIdx) => {
                    const letter = String.fromCharCode(65 + optIdx);
                    const isCorrect = assessmentForm.correct === optIdx;
                    return (
                      <div
                        key={optIdx}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          background: isCorrect ? "#F0FDF4" : "#F8FAFC",
                          border: isCorrect ? "1.5px solid #10B981" : "1px solid #CBD5E1",
                          borderRadius: 10,
                          padding: "8px 12px",
                        }}
                      >
                        <input
                          type="radio"
                          name="correctAssessmentOption"
                          checked={isCorrect}
                          onChange={() => setAssessmentForm({ ...assessmentForm, correct: optIdx })}
                          style={{ width: 18, height: 18, cursor: "pointer" }}
                        />
                        <span style={{ width: 22, fontWeight: 800, fontSize: 13, color: isCorrect ? "#059669" : "#475569" }}>
                          {letter}.
                        </span>
                        <input
                          type="text"
                          placeholder={`Option ${letter} text...`}
                          value={assessmentForm.options[optIdx] || ""}
                          onChange={(e) => {
                            const newOpts = [...assessmentForm.options];
                            newOpts[optIdx] = e.target.value;
                            setAssessmentForm({ ...assessmentForm, options: newOpts });
                          }}
                          required={optIdx < 2}
                          style={{
                            flex: 1,
                            padding: "6px 10px",
                            borderRadius: 6,
                            border: "1px solid #CBD5E1",
                            fontSize: 13,
                            color: "#0F172A",
                            outline: "none",
                            background: "#FFFFFF",
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* EXPLANATION */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 12.5, fontWeight: 800, color: "#1E293B", marginBottom: 6 }}>
                  Explanation / Educational Rationale
                </label>
                <textarea
                  rows={2}
                  placeholder="Explain why the selected option is correct for candidate review…"
                  value={assessmentForm.explanation}
                  onChange={(e) => setAssessmentForm({ ...assessmentForm, explanation: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    borderRadius: 10,
                    border: "1px solid #CBD5E1",
                    fontSize: 13,
                    color: "#0F172A",
                    outline: "none",
                    boxSizing: "border-box",
                    fontFamily: "inherit",
                    resize: "vertical",
                  }}
                />
              </div>

              {/* ACTIVE CHECKBOX */}
              <div
                style={{
                  background: "#F8FAFC",
                  border: "1px solid #E2E8F0",
                  borderRadius: 10,
                  padding: "12px 16px",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  marginBottom: 20,
                  cursor: "pointer",
                }}
                onClick={() => setAssessmentForm({ ...assessmentForm, active: !assessmentForm.active })}
              >
                <input
                  type="checkbox"
                  checked={assessmentForm.active}
                  onChange={(e) => setAssessmentForm({ ...assessmentForm, active: e.target.checked })}
                  style={{ width: 18, height: 18, cursor: "pointer" }}
                />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>
                    Active in Proctored Assessment
                  </div>
                  <div style={{ fontSize: 11.5, color: "#64748B" }}>
                    When checked, candidates in {assessmentForm.domain} will receive this question in their Stage 4 test.
                  </div>
                </div>
              </div>

              {/* MODAL ACTIONS */}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setAssessmentModalOpen(false)}
                  style={{
                    background: "#F1F5F9",
                    color: "#475569",
                    border: "none",
                    padding: "10px 18px",
                    borderRadius: 10,
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={assessmentSubmitting}
                  style={{
                    background: "#2563EB",
                    color: "#FFFFFF",
                    border: "none",
                    padding: "10px 22px",
                    borderRadius: 10,
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: "pointer",
                    boxShadow: "0 4px 12px rgba(37,99,235,0.25)",
                    opacity: assessmentSubmitting ? 0.7 : 1,
                  }}
                >
                  {assessmentSubmitting ? "Saving…" : editingAssessmentQ ? "Update MCQ" : "Save MCQ to Bank"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUICK ACTION MODALS */}
      {activeModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(6,21,42,0.7)", backdropFilter: "blur(4px)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, fontFamily: "var(--font-body, 'Manrope', sans-serif)" }}>
          <div style={{ background: "#FFFFFF", borderRadius: 18, width: "100%", maxWidth: 520, padding: 28, boxShadow: "0 25px 50px -12px rgba(0,0,0,0.35)", position: "relative" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, borderBottom: "1px solid #F1F5F9", pb: 14 }}>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: "var(--navy, #0A1F3D)", margin: 0, fontFamily: "var(--font-heading, 'Space Grotesk', sans-serif)" }}>
                {activeModal === "search" && <><i className="fa-solid fa-magnifying-glass" style={{ marginRight: 8 }}></i> Quick Global Search</>}
                {activeModal === "upload" && <><i className="fa-solid fa-upload" style={{ marginRight: 8 }}></i> Upload New Candidate</>}
                {activeModal === "lead" && <><i className="fa-solid fa-briefcase" style={{ marginRight: 8 }}></i> Add Company Lead</>}
                {activeModal === "verify" && <><i className="fa-solid fa-bolt" style={{ marginRight: 8 }}></i> Send for Verification</>}
                {activeModal === "visit" && <><i className="fa-solid fa-location-dot" style={{ marginRight: 8 }}></i> Log Site Visit</>}
                {activeModal === "quick_add" && <><i className="fa-solid fa-plus" style={{ marginRight: 8 }}></i> Quick Add Candidate / Lead</>}
                {activeModal === "kanban" && <><i className="fa-solid fa-table-columns" style={{ marginRight: 8 }}></i> Core Verification Pipeline Kanban</>}
                {activeModal === "create_employee" && <><i className="fa-solid fa-shield-halved" style={{ marginRight: 8 }}></i> Create New Employee Account</>}
                {activeModal === "reset_employee_password" && <><i className="fa-solid fa-key" style={{ marginRight: 8 }}></i> Reset Employee Password</>}
                {activeModal === "reset_company_password" && <><i className="fa-solid fa-key" style={{ marginRight: 8 }}></i> Reset Company Account Password</>}
                {activeModal === "reset_candidate_password" && <><i className="fa-solid fa-key" style={{ marginRight: 8 }}></i> Reset Candidate Account Password</>}
                {activeModal === "reset_academy_password" && <><i className="fa-solid fa-key" style={{ marginRight: 8 }}></i> Reset Academy Account Password</>}
              </h2>
              <button
                type="button"
                onClick={() => { setActiveModal(null); setModalError(""); }}
                style={{ background: "transparent", border: "none", fontSize: 20, color: "var(--text-muted, #4A5568)", cursor: "pointer" }}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            {/* SEARCH MODAL */}
            {activeModal === "search" && (() => {
              const q = searchQuery.trim().toLowerCase();
              const matchedCandidates = q
                ? candidatesList.filter(
                    (c) =>
                      (c.fullName || "").toLowerCase().includes(q) ||
                      (c.email || "").toLowerCase().includes(q) ||
                      (c.mobile || "").includes(q) ||
                      (c.currentRole || "").toLowerCase().includes(q)
                  )
                : [];
              const matchedCompanies = q
                ? companiesList.filter(
                    (comp) =>
                      (comp.companyName || "").toLowerCase().includes(q) ||
                      (comp.legalName || "").toLowerCase().includes(q) ||
                      (comp.email || "").toLowerCase().includes(q)
                  )
                : [];
              const matchedAcademies = q
                ? academiesList.filter(
                    (a) =>
                      (a.name || "").toLowerCase().includes(q) ||
                      (a.email || "").toLowerCase().includes(q) ||
                      (a.headquarters || "").toLowerCase().includes(q)
                  )
                : [];
              const totalMatches = matchedCandidates.length + matchedCompanies.length + matchedAcademies.length;

              return (
                <div>
                  <input
                    type="text"
                    autoFocus
                    placeholder="Type candidate name, company, academy, email, or phone..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{
                      width: "100%",
                      padding: 12,
                      borderRadius: 8,
                      border: "1px solid #CBD5E1",
                      fontSize: 14,
                      outline: "none",
                      marginBottom: 16,
                      fontFamily: "var(--font-body, 'Manrope', sans-serif)",
                    }}
                  />
                  {!q ? (
                    <div style={{ fontSize: 12, color: "var(--text-muted, #4A5568)", padding: "6px 2px" }}>
                      Searching across <strong>{candidatesList.length}</strong> candidates, <strong>{companiesList.length}</strong> companies, and <strong>{academiesList.length}</strong> partner academies...
                    </div>
                  ) : totalMatches === 0 ? (
                    <div style={{ padding: "18px 10px", textAlign: "center", color: "#64748B", fontSize: 13 }}>
                      No matching records found for "{searchQuery}".
                    </div>
                  ) : (
                    <div style={{ maxHeight: 360, overflowY: "auto", display: "flex", flexDirection: "column", gap: 14 }}>
                      {/* Candidates Matches */}
                      {matchedCandidates.length > 0 && (
                        <div>
                          <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", textTransform: "uppercase", marginBottom: 6 }}>
                            <><i className="fa-solid fa-users" style={{ marginRight: 6 }}></i> Candidates ({matchedCandidates.length})</>
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {matchedCandidates.slice(0, 5).map((c) => (
                              <div
                                key={c._id || c.id}
                                onClick={() => {
                                  setSelectedCandidate(c);
                                  setCandidateModalTab("identity");
                                  setActiveModal(null);
                                }}
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  padding: "8px 12px",
                                  background: "#F8FAFC",
                                  borderRadius: 8,
                                  cursor: "pointer",
                                  border: "1px solid #E2E8F0",
                                }}
                              >
                                <div>
                                  <div style={{ fontWeight: 800, fontSize: 13, color: "var(--navy, #0A1F3D)" }}>{c.fullName}</div>
                                  <div style={{ fontSize: 11, color: "#64748B" }}>{c.email} · {c.currentRole || "Medical Coder"}</div>
                                </div>
                                <span
                                  style={{
                                    fontSize: 10,
                                    fontWeight: 800,
                                    padding: "2px 6px",
                                    borderRadius: 4,
                                    background: c.isVerified ? "#DCFCE7" : "#FEF3C7",
                                    color: c.isVerified ? "#15803D" : "#B45309",
                                  }}
                                >
                                  {c.isVerified ? "VERIFIED" : "PENDING"}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Companies Matches */}
                      {matchedCompanies.length > 0 && (
                        <div>
                          <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", textTransform: "uppercase", marginBottom: 6 }}>
                            <><i className="fa-solid fa-building" style={{ marginRight: 6 }}></i> Companies ({matchedCompanies.length})</>
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {matchedCompanies.slice(0, 5).map((comp) => (
                              <div
                                key={comp._id || comp.id}
                                onClick={() => {
                                  openCompanyDetail(comp, "legal");
                                  setActiveModal(null);
                                }}
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  padding: "8px 12px",
                                  background: "#F8FAFC",
                                  borderRadius: 8,
                                  cursor: "pointer",
                                  border: "1px solid #E2E8F0",
                                }}
                              >
                                <div>
                                  <div style={{ fontWeight: 800, fontSize: 13, color: "var(--navy, #0A1F3D)" }}>{comp.companyName}</div>
                                  <div style={{ fontSize: 11, color: "#64748B" }}>{comp.email} · Plan: {comp.plan || "Free"}</div>
                                </div>
                                <span
                                  style={{
                                    fontSize: 10,
                                    fontWeight: 800,
                                    padding: "2px 6px",
                                    borderRadius: 4,
                                    background: comp.kycStatus === "verified" ? "#DCFCE7" : "#FEF3C7",
                                    color: comp.kycStatus === "verified" ? "#15803D" : "#B45309",
                                    textTransform: "uppercase",
                                  }}
                                >
                                  {comp.kycStatus || "PENDING"}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Academies Matches */}
                      {matchedAcademies.length > 0 && (
                        <div>
                          <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", textTransform: "uppercase", marginBottom: 6 }}>
                            <><i className="fa-solid fa-graduation-cap" style={{ marginRight: 6 }}></i> Academies ({matchedAcademies.length})</>
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {matchedAcademies.slice(0, 5).map((ac) => (
                              <div
                                key={ac._id || ac.id}
                                onClick={() => {
                                  setSelectedAcademy(ac);
                                  setAcademyModalTab("profile");
                                  setActiveModal(null);
                                }}
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  padding: "8px 12px",
                                  background: "#F8FAFC",
                                  borderRadius: 8,
                                  cursor: "pointer",
                                  border: "1px solid #E2E8F0",
                                }}
                              >
                                <div>
                                  <div style={{ fontWeight: 800, fontSize: 13, color: "var(--navy, #0A1F3D)" }}>{ac.name}</div>
                                  <div style={{ fontSize: 11, color: "#64748B" }}>HQ: {ac.headquarters || "India"} · {ac.email}</div>
                                </div>
                                <span
                                  style={{
                                    fontSize: 10,
                                    fontWeight: 800,
                                    padding: "2px 6px",
                                    borderRadius: 4,
                                    background: "#EDE9FE",
                                    color: "#6D28D9",
                                  }}
                                >
                                  PARTNER
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* FORM MODAL */}
            {(activeModal === "upload" || activeModal === "lead" || activeModal === "visit" || activeModal === "quick_add") && (
              <form onSubmit={(e) => handleFormSubmit(e, activeModal.toUpperCase())} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", marginBottom: 4, fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)" }}>NAME / TITLE</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ramesh Kumar / Optum HR Visit"
                    value={modalForm.name}
                    onChange={(e) => setModalForm({ ...modalForm, name: e.target.value })}
                    style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, fontFamily: "var(--font-body, 'Manrope', sans-serif)" }}
                  />
                </div>

                {activeModal !== "visit" && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", marginBottom: 4, fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)" }}>EMAIL ADDRESS *</label>
                      <input
                        type="email"
                        required
                        placeholder="name@example.com"
                        value={modalForm.email}
                        onChange={(e) => setModalForm({ ...modalForm, email: e.target.value })}
                        style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, fontFamily: "var(--font-body, 'Manrope', sans-serif)" }}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", marginBottom: 4, fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)" }}>AADHAAR ID *</label>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="XXXX XXXX XXXX"
                        value={modalForm.aadhaar}
                        onChange={(e) => {
                          const d = e.target.value.replace(/\D/g, "").slice(0, 12);
                          setModalForm({ ...modalForm, aadhaar: d.replace(/(\d{4})(?=\d)/g, "$1 ") });
                        }}
                        style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, fontFamily: "var(--font-body, 'Manrope', sans-serif)", letterSpacing: "0.04em" }}
                      />
                    </div>
                  </div>
                )}
                <div style={{ fontSize: 11, color: "#64748B", marginTop: -4 }}>Email, phone and Aadhaar are checked against existing candidates and leads so nobody is entered twice. Aadhaar is stored only as a secure hash.</div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", marginBottom: 4, fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)" }}>MOBILE / PHONE</label>
                    <input
                      type="text"
                      placeholder="+91 98765 43210"
                      value={modalForm.phone}
                      onChange={(e) => setModalForm({ ...modalForm, phone: e.target.value })}
                      style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, fontFamily: "var(--font-body, 'Manrope', sans-serif)" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", marginBottom: 4, fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)" }}>INSTITUTE / COMPANY</label>
                    <input
                      type="text"
                      placeholder="e.g. ThoughtFlows Academy"
                      value={modalForm.company}
                      onChange={(e) => setModalForm({ ...modalForm, company: e.target.value })}
                      style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, fontFamily: "var(--font-body, 'Manrope', sans-serif)" }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", marginBottom: 4, fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)" }}>NOTES / OUTCOME</label>
                  <textarea
                    rows={3}
                    placeholder="Add details, course specialty, or visit outcomes..."
                    value={modalForm.notes}
                    onChange={(e) => setModalForm({ ...modalForm, notes: e.target.value })}
                    style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, fontFamily: "var(--font-body, 'Manrope', sans-serif)" }}
                  />
                </div>

                {modalError && (
                  <div role="alert" style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", padding: "10px 12px", borderRadius: 8, fontSize: 12.5, fontWeight: 600 }}>
                    {modalError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={modalSaving}
                  style={{ background: "var(--navy, #0A1F3D)", color: "var(--gold, #E5A82E)", padding: 12, borderRadius: 8, border: "none", fontWeight: 800, fontSize: 14, cursor: modalSaving ? "wait" : "pointer", opacity: modalSaving ? 0.7 : 1, marginTop: 8, fontFamily: "var(--font-heading, 'Space Grotesk', sans-serif)" }}
                >
                  {modalSaving ? "Checking & saving…" : "Submit & Save Record →"}
                </button>
              </form>
            )}

            {/* VERIFICATION MODAL */}
            {activeModal === "verify" && (
              <div style={{ textAlign: "center", padding: 10 }}>
                <p style={{ fontSize: 13, color: "var(--text-muted, #4A5568)" }}>
                  Select candidates from your bucket to push into the 4-layer verification pipeline (Assessment + Video + Aadhaar + Certification).
                </p>
                <button
                  type="button"
                  onClick={() => { pushToVerification(recentUploadsList.filter((r) => r.kind === "candidate" && !r.pushed && !r.verified).map((r) => r.id)); setActiveModal(null); }}
                  style={{ background: "#9333EA", color: "#FFFFFF", padding: "12px 24px", borderRadius: 8, border: "none", fontWeight: 800, fontSize: 13, cursor: "pointer", marginTop: 14, fontFamily: "var(--font-heading, 'Space Grotesk', sans-serif)" }}
                >
                  <><i className="fa-solid fa-bolt" style={{ marginRight: 6 }}></i> Push All Pending Candidates Now</>
                </button>
              </div>
            )}

            {/* KANBAN MODAL */}
            {activeModal === "kanban" && (
              <div>
                <p style={{ fontSize: 12, color: "var(--text-muted, #4A5568)", marginBottom: 16 }}>
                  Exact number of candidates who have completed each verification stage
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, maxHeight: 300, overflowY: "auto" }}>
                  {(dashData?.pipeline || []).map((kb, i) => (
                    <div key={i} title={kb.hint || kb.stage} style={{ background: "#F8FAFC", padding: 12, borderRadius: 8, border: "1px solid var(--border-light, #E5E7EB)", textAlign: "center" }}>
                      <strong style={{ fontSize: 12, fontFamily: "var(--font-heading, 'Space Grotesk', sans-serif)" }}>{kb.stage}</strong>
                      <div style={{ fontSize: 18, fontWeight: 900, color: "var(--navy, #0A1F3D)", marginTop: 4, fontFamily: "var(--font-display, 'Bricolage Grotesque', sans-serif)" }}>{kb.count}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* CREATE EMPLOYEE MODAL */}
            {activeModal === "create_employee" && (
              <form onSubmit={handleCreateEmployee} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <p style={{ margin: "0 0 6px", fontSize: 13, color: "#64748B", lineHeight: 1.4 }}>
                  Create employee credentials to grant operational access to the Employee Dashboard (<code style={{ fontSize: 11, background: "#F1F5F9", padding: "2px 5px", borderRadius: 4, fontFamily: "var(--font-mono, monospace)" }}>/employee/login</code>).
                </p>

                {createEmployeeError && (
                  <div className="emp-modal-alert">
                    <i className="fa-solid fa-triangle-exclamation" style={{ color: "#F59E0B" }}></i>
                    <span>{createEmployeeError}</span>
                  </div>
                )}

                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", marginBottom: 4, fontFamily: "var(--font-mono, monospace)" }}>
                    FULL NAME *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Vikram Rao"
                    value={createEmployeeForm.name}
                    onChange={(e) => setCreateEmployeeForm({ ...createEmployeeForm, name: e.target.value })}
                    style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", marginBottom: 4, fontFamily: "var(--font-mono, monospace)" }}>
                      USERNAME / EMP ID *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. vikram.rao"
                      value={createEmployeeForm.username}
                      onChange={(e) => setCreateEmployeeForm({ ...createEmployeeForm, username: e.target.value.toLowerCase().trim() })}
                      style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, outline: "none", fontFamily: "var(--font-mono, monospace)", boxSizing: "border-box" }}
                    />
                    <div style={{ fontSize: 10, color: "#94A3B8", marginTop: 3 }}>Lowercase, numbers, dots or underscores</div>
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", marginBottom: 4, fontFamily: "var(--font-mono, monospace)" }}>
                      OFFICIAL EMAIL *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="vikram.rao@talentera.in"
                      value={createEmployeeForm.email}
                      onChange={(e) => setCreateEmployeeForm({ ...createEmployeeForm, email: e.target.value.trim() })}
                      style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                    />
                  </div>
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <label style={{ fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", fontFamily: "var(--font-mono, monospace)" }}>
                      PASSWORD *
                    </label>
                    <button
                      type="button"
                      onClick={generateRandomPassword}
                      style={{
                        background: "#F1F5F9",
                        border: "1px solid #CBD5E1",
                        borderRadius: 6,
                        padding: "2px 8px",
                        fontSize: 10,
                        fontWeight: 800,
                        color: "var(--navy, #0A1F3D)",
                        cursor: "pointer",
                      }}
                    >
                      <><i className="fa-solid fa-shuffle" style={{ marginRight: 5 }}></i> Auto-Generate</>
                    </button>
                  </div>
                  <div className="emp-pw-input-wrapper">
                    <input
                      type={showEmployeePassword ? "text" : "password"}
                      required
                      minLength={6}
                      placeholder="Minimum 6 characters"
                      value={createEmployeeForm.password}
                      onChange={(e) => setCreateEmployeeForm({ ...createEmployeeForm, password: e.target.value })}
                      style={{ width: "100%", padding: "10px 38px 10px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, outline: "none", fontFamily: showEmployeePassword ? "var(--font-mono, monospace)" : "inherit", boxSizing: "border-box" }}
                    />
                    <button
                      type="button"
                      className="emp-pw-toggle-btn"
                      onClick={() => setShowEmployeePassword(!showEmployeePassword)}
                      title={showEmployeePassword ? "Hide password" : "Show password"}
                    >
                      {showEmployeePassword ? <i className="fa-solid fa-eye-slash"></i> : <i className="fa-solid fa-eye"></i>}
                    </button>
                  </div>
                  <div style={{ fontSize: 10, color: "#94A3B8", marginTop: 3 }}>
                    The employee can sign in with this username (or email) and password.
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", marginBottom: 4, fontFamily: "var(--font-mono, monospace)" }}>
                      DESIGNATION / ROLE
                    </label>
                    <select
                      value={createEmployeeForm.role}
                      onChange={(e) => setCreateEmployeeForm({ ...createEmployeeForm, role: e.target.value })}
                      style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, outline: "none", background: "#fff", boxSizing: "border-box" }}
                    >
                      <option value="Senior Operations Auditor">Senior Operations Auditor</option>
                      <option value="Candidate Verification Specialist">Candidate Verification Specialist</option>
                      <option value="Company KYC Auditor">Company KYC Auditor</option>
                      <option value="Assessment & Interview Specialist">Assessment & Interview Specialist</option>
                      <option value="Mapping Engine Specialist">Mapping Engine Specialist</option>
                      <option value="Placement & Success Lead">Placement & Success Lead</option>
                      <option value="Platform Administrator">Platform Administrator</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", marginBottom: 4, fontFamily: "var(--font-mono, monospace)" }}>
                      TRUST BADGE
                    </label>
                    <select
                      value={createEmployeeForm.badge}
                      onChange={(e) => setCreateEmployeeForm({ ...createEmployeeForm, badge: e.target.value })}
                      style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, outline: "none", background: "#fff", boxSizing: "border-box" }}
                    >
                      <option value="Gold Certified Lead">Gold Certified Lead</option>
                      <option value="Silver Verifier">Silver Verifier</option>
                      <option value="Operations Auditor">Operations Auditor</option>
                      <option value="Staff Specialist">Staff Specialist</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 12 }}>
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    style={{
                      padding: "10px 18px",
                      borderRadius: 8,
                      border: "1px solid #CBD5E1",
                      background: "#fff",
                      color: "#64748B",
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={createEmployeeSubmitting}
                    style={{
                      padding: "10px 22px",
                      borderRadius: 8,
                      border: "none",
                      background: "linear-gradient(135deg, var(--navy, #0A1F3D) 0%, #15325B 100%)",
                      color: "var(--gold, #E5A82E)",
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: createEmployeeSubmitting ? "not-allowed" : "pointer",
                      opacity: createEmployeeSubmitting ? 0.7 : 1,
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    {createEmployeeSubmitting ? "Creating Employee..." : "Create Employee Account"}
                  </button>
                </div>
              </form>
            )}

            {/* RESET EMPLOYEE PASSWORD MODAL */}
            {activeModal === "reset_employee_password" && resetPasswordEmployee && (
              <form onSubmit={handleResetEmployeePassword} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <p style={{ margin: "0 0 10px", fontSize: 13, color: "#64748B" }}>
                  Set a new password for <strong>{resetPasswordEmployee.name}</strong> (@{resetPasswordEmployee.username}).
                </p>

                {resetPasswordError && (
                  <div className="emp-modal-alert">
                    <i className="fa-solid fa-triangle-exclamation" style={{ color: "#F59E0B" }}></i>
                    <span>{resetPasswordError}</span>
                  </div>
                )}

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <label style={{ fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", fontFamily: "var(--font-mono, monospace)" }}>
                      NEW PASSWORD *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$";
                        let pass = "";
                        for (let i = 0; i < 10; i++) pass += chars.charAt(Math.floor(Math.random() * chars.length));
                        setNewPasswordForReset(pass);
                        setShowEmployeePassword(true);
                      }}
                      style={{
                        background: "#F1F5F9",
                        border: "1px solid #CBD5E1",
                        borderRadius: 6,
                        padding: "2px 8px",
                        fontSize: 10,
                        fontWeight: 800,
                        color: "var(--navy, #0A1F3D)",
                        cursor: "pointer",
                      }}
                    >
                      <><i className="fa-solid fa-shuffle" style={{ marginRight: 5 }}></i> Auto-Generate</>
                    </button>
                  </div>
                  <div className="emp-pw-input-wrapper">
                    <input
                      type={showEmployeePassword ? "text" : "password"}
                      required
                      minLength={6}
                      placeholder="Minimum 6 characters"
                      value={newPasswordForReset}
                      onChange={(e) => setNewPasswordForReset(e.target.value)}
                      style={{ width: "100%", padding: "10px 38px 10px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, outline: "none", fontFamily: showEmployeePassword ? "var(--font-mono, monospace)" : "inherit", boxSizing: "border-box" }}
                    />
                    <button
                      type="button"
                      className="emp-pw-toggle-btn"
                      onClick={() => setShowEmployeePassword(!showEmployeePassword)}
                      title={showEmployeePassword ? "Hide password" : "Show password"}
                    >
                      {showEmployeePassword ? <i className="fa-solid fa-eye-slash"></i> : <i className="fa-solid fa-eye"></i>}
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 12 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModal(null);
                      setResetPasswordEmployee(null);
                    }}
                    style={{
                      padding: "10px 18px",
                      borderRadius: 8,
                      border: "1px solid #CBD5E1",
                      background: "#fff",
                      color: "#64748B",
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resetPasswordSubmitting}
                    style={{
                      padding: "10px 22px",
                      borderRadius: 8,
                      border: "none",
                      background: "linear-gradient(135deg, var(--navy, #0A1F3D) 0%, #15325B 100%)",
                      color: "var(--gold, #E5A82E)",
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: resetPasswordSubmitting ? "not-allowed" : "pointer",
                    }}
                  >
                    {resetPasswordSubmitting ? "Updating..." : "Update Password"}
                  </button>
                </div>
              </form>
            )}

            {/* RESET COMPANY PASSWORD MODAL */}
            {activeModal === "reset_company_password" && resetPasswordCompany && (
              <form onSubmit={handleResetCompanyPassword} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: "12px 14px" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    Target Company Account
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "var(--navy, #0A1F3D)", marginTop: 2 }}>
                    {resetPasswordCompany.companyName || resetPasswordCompany.legalName || "Employer"}
                  </div>
                  <div style={{ fontSize: 12, color: "#64748B", marginTop: 4, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span><i className="fa-solid fa-envelope" style={{ marginRight: 4 }}></i> {resetPasswordCompany.email}</span>
                    {resetPasswordCompany.mobile && <span><i className="fa-solid fa-phone" style={{ marginRight: 4 }}></i> {resetPasswordCompany.mobile}</span>}
                    {resetPasswordCompany.stage1a?.gstin && (
                      <span style={{ fontFamily: "var(--font-mono, monospace)", fontSize: 11, background: "#EFF6FF", color: "#2563EB", padding: "1px 6px", borderRadius: 4 }}>
                        GSTIN: {resetPasswordCompany.stage1a.gstin}
                      </span>
                    )}
                  </div>
                </div>

                <p style={{ margin: "2px 0 6px", fontSize: 12.5, color: "#64748B", lineHeight: 1.5 }}>
                  Set a new password for this employer account. Once updated, the employer can immediately sign in with this password.
                </p>

                {resetCompanyPasswordError && (
                  <div className="emp-modal-alert">
                    <i className="fa-solid fa-triangle-exclamation" style={{ color: "#F59E0B" }}></i>
                    <span>{resetCompanyPasswordError}</span>
                  </div>
                )}

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <label style={{ fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", fontFamily: "var(--font-mono, monospace)" }}>
                      NEW PASSWORD *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$";
                        let pass = "";
                        for (let i = 0; i < 10; i++) pass += chars.charAt(Math.floor(Math.random() * chars.length));
                        setNewCompanyPasswordForReset(pass);
                        setShowCompanyPassword(true);
                      }}
                      style={{
                        background: "#F1F5F9",
                        border: "1px solid #CBD5E1",
                        borderRadius: 6,
                        padding: "2px 8px",
                        fontSize: 10,
                        fontWeight: 800,
                        color: "var(--navy, #0A1F3D)",
                        cursor: "pointer",
                      }}
                    >
                      <><i className="fa-solid fa-shuffle" style={{ marginRight: 5 }}></i> Auto-Generate</>
                    </button>
                  </div>
                  <div className="emp-pw-input-wrapper">
                    <input
                      type={showCompanyPassword ? "text" : "password"}
                      required
                      minLength={6}
                      placeholder="Minimum 6 characters"
                      value={newCompanyPasswordForReset}
                      onChange={(e) => setNewCompanyPasswordForReset(e.target.value)}
                      style={{ width: "100%", padding: "10px 38px 10px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, outline: "none", fontFamily: showCompanyPassword ? "var(--font-mono, monospace)" : "inherit", boxSizing: "border-box" }}
                    />
                    <button
                      type="button"
                      className="emp-pw-toggle-btn"
                      onClick={() => setShowCompanyPassword(!showCompanyPassword)}
                      title={showCompanyPassword ? "Hide password" : "Show password"}
                    >
                      {showCompanyPassword ? <i className="fa-solid fa-eye-slash"></i> : <i className="fa-solid fa-eye"></i>}
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 12 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModal(null);
                      setResetPasswordCompany(null);
                      setNewCompanyPasswordForReset("");
                      setResetCompanyPasswordError("");
                    }}
                    style={{
                      padding: "10px 18px",
                      borderRadius: 8,
                      border: "1px solid #CBD5E1",
                      background: "#fff",
                      color: "#64748B",
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resetCompanyPasswordSubmitting}
                    style={{
                      padding: "10px 22px",
                      borderRadius: 8,
                      border: "none",
                      background: "linear-gradient(135deg, var(--navy, #0A1F3D) 0%, #15325B 100%)",
                      color: "var(--gold, #E5A82E)",
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: resetCompanyPasswordSubmitting ? "not-allowed" : "pointer",
                      opacity: resetCompanyPasswordSubmitting ? 0.7 : 1,
                    }}
                  >
                    {resetCompanyPasswordSubmitting ? "Resetting Password..." : "Reset Company Password"}
                  </button>
                </div>
              </form>
            )}

            {/* RESET CANDIDATE PASSWORD MODAL */}
            {activeModal === "reset_candidate_password" && resetPasswordCandidate && (
              <form onSubmit={handleResetCandidatePassword} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: "12px 14px" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    Target Candidate Account
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "var(--navy, #0A1F3D)", marginTop: 2 }}>
                    {resetPasswordCandidate.fullName || "Candidate"}
                  </div>
                  <div style={{ fontSize: 12, color: "#64748B", marginTop: 4, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span><i className="fa-solid fa-envelope" style={{ marginRight: 4 }}></i> {resetPasswordCandidate.email}</span>
                    {resetPasswordCandidate.mobile && <span><i className="fa-solid fa-phone" style={{ marginRight: 4 }}></i> {resetPasswordCandidate.mobile}</span>}
                    {(resetPasswordCandidate.city || resetPasswordCandidate.stage1?.city) && (
                      <span><i className="fa-solid fa-location-dot" style={{ marginRight: 4 }}></i> {resetPasswordCandidate.city || resetPasswordCandidate.stage1?.city}</span>
                    )}
                    {(resetPasswordCandidate.currentRole || resetPasswordCandidate.stage1?.currentRole) && (
                      <span style={{ fontSize: 11, background: "#EFF6FF", color: "#2563EB", padding: "1px 6px", borderRadius: 4, fontWeight: 700 }}>
                        {resetPasswordCandidate.currentRole || resetPasswordCandidate.stage1?.currentRole}
                      </span>
                    )}
                  </div>
                </div>

                <p style={{ margin: "2px 0 6px", fontSize: 12.5, color: "#64748B", lineHeight: 1.5 }}>
                  Set a new password for this candidate account. Once updated, the candidate can immediately sign in with this password.
                </p>

                {resetCandidatePasswordError && (
                  <div className="emp-modal-alert">
                    <i className="fa-solid fa-triangle-exclamation" style={{ color: "#F59E0B" }}></i>
                    <span>{resetCandidatePasswordError}</span>
                  </div>
                )}

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <label style={{ fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", fontFamily: "var(--font-mono, monospace)" }}>
                      NEW PASSWORD *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$";
                        let pass = "";
                        for (let i = 0; i < 10; i++) pass += chars.charAt(Math.floor(Math.random() * chars.length));
                        setNewCandidatePasswordForReset(pass);
                        setShowCandidatePassword(true);
                      }}
                      style={{
                        background: "#F1F5F9",
                        border: "1px solid #CBD5E1",
                        borderRadius: 6,
                        padding: "2px 8px",
                        fontSize: 10,
                        fontWeight: 800,
                        color: "var(--navy, #0A1F3D)",
                        cursor: "pointer",
                      }}
                    >
                      <><i className="fa-solid fa-shuffle" style={{ marginRight: 5 }}></i> Auto-Generate</>
                    </button>
                  </div>
                  <div className="emp-pw-input-wrapper">
                    <input
                      type={showCandidatePassword ? "text" : "password"}
                      required
                      minLength={6}
                      placeholder="Minimum 6 characters"
                      value={newCandidatePasswordForReset}
                      onChange={(e) => setNewCandidatePasswordForReset(e.target.value)}
                      style={{ width: "100%", padding: "10px 38px 10px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, outline: "none", fontFamily: showCandidatePassword ? "var(--font-mono, monospace)" : "inherit", boxSizing: "border-box" }}
                    />
                    <button
                      type="button"
                      className="emp-pw-toggle-btn"
                      onClick={() => setShowCandidatePassword(!showCandidatePassword)}
                      title={showCandidatePassword ? "Hide password" : "Show password"}
                    >
                      {showCandidatePassword ? <i className="fa-solid fa-eye-slash"></i> : <i className="fa-solid fa-eye"></i>}
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 12 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModal(null);
                      setResetPasswordCandidate(null);
                      setNewCandidatePasswordForReset("");
                      setResetCandidatePasswordError("");
                    }}
                    style={{
                      padding: "10px 18px",
                      borderRadius: 8,
                      border: "1px solid #CBD5E1",
                      background: "#fff",
                      color: "#64748B",
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resetCandidatePasswordSubmitting}
                    style={{
                      padding: "10px 22px",
                      borderRadius: 8,
                      border: "none",
                      background: "linear-gradient(135deg, var(--navy, #0A1F3D) 0%, #15325B 100%)",
                      color: "var(--gold, #E5A82E)",
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: resetCandidatePasswordSubmitting ? "not-allowed" : "pointer",
                      opacity: resetCandidatePasswordSubmitting ? 0.7 : 1,
                    }}
                  >
                    {resetCandidatePasswordSubmitting ? "Resetting Password..." : "Reset Candidate Password"}
                  </button>
                </div>
              </form>
            )}

            {/* RESET ACADEMY PASSWORD MODAL */}
            {activeModal === "reset_academy_password" && resetPasswordAcademy && (
              <form onSubmit={handleResetAcademyPassword} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: "12px 14px" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    Target Academy Account
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "var(--navy, #0A1F3D)", marginTop: 2 }}>
                    {resetPasswordAcademy.name || "Academy"}
                  </div>
                  <div style={{ fontSize: 12, color: "#64748B", marginTop: 4, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span><i className="fa-solid fa-envelope" style={{ marginRight: 4 }}></i> {resetPasswordAcademy.email}</span>
                    {resetPasswordAcademy.phone && <span><i className="fa-solid fa-phone" style={{ marginRight: 4 }}></i> {resetPasswordAcademy.phone}</span>}
                  </div>
                </div>

                <p style={{ margin: "2px 0 6px", fontSize: 12.5, color: "#64748B", lineHeight: 1.5 }}>
                  Set a new password for this academy account. Once updated, the academy can immediately sign in with this password.
                </p>

                {resetAcademyPasswordError && (
                  <div className="emp-modal-alert">
                    <i className="fa-solid fa-triangle-exclamation" style={{ color: "#F59E0B" }}></i>
                    <span>{resetAcademyPasswordError}</span>
                  </div>
                )}

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <label style={{ fontSize: 11, fontWeight: 800, color: "var(--text-muted, #4A5568)", fontFamily: "var(--font-mono, monospace)" }}>
                      NEW PASSWORD *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$";
                        let pass = "";
                        for (let i = 0; i < 10; i++) pass += chars.charAt(Math.floor(Math.random() * chars.length));
                        setNewAcademyPasswordForReset(pass);
                        setShowAcademyPassword(true);
                      }}
                      style={{
                        background: "#F1F5F9",
                        border: "1px solid #CBD5E1",
                        borderRadius: 6,
                        padding: "2px 8px",
                        fontSize: 10,
                        fontWeight: 800,
                        color: "var(--navy, #0A1F3D)",
                        cursor: "pointer",
                      }}
                    >
                      <><i className="fa-solid fa-shuffle" style={{ marginRight: 5 }}></i> Auto-Generate</>
                    </button>
                  </div>
                  <div className="emp-pw-input-wrapper">
                    <input
                      type={showAcademyPassword ? "text" : "password"}
                      required
                      minLength={6}
                      placeholder="Minimum 6 characters"
                      value={newAcademyPasswordForReset}
                      onChange={(e) => setNewAcademyPasswordForReset(e.target.value)}
                      style={{ width: "100%", padding: "10px 38px 10px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, outline: "none", fontFamily: showAcademyPassword ? "var(--font-mono, monospace)" : "inherit", boxSizing: "border-box" }}
                    />
                    <button
                      type="button"
                      className="emp-pw-toggle-btn"
                      onClick={() => setShowAcademyPassword(!showAcademyPassword)}
                      title={showAcademyPassword ? "Hide password" : "Show password"}
                    >
                      {showAcademyPassword ? <i className="fa-solid fa-eye-slash"></i> : <i className="fa-solid fa-eye"></i>}
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 12 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModal(null);
                      setResetPasswordAcademy(null);
                      setNewAcademyPasswordForReset("");
                      setResetAcademyPasswordError("");
                    }}
                    style={{
                      padding: "10px 18px",
                      borderRadius: 8,
                      border: "1px solid #CBD5E1",
                      background: "#fff",
                      color: "#64748B",
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resetAcademyPasswordSubmitting}
                    style={{
                      padding: "10px 22px",
                      borderRadius: 8,
                      border: "none",
                      background: "linear-gradient(135deg, var(--navy, #0A1F3D) 0%, #15325B 100%)",
                      color: "var(--gold, #E5A82E)",
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: resetAcademyPasswordSubmitting ? "not-allowed" : "pointer",
                      opacity: resetAcademyPasswordSubmitting ? 0.7 : 1,
                    }}
                  >
                    {resetAcademyPasswordSubmitting ? "Resetting Password..." : "Reset Candidate Password"}
                  </button>
                </div>
              </form>
            )}

          </div>
        </div>
      )}

      {/* =========================================================================
          CANDIDATE FULL DETAILS INSPECTION MODAL
         ========================================================================= */}
      {selectedCandidate && (
        <div className="staff-detail-modal-overlay">
          <div className="staff-detail-modal-content">
            {/* MODAL HEADER */}
            <div className="staff-detail-header">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{ width: 48, height: 48, borderRadius: 14, background: "rgba(255,255,255,0.1)", color: "var(--gold, #E5A82E)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: 800 }}>
                    {(selectedCandidate.fullName || "CD").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                  </div>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#fff", fontFamily: "var(--font-heading)" }}>
                        {selectedCandidate.fullName}
                      </h2>
                      <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: selectedCandidate.isVerified ? "#DCFCE7" : "#FEF3C7", color: selectedCandidate.isVerified ? "#15803D" : "#B45309" }}>
                        {selectedCandidate.isVerified ? "VERIFIED (GOLD)" : "PENDING AUDIT"}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "rgba(255,255,255,0.7)", marginTop: 4, display: "flex", gap: 12, flexWrap: "wrap" }}>
                      <span><i className="fa-solid fa-envelope" style={{ marginRight: 4 }}></i> {selectedCandidate.email}</span>
                      {selectedCandidate.mobile && <span><i className="fa-solid fa-phone" style={{ marginRight: 4 }}></i> {selectedCandidate.mobile}</span>}
                      <span><i className="fa-solid fa-location-dot" style={{ marginRight: 4 }}></i> {selectedCandidate.city || "India"}</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCandidate(null)}
                  style={{ background: "rgba(255,255,255,0.1)", border: "none", color: "#fff", width: 32, height: 32, borderRadius: 8, fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
            </div>

            {/* MODAL TABS */}
            <div className="staff-tabs-wrapper">
              <button
                type="button"
                className="staff-tabs-scroll-btn"
                onClick={() => scrollCandidateTabs("left")}
                title="Scroll Tabs Left"
                aria-label="Scroll Tabs Left"
              >
                ‹
              </button>
              <div className="staff-detail-tabs" ref={candidateTabsRef}>
                {[
                  { id: "identity", stage: "Stage 1", label: "Identity & Aadhaar" },
                  { id: "training", stage: "Stage 2", label: "Academy & Training" },
                  { id: "certification", stage: "Stage 3", label: "Certifications" },
                  { id: "assessment", stage: "Stage 4", label: "MCQ Assessment" },
                  { id: "video", stage: "Stage 5", label: "AI Video Interview" },
                  { id: "charts", stage: "Stage 6", label: "Live Charts" },
                  { id: "resume", stage: "Stage 7", label: "Resume Profile" },
                  { id: "placement", stage: "Stage 8", label: "Placement & Track" },
                  {
                    id: "applications",
                    stage: <i className="fa-solid fa-briefcase" />,
                    label: `Job Applications (${selectedCandidate.applicationMetrics?.total ?? (selectedCandidate.applications || []).length})`,
                  },
                  {
                    id: "vault",
                    stage: <i className="fa-solid fa-box-archive" />,
                    label: `Document Vault (${(selectedCandidate.documentVault || selectedCandidate.documents || []).length})`,
                  },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`staff-detail-tab-btn${candidateModalTab === tab.id ? " active" : ""}`}
                    onClick={(e) => {
                      setCandidateModalTab(tab.id);
                      e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
                    }}
                  >
                    <span className="staff-tab-stage-badge">{tab.stage}</span>
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="staff-tabs-scroll-btn"
                onClick={() => scrollCandidateTabs("right")}
                title="Scroll Tabs Right"
                aria-label="Scroll Tabs Right"
              >
                ›
              </button>
            </div>

            {/* MODAL BODY */}
            <div className="staff-detail-body">
              {/* TAB 1: IDENTITY */}
              {candidateModalTab === "identity" && (
                <div>
                  <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Stage 1: Identity & Contact Details</h3>
                  <div className="staff-meta-grid">
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Full Legal Name</div>
                      <div className="staff-meta-value">{selectedCandidate.fullName || selectedCandidate.stage1?.fullName || "N/A"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Email Address</div>
                      <div className="staff-meta-value">{selectedCandidate.email}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Mobile Number</div>
                      <div className="staff-meta-value">{selectedCandidate.mobile || selectedCandidate.stage1?.mobile || "Not specified"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">City / Location</div>
                      <div className="staff-meta-value">{selectedCandidate.stage1?.city || selectedCandidate.city || "Not specified"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Experience Level</div>
                      <div className="staff-meta-value">{selectedCandidate.stage1?.experience || "Fresher"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Current Role / Specialty</div>
                      <div className="staff-meta-value">{selectedCandidate.stage1?.currentRole || selectedCandidate.currentRole || "Medical Coder"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Aadhaar Verification Status</div>
                      <div className="staff-meta-value">
                        {selectedCandidate.aadhaarVerified || selectedCandidate.stage1?.aadhaarVerified ? (
                          <span style={{ color: "#15803D", fontWeight: 800 }}><i className="fa-solid fa-shield-check" style={{ marginRight: 5 }}></i> Aadhaar Verified (Official UIDAI)</span>
                        ) : (
                          <span style={{ color: "#B45309", fontWeight: 700 }}><SvgIcon name="hourglass" gap />Verification Pending</span>
                        )}
                      </div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Account Created</div>
                      <div className="staff-meta-value">{selectedCandidate.createdAt ? new Date(selectedCandidate.createdAt).toLocaleDateString("en-IN") : "N/A"}</div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: TRAINING */}
              {candidateModalTab === "training" && (() => {
                const s2 = selectedCandidate.stage2 || {};
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Stage 2: Partner Academy & Training</h3>
                    <div className="staff-meta-grid">
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Academy Name</div>
                        <div className="staff-meta-value">{s2.academyName || "Independent Trainee"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Batch Code / Title</div>
                        <div className="staff-meta-value">{s2.batch || "Not specified"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Course Title</div>
                        <div className="staff-meta-value">{s2.courseName || s2.domain || "Medical Coding Specialization"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Graduation / Completion</div>
                        <div className="staff-meta-value">{s2.gradYear || s2.completionDate || "Completed"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Academy Verification</div>
                        <div className="staff-meta-value">
                          <span style={{ color: s2.verified ? "#15803D" : "#B45309", fontWeight: 800 }}>
                            {s2.verified ? "Verified Partner Academy Student" : "Pending Academy Confirmation"}
                          </span>
                        </div>
                      </div>
                    </div>
                    {s2.currentCompany && (
                      <div style={{ marginTop: 18 }}>
                        <h4 style={{ fontSize: 13, fontWeight: 800, color: "var(--navy)", margin: "0 0 10px" }}>Work Experience</h4>
                        <div className="staff-meta-grid">
                          <div className="staff-meta-item">
                            <div className="staff-meta-label">Company</div>
                            <div className="staff-meta-value">{s2.currentCompany}</div>
                          </div>
                          <div className="staff-meta-item">
                            <div className="staff-meta-label">Job Title</div>
                            <div className="staff-meta-value">{s2.jobTitle || "Not specified"}</div>
                          </div>
                          <div className="staff-meta-item">
                            <div className="staff-meta-label">Employment Status</div>
                            <div className="staff-meta-value">
                              {s2.employmentStatus === "relieved" ? "Relieved" : s2.employmentStatus === "working" ? "Currently working" : "Not specified"}
                            </div>
                          </div>
                          {s2.employmentStatus === "relieved" && (
                            <>
                              <div className="staff-meta-item">
                                <div className="staff-meta-label">Relieving Letter</div>
                                <div className="staff-meta-value">
                                  {s2.relievingLetterUrl ? (
                                    <a href={s2.relievingLetterUrl} target="_blank" rel="noreferrer" style={{ color: "#2563EB", fontWeight: 800 }}>
                                      <SvgIcon name="paperclip" /> {s2.relievingLetterName || "View document"}
                                    </a>
                                  ) : "Not uploaded"}
                                </div>
                              </div>
                              <div className="staff-meta-item">
                                <div className="staff-meta-label">Pay Slip</div>
                                <div className="staff-meta-value">
                                  {s2.payslipUrl ? (
                                    <a href={s2.payslipUrl} target="_blank" rel="noreferrer" style={{ color: "#2563EB", fontWeight: 800 }}>
                                      <SvgIcon name="paperclip" /> {s2.payslipName || "View document"}
                                    </a>
                                  ) : "Not uploaded"}
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* TAB 3: CERTIFICATION */}
              {candidateModalTab === "certification" && (() => {
                const s3 = selectedCandidate.stage3 || {};
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Stage 3: Professional Certifications & Audit</h3>
                    <div className="staff-meta-grid">
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Issuing Body</div>
                        <div className="staff-meta-value">{s3.issuingBody || s3.body || "AAPC / AHIMA"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Certification Name</div>
                        <div className="staff-meta-value">{s3.certName || s3.name || "CPC Certified"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Member / License ID</div>
                        <div className="staff-meta-value" style={{ fontFamily: "monospace" }}>{s3.memberId || s3.certId || "N/A"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Issue Date</div>
                        <div className="staff-meta-value">{s3.issueDate || "N/A"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Audit Status</div>
                        <div className="staff-meta-value">
                          <span style={{ color: s3.certStatus === "verified" ? "#15803D" : s3.certStatus === "rejected" ? "#B91C1C" : "#B45309", fontWeight: 800 }}>
                            {s3.certStatus ? s3.certStatus.toUpperCase() : "PENDING AUDIT"}
                          </span>
                        </div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Credential Verification Link</div>
                        <div className="staff-meta-value">
                          {s3.certUrl ? (
                            <a
                              href={s3.certUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ color: "#2563EB", fontWeight: 700, textDecoration: "underline", wordBreak: "break-all" }}
                            >
                              Open Credential Link ↗
                            </a>
                          ) : (
                            <span style={{ color: "#94A3B8" }}>None provided</span>
                          )}
                        </div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Automated Authenticity Check</div>
                        <div className="staff-meta-value">
                          {s3.isReal === true || s3.verificationResult?.verdict === "REAL" ? (
                            <span style={{ color: "#15803D", fontWeight: 800 }}>
                              <><i className="fa-solid fa-circle-check" style={{ color: "#10B981", marginRight: 5 }}></i> REAL · VERIFIED ({s3.trustScore || s3.verificationResult?.trustScore || 98}% Trust)</>
                            </span>
                          ) : s3.isReal === false || s3.verificationResult?.verdict === "FAKE" ? (
                            <span style={{ color: "#B91C1C", fontWeight: 800 }}>
                              <><i className="fa-solid fa-triangle-exclamation" style={{ color: "#EF4444", marginRight: 5 }}></i> FAKE / SUSPICIOUS (Flagged)</>
                            </span>
                          ) : (
                            <span style={{ color: "#B45309", fontWeight: 700 }}>
                              <><i className="fa-solid fa-circle-pause" style={{ color: "#F59E0B", marginRight: 5 }}></i> {s3.verificationResult?.badge || "Pending Live Proof"}</>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* ALL ADDED / STACKED CERTIFICATIONS */}
                    {Array.isArray(s3.certifications) && s3.certifications.length > 0 && (
                      <div style={{ marginTop: 18, marginBottom: 18 }}>
                        <div style={{ fontSize: 13, fontWeight: 800, color: "var(--navy)", marginBottom: 10 }}>
                          All Registered Credentials & Certifications ({s3.certifications.length})
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 10 }}>
                          {s3.certifications.map((cert, idx) => (
                            <div
                              key={idx}
                              style={{
                                background: "#FFFFFF",
                                border: "1.5px solid #E2E8F0",
                                borderRadius: 10,
                                padding: "12px 14px",
                                display: "flex",
                                flexDirection: "column",
                                gap: 6,
                              }}
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <span style={{ fontSize: 12, fontWeight: 800, color: "var(--navy)", background: "#EFF6FF", padding: "2px 8px", borderRadius: 6 }}>
                                  {cert.code || "CERT"}
                                </span>
                                <span style={{ fontSize: 10.5, fontWeight: 800, color: cert.status === "Verified" || cert.isReal === true ? "#15803D" : cert.isReal === false ? "#B91C1C" : "#B45309" }}>
                                  {cert.status || (cert.isReal === true ? "Real · Verified" : cert.isReal === false ? "Fake · Invalid" : "API-Verified")}
                                </span>
                              </div>
                              <div style={{ fontSize: 13, fontWeight: 700, color: "#1E293B" }}>
                                {cert.name || cert.certName || "Certification"}
                              </div>
                              <div style={{ fontSize: 11, color: "#64748B" }}>
                                {cert.body || "AAPC"} · Member ID: <strong style={{ fontFamily: "monospace" }}>{cert.memberId || "N/A"}</strong>
                              </div>
                              {cert.certUrl && (
                                <div style={{ fontSize: 11 }}>
                                  <a href={cert.certUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#2563EB", fontWeight: 700 }}>
                                    <><i className="fa-solid fa-arrow-up-right-from-square" style={{ marginRight: 5 }}></i> View Credential Link ↗</>
                                  </a>
                                </div>
                              )}
                              <div style={{ fontSize: 10.5, color: "#94A3B8" }}>
                                Issued: {cert.issueDate || cert.issueYear || "N/A"} {cert.expiryDate ? `· Renews: ${cert.expiryDate}` : ""}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* CERTIFICATE DOCUMENT PREVIEW */}
                    <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 12, padding: 18, marginBottom: 16 }}>
                      <div style={{ fontSize: 13, fontWeight: 800, color: "var(--navy)", marginBottom: 8 }}>Uploaded Certificate Document Proof</div>
                      {s3.docUrl ? (
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                          <span style={{ fontSize: 24, color: "#64748B" }}><i className="fa-solid fa-file-pdf"></i></span>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 700, fontSize: 13 }}>{s3.docName || "Official Certificate Document"}</div>
                            <div style={{ fontSize: 11, color: "#64748B" }}>Official proof uploaded by candidate</div>
                          </div>
                          <a
                            href={s3.docUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="staff-doc-chip"
                            style={{ background: "var(--navy)", color: "#fff", border: "none" }}
                          >
                            View Document Proof ↗
                          </a>
                        </div>
                      ) : (
                        <div style={{ color: "#64748B", fontSize: 12 }}>No certificate document uploaded yet.</div>
                      )}
                    </div>

                    {/* APPROVAL STATUS - who approved/rejected and when */}
                    {s3.certStatus === "verified" && (
                      <div style={{ background: "#ECFDF5", border: "1px solid #A7F3D0", color: "#065F46", borderRadius: 10, padding: "10px 14px", marginBottom: 12, fontSize: 13, fontWeight: 700 }}>
                        <i className="fa-solid fa-circle-check" style={{ marginRight: 6 }}></i>
                        Certificate approved{s3.certVerifiedBy ? ` by ${s3.certVerifiedBy}` : ""}
                        {s3.certVerifiedAt ? ` on ${(() => { const d = new Date(s3.certVerifiedAt); const n = d.getDate(); const sfx = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"; return `${n}${sfx} ${d.toLocaleString("en-IN", { month: "short" })} ${d.getFullYear()}`; })()}` : ""}
                      </div>
                    )}
                    {s3.certStatus === "rejected" && (
                      <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", borderRadius: 10, padding: "10px 14px", marginBottom: 12, fontSize: 13, fontWeight: 700 }}>
                        <i className="fa-solid fa-circle-xmark" style={{ marginRight: 6 }}></i>
                        Certificate rejected{s3.certRejectionReason ? `: ${s3.certRejectionReason}` : ""}
                      </div>
                    )}

                    {/* CERT AUDIT BUTTONS */}
                    <div style={{ display: "flex", gap: 10, borderTop: "1px solid #E2E8F0", paddingTop: 16 }}>
                      <button
                        type="button"
                        onClick={() => handleAuditCertification(selectedCandidate._id, "verify")}
                        style={{ background: "#10B981", color: "#fff", border: "none", padding: "10px 20px", borderRadius: 8, fontWeight: 800, fontSize: 13, cursor: "pointer" }}
                      >
                        <><i className="fa-solid fa-check" style={{ marginRight: 5 }}></i> Approve Certificate</>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const reason = prompt("Enter reason for certificate revision / rejection:");
                          if (reason) handleAuditCertification(selectedCandidate._id, "reject", reason);
                        }}
                        style={{ background: "#EF4444", color: "#fff", border: "none", padding: "10px 20px", borderRadius: 8, fontWeight: 800, fontSize: 13, cursor: "pointer" }}
                      >
                        <><i className="fa-solid fa-xmark" style={{ marginRight: 5 }}></i> Reject Certificate</>
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* TAB 4: MCQ ASSESSMENT */}
              {candidateModalTab === "assessment" && (() => {
                const s4 = selectedCandidate.stage4 || {};
                const answers = Array.isArray(s4.answers) ? s4.answers : [];
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Stage 4: Proctored MCQ Assessment Results</h3>
                    <div className="staff-meta-grid">
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Assessment Topic</div>
                        <div className="staff-meta-value">{s4.topic || "Healthcare RCM & Medical Coding"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Foundation Score</div>
                        <div className="staff-meta-value" style={{ fontSize: 18, color: (s4.score || s4.foundationScore || 0) >= 70 ? "#15803D" : "#B91C1C" }}>
                          {s4.score ?? s4.foundationScore ?? "N/A"}%
                        </div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Questions Attempted</div>
                        <div className="staff-meta-value">{s4.correctCount !== undefined ? `${s4.correctCount} / ${s4.totalQuestions || answers.length}` : `${answers.length} answered`}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Completed Timestamp</div>
                        <div className="staff-meta-value">{s4.completedAt ? new Date(s4.completedAt).toLocaleString("en-IN") : "Recorded"}</div>
                      </div>
                    </div>

                    {answers.length > 0 && (
                      <div style={{ marginTop: 18 }}>
                        <h4 style={{ fontSize: 13, fontWeight: 800, color: "var(--navy)", marginBottom: 10 }}>Question-by-Question Breakdown ({answers.length})</h4>
                        <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 320, overflowY: "auto" }}>
                          {answers.map((ans, idx) => (
                            <div key={idx} style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 12 }}>
                              <div style={{ fontWeight: 700, fontSize: 12.5, color: "var(--navy)", marginBottom: 6 }}>
                                Q{idx + 1}. {ans.question || `Question ${idx + 1}`}
                              </div>
                              <div style={{ fontSize: 11.5, display: "flex", gap: 16, color: "#64748B" }}>
                                <span>Candidate choice: <strong style={{ color: ans.isCorrect ? "#15803D" : "#B91C1C" }}>{ans.selectedAnswer || ans.userAnswer || "N/A"}</strong></span>
                                {ans.correctAnswer && <span>Correct answer: <strong style={{ color: "#15803D" }}>{ans.correctAnswer}</strong></span>}
                                <span>Status: {ans.isCorrect ? "Correct" : "Incorrect"}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* TAB 5: AI VIDEO INTERVIEW */}
              {candidateModalTab === "video" && (() => {
                const s5 = selectedCandidate.stage5 || {};
                const videoUrl = s5.selfIntroVideoUrl || s5.videoUrl || s5.proctoredInterviewVideoUrl || s5.url || s5.fileUrl || s5.videoFileName || selectedCandidate.stage8?.aiInterview?.videoUrl || selectedCandidate.videoUrl;
                const qaPairs = Array.isArray(s5.qaPairs) && s5.qaPairs.length > 0
                  ? s5.qaPairs
                  : (Array.isArray(selectedCandidate.stage8?.aiInterview?.result?.questionBreakdown) ? selectedCandidate.stage8.aiInterview.result.questionBreakdown : []);
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Stage 5: AI Video / Audio Assessment</h3>
                    <div className="staff-meta-grid">
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Interview Mode</div>
                        <div className="staff-meta-value">{s5.interviewMode || "AI Proctored Interview"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Mock Interview Score</div>
                        <div className="staff-meta-value" style={{ fontSize: 18, color: "#6D28D9" }}>{s5.mockScore !== undefined && s5.mockScore !== null ? `${s5.mockScore}%` : (s5.aiScore || s5.score || "88") + "%"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Proctoring Integrity Score</div>
                        <div className="staff-meta-value" style={{
                          fontSize: 18,
                          fontWeight: 800,
                          color: (s5.integrityScore ?? 100) >= 80 ? "#15803D" : (s5.integrityScore ?? 100) >= 50 ? "#B45309" : "#B91C1C",
                          display: "flex",
                          alignItems: "center",
                          gap: 6
                        }}>
                          <Icon name="shield" size={16} />
                          {s5.integrityScore !== undefined && s5.integrityScore !== null ? `${s5.integrityScore}%` : "100% (Clean)"}
                        </div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Anti-Cheat Audit</div>
                        <div className="staff-meta-value">
                          {s5.terminatedDueToTabSwitch ? (
                            <span style={{ color: "#DC2626", fontWeight: 800 }}>
                              <><i className="fa-solid fa-triangle-exclamation" style={{ color: "#EF4444", marginRight: 5 }}></i> Tab Switch Auto-Terminated ({s5.proctorLogs?.tabSwitches || 1})</>
                            </span>
                          ) : s5.mockInterviewCompleted ? (
                            <span style={{ color: "#15803D", fontWeight: 800 }}>
                              <><i className="fa-solid fa-shield-check" style={{ color: "#10B981", marginRight: 5 }}></i> Passed Anti-Cheat Checks</>
                            </span>
                          ) : (
                            <span style={{ color: "#64748B", fontWeight: 600 }}>
                              Standard Monitoring
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {videoUrl ? (
                      <div style={{ background: "#000", borderRadius: 12, overflow: "hidden", marginBottom: 18, maxHeight: 340, display: "flex", flexDirection: "column", alignItems: "center" }}>
                        <video controls playsInline src={getAssetUrl(videoUrl)} style={{ width: "100%", maxHeight: 300, display: "block" }} />
                        <div style={{ padding: "6px 12px", width: "100%", background: "#0F172A", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#94A3B8" }}>
                          <span><i className="fa-solid fa-video" style={{ marginRight: 6, color: "#2563EB" }}></i> AI Mock Interview Proctored Recording</span>
                          <a href={getAssetUrl(videoUrl)} target="_blank" rel="noreferrer" style={{ color: "#F5B41A", textDecoration: "none", fontWeight: 700 }}>
                            Open video in new tab ↗
                          </a>
                        </div>
                      </div>
                    ) : (
                      <div style={{ background: "#F1F5F9", border: "1px dashed #CBD5E1", borderRadius: 12, padding: "20px 16px", textAlign: "center", marginBottom: 18, color: "#64748B" }}>
                        <i className="fa-solid fa-video-slash" style={{ fontSize: 24, marginBottom: 6, display: "block", color: "#94A3B8" }}></i>
                        <span style={{ fontSize: 12.5, fontWeight: 700 }}>No video recording uploaded for this session yet.</span>
                      </div>
                    )}

                    {qaPairs.length > 0 && (
                      <div style={{ marginTop: 14 }}>
                        <h4 style={{ fontSize: 13, fontWeight: 800, color: "var(--navy)", marginBottom: 10 }}>Spoken Interview Transcripts ({qaPairs.length} questions)</h4>
                        <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 260, overflowY: "auto" }}>
                          {qaPairs.map((qa, idx) => (
                            <div key={idx} style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 12 }}>
                              <div style={{ fontWeight: 800, fontSize: 12.5, color: "var(--navy)" }}>Q{idx + 1}: {qa.question}</div>
                              <div style={{ fontSize: 12, color: "#334155", marginTop: 4, fontStyle: "italic" }}>"{qa.transcript || qa.answer || "No transcript available"}"</div>
                              {qa.feedback && <div style={{ fontSize: 11, color: "#6D28D9", marginTop: 4, fontWeight: 600 }}>AI Feedback: {qa.feedback}</div>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 10, marginTop: 16, borderTop: "1px solid #E2E8F0", paddingTop: 16 }}>
                      <button
                        type="button"
                        onClick={() => handleVerifyVideo(selectedCandidate._id, "verify")}
                        style={{ background: "#10B981", color: "#fff", border: "none", padding: "10px 20px", borderRadius: 8, fontWeight: 800, fontSize: 13, cursor: "pointer" }}
                      >
                        <><i className="fa-solid fa-check" style={{ marginRight: 5 }}></i> Verify Video Introduction</>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyVideo(selectedCandidate._id, "reject")}
                        style={{ background: "#F59E0B", color: "#fff", border: "none", padding: "10px 20px", borderRadius: 8, fontWeight: 800, fontSize: 13, cursor: "pointer" }}
                      >
                        ↩ Request Candidate Re-Record
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* TAB 6: LIVE CHARTS - real data only, honest zero/empty states, tier shown as the rating */}
              {candidateModalTab === "charts" && (() => {
                const s6 = selectedCandidate.stage6 || {};
                const totalCharts = s6.liveChartsAudited ?? s6.totalCharts ?? 0;
                const accuracy = s6.accuracyScore ?? s6.accuracy ?? s6.overallAccuracy ?? 0;
                const specialtyNames = Array.isArray(s6.specialtyCharts) && s6.specialtyCharts.length > 0
                  ? s6.specialtyCharts.map((sp) => sp.name).filter(Boolean).join(", ")
                  : "";
                const tier = s6.tier || (totalCharts === 0 ? "None" : null);
                const tierColors = { Platinum: "#7C3AED", Gold: "#B45309", Silver: "#475569", Bronze: "#92400E", None: "#94A3B8" };
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Stage 6: Live Medical Charts Audited</h3>
                    <div className="staff-meta-grid">
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Charts Audited</div>
                        <div className="staff-meta-value">{totalCharts > 0 ? `${totalCharts} Patient Charts` : "No charts reported yet"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Coding Accuracy Score</div>
                        <div className="staff-meta-value" style={{ color: accuracy > 0 ? "#15803D" : "var(--navy)", fontSize: 18 }}>{accuracy > 0 ? `${accuracy}%` : "—"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Chart Specialties</div>
                        <div className="staff-meta-value">{specialtyNames || "Not reported yet"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Rating (Tier)</div>
                        <div className="staff-meta-value" style={{ color: tier ? (tierColors[tier] || "var(--navy)") : "var(--navy)", fontWeight: 800 }}>{tier ? `${tier} Tier` : "Not yet rated"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Verification Status</div>
                        <div className="staff-meta-value" style={{ color: s6.verified ? "#15803D" : "#B45309", fontWeight: 800 }}>{s6.verified ? "Verified" : (s6.verificationMethod || (totalCharts > 0 ? "Self-Reported" : "Not started"))}</div>
                      </div>
                    </div>

                    {s6.evidencePath === "A" && Array.isArray(s6.platformAccounts) && s6.platformAccounts.length > 0 && (
                      <div style={{ marginTop: 18 }}>
                        <h4 style={{ fontSize: 13, fontWeight: 800, color: "var(--navy)", marginBottom: 10 }}>Platform Accounts Reported (Path A — spot-check these)</h4>
                        <div style={{ border: "1px solid #E2E8F0", borderRadius: 10, overflow: "hidden" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse" }}>
                            <thead>
                              <tr style={{ background: "#F1F5F9" }}>
                                <th style={{ textAlign: "left", padding: "8px 12px", fontSize: 11, fontWeight: 700, color: "#475569" }}>Platform</th>
                                <th style={{ textAlign: "left", padding: "8px 12px", fontSize: 11, fontWeight: 700, color: "#475569" }}>Username</th>
                                <th style={{ textAlign: "left", padding: "8px 12px", fontSize: 11, fontWeight: 700, color: "#475569" }}>Profile ID</th>
                                <th style={{ textAlign: "left", padding: "8px 12px", fontSize: 11, fontWeight: 700, color: "#475569" }}>Profile URL</th>
                              </tr>
                            </thead>
                            <tbody>
                              {s6.platformAccounts.map((acc, idx) => (
                                <tr key={idx} style={{ borderTop: "1px solid #E2E8F0" }}>
                                  <td style={{ padding: "8px 12px", fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>{acc.platform}</td>
                                  <td style={{ padding: "8px 12px", fontSize: 12.5, color: "#334155" }}>{acc.username || "—"}</td>
                                  <td style={{ padding: "8px 12px", fontSize: 12.5, color: "#334155" }}>{acc.profileId || "—"}</td>
                                  <td style={{ padding: "8px 12px", fontSize: 12.5 }}>
                                    {acc.url ? (
                                      <a href={acc.url} target="_blank" rel="noopener noreferrer" style={{ color: "#2563EB" }}>Open ↗</a>
                                    ) : "—"}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div style={{
                          marginTop: 12, borderRadius: 8, padding: "8px 12px", fontSize: 12, fontWeight: 700, display: "inline-block",
                          background: s6.employeeVerified ? "#DCFCE7" : s6.employeeVerificationStatus === "rejected" ? "#FEE2E2" : "#FEF9C3",
                          color: s6.employeeVerified ? "#166534" : s6.employeeVerificationStatus === "rejected" ? "#991B1B" : "#854D0E",
                        }}>
                          {s6.employeeVerified
                            ? `Verified${s6.employeeVerifiedBy ? ` by ${s6.employeeVerifiedBy}` : ""} — full credit applied to this candidate's score.`
                            : s6.employeeVerificationStatus === "rejected"
                            ? `Rejected: ${s6.employeeRejectionReason || "no reason recorded"}`
                            : <><SvgIcon name="hourglass" gap />Pending verification — currently scored at partial (60%) credit.</>}
                        </div>

                        <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
                          <button
                            type="button"
                            onClick={() => handleVerifyLiveCharts(selectedCandidate._id, "verify")}
                            disabled={processingId === selectedCandidate._id}
                            style={{ background: "#10B981", color: "#fff", border: "none", padding: "10px 20px", borderRadius: 8, fontWeight: 800, fontSize: 13, cursor: "pointer" }}
                          >
                            <i className="fa-solid fa-check" style={{ marginRight: 5 }}></i> Verify Platform Accounts
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVerifyLiveCharts(selectedCandidate._id, "reject")}
                            disabled={processingId === selectedCandidate._id}
                            style={{ background: "#F59E0B", color: "#fff", border: "none", padding: "10px 20px", borderRadius: 8, fontWeight: 800, fontSize: 13, cursor: "pointer" }}
                          >
                            ↩ Could Not Verify
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* TAB 7: RESUME - the candidate's real resume, rendered read-only from their stage data */}
              {candidateModalTab === "resume" && (() => {
                const s7 = selectedCandidate.stage7 || {};
                const hasResumeData = (selectedCandidate.completedStages || []).includes(1) || !!selectedCandidate.stage1;
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Stage 7: Professional Resume Profile</h3>
                    <div className="staff-meta-grid" style={{ marginBottom: 16 }}>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Resume Template</div>
                        <div className="staff-meta-value" style={{ textTransform: "capitalize" }}>{String(s7.template || selectedCandidate.resumeTemplate || "—").replace(/_/g, " ")}</div>
                      </div>
                      {selectedCandidate.resumeUrl && (
                        <div className="staff-meta-item">
                          <div className="staff-meta-label">Uploaded Resume File</div>
                          <div className="staff-meta-value">
                            <a href={selectedCandidate.resumeUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#2563EB", textDecoration: "underline" }}>
                              {selectedCandidate.resumeFileName || "Open resume"} ↗
                            </a>
                          </div>
                        </div>
                      )}
                    </div>
                    {hasResumeData ? (
                      <div style={{ border: "1px solid #E2E8F0", borderRadius: 12, background: "#F8FAFC", padding: 12, maxHeight: 560, overflowY: "auto" }}>
                        <CandidateResumeSection candidate={selectedCandidate} readOnly />
                      </div>
                    ) : (
                      <div style={{ padding: 24, textAlign: "center", color: "#64748B", background: "#F8FAFC", borderRadius: 12 }}>
                        This candidate has not built a resume yet.
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* TAB 8: PLACEMENT & TRACK */}
              {candidateModalTab === "placement" && (() => {
                const s8 = selectedCandidate.stage8 || {};
                const slot = s8.slotReservation || {};
                const aiInterview = s8.aiInterview || {};
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Stage 8: Placement Readiness & Live Track Slot</h3>
                    <div className="staff-meta-grid">
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Employment Availability</div>
                        <div className="staff-meta-value">{s8.status || "Immediate Joiner"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Expected CTC</div>
                        <div className="staff-meta-value">{s8.expectedCtc || "₹4.5 - ₹6.0 LPA"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Preferred Location</div>
                        <div className="staff-meta-value">{s8.preferredLocation || s8.city || "Hyderabad / Chennai / Bengaluru"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Shift Preference</div>
                        <div className="staff-meta-value">{s8.shift || "US Shift / General"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Live Track Slot Scheduled</div>
                        <div className="staff-meta-value">
                          {s8.scheduledSlot || (slot.preferredDate ? `${slot.preferredDate} (${slot.preferredTimeSlot})` : "Not scheduled yet")}
                        </div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Slot Status</div>
                        <div className="staff-meta-value">
                          <span style={{ color: slot.status === "CONFIRMED" ? "#15803D" : "#B45309", fontWeight: 800 }}>
                            {slot.status || "NO REQUEST"}
                          </span>
                        </div>
                      </div>
                      {aiInterview.status && (
                        <div className="staff-meta-item" style={{ gridColumn: "1 / -1" }}>
                          <div className="staff-meta-label">AI Mock Interview Session</div>
                          <div className="staff-meta-value" style={{ display: "flex", gap: 12, alignItems: "center" }}>
                            <span>Status: <strong>{aiInterview.status}</strong></span>
                            {s8.mockScore && <span>Overall Score: <strong style={{ color: "#7C3AED" }}>{s8.mockScore}%</strong></span>}
                            {aiInterview.endedAt && <span>Completed: {new Date(aiInterview.endedAt).toLocaleDateString("en-IN")}</span>}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* TAB 9: JOB APPLICATIONS & REQUISITIONS PIPELINE */}
              {candidateModalTab === "applications" && (() => {
                const apps = selectedCandidate.applications || [];
                const m = selectedCandidate.applicationMetrics || {
                  total: apps.length,
                  applied: apps.filter((a) => a.status === "applied").length,
                  shortlisted: apps.filter((a) => a.status === "shortlisted").length,
                  interviewing: apps.filter((a) => a.status === "interviewing").length,
                  offered: apps.filter((a) => a.status === "offered" || a.status === "offer_extended").length,
                  hired: apps.filter((a) => a.status === "hired").length,
                  rejected: apps.filter((a) => a.status === "rejected").length,
                };

                const statusStyles = {
                  applied: { bg: "#EFF6FF", color: "#1D4ED8", border: "#BFDBFE", label: "APPLIED" },
                  shortlisted: { bg: "#F5F3FF", color: "#6D28D9", border: "#DDD6FE", label: "SHORTLISTED " },
                  interviewing: { bg: "#F0FDFA", color: "#0F766E", border: "#99F6E4", label: "INTERVIEWING" },
                  offered: { bg: "#FFFBEB", color: "#B45309", border: "#FDE68A", label: "OFFER EXTENDED" },
                  hired: { bg: "#F0FDF4", color: "#15803D", border: "#BBF7D0", label: "HIRED" },
                  rejected: { bg: "#FEF2F2", color: "#B91C1C", border: "#FECACA", label: "REJECTED" },
                };

                return (
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                      <div>
                        <h3 style={{ fontSize: 16, fontWeight: 800, color: "var(--navy)", margin: 0 }}>
                          Candidate Job Applications & Hiring Funnel
                        </h3>
                        <p style={{ fontSize: 12, color: "#64748B", margin: "3px 0 0" }}>
                          Full chronological trail of every employer application, shortlist notification, interview stage, offer, and hiring outcome.
                        </p>
                      </div>
                    </div>

                    {/* METRICS FUNNEL CARDS */}
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10, marginBottom: 20 }}>
                      <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 12, padding: "12px 14px", textAlign: "center" }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.06em" }}>Total Applied</div>
                        <div style={{ fontSize: 24, fontWeight: 800, color: "var(--navy)", marginTop: 4 }}>{m.total}</div>
                      </div>
                      <div style={{ background: "#F5F3FF", border: "1px solid #DDD6FE", borderRadius: 12, padding: "12px 14px", textAlign: "center" }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: "#6D28D9", textTransform: "uppercase", letterSpacing: "0.06em" }}>Shortlisted</div>
                        <div style={{ fontSize: 24, fontWeight: 800, color: "#6D28D9", marginTop: 4 }}>{m.shortlisted}</div>
                      </div>
                      <div style={{ background: "#F0FDFA", border: "1px solid #99F6E4", borderRadius: 12, padding: "12px 14px", textAlign: "center" }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: "#0F766E", textTransform: "uppercase", letterSpacing: "0.06em" }}>Interviewing</div>
                        <div style={{ fontSize: 24, fontWeight: 800, color: "#0F766E", marginTop: 4 }}>{m.interviewing}</div>
                      </div>
                      <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 12, padding: "12px 14px", textAlign: "center" }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: "#B45309", textTransform: "uppercase", letterSpacing: "0.06em" }}>Offered</div>
                        <div style={{ fontSize: 24, fontWeight: 800, color: "#B45309", marginTop: 4 }}>{m.offered}</div>
                      </div>
                      <div style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 12, padding: "12px 14px", textAlign: "center" }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: "#15803D", textTransform: "uppercase", letterSpacing: "0.06em" }}>Hired</div>
                        <div style={{ fontSize: 24, fontWeight: 800, color: "#15803D", marginTop: 4 }}>{m.hired}</div>
                      </div>
                      <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 12, padding: "12px 14px", textAlign: "center" }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: "#B91C1C", textTransform: "uppercase", letterSpacing: "0.06em" }}>Rejected</div>
                        <div style={{ fontSize: 24, fontWeight: 800, color: "#B91C1C", marginTop: 4 }}>{m.rejected}</div>
                      </div>
                    </div>

                    {/* APPLICATIONS LIST */}
                    <div>
                      <h4 style={{ fontSize: 13, fontWeight: 800, color: "var(--navy)", marginBottom: 10 }}>
                        Detailed Job Applications History ({apps.length})
                      </h4>
                      {apps.length > 0 ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                          {apps.map((app, idx) => {
                            const stKey = (app.status || "applied").toLowerCase();
                            const st = statusStyles[stKey] || statusStyles.applied;
                            const compName = app.companyName || app.companyId?.companyName || app.companyId?.stage1a?.legalname || "Employer";
                            const jobTitle = app.jobTitle || `Requisition #${app.jobId}`;

                            return (
                              <div
                                key={idx}
                                style={{
                                  background: "#FFFFFF",
                                  border: "1px solid #E2E8F0",
                                  borderRadius: 12,
                                  padding: "14px 16px",
                                  boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
                                }}
                              >
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                                  <div>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                      <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "var(--navy)" }}>
                                        {jobTitle}
                                      </h4>
                                      <span style={{ fontFamily: "monospace", fontSize: 11, color: "#64748B", background: "#F1F5F9", padding: "1px 6px", borderRadius: 4 }}>
                                        #{app.jobId}
                                      </span>
                                    </div>
                                    <div style={{ fontSize: 12.5, color: "#334155", marginTop: 4, fontWeight: 600 }}>
                                      <><i className="fa-solid fa-building" style={{ marginRight: 4 }}></i> {compName} {app.companyEmail ? `· ${app.companyEmail}` : ""}</>
                                    </div>
                                    <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 4 }}>
                                      <><i className="fa-solid fa-calendar-days" style={{ marginRight: 5 }}></i> Applied on: <strong>{new Date(app.createdAt || Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</strong></>
                                      {app.updatedAt && app.updatedAt !== app.createdAt && (
                                        <span> · Last Status Update: {new Date(app.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                                      )}
                                    </div>
                                    {app.coverNote && (
                                      <div style={{ marginTop: 8, fontSize: 12, color: "#475569", background: "#F8FAFC", borderLeft: "3px solid #CBD5E1", padding: "6px 10px", borderRadius: "0 6px 6px 0" }}>
                                        <strong>Applicant Cover Note:</strong> "{app.coverNote}"
                                      </div>
                                    )}
                                  </div>
                                  <span
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 800,
                                      padding: "4px 10px",
                                      borderRadius: 8,
                                      textTransform: "uppercase",
                                      background: st.bg,
                                      color: st.color,
                                      border: `1px solid ${st.border}`,
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    {st.label}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div style={{ padding: 32, background: "#F8FAFC", borderRadius: 12, color: "#64748B", fontSize: 13, textAlign: "center", border: "1px dashed #CBD5E1" }}>
                          <div style={{ fontSize: 28, marginBottom: 8, color: "#94A3B8" }}><i className="fa-solid fa-inbox"></i></div>
                          <div style={{ fontWeight: 800, color: "var(--navy)", fontSize: 14 }}>No job applications submitted yet</div>
                          <div style={{ fontSize: 12, marginTop: 4 }}>
                            This candidate has not applied to any job postings directly yet. Their profile is indexed and searchable by verified employers in the Talent Search.
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* TAB 10: DOCUMENT VAULT & VERIFIED ATTACHMENTS */}
              {candidateModalTab === "vault" && (() => {
                const vaultDocs = Array.isArray(selectedCandidate.documentVault) && selectedCandidate.documentVault.length > 0
                  ? selectedCandidate.documentVault
                  : Array.isArray(selectedCandidate.documents) && selectedCandidate.documents.length > 0
                  ? selectedCandidate.documents
                  : [];

                const typeLabels = {
                  cert_aapc: "AAPC Certification",
                  cert_ahima: "AHIMA Certification",
                  degree: "Degree Certificate",
                  marksheet: "Marksheet / Transcript",
                  institute_cert: "Institute Certificate",
                  govt_id: "Government ID Proof",
                  experience_letter: "Experience / Relieving Letter",
                  other: "Document Proof",
                };

                return (
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                      <div>
                        <h3 style={{ fontSize: 16, fontWeight: 800, color: "var(--navy)", margin: 0 }}>
                          <><i className="fa-solid fa-box-archive" style={{ marginRight: 6 }}></i> Candidate Document Vault ({vaultDocs.length})</>
                        </h3>
                        <p style={{ fontSize: 12, color: "#64748B", margin: "3px 0 0" }}>
                          All official certificates, degree transcripts, government IDs, and verification proofs uploaded by the candidate.
                        </p>
                      </div>
                    </div>

                    {vaultDocs.length > 0 ? (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 14 }}>
                        {vaultDocs.map((doc, idx) => {
                          const docType = doc.docType || doc.type || "other";
                          const docName = doc.title || doc.docName || doc.name || `Document #${idx + 1}`;
                          const docUrl = doc.docUrl || doc.url || doc.fileUrl;
                          const uploadedDate = doc.uploadedAt ? new Date(doc.uploadedAt).toLocaleDateString("en-IN") : null;
                          const issueDate = doc.issueDate || doc.issueMonth ? `${doc.issueMonth || ""} ${doc.issueYear || ""}`.trim() : null;

                          return (
                            <div
                              key={doc.id || doc._id || idx}
                              style={{
                                background: "#FFFFFF",
                                border: "1.5px solid #E2E8F0",
                                borderRadius: 12,
                                padding: "16px 18px",
                                display: "flex",
                                flexDirection: "column",
                                justifyContent: "space-between",
                                gap: 12,
                                boxShadow: "0 2px 4px rgba(0,0,0,0.02)",
                              }}
                            >
                              <div>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 8 }}>
                                  <span
                                    style={{
                                      fontSize: 10.5,
                                      fontWeight: 800,
                                      textTransform: "uppercase",
                                      padding: "3px 8px",
                                      borderRadius: 6,
                                      background: docType.startsWith("cert") ? "#FEF3C7" : "#EFF6FF",
                                      color: docType.startsWith("cert") ? "#B45309" : "#1D4ED8",
                                      border: docType.startsWith("cert") ? "1px solid #FDE68A" : "1px solid #BFDBFE",
                                    }}
                                  >
                                    {typeLabels[docType] || docType.toUpperCase()}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: 10.5,
                                      fontWeight: 800,
                                      color: doc.verified ? "#15803D" : "#64748B",
                                    }}
                                  >
                                    {doc.verified ? "Verified" : "Attached"}
                                  </span>
                                </div>

                                <div style={{ fontSize: 13.5, fontWeight: 800, color: "var(--navy)", lineHeight: 1.3 }}>
                                  {docName}
                                </div>

                                {doc.docName && doc.docName !== docName && (
                                  <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 3, wordBreak: "break-all" }}>
                                    <><i className="fa-solid fa-paperclip" style={{ marginRight: 5 }}></i> {doc.docName}</>
                                  </div>
                                )}

                                <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 8, display: "flex", gap: 10, flexWrap: "wrap" }}>
                                  {issueDate && <span><i className="fa-solid fa-calendar-days" style={{ marginRight: 4 }}></i> Issue: {issueDate}</span>}
                                  {uploadedDate && <span><i className="fa-solid fa-clock" style={{ marginRight: 4 }}></i> Uploaded: {uploadedDate}</span>}
                                </div>
                              </div>

                              <div style={{ display: "flex", gap: 8, borderTop: "1px solid #F1F5F9", paddingTop: 10 }}>
                                {docUrl ? (
                                  <a
                                    href={docUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{
                                      flex: 1,
                                      background: "var(--navy)",
                                      color: "#FFFFFF",
                                      textAlign: "center",
                                      padding: "8px 12px",
                                      borderRadius: 8,
                                      fontSize: 12,
                                      fontWeight: 800,
                                      textDecoration: "none",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      gap: 6,
                                    }}
                                  >
                                    <i className="fa-solid fa-eye"></i>
                                    <span>View Document Proof ↗</span>
                                  </a>
                                ) : (
                                  <span style={{ fontSize: 12, color: "#94A3B8" }}>No file link available</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div style={{ padding: 40, background: "#F8FAFC", borderRadius: 12, color: "#64748B", fontSize: 13, textAlign: "center", border: "1px dashed #CBD5E1" }}>
                        <div style={{ fontSize: 32, marginBottom: 8, color: "#94A3B8" }}><i className="fa-solid fa-box-archive"></i></div>
                        <div style={{ fontWeight: 800, color: "var(--navy)", fontSize: 14 }}>No documents in vault</div>
                        <div style={{ fontSize: 12, marginTop: 4 }}>
                          The candidate has not uploaded extra certificates or degree proofs to their Document Vault yet.
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* MODAL FOOTER */}
            <div style={{ padding: "16px 28px", background: "#F8FAFC", borderTop: "1px solid #E2E8F0", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                {!selectedCandidate.isVerified && (
                  <button
                    type="button"
                    disabled={processingId === selectedCandidate._id}
                    onClick={() => handleVerifyCandidate(selectedCandidate._id, "verify")}
                    style={{ background: "#10B981", color: "#fff", border: "none", padding: "10px 22px", borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: "pointer" }}
                  >
                    <><i className="fa-solid fa-certificate" style={{ marginRight: 6 }}></i> Verify & Gold-Badge Entire Profile</>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setResetPasswordCandidate(selectedCandidate);
                    setNewCandidatePasswordForReset("");
                    setResetCandidatePasswordError("");
                    setShowCandidatePassword(false);
                    setActiveModal("reset_candidate_password");
                  }}
                  style={{
                    background: "#EDE9FE",
                    color: "#6D28D9",
                    border: "1px solid #DDD6FE",
                    padding: "10px 18px",
                    borderRadius: 10,
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                  title={`Reset login password for ${selectedCandidate.fullName || selectedCandidate.email}`}
                >
                  <><i className="fa-solid fa-key" style={{ marginRight: 5 }}></i> Reset Password</>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCandidate(null)}
                style={{ background: "var(--navy, #0A1F3D)", color: "#fff", border: "none", padding: "10px 20px", borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: "pointer" }}
              >
                Close Drawer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          COMPANY FULL DETAILS INSPECTION MODAL
         ========================================================================= */}
      {selectedCompany && (
        <div className="staff-detail-modal-overlay">
          <div className="staff-detail-modal-content">
            <div className="staff-detail-header">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{ width: 48, height: 48, borderRadius: 14, background: "rgba(255,255,255,0.1)", color: "var(--gold, #E5A82E)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: 800 }}>
                    <i className="fa-solid fa-building"></i>
                  </div>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#fff", fontFamily: "var(--font-heading)" }}>
                        {selectedCompany.companyName}
                      </h2>
                      <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, textTransform: "uppercase", background: selectedCompany.kycStatus === "verified" ? "#DCFCE7" : "#FEF3C7", color: selectedCompany.kycStatus === "verified" ? "#15803D" : "#B45309" }}>
                        KYC: {selectedCompany.kycStatus === "verified" ? "VERIFIED" : (selectedCompany.kycStatus || "PENDING")}
                      </span>
                      {selectedCompany.kycStatus === "verified" && (
                        <span style={{ fontSize: 11, fontWeight: 700, color: "#86EFAC", background: "rgba(16,185,129,0.2)", padding: "2px 8px", borderRadius: 6, border: "1px solid rgba(134,239,172,0.4)" }}>
                          ✓ Approved by {selectedCompany.kycApprovedBy || "Anita Reddy"} on {formatOrdinalDate(selectedCompany.kycVerifiedAt || new Date())}
                        </span>
                      )}
                      <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, textTransform: "uppercase", background: "rgba(229,168,46,0.2)", color: "var(--gold)", border: "1px solid rgba(229,168,46,0.4)" }}>
                        Plan: {selectedCompany.plan || "Free"}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "rgba(255,255,255,0.7)", marginTop: 4, display: "flex", gap: 12, flexWrap: "wrap" }}>
                      <span>Legal: {selectedCompany.legalName || selectedCompany.stage1a?.legalname || selectedCompany.companyName}</span>
                      <span><i className="fa-solid fa-envelope" style={{ marginRight: 4 }}></i> {selectedCompany.email}</span>
                      {selectedCompany.mobile && <span><i className="fa-solid fa-phone" style={{ marginRight: 4 }}></i> {selectedCompany.mobile}</span>}
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <button
                    type="button"
                    style={{
                      background: "rgba(255,255,255,0.15)",
                      border: "1px solid rgba(255,255,255,0.25)",
                      color: "#fff",
                      padding: "6px 14px",
                      borderRadius: 8,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                    onClick={() => {
                      setResetPasswordCompany(selectedCompany);
                      setNewCompanyPasswordForReset("");
                      setResetCompanyPasswordError("");
                      setShowCompanyPassword(false);
                      setActiveModal("reset_company_password");
                    }}
                    title={`Reset login password for ${selectedCompany.companyName || selectedCompany.email}`}
                  >
                    <><i className="fa-solid fa-key" style={{ marginRight: 5 }}></i> Reset Password</>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCompany(null)}
                    style={{ background: "rgba(255,255,255,0.1)", border: "none", color: "#fff", width: 32, height: 32, borderRadius: 8, fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>
              </div>
            </div>

            {/* MODAL TABS */}
            <div className="staff-tabs-wrapper">
              <div className="staff-detail-tabs">
                {[
                  { id: "legal", label: "Stage 1A: Legal & KYC" },
                  { id: "poc", label: "Stage 1B: Point of Contact" },
                  { id: "profile", label: "Stage 2: Profile & Details" },
                  { id: "candprofile", label: "Candidate-facing Profile" },
                  { id: "plan", label: "Plan & Billing" },
                  { id: "jobs", label: `Posted Jobs (${(selectedCompany.jobs || []).length + (selectedCompany.jdPublished ? 1 : 0)})` },
                  { id: "applicants", label: `Applicants (${selectedCompany.applicationsCount || 0})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`staff-detail-tab-btn${companyModalTab === tab.id ? " active" : ""}`}
                    onClick={(e) => {
                      setCompanyModalTab(tab.id);
                      e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* MODAL BODY */}
            <div className="staff-detail-body">
              {/* TAB: LEGAL & KYC */}
              {companyModalTab === "legal" && (() => {
                const s1a = selectedCompany.stage1a || {};
                const dVer = selectedCompany.docVerifications || {};
                const docs = [
                  { id: "kycgst", label: "GST Certificate", val: s1a.kycgst },
                  { id: "kycpan", label: "PAN Card", val: s1a.kycpan },
                  { id: "kycincorp", label: "Certificate of Incorporation (Optional)", val: s1a.kycincorp },
                  ...(s1a.kyccheque ? [{ id: "kyccheque", label: "Cancelled Cheque", val: s1a.kyccheque }] : []),
                  ...(s1a.msme ? [{ id: "msme", label: "MSME Certificate", val: s1a.msme }] : []),
                ];

                return (
                  <div>
                    {selectedCompany.kycStatus === "verified" && (
                      <div style={{ marginBottom: 16, background: "#ECFDF5", border: "1.5px solid #10B981", borderRadius: 10, padding: "14px 18px", fontSize: 14, fontWeight: 800, color: "#065F46", display: "flex", alignItems: "center", gap: 12 }}>
                        <i className="fa-solid fa-circle-check" style={{ fontSize: 20, color: "#10B981" }}></i>
                        <div>
                          <div style={{ fontSize: 14.5 }}>Company Approved by {selectedCompany.kycApprovedBy || "Anita Reddy"} on {formatOrdinalDate(selectedCompany.kycVerifiedAt || new Date())}</div>
                          <div style={{ fontSize: 11.5, fontWeight: 500, color: "#047857", marginTop: 2 }}>Account &amp; KYC documents audited and verified by Staff Auditor. Gold Trust Badge is active.</div>
                        </div>
                      </div>
                    )}
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Stage 1A: Company Legal Registration & KYC</h3>
                    <div className="staff-meta-grid">
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Legal Name of Business</div>
                        <div className="staff-meta-value">{s1a.legalname || selectedCompany.legalName || "Not provided"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">GSTIN</div>
                        <div className="staff-meta-value" style={{ fontFamily: "monospace" }}>{s1a.gstin || "Not provided"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Permanent Account Number (PAN)</div>
                        <div className="staff-meta-value" style={{ fontFamily: "monospace" }}>{s1a.pan || "Not provided"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Entity Constitution</div>
                        <div className="staff-meta-value">{s1a.entity || "Private Limited"}</div>
                      </div>
                      {s1a.doi && (
                        <div className="staff-meta-item">
                          <div className="staff-meta-label">Date of Incorporation</div>
                          <div className="staff-meta-value">{s1a.doi}</div>
                        </div>
                      )}
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Company Size</div>
                        <div className="staff-meta-value">{s1a.cosize || "100–500"}</div>
                      </div>
                      <div className="staff-meta-item" style={{ gridColumn: "1 / -1" }}>
                        <div className="staff-meta-label">Registered Office Address</div>
                        <div className="staff-meta-value">{s1a.regaddress || "Not provided"}</div>
                      </div>
                      <div className="staff-meta-item" style={{ gridColumn: "1 / -1" }}>
                        <div className="staff-meta-label">Operating Addresses (by branch)</div>
                        <div className="staff-meta-value">
                          {normalizeAddresses(s1a.opaddress).length === 0 ? "Not provided" : normalizeAddresses(s1a.opaddress).map((a, i) => (
                            <div key={i} style={{ marginBottom: 4 }}><strong>{a.branch || `Address ${i + 1}`}:</strong> {a.address}</div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <h4 style={{ fontSize: 13, fontWeight: 800, color: "var(--navy)", margin: "18px 0 10px" }}>KYC Document Certificates</h4>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
                      {docs.map((doc) => {
                        let docUrl = null;
                        let docName = doc.label;
                        if (doc.val) {
                          if (typeof doc.val === "string") docUrl = doc.val;
                          else if (typeof doc.val === "object") {
                            docUrl = doc.val.docUrl || doc.val.url || null;
                            docName = doc.val.docName || doc.val.name || doc.label;
                          }
                        }
                        const vState = dVer[doc.id];
                        const isDocVerified = vState?.isValid === true || (selectedCompany.kycStatus === "verified" && vState?.isValid !== false);
                        return (
                          <div key={doc.id} style={{ background: isDocVerified ? "#F0FDF4" : "#F8FAFC", border: `1.5px solid ${isDocVerified ? "#86EFAC" : "#E2E8F0"}`, borderRadius: 10, padding: 14 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 }}>
                              <div style={{ fontWeight: 800, fontSize: 12.5, color: "var(--navy)" }}>{doc.label}</div>
                              <span style={{ fontSize: 10.5, fontWeight: 800, padding: "2px 8px", borderRadius: 6, background: isDocVerified ? "#DCFCE7" : vState?.isValid === false ? "#FEE2E2" : "#FEF3C7", color: isDocVerified ? "#15803D" : vState?.isValid === false ? "#B91C1C" : "#B45309" }}>
                                {isDocVerified ? "✓ Verified" : vState?.isValid === false ? "Invalid" : "Pending Audit"}
                              </span>
                            </div>
                            <div style={{ fontSize: 11, color: "#64748B", marginBottom: 10 }}>{docName}</div>
                            {docUrl ? (
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, gap: 8 }}>
                                <a href={docUrl} target="_blank" rel="noopener noreferrer" className="staff-doc-chip" style={{ fontSize: 11 }}>
                                  View File ↗
                                </a>
                                <div style={{ display: "flex", gap: 6 }}>
                                  <button
                                    type="button"
                                    onClick={() => handleVerifyDoc(selectedCompany._id || selectedCompany.id, doc.id, true)}
                                    style={{
                                      background: isDocVerified ? "#15803D" : "#FFFFFF",
                                      color: isDocVerified ? "#FFFFFF" : "#15803D",
                                      border: "1.5px solid #15803D",
                                      padding: "5px 12px",
                                      borderRadius: 6,
                                      fontSize: 11,
                                      fontWeight: 800,
                                      cursor: "pointer",
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 4,
                                    }}
                                  >
                                    <i className="fa-solid fa-check" /> {isDocVerified ? "Verified" : "Verify"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleVerifyDoc(selectedCompany._id || selectedCompany.id, doc.id, false)}
                                    style={{
                                      background: vState?.isValid === false ? "#B91C1C" : "#FFFFFF",
                                      color: vState?.isValid === false ? "#FFFFFF" : "#B91C1C",
                                      border: "1px solid #FCA5A5",
                                      padding: "5px 10px",
                                      borderRadius: 6,
                                      fontSize: 11,
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                  >
                                    Invalid
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div style={{ fontSize: 11, color: "#94A3B8" }}>Document not uploaded</div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* KYC DECISION ACTIONS */}
                    {selectedCompany.kycStatus === "verified" ? (
                      <div style={{ marginTop: 20, background: "#ECFDF5", border: "1.5px solid #10B981", borderRadius: 10, padding: "14px 18px", fontSize: 13.5, fontWeight: 800, color: "#065F46", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <i className="fa-solid fa-circle-check" style={{ color: "#10B981", fontSize: 18 }}></i>
                          <span>Company Approved by {selectedCompany.kycApprovedBy || "Anita Reddy"} on {formatOrdinalDate(selectedCompany.kycVerifiedAt || new Date())}</span>
                        </div>
                        <button
                          type="button"
                          disabled={processingId === (selectedCompany._id || selectedCompany.id)}
                          onClick={() => {
                            const reason = prompt("Enter revision / rejection reason to revoke verification:");
                            if (reason) handleAuditKyc(selectedCompany._id || selectedCompany.id, "reject", reason);
                          }}
                          style={{ background: "#fff", color: "#EF4444", border: "1px solid #FCA5A5", padding: "6px 14px", borderRadius: 6, fontWeight: 700, fontSize: 11.5, cursor: "pointer" }}
                        >
                          Revoke / Request Revision
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: "flex", gap: 10, marginTop: 20, borderTop: "1px solid #E2E8F0", paddingTop: 16 }}>
                        <button
                          type="button"
                          disabled={processingId === (selectedCompany._id || selectedCompany.id)}
                          onClick={() => handleAuditKyc(selectedCompany._id || selectedCompany.id, "verify")}
                          style={{ background: "#10B981", color: "#fff", border: "none", padding: "10px 20px", borderRadius: 8, fontWeight: 800, fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}
                        >
                          <i className="fa-solid fa-certificate" /> Approve KYC &amp; Activate Gold Trust Badge
                        </button>
                        <button
                          type="button"
                          disabled={processingId === (selectedCompany._id || selectedCompany.id)}
                          onClick={() => {
                            const reason = prompt("Enter revision / rejection reason:");
                            if (reason) handleAuditKyc(selectedCompany._id || selectedCompany.id, "reject", reason);
                          }}
                          style={{ background: "#EF4444", color: "#fff", border: "none", padding: "10px 20px", borderRadius: 8, fontWeight: 800, fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}
                        >
                          <i className="fa-solid fa-xmark" /> Request Revision / Reject
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* TAB: POC */}
              {companyModalTab === "poc" && (() => {
                const s1b = selectedCompany.stage1b || {};
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Stage 1B: Primary Point of Contact</h3>
                    <div className="staff-meta-grid">
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">POC Full Name</div>
                        <div className="staff-meta-value">{selectedCompany.contactName || s1b.pocname || "N/A"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">POC Official Email</div>
                        <div className="staff-meta-value">{s1b.pocemail || selectedCompany.email}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">POC Direct Mobile</div>
                        <div className="staff-meta-value">{selectedCompany.mobile || s1b.pocmobile || "N/A"}</div>
                      </div>
                      {(s1b.poc2name || s1b.poc2email || s1b.poc2mobile) && (
                        <div className="staff-meta-item">
                          <div className="staff-meta-label">Second POC (alternate)</div>
                          <div className="staff-meta-value">
                            {[s1b.poc2name, s1b.poc2desig].filter(Boolean).join(", ") || "N/A"}
                            {(s1b.poc2email || s1b.poc2mobile) ? ` · ${[s1b.poc2email, s1b.poc2mobile].filter(Boolean).join(" · ")}` : ""}
                          </div>
                        </div>
                      )}
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Corporate Designation</div>
                        <div className="staff-meta-value">{s1b.pocdesig || "Talent Acquisition Lead"}</div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* TAB: PROFILE */}
              {companyModalTab === "profile" && (() => {
                const s2 = selectedCompany.stage2 || {};
                const branchVal = Array.isArray(s2.branches)
                  ? s2.branches.join(", ")
                  : s2.branches || (Array.isArray(s2.otherlocations) ? s2.otherlocations.join(", ") : s2.otherlocations) || "None";
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Stage 2: Company Profile</h3>
                    <div className="staff-meta-grid">
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Company Headquarters</div>
                        <div className="staff-meta-value">{s2.hq || s2.headoffice || (Array.isArray(s2.branchlocs) && s2.branchlocs[0]?.branch) || "Not provided"}</div>
                      </div>
                      <div className="staff-meta-item">
                        <div className="staff-meta-label">Branches</div>
                        <div className="staff-meta-value">{branchVal}</div>
                      </div>
                      <div className="staff-meta-item" style={{ gridColumn: "1 / -1" }}>
                        <div className="staff-meta-label">Company Description</div>
                        <div className="staff-meta-value" style={{ fontSize: 13, lineHeight: 1.5 }}>
                          {s2.about || "Not provided"}
                        </div>
                      </div>
                      <div className="staff-meta-item" style={{ gridColumn: "1 / -1" }}>
                        <div className="staff-meta-label">Projects</div>
                        <div className="staff-meta-value" style={{ fontSize: 13, lineHeight: 1.5 }}>
                          {s2.projects || "Not provided"}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* TAB: CANDIDATE-FACING PROFILE (what candidates see in Company Full Details) */}
              {companyModalTab === "candprofile" && (
                <CandidateProfileEditor
                  company={selectedCompany}
                  getAuthHeader={getAuthHeader}
                  showToast={showToast}
                  onSaved={(cp) => setSelectedCompany((prev) => ({ ...prev, candidateProfile: cp }))}
                />
              )}

              {/* TAB: PLAN & BILLING */}
              {companyModalTab === "plan" && (
                <div>
                  <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Subscription Plan & Access Tier</h3>
                  <div className="staff-meta-grid">
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Active Subscription Plan</div>
                      <div className="staff-meta-value" style={{ textTransform: "uppercase", color: "var(--navy)" }}>{selectedCompany.plan || "Free"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Plan Assigned At</div>
                      <div className="staff-meta-value">{selectedCompany.planAssignedAt ? new Date(selectedCompany.planAssignedAt).toLocaleDateString("en-IN") : "Default"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Assigned By Staff</div>
                      <div className="staff-meta-value">{selectedCompany.planAssignedBy || "System Default"}</div>
                    </div>
                  </div>

                  <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 12, padding: 18, marginTop: 14 }}>
                    <div style={{ fontSize: 13, fontWeight: 800, color: "var(--navy)", marginBottom: 8 }}>Change Company Subscription Plan</div>
                    <div style={{ fontSize: 12, color: "#64748B", marginBottom: 12 }}>
                      As an admin, you can assign any plan tier to this employer account.
                    </div>
                    <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                      <select
                        className="staff-filter-select"
                        value={assigningPlan || selectedCompany.plan || "free"}
                        onChange={(e) => setAssigningPlan(e.target.value)}
                        style={{ background: "#fff", minWidth: 180 }}
                      >
                        <option value="free">Free Tier (Standard)</option>
                        <option value="growth">Growth Plan (High Volume)</option>
                        <option value="enterprise">Enterprise Plan (Unlimited)</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleAssignPlan(selectedCompany._id || selectedCompany.id, assigningPlan || selectedCompany.plan || "free")}
                        style={{ background: "var(--navy)", color: "var(--gold)", border: "none", padding: "10px 18px", borderRadius: 8, fontWeight: 800, fontSize: 13, cursor: "pointer" }}
                      >
                        Update Plan
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: JOBS */}
              {companyModalTab === "jobs" && (() => {
                const compJobs = selectedCompany.jobs || [];
                const s9 = selectedCompany.stage9 || {};
                const hasFirstJd = selectedCompany.jdPublished && selectedCompany.jobId;

                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Posted Job Requisitions</h3>
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      {hasFirstJd && (
                        <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 12, padding: 16 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                            <div>
                              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 6px", borderRadius: 4, background: "#EDE9FE", color: "#6D28D9" }}>ONBOARDING JD</span>
                                <span style={{ fontFamily: "monospace", fontSize: 11, color: "#64748B" }}>#{selectedCompany.jobId}</span>
                              </div>
                              <h4 style={{ margin: "6px 0 2px", fontSize: 15, fontWeight: 800, color: "var(--navy)" }}>{s9.roletitle || "Specialist Coder"}</h4>
                              <div style={{ fontSize: 12, color: "#64748B" }}>
                                <><i className="fa-solid fa-location-dot" style={{ marginRight: 4 }}></i> {s9.location || "India"} · {s9.workmode || "Onsite"} · Openings: {s9.openings || 5} · Comp: ₹{s9.compmin || 4}–{s9.compmax || 6} LPA</>
                              </div>
                            </div>
                            <span style={{ fontSize: 11, fontWeight: 800, padding: "3px 9px", borderRadius: 6, textTransform: "uppercase", background: selectedCompany.jdApprovalStatus === "approved" ? "#DCFCE7" : "#FEF3C7", color: selectedCompany.jdApprovalStatus === "approved" ? "#15803D" : "#B45309" }}>
                              {selectedCompany.jdApprovalStatus || "PENDING"}
                            </span>
                          </div>
                        </div>
                      )}

                      {compJobs.map((job, idx) => {
                        const f = job.fields || {};
                        return (
                          <div key={idx} style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 12, padding: 16 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                              <div>
                                <span style={{ fontFamily: "monospace", fontSize: 11, color: "#64748B" }}>#{job.jobId}</span>
                                <h4 style={{ margin: "4px 0 2px", fontSize: 15, fontWeight: 800, color: "var(--navy)" }}>{f.roletitle || "Role"}</h4>
                                <div style={{ fontSize: 12, color: "#64748B" }}>
                                  <><i className="fa-solid fa-location-dot" style={{ marginRight: 4 }}></i> {f.location || "India"} · {f.workmode || "Onsite"} · Openings: {f.openings || 1}</>
                                </div>
                              </div>
                              <span style={{ fontSize: 11, fontWeight: 800, padding: "3px 9px", borderRadius: 6, textTransform: "uppercase", background: job.approvalStatus === "approved" ? "#DCFCE7" : "#FEF3C7", color: job.approvalStatus === "approved" ? "#15803D" : "#B45309" }}>
                                {job.approvalStatus || "PENDING"}
                              </span>
                            </div>
                          </div>
                        );
                      })}

                      {!hasFirstJd && compJobs.length === 0 && (
                        <div style={{ padding: 24, textAlign: "center", color: "#64748B", fontSize: 13, background: "#F8FAFC", borderRadius: 12 }}>
                          No jobs posted by this company yet.
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* TAB: APPLICANTS */}
              {companyModalTab === "applicants" && (() => {
                const rawApps = selectedCompany.applications || [];
                const totalApps = rawApps.length;
                const appliedCount = rawApps.filter((a) => a.status === "applied").length;
                const shortlistedCount = rawApps.filter((a) => a.status === "shortlisted").length;
                const interviewingCount = rawApps.filter((a) => a.status === "interviewing").length;
                const hiredCount = rawApps.filter((a) => a.status === "hired").length;
                const rejectedCount = rawApps.filter((a) => a.status === "rejected").length;

                const filteredApps = rawApps.filter((app) => {
                  const cand = app.candidate || {};
                  const q = (applicantSearch || "").toLowerCase().trim();
                  const matchesSearch =
                    !q ||
                    (cand.fullName || "").toLowerCase().includes(q) ||
                    (cand.email || "").toLowerCase().includes(q) ||
                    (cand.mobile || "").toLowerCase().includes(q) ||
                    (app.jobTitle || "").toLowerCase().includes(q) ||
                    (app.jobId || "").toLowerCase().includes(q) ||
                    (app.coverNote || "").toLowerCase().includes(q);

                  const matchesStatus = applicantStatusFilter === "all" || app.status === applicantStatusFilter;
                  const matchesJob = applicantJobFilter === "all" || app.jobId === applicantJobFilter;

                  return matchesSearch && matchesStatus && matchesJob;
                });

                const jobOptions = Array.from(new Set(rawApps.map((a) => JSON.stringify({ id: a.jobId, title: a.jobTitle })))).map((s) => JSON.parse(s));

                return (
                  <div>
                    {/* TOP STATS & SUMMARY */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
                      <div>
                        <h3 style={{ fontSize: 16, fontWeight: 800, color: "var(--navy)", margin: 0 }}>
                          Received Candidate Applications ({totalApps})
                        </h3>
                        <div style={{ fontSize: 12, color: "#64748B", marginTop: 3 }}>
                          Review all candidates who applied to {selectedCompany.companyName || "this company"}'s requisitions.
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11, fontWeight: 800, padding: "4px 10px", borderRadius: 999, background: "#F1F5F9", color: "#334155" }}>
                          Total: {totalApps}
                        </span>
                        <span style={{ fontSize: 11, fontWeight: 800, padding: "4px 10px", borderRadius: 999, background: "#EDE9FE", color: "#6D28D9" }}>
                          Shortlisted: {shortlistedCount}
                        </span>
                        <span style={{ fontSize: 11, fontWeight: 800, padding: "4px 10px", borderRadius: 999, background: "#E0F2FE", color: "#0369A1" }}>
                          Interviewing: {interviewingCount}
                        </span>
                        <span style={{ fontSize: 11, fontWeight: 800, padding: "4px 10px", borderRadius: 999, background: "#DCFCE7", color: "#15803D" }}>
                          Hired: {hiredCount}
                        </span>
                        <span style={{ fontSize: 11, fontWeight: 800, padding: "4px 10px", borderRadius: 999, background: "#FEF3C7", color: "#B45309" }}>
                          Applied: {appliedCount}
                        </span>
                        {rejectedCount > 0 && (
                          <span style={{ fontSize: 11, fontWeight: 800, padding: "4px 10px", borderRadius: 999, background: "#FEE2E2", color: "#B91C1C" }}>
                            Rejected: {rejectedCount}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* SEARCH & FILTERS */}
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16, background: "#F8FAFC", padding: 12, borderRadius: 10, border: "1px solid #E2E8F0" }}>
                      <input
                        type="text"
                        placeholder="Search applicant name, email, phone, role..."
                        value={applicantSearch}
                        onChange={(e) => setApplicantSearch(e.target.value)}
                        style={{
                          flex: 1,
                          minWidth: 200,
                          height: 36,
                          padding: "0 12px",
                          borderRadius: 8,
                          border: "1px solid #CBD5E1",
                          fontSize: 12.5,
                          background: "#fff",
                        }}
                      />
                      <select
                        value={applicantStatusFilter}
                        onChange={(e) => setApplicantStatusFilter(e.target.value)}
                        style={{
                          height: 36,
                          padding: "0 10px",
                          borderRadius: 8,
                          border: "1px solid #CBD5E1",
                          fontSize: 12,
                          background: "#fff",
                          fontWeight: 600,
                          color: "#334155",
                        }}
                      >
                        <option value="all">All Statuses ({rawApps.length})</option>
                        <option value="applied">Applied ({appliedCount})</option>
                        <option value="shortlisted">Shortlisted ({shortlistedCount})</option>
                        <option value="interviewing">Interviewing ({interviewingCount})</option>
                        <option value="hired">Hired ({hiredCount})</option>
                        <option value="rejected">Rejected ({rejectedCount})</option>
                      </select>

                      {jobOptions.length > 1 && (
                        <select
                          value={applicantJobFilter}
                          onChange={(e) => setApplicantJobFilter(e.target.value)}
                          style={{
                            height: 36,
                            padding: "0 10px",
                            borderRadius: 8,
                            border: "1px solid #CBD5E1",
                            fontSize: 12,
                            background: "#fff",
                            fontWeight: 600,
                            color: "#334155",
                          }}
                        >
                          <option value="all">All Jobs ({jobOptions.length})</option>
                          {jobOptions.map((j) => (
                            <option key={j.id} value={j.id}>
                              {j.title} (#{j.id})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {/* APPLICANTS LIST */}
                    {filteredApps.length === 0 ? (
                      <div style={{ padding: 36, textAlign: "center", background: "#F8FAFC", borderRadius: 12, border: "1px dashed #CBD5E1" }}>
                        <div style={{ fontSize: 28, marginBottom: 8, color: "#94A3B8" }}><i className="fa-solid fa-users"></i></div>
                        <div style={{ fontWeight: 800, color: "var(--navy)", fontSize: 14, marginBottom: 4 }}>
                          {totalApps === 0 ? "No Candidate Applications Yet" : "No Matching Applications"}
                        </div>
                        <div style={{ fontSize: 12, color: "#64748B" }}>
                          {totalApps === 0
                            ? "When candidates apply for this company's jobs, their full profiles will appear here."
                            : "Try adjusting your search terms or filters above."}
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                        {filteredApps.map((app) => {
                          const cand = app.candidate || {};
                          const rawCand = cand.rawCandidate || cand;
                          const initials = (cand.fullName || "CD").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
                          const isVerified = (cand.completedStages || []).length >= 8;

                          return (
                            <div
                              key={app._id || app.id}
                              style={{
                                background: "#FFFFFF",
                                border: "1px solid #E2E8F0",
                                borderRadius: 14,
                                padding: 16,
                                boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
                                display: "flex",
                                flexDirection: "column",
                                gap: 12,
                                transition: "all 0.15s ease",
                              }}
                            >
                              {/* TOP ROW: CANDIDATE INFO & STATUS */}
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
                                <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                                  <div
                                    style={{
                                      width: 44,
                                      height: 44,
                                      borderRadius: 12,
                                      background: "linear-gradient(135deg, #0A1F3D 0%, #1E3A8A 100%)",
                                      color: "#E5A82E",
                                      fontWeight: 800,
                                      fontSize: 16,
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      flexShrink: 0,
                                    }}
                                  >
                                    {initials}
                                  </div>
                                  <div>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                      <h4 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: "var(--navy)" }}>
                                        {cand.fullName}
                                      </h4>
                                      {isVerified ? (
                                        <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 7px", borderRadius: 999, background: "#DCFCE7", color: "#15803D" }}>
                                          <><i className="fa-solid fa-star" style={{ color: "#E5A82E", marginRight: 5 }}></i> GOLD VERIFIED (8/8)</>
                                        </span>
                                      ) : (
                                        <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 7px", borderRadius: 999, background: "#FEF3C7", color: "#B45309" }}>
                                          STAGES: {(cand.completedStages || []).length}/8
                                        </span>
                                      )}
                                      {cand.mcqScore && (
                                        <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 7px", borderRadius: 4, background: "#EDE9FE", color: "#6D28D9" }}>
                                          MCQ: {cand.mcqScore}
                                        </span>
                                      )}
                                    </div>
                                    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, color: "#64748B", marginTop: 4 }}>
                                      <span><i className="fa-solid fa-envelope" style={{ marginRight: 4 }}></i> <a href={`mailto:${cand.email}`} style={{ color: "inherit", textDecoration: "none" }}>{cand.email}</a></span>
                                      {cand.mobile && cand.mobile !== "N/A" && (
                                        <span><i className="fa-solid fa-phone" style={{ marginRight: 4 }}></i> <a href={`tel:${cand.mobile}`} style={{ color: "inherit", textDecoration: "none" }}>{cand.mobile}</a></span>
                                      )}
                                      {cand.city && <span><i className="fa-solid fa-location-dot" style={{ marginRight: 4 }}></i> {cand.city}</span>}
                                      {cand.currentRole && <span><i className="fa-solid fa-briefcase" style={{ marginRight: 4 }}></i> {cand.currentRole}</span>}
                                    </div>
                                  </div>
                                </div>

                                {/* STATUS & STATUS PICKER */}
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  <span
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 800,
                                      textTransform: "uppercase",
                                      padding: "4px 10px",
                                      borderRadius: 6,
                                      background:
                                        app.status === "hired" ? "#DCFCE7" :
                                        app.status === "shortlisted" ? "#EDE9FE" :
                                        app.status === "interviewing" ? "#E0F2FE" :
                                        app.status === "rejected" ? "#FEE2E2" : "#FEF3C7",
                                      color:
                                        app.status === "hired" ? "#15803D" :
                                        app.status === "shortlisted" ? "#6D28D9" :
                                        app.status === "interviewing" ? "#0369A1" :
                                        app.status === "rejected" ? "#B91C1C" : "#B45309",
                                    }}
                                  >
                                    {app.status}
                                  </span>

                                  {/* Quick status updater for Admin */}
                                  <select
                                    value={app.status}
                                    onChange={(e) => handleUpdateApplicantStatus(app._id || app.id, e.target.value)}
                                    style={{
                                      fontSize: 11.5,
                                      fontWeight: 700,
                                      padding: "3px 6px",
                                      borderRadius: 6,
                                      border: "1px solid #CBD5E1",
                                      background: "#F8FAFC",
                                      cursor: "pointer",
                                      color: "var(--navy)",
                                    }}
                                  >
                                    <option value="applied">Applied</option>
                                    <option value="shortlisted">Shortlisted</option>
                                    <option value="interviewing">Interviewing</option>
                                    <option value="hired">Hired</option>
                                    <option value="rejected">Rejected</option>
                                  </select>
                                </div>
                              </div>

                              {/* APPLIED REQUISITION INFO */}
                              <div
                                style={{
                                  background: "#F8FAFC",
                                  border: "1px solid #E2E8F0",
                                  borderRadius: 10,
                                  padding: "10px 14px",
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  flexWrap: "wrap",
                                  gap: 10,
                                }}
                              >
                                <div>
                                  <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase" }}>
                                    Applied Position / Requisition
                                  </div>
                                  <div style={{ fontSize: 13, fontWeight: 800, color: "var(--navy)", display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
                                    <span><i className="fa-solid fa-briefcase" style={{ marginRight: 4, color: "#2563EB" }}></i> {app.jobTitle || "Job Requisition"}</span>
                                    <span style={{ fontFamily: "monospace", fontSize: 11, color: "#64748B", background: "#E2E8F0", padding: "1px 6px", borderRadius: 4 }}>
                                      #{app.jobId}
                                    </span>
                                  </div>
                                </div>

                                <div style={{ fontSize: 11.5, color: "#64748B" }}>
                                  Applied on: <strong style={{ color: "var(--navy)" }}>{app.createdAt ? new Date(app.createdAt).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "Recent"}</strong>
                                </div>
                              </div>

                              {/* COVER NOTE IF PRESENT */}
                              {app.coverNote && (
                                <div style={{ background: "#FEFCE8", border: "1px solid #FEF08A", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "#854D0E" }}>
                                  <strong>Candidate Cover Note:</strong> "{app.coverNote}"
                                </div>
                              )}

                              {/* ACTION BUTTONS */}
                              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", alignItems: "center", borderTop: "1px solid #F1F5F9", paddingTop: 8 }}>
                                {cand.resumeUrl && (
                                  <a
                                    href={cand.resumeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="staff-doc-chip"
                                    style={{ fontSize: 11.5, padding: "5px 12px", textDecoration: "none" }}
                                  >
                                    <><i className="fa-solid fa-file-pdf" style={{ marginRight: 5 }}></i> Download Resume ↗</>
                                  </a>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (rawCand && (rawCand._id || rawCand.id || rawCand.email)) {
                                      openCandidateDetail(rawCand, "identity");
                                    } else {
                                      showToast("Candidate profile details not available.");
                                    }
                                  }}
                                  style={{
                                    background: "var(--navy, #0A1F3D)",
                                    color: "#fff",
                                    border: "none",
                                    padding: "6px 14px",
                                    borderRadius: 8,
                                    fontWeight: 700,
                                    fontSize: 12,
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 6,
                                  }}
                                >
                                  <><i className="fa-solid fa-eye" style={{ marginRight: 5 }}></i> Inspect Candidate Dossier</>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* MODAL FOOTER */}
            <div style={{ padding: "16px 28px", background: "#F8FAFC", borderTop: "1px solid #E2E8F0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 12, color: "#64748B" }}>
                Company ID: <span style={{ fontFamily: "monospace" }}>{selectedCompany._id || selectedCompany.id}</span>
              </div>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <button
                  type="button"
                  onClick={() => {
                    setResetPasswordCompany(selectedCompany);
                    setNewCompanyPasswordForReset("");
                    setResetCompanyPasswordError("");
                    setShowCompanyPassword(false);
                    setActiveModal("reset_company_password");
                  }}
                  style={{
                    background: "#EDE9FE",
                    color: "#6D28D9",
                    border: "1px solid #DDD6FE",
                    padding: "10px 18px",
                    borderRadius: 10,
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                  title={`Reset login password for ${selectedCompany.companyName || selectedCompany.email}`}
                >
                  <><i className="fa-solid fa-key" style={{ marginRight: 5 }}></i> Reset Password</>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCompany(null)}
                  style={{ background: "var(--navy, #0A1F3D)", color: "#fff", border: "none", padding: "10px 20px", borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: "pointer" }}
                >
                  Close Drawer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          ACADEMY FULL DETAILS INSPECTION MODAL
         ========================================================================= */}
      {selectedAcademy && (
        <div className="staff-detail-modal-overlay">
          <div className="staff-detail-modal-content">
            <div className="staff-detail-header">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{ width: 48, height: 48, borderRadius: 14, background: "rgba(255,255,255,0.1)", color: "var(--gold, #E5A82E)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: 800 }}>
                    <i className="fa-solid fa-graduation-cap"></i>
                  </div>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#fff", fontFamily: "var(--font-heading)" }}>
                        {selectedAcademy.name}
                      </h2>
                      <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "#DCFCE7", color: "#15803D" }}>
                        {selectedAcademy.tier || "VERIFIED PARTNER"}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "rgba(255,255,255,0.7)", marginTop: 4, display: "flex", gap: 12, flexWrap: "wrap" }}>
                      <span>HQ: {selectedAcademy.headquarters || "India"}</span>
                      <span><i className="fa-solid fa-envelope" style={{ marginRight: 4 }}></i> {selectedAcademy.email}</span>
                      {selectedAcademy.phone && <span><i className="fa-solid fa-phone" style={{ marginRight: 4 }}></i> {selectedAcademy.phone}</span>}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAcademy(null)}
                  style={{ background: "rgba(255,255,255,0.1)", border: "none", color: "#fff", width: 32, height: 32, borderRadius: 8, fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
            </div>

            {/* MODAL TABS */}
            <div className="staff-tabs-wrapper">
              <div className="staff-detail-tabs">
                {[
                  { id: "profile", label: "Academy Profile" },
                  {
                    id: "kyc",
                    label: `KYC Verification ${
                      selectedAcademy.kycStatus === "under_review"
                        ? "● (Audit Req)"
                        : selectedAcademy.kycStatus === "verified"
                        ? "✓ Verified"
                        : selectedAcademy.kycStatus === "rejected"
                        ? "Revision"
                        : "○ Pending"
                    }`,
                  },
                  { id: "batches", label: `Batches (${(selectedAcademy.batches || []).length})` },
                  { id: "courses", label: `Courses (${(selectedAcademy.courses || []).length})` },
                  { id: "candidates", label: `Enrolled Candidates (${selectedAcademy.enrolledCandidatesCount || selectedAcademy.studentsUploaded || 0})` },
                  { id: "placements", label: `Placements (${(selectedAcademy.placements || []).length})` },
                  { id: "questions", label: `Question Bank (${(selectedAcademy.questions || []).length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`staff-detail-tab-btn${academyModalTab === tab.id ? " active" : ""}`}
                    onClick={(e) => {
                      setAcademyModalTab(tab.id);
                      e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* MODAL BODY */}
            <div className="staff-detail-body">
              {/* TAB: KYC VERIFICATION AUDIT */}
              {academyModalTab === "kyc" && (() => {
                const kd = selectedAcademy.kycData || {};
                const isVerified = selectedAcademy.kycStatus === "verified";
                const isUnderReview = selectedAcademy.kycStatus === "under_review";
                const isRejected = selectedAcademy.kycStatus === "rejected";
                const isPending = !selectedAcademy.kycStatus || selectedAcademy.kycStatus === "pending";

                return (
                  <div>
                    {/* STATUS BANNER */}
                    <div
                      style={{
                        padding: "16px 20px",
                        borderRadius: 12,
                        marginBottom: 20,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 12,
                        background: isVerified ? "#DCFCE7" : isUnderReview ? "#DBEAFE" : isRejected ? "#FEE2E2" : "#FEF3C7",
                        border: isVerified ? "1px solid #86EFAC" : isUnderReview ? "1px solid #93C5FD" : isRejected ? "1px solid #FCA5A5" : "1px solid #FCD34D",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 8,
                            background: "#FFF",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 18,
                            color: isVerified ? "#15803D" : isUnderReview ? "#1E40AF" : isRejected ? "#B91C1C" : "#B45309",
                          }}
                        >
                          <i
                            className={`fa-solid ${
                              isVerified ? "fa-shield-check" : isUnderReview ? "fa-clock" : isRejected ? "fa-triangle-exclamation" : "fa-shield"
                            }`}
                          ></i>
                        </div>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: 14, color: isVerified ? "#15803D" : isUnderReview ? "#1E40AF" : isRejected ? "#991B1B" : "#92400E" }}>
                            {isVerified
                              ? "INSTITUTIONAL KYC APPROVED & VERIFIED"
                              : isUnderReview
                              ? "KYC SUBMISSION AWAITING STAFF AUDIT"
                              : isRejected
                              ? "KYC REVISION REQUESTED / REJECTED"
                              : "KYC NOT YET SUBMITTED"}
                          </div>
                          <div style={{ fontSize: 11.5, color: isVerified ? "#166534" : isUnderReview ? "#1E3A8A" : isRejected ? "#7F1D1D" : "#78350F" }}>
                            {selectedAcademy.kycSubmittedAt && <span>Submitted: {new Date(selectedAcademy.kycSubmittedAt).toLocaleString()} · </span>}
                            {selectedAcademy.kycVerifiedAt && <span>Verified: {new Date(selectedAcademy.kycVerifiedAt).toLocaleString()} · </span>}
                            Tier: <strong>{selectedAcademy.tier || "Verified Partner"}</strong>
                          </div>
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          padding: "4px 10px",
                          borderRadius: 999,
                          textTransform: "uppercase",
                          background: "#FFF",
                          color: isVerified ? "#15803D" : isUnderReview ? "#1E40AF" : isRejected ? "#B91C1C" : "#B45309",
                        }}
                      >
                        {(selectedAcademy.kycStatus || "PENDING").toUpperCase()}
                      </span>
                    </div>

                    {/* PREVIOUS AUDIT NOTES / REJECTION REASON */}
                    {selectedAcademy.kycNotes && (
                      <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", padding: "10px 14px", borderRadius: 8, marginBottom: 14, fontSize: 12 }}>
                        <strong>Staff Audit Notes:</strong> {selectedAcademy.kycNotes}
                      </div>
                    )}
                    {selectedAcademy.kycRejectionReason && (
                      <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", padding: "10px 14px", borderRadius: 8, marginBottom: 14, fontSize: 12 }}>
                        <strong>Current Rejection / Revision Reason:</strong> {selectedAcademy.kycRejectionReason}
                      </div>
                    )}

                    {/* SUBMITTED KYC DATA GRID */}
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, marginBottom: 20 }}>
                      {/* 1. Legal Entity */}
                      <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 10, padding: 14 }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: "var(--navy)", borderBottom: "1px solid #F1F5F9", paddingBottom: 6, marginBottom: 8 }}>
                          <i className="fa-solid fa-building" style={{ marginRight: 6 }}></i> 1. Organization &amp; Registration
                        </div>
                        <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                          <div><strong>Legal Entity:</strong> {kd.legalEntityName || selectedAcademy.name || "N/A"}</div>
                          <div><strong>Type:</strong> {kd.registrationType || "Private Limited"}</div>
                          <div><strong>CIN / Reg No:</strong> <span style={{ fontFamily: "monospace" }}>{kd.cinOrRegistrationNumber || "N/A"}</span></div>
                          <div><strong>Year Est:</strong> {kd.yearEstablished || "—"}</div>
                          {kd.website && (
                            <div>
                              <strong>Website:</strong>{" "}
                              <a href={kd.website} target="_blank" rel="noopener noreferrer" style={{ color: "#2563EB", textDecoration: "underline" }}>
                                {kd.website}
                              </a>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* 2. Tax / Identifiers */}
                      <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 10, padding: 14 }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: "var(--navy)", borderBottom: "1px solid #F1F5F9", paddingBottom: 6, marginBottom: 8 }}>
                          <i className="fa-solid fa-file-invoice" style={{ marginRight: 6 }}></i> 2. Tax Identification (PAN &amp; GSTIN)
                        </div>
                        <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                          <div>
                            <strong>PAN Number:</strong>{" "}
                            <span style={{ fontFamily: "monospace", fontWeight: 700, background: "#F1F5F9", padding: "1px 6px", borderRadius: 4 }}>
                              {kd.panNumber || "Pending"}
                            </span>
                          </div>
                          <div>
                            <strong>GSTIN:</strong>{" "}
                            <span style={{ fontFamily: "monospace", fontWeight: 700, background: "#F1F5F9", padding: "1px 6px", borderRadius: 4 }}>
                              {kd.gstin || "N/A"}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* 3. Authorized Signatory */}
                      <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 10, padding: 14 }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: "var(--navy)", borderBottom: "1px solid #F1F5F9", paddingBottom: 6, marginBottom: 8 }}>
                          <i className="fa-solid fa-user-check" style={{ marginRight: 6 }}></i> 3. Authorized Signatory / Principal
                        </div>
                        <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                          <div><strong>Signatory:</strong> {kd.signatoryName || selectedAcademy.contactName || "N/A"}</div>
                          <div><strong>Designation:</strong> {kd.signatoryDesignation || "Director"}</div>
                          <div><strong>Email:</strong> {kd.signatoryEmail || selectedAcademy.email}</div>
                          <div><strong>Mobile:</strong> {kd.signatoryMobile || selectedAcademy.phone || "N/A"}</div>
                        </div>
                      </div>

                      {/* 4. Registered Address */}
                      <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 10, padding: 14 }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: "var(--navy)", borderBottom: "1px solid #F1F5F9", paddingBottom: 6, marginBottom: 8 }}>
                          <i className="fa-solid fa-location-dot" style={{ marginRight: 6 }}></i> 4. Physical Campus Address
                        </div>
                        <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                          <div><strong>Address:</strong> {kd.registeredAddress || "Not provided"}</div>
                          <div><strong>City / HQ:</strong> {kd.city || selectedAcademy.headquarters || "India"}</div>
                          <div><strong>State &amp; PIN:</strong> {kd.state || "Tamil Nadu"} {kd.pincode ? ` - ${kd.pincode}` : ""}</div>
                        </div>
                      </div>

                      {/* 5. Academic Credentials */}
                      <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 10, padding: 14 }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: "var(--navy)", borderBottom: "1px solid #F1F5F9", paddingBottom: 6, marginBottom: 8 }}>
                          <i className="fa-solid fa-award" style={{ marginRight: 6 }}></i> 5. Training Track &amp; Accreditations
                        </div>
                        <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                          <div><strong>Specialty:</strong> {(Array.isArray(kd.specialties) && kd.specialties.length > 0 ? kd.specialties.join(", ") : null) || kd.primarySpecialty || selectedAcademy.specialty || "Medical Coding"}</div>
                          <div><strong>Total Trainees:</strong> {kd.certifiedTrainedCount || selectedAcademy.totalAlumni || "0"}</div>
                          <div><strong>Batches / Year:</strong> {kd.activeBatchesPerYear || "12"}</div>
                          <div style={{ marginTop: 4 }}>
                            <strong>Accreditations:</strong>
                            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                              {(kd.accreditations || ["AAPC Approved Education Partner"]).map((acc, aIdx) => (
                                <span key={aIdx} style={{ fontSize: 10, background: "#EDE9FE", color: "#6D28D9", padding: "1px 6px", borderRadius: 4, fontWeight: 700 }}>
                                  {acc}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 6. Document Proofs */}
                      <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 10, padding: 14 }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: "var(--navy)", borderBottom: "1px solid #F1F5F9", paddingBottom: 6, marginBottom: 8 }}>
                          <i className="fa-solid fa-paperclip" style={{ marginRight: 6 }}></i> 6. Document Proof Attachments
                        </div>
                        <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                          {[
                            { label: "Incorporation Certificate", val: kd.regCertificateUrl },
                            { label: "Entity PAN Card", val: kd.panDocumentUrl },
                            { label: "GST Certificate", val: kd.gstCertificateUrl },
                            { label: "Accreditation Proof", val: kd.accreditationDocumentUrl },
                          ].map((doc, dIdx) => (
                            <div key={dIdx} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <span style={{ color: "#475569" }}>{doc.label}:</span>
                              {doc.val ? (
                                <a
                                  href={getAssetUrl(doc.val)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ color: "#15803D", fontWeight: 700, fontSize: 11, textDecoration: "underline", display: "inline-flex", alignItems: "center", gap: 3 }}
                                >
                                  <i className="fa-solid fa-circle-check"></i> View Proof
                                </a>
                              ) : (
                                <span style={{ color: "#94A3B8", fontSize: 11 }}>Not uploaded</span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* STAFF AUDIT DECISION ACTION PANEL */}
                    <div style={{ background: "#F8FAFC", border: "1.5px solid #CBD5E1", borderRadius: 12, padding: 20 }}>
                      <h4 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 800, color: "var(--navy)" }}>
                        <i className="fa-solid fa-gavel" style={{ marginRight: 8, color: "#4F46E5" }}></i> Staff Compliance Audit Decision
                      </h4>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
                        <div>
                          <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                            Internal Audit Notes (Visible on approval/rejection)
                          </label>
                          <input
                            type="text"
                            value={academyAuditNotes}
                            onChange={(e) => setAcademyAuditNotes(e.target.value)}
                            placeholder="e.g. Audited PAN and Incorporation certificates against MCA registry. Approved."
                            style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12 }}
                          />
                        </div>

                        <div>
                          <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                            Assigned Partner Tier
                          </label>
                          <select
                            value={academyTierSelect}
                            onChange={(e) => setAcademyTierSelect(e.target.value)}
                            style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12, background: "#FFF" }}
                          >
                            <option value="Partner Academy">Partner Academy</option>
                            <option value="Verified Partner">Verified Partner</option>
                            <option value="Premier Partner">Premier Partner</option>
                            <option value="Elite Institute">Elite Institute</option>
                          </select>
                        </div>
                      </div>

                      <div style={{ marginBottom: 16 }}>
                        <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#B91C1C", marginBottom: 4 }}>
                          Rejection / Revision Reason (Required if requesting revision)
                        </label>
                        <input
                          type="text"
                          value={academyRejectionReason}
                          onChange={(e) => setAcademyRejectionReason(e.target.value)}
                          placeholder="e.g. Registered entity name mismatch with PAN card. Please update legal name and re-upload PAN copy."
                          style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #FCA5A5", fontSize: 12 }}
                        />
                      </div>

                      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          disabled={processingId === (selectedAcademy._id || selectedAcademy.id)}
                          onClick={() => handleAuditAcademyKyc(selectedAcademy._id || selectedAcademy.id, "verify")}
                          style={{
                            background: "linear-gradient(135deg, #15803D 0%, #166534 100%)",
                            color: "#fff",
                            border: "none",
                            padding: "10px 22px",
                            borderRadius: 8,
                            fontWeight: 800,
                            fontSize: 13,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            boxShadow: "0 2px 6px rgba(21,128,61,0.25)",
                          }}
                        >
                          <i className="fa-solid fa-check"></i> Approve &amp; Verify Academy KYC
                        </button>

                        <button
                          type="button"
                          disabled={processingId === (selectedAcademy._id || selectedAcademy.id)}
                          onClick={() => handleAuditAcademyKyc(selectedAcademy._id || selectedAcademy.id, "reject")}
                          style={{
                            background: "#FFF",
                            color: "#DC2626",
                            border: "1.5px solid #FCA5A5",
                            padding: "10px 20px",
                            borderRadius: 8,
                            fontWeight: 800,
                            fontSize: 13,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          <i className="fa-solid fa-triangle-exclamation"></i> Request KYC Revision / Reject
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* TAB: PROFILE */}
              {academyModalTab === "profile" && (
                <div>
                  <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Academy Institutional Profile</h3>
                  <div className="staff-meta-grid">
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Institute Name</div>
                      <div className="staff-meta-value">{selectedAcademy.name}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Primary Admin / Lead</div>
                      <div className="staff-meta-value">{selectedAcademy.primaryAdmin || selectedAcademy.contactName || "—"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Official Email</div>
                      <div className="staff-meta-value">{selectedAcademy.email}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Phone / Mobile</div>
                      <div className="staff-meta-value">{selectedAcademy.phone || "—"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Domain Specialty</div>
                      <div className="staff-meta-value">{selectedAcademy.specialty || "—"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Headquarters</div>
                      <div className="staff-meta-value">{selectedAcademy.headquarters || "—"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Partner Tier</div>
                      <div className="staff-meta-value">{selectedAcademy.tier || "Verified Partner"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Total Alumni Base</div>
                      <div className="staff-meta-value">{selectedAcademy.totalAlumni || "—"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Year Established</div>
                      <div className="staff-meta-value">{selectedAcademy.yearEstablished || selectedAcademy.kycData?.yearEstablished || "—"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Registered on Talentera</div>
                      <div className="staff-meta-value">{selectedAcademy.partnerSince || "—"}</div>
                    </div>
                    <div className="staff-meta-item">
                      <div className="staff-meta-label">Placement Verification %</div>
                      <div className="staff-meta-value" style={{ color: "#15803D" }}>{selectedAcademy.verifiedPct ? `${selectedAcademy.verifiedPct}%` : "—"}</div>
                    </div>
                  </div>

                  <div style={{ marginTop: 14 }}>
                    <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", textTransform: "uppercase", marginBottom: 6 }}>Campus Branches</div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {(selectedAcademy.branches || []).length === 0 && (
                        <span style={{ fontSize: 12, color: "#64748B" }}>No branch locations added by the academy.</span>
                      )}
                      {(selectedAcademy.branches || []).map((b, idx) => (
                        <span key={idx} style={{ background: "#F1F5F9", border: "1px solid #E2E8F0", padding: "4px 10px", borderRadius: 6, fontSize: 12, color: "var(--navy)", fontWeight: 600 }}>
                          <><i className="fa-solid fa-location-dot" style={{ marginRight: 4 }}></i> {b}</>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: BATCHES */}
              {academyModalTab === "batches" && (() => {
                const batches = selectedAcademy.batches || [];
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Training Batches ({batches.length})</h3>
                    {batches.length > 0 ? (
                      <div className="sf-table-wrap">
                        <table className="sf-table">
                          <thead>
                            <tr>
                              <th>Batch Code</th>
                              <th>Course</th>
                              <th>Students Enrolled</th>
                              <th>Completion</th>
                              <th>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {batches.map((b, idx) => (
                              <tr key={idx}>
                                <td style={{ fontWeight: 800, fontFamily: "monospace" }}>{b.code}</td>
                                <td>{b.course}</td>
                                <td>{b.studentsCount || 0} students</td>
                                <td>{b.completionPct || 0}%</td>
                                <td>
                                  <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 6px", borderRadius: 4, background: b.status === "Active" ? "#DCFCE7" : "#F1F5F9", color: b.status === "Active" ? "#15803D" : "#475569" }}>
                                    {b.status || "Active"}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div style={{ padding: 24, textAlign: "center", color: "#64748B", background: "#F8FAFC", borderRadius: 12 }}>
                        No active batches configured for this academy.
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* TAB: COURSES */}
              {academyModalTab === "courses" && (() => {
                const courses = selectedAcademy.courses || [];
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Offered Course Catalog ({courses.length})</h3>
                    {courses.length > 0 ? (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 14 }}>
                        {courses.map((c, idx) => (
                          <div key={idx} style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 12, padding: 16 }}>
                            {c.category && <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 6px", borderRadius: 4, background: "#EDE9FE", color: "#6D28D9" }}>{c.category}</span>}
                            <h4 style={{ margin: "8px 0 4px", fontSize: 14, fontWeight: 800, color: "var(--navy)" }}>{c.title}</h4>
                            <div style={{ fontSize: 12, color: "#64748B" }}><SvgIcon name="timer" /> {c.duration || "Duration not set"}{c.totalHrs ? ` · ${c.totalHrs} hrs` : ""}{c.enrolled ? ` · ${c.enrolled} enrolled` : ""}</div>
                            {c.syllabus && c.syllabus.length > 0 && (
                              <div style={{ marginTop: 8, fontSize: 11, color: "#475569" }}>
                                Modules: {c.syllabus.join(", ")}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ padding: 24, textAlign: "center", color: "#64748B", background: "#F8FAFC", borderRadius: 12 }}>
                        This academy has not added any courses yet.
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* TAB: CANDIDATES */}
              {academyModalTab === "candidates" && (() => {
                const candList = selectedAcademy.candidates || [];
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Enrolled Trainees ({candList.length})</h3>
                    {candList.length > 0 ? (
                      <div className="sf-table-wrap">
                        <table className="sf-table">
                          <thead>
                            <tr>
                              <th>Student Candidate</th>
                              <th>Email</th>
                              <th>Role</th>
                              <th>Stage Progress</th>
                              <th style={{ textAlign: "right" }}>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {candList.map((cand, idx) => {
                              const fullName = cand.stage1?.fullName || (cand.email ? cand.email.split("@")[0] : "Candidate");
                              const stages = cand.completedStages || [];
                              return (
                                <tr key={idx}>
                                  <td style={{ fontWeight: 700 }}>{fullName}</td>
                                  <td>{cand.email}</td>
                                  <td>{cand.stage1?.currentRole || cand.stage2?.domain || "Medical Coder"}</td>
                                  <td>Stage {stages.length}/8 ({Math.round((stages.length / 8) * 100)}%)</td>
                                  <td style={{ textAlign: "right" }}>
                                    <button
                                      type="button"
                                      className="sf-action-btn"
                                      onClick={() => {
                                        setSelectedAcademy(null);
                                        setSelectedCandidate(cand);
                                        setCandidateModalTab("identity");
                                      }}
                                      style={{ background: "var(--navy)", color: "#fff", border: "none", fontSize: 11 }}
                                    >
                                      Inspect Candidate
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div style={{ padding: 24, textAlign: "center", color: "#64748B", background: "#F8FAFC", borderRadius: 12 }}>
                        {selectedAcademy.studentsUploaded || 0} students uploaded by academy partner. Candidates appear here once registered.
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* TAB: PLACEMENTS */}
              {academyModalTab === "placements" && (() => {
                const placements = selectedAcademy.placements || [];
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Reported Placements Record ({placements.length})</h3>
                    {placements.length > 0 ? (
                      <div className="sf-table-wrap">
                        <table className="sf-table">
                          <thead>
                            <tr>
                              <th>Student Name</th>
                              <th>Placed Role</th>
                              <th>Hiring Employer</th>
                              <th>City</th>
                              <th>Compensation (CTC)</th>
                              <th>Date</th>
                            </tr>
                          </thead>
                          <tbody>
                            {placements.map((p, idx) => (
                              <tr key={idx}>
                                <td style={{ fontWeight: 700 }}>{p.studentName}</td>
                                <td>{p.role || "Medical Coder"}</td>
                                <td><strong>{p.company || "Healthcare Corp"}</strong></td>
                                <td>{p.city || "India"}</td>
                                <td style={{ color: "#15803D", fontWeight: 700 }}>{p.ctc || "₹5.5 LPA"}</td>
                                <td>{p.date || "Recently"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div style={{ padding: 24, textAlign: "center", color: "#64748B", background: "#F8FAFC", borderRadius: 12 }}>
                        Placements are tracked and reported automatically as candidate offers are confirmed.
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* TAB: QUESTIONS */}
              {academyModalTab === "questions" && (() => {
                const questions = selectedAcademy.questions || [];
                return (
                  <div>
                    <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: "0 0 14px" }}>Academy Custom Questions ({questions.length})</h3>
                    {questions.length > 0 ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {questions.map((q, idx) => (
                          <div key={idx} style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 12 }}>
                            <div style={{ fontWeight: 700, fontSize: 13, color: "var(--navy)" }}>Q{idx + 1}. {q.question}</div>
                            <div style={{ fontSize: 11, color: "#64748B", marginTop: 4 }}>
                              Topic: {q.topic || "HCC"} · Difficulty: {q.difficulty || "Mid"} · Marks: {q.marks || 2}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ padding: 24, textAlign: "center", color: "#64748B", background: "#F8FAFC", borderRadius: 12 }}>
                        Academy utilizes the central Talentera verified question bank.
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* MODAL FOOTER */}
            <div style={{ padding: "16px 28px", background: "#F8FAFC", borderTop: "1px solid #E2E8F0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 12, color: "#64748B" }}>
                Academy Partner ID: <span style={{ fontFamily: "monospace" }}>{selectedAcademy._id || selectedAcademy.id}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAcademy(null)}
                style={{ background: "var(--navy, #0A1F3D)", color: "#fff", border: "none", padding: "10px 20px", borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: "pointer" }}
              >
                Close Drawer
              </button>
            </div>
          </div>
        </div>
      )}

      {liveVerifyModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(6,21,42,0.7)", backdropFilter: "blur(4px)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, fontFamily: "var(--font-body, 'Manrope', sans-serif)" }}>
          <div style={{ background: "#FFFFFF", borderRadius: 18, width: "100%", maxWidth: 980, padding: 24, boxShadow: "0 25px 50px -12px rgba(0,0,0,0.35)", position: "relative", display: "flex", flexDirection: "column", maxHeight: "92vh" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, borderBottom: "1px solid #F1F5F9", paddingBottom: 14 }}>
              <h2 style={{ fontSize: 17, fontWeight: 800, color: "var(--navy, #0A1F3D)", margin: 0, fontFamily: "var(--font-heading, 'Space Grotesk', sans-serif)" }}>
                <><i className="fa-solid fa-video" style={{ marginRight: 6 }}></i> Live Verification{liveVerifyModal.issuingBodyName ? ` — ${liveVerifyModal.issuingBodyName}` : ""}</>
              </h2>
              <button type="button" onClick={closeLiveVerify} style={{ background: "transparent", border: "none", fontSize: 20, color: "var(--text-muted, #4A5568)", cursor: "pointer" }}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            {liveVerifyModal.loading && (
              <div style={{ padding: 40, textAlign: "center", color: "var(--text-muted, #4A5568)" }}>Starting live browser session…</div>
            )}

            {liveVerifyModal.error && (
              <div style={{ padding: 14, background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 10, color: "#B91C1C", fontSize: 13, marginBottom: 12 }}>
                {liveVerifyModal.error}
              </div>
            )}

            {liveVerifyModal.liveViewUrl && (
              <>
                <div style={{ fontSize: 12.5, color: "#64748B", marginBottom: 10 }}>
                  Member ID <strong>{liveVerifyModal.memberId || "—"}</strong> · Last name <strong>{liveVerifyModal.lastName || "—"}</strong> — pre-filled where the site's form allows it. Solve the CAPTCHA and submit on the real site below, then click "Capture Result".
                </div>
                <div style={{ flex: 1, minHeight: 460, border: "1px solid #E2E8F0", borderRadius: 10, overflow: "hidden" }}>
                  <iframe
                    src={liveVerifyModal.liveViewUrl}
                    title="Live official verification session"
                    sandbox="allow-same-origin allow-scripts"
                    allow="clipboard-read; clipboard-write"
                    style={{ width: "100%", height: 500, border: "none" }}
                  />
                </div>

                <div style={{ display: "flex", gap: 12, marginTop: 16 }}>
                  <button
                    type="button"
                    onClick={captureLiveVerify}
                    disabled={liveVerifyModal.capturing}
                    style={{ background: "#10B981", color: "#FFFFFF", border: "none", padding: "12px 22px", borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: "pointer" }}
                  >
                    {liveVerifyModal.capturing ? "Capturing…" : <><i className="fa-solid fa-camera" style={{ marginRight: 5 }}></i> Capture Result</>}
                  </button>
                  <button
                    type="button"
                    onClick={closeLiveVerify}
                    style={{ background: "#F1F5F9", color: "#334155", border: "none", padding: "12px 22px", borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: "pointer" }}
                  >
                    Close session
                  </button>
                </div>

                {liveVerifyModal.captured && (
                  <div style={{ marginTop: 16, background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 10, padding: 14 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 800, color: "#15803D", marginBottom: 6 }}><i className="fa-solid fa-circle-check" style={{ marginRight: 5 }}></i> Captured — saved to this candidate's record as evidence</div>
                    <div style={{ fontSize: 12, color: "#334155", marginBottom: 6, wordBreak: "break-all" }}>Page URL at capture: {liveVerifyModal.captured.currentUrl}</div>
                    <details>
                      <summary style={{ fontSize: 12, color: "#64748B", cursor: "pointer" }}>Show captured page text</summary>
                      <pre style={{ whiteSpace: "pre-wrap", fontSize: 11, color: "#334155", marginTop: 6, maxHeight: 160, overflowY: "auto" }}>{liveVerifyModal.captured.pageText}</pre>
                    </details>
                    <p style={{ fontSize: 12, color: "#64748B", marginTop: 10, marginBottom: 0 }}>
                      This is evidence, not an automatic decision — go back to the candidate's Approve / Reject buttons once you've read the result yourself.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL: RETAKE REQUEST REVIEW & DECISION */}
      {selectedRetakeModal && (
        <div style={{
          position: "fixed",
          inset: 0,
          background: "rgba(6,21,42,0.7)",
          backdropFilter: "blur(4px)",
          zIndex: 9999,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 20,
          fontFamily: "var(--font-body, 'Manrope', sans-serif)"
        }}>
          <div style={{
            background: "#FFFFFF",
            borderRadius: 18,
            width: "100%",
            maxWidth: 580,
            padding: 26,
            boxShadow: "0 25px 50px -12px rgba(0,0,0,0.35)",
            position: "relative",
            display: "flex",
            flexDirection: "column",
            maxHeight: "90vh",
            overflowY: "auto"
          }}>
            {/* Modal Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, borderBottom: "1px solid #F1F5F9", paddingBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 22, color: "#F59E0B" }}><i className="fa-solid fa-bolt"></i></span>
                <div>
                  <h2 style={{ fontSize: 16, fontWeight: 800, color: "var(--navy, #0A1F3D)", margin: 0 }}>
                    {selectedRetakeModal.actionType === "APPROVE" && "Approve Assessment Retake"}
                    {selectedRetakeModal.actionType === "REJECT" && "Reject Assessment Retake"}
                    {selectedRetakeModal.actionType === "VIEW" && "Assessment Retake Details"}
                  </h2>
                  <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
                    Stage {selectedRetakeModal.stage || 4} • Talentera Medical Coding Assessment
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRetakeModal(null)}
                style={{ background: "transparent", border: "none", fontSize: 20, color: "#94A3B8", cursor: "pointer", padding: 4 }}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            {/* Candidate & Request Information Card */}
            <div style={{
              background: "#F8FAFC",
              border: "1px solid #E2E8F0",
              borderRadius: 12,
              padding: 16,
              marginBottom: 16,
              display: "flex",
              flexDirection: "column",
              gap: 10
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#0F172A" }}>
                    {selectedRetakeModal.candidateName || "Candidate"}
                  </div>
                  <div style={{ fontSize: 12, color: "#0284C7", fontFamily: "var(--font-mono, monospace)", marginTop: 2 }}>
                    {selectedRetakeModal.candidateEmail}
                  </div>
                  {selectedRetakeModal.candidateMobile && (
                    <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
                      <><i className="fa-solid fa-phone" style={{ marginRight: 4 }}></i> {selectedRetakeModal.candidateMobile}</>
                    </div>
                  )}
                </div>
                <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                  <div>
                    <div style={{ fontSize: 10, textTransform: "uppercase", color: "#64748B", fontWeight: 700 }}>Current Score</div>
                    <div style={{
                      fontSize: 18,
                      fontWeight: 800,
                      color: selectedRetakeModal.currentScore >= 70 ? "#15803D" : "#B45309",
                      fontFamily: "var(--font-mono, monospace)"
                    }}>
                      {selectedRetakeModal.currentScore !== undefined && selectedRetakeModal.currentScore !== null ? `${selectedRetakeModal.currentScore}%` : "N/A"}
                    </div>
                  </div>
                  {selectedRetakeModal.integrityScore !== undefined && selectedRetakeModal.integrityScore !== null && (
                    <div style={{
                      fontSize: 11,
                      fontWeight: 800,
                      padding: "2px 8px",
                      borderRadius: 6,
                      background: selectedRetakeModal.integrityScore >= 80 ? "#DCFCE7" : selectedRetakeModal.integrityScore >= 50 ? "#FEF3C7" : "#FEE2E2",
                      color: selectedRetakeModal.integrityScore >= 80 ? "#15803D" : selectedRetakeModal.integrityScore >= 50 ? "#B45309" : "#B91C1C",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontFamily: "var(--font-mono, monospace)"
                    }}>
                      <Icon name="shield" size={11} />
                      Integrity Score: {selectedRetakeModal.integrityScore}%
                    </div>
                  )}
                </div>
              </div>

              {/* Proctoring Violation Telemetry */}
              {selectedRetakeModal.proctorLogs?.tabSwitches > 0 && (
                <div style={{
                  background: "#FEF2F2",
                  border: "1px solid #FCA5A5",
                  borderRadius: 8,
                  padding: "8px 12px",
                  fontSize: 12,
                  color: "#991B1B",
                  display: "flex",
                  alignItems: "center",
                  gap: 8
                }}>
                  <span style={{ fontSize: 16, color: "#EF4444" }}><i className="fa-solid fa-triangle-exclamation"></i></span>
                  <div>
                    <strong>Tab Switch Violation Detected:</strong> Candidate switched browser tabs {selectedRetakeModal.proctorLogs.tabSwitches} time(s) during active assessment.
                  </div>
                </div>
              )}

              {/* Proctored Session Video Playback / Link */}
              {selectedRetakeModal.videoUrl && (
                <div style={{ borderTop: "1px solid #E2E8F0", paddingTop: 10, marginTop: 4 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 6 }}>
                    Recorded Proctor Session Video:
                  </div>
                  <div style={{ background: "#000", borderRadius: 8, overflow: "hidden", maxHeight: 220, display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <video controls playsInline src={getAssetUrl(selectedRetakeModal.videoUrl)} style={{ width: "100%", maxHeight: 200, display: "block" }} />
                    <div style={{ padding: "4px 8px", background: "#0F172A", textAlign: "right" }}>
                      <a href={getAssetUrl(selectedRetakeModal.videoUrl)} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: "#F5B41A", textDecoration: "none", fontWeight: 700 }}>
                        Open in New Tab ↗
                      </a>
                    </div>
                  </div>
                </div>
              )}

              {/* Stated Reason */}
              <div style={{ borderTop: "1px solid #E2E8F0", paddingTop: 10, marginTop: 4 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 4 }}>
                  Reason for Retake Request:
                </div>
                <div style={{
                  background: "#FFF",
                  border: "1px solid #CBD5E1",
                  borderRadius: 8,
                  padding: "10px 12px",
                  fontSize: 12.5,
                  color: "#1E293B",
                  lineHeight: 1.5,
                  fontStyle: "italic"
                }}>
                  "{selectedRetakeModal.reason}"
                </div>
              </div>

              {selectedRetakeModal.reviewedBy && (
                <div style={{ fontSize: 11.5, color: "#475569", marginTop: 2 }}>
                  <strong>Reviewed by:</strong> {selectedRetakeModal.reviewedBy} on {new Date(selectedRetakeModal.reviewedAt).toLocaleString("en-IN")}
                </div>
              )}
            </div>

            {/* Action-Specific Section */}
            {selectedRetakeModal.actionType === "APPROVE" && (
              <div>
                <div style={{
                  background: "#ECFDF5",
                  border: "1px solid #A7F3D0",
                  borderRadius: 10,
                  padding: "12px 14px",
                  fontSize: 12.5,
                  color: "#065F46",
                  lineHeight: 1.45,
                  marginBottom: 16
                }}>
                  <strong><i className="fa-solid fa-bolt" style={{ color: "#F59E0B", marginRight: 5 }}></i> Automated Action on Approval:</strong>
                  <ul style={{ margin: "6px 0 0 18px", padding: 0 }}>
                    <li>Resets Stage 4 Assessment so candidate can take it fresh.</li>
                    <li>Dispatches approval email to <strong>{selectedRetakeModal.candidateEmail}</strong>.</li>
                    <li>Email contains direct link to login and immediately opens the assessment.</li>
                  </ul>
                </div>

                <div style={{ marginBottom: 18 }}>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                    Optional Staff Note / Encouragement to Candidate:
                  </label>
                  <textarea
                    rows={3}
                    placeholder="e.g., Request approved. Please ensure you have an uninterrupted 60 minutes before beginning your retake."
                    value={retakeReviewNotes}
                    onChange={(e) => setRetakeReviewNotes(e.target.value)}
                    style={{
                      width: "100%",
                      borderRadius: 8,
                      border: "1px solid #CBD5E1",
                      padding: "10px 12px",
                      fontSize: 12.5,
                      fontFamily: "inherit",
                      resize: "vertical",
                      outline: "none"
                    }}
                  />
                </div>

                <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    onClick={() => setSelectedRetakeModal(null)}
                    style={{
                      background: "#F1F5F9",
                      color: "#475569",
                      border: "none",
                      padding: "10px 18px",
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer"
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={retakeActionSubmitting}
                    onClick={() => handleApproveRetake(selectedRetakeModal._id, retakeReviewNotes)}
                    style={{
                      background: "linear-gradient(135deg, #10B981 0%, #059669 100%)",
                      color: "#FFFFFF",
                      border: "none",
                      padding: "10px 20px",
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      boxShadow: "0 2px 6px rgba(16,185,129,0.3)"
                    }}
                  >
                    <Icon name="check" size={14} />
                    {retakeActionSubmitting ? "Approving & Sending Email..." : "Confirm & Send Retake Link"}
                  </button>
                </div>
              </div>
            )}

            {selectedRetakeModal.actionType === "REJECT" && (
              <div>
                <div style={{
                  background: "#FEF2F2",
                  border: "1px solid #FECACA",
                  borderRadius: 10,
                  padding: "12px 14px",
                  fontSize: 12.5,
                  color: "#991B1B",
                  lineHeight: 1.45,
                  marginBottom: 16
                }}>
                  <strong><i className="fa-solid fa-triangle-exclamation" style={{ color: "#EF4444", marginRight: 5 }}></i> Rejecting Retake Request:</strong>
                  <div style={{ marginTop: 4 }}>
                    The candidate will receive an email notification informing them that their retake request could not be granted at this time.
                  </div>
                </div>

                <div style={{ marginBottom: 18 }}>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                    Reason for Rejection / Explanation to Candidate:
                  </label>
                  <textarea
                    rows={3}
                    placeholder="e.g., Your initial score already qualifies for placement considerations / Only 1 retake permitted per 30 days."
                    value={retakeReviewNotes}
                    onChange={(e) => setRetakeReviewNotes(e.target.value)}
                    style={{
                      width: "100%",
                      borderRadius: 8,
                      border: "1px solid #CBD5E1",
                      padding: "10px 12px",
                      fontSize: 12.5,
                      fontFamily: "inherit",
                      resize: "vertical",
                      outline: "none"
                    }}
                  />
                </div>

                <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    onClick={() => setSelectedRetakeModal(null)}
                    style={{
                      background: "#F1F5F9",
                      color: "#475569",
                      border: "none",
                      padding: "10px 18px",
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer"
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={retakeActionSubmitting}
                    onClick={() => handleRejectRetake(selectedRetakeModal._id, retakeReviewNotes)}
                    style={{
                      background: "#DC2626",
                      color: "#FFFFFF",
                      border: "none",
                      padding: "10px 20px",
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 6
                    }}
                  >
                    {retakeActionSubmitting ? "Rejecting..." : "Confirm Rejection"}
                  </button>
                </div>
              </div>
            )}

            {selectedRetakeModal.actionType === "VIEW" && (
              <div>
                {selectedRetakeModal.reviewNotes && (
                  <div style={{
                    background: "#F8FAFC",
                    border: "1px solid #E2E8F0",
                    borderRadius: 10,
                    padding: "12px 14px",
                    marginBottom: 16
                  }}>
                    <div style={{ fontSize: 11, fontWeight: 800, color: "#475569", textTransform: "uppercase", marginBottom: 4 }}>Staff Review Notes:</div>
                    <div style={{ fontSize: 13, color: "#1E293B" }}>{selectedRetakeModal.reviewNotes}</div>
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    onClick={() => setSelectedRetakeModal(null)}
                    style={{
                      background: "var(--navy, #0A1F3D)",
                      color: "#FFF",
                      border: "none",
                      padding: "10px 20px",
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer"
                    }}
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showQuickOnboardModal && (
        <QuickOnboardCompanyModal
          authHeaders={getAuthHeader()}
          onClose={() => setShowQuickOnboardModal(false)}
          onCreated={() => fetchCompanies(companySearch, companyKycFilter)}
          onFill={(id) => { setShowQuickOnboardModal(false); setFillCompanyId(id); }}
        />
      )}
      {fillCompanyId && (
        <CompanyProfileFiller
          key={fillCompanyId}
          companyId={fillCompanyId}
          authHeaders={getAuthHeader()}
          onClose={() => setFillCompanyId("")}
          onSent={() => fetchCompanies(companySearch, companyKycFilter)}
        />
      )}
    </div>
  );
}
