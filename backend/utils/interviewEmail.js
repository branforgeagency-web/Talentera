// The "your interview is scheduled" email: interview details, how to prepare, instructions and a short company
// introduction. Used for the technical, HR and extra rounds. Only facts the employer entered are shown - a part
// with nothing on file is left out.
const { jobFamilies } = require("./jobFit");

const esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const isUrl = (v) => /^https?:\/\/\S+$/i.test(String(v || ""));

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

const box = (title, inner, { bg = "#F8FAFC", border = "#E2E8F0", color = "#0F172A" } = {}) =>
  `<div style="background:${bg};border:1px solid ${border};border-radius:10px;padding:14px 16px;margin:0 0 14px;"><div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:${color};margin-bottom:8px;">${title}</div>${inner}</div>`;
const list = (items) => `<ul style="margin:0;padding-left:18px;color:#334155;font-size:13.5px;line-height:1.65;">${items.map((x) => `<li>${x}</li>`).join("")}</ul>`;
const row = (k, v) => (v ? `<tr><td style="padding:4px 0;color:#475569;width:120px;vertical-align:top;">${k}</td><td style="padding:4px 0;font-weight:700;word-break:break-word;">${v}</td></tr>` : "");

/**
 * @param {object} o  name, roundLabel, round ("technical" | "hr" | "custom"), companyName, whenText, walkIn, address, link, code,
 *                    documents, instructions, company + role (utils/shortlistDetails.js), updated (details of an existing slot changed)
 */
function interviewEmailHtml(o) {
  const co = esc(o.companyName || "the employer");
  const label = esc(o.roundLabel || "Interview");
  const forRole = o.role && o.role.title ? ` for the <strong>${esc(o.role.title)}</strong> role` : "";
  const intro = o.updated
    ? `The details of your <strong>${label}</strong> with <strong>${co}</strong>${forRole} have changed. Please use the details below.`
    : `<strong>Congratulations!</strong> You have been shortlisted for the <strong>${label}</strong> with <strong>${co}</strong>${forRole}. Here is everything you need for the interview.`;

  const details = box("Interview details", `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:14px;color:#0F172A;">${[
    row("Round", label),
    row("Date &amp; time", o.whenText ? `${esc(o.whenText)} (IST)` : "To be confirmed. We will update you shortly."),
    row("Mode", o.walkIn ? "Direct Walk-in" : "Virtual (video call)"),
    o.walkIn ? row("Address", esc(o.address)) : row("Meeting link", isUrl(o.link) ? `<a href="${esc(o.link)}" style="color:#1D4ED8;">${esc(o.link)}</a>` : "Your interviewer will share the link in Hiring Rounds."),
    row("Check-in code", o.walkIn ? esc(o.code) : ""),
    row("Please bring", o.walkIn ? esc(o.documents) : ""),
  ].join("")}</table>`, { bg: "#EFF6FF", border: "#BFDBFE", color: "#1E40AF" });

  const topics = o.round === "technical" ? prepTopics(o.role) : [];
  const prep = topics.length ? box("Suggested topics to revise", list(topics.map(esc))) : "";

  const guide = o.walkIn
    ? ["Reach the venue 10 to 15 minutes early.", "Carry a photo ID and a printed copy of your resume.", "Dress in formal or neat business wear.", ...(o.code ? ["Show your check-in code at reception."] : [])]
    : ["Join 5 to 10 minutes early and test your camera and microphone.", "Use a laptop or desktop with a stable internet connection.", "Sit in a quiet, well-lit place with no background noise.", "Dress in formal or neat business wear, and keep a photo ID ready."];
  const own = String(o.instructions || "").trim();
  const guidelines = box("Important instructions", list([...guide, ...(own ? [`<strong>From ${co}:</strong> ${esc(own)}`] : [])]));

  const c = o.company || {};
  const about = shorten(c.about, 420);
  const facts = [c.focusArea, c.yearEstablished ? `Established ${c.yearEstablished}` : "", c.headquarters].filter(Boolean).map(esc).join(" &middot; ");
  const aboutBox = about || facts || isUrl(c.website)
    ? box(`About ${co}`, `${about ? `<p style="margin:0 0 6px;color:#334155;font-size:13.5px;line-height:1.6;">${esc(about)}</p>` : ""}${facts ? `<p style="margin:0;color:#64748B;font-size:12.5px;">${facts}</p>` : ""}${isUrl(c.website) ? `<p style="margin:6px 0 0;font-size:12.5px;"><a href="${esc(c.website)}" style="color:#1D4ED8;">${esc(c.website)}</a></p>` : ""}`)
    : "";

  return `<p style="margin:0 0 12px;">Dear ${esc(o.name || "Candidate")},</p><p style="margin:0 0 14px;">${intro}</p>${details}${prep}${guidelines}${aboutBox}
    <p style="margin:0 0 6px;">You can see these details any time under <strong>Hiring Rounds</strong> in your Talentera dashboard.${o.updated ? "" : " All the best!"}</p>`;
}

module.exports = { interviewEmailHtml, prepTopics };
