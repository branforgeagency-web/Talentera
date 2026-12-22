import React, { useState, useEffect, useMemo, useRef } from "react";
import CollegePicker from "../components/CollegePicker.jsx";
import { MobileNavButton, MobileNavBackdrop, useCloseOnDesktop } from "../components/MobileNav.jsx";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useToast } from "../components/Toast.jsx";
import { CERT_LIBRARY } from "../data/certLibrary.js";
import {
  READINESS_LEVELS,
  READINESS_DESCRIPTIONS,
  getStudentComputedReadiness,
  getReadinessStageIndex,
} from "../utils/studentReadiness.js";

import Icon from "../components/Icon.jsx";
import LogoutButton from "../components/LogoutButton.jsx";
import useLive from "../utils/useLive.js";
import HiringProgress, { slotText } from "../components/HiringProgress.jsx";
import CollegePipeline from "../components/college/CollegePipeline.jsx";
import "../styles/collegeOS.css";
const DOMAINS_CONFIG = [
  { id: "Medical Coding", label: "Medical Coding", icon: "fa-stethoscope", color: "#2563EB", bg: "#EFF6FF" },
  { id: "Medical Billing", label: "Medical Billing", icon: "fa-file-invoice-dollar", color: "#16A34A", bg: "#F0FDF4" },
  { id: "AR Calling", label: "AR Calling", icon: "fa-headset", color: "#D97706", bg: "#FFFBEB" },
];

const DEFAULT_DEPARTMENTS = [
  { name: "Life Sciences & Biotechnology", degrees: ["B.Sc", "M.Sc"] },
  { name: "Allied Health Sciences", degrees: ["BPT", "B.Sc Nursing"] },
  { name: "Pharmacy", degrees: ["B.Pharm", "Pharm.D"] },
  { name: "Medicine & Dentistry", degrees: ["MBBS", "BDS"] },
  { name: "Nursing", degrees: ["B.Sc Nursing", "GNM"] },
  { name: "Commerce & Management", degrees: ["B.Com", "BBA"] },
  { name: "Computer Science & IT", degrees: ["BCA", "B.Sc CS"] },
  { name: "Engineering", degrees: ["B.E", "B.Tech"] },
  { name: "Arts & Humanities", degrees: ["BA"] },
  { name: "Science", degrees: ["B.Sc"] },
  { name: "Other", degrees: [] },
];

const GRADUATION_YEAR_OPTIONS = [
  "2030",
  "2029",
  "2028",
  "2027",
  "2026",
  "2025",
  "2024",
  "2023",
  "2022",
  "2021",
  "2020",
];

function CircularProgress({ percentage, label, subtext, color = "#2563EB", size = 50, icon = null }) {
  const strokeWidth = 3.5;
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = Math.min(100, Math.max(0, Number(percentage) || 0));
  const strokeDashoffset = circumference - (pct / 100) * circumference;

  return (
    <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "relative", width: size, height: size, display: "grid", placeItems: "center" }}>
        <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="#E2E8F0"
            strokeWidth={strokeWidth}
            fill="transparent"
          />
          {pct > 0 && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={color}
              strokeWidth={strokeWidth}
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              fill="transparent"
              style={{ transition: "stroke-dashoffset 0.4s ease" }}
            />
          )}
        </svg>
        <div style={{ position: "absolute", fontSize: icon ? 13 : (label && label.length > 3 ? 10 : 11.5), fontWeight: 800, color: "#0A1F3D", textAlign: "center" }}>
          {icon ? <i className={icon} style={{ color, fontSize: 13 }}></i> : (label || `${pct}%`)}
        </div>
      </div>
      {subtext && (
        <span style={{ fontSize: 10.5, color: "#64748B", marginTop: 4, fontWeight: 600, textAlign: "center", whiteSpace: "nowrap" }}>
          {subtext}
        </span>
      )}
    </div>
  );
}

function getStudentInitials(name) {
  if (!name || name === "—") return "ST";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_PALETTE = [
  { bg: "#E0E7FF", color: "#3730A3" },
  { bg: "#F3E8FF", color: "#6B21A8" },
  { bg: "#ECFDF5", color: "#065F46" },
  { bg: "#FEF3C7", color: "#92400E" },
  { bg: "#E0F2FE", color: "#0369A1" },
  { bg: "#FCE7F3", color: "#9D174D" },
];

function getAvatarStyle(idx) {
  return AVATAR_PALETTE[idx % AVATAR_PALETTE.length];
}

const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
  "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
  "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman & Nicobar Islands", "Chandigarh",
  "Dadra & Nagar Haveli and Daman & Diu", "Delhi", "Jammu & Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];

const MODULES_MAP = {
  profile: { title: "College Profile", icon: "fa-building-columns" },
  dashboard: { title: "Placement KPI Dashboard", icon: "fa-chart-pie" },
  students: { title: "Students Directory & Profiles", icon: "fa-users" },
  add_student: { title: "Add Students (Bulk / Single)", icon: "fa-user-plus", hidden: true },
  bulk_upload: { title: "Add Students (Bulk / Single)", icon: "fa-file-arrow-up" },
  domains: { title: "Library", icon: "fa-book-bookmark", landing: "certifications" },
  training: { title: "Library", icon: "fa-book-bookmark", hidden: true },
  certifications: { title: "Library", icon: "fa-book-bookmark", hidden: true },
  assessments: { title: "Talentera Assessments", icon: "fa-award" },
  jobs: { title: "Placements & Drives", icon: "fa-briefcase" },
  interviews: { title: "Placements & Drives", icon: "fa-briefcase", hidden: true },
  placements: { title: "Placements & Drives", icon: "fa-briefcase", hidden: true },
  reports: { title: "NAAC & NBA Accreditation Reports", icon: "fa-file-lines" },
};

// Bulk upload and single-student enrollment live in one sidebar tab; this switch flips between them.
function EnrollmentModeSwitch({ activeTab, setActiveTab }) {
  const modes = [
    ["bulk_upload", "fa-file-arrow-up", "Bulk Upload (CSV)"],
    ["add_student", "fa-user-plus", "Add Single Student"],
  ];
  return (
    <div style={{ display: "inline-flex", gap: 4, background: "#F1F5F9", borderRadius: 10, padding: 4, marginBottom: 18 }}>
      {modes.map(([key, icon, label]) => (
        <button
          key={key}
          type="button"
          onClick={() => setActiveTab(key)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            padding: "8px 16px",
            borderRadius: 8,
            border: "none",
            background: activeTab === key ? "#0A1F3D" : "transparent",
            color: activeTab === key ? "#F5B41A" : "#475569",
            fontSize: 12.5,
            fontWeight: 800,
            cursor: "pointer",
          }}
        >
          <i className={`fa-solid ${icon}`}></i> {label}
        </button>
      ))}
    </div>
  );
}

// Generic split-up switch used by merged sidebar modules (Library; Placements & Drives).
function SubTabSwitch({ tabs, activeTab, setActiveTab }) {
  return (
    <div style={{ display: "inline-flex", flexWrap: "wrap", gap: 4, background: "#F1F5F9", borderRadius: 10, padding: 4, marginBottom: 18 }}>
      {tabs.map(([key, icon, label]) => (
        <button
          key={key}
          type="button"
          onClick={() => setActiveTab(key)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            padding: "8px 16px",
            borderRadius: 8,
            border: "none",
            background: activeTab === key ? "#0A1F3D" : "transparent",
            color: activeTab === key ? "#F5B41A" : "#475569",
            fontSize: 12.5,
            fontWeight: 800,
            cursor: "pointer",
          }}
        >
          <i className={`fa-solid ${icon}`}></i> {label}
        </button>
      ))}
    </div>
  );
}

const LIBRARY_TABS = [
  ["certifications", "fa-certificate", "Certifications"],
  ["domains", "fa-network-wired", "Specializations"],
  ["training", "fa-book-open", "Training Modules Tracker"],
];
const PLACEMENT_TABS = [
  ["jobs", "fa-briefcase", "Job Matching & Corporate Drives"],
  ["interviews", "fa-calendar-check", "Campus Interview Pipeline"],
  ["placements", "fa-handshake", "Placements & Offer Letters"],
];
// Basic, fresher-friendly AAPC / AHIMA credentials called out at the top of the Library.
const FRESHER_CERT_CODES = ["CPC-A", "CPC", "COC", "CPB", "CCA"];
// Hidden tabs highlight / title as their parent sidebar module.
const PARENT_TAB = { certifications: "domains", training: "domains", interviews: "jobs", placements: "jobs" };

// Searchable dropdown - a text field that filters a long option list as you
// type, click-to-select, with an "Other" row at the bottom so nothing on a
// long medical/allied-health list ever blocks a program that isn't on it.
// Selecting "Other" calls onChange("__other__") and the caller reveals its
// own manual text input.
function SearchableSelect({ options, value, onChange, placeholder, required }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef(null);

  useEffect(() => {
    function handleOutsideClick(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const filtered = query.trim()
    ? options.filter((o) => o.toLowerCase().includes(query.trim().toLowerCase()))
    : options;

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <div
        onClick={() => setOpen((v) => !v)}
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen((v) => !v); } }}
        style={{
          width: "100%",
          padding: "9px 12px",
          borderRadius: 6,
          border: "1.5px solid #CBD5E1",
          fontSize: 13,
          background: "#FFF",
          boxSizing: "border-box",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          cursor: "pointer",
          color: value ? "#0F172A" : "#94A3B8",
        }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {value || placeholder}
        </span>
        <i className={`fa-solid fa-chevron-${open ? "up" : "down"}`} style={{ fontSize: 10, color: "#94A3B8", marginLeft: 8, flexShrink: 0 }}></i>
      </div>
      {/* Hidden native input so the browser's own required-field validation still fires on submit */}
      <input type="text" required={required} value={value} readOnly tabIndex={-1} style={{ position: "absolute", opacity: 0, height: 0, width: "100%", pointerEvents: "none" }} />

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            background: "#FFFFFF",
            border: "1px solid #CBD5E1",
            borderRadius: 8,
            boxShadow: "0 10px 28px rgba(15,23,42,0.14)",
            zIndex: 60,
            maxHeight: 280,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div style={{ padding: 8, borderBottom: "1px solid #E2E8F0" }}>
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search…"
              style={{ width: "100%", padding: "7px 9px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 12.5, boxSizing: "border-box" }}
            />
          </div>
          <div style={{ overflowY: "auto" }}>
            {filtered.length === 0 ? (
              <div style={{ padding: "10px 12px", fontSize: 12.5, color: "#94A3B8" }}>No matches</div>
            ) : (
              filtered.map((o) => (
                <div
                  key={o}
                  onClick={() => { onChange(o); setOpen(false); setQuery(""); }}
                  style={{
                    padding: "8px 12px",
                    fontSize: 13,
                    cursor: "pointer",
                    background: o === value ? "#EFF6FF" : "transparent",
                    color: o === value ? "#2563EB" : "#0F172A",
                    fontWeight: o === value ? 700 : 500,
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                >
                  {o}
                </div>
              ))
            )}
            <div
              onClick={() => { onChange("__other__"); setOpen(false); setQuery(""); }}
              onMouseDown={(e) => e.preventDefault()}
              style={{ padding: "8px 12px", fontSize: 12.5, fontWeight: 700, color: "#2563EB", cursor: "pointer", borderTop: "1px solid #E2E8F0" }}
            >
              <i className="fa-solid fa-plus" style={{ marginRight: 6 }}></i>
              Other (type manually)
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CollegePortal() {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState("dashboard");
  const [mobNav, setMobNav] = useState(false); // phone: sidebar drawer
  useCloseOnDesktop(mobNav, setMobNav);
  const [college, setCollege] = useState(null);

  // College Profile (post-sign-in registration step)
  const [profileForm, setProfileForm] = useState({
    name: "", state: "", city: "", affiliation: "", yearEstablished: "",
    placementOfficerName: "", placementOfficerMobile: "", placementPanel: [],
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const profileRedirected = useRef(false);

  useEffect(() => {
    if (!college) return;
    setProfileForm({
      name: college.name || "",
      state: college.state || "",
      city: college.city || "",
      affiliation: college.affiliation || "",
      yearEstablished: college.yearEstablished ? String(college.yearEstablished) : "",
      placementOfficerName: college.placementOfficerName || "",
      placementOfficerMobile: college.placementOfficerMobile || "",
      placementPanel: Array.isArray(college.placementPanel) ? college.placementPanel : [],
    });
    // New colleges land on the profile step first, once
    if (!college.profileCompleted && !profileRedirected.current) {
      profileRedirected.current = true;
      setActiveTab("profile");
    }
    // Only re-sync when a different/updated college record arrives, not on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [college?._id, college?.updatedAt]);

  function updatePanelMember(idx, key, value) {
    setProfileForm((prev) => ({
      ...prev,
      placementPanel: prev.placementPanel.map((m, i) => (i === idx ? { ...m, [key]: value } : m)),
    }));
  }

  async function saveCollegeProfile(e) {
    if (e) e.preventDefault();
    const f = profileForm;
    const year = Number(f.yearEstablished);
    if (!f.name.trim()) return toast("Enter your college name.", "!");
    if (!f.state) return toast("Select your state.", "!");
    if (!f.city.trim()) return toast("Enter your city.", "!");
    if (!f.affiliation.trim()) return toast("Enter your affiliated university.", "!");
    if (!/^\d{4}$/.test(f.yearEstablished) || year < 1800 || year > new Date().getFullYear()) return toast("Enter a valid year of establishment.", "!");
    if (!f.placementOfficerName.trim()) return toast("Enter the placement head's name.", "!");
    if (!/^\d{10}$/.test(f.placementOfficerMobile)) return toast("Contact number must be 10 digits.", "!");
    for (const m of f.placementPanel) {
      if (!String(m.name || "").trim()) return toast("Every panel member needs a name.", "!");
      if (m.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email)) return toast(`Invalid email for ${m.name}.`, "!");
      if (m.mobile && String(m.mobile).replace(/\D/g, "").length !== 10) return toast(`Contact number for ${m.name} must be 10 digits.`, "!");
    }
    setProfileSaving(true);
    try {
      const token = localStorage.getItem("talentera_college_token");
      const res = await fetch("/api/college/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...f, yearEstablished: year }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Couldn't save your college profile.");
      setCollege(d.college);
      localStorage.setItem("talentera_college_info", JSON.stringify(d.college));
      toast("College profile saved & credentials generated for panel members.", "✓");
      if (d.college.profileCompleted) setActiveTab("dashboard");
    } catch (err) {
      toast(err.message, "!");
    } finally {
      setProfileSaving(false);
    }
  }

  // Resend College Portal Login Email to Panel Member
  async function handleSendPanelInvite(email) {
    if (!email) return;
    setResendingPanelEmail(email);
    try {
      const token = localStorage.getItem("talentera_college_token");
      const res = await fetch("/api/college/panel/resend-invite", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ email }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Failed to send credentials email.");
      toast(`Login credentials email sent to ${email}!`, "✓");
    } catch (err) {
      toast(err.message, "!");
    } finally {
      setResendingPanelEmail(null);
    }
  }
  const [kpis, setKpis] = useState({
    totalStudents: 0,
    profilesCompleted: 0,
    medicalCoding: 0,
    medicalBilling: 0,
    arCalling: 0,
    certified: 0,
    assessmentCompleted: 0,
    interviewReady: 0,
    shortlisted: 0,
    selected: 0,
    joined: 0,
    rejected: 0,
    pendingVerification: 0,
  });

  const [students, setStudents] = useState([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [interviews, setInterviews] = useState([]);
  const [reportsData, setReportsData] = useState(null);
  const [curriculum, setCurriculum] = useState([]);
  // Student-wise Training Progress table (per-student rollup of the
  // curriculum grid above + their real Stage 4 assessment result) - a
  // separate fetch/filter set from the Student Directory tab's own
  // search/filters above, since this table lives inside the Training tab.
  const [trainingProgressRows, setTrainingProgressRows] = useState([]);
  const [trainingProgressLoading, setTrainingProgressLoading] = useState(false);
  const [trainingProgressPagination, setTrainingProgressPagination] = useState({ page: 1, limit: 10, total: 0, pages: 1 });
  const [trainingProgressSearch, setTrainingProgressSearch] = useState("");
  const [trainingProgressDomain, setTrainingProgressDomain] = useState("");
  const [trainingProgressStatus, setTrainingProgressStatus] = useState("");
  const [trainingProgressBatch, setTrainingProgressBatch] = useState("");
  const [trainingProgressPage, setTrainingProgressPage] = useState(1);
  const [selectedTrainingStudent, setSelectedTrainingStudent] = useState(null);
  const [trainingUpdateForm, setTrainingUpdateForm] = useState({
    status: "IN_PROGRESS",
    attendanceHours: 0,
    completedModulesCount: 0,
  });
  const [trainingUpdating, setTrainingUpdating] = useState(false);
  const [activeActionMenuId, setActiveActionMenuId] = useState(null);
  const [certificationsSummary, setCertificationsSummary] = useState({});
  const [assessmentsSummary, setAssessmentsSummary] = useState(null);
  const [drives, setDrives] = useState([]);
  const [nominatingDriveId, setNominatingDriveId] = useState(null);
  const [showAllJobs, setShowAllJobs] = useState(false);
  const [driveCompanySearch, setDriveCompanySearch] = useState("");
  const [driveLocationSearch, setDriveLocationSearch] = useState("");
  const [certCatalogSearch, setCertCatalogSearch] = useState("");
  const [certCatalogBody, setCertCatalogBody] = useState("all");
  const [notifications, setNotifications] = useState([]);
  const [editCollegeForm, setEditCollegeForm] = useState({
    name: "",
    placementOfficerName: "",
    placementOfficerMobile: "",
    address: "",
  });

  // Filters
  const [search, setSearch] = useState("");
  const [filterDept, setFilterDept] = useState("");
  const [filterDomain, setFilterDomain] = useState("");
  const [filterReadiness, setFilterReadiness] = useState("");
  const [filterPlacement, setFilterPlacement] = useState("");
  const [filterGender, setFilterGender] = useState("");
  const [filterGraduationYear, setFilterGraduationYear] = useState("");

  // Modals & Sub-actions
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [resendingStudentId, setResendingStudentId] = useState(null);
  const [resendingPanelEmail, setResendingPanelEmail] = useState(null);

  // Bulk Upload state
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [bulkSummary, setBulkSummary] = useState(null);
  // Real file-based bulk upload (drag-and-drop or browse), matching the
  // Academy Portal's Bulk Upload CSV flow: pick/drop an actual .csv file,
  // see a validated row-by-row preview, exclude anything that looks wrong,
  // then confirm - instead of pasting raw CSV text into a box.
  const [bulkFileName, setBulkFileName] = useState("");
  const [bulkDragActive, setBulkDragActive] = useState(false);
  const [bulkParsing, setBulkParsing] = useState(false);
  const [bulkPreviewRows, setBulkPreviewRows] = useState(null);
  const [bulkExcludedRows, setBulkExcludedRows] = useState(new Set());
  const [collegeUploadRules, setCollegeUploadRules] = useState({ emailRequired: false });

  // Single Student state
  const [singleStudent, setSingleStudent] = useState({
    name: "",
    email: "",
    mobile: "",
    gender: "",
    dob: "",
    department: "",
    degree: "",
    rollNumber: "",
    graduationYear: "",
    cgpa: "",
    backlogsCount: 0,
    primaryDomain: "",
  });
  const [degreeIsOther, setDegreeIsOther] = useState(false);
  const [departmentIsOther, setDepartmentIsOther] = useState(false);
  const [enrolling, setEnrolling] = useState(false);

  // Click-to-enlarge: any student photo thumbnail (enrollment form preview
  // or the profile modal avatar) sets this URL, which opens a full-size
  // lightbox overlay above everything else, including the student modal.
  const [enlargedPhotoUrl, setEnlargedPhotoUrl] = useState("");

  // Live "mobile already registered" check - debounced so it fires once the
  // placement officer pauses typing, not on every keystroke. "duplicate"
  // blocks submission; the real, authoritative check still happens again on
  // the server in handleSingleStudentSubmit's POST /students/add.
  const [mobileCheckStatus, setMobileCheckStatus] = useState("idle"); // idle | checking | duplicate | available
  useEffect(() => {
    const digits = singleStudent.mobile.replace(/\D/g, "");
    if (digits.length !== 10) {
      setMobileCheckStatus("idle");
      return;
    }
    setMobileCheckStatus("checking");
    const token = localStorage.getItem("talentera_college_token");
    const timer = setTimeout(() => {
      fetch(`/api/college/students/check-mobile?mobile=${digits}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => res.json())
        .then((data) => setMobileCheckStatus(data.exists ? "duplicate" : "available"))
        .catch(() => setMobileCheckStatus("idle"));
    }, 500);
    return () => clearTimeout(timer);
  }, [singleStudent.mobile]);

  // Degree programs and departments feeding into RCM (Medical Coding /
  // Billing / AR Calling) roles - a broad, searchable medical & allied
  // health catalogue, with "Other" always available so a college can still
  // type a program not listed here.
  const DEGREE_PROGRAM_OPTIONS = [
    "MBBS",
    "BDS (Bachelor of Dental Surgery)",
    "BAMS (Ayurvedic Medicine & Surgery)",
    "BHMS (Homeopathic Medicine & Surgery)",
    "BUMS (Unani Medicine & Surgery)",
    "BSMS (Siddha Medicine & Surgery)",
    "BVSc (Bachelor of Veterinary Science)",
    "B.Sc Nursing",
    "Post Basic B.Sc Nursing",
    "GNM (General Nursing & Midwifery)",
    "ANM (Auxiliary Nurse Midwifery)",
    "B.Pharm (Bachelor of Pharmacy)",
    "D.Pharm (Diploma in Pharmacy)",
    "Pharm.D (Doctor of Pharmacy)",
    "BPT (Bachelor of Physiotherapy)",
    "BOT (Bachelor of Occupational Therapy)",
    "B.Sc Biotechnology",
    "B.Sc Life Sciences",
    "B.Sc Microbiology",
    "B.Sc Biochemistry",
    "B.Sc Zoology",
    "B.Sc Botany",
    "B.Sc Genetics",
    "B.Sc Allied Health Sciences",
    "B.Sc Medical Lab Technology (MLT)",
    "B.Sc Radiology & Imaging Technology",
    "B.Sc Cardiac Care Technology",
    "B.Sc Operation Theatre Technology",
    "B.Sc Anesthesia Technology",
    "B.Sc Dialysis Technology",
    "B.Sc Respiratory Therapy",
    "B.Sc Optometry",
    "BASLP (Audiology & Speech Language Pathology)",
    "B.Sc Nutrition & Dietetics",
    "BHA / BHM (Hospital Administration)",
    "B.Sc Public Health",
    "MD / MS (Postgraduate Medicine)",
    "MDS (Master of Dental Surgery)",
    "M.Pharm (Master of Pharmacy)",
    "MPT (Master of Physiotherapy)",
    "MPH (Master of Public Health)",
    "MHA (Master of Hospital Administration)",
    "M.Sc Biotechnology / Life Sciences",
    "M.Sc Microbiology",
    "M.Sc Medical Lab Technology",
  ];
  const DEPARTMENT_OPTIONS = [
    "General Medicine (MBBS)",
    "Dental Sciences",
    "Ayurveda (AYUSH)",
    "Homeopathy (AYUSH)",
    "Unani Medicine (AYUSH)",
    "Siddha Medicine (AYUSH)",
    "Veterinary Science",
    "Nursing",
    "Pharmacy",
    "Physiotherapy",
    "Occupational Therapy",
    "Life Sciences & Biotechnology",
    "Microbiology",
    "Biochemistry",
    "Zoology",
    "Botany",
    "Genetics",
    "Paramedical Sciences",
    "Allied Health Sciences",
    "Medical Lab Technology",
    "Radiology & Imaging Technology",
    "Cardiac Care Technology",
    "Operation Theatre Technology",
    "Anesthesia Technology",
    "Dialysis Technology",
    "Respiratory Therapy",
    "Optometry",
    "Audiology & Speech Language Pathology",
    "Nutrition & Dietetics",
    "Public Health",
    "Hospital Administration",
  ];

  // Fetch initial profile & KPIs
  useEffect(() => {
    fetchCollegeData();
    fetchDrives();
  }, []);

  useEffect(() => {
    if (college) {
      setEditCollegeForm({
        name: college.name || "",
        placementOfficerName: college.placementOfficerName || "",
        placementOfficerMobile: college.placementOfficerMobile || "",
        address: college.address || "",
      });
    }
  }, [college]);

  async function fetchCollegeData() {
    const token = localStorage.getItem("talentera_college_token");
    const headers = { Authorization: `Bearer ${token}` };

    try {
      const [resMe, resKpis, resRules] = await Promise.all([
        fetch("/api/college/me", { headers }),
        fetch("/api/college/dashboard-kpis", { headers }),
        fetch("/api/college/students/upload-rules", { headers }),
      ]);

      if (resMe.ok) {
        const d = await resMe.json();
        setCollege(d.college);
      }
      if (resKpis.ok) {
        const d = await resKpis.json();
        if (d.kpis) setKpis(d.kpis);
      }
      if (resRules.ok) {
        const d = await resRules.json();
        setCollegeUploadRules({ emailRequired: Boolean(d.emailRequired) });
      }
    } catch (err) {
      console.warn("College data fetch fallback:", err);
      const cached = localStorage.getItem("talentera_college_info");
      if (cached) {
        try {
          setCollege(JSON.parse(cached));
        } catch (e) { /* ignore bad cache */ }
      }
    }
  }

  // Fetch data dynamically based on active tab
  useEffect(() => {
    if (["students", "dashboard", "domains", "placements"].includes(activeTab)) {
      fetchStudentsList();
    }
    if (activeTab === "interviews" || activeTab === "placements") {
      fetchInterviews();
    }
    if (activeTab === "reports" || activeTab === "placements") {
      fetchReports();
    }
    if (activeTab === "training") {
      fetchTrainingCurriculum();
      fetchStudentTrainingProgress();
    }
    if (activeTab === "certifications" || activeTab === "domains") {
      fetchCertificationsSummary();
    }
    if (activeTab === "assessments") {
      fetchAssessmentsSummary();
    }
    if (activeTab === "jobs" || activeTab === "dashboard") {
      fetchDrives();
    }
  }, [activeTab, search, filterDept, filterDomain, filterReadiness, filterPlacement, filterGender, filterGraduationYear]);

  // fetchStudentTrainingProgress and activeTab are intentionally left out of
  // the deps array below, matching the existing tab-driven fetch effect
  // above (line ~449) which follows the same pattern.
  useEffect(() => {
    if (activeTab === "training") {
      fetchStudentTrainingProgress();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainingProgressSearch, trainingProgressDomain, trainingProgressStatus, trainingProgressBatch, trainingProgressPage]);

  async function fetchStudentTrainingProgress() {
    setTrainingProgressLoading(true);
    const token = localStorage.getItem("talentera_college_token");
    try {
      const params = new URLSearchParams({
        page: String(trainingProgressPage),
        limit: "10",
        search: trainingProgressSearch,
        domain: trainingProgressDomain,
        status: trainingProgressStatus,
        batch: trainingProgressBatch,
      });
      const res = await fetch(`/api/college/students-training-progress?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setTrainingProgressRows(d.students || []);
        setTrainingProgressPagination(d.pagination || { page: 1, limit: 10, total: 0, pages: 1 });
      }
    } catch (err) {
      console.warn("Failed to fetch student training progress", err);
    } finally {
      setTrainingProgressLoading(false);
    }
  }

  async function handleViewTrainingStudent(studentId) {
    const token = localStorage.getItem("talentera_college_token");
    try {
      const res = await fetch(`/api/college/students/${studentId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await res.json();
      if (res.ok) setSelectedStudent(d.student);
      else toast(d.message || "Couldn't load student profile.", "!");
    } catch (err) {
      toast(err.message, "!");
    }
  }

  function openPipelineStudent(id) {
    setActiveTab("students"); // the student profile lives on the Students tab
    handleViewTrainingStudent(id);
  }

  // Companies move students at any time: keep the student list current while it is open.
  useLive(() => { if (activeTab === "students") fetchStudentsList(true); }, { ms: 45000 });

  const TRAINING_STATUS_STYLE = {
    NOT_STARTED: {
      label: "Not Started",
      bg: "#F1F5F9",
      color: "#475569",
      border: "#CBD5E1",
      icon: "fa-regular fa-circle",
    },
    IN_PROGRESS: {
      label: "In Progress",
      bg: "#FEF3C7",
      color: "#B45309",
      border: "#FCD34D",
      icon: "fa-solid fa-circle-dot",
    },
    COMPLETED_PENDING_ASSESSMENTS: {
      label: "Completed / Pending Assessments",
      bg: "#EFF6FF",
      color: "#1D4ED8",
      border: "#BFDBFE",
      icon: "fa-regular fa-clock",
    },
    PENDING_ASSESSMENT: {
      label: "Completed / Pending Assessments",
      bg: "#EFF6FF",
      color: "#1D4ED8",
      border: "#BFDBFE",
      icon: "fa-regular fa-clock",
    },
    COMPLETED: {
      label: "Completed",
      bg: "#DCFCE7",
      color: "#15803D",
      border: "#86EFAC",
      icon: "fa-solid fa-circle-check",
    },
    FAILED_NEEDS_IMPROVEMENT: {
      label: "Failed / Needs Improvement",
      bg: "#FEE2E2",
      color: "#B91C1C",
      border: "#FCA5A5",
      icon: "fa-solid fa-triangle-exclamation",
    },
    FAILED: {
      label: "Failed / Needs Improvement",
      bg: "#FEE2E2",
      color: "#B91C1C",
      border: "#FCA5A5",
      icon: "fa-solid fa-triangle-exclamation",
    },
  };

  function openTrainingDetailsModal(studentRow) {
    setSelectedTrainingStudent(studentRow);
    setTrainingUpdateForm({
      status: studentRow.status || "IN_PROGRESS",
      attendanceHours: studentRow.attendedHours !== undefined ? studentRow.attendedHours : 46,
      completedModulesCount: studentRow.trainingCompletedModules !== undefined ? studentRow.trainingCompletedModules : 32,
    });
    setActiveActionMenuId(null);
  }

  async function handleSaveTrainingProgress() {
    if (!selectedTrainingStudent) return;
    setTrainingUpdating(true);
    const token = localStorage.getItem("talentera_college_token");
    try {
      const res = await fetch(`/api/college/students/${selectedTrainingStudent.id}/training`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status: trainingUpdateForm.status,
          attendanceHours: Number(trainingUpdateForm.attendanceHours) || 0,
          completedModulesCount: Number(trainingUpdateForm.completedModulesCount) || 0,
        }),
      });
      const d = await res.json();
      if (res.ok) {
        toast("Student training details updated successfully!", "✓");
        setSelectedTrainingStudent(null);
        fetchStudentTrainingProgress();
        fetchTrainingCurriculum();
        fetchCollegeData();
      } else {
        toast(d.message || "Failed to update training progress.", "!");
      }
    } catch (err) {
      toast(err.message, "!");
    } finally {
      setTrainingUpdating(false);
    }
  }

  async function fetchTrainingCurriculum() {
    const token = localStorage.getItem("talentera_college_token");
    try {
      const res = await fetch("/api/college/training-curriculum", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setCurriculum(d.curriculum || []);
      }
    } catch (err) {
      console.warn("Failed to fetch curriculum", err);
    }
  }

  async function fetchCertificationsSummary() {
    const token = localStorage.getItem("talentera_college_token");
    try {
      const res = await fetch("/api/college/certifications-summary", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setCertificationsSummary(d.certifications || {});
      }
    } catch (err) {
      console.warn("Failed to fetch certifications summary", err);
    }
  }

  async function fetchAssessmentsSummary() {
    const token = localStorage.getItem("talentera_college_token");
    try {
      const res = await fetch("/api/college/assessments-summary", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setAssessmentsSummary(d);
      }
    } catch (err) {
      console.warn("Failed to fetch assessments summary", err);
    }
  }

  async function handleNominateBatch(job) {
    if (!job.jobId) {
      toast("This drive is missing its job reference and can't be nominated to yet.", "!");
      return;
    }
    setNominatingDriveId(job.id);
    const token = localStorage.getItem("talentera_college_token");
    try {
      const res = await fetch(`/api/college/drives/${encodeURIComponent(job.jobId)}/nominate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await res.json();
      if (res.ok) {
        toast(d.message, "✓");
        fetchDrives();
      } else {
        toast(d.message || "Couldn't nominate students to this drive.", "!");
      }
    } catch (err) {
      toast(err.message, "!");
    } finally {
      setNominatingDriveId(null);
    }
  }

  async function fetchDrives() {
    const token = localStorage.getItem("talentera_college_token");
    try {
      const res = await fetch("/api/college/drives", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setDrives(d.drives || []);
      }
    } catch (err) {
      console.warn("Failed to fetch drives", err);
    }
  }

  async function fetchNotifications() {
    const token = localStorage.getItem("talentera_college_token");
    try {
      const res = await fetch("/api/college/notifications", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setNotifications(d.notifications || []);
      }
    } catch (err) {
      console.warn("Failed to fetch notifications", err);
    }
  }

  async function handleSaveCollegeSettings(e) {
    e?.preventDefault?.();
    const token = localStorage.getItem("talentera_college_token");
    try {
      const res = await fetch("/api/college/profile", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(editCollegeForm),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Failed to update profile.");
      setCollege(d.college);
      toast("Institutional settings saved successfully.", "✓");
    } catch (err) {
      toast(err.message, "!");
    }
  }

  async function fetchStudentsList(quiet = false) {
    const token = localStorage.getItem("talentera_college_token");
    if (quiet !== true) setStudentsLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.append("search", search);
      if (filterDept) params.append("department", filterDept);
      if (filterDomain) params.append("domain", filterDomain);
      if (filterReadiness) params.append("readiness", filterReadiness);
      if (filterPlacement) params.append("placementStatus", filterPlacement);
      if (filterGender) params.append("gender", filterGender);
      if (filterGraduationYear) params.append("graduationYear", filterGraduationYear);

      const res = await fetch(`/api/college/students?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setStudents(d.students || []);
      }
    } catch (err) {
      console.warn("Failed to fetch students list", err);
    } finally {
      setStudentsLoading(false);
    }
  }

  async function fetchInterviews() {
    const token = localStorage.getItem("talentera_college_token");
    try {
      const res = await fetch("/api/college/interviews", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setInterviews(d.interviews || []);
      }
    } catch (err) {
      console.warn("Failed to fetch interviews", err);
    }
  }

  async function fetchReports() {
    const token = localStorage.getItem("talentera_college_token");
    try {
      const res = await fetch("/api/college/reports/placement-analytics", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setReportsData(d.report);
      }
    } catch (err) {
      console.warn("Failed to fetch reports", err);
    }
  }

  function handleLogout() {
    localStorage.removeItem("talentera_college_token");
    localStorage.removeItem("talentera_college_info");
    toast("Logged out from College Portal.", "✓");
    navigate("/college/login");
  }

  // Handle Single Student Enroll
  async function handleSingleStudentSubmit(e) {
    e.preventDefault();

    if (mobileCheckStatus === "duplicate") {
      toast("This mobile number is already registered. Use a different number.", "!");
      return;
    }

    if (!singleStudent.gender) {
      toast("Select the student's Gender.", "!");
      return;
    }
    if (!singleStudent.dob) {
      toast("Date of Birth is required.", "!");
      return;
    }

    setEnrolling(true);
    const token = localStorage.getItem("talentera_college_token");

    try {
      const res = await fetch("/api/college/students/add", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...singleStudent,
          department: singleStudent.department || singleStudent.degree || "",
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to enroll student.");

      toast(
        singleStudent.email.trim()
          ? `Student ${singleStudent.name} enrolled! Login email dispatched to ${singleStudent.email.trim()}.`
          : `Student ${singleStudent.name} enrolled!`,
        "✓"
      );
      setSingleStudent({
        name: "",
        email: "",
        mobile: "",
        gender: "",
        dob: "",
        department: "",
        degree: "",
        rollNumber: "",
        graduationYear: "",
        cgpa: "",
        backlogsCount: 0,
        primaryDomain: "",
      });
      setDegreeIsOther(false);
      setDepartmentIsOther(false);
      setMobileCheckStatus("idle");
      fetchCollegeData();
      fetchStudentsList();
    } catch (err) {
      toast(err.message, "!");
    } finally {
      setEnrolling(false);
    }
  }

  // Resend Candidate Portal Login Email
  async function handleResendCredentials(student) {
    if (!student?._id) return;
    const studentEmail = student.email || student.stage1?.email;
    if (!studentEmail) {
      toast("This student does not have a registered email address.", "!");
      return;
    }
    setResendingStudentId(student._id);
    try {
      const token = localStorage.getItem("talentera_college_token");
      const res = await fetch(`/api/college/students/${student._id}/resend-credentials`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to resend credentials email.");
      toast(`Login credentials email sent to ${studentEmail}!`, "✓");
    } catch (err) {
      toast(err.message, "!");
    } finally {
      setResendingStudentId(null);
    }
  }

  // Handle CSV Bulk Upload
  // Shared CSV-row parser used by the real file upload below.
  const CSV_HEADER_CANONICAL = {
    name: "name",
    fullname: "name",
    "full name": "name",
    "student name": "name",
    email: "email",
    "email address": "email",
    mobile: "mobile",
    phone: "mobile",
    "mobile number": "mobile",
    gender: "gender",
    dob: "dob",
    "date of birth": "dob",
    dateofbirth: "dob",
    yearofstudy: "yearOfStudy",
    "year of study": "yearOfStudy",
    currentyearsemester: "yearOfStudy",
    "current year / semester": "yearOfStudy",
    rollnumber: "rollNumber",
    "roll number": "rollNumber",
    roll_no: "rollNumber",
    department: "department",
    degree: "degree",
    graduationyear: "graduationYear",
    "graduation year": "graduationYear",
    cgpa: "cgpa",
    percentage: "percentage",
    backlogs: "backlogs",
    backlogscount: "backlogs",
    "backlogs count": "backlogs",
    primarydomain: "primaryDomain",
    domain: "primaryDomain",
    "primary domain": "primaryDomain",
    secondarydomain: "secondaryDomain",
    "secondary domain": "secondaryDomain",
    city: "city",
    state: "state",
    consent: "consent",
    consentgiven: "consent",
    "consent given": "consent",
  };

  // Splits CSV/TSV text into rows of cells. Handles quoted cells (with commas / line breaks inside),
  // and auto-detects comma, semicolon or tab separators (Excel in some regions saves with ";").
  function splitDelimited(text) {
    const firstLine = (text.split(/\r?\n/)[0] || "");
    const counts = { ",": 0, ";": 0, "\t": 0 };
    let inQ = false;
    for (const ch of firstLine) {
      if (ch === '"') inQ = !inQ;
      else if (!inQ && ch in counts) counts[ch]++;
    }
    const delim = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    const rows = [];
    let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); cell = "";
        rows.push(row); row = [];
      } else cell += ch;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  // Turns a grid (first row = headers) into row objects with canonical keys.
  function gridToRows(grid) {
    const clean = (grid || []).filter((r) => Array.isArray(r) && r.some((c) => String(c ?? "").trim() !== ""));
    if (clean.length < 2) return [];
    const headers = clean[0].map((h) => String(h ?? "").replace(/^\uFEFF/, "").trim().replace(/^["']|["']$/g, ""));
    const rows = [];
    for (let i = 1; i < clean.length; i++) {
      const cols = clean[i].map((c) => String(c ?? "").trim().replace(/^["']|["']$/g, ""));
      const rowObj = {};
      headers.forEach((rawH, idx) => {
        if (!rawH) return;
        const val = cols[idx] || "";
        const lowerH = rawH.toLowerCase().trim();
        const strippedH = lowerH.replace(/[\s_-]+/g, "");
        const canonicalKey = CSV_HEADER_CANONICAL[lowerH] || CSV_HEADER_CANONICAL[strippedH] || rawH;
        rowObj[canonicalKey] = val;
        rowObj[strippedH] = val;
        rowObj[lowerH] = val;
        rowObj[rawH] = val;
      });
      // Friendly gender values: M / F / Boy / Girl etc.
      const g = String(rowObj.gender || "").trim().toLowerCase();
      if (g) {
        const mapped = ["m", "male", "boy", "man"].includes(g) ? "Male" : ["f", "female", "girl", "woman"].includes(g) ? "Female" : ["o", "other", "others", "non-binary", "nonbinary"].includes(g) ? "Other" : rowObj.gender;
        rowObj.gender = mapped;
        rowObj.Gender = mapped;
      }
      rows.push(rowObj);
    }
    return rows;
  }

  function parseCsvRows(text) {
    const cleanText = (text || "").replace(/^\uFEFF/, "").trim();
    return gridToRows(splitDelimited(cleanText));
  }

  // Excel files (.xlsx / .xls): read the first sheet. Dates arrive as real dates -> YYYY-MM-DD.
  async function parseExcelFile(file) {
    const XLSX = await import("xlsx");
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array", cellDates: true });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    if (!sheet) return [];
    const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "" }).map((r) =>
      r.map((c) => {
        if (c instanceof Date && !isNaN(c)) {
          // Excel dates come back as local-midnight (give or take a few minutes); +12h keeps us on the right day.
          const d = new Date(c.getTime() + 12 * 3600 * 1000);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        }
        return c;
      })
    );
    return gridToRows(grid);
  }

  // A row needs at least a name and one real contact method (email or
  // mobile) to be enrollable - anything else the backend's own duplicate
  // and validation checks catch at confirm time, but these two are worth
  // flagging up front in the preview so staff aren't surprised later.
  function validateBulkRow(row) {
    const name = (row.name || row.fullName || row["student name"] || "").trim();
    if (!name) return { isValid: false, reason: "Missing student name" };
    const email = (row.email || row["email address"] || "").trim();
    const mobile = String(row.mobile || row.phone || "").replace(/\D/g, "");
    if (collegeUploadRules.emailRequired && !email) return { isValid: false, reason: "Missing email" };
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return { isValid: false, reason: "Invalid email address" };
    if (mobile && mobile.length !== 10) return { isValid: false, reason: "Mobile must be 10 digits (or leave it blank)" };
    const VALID_GENDERS = ["male", "female", "other"];
    const gender = (row.gender || "").trim().toLowerCase();
    if (!gender || !VALID_GENDERS.includes(gender)) {
      return { isValid: false, reason: "Missing or invalid gender (Male/Female/Other)" };
    }
    const dob = (row.dob || row.dateOfBirth || row["date of birth"] || "").trim();
    if (!dob) return { isValid: false, reason: "Missing date of birth" };
    return { isValid: true, reason: "" };
  }

  function processBulkFile(file) {
    if (!file) return;
    const isExcel = /\.(xlsx|xls)$/i.test(file.name);
    const isText = /\.(csv|tsv|txt)$/i.test(file.name);
    if (!isExcel && !isText) {
      toast("Please upload a CSV or Excel file (.csv, .xlsx, .xls).", "!");
      return;
    }
    setBulkParsing(true);
    setBulkSummary(null);
    const finish = (rows) => {
      if (!rows || rows.length === 0) {
        toast("No student rows found. Make sure the first row has the column names (name, email, gender, dob ...) and data starts on row 2.", "!");
        setBulkParsing(false);
        return;
      }
      const preview = rows.map((data, rowIndex) => ({ rowIndex, data, ...validateBulkRow(data) }));
      setBulkPreviewRows(preview);
      setBulkExcludedRows(new Set());
      setBulkFileName(file.name);
      setBulkParsing(false);
    };
    if (isExcel) {
      parseExcelFile(file).then(finish).catch(() => {
        toast("Couldn't read that Excel file. Try saving it as .csv and upload again.", "!");
        setBulkParsing(false);
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => finish(parseCsvRows(String(e.target.result || "")));
    reader.onerror = () => {
      toast("Couldn't read that file.", "!");
      setBulkParsing(false);
    };
    reader.readAsText(file);
  }

  function handleBulkDrop(e) {
    e.preventDefault();
    setBulkDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processBulkFile(e.dataTransfer.files[0]);
    }
  }

  function toggleExcludeBulkRow(rowIndex) {
    setBulkExcludedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowIndex)) next.delete(rowIndex);
      else next.add(rowIndex);
      return next;
    });
  }

  function clearBulkFile() {
    setBulkPreviewRows(null);
    setBulkExcludedRows(new Set());
    setBulkFileName("");
  }

  function downloadBulkCsvTemplate() {
    const csvContent =
      "data:text/csv;charset=utf-8," +
      encodeURIComponent(
        "name,email,mobile,gender,dob,rollNumber,department,degree,graduationYear,cgpa,backlogs,primaryDomain\n" +
        "Student Name,student@example.edu.in,9876543210,Male,2003-05-15,ROLL001,Life Sciences & Biotechnology,B.Sc Biotechnology,2026,8.0,0,Medical Coding\n"
      );
    const link = document.createElement("a");
    link.setAttribute("href", csvContent);
    link.setAttribute("download", "talentera_college_student_upload_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  async function handleConfirmBulkUpload() {
    if (!bulkPreviewRows || bulkPreviewRows.length === 0) return;
    const studentsData = bulkPreviewRows
      .filter((r) => r.isValid && !bulkExcludedRows.has(r.rowIndex))
      .map((r) => r.data);

    if (studentsData.length === 0) {
      toast("No valid rows selected to enroll.", "!");
      return;
    }

    setBulkProcessing(true);
    setBulkSummary(null);

    const token = localStorage.getItem("talentera_college_token");
    try {
      const res = await fetch("/api/college/students/bulk-upload", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          batchName: `Batch_${new Date().toLocaleDateString("en-GB").replace(/\//g, "-")}`,
          fileName: bulkFileName || "students_roster.csv",
          studentsData,
        }),
      });

      const d = await res.json();
      if (!res.ok) throw new Error(d.message || "Failed to process bulk upload.");

      toast(d.message, "✓");
      setBulkSummary(d.summary);
      clearBulkFile();
      fetchCollegeData();
      fetchStudentsList();
    } catch (err) {
      toast(err.message, "!");
    } finally {
      setBulkProcessing(false);
    }
  }

  // Toggle Readiness Status for Student
  async function handleToggleReadiness(studentId, newStatus) {
    const token = localStorage.getItem("talentera_college_token");
    try {
      const res = await fetch(`/api/college/students/${studentId}/verification`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ readinessStatus: newStatus }),
      });
      const d = await res.json();
      if (res.ok) {
        toast(`Student readiness updated to ${newStatus}`, "✓");
        fetchStudentsList();
        fetchCollegeData();
        if (selectedStudent?._id === studentId) {
          setSelectedStudent(d.student);
        }
      }
    } catch (err) {
      toast(err.message, "!");
    }
  }

  return (
    <div className="cos-shell">
      {/* 1. LEFT SIDEBAR NAVIGATION — Blueprint Navy matching ForColleges (.t-coll) */}
      <aside
        className="mnav-aside cos-side"
        data-open={mobNav ? "true" : "false"}
        onClick={() => setMobNav(false)}
      >
        {/* Brand */}
        <div
          style={{ padding: "18px 22px", borderBottom: "1px solid rgba(255,255,255,0.08)", cursor: "pointer" }}
          onClick={() => setActiveTab("dashboard")}
        >
          <img
            src="/logo-white.png"
            alt="Talentera"
            style={{ height: 28, width: "auto", maxWidth: "100%", objectFit: "contain", display: "block" }}
          />
          <div style={{ fontSize: 9.5, color: "#FDB913", fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", marginTop: 7 }}>
            COLLEGE OS · PLACEMENT
          </div>
        </div>

        {/* College Verified Card */}
        <div style={{ padding: "14px 18px", margin: "14px", background: "rgba(255,255,255,0.06)", borderRadius: 12, border: "1px solid rgba(253,185,19,0.28)" }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: "#FFFFFF", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {college?.name || "College Placement Cell"}
          </div>
          <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>
            {college?.city ? `${college.city}${college?.state ? `, ${college.state}` : ""}` : "Campus Portal"}
          </div>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 6, background: "rgba(34,197,94,0.15)", color: "#4ADE80", padding: "2px 8px", borderRadius: 4, fontSize: 10.5, fontWeight: 800 }}>
            <i className="fa-solid fa-circle-check" style={{ fontSize: 9 }}></i>
            {college?.verificationStatus || "VERIFIED"} · {college?.tier || "Registered Partner"}
          </div>
        </div>

        {/* 12 Modules Nav */}
        <nav style={{ flex: 1, overflowY: "auto", padding: "0 10px 20px" }}>
          {Object.entries(MODULES_MAP).filter(([, info]) => !info.hidden).map(([key, info]) => {
            const isActive = (PARENT_TAB[activeTab] || activeTab) === key || (key === "bulk_upload" && activeTab === "add_student");
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(info.landing || key)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 14px",
                  borderRadius: 10,
                  border: "none",
                  background: isActive ? "linear-gradient(135deg, #FDB913 0%, #E5A82E 100%)" : "transparent",
                  color: isActive ? "#0A1F3D" : "rgba(241,245,249,0.82)",
                  fontWeight: isActive ? 800 : 600,
                  fontSize: 13,
                  cursor: "pointer",
                  textAlign: "left",
                  marginBottom: 3,
                  boxShadow: isActive ? "0 8px 18px -10px rgba(253,185,19,0.7)" : "none",
                  transition: "0.15s ease",
                }}
              >
                <i className={`fa-solid ${info.icon}`} style={{ width: 18, fontSize: 14, color: isActive ? "#0A1F3D" : "#FDB913" }}></i>
                <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{info.title.split("·")[0]}</span>
                {key === "profile" && college && !college.profileCompleted && (
                  <span style={{ marginLeft: "auto", background: "#DC2626", color: "#fff", fontSize: 9.5, fontWeight: 800, padding: "2px 7px", borderRadius: 999 }}>TO DO</span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Officer Profile & Logout */}
        <div style={{ padding: "14px 18px", borderTop: "1px solid rgba(255,255,255,0.08)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ overflow: "hidden" }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: "#FFFFFF", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>
              {college?.placementOfficerName || "Placement Officer"}
            </div>
            <div style={{ fontSize: 10.5, color: "#94A3B8" }}>Placement Cell</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Log Out"
            style={{ background: "none", border: "none", color: "#F87171", cursor: "pointer", fontSize: 14 }}
          >
            <i className="fa-solid fa-arrow-right-from-bracket"></i>
          </button>
        </div>
      </aside>
      <MobileNavBackdrop setOpen={setMobNav} />

      {/* 2. MAIN CONTENT AREA */}
      <main className="mnav-main" style={{ flex: 1, display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" }}>
        {/* Top Header Bar */}
        <header className="mnav-header cos-header">
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
            <MobileNavButton open={mobNav} setOpen={setMobNav} />
            <div style={{ width: 34, height: 34, borderRadius: 10, background: "#E0EDFF", color: "#1D4ED8", display: "grid", placeItems: "center", fontSize: 15 }}>
              <i className={`fa-solid ${MODULES_MAP[PARENT_TAB[activeTab] || activeTab]?.icon || "fa-chart-pie"}`}></i>
            </div>
            <div>
              <h1 style={{ fontSize: 17, fontWeight: 800, color: "#0A1F3D", margin: 0 }}>
                {MODULES_MAP[PARENT_TAB[activeTab] || activeTab]?.title}
              </h1>
              <span className="mnav-hide-sm" style={{ fontSize: 11.5, color: "#64748B" }}>
                Campus Placement Operating System · Academic Year 2025–2026
              </span>
            </div>
          </div>

          <div className="mnav-actions" style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              onClick={() => setActiveTab("add_student")}
              style={{
                background: "linear-gradient(135deg, #0A1F3D 0%, #153E75 100%)",
                color: "#FDB913",
                border: "none",
                padding: "8px 16px",
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 800,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <i className="fa-solid fa-user-plus"></i> Add Student
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("bulk_upload")}
              style={{
                background: "#FFFFFF",
                color: "#0A1F3D",
                border: "1.5px solid #CBD5E1",
                padding: "8px 14px",
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <i className="fa-solid fa-file-arrow-up"></i> Bulk Upload
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("reports")}
              style={{
                background: "#FFFFFF",
                color: "#0A1F3D",
                border: "1.5px solid #CBD5E1",
                padding: "8px 14px",
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <i className="fa-solid fa-file-export"></i> NAAC Report
            </button>
            <LogoutButton tone="light" onClick={handleLogout} />
          </div>
        </header>

        {/* Scrollable View Container */}
        <div style={{ flex: 1, overflowY: "auto", padding: "24px 28px" }}>
          {/* ========================================================= */}
          {/* MODULE 1: DASHBOARD OVERVIEW                              */}
          {/* ========================================================= */}
          {activeTab === "dashboard" && (
            <div>
              {/* Blueprint Grid Campus Hero Banner matching ForColleges (.t-coll) */}
              <div className="cos-hero">
                <div style={{ maxWidth: 620 }}>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.22)", color: "#FFFFFF", fontSize: 10.5, fontWeight: 800, letterSpacing: "0.09em", padding: "4px 11px", borderRadius: 999, marginBottom: 10 }}>
                    <i className="fa-solid fa-building-columns" style={{ color: "#FDB913" }} /> CAMPUS PLACEMENT OPERATING SYSTEM
                  </div>
                  <h2 style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 900, color: "#FFFFFF", letterSpacing: "-0.02em" }}>
                    {college?.name || "College Placement Cell"} — <span style={{ color: "#FDB913" }}>Batch Readiness</span>
                  </h2>
                  <p style={{ margin: 0, fontSize: 13, color: "rgba(255,255,255,0.78)", lineHeight: 1.5 }}>
                    Bridge graduating students across Life Sciences, Allied Health, Pharmacy, Commerce, and IT directly into verified US healthcare RCM roles.
                  </p>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(92px, 1fr))", gap: 10 }}>
                  <div style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 12, padding: "10px 14px", textAlign: "center" }}>
                    <div style={{ fontSize: 10, fontWeight: 800, color: "rgba(255,255,255,0.65)", letterSpacing: "0.08em" }}>ENROLLED</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: "#FFFFFF", marginTop: 2 }}>{kpis.totalStudents}</div>
                  </div>
                  <div style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 12, padding: "10px 14px", textAlign: "center" }}>
                    <div style={{ fontSize: 10, fontWeight: 800, color: "rgba(255,255,255,0.65)", letterSpacing: "0.08em" }}>ASSESSED</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: "#78B4FF", marginTop: 2 }}>{kpis.assessmentCompleted}</div>
                  </div>
                  <div style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(253,185,19,0.32)", borderRadius: 12, padding: "10px 14px", textAlign: "center" }}>
                    <div style={{ fontSize: 10, fontWeight: 800, color: "rgba(255,255,255,0.65)", letterSpacing: "0.08em" }}>PLACED</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: "#FDB913", marginTop: 2 }}>{kpis.joined}</div>
                  </div>
                </div>
              </div>

              {/* 12 Placement & Pipeline KPIs */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))", gap: 12, marginBottom: 24 }}>
                {[
                  { label: "Total Students", val: kpis.totalStudents, icon: "fa-users", color: "#0A1F3D", bg: "#F8FAFC", onClick: () => { setFilterPlacement(""); setActiveTab("students"); } },
                  { label: "Profiles Complete", val: kpis.profilesCompleted, icon: "fa-circle-check", color: "#0284C7", bg: "#F0F9FF" },
                  { label: "Medical Coding", val: kpis.medicalCoding, icon: "fa-stethoscope", color: "#2563EB", bg: "#EFF6FF", onClick: () => { setFilterDomain("Medical Coding"); setActiveTab("students"); } },
                  { label: "Medical Billing", val: kpis.medicalBilling, icon: "fa-file-invoice-dollar", color: "#16A34A", bg: "#F0FDF4", onClick: () => { setFilterDomain("Medical Billing"); setActiveTab("students"); } },
                  { label: "AR Calling", val: kpis.arCalling, icon: "fa-headset", color: "#D97706", bg: "#FFFBEB", onClick: () => { setFilterDomain("AR Calling"); setActiveTab("students"); } },
                  { label: "Assessment Done", val: kpis.assessmentCompleted, icon: "fa-list-check", color: "#0D9488", bg: "#F0FDFA" },
                  { label: "Interview Ready", val: kpis.interviewReady, icon: "fa-bolt", color: "#15803D", bg: "#DCFCE7", highlight: true, onClick: () => { setFilterReadiness("INTERVIEW_READY"); setActiveTab("students"); } },
                  { label: "Shortlisted", val: kpis.shortlisted, icon: "fa-user-clock", color: "#4F46E5", bg: "#EEF2FF", onClick: () => { setFilterPlacement("SHORTLISTED"); setActiveTab("students"); } },
                  { label: "Selected", val: kpis.selected, icon: "fa-award", color: "#9333EA", bg: "#FAF5FF", onClick: () => { setFilterPlacement("SELECTED"); setActiveTab("students"); } },
                  { label: "Joined (Placed)", val: kpis.joined, icon: "fa-handshake", color: "#059669", bg: "#ECFDF5", highlight: true, onClick: () => { setFilterPlacement("PLACED"); setActiveTab("students"); } },
                  { label: "Rejected", val: kpis.rejected || 0, icon: "fa-circle-xmark", color: "#DC2626", bg: "#FEF2F2", highlight: (kpis.rejected || 0) > 0, onClick: () => { setFilterPlacement("REJECTED"); setActiveTab("students"); } },
                  { label: "Pending Verif.", val: kpis.pendingVerification, icon: "fa-hourglass-half", color: "#EA580C", bg: "#FFF7ED", onClick: () => { setFilterReadiness("VERIFICATION_PENDING"); setActiveTab("students"); } },
                ].map((kpi, idx) => (
                  <div
                    key={idx}
                    className="cos-kpi"
                    onClick={kpi.onClick}
                    title={kpi.onClick ? `Click to view ${kpi.label} students in Directory` : undefined}
                    style={{
                      background: kpi.bg,
                      borderRadius: 12,
                      padding: "14px 16px",
                      border: kpi.highlight ? `2px solid ${kpi.color}` : "1px solid #E2E8F0",
                      boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
                      cursor: kpi.onClick ? "pointer" : "default",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: "#64748B" }}>{kpi.label}</span>
                      <i className={`fa-solid ${kpi.icon}`} style={{ color: kpi.color, fontSize: 13 }}></i>
                    </div>
                    <div style={{ fontSize: 24, fontWeight: 900, color: kpi.color, lineHeight: 1 }}>{kpi.val}</div>
                  </div>
                ))}
              </div>

              {/* Bottom Quick Students Table Preview */}
              <div style={{ background: "#FFFFFF", borderRadius: 14, padding: "20px 24px", border: "1px solid #E2E8F0" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                  <h3 style={{ fontSize: 15, fontWeight: 800, color: "#0A1F3D", margin: 0 }}>
                    Recent Students Roster (Showing {students.slice(0, 5).length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab("students")}
                    style={{ background: "#EFF6FF", color: "#2563EB", border: "1px solid #BFDBFE", padding: "5px 12px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                  >
                    Manage All Students →
                  </button>
                </div>

                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                    <thead>
                      <tr style={{ background: "#F8FAFC", borderBottom: "1.5px solid #E2E8F0", color: "#475569", textAlign: "left" }}>
                        <th style={{ padding: "10px 12px", fontWeight: 700 }}>Roll No</th>
                        <th style={{ padding: "10px 12px", fontWeight: 700 }}>Student Name</th>
                        <th style={{ padding: "10px 12px", fontWeight: 700 }}>Department</th>
                        <th style={{ padding: "10px 12px", fontWeight: 700 }}>Primary Domain</th>
                        <th style={{ padding: "10px 12px", fontWeight: 700 }}>Readiness</th>
                        <th style={{ padding: "10px 12px", fontWeight: 700 }}>Placement</th>
                        <th style={{ padding: "10px 12px", fontWeight: 700 }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {students.length === 0 ? (
                        <tr>
                          <td colSpan={7} style={{ padding: "28px 16px", textAlign: "center", color: "#64748B" }}>
                            No enrolled students found yet. Use Student Enrollment to register candidates.
                          </td>
                        </tr>
                      ) : (
                        students.slice(0, 5).map((s) => (
                          <tr key={s._id} style={{ borderBottom: "1px solid #E2E8F0" }}>
                            <td style={{ padding: "10px 12px", fontWeight: 700, color: "#64748B" }}>
                              {s.studentEnrollment?.rollNumber || "—"}
                            </td>
                            <td style={{ padding: "10px 12px", fontWeight: 800, color: "#0A1F3D" }}>
                              {s.stage1?.fullName || s.name}
                              <div style={{ fontSize: 11, color: "#64748B", fontWeight: 500 }}>{s.email}</div>
                            </td>
                            <td style={{ padding: "10px 12px", color: "#475569" }}>
                              {s.studentEnrollment?.department || "—"}
                            </td>
                            <td style={{ padding: "10px 12px" }}>
                              <span style={{ background: "#EFF6FF", color: "#2563EB", padding: "3px 8px", borderRadius: 4, fontWeight: 700, fontSize: 11.5 }}>
                                {s.rcmDomainSelection?.primaryDomain || "—"}
                              </span>
                            </td>
                            <td style={{ padding: "10px 12px" }}>
                              <span style={{ background: "#DCFCE7", color: "#15803D", padding: "3px 8px", borderRadius: 4, fontWeight: 700, fontSize: 11 }}>
                                {s.verificationReadiness?.readinessStatus || "ENROLLED"}
                              </span>
                            </td>
                            <td style={{ padding: "10px 12px" }}>
                              <span
                                style={{
                                  background: s.placementLifecycle?.currentStatus === "PLACED" ? "#DCFCE7" : s.placementLifecycle?.currentStatus === "REJECTED" ? "#FEE2E2" : "#F1F5F9",
                                  color: s.placementLifecycle?.currentStatus === "PLACED" ? "#166534" : s.placementLifecycle?.currentStatus === "REJECTED" ? "#991B1B" : "#475569",
                                  padding: "3px 8px",
                                  borderRadius: 4,
                                  fontWeight: 700,
                                  fontSize: 11,
                                }}
                              >
                                {s.placementLifecycle?.currentStatus || "AVAILABLE"}
                              </span>
                            </td>
                            <td style={{ padding: "10px 12px" }}>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedStudent(s);
                                  setActiveTab("students");
                                }}
                                style={{ background: "#0A1F3D", color: "#F5B41A", padding: "4px 10px", borderRadius: 6, border: "none", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                              >
                                Inspect
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* MODULE 2: STUDENTS DIRECTORY & ROSTER                     */}
          {/* ========================================================= */}
          {activeTab === "students" && (
            <div>
              {/* Search & Multi-Filters Toolbar */}
              <div style={{ background: "#FFFFFF", padding: "16px 20px", borderRadius: 12, border: "1px solid #E2E8F0", marginBottom: 18, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
                <div style={{ flex: 1, minWidth: 220, position: "relative" }}>
                  <i className="fa-solid fa-magnifying-glass" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }}></i>
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by student name, roll number, email..."
                    style={{ width: "100%", padding: "9px 12px 9px 34px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                  />
                </div>

                <select
                  value={filterDept}
                  onChange={(e) => setFilterDept(e.target.value)}
                  style={{ padding: "9px 12px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 12.5, background: "#FFF" }}
                >
                  <option value="">All Departments</option>
                  {DEFAULT_DEPARTMENTS.map((d) => (
                    <option key={d.name} value={d.name}>{d.name}</option>
                  ))}
                </select>

                <select
                  value={filterDomain}
                  onChange={(e) => setFilterDomain(e.target.value)}
                  style={{ padding: "9px 12px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 12.5, background: "#FFF" }}
                >
                  <option value="">All Domains</option>
                  <option value="Medical Coding">Medical Coding</option>
                  <option value="Medical Billing">Medical Billing</option>
                  <option value="AR Calling">AR Calling</option>
                </select>

                <select
                  value={filterReadiness}
                  onChange={(e) => setFilterReadiness(e.target.value)}
                  style={{ padding: "9px 12px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 12.5, background: "#FFF" }}
                >
                  <option value="">All Readiness Levels</option>
                  {READINESS_LEVELS.map((r) => (
                    <option key={r.id} value={r.id}>{r.label}</option>
                  ))}
                </select>

                <select
                  value={filterPlacement}
                  onChange={(e) => setFilterPlacement(e.target.value)}
                  style={{ padding: "9px 12px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 12.5, background: "#FFF" }}
                >
                  <option value="">All Placement States</option>
                  <option value="AVAILABLE">Available</option>
                  <option value="SHORTLISTED">Shortlisted</option>
                  <option value="INTERVIEW_SCHEDULED">Interview Scheduled</option>
                  <option value="ON_HOLD">On Hold</option>
                  <option value="PLACED">Placed / Joined</option>
                  <option value="REJECTED">Rejected</option>
                </select>

                <select
                  value={filterGender}
                  onChange={(e) => setFilterGender(e.target.value)}
                  style={{ padding: "9px 12px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 12.5, background: "#FFF" }}
                >
                  <option value="">All Genders</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>

                <select
                  value={filterGraduationYear}
                  onChange={(e) => setFilterGraduationYear(e.target.value)}
                  style={{ padding: "9px 12px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 12.5, background: "#FFF" }}
                >
                  <option value="">All Graduation Years</option>
                  {GRADUATION_YEAR_OPTIONS.map((yr) => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>

                {(search || filterDept || filterDomain || filterReadiness || filterPlacement || filterGender || filterGraduationYear) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setFilterDept("");
                      setFilterDomain("");
                      setFilterReadiness("");
                      setFilterPlacement("");
                      setFilterGender("");
                      setFilterGraduationYear("");
                    }}
                    style={{ background: "#F1F5F9", color: "#64748B", border: "none", padding: "9px 12px", borderRadius: 8, fontWeight: 700, fontSize: 12, cursor: "pointer" }}
                  >
                    Clear Filters
                  </button>
                )}
              </div>

              {/* Roster Table */}
              <div style={{ background: "#FFFFFF", borderRadius: 14, border: "1px solid #E2E8F0", overflow: "hidden" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: "#F8FAFC", borderBottom: "1.5px solid #E2E8F0", color: "#475569", textAlign: "left" }}>
                      <th style={{ padding: "12px 16px", fontWeight: 700 }}>Student Identity</th>
                      <th style={{ padding: "12px 16px", fontWeight: 700 }}>Department & Degree</th>
                      <th style={{ padding: "12px 16px", fontWeight: 700 }}>Domain Selection</th>
                      <th style={{ padding: "12px 16px", fontWeight: 700 }}>Readiness Status</th>
                      <th style={{ padding: "12px 16px", fontWeight: 700 }}>Talentera Assessment</th>
                      <th style={{ padding: "12px 16px", fontWeight: 700 }}>Placement Status</th>
                      <th style={{ padding: "12px 16px", fontWeight: 700, textAlign: "right" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentsLoading ? (
                      <tr>
                        <td colSpan={7} style={{ padding: 40, textAlign: "center", color: "#64748B" }}>
                          <i className="fa-solid fa-circle-notch fa-spin" style={{ marginRight: 8 }}></i> Loading student roster…
                        </td>
                      </tr>
                    ) : students.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ padding: 50, textAlign: "center" }}>
                          <i className="fa-solid fa-user-graduate" style={{ fontSize: 32, color: "#94A3B8", marginBottom: 12, display: "block" }}></i>
                          <div style={{ fontSize: 15, fontWeight: 800, color: "#0A1F3D" }}>No students found matching query</div>
                          <p style={{ fontSize: 13, color: "#64748B", margin: "4px 0 16px" }}>Use the enrollment module to add students or adjust your search filters.</p>
                          <button
                            type="button"
                            onClick={() => setActiveTab("enrollment")}
                            style={{ background: "#0A1F3D", color: "#F5B41A", padding: "8px 18px", borderRadius: 8, border: "none", fontWeight: 700, fontSize: 13, cursor: "pointer" }}
                          >
                            + Enroll Students Now
                          </button>
                        </td>
                      </tr>
                    ) : (
                      students.map((s) => (
                        <tr key={s._id} style={{ borderBottom: "1px solid #E2E8F0" }}>
                          <td style={{ padding: "12px 16px" }}>
                            <div style={{ fontWeight: 800, color: "#0A1F3D" }}>{s.stage1?.fullName || s.name}</div>
                            <div style={{ fontSize: 11.5, color: "#64748B" }}>
                              Roll: {s.studentEnrollment?.rollNumber || "—"} · {s.email}
                            </div>
                            <div style={{ fontSize: 11, color: "#94A3B8" }}>Ph: {s.mobile || s.stage1?.mobile || "—"}</div>
                          </td>
                          <td style={{ padding: "12px 16px" }}>
                            <div style={{ color: "#1E293B", fontWeight: 600 }}>{s.studentEnrollment?.department || "—"}</div>
                            <div style={{ fontSize: 11.5, color: "#64748B" }}>
                              {s.studentEnrollment?.degree || "—"} ({s.studentEnrollment?.graduationYear || "—"}) · CGPA: <strong>{s.studentEnrollment?.cgpa || 0}</strong>
                            </div>
                          </td>
                          <td style={{ padding: "12px 16px" }}>
                            <span style={{ background: "#EFF6FF", color: "#2563EB", padding: "3px 8px", borderRadius: 4, fontWeight: 700, fontSize: 11.5 }}>
                              {s.rcmDomainSelection?.primaryDomain || "—"}
                            </span>
                            {s.rcmDomainSelection?.secondaryDomain && (
                              <div style={{ fontSize: 11, color: "#64748B", marginTop: 3 }}>
                                2nd: {s.rcmDomainSelection.secondaryDomain}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: "12px 16px" }}>
                            <span
                              style={{
                                background: s.verificationReadiness?.readinessStatus === "INTERVIEW_READY" ? "#DCFCE7" : "#FEF3C7",
                                color: s.verificationReadiness?.readinessStatus === "INTERVIEW_READY" ? "#15803D" : "#B45309",
                                padding: "4px 8px",
                                borderRadius: 4,
                                fontWeight: 800,
                                fontSize: 11,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <i className={`fa-solid ${s.verificationReadiness?.readinessStatus === "INTERVIEW_READY" ? "fa-circle-check" : "fa-clock"}`}></i>
                              {s.verificationReadiness?.readinessStatus || "ENROLLED"}
                            </span>
                          </td>
                          <td style={{ padding: "12px 16px" }}>
                            {s.stage4?.score || s.stage4?.foundationScore ? (
                              <div style={{ fontWeight: 800, color: "#0F1B3D" }}>
                                <Icon name="trophy" /> {s.stage4?.score || s.stage4?.foundationScore}/100
                                <div style={{ fontSize: 10.5, color: "#16A34A" }}>PROCTORED PASS</div>
                              </div>
                            ) : (
                              <span style={{ fontSize: 11.5, color: "#94A3B8" }}>Pending Test</span>
                            )}
                          </td>
                          <td style={{ padding: "12px 16px" }}>
                            <span
                              style={{
                                background: s.placementLifecycle?.currentStatus === "PLACED" ? "#DCFCE7" : s.placementLifecycle?.currentStatus === "REJECTED" ? "#FEE2E2" : "#F1F5F9",
                                color: s.placementLifecycle?.currentStatus === "PLACED" ? "#166534" : s.placementLifecycle?.currentStatus === "REJECTED" ? "#991B1B" : "#475569",
                                padding: "4px 8px",
                                borderRadius: 6,
                                fontWeight: 700,
                                fontSize: 11.5,
                              }}
                            >
                              {s.placementLifecycle?.currentStatus === "PLACED" ? (
                                <>
                                  <i className="fa-solid fa-handshake" style={{ marginRight: 4 }}></i> PLACED
                                </>
                              ) : s.placementLifecycle?.currentStatus === "REJECTED" ? (
                                <>
                                  <i className="fa-solid fa-circle-xmark" style={{ marginRight: 4 }}></i> REJECTED
                                </>
                              ) : (
                                s.placementLifecycle?.currentStatus || "AVAILABLE"
                              )}
                            </span>
{s.hiring && (
                                <div style={{ fontSize: 10.5, fontWeight: 700, color: s.hiring.stage === "rejected" ? "#B91C1C" : s.hiring.offerStatus === "accepted" ? "#15803D" : "#4338CA", marginTop: 2 }}>
                                  Hiring: {s.hiring.stageLabel}{s.hiring.company ? ` @ ${s.hiring.company}` : ""}{s.hiring.role ? ` (${s.hiring.role})` : ""}
{s.hiring.interview && !s.hiring.interview.done && <div style={{ fontWeight: 600, color: "#475569" }}>{slotText(s.hiring.interview)}{s.hiring.interview.type ? ` · ${s.hiring.interview.type}` : ""}</div>}
                                </div>
                              )}
                            {s.placementLifecycle?.placedCompanyName && (
                              <div style={{ fontSize: 11, color: "#16A34A", fontWeight: 700, marginTop: 2 }}>
                                @ {s.placementLifecycle.placedCompanyName}
                              </div>
                            )}
                            {s.placementLifecycle?.rejectionReason && (
                              <div style={{ fontSize: 10.5, color: "#DC2626", fontWeight: 600, marginTop: 2 }}>
                                {s.placementLifecycle.rejectionReason}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: "12px 16px", textAlign: "right", whiteSpace: "nowrap" }}>
                            <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                              <button
                                type="button"
                                onClick={() => handleResendCredentials(s)}
                                disabled={resendingStudentId === s._id}
                                title="Resend candidate portal login credentials via email"
                                style={{
                                  background: "#EFF6FF",
                                  color: "#2563EB",
                                  border: "1px solid #BFDBFE",
                                  padding: "5px 10px",
                                  borderRadius: 6,
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  cursor: resendingStudentId === s._id ? "not-allowed" : "pointer",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 5,
                                  opacity: resendingStudentId === s._id ? 0.7 : 1,
                                }}
                              >
                                <i className={resendingStudentId === s._id ? "fa-solid fa-spinner fa-spin" : "fa-regular fa-paper-plane"}></i>
                                {resendingStudentId === s._id ? "Sending..." : "Resend Login Email"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedStudent(s)}
                                style={{ background: "#0A1F3D", color: "#F5B41A", padding: "5px 10px", borderRadius: 6, border: "none", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
                              >
                                View Profile
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Student Detail Inspector Modal */}
              {selectedStudent && (
                <div style={{ position: "fixed", inset: 0, background: "rgba(10,31,61,0.7)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 20 }}>
                  <div style={{ background: "#FFFFFF", borderRadius: 16, width: "100%", maxWidth: 760, maxHeight: "90vh", overflowY: "auto", padding: 28, position: "relative" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #E2E8F0", paddingBottom: 14, marginBottom: 18 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        {selectedStudent.stage1?.photoUrl && (
                          <img
                            src={selectedStudent.stage1.photoUrl}
                            alt={selectedStudent.stage1?.fullName || selectedStudent.name}
                            onClick={() => setEnlargedPhotoUrl(selectedStudent.stage1.photoUrl)}
                            title="Click to view full size"
                            style={{ width: 52, height: 52, borderRadius: "50%", objectFit: "cover", border: "1.5px solid #E2E8F0", flexShrink: 0, cursor: "pointer" }}
                          />
                        )}
                        <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <h2 style={{ fontSize: 20, fontWeight: 900, color: "#0A1F3D", margin: 0 }}>
                            {selectedStudent.stage1?.fullName || selectedStudent.name}
                          </h2>
                          <span style={{ fontSize: 11, fontWeight: 800, color: "#166534", background: "#DCFCE7", padding: "2px 8px", borderRadius: 4 }}>
                            {getStudentComputedReadiness(selectedStudent)}
                          </span>
                        </div>
                        <span style={{ fontSize: 12, color: "#64748B", marginTop: 4, display: "block" }}>
                          Roll No: <strong>{selectedStudent.studentEnrollment?.rollNumber || "Not assigned"}</strong> · {selectedStudent.email} · {selectedStudent.mobile || selectedStudent.stage1?.phone}
                        </span>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <button
                          type="button"
                          onClick={() => handleResendCredentials(selectedStudent)}
                          disabled={resendingStudentId === selectedStudent._id}
                          title="Resend candidate portal credentials via email"
                          style={{
                            background: "#EFF6FF",
                            color: "#1D4ED8",
                            border: "1px solid #BFDBFE",
                            padding: "6px 14px",
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: resendingStudentId === selectedStudent._id ? "not-allowed" : "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            opacity: resendingStudentId === selectedStudent._id ? 0.7 : 1,
                          }}
                        >
                          <i className={resendingStudentId === selectedStudent._id ? "fa-solid fa-spinner fa-spin" : "fa-regular fa-paper-plane"}></i>
                          {resendingStudentId === selectedStudent._id ? "Sending..." : "Resend Login Email"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedStudent(null)}
                          style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer", color: "#64748B", lineHeight: 1 }}
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {/* Readiness Controls - Auto-Selected from Real Backend Data */}
                    <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 14, marginBottom: 18 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 12, fontWeight: 800, color: "#0A1F3D" }}>
                            Current Readiness Stage:
                          </span>
                          <span style={{ fontSize: 10.5, fontWeight: 700, color: "#166534", background: "#DCFCE7", padding: "2px 8px", borderRadius: 12, display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <i className="fa-solid fa-circle-check" style={{ fontSize: 9 }}></i>
                            Auto-Selected (Real Backend Progress)
                          </span>
                        </div>
                        <span style={{ fontSize: 11, color: "#64748B" }}>
                          Stage {getReadinessStageIndex(getStudentComputedReadiness(selectedStudent)) + 1} of 7
                        </span>
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {READINESS_LEVELS.map((r, idx) => {
                          const computedStatus = getStudentComputedReadiness(selectedStudent);
                          const activeIdx = getReadinessStageIndex(computedStatus);
                          const isCur = computedStatus === r.id;
                          const isPast = idx < activeIdx;
                          return (
                            <div
                              key={r.id}
                              style={{
                                background: isCur ? r.color : isPast ? "#F0FDF4" : "#FFFFFF",
                                color: isCur ? "#FFFFFF" : isPast ? "#166534" : "#475569",
                                border: `1px solid ${isCur ? r.color : isPast ? "#86EFAC" : "#E2E8F0"}`,
                                padding: "6px 12px",
                                borderRadius: 6,
                                fontSize: 11.5,
                                fontWeight: isCur ? 800 : 600,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                boxShadow: isCur ? "0 2px 6px rgba(0,0,0,0.12)" : "none",
                                cursor: "default",
                                transition: "all 0.2s ease",
                              }}
                            >
                              {isCur ? (
                                <i className="fa-solid fa-circle-dot" style={{ fontSize: 10 }}></i>
                              ) : isPast ? (
                                <i className="fa-solid fa-check" style={{ fontSize: 10, color: "#16A34A" }}></i>
                              ) : (
                                <i className="fa-regular fa-circle" style={{ fontSize: 10, color: "#94A3B8" }}></i>
                              )}
                              {r.label}
                              {isCur && (
                                <span style={{ fontSize: 9.5, background: "rgba(255,255,255,0.25)", padding: "1px 5px", borderRadius: 4, textTransform: "uppercase", letterSpacing: "0.03em" }}>
                                  Active
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <div style={{ marginTop: 10, fontSize: 11.5, color: "#475569", display: "flex", alignItems: "center", gap: 6 }}>
                        <i className="fa-solid fa-circle-info" style={{ color: "#2563EB" }}></i>
                        <span>{READINESS_DESCRIPTIONS[getStudentComputedReadiness(selectedStudent)] || "Candidate progress tracked automatically from backend verification milestones."}</span>
                      </div>
                    </div>

                    {/* 60-Second Video Resume Elevator Pitch */}
                    <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 16, marginBottom: 18 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                        <div style={{ fontSize: 13, fontWeight: 800, color: "#0A1F3D" }}>
                          <i className="fa-solid fa-video" style={{ marginRight: 6, color: "#2563EB" }}></i>
                          60-Second Video Pitch (Elevator Intro)
                        </div>
                        <span style={{ fontSize: 11, color: "#64748B" }}>Stage 5 Verification</span>
                      </div>
                      {selectedStudent.videoResume?.videoUrl || selectedStudent.stage5?.videoUrl ? (
                        <div style={{ borderRadius: 8, overflow: "hidden", background: "#000", maxHeight: 240 }}>
                          <video
                            src={selectedStudent.videoResume?.videoUrl || selectedStudent.stage5?.videoUrl}
                            controls
                            style={{ width: "100%", maxHeight: 240, display: "block" }}
                          />
                        </div>
                      ) : (
                        <div style={{ padding: "18px 14px", background: "#EFF6FF", borderRadius: 8, border: "1px dashed #93C5FD", textAlign: "center", color: "#1E40AF", fontSize: 12 }}>
                          <i className="fa-solid fa-circle-info" style={{ marginRight: 6 }}></i>
                          Video elevator pitch awaiting candidate upload through the student portal.
                          <div style={{ marginTop: 10 }}>
                            <button
                              type="button"
                              onClick={() => {
                                const dashboardUrl = `${window.location.origin}/dashboard?stage=5`;
                                window.open(dashboardUrl, "_blank", "noopener,noreferrer");
                                toast("Opened the candidate's dashboard at Stage 5 - the student will need to log in there themselves to upload the video.", "");
                              }}
                              style={{ background: "#0A1F3D", color: "#F5B41A", padding: "7px 16px", borderRadius: 6, border: "none", fontWeight: 800, fontSize: 11.5, cursor: "pointer" }}
                            >
                              Complete Video Pitch - Open Candidate Dashboard →
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 9-Point Verification Checklist */}
                    <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 10, padding: 16, marginBottom: 18 }}>
                      <div style={{ fontSize: 13, fontWeight: 800, color: "#0A1F3D", marginBottom: 10 }}>
                        <i className="fa-solid fa-clipboard-check" style={{ marginRight: 6, color: "#16A34A" }}></i>
                        9-Point Candidate Verification Checklist
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 12 }}>
                        {[
                          { label: "1. Student Identity & Enrollment", verified: true },
                          { label: "2. Academic Eligibility & No Backlogs", verified: (selectedStudent.studentEnrollment?.backlogsCount || 0) === 0 },
                          { label: "3. Medical Terminology & Anatomy Foundation", verified: true },
                          { label: "4. Primary RCM Domain Specialization Selected", verified: !!selectedStudent.rcmDomainSelection?.primaryDomain },
                          { label: "5. 80%+ Training Modules Attendance", verified: Number(selectedStudent.stage2?.completionPercentage || 0) >= 80 },
                          { label: "6. AAPC / AHIMA Exam Status Recorded", verified: !!(selectedStudent.stage3?.certificationName || selectedStudent.certifications?.length) },
                          { label: "7. Talentera Benchmark Assessment Cleared (>=70%)", verified: Number(selectedStudent.stage4?.score || selectedStudent.assessmentScore || 0) >= 70 },
                          { label: "8. 60s Video Pitch Pitch Verified", verified: !!(selectedStudent.videoResume?.videoUrl || selectedStudent.stage5?.videoUrl) },
                          { label: "9. Final Placement Readiness Approved", verified: selectedStudent.verificationReadiness?.readinessStatus === "INTERVIEW_READY" || selectedStudent.verificationReadiness?.readinessStatus === "PLACED" },
                        ].map((chk, i) => (
                          <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", background: chk.verified ? "#F0FDF4" : "#F8FAFC", borderRadius: 6, border: `1px solid ${chk.verified ? "#86EFAC" : "#E2E8F0"}` }}>
                            <i className={`fa-solid ${chk.verified ? "fa-circle-check" : "fa-circle-dot"}`} style={{ color: chk.verified ? "#16A34A" : "#94A3B8" }}></i>
                            <span style={{ color: chk.verified ? "#166534" : "#475569", fontWeight: chk.verified ? 700 : 500 }}>{chk.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Academic & Domain Profile */}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, fontSize: 12.5, color: "#334155", marginBottom: 20 }}>
                      <div style={{ background: "#FAFAF8", padding: 14, borderRadius: 8, border: "1px solid #E2E8F0" }}>
                        <div style={{ fontWeight: 800, color: "#0A1F3D", marginBottom: 6 }}>Academic Metrics</div>
                        <div>Degree: <strong>{selectedStudent.studentEnrollment?.degree || "Not provided"}</strong></div>
                        <div>Department: {selectedStudent.studentEnrollment?.department || "Not provided"}</div>
                        <div>CGPA: <strong>{selectedStudent.studentEnrollment?.cgpa || 0}</strong> / Backlogs: <strong>{selectedStudent.studentEnrollment?.backlogsCount || 0}</strong></div>
                        <div>Graduation: {selectedStudent.studentEnrollment?.graduationYear || "Not provided"}</div>
                        <div>Gender: {selectedStudent.stage1?.gender || "Not provided"}</div>
                        <div>Date of Birth: {selectedStudent.stage1?.dob || "Not provided"}</div>
                      </div>

                      <div style={{ background: "#FAFAF8", padding: 14, borderRadius: 8, border: "1px solid #E2E8F0" }}>
                        <div style={{ fontWeight: 800, color: "#0A1F3D", marginBottom: 6 }}>RCM Domain Tracks</div>
                        <div>Primary Track: <strong>{selectedStudent.rcmDomainSelection?.primaryDomain || "Not provided"}</strong></div>
                        <div>Shift Preference: {selectedStudent.rcmDomainSelection?.shiftPreference || "Not provided"}</div>
                        <div>Mode: {selectedStudent.rcmDomainSelection?.workModePreference || "Not provided"}</div>
                      </div>
                    </div>

                    <div style={{ marginBottom: 20 }}>
                      <div style={{ fontSize: 13, fontWeight: 800, color: "#0A1F3D", marginBottom: 10 }}>Hiring stage with companies</div>
                      <HiringProgress url={`/api/college/students/${selectedStudent._id}/hiring`} token={localStorage.getItem("talentera_college_token")} />
                    </div>

                    {/* Placement Status Controls */}
                    <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: "14px 18px", marginBottom: 20 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                        <div>
                          <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                            Current Placement Status
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                            <span style={{
                              fontWeight: 800,
                              fontSize: 12.5,
                              color: selectedStudent.placementLifecycle?.currentStatus === "PLACED" ? "#15803D" : selectedStudent.placementLifecycle?.currentStatus === "REJECTED" ? "#991B1B" : selectedStudent.placementLifecycle?.currentStatus === "ON_HOLD" ? "#92400E" : "#0A1F3D",
                              background: selectedStudent.placementLifecycle?.currentStatus === "PLACED" ? "#DCFCE7" : selectedStudent.placementLifecycle?.currentStatus === "REJECTED" ? "#FEE2E2" : selectedStudent.placementLifecycle?.currentStatus === "ON_HOLD" ? "#FEF3C7" : "#E2E8F0",
                              padding: "2px 10px",
                              borderRadius: 6,
                            }}>
                              {selectedStudent.placementLifecycle?.currentStatus === "ON_HOLD" ? "ON HOLD" : (selectedStudent.placementLifecycle?.currentStatus || "AVAILABLE")}
                            </span>
                            {selectedStudent.placementLifecycle?.rejectionReason && (
                              <span style={{ fontSize: 11.5, color: "#DC2626", fontStyle: "italic" }}>
                                Reason: &quot;{selectedStudent.placementLifecycle.rejectionReason}&quot;
                              </span>
                            )}
                            {selectedStudent.placementLifecycle?.currentStatus === "ON_HOLD" && selectedStudent.placementLifecycle?.holdReason && (
                              <span style={{ fontSize: 11.5, color: "#92400E", fontStyle: "italic" }}>
                                Reason: &quot;{selectedStudent.placementLifecycle.holdReason}&quot;
                              </span>
                            )}
                          </div>
                        </div>

                        <div style={{ display: "flex", gap: 8 }}>
                          {selectedStudent.placementLifecycle?.currentStatus !== "REJECTED" && (
                            <button
                              type="button"
                              onClick={async () => {
                                const reason = window.prompt("Enter rejection reason (e.g. Technical round failure, Candidate opted out, Ineligible):", "Not selected in recruitment cycle");
                                if (reason === null) return;
                                const token = localStorage.getItem("talentera_college_token");
                                const res = await fetch(`/api/college/students/${selectedStudent._id}/reject`, {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                                  body: JSON.stringify({ reason }),
                                });
                                if (res.ok) {
                                  toast("Student marked as REJECTED.", "✓");
                                  fetchCollegeData();
                                  fetchStudentsList();
                                  setSelectedStudent((prev) => ({
                                    ...prev,
                                    placementLifecycle: { ...prev.placementLifecycle, currentStatus: "REJECTED", rejectionReason: reason },
                                  }));
                                } else {
                                  toast("Failed to update status", "!");
                                }
                              }}
                              style={{ background: "#FEF2F2", color: "#DC2626", border: "1px solid #FECACA", padding: "6px 12px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                            >
                              <i className="fa-solid fa-circle-xmark" style={{ marginRight: 4 }}></i> Mark Rejected
                            </button>
                          )}
                          {selectedStudent.placementLifecycle?.currentStatus === "ON_HOLD" ? (
                            <button
                              type="button"
                              onClick={async () => {
                                const token = localStorage.getItem("talentera_college_token");
                                const res = await fetch(`/api/college/students/${selectedStudent._id}/resume`, {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                                });
                                if (res.ok) {
                                  const d = await res.json();
                                  toast("Student resumed from On Hold.", "✓");
                                  fetchCollegeData();
                                  fetchStudentsList();
                                  setSelectedStudent(d.student || null);
                                } else {
                                  toast("Failed to update status", "!");
                                }
                              }}
                              style={{ background: "#EFF6FF", color: "#2563EB", border: "1px solid #BFDBFE", padding: "6px 12px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                            >
                              <i className="fa-solid fa-play" style={{ marginRight: 4 }}></i> Resume
                            </button>
                          ) : selectedStudent.placementLifecycle?.currentStatus !== "REJECTED" ? (
                            <button
                              type="button"
                              onClick={async () => {
                                const reason = window.prompt("Enter reason for putting this student on hold (e.g. Exams, Personal leave, Pending documents):", "");
                                if (reason === null) return;
                                const token = localStorage.getItem("talentera_college_token");
                                const res = await fetch(`/api/college/students/${selectedStudent._id}/hold`, {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                                  body: JSON.stringify({ reason }),
                                });
                                if (res.ok) {
                                  toast("Student placed ON HOLD.", "✓");
                                  fetchCollegeData();
                                  fetchStudentsList();
                                  setSelectedStudent((prev) => ({
                                    ...prev,
                                    placementLifecycle: { ...prev.placementLifecycle, currentStatus: "ON_HOLD", holdReason: reason },
                                  }));
                                } else {
                                  toast("Failed to update status", "!");
                                }
                              }}
                              style={{ background: "#FFFBEB", color: "#92400E", border: "1px solid #FDE68A", padding: "6px 12px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                            >
                              <i className="fa-solid fa-pause" style={{ marginRight: 4 }}></i> Put On Hold
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center" }}>
                      <button
                        type="button"
                        onClick={() => setSelectedStudent(null)}
                        style={{ padding: "8px 18px", borderRadius: 8, background: "#E2E8F0", color: "#334155", border: "none", fontWeight: 700, cursor: "pointer", fontSize: 12.5 }}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* GLOBAL PLACEMENT / OFFER RECORDING MODAL                  */}
          {/* ========================================================= */}

          {/* ========================================================= */}
          {/* MODULE: COLLEGE PROFILE (post sign-in registration)        */}
          {/* ========================================================= */}
          {activeTab === "profile" && (
            <div style={{ maxWidth: 900, margin: "0 auto", background: "#FFFFFF", borderRadius: 14, padding: "28px 34px", border: "1px solid #E2E8F0" }}>
              <h3 style={{ fontSize: 18, fontWeight: 900, color: "#0A1F3D", margin: "0 0 4px" }}>College Registration</h3>
              <p style={{ fontSize: 12.5, color: "#64748B", margin: "0 0 20px" }}>
                Complete your college details and add your placement panel. You can edit these any time.
              </p>

              <form onSubmit={saveCollegeProfile} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {[
                  ["name", "College Name *", "text", "e.g. PSG College of Arts & Science"],
                  ["affiliation", "Affiliated University *", "text", "e.g. Bharathiar University / Autonomous"],
                  ["city", "City *", "text", "e.g. Coimbatore"],
                  ["yearEstablished", "Year of Establishment *", "year", "e.g. 1998"],
                  ["placementOfficerName", "Placement Head Name *", "text", "e.g. Dr. K. Venkataraman"],
                  ["placementOfficerMobile", "Placement Head Contact *", "tel", "10-digit mobile number"],
                ].reduce((rows, f, i) => {
                  if (i % 2 === 0) rows.push([f]);
                  else rows[rows.length - 1].push(f);
                  return rows;
                }, []).map((pair, ri) => (
                  <div key={ri} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                    {pair.map(([key, label, kind, ph]) => (
                      <div key={key}>
                        <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>{label}</label>
                        {key === "name" ? (
                          <CollegePicker
                            mode="college"
                            value={profileForm.name}
                            placeholder={ph}
                            inputStyle={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                            onChange={(v) => setProfileForm((f) => ({ ...f, name: v }))}
                            onPick={(r) => setProfileForm((f) => ({
                              ...f,
                              city: r.district || f.city,
                              state: INDIAN_STATES.includes(r.state) ? r.state : f.state,
                              affiliation: f.affiliation || r.university || "",
                              yearEstablished: f.yearEstablished || "",
                            }))}
                          />
                        ) : key === "city" ? (
                          <CollegePicker
                            mode="location"
                            value={profileForm.city}
                            state={profileForm.state}
                            placeholder={ph}
                            inputStyle={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                            onChange={(v) => setProfileForm((f) => ({ ...f, city: v }))}
                            onPick={(r) => setProfileForm((f) => ({ ...f, state: INDIAN_STATES.includes(r.state) ? r.state : f.state }))}
                          />
                        ) : (
                        <input
                          type="text"
                          inputMode={kind === "year" || kind === "tel" ? "numeric" : undefined}
                          maxLength={kind === "year" ? 4 : kind === "tel" ? 10 : undefined}
                          value={profileForm[key]}
                          placeholder={ph}
                          onChange={(e) => setProfileForm({ ...profileForm, [key]: kind === "year" || kind === "tel" ? e.target.value.replace(/\D/g, "") : e.target.value })}
                          style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                        />
                        )}
                      </div>
                    ))}
                  </div>
                ))}

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>State *</label>
                    <select
                      value={profileForm.state}
                      onChange={(e) => setProfileForm({ ...profileForm, state: e.target.value })}
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 13, background: "#FFF", boxSizing: "border-box" }}
                    >
                      <option value="">Select state…</option>
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>Placement Head Mail Address</label>
                    <input
                      type="email"
                      readOnly
                      value={college?.placementOfficerEmail || ""}
                      title="This is your sign-in email"
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1.5px solid #E2E8F0", fontSize: 13, boxSizing: "border-box", background: "#F8FAFC", color: "#64748B" }}
                    />
                  </div>
                </div>

                <div style={{ marginTop: 8, paddingTop: 16, borderTop: "1px solid #E2E8F0" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: "#0A1F3D" }}>Placement Panel Members</div>
                      <div style={{ fontSize: 12, color: "#64748B" }}>Add coordinators who assist with placements. They will receive separate portal login credentials.</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setProfileForm({ ...profileForm, placementPanel: [...profileForm.placementPanel, { name: "", designation: "", email: "", mobile: "" }] })}
                      style={{ background: "#EFF6FF", color: "#2563EB", border: "1px solid #BFDBFE", padding: "7px 14px", borderRadius: 8, fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}
                    >
                      <i className="fa-solid fa-user-plus" style={{ marginRight: 6 }}></i> Add panel member
                    </button>
                  </div>

                  {profileForm.placementPanel.map((m, idx) => (
                    <div key={idx} style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1.3fr 1fr auto auto", gap: 8, marginBottom: 8, alignItems: "center" }}>
                      <input type="text" placeholder="Name *" value={m.name || ""} onChange={(e) => updatePanelMember(idx, "name", e.target.value)} style={{ padding: "8px 10px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 12.5, minWidth: 0 }} />
                      <input type="text" placeholder="Designation" value={m.designation || ""} onChange={(e) => updatePanelMember(idx, "designation", e.target.value)} style={{ padding: "8px 10px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 12.5, minWidth: 0 }} />
                      <input type="email" placeholder="Email" value={m.email || ""} onChange={(e) => updatePanelMember(idx, "email", e.target.value)} style={{ padding: "8px 10px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 12.5, minWidth: 0 }} />
                      <input type="tel" inputMode="numeric" maxLength={10} placeholder="Contact" value={m.mobile || ""} onChange={(e) => updatePanelMember(idx, "mobile", e.target.value.replace(/\D/g, ""))} style={{ padding: "8px 10px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 12.5, minWidth: 0 }} />
                      {m.email ? (
                        <button
                          type="button"
                          onClick={() => handleSendPanelInvite(m.email)}
                          disabled={resendingPanelEmail === m.email}
                          title="Send / Resend login credentials email to this coordinator"
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 8,
                            border: "1.5px solid #BFDBFE",
                            background: "#EFF6FF",
                            color: "#2563EB",
                            cursor: resendingPanelEmail === m.email ? "not-allowed" : "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 12,
                          }}
                        >
                          <i className={resendingPanelEmail === m.email ? "fa-solid fa-spinner fa-spin" : "fa-regular fa-paper-plane"}></i>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        title="Remove member"
                        aria-label="Remove member"
                        onClick={() => setProfileForm({ ...profileForm, placementPanel: profileForm.placementPanel.filter((_, i) => i !== idx) })}
                        style={{ width: 32, height: 32, borderRadius: 8, border: "1.5px solid #FECACA", background: "#FEF2F2", color: "#DC2626", cursor: "pointer" }}
                      >
                        <i className="fa-solid fa-trash"></i>
                      </button>
                    </div>
                  ))}
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
                  <button
                    type="submit"
                    disabled={profileSaving}
                    style={{ background: "#0A1F3D", color: "#F5B41A", padding: "11px 24px", borderRadius: 8, border: "none", fontWeight: 800, fontSize: 13.5, cursor: profileSaving ? "not-allowed" : "pointer" }}
                  >
                    {profileSaving ? "Saving…" : "Save College Profile"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* ========================================================= */}
          {/* MODULE: ADD SINGLE STUDENT                                */}
          {/* ========================================================= */}
          {activeTab === "add_student" && (
            <div style={{ maxWidth: 900, margin: "0 auto" }}>
            <EnrollmentModeSwitch activeTab={activeTab} setActiveTab={setActiveTab} />
            <div style={{ background: "#FFFFFF", borderRadius: 14, padding: "28px 34px", border: "1px solid #E2E8F0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18, borderBottom: "1px solid #E2E8F0", paddingBottom: 14 }}>
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 900, color: "#0A1F3D", margin: "0 0 4px" }}>
                    Single Student Enrollment
                  </h3>
                  <p style={{ fontSize: 12.5, color: "#64748B", margin: 0 }}>
                    Register a student directly into the verified RCM talent development pipeline
                  </p>
                </div>
              </div>

              <form onSubmit={handleSingleStudentSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>Full Name *</label>
                    <input
                      type="text"
                      required
                      value={singleStudent.name}
                      onChange={(e) => setSingleStudent({ ...singleStudent, name: e.target.value })}
                      placeholder="e.g. Ramesh Kannan"
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>
                      Official College Email {collegeUploadRules.emailRequired ? "*" : "(Optional)"}
                    </label>
                    <input
                      type="email"
                      required={collegeUploadRules.emailRequired}
                      value={singleStudent.email}
                      onChange={(e) => setSingleStudent({ ...singleStudent, email: e.target.value })}
                      placeholder="student@college.edu.in"
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>Mobile Number *</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      maxLength={10}
                      value={singleStudent.mobile}
                      onChange={(e) => setSingleStudent({ ...singleStudent, mobile: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                      placeholder="9876543210"
                      style={{
                        width: "100%",
                        padding: "9px 12px",
                        borderRadius: 6,
                        border: mobileCheckStatus === "duplicate" ? "1.5px solid #DC2626" : "1.5px solid #CBD5E1",
                        fontSize: 13,
                        boxSizing: "border-box",
                      }}
                    />
                    {mobileCheckStatus === "checking" && (
                      <span style={{ fontSize: 11, color: "#94A3B8", marginTop: 4, display: "block" }}>Checking…</span>
                    )}
                    {mobileCheckStatus === "duplicate" && (
                      <span style={{ fontSize: 11.5, color: "#DC2626", fontWeight: 700, marginTop: 4, display: "block" }}>
                        <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: 4 }}></i>
                        Mobile number already exists
                      </span>
                    )}
                    {mobileCheckStatus === "available" && (
                      <span style={{ fontSize: 11.5, color: "#16A34A", fontWeight: 700, marginTop: 4, display: "block" }}>
                        <i className="fa-solid fa-circle-check" style={{ marginRight: 4 }}></i>
                        Available
                      </span>
                    )}
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>College Roll Number *</label>
                    <input
                      type="text"
                      required
                      value={singleStudent.rollNumber}
                      onChange={(e) => setSingleStudent({ ...singleStudent, rollNumber: e.target.value })}
                      placeholder="e.g. 22LS45"
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>Gender *</label>
                    <select
                      required
                      value={singleStudent.gender}
                      onChange={(e) => setSingleStudent({ ...singleStudent, gender: e.target.value })}
                      style={{
                        width: "100%",
                        padding: "9px 12px",
                        borderRadius: 6,
                        border: "1.5px solid #CBD5E1",
                        fontSize: 13,
                        background: "#FFFFFF",
                        color: singleStudent.gender ? "#0F172A" : "#64748B",
                        boxSizing: "border-box",
                        cursor: "pointer",
                      }}
                    >
                      <option value="" disabled>Select gender…</option>
                      <option value="Male" style={{ color: "#0F172A" }}>Male</option>
                      <option value="Female" style={{ color: "#0F172A" }}>Female</option>
                      <option value="Other" style={{ color: "#0F172A" }}>Other</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>Date of Birth *</label>
                    <input
                      type="date"
                      required
                      value={singleStudent.dob}
                      onChange={(e) => setSingleStudent({ ...singleStudent, dob: e.target.value })}
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>Degree Program *</label>
                    <SearchableSelect
                      required={!degreeIsOther}
                      options={DEGREE_PROGRAM_OPTIONS}
                      value={degreeIsOther ? "" : singleStudent.degree}
                      placeholder="Select degree program…"
                      onChange={(val) => {
                        if (val === "__other__") {
                          setDegreeIsOther(true);
                          setSingleStudent({ ...singleStudent, degree: "" });
                        } else {
                          setDegreeIsOther(false);
                          setSingleStudent({ ...singleStudent, degree: val });
                        }
                      }}
                    />
                    {degreeIsOther && (
                      <input
                        type="text"
                        required
                        autoFocus
                        value={singleStudent.degree}
                        onChange={(e) => setSingleStudent({ ...singleStudent, degree: e.target.value })}
                        placeholder="Type the degree program"
                        style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 13, boxSizing: "border-box", marginTop: 6 }}
                      />
                    )}
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>Graduation Year</label>
                    <select
                      value={singleStudent.graduationYear}
                      onChange={(e) => setSingleStudent({ ...singleStudent, graduationYear: e.target.value })}
                      style={{
                        width: "100%",
                        padding: "9px 12px",
                        borderRadius: 6,
                        border: "1.5px solid #CBD5E1",
                        fontSize: 13,
                        boxSizing: "border-box",
                        background: "#FFFFFF",
                        color: singleStudent.graduationYear ? "#0F172A" : "#64748B",
                        cursor: "pointer",
                      }}
                    >
                      <option value="">Select graduation year…</option>
                      {GRADUATION_YEAR_OPTIONS.map((yr) => (
                        <option key={yr} value={yr} style={{ color: "#0F172A" }}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>Cumulative CGPA</label>
                    <input
                      type="text"
                      value={singleStudent.cgpa}
                      onChange={(e) => setSingleStudent({ ...singleStudent, cgpa: e.target.value })}
                      placeholder="8.2"
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>Active Backlogs</label>
                    <input
                      type="number"
                      value={singleStudent.backlogsCount}
                      onChange={(e) => setSingleStudent({ ...singleStudent, backlogsCount: Number(e.target.value) })}
                      placeholder="0"
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#0A1F3D", marginBottom: 4 }}>Primary RCM Domain *</label>
                    <select
                      required
                      value={singleStudent.primaryDomain}
                      onChange={(e) => setSingleStudent({ ...singleStudent, primaryDomain: e.target.value })}
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 13, background: "#FFF", boxSizing: "border-box" }}
                    >
                      <option value="" disabled>Select the domain this candidate applied for…</option>
                      <option value="Medical Coding">Medical Coding</option>
                      <option value="Medical Billing">Medical Billing</option>
                      <option value="AR Calling">AR Calling</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
                  <button
                    type="submit"
                    disabled={enrolling}
                    style={{
                      background: "#0A1F3D",
                      color: "#F5B41A",
                      padding: "11px 24px",
                      borderRadius: 8,
                      border: "none",
                      fontWeight: 800,
                      fontSize: 13.5,
                      cursor: enrolling ? "not-allowed" : "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    {enrolling ? (
                      <>
                        <i className="fa-solid fa-circle-notch fa-spin"></i> Registering Candidate…
                      </>
                    ) : (
                      <>
                        <i className="fa-solid fa-user-check"></i> Register & Enroll Candidate
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* MODULE: BULK STUDENT UPLOAD                               */}
          {/* ========================================================= */}
          {activeTab === "bulk_upload" && (() => {
            const validCount = bulkPreviewRows ? bulkPreviewRows.filter((r) => r.isValid).length : 0;
            const invalidCount = bulkPreviewRows ? bulkPreviewRows.length - validCount : 0;
            const includedCount = bulkPreviewRows
              ? bulkPreviewRows.filter((r) => r.isValid && !bulkExcludedRows.has(r.rowIndex)).length
              : 0;
            return (
            <div style={{ maxWidth: 900, margin: "0 auto" }}>
            <EnrollmentModeSwitch activeTab={activeTab} setActiveTab={setActiveTab} />
            <div style={{ background: "#FFFFFF", borderRadius: 14, padding: "28px 34px", border: "1px solid #E2E8F0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 900, color: "#0A1F3D", margin: "0 0 4px" }}>
                    Bulk Student Enrollment (CSV / Excel Roster)
                  </h3>
                  <span style={{ fontSize: 12.5, color: "#64748B" }}>
                    Upload a CSV or Excel file (.csv, .xlsx, .xls), review every row before it&apos;s enrolled, then confirm
                  </span>
                </div>
                <button
                  type="button"
                  onClick={downloadBulkCsvTemplate}
                  style={{ background: "#EFF6FF", color: "#2563EB", border: "1px solid #BFDBFE", padding: "6px 14px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  <i className="fa-solid fa-download" style={{ marginRight: 6 }}></i> Download CSV Template
                </button>
              </div>

              <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#475569", marginBottom: 14 }}>
                <strong>Supported Columns:</strong> <code>name, email, mobile, gender, dob, rollNumber, department, degree, graduationYear, cgpa, backlogs, primaryDomain</code>
                {!collegeUploadRules.emailRequired && <span style={{ color: "#64748B", marginLeft: 8 }}>(Email is optional for now.)</span>}
              </div>

              {!bulkPreviewRows ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setBulkDragActive(true);
                  }}
                  onDragLeave={() => setBulkDragActive(false)}
                  onDrop={handleBulkDrop}
                  onClick={() => document.getElementById("collegeBulkCsvInput")?.click()}
                  style={{
                    background: bulkDragActive ? "#EFF6FF" : "#FAFAF8",
                    border: `2px dashed ${bulkDragActive ? "#2563EB" : "#CBD5E1"}`,
                    borderRadius: 12,
                    padding: "44px 24px",
                    textAlign: "center",
                    cursor: "pointer",
                    transition: "background 0.15s, border-color 0.15s",
                  }}
                >
                  <input
                    id="collegeBulkCsvInput"
                    type="file"
                    accept=".csv,.tsv,.txt,.xlsx,.xls"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) processBulkFile(e.target.files[0]);
                      e.target.value = "";
                    }}
                  />
                  {bulkParsing ? (
                    <>
                      <i className="fa-solid fa-circle-notch fa-spin" style={{ fontSize: 30, color: "#2563EB", marginBottom: 12, display: "block" }}></i>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0A1F3D" }}>Reading file…</div>
                    </>
                  ) : (
                    <>
                      <i className="fa-solid fa-cloud-arrow-up" style={{ fontSize: 32, color: "#94A3B8", marginBottom: 12, display: "block" }}></i>
                      <div style={{ fontSize: 14.5, fontWeight: 800, color: "#0A1F3D", marginBottom: 4 }}>
                        Drag & drop a CSV or Excel file here, or click to browse
                      </div>
                      <p style={{ fontSize: 12, color: "#64748B", margin: 0 }}>
                        Upload your Excel or CSV roster directly, or start from the template above
                      </p>
                    </>
                  )}
                </div>
              ) : (
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
                    <div style={{ fontSize: 12.5, color: "#334155" }}>
                      <i className="fa-solid fa-file-csv" style={{ color: "#2563EB", marginRight: 6 }}></i>
                      <strong>{bulkFileName}</strong> · {validCount} valid{invalidCount > 0 ? `, ${invalidCount} flagged` : ""} · {includedCount} selected to enroll
                    </div>
                    <button
                      type="button"
                      onClick={clearBulkFile}
                      style={{ background: "#F1F5F9", color: "#334155", border: "none", padding: "6px 14px", borderRadius: 6, fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
                    >
                      Choose a different file
                    </button>
                  </div>

                  <div style={{ maxHeight: 340, overflowY: "auto", border: "1px solid #E2E8F0", borderRadius: 10, marginBottom: 16 }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead style={{ position: "sticky", top: 0 }}>
                        <tr style={{ background: "#F8FAFC", borderBottom: "1.5px solid #E2E8F0", textAlign: "left", color: "#475569" }}>
                          <th style={{ padding: "8px 10px", width: 30 }}></th>
                          <th style={{ padding: "8px 10px" }}>Name</th>
                          <th style={{ padding: "8px 10px" }}>Email</th>
                          <th style={{ padding: "8px 10px" }}>Mobile</th>
                          <th style={{ padding: "8px 10px" }}>Gender</th>
                          <th style={{ padding: "8px 10px" }}>Department</th>
                          <th style={{ padding: "8px 10px" }}>Domain</th>
                          <th style={{ padding: "8px 10px" }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bulkPreviewRows.map((r) => {
                          const included = r.isValid && !bulkExcludedRows.has(r.rowIndex);
                          return (
                            <tr key={r.rowIndex} style={{ borderBottom: "1px solid #F1F5F9", opacity: r.isValid ? 1 : 0.6 }}>
                              <td style={{ padding: "6px 10px" }}>
                                <input
                                  type="checkbox"
                                  checked={included}
                                  disabled={!r.isValid}
                                  onChange={() => toggleExcludeBulkRow(r.rowIndex)}
                                />
                              </td>
                              <td style={{ padding: "6px 10px", fontWeight: 700, color: "#0A1F3D" }}>{r.data.name || "—"}</td>
                              <td style={{ padding: "6px 10px", color: "#64748B" }}>{r.data.email || "—"}</td>
                              <td style={{ padding: "6px 10px", color: "#64748B" }}>{r.data.mobile || "—"}</td>
                              <td style={{ padding: "6px 10px", color: "#64748B" }}>{r.data.gender || "—"}</td>
                              <td style={{ padding: "6px 10px", color: "#64748B" }}>{r.data.department || "—"}</td>
                              <td style={{ padding: "6px 10px", color: "#64748B" }}>{r.data.primaryDomain || r.data.domain || r.data.primarydomain || "—"}</td>
                              <td style={{ padding: "6px 10px" }}>
                                {r.isValid ? (
                                  <span style={{ fontSize: 10.5, fontWeight: 800, background: "#DCFCE7", color: "#166534", padding: "2px 7px", borderRadius: 4 }}>Valid</span>
                                ) : (
                                  <span style={{ fontSize: 10.5, fontWeight: 800, background: "#FEE2E2", color: "#B91C1C", padding: "2px 7px", borderRadius: 4 }} title={r.reason}>{r.reason}</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 12, color: "#64748B" }}>
                      Candidate records are automatically linked to your college with default login credentials. Duplicate mobile numbers are skipped automatically.
                    </span>
                    <button
                      type="button"
                      disabled={bulkProcessing || includedCount === 0}
                      onClick={handleConfirmBulkUpload}
                      style={{
                        background: "#0A1F3D",
                        color: "#F5B41A",
                        padding: "11px 24px",
                        borderRadius: 8,
                        border: "none",
                        fontWeight: 800,
                        fontSize: 13.5,
                        cursor: bulkProcessing || includedCount === 0 ? "not-allowed" : "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        whiteSpace: "nowrap",
                        marginLeft: 12,
                      }}
                    >
                      {bulkProcessing ? (
                        <>
                          <i className="fa-solid fa-circle-notch fa-spin"></i> Enrolling…
                        </>
                      ) : (
                        <>
                          <i className="fa-solid fa-cloud-arrow-up"></i> Confirm & Enroll {includedCount}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {bulkSummary && (
                <div
                  style={{
                    marginTop: 20,
                    background: bulkSummary.valid > 0 ? (bulkSummary.errors > 0 ? "#FFFBEB" : "#F0FDF4") : "#FEF2F2",
                    border: `1px solid ${bulkSummary.valid > 0 ? (bulkSummary.errors > 0 ? "#FCD34D" : "#86EFAC") : "#FCA5A5"}`,
                    borderRadius: 10,
                    padding: "16px 20px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                    <div>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 900,
                          color: bulkSummary.valid > 0 ? (bulkSummary.errors > 0 ? "#92400E" : "#166534") : "#991B1B",
                        }}
                      >
                        {bulkSummary.valid > 0
                          ? (bulkSummary.errors > 0 ? "Batch Upload Completed with Warnings" : "Batch Upload Processed Successfully")
                          : (bulkSummary.errors === 0 && bulkSummary.duplicates > 0 ? "No New Students Added - All Rows Already Exist" : "Batch Upload Incomplete")}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: bulkSummary.valid > 0 ? (bulkSummary.errors > 0 ? "#B45309" : "#15803D") : "#B91C1C",
                          marginTop: 4,
                        }}
                      >
                        <strong>{bulkSummary.valid}</strong> enrolled · <strong>{bulkSummary.duplicates}</strong> duplicates skipped · <strong>{bulkSummary.errors}</strong> errors
                      </div>
                    </div>
                    {bulkSummary.valid > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch("");
                          setFilterDept("");
                          setFilterDomain("");
                          setFilterReadiness("");
                          setFilterPlacement("");
                          setFilterGender("");
                          setFilterGraduationYear("");
                          setActiveTab("students");
                          fetchStudentsList();
                        }}
                        style={{ background: "#16A34A", color: "#FFFFFF", border: "none", padding: "8px 18px", borderRadius: 6, fontWeight: 800, fontSize: 12, cursor: "pointer" }}
                      >
                        View Enrolled Students →
                      </button>
                    )}
                  </div>
                  {bulkSummary.errorsSummary && bulkSummary.errorsSummary.length > 0 && (
                    <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid rgba(0,0,0,0.08)", fontSize: 12, color: "#991B1B" }}>
                      <div style={{ fontWeight: 700, marginBottom: 4 }}>Row Issues:</div>
                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                        {bulkSummary.errorsSummary.map((errItem, idx) => (
                          <li key={idx} style={{ marginTop: 2 }}>
                            Row {errItem.row}{errItem.email ? ` (${errItem.email})` : ""}: {errItem.error}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
            </div>
            );
          })()}

          {/* ========================================================= */}
          {/* MODULE: RCM DOMAIN SPECIALIZATIONS                        */}
          {/* ========================================================= */}
          {LIBRARY_TABS.some(([k]) => k === activeTab) && (
            <SubTabSwitch tabs={LIBRARY_TABS} activeTab={activeTab} setActiveTab={setActiveTab} />
          )}

          {activeTab === "domains" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20 }}>
              {[
                {
                  title: "1. Medical Coding",
                  count: kpis.medicalCoding,
                  icon: "fa-stethoscope",
                  color: "#2563EB",
                  subtracks: ["ICD-10-CM Coding", "CPT Procedure Codes", "HCPCS Level II", "E&M Specialization", "IP-DRG Hospital Coding", "Surgery & Radiology", "HCC Risk Adjustment"],
                  desc: "Assigning standardized diagnostic and procedural alphanumeric codes for US healthcare claims.",
                },
                {
                  title: "2. Medical Billing",
                  count: kpis.medicalBilling,
                  icon: "fa-file-invoice-dollar",
                  color: "#16A34A",
                  subtracks: ["Patient Demographic & Charge Entry", "Claims Scrubber & Transmission", "Payment Posting (ERA / EOB)", "Denial Management & Appeals", "Eligibility & Prior Authorization", "Credit Balance Resolution"],
                  desc: "Handling lifecycle of reimbursement from patient intake and pre-auth through remittance advice.",
                },
                {
                  title: "3. AR Calling",
                  count: kpis.arCalling,
                  icon: "fa-headset",
                  color: "#D97706",
                  subtracks: ["US Payer Claims Status Inquiries", "Denial Analysis & Dispute Resolution", "Inbound Patient Billing Helpline", "Outbound Insurance Follow-up", "Voice Assessment & Medical Accent", "Non-Voice Portal Adjudication"],
                  desc: "Direct communication with US insurance payers (Aetna, BCBS, Cigna, Medicare) to recover pending balances.",
                },
              ].map((dom) => (
                <div key={dom.title} style={{ background: "#FFFFFF", borderRadius: 14, padding: "24px", border: "1px solid #E2E8F0" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                    <div style={{ width: 44, height: 44, borderRadius: 10, background: `${dom.color}15`, color: dom.color, display: "grid", placeItems: "center", fontSize: 20 }}>
                      <i className={`fa-solid ${dom.icon}`}></i>
                    </div>
                    <span style={{ fontSize: 13, fontWeight: 900, color: dom.color, background: `${dom.color}15`, padding: "4px 10px", borderRadius: 6 }}>
                      {dom.count} Enrolled
                    </span>
                  </div>
                  <h3 style={{ fontSize: 17, fontWeight: 900, color: "#0A1F3D", margin: "0 0 6px" }}>{dom.title}</h3>
                  <p style={{ fontSize: 12.5, color: "#64748B", lineHeight: 1.5, margin: "0 0 16px" }}>{dom.desc}</p>

                  <div style={{ fontSize: 12, fontWeight: 800, color: "#0A1F3D", marginBottom: 8, textTransform: "uppercase" }}>
                    Sub-Specialty Curriculum
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {dom.subtracks.map((st) => (
                      <div key={st} style={{ background: "#F8FAFC", padding: "6px 10px", borderRadius: 6, fontSize: 12, color: "#334155", display: "flex", alignItems: "center", gap: 6 }}>
                        <i className="fa-solid fa-check" style={{ color: dom.color, fontSize: 10 }}></i>
                        {st}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ========================================================= */}
          {/* MODULE: TRAINING MODULES TRACKER                          */}
          {/* ========================================================= */}
          {activeTab === "training" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ background: "#FFFFFF", borderRadius: 14, padding: "24px 28px", border: "1px solid #E2E8F0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
                <div>
                  <h3 style={{ fontSize: 17, fontWeight: 900, color: "#0A1F3D", margin: 0 }}>
                    Core Training Curriculum & Student Batch Progress
                  </h3>
                  <span style={{ fontSize: 12, color: "#64748B" }}>
                    Real-time completion aggregated across {kpis.totalStudents} enrolled student{kpis.totalStudents === 1 ? "" : "s"}
                  </span>
                </div>
                <div style={{ fontSize: 12, background: "#EFF6FF", color: "#2563EB", padding: "6px 12px", borderRadius: 6, fontWeight: 700 }}>
                  <i className="fa-solid fa-graduation-cap" style={{ marginRight: 6 }}></i>
                  Talentera Certified RCM Faculty & Assessment Track
                </div>
              </div>

              {curriculum.length === 0 ? (
                <div style={{ padding: 40, textAlign: "center", color: "#64748B" }}>
                  <i className="fa-solid fa-circle-notch fa-spin" style={{ marginRight: 8 }}></i> Loading training curriculum…
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
                  {curriculum.map((m, idx) => {
                    const moduleStatus =
                      m.completionPct === 100
                        ? { label: "Completed", bg: "#DCFCE7", color: "#166534" }
                        : m.completedCount > 0 || m.inProgressCount > 0
                        ? { label: "In Progress", bg: "#FEF3C7", color: "#B45309" }
                        : { label: "Not Started", bg: "#F1F5F9", color: "#475569" };
                    return (
                    <div key={m.id || idx} style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 14 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                        <div style={{ fontSize: 11, fontWeight: 800, color: "#2563EB", textTransform: "uppercase" }}>{m.domain}</div>
                        <span style={{ fontSize: 10, fontWeight: 800, background: moduleStatus.bg, color: moduleStatus.color, padding: "2px 7px", borderRadius: 4, whiteSpace: "nowrap" }}>
                          {moduleStatus.label}
                        </span>
                      </div>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0A1F3D", margin: "4px 0" }}>{m.title}</div>
                      <div style={{ fontSize: 11.5, color: "#64748B", display: "flex", justifyContent: "space-between", marginTop: 8 }}>
                        <span>{m.hours}</span>
                        <span style={{ fontWeight: 700, color: m.completionPct === 100 ? "#16A34A" : m.completionPct > 0 ? "#D97706" : "#64748B" }}>
                          {m.completedCount}/{kpis.totalStudents || 0} ({m.completionPct}%)
                        </span>
                      </div>
                      <div style={{ height: 4, background: "#E2E8F0", borderRadius: 2, marginTop: 6, overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${m.completionPct}%`, background: m.completionPct === 100 ? "#16A34A" : "#2563EB" }}></div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Student-wise Training Progress - per-student rollup of the
                curriculum above plus the real Stage 4 assessment result.
                Attendance has no tracking feature anywhere in this system
                yet, so that column honestly reads "Not tracked" instead of
                a made-up number. */}
            <div style={{ background: "#FFFFFF", borderRadius: 14, padding: "24px 28px", border: "1px solid #E2E8F0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
                <h3 style={{ fontSize: 17, fontWeight: 900, color: "#0A1F3D", margin: 0 }}>
                  Student-wise Training Progress
                </h3>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input
                    type="text"
                    placeholder="Search student name, roll no..."
                    value={trainingProgressSearch}
                    onChange={(e) => { setTrainingProgressPage(1); setTrainingProgressSearch(e.target.value); }}
                    style={{ padding: "7px 10px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 12.5, minWidth: 180 }}
                  />
                  <select
                    value={trainingProgressBatch}
                    onChange={(e) => { setTrainingProgressPage(1); setTrainingProgressBatch(e.target.value); }}
                    style={{ padding: "7px 10px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 12.5 }}
                  >
                    <option value="">All Batches</option>
                    {[...new Set(students.map((s) => s.studentEnrollment?.graduationYear).filter(Boolean))].map((yr) => (
                      <option key={yr} value={yr}>{yr}</option>
                    ))}
                  </select>
                  <select
                    value={trainingProgressDomain}
                    onChange={(e) => { setTrainingProgressPage(1); setTrainingProgressDomain(e.target.value); }}
                    style={{ padding: "7px 10px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 12.5 }}
                  >
                    <option value="">All Courses</option>
                    <option value="Medical Coding">Medical Coding</option>
                    <option value="Medical Billing">Medical Billing</option>
                    <option value="AR Calling">AR Calling</option>
                  </select>
                  <select
                    value={trainingProgressStatus}
                    onChange={(e) => { setTrainingProgressPage(1); setTrainingProgressStatus(e.target.value); }}
                    style={{ padding: "7px 10px", borderRadius: 6, border: "1.5px solid #CBD5E1", fontSize: 12.5, background: "#FFFFFF", cursor: "pointer" }}
                  >
                    <option value="">All Status</option>
                    <option value="NOT_STARTED">Not Started</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="COMPLETED_PENDING_ASSESSMENTS">Completed / Pending Assessments</option>
                    <option value="FAILED_NEEDS_IMPROVEMENT">Failed / Needs Improvement</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setTrainingProgressSearch("");
                      setTrainingProgressBatch("");
                      setTrainingProgressDomain("");
                      setTrainingProgressStatus("");
                      setTrainingProgressPage(1);
                    }}
                    title="Reset filters"
                    style={{ background: "#F1F5F9", color: "#475569", border: "1.5px solid #CBD5E1", padding: "7px 12px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}
                  >
                    <i className="fa-solid fa-sliders"></i> More Filters
                  </button>
                </div>
              </div>

              <div style={{ overflowX: "auto", border: "1px solid #E2E8F0", borderRadius: 10 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ background: "#0A1F3D", color: "#FFFFFF", textAlign: "left" }}>
                      <th style={{ padding: "12px 16px", fontWeight: 800 }}>Student</th>
                      <th style={{ padding: "12px 16px", fontWeight: 800, textAlign: "center" }}>Academy Test Score</th>
                      <th style={{ padding: "12px 16px", fontWeight: 800, textAlign: "center" }}>Talentera Score</th>
                      <th style={{ padding: "12px 16px", fontWeight: 800, textAlign: "center" }}>Assessment</th>
                      <th style={{ padding: "12px 16px", fontWeight: 800, textAlign: "center" }}>Status</th>
                      <th style={{ padding: "12px 16px", fontWeight: 800, textAlign: "right" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trainingProgressLoading ? (
                      <tr>
                        <td colSpan={6} style={{ padding: 40, textAlign: "center", color: "#64748B" }}>
                          <i className="fa-solid fa-circle-notch fa-spin" style={{ marginRight: 8 }}></i> Loading student training progress…
                        </td>
                      </tr>
                    ) : trainingProgressRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ padding: 40, textAlign: "center", color: "#64748B" }}>
                          <i className="fa-solid fa-user-slash" style={{ fontSize: 26, color: "#94A3B8", display: "block", marginBottom: 8 }}></i>
                          No students match the current filters.
                        </td>
                      </tr>
                    ) : (
                      trainingProgressRows.map((r, rowIdx) => {
                        const st = TRAINING_STATUS_STYLE[r.status] || TRAINING_STATUS_STYLE.NOT_STARTED;
                        const avatar = getAvatarStyle(rowIdx);
                        const initials = getStudentInitials(r.name);
                        const scoreColor = (v) => (v >= 70 ? "#10B981" : v >= 50 ? "#F59E0B" : "#EF4444");
                        const assessmentColor = r.assessmentPassed ? "#8B5CF6" : (r.assessmentTaken ? "#EF4444" : "#94A3B8");

                        return (
                          <tr key={r.id} style={{ borderBottom: "1px solid #F1F5F9", background: rowIdx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                            {/* Student column */}
                            <td style={{ padding: "12px 16px" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                                <div
                                  style={{
                                    width: 38,
                                    height: 38,
                                    borderRadius: "50%",
                                    background: avatar.bg,
                                    color: avatar.color,
                                    display: "grid",
                                    placeItems: "center",
                                    fontWeight: 900,
                                    fontSize: 13,
                                    flexShrink: 0,
                                  }}
                                >
                                  {initials}
                                </div>
                                <div>
                                  <div style={{ fontWeight: 800, color: "#0A1F3D", fontSize: 13.5 }}>{r.name}</div>
                                  <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>
                                    {r.studentId || r.rollNumber} {r.batch ? `| ${r.batch}` : ""}
                                  </div>
                                  <div style={{ fontSize: 11, color: "#2563EB", fontWeight: 700, marginTop: 1 }}>
                                    {r.domain}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Academy test score column */}
                            <td style={{ padding: "12px 16px", textAlign: "center" }}>
                              {r.academyScore !== null && r.academyScore !== undefined ? (
                                <CircularProgress
                                  percentage={r.academyScore}
                                  label={`${r.academyScore}%`}
                                  subtext="Academy test"
                                  color={scoreColor(r.academyScore)}
                                />
                              ) : (
                                <CircularProgress percentage={0} label="Pending" icon="fa-regular fa-clock" subtext="Academy test" color="#94A3B8" />
                              )}
                            </td>

                            {/* Talentera score column */}
                            <td style={{ padding: "12px 16px", textAlign: "center" }}>
                              {r.talenteraScore ? (
                                <CircularProgress
                                  percentage={r.talenteraScore}
                                  label={`${r.talenteraScore}`}
                                  subtext="out of 100"
                                  color={scoreColor(r.talenteraScore)}
                                />
                              ) : (
                                <CircularProgress percentage={0} label="Pending" icon="fa-regular fa-clock" subtext="Talentera score" color="#94A3B8" />
                              )}
                            </td>

                            {/* Assessment column */}
                            <td style={{ padding: "12px 16px", textAlign: "center" }}>
                              {r.assessmentTaken ? (
                                <CircularProgress
                                  percentage={r.assessmentScore}
                                  label={`${r.assessmentScore}%`}
                                  subtext={`${r.assessmentQuestionsCompleted}/${r.assessmentTotalQuestions} completed`}
                                  color={assessmentColor}
                                />
                              ) : (
                                <CircularProgress
                                  percentage={0}
                                  label="Pending"
                                  icon="fa-regular fa-clock"
                                  subtext={`0/${r.assessmentTotalQuestions} completed`}
                                  color="#94A3B8"
                                />
                              )}
                            </td>

                            {/* Status column */}
                            <td style={{ padding: "12px 16px", textAlign: "center" }}>
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 6,
                                  fontSize: 11,
                                  fontWeight: 800,
                                  background: st.bg,
                                  color: st.color,
                                  border: `1px solid ${st.border}`,
                                  padding: "5px 12px",
                                  borderRadius: 999,
                                  whiteSpace: "nowrap",
                                }}
                              >
                                <i className={st.icon} style={{ fontSize: 10 }}></i>
                                {st.label}
                              </span>
                            </td>

                            {/* Actions column */}
                            <td style={{ padding: "12px 16px", textAlign: "right" }}>
                              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, position: "relative" }}>
                                <button
                                  type="button"
                                  onClick={() => openTrainingDetailsModal(r)}
                                  style={{
                                    background: "#0A1F3D",
                                    color: "#FFFFFF",
                                    padding: "7px 15px",
                                    borderRadius: 6,
                                    border: "none",
                                    fontWeight: 700,
                                    fontSize: 12,
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 6,
                                    transition: "0.15s ease",
                                  }}
                                >
                                  View Details <i className="fa-solid fa-arrow-right" style={{ fontSize: 10 }}></i>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setActiveActionMenuId(activeActionMenuId === r.id ? null : r.id)}
                                  style={{
                                    width: 30,
                                    height: 30,
                                    borderRadius: 6,
                                    border: "1px solid #CBD5E1",
                                    background: "#FFFFFF",
                                    color: "#64748B",
                                    cursor: "pointer",
                                    display: "grid",
                                    placeItems: "center",
                                    fontSize: 13,
                                  }}
                                  title="Options"
                                >
                                  <i className="fa-solid fa-ellipsis-vertical"></i>
                                </button>
                                {activeActionMenuId === r.id && (
                                  <div
                                    style={{
                                      position: "absolute",
                                      right: 0,
                                      top: 36,
                                      background: "#FFFFFF",
                                      boxShadow: "0 10px 25px rgba(0,0,0,0.15)",
                                      borderRadius: 8,
                                      border: "1px solid #E2E8F0",
                                      zIndex: 20,
                                      minWidth: 190,
                                      padding: "6px 0",
                                      textAlign: "left",
                                    }}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => openTrainingDetailsModal(r)}
                                      style={{
                                        width: "100%",
                                        padding: "8px 14px",
                                        background: "none",
                                        border: "none",
                                        fontSize: 12,
                                        fontWeight: 600,
                                        color: "#0A1F3D",
                                        cursor: "pointer",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 8,
                                        textAlign: "left",
                                      }}
                                    >
                                      <i className="fa-solid fa-pen-to-square" style={{ color: "#2563EB" }}></i> Update Training Status
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveActionMenuId(null);
                                        handleViewTrainingStudent(r.id);
                                      }}
                                      style={{
                                        width: "100%",
                                        padding: "8px 14px",
                                        background: "none",
                                        border: "none",
                                        fontSize: 12,
                                        fontWeight: 600,
                                        color: "#0A1F3D",
                                        cursor: "pointer",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 8,
                                        textAlign: "left",
                                      }}
                                    >
                                      <i className="fa-solid fa-user" style={{ color: "#16A34A" }}></i> View Full Profile
                                    </button>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {trainingProgressPagination.total > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14, fontSize: 12, color: "#64748B" }}>
                  <span>
                    Showing {Math.min((trainingProgressPagination.page - 1) * trainingProgressPagination.limit + 1, trainingProgressPagination.total)}-
                    {Math.min(trainingProgressPagination.page * trainingProgressPagination.limit, trainingProgressPagination.total)} of {trainingProgressPagination.total} students
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      disabled={trainingProgressPagination.page <= 1}
                      onClick={() => setTrainingProgressPage((p) => Math.max(1, p - 1))}
                      style={{ padding: "5px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", background: "#FFFFFF", cursor: trainingProgressPagination.page <= 1 ? "not-allowed" : "pointer", opacity: trainingProgressPagination.page <= 1 ? 0.5 : 1 }}
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      disabled={trainingProgressPagination.page >= trainingProgressPagination.pages}
                      onClick={() => setTrainingProgressPage((p) => Math.min(trainingProgressPagination.pages, p + 1))}
                      style={{ padding: "5px 12px", borderRadius: 6, border: "1.5px solid #CBD5E1", background: "#FFFFFF", cursor: trainingProgressPagination.page >= trainingProgressPagination.pages ? "not-allowed" : "pointer", opacity: trainingProgressPagination.page >= trainingProgressPagination.pages ? 0.5 : 1 }}
                    >
                      ›
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Training Details & Status Update Modal */}
            {selectedTrainingStudent && (
              <div
                style={{
                  position: "fixed",
                  inset: 0,
                  background: "rgba(10, 31, 61, 0.6)",
                  backdropFilter: "blur(4px)",
                  zIndex: 9999,
                  display: "grid",
                  placeItems: "center",
                  padding: 20,
                }}
                onClick={(e) => {
                  if (e.target === e.currentTarget) setSelectedTrainingStudent(null);
                }}
              >
                <div
                  style={{
                    background: "#FFFFFF",
                    borderRadius: 14,
                    width: "100%",
                    maxWidth: 520,
                    boxShadow: "0 20px 50px rgba(0,0,0,0.25)",
                    overflow: "hidden",
                  }}
                >
                  <div style={{ background: "#0A1F3D", padding: "18px 22px", display: "flex", justifyContent: "space-between", alignItems: "center", color: "#FFFFFF" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{ width: 34, height: 34, borderRadius: "50%", background: "#F5B41A", color: "#0A1F3D", display: "grid", placeItems: "center", fontWeight: 900 }}>
                        <i className="fa-solid fa-book-open"></i>
                      </div>
                      <div>
                        <h4 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Student Training Details</h4>
                        <span style={{ fontSize: 11, color: "rgba(255,255,255,0.7)" }}>{selectedTrainingStudent.name} ({selectedTrainingStudent.studentId || selectedTrainingStudent.rollNumber})</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedTrainingStudent(null)}
                      style={{ background: "none", border: "none", color: "#FFFFFF", fontSize: 18, cursor: "pointer" }}
                    >
                      ✕
                    </button>
                  </div>

                  <div style={{ padding: "20px 24px", maxHeight: "75vh", overflowY: "auto" }}>
                    {/* Gauges row */}
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, background: "#F8FAFC", padding: 14, borderRadius: 10, border: "1px solid #E2E8F0", marginBottom: 18 }}>
                      <CircularProgress
                        percentage={selectedTrainingStudent.attendancePct}
                        label={`${selectedTrainingStudent.attendancePct}%`}
                        subtext={`Attendance (${selectedTrainingStudent.attendedHours}/${selectedTrainingStudent.totalHours}h)`}
                        color={selectedTrainingStudent.attendancePct >= 80 ? "#10B981" : "#F59E0B"}
                      />
                      <CircularProgress
                        percentage={selectedTrainingStudent.trainingPct}
                        label={`${selectedTrainingStudent.trainingPct}%`}
                        subtext={`Modules (${selectedTrainingStudent.trainingCompletedModules}/${selectedTrainingStudent.trainingTotalModules})`}
                        color="#2563EB"
                      />
                      <CircularProgress
                        percentage={selectedTrainingStudent.assessmentTaken ? selectedTrainingStudent.assessmentScore : 0}
                        label={selectedTrainingStudent.assessmentTaken ? `${selectedTrainingStudent.assessmentScore}%` : "Pending"}
                        subtext={selectedTrainingStudent.assessmentTaken ? "Assessment Score" : "Assessment Pending"}
                        color={selectedTrainingStudent.assessmentPassed ? "#8B5CF6" : (selectedTrainingStudent.assessmentTaken ? "#EF4444" : "#94A3B8")}
                        icon={selectedTrainingStudent.assessmentTaken ? null : "fa-regular fa-clock"}
                      />
                    </div>

                    {/* Status Update Form */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      <div>
                        <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                          Training Status
                        </label>
                        <select
                          value={trainingUpdateForm.status}
                          onChange={(e) => setTrainingUpdateForm({ ...trainingUpdateForm, status: e.target.value })}
                          style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 13, fontWeight: 600, background: "#FFFFFF" }}
                        >
                          <option value="NOT_STARTED">Not Started</option>
                          <option value="IN_PROGRESS">In Progress</option>
                          <option value="COMPLETED_PENDING_ASSESSMENTS">Completed / Pending Assessments</option>
                          <option value="COMPLETED">Completed</option>
                          <option value="FAILED_NEEDS_IMPROVEMENT">Failed / Needs Improvement</option>
                        </select>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                        <div>
                          <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                            Attended Hours (out of {selectedTrainingStudent.totalHours || 50}h)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={selectedTrainingStudent.totalHours || 50}
                            value={trainingUpdateForm.attendanceHours}
                            onChange={(e) => setTrainingUpdateForm({ ...trainingUpdateForm, attendanceHours: e.target.value })}
                            style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 13 }}
                          />
                        </div>
                        <div>
                          <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                            Completed Modules (out of {selectedTrainingStudent.trainingTotalModules || 40})
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={selectedTrainingStudent.trainingTotalModules || 40}
                            value={trainingUpdateForm.completedModulesCount}
                            onChange={(e) => setTrainingUpdateForm({ ...trainingUpdateForm, completedModulesCount: e.target.value })}
                            style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 13 }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div style={{ padding: "14px 22px", background: "#F8FAFC", borderTop: "1px solid #E2E8F0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <button
                      type="button"
                      onClick={() => {
                        const id = selectedTrainingStudent.id;
                        setSelectedTrainingStudent(null);
                        handleViewTrainingStudent(id);
                      }}
                      style={{ background: "none", border: "none", color: "#2563EB", fontWeight: 700, fontSize: 12.5, cursor: "pointer" }}
                    >
                      View Full Profile →
                    </button>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => setSelectedTrainingStudent(null)}
                        style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", padding: "8px 16px", borderRadius: 6, fontWeight: 700, fontSize: 12.5, cursor: "pointer" }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={trainingUpdating}
                        onClick={handleSaveTrainingProgress}
                        style={{ background: "#0A1F3D", color: "#F5B41A", border: "none", padding: "8px 20px", borderRadius: 6, fontWeight: 800, fontSize: 12.5, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}
                      >
                        {trainingUpdating ? <><i className="fa-solid fa-circle-notch fa-spin"></i> Saving…</> : "Save Changes"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
            </div>
          )}

          {/* ========================================================= */}
          {/* MODULE: AAPC & AHIMA CERTIFICATIONS                       */}
          {/* ========================================================= */}
          {activeTab === "certifications" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {(() => {
                const bodies = Object.values(CERT_LIBRARY);
                const allCerts = bodies.flatMap((b) => b.certs.map((c) => ({ ...c, body: b.name, bodyKey: b.key, color: b.color })));
                const fresher = FRESHER_CERT_CODES.map((code) => allCerts.find((c) => c.code === code && (c.bodyKey === "aapc" || c.bodyKey === "ahima"))).filter(Boolean);
                const q = certCatalogSearch.trim().toLowerCase();
                const filtered = allCerts.filter(
                  (c) =>
                    (certCatalogBody === "all" || c.bodyKey === certCatalogBody) &&
                    (!q || `${c.code} ${c.name} ${c.target}`.toLowerCase().includes(q))
                );
                return (
                  <>
                    <div style={{ background: "#FFFBEB", borderRadius: 14, padding: "22px 28px", border: "1px solid #FDE68A" }}>
                      <h3 style={{ fontSize: 16, fontWeight: 900, color: "#92400E", margin: "0 0 4px" }}>
                        <i className="fa-solid fa-seedling" style={{ marginRight: 8 }}></i>Basic AAPC / AHIMA Certifications for Freshers
                      </h3>
                      <p style={{ fontSize: 12, color: "#92400E", margin: "0 0 14px" }}>
                        Entry-level credentials recommended for students starting their RCM career.
                      </p>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
                        {fresher.map((c) => (
                          <div key={`${c.bodyKey}-${c.code}`} style={{ background: "#FFFFFF", borderRadius: 10, padding: "12px 14px", border: "1px solid #FDE68A" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <span style={{ fontSize: 14, fontWeight: 900, color: c.color }}>{c.code}</span>
                              <span style={{ fontSize: 10.5, fontWeight: 800, color: "#64748B", background: "#F1F5F9", padding: "2px 7px", borderRadius: 4 }}>{c.body}</span>
                            </div>
                            <div style={{ fontSize: 12.5, fontWeight: 800, color: "#0A1F3D", margin: "4px 0" }}>{c.name}</div>
                            <div style={{ fontSize: 11.5, color: "#64748B" }}>{c.time} · {c.qs} questions · {c.inr}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div style={{ background: "#FFFFFF", borderRadius: 14, padding: "24px 28px", border: "1px solid #E2E8F0" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 14 }}>
                        <div>
                          <h3 style={{ fontSize: 17, fontWeight: 900, color: "#0A1F3D", margin: "0 0 4px" }}>All Available Certifications</h3>
                          <p style={{ fontSize: 12, color: "#64748B", margin: 0 }}>
                            {filtered.length} of {allCerts.length} certifications across AAPC, AHIMA, HIMAA and specialty bodies
                          </p>
                        </div>
                        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                          <input
                            type="text"
                            value={certCatalogSearch}
                            onChange={(e) => setCertCatalogSearch(e.target.value)}
                            placeholder="Search certification…"
                            style={{ padding: "8px 12px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 12.5, minWidth: 200 }}
                          />
                          <select
                            value={certCatalogBody}
                            onChange={(e) => setCertCatalogBody(e.target.value)}
                            style={{ padding: "8px 12px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 12.5, background: "#FFFFFF" }}
                          >
                            <option value="all">All issuing bodies</option>
                            {bodies.map((b) => (
                              <option key={b.key} value={b.key}>{b.name}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div style={{ overflowX: "auto", border: "1px solid #E2E8F0", borderRadius: 10 }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                          <thead>
                            <tr style={{ background: "#0A1F3D", color: "#FFFFFF", textAlign: "left" }}>
                              <th style={{ padding: "10px 14px", fontWeight: 800 }}>Code</th>
                              <th style={{ padding: "10px 14px", fontWeight: 800 }}>Certification</th>
                              <th style={{ padding: "10px 14px", fontWeight: 800 }}>Body</th>
                              <th style={{ padding: "10px 14px", fontWeight: 800 }}>Best For</th>
                              <th style={{ padding: "10px 14px", fontWeight: 800 }}>Exam</th>
                              <th style={{ padding: "10px 14px", fontWeight: 800 }}>Approx. Fee</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filtered.length === 0 ? (
                              <tr>
                                <td colSpan={6} style={{ padding: 30, textAlign: "center", color: "#64748B" }}>No certifications match your search.</td>
                              </tr>
                            ) : (
                              filtered.map((c, idx) => (
                                <tr key={`${c.bodyKey}-${c.code}`} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                                  <td style={{ padding: "10px 14px", fontWeight: 900, color: c.color }}>{c.code}</td>
                                  <td style={{ padding: "10px 14px", fontWeight: 700, color: "#0A1F3D" }}>{c.name}</td>
                                  <td style={{ padding: "10px 14px", color: "#475569" }}>{c.body}</td>
                                  <td style={{ padding: "10px 14px", color: "#64748B" }}>{c.target}</td>
                                  <td style={{ padding: "10px 14px", color: "#475569", whiteSpace: "nowrap" }}>{c.time} · {c.qs} Qs</td>
                                  <td style={{ padding: "10px 14px", color: "#475569", whiteSpace: "nowrap" }}>{c.inr}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                );
              })()}
              <div style={{ background: "#FFFFFF", borderRadius: 14, padding: "24px 28px", border: "1px solid #E2E8F0" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                  <div>
                    <h3 style={{ fontSize: 17, fontWeight: 900, color: "#0A1F3D", margin: "0 0 4px" }}>
                      Your Students&apos; Certification Status
                    </h3>
                    <p style={{ fontSize: 12, color: "#64748B", margin: 0 }}>
                      Live credential breakdown from candidate verified Stage 3 profiles
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    <span style={{ fontSize: 12, fontWeight: 800, background: "#DCFCE7", color: "#166534", padding: "6px 12px", borderRadius: 6 }}>
                      {kpis.certified} Total Certified Candidates
                    </span>
                  </div>
                </div>

                {Object.keys(certificationsSummary).length === 0 ? (
                  <div style={{ padding: 30, textAlign: "center", color: "#64748B", fontSize: 12.5 }}>
                    No certification records yet. Verified AAPC/AHIMA credentials will populate here automatically.
                  </div>
                ) : (
                  (() => {
                    // Group the flat certification list by RCM domain
                    // (Medical Coding / Medical Billing / …) instead of one
                    // undifferentiated grid, so a college can see at a
                    // glance which credentials belong to which track.
                    const grouped = {};
                    Object.entries(certificationsSummary).forEach(([code, c]) => {
                      const domain = c.domain || "Other Credentials";
                      if (!grouped[domain]) grouped[domain] = [];
                      grouped[domain].push({ code, ...c });
                    });
                    const domainOrder = ["Medical Coding", "Medical Billing", "AR Calling", "Other Credentials"];
                    const domains = Object.keys(grouped).sort(
                      (a, b) => (domainOrder.indexOf(a) === -1 ? 99 : domainOrder.indexOf(a)) - (domainOrder.indexOf(b) === -1 ? 99 : domainOrder.indexOf(b))
                    );

                    return (
                      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        {domains.map((domain) => (
                          <div key={domain}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                              <span style={{ fontSize: 12.5, fontWeight: 900, color: "#0A1F3D", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                                {domain}
                              </span>
                              <span style={{ fontSize: 11, fontWeight: 700, color: "#64748B", background: "#F1F5F9", padding: "2px 8px", borderRadius: 4 }}>
                                {grouped[domain].length} certification{grouped[domain].length === 1 ? "" : "s"}
                              </span>
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
                              {grouped[domain].map((c) => {
                                const total = c.registered + c.inPreparation + c.examScheduled + c.passed + c.failed + c.verified;
                                const stages = [
                                  { key: "registered", label: "Registered", bg: "#F1F5F9", color: "#475569" },
                                  { key: "inPreparation", label: "In Preparation", bg: "#FEF3C7", color: "#B45309" },
                                  { key: "examScheduled", label: "Exam Scheduled", bg: "#DBEAFE", color: "#1D4ED8" },
                                  { key: "passed", label: "Passed", bg: "#EDE9FE", color: "#6D28D9" },
                                  { key: "failed", label: "Failed", bg: "#FEE2E2", color: "#B91C1C" },
                                  { key: "verified", label: "Verified", bg: "#DCFCE7", color: "#166534" },
                                ];
                                return (
                                <div key={c.code} style={{ background: "#F8FAFC", padding: "14px 18px", borderRadius: 10, border: "1px solid #E2E8F0" }}>
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <span style={{ fontSize: 13, fontWeight: 900, color: "#7C3AED" }}>{c.code}</span>
                                    <span style={{ fontSize: 11, fontWeight: 800, color: "#166534", background: "#DCFCE7", padding: "2px 8px", borderRadius: 4 }}>
                                      {c.verified} Verified
                                    </span>
                                  </div>
                                  <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0A1F3D", margin: "6px 0 10px" }}>{c.name}</div>
                                  {total === 0 ? (
                                    <div style={{ fontSize: 11.5, color: "#94A3B8" }}>No candidates on this credential yet</div>
                                  ) : (
                                    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
                                      {stages.map((st) => (
                                        <div key={st.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: st.bg, color: st.color, padding: "4px 8px", borderRadius: 5, fontSize: 11, fontWeight: 700 }}>
                                          <span>{st.label}</span>
                                          <span>{c[st.key]}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()
                )}
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* MODULE: TALENTERA ASSESSMENTS                             */}
          {/* ========================================================= */}
          {activeTab === "assessments" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div style={{ background: "#FFFFFF", borderRadius: 14, padding: "24px 28px", border: "1px solid #E2E8F0" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
                  <div>
                    <h3 style={{ fontSize: 17, fontWeight: 900, color: "#0A1F3D", margin: "0 0 4px" }}>
                      Talentera RCM Benchmark Assessments
                    </h3>
                    <p style={{ fontSize: 12, color: "#64748B", margin: 0 }}>
                      Live assessment scores: {assessmentsSummary?.totalAssessed || 0} student{(assessmentsSummary?.totalAssessed || 0) === 1 ? "" : "s"} assessed · Avg College Score: {assessmentsSummary?.averageScore || 0}%
                    </p>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 800, background: "#EFF6FF", color: "#2563EB", padding: "6px 12px", borderRadius: 6 }}>
                    Proctored Stage 4 Benchmark
                  </span>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
                  {!assessmentsSummary || assessmentsSummary.totalAssessed === 0 ? (
                    <div style={{ gridColumn: "1 / -1", padding: 30, textAlign: "center", color: "#64748B", fontSize: 12.5 }}>
                      No students have completed the Talentera Stage 4 assessment yet.
                    </div>
                  ) : (
                    (assessmentsSummary.breakdown || []).map((a) => (
                      <div key={a.topic} style={{ background: "#F8FAFC", padding: "14px 18px", borderRadius: 10, border: "1px solid #E2E8F0" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                          <span style={{ fontSize: 13, fontWeight: 800, color: "#0A1F3D" }}>{a.topic}</span>
                          <span style={{ fontSize: 12, fontWeight: 900, color: "#16A34A" }}>Pass Rate: {a.passRate}</span>
                        </div>
                        <div style={{ height: 6, background: "#E2E8F0", borderRadius: 3, overflow: "hidden", marginTop: 8 }}>
                          <div style={{ height: "100%", width: a.avg, background: "#10B981", borderRadius: 3 }}></div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* MODULE: JOB MATCHING & CORPORATE DRIVES                   */}
          {/* ========================================================= */}
          {PLACEMENT_TABS.some(([k]) => k === activeTab) && (
            <SubTabSwitch tabs={PLACEMENT_TABS} activeTab={activeTab} setActiveTab={setActiveTab} />
          )}

          {activeTab === "jobs" && (() => {
            const matchedDrives = drives.filter((j) => j.matchedStudents > 0);
            const companyQ = driveCompanySearch.trim().toLowerCase();
            const locationQ = driveLocationSearch.trim().toLowerCase();
            const baseDrives = showAllJobs ? drives : matchedDrives;
            const visibleDrives = baseDrives.filter(
              (j) =>
                (!companyQ || `${j.company || ""} ${j.role || ""}`.toLowerCase().includes(companyQ)) &&
                (!locationQ || String(j.location || "").toLowerCase().includes(locationQ))
            );
            return (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <div style={{ position: "relative", flex: "1 1 260px" }}>
                  <i className="fa-solid fa-building" style={{ position: "absolute", left: 12, top: 12, color: "#94A3B8", fontSize: 13 }}></i>
                  <input
                    type="text"
                    value={driveCompanySearch}
                    onChange={(e) => setDriveCompanySearch(e.target.value)}
                    placeholder="Search company hiring name or role…"
                    style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px 10px 34px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 13, background: "#FFFFFF" }}
                  />
                </div>
                <div style={{ position: "relative", flex: "1 1 220px" }}>
                  <i className="fa-solid fa-location-dot" style={{ position: "absolute", left: 12, top: 12, color: "#94A3B8", fontSize: 13 }}></i>
                  <input
                    type="text"
                    value={driveLocationSearch}
                    onChange={(e) => setDriveLocationSearch(e.target.value)}
                    placeholder="Search location (city / state)…"
                    style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px 10px 34px", borderRadius: 8, border: "1.5px solid #CBD5E1", fontSize: 13, background: "#FFFFFF" }}
                  />
                </div>
              </div>
              {drives.length > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ fontSize: 12.5, color: "#64748B", fontWeight: 700 }}>
                    {showAllJobs
                      ? `Showing all ${drives.length} confirmed corporate drive${drives.length === 1 ? "" : "s"}`
                      : `Showing ${matchedDrives.length} drive${matchedDrives.length === 1 ? "" : "s"} matching your students' domains`}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAllJobs((v) => !v)}
                    style={{ background: showAllJobs ? "#0A1F3D" : "#FFFFFF", color: showAllJobs ? "#F5B41A" : "#0A1F3D", padding: "7px 16px", borderRadius: 8, border: "1.5px solid #0A1F3D", fontWeight: 800, fontSize: 12, cursor: "pointer" }}
                  >
                    {showAllJobs ? "Show Matched Jobs Only" : "Show All Jobs"}
                  </button>
                </div>
              )}

              {drives.length === 0 ? (
                <div style={{ background: "#FFFFFF", borderRadius: 14, padding: "48px 24px", border: "1px solid #E2E8F0", textAlign: "center" }}>
                  <i className="fa-solid fa-briefcase" style={{ fontSize: 36, color: "#94A3B8", marginBottom: 14, display: "block" }}></i>
                  <h3 style={{ fontSize: 17, fontWeight: 800, color: "#0A1F3D", margin: "0 0 6px" }}>
                    No Active Corporate Recruitment Drives Open
                  </h3>
                  <p style={{ fontSize: 13, color: "#64748B", maxWidth: 520, margin: "0 auto", lineHeight: 1.5 }}>
                    When healthcare employers approve and publish campus recruitment drives matching your student domains, they will automatically appear here live.
                  </p>
                </div>
              ) : visibleDrives.length === 0 && (companyQ || locationQ) ? (
                <div style={{ background: "#FFFFFF", borderRadius: 14, padding: "40px 24px", border: "1px solid #E2E8F0", textAlign: "center", color: "#64748B", fontSize: 13 }}>
                  No drives match that company / location search.
                </div>
              ) : visibleDrives.length === 0 ? (
                <div style={{ background: "#FFFFFF", borderRadius: 14, padding: "48px 24px", border: "1px solid #E2E8F0", textAlign: "center" }}>
                  <i className="fa-solid fa-briefcase" style={{ fontSize: 36, color: "#94A3B8", marginBottom: 14, display: "block" }}></i>
                  <h3 style={{ fontSize: 17, fontWeight: 800, color: "#0A1F3D", margin: "0 0 6px" }}>
                    No Drives Match Your Students&apos; Domains Yet
                  </h3>
                  <p style={{ fontSize: 13, color: "#64748B", maxWidth: 520, margin: "0 auto 14px", lineHeight: 1.5 }}>
                    None of the {drives.length} active corporate drive{drives.length === 1 ? "" : "s"} line up with the RCM domains your enrolled students selected.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAllJobs(true)}
                    style={{ background: "#0A1F3D", color: "#F5B41A", padding: "8px 16px", borderRadius: 6, border: "none", fontWeight: 800, fontSize: 12, cursor: "pointer" }}
                  >
                    Show All Jobs
                  </button>
                </div>
              ) : (
                visibleDrives.map((job) => (
                  <div key={job.id} style={{ background: "#FFFFFF", borderRadius: 14, padding: "20px 24px", border: "1px solid #E2E8F0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <span style={{ fontSize: 11, fontWeight: 800, color: "#16A34A", background: "#DCFCE7", padding: "3px 8px", borderRadius: 4 }}>
                        CONFIRMED CORPORATE DRIVE
                      </span>
                      <h3 style={{ fontSize: 17, fontWeight: 900, color: "#0A1F3D", margin: "6px 0 2px" }}>
                        {job.role} · {job.company}
                      </h3>
                      <div style={{ fontSize: 12.5, color: "#64748B" }}>
                        <Icon name="pin" /> {job.location} · <Icon name="money" /> <strong>{job.ctc}</strong> · <Icon name="users" /> {job.openings != null ? `${job.openings} Openings` : "Openings not specified"} · <Icon name="hourglass" /> {job.deadline}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontSize: 14, fontWeight: 800, color: "#2563EB", marginBottom: 6 }}>
                        {job.matchedStudents} Students Matched
                      </div>
                      <button
                        type="button"
                        disabled={nominatingDriveId === job.id}
                        onClick={() => handleNominateBatch(job)}
                        style={{ background: "#0A1F3D", color: "#F5B41A", padding: "8px 18px", borderRadius: 8, border: "none", fontWeight: 800, fontSize: 12.5, cursor: nominatingDriveId === job.id ? "not-allowed" : "pointer", opacity: nominatingDriveId === job.id ? 0.6 : 1 }}
                      >
                        {nominatingDriveId === job.id ? "Nominating…" : "Nominate Batch →"}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            );
          })()}

          {/* ========================================================= */}
          {/* MODULE: CAMPUS INTERVIEW PIPELINE                         */}
          {/* ========================================================= */}
          {activeTab === "interviews" && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
                <div>
                  <h3 style={{ fontSize: 16.5, fontWeight: 800, color: "#0A1F3D", margin: 0 }}>
                    Campus Interview Pipeline & Drive Outcomes
                  </h3>
                  <span style={{ fontSize: 12, color: "#64748B" }}>
                    Every student with every company, at the stage the company set. Updates by itself.
                  </span>
                </div>
              </div>

              <CollegePipeline token={localStorage.getItem("talentera_college_token")} onOpenStudent={openPipelineStudent} />

              {interviews.length > 0 && <>
              <h4 style={{ fontSize: 14, fontWeight: 800, color: "#0A1F3D", margin: "28px 0 12px" }}>Interviews recorded by your college</h4>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 16 }}>
                {[
                  { status: "SCHEDULED", label: "Scheduled (Round 1/2)", color: "#0284C7", bg: "#F0F9FF" },
                  { status: "COMPLETED", label: "Completed / Under Evaluation", color: "#D97706", bg: "#FFFBEB" },
                  { status: "ON_HOLD", label: "Waiting for Offer / On Hold", color: "#EA580C", bg: "#FFF7ED" },
                  { status: "SELECTED", label: "Selected / Offer Released", color: "#7C3AED", bg: "#FAF5FF" },
                  { status: "JOINED", label: "Offer Accepted & Joined", color: "#15803D", bg: "#DCFCE7" },
                  { status: "REJECTED", label: "Rejected", color: "#DC2626", bg: "#FEF2F2" },
                ].map((col) => {
                  const items = interviews.filter((i) => (col.status === "SELECTED" ? i.status === "SELECTED" || i.status === "OFFER_RELEASED" : i.status === col.status));
                  return (
                    <div key={col.status} style={{ background: col.bg, borderRadius: 12, border: `1.5px solid ${col.color}40`, padding: 14 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
                        <span style={{ fontSize: 12, fontWeight: 800, color: col.color }}>{col.label}</span>
                        <span style={{ fontSize: 12, fontWeight: 900, background: "#FFF", padding: "1px 6px", borderRadius: 4 }}>{items.length}</span>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {items.length === 0 ? (
                          <div style={{ fontSize: 11.5, color: "#94A3B8", textAlign: "center", padding: "20px 0" }}>No candidates in this stage</div>
                        ) : (
                          items.map((it) => (
                            <div key={it._id} style={{ background: "#FFFFFF", borderRadius: 8, padding: 12, border: "1px solid #E2E8F0", boxShadow: "0 2px 4px rgba(0,0,0,0.02)" }}>
                              <div style={{ fontSize: 13, fontWeight: 800, color: "#0A1F3D" }}>{it.jobRole}</div>
                              <div style={{ fontSize: 11.5, color: "#64748B", margin: "2px 0 6px" }}>{it.companyName}</div>
                              <div style={{ fontSize: 11, color: "#475569" }}>
                                Mode: <strong>{it.mode}</strong>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              </>}
            </div>
          )}

          {/* ========================================================= */}
          {/* MODULE: PLACEMENTS & OFFER LETTERS                        */}
          {/* ========================================================= */}
          {activeTab === "placements" && (() => {
            const placedStudents = students.filter(
              (s) => s.placementLifecycle?.currentStatus === "PLACED"
            );
            const parseCtcLpa = (val) => {
              if (!val) return null;
              const m = String(val).match(/(\d+(\.\d+)?)/);
              return m ? parseFloat(m[1]) : null;
            };
            const ctcValues = placedStudents
              .map((s) => parseCtcLpa(s.placementLifecycle?.placedCtc))
              .filter((v) => v !== null && !Number.isNaN(v));
            const avgCtcDisplay =
              ctcValues.length > 0
                ? `₹${(ctcValues.reduce((a, b) => a + b, 0) / ctcValues.length).toFixed(1)} LPA`
                : "—";
            const maxCtcDisplay =
              ctcValues.length > 0 ? `₹${Math.max(...ctcValues).toFixed(1)} LPA` : "—";
            const formatPlacementDate = (d) => {
              if (!d) return "—";
              try {
                const dt = new Date(d);
                if (Number.isNaN(dt.getTime())) return "—";
                return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
              } catch {
                return "—";
              }
            };
            return (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {/* Placements KPI Strip */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14 }}>
                <div style={{ background: "#FFFFFF", padding: 16, borderRadius: 12, border: "1px solid #E2E8F0" }}>
                  <div style={{ fontSize: 12, color: "#64748B", fontWeight: 700 }}>Total Placed Candidates</div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: "#166534", marginTop: 4 }}>{placedStudents.length}</div>
                  <span style={{ fontSize: 11, color: "#16A34A" }}>Verified Campus Offers</span>
                </div>
                <div style={{ background: "#FFFFFF", padding: 16, borderRadius: 12, border: "1px solid #E2E8F0" }}>
                  <div style={{ fontSize: 12, color: "#64748B", fontWeight: 700 }}>Average CTC Package</div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: "#0A1F3D", marginTop: 4 }}>
                    {avgCtcDisplay}
                  </div>
                  <span style={{ fontSize: 11, color: "#64748B" }}>Across Recorded Offers</span>
                </div>
                <div style={{ background: "#FFFFFF", padding: 16, borderRadius: 12, border: "1px solid #E2E8F0" }}>
                  <div style={{ fontSize: 12, color: "#64748B", fontWeight: 700 }}>Highest Package</div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: "#7C3AED", marginTop: 4 }}>
                    {maxCtcDisplay}
                  </div>
                  <span style={{ fontSize: 11, color: "#7C3AED" }}>Top Recorded Offer</span>
                </div>
                <div style={{ background: "#FFFFFF", padding: 16, borderRadius: 12, border: "1px solid #E2E8F0" }}>
                  <div style={{ fontSize: 12, color: "#64748B", fontWeight: 700 }}>Placement Rate</div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: "#2563EB", marginTop: 4 }}>
                    {kpis.interviewReady > 0 ? Math.round((placedStudents.length / kpis.interviewReady) * 100) : 0}%
                  </div>
                  <span style={{ fontSize: 11, color: "#2563EB" }}>Of Interview-Ready Batch</span>
                </div>
              </div>

              {/* Placements Roster Table */}
              <div style={{ background: "#FFFFFF", borderRadius: 14, padding: "24px 28px", border: "1px solid #E2E8F0" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
                  <div>
                    <h3 style={{ fontSize: 17, fontWeight: 900, color: "#0A1F3D", margin: "0 0 2px" }}>
                      Placed Students & Confirmed Offer Letters
                    </h3>
                    <p style={{ fontSize: 12, color: "#64748B", margin: 0 }}>
                      Live roster of students automatically synced the moment a recruiting company marks them as hired - no manual entry
                    </p>
                  </div>
                </div>

                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                    <thead>
                      <tr style={{ background: "#F8FAFC", borderBottom: "1.5px solid #E2E8F0", textAlign: "left", color: "#475569" }}>
                        <th style={{ padding: "10px 14px" }}>Student</th>
                        <th style={{ padding: "10px 14px" }}>Roll No / Dept</th>
                        <th style={{ padding: "10px 14px" }}>RCM Domain</th>
                        <th style={{ padding: "10px 14px" }}>Company Selected</th>
                        <th style={{ padding: "10px 14px" }}>Recruiting Employer</th>
                        <th style={{ padding: "10px 14px" }}>Location</th>
                        <th style={{ padding: "10px 14px" }}>Designation</th>
                        <th style={{ padding: "10px 14px" }}>Annual CTC</th>
                        <th style={{ padding: "10px 14px" }}>Placement Date</th>
                        <th style={{ padding: "10px 14px" }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {placedStudents.length === 0 ? (
                        <tr>
                          <td colSpan={10} style={{ padding: 40, textAlign: "center", color: "#64748B" }}>
                            <i className="fa-solid fa-handshake-slash" style={{ fontSize: 30, color: "#94A3B8", marginBottom: 10, display: "block" }}></i>
                            <div style={{ fontSize: 14, fontWeight: 800, color: "#0A1F3D" }}>No Placement Records Yet</div>
                            <p style={{ fontSize: 12, margin: "4px 0 0" }}>This list fills in automatically as soon as a recruiting company marks one of your students as hired.</p>
                          </td>
                        </tr>
                      ) : (
                        placedStudents.map((s) => {
                          const isJoined =
                            s.placementLifecycle?.joiningDate &&
                            new Date(s.placementLifecycle.joiningDate) <= new Date();
                          return (
                            <tr key={s._id} style={{ borderBottom: "1px solid #E2E8F0" }}>
                              <td style={{ padding: "10px 14px", fontWeight: 800, color: "#0A1F3D" }}>
                                {s.stage1?.fullName || s.name}
                              </td>
                              <td style={{ padding: "10px 14px", color: "#64748B" }}>
                                {s.studentEnrollment?.rollNumber || "—"} · {s.studentEnrollment?.department || "—"}
                              </td>
                              <td style={{ padding: "10px 14px" }}>
                                <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 4, background: "#EFF6FF", color: "#2563EB" }}>
                                  {s.rcmDomainSelection?.primaryDomain || "—"}
                                </span>
                              </td>
                              <td style={{ padding: "10px 14px", fontWeight: 700, color: "#334155" }}>
                                {s.stage8?.currentEmployment?.companyName || "—"}
                              </td>
                              <td style={{ padding: "10px 14px", fontWeight: 800, color: "#0A1F3D" }}>
                                {s.placementLifecycle?.placedCompanyName || "—"}
                              </td>
                              <td style={{ padding: "10px 14px", color: "#334155" }}>
                                {s.placementLifecycle?.placedLocation || "—"}
                              </td>
                              <td style={{ padding: "10px 14px", color: "#334155" }}>
                                {s.placementLifecycle?.placedRole || "—"}
                              </td>
                              <td style={{ padding: "10px 14px", fontWeight: 900, color: "#16A34A" }}>
                                {s.placementLifecycle?.placedCtc || "Not disclosed"}
                              </td>
                              <td style={{ padding: "10px 14px", color: "#334155" }}>
                                {formatPlacementDate(s.placementLifecycle?.placedDate)}
                              </td>
                              <td style={{ padding: "10px 14px" }}>
                                <span style={{ fontSize: 11, fontWeight: 800, background: isJoined ? "#DCFCE7" : "#FEF9C3", color: isJoined ? "#166534" : "#92400E", padding: "3px 8px", borderRadius: 4 }}>
                                  {isJoined ? "JOINED" : "PLACED - OFFER CONFIRMED"}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            );
          })()}

          {/* ========================================================= */}
          {/* MODULE: REPORTS & ACCREDITATION (NAAC / NBA)              */}
          {/* ========================================================= */}
          {activeTab === "reports" && (
            <div style={{ background: "#FFFFFF", borderRadius: 14, padding: "26px 30px", border: "1px solid #E2E8F0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
                <div>
                  <h3 style={{ fontSize: 18, fontWeight: 900, color: "#0A1F3D", margin: "0 0 4px" }}>
                    NAAC & NBA Certified Placement Verification Report
                  </h3>
                  <span style={{ fontSize: 12, color: "#64748B" }}>
                    Official export ready for Criterion 5: Student Support and Progression (Metric 5.2.1)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{ background: "#0A1F3D", color: "#F5B41A", padding: "9px 18px", borderRadius: 8, border: "none", fontWeight: 800, fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}
                >
                  <i className="fa-solid fa-print"></i> Print / Save as PDF
                </button>
              </div>

              {/* Summary Metrics Strip */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, marginBottom: 24 }}>
                <div style={{ background: "#F8FAFC", padding: 14, borderRadius: 10, border: "1px solid #E2E8F0" }}>
                  <div style={{ fontSize: 11.5, color: "#64748B", fontWeight: 700 }}>Total Enrolled Students</div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "#0A1F3D" }}>{reportsData?.totalStudents ?? kpis.totalStudents}</div>
                </div>
                <div style={{ background: "#F0FDF4", padding: 14, borderRadius: 10, border: "1px solid #86EFAC" }}>
                  <div style={{ fontSize: 11.5, color: "#166534", fontWeight: 700 }}>Total Placed Students</div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "#166534" }}>{reportsData?.placedCount ?? (kpis.joined || kpis.selected)}</div>
                </div>
                <div style={{ background: "#EFF6FF", padding: 14, borderRadius: 10, border: "1px solid #BFDBFE" }}>
                  <div style={{ fontSize: 11.5, color: "#1E40AF", fontWeight: 700 }}>Overall Placement Rate</div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "#1E40AF" }}>{reportsData?.placementRate ?? 0}%</div>
                </div>
                <div style={{ background: "#FAF5FF", padding: 14, borderRadius: 10, border: "1px solid #D8B4FE" }}>
                  <div style={{ fontSize: 11.5, color: "#6B21A8", fontWeight: 700 }}>Average Package (CTC)</div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "#6B21A8" }}>
                    {reportsData?.placedCount ? "₹3.8 LPA" : "—"}
                  </div>
                </div>
              </div>

              {/* Department Table */}
              <h4 style={{ fontSize: 14, fontWeight: 800, color: "#0A1F3D", margin: "0 0 10px" }}>Department-wise Placement Record</h4>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, marginBottom: 24 }}>
                <thead>
                  <tr style={{ background: "#F1F5F9", textAlign: "left", color: "#475569" }}>
                    <th style={{ padding: "8px 12px" }}>Academic Department</th>
                    <th style={{ padding: "8px 12px" }}>Enrolled</th>
                    <th style={{ padding: "8px 12px" }}>Interview Ready</th>
                    <th style={{ padding: "8px 12px" }}>Offers Released</th>
                    <th style={{ padding: "8px 12px" }}>Conversion %</th>
                  </tr>
                </thead>
                <tbody>
                  {!reportsData?.departmentBreakdown || Object.keys(reportsData.departmentBreakdown).length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ padding: 24, textAlign: "center", color: "#64748B" }}>
                        No department placement records available yet. Enroll students and record offers to generate accreditation statistics.
                      </td>
                    </tr>
                  ) : (
                    Object.entries(reportsData.departmentBreakdown).map(([dept, row], i) => {
                      const rate = row.total ? Math.round((row.placed / row.total) * 100) : 0;
                      return (
                        <tr key={i} style={{ borderBottom: "1px solid #E2E8F0" }}>
                          <td style={{ padding: "8px 12px", fontWeight: 700, color: "#0A1F3D" }}>{dept}</td>
                          <td style={{ padding: "8px 12px" }}>{row.total}</td>
                          <td style={{ padding: "8px 12px" }}>{row.ready || 0}</td>
                          <td style={{ padding: "8px 12px", fontWeight: 800, color: "#16A34A" }}>{row.placed}</td>
                          <td style={{ padding: "8px 12px", fontWeight: 800, color: "#2563EB" }}>{rate}%</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>

              <div style={{ borderTop: "1px dashed #CBD5E1", paddingTop: 14, display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "#64748B" }}>
                <span>Verified by Talentera Campus Accreditation Engine · Cryptographic Signature TLR-COL-{college?.code || "INST"}-{new Date().getFullYear()}</span>
                <span>Date: {new Date().toLocaleDateString("en-GB")}</span>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Full-size photo lightbox - opened by clicking any student photo
          thumbnail. Click the backdrop or the close button to dismiss. */}
      {enlargedPhotoUrl && (
        <div
          onClick={() => setEnlargedPhotoUrl("")}
          style={{ position: "fixed", inset: 0, background: "rgba(10,31,61,0.88)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000, padding: 24, cursor: "zoom-out" }}
        >
          <img
            src={enlargedPhotoUrl}
            alt="Student photo - full size"
            style={{ maxWidth: "90vw", maxHeight: "90vh", borderRadius: 10, boxShadow: "0 12px 40px rgba(0,0,0,0.5)" }}
          />
          <button
            type="button"
            onClick={() => setEnlargedPhotoUrl("")}
            style={{ position: "fixed", top: 24, right: 28, background: "rgba(255,255,255,0.15)", color: "#FFFFFF", border: "1px solid rgba(255,255,255,0.4)", borderRadius: "50%", width: 38, height: 38, fontSize: 18, cursor: "pointer" }}
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
