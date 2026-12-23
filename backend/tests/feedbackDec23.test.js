// Client feedback of 23 Dec: academy points, and a fuller interview email.
const { calculateVerificationScore, fresherStage2Points } = require("../utils/verificationScore");
const { interviewEmailHtml, prepTopics } = require("../utils/interviewEmail");

describe("Stage 2 points: 10 for the details, 3-5 more from the academy", () => {
  const c = (stage2) => ({ candidateType: "fresher", stage2: { academyName: "ThoughtFlows", trainingPath: "academy", ...stage2 } });
  test.each([
    ["waiting for the academy", {}, 10],
    ["placeholder saved by the form", { academyAssessmentScore: "—" }, 10],
    ["95%", { academyAssessmentScore: 95 }, 15],
    ["80%", { academyAssessmentScore: 80 }, 15],
    ["70% typed as text", { academyAssessmentScore: "70%" }, 14],
    ["a real zero", { academyAssessmentScore: 0 }, 13],
    ["older field name", { assessmentScore: 65 }, 14],
  ])("%s", (_n, s2, pts) => expect(fresherStage2Points(c(s2))).toBe(pts));
  test("freshers with no academy keep the full 15", () => {
    expect(fresherStage2Points({ stage2: { trainingPath: "non_trained", academyName: "Non-Trained / Direct Entry" } })).toBe(15);
    expect(fresherStage2Points({ stage2: { trainingPath: "self" } })).toBe(15);
  });
  test("the total goes up when the academy scores the student", () => {
    const before = calculateVerificationScore([2], c({})), after = calculateVerificationScore([2], c({ academyAssessmentScore: 95 }));
    expect([before.score, after.score, after.stageScores[2]]).toEqual([10, 15, 15]);
  });
});

describe("interview email", () => {
  const role = { title: "Medical Coder", department: "Coding", specialty: "HCC" };
  const company = { about: "We are an RCM company.", yearEstablished: "2010", headquarters: "Chennai", website: "https://sagility.example" };
  const base = { name: "Asha", round: "technical", roundLabel: "Technical round", companyName: "SagilityRCM", whenText: "22 Dec 2026, 6:00 pm", role, company };
  test("virtual: details, topics, instructions and company introduction", () => {
    const h = interviewEmailHtml({ ...base, link: "https://zoom.us/j/1?pwd=a&b=c" });
    for (const t of ["Congratulations", "Medical Coder", "22 Dec 2026, 6:00 pm (IST)", 'href="https://zoom.us/j/1?pwd=a&amp;b=c"', "Suggested topics", "HCC", "ICD-10-CM", "camera and microphone", "About SagilityRCM", "We are an RCM company.", "Established 2010"]) expect(h).toContain(t);
    expect(h).not.toMatch(/undefined|null|Address/);
  });
  test("walk-in: address, code and documents; no meeting link", () => {
    const h = interviewEmailHtml({ ...base, walkIn: true, address: "5 Mount Road", code: "AB12", documents: "Aadhaar copy", link: "https://zoom.us/j/1" });
    for (const t of ["5 Mount Road", "AB12", "Aadhaar copy", "check-in code at reception"]) expect(h).toContain(t);
    expect(h).not.toContain("zoom.us");
  });
  test("nothing is invented, employer text is escaped, and a changed slot does not congratulate again", () => {
    const h = interviewEmailHtml({ round: "technical", roundLabel: "Technical round", companyName: "<b>X</b>", updated: true, instructions: "<script>1</script>" });
    expect(h).not.toMatch(/Congratulations|About |Suggested topics|<script>|<b>X/);
    expect(h).toContain("have changed");
    expect(prepTopics(null)).toEqual([]);
  });
  test("the topics follow the kind of job; HR rounds get none", () => {
    expect(prepTopics({ title: "Medical Biller" }).join()).toMatch(/claim/i);
    expect(prepTopics({ title: "AR Caller" }).join()).toMatch(/denial/i);
    expect(interviewEmailHtml({ ...base, round: "hr", roundLabel: "HR round" })).not.toContain("Suggested topics");
  });
});
