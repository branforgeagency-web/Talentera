import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

const auth = vi.hoisted(() => ({ company: null }));
vi.mock("../src/context/CompanyAuthContext.jsx", () => ({ useCompanyAuth: () => ({ company: auth.company, logout() {}, refreshCompany() {} }) }));

import { ToastProvider } from "../src/components/Toast.jsx";
import { dashboardTheme } from "../src/utils/dashboardTheme.js";
import CompanyMain from "../src/pages/CompanyMain.jsx";
import CompanyHiring from "../src/pages/CompanyHiring.jsx";
import PanelInterviews from "../src/pages/PanelInterviews.jsx";

const show = (Page, teamUser, url = "/") => {
  auth.company = { companyName: "ABC", teamUser };
  return renderToStaticMarkup(<MemoryRouter initialEntries={[url]}><ToastProvider><Page /></ToastProvider></MemoryRouter>);
};

describe("dashboard name at the top", () => {
  it.each([
    [null, "Main Admin Dashboard"],
    [{ role: "hr_manager", name: "A" }, "HR Manager Dashboard"],
    [{ role: "training_manager", name: "A", access: ["applicants.view"] }, "Training Manager Dashboard"],
    [{ role: "technical_admin", name: "A", access: ["integrations.view"] }, "Technical Dashboard"],
    [{ role: "finance_admin", name: "A", access: ["finance.view"] }, "Finance Dashboard"],
    [{ role: "recruiter", name: "A" }, "Recruiter Dashboard"],
  ])("names the login %#", (user, name) => {
    const html = show(CompanyMain, user);
    expect(html).toContain(`<h1>${name}</h1>`);
    expect(html).not.toContain("COMPANY DASHBOARD");
  });
  it("keeps the same name on every page, with the page name above it", () => {
    const html = show(CompanyMain, { role: "hr_manager", name: "A" }, "/?section=jobs");
    expect(html).toContain("JOB POSTS</span>");
    expect(html).toContain("<h1>HR Manager Dashboard</h1>");
  });
  it("names the panel member and HR executive screens", () => {
    expect(show(PanelInterviews, { role: "panel_member", name: "P" })).toContain("<h1>Panel Member Dashboard</h1>");
    vi.stubGlobal("window", { location: { search: "?tab=hr", pathname: "/companies/hiring" } });
    expect(show(CompanyHiring, { role: "hr_member", name: "H" })).toContain("HR Executive Dashboard</h1>");
  });
});

describe("each login has its own look", () => {
  const css = readFileSync(new URL("../src/styles/dashboardThemes.css", import.meta.url), "utf8");
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const palettes = [...css.matchAll(/\{\s*--t-ink:[^}]+\}/g)].map((m) => Object.fromEntries([...m[0].matchAll(/--t-([a-z0-9]+):(#[0-9A-F]{6})/gi)].map((x) => [x[1], x[2]])));
  it("uses a different palette for each role", () => {
    expect(palettes.length).toBe(9); // main admin, HR Manager, Training, Technical, Finance, HR executive, recruiter, branch admin + viewer, panel member
    expect(new Set(palettes.map((p) => p.ink)).size).toBe(palettes.length);
    expect(dashboardTheme(null)).toBe("admin");
    expect(dashboardTheme({ role: "finance_admin" })).toBe("finance_admin");
  });
  it("wins over the default palette, whichever file loads first", () => {
    expect(css.match(/^\[data-dash/gm)).toBeNull(); // html[data-dash] is stronger than :root
  });
  it("keeps text readable in every palette", () => {
    palettes.forEach((p) => {
      [[p.ink, p.acc], [p.ink, p.hi], ["#FFFFFF", p.ink], ["#FFFFFF", p.ink2], [p.acct, "#FFFFFF"], [p.acct, p.tint]].forEach(([a, b]) => expect([p.ink, a, b, ratio(a, b) >= 4.5]).toEqual([p.ink, a, b, true]));
    });
  });
});
