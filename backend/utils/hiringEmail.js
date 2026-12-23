// Emails a candidate gets during a company's hiring rounds: who and which role it is about, where the application stands,
// what happens next, and the company's own signature. Used by notifyCandidate (utils/hiringFlow.js).
const mongoose = require("mongoose");
const K = require("./emailKit");
const logger = require("./logger");

const STATUS = {
  applied: "Application received", exam: "Assessment", technical: "Technical round", hr: "HR round", approval: "Final approval", offered: "Offer released", hold: "On hold", rejected: "Closed for this opening",
};

/** What the candidate can expect. Only things the platform really does are promised here. */
const NEXT = {
  exam: ["Open <strong>Hiring Rounds</strong> in your dashboard to see the assessment and its deadline.", "Use a laptop or desktop with a working camera and a stable internet connection."],
  technical: ["The interviewer will confirm the date, time and mode. You will get an email as soon as it is scheduled.", "Keep your resume and certificates ready, and revise the core topics of the role."],
  hr: ["The HR team will confirm the date, time and mode. You will get an email as soon as it is scheduled.", "Keep your current and expected salary, notice period and preferred shifts ready."],
  custom: ["The date, time and mode will be shared by email and in <strong>Hiring Rounds</strong>.", "Keep checking your dashboard for updates."],
  approval: ["The management team will review your scores and interview feedback.", "You will be informed by email as soon as a decision is made. No action is needed from you now."],
  offered: ["Open <strong>Hiring Rounds</strong> to see your offer and joining details.", "Keep your original identity, education and employment documents ready."],
  hold: ["No action is needed from you now. Your application and scores are saved.", "You will get an email as soon as the process starts again."],
  rejected: ["Your profile stays active, and you can apply for other openings on Talentera.", "Improving your verification score and certifications helps you stand out to employers."],
};

/** The company's main email signature (Onboarding - Team & Communication Setup), if they saved one. */
function signatureOf(company) {
  const st = (company && company.stage4) || {};
  const s = Array.isArray(st.bsignature) ? st.bsignature.find((x) => x && String(x.text || "").trim()) : { text: st.bsignature };
  const text = String((s && s.text) || "").trim().slice(0, 500);
  const logo = st.bsignaturelogo && st.bsignaturelogo.docUrl;
  return { text, logo: K.isUrl(logo) ? logo : "" };
}

function companySignoff(companyName, company) {
  const { text, logo } = signatureOf(company);
  if (!text) return K.signoff("Hiring Team", [companyName]);
  return `<div style="margin:20px 0 0;font-size:14px;line-height:1.6;color:#334155;">${K.esc(text).replace(/\r?\n/g, "<br/>")}${logo ? `<br/><img src="${K.esc(logo)}" alt="${K.esc(companyName)}" height="40" style="margin-top:10px;max-height:40px;border:0;"/>` : ""}</div>`;
}

/** Company and job facts for the email. Best effort: an email never fails because of them. */
async function hiringContext(app) {
  if (mongoose.connection.readyState !== 1) return {};
  try {
    const SD = require("./shortlistDetails");
    const Company = require("../models/Company"), Job = require("../models/Job");
    const [company, job] = await Promise.all([
      Company.findById(app.companyId).select(`${SD.COMPANY_SELECT} stage4.bsignature stage4.bsignaturelogo`).lean(),
      app.jobId ? Job.findOne({ jobId: app.jobId, companyId: app.companyId }).select("fields").lean() : null,
    ]);
    return { company, companyInfo: SD.companyDetails(company), role: SD.roleDetails(job ? job.fields : company && company.jobId === app.jobId ? company.stage9 : null, app.jobId) };
  } catch (err) { logger.warn(`Hiring email details skipped: ${err.message}`); return {}; }
}

/** The body of a status update. `snapshot` = { stage, roundName, code } taken when the update was made. */
function updateBody({ name, message, companyName, role, snapshot = {}, steps }) {
  const st = snapshot.stage;
  const next = steps || NEXT[st];
  return `${K.hello(name)}${K.para(K.esc(message))}${K.details("Application details", [
    ["Company", companyName], ["Position", role && role.title], ["Location", role && role.location], ["Candidate ID", snapshot.code],
    ["Current status", st === "custom" ? snapshot.roundName || "Interview round" : STATUS[st]], ["Updated on", snapshot.on],
  ])}${next ? K.steps(st === "rejected" ? "What you can do next" : "What happens next", next, { ordered: false }) : ""}${st === "rejected" ? K.para("We appreciate the time and effort you put into this process, and wish you success in your career.") : ""}`;
}

module.exports = { hiringContext, updateBody, companySignoff, signatureOf, STATUS };
