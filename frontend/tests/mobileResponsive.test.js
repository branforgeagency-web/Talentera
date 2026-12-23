import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readCss = (rel) => fs.readFileSync(path.join(rootDir, rel), "utf8");

describe("Mobile and responsive stylesheet rules", () => {
  it("mobile.css enforces viewport overflow safety, touch-safe form font sizing, table scroll wrappers, and portal shell unlocks", () => {
    const css = readCss("src/styles/mobile.css");
    expect(css).toContain("overflow-x: clip");
    expect(css).toContain("div:has(> table)");
    expect(css).toContain("font-size: 16px !important");
    expect(css).toContain(".conb-page-shell");
    expect(css).toContain(".cos-shell");
    expect(css).toContain(".aos-shell");
    expect(css).toContain("max-height: 92dvh");
  });

  it("portal and feature CSS files define small-screen breakpoints", () => {
    expect(readCss("src/pages/CandidateDashboard.css")).toContain(".settings-grid { grid-template-columns: 1fr; }");
    expect(readCss("src/components/careerReadiness/CareerReadiness.css")).toContain("@media (max-width: 640px)");
    expect(readCss("src/styles/collegeOS.css")).toContain("@media (max-width: 900px)");
    expect(readCss("src/styles/academyOS.css")).toContain("@media (max-width: 640px)");
    expect(readCss("src/styles/forAcademies.css")).toContain("@media (max-width: 768px)");
  });

  it("wizard stage footer action bars stack cleanly on phones without crushing buttons", () => {
    const mob = readCss("src/styles/mobile.css");
    expect(mob).toContain(".sticky-actions > button, .s2-sticky-actions > button, .s3-sticky-actions > button");
    expect(mob).toContain("flex-direction: column !important");
    expect(readCss("src/components/wizard/Stage1Aadhaar.jsx")).toContain(".sticky-actions > button");
    expect(readCss("src/components/wizard/Stage2Training.jsx")).toContain(".s2-sticky-actions > button");
    expect(readCss("src/components/wizard/Stage3Certification.jsx")).toContain(".s3-sticky-actions > button");
  });
});
