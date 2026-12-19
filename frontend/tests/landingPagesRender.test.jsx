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
    for (const t of ["Where talent becomes", 'id="how-it-works"', 'id="faq"', "Build your free profile", "Companies hiring in your city"]) expect(html).toContain(t);
    expect(html).not.toMatch(EMOJI);
  });

  it("candidates page shows the 7 stages, hubs, FAQ and register links", () => {
    const html = render(<ForCandidates />, "/candidates");
    for (const t of ["Begin your RCM career", "Identity Verification", "ATS Resume Score", "342 companies. 14 states.", "Does getting verified guarantee me a job?", 'href="/register"', 'href="/login"']) expect(html).toContain(t);
    expect(html).not.toMatch(EMOJI);
  });

  it("companies page shows the shortlist offer, verification layers and dashboard links", () => {
    const html = render(<ForCompanies />, "/companies");
    for (const t of ["Hire RCM talent that", "Aadhaar Identity", "Pay-on-Placement Model", "Priya S.", 'href="/companies/home"', 'href="/companies/register"', 'href="/companies/jobs"']) expect(html).toContain(t);
    expect(html).not.toMatch(EMOJI);
  });

  it("academy page keeps the partner form with sign up and log in", () => {
    const html = render(<ForAcademies />, "/academy");
    for (const t of ['id="partner-form"', "Verify email &amp; create account", "Mobile (10 digits)", "1-Click Batch Upload", "What is a medical coding institute partnership?"]) expect(html).toContain(t);
    expect(html).not.toMatch(EMOJI);
  });

  it("college page keeps the placement portal login and the FAQ", () => {
    const html = render(<ForColleges />, "/colleges");
    for (const t of ['id="college-portal-auth"', "Placement Cell Sign In", 'id="why-colleges"', "How Talentera Campus OS powers placements", "How does Talentera help college placement cells?"]) expect(html).toContain(t);
  });
});
