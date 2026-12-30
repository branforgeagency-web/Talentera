import { ONBOARDING_STAGES, stageDoneFields, stageTotalFields } from "../data/companyOnboardingStages.js";

const SOURCE = {
  talentera_outbound: "Talentera contacted your company, so our team fills in the basic details and you approve them.",
  in_person_pitch: "You registered with our team in a meeting. You gave the first details there and our team completes the rest.",
  inbound_ads: "You registered on our website. You gave the first details and our team completes the rest.",
};
const many = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** What the company's record holds: what Talentera fills in, and what only the company can give (with the reason we ask). */
export function companyRecord({ company = {}, users = [], limit = 0, tools = null, jobs = [] }) {
  const active = users.filter((u) => u.active !== false);
  const count = (r) => active.filter((u) => u.role === r).length;
  const connected = tools ? ["slackWebhookUrl", "atsWebhookUrl"].filter((k) => tools[k]).length : 0;
  const asked = tools ? (tools.toolsList || []).length : 0;
  const open = jobs.filter((j) => j.published);
  const applicants = jobs.reduce((s, j) => s + (Number(j.applicantsCount) || 0), 0);
  const stages = ONBOARDING_STAGES.map((s) => ({ id: s.id, name: s.name, done: stageDoneFields(s.id, company[`stage${s.id}`] || {}, company), total: stageTotalFields(s.id) }));
  const kyc = company.kycStatus === "verified" || Boolean(company.kycVerifiedAt);
  const gstin = company.stage8?.billingProfile?.gstin || company.stage1a?.gstin || "";
  const need = [
    { key: "info", name: "Complete and correct company information", why: "Candidates and our team can trust that the company is genuine.", now: kyc ? "Approved" : "Waiting for approval", done: kyc },
    { key: "users", name: "Number of users", why: "It decides how many logins your team can have.", now: `${users.length} of ${limit} logins used`, done: users.length > 0, goto: ["settings", "team"], button: "Manage logins" },
    { key: "team", name: "Team setup", why: "Each department gets its own login and sees only its own work.", now: [["hr_manager", "HR Manager"], ["training_manager", "Training Manager"], ["technical_admin", "Technical"], ["finance_admin", "Finance"]].map(([r, l]) => `${l}: ${count(r) || "none"}`).join(" · "), done: count("hr_manager") > 0, goto: ["settings", "team"], button: "Add a login" },
    { key: "panel", name: "Panel setup", why: "Candidates can be interviewed only when there are interviewers.", now: many(count("panel_member"), "panel member"), done: count("panel_member") > 0, goto: ["panel"], button: "See panel members" },
    { key: "tools", name: "Tools to connect", why: "Hiring updates reach the tools your team already uses. This one is optional.", now: connected ? `${many(connected, "tool")} connected` : asked ? `${many(asked, "tool")} requested` : "None yet", done: connected + asked > 0, optional: true, goto: ["tools"], button: "Open tools" },
    { key: "jobs", name: "Job details and hiring status", why: "Candidates see a real opening and where their application stands.", now: `${many(open.length, "open job")} · ${many(applicants, "applicant")}`, done: open.length > 0, goto: ["jobs"], button: "See job posts" },
    { key: "gst", name: "GST and billing details", why: "They are printed on every invoice from Talentera.", now: gstin ? `GSTIN ${gstin}` : "GSTIN missing", done: Boolean(gstin), goto: ["billing"], button: "Open billing" },
  ];
  return { stages, need, source: SOURCE[company.onboardingSource] || SOURCE.inbound_ads, ready: need.filter((n) => !n.optional && n.done).length, outOf: need.filter((n) => !n.optional).length };
}
