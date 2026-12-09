const { validateOfferProposal, offerExpired, buildOfferLetterHtml } = require("../utils/offerLetter");
const NOW = new Date("2026-12-08T10:00:00Z");
const ok = { designation: "Medical Coder", department: "Coding", workLocation: "Hyderabad", proposedDoj: "2027-01-15", validTill: "2026-12-30" };

test("a complete proposal is accepted and normalised", () => {
  const r = validateOfferProposal(ok, NOW);
  expect(r.ok).toBe(true);
  expect(r.data.department).toBe("Coding");
});
test.each([["designation"], ["department"], ["workLocation"], ["proposedDoj"], ["validTill"]])("missing %s is rejected", (k) => {
  expect(validateOfferProposal({ ...ok, [k]: "" }, NOW).ok).toBe(false);
});
test("joining date in the past is rejected", () => {
  expect(validateOfferProposal({ ...ok, proposedDoj: "2026-12-01" }, NOW).ok).toBe(false);
});
test("offer validity cannot be in the past or after the joining date", () => {
  expect(validateOfferProposal({ ...ok, validTill: "2026-12-01" }, NOW).message).toMatch(/past/);
  expect(validateOfferProposal({ ...ok, validTill: "2027-02-01" }, NOW).message).toMatch(/on or before/);
});
test("offerExpired only applies to unanswered offers past their validity date", () => {
  expect(offerExpired({ status: "sent", validTill: "2026-12-07" }, NOW)).toBe(true);
  expect(offerExpired({ status: "sent", validTill: "2026-12-08" }, NOW)).toBe(false);
  expect(offerExpired({ status: "accepted", validTill: "2026-12-01" }, NOW)).toBe(false);
  expect(offerExpired({ status: "sent" }, NOW)).toBe(false);
});
test("the offer letter shows department, location and validity", () => {
  const html = buildOfferLetterHtml({ companyName: "Acme", candidateName: "A", offer: { role: "Medical Coder", ctc: 4, joinDate: "2027-01-15", department: "Coding", workLocation: "Hyderabad", validTill: "2026-12-30", status: "sent" } });
  expect(html).toMatch(/Coding/);
  expect(html).toMatch(/Hyderabad/);
  expect(html).toMatch(/Offer valid till/);
});
