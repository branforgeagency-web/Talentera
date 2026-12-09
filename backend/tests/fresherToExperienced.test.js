jest.mock("../models/PlacementConfirmation", () => ({ find: jest.fn() }));
const { buildPrefill, applyFresherPrefill, toIsoDate, addProfile, switchProfile, typesOf } = require("../utils/fresherToExperienced");
const PlacementConfirmation = require("../models/PlacementConfirmation");

const fresher = () => ({
  email: "a@b.com", mobile: "9876543210",
  stage1: { fullName: "Ananya Sharma", dob: "15/08/1998", gender: "Female", mobile: "+91 98765 43210", email: "a@b.com", isWhatsAppSame: true,
    preferredCities: ["Chennai", "Bengaluru"], qualification: "B.Sc Nursing", degree: "B.Sc", educationStream: "Nursing", collegeName: "SRM", graduationYear: "2020", cgpa: "8.1" },
  stage2: { academyName: "ThoughtFlows", academyLocation: "Chennai", course: "Medical Coding", courseName: "Medical Coding - E/M", modeOfTraining: "Classroom", startMonth: "01", startYear: "2023", endMonth: "06", endYear: "2023", totalHours: "240 hrs" },
  stage3: { certifications: [{ code: "CPC", name: "Certified Professional Coder", body: "AAPC", memberId: "884920", issueMonth: "03", issueYear: "2024", issueDate: "03/2024" }] },
  markModified() {},
});
const placed = [{ status: "confirmed", companyName: "Omega Healthcare", role: "Medical Coder", city: "Chennai", placedDate: "2025-02-10T00:00:00Z" }];

describe("fresher -> experienced prefill", () => {
  test("date helpers", () => {
    expect(toIsoDate("15/08/1998")).toBe("1998-08-15");
    expect(toIsoDate("03/2024")).toBe("2024-03-01");
  });
  test("maps identity, education, training, certs, placement", () => {
    const p = buildPrefill(fresher(), placed);
    expect(p[1]["personal-contact"]).toMatchObject({ fullName: "Ananya Sharma", dateOfBirth: "1998-08-15", gender: "Female", mobileNumber: "9876543210", email: "a@b.com" });
    expect(p[3]["current-career-status"]).toMatchObject({ currentEmploymentStatus: "Currently Employed", currentCompany: "Omega Healthcare", primaryCareerCategory: "Medical Coding", preferredWorkLocation: "Chennai, Bengaluru" });
    expect(p[2].education).toMatchObject({ highestQualification: "UG", yearOfPassing: "2020", percentageCgpa: "8.1" });
    expect(p[2]["training-applicability"].attendedAcademyTraining).toBe("Yes");
    expect(p[2]["training-academy-history"][0]).toMatchObject({ academyTrainingProvider: "ThoughtFlows", trainingMode: "Classroom", courseStartDate: "2023-01-01", courseCompletionDate: "2023-06-01" });
    expect(p[3]["current-previous-employment-entry"][0]).toMatchObject({ companyName: "Omega Healthcare", currentlyWorkingHere: "Yes", dateOfJoining: "2025-02-10" });
    expect(p[6]["add-certification"][0]).toMatchObject({ certificationCode: "CPC", issuingOrganization: "AAPC", issueDate: "2024-03-01", certificationStatus: "Active" });
  });
  test("never overwrites existing experienced answers and never marks stages complete", () => {
    const c = fresher();
    c.experienced = { stages: { 1: { "personal-contact": { fullName: "Typed Already" } } }, completed: [], uploads: [] };
    const n = applyFresherPrefill(c, placed);
    expect(n).toBeGreaterThan(5);
    expect(c.experienced.stages[1]["personal-contact"].fullName).toBe("Typed Already");
    expect(c.experienced.stages[1]["personal-contact"].mobileNumber).toBe("9876543210");
    expect(c.experienced.completed).toEqual([]);
    expect(c.experienced.prefilledFromFresher).toBe(true);
  });
  test("no fresher data -> nothing invented", () => {
    const p = buildPrefill({ email: "x@y.com", markModified() {} }, []);
    expect(p[2]["training-academy-history"]).toBeUndefined();
    expect(p[6]["add-certification"]).toBeUndefined();
  });
});

describe("two profiles on one account", () => {
  const mk = () => {
    const c = { ...fresher(), candidateType: "fresher", candidateTypes: [], completedStages: [1, 2, 3], documentVault: [{ n: 1 }], stage4: { score: 90 } };
    c.toJSON = () => ({ candidateType: c.candidateType });
    return c;
  };
  beforeEach(() => { PlacementConfirmation.find.mockReturnValue({ sort: () => ({ lean: async () => placed }) }); });

  test("adding Experienced stashes the fresher data and activates an empty, pre-filled experienced profile", async () => {
    const c = mk();
    const r = await addProfile(c, "experienced");
    expect(r.added).toBe(true);
    expect(r.prefilledFields).toBeGreaterThan(5);
    expect(c.candidateType).toBe("experienced");
    expect(typesOf(c).sort()).toEqual(["experienced", "fresher"]);
    expect(c.profiles.fresher.stage1.fullName).toBe("Ananya Sharma");
    expect(c.profiles.fresher.stage4.score).toBe(90);
    expect(c.profiles.fresher.completedStages).toEqual([1, 2, 3]);
    expect(c.stage4).toBeNull();            // fresher-only data is not visible on the experienced profile
    expect(c.completedStages).toEqual([1, 2, 3]); // Initial Registration (stages 1-3) carries over to the experienced profile
    expect(c.stage1.experience).toBe("Experienced"); // live fields mirror the pre-filled passport
    expect(c.experienced.stages[1]["personal-contact"].fullName).toBe("Ananya Sharma");
  });

  test("switching back and forth keeps both profiles intact", async () => {
    const c = mk();
    await addProfile(c, "experienced");
    c.stage1 = { ...c.stage1, currentRole: "Edited as experienced" };
    expect(switchProfile(c, "fresher")).toBe(true);
    expect(c.candidateType).toBe("fresher");
    expect(c.stage1.fullName).toBe("Ananya Sharma");
    expect(c.stage1.currentRole).not.toBe("Edited as experienced");
    expect(c.stage4.score).toBe(90);
    expect(c.completedStages).toEqual([1, 2, 3]);
    switchProfile(c, "experienced");
    expect(c.stage1.currentRole).toBe("Edited as experienced");
    expect(c.stage4).toBeNull();
  });

  test("cannot add a profile twice or switch to one that does not exist", async () => {
    const c = mk();
    expect((await addProfile(c, "fresher")).added).toBe(false);
    expect(() => switchProfile(c, "experienced")).toThrow();
  });
});

describe("Employment History -> Work Experience timeline", () => {
  const { mergeEmploymentIntoPassport } = require("../utils/fresherToExperienced");
  const withHistory = () => ({
    markModified() {},
    stage8: { employmentHistory: [
      { id: "emp-2", companyName: "Omega Healthcare", role: "Senior Medical Coder", specialty: "Coding", location: "Chennai", joiningDate: "2026-02-01", endDate: null, employmentType: "Full Time", uan: "1012", project: "UHC", status: "active" },
      { id: "emp-1", companyName: "Cotiviti", role: "Medical Coder", joiningDate: "2025-01-01", endDate: "2025-12-31", status: "past" },
    ] },
  });
  test("copies jobs as draft timeline entries and fills the current employer", () => {
    const c = withHistory();
    expect(mergeEmploymentIntoPassport(c)).toBe(2);
    const st3 = c.experienced.stages[3];
    const tl = st3["current-previous-employment-entry"];
    expect(tl[0]).toMatchObject({ companyName: "Omega Healthcare", designation: "Senior Medical Coder", employmentType: "Full-time", dateOfJoining: "2026-02-01", currentlyWorkingHere: "Yes", pfUanNumber: "1012", companyLocation: "Chennai" });
    expect(tl[1]).toMatchObject({ companyName: "Cotiviti", currentlyWorkingHere: "No", lastWorkingDate: "2025-12-31" });
    expect(st3["current-career-status"]).toMatchObject({ currentEmploymentStatus: "Currently Employed", currentCompany: "Omega Healthcare", currentDesignation: "Senior Medical Coder" });
    expect(c.experienced.completed).toEqual([]);
  });
  test("is idempotent and never overwrites what the candidate already entered", () => {
    const c = withHistory();
    c.experienced = { stages: { 3: { "current-previous-employment-entry": [{ companyName: "Omega Healthcare", dateOfJoining: "2026-02-01", designation: "Typed By Me", currentlyWorkingHere: "Yes" }], "current-career-status": { currentCompany: "Typed Co" } } }, completed: [], uploads: [] };
    expect(mergeEmploymentIntoPassport(c)).toBe(1);
    expect(mergeEmploymentIntoPassport(c)).toBe(0);
    const tl = c.experienced.stages[3]["current-previous-employment-entry"];
    expect(tl.find((e) => e.companyName === "Omega Healthcare").designation).toBe("Typed By Me");
    expect(c.experienced.stages[3]["current-career-status"].currentCompany).toBe("Typed Co");
  });
  test("marks the timeline as prefilled once, so a backfill never re-adds removed jobs", () => {
    const { mergeEmploymentIntoPassport } = require("../utils/fresherToExperienced");
    const c = { stage8: { employmentHistory: [{ id: "e1", companyName: "Omega Healthcare", role: "Medical Coder", joiningDate: "2025-02-10", status: "active" }] }, markModified() {} };
    expect(mergeEmploymentIntoPassport(c)).toBe(1);
    expect(c.experienced.employmentPrefilled).toBe(true);
    c.experienced.stages[3]["current-previous-employment-entry"] = [];
    expect(c.experienced.employmentPrefilled).toBe(true);
  });

  test("no history -> nothing added and no flag", () => {
    const { mergeEmploymentIntoPassport } = require("../utils/fresherToExperienced");
    const c = { stage8: { employmentHistory: [] }, markModified() {} };
    expect(mergeEmploymentIntoPassport(c)).toBe(0);
    expect(c.experienced).toBeUndefined();
  });

  test("no history -> nothing added", () => {
    expect(mergeEmploymentIntoPassport({ markModified() {}, stage8: {} })).toBe(0);
  });
});

describe("direct experienced registration (stages 1-3 saved on an experienced account)", () => {
  const { syncInitialRegToExperienced } = require("../utils/fresherToExperienced");
  const direct = () => ({
    ...fresher(), candidateType: "experienced", candidateTypes: ["experienced"],
    completedStages: [1, 2, 3],
  });

  test("registration answers flow into the Career Passport and stages 1 & 2 are marked done", () => {
    const c = direct();
    c.stage1.aadhaarVerified = true;
    c.stage1.maskedAadhaar = "XXXX XXXX 1234";
    c.stage2.domain = "Medical Coding";
    syncInitialRegToExperienced(c);
    expect(c.experienced.completed).toEqual([1, 2]);
    expect(c.experienced.stages[1]["personal-contact"]).toMatchObject({ fullName: "Ananya Sharma", email: "a@b.com", isGovtIdVerified: "Yes", maskedGovtId: "XXXX XXXX 1234" });
    expect(c.experienced.stages[2].education).toMatchObject({ yearOfPassing: "2020" });
  });

  test("Employment Timeline and RCM Domain stay open: registration never completes them", () => {
    const c = direct();
    syncInitialRegToExperienced(c);
    expect(c.experienced.completed).not.toContain(3);
    expect(c.experienced.completed).not.toContain(4);
  });

  test("running the sync again keeps what the candidate typed in Work Experience", () => {
    const c = direct();
    syncInitialRegToExperienced(c);
    c.experienced.stages[3] = { "current-career-status": { currentDesignation: "Senior Coder" } };
    c.experienced.completed.push(3);
    syncInitialRegToExperienced(c);
    expect(c.experienced.stages[3]["current-career-status"].currentDesignation).toBe("Senior Coder");
    expect(c.experienced.completed).toEqual([1, 2, 3]);
  });
});
