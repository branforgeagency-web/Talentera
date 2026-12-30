import React from "react";
import { Navigate } from "react-router-dom";
import { useCompanyAuth } from "../../context/CompanyAuthContext.jsx";
import { companyLanding } from "../../utils/companyWaiting.js";

/** /companies/dashboard: sends the main admin to the approval page or the main dashboard. */
export default function CompanyLanding() {
  const { company } = useCompanyAuth();
  return <Navigate to={`/companies/${companyLanding(company || {})}`} replace />;
}
