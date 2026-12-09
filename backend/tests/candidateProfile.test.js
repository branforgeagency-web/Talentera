const { plain, candidateRow, filterRows, facets, buildCandidateProfile } = require("../utils/candidateProfile");

const cand = (id, name, extra = {}) => ({ _id: id, email: `${name.toLowerCase()}@x.in`, mobile: "9876543210", isVerified: false, stage1: { fullName: name, city: "Hyderabad", experience: "Fresher", degree: "B.Sc Nursing" }, stage2: { academyName: "ThoughtFlows" }, ...extra });
const A = cand("64b000000000000000000c01", "Asha");
const B = cand("64b000000000000000000c02", "Bala", { isVerified: true, mobile: "9000011111", stage1: { fullName: "Bala", city: "Chennai", experience: "2 years", degree: "B.Pharm" }, stage2: { academyName: "Other" } });
const rows = [candidateRow(A, [], {}), candidateRow(B, [], {})];

test("plain() keeps scalars and drops links, secrets and nested data", () => {
  const o = plain({ name: "x", n: 3, ok: true, videoUrl: "http://v", passwordHash: "h", nested: { a: 1 }, list: [1] });
  expect(o).toEqual({ name: "x", n: 3, ok: true });
  expect(plain({ skipped: true, a: 1 })).toEqual({});
});

test("search works on name, Candidate ID, email and mobile", () => {
  expect(filterRows(rows, { q: "asha" }).map((r) => r.name)).toEqual(["Asha"]);
  expect(filterRows(rows, { q: rows[1].code }).map((r) => r.name)).toEqual(["Bala"]);
  expect(filterRows(rows, { q: "bala@x.in" })).toHaveLength(1);
  expect(filterRows(rows, { q: "90000 11111" })).toHaveLength(1);
  expect(filterRows(rows, { q: "zzz" })).toHaveLength(0);
});

test("filters combine: academy, branch, experience, verification, location", () => {
  expect(filterRows(rows, { academy: "thoughtflows" }).map((r) => r.name)).toEqual(["Asha"]);
  expect(filterRows(rows, { verified: "yes" }).map((r) => r.name)).toEqual(["Bala"]);
  expect(filterRows(rows, { verified: "no", city: "Hyderabad" }).map((r) => r.name)).toEqual(["Asha"]);
  expect(filterRows(rows, { branch: "B.Pharm", experience: "2 years" })).toHaveLength(1);
  expect(filterRows(rows, { branch: "B.Pharm", experience: "Fresher" })).toHaveLength(0);
  expect(facets(rows).city).toEqual(["Chennai", "Hyderabad"]);
});

test("profile has all 11 tabs' data and never exposes file links", () => {
  const c = { ...A, stage3: { name: "CPC", certUrl: "http://secret" }, stage4: { score: 82, attempts: [{}, {}] }, stage5: { videoUrl: "http://v", status: "done" },
    stage8: { employmentHistory: [{ companyName: "Acme", role: "Coder" }] }, verificationReadiness: { readinessStatus: "VERIFIED", verifiedBy: "Staff" }, createdAt: "2026-01-01" };
  const app = { _id: "a1", jobId: "j1", status: "applied", createdAt: "2026-12-01", hiring: { stage: "technical", exam: { score: 70, cutoffPct: 65 }, audit: [] } };
  const p = buildCandidateProfile(c, [app], { j1: "Medical Coder" }, { resume: { fileApi: "/x" } });
  ["personal", "education", "training", "employment", "documents", "resume", "assessments", "communication", "applications", "interviews", "verification"].forEach((k) => expect(p[k]).toBeDefined());
  expect(p.personal.email).toBe("asha@x.in");
  expect(p.training.certification.name).toBe("CPC");
  expect(JSON.stringify(p)).not.toMatch(/secret|http:\/\/v/);
  expect(p.employment.history[0].companyName).toBe("Acme");
  expect(p.assessments.foundation.attempts).toBe(2);
  expect(p.assessments.companyExams[0].result).toBe("Passed");
  expect(p.applications[0].job).toBe("Medical Coder");
  expect(p.verification.events.map((e) => e.event)).toContain("Registered on Talentera");
});
