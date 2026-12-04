["../models/Candidate","../models/Company","../models/Job","../models/Notification"].forEach((m) => jest.mock(m, () => ({})));
jest.mock("../utils/email", () => ({ sendTransactionalEmail: jest.fn(), wrapEmailTemplate: jest.fn() }));
jest.mock("../utils/appUrl", () => ({ appUrl: () => "https://x.test" }));
const { candidateMatches, describeIntl } = require("../utils/internationalAlerts");

const job = describeIntl({ roletitle: "Coder", country: "United Arab Emirates", level: "Open to both", intl: "International" }, { companyName: "Acme" }, "J1");
const cand = (o) => ({ internationalOptIn: true, internationalCountries: [], candidateType: "fresher", stage1: {}, ...o });

test("only opted-in candidates match", () => {
  expect(candidateMatches(cand({ internationalOptIn: false }), job)).toBe(false);
  expect(candidateMatches(cand(), job)).toBe(true);
});
test("preferred countries filter", () => {
  expect(candidateMatches(cand({ internationalCountries: ["Canada"] }), job)).toBe(false);
  expect(candidateMatches(cand({ internationalCountries: ["united arab emirates"] }), job)).toBe(true);
});
test("hiring level eligibility", () => {
  const exp = describeIntl({ country: "Canada", level: "Experienced only" }, {}, "J2");
  expect(candidateMatches(cand(), exp)).toBe(false);
  expect(candidateMatches(cand({ candidateType: "experienced" }), exp)).toBe(true);
});
