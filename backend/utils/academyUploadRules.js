// TEMPORARY (testing): an academy can add students without an Aadhaar number or an email address.
// To make both mandatory again, set ACADEMY_STRICT_UPLOAD=true on the backend and restart it. Read on every request.
const crypto = require("crypto");

const strictUpload = () => process.env.ACADEMY_STRICT_UPLOAD === "true";

// Accounts need a unique email, so a student added without one gets a placeholder. ".invalid" can never be a real
// domain (RFC 2606), so nobody else can receive mail for it, and utils/email.js refuses to send to it.
const PLACEHOLDER_DOMAIN = "no-email.talentera.invalid";
const placeholderEmail = () => `student.${crypto.randomBytes(8).toString("hex")}@${PLACEHOLDER_DOMAIN}`;
const isPlaceholderEmail = (email) => String(email || "").toLowerCase().endsWith(`@${PLACEHOLDER_DOMAIN}`);
const isSampleEmail = (email) => /@example\.com$/i.test(String(email || "").trim());

/** Finds the student this academy already added without an email, so uploading the same file twice does not duplicate them. */
const noEmailStudentQuery = ({ academyId, batch, name }) => ({
  email: { $regex: `@${PLACEHOLDER_DOMAIN.replace(/\./g, "\\.")}$` },
  "stage2.academyId": String(academyId), "stage2.batch": batch, "stage1.fullName": name,
});

module.exports = { strictUpload, placeholderEmail, isPlaceholderEmail, isSampleEmail, noEmailStudentQuery };
