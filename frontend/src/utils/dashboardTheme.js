import { useLayoutEffect } from "react";
import "../styles/dashboardThemes.css";

const THEMES = ["hr_manager", "training_manager", "technical_admin", "finance_admin", "hr_member", "recruiter", "branch_admin", "viewer", "panel_member"];

/** Which look a login gets. No team login = the main admin's charcoal and gold. */
export const dashboardTheme = (teamUser) => (THEMES.includes(teamUser?.role) ? teamUser.role : "admin");

const useEffectSafe = typeof document === "undefined" ? () => {} : useLayoutEffect;
let open = 0; // screens using the look now: Job Posts and Hiring Flow also open inside the main dashboard
/** Applies the look while a company screen is open, and takes it away afterwards. */
export function useDashboardTheme(company) {
  const theme = company ? dashboardTheme(company.teamUser) : "";
  useEffectSafe(() => {
    if (!theme) return undefined;
    const el = document.documentElement;
    el.dataset.dash = theme;
    open += 1;
    return () => { open -= 1; if (open === 0) delete el.dataset.dash; };
  }, [theme]);
}
