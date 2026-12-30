import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { companyLanding } from "../src/utils/companyWaiting.js";
import { Waiting } from "../src/pages/CompanyReview.jsx";
import { openSection, sectionsFor } from "../src/pages/CompanyMain.jsx";
import { setupSteps, StatusNotice } from "../src/components/company/GettingStarted.jsx";

describe("where a company lands after registering", () => {
  it("waits for Talentera instead of seeing the long form", () => {
    expect(companyLanding({ kycStatus: "pending", stage1a: { legalname: "abc health care" } })).toBe("review");
    expect(companyLanding({ kycStatus: "pending", profileDraft: { status: "draft" } })).toBe("review");
    expect(companyLanding({ kycStatus: "pending", profileDraft: { status: "sent" } })).toBe("review");
  });
  it("never opens the long form for a company", () => {
    expect(companyLanding({ kycStatus: "pending", stage1a: { gstin: "33AAAAA0000A1Z5" } })).toBe("review");
    expect(companyLanding({ kycStatus: "rejected" })).toBe("review");
    expect(companyLanding({ kycStatus: "verified" })).toBe("home");
  });
  it("tells the company where the email goes, with nothing to fill in", () => {
    const html = renderToStaticMarkup(<MemoryRouter><Waiting company={{ email: "md@abc.in" }} /></MemoryRouter>);
    expect(html).toContain("md@abc.in");
    expect(html).not.toContain("/companies/dashboard");
  });
});

describe("main dashboard follows the same steps", () => {
  const now = (d) => setupSteps(d).steps.find((s) => s.now)?.title;
  const ok = { kycStatus: "verified" };
  it("main admin: waits, approves, adds the HR Manager, then only follows", () => {
    expect(now({ company: { kycStatus: "pending" } })).toBe("We are preparing your company profile");
    expect(now({ company: { kycStatus: "pending", profileDraft: { status: "sent" } } })).toBe("Your company profile is ready to check");
    expect(now({ company: ok })).toBe("Add your HR Manager");
    const team = [{ role: "hr_manager" }];
    const step = setupSteps({ company: ok, users: team }).steps.find((s) => s.now);
    expect([step.title, step.button]).toEqual(["HR posts the first job", undefined]);
    expect(setupSteps({ company: ok, users: team, jobs: 1 }).finished).toBe(true);
  });
  it("HR Manager: posts a job, then adds panel members", () => {
    expect(now({ company: ok, hrManager: true })).toBe("Post your first job");
    expect(now({ company: ok, hrManager: true, jobs: 1 })).toBe("Add interview panel members");
    expect(setupSteps({ company: ok, hrManager: true, jobs: 1, users: [{ role: "panel_member" }] }).finished).toBe(true);
  });
  it("each login has only the menu it needs", () => {
    const keys = (...a) => sectionsFor(...a).map(([k]) => k);
    expect(keys(undefined, true)).toEqual(["overview", "company", "jobs", "candidates", "panel", "records", "progress", "tools", "billing", "settings", "sample", "notifications"]);
    expect(keys({ role: "hr_manager" })).toEqual(["overview", "jobs", "rubric", "candidates", "hiring", "panel", "records", "progress", "settings", "notifications"]);
    expect(keys(undefined, false)).toEqual(expect.arrayContaining(keys({ role: "hr_manager" }))); // no HR Manager yet: the admin still runs the hiring
    expect(keys({ role: "recruiter" })).not.toContain("settings");
    expect(keys({ role: "recruiter", isBackupAdmin: true })).toContain("panel");
    expect(keys({ role: "viewer" })).toEqual(["overview", "jobs", "candidates", "panel", "records", "progress", "notifications"]);
    expect(keys({ role: "finance_admin", access: ["finance.view"] })).toEqual(["billing", "plan", "invoices", "payments", "gst"]);
    expect(keys({ role: "technical_admin", access: ["integrations.view"] })).toEqual(["tools", "connect", "toolrequests", "toollog"]);
  });
  it("old links open the closest page the login has", () => {
    const at = (asked, user, viewOnly) => openSection(asked, sectionsFor(user, viewOnly).map(([k]) => k));
    expect(at("records", undefined, true)).toBe("records");
    expect(at("invoices", undefined, true)).toBe("billing");
    expect(at("rubric", undefined, true)).toBe("settings");
    expect(at("records", { role: "hr_manager" })).toBe("records");
    expect(at("hiring", undefined, true)).toBe("progress");
    expect(at("reports", { role: "hr_manager" })).toBe("progress");
    expect(at("nonsense", { role: "recruiter" })).toBe("overview");
  });
  it("Job Posts gives the head admin one clear action, and team logins only the message", () => {
    const show = (props) => renderToStaticMarkup(<MemoryRouter><StatusNotice {...props} /></MemoryRouter>);
    const sent = { kycStatus: "pending", profileDraft: { status: "sent" } };
    expect(show({ company: sent })).toContain("Review and approve");
    expect(show({ company: sent, isHead: false })).not.toContain("Review and approve");
    expect(show({ company: ok })).toBe("");
  });
});
