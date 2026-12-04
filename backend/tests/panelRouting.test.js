const { routeCandidates, matchedKeywords } = require("../utils/panelRouting");

const panels = [
  { _id: "p1", name: "Coding Panel", specialty: "Medical Coding", keywords: "coding, hcc, risk adjustment", capacity: 2 },
  { _id: "p2", name: "Billing Panel", specialty: "Billing", keywords: "billing, ar, denial", capacity: 0 },
  { _id: "p3", name: "Floater", specialty: "General", keywords: "", isFloater: true, capacity: 0 },
];

describe("panel routing", () => {
  it("matches by stemmed keywords", () => {
    expect(matchedKeywords("junior medical coder", panels[0])).toContain("coding");
    expect(matchedKeywords("accounts receivable mgmt", { keywords: "ar management" })).toHaveLength(1);
  });
  it("sends a matching candidate to the specialty panel with a reason", () => {
    const [r] = routeCandidates([{ id: "a", text: "medical coder hcc" }], panels, {});
    expect(r.panel.name).toBe("Coding Panel");
    expect(r.reason).toMatch(/Specialty match/);
  });
  it("sends unmatched candidates to the floater", () => {
    const [r] = routeCandidates([{ id: "a", text: "pharmacist" }], panels, {});
    expect(r.panel.name).toBe("Floater");
  });
  it("respects capacity and falls to the floater when the matching panel is full", () => {
    const rs = routeCandidates([1, 2, 3].map((n) => ({ id: String(n), text: "medical coding" })), panels, {});
    expect(rs.map((r) => r.panel.name)).toEqual(["Coding Panel", "Coding Panel", "Floater"]);
    expect(rs[2].reason).toMatch(/full/);
  });
  it("flags over-capacity when every panel is full", () => {
    const full = [{ _id: "p1", name: "Only", keywords: "coding", capacity: 1 }];
    const rs = routeCandidates([{ id: "a", text: "coding" }, { id: "b", text: "coding" }], full, {});
    expect(rs[1].overCapacity).toBe(true);
  });
  it("counts existing load", () => {
    const [r] = routeCandidates([{ id: "a", text: "coding" }], panels, { p1: 2 });
    expect(r.panel.name).toBe("Floater");
  });
});
