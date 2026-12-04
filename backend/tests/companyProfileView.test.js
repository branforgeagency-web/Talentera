const { buildCandidateProfile } = require("../utils/companyProfileView");

const recruiter = { _id: "c1", companyName: "Optum Pvt Ltd", stage2: { brandname: "Optum", about: "We do RCM.", vision: "Be trusted.", mission: "Deliver accuracy.", learning: "CPC support", workmodel: ["Hybrid"], shifts: ["Day Shift", "Night Shift"], policies: ["Health Insurance"], indiastrength: "501 – 1,000", cosizeglobal: "10,000+ employees", yearest: "2011", branchlocs: [{ branch: "Chennai", address: "Guindy" }] } };

describe("company profile view", () => {
  test("recruiter entries show up directly, labelled unverified", () => {
    const p = buildCandidateProfile(recruiter);
    expect(p.name).toBe("Optum"); expect(p.about).toBe("We do RCM."); expect(p.vision).toBe("Be trusted.");
    expect(p.workMode).toBe("Hybrid"); expect(p.shifts).toBe("Day Shift · Night Shift");
    expect(p.operatingAddresses).toEqual([{ branch: "Chennai", address: "Guindy" }]);
    expect(p.verified).toBe(false); expect(p.verificationSources).toEqual([]);
  });
  test("Talentera's published edits override field by field and mark verified", () => {
    const p = buildCandidateProfile({ ...recruiter, candidateProfile: { published: true, about: "Verified about.", verification: { verified: true, sources: [{ label: "Website", url: "optum.com" }], verifiedAt: "2026-12-01" } } });
    expect(p.about).toBe("Verified about."); expect(p.mission).toBe("Deliver accuracy."); expect(p.verified).toBe(true); expect(p.verificationSources).toHaveLength(1);
  });
  test("an unpublished Talentera draft does not count as verified", () => {
    const p = buildCandidateProfile({ ...recruiter, candidateProfile: { published: false, about: "Draft", verification: { verified: true, sources: [{ label: "x" }] } } });
    expect(p.verified).toBe(false);
  });
  test("companies with nothing filled in are not listed", () => {
    expect(buildCandidateProfile({ _id: "c2", companyName: "Empty Co", stage2: { yearest: "2020" } })).toBe(null);
    expect(buildCandidateProfile({ _id: "c3", stage2: { about: "x" } })).toBe(null);
  });
});

const { sanitizeProfileStage } = require("../utils/companyProfileView");
describe("company profile input clean-up", () => {
  test("limits are enforced server-side, bad websites dropped, dangerous keys ignored", () => {
    const out = sanitizeProfileStage({ vision: "x".repeat(500), mission: "y".repeat(900), website: "javascript:alert(1)", "$where": "1", "a.b": 1, __proto__: { x: 1 }, about: "ok" });
    expect(out.vision).toHaveLength(200); expect(out.mission).toHaveLength(300);
    expect(out.website).toBe(""); expect(out.$where).toBeUndefined(); expect(out["a.b"]).toBeUndefined(); expect(out.about).toBe("ok");
    expect(sanitizeProfileStage({ website: "www.optum.com" }).website).toBe("www.optum.com");
  });
  test("a bad website never reaches candidates", () => {
    expect(buildCandidateProfile({ ...recruiter, stage2: { ...recruiter.stage2, website: "javascript:alert(1)" } }).website).toBe("");
  });
});
