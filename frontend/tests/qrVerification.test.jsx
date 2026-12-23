import { describe, it, expect } from "vitest";
import { getCandidateVerifyUrl } from "../src/utils/publicVerifyUrl.js";

describe("Public verification link", () => {
  it("builds a working /verify/:candidateId URL instead of talentera.io", () => {
    const url = getCandidateVerifyUrl({ _id: "67d1a2b3c4e5f60718293a4b", stage1: { fullName: "M Madhumitha" } });
    expect(url).toBe("https://talentera.in/verify/67d1a2b3c4e5f60718293a4b");
    expect(url).not.toContain("talentera.io");
  });

  it("falls back cleanly to verificationId or name slug when _id is absent", () => {
    expect(getCandidateVerifyUrl({ verificationId: "TLR-2026-EBBD7B" })).toBe("https://talentera.in/verify/TLR-2026-EBBD7B");
    expect(getCandidateVerifyUrl({ stage1: { fullName: "M Madhumitha" } })).toBe("https://talentera.in/verify/m-madhumitha");
  });
});
