import TimeEstimate from "../components/TimeEstimate.jsx";
import { REGISTRATION_TIMINGS } from "../data/registrationTimings.js";
import React, { useState, useEffect, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { safeJson } from "../utils/safeJson.js";

// Specialized Modular Components
import { MobileNavButton, MobileNavBackdrop, useCloseOnDesktop } from "../components/MobileNav.jsx";
import StageTracker8Dots from "../components/academy/StageTracker8Dots";
import LogoutButton from "../components/LogoutButton.jsx";
import useLive from "../utils/useLive.js";
import { slotText } from "../components/HiringProgress.jsx";
import InterviewsKanban from "../components/academy/InterviewsKanban";
import BatchInterviewHeatmap from "../components/academy/BatchInterviewHeatmap";
import UploadAndInvitesEngine from "../components/academy/UploadAndInvitesEngine";
import ApprovalsQueue from "../components/academy/ApprovalsQueue";
import AcademyAssessmentModule from "../components/academy/AcademyAssessmentModule";
import AcademyCompanyData from "../components/academy/AcademyCompanyData";
import AcademyGalleryManager from "../components/academy/AcademyGalleryManager";
import AcademyPaymentOptions from "../components/academy/AcademyPaymentOptions";
import AcademyCourses from "../components/academy/AcademyCourses";
import AcademyReferrals from "../components/academy/AcademyReferrals";
import AcademyCollegeMous from "../components/academy/AcademyCollegeMous";
import CustomReportModal from "../components/academy/CustomReportModal";
import PlacementCertModal from "../components/academy/PlacementCertModal";
import MonthlyReportModal from "../components/academy/MonthlyReportModal";
import StudentDetailModal from "../components/academy/StudentDetailModal";
import AcademyKycForm from "../components/academy/AcademyKycForm";
import "../styles/academyOS.css";

import {
  Home,
  ShieldAlert,
  Users,
  UploadCloud,
  Layers,
  CheckSquare,
  GitPullRequest,
  BookOpen,
  FileQuestion,
  Video,
  Award,
  TrendingUp,
  Settings as SettingsIcon,
  LogOut,
  AlertTriangle,
  Send,
  MessageCircle,
  FileText,
  Printer,
  Sparkles,
  RefreshCw,
  Search,
  Filter,
  Eye,
  ShieldCheck,
  Building2,
  Calendar,
  Briefcase,
  Bell,
  CheckCircle2,
  Clock,
  ChevronRight,
  Plus,
  UserCheck,
  Download,
  Flame,
  ArrowRight,
  Lock,
  PieChart,
} from "lucide-react";

import Icon from "../components/Icon.jsx";
// RCM Domain / Training Course options - kept in sync with the Bulk Upload &
// Invite Engine's DEFAULT_COURSES list so "Domain" means the same thing
// everywhere in the academy portal. "Other" lets an academy running a course
// outside this fixed list type its own name in.
const DOMAIN_OPTIONS = ["Medical Coding", "Medical Billing", "AR Calling", "Other"];

// Minimum Talentera Score (%) a candidate needs to be eligible for employer
// matching / interviews. Below this, the candidate tracker offers a one-click
// Retake so the academy can unlock Stage 4 (Assessment) for another attempt
// instead of the candidate staying stuck. Keep in sync with
// TALENTERA_PASS_PERCENTAGE in backend/utils/talenteraScore.js.
const TALENTERA_PASS_PERCENTAGE = 75;

// Ready-made "Batch 1(<Month> <Year>)" names for the current and next year, so
// staff can pick a correctly-formatted batch name instead of typing it out by
// hand. Kept in sync with the same list in UploadAndInvitesEngine.jsx. The
// Assigned Batch field stays free text underneath this picker, so a second/third
// batch in the same month (Batch 2, Batch 3, ...) can still be typed in directly.
const EDIT_MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function getEditBatchNameOptions() {
  const year = new Date().getFullYear();
  return [
    ...EDIT_MONTH_ABBR.map((m) => `Batch 1(${m} ${year})`),
    ...EDIT_MONTH_ABBR.map((m) => `Batch 1(${m} ${year + 1})`),
  ];
}
const EDIT_BATCH_NAME_OPTIONS = getEditBatchNameOptions();

const TRACKER_STAGES = [
  { num: 1, title: "Basic + Aadhaar", desc: "Indian ID verified", who: "Candidate" },
  { num: 2, title: "Academy & Training", desc: "Course validation & academy sign-off", who: "Academy Sign-off" },
  { num: 3, title: "Certifications", desc: "AAPC / AHIMA credentials", who: "Auto-Verified" },
  { num: 4, title: "Talentera Assessment", desc: "Foundation & MCQ scores", who: "Proctored Engine" },
  { num: 5, title: "Portfolio Video", desc: "Video + AI interview", who: "Academy Review" },
  { num: 6, title: "Live Chart Practice", desc: "Medical charts audited", who: "Practice Lab" },
];
const TRACKER_STATUS_META = {
  completed: { label: "Completed", bg: "#DCFCE7", color: "#15803D", border: "#86EFAC" },
  in_progress: { label: "In progress", bg: "#FEF3C7", color: "#B45309", border: "#FDE68A" },
  pending: { label: "Pending", bg: "#FEE2E2", color: "#B91C1C", border: "#FCA5A5" },
  rejected: { label: "Rejected", bg: "#FEE2E2", color: "#991B1B", border: "#F87171" },
};
const trackerStatusOf = (student, idx) => (student.registrationPending ? "pending" : (student.stages || [])[idx]?.status || "pending");
const trackerLabelOf = (student, idx) => (student.registrationPending ? "Candidate has not registered yet" : (student.stages || [])[idx]?.statusLabel || "");

const BATCH_STATUS_STYLE = {
  Draft: { bg: "#F1F5F9", color: "#475569" },
  Upcoming: { bg: "#DBEAFE", color: "#1D4ED8" },
  Active: { bg: "#DCFCE7", color: "#15803D" },
  Completed: { bg: "#EDE9FE", color: "#6D28D9" },
  Archived: { bg: "#E2E8F0", color: "#64748B" },
};
const fmtBatchDay = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

export default function AcademyPortal() {
  const navigate = useNavigate();
  const location = useLocation();

  // 14 Operational Modules:
  // home | candidates | upload | assessment | verification | scores | profile_live | company_activity (Company Data) | interviews | placements | analytics | notifications | settings
  const [activeMod, setActiveMod] = useState("home");
  // Ticks every minute so the greeting / month label always match the viewer's real time.
  const [clockNow, setClockNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setClockNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Sync activeMod with URL pathname
  useEffect(() => {
    const path = location.pathname.replace(/\/$/, "");
    if (path === "/academy/kyc") {
      if (dashData?.isBranchCoordinator) {
        setActiveMod("home");
      } else {
        setActiveMod("kyc");
      }
    } else if (path === "/academy/dashboard" || path === "/academy") {
      setActiveMod("home");
    } else if (path.startsWith("/academy/candidates")) {
      setActiveMod("candidates");
    } else if (path.startsWith("/academy/upload")) {
      setActiveMod("upload");
    } else if (path.startsWith("/academy/invites")) {
      // Invitations now live inside Upload Candidates
      setActiveMod("upload");
    } else if (path.startsWith("/academy/assessment")) {
      setActiveMod("assessment");
    } else if (path.startsWith("/academy/verification")) {
      setActiveMod("verification");
    } else if (path.startsWith("/academy/approvals")) {
      // Stage 2 sign-off now lives inside the Verification Tracker
      setActiveMod("verification");
    } else if (path.startsWith("/academy/courses")) {
      setActiveMod("academy_courses");
    } else if (path.startsWith("/academy/scores")) {
      setActiveMod("scores");
    } else if (path.startsWith("/academy/profile-live")) {
      setActiveMod("profile_live");
    } else if (path.startsWith("/academy/company-activity") || path.startsWith("/academy/company-data")) {
      setActiveMod("company_activity");
    } else if (path.startsWith("/academy/interviews")) {
      setActiveMod("interviews");
    } else if (path.startsWith("/academy/placements")) {
      setActiveMod("placements");
    } else if (path.startsWith("/academy/payments")) {
      setActiveMod("payments");
    } else if (path.startsWith("/academy/referrals")) {
      setActiveMod("referrals");
    } else if (path.startsWith("/academy/college-mous")) {
      setActiveMod("college_mous");
    } else if (path.startsWith("/academy/analytics")) {
      setActiveMod("analytics");
    } else if (path.startsWith("/academy/notifications")) {
      setActiveMod("notifications");
    } else if (path.startsWith("/academy/settings")) {
      setActiveMod("settings");
    }
  }, [location.pathname]);

  const handleNavigateMod = (modId) => {
    if (modId === "kyc" && dashData?.isBranchCoordinator) modId = "home";
    if (modId === "invites") modId = "upload";
    if (modId === "approvals") modId = "verification";
    setActiveMod(modId);
    const routeMap = {
      kyc: "/academy/kyc",
      home: "/academy/dashboard",
      candidates: "/academy/candidates",
      upload: "/academy/upload",
      assessment: "/academy/assessment",
      verification: "/academy/verification",
      academy_courses: "/academy/courses",
      scores: "/academy/scores",
      profile_live: "/academy/profile-live",
      company_activity: "/academy/company-data",
      interviews: "/academy/interviews",
      placements: "/academy/placements",
      payments: "/academy/payments",
      analytics: "/academy/analytics",
      referrals: "/academy/referrals",
      college_mous: "/academy/college-mous",
      notifications: "/academy/notifications",
      settings: "/academy/settings",
    };
    if (routeMap[modId] && location.pathname !== routeMap[modId]) {
      navigate(routeMap[modId]);
    }
  };

  // Backend Data State
  const [dashData, setDashData] = useState(null);
  const [stuckStudents, setStuckStudents] = useState([]);
  const [scoresData, setScoresData] = useState(null);
  const [liveProfilesData, setLiveProfilesData] = useState([]);
  const [notificationsData, setNotificationsData] = useState({ notifications: [], categories: {}, unreadCount: 0 });
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [placementConfirmations, setPlacementConfirmations] = useState([]);

  // Candidate Directory Filter States
  const [candidateSummaryTab, setCandidateSummaryTab] = useState("All Candidates");
  const [candidateSearch, setCandidateSearch] = useState("");
  const [candidateBatchFilter, setCandidateBatchFilter] = useState("All");
  const [candidateSpecialtyFilter, setCandidateSpecialtyFilter] = useState("All");
  const [candidateStatusFilter, setCandidateStatusFilter] = useState("All");
  const [candidateTypeFilter, setCandidateTypeFilter] = useState("All");
  const [candidateStageFilter, setCandidateStageFilter] = useState("All");
  const [candidateScoreFilter, setCandidateScoreFilter] = useState("All");
  const [candidateCertFilter, setCandidateCertFilter] = useState("All");
  const [candidateReadinessFilter, setCandidateReadinessFilter] = useState("All");

  // Sub-tab states for sub-modules
  const [interviewSubTab, setInterviewSubTab] = useState("kanban"); // 'kanban' | 'heatmap'
  const [settingsSubTab, setSettingsSubTab] = useState("Account");
  const [notifCategoryFilter, setNotifCategoryFilter] = useState("all");

  // Modals & Details
  const [selectedStudentForDetail, setSelectedStudentForDetail] = useState(null);
  const [selectedCertData, setSelectedCertData] = useState(null);
  const [showMonthlyReportModal, setShowMonthlyReportModal] = useState(false);
  const [showCustomReportModal, setShowCustomReportModal] = useState(false);
  const [showCreateBatchModal, setShowCreateBatchModal] = useState(false);
  const [showAddCourseModal, setShowAddCourseModal] = useState(false);
  const [editCourseModal, setEditCourseModal] = useState(null); // { _id, title, category, duration, totalHrs, syllabus } | null
  const [editCourseSaving, setEditCourseSaving] = useState(false);
  const [showAddQuestionModal, setShowAddQuestionModal] = useState(false);
  const [showAddPlacementModal, setShowAddPlacementModal] = useState(false);
  const [showDisputeModal, setShowDisputeModal] = useState({ open: false, placement: null, reason: "" });
  const [toastMsg, setToastMsg] = useState(null);

  // Branch & Placement Coordinator States
  const [selectedBranchFilter, setSelectedBranchFilter] = useState("all");
  const [branchesList, setBranchesList] = useState([]);
  const [showAddBranchModal, setShowAddBranchModal] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [newBranchCity, setNewBranchCity] = useState("");
  const [newBranchState, setNewBranchState] = useState("");
  const [newBranchPhone, setNewBranchPhone] = useState("");
  const [newBranchAddress, setNewBranchAddress] = useState("");
  const [newCoordName, setNewCoordName] = useState("");
  const [newCoordDesignation, setNewCoordDesignation] = useState("Placement Coordinator");
  const [newCoordEmail, setNewCoordEmail] = useState("");
  const [newCoordMobile, setNewCoordMobile] = useState("");
  const [savingBranch, setSavingBranch] = useState(false);

  // Batch Creation Inputs
  const [newBatchCode, setNewBatchCode] = useState("");
  const [newBatchCourse, setNewBatchCourse] = useState("Medical Coding");
  const [newBatchBranch, setNewBatchBranch] = useState("Coimbatore");
  const [trackerStatus, setTrackerStatus] = useState("All");
  const [trackerStage, setTrackerStage] = useState("All");
  const [trackerSearch, setTrackerSearch] = useState("");
  const [newBatchStart, setNewBatchStart] = useState("");
  const [newBatchEnd, setNewBatchEnd] = useState("");
  const [newBatchMode, setNewBatchMode] = useState("Online");
  const [newBatchCapacity, setNewBatchCapacity] = useState("");
  const [newBatchStatus, setNewBatchStatus] = useState("Upcoming");

  // Other Form Inputs
  const [newCourseTitle, setNewCourseTitle] = useState("");
  const [newCourseCategory, setNewCourseCategory] = useState("Medical Coding");
  const [newCourseDuration, setNewCourseDuration] = useState("3 MONTHS");
  const [newCourseHrs, setNewCourseHrs] = useState("120");
  const [newCourseSyllabus, setNewCourseSyllabus] = useState("ICD-10-CM, CPT Modifiers, Capstone");

  const [newQuestionText, setNewQuestionText] = useState("");
  const [newQuestionTopic, setNewQuestionTopic] = useState("HCC");
  const [newQuestionType, setNewQuestionType] = useState("mcq");
  const [newQuestionDiff, setNewQuestionDiff] = useState("Mid");
  const [newQuestionMarks, setNewQuestionMarks] = useState("1");
  const [newQuestionOptions, setNewQuestionOptions] = useState(["", "", "", ""]);
  const [newQuestionAnswer, setNewQuestionAnswer] = useState("0"); // MCQ: index of correct option; otherwise typed answer
  const [editingQuestionId, setEditingQuestionId] = useState(null); // null = adding a new question

  const [newStudentName, setNewStudentName] = useState("");
  const [newPlacementCandidateId, setNewPlacementCandidateId] = useState("");
  const [newStudentRole, setNewStudentRole] = useState("");
  const [newCompany, setNewCompany] = useState("");
  const [newCtc, setNewCtc] = useState("");
  const [newPlacementSource, setNewPlacementSource] = useState("");
  const [newJoiningStatus, setNewJoiningStatus] = useState("");
  const [newJoiningDate, setNewJoiningDate] = useState("");
  const [newOfferLetter, setNewOfferLetter] = useState("");
  const [offerTracker, setOfferTracker] = useState({ rows: [], summary: {} });
  const [placementAutoFilled, setPlacementAutoFilled] = useState({}); // { company, role, ctc } -> true when the value shown was pulled from a real platform hire record, not typed
  const [placementLookupLoading, setPlacementLookupLoading] = useState(false);

  const resetPlacementForm = () => {
    setNewStudentName("");
    setNewPlacementCandidateId("");
    setNewStudentRole("");
    setNewCompany("");
    setNewCtc("");
    setNewPlacementSource("");
    setNewJoiningStatus("");
    setNewJoiningDate("");
    setNewOfferLetter("");
    setPlacementAutoFilled({});
  };

  // Selecting a real candidate from the roster checks whether they already
  // have a genuine, verified platform hire on file (PlacementConfirmation)
  // and, only then, offers to pre-fill company/role/CTC from it - visibly
  // marked as auto-filled and still fully editable. No candidate match, no
  // fill: the fields simply stay blank for the academy to type themselves.
  const handlePlacementCandidateSelect = async (studentId) => {
    const student = students.find((s) => String(s.id) === String(studentId));
    setNewPlacementCandidateId(studentId);
    setNewStudentName(student ? student.name : "");
    setNewCompany("");
    setNewStudentRole("");
    setNewCtc("");
    setPlacementAutoFilled({});
    if (!studentId) return;

    setPlacementLookupLoading(true);
    try {
      const res = await fetch(`/api/academy/candidates/${studentId}/placement-info`, {
        headers: { ...getAuthHeader() },
      });
      const data = await safeJson(res);
      if (res.ok && data.found) {
        setNewCompany(data.company || "");
        setNewStudentRole(data.role || "");
        setNewCtc(data.ctc || "");
        setPlacementAutoFilled({
          company: Boolean(data.company),
          role: Boolean(data.role),
          ctc: Boolean(data.ctc),
        });
      }
    } catch (err) {
      console.error("Placement info lookup error:", err);
    } finally {
      setPlacementLookupLoading(false);
    }
  };

  // Settings Edit Inputs
  const [setAcademyName, setSetAcademyName] = useState("");
  const [setAdminName, setSetAdminName] = useState("");
  const [setEmailAddr, setSetEmailAddr] = useState("");
  const [setPhoneNum, setSetPhoneNum] = useState("");
  const [setSpecialtyName, setSetSpecialtyName] = useState("");
  const [setHQ, setSetHQ] = useState("");

  // Edit & Delete Candidate State
  const [actionDropdownCandId, setActionDropdownCandId] = useState(null);
  const [editCandidateModal, setEditCandidateModal] = useState(null);
  const [editCandidateSaving, setEditCandidateSaving] = useState(false);

  const token = localStorage.getItem("talentera_academy_token") || "";
  const [mobNav, setMobNav] = useState(false); // phone: sidebar drawer
  useCloseOnDesktop(mobNav, setMobNav);

  const getAuthHeader = () => {
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const showToast = (msg, type = "success") => {
    setToastMsg({ msg, type });
    setTimeout(() => setToastMsg(null), 4000);
  };

  const handleDeleteCandidate = async (candidateId, candidateName) => {
    if (
      !window.confirm(
        `Are you sure you want to remove ${candidateName || "this candidate"} from your academy dashboard? This will delete associated invites.`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/academy/students/${candidateId}`, {
        method: "DELETE",
        headers: { ...getAuthHeader() },
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(data?.message || "Candidate removed successfully.", "success");
        fetchDashboardData();
      } else {
        showToast(data?.message || "Failed to remove candidate.", "error");
      }
    } catch (err) {
      console.error("Delete candidate error:", err);
      showToast("Error removing candidate.", "error");
    }
  };

  const handleSaveCandidateEdit = async (e) => {
    e.preventDefault();
    if (!editCandidateModal) return;
    if (!editCandidateModal.batchCode || !editCandidateModal.batchCode.trim()) {
      showToast("Please enter an Assigned Batch (e.g. Batch 1(Jan 2026)).", "error");
      return;
    }
    if (editCandidateModal.specialty === "Other" && !editCandidateModal.specialtyOther?.trim()) {
      showToast('Please type the domain name for "Other".', "error");
      return;
    }
    setEditCandidateSaving(true);
    try {
      const effectiveSpecialty = editCandidateModal.specialty === "Other" ? editCandidateModal.specialtyOther.trim() : editCandidateModal.specialty;
      const payload = {
        ...editCandidateModal,
        specialty: effectiveSpecialty,
        experienceRange: editCandidateModal.experience === "Experienced" ? editCandidateModal.experienceRange : "",
        expectedSalaryLpa: editCandidateModal.experience === "Fresher" ? "" : editCandidateModal.expectedSalaryLpa,
      };
      delete payload.specialtyOther;
      const res = await fetch(`/api/academy/students/${editCandidateModal.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify(payload),
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(data?.message || "Candidate details updated successfully!", "success");
        setEditCandidateModal(null);
        fetchDashboardData();
      } else {
        showToast(data?.message || "Failed to update candidate.", "error");
      }
    } catch (err) {
      console.error("Update candidate error:", err);
      showToast("Error updating candidate.", "error");
    } finally {
      setEditCandidateSaving(false);
    }
  };

  const fetchBranches = async () => {
    try {
      const res = await fetch("/api/academy/branches", {
        headers: { ...getAuthHeader() },
      });
      const data = await safeJson(res);
      if (res.ok && data?.branches) {
        setBranchesList(data.branches);
      }
    } catch (err) {
      console.error("Fetch branches error:", err);
    }
  };

  const handleAddBranchSubmit = async (e) => {
    e.preventDefault();
    if (!newBranchName.trim()) {
      showToast("Please enter a branch name.", "error");
      return;
    }
    setSavingBranch(true);
    try {
      const res = await fetch("/api/academy/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({
          name: newBranchName,
          city: newBranchCity,
          state: newBranchState,
          phone: newBranchPhone,
          address: newBranchAddress,
          coordinatorName: newCoordName,
          coordinatorDesignation: newCoordDesignation,
          coordinatorEmail: newCoordEmail,
          coordinatorMobile: newCoordMobile,
          sendInvite: true,
        }),
      });
      const data = await safeJson(res);
      if (res.ok && data?.success) {
        showToast(data.message || "Branch registered successfully!", "success");
        setShowAddBranchModal(false);
        setNewBranchName("");
        setNewBranchCity("");
        setNewBranchState("");
        setNewBranchPhone("");
        setNewBranchAddress("");
        setNewCoordName("");
        setNewCoordDesignation("Placement Coordinator");
        setNewCoordEmail("");
        setNewCoordMobile("");
        fetchBranches();
        fetchDashboardData();
      } else {
        showToast(data?.message || "Failed to add branch.", "error");
      }
    } catch (err) {
      console.error("Add branch error:", err);
      showToast("Error adding branch.", "error");
    } finally {
      setSavingBranch(false);
    }
  };

  const handleResendInvite = async (coordinatorId, email) => {
    try {
      const res = await fetch("/api/academy/branches/resend-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ coordinatorId, email }),
      });
      const data = await safeJson(res);
      if (res.ok && data?.success) {
        showToast(data.message || `Invitation resent to ${email}!`, "success");
        fetchBranches();
      } else {
        showToast(data?.message || "Failed to resend invite.", "error");
      }
    } catch (err) {
      showToast("Error resending invite.", "error");
    }
  };

  const fetchDashboardData = async (branchOverride) => {
    try {
      const bParam = branchOverride !== undefined ? branchOverride : (selectedBranchFilter !== "all" ? selectedBranchFilter : "");
      const url = bParam ? `/api/academy/dashboard?branch=${encodeURIComponent(bParam)}` : "/api/academy/dashboard";
      const res = await fetch(url, {
        headers: { ...getAuthHeader() },
      });
      if (res.status === 401) {
        navigate("/academy/login");
        return;
      }
      const data = await safeJson(res);
      if (data) {
        setDashData(data);
        if (data.isBranchCoordinator) {
          setSettingsSubTab("Branches & Coordinators");
        }
        if (data.academy) {
          // Account Profile now reads from the Institutional KYC record first
          // (the data the academy actually submitted for Staff audit), falling
          // back to the base account fields for anything not yet filled in
          // there (e.g. before a first KYC submission).
          const kd = data.academy.kycData || {};
          setSetAcademyName(kd.legalEntityName || data.academy.name || "");
          setSetAdminName(kd.signatoryName || data.academy.primaryAdmin || data.academy.contactName || "");
          setSetEmailAddr(kd.signatoryEmail || data.academy.email || "");
          setSetPhoneNum(kd.signatoryMobile || data.academy.phone || "");
          setSetSpecialtyName(kd.primarySpecialty || data.academy.specialty || "Medical Coding");
          setSetHQ(kd.city || data.academy.headquarters || "");
        }
      }
    } catch (err) {
      console.error("Fetch dashboard error:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchStuckStudents = async () => {
    try {
      const res = await fetch("/api/academy/stuck-students?days_idle=5", {
        headers: { ...getAuthHeader() },
      });
      const data = await safeJson(res);
      if (data && data.stuckStudents) {
        setStuckStudents(data.stuckStudents);
      }
    } catch (err) {
      console.error("Fetch stuck students error:", err);
    }
  };

  const fetchApprovalsCount = async () => {
    try {
      const res = await fetch("/api/academy/approvals", {
        headers: { ...getAuthHeader() },
      });
      const data = await safeJson(res);
      if (data && data.totalPending !== undefined) {
        setPendingApprovalsCount(data.totalPending);
      }
    } catch (err) {
      console.error("Fetch approvals count error:", err);
    }
  };

  const fetchScoresAnalytics = async () => {
    try {
      const res = await fetch("/api/academy/scores-analytics", {
        headers: { ...getAuthHeader() },
      });
      const data = await safeJson(res);
      if (data) {
        setScoresData(data);
      }
    } catch (err) {
      console.error("Fetch scores analytics error:", err);
    }
  };

  const fetchLiveProfiles = async () => {
    try {
      const res = await fetch("/api/academy/live-profiles", {
        headers: { ...getAuthHeader() },
      });
      const data = await safeJson(res);
      if (data && data.liveProfiles) {
        setLiveProfilesData(data.liveProfiles);
      }
    } catch (err) {
      console.error("Fetch live profiles error:", err);
    }
  };

  const fetchNotifications = async () => {
    try {
      const res = await fetch("/api/academy/notifications", {
        headers: { ...getAuthHeader() },
      });
      const data = await safeJson(res);
      if (data) {
        setNotificationsData(data);
      }
    } catch (err) {
      console.error("Fetch notifications error:", err);
    }
  };

  const fetchPlacementConfirmations = async () => {
    try {
      const res = await fetch("/api/academy/placements/confirmations", {
        headers: { ...getAuthHeader() },
      });
      const data = await safeJson(res);
      if (data && data.confirmations) {
        setPlacementConfirmations(data.confirmations);
      }
    } catch (err) {
      console.error("Fetch placement confirmations error:", err);
    }
  };

  const fetchOfferTracker = async () => {
    try {
      const res = await fetch("/api/academy/placements/offer-tracker", { headers: { ...getAuthHeader() } });
      const data = await safeJson(res);
      if (data && Array.isArray(data.rows)) setOfferTracker({ rows: data.rows, summary: data.summary || {} });
    } catch (err) {
      console.error("Fetch offer tracker error:", err);
    }
  };

  useEffect(() => {
    fetchOfferTracker();
    fetchDashboardData();
    fetchBranches();
    fetchStuckStudents();
    fetchApprovalsCount();
    fetchScoresAnalytics();
    fetchLiveProfiles();
    fetchNotifications();
    fetchPlacementConfirmations();
  }, [token]);

  const shownNotifications = (notifCategoryFilter === "all" ? notificationsData.notifications : notificationsData.categories?.[notifCategoryFilter]) || [];

  // Companies move students at any time: keep the lists that show hiring stages current while they are open.
  useLive(() => {
    if (["home", "candidates"].includes(activeMod)) fetchDashboardData();
    if (activeMod === "placements") { fetchOfferTracker(); fetchPlacementConfirmations(); }
    fetchNotifications();
  }, { ms: 45000 });

  // Bulk Reminder Action (WhatsApp, SMS, Email)
  const handleBulkNudge = async (channel = "all", reminderType = "general") => {
    try {
      const res = await fetch("/api/academy/students/bulk-nudge", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({
          studentIds: stuckStudents.map((s) => s.id),
          channel,
          reminderType,
        }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(data.message || "Bulk reminder sent successfully via WhatsApp, SMS, and Email!");
      } else {
        showToast(data.message || "Failed to send bulk reminder.", "error");
      }
    } catch (err) {
      showToast("Error sending bulk reminder.", "error");
    }
  };

  // Single Candidate Reminder (WhatsApp, SMS, Email)
  const handleSingleNudge = async (candId, name, reminderType = "general") => {
    try {
      const res = await fetch(`/api/academy/students/${candId}/nudge`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ channel: "all", reminderType }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(data.message || `Reminder sent to ${name} via WhatsApp, SMS, and Email!`);
      } else {
        showToast(data.message || "Failed to send reminder.", "error");
      }
    } catch (err) {
      showToast("Error sending reminder.", "error");
    }
  };


  // Submit Placement Dispute
  const handleDisputeSubmit = async () => {
    if (!showDisputeModal.reason.trim()) {
      showToast("Please specify the dispute reason.", "error");
      return;
    }
    try {
      const res = await fetch("/api/academy/placements/dispute", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({
          placementId: showDisputeModal.placement?._id,
          candidateName: showDisputeModal.placement?.candidateName || showDisputeModal.placement?.studentName,
          company: showDisputeModal.placement?.companyName || showDisputeModal.placement?.company,
          issueType: "Verification Dispute",
          description: showDisputeModal.reason.trim(),
        }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(data.message || "Placement dispute submitted for audit review.");
        setShowDisputeModal({ open: false, placement: null, reason: "" });
      } else {
        showToast(data.message || "Failed to submit dispute.", "error");
      }
    } catch (err) {
      showToast("Error submitting dispute.", "error");
    }
  };

  // Confirm a pending placement (a real, company-verified hire waiting on
  // the academy's review) - moves it into the official Placement Records
  // table and updates every count derived from it (Home KPIs, Analytics
  // funnel). Does NOT touch anything the academy hasn't reviewed.
  const [confirmingPlacementId, setConfirmingPlacementId] = useState(null);
  const handleConfirmPendingPlacement = async (confirmationId) => {
    setConfirmingPlacementId(confirmationId);
    try {
      const res = await fetch(`/api/academy/placements/${confirmationId}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(data.message || "Placement confirmed!");
        fetchPlacementConfirmations();
        fetchDashboardData();
      } else {
        showToast(data.message || "Failed to confirm placement.", "error");
      }
    } catch (err) {
      showToast("Error confirming placement.", "error");
    } finally {
      setConfirmingPlacementId(null);
    }
  };

  // Create Batch Form Submission
  const handleCreateBatch = async (e) => {
    e.preventDefault();
    if (!newBatchCode.trim()) {
      showToast("Please enter a batch code.", "error");
      return;
    }
    if (newBatchStart && newBatchEnd && newBatchEnd < newBatchStart) {
      showToast("Expected end date must be on or after the start date.", "error");
      return;
    }
    if (newBatchCapacity !== "" && (!Number.isInteger(Number(newBatchCapacity)) || Number(newBatchCapacity) < 1)) {
      showToast("Batch capacity must be a whole number of 1 or more.", "error");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/academy/create-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({
          code: newBatchCode.trim(),
          course: newBatchCourse,
          branch: newBatchBranch,
          startDate: newBatchStart || undefined,
          endDate: newBatchEnd || undefined,
          trainingMode: newBatchMode,
          capacity: newBatchCapacity === "" ? undefined : Number(newBatchCapacity),
          status: newBatchStatus,
        }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(data.message || `Batch ${newBatchCode} created successfully!`);
        setShowCreateBatchModal(false);
        setNewBatchCode("");
        setNewBatchStart("");
        setNewBatchEnd("");
        setNewBatchMode("Online");
        setNewBatchCapacity("");
        setNewBatchStatus("Upcoming");
        fetchDashboardData();
      } else {
        showToast(data.message || "Failed to create batch.", "error");
      }
    } catch (err) {
      showToast("Error creating batch.", "error");
    } finally {
      setSaving(false);
    }
  };

  // Add Course
  const handleAddCourse = async (e) => {
    e.preventDefault();
    if (!newCourseTitle.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/academy/create-course", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({
          title: newCourseTitle.trim(),
          category: newCourseCategory,
          duration: newCourseDuration,
          totalHrs: newCourseHrs,
          syllabus: newCourseSyllabus,
        }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(data.message || "Course added to curriculum!");
        setShowAddCourseModal(false);
        setNewCourseTitle("");
        fetchDashboardData();
      } else {
        showToast(data.message || "Failed to add course.", "error");
      }
    } catch (err) {
      showToast("Error adding course.", "error");
    } finally {
      setSaving(false);
    }
  };

  // Edit Course
  const handleUpdateCourse = async (e) => {
    e.preventDefault();
    if (!editCourseModal || !editCourseModal.title.trim()) return;
    setEditCourseSaving(true);
    try {
      const res = await fetch(`/api/academy/courses/${editCourseModal._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({
          title: editCourseModal.title.trim(),
          category: editCourseModal.category,
          duration: editCourseModal.duration,
          totalHrs: editCourseModal.totalHrs,
          syllabus: editCourseModal.syllabus,
        }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(data.message || "Course updated!");
        setEditCourseModal(null);
        fetchDashboardData();
      } else {
        showToast(data.message || "Failed to update course.", "error");
      }
    } catch (err) {
      showToast("Error updating course.", "error");
    } finally {
      setEditCourseSaving(false);
    }
  };

  // Delete Course
  const handleDeleteCourse = async (courseId, title) => {
    if (!window.confirm(`Remove "${title}" from the curriculum? This cannot be undone.`)) return;
    setEditCourseSaving(true);
    try {
      const res = await fetch(`/api/academy/courses/${courseId}`, {
        method: "DELETE",
        headers: { ...getAuthHeader() },
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(data.message || "Course removed.");
        setEditCourseModal(null);
        fetchDashboardData();
      } else {
        showToast(data.message || "Failed to delete course.", "error");
      }
    } catch (err) {
      showToast("Error deleting course.", "error");
    } finally {
      setEditCourseSaving(false);
    }
  };

  // Add Question
  const resetQuestionForm = (type = "mcq") => {
    setEditingQuestionId(null);
    setNewQuestionType(type);
    setNewQuestionText("");
    setNewQuestionOptions(["", "", "", ""]);
    setNewQuestionAnswer(type === "mcq" ? "0" : "");
  };

  const openEditQuestion = (q) => {
    const t = String(q.type || "mcq").toLowerCase();
    const type = ["mcq", "fill_blank", "qa"].includes(t) ? t : "mcq";
    const opts = Array.isArray(q.options) && q.options.length > 0 ? [...q.options] : ["", "", "", ""];
    while (type === "mcq" && opts.length < 4) opts.push("");
    setEditingQuestionId(q._id);
    setNewQuestionType(type);
    setNewQuestionText(q.question || "");
    setNewQuestionTopic(q.topic || "HCC");
    setNewQuestionDiff(q.difficulty || "Mid");
    setNewQuestionMarks(String(q.marks ?? 1));
    setNewQuestionOptions(opts);
    setNewQuestionAnswer(type === "mcq" ? String(q.answer || "0") : String(q.answer || ""));
    setShowAddQuestionModal(true);
  };

  const handleAddQuestion = async (e, addAnother = false) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!newQuestionText.trim()) { showToast("Please type the question.", "error"); return; }
    if (newQuestionType === "mcq") {
      const filled = newQuestionOptions.filter((o) => o.trim());
      if (filled.length < 2) { showToast("Add at least two answer options.", "error"); return; }
      if (!newQuestionOptions[Number(newQuestionAnswer)]?.trim()) { showToast("Select which option is the correct answer.", "error"); return; }
    }
    if (newQuestionType === "fill_blank" && !newQuestionAnswer.trim()) { showToast("Enter the correct answer for the blank.", "error"); return; }
    setSaving(true);
    try {
      const res = await fetch(editingQuestionId ? `/api/academy/questions/${editingQuestionId}` : "/api/academy/add-question", {
        method: editingQuestionId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({
          question: newQuestionText.trim(),
          topic: newQuestionTopic,
          type: newQuestionType,
          difficulty: newQuestionDiff,
          marks: newQuestionMarks,
          options: newQuestionType === "mcq" ? newQuestionOptions : [],
          answer: newQuestionAnswer,
        }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(data.message || "Question saved to bank!");
        if (addAnother && !editingQuestionId) resetQuestionForm(newQuestionType);
        else { setShowAddQuestionModal(false); resetQuestionForm("mcq"); }
        fetchDashboardData();
      } else {
        showToast(data.message || "Failed to add question.", "error");
      }
    } catch (err) {
      showToast("Error adding question.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteQuestion = async (id) => {
    if (!id || !window.confirm("Remove this question from the bank?")) return;
    try {
      const res = await fetch(`/api/academy/questions/${id}`, { method: "DELETE", headers: { ...getAuthHeader() } });
      const data = await safeJson(res);
      if (res.ok) { showToast(data.message || "Question removed."); fetchDashboardData(); }
      else showToast(data.message || "Failed to remove question.", "error");
    } catch (err) {
      showToast("Error removing question.", "error");
    }
  };

  // Add Placement
  const handleAddPlacement = async (e) => {
    e.preventDefault();
    if (!newStudentName.trim() || !newCompany.trim() || !newStudentRole.trim() || !newCtc.trim() || !newPlacementSource || !newJoiningStatus) {
      showToast("Please fill in candidate, company, role, CTC, placement source, and joining status.", "error");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/academy/add-placement", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({
          studentName: newStudentName.trim(),
          candidateId: newPlacementCandidateId || null,
          role: newStudentRole.trim(),
          company: newCompany.trim(),
          ctc: newCtc.trim(),
          placementSource: newPlacementSource,
          joiningStatus: newJoiningStatus,
          joiningDate: newJoiningDate || null,
          offerLetterStatus: newOfferLetter || "",
        }),
      });
      const data = await safeJson(res);
      if (res.ok) {
        showToast(data.message || "Placement record recorded!");
        setShowAddPlacementModal(false);
        resetPlacementForm();
        fetchDashboardData();
      } else {
        showToast(data.message || "Failed to record placement.", "error");
      }
    } catch (err) {
      showToast("Error recording placement.", "error");
    } finally {
      setSaving(false);
    }
  };

  // Mark all notifications read
  const handleMarkNotificationsRead = async () => {
    try {
      await fetch("/api/academy/notifications/mark-read", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({}),
      });
      fetchNotifications();
      showToast("All notifications marked as read.");
    } catch (err) {
      console.error(err);
    }
  };

  // Data Selectors
  const academy = dashData?.academy || {};
  const students = dashData?.students || [];
  const batches = dashData?.batches || [];
  const courses = dashData?.courses || [];
  const placements = dashData?.placements || [];
  const questions = dashData?.questions || [];
  const kpis = dashData?.kpis || {};

  // Unique Batch Codes & Specializations for Filter Dropdowns.
  // Only batch codes actually assigned to one of THIS academy's own candidates (`students`
  // is already scoped server-side to candidates this academy added) - not every
  // AcademyBatch record that exists, since a batch can be created via "+ Create Batch" and
  // never actually get a student assigned to it. Listing those empty/unused batches here
  // would clutter the filter with options that select nothing.
  const batchOptions = useMemo(() => {
    const list = new Set();
    students.forEach((s) => {
      const b = (s.month || s.batch || "").trim();
      if (b) list.add(b);
    });
    return Array.from(list).filter(Boolean).sort();
  }, [students]);

  const specialtyOptions = useMemo(() => {
    const list = new Set();
    students.forEach((s) => {
      if (s.specialty) list.add(s.specialty.trim());
      if (s.course) list.add(s.course.trim());
    });
    courses.forEach((c) => {
      if (c.title) list.add(c.title.trim());
    });
    return Array.from(list).filter(Boolean);
  }, [students, courses]);

  // Master Filtered Candidate Roster
  const filteredCandidates = useMemo(() => {
    return students.filter((s) => {
      // 1. Summary Status Tab Filter
      if (candidateSummaryTab !== "All Candidates") {
        const comp = typeof s.completion === "number" ? s.completion : parseInt(s.completion, 10) || 0;
        if (candidateSummaryTab === "Invited") {
          if (s.status !== "invited" && s.status !== "pending_invite" && comp > 25) return false;
        } else if (candidateSummaryTab === "Verification In Progress") {
          if (comp >= 100 || s.status === "verified" || s.status === "placed") return false;
        } else if (candidateSummaryTab === "Awaiting Approval") {
          const stList = s.stages || [];
          const hasPending = stList.some((st) => st.needsApproval || (!st.isDone && st.stageNumber === 2));
          if (!hasPending && s.status !== "pending_review") return false;
        } else if (candidateSummaryTab === "Verified") {
          if (comp < 100 && s.status !== "verified") return false;
        } else if (candidateSummaryTab === "Profile Live") {
          // Same rule as the Profile Live page: academy verification (Stage 2) done AND >=75% verified.
          const s2Stage = (s.stages || []).find((st) => st.stageNumber === 2);
          const academyVerified = s2Stage ? !!s2Stage.isDone : true;
          if (!academyVerified || (comp < 75 && s.status !== "verified")) return false;
        } else if (candidateSummaryTab === "Matched") {
          if (s.status !== "matched" && s.status !== "active" && comp < 80) return false;
        } else if (candidateSummaryTab === "Interviewing") {
          if (!s.inInterview) return false;
        } else if (candidateSummaryTab === "Rejected") {
          // Rejected by a company after reaching the interview stage, before any placement
          if (!s.rejection || s.status === "placed") return false;
        } else if (candidateSummaryTab === "Placed") {
          if (s.status !== "placed") return false;
        } else if (candidateSummaryTab === "Disputed") {
          // A placement the academy disputed with the company - under Talentera audit review
          if (!s.placementDisputed) return false;
        }
      }

      // 2. Search Filter (Name, Email, Mobile, ID)
      if (candidateSearch.trim()) {
        const q = candidateSearch.toLowerCase().trim();
        const candId = String(s.id || s._id || "").toLowerCase();
        const candCode = candId ? `tal-${candId.slice(-6)}` : "";
        const name = (s.name || "").toLowerCase();
        const email = (s.email || "").toLowerCase();
        const mobile = (s.mobile || "").replace(/\D/g, "");
        const qDigits = q.replace(/\D/g, "");
        const matchesMobile = qDigits.length > 0 && mobile.includes(qDigits);
        if (!name.includes(q) && !email.includes(q) && !candId.includes(q) && !candCode.includes(q) && !matchesMobile) {
          return false;
        }
      }

      // 3. Batch Filter
      if (candidateBatchFilter !== "All") {
        const b = (s.month || s.batch || "").trim();
        if (b !== candidateBatchFilter) return false;
      }

      // 4. Specialization Filter
      if (candidateSpecialtyFilter !== "All") {
        const spec = (s.specialty || s.course || "").trim();
        if (spec !== candidateSpecialtyFilter) return false;
      }

      // 5. Candidate Type Filter (Fresher vs Experienced vs Certified vs Non-Certified)
      if (candidateTypeFilter !== "All") {
        if (candidateTypeFilter === "Certified") {
          const certStr = (s.cert || s.stage3?.certName || s.stage3?.certCode || s.stage3?.certificationName || "").toLowerCase();
          const stage3Done = (s.stages && s.stages[2] && s.stages[2].isDone) || (s.stageBreakdown?.completedStages?.includes(3));
          const hasCert = stage3Done || (certStr !== "" && certStr !== "—" && !certStr.includes("non") && !certStr.includes("pending") && !certStr.includes("none"));
          if (!hasCert) return false;
        } else if (candidateTypeFilter === "Non-Certified") {
          const certStr = (s.cert || s.stage3?.certName || s.stage3?.certCode || s.stage3?.certificationName || "").toLowerCase();
          const stage3Done = (s.stages && s.stages[2] && s.stages[2].isDone) || (s.stageBreakdown?.completedStages?.includes(3));
          const hasCert = stage3Done || (certStr !== "" && certStr !== "—" && !certStr.includes("non") && !certStr.includes("pending") && !certStr.includes("none"));
          if (hasCert) return false;
        } else {
          const type = (s.type || s.experience || "Fresher").toLowerCase();
          if (type !== candidateTypeFilter.toLowerCase()) return false;
        }
      }

      // 6. Stage Filter
      if (candidateStageFilter !== "All") {
        const targetStage = parseInt(candidateStageFilter, 10);
        const stList = s.stages || [];
        const currentStage = stList.findIndex((st) => !st.isDone) + 1 || 7;
        if (currentStage !== targetStage) return false;
      }

      // 7. Score Filter
      if (candidateScoreFilter !== "All") {
        const sc = s.score && s.score !== "—" ? parseInt(s.score, 10) : 0;
        if (candidateScoreFilter === "> 90%" && sc < 90) return false;
        if (candidateScoreFilter === "80-89%" && (sc < 80 || sc >= 90)) return false;
        if (candidateScoreFilter === "70-79%" && (sc < 70 || sc >= 80)) return false;
        if (candidateScoreFilter === "< 70%" && sc >= 70) return false;
      }

      // 8. Certification Filter
      if (candidateCertFilter !== "All") {
        const certStr = (s.cert || s.stage3?.certName || s.stage3?.certCode || s.stage3?.certificationName || "").toLowerCase();
        const stage3Done = (s.stages && s.stages[2] && s.stages[2].isDone) || (s.stageBreakdown?.completedStages?.includes(3));
        const hasCert = stage3Done || (certStr !== "" && certStr !== "—" && !certStr.includes("non") && !certStr.includes("pending") && !certStr.includes("none"));

        if (candidateCertFilter === "Certified") {
          if (!hasCert) return false;
        } else if (candidateCertFilter === "Non-Certified") {
          if (hasCert) return false;
        } else {
          const target = candidateCertFilter.toLowerCase();
          if (!certStr.includes(target) && !(s.specialty || "").toLowerCase().includes(target)) {
            return false;
          }
        }
      }

      // 9. Job Readiness Filter
      if (candidateReadinessFilter !== "All") {
        const comp = typeof s.completion === "number" ? s.completion : parseInt(s.completion, 10) || 0;
        const readinessStatus = (s.verificationReadiness?.readinessStatus || "").toUpperCase();
        const isPlaced = s.status === "placed" || (s.placementStatus || "").toLowerCase().includes("placed");
        const isLive = (comp === 100 || comp === "100%" || s.status === "verified" || s.status === "matched" || s.status === "shortlisted" || s.status === "interviewing");

        if (candidateReadinessFilter === "Placed") {
          if (!isPlaced) return false;
        } else if (candidateReadinessFilter === "Interview Ready") {
          const isInterviewReady = readinessStatus === "INTERVIEW_READY" || readinessStatus === "VERIFIED" || isLive || comp >= 80 || s.status === "verified";
          if (!isInterviewReady || isPlaced) return false;
        } else if (candidateReadinessFilter === "In Progress") {
          const isInProgress = readinessStatus === "TRAINING_IN_PROGRESS" || readinessStatus === "VERIFICATION_PENDING" || (comp >= 25 && comp < 80);
          if (!isInProgress || isPlaced) return false;
        } else if (candidateReadinessFilter === "Assessment Pending") {
          const stage4Done = s.stages?.[3]?.isDone;
          const isAssessmentPending = readinessStatus === "ASSESSMENT_PENDING" || (!stage4Done && comp >= 25 && comp < 80);
          if (!isAssessmentPending || isPlaced) return false;
        } else if (candidateReadinessFilter === "Early Onboarding") {
          const isEarly = readinessStatus === "ENROLLED" || s.status === "invited" || s.status === "pending_invite" || s.status === "uploaded" || comp < 25;
          if (!isEarly || isPlaced) return false;
        }
      }

      return true;
    });
  }, [
    students,
    candidateSummaryTab,
    candidateSearch,
    candidateBatchFilter,
    candidateSpecialtyFilter,
    candidateTypeFilter,
    candidateStageFilter,
    candidateScoreFilter,
    candidateCertFilter,
    candidateReadinessFilter,
  ]);

  if (loading) {
    return (
      <div style={{ padding: 60, textAlign: "center", fontFamily: "'Inter', sans-serif", color: "#071A35" }}>
        <RefreshCw style={{ width: 28, height: 28, animation: "spin 1s linear infinite", margin: "0 auto 16px", color: "#FDB913" }} />
        <h3 style={{ margin: 0, fontWeight: 800 }}>Loading Talentera Academy Partner Dashboard...</h3>
        <p style={{ fontSize: 13, color: "#64748B", marginTop: 6 }}>Synchronizing students, assessments, approvals, and placement metrics.</p>
      </div>
    );
  }

  return (
    <div className="aos-shell">
      {/* ====== TOP NAVBAR HEADER ====== */}
      <header className="mnav-header aos-header">
        <div style={{ display: "flex", alignItems: "center", gap: 14, cursor: "pointer" }} onClick={() => handleNavigateMod("home")}>
          <MobileNavButton open={mobNav} setOpen={setMobNav} />
          <img src="/logo-white.png" alt="Talentera" style={{ height: 26, width: "auto" }} />
          <div className="mnav-hide-sm" style={{ borderLeft: "1px solid rgba(253,185,19,0.35)", paddingLeft: 12 }}>
            <span style={{ color: "#FDB913", fontSize: 11, fontWeight: 800, letterSpacing: "0.08em" }}>
              ACADEMY PARTNER DASHBOARD
            </span>
            <div style={{ color: "rgba(255,255,255,0.7)", fontSize: 10 }}>Train Talent · Verify Skills · Track Outcomes</div>
          </div>
        </div>

        {/* Partner Info Pill */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(253,185,19,0.32)", borderRadius: 999, padding: "4px 14px", display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#fff" }}>
            <span style={{ width: 22, height: 22, borderRadius: "50%", background: "linear-gradient(135deg, #FDB913 0%, #F6C03A 100%)", color: "#071A35", fontWeight: 800, fontSize: 11, display: "flex", alignItems: "center", justifyContent: "center" }}>
              {academy.name ? academy.name.slice(0, 2).toUpperCase() : "AC"}
            </span>
            <span className="mnav-hide-sm"><strong>{academy.name || "Academy"}</strong>{academy.primaryAdmin ? ` · ${academy.primaryAdmin}` : ""}</span>
          </div>

          <button
            onClick={() => handleNavigateMod("notifications")}
            style={{ background: "rgba(255,255,255,0.08)", border: "none", color: "#fff", padding: "6px 10px", borderRadius: 6, cursor: "pointer", position: "relative" }}
          >
            <Bell style={{ width: 15, height: 15 }} />
            {notificationsData.unreadCount > 0 && (
              <span style={{ position: "absolute", top: -3, right: -3, background: "#DC2626", color: "#fff", fontSize: 9, fontWeight: 900, borderRadius: "50%", width: 15, height: 15, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {notificationsData.unreadCount}
              </span>
            )}
          </button>

          <LogoutButton onClick={() => { localStorage.removeItem("talentera_academy_token"); navigate("/academy/login"); }} />
        </div>
      </header>

      {/* Toast Notification */}
      {toastMsg && (
        <div style={{ position: "fixed", top: 60, right: 24, zIndex: 99999, background: toastMsg.type === "error" ? "#FEF2F2" : "#ECFDF5", border: toastMsg.type === "error" ? "1px solid #FECACA" : "1px solid #A7F3D0", color: toastMsg.type === "error" ? "#991B1B" : "#065F46", padding: "10px 18px", borderRadius: 8, fontSize: 13, fontWeight: 700, boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }}>
          {toastMsg.msg}
        </div>
      )}

      {/* ====== MAIN SHELL WITH SIDEBAR & CONTENT AREA ====== */}
      <div className="mnav-shell" style={{ display: "grid", gridTemplateColumns: "250px 1fr", flex: 1, height: "calc(100vh - 55px)", overflow: "hidden" }}>
        {/* Sidebar Navigation */}
        <aside className="mnav-aside aos-side" data-open={mobNav ? "true" : "false"} onClick={() => setMobNav(false)} style={{ height: "100%", overflowY: "auto" }}>
          <div>
            <div style={{ fontSize: 10, fontWeight: 800, color: "rgba(255,255,255,0.35)", letterSpacing: "0.1em", padding: "0 8px 6px", textTransform: "uppercase" }}>OPERATIONS</div>
            {!dashData?.isBranchCoordinator && (
              <SidebarItem
                id="kyc"
                label="KYC Verification"
                icon="fa-shield-halved"
                activeMod={activeMod}
                setActiveMod={handleNavigateMod}
                badge={
                  dashData?.academy?.kycStatus === "verified"
                    ? "Verified"
                    : dashData?.academy?.kycStatus === "under_review"
                    ? "In Review"
                    : dashData?.academy?.kycStatus === "rejected"
                    ? "Action Req"
                    : "Pending"
                }
                badgeColor={
                  dashData?.academy?.kycStatus === "verified"
                    ? "#16A34A"
                    : dashData?.academy?.kycStatus === "under_review"
                    ? "#2563EB"
                    : dashData?.academy?.kycStatus === "rejected"
                    ? "#DC2626"
                    : "#D97706"
                }
              />
            )}
            <SidebarItem id="home" label="1. Home" icon="fa-house" activeMod={activeMod} setActiveMod={handleNavigateMod} locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
            <SidebarItem id="candidates" label="2. Candidates" icon="fa-users" activeMod={activeMod} setActiveMod={handleNavigateMod} badge={students.length > 0 ? students.length : undefined} locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
            <SidebarItem id="upload" label="3. Upload Candidates" icon="fa-cloud-arrow-up" activeMod={activeMod} setActiveMod={handleNavigateMod} locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
            <SidebarItem id="assessment" label="4. Academy Assessment" icon="fa-file-pen" activeMod={activeMod} setActiveMod={handleNavigateMod} locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
            <SidebarItem id="verification" label="5. Verification Tracker" icon="fa-list-check" activeMod={activeMod} setActiveMod={handleNavigateMod} badge={pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined} badgeColor="#CA8A04" locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
            <SidebarItem id="academy_courses" label="6. Academy Courses" icon="fa-book-open" activeMod={activeMod} setActiveMod={handleNavigateMod} locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />

            <div style={{ fontSize: 10, fontWeight: 800, color: "rgba(255,255,255,0.35)", letterSpacing: "0.1em", padding: "16px 8px 6px", textTransform: "uppercase" }}>TALENT & MATCHING</div>
            <SidebarItem id="scores" label="7. Talentera Scores" icon="fa-award" activeMod={activeMod} setActiveMod={handleNavigateMod} locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
            <SidebarItem id="profile_live" label="8. Profile Live" icon="fa-shield-halved" activeMod={activeMod} setActiveMod={handleNavigateMod} badge={liveProfilesData.length > 0 ? liveProfilesData.length : undefined} badgeColor="#16A34A" locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
            <SidebarItem id="company_activity" label="9. Company Data" icon="fa-building" activeMod={activeMod} setActiveMod={handleNavigateMod} locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
            <SidebarItem id="interviews" label="10. Interviews" icon="fa-diagram-project" activeMod={activeMod} setActiveMod={handleNavigateMod} locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
            <SidebarItem id="placements" label="11. Placements" icon="fa-briefcase" activeMod={activeMod} setActiveMod={handleNavigateMod} badge={placementConfirmations.filter((c) => c.status === "pending").length || undefined} badgeColor="#15803D" locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />

            <div style={{ fontSize: 10, fontWeight: 800, color: "rgba(255,255,255,0.35)", letterSpacing: "0.1em", padding: "16px 8px 6px", textTransform: "uppercase" }}>INSIGHTS & ADMIN</div>
            <SidebarItem id="analytics" label="13. Analytics" icon="fa-chart-pie" activeMod={activeMod} setActiveMod={handleNavigateMod} locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
            <SidebarItem id="referrals" label="14. Academy Referrals" icon="fa-handshake" activeMod={activeMod} setActiveMod={handleNavigateMod} locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
            <SidebarItem id="college_mous" label="15. College MoUs" icon="fa-file-signature" activeMod={activeMod} setActiveMod={handleNavigateMod} locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
            <SidebarItem id="notifications" label="16. Notifications" icon="fa-bell" activeMod={activeMod} setActiveMod={handleNavigateMod} badge={notificationsData.unreadCount > 0 ? notificationsData.unreadCount : undefined} badgeColor="#DC2626" locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
            <SidebarItem id="settings" label="17. Academy Settings" icon="fa-gear" activeMod={activeMod} setActiveMod={handleNavigateMod} locked={!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified"} />
          </div>

          <div onClick={() => { localStorage.removeItem("talentera_academy_token"); navigate("/academy/login"); }} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderRadius: 8, fontSize: 12, color: "rgba(255,255,255,0.5)", cursor: "pointer", borderTop: "1px solid rgba(255,255,255,0.08)", marginTop: 16 }}>
            <LogOut style={{ width: 14, height: 14 }} /> Sign out
          </div>
        </aside>
        <MobileNavBackdrop setOpen={setMobNav} />

        {/* ====== CONTENT AREA ====== */}
        <main className="mnav-main" style={{ padding: 24, height: "100%", overflowY: "auto", overflowX: "hidden" }}>
          {/* ========================================================= */}
          {/* BRANCH PLACEMENT COORDINATOR SCOPED ACCESS BANNER */}
          {/* ========================================================= */}
          {dashData?.isBranchCoordinator && dashData?.coordinator && (
            <div
              style={{
                background: "linear-gradient(135deg, #071A35 0%, #143662 100%)",
                borderRadius: 12,
                padding: "14px 20px",
                marginBottom: 20,
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 12,
                boxShadow: "0 4px 12px rgba(10, 31, 61, 0.15)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 10,
                    background: "rgba(255,255,255,0.12)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 20,
                  }}
                >
                  <Icon name="pin" />
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                      {dashData.coordinator.branchName}
                      {dashData.coordinator.branchCity ? ` (${dashData.coordinator.branchCity})` : ""}
                    </h3>
                    <span
                      style={{
                        background: "#16A34A",
                        color: "#fff",
                        fontSize: 10.5,
                        fontWeight: 800,
                        padding: "2px 8px",
                        borderRadius: 4,
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                      }}
                    >
                      Branch Scoped Access
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "rgba(255,255,255,0.85)", marginTop: 2 }}>
                    Placement Coordinator: <strong>{dashData.coordinator.name}</strong> ({dashData.coordinator.designation || "Placement Coordinator"}) • <span style={{ opacity: 0.9 }}>{dashData.coordinator.email}</span>
                  </div>
                </div>
              </div>
              <div style={{ fontSize: 12, color: "rgba(255,255,255,0.75)" }}>
                Showing students, batches, approvals &amp; placements for your branch.
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* BRANCH SWITCHER FOR ACADEMY HEAD */}
          {/* ========================================================= */}
          {!dashData?.isBranchCoordinator && (dashData?.availableBranches || []).length > 0 && activeMod !== "kyc" && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: "#F8FAFC",
                border: "1px solid #E2E8F0",
                borderRadius: 10,
                padding: "8px 14px",
                marginBottom: 16,
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Building2 size={16} color="#0A1F3D" />
                <span style={{ fontSize: 12, fontWeight: 800, color: "#0A1F3D" }}>ACADEMY BRANCH VIEW:</span>
                <select
                  value={selectedBranchFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedBranchFilter(val);
                    fetchDashboardData(val === "all" ? "" : val);
                  }}
                  style={{
                    padding: "5px 10px",
                    borderRadius: 6,
                    border: "1px solid #CBD5E1",
                    fontSize: 12.5,
                    fontWeight: 700,
                    background: "#FFFFFF",
                    color: "#0F172A",
                    cursor: "pointer",
                    outline: "none",
                  }}
                >
                  <option value="all"> All Branches ({dashData?.kpis?.totalStudents || 0} Total Students)</option>
                  {dashData.availableBranches.map((br) => (
                    <option key={br} value={br}>
 {br}
                    </option>
                  ))}
                </select>
              </div>
              {selectedBranchFilter !== "all" && (
                <span style={{ fontSize: 11.5, color: "#2563EB", fontWeight: 700 }}>
                  Filtered to {selectedBranchFilter} • <span style={{ textDecoration: "underline", cursor: "pointer" }} onClick={() => { setSelectedBranchFilter("all"); fetchDashboardData(""); }}>Reset to All</span>
                </span>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* TOP WARNING TILE FOR KYC VERIFICATION */}
          {/* ========================================================= */}
          {!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified" && activeMod !== "kyc" && (
            <div
              style={{
                background:
                  dashData?.academy?.kycStatus === "rejected"
                    ? "linear-gradient(135deg, #FEF2F2 0%, #FFF5F5 100%)"
                    : dashData?.academy?.kycStatus === "under_review"
                    ? "linear-gradient(135deg, #EFF6FF 0%, #F8FAFC 100%)"
                    : "linear-gradient(135deg, #FFFBEB 0%, #FEF9C3 100%)",
                border:
                  dashData?.academy?.kycStatus === "rejected"
                    ? "1.5px solid #FCA5A5"
                    : dashData?.academy?.kycStatus === "under_review"
                    ? "1.5px solid #BFDBFE"
                    : "1.5px solid #FCD34D",
                borderRadius: 14,
                padding: "16px 20px",
                marginBottom: 20,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 14,
                boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 10,
                    background:
                      dashData?.academy?.kycStatus === "rejected"
                        ? "#FEE2E2"
                        : dashData?.academy?.kycStatus === "under_review"
                        ? "#DBEAFE"
                        : "#FEF3C7",
                    color:
                      dashData?.academy?.kycStatus === "rejected"
                        ? "#DC2626"
                        : dashData?.academy?.kycStatus === "under_review"
                        ? "#2563EB"
                        : "#D97706",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 20,
                    flexShrink: 0,
                  }}
                >
                  {dashData?.academy?.kycStatus === "rejected" ? (
                    <AlertTriangle size={22} />
                  ) : dashData?.academy?.kycStatus === "under_review" ? (
                    <Clock size={22} />
                  ) : (
                    <ShieldAlert size={22} />
                  )}
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h4
                      style={{
                        margin: 0,
                        fontSize: 14.5,
                        fontWeight: 800,
                        color:
                          dashData?.academy?.kycStatus === "rejected"
                            ? "#991B1B"
                            : dashData?.academy?.kycStatus === "under_review"
                            ? "#1E40AF"
                            : "#92400E",
                      }}
                    >
                      {dashData?.academy?.kycStatus === "rejected"
                        ? "KYC Revision Required — Action Needed to Add Students"
                        : dashData?.academy?.kycStatus === "under_review"
                        ? "Institutional KYC Under Review — Verification In Progress"
                        : "Complete Institutional KYC to Start Adding Students"}
                    </h4>
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 800,
                        padding: "2px 8px",
                        borderRadius: 6,
                        textTransform: "uppercase",
                        background:
                          dashData?.academy?.kycStatus === "rejected"
                            ? "#FEE2E2"
                            : dashData?.academy?.kycStatus === "under_review"
                            ? "#DBEAFE"
                            : "#FEF3C7",
                        color:
                          dashData?.academy?.kycStatus === "rejected"
                            ? "#B91C1C"
                            : dashData?.academy?.kycStatus === "under_review"
                            ? "#1E40AF"
                            : "#B45309",
                      }}
                    >
                      Status: {dashData?.academy?.kycStatus === "under_review" ? "Under Review" : dashData?.academy?.kycStatus === "rejected" ? "Revision Required" : "Pending Verification"}
                    </span>
                  </div>
                  <p
                    style={{
                      margin: "4px 0 0",
                      fontSize: 12.5,
                      color:
                        dashData?.academy?.kycStatus === "rejected"
                          ? "#7F1D1D"
                          : dashData?.academy?.kycStatus === "under_review"
                          ? "#1E3A8A"
                          : "#78350F",
                    }}
                  >
                    {dashData?.academy?.kycStatus === "rejected"
                      ? `Your KYC submission requires revision: "${dashData?.academy?.kycRejectionReason || "Please verify PAN/GSTIN details"}". Update your KYC details to add students and deploy candidates.`
                      : dashData?.academy?.kycStatus === "under_review"
                      ? "Your institutional KYC documents have been submitted to Staff Compliance for audit. Review turnaround is typically 24-48 business hours. Adding and deploying students will be unlocked once approved."
                      : "Submit your institution's registration and PAN/GSTIN details. Once Talentera Compliance approves them, student onboarding and candidate invitations are unlocked."}
                  </p>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => handleNavigateMod("kyc")}
                  style={{
                    background:
                      dashData?.academy?.kycStatus === "rejected"
                        ? "#DC2626"
                        : dashData?.academy?.kycStatus === "under_review"
                        ? "#2563EB"
                        : "#0A1F3D",
                    color: "#fff",
                    border: "none",
                    padding: "8px 16px",
                    borderRadius: 8,
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    boxShadow: "0 2px 6px rgba(0,0,0,0.12)",
                    whiteSpace: "nowrap",
                  }}
                >
                  {dashData?.academy?.kycStatus === "rejected" ? (
                    <>Update KYC Form →</>
                  ) : dashData?.academy?.kycStatus === "under_review" ? (
                    <>View KYC Status →</>
                  ) : (
                    <>Complete KYC Verification →</>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* KYC GATE: every module below is muted/locked until Talentera
              Staff approve the academy's Institutional KYC. The KYC tab
              itself is always reachable so the academy can submit/track it. */}
          {/* ========================================================= */}
          {!dashData?.isBranchCoordinator && dashData?.academy?.kycStatus !== "verified" && activeMod !== "kyc" ? (
            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid #E2E8F0",
                borderRadius: 16,
                padding: "56px 32px",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 14,
              }}
            >
              <div style={{ width: 56, height: 56, borderRadius: "50%", background: "#FEF3C7", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, color: "#B45309" }}>
                <i className="fa-solid fa-lock"></i>
              </div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#06152A" }}>This section is locked</h2>
              <p style={{ margin: 0, maxWidth: 440, fontSize: 13, color: "#64748B", lineHeight: 1.6 }}>
                {dashData?.academy?.kycStatus === "under_review"
                  ? "Your Institutional KYC is with Talentera Staff for audit. All other sections unlock automatically the moment it's approved."
                  : dashData?.academy?.kycStatus === "rejected"
                  ? "Your Institutional KYC needs revision before the rest of the portal unlocks. Please update and resubmit it."
                  : "Complete your Institutional KYC Verification first. Every other section unlocks automatically once Talentera Staff approve it."}
              </p>
              <button
                type="button"
                onClick={() => handleNavigateMod("kyc")}
                style={{ background: "#06152A", color: "#FFFFFF", border: "none", padding: "10px 22px", borderRadius: 10, fontWeight: 800, fontSize: 13, cursor: "pointer", marginTop: 6 }}
              >
                {dashData?.academy?.kycStatus === "rejected" ? "Update KYC Form →" : dashData?.academy?.kycStatus === "under_review" ? "View KYC Status →" : "Go to KYC Verification →"}
              </button>
            </div>
          ) : (
            <>
          {/* ========================================================= */}
          {/* KYC VERIFICATION MODULE */}
          {/* ========================================================= */}
          {!dashData?.isBranchCoordinator && activeMod === "kyc" && (
            <>
            <div style={{ margin: "0 0 12px" }}><TimeEstimate>About {REGISTRATION_TIMINGS.academy} to complete your academy setup and KYC</TimeEstimate></div>
            <AcademyKycForm
              academy={dashData?.academy}
              onKycUpdated={fetchDashboardData}
              showToast={showToast}
            />
            </>
          )}

          {/* ========================================================= */}
          {/* 1. HOME DASHBOARD */}
          {/* ========================================================= */}
          {activeMod === "home" && (
            <div className="space-y-6">
              <div className="aos-hero">
                <div>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#071A35", color: "#FDB913", fontSize: 10.5, fontWeight: 800, letterSpacing: "0.09em", padding: "4px 11px", borderRadius: 999, marginBottom: 8 }}>
                    ACADEMY CONTROL ROOM · {dashData?.academy?.kycStatus === "verified" ? "PARTNER VERIFIED" : "INSTITUTIONAL PORTAL"}
                  </div>
                  <h2 style={{ margin: "2px 0 4px", fontSize: 23, fontWeight: 900, color: "#071A35", letterSpacing: "-0.02em" }}>
                    {clockNow.getHours() < 12 ? "Good morning" : clockNow.getHours() < 17 ? "Good afternoon" : clockNow.getHours() < 21 ? "Good evening" : "Good night"}, {academy.primaryAdmin || "Academy Admin"}
                  </h2>
                  <div style={{ fontSize: 12.5, color: "rgba(7, 26, 53, 0.82)", fontWeight: 600 }}>
                    Move graduates from classroom enrollment through verification, assessment scoring, and verified employer placements.
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button style={{ background: "#071A35", color: "#FDB913", border: "none", borderRadius: 9, padding: "9px 14px", fontSize: 12, fontWeight: 800, cursor: "pointer" }} onClick={() => handleNavigateMod("upload")}>
                    <i className="fa-solid fa-cloud-arrow-up" style={{ marginRight: 6 }}></i>
                    Bulk Upload CSV
                  </button>
                  <button style={{ background: "rgba(255,255,255,0.88)", color: "#071A35", border: "1px solid rgba(7,26,53,0.16)", borderRadius: 9, padding: "9px 13px", fontSize: 12, fontWeight: 700, cursor: "pointer" }} onClick={() => setShowCreateBatchModal(true)}>
                    + Create Batch
                  </button>
                  <button style={{ background: "rgba(255,255,255,0.88)", color: "#071A35", border: "1px solid rgba(7,26,53,0.16)", borderRadius: 9, padding: "9px 13px", fontSize: 12, fontWeight: 700, cursor: "pointer" }} onClick={() => handleNavigateMod("approvals")}>
                    <i className="fa-solid fa-circle-check" style={{ marginRight: 6 }}></i>
                    Pending Approvals ({pendingApprovalsCount})
                  </button>
                  <button style={{ background: "rgba(255,255,255,0.88)", color: "#071A35", border: "1px solid rgba(7,26,53,0.16)", borderRadius: 9, padding: "9px 13px", fontSize: 12, fontWeight: 700, cursor: "pointer" }} onClick={() => setShowMonthlyReportModal(true)}>
                    <i className="fa-solid fa-file-lines" style={{ marginRight: 6 }}></i>
                    Monthly Report
                  </button>
                  <button style={{ background: "rgba(255,255,255,0.88)", color: "#071A35", border: "1px solid rgba(7,26,53,0.16)", borderRadius: 9, padding: "9px 13px", fontSize: 12, fontWeight: 700, cursor: "pointer" }} onClick={() => setShowCustomReportModal(true)}>
                    <i className="fa-solid fa-calendar-days" style={{ marginRight: 6 }}></i>
                    Custom Report
                  </button>
                </div>
              </div>

              {/* 7 KPI Cards */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 16 }}>
                <MetricCard title="TOTAL CANDIDATES" val={kpis.totalStudents ?? students.length} sub={`${students.filter((s) => s.status === "placed").length} placed · ${liveProfilesData.length} live`} icon="fa-user-group" onClick={() => handleNavigateMod("candidates")} />
                <MetricCard title="VERIFICATION PROGRESS" val={`${students.filter((s) => s.completion === 100 || s.completion === "100%").length} / ${students.length}`} sub="6-stage completed" icon="fa-list-check" color="#22C55E" onClick={() => handleNavigateMod("verification")} />
                <MetricCard title="AWAITING APPROVAL" val={pendingApprovalsCount} sub="Stage 2 sign-offs" icon="fa-circle-check" color="#CA8A04" onClick={() => handleNavigateMod("approvals")} />
                <MetricCard title="INACTIVE STUDENTS" val={stuckStudents.length} sub="Inactive for 5+ days" icon="fa-clock" color="#DC2626" onClick={() => handleNavigateMod("candidates")} />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 24 }}>
                <MetricCard title="PROFILES LIVE" val={liveProfilesData.length} sub="Visible to employers" icon="fa-shield-halved" color="#16A34A" onClick={() => handleNavigateMod("profile_live")} />
                <MetricCard title="ACTIVE INTERVIEWS" val={kpis.interviewsActive || 0} sub="In hiring pipeline" icon="fa-diagram-project" color="#2563EB" onClick={() => handleNavigateMod("interviews")} />
                <MetricCard
                  title="PLACEMENTS"
                  val={placements.length}
                  sub={
                    placementConfirmations.filter((c) => c.status === "pending").length > 0
                      ? `${placementConfirmations.filter((c) => c.status === "pending").length} awaiting your confirmation`
                      : "Verified retention"
                  }
                  icon="fa-briefcase"
                  color="#15803D"
                  onClick={() => handleNavigateMod("placements")}
                />
              </div>

              {/* Active Batches */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 20 }}>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                    <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#06152A" }}>Active Batches</h4>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#2563EB", cursor: "pointer" }} onClick={() => handleNavigateMod("candidates")}>
                      View all →
                    </span>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {batches.slice(0, 3).map((b, idx) => {
                      const batchStudents = students.filter((s) => s.month === b.code || (s.month && s.month.includes(b.code)));
                      const enrolledCount = batchStudents.length || b.studentsCount || 0;
                      const placedCount = batchStudents.filter((s) => s.status === "placed").length;
                      const placedPct = enrolledCount > 0 ? Math.round((placedCount / enrolledCount) * 100) : 0;

                      return (
                        <div key={b._id || idx} style={{ background: "#fff", borderRadius: 12, padding: 16, border: "1px solid #E2E8F0" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                            <div>
                              <span style={{ fontSize: 10, fontWeight: 800, color: "#64748B" }}>{b.code} · Path B ✓</span>
                              <h5 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#06152A" }}>{b.course}</h5>
                            </div>
                            <span style={{ background: (BATCH_STATUS_STYLE[b.status] || BATCH_STATUS_STYLE.Active).bg, color: (BATCH_STATUS_STYLE[b.status] || BATCH_STATUS_STYLE.Active).color, fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 4 }}>{b.status || "Active"}</span>
                          </div>

                          <div style={{ display: "flex", gap: 24, fontSize: 12, color: "#64748B" }}>
                            <div><strong>{enrolledCount}</strong> STUDENTS</div>
                            <div><strong>{placedPct}%</strong> PLACED</div>
                            <div><strong>Path B</strong> VERIFIED</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* 2. MAIN CANDIDATES DASHBOARD */}
          {/* ========================================================= */}
          {activeMod === "candidates" && (
            <div className="space-y-4">
              <div style={{ marginBottom: 16 }}>
                <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#06152A" }}>Candidates Directory</h3>
                <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                  Manage and track every student from initial upload through 6-stage verification to final placement.
                </div>
              </div>

              {/* Master Summary Status Tabs */}
              <div style={{ display: "flex", gap: 6, borderBottom: "1px solid #E2E8F0", paddingBottom: 10, overflowX: "auto" }}>
                {[
                  "All Candidates",
                  "Invited",
                  "Verification In Progress",
                  "Awaiting Approval",
                  "Verified",
                  "Profile Live",
                  "Matched",
                  "Interviewing",
                  "Rejected",
                  "Placed",
                  "Disputed",
                ].map((tab) => {
                  const isActive = candidateSummaryTab === tab;
                  return (
                    <button
                      key={tab}
                      onClick={() => setCandidateSummaryTab(tab)}
                      title={tab === "Disputed" ? "Placements you have disputed with a company (for example the company says the student joined but they did not). Talentera's audit team reviews them within 24 hours." : tab === "Rejected" ? "Candidates a company rejected after the interview stage, before any placement." : undefined}
                      style={{
                        padding: "6px 12px",
                        borderRadius: 8,
                        fontSize: 12,
                        fontWeight: 700,
                        border: isActive ? "1px solid #06152A" : "1px solid #E2E8F0",
                        background: isActive ? "#06152A" : "#FFFFFF",
                        color: isActive ? "#FFFFFF" : "#64748B",
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {tab}
                    </button>
                  );
                })}
              </div>

              {candidateSummaryTab === "Disputed" && (
                <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "#991B1B" }}>
                  <strong>Disputed</strong> = a placement you raised a dispute on (e.g. the company marked the student as hired but the details are wrong or the student never joined). Talentera's audit team reviews it within 24 hours, and it does not count as a verified placement until resolved.
                </div>
              )}
              {candidateSummaryTab === "Rejected" && (
                <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, padding: "8px 12px", fontSize: 12, color: "#991B1B" }}>
                  <strong>Rejected</strong> = candidates a company rejected after the interview stage and before placement. The company and reason are shown under each student.
                </div>
              )}

              {/* Advanced Filters Panel */}
              <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 12, padding: "12px 16px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10, alignItems: "center" }}>
                {/* Search */}
                <div style={{ position: "relative", minWidth: 160 }}>
                  <Search style={{ width: 14, height: 14, position: "absolute", left: 10, top: 10, color: "#94A3B8" }} />
                  <input
                    type="text"
                    placeholder="Search name, email, ID..."
                    value={candidateSearch}
                    onChange={(e) => setCandidateSearch(e.target.value)}
                    style={{ width: "100%", padding: "7px 10px 7px 32px", fontSize: 12, borderRadius: 6, border: "1px solid #CBD5E1" }}
                  />
                </div>

                {/* Batch Filter */}
                <select value={candidateBatchFilter} onChange={(e) => setCandidateBatchFilter(e.target.value)} style={{ padding: "7px 10px", fontSize: 12, borderRadius: 6, border: "1px solid #CBD5E1", background: candidateBatchFilter !== "All" ? "#FEF3C7" : "#FFFFFF" }}>
                  <option value="All">All Batches</option>
                  {batchOptions.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>

                {/* Specialty Filter */}
                <select value={candidateSpecialtyFilter} onChange={(e) => setCandidateSpecialtyFilter(e.target.value)} style={{ padding: "7px 10px", fontSize: 12, borderRadius: 6, border: "1px solid #CBD5E1", background: candidateSpecialtyFilter !== "All" ? "#FEF3C7" : "#FFFFFF" }}>
                  <option value="All">All Specializations</option>
                  {specialtyOptions.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>

                {/* Type Filter */}
                <select
                  aria-label="Candidate Type Filter"
                  value={candidateTypeFilter}
                  onChange={(e) => setCandidateTypeFilter(e.target.value)}
                  style={{
                    padding: "7px 10px",
                    fontSize: 12,
                    borderRadius: 6,
                    border: candidateTypeFilter !== "All" ? "1px solid #E5A82E" : "1px solid #CBD5E1",
                    background: candidateTypeFilter !== "All" ? "#FFFBEB" : "#FFFFFF",
                    fontWeight: candidateTypeFilter !== "All" ? 700 : 500,
                    color: candidateTypeFilter !== "All" ? "#B45309" : "#0F172A",
                  }}
                >
                  <option value="All">All Types</option>
                  <option value="Fresher">Fresher</option>
                  <option value="Experienced">Experienced</option>
                  <option value="Certified">Certified</option>
                  <option value="Non-Certified">Non-Certified</option>
                </select>

                {/* Certification Filter */}
                <select
                  aria-label="Certification Filter"
                  value={candidateCertFilter}
                  onChange={(e) => setCandidateCertFilter(e.target.value)}
                  style={{
                    padding: "7px 10px",
                    fontSize: 12,
                    borderRadius: 6,
                    border: candidateCertFilter !== "All" ? "1px solid #E5A82E" : "1px solid #CBD5E1",
                    background: candidateCertFilter !== "All" ? "#FFFBEB" : "#FFFFFF",
                    fontWeight: candidateCertFilter !== "All" ? 700 : 500,
                    color: candidateCertFilter !== "All" ? "#B45309" : "#0F172A",
                  }}
                >
                  <option value="All">Certification: All</option>
                  <option value="Certified">Certified (AAPC / AHIMA)</option>
                  <option value="Non-Certified">Non-Certified / Pursuing</option>
                  <option value="CPC">CPC / CPC-A</option>
                  <option value="CCS">CCS / CCS-P</option>
                  <option value="CRC">CRC (Risk Adjustment)</option>
                  <option value="CIC">CIC / COC</option>
                  <option value="CPB">CPB (Billing)</option>
                </select>

                {/* Job Readiness Filter */}
                <select
                  aria-label="Job Readiness Filter"
                  value={candidateReadinessFilter}
                  onChange={(e) => setCandidateReadinessFilter(e.target.value)}
                  style={{
                    padding: "7px 10px",
                    fontSize: 12,
                    borderRadius: 6,
                    border: candidateReadinessFilter !== "All" ? "1px solid #3B82F6" : "1px solid #CBD5E1",
                    background: candidateReadinessFilter !== "All" ? "#EFF6FF" : "#FFFFFF",
                    fontWeight: candidateReadinessFilter !== "All" ? 700 : 500,
                    color: candidateReadinessFilter !== "All" ? "#1D4ED8" : "#0F172A",
                  }}
                >
                  <option value="All">Job Readiness: All</option>
                  <option value="Interview Ready">Interview Ready (Gold / 80%+)</option>
                  <option value="In Progress">In Training / In Progress</option>
                  <option value="Assessment Pending">Assessment Pending (Stage 4-5)</option>
                  <option value="Early Onboarding">Early Onboarding (&lt; 25%)</option>
                  <option value="Placed">Placed &amp; Hired</option>
                </select>

                {/* Stage Filter */}
                <select value={candidateStageFilter} onChange={(e) => setCandidateStageFilter(e.target.value)} style={{ padding: "7px 10px", fontSize: 12, borderRadius: 6, border: "1px solid #CBD5E1" }}>
                  <option value="All">All Stages</option>
                  {[1, 2, 3, 4, 5, 6].map((st) => (
                    <option key={st} value={st}>Stage {st}</option>
                  ))}
                </select>

                {/* Score Filter */}
                <select value={candidateScoreFilter} onChange={(e) => setCandidateScoreFilter(e.target.value)} style={{ padding: "7px 10px", fontSize: 12, borderRadius: 6, border: "1px solid #CBD5E1" }}>
                  <option value="All">All Scores</option>
                  <option value="> 90%">&gt; 90% (Top 5%)</option>
                  <option value="80-89%">80-89% (High)</option>
                  <option value="70-79%">70-79% (Mid)</option>
                  <option value="< 70%">&lt; 70%</option>
                </select>

                {/* Clear Filters Button if any filter active */}
                {(candidateSearch || candidateBatchFilter !== "All" || candidateSpecialtyFilter !== "All" || candidateTypeFilter !== "All" || candidateStageFilter !== "All" || candidateScoreFilter !== "All" || candidateCertFilter !== "All" || candidateReadinessFilter !== "All") && (
                  <button
                    onClick={() => {
                      setCandidateSearch("");
                      setCandidateBatchFilter("All");
                      setCandidateSpecialtyFilter("All");
                      setCandidateTypeFilter("All");
                      setCandidateStageFilter("All");
                      setCandidateScoreFilter("All");
                      setCandidateCertFilter("All");
                      setCandidateReadinessFilter("All");
                    }}
                    style={{
                      padding: "7px 10px",
                      fontSize: 11,
                      fontWeight: 700,
                      borderRadius: 6,
                      border: "1px dashed #CBD5E1",
                      background: "#F8FAFC",
                      color: "#64748B",
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                    title="Reset all filters"
                  >
                    Reset Filters ✕
                  </button>
                )}
              </div>

              {/* Candidate Data Table */}
              <div style={{ background: "#FFFFFF", borderRadius: 12, border: "1px solid #E2E8F0", overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: "#06152A", color: "#FFFFFF", borderBottom: "1px solid #E2E8F0" }}>
                      <th style={{ padding: "12px 14px", fontWeight: 700 }}>CANDIDATE</th>
                      <th style={{ padding: "12px 14px", fontWeight: 700 }}>BATCH & SPECIALTY</th>
                      <th style={{ padding: "12px 14px", fontWeight: 700 }}>TYPE</th>
                      <th style={{ padding: "12px 14px", fontWeight: 700 }}>6-STAGE PROGRESS</th>
                      <th style={{ padding: "12px 14px", fontWeight: 700 }}>SCORE</th>
                      <th style={{ padding: "12px 14px", fontWeight: 700 }}>STATUS</th>
                      <th style={{ padding: "12px 14px", fontWeight: 700 }}>MATCH & INTERVIEW</th>
                      <th style={{ padding: "12px 14px", fontWeight: 700, textAlign: "right" }}>ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCandidates.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ padding: 40, textAlign: "center", color: "#64748B" }}>
                          No candidates match the selected filters.
                        </td>
                      </tr>
                    ) : (
                      filteredCandidates.map((c) => {
                        const candIdShort = String(c.id || c._id || "").slice(-6).toUpperCase();
                        const regPending = !!c.registrationPending;
                        const hasScoreValue = !regPending && c.score && c.score !== "—" && c.score !== "Not Attempted" && c.score !== "Registration pending";
                        const scoreVal = hasScoreValue ? parseInt(c.score, 10) : null;
                        const isLive = !regPending && (c.completion === 100 || c.completion === "100%" || c.status === "verified");

                        return (
                          <tr key={c.id || c._id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                            {/* Candidate */}
                            <td style={{ padding: "12px 14px" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <div style={{ width: 32, height: 32, borderRadius: 8, background: "#E2E8F0", color: "#06152A", fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11 }}>
                                  {c.name?.slice(0, 2).toUpperCase() || "CA"}
                                </div>
                                <div>
                                  <strong style={{ fontSize: 13, color: "#0F172A", cursor: "pointer" }} onClick={() => setSelectedStudentForDetail(c)}>
                                    {c.name}
                                  </strong>
                                  <div style={{ fontSize: 10, color: "#64748B" }}>
                                    TAL-{candIdShort} · {c.email}
                                  </div>
                                  {c.cert && c.cert !== "—" && (
                                    <div style={{ marginTop: 2 }}>
                                      <span style={{ background: "#FEF3C7", color: "#92400E", padding: "1px 6px", borderRadius: 4, fontSize: 10, fontWeight: 700 }}>
                                        <Icon name="star" /> {c.cert}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* Batch & Specialty */}
                            <td style={{ padding: "12px 14px" }}>
                              <div style={{ fontWeight: 700, color: "#0F172A" }}>{c.month || "JAN-HCC-01"}</div>
                              <div style={{ fontSize: 11, color: "#64748B" }}>{c.specialty || "Medical Coding"}</div>
                            </td>

                            {/* Type */}
                            <td style={{ padding: "12px 14px" }}>
                              <span style={{ background: "rgba(59, 130, 246, 0.1)", color: "#1D4ED8", padding: "2px 8px", borderRadius: 4, fontSize: 11, fontWeight: 700 }}>
                                {c.type || c.experience || "Fresher"}
                              </span>
                            </td>

                            {/* 6-Stage Progress */}
                            <td style={{ padding: "12px 14px" }}>
                              {regPending ? (
                                <span style={{ color: "#94A3B8", fontSize: 11, fontWeight: 600 }}>Not started</span>
                              ) : (
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <StageTracker8Dots stages={c.stages || []} size={13} onDotClick={() => setSelectedStudentForDetail(c)} />
                                <span style={{ fontSize: 11, fontWeight: 800, color: "#06152A" }}>
                                  {String(c.completion || 0).replace(/%+$/, "")}%
                                </span>
                              </div>
                              )}
                            </td>

                            {/* Score */}
                            <td style={{ padding: "12px 14px" }}>
                              {regPending ? (
                                <span style={{ background: "#FEF3C7", color: "#92400E", padding: "2px 8px", borderRadius: 6, fontWeight: 800, fontSize: 11 }} title="Score will appear once the candidate registers on the candidate dashboard">
                                  Registration pending
                                </span>
                              ) : scoreVal !== null ? (
                                <span
                                  style={{
                                    background: scoreVal >= TALENTERA_PASS_PERCENTAGE ? "#DCFCE7" : "#FEE2E2",
                                    color: scoreVal >= TALENTERA_PASS_PERCENTAGE ? "#15803D" : "#B91C1C",
                                    padding: "2px 8px",
                                    borderRadius: 6,
                                    fontWeight: 800,
                                    fontSize: 11,
                                  }}
                                  title={`Interview pass mark: ${TALENTERA_PASS_PERCENTAGE}%`}
                                >
                                  {scoreVal}% {scoreVal >= TALENTERA_PASS_PERCENTAGE ? "(Passed)" : "(Below Pass Mark)"}
                                </span>
                              ) : (
                                <span style={{ color: "#94A3B8", fontSize: 11 }}>Pending</span>
                              )}
                            </td>

                            {/* Status */}
                            <td style={{ padding: "12px 14px" }}>
                              <span style={{ background: regPending ? "#FEF3C7" : isLive ? "#DCFCE7" : "#F1F5F9", color: regPending ? "#92400E" : isLive ? "#15803D" : "#64748B", padding: "3px 8px", borderRadius: 6, fontSize: 11, fontWeight: 700 }}>
                                {regPending ? "Registration pending" : isLive ? "Profile Live ✓" : (c.status || "In Progress")}
                              </span>
                            </td>

                            {/* Match & Interview */}
                            <td style={{ padding: "12px 14px" }}>
                              {regPending ? (
                                <div style={{ fontSize: 11, color: "#92400E", fontWeight: 700 }}>
                                  Awaiting candidate registration
                                </div>
                              ) : c.status !== "placed" && scoreVal !== null && scoreVal < TALENTERA_PASS_PERCENTAGE ? (
                                <div style={{ fontSize: 11, color: "#B91C1C", fontWeight: 700 }}>
                                  Not Eligible - Below {TALENTERA_PASS_PERCENTAGE}% Pass Mark
                                </div>
                              ) : (
                                <div style={{ fontSize: 11, color: "#0F172A", fontWeight: 700 }}>
                                  {c.placementStatus || (c.status === "placed" ? "Placed" : isLive ? "In Matchmaking Pool" : "In Verification")}
                                </div>
                              )}
{c.hiring && (
                                <div style={{ fontSize: 10.5, fontWeight: 700, color: c.hiring.stage === "rejected" ? "#B91C1C" : c.hiring.offerStatus === "accepted" ? "#15803D" : "#4338CA", marginTop: 2 }}>
                                  Hiring: {c.hiring.stageLabel}{c.hiring.company ? ` @ ${c.hiring.company}` : ""}{c.hiring.role ? ` (${c.hiring.role})` : ""}
{c.hiring.interview && !c.hiring.interview.done && <div style={{ fontWeight: 600, color: "#475569" }}>{slotText(c.hiring.interview)}{c.hiring.interview.type ? ` · ${c.hiring.interview.type}` : ""}</div>}
                                </div>
                              )}
                              {c.rejection && (
                                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#B91C1C", marginTop: 2 }}>
                                  Rejected by {c.rejection.company}{c.rejection.reason ? ` — ${c.rejection.reason}` : ""}
                                </div>
                              )}
                              {c.placementDisputed && (
                                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#B45309", marginTop: 2 }}>
                                  Placement disputed{c.disputeCompany ? ` (${c.disputeCompany})` : ""} — under Talentera audit
                                </div>
                              )}
                              <div style={{ fontSize: 10, color: "#64748B" }}>
                                {regPending ? "Score shows after registration" : c.status === "placed" ? (c.ctc ? `CTC: ${c.ctc}` : "Placement Confirmed") : (c.score && c.score !== "Not Attempted" ? `Score: ${c.score}` : `Progress ${String(c.completion || 0).replace(/%+$/, "")}%`)}
                              </div>
                            </td>

                            {/* Actions */}
                            <td style={{ padding: "12px 14px", textAlign: "right", position: "relative" }}>
                              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", alignItems: "center" }}>
                                <button
                                  onClick={() => setSelectedStudentForDetail(c)}
                                  style={{ background: "#06152A", color: "#fff", border: "none", padding: "5px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                                >
                                  View Profile
                                </button>
                                <button
                                  onClick={() => handleSingleNudge(c.id || c._id, c.name)}
                                  style={{ background: "rgba(21, 128, 61, 0.1)", color: "#15803D", border: "1px solid rgba(21, 128, 61, 0.3)", padding: "5px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
                                  title="Send reminder via WhatsApp, SMS, and Email"
                                >
                                  <Send style={{ width: 11, height: 11 }} />
                                  {regPending ? "Remind to register" : "Remind"}
                                </button>

                                {scoreVal !== null && scoreVal < TALENTERA_PASS_PERCENTAGE && (
                                  <button
                                    onClick={() => handleSingleNudge(c.id || c._id, c.name, "boost_score")}
                                    style={{
                                      background: "rgba(180, 83, 9, 0.08)",
                                      color: "#B45309",
                                      border: "1px solid rgba(180, 83, 9, 0.3)",
                                      padding: "5px 10px",
                                      borderRadius: 6,
                                      fontSize: 11,
                                      fontWeight: 700,
                                      cursor: "pointer",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 4,
                                    }}
                                    title={`Email ${c.name || "the candidate"} to log in and continue Stages 1-6 to raise their score above ${TALENTERA_PASS_PERCENTAGE}%`}
                                  >
                                    <Send style={{ width: 11, height: 11 }} />
                                    Boost Score
                                  </button>
                                )}

                                <div style={{ position: "relative" }}>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const curId = c.id || c._id;
                                      setActionDropdownCandId(actionDropdownCandId === curId ? null : curId);
                                    }}
                                    title="Edit / Delete"
                                    style={{
                                      background: "#F8FAFC",
                                      color: "#475569",
                                      border: "1px solid #CBD5E1",
                                      padding: "5px 8px",
                                      borderRadius: 6,
                                      fontSize: 12,
                                      cursor: "pointer",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                    }}
                                  >
                                    <i className="fa-solid fa-pen-to-square"></i>
                                  </button>

                                  {actionDropdownCandId === (c.id || c._id) && (
                                    <div
                                      onClick={(e) => e.stopPropagation()}
                                      style={{
                                        position: "absolute",
                                        right: 0,
                                        top: "100%",
                                        marginTop: 4,
                                        background: "#FFFFFF",
                                        border: "1px solid #E2E8F0",
                                        borderRadius: 8,
                                        boxShadow: "0 10px 25px -5px rgba(0,0,0,0.15)",
                                        zIndex: 100,
                                        minWidth: 160,
                                        textAlign: "left",
                                        overflow: "hidden",
                                      }}
                                    >
                                      <button
                                        onClick={() => {
                                          setActionDropdownCandId(null);
                                          const editExperience = /exp/i.test(String(c.type || c.experience || "")) ? "Experienced" : "Fresher";
                                          const editDomainRaw = c.specialty || c.domain || "Medical Coding";
                                          setEditCandidateModal({
                                            id: c.id || c._id,
                                            name: c.name || "",
                                            email: c.email || "",
                                            mobile: (c.mobile || c.phone || "").replace(/\D/g, "").slice(-10),
                                            batchCode: c.month || c.batch || "",
                                            course: c.course || courses[0]?.title || "HCC Coding Specialization",
                                            experience: editExperience,
                                            experienceRange: c.experienceRange || "1 to 3",
                                            expectedSalaryLpa: c.expectedSalaryLpa || "",
                                            city: c.city || "Coimbatore",
                                            specialty: DOMAIN_OPTIONS.includes(editDomainRaw) ? editDomainRaw : "Other",
                                            specialtyOther: DOMAIN_OPTIONS.includes(editDomainRaw) ? "" : editDomainRaw,
                                            aadhaarLast4: "",
                                            academyAssessmentScore: c.academyAssessmentScore !== null && c.academyAssessmentScore !== undefined ? String(c.academyAssessmentScore) : "",
                                          });
                                        }}
                                        style={{
                                          width: "100%",
                                          textAlign: "left",
                                          padding: "9px 12px",
                                          background: "none",
                                          border: "none",
                                          fontSize: 12,
                                          fontWeight: 600,
                                          color: "#0F172A",
                                          cursor: "pointer",
                                          display: "flex",
                                          alignItems: "center",
                                          gap: 8,
                                        }}
                                        onMouseEnter={(e) => (e.currentTarget.style.background = "#F8FAFC")}
                                        onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                                      >
                                        <i className="fa-solid fa-pen" style={{ color: "#2563EB", width: 14 }}></i>
                                        Edit Candidate
                                      </button>

                                      <button
                                        onClick={() => {
                                          setActionDropdownCandId(null);
                                          handleDeleteCandidate(c.id || c._id, c.name);
                                        }}
                                        style={{
                                          width: "100%",
                                          textAlign: "left",
                                          padding: "9px 12px",
                                          background: "none",
                                          border: "none",
                                          borderTop: "1px solid #F1F5F9",
                                          fontSize: 12,
                                          fontWeight: 600,
                                          color: "#DC2626",
                                          cursor: "pointer",
                                          display: "flex",
                                          alignItems: "center",
                                          gap: 8,
                                        }}
                                        onMouseEnter={(e) => (e.currentTarget.style.background = "#FEF2F2")}
                                        onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                                      >
                                        <i className="fa-solid fa-trash-can" style={{ color: "#DC2626", width: 14 }}></i>
                                        Delete Candidate
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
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

          {/* ========================================================= */}
          {/* 3. UPLOAD CANDIDATES */}
          {/* ========================================================= */}
          {activeMod === "upload" && (
            <UploadAndInvitesEngine
              batches={batches}
              courses={courses}
              getAuthHeader={getAuthHeader}
              onUploadSuccess={() => {
                fetchDashboardData();
                fetchScoresAnalytics();
              }}
              defaultTab="bulk_csv"
            />
          )}

          {/* ========================================================= */}
          {/* 4. ACADEMY ASSESSMENT */}
          {/* ========================================================= */}
          {activeMod === "assessment" && (
            <AcademyAssessmentModule
              bankQuestions={questions}
              getAuthHeader={getAuthHeader}
              students={students}
              batches={batches}
              onScoresChanged={() => {
                fetchDashboardData();
              }}
            />
          )}

          {/* ========================================================= */}
          {/* 5. 6-STAGE VERIFICATION TRACKER */}
          {/* ========================================================= */}
          {activeMod === "verification" && (
            <div className="space-y-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#06152A" }}>6-Stage Verification Tracker</h3>
                  <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                    Comprehensive cohort progress monitoring across all 6 stages of Talentera talent verification.
                  </div>
                </div>
              </div>

              {/* 6 Stages - status counts */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14 }}>
                {TRACKER_STAGES.map((st) => {
                  const counts = { completed: 0, in_progress: 0, pending: 0, rejected: 0 };
                  students.forEach((stu) => { counts[trackerStatusOf(stu, st.num - 1)] += 1; });
                  return (
                    <div key={st.num} style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 12, padding: 16 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                        <span style={{ width: 26, height: 26, borderRadius: "50%", background: "#06152A", color: "#E5A82E", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 900 }}>{st.num}</span>
                        <div>
                          <h5 style={{ margin: 0, fontSize: 13, fontWeight: 800, color: "#06152A" }}>{st.title}</h5>
                          <div style={{ fontSize: 11, color: "#64748B" }}>{st.desc}</div>
                        </div>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 10 }}>
                        {Object.keys(TRACKER_STATUS_META).map((k) => (
                          <button
                            type="button"
                            key={k}
                            onClick={() => { setTrackerStage(String(st.num)); setTrackerStatus(k); }}
                            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "5px 8px", borderRadius: 6, border: "none", cursor: "pointer", background: TRACKER_STATUS_META[k].bg, color: TRACKER_STATUS_META[k].color, fontSize: 11, fontWeight: 800 }}
                            title={`Show candidates whose "${st.title}" is ${TRACKER_STATUS_META[k].label.toLowerCase()}`}
                          >
                            <span>{TRACKER_STATUS_META[k].label}</span>
                            <span>{counts[k]}</span>
                          </button>
                        ))}
                      </div>
                      <div style={{ fontSize: 10, color: "#CA8A04", fontWeight: 700, marginTop: 8 }}>{st.who}</div>
                    </div>
                  );
                })}
              </div>

              {/* Candidate-wise verification status */}
              {(() => {
                const q = trackerSearch.trim().toLowerCase();
                const scoreOf = (stu) => {
                  const idxs = [0, 1, 2, 3, 4, 5];
                  const completedCnt = idxs.filter((ix) => trackerStatusOf(stu, ix) === "completed").length;
                  const inProgCnt = idxs.filter((ix) => trackerStatusOf(stu, ix) === "in_progress").length;
                  const allReady = !stu.registrationPending && completedCnt === 6;
                  return { allReady, completedCnt, inProgCnt };
                };
                const rows = students
                  .filter((stu) => {
                    if (q && !`${stu.name || ""} ${stu.email || ""} ${stu.phone || ""}`.toLowerCase().includes(q)) return false;
                    if (trackerStatus !== "All") {
                      const idxs = trackerStage === "All" ? [0, 1, 2, 3, 4, 5] : [Number(trackerStage) - 1];
                      if (!idxs.some((ix) => trackerStatusOf(stu, ix) === trackerStatus)) return false;
                    }
                    return true;
                  })
                  .sort((a, b) => {
                    const sa = scoreOf(a);
                    const sb = scoreOf(b);
                    if (sa.allReady !== sb.allReady) return sa.allReady ? -1 : 1;
                    if (Boolean(a.registrationPending) !== Boolean(b.registrationPending)) return a.registrationPending ? 1 : -1;
                    if (sb.completedCnt !== sa.completedCnt) return sb.completedCnt - sa.completedCnt;
                    if (sb.inProgCnt !== sa.inProgCnt) return sb.inProgCnt - sa.inProgCnt;
                    return String(a.name || "").localeCompare(String(b.name || ""));
                  });
                return (
                  <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 12, padding: 16, marginTop: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                      <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#06152A" }}>Candidate-wise verification status ({rows.length})</h4>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <input value={trackerSearch} onChange={(e) => setTrackerSearch(e.target.value)} placeholder="Search name, email, phone" style={{ padding: "6px 10px", fontSize: 12, borderRadius: 6, border: "1px solid #CBD5E1" }} />
                        <select value={trackerStage} onChange={(e) => setTrackerStage(e.target.value)} style={{ padding: "6px 10px", fontSize: 12, borderRadius: 6, border: "1px solid #CBD5E1" }}>
                          <option value="All">All stages</option>
                          {TRACKER_STAGES.map((st) => <option key={st.num} value={st.num}>{st.num}. {st.title}</option>)}
                        </select>
                        <select value={trackerStatus} onChange={(e) => setTrackerStatus(e.target.value)} style={{ padding: "6px 10px", fontSize: 12, borderRadius: 6, border: "1px solid #CBD5E1" }}>
                          <option value="All">All statuses</option>
                          {Object.keys(TRACKER_STATUS_META).map((k) => <option key={k} value={k}>{TRACKER_STATUS_META[k].label}</option>)}
                        </select>
                        {(trackerSearch || trackerStage !== "All" || trackerStatus !== "All") && (
                          <button type="button" onClick={() => { setTrackerSearch(""); setTrackerStage("All"); setTrackerStatus("All"); }} style={{ padding: "6px 10px", fontSize: 12, borderRadius: 6, border: "1px solid #CBD5E1", background: "#F8FAFC", cursor: "pointer" }}>Reset</button>
                        )}
                      </div>
                    </div>
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
                        <thead>
                          <tr style={{ background: "#06152A", color: "#fff" }}>
                            <th style={{ padding: "9px 10px" }}>CANDIDATE</th>
                            {TRACKER_STAGES.map((st) => <th key={st.num} style={{ padding: "9px 10px", whiteSpace: "nowrap" }}>{st.num}. {st.title.toUpperCase()}</th>)}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.length === 0 ? (
                            <tr><td colSpan={7} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>No candidates match these filters.</td></tr>
                          ) : rows.map((stu) => {
                            const allCompleted = !stu.registrationPending && [0, 1, 2, 3, 4, 5].every((ix) => trackerStatusOf(stu, ix) === "completed");
                            return (
                            <tr key={stu.id} style={{ borderBottom: "1px solid #F1F5F9", background: allCompleted ? "#F0FDF4" : "#FFFFFF" }}>
                              <td style={{ padding: "9px 10px" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                  <span style={{ fontWeight: 700, color: allCompleted ? "#14532D" : "#0F172A" }}>{stu.name}</span>
                                  {allCompleted && (
                                    <span style={{ background: "#DCFCE7", color: "#15803D", border: "1px solid #86EFAC", fontSize: 10, fontWeight: 800, padding: "1px 6px", borderRadius: 999 }}>
                                      Job Ready ✓
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: 10.5, color: "#64748B" }}>{stu.email}</div>
                              </td>
                              {TRACKER_STAGES.map((st, ix) => {
                                const k = trackerStatusOf(stu, ix);
                                const m = TRACKER_STATUS_META[k] || TRACKER_STATUS_META.pending;
                                return (
                                  <td key={st.num} style={{ padding: "9px 10px", verticalAlign: "top" }}>
                                    <span style={{ background: m.bg, color: m.color, border: `1px solid ${m.border || "transparent"}`, padding: "2px 8px", borderRadius: 6, fontSize: 10.5, fontWeight: 800, whiteSpace: "nowrap", display: "inline-block" }}>{m.label}</span>
                                    <div style={{ fontSize: 10, color: k === "pending" ? "#B91C1C" : k === "completed" ? "#15803D" : "#64748B", marginTop: 3, maxWidth: 150 }}>{trackerLabelOf(stu, ix)}</div>
                                  </td>
                                );
                              })}
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}

              {pendingApprovalsCount > 0 && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: "#CA8A04", marginBottom: 8 }}>
                    {pendingApprovalsCount} candidate{pendingApprovalsCount === 1 ? "" : "s"} waiting for your Stage 2 sign-off
                  </div>
                  <ApprovalsQueue
                    token={token}
                    onApprovalChanged={() => {
                      fetchDashboardData();
                      fetchApprovalsCount();
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* 7. TALENTERA SCORES */}
          {/* ========================================================= */}
          {activeMod === "scores" && (
            <div className="space-y-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#06152A" }}>Talentera Scoring Analytics</h3>
                  <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                    Centralized scoring breakdown across assessment, chart practice, AI video evaluation, and verification.
                  </div>
                </div>
              </div>

              {/* Scoring KPI Cards */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 12 }}>
                <MetricCard title="AVG TALENTERA SCORE" val={scoresData?.avgScore ? `${scoresData.avgScore}%` : "—"} sub="Cohort Average" icon="fa-award" color="#E5A82E" />
                <MetricCard title="HIGHEST SCORE" val={scoresData?.highestScore ? `${scoresData.highestScore}%` : "—"} sub="Top Performer" icon="fa-trophy" color="#15803D" />
                <MetricCard title="CANDIDATES >80%" val={scoresData?.above80Count || 0} sub="Top Quartile" icon="fa-chart-line" color="#2563EB" />
                <MetricCard title="CANDIDATES >90%" val={scoresData?.above90Count || 0} sub="Elite Coders" icon="fa-star" color="#8B5CF6" />
                <MetricCard title="READY FOR PLACEMENT" val={scoresData?.readyForPlacementCount || 0} sub="Verified & Scored" icon="fa-circle-check" color="#16A34A" />
              </div>

              {/* Scored Candidate Ranking Table */}
              <div style={{ background: "#FFFFFF", borderRadius: 12, border: "1px solid #E2E8F0", padding: 16 }}>
                <h4 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 800, color: "#06152A" }}>Candidate Score Leaderboard</h4>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: "#06152A", color: "#FFFFFF", borderBottom: "1px solid #E2E8F0" }}>
                      <th style={{ padding: "10px 12px" }}>RANK</th>
                      <th style={{ padding: "10px 12px" }}>CANDIDATE</th>
                      <th style={{ padding: "10px 12px" }}>BATCH</th>
                      <th style={{ padding: "10px 12px" }}>ASSESSMENTS (TYPE · SCORE · ATTEMPTS)</th>
                      <th style={{ padding: "10px 12px" }}>FINAL SCORE</th>
                      <th style={{ padding: "10px 12px" }}>READINESS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(!scoresData?.candidates || scoresData.candidates.length === 0) ? (
                      <tr>
                        <td colSpan={6} style={{ padding: 30, textAlign: "center", color: "#64748B" }}>
                          No scored candidates yet. Student scores will appear here once candidates complete Stage 4 assessment.
                        </td>
                      </tr>
                    ) : (
                      scoresData.candidates.slice(0, 50).map((c, idx) => (
                        <tr key={c.id || idx} style={{ borderBottom: "1px solid #F1F5F9" }}>
                          <td style={{ padding: "10px 12px", fontWeight: 800, color: idx < 3 && c.rank ? "#E5A82E" : "#64748B" }}>
                            {c.rank ? `#${c.rank}` : "—"}
                          </td>
                          <td style={{ padding: "10px 12px" }}>
                            <strong style={{ color: "#0F172A", cursor: "pointer" }} onClick={() => setSelectedStudentForDetail(c)}>
                              {c.name}
                            </strong>
                            <div style={{ fontSize: 10, color: "#64748B" }}>{c.email}</div>
                          </td>
                          <td style={{ padding: "10px 12px", color: "#64748B" }}>{c.batch || "—"}</td>
                          <td style={{ padding: "10px 12px", minWidth: 300 }}>
                            {c.registrationPending ? (
                              <span style={{ color: "#94A3B8", fontSize: 11 }}>Not registered on Talentera yet — no assessments taken</span>
                            ) : (
                              <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                                {(c.assessments || []).map((a) => {
                                  const typeColors = a.type === "MCQ" ? ["#DBEAFE", "#1D4ED8"] : a.type === "Video" ? ["#FCE7F3", "#BE185D"] : a.type === "Audio" ? ["#EDE9FE", "#6D28D9"] : ["#FEF3C7", "#92400E"];
                                  return (
                                    <div key={a.name} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11 }}>
                                      <span style={{ background: typeColors[0], color: typeColors[1], padding: "1px 6px", borderRadius: 4, fontWeight: 800, fontSize: 10, minWidth: 44, textAlign: "center" }}>{a.type}</span>
                                      <span style={{ color: "#475569", minWidth: 110 }}>{a.name}</span>
                                      <strong style={{ color: a.display ? "#0F172A" : "#94A3B8", minWidth: 44 }}>{a.display || "—"}</strong>
                                      <span style={{ color: "#64748B" }}>{a.attempts > 0 ? `Attempts ${a.attempts}/${c.maxAttempts || 2}` : "Not attempted"}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: "10px 12px" }}>
                            <span style={{ background: c.finalTalenteraScore ? "#DCFCE7" : "#FEF3C7", color: c.finalTalenteraScore ? "#15803D" : "#B45309", padding: "3px 8px", borderRadius: 6, fontWeight: 800 }}>
                              {c.registrationPending ? "Not registered" : c.finalTalenteraScore ? `${c.finalTalenteraScore}%` : "Pending"}
                            </span>
                          </td>
                          <td style={{ padding: "10px 12px" }}>
                            {c.readyForPlacement ? (
                              <span style={{ background: "rgba(16, 185, 129, 0.12)", color: "#15803D", padding: "3px 8px", borderRadius: 4, fontWeight: 700, fontSize: 11 }}>
                                Ready for Placement ✓
                              </span>
                            ) : (
                              <span style={{ background: "#F1F5F9", color: "#64748B", padding: "3px 8px", borderRadius: 4, fontWeight: 600, fontSize: 11 }}>
                                {c.status || "In Progress"}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* 8. PROFILE LIVE */}
          {/* ========================================================= */}
          {activeMod === "profile_live" && (
            <div className="space-y-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#06152A" }}>Profiles Live on Talentera</h3>
                  <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                    Candidates whose verified credentials, assessment scores, and portfolio videos are visible to hiring employers.
                  </div>
                </div>
              </div>

              {liveProfilesData.length === 0 ? (
                <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 12, padding: 40, textAlign: "center", color: "#64748B" }}>
                  No candidate profiles are published live yet. Profiles will automatically appear here once candidates complete 75%+ verification or get verified.
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 14 }}>
                  {liveProfilesData.map((p) => (
                    <div key={p.id} style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 12, padding: 18 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                          <div style={{ width: 36, height: 36, borderRadius: 8, background: "#06152A", color: "#E5A82E", fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12 }}>
                            {p.name?.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <strong style={{ fontSize: 14, color: "#0F172A", cursor: "pointer" }} onClick={() => setSelectedStudentForDetail(p)}>
                              {p.name}
                            </strong>
                            <div style={{ fontSize: 11, color: "#64748B" }}>{p.specialty} · {p.batch}</div>
                          </div>
                        </div>
                        <span style={{ background: "#DCFCE7", color: "#15803D", padding: "2px 8px", borderRadius: 999, fontSize: 10, fontWeight: 800 }}>
                          Live ✓
                        </span>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, background: "#F8FAFC", padding: 10, borderRadius: 8, textAlign: "center", fontSize: 11, marginBottom: 12 }}>
                        <div>
                          <div style={{ color: "#64748B" }}>VIEWS</div>
                          <strong style={{ color: "#0F172A", fontSize: 13 }}>{p.companyViews || 0}</strong>
                        </div>
                        <div>
                          <div style={{ color: "#64748B" }}>APPLICATIONS</div>
                          <strong style={{ color: "#0F172A", fontSize: 13 }}>{p.jobApplications || 0}</strong>
                        </div>
                        <div>
                          <div style={{ color: "#64748B" }}>SCORE</div>
                          <strong style={{ color: "#15803D", fontSize: 13 }}>{p.talenteraScore}</strong>
                        </div>
                      </div>

                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: 11, color: "#64748B" }}>
                          {p.isLocked ? `Locked by ${p.lockedBy || "Employer"}` : "Available for Hiring"}
                        </span>
                        <button
                          onClick={() => setSelectedStudentForDetail(p)}
                          style={{ background: "#06152A", color: "#fff", border: "none", padding: "6px 12px", borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                        >
                          View Details
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* 8. COMPANY DATA */}
          {/* ========================================================= */}
          {activeMod === "company_activity" && <AcademyCompanyData getAuthHeader={getAuthHeader} />}

          {/* ========================================================= */}
          {/* 10. INTERVIEWS */}
          {/* ========================================================= */}
          {activeMod === "interviews" && (
            <div className="space-y-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#06152A" }}>Interviews & Hiring Pipeline</h3>
                  <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                    Live candidate interview progression across all hiring companies.
                  </div>
                </div>

                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    onClick={() => setInterviewSubTab("kanban")}
                    style={{
                      padding: "6px 14px",
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      border: "none",
                      background: interviewSubTab === "kanban" ? "#06152A" : "#E2E8F0",
                      color: interviewSubTab === "kanban" ? "#fff" : "#475569",
                      cursor: "pointer",
                    }}
                  >
                    Interview Pipeline
                  </button>
                  <button
                    onClick={() => setInterviewSubTab("heatmap")}
                    style={{
                      padding: "6px 14px",
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      border: "none",
                      background: interviewSubTab === "heatmap" ? "#06152A" : "#E2E8F0",
                      color: interviewSubTab === "heatmap" ? "#fff" : "#475569",
                      cursor: "pointer",
                    }}
                  >
                    Overall Batch Heatmap
                  </button>
                </div>
              </div>

              {interviewSubTab === "kanban" ? (
                <InterviewsKanban
                  token={token}
                  onSelectStudent={(cand) => {
                    const student = typeof cand === "object" ? cand : { _id: cand };
                    setSelectedStudentForDetail(student);
                  }}
                />
              ) : (
                <BatchInterviewHeatmap
                  token={token}
                  batches={batches}
                  onSelectStudent={(cand) => {
                    const student = typeof cand === "object" ? cand : { _id: cand };
                    setSelectedStudentForDetail(student);
                  }}
                />
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* 11. PLACEMENTS */}
          {/* ========================================================= */}
          {activeMod === "placements" && (
            <div className="space-y-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#06152A" }}>Placements & Retention Management</h3>
                  <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                    Verified candidate placement records, 30-day retention confirmation, and placement certificates.
                  </div>
                </div>

                <button className="btn btn-navy" style={{ fontSize: 12 }} onClick={() => { resetPlacementForm(); setShowAddPlacementModal(true); }}>
                  <Plus style={{ width: 13, height: 13, marginRight: 4 }} />
                  Confirm Placement
                </button>
              </div>

              {/* Placement KPIs */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
                <MetricCard title="TOTAL PLACEMENTS" val={placements.length} sub="Verified alumni" icon="fa-briefcase" color="#15803D" />
                <MetricCard title="PLACEMENT RATE" val={students.length > 0 ? `${Math.round((placements.length / students.length) * 100)}%` : "0%"} sub="Cohort completion" icon="fa-percent" color="#22C55E" />
                <MetricCard
                  title="AVERAGE SALARY"
                  val={(() => {
                    const ctcNums = placements.map((p) => {
                      const m = String(p.ctc || "").match(/[\d.]+/);
                      return m ? parseFloat(m[0]) : null;
                    }).filter((v) => v !== null);
                    return ctcNums.length > 0 ? `₹${(ctcNums.reduce((a, b) => a + b, 0) / ctcNums.length).toFixed(1)} LPA` : "—";
                  })()}
                  sub="Entry-level CTC"
                  icon="fa-indian-rupee-sign"
                  color="#E5A82E"
                />
                <MetricCard
                  title="30-DAY RETENTION"
                  val={placementConfirmations.length > 0 ? `${Math.round((placementConfirmations.filter((c) => c.status === "confirmed").length / placementConfirmations.length) * 100)}%` : (placements.length > 0 ? "100%" : "—")}
                  sub="Verified on-site"
                  icon="fa-shield-check"
                  color="#2563EB"
                />
              </div>

              {/* Pending Placement Confirmations - a real company hire has
                  come in (see the company's own "Mark as Hired" action) but
                  it only counts as an official, verified placement once the
                  academy reviews and confirms it here. Until then it will
                  NOT appear in the table below or in any placement count -
                  that is what needs an academy action, not a bug. */}
              {placementConfirmations.filter((c) => c.status === "pending").length > 0 && (
                <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 12, padding: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                    <i className="fa-solid fa-triangle-exclamation" style={{ color: "#B45309" }} />
                    <h4 style={{ margin: 0, fontSize: 13, fontWeight: 800, color: "#92400E" }}>
                      Awaiting Your Confirmation ({placementConfirmations.filter((c) => c.status === "pending").length})
                    </h4>
                  </div>
                  <div style={{ fontSize: 11, color: "#92400E", marginBottom: 12 }}>
                    A company has marked these candidates as hired. Review and confirm each one to add it to your verified Placement Records below - nothing is counted until you confirm it.
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {placementConfirmations.filter((c) => c.status === "pending").map((c) => (
                      <div key={c._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#FFFFFF", border: "1px solid #FDE68A", borderRadius: 8, padding: "10px 12px" }}>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{c.candidateName}</div>
                          <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>
                            {c.companyName} · {c.role || "Role not specified"} · {c.ctc || "CTC not specified"}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            onClick={() => setShowDisputeModal({ open: true, placement: { _id: c._id, studentName: c.candidateName, company: c.companyName }, reason: "" })}
                            style={{ background: "#FEF2F2", color: "#991B1B", border: "1px solid #FECACA", padding: "6px 12px", borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                          >
                            Dispute
                          </button>
                          <button
                            onClick={() => handleConfirmPendingPlacement(c._id)}
                            disabled={confirmingPlacementId === c._id}
                            style={{ background: "#15803D", color: "#fff", border: "none", padding: "6px 12px", borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: confirmingPlacementId === c._id ? "default" : "pointer", opacity: confirmingPlacementId === c._id ? 0.6 : 1 }}
                          >
                            {confirmingPlacementId === c._id ? "Confirming…" : "Confirm Placement"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Live offer & joining tracker (real company offers for this academy's students) */}
              <div style={{ background: "#FFFFFF", borderRadius: 12, border: "1px solid #E2E8F0", padding: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                  <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#06152A" }}>Offer & Joining Tracker</h4>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {[
                      ["offer_letter_pending", "Offer letter pending", "#FFEDD5", "#C2410C"],
                      ["joining", "Accepted · yet to join", "#DBEAFE", "#1D4ED8"],
                      ["joined", "Joined", "#DCFCE7", "#15803D"],
                      ["offer_denied", "Offer denied", "#FEE2E2", "#B91C1C"],
                      ["offer_on_hold", "Offer on hold", "#FEF9C3", "#A16207"],
                    ].map(([k, l, bg, fg]) => (
                      <span key={k} style={{ background: bg, color: fg, padding: "3px 9px", borderRadius: 999, fontSize: 11, fontWeight: 800 }}>{l}: {offerTracker.summary[k] || 0}</span>
                    ))}
                  </div>
                </div>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: "#F8FAFC", color: "#475569", borderBottom: "1px solid #E2E8F0" }}>
                      <th style={{ padding: "8px 12px" }}>CANDIDATE</th>
                      <th style={{ padding: "8px 12px" }}>COMPANY · ROLE</th>
                      <th style={{ padding: "8px 12px" }}>CTC</th>
                      <th style={{ padding: "8px 12px" }}>OFFER STATUS</th>
                      <th style={{ padding: "8px 12px" }}>JOINING DATE</th>
                      <th style={{ padding: "8px 12px" }}>OFFER LETTER</th>
                    </tr>
                  </thead>
                  <tbody>
                    {offerTracker.rows.length === 0 ? (
                      <tr><td colSpan={6} style={{ padding: 22, textAlign: "center", color: "#94A3B8" }}>No company offers for your students yet. They appear here automatically once a company extends, holds or closes an offer.</td></tr>
                    ) : offerTracker.rows.map((r) => {
                      const st = { offer_letter_pending: ["#FFEDD5", "#C2410C"], joining: ["#DBEAFE", "#1D4ED8"], joined: ["#DCFCE7", "#15803D"], offer_denied: ["#FEE2E2", "#B91C1C"], offer_on_hold: ["#FEF9C3", "#A16207"] }[r.status] || ["#F1F5F9", "#475569"];
                      return (
                        <tr key={r.applicationId} style={{ borderBottom: "1px solid #F1F5F9" }}>
                          <td style={{ padding: "8px 12px", fontWeight: 700, color: "#0F172A" }}>{r.candidateName}{r.batch && <div style={{ fontSize: 10, color: "#64748B", fontWeight: 500 }}>{r.batch}</div>}</td>
                          <td style={{ padding: "8px 12px" }}>{r.company}{r.role && <div style={{ fontSize: 10.5, color: "#64748B" }}>{r.role}</div>}</td>
                          <td style={{ padding: "8px 12px", fontWeight: 800, color: "#15803D" }}>{r.ctc || "—"}</td>
                          <td style={{ padding: "8px 12px" }}>
                            <span style={{ background: st[0], color: st[1], padding: "2px 8px", borderRadius: 4, fontWeight: 700, fontSize: 11 }}>{r.statusLabel}</span>
                            {r.note && <div style={{ fontSize: 10, color: "#64748B", marginTop: 2 }}>{r.note}</div>}
                          </td>
                          <td style={{ padding: "8px 12px", fontSize: 11 }}>{r.joiningDate ? new Date(r.joiningDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                          <td style={{ padding: "8px 12px", fontSize: 11, fontWeight: 700, color: r.offerLetter === "Received" ? "#15803D" : r.offerLetter === "Pending" ? "#C2410C" : "#94A3B8" }}>{r.offerLetter}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Placement Records Table */}
              <div style={{ background: "#FFFFFF", borderRadius: 12, border: "1px solid #E2E8F0", padding: 16 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: "#06152A", color: "#FFFFFF", borderBottom: "1px solid #E2E8F0" }}>
                      <th style={{ padding: "10px 12px" }}>CANDIDATE</th>
                      <th style={{ padding: "10px 12px" }}>COMPANY</th>
                      <th style={{ padding: "10px 12px" }}>ROLE</th>
                      <th style={{ padding: "10px 12px" }}>CTC</th>
                      <th style={{ padding: "10px 12px" }}>SOURCE</th>
                      <th style={{ padding: "10px 12px" }}>STATUS</th>
                      <th style={{ padding: "10px 12px" }}>JOINING DATE</th>
                      <th style={{ padding: "10px 12px" }}>OFFER LETTER</th>
                      <th style={{ padding: "10px 12px", textAlign: "right" }}>ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {placements.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ padding: 30, textAlign: "center", color: "#64748B" }}>
                          No placement records added yet. Click "+ Confirm Placement" to log one!
                        </td>
                      </tr>
                    ) : (
                      placements.map((p, idx) => (
                        <tr key={idx} style={{ borderBottom: "1px solid #F1F5F9" }}>
                          <td style={{ padding: "10px 12px", fontWeight: 700, color: "#0F172A" }}>
                            {p.studentName || p.candidateName}
                          </td>
                          <td style={{ padding: "10px 12px" }}>{p.company || p.companyName || "—"}</td>
                          <td style={{ padding: "10px 12px" }}>{p.role || "—"}</td>
                          <td style={{ padding: "10px 12px", fontWeight: 800, color: "#15803D" }}>{p.ctc || "—"}</td>
                          <td style={{ padding: "10px 12px", fontSize: 11, color: "#334155" }}>{p.placementSource || "—"}</td>
                          <td style={{ padding: "10px 12px" }}>
                            {(() => {
                              const status = p.joiningStatus || "";
                              const statusStyles = {
                                "Joined": { bg: "#DCFCE7", color: "#15803D", label: "Joined ✓" },
                                "Offer Accepted": { bg: "#DBEAFE", color: "#1D4ED8", label: "Offer Accepted" },
                                "Yet to Join": { bg: "#FEF3C7", color: "#B45309", label: "Yet to Join" },
                                "Declined": { bg: "#FEE2E2", color: "#B91C1C", label: "Offer Denied" },
                                "Offer On Hold": { bg: "#FEF9C3", color: "#A16207", label: "Offer On Hold" },
                                "Offer Letter Pending": { bg: "#FFEDD5", color: "#C2410C", label: "Offer Letter Pending" },
                              };
                              const st = statusStyles[status] || { bg: "#F1F5F9", color: "#64748B", label: status || "—" };
                              return (
                                <span style={{ background: st.bg, color: st.color, padding: "2px 8px", borderRadius: 4, fontWeight: 700, fontSize: 11 }}>
                                  {st.label}
                                </span>
                              );
                            })()}
                          </td>
                          <td style={{ padding: "10px 12px", fontSize: 11, color: "#334155" }}>
                            {p.joiningDate ? new Date(p.joiningDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—"}
                          </td>
                          <td style={{ padding: "10px 12px" }}>
                            {p.offerLetterStatus ? (
                              <span style={{ background: p.offerLetterStatus === "Received" ? "#DCFCE7" : "#FFEDD5", color: p.offerLetterStatus === "Received" ? "#15803D" : "#C2410C", padding: "2px 8px", borderRadius: 4, fontWeight: 700, fontSize: 11 }}>{p.offerLetterStatus}</span>
                            ) : "—"}
                          </td>
                          <td style={{ padding: "10px 12px", textAlign: "right" }}>
                            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                              <button
                                onClick={() => setSelectedCertData(p)}
                                style={{ background: "#06152A", color: "#fff", border: "none", padding: "4px 8px", borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                              >
                                View Certificate
                              </button>
                              <button
                                onClick={() => setShowDisputeModal({ open: true, placement: p, reason: "" })}
                                style={{ background: "#FEF2F2", color: "#991B1B", border: "1px solid #FECACA", padding: "4px 8px", borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                              >
                                Raise Dispute
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* 11. PAYMENT OPTIONS */}
          {/* ========================================================= */}
          {activeMod === "payments" && <AcademyPaymentOptions getAuthHeader={getAuthHeader} />}

          {/* ========================================================= */}
          {/* 12. ANALYTICS */}
          {/* ========================================================= */}
          {activeMod === "academy_courses" && <AcademyCourses getAuthHeader={getAuthHeader} courses={courses} onChanged={fetchDashboardData} />}

          {activeMod === "referrals" && <AcademyReferrals getAuthHeader={getAuthHeader} />}

          {activeMod === "college_mous" && <AcademyCollegeMous getAuthHeader={getAuthHeader} />}

          {activeMod === "analytics" && (
            <div className="space-y-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#06152A" }}>Academy Performance & Funnel Analytics</h3>
                  <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                    Conversion percentages, stage drop-off rates, and peer benchmark comparison.
                  </div>
                </div>
              </div>

              {/* Conversion Funnel */}
              <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 14, padding: 20 }}>
                <h4 style={{ margin: "0 0 16px", fontSize: 14, fontWeight: 800, color: "#06152A" }}>Candidate Journey Conversion Funnel</h4>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {(() => {
                    const totalBase = Math.max(students.length, kpis.invitesTotal || 0, 1);
                    // Funnel is computed from each candidate's real stage results (stages 1-6), not from the
                    // overall score/percentage, so a candidate who finished every step is counted at every step.
                    const stageDone = (st, n) => !!(st.stages || []).find((x) => x.stageNumber === n)?.isDone;
                    const registered = students.filter((st) => !st.registrationPending);
                    const started = registered.filter((st) => (st.stages || []).some((x) => x.stageNumber <= 6 && x.isDone));
                    const assessed = registered.filter((st) => stageDone(st, 4) && stageDone(st, 5));
                    const allSix = registered.filter((st) => [1, 2, 3, 4, 5, 6].every((n) => stageDone(st, n)));
                    // Finished everything on their side but still waiting for the academy's Stage 2 sign-off
                    const awaitingAcademy = registered.filter((st) => [1, 3, 4, 5, 6].every((n) => stageDone(st, n)) && !stageDone(st, 2));
                    const pctOf = (n) => Math.round((n / totalBase) * 100);
                    const funnels = [
                      { step: "1. Enrolled & Uploaded", count: students.length, pct: students.length > 0 ? 100 : 0 },
                      { step: "2. Registered & Verification Started", count: started.length, pct: pctOf(started.length) },
                      { step: "3. Assessment & Video Completed", count: assessed.length, pct: pctOf(assessed.length) },
                      { step: "4. All 6 Verification Steps Completed", count: allSix.length, pct: pctOf(allSix.length), note: awaitingAcademy.length > 0 ? `${awaitingAcademy.length} more finished all their steps and are awaiting your Stage 2 (Academy & Training) approval` : "" },
                      { step: "5. Profile Published Live", count: liveProfilesData.length, pct: pctOf(liveProfilesData.length) },
                      { step: "6. Company Interviews", count: kpis.interviewsActive || 0, pct: pctOf(kpis.interviewsActive || 0) },
                      { step: "7. Offer & Final Placement", count: placements.length, pct: pctOf(placements.length) },
                    ];
                    return funnels.map((fn, idx) => (
                      <div key={fn.step}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                          <span style={{ color: "#0F172A" }}>{fn.step}</span>
                          <span style={{ color: "#15803D" }}>{fn.count} candidates ({fn.pct}%)</span>
                        </div>
                        <div style={{ height: 8, background: "#F1F5F9", borderRadius: 999, overflow: "hidden" }}>
                          <div style={{ height: "100%", width: `${Math.min(100, fn.pct)}%`, background: `hsl(${140 - idx * 15}, 70%, 45%)`, borderRadius: 999 }} />
                        </div>
                        {fn.note && <div style={{ fontSize: 11, color: "#B45309", fontWeight: 600, marginTop: 4 }}>{fn.note}</div>}
                      </div>
                    ));
                  })()}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* 13. NOTIFICATIONS CENTER */}
          {/* ========================================================= */}
          {activeMod === "notifications" && (
            <div className="space-y-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#06152A" }}>Notification Center</h3>
                  <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                    Unified alerts across approvals, stuck students, invite delivery, and company interviews.
                  </div>
                </div>

                <button onClick={handleMarkNotificationsRead} style={{ background: "#F1F5F9", border: "1px solid #CBD5E1", color: "#475569", padding: "6px 14px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                  Mark all as read
                </button>
              </div>

              {/* Notification Filter Category Pills */}
              <div style={{ display: "flex", gap: 6, borderBottom: "1px solid #E2E8F0", paddingBottom: 10 }}>
                {["all", "approvals", "stuck", "invites", "interviews", "placements"].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setNotifCategoryFilter(cat)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      border: "none",
                      background: notifCategoryFilter === cat ? "#06152A" : "#E2E8F0",
                      color: notifCategoryFilter === cat ? "#fff" : "#475569",
                      cursor: "pointer",
                      textTransform: "capitalize",
                    }}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Notification List */}
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {shownNotifications.length === 0 ? (
                  <div style={{ background: "#FFFFFF", padding: 40, textAlign: "center", borderRadius: 12, border: "1px solid #E2E8F0", color: "#64748B" }}>
                    No notifications in this category.
                  </div>
                ) : (
                  shownNotifications.map((n) => (
                    <div key={n._id} style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 10, padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div>
                        <strong style={{ fontSize: 13, color: "#0F172A", display: "block" }}>{n.title}</strong>
                        <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>{n.message}</div>
                        <div style={{ fontSize: 10, color: "#94A3B8", marginTop: 4 }}>
                          {new Date(n.createdAt).toLocaleString("en-IN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </div>
                      </div>
                      <span style={{ fontSize: 11, fontWeight: 700, color: "#15803D", background: "#DCFCE7", padding: "3px 8px", borderRadius: 4 }}>
                        {n.meta?.actionType === "placements" ? "Offer" : n.meta?.source === "hiring-flow" ? "Hiring" : "Update"}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* 14. ACADEMY SETTINGS */}
          {/* ========================================================= */}
          {activeMod === "settings" && (
            <div className="space-y-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: "#06152A" }}>Academy Partner Settings</h3>
                  <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                    Manage academy profile, curriculum courses, question banks, and integration credentials.
                  </div>
                </div>
              </div>

              {/* Settings Sub-tabs */}
              <div style={{ display: "flex", gap: 6, borderBottom: "1px solid #E2E8F0", paddingBottom: 10, flexWrap: "wrap" }}>
                {(dashData?.isBranchCoordinator
                  ? ["Branches & Coordinators", "Batches & Courses", "Question Bank"]
                  : ["Account", "Branches & Coordinators", "Pictures & Videos", "Batches & Courses", "Question Bank", "Placements", "Roles & Permissions", "Webhooks"]
                ).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setSettingsSubTab(tab)}
                    style={{
                      padding: "6px 14px",
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      border: "none",
                      background: settingsSubTab === tab ? "#06152A" : "#E2E8F0",
                      color: settingsSubTab === tab ? "#fff" : "#475569",
                      cursor: "pointer",
                    }}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {/* Tab 1: Account Settings */}
              {settingsSubTab === "Account" && (
                <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 12, padding: 24, maxWidth: 640 }}>
                  <h4 style={{ margin: "0 0 4px", fontSize: 14, fontWeight: 800, color: "#06152A" }}>Academy Profile</h4>
                  <div style={{ fontSize: 11, color: "#64748B", marginBottom: 16 }}>
                    Synced with your Institutional KYC submission. Editing here also updates your KYC record.
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>ACADEMY NAME</label>
                      <input type="text" value={setAcademyName} onChange={(e) => setSetAcademyName(e.target.value)} style={{ width: "100%", padding: 8, fontSize: 13, borderRadius: 6, border: "1px solid #CBD5E1" }} />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>PRIMARY ADMIN</label>
                      <input type="text" value={setAdminName} onChange={(e) => setSetAdminName(e.target.value)} style={{ width: "100%", padding: 8, fontSize: 13, borderRadius: 6, border: "1px solid #CBD5E1" }} />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>ADMIN EMAIL</label>
                      <input type="email" value={setEmailAddr} onChange={(e) => setSetEmailAddr(e.target.value)} style={{ width: "100%", padding: 8, fontSize: 13, borderRadius: 6, border: "1px solid #CBD5E1" }} />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>PHONE NUMBER</label>
                      <input type="text" value={setPhoneNum} onChange={(e) => setSetPhoneNum(e.target.value)} style={{ width: "100%", padding: 8, fontSize: 13, borderRadius: 6, border: "1px solid #CBD5E1" }} />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>HEADQUARTERS</label>
                      <input type="text" value={setHQ} onChange={(e) => setSetHQ(e.target.value)} style={{ width: "100%", padding: 8, fontSize: 13, borderRadius: 6, border: "1px solid #CBD5E1" }} />
                    </div>

                    <button
                      onClick={async () => {
                        try {
                          await fetch("/api/academy/settings", {
                            method: "PUT",
                            headers: { "Content-Type": "application/json", ...getAuthHeader() },
                            body: JSON.stringify({
                              name: setAcademyName,
                              primaryAdmin: setAdminName,
                              email: setEmailAddr,
                              phone: setPhoneNum,
                              headquarters: setHQ,
                            }),
                          });
                          showToast("Academy profile updated successfully!");
                          fetchDashboardData();
                        } catch (err) {
                          showToast("Error updating settings.", "error");
                        }
                      }}
                      className="btn btn-navy"
                      style={{ marginTop: 12, width: "fit-content" }}
                    >
                      Save Changes
                    </button>
                  </div>
                </div>
              )}

              {/* Tab: Branches & Placement Coordinators */}
              {settingsSubTab === "Branches & Coordinators" && (
                <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 12, padding: 24 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
                    <div>
                      <h4 style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 800, color: "#06152A" }}>Branches &amp; Placement Coordinators</h4>
                      <div style={{ fontSize: 12, color: "#64748B" }}>
                        Register training centres, assign branch coordinators, and manage login access.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAddBranchModal(true)}
                      style={{
                        background: "#06152A",
                        color: "#fff",
                        border: "none",
                        padding: "8px 16px",
                        borderRadius: 8,
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      + Add Branch &amp; Coordinator
                    </button>
                  </div>

                  {branchesList.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "40px 20px", color: "#64748B", background: "#F8FAFC", borderRadius: 10, border: "1px dashed #CBD5E1" }}>
                      <Building2 size={32} color="#94A3B8" style={{ margin: "0 auto 10px", display: "block" }} />
                      <div style={{ fontSize: 14, fontWeight: 700, color: "#334155" }}>No Branches Registered Yet</div>
                      <div style={{ fontSize: 12, marginTop: 4 }}>Add branches to assign placement coordinators and unlock branch-specific dashboards.</div>
                      <button
                        type="button"
                        onClick={() => setShowAddBranchModal(true)}
                        style={{ marginTop: 14, background: "#06152A", color: "#fff", border: "none", padding: "8px 16px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                      >
                        + Add First Branch
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
                      {branchesList.map((b, idx) => (
                        <div
                          key={idx}
                          style={{
                            border: "1px solid #E2E8F0",
                            borderRadius: 12,
                            padding: 18,
                            background: "#FAFAFA",
                            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                            <div>
                              <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>{b.name}</div>
                              <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                                {b.city}{b.state ? `, ${b.state}` : ""}
                              </div>
                            </div>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                padding: "2px 8px",
                                borderRadius: 6,
                                background: b.coordinator?.status === "active" ? "#DCFCE7" : b.coordinator ? "#FEF3C7" : "#F1F5F9",
                                color: b.coordinator?.status === "active" ? "#166534" : b.coordinator ? "#92400E" : "#64748B",
                              }}
                            >
                              {b.coordinator?.status === "active" ? "Active" : b.coordinator ? "Invitation Sent" : "No Coordinator"}
                            </span>
                          </div>

                          <div style={{ fontSize: 12, color: "#475569", marginBottom: 12, lineHeight: 1.5 }}>
                            {b.address && <div><strong>Address:</strong> {b.address}</div>}
                            {b.phone && <div><strong>Contact:</strong> {b.phone}</div>}
                            <div style={{ display: "flex", gap: 14, marginTop: 6 }}>
                              <span><strong>Students:</strong> {b.studentsCount || 0}</span>
                              <span><strong>Batches:</strong> {b.batchesCount || 0}</span>
                            </div>
                          </div>

                          {/* Coordinator Card */}
                          <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 8, padding: 12, marginTop: 8 }}>
                            <div style={{ fontSize: 11, fontWeight: 800, color: "#0F172A", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>
                              Placement Coordinator
                            </div>
                            {b.coordinator ? (
                              <div style={{ fontSize: 12, color: "#334155" }}>
                                <div style={{ fontWeight: 700, color: "#0F172A" }}>{b.coordinator.name}</div>
                                <div style={{ fontSize: 11, color: "#64748B" }}>{b.coordinator.designation}</div>
                                <div style={{ fontSize: 11, color: "#475569", marginTop: 4 }}>
                                  <Icon name="mail" /> {b.coordinator.email} {b.coordinator.mobile ? `• ${b.coordinator.mobile}` : ""}
                                </div>
                                {b.coordinator.status === "invited" && (
                                  <button
                                    type="button"
                                    onClick={() => handleResendInvite(b.coordinator._id, b.coordinator.email)}
                                    style={{
                                      marginTop: 8,
                                      background: "#F1F5F9",
                                      border: "1px solid #CBD5E1",
                                      borderRadius: 6,
                                      padding: "4px 10px",
                                      fontSize: 11,
                                      fontWeight: 700,
                                      color: "#1E293B",
                                      cursor: "pointer",
                                    }}
                                  >
                                    Resend Activation Invite
                                  </button>
                                )}
                              </div>
                            ) : b.coordinatorEmail ? (
                              <div style={{ fontSize: 12, color: "#334155" }}>
                                <div style={{ fontWeight: 700 }}>{b.coordinatorName || "Assigned Coordinator"}</div>
                                <div style={{ fontSize: 11, color: "#64748B" }}>{b.coordinatorDesignation || "Placement Coordinator"}</div>
                                <div style={{ fontSize: 11, color: "#475569", marginTop: 2 }}><Icon name="mail" /> {b.coordinatorEmail}</div>
                                <button
                                  type="button"
                                  onClick={() => handleResendInvite(null, b.coordinatorEmail)}
                                  style={{
                                    marginTop: 8,
                                    background: "#06152A",
                                    color: "#fff",
                                    border: "none",
                                    borderRadius: 6,
                                    padding: "4px 10px",
                                    fontSize: 11,
                                    fontWeight: 700,
                                    cursor: "pointer",
                                  }}
                                >
                                  Send Invitation Email
                                </button>
                              </div>
                            ) : (
                              <div style={{ fontSize: 11, color: "#94A3B8", fontStyle: "italic" }}>
                                No placement coordinator assigned yet.
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 2: Batches & Courses */}
              {settingsSubTab === "Pictures & Videos" && <AcademyGalleryManager getAuthHeader={getAuthHeader} />}

              {settingsSubTab === "Batches & Courses" && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
                  <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 12, padding: 18 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                      <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#06152A" }}>Batches ({batches.length})</h4>
                      <button className="btn btn-navy" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => setShowCreateBatchModal(true)}>
                        + Batch
                      </button>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {batches.map((b) => (
                        <div key={b._id} style={{ border: "1px solid #F1F5F9", borderRadius: 8, padding: "8px 12px", background: "#F8FAFC" }}>
                          <strong>{b.code}</strong> - {b.course}
                          <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 800, padding: "2px 7px", borderRadius: 4, background: (BATCH_STATUS_STYLE[b.status] || BATCH_STATUS_STYLE.Active).bg, color: (BATCH_STATUS_STYLE[b.status] || BATCH_STATUS_STYLE.Active).color }}>{b.status || "Active"}</span>
                          {(b.startDate || b.endDate || b.trainingMode || b.capacity) && (
                            <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>
                              {[
                                b.startDate || b.endDate ? `${fmtBatchDay(b.startDate) || "?"} – ${fmtBatchDay(b.endDate) || "?"}` : "",
                                b.trainingMode,
                                b.capacity ? `${b.studentsCount || 0}/${b.capacity} seats` : "",
                              ].filter(Boolean).join(" · ")}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 12, padding: 18 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                      <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#06152A" }}>Curriculum ({courses.length})</h4>
                      <button className="btn btn-navy" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => setShowAddCourseModal(true)}>
                        + Course
                      </button>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {courses.map((c, i) => (
                        <div
                          key={c._id || i}
                          onClick={() =>
                            setEditCourseModal({
                              _id: c._id,
                              title: c.title || "",
                              category: c.category || "Medical Coding",
                              duration: c.duration || "3 MONTHS",
                              totalHrs: c.totalHrs || 120,
                              syllabus: Array.isArray(c.syllabus) ? c.syllabus.join(", ") : c.syllabus || "",
                            })
                          }
                          style={{ border: "1px solid #F1F5F9", borderRadius: 8, padding: "8px 12px", background: "#F8FAFC", display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
                          title="Click to edit this course"
                        >
                          <span>
                            <strong>{c.title}</strong> · {c.duration} ({c.totalHrs} hrs)
                          </span>
                          <i className="fa-solid fa-pen" style={{ fontSize: 11, color: "#94A3B8" }}></i>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 3: Question Bank */}
              {settingsSubTab === "Question Bank" && (
                <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 12, padding: 20 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                    <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#06152A" }}>Curriculum Question Bank ({questions.length})</h4>
                    <button className="btn btn-navy" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => { resetQuestionForm("mcq"); setShowAddQuestionModal(true); }}>
                      + Add Question
                    </button>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {questions.length === 0 && (
                      <div style={{ fontSize: 12, color: "#64748B", padding: "10px 2px" }}>
                        No questions yet. Click <strong>+ Add Question</strong> to write a question with its answer - saved questions can be added to any assessment under "4. Academy Assessment".
                      </div>
                    )}
                    {questions.map((q, idx) => {
                      const t = String(q.type || "mcq").toLowerCase();
                      const typeLabel = t === "fill_blank" ? "Fill in the blank" : t === "qa" ? "Q & A" : "MCQ";
                      return (
                        <div key={q._id || idx} style={{ border: "1px solid #F1F5F9", borderRadius: 8, padding: "10px 12px", background: "#F8FAFC" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                            <div style={{ fontWeight: 700, fontSize: 13, color: "#0F172A" }}>{idx + 1}. {q.question}</div>
                            {q._id && (
                              <div style={{ display: "flex", gap: 12, flexShrink: 0 }}>
                                <button type="button" onClick={() => openEditQuestion(q)} style={{ border: "none", background: "none", color: "#1D4ED8", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Edit</button>
                                <button type="button" onClick={() => handleDeleteQuestion(q._id)} style={{ border: "none", background: "none", color: "#B91C1C", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Remove</button>
                              </div>
                            )}
                          </div>
                          {t === "mcq" && Array.isArray(q.options) && q.options.length > 0 && (
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, marginTop: 6, fontSize: 12 }}>
                              {q.options.map((o, oi) => (
                                <div key={oi} style={{ color: String(q.answer) === String(oi) ? "#15803D" : "#475569", fontWeight: String(q.answer) === String(oi) ? 800 : 500 }}>
                                  {String.fromCharCode(65 + oi)}. {o} {String(q.answer) === String(oi) ? "✓" : ""}
                                </div>
                              ))}
                            </div>
                          )}
                          {t !== "mcq" && q.answer && (
                            <div style={{ fontSize: 12, color: "#15803D", fontWeight: 700, marginTop: 6 }}>{t === "qa" ? "Model answer" : "Answer"}: <span style={{ fontWeight: 500 }}>{q.answer}</span></div>
                          )}
                          <div style={{ fontSize: 11, color: "#64748B", marginTop: 4 }}>{q.topic} · {typeLabel} · {q.difficulty} · {q.marks} Marks</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
            </>
          )}
        </main>
      </div>

      {/* ========================================================= */}
      {/* MODALS */}
      {/* ========================================================= */}

      {/* 1. Candidate Profile Detail Modal */}
      {selectedStudentForDetail && (
        <StudentDetailModal
          candidate={selectedStudentForDetail}
          studentId={selectedStudentForDetail.id || selectedStudentForDetail._id}
          token={token}
          onClose={() => setSelectedStudentForDetail(null)}
          onRefresh={() => {
            fetchDashboardData();
            fetchScoresAnalytics();
          }}
        />
      )}

      {showCustomReportModal && (
        <CustomReportModal getAuthHeader={getAuthHeader} onClose={() => setShowCustomReportModal(false)} />
      )}

      {/* Add Question to bank */}
      {showAddQuestionModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 99999, padding: 20 }} onClick={() => setShowAddQuestionModal(false)}>
          <div style={{ background: "#FFFFFF", borderRadius: 14, padding: 24, width: "100%", maxWidth: 620, maxHeight: "92vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
              <h4 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: "#06152A" }}>{editingQuestionId ? "Edit Question" : "Add Question"}</h4>
              <button type="button" onClick={() => setShowAddQuestionModal(false)} style={{ border: "none", background: "none", fontSize: 20, cursor: "pointer", color: "#64748B" }}>×</button>
            </div>
            <div style={{ fontSize: 11, color: "#64748B", marginBottom: 14 }}>
              Write the question and its answer. Saved questions can be added to any assessment under "4. Academy Assessment".
            </div>

            <form onSubmit={handleAddQuestion} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 6 }}>QUESTION TYPE</label>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {[["mcq", "MCQ"], ["fill_blank", "Fill in the blank"], ["qa", "Q & A"]].map(([val, label]) => (
                    <button
                      type="button"
                      key={val}
                      onClick={() => { setNewQuestionType(val); setNewQuestionAnswer(val === "mcq" ? "0" : ""); }}
                      style={{ padding: "7px 14px", borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: "pointer", border: newQuestionType === val ? "1.5px solid #06152A" : "1.5px solid #CBD5E1", background: newQuestionType === val ? "#06152A" : "#fff", color: newQuestionType === val ? "#fff" : "#475569" }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>QUESTION</label>
                <textarea
                  value={newQuestionText}
                  onChange={(e) => setNewQuestionText(e.target.value)}
                  placeholder={newQuestionType === "fill_blank" ? "Type the sentence - use ___ where the blank is" : "Type the question"}
                  style={{ width: "100%", minHeight: 70, padding: 10, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box", fontFamily: "inherit" }}
                />
              </div>

              {newQuestionType === "mcq" && (
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 6 }}>ANSWER OPTIONS - tick the correct one</label>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {newQuestionOptions.map((o, oi) => (
                      <label key={oi} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <input type="radio" name="newq-correct" checked={String(newQuestionAnswer) === String(oi)} onChange={() => setNewQuestionAnswer(String(oi))} title="Mark as correct answer" />
                        <span style={{ width: 22, fontWeight: 800, fontSize: 12, color: "#475569" }}>{String.fromCharCode(65 + oi)}</span>
                        <input
                          value={o}
                          onChange={(e) => setNewQuestionOptions((prev) => prev.map((x, k) => (k === oi ? e.target.value : x)))}
                          placeholder={`Option ${String.fromCharCode(65 + oi)}`}
                          style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: String(newQuestionAnswer) === String(oi) ? "1.5px solid #16A34A" : "1px solid #CBD5E1", fontSize: 13 }}
                        />
                      </label>
                    ))}
                  </div>
                  {newQuestionOptions.length < 6 && (
                    <button type="button" onClick={() => setNewQuestionOptions((prev) => [...prev, ""])} style={{ marginTop: 8, border: "none", background: "none", color: "#1D4ED8", fontSize: 12, fontWeight: 700, cursor: "pointer", padding: 0 }}>
                      + Add another option
                    </button>
                  )}
                </div>
              )}

              {newQuestionType === "fill_blank" && (
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>CORRECT ANSWER (for the blank)</label>
                  <input value={newQuestionAnswer} onChange={(e) => setNewQuestionAnswer(e.target.value)} placeholder="e.g. CMS-1500" style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }} />
                </div>
              )}

              {newQuestionType === "qa" && (
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>MODEL ANSWER (for the trainer's reference while grading)</label>
                  <textarea value={newQuestionAnswer} onChange={(e) => setNewQuestionAnswer(e.target.value)} placeholder="Type the ideal answer" style={{ width: "100%", minHeight: 70, padding: 10, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box", fontFamily: "inherit" }} />
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 12 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>TOPIC</label>
                  <input value={newQuestionTopic} onChange={(e) => setNewQuestionTopic(e.target.value)} placeholder="e.g. HCC, ICD-10" style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>DIFFICULTY</label>
                  <select value={newQuestionDiff} onChange={(e) => setNewQuestionDiff(e.target.value)} style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, background: "#fff" }}>
                    <option value="Easy">Easy</option>
                    <option value="Mid">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>MARKS</label>
                  <input type="number" min="0" value={newQuestionMarks} onChange={(e) => setNewQuestionMarks(e.target.value)} style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }} />
                </div>
              </div>

              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 4 }}>
                <button type="button" className="btn" onClick={() => setShowAddQuestionModal(false)} style={{ fontSize: 12, padding: "8px 14px" }}>Cancel</button>
                {!editingQuestionId && (
                  <button type="button" className="btn" disabled={saving} onClick={(e) => handleAddQuestion(e, true)} style={{ fontSize: 12, padding: "8px 14px" }}>Save &amp; add another</button>
                )}
                <button type="submit" className="btn btn-navy" disabled={saving} style={{ fontSize: 12, padding: "8px 16px" }}>{saving ? "Saving…" : editingQuestionId ? "Update question" : "Save question"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Monthly Report Modal */}
      {showMonthlyReportModal && (
        <MonthlyReportModal token={token} onClose={() => setShowMonthlyReportModal(false)} />
      )}

      {/* 3. Placement Certificate Modal */}
      {selectedCertData && (
        <PlacementCertModal cert={selectedCertData} onClose={() => setSelectedCertData(null)} />
      )}

      {/* 4. Create Batch Modal */}
      {showCreateBatchModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 99999, padding: 20 }} onClick={() => setShowCreateBatchModal(false)}>
          <div style={{ background: "#FFFFFF", borderRadius: 14, padding: 24, width: "100%", maxWidth: 520, maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <h4 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 800, color: "#06152A" }}>Create New Batch</h4>
            <form onSubmit={handleCreateBatch} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>BATCH CODE</label>
                <input type="text" placeholder="e.g. 1122CC" value={newBatchCode} onChange={(e) => setNewBatchCode(e.target.value)} required style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }} />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>COURSE</label>
                <select value={newBatchCourse} onChange={(e) => setNewBatchCourse(e.target.value)} style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }}>
                  <option value="Medical Coding">Medical Coding</option>
                  <option value="Medical Billing">Medical Billing</option>
                  <option value="AR Calling">AR Calling</option>
                </select>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>START DATE</label>
                  <input type="date" value={newBatchStart} onChange={(e) => setNewBatchStart(e.target.value)} style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>EXPECTED END DATE</label>
                  <input type="date" value={newBatchEnd} min={newBatchStart || undefined} onChange={(e) => setNewBatchEnd(e.target.value)} style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }} />
                </div>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>TRAINING MODE</label>
                <div style={{ display: "flex", gap: 8 }}>
                  {["Online", "Offline", "Hybrid"].map((m) => (
                    <button
                      type="button"
                      key={m}
                      onClick={() => setNewBatchMode(m)}
                      style={{ flex: 1, padding: "8px 0", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer", border: newBatchMode === m ? "1.5px solid #06152A" : "1px solid #CBD5E1", background: newBatchMode === m ? "#06152A" : "#fff", color: newBatchMode === m ? "#fff" : "#475569" }}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>BATCH CAPACITY</label>
                  <input type="number" min="1" step="1" placeholder="e.g. 100" value={newBatchCapacity} onChange={(e) => setNewBatchCapacity(e.target.value)} style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>BATCH STATUS</label>
                  <select value={newBatchStatus} onChange={(e) => setNewBatchStatus(e.target.value)} style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}>
                    {["Draft", "Upcoming", "Active", "Completed", "Archived"].map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                <button type="button" onClick={() => setShowCreateBatchModal(false)} style={{ background: "#F1F5F9", color: "#475569", border: "none", padding: "8px 14px", borderRadius: 6, fontSize: 12, fontWeight: 700 }}>
                  Cancel
                </button>
                <button type="submit" disabled={saving} style={{ background: "#06152A", color: "#FFFFFF", border: "none", padding: "8px 16px", borderRadius: 6, fontSize: 12, fontWeight: 700 }}>
                  Create Batch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. Add Course Modal */}
      {showAddCourseModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 99999, padding: 20 }} onClick={() => setShowAddCourseModal(false)}>
          <div style={{ background: "#FFFFFF", borderRadius: 14, padding: 24, width: "100%", maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <h4 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 800, color: "#06152A" }}>Add Curriculum Course</h4>
            <form onSubmit={handleAddCourse} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>COURSE TITLE</label>
                <input type="text" placeholder="e.g. Advanced Inpatient Coding" value={newCourseTitle} onChange={(e) => setNewCourseTitle(e.target.value)} required style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }} />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                <button type="button" onClick={() => setShowAddCourseModal(false)} style={{ background: "#F1F5F9", color: "#475569", border: "none", padding: "8px 14px", borderRadius: 6, fontSize: 12, fontWeight: 700 }}>
                  Cancel
                </button>
                <button type="submit" disabled={saving} style={{ background: "#06152A", color: "#FFFFFF", border: "none", padding: "8px 16px", borderRadius: 6, fontSize: 12, fontWeight: 700 }}>
                  Add Course
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5b. Edit Course Modal */}
      {editCourseModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 99999, padding: 20 }} onClick={() => setEditCourseModal(null)}>
          <div style={{ background: "#FFFFFF", borderRadius: 14, padding: 24, width: "100%", maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <h4 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 800, color: "#06152A" }}>Edit Curriculum Course</h4>
            <form onSubmit={handleUpdateCourse} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>COURSE TITLE</label>
                <input
                  type="text"
                  placeholder="e.g. Advanced Inpatient Coding"
                  value={editCourseModal.title}
                  onChange={(e) => setEditCourseModal((prev) => ({ ...prev, title: e.target.value }))}
                  required
                  style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>CATEGORY</label>
                <input
                  type="text"
                  placeholder="e.g. HCC / Risk Adjustment"
                  value={editCourseModal.category}
                  onChange={(e) => setEditCourseModal((prev) => ({ ...prev, category: e.target.value }))}
                  style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }}
                />
              </div>
              <div style={{ display: "flex", gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>DURATION</label>
                  <input
                    type="text"
                    placeholder="e.g. 3 MONTHS"
                    value={editCourseModal.duration}
                    onChange={(e) => setEditCourseModal((prev) => ({ ...prev, duration: e.target.value }))}
                    style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>TOTAL HOURS</label>
                  <input
                    type="number"
                    placeholder="120"
                    value={editCourseModal.totalHrs}
                    onChange={(e) => setEditCourseModal((prev) => ({ ...prev, totalHrs: e.target.value }))}
                    style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }}
                  />
                </div>
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>SYLLABUS (COMMA-SEPARATED)</label>
                <input
                  type="text"
                  placeholder="e.g. ICD-10-CM, CPT Modifiers, Capstone"
                  value={editCourseModal.syllabus}
                  onChange={(e) => setEditCourseModal((prev) => ({ ...prev, syllabus: e.target.value }))}
                  style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => handleDeleteCourse(editCourseModal._id, editCourseModal.title)}
                  disabled={editCourseSaving}
                  style={{ background: "#FEF2F2", color: "#B91C1C", border: "1px solid #FECACA", padding: "8px 14px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  <i className="fa-solid fa-trash" style={{ marginRight: 6 }}></i> Remove Course
                </button>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" onClick={() => setEditCourseModal(null)} style={{ background: "#F1F5F9", color: "#475569", border: "none", padding: "8px 14px", borderRadius: 6, fontSize: 12, fontWeight: 700 }}>
                    Cancel
                  </button>
                  <button type="submit" disabled={editCourseSaving} style={{ background: "#06152A", color: "#FFFFFF", border: "none", padding: "8px 16px", borderRadius: 6, fontSize: 12, fontWeight: 700 }}>
                    {editCourseSaving ? "Saving…" : "Save Changes"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. Add Placement Modal */}
      {showAddPlacementModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 99999, padding: 20 }} onClick={() => setShowAddPlacementModal(false)}>
          <div style={{ background: "#FFFFFF", borderRadius: 14, padding: 24, width: "100%", maxWidth: 460, maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <h4 style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 800, color: "#06152A" }}>Confirm Student Placement</h4>
            <div style={{ fontSize: 11, color: "#64748B", marginBottom: 14 }}>
              Only what you enter or select below gets saved - nothing is auto-filled unless clearly labeled.
            </div>
            <form onSubmit={handleAddPlacement} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>CANDIDATE NAME</label>
                <select
                  value={newPlacementCandidateId}
                  onChange={(e) => handlePlacementCandidateSelect(e.target.value)}
                  required
                  style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, background: "#fff" }}
                >
                  <option value="">Select a candidate…</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                {placementLookupLoading && (
                  <div style={{ fontSize: 11, color: "#64748B", marginTop: 4 }}>Checking for an existing hire record…</div>
                )}
              </div>

              <div>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>
                  HIRING COMPANY
                  {placementAutoFilled.company && (
                    <span style={{ background: "#EFF6FF", color: "#1D4ED8", fontSize: 9.5, fontWeight: 800, padding: "1px 6px", borderRadius: 999 }}>
                      Auto-filled from profile
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  placeholder="e.g. Optum"
                  value={newCompany}
                  onChange={(e) => { setNewCompany(e.target.value); setPlacementAutoFilled((prev) => ({ ...prev, company: false })); }}
                  required
                  style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }}
                />
              </div>

              <div>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>
                  ROLE
                  {placementAutoFilled.role && (
                    <span style={{ background: "#EFF6FF", color: "#1D4ED8", fontSize: 9.5, fontWeight: 800, padding: "1px 6px", borderRadius: 999 }}>
                      Auto-filled from profile
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  placeholder="e.g. Sr Medical Coder"
                  value={newStudentRole}
                  onChange={(e) => { setNewStudentRole(e.target.value); setPlacementAutoFilled((prev) => ({ ...prev, role: false })); }}
                  required
                  style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }}
                />
              </div>

              <div>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>
                  CTC OFFERED
                  {placementAutoFilled.ctc && (
                    <span style={{ background: "#EFF6FF", color: "#1D4ED8", fontSize: 9.5, fontWeight: 800, padding: "1px 6px", borderRadius: 999 }}>
                      Auto-filled from profile
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  placeholder="e.g. ₹5.5 LPA"
                  value={newCtc}
                  onChange={(e) => { setNewCtc(e.target.value); setPlacementAutoFilled((prev) => ({ ...prev, ctc: false })); }}
                  required
                  style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13 }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>PLACEMENT SOURCE</label>
                <select
                  value={newPlacementSource}
                  onChange={(e) => setNewPlacementSource(e.target.value)}
                  required
                  style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, background: "#fff" }}
                >
                  <option value="">Select how this placement came about…</option>
                  <option value="Talentera Platform">Talentera Platform</option>
                  <option value="Campus Placement Drive">Campus Placement Drive</option>
                  <option value="Academy Referral">Academy Referral</option>
                  <option value="Direct Company Outreach">Direct Company Outreach</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>JOINING STATUS</label>
                <select
                  value={newJoiningStatus}
                  onChange={(e) => setNewJoiningStatus(e.target.value)}
                  required
                  style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, background: "#fff" }}
                >
                  <option value="">Select current status…</option>
                  <option value="Offer Letter Pending">Offer Letter Pending</option>
                  <option value="Offer Accepted">Offer Accepted</option>
                  <option value="Yet to Join">Yet to Join</option>
                  <option value="Joined">Joined</option>
                  <option value="Offer On Hold">Offer On Hold</option>
                  <option value="Declined">Offer Denied (Declined)</option>
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>{newJoiningStatus === "Joined" ? "JOINED ON" : "JOINING DATE"}</label>
                  <input type="date" value={newJoiningDate} onChange={(e) => setNewJoiningDate(e.target.value)} style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, background: "#fff", boxSizing: "border-box" }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 4 }}>OFFER LETTER</label>
                  <select value={newOfferLetter} onChange={(e) => setNewOfferLetter(e.target.value)} style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, background: "#fff" }}>
                    <option value="">Not specified</option>
                    <option value="Pending">Pending</option>
                    <option value="Received">Received</option>
                  </select>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                <button type="button" onClick={() => { setShowAddPlacementModal(false); resetPlacementForm(); }} style={{ background: "#F1F5F9", color: "#475569", border: "none", padding: "8px 14px", borderRadius: 6, fontSize: 12, fontWeight: 700 }}>
                  Cancel
                </button>
                <button type="submit" disabled={saving} style={{ background: "#15803D", color: "#FFFFFF", border: "none", padding: "8px 16px", borderRadius: 6, fontSize: 12, fontWeight: 700 }}>
                  Confirm Placement ✓
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. Dispute Modal */}
      {showDisputeModal.open && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 99999, padding: 20 }} onClick={() => setShowDisputeModal({ open: false, placement: null, reason: "" })}>
          <div style={{ background: "#FFFFFF", borderRadius: 14, padding: 24, width: "100%", maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <h4 style={{ margin: "0 0 10px", fontSize: 16, fontWeight: 800, color: "#991B1B" }}>Raise Placement Dispute</h4>
            <p style={{ fontSize: 12, color: "#64748B", marginBottom: 12 }}>
              Specify the issue with the placement record for {showDisputeModal.placement?.studentName || showDisputeModal.placement?.candidateName}.
            </p>
            <textarea
              value={showDisputeModal.reason}
              onChange={(e) => setShowDisputeModal((prev) => ({ ...prev, reason: e.target.value }))}
              placeholder="e.g. Candidate joined on a different CTC / left within 30 days..."
              style={{ width: "100%", height: 90, padding: 10, borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, marginBottom: 16 }}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button onClick={() => setShowDisputeModal({ open: false, placement: null, reason: "" })} style={{ background: "#F1F5F9", color: "#475569", border: "none", padding: "8px 14px", borderRadius: 6, fontSize: 12, fontWeight: 700 }}>
                Cancel
              </button>
              <button onClick={handleDisputeSubmit} style={{ background: "#DC2626", color: "#FFFFFF", border: "none", padding: "8px 16px", borderRadius: 6, fontSize: 12, fontWeight: 700 }}>
                Submit Dispute
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. Edit Candidate Modal */}
      {editCandidateModal && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 99999, padding: 20 }}
          onClick={() => setEditCandidateModal(null)}
        >
          <div
            style={{ background: "#FFFFFF", borderRadius: 16, width: "100%", maxWidth: 540, overflow: "hidden", boxShadow: "0 20px 25px -5px rgba(0,0,0,0.2)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: "16px 22px", background: "#06152A", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ color: "#fff", fontWeight: 800, fontSize: 16, display: "flex", alignItems: "center", gap: 8 }}>
                <i className="fa-solid fa-pen-to-square" style={{ color: "#E5A82E" }}></i>
                Edit Candidate Profile
              </div>
              <button
                onClick={() => setEditCandidateModal(null)}
                style={{ background: "none", border: "none", color: "#fff", fontSize: 20, cursor: "pointer" }}
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveCandidateEdit} style={{ padding: 22 }}>
              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 11, fontWeight: 800, color: "#475569", display: "block", marginBottom: 4 }}>FULL LEGAL NAME *</label>
                <input
                  type="text"
                  required
                  value={editCandidateModal.name}
                  onChange={(e) => setEditCandidateModal({ ...editCandidateModal, name: e.target.value })}
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 800, color: "#475569", display: "block", marginBottom: 4 }}>EMAIL ADDRESS *</label>
                  <input
                    type="email"
                    required
                    value={editCandidateModal.email}
                    onChange={(e) => setEditCandidateModal({ ...editCandidateModal, email: e.target.value })}
                    style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 800, color: "#475569", display: "block", marginBottom: 4 }}>MOBILE NUMBER (10 DIGITS) *</label>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={editCandidateModal.mobile}
                    onChange={(e) => setEditCandidateModal({ ...editCandidateModal, mobile: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                    style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 800, color: "#475569", display: "block", marginBottom: 4 }}>ASSIGNED BATCH *</label>
                  <input
                    type="text"
                    value={editCandidateModal.batchCode}
                    onChange={(e) => setEditCandidateModal({ ...editCandidateModal, batchCode: e.target.value })}
                    placeholder="ex: Batch 1(Jan 2026)"
                    style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}
                  />
                  <select
                    value=""
                    onChange={(e) => { if (e.target.value) setEditCandidateModal({ ...editCandidateModal, batchCode: e.target.value }); }}
                    title="Quick pick a correctly-formatted batch name"
                    style={{ width: "100%", marginTop: 6, padding: "7px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 12, color: "#64748B" }}
                  >
                    <option value="">Quick pick a batch name...</option>
                    {EDIT_BATCH_NAME_OPTIONS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 11, fontWeight: 800, color: "#475569", display: "block", marginBottom: 4 }}>TRAINING COURSE</label>
                  <input
                    type="text"
                    value={editCandidateModal.course}
                    onChange={(e) => setEditCandidateModal({ ...editCandidateModal, course: e.target.value })}
                    style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 800, color: "#475569", display: "block", marginBottom: 4 }}>EXPERIENCE LEVEL</label>
                  <div style={{ display: "flex", gap: 8 }}>
                    {[
                      { value: "Fresher", label: "Fresher" },
                      { value: "Experienced", label: "Experienced" },
                    ].map((opt) => (
                      <label
                        key={opt.value}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "8px 12px",
                          borderRadius: 8,
                          border: editCandidateModal.experience === opt.value ? "1.5px solid #06152A" : "1px solid #CBD5E1",
                          background: editCandidateModal.experience === opt.value ? "#F1F5F9" : "#fff",
                          fontSize: 13,
                          fontWeight: 700,
                          color: "#06152A",
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={editCandidateModal.experience === opt.value}
                          onChange={() => setEditCandidateModal({ ...editCandidateModal, experience: opt.value })}
                          style={{ width: 14, height: 14, cursor: "pointer" }}
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: 11, fontWeight: 800, color: "#475569", display: "block", marginBottom: 4 }}>DOMAIN</label>
                  <select
                    value={editCandidateModal.specialty}
                    onChange={(e) => setEditCandidateModal({ ...editCandidateModal, specialty: e.target.value })}
                    style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}
                  >
                    {DOMAIN_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  {editCandidateModal.specialty === "Other" && (
                    <input
                      type="text"
                      value={editCandidateModal.specialtyOther}
                      onChange={(e) => setEditCandidateModal({ ...editCandidateModal, specialtyOther: e.target.value })}
                      placeholder="Type the domain name"
                      style={{ width: "100%", marginTop: 6, padding: "8px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}
                    />
                  )}
                </div>
              </div>

              {editCandidateModal.experience === "Experienced" && (
                <div style={{ marginBottom: 12 }}>
                  <label style={{ fontSize: 11, fontWeight: 800, color: "#475569", display: "block", marginBottom: 4 }}>EXPERIENCE RANGE</label>
                  <select
                    value={editCandidateModal.experienceRange}
                    onChange={(e) => setEditCandidateModal({ ...editCandidateModal, experienceRange: e.target.value })}
                    style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}
                  >
                    <option value="1 to 3">Experienced (1 to 3)</option>
                    <option value="3 to 6">Experienced (3 to 6)</option>
                    <option value="6 to 10">Experienced (6 to 10)</option>
                    <option value="10+">Experienced (10+)</option>
                  </select>
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: editCandidateModal.experience === "Fresher" ? "1fr" : "1fr 1fr", gap: 10, marginBottom: 12 }}>
                {editCandidateModal.experience !== "Fresher" && (
                  <div>
                    <label style={{ fontSize: 11, fontWeight: 800, color: "#475569", display: "block", marginBottom: 4 }}>EXPECTED CTC (LPA)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="2"
                      max="30"
                      value={editCandidateModal.expectedSalaryLpa}
                      onChange={(e) => setEditCandidateModal({ ...editCandidateModal, expectedSalaryLpa: e.target.value })}
                      style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}
                    />
                  </div>
                )}
                <div>
                  <label style={{ fontSize: 11, fontWeight: 800, color: "#475569", display: "block", marginBottom: 4 }}>BRANCH / CITY</label>
                  <input
                    type="text"
                    value={editCandidateModal.city}
                    onChange={(e) => setEditCandidateModal({ ...editCandidateModal, city: e.target.value })}
                    style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: 18 }}>
              {editCandidateModal.experience === "Fresher" && (
                <div style={{ marginBottom: 14, padding: "10px 12px", borderRadius: 8, background: "#FFFBEB", border: "1px solid #FDE68A" }}>
                  <label style={{ fontSize: 11, fontWeight: 800, color: "#06152A", display: "block", marginBottom: 6 }}>
                    ACADEMY ASSESSMENT SCORE (STAGE 2 · UP TO +5 PTS)
                  </label>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={editCandidateModal.academyAssessmentScore ?? ""}
                      onChange={(e) => setEditCandidateModal({ ...editCandidateModal, academyAssessmentScore: e.target.value })}
                      placeholder="0-100"
                      style={{ width: 84, padding: "7px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, fontWeight: 700, textAlign: "center", background: "#fff" }}
                    />
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>%</span>
                    {[85, 70, 50].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setEditCandidateModal({ ...editCandidateModal, academyAssessmentScore: String(preset) })}
                        style={{
                          padding: "5px 9px",
                          borderRadius: 6,
                          border: "1px solid #CBD5E1",
                          background: Number(editCandidateModal.academyAssessmentScore) === preset ? "#06152A" : "#fff",
                          color: Number(editCandidateModal.academyAssessmentScore) === preset ? "#F5C95B" : "#334155",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {preset}% (+{preset >= 80 ? 5 : preset >= 60 ? 4 : 3} pts)
                      </button>
                    ))}
                  </div>
                  <div style={{ fontSize: 11, color: "#64748B", marginTop: 5 }}>
                    ≥80% awards +5 pts · 60%–79% awards +4 pts · &lt;60% awards +3 pts and verifies Stage 2.
                  </div>
                </div>
              )}
                <label style={{ fontSize: 11, fontWeight: 800, color: "#475569", display: "block", marginBottom: 4 }}>AADHAAR (LAST 4 DIGITS)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  value={editCandidateModal.aadhaarLast4}
                  onChange={(e) => setEditCandidateModal({ ...editCandidateModal, aadhaarLast4: e.target.value.replace(/[^\d]/g, "").slice(0, 12) })}
                  placeholder="e.g. 1234"
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13 }}
                />
                <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 4 }}>
                  Optional - only used to flag duplicate candidate entries. Leave blank to keep whatever is already on file.
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setEditCandidateModal(null)}
                  style={{ background: "#F1F5F9", color: "#475569", border: "none", padding: "8px 14px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editCandidateSaving}
                  style={{ background: "#06152A", color: "#FFFFFF", border: "none", padding: "8px 18px", borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                >
                  {editCandidateSaving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. Add Branch & Coordinator Modal */}
      {showAddBranchModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 99999,
            padding: 20,
          }}
          onClick={() => setShowAddBranchModal(false)}
        >
          <div
            style={{
              background: "#FFFFFF",
              borderRadius: 14,
              padding: 24,
              width: "100%",
              maxWidth: 580,
              maxHeight: "92vh",
              overflowY: "auto",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <h4 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: "#06152A" }}>Add Branch &amp; Placement Coordinator</h4>
              <button type="button" onClick={() => setShowAddBranchModal(false)} style={{ border: "none", background: "none", fontSize: 22, cursor: "pointer", color: "#64748B" }}>&times;</button>
            </div>
            <p style={{ margin: "0 0 16px", fontSize: 12, color: "#64748B" }}>
              Register the branch training centre and assign a placement coordinator. Talentera will send them an activation link to set their password.
            </p>

            <form onSubmit={handleAddBranchSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ borderBottom: "1px solid #F1F5F9", paddingBottom: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#0A1F3D", textTransform: "uppercase", marginBottom: 8 }}>Branch Details</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>BRANCH NAME *</label>
                    <input
                      type="text"
                      placeholder="e.g. Dilsukhnagar Branch"
                      value={newBranchName}
                      onChange={(e) => setNewBranchName(e.target.value)}
                      required
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>CITY</label>
                    <input
                      type="text"
                      placeholder="e.g. Hyderabad"
                      value={newBranchCity}
                      onChange={(e) => setNewBranchCity(e.target.value)}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>STATE</label>
                    <input
                      type="text"
                      placeholder="e.g. Telangana"
                      value={newBranchState}
                      onChange={(e) => setNewBranchState(e.target.value)}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>BRANCH CONTACT NO.</label>
                    <input
                      type="text"
                      placeholder="e.g. 040-24001122"
                      value={newBranchPhone}
                      onChange={(e) => setNewBranchPhone(e.target.value)}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>FULL ADDRESS</label>
                  <input
                    type="text"
                    placeholder="e.g. Flat No. 109, C.B. Eastern Homes, Main Road"
                    value={newBranchAddress}
                    onChange={(e) => setNewBranchAddress(e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <div>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#0A1F3D", textTransform: "uppercase", marginBottom: 8 }}>
                  Placement Coordinator (Login &amp; Invite)
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>COORDINATOR NAME</label>
                    <input
                      type="text"
                      placeholder="e.g. Ramesh Kumar"
                      value={newCoordName}
                      onChange={(e) => setNewCoordName(e.target.value)}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>DESIGNATION</label>
                    <input
                      type="text"
                      placeholder="e.g. Placement Coordinator"
                      value={newCoordDesignation}
                      onChange={(e) => setNewCoordDesignation(e.target.value)}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>OFFICIAL EMAIL ID</label>
                    <input
                      type="email"
                      placeholder="coordinator@academy.com"
                      value={newCoordEmail}
                      onChange={(e) => setNewCoordEmail(e.target.value)}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>CONTACT NO.</label>
                    <input
                      type="tel"
                      placeholder="e.g. 9876543210"
                      value={newCoordMobile}
                      onChange={(e) => setNewCoordMobile(e.target.value)}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
                <button
                  type="button"
                  onClick={() => setShowAddBranchModal(false)}
                  style={{ background: "#F1F5F9", color: "#475569", border: "none", padding: "8px 14px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBranch}
                  style={{ background: "#06152A", color: "#FFFFFF", border: "none", padding: "8px 18px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  {savingBranch ? "Registering…" : "Register Branch & Dispatch Invitation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// Subcomponent: Sidebar Nav Item
function SidebarItem({ id, label, icon, activeMod, setActiveMod, badge, badgeColor = "#FDB913", locked = false }) {
  const isActive = activeMod === id;
  return (
    <div
      onClick={() => setActiveMod(id)}
      title={locked ? "Locked until Institutional KYC is verified by Talentera Staff" : undefined}
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "8px 12px",
        borderRadius: 10,
        cursor: "pointer",
        fontSize: 12,
        fontWeight: isActive ? 800 : 600,
        color: locked ? "rgba(203, 213, 225, 0.42)" : isActive ? "#071A35" : "rgba(241, 245, 249, 0.80)",
        background: isActive ? "linear-gradient(135deg, #FDB913 0%, #F6C03A 100%)" : "transparent",
        boxShadow: isActive ? "0 8px 18px -10px rgba(253, 185, 19, 0.75)" : "none",
        marginBottom: 2,
        transition: "all 0.15s ease",
        opacity: locked ? 0.6 : 1,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <i className={`fa-solid ${icon}`} style={{ width: 14, color: locked ? "inherit" : isActive ? "#071A35" : "#FDB913" }}></i>
        <span>{label}</span>
      </div>
      {locked ? (
        <i className="fa-solid fa-lock" style={{ fontSize: 10, color: "rgba(148, 163, 184, 0.6)" }}></i>
      ) : (
        badge !== undefined && (
          <span
            style={{
              background: badgeColor,
              color: "#FFFFFF",
              fontSize: 10,
              fontWeight: 900,
              padding: "1px 6px",
              borderRadius: 999,
            }}
          >
            {badge}
          </span>
        )
      )}
    </div>
  );
}

// Subcomponent: Metric KPI Card
function MetricCard({ title, val, sub, icon, color = "#071A35", onClick }) {
  return (
    <div
      className="aos-kpi"
      onClick={onClick}
      style={{
        background: "#FFFFFF",
        border: "1px solid #F1E4C3",
        borderTop: `3px solid ${color === "#06152A" ? "#FDB913" : color}`,
        borderRadius: 14,
        padding: "16px 18px",
        cursor: onClick ? "pointer" : "default",
        boxShadow: "0 6px 18px -14px rgba(7, 26, 53, 0.22)",
        transition: "transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 10, fontWeight: 800, color: "#64748B", letterSpacing: "0.05em", textTransform: "uppercase" }}>{title}</span>
        <i className={`fa-solid ${icon}`} style={{ color: color, fontSize: 14 }}></i>
      </div>
      <div style={{ fontSize: 22, fontWeight: 900, color: "#06152A", letterSpacing: "-0.02em" }}>{val}</div>
      {sub && <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{sub}</div>}
    </div>
  );
}
