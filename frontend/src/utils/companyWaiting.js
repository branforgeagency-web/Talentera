/**
 * Where a company goes after registering or logging in. The long company profile is filled in by Talentera employees only
 * (Staff Hub > Companies > Fill profile), so a company either waits for / approves it ("review") or is on its dashboard ("home").
 */
export function companyLanding(c = {}) {
  if (c.profileDraft?.status === "sent") return "review";
  return c.kycStatus === "verified" || c.kycStatus === "under_review" || c.kycVerifiedAt ? "home" : "review";
}

/** What is happening with the company's profile right now, in the company's own words. action is for the head admin only. */
export function companyStatus(c = {}, kycStatus = c.kycStatus) {
  if (kycStatus === "verified" || c.kycVerifiedAt) return { key: "verified", label: "VERIFIED COMPANY", short: "Verified ✓", title: "Your company is approved", text: "Jobs you post go live at once.", action: null };
  const draft = c.profileDraft?.status || "none";
  if (draft === "sent") return { key: "approve", label: "WAITING FOR YOUR APPROVAL", short: "Approve now", title: "Your company profile is ready to check", text: "Talentera has filled in your company profile. Approve it to open your dashboard setup.", action: { label: "Review and approve", to: "/companies/review" } };
  if (kycStatus === "under_review") return { key: "review", label: "DOCUMENTS BEING CHECKED", short: "Being checked", title: "We are checking your documents", text: "Jobs can be posted as soon as this is done. There is nothing you need to do.", action: null };
  const progress = { label: "See progress", to: "/companies/review" };
  if (kycStatus === "rejected") return { key: "waiting", label: "DOCUMENTS BEING CORRECTED", short: "In progress", title: "We are correcting your company documents", text: "Our team will contact you if a new document is needed, and email you to approve the correction.", action: progress };
  if (draft === "approved") return { key: "waiting", label: "PROFILE IN PROGRESS", short: "In progress", title: "We are adding the last company details", text: "Some KYC details are still missing. Our team will add them and email you to approve.", action: progress };
  return draft === "changes_requested"
    ? { key: "waiting", label: "PROFILE BEING CORRECTED", short: "In progress", title: "We are correcting your company profile", text: "We will email you when it is ready to check again.", action: progress }
    : { key: "waiting", label: "PROFILE IN PROGRESS", short: "In progress", title: "We are preparing your company profile", text: "Our team is filling in the rest. We will email you to approve it.", action: progress };
}
