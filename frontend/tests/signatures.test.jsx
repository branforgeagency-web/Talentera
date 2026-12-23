import { test, expect } from "vitest";
import { signaturesOf, MAX_SIGNATURES } from "../src/components/company/SignatureListField.jsx";
import { getStage, stageDoneFields } from "../src/data/companyOnboardingStages.js";

test("an older single signature still shows, blanks are dropped and three is the most", () => {
  expect(signaturesOf("Best Regards\nTejaswini")).toEqual([{ label: "", text: "Best Regards\nTejaswini" }]);
  expect(signaturesOf([{ text: " " }, { label: "HR", text: "HR team" }])).toEqual([{ label: "HR", text: "HR team" }]);
  expect(signaturesOf(Array.from({ length: 5 }, (_, i) => ({ text: `S${i}` })))).toHaveLength(MAX_SIGNATURES);
  expect(signaturesOf(undefined)).toEqual([]);
});
test("the signature step counts as done with either form", () => {
  const stage = ["3", "4"].map(getStage).find((s) => s && s.items.some((i) => i.id === "bsignature"));
  const done = (v) => stageDoneFields(stage.id, {}, { stage4: { bsignature: v } });
  expect(done("Best Regards")).toBe(1);
  expect(done([{ label: "", text: "Best Regards" }])).toBe(1);
  expect(done([])).toBe(0);
});
