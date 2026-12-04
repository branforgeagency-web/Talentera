const { isInternship, describeInternship, candidateMatches } = require("../utils/internshipAlerts");

describe("internship alerts", () => {
  test("detects internship jobs", () => {
    expect(isInternship({ jobtype: "Internship" })).toBe(true);
    expect(isInternship({ jobtype: "Full-time" })).toBe(false);
    expect(isInternship({})).toBe(false);
    expect(isInternship(null)).toBe(false);
  });
  test("describes duration, stipend and company", () => {
    const d = describeInternship({ roletitle: "Coding Intern", internshipduration: 3, compensation: "8000/month", level: "Fresher only" }, { companyName: "Acme" }, "J1");
    expect(d.duration).toBe("3 months"); expect(d.stipend).toBe("8000/month"); expect(d.companyName).toBe("Acme");
  });
  test("only opted-in candidates; freshers yes, experienced only for 'both'", () => {
    const job = (level) => describeInternship({ level }, {}, "J1");
    const fresher = { internshipOptIn: true, candidateType: "fresher" };
    const exp = { internshipOptIn: true, candidateType: "experienced" };
    expect(candidateMatches({ ...fresher, internshipOptIn: false }, job("Fresher only"))).toBe(false);
    expect(candidateMatches(fresher, job("Fresher only"))).toBe(true);
    expect(candidateMatches(fresher, job("Experienced only"))).toBe(false);
    expect(candidateMatches(exp, job("Fresher only"))).toBe(false);
    expect(candidateMatches(exp, job("Open to both"))).toBe(true);
  });
});
