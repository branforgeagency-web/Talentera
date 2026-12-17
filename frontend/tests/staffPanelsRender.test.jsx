import React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import CollegeKycPanel from "../src/components/staff/CollegeKycPanel.jsx";
import MappingEnginePanel from "../src/components/staff/MappingEnginePanel.jsx";
import DailyUpdatesPanel from "../src/components/staff/DailyUpdatesPanel.jsx";
import RatingSelect from "../src/components/hiring/RatingSelect.jsx";

const colleges = [
  { _id: "c1", name: "St. Joseph College", code: "COL-AB12", city: "Chennai", placementOfficerName: "R. Devi", placementOfficerEmail: "devi@sjc.edu", verificationStatus: "PENDING", createdAt: "2026-11-02" },
  { _id: "c2", name: "Apollo Allied Health", code: "COL-CD34", city: "Madurai", placementOfficerEmail: "p@apollo.edu", verificationStatus: "VERIFIED", createdAt: "2026-10-01" },
];

describe("CollegeKycPanel", () => {
  it("lists every registered college with its KYC status", () => {
    const html = renderToStaticMarkup(<CollegeKycPanel colleges={colleges} loading={false} getAuthHeader={() => ({})} onVerify={() => {}} />);
    expect(html).toContain("Registered Colleges (2)");
    expect(html).toContain("St. Joseph College");
    expect(html).toContain("Apollo Allied Health");
    expect(html).toContain("Pending");
    expect(html).toContain("Verified");
    expect(html).toContain("devi@sjc.edu");
  });
  it("shows an empty message when no college has registered", () => {
    const html = renderToStaticMarkup(<CollegeKycPanel colleges={[]} loading={false} getAuthHeader={() => ({})} onVerify={() => {}} />);
    expect(html).toContain("No colleges have registered with Talentera yet.");
  });
  it("shows a loading message only while the first load is running", () => {
    expect(renderToStaticMarkup(<CollegeKycPanel colleges={[]} loading getAuthHeader={() => ({})} onVerify={() => {}} />)).toContain("Loading colleges");
  });
});

describe("MappingEnginePanel", () => {
  it("renders the manual shortlist form and the matches header", () => {
    const html = renderToStaticMarkup(<MappingEnginePanel getAuthHeader={() => ({})} showToast={() => {}} />);
    expect(html).toContain("Manual shortlist override");
    expect(html).toContain("Add to shortlist");
    expect(html).toContain("Candidate to company matches");
    expect(html).toContain("Awaiting review");
  });
});

describe("RatingSelect", () => {
  it("offers Poor, Average, Good and Excellent with the 0-10 marks as values", () => {
    const html = renderToStaticMarkup(<RatingSelect value="" onChange={() => {}} />);
    for (const [label, marks] of [["Poor", 2], ["Average", 5], ["Good", 8], ["Excellent", 10]]) expect(html).toContain(`value="${marks}">${label}<`);
  });
  it("preselects the saved rating", () => {
    expect(renderToStaticMarkup(<RatingSelect value="8" onChange={() => {}} />)).toMatch(/<option value="8" selected="">Good</);
  });
  it("keeps an older saved mark such as 7.5 visible instead of dropping it", () => {
    const html = renderToStaticMarkup(<RatingSelect value="7.5" onChange={() => {}} />);
    expect(html).toContain("7.5 / 10 (earlier entry)");
  });
});

describe("DailyUpdatesPanel", () => {
  it("renders the date controls, scope toggle and summary tiles while the first load runs", () => {
    const html = renderToStaticMarkup(<DailyUpdatesPanel getAuthHeader={() => ({})} showToast={() => {}} />);
    expect(html).toContain('type="date"');
    expect(html).toContain("My companies");
    expect(html).toContain("All companies");
    expect(html).toContain("In final discussion");
    expect(html).toContain("Offers sent");
    expect(html).toContain("Loading...");
  });
});
