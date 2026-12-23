// 23 Dec: every email uses one professional layout with real details in it
const K = require("../utils/emailKit");
const HE = require("../utils/hiringEmail");
const { interviewEmailHtml } = require("../utils/interviewEmail");
const { wrapEmailTemplate } = require("../utils/email");

jest.mock("axios", () => ({ post: jest.fn().mockResolvedValue({}) }));
const axios = require("axios");

test("the frame has one button, a sign-off and a reason line; a body can bring its own sign-off", () => {
  const html = wrapEmailTemplate("Title", K.para("Body"), { cta: { label: "Go", url: "https://x.in/a?b=1&c=2" }, footerNote: "Why you got this" });
  expect(html).toMatch(/^<!DOCTYPE html>/);
  expect(html).toContain('href="https://x.in/a?b=1&amp;c=2"');
  expect(html).toContain("Team Talentera");
  expect(html).toContain("Why you got this");
  expect(wrapEmailTemplate("T", "B", { signoffHtml: false })).not.toContain("Regards,");
});
test("facts are escaped and empty ones are left out", () => {
  const html = K.details("Facts", [["Name", "<b>Eve</b>"], ["Empty", ""], ["None", undefined], ["Password", K.mono("a<b")]]);
  expect(html).toContain("&lt;b&gt;Eve");
  expect(html).toContain("a&lt;b");
  expect(html).not.toMatch(/Empty|None/);
  expect(K.details("Facts", [["A", ""]])).toBe("");
});
test("a status update names the company, role and status, and says what happens next", () => {
  const html = HE.updateBody({ name: "Asha", message: "You cleared the technical round.", companyName: "Acme", role: { title: "ED Coder", location: "Chennai" }, snapshot: { stage: "hr", code: "TLN-1", on: "23 Dec 2026" } });
  for (const t of ["Dear Asha,", "Acme", "ED Coder", "HR round", "TLN-1", "What happens next"]) expect(html).toContain(t);
  expect(HE.updateBody({ name: "", message: "x", companyName: "Acme", snapshot: { stage: "rejected" } })).toMatch(/Dear Candidate,[\s\S]*What you can do next/);
});
test("the company's main signature signs the email; old single signatures work and are escaped", () => {
  expect(HE.companySignoff("Acme", { stage4: { bsignature: [{ text: "Best regards,\nHR <Team>" }, { text: "Second" }] } })).toContain("Best regards,<br/>HR &lt;Team&gt;");
  expect(HE.companySignoff("Acme", { stage4: { bsignature: "Old style" } })).toContain("Old style");
  expect(HE.companySignoff("Acme", {})).toMatch(/Hiring Team[\s\S]*Acme/);
});
test("phone interviews show the number and no meeting link", () => {
  const html = interviewEmailHtml({ name: "Asha", roundLabel: "HR round", round: "hr", companyName: "Acme", whenText: "Friday", phoneCall: true, phone: "98765 43210" });
  expect(html).toContain("Telephonic");
  expect(html).toContain("98765 43210");
  expect(html).not.toMatch(/Meeting link|camera/);
});
test("every email also goes out as readable plain text", async () => {
  process.env.BREVO_API_KEY = "test-key";
  await require("../utils/email").sendTransactionalEmail({ to: "a@x.in", subject: "S", html: wrapEmailTemplate("Hello & welcome", K.details("Facts", [["Score", "80%"]]), { cta: { label: "Go", url: "https://x.in" }, preheader: "hidden" }) });
  const { textContent } = axios.post.mock.calls[0][1];
  expect(textContent).toContain("Score: 80%");
  expect(textContent).toContain("https://x.in");
  expect(textContent).not.toMatch(/<|hidden/);
});
