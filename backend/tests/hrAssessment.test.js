const { scoreHrAssessment, hrFlags, HR_CATEGORIES } = require("../utils/hrQuestions");
const { validateJoiningDate, buildOfferLetterHtml, buildOfferEmailHtml, makeLetterNo } = require("../utils/offerLetter");

const good = () => ({
  categories: {
    salary: { score: 8, currentCtc: 4, expectedCtc: 6, offeredCtc: 5.5 },
    relocation: { score: 7, relocation: "yes" },
    shift: { score: 6, shift: "rotational" },
    notice: { score: 9, noticeDays: 30 },
    fit: { score: 8 },
  },
});

describe("HR assessment", () => {
  test("has five mandatory categories", () => expect(HR_CATEGORIES).toHaveLength(5));
  test("scores five categories out of 50", () => {
    const r = scoreHrAssessment(good(), "");
    expect(r.ok).toBe(true);
    expect(r.data.total).toBe(38); expect(r.data.outOf).toBe(50); expect(r.data.pct).toBe(76);
  });
  test("manual question adds marks and requires a score", () => {
    expect(scoreHrAssessment(good(), "Open to contract?").ok).toBe(false);
    const b = good(); b.manual = { score: 10 };
    const r = scoreHrAssessment(b, "Open to contract?");
    expect(r.data.outOf).toBe(60); expect(r.data.total).toBe(48);
  });
  test("rejects missing or out-of-range marks and missing answers", () => {
    const b = good(); delete b.categories.fit.score; expect(scoreHrAssessment(b, "").ok).toBe(false);
    const c = good(); c.categories.shift.score = 11; expect(scoreHrAssessment(c, "").ok).toBe(false);
    const d = good(); d.categories.relocation.relocation = ""; expect(scoreHrAssessment(d, "").ok).toBe(false);
    const e = good(); delete e.categories.notice.noticeDays; expect(scoreHrAssessment(e, "").ok).toBe(false);
  });
  test("flags", () => {
    const b = good(); b.categories.relocation.relocation = "no"; b.categories.notice.noticeDays = 90; b.categories.salary.expectedCtc = 9;
    const f = hrFlags(scoreHrAssessment(b, "").data.categories);
    expect(f.length).toBe(4);
  });
});

describe("Offer letter", () => {
  test("DOJ is mandatory and cannot be in the past", () => {
    expect(validateJoiningDate("").ok).toBe(false);
    expect(validateJoiningDate("garbage").ok).toBe(false);
    expect(validateJoiningDate("2020-01-01").ok).toBe(false);
    expect(validateJoiningDate(new Date(Date.now() + 864e5 * 10).toISOString()).ok).toBe(true);
    expect(validateJoiningDate(new Date().toISOString()).ok).toBe(true);
  });
  test("letter contains DOJ, CTC and escapes input", () => {
    const html = buildOfferLetterHtml({ companyName: "Acme <b>", candidateName: "Ravi", offer: { role: "Coder", ctc: 5, joinDate: "2027-01-10", probationMonths: 3, letterNo: makeLetterNo("Acme", "abcdef123456", Date.now()) } });
    expect(html).toContain("Date of Joining"); expect(html).toContain("5 LPA"); expect(html).toContain("January 2027"); expect(html).toContain("Acme &lt;b&gt;");
    expect(html).toContain("ACM/OL/");
  });
  test("letter shows work location, accepted stamp and escapes terms", () => {
    const html = buildOfferLetterHtml({ companyName: "Acme", candidateName: "Ravi <i>", offer: { role: "Coder", ctc: 4, joinDate: "2027-01-10", probationMonths: 1, workLocation: "Chennai", status: "accepted", letterNo: "ACM/OL/2027/AAAAAA" } });
    expect(html).toContain("Chennai"); expect(html).toContain("ACCEPTED"); expect(html).toContain("1 month"); expect(html).toContain("Ravi &lt;i&gt;");
  });
  test("offer email has the offer details, formal salutation and escapes input", () => {
    const html = buildOfferEmailHtml({ name: "Ravi Kumar", companyName: "Acme <b>", role: "Coder", ctc: 5, joinDate: "2027-01-10", probationMonths: 3, letterNo: "ACM/OL/2027/AAAAAA" });
    expect(html).toContain("Formal Offer of Employment"); expect(html).toContain("Dear <strong>Ravi Kumar</strong>,"); expect(html).toContain("5 LPA"); expect(html).toContain("January 2027"); expect(html).toContain("3 months");
    expect(html).toContain("Acme &lt;b&gt;"); expect(html).toContain("ACM/OL/2027/AAAAAA");
  });
});

describe("offer letter templates", () => {
  const { validateOfferProposal, buildOfferLetterHtml: build } = require("../utils/offerLetter");
  const base = () => { const d = new Date(); d.setDate(d.getDate() + 20); const v = new Date(); v.setDate(v.getDate() + 10); return { designation: "Coder", department: "Coding", workLocation: "Chennai", proposedDoj: d.toISOString(), validTill: v.toISOString() }; };
  test("the template defaults to classic and unknown names fall back", () => {
    expect(validateOfferProposal(base()).data.template).toBe("classic");
    expect(validateOfferProposal({ ...base(), template: "evil" }).data.template).toBe("classic");
    expect(validateOfferProposal({ ...base(), template: "modern" }).data.template).toBe("modern");
  });
  test("extra terms are cleaned, limited and shown in the letter", () => {
    const r = validateOfferProposal({ ...base(), extraTerms: "Joining bonus after 3 months\n\n  Relocation support  " });
    expect(r.data.extraTerms).toEqual(["Joining bonus after 3 months", "Relocation support"]);
    const html = build({ companyName: "Acme", candidateName: "Ravi", offer: { role: "Coder", ctc: 4, joinDate: new Date().toISOString(), extraTerms: r.data.extraTerms, template: "minimal" } });
    expect(html).toContain("Joining bonus after 3 months");
    expect(html).toContain("display:none");
  });
  test("extra terms are escaped", () => {
    const html = build({ companyName: "Acme", candidateName: "Ravi", offer: { role: "Coder", ctc: 4, joinDate: new Date().toISOString(), extraTerms: ["<script>x</script>"] } });
    expect(html).not.toContain("<script>x</script>");
  });
});
