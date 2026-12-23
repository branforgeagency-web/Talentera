import React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "../src/components/Toast.jsx";
import Landing from "../src/pages/Landing.jsx";
import ForCandidates from "../src/pages/ForCandidates.jsx";
import ForCompanies from "../src/pages/ForCompanies.jsx";
import ForAcademies from "../src/pages/ForAcademies.jsx";
import ForColleges from "../src/pages/ForColleges.jsx";

const render = (el, path = "/") =>
  renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><ToastProvider>{el}</ToastProvider></MemoryRouter>);

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe("landing pages", () => {
  it("homepage keeps its anchors and calls to action", () => {
    const html = render(<Landing />);
    for (const t of ["aria-label=\"Where talent becomes trusted.\"", "id=\"how-it-works\"", "id=\"faq\"", "id=\"student-features\"", "id=\"opportunities\"", "id=\"student-advantage\"", "id=\"progression\"", "id=\"companies-hiring\"", "id=\"academy-partnership\"", "id=\"locations\"", "Build Your Free Profile", "collects", "job board.", "Medical Coder (CPC / CIC)", "seven steps.", "Eight reasons candidates", "Hire Pre-Verified, Benchmarked Talent in Record Time", "Institute partnership ecosystem", "342 RCM companies.", "Start where", "/landing/claim-form.svg"]) expect(html).toContain(t);
    expect(html).not.toMatch(EMOJI);
  });

  it("candidates page shows the 6 stages, hubs, FAQ and register links", () => {
    const html = render(<ForCandidates />, "/candidates");
    for (const t of ["on one dashboard.", "Inside your candidate dashboard", "Career Readiness", "Aadhaar Identity Verified", "Fresher dashboard", "Identity Verification", "6 stages. 100 verification points.", "342 companies. 14 states.", "Does getting verified guarantee me a job?", 'href="/register"', 'href="/login"']) expect(html).toContain(t);
    expect(html).not.toMatch(EMOJI);
  });

  it("companies page shows the shortlist offer, verification layers and dashboard links", () => {
    const html = render(<ForCompanies />, "/companies");
    for (const t of ["Hire RCM talent that", "Inside your company dashboard", "Recruitment Overview", "From application to offer letter in seven steps", "Aadhaar Identity", "Pay-on-Placement Model", "Priya S.", 'href="/companies/home"', 'href="/companies/register"', 'href="/companies/jobs"']) expect(html).toContain(t);
    expect(html).not.toMatch(EMOJI);
  });

  it("academy page keeps the partner form with sign up and log in", () => {
    const html = render(<ForAcademies />, "/academy");
    for (const t of ['id="partner-form"', "Verify email &amp; create account", "Mobile (10 digits)", "Upload and invites engine", "Approvals queue", "Awaiting approval", "What is a medical coding institute partnership?"]) expect(html).toContain(t);
    expect(html).not.toMatch(EMOJI);
  });

  it("college page keeps the placement portal login and the FAQ", () => {
    const html = render(<ForColleges />, "/colleges");
    for (const t of ['id="college-portal-auth"', "Placement Cell Sign In", 'id="why-colleges"', "How Talentera Campus OS powers placements", "Eight modules, built for placement officers", "NAAC &amp; NBA Reports", "Placement KPI Dashboard", "How does Talentera help college placement cells?"]) expect(html).toContain(t);
  });
});
