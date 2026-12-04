import React from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { getCandidateType } from "../utils/candidateType.js";
import CandidateWizard from "../pages/CandidateWizard.jsx";

// ONE candidate dashboard (/dashboard). The Fresher | Experienced switch in the header changes the active
// profile; the key remounts the dashboard so it reloads and shows only that profile's sections.
export default function UnifiedDashboard() {
  const { candidate } = useAuth();
  return <CandidateWizard key={getCandidateType(candidate)} />;
}
