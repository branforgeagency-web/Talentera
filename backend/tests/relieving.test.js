const { validateRelieving, applyRelievingToHistory, validateReview, summarizeReviews } = require("../utils/employmentLinks");
const now = new Date("2026-12-03T10:00:00Z");

describe("relieving", () => {
  test("relieved needs LWD (not future) and a one-line remark", () => {
    expect(validateRelieving({ status: "relieved", remark: "Great" }, "2025-01-01", now).ok).toBe(false);
    expect(validateRelieving({ status: "relieved", lastWorkingDate: "2027-01-01", remark: "Solid performer" }, "2025-01-01", now).ok).toBe(false);
    expect(validateRelieving({ status: "relieved", lastWorkingDate: "2026-11-30", remark: "" }, "2025-01-01", now).ok).toBe(false);
    expect(validateRelieving({ status: "relieved", lastWorkingDate: "2024-12-01", remark: "Solid performer" }, "2025-01-01", now).ok).toBe(false);
    const ok = validateRelieving({ status: "relieved", lastWorkingDate: "2026-11-30", remark: "  Solid\nperformer  " }, "2025-01-01", now);
    expect(ok.ok).toBe(true); expect(ok.data.remark).toBe("Solid performer");
  });
  test("notice needs no remark; not-yet-joined is blocked; bad status rejected", () => {
    expect(validateRelieving({ status: "notice" }, "2025-01-01", now).ok).toBe(true);
    expect(validateRelieving({ status: "notice" }, "2027-01-01", now).ok).toBe(false);
    expect(validateRelieving({ status: "gone" }, "2025-01-01", now).ok).toBe(false);
  });
  test("remark is capped at 150 chars", () => {
    const r = validateRelieving({ status: "relieved", lastWorkingDate: "2026-11-30", remark: "x".repeat(400) }, "2025-01-01", now);
    expect(r.data.remark.length).toBe(150);
  });
  test("creates a verified record, then updates it in place", () => {
    const a = applyRelievingToHistory([], { applicationId: "abc123456789", companyId: "c1", companyName: "Acme", role: "Coder", joinDate: "2025-01-01", ctc: 5, relieving: { status: "notice", lastWorkingDate: null, remark: "" } });
    expect(a.history).toHaveLength(1); expect(a.record.verified).toBe(true); expect(a.record.status).toBe("active"); expect(a.record.endDate).toBe(null);
    const b = applyRelievingToHistory(a.history, { applicationId: "abc123456789", companyId: "c1", companyName: "Acme", role: "Coder", joinDate: "2025-01-01", relieving: { status: "relieved", lastWorkingDate: "2026-11-30", remark: "Solid" } });
    expect(b.history).toHaveLength(1); expect(b.record.status).toBe("past"); expect(b.record.endDate).toBe("2026-11-30"); expect(b.record.relieving.remark).toBe("Solid");
  });
  test("links to a self-entered active job at the same company instead of duplicating", () => {
    const own = [{ id: "emp-1", companyName: "ACME", role: "Coder", joiningDate: "2025-01-01", status: "active" }];
    const r = applyRelievingToHistory(own, { applicationId: "zzz999888777", companyId: "c1", companyName: "Acme", role: "Coder", joinDate: "2025-01-01", relieving: { status: "relieved", lastWorkingDate: "2026-11-30", remark: "ok ok" } });
    expect(r.history).toHaveLength(1); expect(r.record.id).toBe("emp-1"); expect(r.record.verified).toBe(true);
  });
});

describe("reviews", () => {
  const left = { id: "e1", status: "past", endDate: "2026-11-30" };
  test("only for jobs the candidate has left", () => {
    expect(validateReview({ rating: 4, recommend: true, oneLine: "Good place" }, { id: "e1", status: "active", endDate: null }).ok).toBe(false);
    expect(validateReview({ rating: 4, recommend: true, oneLine: "Good place" }, null).ok).toBe(false);
  });
  test("validates rating, recommend and one line", () => {
    expect(validateReview({ rating: 0, recommend: true, oneLine: "Good place" }, left).ok).toBe(false);
    expect(validateReview({ rating: 3, oneLine: "Good place" }, left).ok).toBe(false);
    expect(validateReview({ rating: 3, recommend: false, oneLine: "no" }, left).ok).toBe(false);
    const ok = validateReview({ rating: 5, recommend: true, oneLine: "Great mentors" }, left);
    expect(ok.ok).toBe(true); expect(ok.data.anonymous).toBe(true);
  });
  test("summary", () => {
    expect(summarizeReviews([])).toEqual({ count: 0, avgRating: null, recommendPct: null });
    expect(summarizeReviews([{ rating: 5, recommend: true }, { rating: 4, recommend: false }])).toEqual({ count: 2, avgRating: 4.5, recommendPct: 50 });
  });
});
