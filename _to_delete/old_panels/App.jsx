import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import Landing from "./pages/Landing.jsx";
import Login from "./pages/Login.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import Register from "./pages/Register.jsx";
import CandidateWizard from "./pages/CandidateWizard.jsx";
import ForCompanies from "./pages/ForCompanies.jsx";
import ForCandidates from "./pages/ForCandidates.jsx";
import ForAcademies from "./pages/ForAcademies.jsx";
import CompanyRegister from "./pages/CompanyRegister.jsx";
import CompanyActivate from "./pages/CompanyActivate.jsx";
import CompanyReview from "./pages/CompanyReview.jsx";
import CompanyLocationDirectory from "./components/CompanyLocationDirectory.jsx";
import CompanyPortal from "./pages/CompanyPortal.jsx";
import CompanyLanding from "./components/company/CompanyLanding.jsx";
import CompanyHiring from "./pages/CompanyHiring.jsx";
import CompanyMain from "./pages/CompanyMain.jsx";
import CompanyJobs from "./pages/CompanyJobs.jsx";
import CompanyBilling from "./pages/CompanyBilling.jsx";
import Jobs from "./pages/Jobs.jsx";
import AcademyLogin from "./pages/AcademyLogin.jsx";
import AcademyPortal from "./pages/AcademyPortal.jsx";
import AcademyCoordinatorActivate from "./pages/AcademyCoordinatorActivate.jsx";
import StaffLogin from "./pages/StaffLogin.jsx";
import StaffHub from "./pages/StaffHub.jsx";
import ResumeBuilder from "./pages/ResumeBuilder.jsx";
import AssessmentRunner from "./pages/AssessmentRunner.jsx";
import VerifyCandidate from "./pages/VerifyCandidate.jsx";
import TypographyShowcase from "./pages/TypographyShowcase.jsx";
import Learn from "./pages/Learn.jsx";
import CertLibrary from "./pages/CertLibrary.jsx";
import AcademyAssessmentTake from "./pages/AcademyAssessmentTake.jsx";
import ForColleges from "./pages/ForColleges.jsx";
import CollegeLogin from "./pages/CollegeLogin.jsx";
import CollegeRegister from "./pages/CollegeRegister.jsx";
import CollegePortal from "./pages/CollegePortal.jsx";
import RequireAuth from "./components/RequireAuth.jsx";
import DashboardEntry from "./components/DashboardEntry.jsx";
import UnifiedDashboard from "./components/UnifiedDashboard.jsx";
import CompanyRequireAuth from "./components/CompanyRequireAuth.jsx";
import CollegeRequireAuth from "./components/CollegeRequireAuth.jsx";

import CompanyTeam from "./pages/CompanyTeam.jsx";
import PanelInterviews from "./pages/PanelInterviews.jsx";
export default function App() {
  return (
    <Routes>
      {/* 01. Main Landing Page */}
      <Route path="/" element={<Landing />} />
      <Route path="/candidates" element={<ForCandidates />} />
      <Route path="/typography" element={<TypographyShowcase />} />

      {/* Public Candidate Credential Verification */}
      <Route path="/verify/:candidateId" element={<VerifyCandidate />} />

      {/* 02. For Companies / Hire Talent Section */}
      <Route path="/companies" element={<ForCompanies />} />
      <Route
        path="/companies/dashboard"
        element={
          <CompanyRequireAuth headOnly>
            <CompanyLanding />
          </CompanyRequireAuth>
        }
      />
      <Route
        path="/companies/onboarding"
        element={
          <CompanyRequireAuth headOnly>
            <CompanyLanding />
          </CompanyRequireAuth>
        }
      />
      <Route
        path="/companies/home"
        element={
          <CompanyRequireAuth>
            <CompanyMain />
          </CompanyRequireAuth>
        }
      />
      <Route path="/companies/panel" element={<CompanyRequireAuth panelPage><PanelInterviews /></CompanyRequireAuth>} />
      <Route path="/companies/register" element={<CompanyRegister />} />
      <Route path="/companies/activate" element={<CompanyActivate />} />
      <Route path="/companies/review" element={<CompanyRequireAuth headOnly><CompanyReview /></CompanyRequireAuth>} />
      <Route path="/companies/locations" element={<CompanyLocationDirectory />} />
      <Route path="/companies/login" element={<Navigate to="/companies/register?tab=login" replace />} />
      <Route
        path="/companies/directory"
        element={
          <CompanyRequireAuth>
            <CompanyPortal />
          </CompanyRequireAuth>
        }
      />
      <Route
        path="/companies/applicants"
        element={<Navigate to="/companies/home?section=candidates" replace />}
      />
      <Route
        path="/companies/hiring"
        element={
          <CompanyRequireAuth>
            <CompanyHiring />
          </CompanyRequireAuth>
        }
      />
      <Route
        path="/companies/jobs"
        element={
          <CompanyRequireAuth>
            <CompanyJobs />
          </CompanyRequireAuth>
        }
      />
      <Route
        path="/companies/team"
        element={
          <CompanyRequireAuth headOnly>
            <CompanyTeam />
          </CompanyRequireAuth>
        }
      />
      <Route
        path="/companies/billing"
        element={<Navigate to="/companies/dashboard" replace />}
      />

      {/* Candidate-facing job board - browse JDs published via Company
          onboarding Stage 9 and apply. Accessible only after candidate login. */}
      <Route
        path="/jobs"
        element={
          <RequireAuth>
            <Jobs />
          </RequireAuth>
        }
      />

      {/* 03. Candidate Login / Register.
          NOTE: this used to point at StaffLogin.jsx (a long-standing
          routing bug - see IMPROVEMENT_ROADMAP.md "/login routes to the
          wrong portal"), so anyone visiting /login expecting the candidate
          portal landed on the staff login screen instead, and the real
          candidate Login.jsx was only reachable via Register's "Log in"
          tab. Staff now only ever log in at /staff/login. */}
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/register" element={<Register />} />
      {/* Separate candidate dashboards. The signup choice (Fresher / Experienced) decides
          which one opens; /dashboard and any other /dashboard/* path forward to it. */}
      <Route
        path="/dashboard"
        element={
          <RequireAuth>
            <UnifiedDashboard />
          </RequireAuth>
        }
      />
      <Route path="/dashboard/fresher" element={<DashboardEntry />} />
      <Route path="/dashboard/experienced" element={<DashboardEntry />} />
      <Route
        path="/dashboard/*"
        element={
          <RequireAuth>
            <DashboardEntry />
          </RequireAuth>
        }
      />
      <Route
        path="/resume"
        element={
          <RequireAuth>
            <ResumeBuilder />
          </RequireAuth>
        }
      />
      <Route
        path="/assessment/run"
        element={
          <RequireAuth>
            <AssessmentRunner />
          </RequireAuth>
        }
      />
      <Route
        path="/learn"
        element={
          <RequireAuth>
            <Learn />
          </RequireAuth>
        }
      />
      <Route path="/cert-library" element={<CertLibrary />} />
      <Route
        path="/academy-assessment"
        element={
          <RequireAuth>
            <AcademyAssessmentTake />
          </RequireAuth>
        }
      />

      {/* 04. Academy Partner Portal */}
      <Route path="/academy" element={<ForAcademies />} />
      <Route path="/academies" element={<ForAcademies />} />
      <Route path="/academy/login" element={<AcademyLogin />} />
      <Route path="/academies/login" element={<AcademyLogin />} />
      <Route path="/academy/register" element={<AcademyLogin />} />
      <Route path="/academies/register" element={<AcademyLogin />} />
      <Route path="/academy/coordinator/activate" element={<AcademyCoordinatorActivate />} />
      <Route path="/academy/*" element={<AcademyPortal />} />

      {/* 05. Staff & Employee Operations Hub */}
      <Route path="/staff/login" element={<StaffLogin />} />
      <Route path="/staff/*" element={<StaffHub />} />
      <Route path="/employee/login" element={<StaffLogin />} />
      <Route path="/employee/*" element={<StaffHub />} />
      {/* 06. College Placement Operating System */}
      <Route path="/college" element={<ForColleges />} />
      <Route path="/colleges" element={<ForColleges />} />
      <Route path="/college/login" element={<CollegeLogin />} />
      <Route path="/colleges/login" element={<CollegeLogin />} />
      <Route path="/college/register" element={<CollegeRegister />} />
      <Route path="/colleges/register" element={<CollegeRegister />} />
      <Route
        path="/college/*"
        element={
          <CollegeRequireAuth>
            <CollegePortal />
          </CollegeRequireAuth>
        }
      />
      <Route
        path="/colleges/*"
        element={
          <CollegeRequireAuth>
            <CollegePortal />
          </CollegeRequireAuth>
        }
      />

      {/* Catch-all redirect to Landing */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
