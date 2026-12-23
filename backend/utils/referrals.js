// Helpers for the Employee Referral program:
// capture, verification, status sync, offer-accept email, joining reward eligibility, and CSV import/export.

function escapeRegex(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeHtml(val) {
  return String(val == null ? "" : val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function csvCell(v) {
  const s = String(v == null ? "" : v);
  return `"${s.replace(/"/g, '""')}"`;
}

const REFERRAL_SOURCES = {
  talentera_employee: "Talentera Employee",
  rcm_company: "RCM Company Employee",
  rcm_academy: "RCM Academy",
  registered_candidate: "Already Registered Candidate",
};

function normalizeReferralSource(value) {
  const key = String(value || "").trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(REFERRAL_SOURCES, key)) return key;
  return "talentera_employee";
}

/**
 * Public/panel/HR safe summary of a candidate's referral.
 * Intentionally omits reward, employeeRef, emailSentAt, and internal audit fields.
 */
function sanitizeReferralSummary(referral) {
  if (!referral || !String(referral.employeeId || "").trim()) return null;
  const source = normalizeReferralSource(referral.source);
  return {
    source,
    sourceLabel: REFERRAL_SOURCES[source],
    employeeId: String(referral.employeeId || "").trim(),
    employeeName: String(referral.employeeName || "").trim(),
    relationship: String(referral.relationship || "").trim(),
    verified: Boolean(referral.verified),
    status: referral.status || "submitted",
  };
}

function normalizeReferralInput(body = {}) {
  const raw = body && typeof body.referral === "object" && body.referral !== null ? body.referral : {};
  const source = normalizeReferralSource(raw.source ?? body.referralSource ?? "talentera_employee");
  const employeeId = String(raw.employeeId ?? body.referralEmployeeId ?? "").trim();
  const employeeName = String(raw.employeeName ?? raw.name ?? body.referralEmployeeName ?? "").trim();
  const relationship = String(raw.relationship ?? body.referralRelationship ?? "").trim();
  const confirm = raw.confirm !== undefined ? Boolean(raw.confirm)
    : raw.confirmed !== undefined ? Boolean(raw.confirmed)
    : body.referralConfirm !== undefined ? Boolean(body.referralConfirm)
    : false;

  const hasInput = Boolean(employeeId || employeeName || relationship || confirm);
  if (!hasInput) return { hasInput: false };
  if (!employeeId) return { hasInput: true, error: "Enter the referring ID or referral code." };
  if (!confirm) return { hasInput: true, error: "Please confirm the referral declaration." };
  return { hasInput: true, source, employeeId, employeeName, relationship, confirm: true };
}

/**
 * Resolves a referral claim at apply time.
 * Enforces self-referral rejection, active Employee matching, and first-referral-wins.
 */
async function resolveReferralForApplication({ companyId, candidateEmail, input, priorReferralApp, Employee }) {
  if (!input || !input.hasInput) return { referral: null };
  if (input.error) return { error: input.error, statusCode: 400 };

  const candEmailNorm = String(candidateEmail || "").trim().toLowerCase();

  // First referral wins if the candidate already submitted a referral claim for this company.
  if (priorReferralApp && priorReferralApp.referral && String(priorReferralApp.referral.employeeId || "").trim()) {
    const first = priorReferralApp.referral;
    return {
      referral: {
        source: normalizeReferralSource(first.source),
        employeeId: first.employeeId,
        employeeName: first.employeeName || "",
        relationship: first.relationship || "",
        verified: Boolean(first.verified),
        employeeRef: first.employeeRef || null,
        status: "submitted",
        hiredAt: null,
        joinedAt: null,
        emailSentAt: null,
        reward: { status: "none", eligibleOn: null, paidAt: null, paidBy: "", note: "" },
      },
    };
  }

  const source = normalizeReferralSource(input.source);
  if (candEmailNorm && input.employeeId.trim().toLowerCase() === candEmailNorm) {
    return { error: "Self-referral is not allowed: candidate email matches the referrer ID.", statusCode: 400 };
  }

  let emp = null;
  if (source === "talentera_employee" && Employee && typeof Employee.findOne === "function") {
    emp = await Employee.findOne({
      companyId,
      employeeId: new RegExp(`^${escapeRegex(input.employeeId)}$`, "i"),
    });
  }

  const empEmailNorm = String((emp && emp.email) || "").trim().toLowerCase();
  if (candEmailNorm && empEmailNorm && candEmailNorm === empEmailNorm) {
    return { error: "Self-referral is not allowed: candidate email matches the employee email.", statusCode: 400 };
  }

  if (emp && emp.active !== false) {
    return {
      referral: {
        source,
        employeeId: emp.employeeId,
        employeeName: emp.name || input.employeeName,
        relationship: input.relationship,
        verified: true,
        employeeRef: emp._id || null,
        status: "submitted",
        hiredAt: null,
        joinedAt: null,
        emailSentAt: null,
        reward: { status: "none", eligibleOn: null, paidAt: null, paidBy: "", note: "" },
      },
    };
  }

  return {
    referral: {
      source,
      employeeId: input.employeeId,
      employeeName: input.employeeName,
      relationship: input.relationship,
      verified: false,
      employeeRef: null,
      status: "submitted",
      hiredAt: null,
      joinedAt: null,
      emailSentAt: null,
      reward: { status: "none", eligibleOn: null, paidAt: null, paidBy: "", note: "" },
    },
  };
}

/**
 * Updates referral status to "hired" on offer accept, and sends the congratulations email
 * at most once using the verified Employee record's email only.
 */
async function handleReferralOfferAccepted(app, { candName, roleTitle, companyName, Employee, sendTransactionalEmail, wrapEmailTemplate, logger }) {
  const ref = app && app.referral;
  if (!ref || !String(ref.employeeId || "").trim()) return;

  ref.status = "hired";
  if (!ref.hiredAt) ref.hiredAt = new Date();
  if (typeof app.markModified === "function") app.markModified("referral");

  if (!ref.verified || ref.emailSentAt) {
    if (typeof app.save === "function") await app.save();
    return;
  }

  let emp = null;
  if (Employee) {
    if (ref.employeeRef && typeof Employee.findById === "function") {
      emp = await Employee.findById(ref.employeeRef);
    }
    if (!emp && typeof Employee.findOne === "function") {
      emp = await Employee.findOne({
        companyId: app.companyId,
        employeeId: new RegExp(`^${escapeRegex(ref.employeeId)}$`, "i"),
      });
    }
  }

  const empEmail = String((emp && emp.email) || "").trim();
  if (!emp || !empEmail) {
    if (typeof app.save === "function") await app.save();
    return;
  }

  const role = roleTitle || "the role";
  const candidateLabel = candName || "your referred candidate";
  const subject = `Your referral ${candidateLabel} has been hired for ${role}.`;
  const hSubject = escapeHtml(subject);
  const hCo = escapeHtml(companyName || "your company");
  const K = require("./emailKit");
  const bodyHtml = `${K.hello(emp.name || ref.employeeName, "Team member")}${K.para(`<strong>${hSubject}</strong>`)}${K.para(`Thank you for referring great talent to ${hCo}.`)}${K.details("Referral details", [["Candidate", candName], ["Position", roleTitle], ["Company", companyName], ["Your employee ID", ref.employeeId]])}${K.steps("What happens next", ["The HR and Admin team will track the candidate's onboarding.", "They will also track your referral reward eligibility in the portal."], { ordered: false })}`;
  const html = wrapEmailTemplate ? wrapEmailTemplate(hSubject, bodyHtml) : bodyHtml;

  try {
    await sendTransactionalEmail({
      to: empEmail,
      toName: emp.name || ref.employeeName || "Employee",
      subject,
      html,
    });
    ref.emailSentAt = new Date();
    if (typeof app.markModified === "function") app.markModified("referral");
    if (typeof app.save === "function") await app.save();
  } catch (err) {
    if (logger && typeof logger.warn === "function") {
      logger.warn(`Referral hired email failed for ${empEmail}: ${err.message}`);
    }
    // Leave emailSentAt empty so it can be retried; save the "hired" status cleanly.
    if (typeof app.save === "function") {
      try { await app.save(); } catch (_) { /* best effort */ }
    }
  }
}

/**
 * Sets referral joinedAt and computes reward.eligibleOn from rewardWaitDays when a candidate joins.
 */
async function applyReferralJoining(app, { joinDate, rewardWaitDays, Employee }) {
  const ref = app && app.referral;
  if (!ref || !String(ref.employeeId || "").trim()) return;

  const parsedWait = Number(rewardWaitDays);
  const waitDays = Number.isFinite(parsedWait) && parsedWait >= 0 ? Math.round(parsedWait) : 90;
  const joinedAt = joinDate ? new Date(joinDate) : new Date();
  const baseDate = Number.isNaN(joinedAt.getTime()) ? new Date() : joinedAt;
  const eligibleOn = new Date(baseDate.getTime() + waitDays * 86400000);

  ref.status = "joined";
  ref.joinedAt = baseDate;
  if (!ref.reward || typeof ref.reward !== "object") ref.reward = {};
  if (!ref.reward.status) ref.reward.status = "none";
  ref.reward.eligibleOn = eligibleOn;

  if (ref.verified && ref.reward.status === "none" && eligibleOn <= new Date()) {
    let empActive = true;
    if (Employee && ref.employeeRef && typeof Employee.findById === "function") {
      const emp = await Employee.findById(ref.employeeRef);
      empActive = Boolean(emp && emp.active !== false);
    }
    if (empActive) ref.reward.status = "eligible";
  }
  if (typeof app.markModified === "function") app.markModified("referral");
}

/**
 * On-read eligibility promotion: once eligibleOn has passed and the employee is still active,
 * promote reward.status from "none" to "eligible".
 */
async function syncReferralEligibility(apps, Employee) {
  const now = new Date();
  const due = (apps || []).filter((a) => {
    const r = a && a.referral;
    return r && r.verified && r.status === "joined" && (r.reward?.status || "none") === "none" && r.reward?.eligibleOn && new Date(r.reward.eligibleOn) <= now;
  });
  if (!due.length) return;

  const refIds = [...new Set(due.map((a) => a.referral.employeeRef).filter(Boolean).map(String))];
  const activeMap = new Map();
  if (Employee && refIds.length && typeof Employee.find === "function") {
    const emps = await Employee.find({ _id: { $in: refIds } });
    (emps || []).forEach((e) => activeMap.set(String(e._id), e.active !== false));
  }

  for (const app of due) {
    const refId = app.referral.employeeRef ? String(app.referral.employeeRef) : "";
    const isActive = refId ? activeMap.get(refId) === true : true;
    if (!isActive) continue;
    if (!app.referral.reward) app.referral.reward = {};
    app.referral.reward.status = "eligible";
    if (typeof app.markModified === "function") app.markModified("referral");
    if (typeof app.save === "function") {
      try { await app.save(); } catch (_) { /* best effort */ }
    }
  }
}

function parseCsvRows(text) {
  const rows = [];
  let row = [], cell = "", inQ = false;
  const s = String(text || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cell += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

function parseEmployeeCsv(text) {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return { error: "CSV must include a header row and at least one employee row." };
  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, ""));
  const idxOf = (...names) => head.findIndex((h) => names.some((n) => h === n || h.includes(n)));
  const iId = idxOf("employeeid", "empid", "id");
  const iName = idxOf("name", "employeename", "fullname");
  const iEmail = idxOf("email", "workemail", "mail");
  const iDept = idxOf("department", "dept", "team");
  if (iId < 0 || iName < 0) {
    return { error: "CSV header must contain employeeId and name columns (optional: email, department)." };
  }
  const items = [];
  const errors = [];
  const seen = new Set();
  let skipped = 0;
  rows.slice(1).forEach((r, idx) => {
    const rowNum = idx + 2;
    const employeeId = String(r[iId] || "").trim();
    const name = String(r[iName] || "").trim();
    const email = iEmail >= 0 ? String(r[iEmail] || "").trim().toLowerCase() : "";
    const department = iDept >= 0 ? String(r[iDept] || "").trim() : "";
    if (!employeeId || !name) {
      errors.push({ row: rowNum, reason: "Missing employeeId or name" });
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push({ row: rowNum, employeeId, reason: "Invalid email format" });
      return;
    }
    const key = employeeId.toLowerCase();
    if (seen.has(key)) {
      skipped += 1;
      return;
    }
    seen.add(key);
    items.push({ employeeId, name, email, department });
  });
  return { items, skipped, errors };
}

module.exports = {
  REFERRAL_SOURCES,
  normalizeReferralSource,
  escapeRegex,
  escapeHtml,
  csvCell,
  sanitizeReferralSummary,
  normalizeReferralInput,
  resolveReferralForApplication,
  handleReferralOfferAccepted,
  applyReferralJoining,
  syncReferralEligibility,
  parseEmployeeCsv,
};
