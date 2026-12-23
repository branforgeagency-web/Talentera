// The "your interview is scheduled" email: interview details, how to prepare, instructions and a short company
// introduction. Used for the technical, HR and extra rounds. Only facts the employer entered are shown - a part
// with nothing on file is left out.
const { jobFamilies } = require("./jobFit");

const { esc, isUrl, details: factTable, hello, para, steps } = require("./emailKit");

const TOPICS = {
  coding: ["ICD-10-CM and CPT / HCPCS code selection", "Modifiers and when to use them", "Reading a chart and supporting your code choice", "Coding guidelines and compliance (HIPAA)"],
  billing: ["The claim cycle, from charge entry to payment posting", "CMS-1500 and UB-04 claim forms", "Common claim rejections and how to correct them", "Reading an EOB / ERA"],
  ar: ["AR follow-up and claim status calls", "Common denial codes and next steps", "Appeals and timely filing limits", "Clear, polite phone communication"],
  eligibility: ["Insurance eligibility and benefits checks", "Prior authorisation steps", "Copay, coinsurance and deductible", "Medicare, Medicaid and commercial plans"],
};

/** Up to 6 short lines to revise: the job's own specialty first, then the basics of that line of work. */
function prepTopics(role) {
  if (!role) return [];
  const fams = jobFamilies({ department: role.department, specialty: role.specialty }, role.title);
  const own = role.specialty ? [`Your specialty for this role: ${role.specialty}`] : [];
  return [...own, ...fams.flatMap((f) => TOPICS[f] || [])].slice(0, 6);
}

const shorten = (text, max) => {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const stop = cut.lastIndexOf(". ");
  return stop > max * 0.5 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
};

const list = (title, items) => steps(title, items, { ordered: false });

/**
 * @param {object} o  name, roundLabel, round ("technical" | "hr" | "custom"), companyName, whenText, walkIn, address, link, code,
 *                    documents, instructions, company + role (utils/shortlistDetails.js), updated (details of an existing slot changed),
 *                    phoneCall + phone (telephonic interview), interviewer, durationMin, intro (replaces the first paragraph; may contain tags)
 */
function interviewEmailHtml(o) {
  const co = esc(o.companyName || "the employer");
  const label = esc(o.roundLabel || "Interview");
  const forRole = o.role && o.role.title ? ` for the <strong>${esc(o.role.title)}</strong> role` : "";
  const intro = o.intro || (o.updated
    ? `The details of your <strong>${label}</strong> with <strong>${co}</strong>${forRole} have changed. Please use the details below.`
    : `<strong>Congratulations!</strong> You have been shortlisted for the <strong>${label}</strong> with <strong>${co}</strong>${forRole}. Here is everything you need for the interview.`);

  const details = factTable("Interview details", [
    ["Company", o.companyName], ["Position", o.role && o.role.title], ["Round", o.roundLabel || "Interview"],
    ["Date & time", o.whenText ? `${o.whenText} (IST)` : "To be confirmed. We will update you shortly."],
    ["Duration", o.durationMin ? `About ${o.durationMin} minutes` : ""],
    ["Mode", o.phoneCall ? "Telephonic" : o.walkIn ? "Direct Walk-in" : "Virtual (video call)"],
    o.phoneCall ? ["We will call", o.phone || "Your registered mobile number"] : o.walkIn ? ["Address", o.address] : ["Meeting link", isUrl(o.link) ? o.link : "Your interviewer will share the link in Hiring Rounds."],
    ["Check-in code", o.walkIn ? o.code : ""],
    ["Please bring", o.walkIn ? o.documents : ""],
    ["Interviewer", o.interviewer],
  ]);

  const topics = o.round === "technical" ? prepTopics(o.role) : [];
  const prep = topics.length ? list("Suggested topics to revise", topics.map(esc)) : "";

  const guide = o.phoneCall
    ? ["Keep your phone charged and within network coverage at the interview time.", "Take the call in a quiet place, with your resume in front of you."]
    : o.walkIn
    ? ["Reach the venue 10 to 15 minutes early.", "Carry a photo ID and a printed copy of your resume.", "Dress in formal or neat business wear.", ...(o.code ? ["Show your check-in code at reception."] : [])]
    : ["Join 5 to 10 minutes early and test your camera and microphone.", "Use a laptop or desktop with a stable internet connection.", "Sit in a quiet, well-lit place with no background noise.", "Dress in formal or neat business wear, and keep a photo ID ready."];
  const own = String(o.instructions || "").trim();
  const guidelines = list("Important instructions", [...guide, ...(own ? [`<strong>From ${co}:</strong> ${esc(own)}`] : [])]);

  const c = o.company || {};
  const about = shorten(c.about, 420);
  const aboutBox = about || c.focusArea || isUrl(c.website)
    ? `${factTable(`About ${o.companyName || "the company"}`, [["Focus area", c.focusArea], ["Established", c.yearEstablished], ["Head office", c.headquarters], ["Website", isUrl(c.website) ? c.website : ""]])}${about ? para(esc(about)) : ""}`
    : "";

  return `${hello(o.name)}${para(intro)}${details}${prep}${guidelines}${aboutBox}${para(`You can see these details any time under <strong>Hiring Rounds</strong> in your Talentera dashboard. If you cannot attend at this time, please inform the company as early as possible.${o.updated ? "" : " We wish you all the best."}`)}`;
}

module.exports = { interviewEmailHtml, prepTopics };
