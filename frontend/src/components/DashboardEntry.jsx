import React from "react";
import { Navigate, useLocation } from "react-router-dom";

// Old /dashboard/fresher, /dashboard/experienced and any other /dashboard/* link forward to the single
// candidate dashboard, keeping ?stage= / ?tab= and any router state (e.g. openTab) intact.
export default function DashboardEntry() {
  const location = useLocation();
  return <Navigate to={`/dashboard${location.search}`} state={location.state} replace />;
}
