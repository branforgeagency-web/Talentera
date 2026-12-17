import { describe, it, expect } from "vitest";
import { DOMAIN_SKILLS_CATALOG, getDomainSkillOptions } from "../src/data/domainSkillsCatalog.js";

describe("domainSkillsCatalog", () => {
  it("provides technical and soft skills for all four RCM domains", () => {
    for (const domain of ["Medical Coding", "Medical Billing", "Accounts Receivable", "Eligibility & Verification"]) {
      const opts = getDomainSkillOptions(domain);
      expect(opts.technical.length).toBeGreaterThan(15);
      expect(opts.soft.length).toBeGreaterThan(10);
      expect(DOMAIN_SKILLS_CATALOG[domain]).toBeDefined();
    }
  });

  it("includes domain-specific items from the QA spec", () => {
    expect(getDomainSkillOptions("Medical Coding").technical).toContain("ICD-10-CM Coding");
    expect(getDomainSkillOptions("Medical Coding").soft).toContain("Analytical Thinking");
    expect(getDomainSkillOptions("Medical Billing").technical).toContain("CMS-1500");
    expect(getDomainSkillOptions("Accounts Receivable").technical).toContain("AR Follow-up");
    expect(getDomainSkillOptions("Eligibility & Verification").technical).toContain("Real-Time Eligibility (270/271 EDI)");
  });

  it("falls back to combined deduplicated options when domain is missing", () => {
    const fallback = getDomainSkillOptions("");
    expect(fallback.technical).toContain("ICD-10-CM Coding");
    expect(fallback.technical).toContain("AR Follow-up");
    expect(fallback.soft).toContain("Team Collaboration");
  });
});
