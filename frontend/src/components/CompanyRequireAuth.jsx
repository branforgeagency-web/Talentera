import React from "react";
import { Navigate } from "react-router-dom";
import { useCompanyAuth } from "../context/CompanyAuthContext.jsx";

export default function CompanyRequireAuth({ children, headOnly = false, panelPage = false }) {
  const { company, loading } = useCompanyAuth();

  if (loading) {
    return (
      <div style={{ display: "flex", height: "100vh", alignItems: "center", justifyContent: "center", fontFamily: "var(--font-body)" }}>
        Loading your company account…
      </div>
    );
  }

  if (!company) {
    return <Navigate to="/companies/register?tab=login" replace />;
  }

  // Interview panel members only get their own interviews page; everyone else cannot open it.
  const isPanel = company.teamUser?.role === "panel_member";
  if (isPanel && !panelPage) return <Navigate to="/companies/panel" replace />;
  if (panelPage && !isPanel) return <Navigate to="/companies/home" replace />;

  // HR executives work only in the hiring screens (HR round and their offers).
  const isHr = company.teamUser?.role === "hr_member";
  if (isHr && (panelPage || !window.location.pathname.startsWith("/companies/hiring"))) return <Navigate to="/companies/hiring?tab=hr" replace />;

  // Team (sub-admin) logins can't open head-admin pages (profile/KYC, billing, team management).
  if (headOnly && company.teamUser) {
    return <Navigate to="/companies/home" replace />;
  }

  return children;
}
