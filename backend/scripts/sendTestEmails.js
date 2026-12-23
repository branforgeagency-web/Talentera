/**
 * DEV ONLY: builds a sample of the main Talentera emails with the same code the site uses.
 *   node scripts/sendTestEmails.js                     only writes HTML previews to backend/tmp-email-previews/
 *   node scripts/sendTestEmails.js you@example.com     also sends each sample to that address
 * Uses BREVO_API_KEY / BREVO_SENDER_EMAIL from backend/.env. No database is needed.
 */
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const fs = require("fs");
const path = require("path");
const { sendTransactionalEmail, wrapEmailTemplate } = require("../utils/email");
const K = require("../utils/emailKit");
const H = require("../utils/hiringFlow");
const HE = require("../utils/hiringEmail");
const SD = require("../utils/shortlistDetails");
const { interviewEmailHtml } = require("../utils/interviewEmail");
const { buildOfferEmailHtml } = require("../utils/offerLetter");

const to = String(process.argv[2] || "").trim();
const app = require("../utils/appUrl").appUrl();
const name = "Priya Sharma", co = "MedAxis Healthcare Solutions";
const company = {
  companyName: co, stage1a: { legalname: `${co} Pvt Ltd`, opaddress: [{ branch: "Chennai", address: "24 Anna Salai, Teynampet, Chennai 600018" }], website: "https://medaxis.example.com" },
  stage2: { about: "MedAxis is a healthcare RCM company that provides medical coding, billing and AR services to hospitals and physician groups in the United States.", focusarea: "Medical Coding", yearest: "2012" },
  stage4: { bsignature: [{ text: `Best regards,\nTalent Acquisition Team\n${co} Pvt Ltd\ncareers@medaxis.example.com` }] },
};
const info = SD.companyDetails(company);
const role = SD.roleDetails({ roletitle: "Senior Medical Coder", department: "Coding", specialties: ["E/M", "ED Coding"], location: "Chennai", workmode: "On-site" }, "TLT-2026-1001");
const day = (n) => new Date(Date.now() + n * 86400000);
const snapshot = (stage) => ({ stage, code: "TLN-674037B1", on: H.formatIst(new Date(), { dateStyle: "medium" }) });
const rounds = { cta: { label: "Open Hiring Rounds", url: `${app}/login` }, signoffHtml: HE.companySignoff(co, company), footerNote: `You are receiving this email because you applied to ${co} through Talentera. This is an automated message, so please do not reply to it.` };
const update = (stage, message) => HE.updateBody({ name, message, companyName: co, role, snapshot: snapshot(stage) });
const invite = H.buildExamInviteEmail({ candidateName: name, companyName: co, examTitle: "Medical Coding Assessment", durationMin: 30, cutoffPct: 65, deadlineText: H.formatIst(day(5)), roleTitle: role.title, detailsHtml: "" });
const interview = (o) => interviewEmailHtml({ name, companyName: co, whenText: H.formatIst(day(3)), company: info, role, ...o });

const MAILS = [
  ["01 Verification code", "Your verification code", K.codeBody({ intro: "Use this code to verify your email address on Talentera.", value: "482913" })],
  ["02 Assessment invitation", invite.title, invite.emailHtml, rounds],
  ["03 Technical interview - video", `Technical interview scheduled - ${co}`, interview({ round: "technical", roundLabel: "Technical round", link: "https://meet.example.com/abc-defg" }), rounds],
  ["04 Technical interview - walk-in", `Technical interview scheduled - ${co}`, interview({ round: "technical", roundLabel: "Technical round", walkIn: true, address: "24 Anna Salai, Teynampet, Chennai 600018", code: "A1B2C3", documents: "Resume, photo ID, certificates" }), rounds],
  ["05 HR interview", `HR interview scheduled - ${co}`, interview({ round: "hr", roundLabel: "Standard HR round", link: "https://meet.example.com/hr", interviewer: "Meena R", durationMin: 30, intro: `Your <strong>HR interview</strong> with <strong>${co}</strong> is confirmed. Please be ready to talk about your experience, expected salary, notice period and preferred shifts.` }), rounds],
  ["06 Moved to the HR round", `Technical round complete - ${co}`, update("hr", "You cleared the technical round. The HR round is next - we'll be in touch shortly."), rounds],
  ["07 On hold", `Update from ${co}`, update("hold", "Your application is on hold for now. We'll update you as soon as there is movement."), rounds],
  ["08 Not selected", `Update on your ${co} application`, update("rejected", "Thank you for interviewing with us. After careful review of the technical round, we are not able to move your application forward for this opening. We will keep your profile for future openings."), rounds],
  ["09 Offer of employment", `Offer of Employment - ${role.title} at ${co}`, buildOfferEmailHtml({ name, companyName: co, role: role.title, ctc: 6.2, joinDate: day(30), probationMonths: 3, letterNo: "MED/OL/2026/4037B1", department: "Coding", workLocation: "Chennai", validTill: day(10) }), { ...rounds, signoffHtml: false }],
];

(async () => {
  const dir = path.join(__dirname, "..", "tmp-email-previews");
  fs.mkdirSync(dir, { recursive: true });
  for (const [label, title, body, opts] of MAILS) {
    const html = wrapEmailTemplate(K.esc(title), body, opts);
    fs.writeFileSync(path.join(dir, `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.html`), html);
    if (!to) { console.log(`PREVIEW ${label}`); continue; }
    const r = await sendTransactionalEmail({ to, toName: name, subject: `[TEST] ${title}`, html });
    console.log(`${r.sent ? "SENT   " : "FAILED "} ${label}${r.sent ? "" : ` (${r.reason})`}`);
  }
  console.log(`\nPreviews: ${dir}`);
})();
