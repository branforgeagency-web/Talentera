import { describe, test, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { jobFitsCandidate } from "../src/utils/jobFit.js";
import { cityPoint } from "../src/data/indiaMap.js";
import { HiringMap } from "../src/components/HiringMapModal.jsx";
import { CompanyDirectory } from "../src/components/CompanyDirectoryModal.jsx";
import * as Fresher from "../src/pages/FresherDashboard.jsx";
import * as Experienced from "../src/pages/ExperiencedDashboard.jsx";

const ok = { roleFit: true, levelFit: true, cityFit: true };

describe("jobs a candidate sees", () => {
  test("freshers cannot open up other roles; experienced candidates can", () => {
    expect(jobFitsCandidate(ok)).toBe(true);
    expect(jobFitsCandidate({ ...ok, roleFit: false }, { anyRole: true })).toBe(false);
    expect(jobFitsCandidate({ ...ok, roleFit: false }, { experienced: true, anyRole: true })).toBe(true);
  });
  test("other cities only when asked for", () => {
    expect(jobFitsCandidate({ ...ok, cityFit: false })).toBe(false);
    expect(jobFitsCandidate({ ...ok, cityFit: false }, { anyCity: true })).toBe(true);
  });
});

describe("map and directory", () => {
  test("cities are placed north to south; unknown ones are listed without a pin", () => {
    expect(cityPoint("Hyderabad").y).toBeLessThan(cityPoint("Chennai").y);
    expect(cityPoint("Navi Mumbai")).not.toEqual(cityPoint("Mumbai"));
    const html = renderToStaticMarkup(<HiringMap cities={[{ city: "Hyderabad", count: 15, companies: 1 }, { city: "Nowhere", count: 2, companies: 1 }]} onPick={() => {}} />);
    expect(html).toContain("Hyderabad: 15 openings, 1 company");
    expect(html).toContain("not shown on the map");
  });
  test("the directory adds up each company's openings", () => {
    const html = renderToStaticMarkup(<CompanyDirectory jobs={[{ company: "Omega", title: "Biller", location: "Chennai", openings: 5 }, { company: "Omega", title: "AR Caller", location: "Hyderabad", openings: 3 }]} onPick={() => {}} />);
    expect(html).toContain("8 openings");
    expect(html).toContain("Biller, AR Caller");
  });
});

test("the fresher score breakdown stops at stage 6; the experienced passport keeps its own 8 scored stages", () => {
  const nums = (page, candidateType) => page.getScoreBreakdown({ candidateType, completedStages: [7, 8], stage2: { domain: "Medical Billing" } }).map((r) => r.num);
  expect(nums(Fresher, "fresher")).toEqual([1, 2, 3, 4, 5, 6]);
  expect(nums(Experienced, "experienced")).toHaveLength(8);
});
