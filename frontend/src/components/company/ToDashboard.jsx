import React from "react";
import { Navigate, useLocation } from "react-router-dom";

/** Pages that became a section of the company dashboard. Old links and emails keep working, with their filters. */
export default function ToDashboard({ section, tab }) {
  const q = new URLSearchParams(useLocation().search);
  q.set("section", section);
  if (tab && !q.get("tab")) q.set("tab", tab);
  return <Navigate to={`/companies/home?${q}`} replace />;
}
