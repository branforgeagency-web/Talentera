import { test, expect } from "vitest";
import { personalRows } from "../src/components/hiring/AllCandidates.jsx";

test("companies read Aadhaar as Verified / Not Verified and Active / Inactive", () => {
  expect(personalRows({ aadhaarVerified: true, aadhaarStatus: "VERIFIED", fullName: "Priya" })).toEqual({ aadhaarVerification: "Verified", aadhaarStatus: "Active", fullName: "Priya" });
  expect(personalRows({ aadhaarVerified: false, aadhaarStatus: "PENDING" })).toEqual({ aadhaarVerification: "Not Verified", aadhaarStatus: "Inactive" });
  expect(personalRows(undefined)).toEqual({ aadhaarVerification: "Not Verified", aadhaarStatus: "Inactive" });
});
