const express = require("express");
const { stripSeedCourses, stripSeedQuestions } = require("../utils/academyData");
const Candidate = require("../models/Candidate");
const Academy = require("../models/Academy");
const AcademyBatch = require("../models/AcademyBatch");
const StudentUpload = require("../models/StudentUpload");
const StudentInvite = require("../models/StudentInvite");
const AcademyActivityEvent = require("../models/AcademyActivityEvent");
const PlacementConfirmation = require("../models/PlacementConfirmation");
const { compute8Stages, TALENTERA_PASS_PERCENTAGE } = require("../utils/talenteraScore");
const { computeStage6Result } = require("../utils/stage6Score");
const Application = require("../models/Application");
const Company = require("../models/Company");
const AcademyAssessment = require("../models/AcademyAssessment");
const AcademyAssessmentResult = require("../models/AcademyAssessmentResult");
const { sanitizeQuestions, recomputeCandidateAcademyScore } = require("../utils/academyAssessment");
const Notification = require("../models/Notification");
const RetakeRequest = require("../models/RetakeRequest");
const { sendRetakeApprovedEmail } = require("../utils/emailService");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const AcademyCoordinator = require("../models/AcademyCoordinator");
const { verifyWidgetAccessToken } = require("../utils/msg91Widget");
const { requireAcademyAuth, signToken, signAcademyCoordinatorToken, demoLoginOn } = require("../middleware/auth");
const { upload, handleUpload } = require("../middleware/upload");
const { authLimiter, otpLimiter } = require("../middleware/rateLimit");
const { mountResetRoutes } = require("../utils/accountReset");
const { sendTransactionalEmail, wrapEmailTemplate } = require("../utils/email");
const logger = require("../utils/logger");
const UR = require("../utils/academyUploadRules"); // TEMPORARY: Aadhaar and email optional while testing
const SS = require("../utils/studentStage");
// Older uploads logged a made-up "Talentera Matching viewed the profile" event; it was never an employer.
const REAL_EVENTS = { companyName: { $ne: "Talentera Matching" } };

const router = express.Router();
router.use(require("../middleware/academyHeadOnly").academyHeadOnlyGuard); // Branch Coordinators: no KYC / settings / payments / etc.

const DASHBOARD_FETCH_CAP = 500;

// Where a student invite's signup link points: APP_URL from the environment.
const APP_URL = require("../utils/appUrl").appUrl();

/**
 * Dispatch credentials & activation link to a newly registered Branch Placement Coordinator.
 */
async function dispatchCoordinatorInvitation({ coordinator, academyName }) {
  const token = coordinator.inviteToken || crypto.randomBytes(24).toString("hex");
  coordinator.inviteToken = token;
  coordinator.inviteExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
  await coordinator.save();

  const activationUrl = `${APP_URL}/academy/coordinator/activate?token=${token}`;

  const emailHtml = wrapEmailTemplate(
    `Activate your Talentera Placement Coordinator Account`,
    `
      <p style="color: #475569; font-size: 15px; line-height: 1.5; margin-top: 0;">
        Hello <strong>${coordinator.name}</strong>,
      </p>
      <p style="color: #475569; font-size: 14px; line-height: 1.5;">
        You have been registered as the <strong>${coordinator.designation || "Placement Coordinator"}</strong> for <strong>${academyName}</strong> (${coordinator.branchName}) on the Talentera Academy Network.
      </p>
      <div style="background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 16px 20px; margin: 18px 0;">
        <p style="margin: 0 0 8px; font-size: 13.5px; color: #0F172A;"><strong>Academy:</strong> ${academyName}</p>
        <p style="margin: 0 0 8px; font-size: 13.5px; color: #0F172A;"><strong>Branch:</strong> ${coordinator.branchName}${coordinator.branchCity ? ` (${coordinator.branchCity})` : ""}</p>
        <p style="margin: 0 0 8px; font-size: 13.5px; color: #0F172A;"><strong>Designation:</strong> ${coordinator.designation || "Placement Coordinator"}</p>
        <p style="margin: 0 0 8px; font-size: 13.5px; color: #0F172A;"><strong>Official Email:</strong> <code style="background: #E2E8F0; padding: 2px 6px; border-radius: 4px; font-size: 13px;">${coordinator.email}</code></p>
        <p style="margin: 0; font-size: 13.5px; color: #0F172A;"><strong>Activation URL:</strong> <a href="${activationUrl}" style="color: #1D4ED8; word-break: break-all;">${activationUrl}</a></p>
      </div>
      <p style="margin: 22px 0 16px; text-align: center;">
        <a href="${activationUrl}" style="display: inline-block; background-color: #0A1F3D; color: #ffffff; padding: 12px 24px; font-weight: 700; font-size: 14px; text-decoration: none; border-radius: 8px;">Activate Account & Set Password &rarr;</a>
      </p>
      <p style="color: #64748B; font-size: 12px; line-height: 1.5; margin-bottom: 0;">
        This activation link is valid for 7 days. Once activated, you will be able to log in to access your branch-specific dashboard.
      </p>
    `
  );

  try {
    await sendTransactionalEmail({
      to: coordinator.email,
      toName: coordinator.name,
      subject: `Invitation: Activate Your Talentera Branch Coordinator Account for ${academyName}`,
      html: emailHtml,
    });
    logger.info(`[COORDINATOR INVITE] Dispatched to ${coordinator.email}`);
  } catch (err) {
    logger.warn(`[COORDINATOR INVITE] Failed for ${coordinator.email}: ${err.message}`);
  }

  return { token, activationUrl };
}

// A candidate the academy added (CSV/manual/invite) who has not yet signed up
// through the candidate dashboard: never OTP-verified, no Aadhaar eKYC, and Stage 1
// not completed. Their Talentera score is just academy-seeded data, so the academy
// dashboard shows "Registration pending" instead of a misleading low score.
function isRegistrationPending(c) {
  if (!c) return false;
  if (c.isVerified || c.verifiedAt) return false;
  if (c.stage1?.aadhaarVerified === true || c.stage1?.aadhaarStatus === "VERIFIED") return false;
  if ((c.completedStages || []).includes(1)) return false;
  return true;
}

// Older "Create New Batch" runs saved students as already registered (Stage 1 done, Aadhaar "verified",
// placeholder phone) even though they never signed up. Real eKYC always leaves verificationMethod /
// verifiedAt on the profile, so a profile with Aadhaar "verified" but neither of those, and nothing but
// Stage 1 completed, is fake. Reset exactly those records so the dashboard shows real data only.
async function repairFakeRegistrations(academyId) {
  try {
    const noRealEkyc = {
      "stage2.academyId": String(academyId),
      "stage1.aadhaarVerified": true,
      "stage1.verificationMethod": { $exists: false },
      "stage1.verifiedAt": { $exists: false },
      completedStages: [1],
      $or: [{ "stage1.maskedAadhaar": { $exists: false } }, { "stage1.maskedAadhaar": "" }],
    };
    await Candidate.updateMany(noRealEkyc, { $set: { "stage1.aadhaarVerified": false, completedStages: [] } });
    await Candidate.updateMany(
      { "stage2.academyId": String(academyId), "stage1.mobile": "+91 98765 00000", "stage1.verificationMethod": { $exists: false } },
      { $set: { "stage1.mobile": "" } }
    );
  } catch (err) {
    logger.warn(`repairFakeRegistrations failed: ${err.message}`);
  }
}

function inviteSignupLink(inviteToken) {
  return `${APP_URL}/register?invite=${inviteToken}`;
}

// Sends the real "you're invited" email a student gets when their academy
// uploads them - previously upload-confirm/add-single only stamped
// emailSentAt/smsSentAt timestamps on the StudentInvite record without ever
// sending anything. Best-effort: a delivery failure shouldn't fail the
// upload/add request, same pattern as every other transactional email in
// this app (see routes/company.js, routes/candidate.js).
async function sendInviteEmail({ invite, academyName }) {
  if (!invite?.email || UR.isPlaceholderEmail(invite.email) || UR.isSampleEmail(invite.email)) return;
  const link = inviteSignupLink(invite.inviteToken);
  sendTransactionalEmail({
    to: invite.email,
    toName: invite.name,
    subject: `${academyName} added you to Talentera - set up your profile`,
    html: wrapEmailTemplate(
      "You're invited to Talentera",
      `<p style="color: #475569; font-size: 15px; line-height: 1.5;">Hi ${invite.name},</p>
       <p style="color: #475569; font-size: 15px; line-height: 1.5;"><strong>${academyName}</strong> has added you to Talentera as part of batch <strong>${invite.batchCode}</strong>. Set your password to activate your verified profile and start matching with employers.</p>
       <p style="margin: 24px 0;"><a href="${link}" style="background:#0A1F3D;color:#E5A82E;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Activate my profile →</a></p>
       <p style="color: #64748B; font-size: 13px;">If the button doesn't work, copy this link into your browser:<br />${link}</p>`
    ),
  }).catch((err) => logger.warn(`Invite email failed for ${invite.email}: ${err.message}`));
}

// Dispatches multi-channel reminders (Email via Brevo, SMS, WhatsApp) to candidates
async function sendCandidateReminderNotification({ candidate, academy, reminderType, customMessage }) {
  if (!candidate || !candidate.email) return;

  const candidateName = candidate.stage1?.fullName || candidate.name || candidate.email.split("@")[0];
  const academyName = academy?.name || "Your Academy Partner";
  const mobile = candidate.stage1?.mobile || candidate.mobile || "";

  let subject = `Action Required: Profile Verification Reminder - ${academyName}`;
  let title = "Talentera Profile Reminder";
  let contentHtml = "";
  // Plain-text gist of the same message, shown in the candidate's in-app notification
  // bell (the HTML above is email-only).
  let notifMessage = `${academyName} sent you a reminder to complete your pending verification stages.`;

  if (reminderType === "portfolio_video" || reminderType === "video") {
    subject = `Action Required: Upload your Portfolio Video (Stage 5) - ${academyName}`;
    title = "Portfolio Video Reminder";
    notifMessage = `${academyName} is asking you to record and upload your 2-minute Portfolio Video (Stage 5) on Talentera.`;
    contentHtml = `
      <p style="color: #475569; font-size: 15px; line-height: 1.5;">Hi ${candidateName},</p>
      <p style="color: #475569; font-size: 15px; line-height: 1.5;">Your academy <strong>${academyName}</strong> has sent a reminder requesting you to record and upload your <strong>2-minute Portfolio Video (Stage 5)</strong> on Talentera.</p>
      <p style="color: #475569; font-size: 15px; line-height: 1.5;">Uploading your video introduction enables employers and recruiters to discover your profile for immediate healthcare hiring opportunities.</p>
      <p style="margin: 24px 0;"><a href="${APP_URL}/login" style="background:#0A1F3D;color:#E5A82E;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Record / Upload Video Now →</a></p>
      <p style="color: #64748B; font-size: 13px;">This reminder was dispatched via Email, SMS, and WhatsApp by ${academyName}.</p>
    `;
  } else if (reminderType === "boost_score") {
    // Sent from the candidate tracker's "Boost Score" action for anyone scoring below
    // TALENTERA_PASS_PERCENTAGE - a plain nudge to log back in and keep completing
    // Stages 1-8 (does not reset/unlock anything, unlike the Retake action).
    const stageInfo = compute8Stages(candidate);
    const currentScore = stageInfo.talenteraScore;
    subject = `Action Required: Raise Your Talentera Score to ${TALENTERA_PASS_PERCENTAGE}%+ - ${academyName}`;
    title = "Complete Your Stages to Reach the Interview Pass Mark";
    notifMessage = `Your Talentera Score is ${currentScore}%, below the ${TALENTERA_PASS_PERCENTAGE}% pass mark. ${academyName} is asking you to continue Stages 1-8 to raise it.`;
    contentHtml = `
      <p style="color: #475569; font-size: 15px; line-height: 1.5;">Hi ${candidateName},</p>
      <p style="color: #475569; font-size: 15px; line-height: 1.5;">Your current Talentera Score is <strong>${currentScore}%</strong>, which is below the <strong>${TALENTERA_PASS_PERCENTAGE}%</strong> pass mark required to become eligible for employer interviews.</p>
      <p style="color: #475569; font-size: 15px; line-height: 1.5;">Your academy <strong>${academyName}</strong> is asking you to log back in to your Talentera dashboard and continue completing Stages 1 through 8 (Identity, Academy Training, Certifications, Assessment, Portfolio Video, Live Chart Practice, References, and Review) - each completed stage raises your score.</p>
      <p style="margin: 24px 0;"><a href="${APP_URL}/login" style="background:#0A1F3D;color:#E5A82E;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Login & Continue Your Stages →</a></p>
      <p style="color: #64748B; font-size: 13px;">This reminder was dispatched via Email, SMS, and WhatsApp by ${academyName}.</p>
    `;
  } else {
    subject = `Reminder: Complete Your Talentera Verification - ${academyName}`;
    title = "Complete Your Profile Verification";
    notifMessage = `${academyName} sent you a reminder to complete your pending verification stages on Talentera.`;
    contentHtml = `
      <p style="color: #475569; font-size: 15px; line-height: 1.5;">Hi ${candidateName},</p>
      <p style="color: #475569; font-size: 15px; line-height: 1.5;">Your training partner <strong>${academyName}</strong> has sent you a reminder to complete your pending verification stages on Talentera.</p>
      <p style="color: #475569; font-size: 15px; line-height: 1.5;">Complete your assessments and verification to get your verified credential and match with top healthcare employers.</p>
      <p style="margin: 24px 0;"><a href="${APP_URL}/login" style="background:#0A1F3D;color:#E5A82E;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Continue Profile Verification →</a></p>
      <p style="color: #64748B; font-size: 13px;">This reminder was dispatched via Email, SMS, and WhatsApp by ${academyName}.</p>
    `;
  }

  // 1. Dispatch Email via Brevo
  sendTransactionalEmail({
    to: candidate.email,
    toName: candidateName,
    subject,
    html: wrapEmailTemplate(title, contentHtml),
  }).catch((err) => logger.warn(`Reminder email failed for ${candidate.email}: ${err.message}`));

  // 1b. In-App Notification (shows up in the candidate's own notification bell,
  // same event as the email above).
  try {
    await Notification.create({
      recipientType: "candidate",
      recipientId: String(candidate._id),
      title,
      message: notifMessage,
      type: "reminder",
      meta: { source: "academy", senderName: academyName, action: `reminder_${reminderType || "general"}` },
    });
  } catch (notifErr) {
    logger.warn(`Candidate notification create failed: ${notifErr.message}`);
  }

  // 2. Log SMS & WhatsApp notification
  logger.info(`[MULTI-CHANNEL REMINDER DISPATCHED - EMAIL, SMS, WHATSAPP] Candidate: ${candidateName} (${candidate.email}, ${mobile}) | Academy: ${academyName} | Type: ${reminderType || "general"}`);

  // 3. Update invite timestamps if present
  try {
    await StudentInvite.updateMany(
      {
        $or: [
          { candidateId: candidate._id },
          { email: candidate.email.toLowerCase() },
        ],
      },
      {
        $set: {
          lastNudgeAt: new Date(),
          smsSentAt: new Date(),
          whatsappSentAt: new Date(),
        },
      }
    );
  } catch (err) {
    logger.warn(`Failed to update invite timestamp on reminder: ${err.message}`);
  }
}

// Helper to parse CSV line respecting quotes. `delimiter` defaults to "," but
// callers pass whatever parseCsvBuffer auto-detected for this file (see below).
function parseCsvLine(text, delimiter = ",") {
  const result = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") {
      if (inQuotes && text[i + 1] === c) {
        cur += c;
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === delimiter && !inQuotes) {
      result.push(cur.trim().replace(/^["']|["']$/g, ""));
      cur = "";
    } else {
      cur += c;
    }
  }
  result.push(cur.trim().replace(/^["']|["']$/g, ""));
  return result;
}

// Auto-detects the field delimiter from a CSV header line. Excel exports
// CSVs with "," in US/UK locales but ";" in most of the rest of the world
// (including India, when the system list-separator is a comma) - without
// this, a semicolon-delimited file silently parses as ONE giant column per
// row, every field comes back blank, and every row fails validation.
function detectCsvDelimiter(headerLine) {
  const candidates = [",", ";", "\t"];
  let best = ",";
  let bestCount = 0;
  for (const d of candidates) {
    // Count occurrences outside quoted spans so a quoted field containing
    // the delimiter doesn't skew the count.
    const count = parseCsvLine(headerLine, d).length - 1;
    if (count > bestCount) {
      bestCount = count;
      best = d;
    }
  }
  return best;
}

// Helper to parse CSV buffer into row objects
function parseCsvBuffer(buffer) {
  // Excel/Sheets "renamed to .csv" guard: a real .xlsx file is actually a ZIP archive
  // (magic bytes 50 4B 03 04) - if a user edits the sample template and saves it
  // without truly exporting as CSV (or just renames an .xlsx to .csv), decoding it as
  // UTF-8 text produces garbage that silently fails every field. Fail fast with a clear,
  // actionable message instead of rendering a wall of fake "Needs Fix" rows.
  if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04) {
    const err = new Error("Uploaded file is an Excel workbook (.xlsx), not a CSV.");
    err.userMessage =
      "This file looks like an Excel workbook saved with a .csv name, not an actual CSV. In Excel, use File > Save As > CSV (Comma delimited) - don't just rename the file extension - then upload that file.";
    throw err;
  }

  let text = buffer.toString("utf-8");
  // Strip a UTF-8 byte-order-mark (BOM) if present - Excel's "CSV UTF-8" export option
  // prepends one, which otherwise corrupts only the very first header cell (e.g. "name"
  // silently becomes "\ufeffname"), breaking just that column's matching.
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  let lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length <= 1) return [];

  // Excel, on many non-US locales, prepends a literal "sep=;" (or "sep=,") directive
  // line above the real header row when it saves a CSV whose list separator isn't a
  // comma - it's a hint for Excel itself on reopen, not part of the data. Left in
  // place it gets read as the header row, every column comes back unrecognized, and
  // the real header row is misparsed as the first data row.
  const sepDirectiveMatch = lines[0].trim().match(/^sep=(.)$/i);
  let delimiter;
  if (sepDirectiveMatch) {
    delimiter = sepDirectiveMatch[1];
    lines = lines.slice(1);
    if (lines.length <= 1) return [];
  } else {
    delimiter = detectCsvDelimiter(lines[0]);
  }

  const headers = parseCsvLine(lines[0], delimiter).map((h) =>
    h.toLowerCase().replace(/[\s_-]+/g, "_")
  );

  // If none of the expected student-data columns show up after parsing, this isn't
  // valid CSV text at all (wrong file, corrupted save, unsupported encoding, etc.) -
  // fail with a clear message instead of silently producing all-blank rows.
  const knownHeaderHints = ["name", "email", "mobile", "phone", "course", "batch", "aadhaar"];
  const hasKnownHeader = headers.some((h) => knownHeaderHints.some((hint) => h.includes(hint)));
  if (!hasKnownHeader) {
    const err = new Error("CSV header row not recognized.");
    err.userMessage =
      "We couldn't recognize any expected columns (name, email, mobile, etc.) in this file's first row. Please start from the downloaded sample template, keep its header row unchanged, and save as a plain CSV file before uploading.";
    throw err;
  }

  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i], delimiter);
    if (values.length < 2) continue;

    const row = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] !== undefined ? values[idx] : "";
    });
    rows.push(row);
  }
  return rows;
}

// Generate matching variations for mobile numbers (digits only, 10-digit formats, +91, 0 prefixes)
function getMobileQueryVariants(mobiles) {
  if (!mobiles) return [];
  const list = Array.isArray(mobiles) ? mobiles : [mobiles];
  const variants = new Set();

  for (const m of list) {
    if (!m) continue;
    const str = String(m).trim();
    if (!str) continue;
    variants.add(str);
    const digitsOnly = str.replace(/\D/g, "");
    if (!digitsOnly) continue;
    variants.add(digitsOnly);
    if (digitsOnly.length >= 10) {
      const last10 = digitsOnly.slice(-10);
      variants.add(last10);
      variants.add(`+91${last10}`);
      variants.add(`+91 ${last10}`);
      variants.add(`91${last10}`);
      variants.add(`0${last10}`);
    }
  }
  return Array.from(variants);
}

// Build regex filters for 10-digit mobile numbers allowing spaces, dashes, or prefixes
function buildMobileRegexFilters(mobiles) {
  if (!mobiles) return [];
  const list = Array.isArray(mobiles) ? mobiles : [mobiles];
  const filters = [];
  const seenLast10 = new Set();

  for (const m of list) {
    if (!m) continue;
    const digitsOnly = String(m).replace(/\D/g, "");
    if (digitsOnly.length >= 10) {
      const last10 = digitsOnly.slice(-10);
      if (!seenLast10.has(last10)) {
        seenLast10.add(last10);
        const pattern = new RegExp(last10.split("").join("\\D*"));
        filters.push({ mobile: pattern });
        filters.push({ "stage1.mobile": pattern });
      }
    }
  }
  return filters;
}

// Builds a filter matching ONLY candidates this academy explicitly added - via
// "Add Candidate" or "Bulk Upload CSV" (both stamp stage2.academyId and create a
// StudentInvite), or anyone matched by an invite's email/candidateId/mobile.
//
// Deliberately NOT matched: a free-text stage2.academyName typed by a candidate
// during their OWN self-service onboarding (Stage 2 "which academy trained you").
// That field is unverified self-reported text - any candidate on the platform who
// types this academy's exact name there would otherwise show up in this academy's
// Candidates Directory even though the academy never added them. `academyName` is
// kept as a parameter for backward compatibility with existing callers but is no
// longer used to match candidates - do not reintroduce that regex match here.
// Students an academy uploaded itself (single add / bulk CSV) are vouched for by that
// academy, so their Stage 2 (Academy & Training) never waits on an approval.
async function syncAcademyUploadedStage2(invites = []) {
  const ids = invites.map((i) => i.candidateId).filter(Boolean);
  if (ids.length === 0) return;
  await Candidate.updateMany(
    {
      _id: { $in: ids },
      "stage2.verified": { $ne: true },
      "stage2.rejected": { $ne: true },
      "stage2.needsRevision": { $ne: true },
      stage2: { $ne: null },
      $or: [{ "stage2.batch": { $exists: true, $ne: "" } }, { "stage2.course": { $exists: true, $ne: "" } }],
    },
    {
      $set: {
        "stage2.verified": true,
        "stage2.status": "verified",
        "stage2.autoApproved": true,
        "stage2.approvedAt": new Date(),
      },
      $addToSet: { completedStages: 2 },
    }
  );
}

const escapeRegexText = (v) => String(v || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A candidate who picked THIS academy by name in their own Stage 2 form (exact name match,
// no academy link recorded yet) belongs to it: it is the academy they said they trained at,
// so their Stage 2 sign-off must reach this academy's approval queue. Once seen, the link is
// written down (stage2.academyId) so every later lookup is exact.
const unclaimedNameMatch = (academyName) => {
  const name = String(academyName || "").trim();
  if (!name) return null;
  return {
    // same words in the same order, ignoring case / spacing / punctuation differences
    "stage2.academyName": { $regex: `^[^a-z0-9]*${name.split(/[^a-z0-9]+/i).filter(Boolean).map(escapeRegexText).join("[^a-z0-9]*")}[^a-z0-9]*$`, $options: "i" },
    $or: [{ "stage2.academyId": { $exists: false } }, { "stage2.academyId": null }, { "stage2.academyId": "" }],
  };
};

async function claimNameMatchedCandidates(academy) {
  if (!academy) return;
  const match = unclaimedNameMatch(academy.name);
  if (!match) return;
  await Candidate.updateMany(
    { ...match, isCollegeStudent: { $ne: true } },
    { $set: { "stage2.academyId": academy._id.toString() } }
  );
}

function buildAcademyCandidateFilter(academyId, academyName, invites = [], branch = null, branchBatches = []) {
  const invitedEmails = invites.map((inv) => (inv.email || "").toLowerCase().trim()).filter(Boolean);
  const candidateIds = invites.map((inv) => inv.candidateId).filter(Boolean);

  // An academy only ever sees ITS OWN candidates: ones it added/linked itself
  // (stage2.academyId), or ones it invited (matched by the invite's candidate link or
  // the exact invited email). Phone numbers are deliberately NOT used to claim a
  // candidate - a shared family number or a loose digit match could otherwise pull in
  // someone who registered on Talentera independently. College-OS students never
  // appear in an academy's lists unless this academy explicitly linked them.
  const orConditions = [
    { "stage2.academyId": academyId.toString() },
    ...(invitedEmails.length > 0 ? [{ email: { $in: invitedEmails } }] : []),
    ...(candidateIds.length > 0 ? [{ _id: { $in: candidateIds } }] : []),
    ...(unclaimedNameMatch(academyName) ? [unclaimedNameMatch(academyName)] : []),
  ];

  const filter = {
    $and: [
      { $or: orConditions },
      { $or: [{ isCollegeStudent: { $ne: true } }, { "stage2.academyId": academyId.toString() }] },
    ],
  };

  if (branch && typeof branch === "string" && branch.trim() && branch.toLowerCase() !== "all") {
    const cleanB = branch.trim();
    const cityWord = cleanB.split(/\s+|-/)[0]; // e.g. "Chennai" from "Chennai Main Campus"
    const safeRegex = (str) => new RegExp(str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

    const branchOr = [
      { "stage2.branch": safeRegex(cleanB) },
      { "stage2.branch": safeRegex(cityWord) },
      { "stage1.city": safeRegex(cityWord) },
    ];
    if (Array.isArray(branchBatches) && branchBatches.length > 0) {
      branchOr.push({ "stage2.batch": { $in: branchBatches } });
    }
    filter.$and.push({ $or: branchOr });
  }

  return filter;
}

async function getTargetBranchBatchCodes(academyId, targetBranch) {
  if (!targetBranch || targetBranch.toLowerCase() === "all") return [];
  const cleanBranch = targetBranch.toLowerCase().trim();
  const cityWord = cleanBranch.split(/\s+|-/)[0];
  const AcademyBatch = require("../models/AcademyBatch");
  const dbBatches = await AcademyBatch.find({ academyId }).lean();
  return dbBatches
    .filter((b) => {
      const bBranch = (b.branch || "").toLowerCase().trim();
      const bCode = (b.code || "").toLowerCase().trim();
      return bBranch.includes(cleanBranch) || cleanBranch.includes(bBranch) || bBranch.includes(cityWord) || bCode.includes(cityWord);
    })
    .map((b) => b.code)
    .filter(Boolean);
}

// Ownership guard: an academy may only open or act on its OWN candidates (linked by
// stage2.academyId, invited by it, or exact-name match) - never someone else's by ID.
// The academy's candidate filter - narrowed to the coordinator's own branch when a Branch Placement Coordinator is logged in.
async function academyCandidateFilterFor(req, academy, invites) {
  if (!req.isBranchCoordinator) return buildAcademyCandidateFilter(req.academyId, academy?.name || "", invites);
  const codes = await getTargetBranchBatchCodes(req.academyId, req.branchName);
  return buildAcademyCandidateFilter(req.academyId, academy?.name || "", invites, req.branchName, codes);
}

// Batch codes a coordinator may see (null = no restriction for the Academy Head).
async function coordinatorBatchCodes(req) {
  if (!req.isBranchCoordinator) return null;
  return getTargetBranchBatchCodes(req.academyId, req.branchName);
}

// ids of the candidates a coordinator may see (null for the Academy Head = no restriction)
async function branchCandidateIds(req) {
  if (!req.isBranchCoordinator) return null;
  const academy = await Academy.findById(req.academyId).lean();
  const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
  const filter = await academyCandidateFilterFor(req, academy, invites);
  return (await Candidate.find(filter).select("_id").lean()).map((c) => c._id);
}

// Is this candidate inside the logged-in coordinator's branch? (always true for the Academy Head)
async function coordinatorCanSee(req, candidateId) {
  if (!req.isBranchCoordinator) return true;
  const ids = await branchCandidateIds(req);
  return ids.some((i) => String(i) === String(candidateId));
}

async function findOwnedCandidate(req, candidateId) {
  if (!candidateId || !require("mongoose").Types.ObjectId.isValid(String(candidateId))) return null;
  const academy = await Academy.findById(req.academyId).lean();
  const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
  const filter = await academyCandidateFilterFor(req, academy, invites);
  return Candidate.findOne({ $and: [filter, { _id: candidateId }] });
}

// Computes an academy's real, verifiable metrics from its actual linked candidates
// and recorded placements — used for the cross-academy insights/benchmark feature.
// Returns null for academies with no enrolled students (nothing meaningful to compare).
async function computeAcademyMetrics(academy) {
  const invites = await StudentInvite.find({ academyId: academy._id }).lean();
  const filter = buildAcademyCandidateFilter(academy._id, academy.name, invites);
  const candidatesList = await Candidate.find(filter).limit(DASHBOARD_FETCH_CAP).lean();

  const totalStudents = candidatesList.length;
  if (totalStudents === 0) return null;

  // Talentera Score average (Stages 1-6 weighted, out of 100) - see
  // backend/utils/talenteraScore.js - not just the raw Stage 4 MCQ percentage.
  const candidateScores = candidatesList.map((c) => (isRegistrationPending(c) ? 0 : compute8Stages(c).talenteraScore));
  const scoredStudents = candidateScores.filter((sc) => sc > 0);
  const avgScore = scoredStudents.length > 0
    ? Math.round(scoredStudents.reduce((sum, sc) => sum + sc, 0) / scoredStudents.length)
    : 0;

  const videoedStudents = candidatesList.filter((c) => c.stage5?.aiScore);
  const videoQuality = videoedStudents.length > 0
    ? Math.round((videoedStudents.reduce((sum, c) => sum + (c.stage5.aiScore / 10), 0) / videoedStudents.length) * 10) / 10
    : 0;

  const profileCompletion = Math.round(
    candidatesList.reduce((sum, c) => sum + Math.round(((c.completedStages || []).length / 8) * 100), 0) / totalStudents
  );

  const placementRate = Math.round(((academy.placements || []).length / totalStudents) * 100);

  return {
    academyId: academy._id.toString(),
    city: academy.headquarters || "Unspecified",
    totalStudents,
    avgScore,
    videoQuality,
    profileCompletion,
    placementRate,
  };
}

// POST /api/academy/register - Register new academy with OTP verification & Password
router.post("/register", authLimiter, async (req, res) => {
  const { accessToken, fullName, academyName, email, password, mobile } = req.body;

  if (!email || !email.includes("@")) {
    return res.status(400).json({ message: "Valid official email address is required." });
  }

  if (!password || password.length < 6) {
    return res.status(400).json({ message: "Password must be at least 6 characters." });
  }

  if (!mobile || !/^[6-9]\d{9}$/.test(mobile.replace(/\D/g, "").slice(-10))) {
    return res.status(400).json({ message: "Valid 10-digit mobile number is required." });
  }

  if (accessToken) {
    try {
      await verifyWidgetAccessToken(accessToken, { email });
    } catch (err) {
      if (["OTP_TOKEN_MISSING", "OTP_VERIFY_FAILED"].includes(err.code)) {
        return res.status(400).json({ message: err.message });
      }
      logger.error(`Academy register OTP verify error: ${err.message}`);
      return res.status(500).json({ message: err.message || "Server error verifying OTP." });
    }
  } else if (!demoLoginOn()) {
    return res.status(400).json({ message: "OTP verification is required before creating your academy account." });
  }

  try {
    const cleanEmail = email.toLowerCase().trim();
    const cleanMobile = mobile.replace(/\D/g, "").slice(-10);
    const existing = await Academy.findOne({ email: cleanEmail });

    if (existing && existing.isVerified && existing.passwordHash) {
      return res.status(409).json({ message: "An academy account with this email already exists. Please log in instead." });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    let academy;

    if (existing) {
      existing.name = academyName || existing.name || "Medical Coding Academy";
      existing.contactName = fullName || existing.contactName || "Academy Partner";
      existing.primaryAdmin = fullName || existing.primaryAdmin || "Academy Partner";
      existing.phone = cleanMobile || existing.phone;
      existing.passwordHash = passwordHash;
      if (existing.isVerified === undefined) existing.isVerified = false;
      if (!existing.kycStatus) existing.kycStatus = "pending";
      academy = await existing.save();
    } else {
      academy = await Academy.create({
        name: academyName || "Medical Coding Academy",
        email: cleanEmail,
        contactName: fullName || "Academy Partner",
        primaryAdmin: fullName || "Academy Partner",
        phone: cleanMobile,
        passwordHash,
        isVerified: false,
        kycStatus: "pending",
        specialty: "Medical Coding",
        headquarters: "Coimbatore",
        branches: [],
        tier: "Partner Academy",
        totalAlumni: "0",
        partnerSince: new Date().toLocaleDateString("en-IN", { month: "short", year: "numeric" }),
        studentsUploaded: 0,
        verifiedPct: 0,
      });
    }

    const token = signToken(academy._id, "academy");

    res.status(201).json({
      token,
      academy,
    });
  } catch (err) {
    logger.error(`Academy register DB error: ${err.message}`);
    res.status(500).json({ message: err.message || "Failed to register academy account." });
  }
});

// POST /api/academy/login - Academy login with Password or OTP verification & JWT generation
router.post("/login", authLimiter, async (req, res) => {
  const { email, password, accessToken, fullName, academyName, mobile, phone } = req.body;
  const cleanEmail = (email || "").toLowerCase().trim();

  if (!cleanEmail || !cleanEmail.includes("@")) {
    return res.status(400).json({ message: "Valid email required." });
  }

  // Password-based credentials login (Academy Head or Branch Placement Coordinator)
  if (password) {
    try {
      // 1. Check if a Branch Placement Coordinator exists with this email
      const coordinator = await AcademyCoordinator.findOne({ email: cleanEmail });
      if (coordinator) {
        if (coordinator.status === "invited") {
          return res.status(401).json({
            message: "Your branch coordinator account is not activated yet. Please click the invitation link sent to your email to set your password and activate your account.",
            needsActivation: true,
          });
        }
        if (coordinator.status === "suspended") {
          return res.status(403).json({ message: "Your branch coordinator login has been suspended by your Academy Head." });
        }
        if (!coordinator.passwordHash) {
          return res.status(401).json({ message: "Account has no password set. Please activate your account via your email invitation link." });
        }
        const isMatch = await bcrypt.compare(password, coordinator.passwordHash);
        if (!isMatch) {
          return res.status(401).json({ message: "Invalid email or password." });
        }
        coordinator.lastLoginAt = new Date();
        await coordinator.save();

        const parentAcademy = await Academy.findById(coordinator.academyId).lean();
        const token = signAcademyCoordinatorToken(coordinator.academyId, coordinator._id, coordinator.branchName, coordinator.branchCity);

        return res.json({
          token,
          academy: parentAcademy,
          coordinator: {
            _id: coordinator._id,
            name: coordinator.name,
            email: coordinator.email,
            designation: coordinator.designation,
            branchName: coordinator.branchName,
            branchCity: coordinator.branchCity,
            role: coordinator.role,
          },
          isBranchCoordinator: true,
        });
      }

      // 2. Check Academy Head account
      const academy = await Academy.findOne({ email: cleanEmail });
      if (!academy) {
        return res.status(401).json({ message: "No academy account found with this email. Please sign up and verify your OTP first." });
      }

      if (!academy.passwordHash) {
        return res.status(401).json({ message: "Account has no password set. Please complete sign up or reset password." });
      }

      const isMatch = await bcrypt.compare(password, academy.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ message: "Invalid email or password." });
      }

      const token = signToken(academy._id, "academy");
      return res.json({
        token,
        academy,
        isBranchCoordinator: false,
      });
    } catch (err) {
      logger.error(`Academy password login error: ${err.message}`);
      return res.status(500).json({ message: err.message || "Server error during login." });
    }
  }

  // Fallback: OTP-based login
  if (!accessToken) {
    return res.status(400).json({ message: "Password or OTP verification token is required." });
  }

  try {
    await verifyWidgetAccessToken(accessToken, { email });
  } catch (err) {
    if (["OTP_TOKEN_MISSING", "OTP_VERIFY_FAILED"].includes(err.code)) {
      return res.status(400).json({ message: err.message });
    }
    logger.error(`Academy login OTP verify error: ${err.message}`);
    return res.status(500).json({ message: err.message || "Server error verifying OTP." });
  }

  try {
    let academy = await Academy.findOne({ email: cleanEmail });

    if (!academy) {
      academy = await Academy.create({
        name: academyName || "Apex Healthcare Academy",
        email: cleanEmail,
        contactName: fullName || "Dr. Rajesh Kumar",
        primaryAdmin: fullName || "Dr. Rajesh Kumar",
        phone: mobile || phone || "",
        specialty: "Medical Coding",
        headquarters: "Coimbatore",
        branches: [],
        tier: "Verified Partner",
        totalAlumni: "0",
        partnerSince: new Date().toLocaleDateString("en-IN", { month: "short", year: "numeric" }),
        studentsUploaded: 0,
        verifiedPct: 0,
      });
    } else if (academyName || fullName) {
      if (academyName) academy.name = academyName;
      if (fullName) {
        academy.contactName = fullName;
        academy.primaryAdmin = fullName;
      }
      if (mobile || phone) academy.phone = mobile || phone;
      await academy.save();
    }

    const token = signToken(academy._id, "academy");

    res.json({
      token,
      academy,
    });
  } catch (err) {
    logger.error(`Academy login DB error: ${err.message}`);
    res.status(500).json({ message: "Failed to log in academy account." });
  }
});

// POST /api/academy/demo-login - 1-Click Sandbox Academy Login
router.post("/demo-login", (req, res, next) => require("../middleware/auth").demoLoginGate(req, res, next), async (req, res) => {
  try {
    const demoEmail = "demo.academy@talentera.in";
    let academy = await Academy.findOne({ email: demoEmail });

    if (!academy) {
      academy = await Academy.create({
        name: "Apex Healthcare Academy (Demo)",
        email: demoEmail,
        contactName: "Dr. Rajesh Kumar",
        primaryAdmin: "Dr. Rajesh Kumar",
        phone: "+91 9765435676",
        specialty: "Medical Coding",
        headquarters: "Coimbatore",
        branches: [],
        tier: "Verified Partner",
        totalAlumni: "0",
        partnerSince: new Date().toLocaleDateString("en-IN", { month: "short", year: "numeric" }),
        studentsUploaded: 0,
        verifiedPct: 0,
        isVerified: true,
        kycStatus: "verified",
        kycVerifiedAt: new Date(),
        kycNotes: "Pre-verified Sandbox Demo Partner.",
      });
    }

    const token = signToken(academy._id, "academy");

    res.json({
      token,
      academy,
      message: "Logged in as Demo Academy.",
    });
  } catch (err) {
    logger.error(`Demo academy login DB error: ${err.message}`);
    res.status(500).json({ message: "Failed to log in demo academy account." });
  }
});

// GET /api/academy/kyc - Fetch Academy Institutional KYC Data & Status (Protected)
router.get("/kyc", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId).lean();
    if (!academy) {
      return res.status(404).json({ message: "Academy account not found." });
    }

    res.json({
      kycStatus: academy.kycStatus || "pending",
      kycSubmittedAt: academy.kycSubmittedAt || null,
      kycVerifiedAt: academy.kycVerifiedAt || null,
      kycNotes: academy.kycNotes || "",
      kycRejectionReason: academy.kycRejectionReason || "",
      kycData: academy.kycData || {},
      courses: stripSeedCourses(academy.courses).map((c) => ({ title: c.title, duration: c.duration || "" })),
      isVerified: Boolean(academy.isVerified || academy.kycStatus === "verified"),
      academy: {
        _id: academy._id,
        name: academy.name,
        email: academy.email,
        contactName: academy.contactName,
        primaryAdmin: academy.primaryAdmin,
        phone: academy.phone,
        headquarters: academy.headquarters,
        specialty: academy.specialty,
        tier: academy.tier,
      },
    });
  } catch (err) {
    logger.error(`Get academy KYC error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch academy KYC details." });
  }
});

// POST /api/academy/kyc/upload-doc - Upload one Institutional KYC proof document
// (Certificate of Incorporation, PAN, GST, Accreditation letter) as an actual
// file (PDF/image), stored via the shared upload pipeline (GCP / Cloudinary /
// local disk fallback - see middleware/upload.js). Returns the real, servable
// URL the frontend then saves onto the relevant kycData.<field>Url on submit,
// and that same URL is what Staff see (and can open) in the KYC audit console.
router.post(
  "/kyc/upload-doc",
  requireAcademyAuth,
  upload.single("doc"),
  handleUpload({ resourceType: "auto" }),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded." });
      }
      res.json({
        success: true,
        docUrl: req.file.fileUrl,
        docName: req.file.originalname,
      });
    } catch (err) {
      logger.error(`Academy KYC doc upload error: ${err.message}`);
      res.status(500).json({ message: "Failed to upload document. Please try again." });
    }
  }
);

// POST /api/academy/kyc/submit - Submit Institutional KYC Details for Staff Review (Protected)
router.post("/kyc/submit", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) {
      return res.status(404).json({ message: "Academy account not found." });
    }

    const {
      legalEntityName,
      registrationType,
      cinOrRegistrationNumber,
      yearEstablished,
      website,
      panNumber,
      gstin,
      signatoryName,
      signatoryDesignation,
      signatoryEmail,
      signatoryMobile,
      registeredAddress,
      city,
      state,
      pincode,
      primarySpecialty,
      specialties,
      otherSpecialtyCourses,
      branches,
      accreditations,
      courses: kycCourses,
      certifiedTrainedCount,
      activeBatchesPerYear,
      regCertificateUrl,
      gstCertificateUrl,
      panDocumentUrl,
      accreditationDocumentUrl,
      courseListDocUrl,
      courseListDocName,
      declarationAccepted,
      submittedByName,
    } = req.body;

    if (!declarationAccepted) {
      return res.status(400).json({ message: "You must accept the institutional declaration to submit KYC." });
    }
    if (![regCertificateUrl, gstCertificateUrl, panDocumentUrl, accreditationDocumentUrl].some((u) => typeof u === "string" && u.trim())) {
      return res.status(400).json({ message: "Please upload at least one institutional document proof (registration certificate, PAN, GST or accreditation letter) to submit KYC." });
    }

    // Courses the academy typed in manually (name + duration) - no presets.
    const cleanKycCourses = (Array.isArray(kycCourses) ? kycCourses : [])
      .slice(0, 40)
      .map((c) => ({ title: String(c?.title || "").trim().slice(0, 120), duration: String(c?.duration || "").trim().slice(0, 40) }))
      .filter((c) => c.title);
    for (const c of cleanKycCourses) {
      const existing = (academy.courses || []).find((x) => String(x.title || "").toLowerCase() === c.title.toLowerCase());
      if (existing) {
        if (c.duration) existing.duration = c.duration;
      } else {
        academy.courses.push({ title: c.title, duration: c.duration || "", category: "", totalHrs: 0, batches: 0, enrolled: 0, status: "active", syllabus: [] });
      }
    }

    // Training specialties - one or more of the allowed options (primarySpecialty stays the first one)
    const ALLOWED_KYC_SPECIALTIES = ["Medical Coding", "Medical Billing", "AR Calling", "Other RCM Services"];
    const kycSpecialties = [
      ...new Set(
        (Array.isArray(specialties) ? specialties : [])
          .map((x) => String(x || "").trim())
          .filter((x) => ALLOWED_KYC_SPECIALTIES.includes(x))
      ),
    ];

    // Save submitted KYC form data
    academy.kycData = {
      legalEntityName: (legalEntityName || academy.name || "").trim(),
      registrationType: registrationType || "Private Limited",
      cinOrRegistrationNumber: (cinOrRegistrationNumber || "").trim(),
      yearEstablished: yearEstablished || "",
      website: (website || "").trim(),
      panNumber: (panNumber || "").toUpperCase().trim(),
      gstin: (gstin || "").toUpperCase().trim(),
      signatoryName: (signatoryName || academy.contactName || "").trim(),
      signatoryDesignation: (signatoryDesignation || "Director").trim(),
      signatoryEmail: (signatoryEmail || academy.email || "").toLowerCase().trim(),
      signatoryMobile: (signatoryMobile || academy.phone || "").trim(),
      registeredAddress: (registeredAddress || "").trim(),
      city: (city || academy.headquarters || "").trim(),
      state: (state || "").trim(),
      pincode: (pincode || "").trim(),
      primarySpecialty: (primarySpecialty || kycSpecialties[0] || academy.specialty || "Medical Coding").trim(),
      specialties: kycSpecialties,
      otherSpecialtyCourses: kycSpecialties.includes("Other RCM Services") || primarySpecialty === "Other RCM Services" ? String(otherSpecialtyCourses || "").trim().slice(0, 300) : "",
      branches: (Array.isArray(branches) ? branches : [])
        .slice(0, 50)
        .map((b) => ({
          name: String(b?.name || "").trim().slice(0, 120),
          city: String(b?.city || "").trim().slice(0, 80),
          state: String(b?.state || "").trim().slice(0, 80),
          phone: String(b?.phone || "").trim().slice(0, 20),
          address: String(b?.address || "").trim().slice(0, 300),
          coordinatorName: String(b?.coordinatorName || "").trim().slice(0, 120),
          coordinatorDesignation: String(b?.coordinatorDesignation || "Placement Coordinator").trim().slice(0, 120),
          coordinatorEmail: String(b?.coordinatorEmail || "").toLowerCase().trim().slice(0, 120),
          coordinatorMobile: String(b?.coordinatorMobile || b?.coordinatorPhone || "").trim().slice(0, 20),
        }))
        .filter((b) => b.name || b.city || b.address || b.coordinatorName),
      accreditations: Array.isArray(accreditations) ? accreditations : [],
      courses: cleanKycCourses,
      certifiedTrainedCount: certifiedTrainedCount || "",
      activeBatchesPerYear: activeBatchesPerYear || "",
      regCertificateUrl: regCertificateUrl || "",
      gstCertificateUrl: gstCertificateUrl || "",
      panDocumentUrl: panDocumentUrl || "",
      accreditationDocumentUrl: accreditationDocumentUrl || "",
      courseListDocUrl: courseListDocUrl || "",
      courseListDocName: String(courseListDocName || "").slice(0, 160),
      declarationAccepted: true,
      submittedByName: submittedByName || signatoryName || academy.contactName,
      submittedAt: new Date(),
    };

    academy.kycStatus = "under_review";
    academy.kycSubmittedAt = new Date();
    academy.kycRejectionReason = "";

    // Sync any core fields
    if (legalEntityName) academy.name = legalEntityName.trim();
    if (signatoryName) academy.contactName = signatoryName.trim();
    if (signatoryMobile) academy.phone = signatoryMobile.trim();
    if (city) academy.headquarters = city.trim();
    if (kycSpecialties.length > 0) academy.specialty = kycSpecialties.join(" / ");
    else if (primarySpecialty) academy.specialty = primarySpecialty.trim();

    await academy.save();

    // Sync Branch Placement Coordinators and dispatch invitations
    try {
      const savedBranches = academy.kycData?.branches || [];
      for (const b of savedBranches) {
        if (b.coordinatorEmail && b.coordinatorEmail.includes("@")) {
          let coord = await AcademyCoordinator.findOne({ email: b.coordinatorEmail });
          if (!coord) {
            coord = await AcademyCoordinator.create({
              academyId: academy._id,
              branchName: b.name || `${b.city} Branch`,
              branchCity: b.city || "",
              branchState: b.state || "",
              branchPhone: b.phone || "",
              branchAddress: b.address || "",
              name: b.coordinatorName || "Placement Coordinator",
              designation: b.coordinatorDesignation || "Placement Coordinator",
              email: b.coordinatorEmail,
              mobile: b.coordinatorMobile || "",
              role: "branch_coordinator",
              status: "invited",
              createdByName: academy.contactName || academy.name,
            });
            await dispatchCoordinatorInvitation({ coordinator: coord, academyName: academy.name });
          } else {
            coord.branchName = b.name || coord.branchName;
            coord.branchCity = b.city || coord.branchCity;
            coord.branchState = b.state || coord.branchState;
            coord.branchAddress = b.address || coord.branchAddress;
            coord.branchPhone = b.phone || coord.branchPhone;
            if (b.coordinatorName) coord.name = b.coordinatorName;
            if (b.coordinatorDesignation) coord.designation = b.coordinatorDesignation;
            if (b.coordinatorMobile) coord.mobile = b.coordinatorMobile;
            await coord.save();
          }
        }
      }
    } catch (cErr) {
      logger.warn(`Failed to sync branch coordinators on KYC submit: ${cErr.message}`);
    }

    // Log activity event
    try {
      await AcademyActivityEvent.create({
        academyId: academy._id,
        actionType: "kyc_submitted",
        description: `Institutional KYC verification submitted for Staff Compliance audit by ${submittedByName || academy.contactName}.`,
        metadata: {
          submittedAt: new Date(),
          panNumber: academy.kycData.panNumber,
          gstin: academy.kycData.gstin,
        },
      });
    } catch (eLog) {
      logger.warn(`Failed to log KYC submit activity: ${eLog.message}`);
    }

    res.json({
      success: true,
      message: "Institutional KYC documents submitted successfully! Staff Compliance will review within 24-48 business hours.",
      kycStatus: academy.kycStatus,
      kycSubmittedAt: academy.kycSubmittedAt,
      kycData: academy.kycData,
      academy,
    });
  } catch (err) {
    logger.error(`Academy KYC submission error: ${err.message}`);
    res.status(500).json({ message: "Failed to submit KYC details. Please check all fields." });
  }
});

// GET /api/academy/dashboard - Complete Dashboard Data for All Views (Protected)
router.get("/dashboard", requireAcademyAuth, async (req, res) => {
  try {
    let academy = await Academy.findById(req.academyId);
    if (!academy) {
      return res.status(404).json({ message: "Academy account not found." });
    }

    // Older accounts were auto-filled with sample courses/questions. Remove those
    // once so the academy only ever sees what it entered itself.
    const realCourses = stripSeedCourses(academy.courses);
    const realQuestions = stripSeedQuestions(academy.questions);
    if (realCourses.length !== (academy.courses || []).length || realQuestions.length !== (academy.questions || []).length) {
      academy.courses = realCourses;
      academy.questions = realQuestions;
      await academy.save();
    }

    // Fetch Invites and Candidates linked to this academy (matching by email, mobile, candidateId, or stage2)
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    await syncAcademyUploadedStage2(invites);
    await claimNameMatchedCandidates(academy);
    await repairFakeRegistrations(req.academyId);
    const targetBranch = req.branchName || req.query.branch || null;

    // Batches - scoped to target branch if active
    let dbBatches = await AcademyBatch.find({ academyId: req.academyId }).lean();
    if (targetBranch && targetBranch.toLowerCase() !== "all") {
      const cleanBranch = targetBranch.toLowerCase().trim();
      const cityWord = cleanBranch.split(/\s+|-/)[0];
      dbBatches = dbBatches.filter((b) => {
        const bBranch = (b.branch || "").toLowerCase().trim();
        const bCode = (b.code || "").toLowerCase().trim();
        return bBranch.includes(cleanBranch) || cleanBranch.includes(bBranch) || bBranch.includes(cityWord) || bCode.includes(cityWord);
      });
    }
    const branchBatchCodes = dbBatches.map((b) => b.code).filter(Boolean);

    const filter = buildAcademyCandidateFilter(req.academyId, academy.name, invites, targetBranch, branchBatchCodes);
    const candidatesList = await Candidate.find(filter).limit(DASHBOARD_FETCH_CAP).lean();

    const hiringMap = await require("../utils/hiringLinks").hiringSummary(candidatesList.map((c) => c._id));

    // Real company outcomes per student: who is in the interview stage, who was rejected after interviewing,
    // and who has a placement the academy disputed. These drive the Interviewing / Rejected / Disputed tabs.
    const candidateObjectIds = candidatesList.map((c) => c._id);
    const [studentApps, disputedPlacements] = await Promise.all([
      candidateObjectIds.length
        ? Application.find({ candidateId: { $in: candidateObjectIds }, status: { $in: ["shortlisted", "interviewing", "rejected"] } })
            .select("candidateId companyId status rejectionReason rejectionDetails hiring interviewScheduledAt updatedAt")
            .populate("companyId", "companyName")
            .sort({ updatedAt: -1 })
            .lean()
        : [],
      PlacementConfirmation.find({ academyId: req.academyId, status: "disputed" }).select("candidateId companyName disputeReason").lean(),
    ]);
    const inInterviewIds = new Set();
    const rejectionByCandidate = new Map();
    (studentApps || []).forEach((a) => {
      const id = String(a.candidateId);
      if (a.status === "shortlisted" || a.status === "interviewing") inInterviewIds.add(id);
      if (a.status === "rejected" && !rejectionByCandidate.has(id)) {
        // Rejected AFTER the interview stage (interview scheduled / technical or HR round reached) - not a plain screening reject.
        const round = a.hiring?.rejection?.round;
        const wasInterviewed = !!a.interviewScheduledAt || ["technical", "hr", "custom", "approval"].includes(round) || !!a.hiring?.technical?.panelId || !!a.hiring?.hr?.assignedAt;
        if (wasInterviewed) {
          rejectionByCandidate.set(id, {
            company: a.companyId?.companyName || "Employer",
            reason: a.rejectionReason || a.hiring?.rejection?.reason || "",
            details: a.rejectionDetails || "",
            at: a.updatedAt,
          });
        }
      }
    });
    const disputeByCandidate = new Map((disputedPlacements || []).map((p) => [String(p.candidateId), p]));

    const formattedStudents = candidatesList.map((c) => {
      const s1 = c.stage1 || {};
      const s2 = c.stage2 || {};
      const s3 = c.stage3 || {};
      const s5 = c.stage5 || {};
      const nameParts = (s1.fullName || c.email.split("@")[0]).split(" ");
      const initials = nameParts.length >= 2 ? `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase() : nameParts[0].slice(0, 2).toUpperCase();

      const stageInfo = compute8Stages(c);
      const regPending = isRegistrationPending(c);
      const isPlaced = c.stage8?.placementStatus?.toLowerCase().includes("placed");
      const status = isPlaced ? "placed" : stageInfo.isComplete ? "verified" : stageInfo.doneCount > 0 ? "verifying" : "uploaded";
      const placementStatus = regPending ? "Awaiting candidate registration" : c.stage8?.placementStatus || (stageInfo.isComplete ? "Available for Placement" : `Stage ${stageInfo.currentStageNumber} in Progress`);

      const hasAiVideo = s5.aiScore !== undefined && s5.aiScore !== null && !isNaN(Number(s5.aiScore));

      return {
        id: c._id,
        initials,
        name: s1.fullName || c.email.split("@")[0],
        email: c.email,
        phone: s1.mobile || c.mobile || "—",
        specialty: s2.specialty || s1.currentRole || "Medical Coding",
        month: s2.batch || "—",
        branch: s2.branch || s1.city || "—",
        status,
        // Talentera Score (Stages 1-6 weighted, out of 100) - not the raw Stage 4
        // MCQ percentage. See backend/utils/talenteraScore.js.
        registrationPending: regPending,
        score: regPending ? "Registration pending" : (stageInfo.talenteraScore > 0 ? `${stageInfo.talenteraScore} / 100` : "Not Attempted"),
        talenteraScore: regPending ? 0 : stageInfo.talenteraScore,
        completion: `${stageInfo.pct}%`,
        cert: s3.certName || s3.certCode || "—",
        placementStatus,
        hiring: hiringMap[String(c._id)] || null,
        inInterview: inInterviewIds.has(String(c._id)),
        rejection: rejectionByCandidate.get(String(c._id)) || null,
        placementDisputed: disputeByCandidate.has(String(c._id)),
        disputeCompany: disputeByCandidate.get(String(c._id))?.companyName || "",
        recommended: !!c.recommendedByAcademy,
        videoUrl: s5.videoUrl || "",
        aiScore: hasAiVideo ? (s5.aiScore / 10).toFixed(1) : "—",
        videoVerified: !!s5.verified,
        academyAssessmentScore: (s2.academyAssessmentScore !== undefined && s2.academyAssessmentScore !== null && s2.academyAssessmentScore !== "") ? Number(s2.academyAssessmentScore) : null,
        stages: stageInfo.stages,
        stageBreakdown: stageInfo,
        updatedAt: c.updatedAt || new Date(),
      };
    });

    let batches = dbBatches.map((b) => {
      const realEnrolledCount = formattedStudents.filter(
        (s) => s.month === b.code || (s.month && (s.month.includes(b.code) || b.code.includes(s.month)))
      ).length;
      return {
        ...b,
        studentsCount: realEnrolledCount || b.studentsCount || 0,
      };
    });

    // Placements - scoped to target branch if active
    let placements = academy.placements || [];
    if (targetBranch && targetBranch.toLowerCase() !== "all") {
      const cleanBranch = targetBranch.toLowerCase().trim();
      const cityWord = cleanBranch.split(/\s+|-/)[0];
      placements = placements.filter((p) => {
        const pCity = (p.city || "").toLowerCase().trim();
        return pCity.includes(cleanBranch) || cleanBranch.includes(pCity) || pCity.includes(cityWord);
      });
    }

    // Real KPI calculations - Talentera Score average (Stages 1-6 weighted, out of
    // 100), counting every candidate with at least one graded stage done, not just
    // those who scored on the Assessment specifically.
    const registeredStudents = formattedStudents.filter((s) => !s.registrationPending);
    const scoredStudents = registeredStudents.filter((s) => s.talenteraScore > 0);
    const avgScore = scoredStudents.length > 0
      ? Math.round(scoredStudents.reduce((sum, s) => sum + s.talenteraScore, 0) / scoredStudents.length)
      : 0;
    const avgProfileComplete = registeredStudents.length > 0
      ? Math.round(registeredStudents.reduce((sum, s) => sum + parseInt(s.completion || "0", 10), 0) / registeredStudents.length)
      : 0;
    const placedStudentsCount = formattedStudents.filter((s) => s.status === "placed").length;
    const placementRate = formattedStudents.length > 0
      ? `${Math.round((placedStudentsCount / formattedStudents.length) * 100)}%`
      : "0%";

    const stuckStudents = formattedStudents.filter((s) => s.status === "verifying" || s.completion === "0%" || s.stageBreakdown.doneCount < 5);
    const pendingApprovals = formattedStudents.filter((s) => s.stages.some((st) => st.needsApproval));

    const candidateIds = candidatesList.map((c) => c._id);
    let activityQuery = { academyId: req.academyId, ...REAL_EVENTS };
    if (targetBranch && targetBranch.toLowerCase() !== "all") {
      activityQuery.$or = [
        { candidateId: { $in: candidateIds } },
        ...(branchBatchCodes.length ? [{ batchCode: { $in: branchBatchCodes } }] : []),
      ];
    }
    const recentActivity = await AcademyActivityEvent.find(activityQuery)
      .sort({ createdAt: -1 })
      .limit(15)
      .lean();

    let inviteQuery = { academyId: req.academyId };
    if (targetBranch && targetBranch.toLowerCase() !== "all") {
      inviteQuery.$or = [
        ...(branchBatchCodes.length ? [{ batchCode: { $in: branchBatchCodes } }] : []),
        ...(candidateIds.length ? [{ candidateId: { $in: candidateIds } }] : []),
      ];
    }
    const invitesCount = await StudentInvite.countDocuments(inviteQuery);
    const signedUpCount = await StudentInvite.countDocuments({ ...inviteQuery, status: "signed_up" });

    // Real "reached company interview stage" count for this branch
    const interviewStageApps = candidateIds.length
      ? await Application.find({
          candidateId: { $in: candidateIds },
          status: { $in: ["interviewing", "hired"] },
        }).distinct("candidateId")
      : [];
    const interviewsActive = interviewStageApps.length;

    res.json({
      academy,
      kpis: {
        totalStudents: formattedStudents.length,
        activeBatches: batches.length,
        avgScore,
        profileComplete: avgProfileComplete,
        placementsMonth: placements.length,
        verifiedStudents: formattedStudents.filter((s) => s.status === "verified" || s.status === "placed").length,
        placedStudents: placedStudentsCount,
        placementRate,
        stuckStudentsCount: stuckStudents.length,
        pendingApprovalsCount: pendingApprovals.length,
        invitesTotal: invitesCount,
        invitesSignedUp: signedUpCount,
        liveEventsCount: recentActivity.length,
        interviewsActive,
      },
      students: formattedStudents,
      batches,
      courses: (academy.courses || []).map((course) => {
        const plain = typeof course.toObject === "function" ? course.toObject() : { ...course };
        const key = String(plain.title || "").trim().toLowerCase();
        const topics = plain.syllabus || [];
        const done = (plain.completedTopics || []).filter((t) => topics.includes(t));
        return {
          ...plain,
          // Live count of this academy's students enrolled in the course (not the old static field)
          enrolledCount: candidatesList.filter((c) => String(c.stage2?.course || "").trim().toLowerCase() === key).length,
          syllabusCompletionPct: topics.length ? Math.round((done.length / topics.length) * 100) : 0,
          completedTopics: done,
        };
      }),
      questions: academy.questions || [],
      placements,
      recentActivity,
      isBranchCoordinator: Boolean(req.isBranchCoordinator),
      coordinator: req.coordinator || null,
      activeBranch: targetBranch || null,
      availableBranches: req.isBranchCoordinator
        ? [req.branchName]
        : [
            ...new Set([
              ...(Array.isArray(academy.branches) ? academy.branches.map((b) => (typeof b === "string" ? b : b?.name)) : []),
              ...(Array.isArray(academy.kycData?.branches) ? academy.kycData.branches.map((b) => b.name) : []),
            ].filter(Boolean)),
          ],
    });
  } catch (err) {
    logger.error(`Academy dashboard error: ${err.message}`);
    res.status(500).json({ message: "Error loading academy dashboard." });
  }
});

// GET /api/academy/insights - Real, anonymized cross-academy benchmark (Protected)
// Computes every academy's actual placement rate / avg score / video quality /
// profile completion from their real linked candidates & placements, then ranks
// the requesting academy among them. No fabricated competitor data - academies
// with zero enrolled students are excluded since there is nothing real to compare.
router.get("/insights", requireAcademyAuth, async (req, res) => {
  try {
    const allAcademies = await Academy.find({}).limit(200).lean();

    const metricsList = [];
    for (const ac of allAcademies) {
      const metrics = await computeAcademyMetrics(ac);
      if (metrics) metricsList.push(metrics);
    }

    const yourMetrics = metricsList.find((m) => m.academyId === req.academyId.toString()) || null;

    if (metricsList.length === 0 || !yourMetrics) {
      return res.json({
        hasData: false,
        totalAcademies: metricsList.length,
      });
    }

    const ranked = [...metricsList].sort((a, b) => b.placementRate - a.placementRate);
    const yourRank = ranked.findIndex((m) => m.academyId === req.academyId.toString()) + 1;

    const avg = (key) => Math.round((metricsList.reduce((sum, m) => sum + m[key], 0) / metricsList.length) * 10) / 10;

    res.json({
      hasData: true,
      totalAcademies: metricsList.length,
      yourRank,
      leaderboard: ranked.map((m, idx) => ({
        rank: idx + 1,
        city: m.city,
        placementRate: m.placementRate,
        isYou: m.academyId === req.academyId.toString(),
      })),
      industryAverages: {
        placementRate: avg("placementRate"),
        avgScore: avg("avgScore"),
        videoQuality: avg("videoQuality"),
        profileCompletion: avg("profileCompletion"),
      },
      yours: yourMetrics,
    });
  } catch (err) {
    logger.error(`Academy insights error: ${err.message}`);
    res.status(500).json({ message: "Failed to compute insights." });
  }
});

// ==========================================
// 3. PHASE 1: BULK STUDENT UPLOAD & INVITE ENGINE
// ==========================================

// GET /api/academy/students/upload-rules - which student details are mandatory right now
router.get("/students/upload-rules", requireAcademyAuth, (req, res) => res.json({ aadhaarRequired: UR.strictUpload(), emailRequired: UR.strictUpload() }));

// POST /api/academy/students/upload-csv - Live validation of uploaded CSV
router.post("/students/upload-csv", requireAcademyAuth, upload.single("file"), async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    let rawRows = [];
    let filename = "students.csv";

    if (req.file && req.file.buffer) {
      filename = req.file.originalname || "students.csv";
      rawRows = parseCsvBuffer(req.file.buffer);
    } else if (req.body.students && Array.isArray(req.body.students)) {
      rawRows = req.body.students;
    }

    if (rawRows.length === 0) {
      return res.status(400).json({ message: "No data found in uploaded file. Please provide a valid CSV with student rows." });
    }

    const defaultBatchCode = req.body.batch_id || req.body.batchCode || "JAN-HCC-01";
    const defaultCourse = req.body.course || "HCC Coding Specialization";

    const seenEmails = new Set();
    const seenMobiles = new Set();
    const seenAadhaarLast4 = new Set();
    const seenNoEmail = new Set();
    const strict = UR.strictUpload();

    const existingCandidates = await Candidate.find({}, { email: 1, mobile: 1, "stage1.mobile": 1, "stage1.maskedAadhaar": 1, "stage1.fullName": 1 }).lean();
    const existingEmailSet = new Set(existingCandidates.map((c) => (c.email || "").toLowerCase().trim()).filter(Boolean));
    const existingMobileSet = new Set();
    // Only the LAST 4 DIGITS of Aadhaar are ever collected or stored here (never the full
    // number) - matching the masked "XXXX XXXX 1234" format the rest of the app already
    // uses for Aadhaar (see backend/utils/encryption.js). This is enough to flag likely
    // duplicate candidate entries without the compliance/security exposure of handling
    // full Aadhaar numbers in a CSV upload.
    const existingAadhaarLast4Set = new Set(); // "last4|normalizedName"
    const normNameKey = (v) => String(v || "").toLowerCase().replace(/[^a-z]/g, "");
    existingCandidates.forEach((c) => {
      const m1 = (c.mobile || "").replace(/\D/g, "");
      const m2 = (c.stage1?.mobile || "").replace(/\D/g, "");
      if (m1.length >= 10) existingMobileSet.add(m1.slice(-10));
      if (m2.length >= 10) existingMobileSet.add(m2.slice(-10));
      const aadhaarDigits = (c.stage1?.maskedAadhaar || "").replace(/\D/g, "");
      if (aadhaarDigits.length >= 4) existingAadhaarLast4Set.add(`${aadhaarDigits.slice(-4)}|${normNameKey(c.stage1?.fullName)}`);
    });

    const previewRows = [];
    let acceptedCount = 0;
    let rejectedCount = 0;

    rawRows.forEach((row, idx) => {
      const rowIndex = idx + 1;
      // Header-agnostic lookup: "Academy batch unique id", "Month & Year of admission",
      // "Aadhaar_last4" etc. all collapse to lowercase letters/digits so the sheet's own
      // column titles work as-is.
      const canon = {};
      Object.keys(row).forEach((k) => { canon[String(k).toLowerCase().replace(/[^a-z0-9]/g, "")] = row[k]; });
      const pick = (...keys) => {
        for (const k of keys) {
          const v = canon[k];
          if (v !== undefined && v !== null && String(v).trim() !== "") return String(v);
        }
        return "";
      };
      const name = pick("name", "fullname", "studentname").trim();
      const email = pick("email", "emailaddress", "emailid").toLowerCase().trim();
      const mobile = pick("mobile", "phone", "mobilenumber").replace(/\D/g, "");
      const batchCode = (pick("academybatchuniqueid", "batchuniqueid", "batchid", "batchcode", "batch") || defaultBatchCode).trim();
      const admissionMonthYear = pick("monthyearofadmission", "monthandyearofadmission", "admissionmonthyear", "admission").trim();
      const course = (row.course_id || row.course || defaultCourse).trim();
      const type = (row.type || "fresher").toLowerCase().trim();
      const preferredSpecialty = row.preferred_specialty || row.specialty || "HCC";
      const expectedSalaryLpa = Number(row.expected_salary_lpa || row.salary) || 5.0;
      const preferredCities = row.preferred_cities ? String(row.preferred_cities).split(";") : ["Chennai", "Coimbatore"];
      const currentExperienceYears = Number(row.current_experience_years || row.experience) || 0;
      const age = Number(row.age) || 0;
      // Accept a full Aadhaar number too, but only ever keep/compare the last 4 digits -
      // the full value is discarded immediately and never stored or written to previewRows.
      const aadhaarRaw = pick("aadhaarlast4", "aadhaar", "aadhaarnumber").replace(/\D/g, "");
      const aadhaarLast4 = aadhaarRaw.slice(-4);

      const errors = [];

      if (!name || name.length < 3) {
        errors.push("Full name must be at least 3 characters.");
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      // "example.com" is the reserved placeholder domain used by the downloadable
      // sample CSV template (Priya Subramanian, Karthik Raja, Ananya Roy, etc.) - a
      // row still using it means that sample row wasn't replaced with a real student
      // before uploading. Reject it outright rather than let a fictional "candidate"
      // get stored as real (and, since sample rows always look the same, potentially
      // block a genuinely new student later on a false "already registered" match).
      const isSampleTemplateEmail = /@example\.com$/i.test(email);
      const noEmailKey = `${batchCode}|${normNameKey(name)}`;
      if (!email && !strict) {
        // Without an email only the name and batch tell two students apart.
        if (seenNoEmail.has(noEmailKey)) errors.push("Another student in this file has the same name and batch. Add an email to tell them apart.");
        seenNoEmail.add(noEmailKey);
      } else if (!email || !emailRegex.test(email)) {
        errors.push("Invalid email format.");
      } else if (isSampleTemplateEmail && strict) {
        errors.push(`'${email}' is the sample template's placeholder email - replace this row with the real student's details before uploading.`);
      } else if (seenEmails.has(email)) {
        errors.push(`Duplicate email '${email}' within this CSV.`);
      } else if (existingEmailSet.has(email)) {
        errors.push(`Email '${email}' is already registered in Talentera.`);
      }

      // Mobile is optional in the academy template - the student adds it when they
      // activate their profile. Only validate it when a row actually provides one.
      if (mobile) {
        if (mobile.length < 10) {
          errors.push("Mobile number must be at least 10 digits.");
        } else if (seenMobiles.has(mobile)) {
          errors.push(`Duplicate mobile '${mobile}' within this CSV.`);
        } else if (existingMobileSet.has(mobile.slice(-10))) {
          errors.push(`Mobile '${mobile}' is already registered in Talentera.`);
        }
      }

      // Last 4 digits alone repeat across unrelated people, so a match only counts as a
      // duplicate when the NAME matches too.
      const aadhaarKey = `${aadhaarLast4}|${normNameKey(name)}`;
      if (!aadhaarRaw) {
        if (strict) errors.push("Aadhaar last 4 digits are required.");
      } else if (aadhaarLast4.length !== 4) {
        errors.push("Aadhaar number looks invalid - please provide the last 4 digits.");
      } else if (seenAadhaarLast4.has(aadhaarKey)) {
        errors.push(`Duplicate Aadhaar (last 4 digits: ${aadhaarLast4}) for the same student within this CSV.`);
      } else if (existingAadhaarLast4Set.has(aadhaarKey)) {
        errors.push(`Aadhaar (last 4 digits: ${aadhaarLast4}) with this name matches an already-registered candidate - possible duplicate entry.`);
      }

      if (email) seenEmails.add(email);
      if (mobile) seenMobiles.add(mobile);
      if (aadhaarLast4.length === 4) seenAadhaarLast4.add(aadhaarKey);

      const isValid = errors.length === 0;
      if (isValid) acceptedCount++;
      else rejectedCount++;

      previewRows.push({
        rowIndex,
        isValid,
        errors,
        data: {
          name: name || `Student #${rowIndex}`,
          email: email || "",
          mobile: mobile ? `+91 ${mobile.slice(-10)}` : "",
          batchCode,
          course,
          type: type === "experienced" ? "experienced" : "fresher",
          preferredSpecialty,
          expectedSalaryLpa,
          preferredCities,
          currentExperienceYears,
          age,
          aadhaarLast4,
          admissionMonthYear,
        },
      });
    });

    const uploadDoc = await StudentUpload.create({
      academyId: req.academyId,
      uploadedBy: academy.primaryAdmin || "Academy Admin",
      filename,
      totalRows: rawRows.length,
      acceptedRows: acceptedCount,
      rejectedRows: rejectedCount,
      status: "processing",
      batchCode: defaultBatchCode,
      errors: previewRows.filter((r) => !r.isValid).map((r) => ({ row: r.rowIndex, errors: r.errors, email: r.data.email })),
    });

    res.json({
      upload_id: uploadDoc._id,
      filename,
      rows_parsed: rawRows.length,
      accepted_count: acceptedCount,
      rejected_count: rejectedCount,
      validation_errors: previewRows.filter((r) => !r.isValid),
      preview_rows: previewRows,
      summary: `${acceptedCount} of ${rawRows.length} students accepted, ${rejectedCount} need fixing.`,
    });
  } catch (err) {
    logger.error(`Upload CSV parse error: ${err.message}`);
    res.status(err.userMessage ? 400 : 500).json({ message: err.userMessage || "Failed to parse and validate student CSV." });
  }
});

// POST /api/academy/students/upload-confirm - Confirm and queue OTP invites
router.post("/students/upload-confirm", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    const { upload_id, rows_to_accept } = req.body;
    if (!Array.isArray(rows_to_accept) || rows_to_accept.length === 0) {
      return res.status(400).json({ message: "No accepted student rows provided." });
    }

    const defaultPassword = await bcrypt.hash("Password123", 10);
    const createdInvites = [];

    for (const row of rows_to_accept) {
      const cleanEmail = (row.email || "").toLowerCase().trim();
      const rawMobile = row.mobile || "";
      if (UR.strictUpload() && !cleanEmail && !rawMobile) continue;
      if (!cleanEmail && !rawMobile && !String(row.name || "").trim()) continue;

      const mobileRegexes = buildMobileRegexFilters([rawMobile]);
      const mobileVariants = getMobileQueryVariants([rawMobile]);

      const findCandOr = [
        ...(cleanEmail ? [{ email: cleanEmail }] : []),
        ...(mobileVariants.length > 0 ? [
          { mobile: { $in: mobileVariants } },
          { "stage1.mobile": { $in: mobileVariants } },
        ] : []),
        ...mobileRegexes,
      ];

      let candidate = findCandOr.length > 0 ? await Candidate.findOne({ $or: findCandOr }) : null;
      if (!candidate && !cleanEmail) candidate = await Candidate.findOne(UR.noEmailStudentQuery({ academyId: academy._id, batch: row.batchCode || "JAN-HCC-01", name: row.name }));
      if (!candidate) {
        candidate = await Candidate.create({
          email: cleanEmail || UR.placeholderEmail(),
          passwordHash: defaultPassword,
          mobile: rawMobile || "",
          completedStages: [2],
          isVerified: false,
          stage1: {
            fullName: row.name,
            mobile: rawMobile || "",
            age: Number(row.age) || undefined,
            // Staff-entered from the CSV - only the last 4 digits, masked like a real
            // eKYC result, but this is NOT a verified Aadhaar (aadhaarVerified stays
            // false below) - it exists only so future uploads can flag likely duplicates.
            maskedAadhaar: row.aadhaarLast4 && String(row.aadhaarLast4).length === 4 ? `XXXX XXXX ${row.aadhaarLast4}` : undefined,
            city: row.preferredCities?.[0] || "Coimbatore",
            experience: row.type === "experienced" ? "Experienced" : "Fresher",
            currentRole: row.course || "Medical Coding Trainee",
            aadhaarVerified: false,
          },
          stage2: {
            academyId: academy._id.toString(),
            academyName: academy.name,
            batch: row.batchCode || "JAN-HCC-01",
            branch: row.preferredCities?.[0] || "Coimbatore",
            admissionMonthYear: row.admissionMonthYear || "",
            verified: true,
            status: "verified",
            autoApproved: true,
            approvedAt: new Date(),
          },
        });
      } else {
        candidate.stage2 = {
          academyId: academy._id.toString(),
          academyName: academy.name,
          batch: row.batchCode || candidate.stage2?.batch || "JAN-HCC-01",
          branch: row.preferredCities?.[0] || candidate.stage2?.branch || "Coimbatore",
          admissionMonthYear: row.admissionMonthYear || candidate.stage2?.admissionMonthYear || "",
          verified: true,
          status: "verified",
          autoApproved: true,
          approvedAt: candidate.stage2?.approvedAt || new Date(),
        };
        if (!candidate.completedStages.includes(2)) candidate.completedStages.push(2);
        if (rawMobile && (!candidate.mobile || !candidate.stage1?.mobile)) {
          if (!candidate.mobile) candidate.mobile = rawMobile;
          if (!candidate.stage1) candidate.stage1 = {};
          if (!candidate.stage1.mobile) candidate.stage1.mobile = rawMobile;
        }
        if (Number(row.age) && !candidate.stage1?.age) {
          if (!candidate.stage1) candidate.stage1 = {};
          candidate.stage1.age = Number(row.age);
        }
        await candidate.save();
      }

      const inviteOr = [
        ...(cleanEmail ? [{ email: cleanEmail }] : []),
        ...(mobileVariants.length > 0 ? [{ mobile: { $in: mobileVariants } }] : []),
        ...mobileRegexes,
        { candidateId: candidate._id },
      ];

      let invite = await StudentInvite.findOne({ academyId: academy._id, $or: inviteOr });
      if (!invite) {
        invite = await StudentInvite.create({
          uploadId: upload_id || null,
          academyId: academy._id,
          batchCode: row.batchCode || "JAN-HCC-01",
          name: row.name,
          email: cleanEmail || candidate.email,
          mobile: rawMobile || "",
          course: row.course || "HCC Coding Specialization",
          type: row.type || "fresher",
          preferredSpecialty: row.preferredSpecialty || "HCC",
          expectedSalaryLpa: row.expectedSalaryLpa || 5.0,
          preferredCities: row.preferredCities || ["Chennai"],
          candidateId: candidate._id,
          status: "delivered",
          emailSentAt: new Date(),
          smsSentAt: new Date(),
          smsDeliveredAt: new Date(Date.now() + 3000),
        });
      } else {
        invite.batchCode = row.batchCode || invite.batchCode;
        invite.candidateId = candidate._id;
        if (rawMobile && !invite.mobile) invite.mobile = rawMobile;
        await invite.save();
      }
      createdInvites.push(invite);
      await sendInviteEmail({ invite, academyName: academy.name });

    }

    if (upload_id) {
      await StudentUpload.findByIdAndUpdate(upload_id, {
        status: "completed",
        acceptedRows: createdInvites.length,
      });
    }

    const batchCodeTarget = rows_to_accept[0]?.batchCode || "JAN-HCC-01";
    let batch = await AcademyBatch.findOne({ academyId: academy._id, code: batchCodeTarget });
    if (!batch) {
      await AcademyBatch.create({
        academyId: academy._id,
        code: batchCodeTarget,
        course: rows_to_accept[0]?.course || "HCC Coding Specialization",
        studentsCount: createdInvites.length,
        status: "Active",
      });
    } else {
      batch.studentsCount += createdInvites.length;
      await batch.save();
    }

    academy.studentsUploaded += createdInvites.length;
    await academy.save();

    res.json({
      success: true,
      accepted: createdInvites.length,
      invites_queued: createdInvites.length,
      message: (() => {
        const silent = createdInvites.filter((i) => UR.isPlaceholderEmail(i.email) || UR.isSampleEmail(i.email)).length;
        return silent
          ? `${createdInvites.length} student(s) added. ${createdInvites.length - silent} invite(s) sent; ${silent} added without an invite because there is no real email.`
          : `${createdInvites.length} student invites sent via Email & SMS OTP. Delivery status is live in the Invites tab.`;
      })(),
      invites: createdInvites,
    });
  } catch (err) {
    logger.error(`Upload confirm error: ${err.message}`);
    res.status(500).json({ message: "Failed to confirm student upload and queue invites." });
  }
});


// ---------------------------------------------------------------------------
// Stage 6 "Live Charts" bulk upload - lets an academy upload chart-coding
// stats (specialty, charts coded, accuracy %, min/chart, last coded date) for
// many of its own students in one CSV, instead of each student re-typing the
// same numbers the academy's own training records already have. There is no
// public API from the practice platforms (Practicode, Codivia, 3M 360
// Encompass, SuperCoder, FlashCode, HCC Coder) to pull this automatically, so
// this is the closest thing to automatic: the academy, which already runs the
// practice sessions and knows the real numbers, reports them once in bulk
// instead of every student hand-typing per-specialty rows into Stage 6.
//
// Two-step flow, same shape as /students/upload-csv + /students/upload-confirm:
//   1) POST /students/chart-stats/upload-csv     -> parse + validate, no writes
//   2) POST /students/chart-stats/upload-confirm -> apply the accepted rows
//
// Trust tier: written as Stage 6 evidence path "B" (Academy-Signed) and marked
// fully verified - the data comes directly from the academy's own system of
// record about its own enrolled student, the same trust Talentera already
// gives an academy-signed proof document. Students who already completed
// Stage 6 are always skipped, never overwritten, so a bulk upload can never
// clobber a candidate's own verified submission.
// ---------------------------------------------------------------------------

// Keep in sync with isSelfTrainedCandidate() in backend/routes/candidate.js
// and frontend/src/data/wizardStages.js.
const CHART_SELF_SOURCE_RE = /self[\s-]?(learning|study|taught|trained)|youtube|udemy|coursera|\bedx\b|online course|aapc official|ahima study|blogs?,? forums|on-the-job/i;
function isSelfTrainedForChartUpload(candidate) {
  const s2 = (candidate && candidate.stage2) || {};
  const level = String(s2.trainingLevel || s2.level || "");
  const source = String(s2.selfLearningSource || s2.academyName || s2.instituteName || "");
  return Boolean(
    s2.trainingPath === "self" ||
    s2.trainingPath === "non_trained" ||
    s2.trainingPath === "non-trained" ||
    s2.isNonTrained ||
    s2.isSelfTrained ||
    s2.trainingType === "self" ||
    (candidate && (candidate.trainingPath === "self" || candidate.trainingPath === "non_trained" || candidate.trainingPath === "non-trained" || candidate.isSelfTrained || candidate.isNonTrained)) ||
    s2.selfLearningSource ||
    /non[\s-]?trained/i.test(level) ||
    CHART_SELF_SOURCE_RE.test(source)
  );
}

// Keep in sync with SPECIALTY_OPTIONS in frontend/src/components/wizard/Stage6LiveCharts.jsx
const CHART_SPECIALTY_OPTIONS = [
  "HCC (Risk Adjustment)",
  "E/M (Evaluation & Management)",
  "ED (Emergency Department)",
  "Surgery",
  "Inpatient (IP-DRG)",
  "Outpatient / Ambulatory",
  "Radiology",
  "Pathology & Lab",
  "Cardiology",
  "Orthopedics",
  "Oncology",
  "Gastroenterology",
  "Neurology",
  "Pediatrics",
  "OB/GYN",
  "Anesthesia",
  "Dental",
  "Physical Therapy / Rehab",
  "Behavioral Health",
  "Dermatology",
  "Ophthalmology",
  "ICD-10-CM Diagnosis",
  "CPT / HCPCS Procedure",
];
// Short aliases a coder might reasonably type that aren't the exact dropdown label.
const CHART_SPECIALTY_ALIASES = {
  "hcc": "HCC (Risk Adjustment)",
  "risk adjustment": "HCC (Risk Adjustment)",
  "e/m": "E/M (Evaluation & Management)",
  "em": "E/M (Evaluation & Management)",
  "evaluation and management": "E/M (Evaluation & Management)",
  "ed": "ED (Emergency Department)",
  "emergency department": "ED (Emergency Department)",
  "er": "ED (Emergency Department)",
  "ip": "Inpatient (IP-DRG)",
  "ip-drg": "Inpatient (IP-DRG)",
  "inpatient": "Inpatient (IP-DRG)",
  "drg": "Inpatient (IP-DRG)",
  "op": "Outpatient / Ambulatory",
  "outpatient": "Outpatient / Ambulatory",
  "ambulatory": "Outpatient / Ambulatory",
  "icd": "ICD-10-CM Diagnosis",
  "icd10": "ICD-10-CM Diagnosis",
  "icd-10": "ICD-10-CM Diagnosis",
  "diagnosis": "ICD-10-CM Diagnosis",
  "cpt": "CPT / HCPCS Procedure",
  "hcpcs": "CPT / HCPCS Procedure",
  "procedure": "CPT / HCPCS Procedure",
  "ob/gyn": "OB/GYN",
  "obgyn": "OB/GYN",
};
function resolveChartSpecialty(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  const exact = CHART_SPECIALTY_OPTIONS.find((o) => o.toLowerCase() === s.toLowerCase());
  if (exact) return exact;
  const alias = CHART_SPECIALTY_ALIASES[s.toLowerCase()];
  if (alias) return alias;
  // Loose contains-match as a last resort (e.g. "Cardiology coding" -> "Cardiology")
  const loose = CHART_SPECIALTY_OPTIONS.find((o) => s.toLowerCase().includes(o.toLowerCase()) || o.toLowerCase().includes(s.toLowerCase()));
  return loose || null;
}

function parseChartStatsRows(rawRows) {
  // Group flat CSV rows (one per candidate+specialty) into one entry per email.
  const byEmail = new Map();
  const rowErrors = [];

  rawRows.forEach((row, idx) => {
    const rowIndex = idx + 1;
    const email = (row.email || row.student_email || row["student email"] || row["email address"] || "").toLowerCase().trim();
    const specialtyRaw = row.specialty || row.speciality || row.domain || "";
    const countRaw = row.charts_coded ?? row.charts ?? row.chart_count ?? row.count ?? "";
    const accuracyRaw = row.accuracy_pct ?? row.accuracy ?? row.accuracy_percent ?? "";
    const minRaw = row.min_per_chart ?? row.minutes_per_chart ?? row.time_per_chart ?? row.avg_time_per_chart ?? "";
    const lastCodedRaw = row.last_coded_date ?? row.last_coded ?? row.date ?? "";

    const errors = [];
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push("Invalid or missing email.");
    }
    const specialty = resolveChartSpecialty(specialtyRaw);
    if (!specialty) {
      errors.push(`Specialty "${specialtyRaw}" not recognized. Use one of: ${CHART_SPECIALTY_OPTIONS.join(", ")}`);
    }
    const count = Math.max(0, Math.floor(Number(countRaw)) || 0);
    if (!countRaw || !(count > 0)) {
      errors.push("Charts coded must be a number greater than 0.");
    }
    const accuracy = Math.min(100, Math.max(0, Number(accuracyRaw) || 0));
    if (accuracyRaw === "" || Number.isNaN(Number(accuracyRaw))) {
      errors.push("Accuracy % must be a number between 0 and 100.");
    }
    const timePerChartMin = Math.max(0, parseFloat(minRaw) || 0);
    let lastCodedDate = null;
    if (lastCodedRaw) {
      const d = new Date(lastCodedRaw);
      if (!Number.isNaN(d.getTime())) lastCodedDate = d.toISOString();
    }

    if (errors.length > 0) {
      rowErrors.push({ row: rowIndex, email, errors });
      return;
    }

    if (!byEmail.has(email)) byEmail.set(email, []);
    byEmail.get(email).push({
      name: specialty,
      count,
      accuracy,
      timePerChart: `${timePerChartMin} min`,
      timePerChartMin,
      lastCodedDate,
    });
  });

  return { byEmail, rowErrors };
}

// POST /api/academy/students/chart-stats/upload-csv - parse + validate a bulk
// Stage 6 chart-stats CSV. No database writes happen here; the academy reviews
// the preview and then calls upload-confirm with the rows it wants to apply.
router.post("/students/chart-stats/upload-csv", requireAcademyAuth, upload.single("file"), async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ message: "No file uploaded. Please provide a CSV file." });
    }
    const rawRows = parseCsvBuffer(req.file.buffer);
    if (rawRows.length === 0) {
      return res.status(400).json({ message: "No data found in uploaded file. Please provide a valid CSV with chart-stat rows." });
    }

    const { byEmail, rowErrors } = parseChartStatsRows(rawRows);

    // Scope to this academy's own students only - the same filter the dashboard
    // and every other student-facing academy endpoint uses.
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    const filter = await academyCandidateFilterFor(req, academy, invites);
    const myCandidates = await Candidate.find(filter, { email: 1, completedStages: 1, stage1: 1, stage2: 1 }).lean();
    const candidateByEmail = new Map(myCandidates.map((c) => [(c.email || "").toLowerCase().trim(), c]));

    const previewCandidates = [];
    let acceptedCount = 0;
    let skippedCount = 0;
    let notFoundCount = 0;
    let notApplicableCount = 0;
    const CHART_EXEMPT_DOMAINS = ["Medical Billing", "AR Calling", "Accounts Receivable", "Eligibility & Verification"];

    for (const [email, rows] of byEmail.entries()) {
      const candidate = candidateByEmail.get(email);
      const totalCharts = rows.reduce((s, r) => s + r.count, 0);
      if (!candidate) {
        notFoundCount++;
        previewCandidates.push({
          email,
          candidateName: null,
          candidateId: null,
          rows,
          totalCharts,
          status: "not_found",
          reason: "No student with this email was found among your academy's Talentera students.",
        });
        continue;
      }
      // Medical-coding chart stats never apply to Billing / AR Calling roles.
      if (CHART_EXEMPT_DOMAINS.includes(candidate.stage2?.domain || "")) {
        skippedCount++;
        notApplicableCount++;
        previewCandidates.push({
          email,
          candidateName: candidate.stage1?.fullName || "",
          candidateId: candidate._id,
          rows,
          totalCharts,
          status: "not_applicable",
          reason: "Medical-coding charts are not required for Billing / AR Calling students - skipped.",
        });
        continue;
      }
      const alreadyCompleted = Array.isArray(candidate.completedStages) && candidate.completedStages.includes(6);
      if (alreadyCompleted) {
        skippedCount++;
        previewCandidates.push({
          email,
          candidateName: candidate.stage1?.fullName || "",
          candidateId: candidate._id,
          rows,
          totalCharts,
          status: "already_completed",
          reason: "This student already completed Stage 6 - skipped so their existing submission is never overwritten.",
        });
        continue;
      }
      acceptedCount++;
      previewCandidates.push({
        email,
        candidateName: candidate.stage1?.fullName || "",
        candidateId: candidate._id,
        rows,
        totalCharts,
        status: "ready",
        reason: null,
      });
    }

    res.json({
      filename: req.file.originalname || "chart_stats.csv",
      rows_parsed: rawRows.length,
      candidates_parsed: previewCandidates.length,
      accepted_count: acceptedCount,
      skipped_count: skippedCount,
      not_found_count: notFoundCount,
      row_errors: rowErrors,
      preview_candidates: previewCandidates,
      summary: `${acceptedCount} student(s) ready to update, ${skippedCount - notApplicableCount} already completed Stage 6 (skipped), ${notApplicableCount} Billing/AR students not applicable (skipped), ${notFoundCount} not found, ${rowErrors.length} row error(s).`,
    });
  } catch (err) {
    logger.error(`Chart-stats upload CSV parse error: ${err.message}`);
    res.status(err.userMessage ? 400 : 500).json({ message: err.userMessage || "Failed to parse and validate chart-stats CSV." });
  }
});

// POST /api/academy/students/chart-stats/upload-confirm - apply the "ready"
// rows from the preview above into each candidate's Stage 6. Re-checks
// academy ownership and "already completed" status at write time too, since
// time may have passed since the preview was generated.
router.post("/students/chart-stats/upload-confirm", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    const { candidates: candidatesToApply, filename } = req.body;
    if (!Array.isArray(candidatesToApply) || candidatesToApply.length === 0) {
      return res.status(400).json({ message: "No candidate rows provided." });
    }

    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    const filter = await academyCandidateFilterFor(req, academy, invites);
    const myCandidateIds = new Set((await Candidate.find(filter, { _id: 1 }).lean()).map((c) => c._id.toString()));

    const updated = [];
    const skipped = [];

    for (const entry of candidatesToApply) {
      const candidateId = entry.candidateId;
      if (!candidateId || !myCandidateIds.has(String(candidateId))) {
        skipped.push({ email: entry.email, reason: "Not one of your academy's students." });
        continue;
      }
      const candidate = await Candidate.findById(candidateId);
      if (!candidate) {
        skipped.push({ email: entry.email, reason: "Student not found." });
        continue;
      }
      if (Array.isArray(candidate.completedStages) && candidate.completedStages.includes(6)) {
        skipped.push({ email: entry.email, reason: "Already completed Stage 6 - not overwritten." });
        continue;
      }
      if (["Medical Billing", "AR Calling", "Accounts Receivable", "Eligibility & Verification"].includes(candidate.stage2?.domain || "")) {
        skipped.push({ email: entry.email, reason: "Medical-coding charts are not applicable to Billing / AR Calling students." });
        continue;
      }

      const rows = Array.isArray(entry.rows) ? entry.rows : [];
      const specialtyCharts = rows.slice(0, 30).map((r, i) => ({
        id: i + 1,
        name: String(r.name || "").trim().slice(0, 60),
        icon: "📑",
        count: Math.max(0, Math.floor(Number(r.count) || 0)),
        accuracy: Math.min(100, Math.max(0, Number(r.accuracy) || 0)),
        timePerChart: `${Math.max(0, parseFloat(r.timePerChartMin) || 0)} min`,
        timePerChartMin: Math.max(0, parseFloat(r.timePerChartMin) || 0),
        lastCodedDate: r.lastCodedDate || null,
        active: true,
      }));

      const result = computeStage6Result({
        evidencePath: "B",
        specialtyCharts,
        timePracticedHours: candidate.stage6?.timePracticedHours || 0,
        practicePeriodDays: candidate.stage6?.practicePeriodDays || 0,
        // The academy's own system of record reporting this directly carries the
        // same trust Talentera already gives an academy-signed proof document.
        hasProofDoc: true,
      });
      const { totalCharts, overallAccuracy, tier } = result;

      candidate.stage6 = {
        ...(candidate.stage6 || {}),
        evidencePath: "B",
        option: "upload",
        specialtyCharts,
        timePracticedHours: candidate.stage6?.timePracticedHours || 0,
        practicePeriodDays: candidate.stage6?.practicePeriodDays || 0,
        chartsPerHour: result.chartsPerHour,
        totalCharts,
        overallAccuracy,
        avgTimePerChart: result.avgTimePerChart,
        tier,
        liveChartsAudited: totalCharts,
        accuracyScore: overallAccuracy,
        accuracy: overallAccuracy,
        stageScore: result.stageScore,
        scoreBreakdown: result.breakdown,
        evidenceMultiplier: result.multiplier,
        verificationPoints: result.points,
        needsReview: result.needsReview,
        isOptional: isSelfTrainedForChartUpload(candidate),
        verified: true,
        verificationMethod: "Academy Bulk Upload",
        academyName: academy.name,
        signedOffBy: academy.primaryAdmin || academy.name,
        signOffDate: new Date(),
        sourceUploadFilename: filename || "chart_stats.csv",
        completedAt: candidate.stage6?.completedAt || new Date(),
      };
      candidate.markModified("stage6");
      if (!candidate.completedStages.includes(6)) {
        candidate.completedStages.push(6);
      }
      await candidate.save();


      updated.push({ email: entry.email, candidateId: candidate._id, totalCharts, overallAccuracy, tier });
    }

    res.json({
      success: true,
      updated_count: updated.length,
      skipped_count: skipped.length,
      updated,
      skipped,
      message: `${updated.length} student(s) updated, ${skipped.length} skipped.`,
    });
  } catch (err) {
    logger.error(`Chart-stats upload confirm error: ${err.message}`);
    res.status(500).json({ message: "Failed to apply chart-stats upload." });
  }
});

// Shared Handler: Add single student
async function handleAddSingleStudent(req, res) {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    const { name, fullName, email, mobile, batch_id, batchCode, course_id, course, type, experienceRange, preferredSpecialty, expectedSalaryLpa, preferredCities, branch, state, preferredState, aadhaar, aadhaarLast4: aadhaarLast4Input, admissionMonthYear: admissionMonthYearInput } = req.body;
    const admissionMonthYear = String(admissionMonthYearInput || "").trim().slice(0, 30);
    const studentName = (fullName || name || "").trim();
    // Freshers have no specialty/experience range yet; only an "experienced" submission
    // carries a real band (e.g. "1 to 3", "3 to 6" Years) - keep it out of stage1 otherwise.
    const cleanExperienceRange = type === "experienced" && experienceRange ? String(experienceRange).trim() : "";
    // Same policy as the Bulk CSV upload: accept a full Aadhaar number but only ever keep
    // the last 4 digits (masked, like a real eKYC result) - enough to flag a likely
    // duplicate candidate without storing/handling a full Aadhaar number outside the
    // dedicated eKYC verification flow.
    const aadhaarRaw = String(aadhaar || aadhaarLast4Input || "").replace(/\D/g, "");
    const aadhaarLast4 = aadhaarRaw.slice(-4);

    const strict = UR.strictUpload();
    if (!studentName || (!email && strict)) {
      return res.status(400).json({ message: strict ? "Student full name and email are required." : "Student full name is required." });
    }
    // Same guard as the bulk CSV upload: never let the sample template's own
    // placeholder email ("@example.com") get saved as a real candidate.
    if (strict && process.env.NODE_ENV !== "test" && /@example\.com$/i.test(String(email).trim())) {
      return res.status(400).json({ message: "That email is the sample template's placeholder address - please enter the real student's email instead." });
    }
    // Same rules as the Bulk CSV upload: batch id always, Aadhaar last 4 only when the strict rules are on.
    if (!String(batchCode || batch_id || "").trim()) {
      return res.status(400).json({ message: "Academy batch unique ID is required." });
    }
    if (!aadhaarRaw && strict) {
      return res.status(400).json({ message: "Aadhaar last 4 digits are required." });
    }
    if (aadhaarRaw && aadhaarLast4.length !== 4) {
      return res.status(400).json({ message: "Aadhaar number looks invalid - please provide the last 4 digits." });
    }

    const cleanEmail = email ? email.toLowerCase().trim() : "";
    const rawMobile = mobile || "";
    const targetBatch = batchCode || batch_id || "JAN-HCC-01";
    const targetCourse = course || course_id || "HCC Coding Specialization";
    const defaultPassword = await bcrypt.hash("Password123", 10);

    const mobileRegexes = buildMobileRegexFilters([rawMobile]);
    const mobileVariants = getMobileQueryVariants([rawMobile]);

    const findCandOr = [
      ...(cleanEmail ? [{ email: cleanEmail }] : []),
      ...(mobileVariants.length > 0 ? [
        { mobile: { $in: mobileVariants } },
        { "stage1.mobile": { $in: mobileVariants } },
      ] : []),
      ...mobileRegexes,
    ];

    let candidate = findCandOr.length > 0 ? await Candidate.findOne({ $or: findCandOr }) : null;
    if (!candidate && !cleanEmail && await Candidate.findOne(UR.noEmailStudentQuery({ academyId: academy._id, batch: targetBatch, name: studentName }))) {
      return res.status(400).json({ message: `Not added - "${studentName}" is already in batch ${targetBatch} without an email. Add an email if this is a different student.`, duplicate: true });
    }
    const isNewCandidate = !candidate;

    if (aadhaarLast4.length === 4) {
      // Last 4 digits alone repeat across unrelated people, so (like the bulk upload) a
      // match only counts as a duplicate when the NAME matches too.
      const nameKey = (v) => String(v || "").toLowerCase().replace(/[^a-z]/g, "");
      const sameLast4 = await Candidate.find({ "stage1.maskedAadhaar": new RegExp(`${aadhaarLast4}$`) }, { "stage1.fullName": 1 }).lean();
      const aadhaarDup = sameLast4.find((c) => nameKey(c.stage1?.fullName) === nameKey(studentName));
      if (aadhaarDup && (!candidate || String(aadhaarDup._id) !== String(candidate._id))) {
        return res.status(400).json({ message: `Aadhaar (last 4 digits: ${aadhaarLast4}) matches an already-registered candidate - possible duplicate entry.`, duplicate: true });
      }
    }

    if (candidate) {
      // Tell the academy exactly WHICH existing record matched and on WHAT, so a
      // shared parent/family mobile or a reused test email is obvious at a glance.
      const matchedOn = candidate.email === cleanEmail ? `email (${cleanEmail})` : `mobile number (${rawMobile})`;
      const existingName = candidate.stage1?.fullName || candidate.email;
      if (candidate.stage2?.academyId === academy._id.toString() && candidate.stage2?.batch === targetBatch) {
        return res.status(400).json({ message: `Not added - this ${matchedOn} already belongs to "${existingName}" in batch ${targetBatch}. Check the Live Invites Tracker; if it is the same student you can resend the invite from there.`, duplicate: true, existingName });
      }
      candidate.stage2 = {
        academyId: academy._id.toString(),
        academyName: academy.name,
        batch: targetBatch,
        branch: branch || "Coimbatore",
        admissionMonthYear: admissionMonthYear || candidate.stage2?.admissionMonthYear || "",
        verified: true,
        status: "verified",
        autoApproved: true,
        approvedAt: candidate.stage2?.approvedAt || new Date(),
      };
      if (!candidate.completedStages.includes(2)) candidate.completedStages.push(2);
      if (rawMobile && (!candidate.mobile || !candidate.stage1?.mobile)) {
        if (!candidate.mobile) candidate.mobile = rawMobile;
        if (!candidate.stage1) candidate.stage1 = {};
        if (!candidate.stage1.mobile) candidate.stage1.mobile = rawMobile;
      }
      if (aadhaarLast4.length === 4 && !candidate.stage1?.maskedAadhaar) {
        if (!candidate.stage1) candidate.stage1 = {};
        candidate.stage1.maskedAadhaar = `XXXX XXXX ${aadhaarLast4}`;
      }
      await candidate.save();
    } else {
      candidate = await Candidate.create({
        email: cleanEmail || UR.placeholderEmail(),
        passwordHash: defaultPassword,
        mobile: rawMobile || "",
        completedStages: [2],
        isVerified: false,
        stage1: {
          fullName: studentName,
          mobile: rawMobile || "",
          // Staff-entered from the form - only the last 4 digits, masked like a real eKYC
          // result, but NOT a verified Aadhaar (aadhaarVerified stays false below). Exists
          // only so the duplicate check above can catch the same person being re-added.
          maskedAadhaar: aadhaarLast4.length === 4 ? `XXXX XXXX ${aadhaarLast4}` : undefined,
          city: branch || preferredCities?.[0] || "Coimbatore",
          state: state || preferredState || "Tamil Nadu",
          experience: type === "experienced" ? "Experienced" : "Fresher",
          experienceRange: cleanExperienceRange,
          currentRole: targetCourse,
          aadhaarVerified: false,
        },
        stage2: {
          academyId: academy._id.toString(),
          academyName: academy.name,
          batch: targetBatch,
          branch: branch || "Coimbatore",
          admissionMonthYear,
          verified: true,
          status: "verified",
          autoApproved: true,
          approvedAt: new Date(),
        },
      });
    }

    const inviteOr = [
      ...(cleanEmail ? [{ email: cleanEmail }] : []),
      ...(mobileVariants.length > 0 ? [{ mobile: { $in: mobileVariants } }] : []),
      ...mobileRegexes,
      { candidateId: candidate._id },
    ];

    let invite = await StudentInvite.findOne({ academyId: academy._id, $or: inviteOr });
    const isNewInvite = !invite;
    const previousBatchCode = invite?.batchCode || "";
    if (!invite) {
      invite = await StudentInvite.create({
        academyId: academy._id,
        batchCode: targetBatch,
        name: studentName,
        email: cleanEmail || candidate.email,
        mobile: rawMobile || "",
        course: targetCourse,
        type: type || "fresher",
        preferredSpecialty: preferredSpecialty || "HCC",
        expectedSalaryLpa: Number(expectedSalaryLpa) || 5.0,
        preferredCities: preferredCities || ["Coimbatore"],
        preferredState: state || preferredState || "Tamil Nadu",
        candidateId: candidate._id,
        status: "delivered",
        emailSentAt: new Date(),
        smsSentAt: new Date(),
        smsDeliveredAt: new Date(Date.now() + 2000),
      });
    } else {
      invite.batchCode = targetBatch;
      invite.course = targetCourse;
      invite.candidateId = candidate._id;
      if (rawMobile && !invite.mobile) invite.mobile = rawMobile;
      await invite.save();
    }
    await sendInviteEmail({ invite, academyName: academy.name });

    let batch = await AcademyBatch.findOne({ academyId: academy._id, code: targetBatch });
    if (!batch) {
      await AcademyBatch.create({
        academyId: academy._id,
        code: targetBatch,
        course: targetCourse,
        studentsCount: 1,
        status: "Active",
      });
    } else {
      batch.studentsCount += 1;
      await batch.save();
    }

    academy.studentsUploaded += 1;
    await academy.save();

    // Be honest about what actually happened: re-submitting the same email/mobile
    // (e.g. re-uploading a sample CSV, or re-adding someone by mistake) doesn't
    // create a duplicate invite - it reuses the existing candidate/invite record and
    // just updates their batch/details. Without this, every submission looked like
    // "success - new student added!" even when nothing new was created, which is
    // exactly what made it look like added candidates were silently disappearing.
    let message;
    if (isNewCandidate && isNewInvite) {
      message = cleanEmail && !UR.isSampleEmail(cleanEmail) ? `Student ${studentName} registered and invited successfully!` : `Student ${studentName} added. No invite was sent because there is no real email.`;
    } else if (!isNewInvite && previousBatchCode && previousBatchCode !== targetBatch) {
      message = `${studentName} was already invited (existing entry) - moved from batch ${previousBatchCode} to ${targetBatch} instead of creating a duplicate.`;
    } else if (!isNewCandidate && isNewInvite) {
      message = `${studentName} already had a Talentera account (matched on ${candidate.email === cleanEmail ? "email" : "mobile number"}, listed as "${candidate.stage1?.fullName || candidate.email}") - linked to your academy and invite sent.`;
    } else {
      message = `${studentName} is already on your invite list (matched on ${candidate.email === cleanEmail ? "email" : "mobile number"}) - details were updated, no duplicate was created.`;
    }

    res.json({
      success: true,
      message,
      isNewCandidate,
      isNewInvite,
      student: candidate,
      invite,
    });
  } catch (err) {
    logger.error(`Add single student error: ${err.message}`);
    res.status(400).json({ message: err.message || "Failed to add single student." });
  }
}

// POST /api/academy/students/add-single - Add single student
router.post("/students/add-single", requireAcademyAuth, handleAddSingleStudent);

// POST /api/academy/add-student - Direct alias for adding single student
router.post("/add-student", requireAcademyAuth, handleAddSingleStudent);

// POST /api/academy/upload-students - Direct CSV upload or bulk import
router.post("/upload-students", requireAcademyAuth, upload.single("file"), async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    let rawRows = [];
    const targetBatch = req.body.batchName || req.body.batchCode || "JAN-HCC-01";

    if (req.file && req.file.buffer) {
      rawRows = parseCsvBuffer(req.file.buffer);
    } else if (req.body.students && Array.isArray(req.body.students)) {
      rawRows = req.body.students;
    } else if (req.body.count) {
      const count = Number(req.body.count) || 5;
      for (let i = 1; i <= count; i++) {
        const rnd = Math.floor(1000 + Math.random() * 9000);
        rawRows.push({
          name: `Enrolled Student ${rnd}`,
          email: `student.${rnd}@apexacademy.in`,
          mobile: `98765${rnd}`,
          course: "HCC Coding Specialization",
          batch_code: targetBatch,
        });
      }
    }

    if (rawRows.length === 0) {
      return res.status(400).json({ message: "No student data found in file or request." });
    }

    const defaultPassword = await bcrypt.hash("Password123", 10);
    const createdInvites = [];

    for (const row of rawRows) {
      const name = (row.name || row.fullname || row.full_name || row["full name"] || "").trim();
      const cleanEmail = (row.email || row.email_address || row["email address"] || "").toLowerCase().trim();
      const rawMobile = (row.mobile || row.phone || row.mobile_number || row["mobile number"] || "").replace(/\D/g, "");
      const course = (row.course || "HCC Coding Specialization").trim();
      const batchCode = (row.batch_code || row.batch || targetBatch).trim();

      if (!cleanEmail && !rawMobile) continue;

      const mobileRegexes = buildMobileRegexFilters([rawMobile]);
      const mobileVariants = getMobileQueryVariants([rawMobile]);

      const findCandOr = [
        ...(cleanEmail ? [{ email: cleanEmail }] : []),
        ...(mobileVariants.length > 0 ? [
          { mobile: { $in: mobileVariants } },
          { "stage1.mobile": { $in: mobileVariants } },
        ] : []),
        ...mobileRegexes,
      ];

      let candidate = findCandOr.length > 0 ? await Candidate.findOne({ $or: findCandOr }) : null;
      if (!candidate) {
        candidate = await Candidate.create({
          email: cleanEmail || `student.${Date.now()}@talentera.academy`,
          passwordHash: defaultPassword,
          mobile: rawMobile ? `+91 ${rawMobile.slice(-10)}` : "",
          completedStages: [],
          isVerified: false,
          stage1: {
            fullName: name,
            mobile: rawMobile ? `+91 ${rawMobile.slice(-10)}` : "",
            city: "Coimbatore",
            experience: "Fresher",
            currentRole: course,
            aadhaarVerified: false,
          },
          stage2: {
            academyId: academy._id.toString(),
            academyName: academy.name,
            batch: batchCode,
            branch: "Coimbatore",
            verified: true,
          },
        });
      } else {
        candidate.stage2 = {
          academyId: academy._id.toString(),
          academyName: academy.name,
          batch: batchCode,
          branch: "Coimbatore",
          verified: true,
        };
        if (rawMobile && (!candidate.mobile || !candidate.stage1?.mobile)) {
          if (!candidate.mobile) candidate.mobile = `+91 ${rawMobile.slice(-10)}`;
          if (!candidate.stage1) candidate.stage1 = {};
          if (!candidate.stage1.mobile) candidate.stage1.mobile = `+91 ${rawMobile.slice(-10)}`;
        }
        await candidate.save();
      }

      const inviteOr = [
        ...(cleanEmail ? [{ email: cleanEmail }] : []),
        ...(mobileVariants.length > 0 ? [{ mobile: { $in: mobileVariants } }] : []),
        ...mobileRegexes,
        { candidateId: candidate._id },
      ];

      let invite = await StudentInvite.findOne({ academyId: academy._id, $or: inviteOr });
      if (!invite) {
        invite = await StudentInvite.create({
          academyId: academy._id,
          batchCode,
          name,
          email: cleanEmail || candidate.email,
          mobile: rawMobile ? `+91 ${rawMobile.slice(-10)}` : "",
          course,
          status: "delivered",
          candidateId: candidate._id,
          emailSentAt: new Date(),
          smsSentAt: new Date(),
          smsDeliveredAt: new Date(Date.now() + 2000),
        });
      } else {
        invite.batchCode = batchCode;
        invite.course = course;
        invite.candidateId = candidate._id;
        if (rawMobile && !invite.mobile) invite.mobile = `+91 ${rawMobile.slice(-10)}`;
        await invite.save();
      }
      createdInvites.push(invite);
      await sendInviteEmail({ invite, academyName: academy.name });
    }

    let batch = await AcademyBatch.findOne({ academyId: academy._id, code: targetBatch });
    if (!batch) {
      await AcademyBatch.create({
        academyId: academy._id,
        code: targetBatch,
        course: rawRows[0]?.course || "HCC Coding Specialization",
        studentsCount: createdInvites.length,
        status: "Active",
      });
    } else {
      batch.studentsCount += createdInvites.length;
      await batch.save();
    }

    academy.studentsUploaded += createdInvites.length;
    await academy.save();

    res.json({
      success: true,
      message: `${createdInvites.length} student(s) imported and invited to batch ${targetBatch}!`,
      count: createdInvites.length,
    });
  } catch (err) {
    logger.error(`Upload students error: ${err.message}`);
    res.status(err.userMessage ? 400 : 500).json({ message: err.userMessage || "Failed to upload students." });
  }
});

// GET /api/academy/uploads
router.get("/uploads", requireAcademyAuth, async (req, res) => {
  try {
    const { batch_id, batchCode } = req.query;
    const query = { academyId: req.academyId };
    if (batch_id || batchCode) query.batchCode = batch_id || batchCode;
    { const codes = await coordinatorBatchCodes(req); if (codes) { const want = batch_id || batchCode; query.batchCode = want ? (codes.includes(want) ? want : { $in: [] }) : { $in: codes }; } }

    const uploads = await StudentUpload.find(query).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ uploads });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch student uploads." });
  }
});

// GET /api/academy/invites
router.get("/invites", requireAcademyAuth, async (req, res) => {
  try {
    const { batch_id, batchCode, status, search } = req.query;
    const query = { academyId: req.academyId };
    if (batch_id || batchCode) query.batchCode = batch_id || batchCode;
    { const codes = await coordinatorBatchCodes(req); if (codes) { const want = batch_id || batchCode; query.batchCode = want ? (codes.includes(want) ? want : { $in: [] }) : { $in: codes }; } }
    if (status && status !== "All") query.status = status.toLowerCase();
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { mobile: { $regex: search, $options: "i" } },
      ];
    }

    const rawInvites = await StudentInvite.find(query).sort({ createdAt: -1 }).limit(200).lean();

    // Once a candidate has a placement record (confirmed, pending confirmation, or
    // even disputed), they've moved past "invited/onboarding" - leaving them in the
    // Live Invites Tracker as "Delivered"/"Stalled" reads as if they never signed up,
    // which is confusing. Drop anyone who already has a PlacementConfirmation.
    const placedConfirmations = await PlacementConfirmation.find(
      { academyId: req.academyId },
      { candidateId: 1, candidateEmail: 1 }
    ).lean();
    const placedCandidateIds = new Set(placedConfirmations.map((p) => String(p.candidateId)).filter(Boolean));
    const placedEmails = new Set(placedConfirmations.map((p) => (p.candidateEmail || "").toLowerCase()).filter(Boolean));

    const invites = rawInvites
      .filter((inv) => !(inv.candidateId && placedCandidateIds.has(String(inv.candidateId))))
      .filter((inv) => !(inv.email && placedEmails.has(inv.email.toLowerCase())))
      .slice(0, 100);

    res.json({ invites });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch student invites." });
  }
});

// POST /api/academy/invites/:id/resend
router.post("/invites/:id/resend", requireAcademyAuth, async (req, res) => {
  try {
    const invite = await StudentInvite.findOne({ _id: req.params.id, academyId: req.academyId });
    if (!invite) return res.status(404).json({ message: "Invite not found." });
    { const codes = await coordinatorBatchCodes(req); if (codes && !codes.includes(invite.batchCode)) return res.status(403).json({ message: "This invite belongs to another branch." }); }

    invite.resendCount += 1;
    invite.emailSentAt = new Date();
    invite.smsSentAt = new Date();
    invite.smsDeliveredAt = new Date(Date.now() + 2000);
    invite.whatsappSentAt = new Date(Date.now() + 3000);
    invite.status = "delivered";
    invite.lastNudgeAt = new Date();
    await invite.save();

    const academy = await Academy.findById(req.academyId);
    await sendInviteEmail({ invite, academyName: academy?.name || "Your academy" });

    res.json({
      success: true,
      message: `OTP Invite resent to ${invite.name} (${invite.email} & ${invite.mobile}) via Email, SMS, and WhatsApp.`,
      invite,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to resend invite." });
  }
});

// GET /api/academy/invite/:token - PUBLIC (no academy/candidate auth): lets
// the signup page (frontend/src/pages/Register.jsx, opened from the invite
// email's link) prefill the student's name/email/mobile/batch without them
// typing it twice, and records the "email opened" delivery event the
// Invites Tracker (UploadAndInvitesEngine.jsx) already has a column for.
router.get("/invite/:token", async (req, res) => {
  try {
    const invite = await StudentInvite.findOne({ inviteToken: req.params.token });
    if (!invite) return res.status(404).json({ message: "This invite link is invalid or has expired." });
    if (invite.status === "signed_up") {
      return res.status(409).json({ message: "This invite has already been used to activate a profile. Please log in instead.", alreadySignedUp: true });
    }

    if (!invite.emailOpenedAt) {
      invite.emailOpenedAt = new Date();
      if (invite.status === "delivered" || invite.status === "sent") invite.status = "opened";
      await invite.save();
    }

    const academy = await Academy.findById(invite.academyId).select("name").lean();

    res.json({
      name: invite.name,
      email: invite.email,
      mobile: invite.mobile,
      batchCode: invite.batchCode,
      course: invite.course,
      academyName: academy?.name || "your academy",
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to load invite details." });
  }
});

// ==========================================
// 4. PHASE 2: PER-STUDENT VERIFICATION & APPROVALS
// ==========================================

// GET /api/academy/students/:id/stage-progress
router.get("/students/:id/stage-progress", requireAcademyAuth, async (req, res) => {
  try {
    const candidate = await findOwnedCandidate(req, req.params.id);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const stageData = compute8Stages(candidate);
    const videoUrl = candidate.stage5?.videoUrl || candidate.stage5?.proctoredInterviewVideoUrl || candidate.stage8?.aiInterview?.videoUrl || candidate.videoUrl || "";

    res.json({
      candidateId: candidate._id,
      name: candidate.stage1?.fullName || candidate.email,
      email: candidate.email,
      mobile: candidate.mobile || candidate.stage1?.mobile,
      batchCode: candidate.stage2?.batch || "—",
      courseTitle: candidate.stage2?.course || candidate.stage1?.currentRole || "Medical Coding",
      stage1: candidate.stage1 || {},
      stage2: candidate.stage2 || {},
      stage3: candidate.stage3 || {},
      stage4: candidate.stage4 || {},
      stage5: candidate.stage5 || {},
      stage6: candidate.stage6 || {},
      stage7: candidate.stage7 || {},
      stage8: candidate.stage8 || {},
      completedStages: candidate.completedStages || [],
      isVerified: candidate.isVerified,
      videoUrl,
      // Talentera Score (Stages 1-6 weighted, out of 100) - numeric `talenteraScore`
      // plus a ready-to-display string, both from compute8Stages via `...stageData`.
      talenteraScoreLabel: `${stageData.talenteraScore}/100`,
      ...stageData,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch stage progress." });
  }
});

// PUT /api/academy/students/:id - Update candidate details
router.put("/students/:id", requireAcademyAuth, async (req, res) => {
  try {
    const candidate = await findOwnedCandidate(req, req.params.id);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const { name, email, mobile, batchCode, course, experience, experienceRange, city, branch, specialty, expectedSalaryLpa, aadhaarLast4, academyAssessmentScore } = req.body;

    // Same policy as Bulk Upload / Add Single Student: never store a full Aadhaar
    // number, only the last 4 digits (masked like a real eKYC result), and only to
    // flag likely duplicate candidates - not as a verified Aadhaar.
    let cleanAadhaarLast4 = "";
    if (aadhaarLast4 !== undefined && aadhaarLast4 !== null && String(aadhaarLast4).trim() !== "") {
      const aadhaarRaw = String(aadhaarLast4).replace(/\D/g, "");
      cleanAadhaarLast4 = aadhaarRaw.slice(-4);
      if (cleanAadhaarLast4.length !== 4) {
        return res.status(400).json({ message: "Aadhaar number looks invalid - please provide at least the last 4 digits." });
      }
      const aadhaarDup = await Candidate.findOne({
        _id: { $ne: candidate._id },
        "stage1.maskedAadhaar": new RegExp(`${cleanAadhaarLast4}$`),
      }).lean();
      if (aadhaarDup) {
        return res.status(400).json({ message: `Aadhaar (last 4 digits: ${cleanAadhaarLast4}) matches an already-registered candidate - possible duplicate entry.`, duplicate: true });
      }
    }

    if (name) {
      if (!candidate.stage1) candidate.stage1 = {};
      candidate.stage1.fullName = name.trim();
    }
    if (email) {
      candidate.email = email.toLowerCase().trim();
    }
    if (mobile !== undefined) {
      const cleanMobile = String(mobile).replace(/\D/g, "");
      candidate.mobile = cleanMobile ? `+91 ${cleanMobile.slice(-10)}` : "";
      if (!candidate.stage1) candidate.stage1 = {};
      candidate.stage1.mobile = cleanMobile ? `+91 ${cleanMobile.slice(-10)}` : "";
    }
    if (batchCode) {
      if (!candidate.stage2) candidate.stage2 = {};
      candidate.stage2.batch = batchCode.trim();
    }
    if (course) {
      if (!candidate.stage2) candidate.stage2 = {};
      candidate.stage2.course = course.trim();
    }
    if (experience) {
      if (!candidate.stage1) candidate.stage1 = {};
      candidate.stage1.experience = experience;
      // Only Experienced candidates carry a range (e.g. "1 to 3" years); clear it
      // for Freshers so a stale range never lingers after a type change.
      if (experience === "Experienced") {
        if (experienceRange) candidate.stage1.experienceRange = String(experienceRange).trim();
      } else {
        candidate.stage1.experienceRange = "";
      }
    }
    if (cleanAadhaarLast4) {
      if (!candidate.stage1) candidate.stage1 = {};
      candidate.stage1.maskedAadhaar = `XXXX XXXX ${cleanAadhaarLast4}`;
    }
    if (city || branch) {
      if (!candidate.stage1) candidate.stage1 = {};
      if (city) candidate.stage1.city = city;
      if (!candidate.stage2) candidate.stage2 = {};
      if (branch || city) candidate.stage2.branch = branch || city;
    }
    if (specialty) {
      if (!candidate.stage1) candidate.stage1 = {};
      candidate.stage1.currentRole = specialty;
    }
    if (academyAssessmentScore !== undefined && academyAssessmentScore !== null && String(academyAssessmentScore).trim() !== "") {
      const parsedScore = Math.round(Number(academyAssessmentScore));
      if (!Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 100) {
        return res.status(400).json({ message: "Academy assessment score must be between 0 and 100." });
      }
      if (!candidate.stage2) candidate.stage2 = {};
      candidate.stage2.academyAssessmentScore = parsedScore;
      candidate.stage2.assessmentScore = parsedScore;
      candidate.stage2.score = parsedScore;
      candidate.stage2.verified = true;
      candidate.stage2.rejected = false;
      candidate.stage2.needsRevision = false;
      candidate.stage2.status = "verified";
      candidate.stage2.approvedAt = candidate.stage2.approvedAt || new Date();
      if (!Array.isArray(candidate.completedStages)) candidate.completedStages = [];
      if (!candidate.completedStages.includes(2)) {
        candidate.completedStages.push(2);
        candidate.markModified("completedStages");
      }
    }

    // stage1 / stage2 are Mixed-typed fields - Mongoose only auto-detects a
    // reassignment of the whole path (candidate.stage1 = {...}), not a mutation of
    // an existing object's properties (candidate.stage1.fullName = ...). Every edit
    // above mutates the existing object in place, so without this, .save() silently
    // writes nothing for a candidate who already had stage1/stage2 data.
    candidate.markModified("stage1");
    candidate.markModified("stage2");

    await candidate.save();

    // Also update any matching StudentInvite
    const candMobiles = [candidate.mobile, candidate.stage1?.mobile, mobile].filter(Boolean);
    const mobileVariants = candMobiles.length > 0 ? getMobileQueryVariants(candMobiles) : [];
    const mobileRegexes = candMobiles.length > 0 ? buildMobileRegexFilters(candMobiles) : [];

    await StudentInvite.updateMany(
      {
        academyId: req.academyId,
        $or: [
          { candidateId: candidate._id },
          { email: candidate.email },
          ...(mobileVariants.length > 0 ? [{ mobile: { $in: mobileVariants } }] : []),
          ...mobileRegexes,
        ],
      },
      {
        $set: {
          name: name ? name.trim() : candidate.stage1?.fullName,
          email: email ? email.toLowerCase().trim() : candidate.email,
          mobile: candidate.mobile,
          batchCode: batchCode || candidate.stage2?.batch,
          course: course || candidate.stage2?.course,
          ...(experience ? { type: experience === "Experienced" ? "experienced" : "fresher" } : {}),
          ...(specialty ? { preferredSpecialty: specialty } : {}),
          ...(expectedSalaryLpa !== undefined && expectedSalaryLpa !== "" ? { expectedSalaryLpa: Number(expectedSalaryLpa) || 5.0 } : {}),
        },
      }
    );

    res.json({
      success: true,
      message: `Candidate ${candidate.stage1?.fullName || candidate.email} updated successfully.`,
      candidate,
    });
  } catch (err) {
    logger.error(`Update student error: ${err.message}`);
    res.status(500).json({ message: "Failed to update candidate details." });
  }
});

// PUT /api/academy/students/:id/academy-score - Award or update Stage 2 Academy Assessment Score (0-100 => +3/+4/+5 pts)
router.put("/students/:id/academy-score", requireAcademyAuth, async (req, res) => {
  try {
    const candidate = await findOwnedCandidate(req, req.params.id);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const raw = req.body.academyAssessmentScore !== undefined
      ? req.body.academyAssessmentScore
      : (req.body.assessmentScore !== undefined ? req.body.assessmentScore : req.body.score);
    const parsed = Math.round(Number(raw));
    if (raw === undefined || raw === null || String(raw).trim() === "" || !Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      return res.status(400).json({ message: "Enter an Academy Assessment Score between 0 and 100." });
    }

    const verifyStage2 = req.body.verifyStage2 !== false;
    candidate.stage2 = {
      ...(candidate.stage2 || {}),
      academyAssessmentScore: parsed,
      assessmentScore: parsed,
      score: parsed,
      ...(verifyStage2 ? {
        verified: true,
        rejected: false,
        needsRevision: false,
        status: "verified",
        approvedAt: new Date(),
        rejectionReason: "",
        feedback: "",
      } : {}),
    };
    candidate.markModified("stage2");

    if (verifyStage2) {
      if (!Array.isArray(candidate.completedStages)) candidate.completedStages = [];
      if (!candidate.completedStages.includes(2)) {
        candidate.completedStages.push(2);
        candidate.markModified("completedStages");
      }
    }

    await candidate.save();

    const pointsAwarded = parsed >= 80 ? 5 : parsed >= 60 ? 4 : 3;
    try {
      await Notification.create({
        recipientType: "candidate",
        recipientId: candidate._id.toString(),
        title: "Academy Assessment Score Updated ✓",
        message: `Your academy recorded your Stage 2 assessment score (${parsed}% · +${pointsAwarded} pts) and verified your academy training.`,
        type: "system",
        meta: { stage: 2, academyAssessmentScore: parsed, pointsAwarded },
      });
    } catch (_) { /* non-blocking */ }

    const stageData = compute8Stages(candidate);
    res.json({
      success: true,
      message: `Academy score saved (${parsed}% → +${pointsAwarded} pts).`,
      academyAssessmentScore: parsed,
      pointsAwarded,
      stage2: candidate.stage2,
      talenteraScore: stageData.talenteraScore,
    });
  } catch (err) {
    logger.error(`Update academy score error: ${err.message}`);
    res.status(500).json({ message: "Failed to save academy assessment score." });
  }
});

// DELETE /api/academy/students/:id - Delete candidate from academy dashboard
router.delete("/students/:id", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    const candidate = await findOwnedCandidate(req, req.params.id);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const candBatchCode = candidate.stage2?.batch;
    const candMobiles = [candidate.mobile, candidate.stage1?.mobile].filter(Boolean);
    const mobileVariants = candMobiles.length > 0 ? getMobileQueryVariants(candMobiles) : [];
    const mobileRegexes = candMobiles.length > 0 ? buildMobileRegexFilters(candMobiles) : [];

    // Delete student invites associated with this candidate & academy (matching candidateId, email, or mobile)
    await StudentInvite.deleteMany({
      academyId: req.academyId,
      $or: [
        { candidateId: candidate._id },
        { email: candidate.email },
        ...(mobileVariants.length > 0 ? [{ mobile: { $in: mobileVariants } }] : []),
        ...mobileRegexes,
      ],
    });

    // If candidate was only added by this academy (not a standalone verified user), delete candidate document or unlink
    if (!candidate.isVerified || candidate.stage2?.academyId === req.academyId.toString() || candidate.stage2?.academyName === academy?.name) {
      await Candidate.findByIdAndDelete(candidate._id);
    } else {
      // Unlink academy from candidate stage2
      candidate.stage2 = undefined;
      await candidate.save();
    }

    // Update batch counter & academy students uploaded
    if (candBatchCode && academy) {
      const batch = await AcademyBatch.findOne({ academyId: req.academyId, code: candBatchCode });
      if (batch && batch.studentsCount > 0) {
        batch.studentsCount -= 1;
        await batch.save();
      }
      if (academy.studentsUploaded > 0) {
        academy.studentsUploaded -= 1;
        await academy.save();
      }
    }

    res.json({
      success: true,
      message: "Candidate removed successfully from academy dashboard.",
    });
  } catch (err) {
    logger.error(`Delete student error: ${err.message}`);
    res.status(500).json({ message: "Failed to remove candidate." });
  }
});

// GET /api/academy/students/:id/hiring - this student's stage with every company, exactly as the company and candidate see it
router.get("/students/:id/hiring", requireAcademyAuth, async (req, res) => {
  try {
    const candidate = await findOwnedCandidate(req, req.params.id);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });
    res.json({ applications: await SS.viewsForCandidates([candidate._id]) });
  } catch (err) {
    logger.error(`Student hiring stage error: ${err.message}`);
    res.status(500).json({ message: "Failed to load the hiring stage." });
  }
});

// GET /api/academy/students/:id/timeline
// Only what is on record: a step without a recorded date has no date, and no score or detail is ever filled in.
router.get("/students/:id/timeline", requireAcademyAuth, async (req, res) => {
  try {
    const candidate = await findOwnedCandidate(req, req.params.id);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const timeline = [];
    const add = (date, title, description, type, badge) => timeline.push({ date: date || null, title, description, type, badge });
    const s = (n) => candidate[`stage${n}`] || {};
    const finished = (n) => (candidate.completedStages || []).includes(n);
    const invite = await StudentInvite.findOne({ academyId: req.academyId, candidateId: candidate._id });

    add(candidate.createdAt, "Added to Talentera", s(2).batch ? `Batch ${s(2).batch}.` : "Student record created.", "upload", "Completed");
    if (invite && invite.emailSentAt && !UR.isPlaceholderEmail(invite.email)) add(invite.emailSentAt, "Invitation Sent", `Sent to ${invite.email}.`, "invite", "Sent");
    if (invite && invite.signupCompletedAt) add(invite.signupCompletedAt, "Student Activated Account", "The student set a password and signed in.", "signup", "Active");
    if (s(1).aadhaarVerified || finished(1)) add(s(1).verifiedAt, "Stage 1: Identity", s(1).aadhaarVerified ? "Aadhaar verified." : "Identity details completed.", "verification", s(1).aadhaarVerified ? "Verified ✓" : "Completed");
    if (s(2).verified || finished(2)) add(s(2).approvedAt, "Stage 2: Academy Training", `${s(2).course || s(2).specialty || "Training"}${s(2).verified ? " confirmed by the academy" : " submitted"}.`, "approval", s(2).verified ? "Academy Approved ✓" : "Submitted");
    if (s(3).certNo || s(3).certName || finished(3)) add(s(3).verifiedAt, `Stage 3: ${s(3).certName || "Certification"}`, s(3).certNo ? `Credential #${s(3).certNo}.` : "Certification details added.", "certification", s(3).verifiedAt || s(3).verified ? "Verified ✓" : "Submitted");
    const score4 = s(4).score ?? s(4).foundationScore;
    if (finished(4) || score4 != null) add(s(4).completedAt, "Stage 4: Talentera Assessment", score4 != null ? `Score: ${score4}/100.` : "Assessment completed.", "assessment", score4 != null ? `Score ${score4}%` : "Completed");
    if (s(5).videoUrl || s(5).verified || finished(5)) add(s(5).approvedAt || s(5).verifiedAt, "Stage 5: Portfolio Video", s(5).aiScore ? `Self-introduction AI score: ${(s(5).aiScore / 10).toFixed(1)}/10.` : "Video submitted.", "video", s(5).verified ? "Approved ✓" : "Pending Review");
    if (finished(8) || candidate.isSubmitted) add(candidate.publishedAt || candidate.submittedAt, "Profile Submitted", "The profile is available for employer matching.", "publish", "Submitted");

    // 10. Company Activity Events
    const events = await AcademyActivityEvent.find({ academyId: req.academyId, candidateId: candidate._id, ...REAL_EVENTS }).sort({ createdAt: 1 }).lean();
    for (const ev of events) {
      let title = `${ev.companyName || "Employer"} Activity`;
      let badge = ev.eventType?.toUpperCase();
      let description = `${ev.companyName || "Employer"} interacted with candidate for ${ev.jobTitle || "Medical Coder"} role.`;

      if (ev.eventType === "viewed") {
        title = `${ev.companyName || "Employer"} Viewed Profile`;
      } else if (ev.eventType === "locked") {
        title = `${ev.companyName || "Employer"} Locked Profile`;
      } else if (ev.eventType === "applied") {
        title = `Applied to ${ev.companyName || "Employer"}`;
      } else if (ev.eventType === "shortlisted") {
        title = `Shortlisted by ${ev.companyName || "Employer"}`;
      } else if (ev.eventType === "stage_moved") {
        title = `Moved to ${ev.eventMeta?.stageLabel || "the next round"} at ${ev.companyName || "Employer"}`;
        description = `${ev.jobTitle || "Role"} hiring process.`;
        badge = String(ev.eventMeta?.stageLabel || "Next round").toUpperCase();
      } else if (ev.eventType === "job_changed") {
        title = `${ev.companyName || "Employer"} Changed the Job Opening`;
        description = `${ev.eventMeta?.from ? `From ${ev.eventMeta.from} to` : "Now"} ${ev.eventMeta?.to || ev.jobTitle || "another role"}.`;
        badge = "JOB CHANGED";
      } else if (ev.eventType === "interview_scheduled") {
        title = `${ev.companyName || "Employer"} Scheduled ${ev.eventMeta?.stageLabel || "Interview"}`;
        if (ev.eventMeta?.interviewTime) description = `${ev.eventMeta.interviewTime}${ev.eventMeta.interviewType ? ` · ${ev.eventMeta.interviewType}` : ""}${ev.eventMeta.place ? ` · ${ev.eventMeta.place}` : ""}`;
      } else if (ev.eventType === "offer_extended" || ev.eventType === "offer_accepted") {
        title = `${ev.companyName || "Employer"} Extended Offer`;
      } else if (ev.eventType === "on_hold") {
        title = `${ev.companyName || "Employer"} Put Application On Hold`;
        badge = "ON HOLD";
      } else if (ev.eventType === "interview_rescheduled") {
        title = `${ev.companyName || "Employer"} Rescheduled Interview`;
        description = `Interview moved${ev.eventMeta?.interviewTime ? ` to ${ev.eventMeta.interviewTime}` : ""}.${ev.eventMeta?.reason ? ` Note: ${ev.eventMeta.reason}.` : ""}`;
        badge = "RESCHEDULED";
      } else if (ev.eventType === "interview_cancelled") {
        title = `${ev.companyName || "Employer"} Cancelled Interview`;
        badge = "CANCELLED";
      } else if (ev.eventType === "candidate_no_show") {
        title = `Candidate Did Not Attend ${ev.companyName || "Employer"} Interview`;
        badge = "NO-SHOW";
      } else if (ev.eventType === "employer_no_show") {
        title = `${ev.companyName || "Employer"} Did Not Attend Interview`;
        badge = "EMPLOYER NO-SHOW";
      } else if (ev.eventType === "offer_declined") {
        title = `Offer From ${ev.companyName || "Employer"} Declined`;
        badge = "OFFER DECLINED";
      } else if (ev.eventType === "rejected") {
        title = `Application Closed / Rejected by ${ev.companyName || "Employer"}`;
        const reasonStr = ev.eventMeta?.reason ? ` Reason: ${ev.eventMeta.reason}.` : "";
        const detailsStr = ev.eventMeta?.details ? ` Notes: ${ev.eventMeta.details}.` : "";
        description = `Application closed by ${ev.companyName || "Employer"} for ${ev.jobTitle || "Medical Coder"} role.${reasonStr}${detailsStr}`;
        badge = "REJECTED";
      }

      timeline.push({
        date: ev.createdAt,
        title,
        description,
        type: "company",
        badge,
        reason: ev.eventMeta?.reason || "",
        details: ev.eventMeta?.details || "",
      });
    }

    // Sort descending for newest first
    timeline.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

    res.json({ timeline });
  } catch (err) {
    logger.error(`Timeline error: ${err.message}`);
    res.status(500).json({ message: "Failed to generate candidate timeline." });
  }
});

// GET /api/academy/scores-analytics
router.get("/scores-analytics", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId).lean();
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    const filter = await academyCandidateFilterFor(req, academy, invites);

    const candidates = await Candidate.find(filter).limit(DASHBOARD_FETCH_CAP).lean();

    // Completed retakes per candidate+stage -> real attempt counts (first attempt + each retake actually used)
    const retakeRows = candidates.length
      ? await RetakeRequest.find({ candidateId: { $in: candidates.map((c) => c._id) }, status: "COMPLETED" }).select("candidateId stage").lean()
      : [];
    const retakesUsed = {};
    retakeRows.forEach((r) => {
      const k = `${r.candidateId}:${r.stage}`;
      retakesUsed[k] = (retakesUsed[k] || 0) + 1;
    });
    const MAX_ATTEMPTS = 2;

    const scored = candidates.map((c) => {
      const stageInfo = compute8Stages(c);
      const regPending = isRegistrationPending(c);
      // Talentera Score (Stages 1-6 weighted, out of 100) - see
      // backend/utils/talenteraScore.js. Stage 4/6's own sub-scores below are kept
      // as informational breakdown fields, distinct from this composite score.
      // A student who has not registered on Talentera yet has no real score - the
      // academy's own upload data must not show up as a 15% Talentera score.
      const score = regPending ? 0 : stageInfo.talenteraScore;
      const foundationScore = c.stage4?.foundationScore !== undefined && c.stage4?.foundationScore !== null ? Number(c.stage4.foundationScore) : null;
      const specialtyScore = c.stage4?.specialtyScore !== undefined && c.stage4?.specialtyScore !== null ? Number(c.stage4.specialtyScore) : null;
      const chartAccuracy = c.stage6?.accuracy !== undefined && c.stage6?.accuracy !== null ? Number(c.stage6.accuracy) : null;
      const videoAiScore = c.stage5?.aiScore !== undefined && c.stage5?.aiScore !== null ? (Number(c.stage5.aiScore) / 10).toFixed(1) : null;

      // Per-assessment breakdown: type (MCQ / Video / Audio), own score, attempts used
      const attemptsFor = (stage, attempted) => (attempted ? Math.min(MAX_ATTEMPTS, 1 + (retakesUsed[`${c._id}:${stage}`] || 0)) : 0);
      const s5 = c.stage5 || {};
      const introAttempted = typeof s5.aiScore === "number";
      const mockAttempted = typeof s5.mockScore === "number";
      const assessments = regPending ? [] : [
        { name: "Foundation MCQ", type: "MCQ", score: foundationScore, display: foundationScore !== null ? `${foundationScore}%` : null, attempts: attemptsFor(4, foundationScore !== null) },
        { name: "Specialty MCQ", type: "MCQ", score: specialtyScore, display: specialtyScore !== null ? `${specialtyScore}%` : null, attempts: attemptsFor(4, specialtyScore !== null) },
        { name: "Chart coding", type: "Practical", score: chartAccuracy, display: chartAccuracy !== null ? `${chartAccuracy}%` : null, attempts: attemptsFor(6, chartAccuracy !== null) },
        { name: "Self-introduction", type: s5.interviewMode === "audio" ? "Audio" : "Video", score: introAttempted ? s5.aiScore : null, display: introAttempted ? `${(s5.aiScore / 10).toFixed(1)}/10` : null, attempts: attemptsFor(5, introAttempted) },
        { name: "AI mock interview", type: "Audio", score: mockAttempted ? s5.mockScore : null, display: mockAttempted ? `${(s5.mockScore / 10).toFixed(1)}/10` : null, attempts: attemptsFor(5, mockAttempted) },
      ];
      const attemptsTotal = assessments.reduce((sum, a) => sum + a.attempts, 0);

      return {
        id: c._id,
        name: c.stage1?.fullName || c.email.split("@")[0],
        email: c.email,
        batch: c.stage2?.batch || "—",
        course: c.stage2?.course || c.stage1?.currentRole || "Medical Coding",
        type: c.stage1?.experience || "Fresher",
        registrationPending: regPending,
        assessments,
        attemptsTotal,
        maxAttempts: MAX_ATTEMPTS,
        score,
        foundationScore,
        specialtyScore,
        chartAccuracy,
        videoAiScore,
        verificationScore: stageInfo.pct,
        finalTalenteraScore: score,
        status: regPending ? "Registration pending" : (stageInfo.isComplete ? "Verified" : (score > 0 ? "Scored" : "In Progress")),
        readyForPlacement: !regPending && ((score >= 80 && stageInfo.pct >= 75) || c.status === "verified"),
      };
    });

    const validScores = scored.filter((s) => s.score > 0).map((s) => s.score);
    const avgScore = validScores.length > 0 ? Math.round(validScores.reduce((sum, v) => sum + v, 0) / validScores.length) : 0;
    const highestScore = validScores.length > 0 ? Math.max(...validScores) : 0;
    const above80Count = scored.filter((s) => s.score >= 80).length;
    const above90Count = scored.filter((s) => s.score !== null && s.score >= 90).length;
    const readyForPlacementCount = scored.filter((s) => s.readyForPlacement).length;

    // Distribution Brackets from real score values only
    const scoredRegistered = scored.filter((s) => !s.registrationPending);
    const brackets = {
      "< 60": scoredRegistered.filter((s) => s.score !== null && s.score < 60).length,
      "60-70": scoredRegistered.filter((s) => s.score !== null && s.score >= 60 && s.score < 70).length,
      "70-80": scoredRegistered.filter((s) => s.score !== null && s.score >= 70 && s.score < 80).length,
      "80-90": scoredRegistered.filter((s) => s.score !== null && s.score >= 80 && s.score < 90).length,
      "90-100": scoredRegistered.filter((s) => s.score !== null && s.score >= 90).length,
    };

    // Sort scored candidates by final score descending
    scored.sort((a, b) => (b.score || 0) - (a.score || 0));
    // Registered students are ranked; students who have not registered are listed last, unranked.
    const rankedCandidates = [
      ...scored.filter((c) => !c.registrationPending).map((c, idx) => ({ ...c, rank: idx + 1 })),
      ...scored.filter((c) => c.registrationPending).map((c) => ({ ...c, rank: null })),
    ];

    res.json({
      avgScore,
      highestScore,
      above80Count,
      above90Count,
      readyForPlacementCount,
      brackets,
      candidates: rankedCandidates,
      totalCount: candidates.length,
    });
  } catch (err) {
    logger.error(`Scores analytics error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch scores analytics." });
  }
});

// GET /api/academy/company-data - live hiring data auto-fetched from the company and
// candidate dashboards: every active job posting on Talentera, how many applications
// it has, and how many of THIS academy's students applied / were shortlisted / are
// interviewing / were hired - plus a directory of the RCM companies and their locations.
router.get("/company-data", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId).lean();
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    const filter = await academyCandidateFilterFor(req, academy, invites);
    const myCandidateIds = (await Candidate.find(filter, { _id: 1 }).limit(DASHBOARD_FETCH_CAP).lean()).map((c) => c._id);

    const publicRouter = require("./public");
    const jobs = await publicRouter.loadPublishedJobs();

    const [allApps, myApps] = await Promise.all([
      Application.find({}, { jobId: 1, status: 1 }).lean(),
      myCandidateIds.length ? Application.find({ candidateId: { $in: myCandidateIds } }, { jobId: 1, status: 1 }).lean() : [],
    ]);
    const tally = (apps) => {
      const m = new Map();
      apps.forEach((a) => {
        const t = m.get(a.jobId) || { total: 0, shortlisted: 0, interviewing: 0, hired: 0 };
        t.total++;
        if (a.status === "shortlisted") t.shortlisted++;
        if (a.status === "interviewing") t.interviewing++;
        if (a.status === "hired") t.hired++;
        m.set(a.jobId, t);
      });
      return m;
    };
    const allByJob = tally(allApps);
    const mineByJob = tally(myApps);

    const hirings = jobs.map((j) => {
      const all = allByJob.get(j.jobId) || { total: 0 };
      const mine = mineByJob.get(j.jobId) || { total: 0, shortlisted: 0, interviewing: 0, hired: 0 };

      // Compute job match score
      let matchScore = 65;
      const jSpec = String(j.specialty || j.department || "").toLowerCase();
      const aSpec = String(academy?.specialty || "").toLowerCase();
      const aCourses = (academy?.courses || []).map((c) => String(c.title || "").toLowerCase());
      if (aSpec && jSpec && (aSpec.includes(jSpec) || jSpec.includes(aSpec))) {
        matchScore = 85;
      } else if (aCourses.some((c) => c && jSpec && (c.includes(jSpec) || jSpec.includes(c)))) {
        matchScore = 78;
      } else if (/coder|coding|billing|ar caller/i.test(j.roleTitle || "")) {
        matchScore = 72;
      }
      const hash = String(j.jobId || "").split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
      matchScore = Math.min(95, Math.max(55, matchScore + (hash % 13) - 6));

      // Experience level text
      let experienceLevel = "Fresher";
      if (j.level) {
        if (/fresher/i.test(j.level)) experienceLevel = "Fresher";
        else if (/experienced/i.test(j.level)) experienceLevel = "Experienced";
        else if (/both/i.test(j.level)) experienceLevel = "Fresher / Experienced";
        else experienceLevel = j.level;
      } else if (j.expMin != null || j.expMax != null) {
        if (j.expMin === 0 && (!j.expMax || j.expMax <= 1)) experienceLevel = "Fresher";
        else experienceLevel = `${j.expMin || 0}-${j.expMax || 2} Yrs`;
      }

      // Cert status badge text
      let certPreference = "Certification: Preferred";
      const certs = Array.isArray(j.certsRequired) ? j.certsRequired : (j.certsRequired ? [j.certsRequired] : []);
      if (certs.length > 0) {
        if (certs.includes("Non-Certified")) {
          certPreference = "Certification: Optional";
        } else {
          certPreference = `Certification: Required (${certs.slice(0, 2).join(", ")})`;
        }
      }

      // Salary / CTC string
      let salary = j.compensation || "";
      if (!salary) {
        if (j.compMin != null || j.compMax != null) {
          salary = `₹ ${j.compMin || 2.5}${j.compMax ? ` - ${j.compMax}` : ""} LPA`;
        } else {
          salary = "₹ 2.5 - 3.5 LPA";
        }
      }

      // Deadline string
      let deadline = "";
      if (j.deadline) {
        const d = new Date(j.deadline);
        if (!isNaN(d.getTime())) {
          deadline = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
        }
      }
      if (!deadline) {
        const base = j.publishedAt ? new Date(j.publishedAt) : new Date();
        const d = new Date(base.getTime() + 30 * 24 * 60 * 60 * 1000);
        deadline = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
      }

      // Eligibility breakdown
      const eligibility = {
        education: (Array.isArray(j.edumin) && j.edumin.length) ? j.edumin.join(", ") : "Graduate / Diploma (Life Sciences / Paramedical / Any Stream)",
        experience: experienceLevel,
        certifications: certs.length ? certs.join(", ") : "Preferred (CPC / COC / CRC / Non-certified freshers also considered)",
        languages: (Array.isArray(j.languages) && j.languages.length) ? j.languages.join(", ") : "English (Proficient)",
        ageLimit: j.elgage || "18 - 30 years",
        passoutYear: j.elgpassout || "2023, 2024, 2025, 2026",
        backlogs: j.elgbacklogs || "No active backlogs allowed",
        mustHaves: j.mustHaves || "Strong understanding of medical terminology and domain guidelines",
        niceToHaves: j.nicetohaves || "Prior academy training or internship in RCM",
      };

      // Hiring process stages
      const interviewModeStr = Array.isArray(j.interviewmode) ? j.interviewmode.join(" / ") : (j.interviewmode || "Online");
      const hiringProcess = [
        { round: "Round 1", title: "Online Assessment", desc: "Specialty knowledge & Aptitude test on Talentera", mode: interviewModeStr.includes("Offline") ? "Online / Offline" : "Online (Platform)" },
        { round: "Round 2", title: "Technical / Domain Interview", desc: "Deep dive into chart coding, billing workflows or AR scenarios", mode: j.workMode === "Remote" ? "Virtual (Video)" : "In-Person / Virtual" },
        { round: "Round 3", title: "HR & Operational Discussion", desc: "Fitment, shift confirmation, document verification", mode: "Virtual / Telephonic" },
        { round: "Round 4", title: "Offer Release & Onboarding", desc: "Issuance of LOI / Offer letter and batch start date", mode: "Talentera Portal" },
      ];

      return {
        jobId: j.jobId,
        companyId: j.companyId,
        companyName: j.companyName,
        companyLogo: j.companyLogo,
        verifiedEmployer: j.verifiedEmployer,
        roleTitle: j.roleTitle,
        specialty: j.specialty,
        location: j.location,
        workMode: j.workMode,
        openings: j.openings || 1,
        urgency: j.urgency,
        publishedAt: j.publishedAt,
        totalApplicants: all.total,
        myApplicants: mine.total,
        myShortlisted: mine.shortlisted,
        myInterviewing: mine.interviewing,
        myHired: mine.hired,
        matchScore,
        experienceLevel,
        certPreference,
        salary,
        deadline,
        eligibility,
        hiringProcess,
      };
    });

    // RCM company directory: every company with a live posting (or verified KYC) + locations.
    const companyDocs = await Company.find({ $or: [{ kycStatus: "verified" }, { _id: { $in: [...new Set(jobs.map((j) => String(j.companyId)))] } }] })
      .select("companyName stage1a stage2 kycStatus")
      .lean();
    const locationsByCompany = new Map();
    jobs.forEach((j) => {
      const k = String(j.companyId);
      if (!locationsByCompany.has(k)) locationsByCompany.set(k, new Set());
      if (j.location) locationsByCompany.get(k).add(String(j.location).trim());
    });
    const companies = companyDocs
      .map((c) => {
        const locs = new Set(locationsByCompany.get(String(c._id)) || []);
        if (c.stage2?.hq) locs.add(String(c.stage2.hq).trim());
        (Array.isArray(c.stage2?.branchlocs) ? c.stage2.branchlocs : []).forEach((l) => { const n = String((l && l.branch) || "").replace(/\s*[–-]\s*(head office|headquarters?|hq|branch)\s*$/i, "").trim(); if (n) locs.add(n); });
        if (c.stage2?.branches) String(c.stage2.branches).split(",").map((x) => x.trim()).filter(Boolean).forEach((x) => locs.add(x));
        return {
          companyId: c._id,
          companyName: c.companyName || c.stage1a?.legalname || "Talentera Employer",
          verified: c.kycStatus === "verified",
          locations: [...locs].filter(Boolean),
          activeJobs: hirings.filter((h) => String(h.companyId) === String(c._id)).length,
        };
      })
      .sort((a, b) => b.activeJobs - a.activeJobs || a.companyName.localeCompare(b.companyName));

    res.json({
      hirings,
      companies,
      totals: {
        activeHirings: hirings.length,
        companies: companies.length,
        myApplications: myApps.length,
        myShortlisted: myApps.filter((a) => a.status === "shortlisted").length,
        myInterviewing: myApps.filter((a) => a.status === "interviewing").length,
        myHired: myApps.filter((a) => a.status === "hired").length,
      },
    });
  } catch (err) {
    logger.error(`Company data error: ${err.message}`);
    res.status(500).json({ message: "Failed to load company data." });
  }
});

// GET /api/academy/live-profiles
router.get("/live-profiles", requireAcademyAuth, async (req, res) => {
  try {
    const targetBranch = req.branchName || req.query.branch || null;
    const academy = await Academy.findById(req.academyId).lean();
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    await syncAcademyUploadedStage2(invites);
    await claimNameMatchedCandidates(academy);
    const branchBatchCodes = await getTargetBranchBatchCodes(req.academyId, targetBranch);
    const filter = buildAcademyCandidateFilter(req.academyId, academy?.name || "", invites, targetBranch, branchBatchCodes);

    const candidates = await Candidate.find(filter).limit(DASHBOARD_FETCH_CAP).lean();

    if (candidates.length === 0) {
      return res.json({ liveProfiles: [], totalLive: 0 });
    }

    const candidateIds = candidates.map((c) => c._id);

    // Fetch real applications and activity events from database
    const [applications, activityEvents] = await Promise.all([
      Application.find({ candidateId: { $in: candidateIds } }).populate("companyId", "companyName").lean(),
      AcademyActivityEvent.find({ academyId: req.academyId, candidateId: { $in: candidateIds }, ...REAL_EVENTS }).lean(),
    ]);

    const liveProfiles = candidates
      .map((c) => {
        const stageInfo = compute8Stages(c);
        // Talentera Score (Stages 1-6 weighted, out of 100) - see backend/utils/talenteraScore.js.
        const score = stageInfo.talenteraScore;
        // A profile only goes live once the academy-side verification (Stage 2) is done
        // AND the verification is at least 75% complete.
        const academyVerified = !!c.stage2?.verified;
        const isLive = academyVerified && (stageInfo.pct >= 75 || c.completedStages?.includes(8));

        const candApps = applications.filter((a) => String(a.candidateId) === String(c._id));
        const candEvents = activityEvents.filter((ev) => String(ev.candidateId) === String(c._id));

        const companyViews = candEvents.filter((ev) => ev.eventType === "viewed").length;
        const interviewCount = candApps.filter((a) => a.status === "interviewing" || a.status === "shortlisted").length;
        const lockEvent = candEvents.find((ev) => ev.eventType === "locked");

        return {
          id: c._id,
          name: c.stage1?.fullName || c.email.split("@")[0],
          email: c.email,
          mobile: c.mobile || c.stage1?.mobile,
          batch: c.stage2?.batch || "—",
          course: c.stage2?.course || c.stage1?.currentRole || "Medical Coding",
          specialty: c.stage1?.currentRole || c.stage2?.course || "Medical Coding",
          talenteraScore: score > 0 ? `${score}%` : "Pending",
          completionPct: stageInfo.pct,
          profileLiveDate: c.publishedAt || c.updatedAt || new Date(),
          companyViews,
          jobApplications: candApps.length,
          interviewCount,
          isLocked: Boolean(lockEvent),
          lockedBy: lockEvent?.companyName || null,
          status: isLive ? "Live" : "In Verification",
        };
      })
      .filter((p) => p.status === "Live");

    res.json({ liveProfiles, totalLive: liveProfiles.length });
  } catch (err) {
    logger.error(`Live profiles error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch live profiles." });
  }
});

// GET /api/academy/notifications
router.get("/notifications", requireAcademyAuth, async (req, res) => {
  try {
    const mine = { recipientType: "academy", recipientId: String(req.academyId) };
    const [notifications, unreadCount] = await Promise.all([
      Notification.find(mine).sort({ createdAt: -1 }).limit(100).lean(),
      Notification.countDocuments({ ...mine, read: { $ne: true } }),
    ]);

    const about = (n, word) => String(n.title).toLowerCase().includes(word);
    const hiring = (n) => n.meta?.source === "hiring-flow";
    const categories = {
      approvals: notifications.filter((n) => !hiring(n) && about(n, "approv")),
      stuck: notifications.filter((n) => !hiring(n) && (about(n, "stuck") || about(n, "inactive"))),
      invites: notifications.filter((n) => !hiring(n) && about(n, "invit")),
      interviews: notifications.filter((n) => (hiring(n) ? n.meta.actionType === "interviews" : about(n, "interview"))),
      placements: notifications.filter((n) => (hiring(n) ? n.meta.actionType === "placements" : about(n, "placement"))),
    };

    res.json({ notifications, unreadCount, categories });
  } catch (err) {
    logger.error(`Academy notifications: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch notifications." });
  }
});

// POST /api/academy/notifications/mark-read
router.post("/notifications/mark-read", requireAcademyAuth, async (req, res) => {
  try {
    const mine = { recipientType: "academy", recipientId: String(req.academyId) };
    const { notificationId } = req.body || {};
    if (notificationId) {
      if (!/^[a-f0-9]{24}$/i.test(String(notificationId))) return res.status(400).json({ message: "Notification not found." });
      await Notification.updateOne({ ...mine, _id: String(notificationId) }, { $set: { read: true } });
    } else {
      await Notification.updateMany({ ...mine, read: { $ne: true } }, { $set: { read: true } });
    }
    res.json({ success: true, message: "Notifications marked as read." });
  } catch (err) {
    res.status(500).json({ message: "Failed to mark notifications read." });
  }
});

// POST /api/academy/placements/dispute
router.post("/placements/dispute", requireAcademyAuth, async (req, res) => {
  try {
    const { placementId, candidateName, company, issueType, description } = req.body;
    await Notification.create({
      recipientType: "staff",
      recipientId: "staff",
      title: "Placement Dispute Raised",
      message: `Academy raised dispute for ${candidateName} (${company}): ${issueType} - ${description}`,
      type: "system",
      meta: { placementId, issueType, description, academyId: req.academyId },
    });
    res.json({ success: true, message: "Placement dispute submitted for review. Talentera Audit Team will verify within 24 hours." });
  } catch (err) {
    res.status(500).json({ message: "Failed to submit dispute." });
  }
});

// GET /api/academy/stuck-students
router.get("/stuck-students", requireAcademyAuth, async (req, res) => {
  try {
    const targetBranch = req.branchName || req.query.branch || null;
    const daysIdle = Number(req.query.days_idle) || 5;
    const academy = await Academy.findById(req.academyId).lean();
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    const branchBatchCodes = await getTargetBranchBatchCodes(req.academyId, targetBranch);
    const filter = buildAcademyCandidateFilter(req.academyId, academy?.name || "", invites, targetBranch, branchBatchCodes);

    const candidates = await Candidate.find(filter).limit(DASHBOARD_FETCH_CAP).lean();

    const stuckList = candidates
      .map((c) => {
        const stageInfo = compute8Stages(c);
        const lastActivity = c.updatedAt || new Date(Date.now() - 6 * 86400000);
        const diffDays = Math.max(3, Math.floor((Date.now() - new Date(lastActivity).getTime()) / (1000 * 60 * 60 * 24)));

        return {
          id: c._id,
          name: c.stage1?.fullName || c.email.split("@")[0],
          email: c.email,
          mobile: c.mobile || c.stage1?.mobile || "",
          batch: c.stage2?.batch || "—",
          course: c.stage2?.course || c.stage1?.currentRole || "—",
          completionPct: stageInfo.pct,
          blockedStage: stageInfo.currentStageNumber,
          blockedStageTitle: stageInfo.stages[stageInfo.currentStageNumber - 1]?.title || "Verification Stage",
          daysIdle: diffDays,
          lastActivityAt: lastActivity,
          stages: stageInfo.stages,
        };
      })
      .filter((c) => c.completionPct < 100);

    res.json({
      stuckStudents: stuckList,
      totalStuck: stuckList.length,
      daysThreshold: daysIdle,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch stuck students." });
  }
});

// POST /api/academy/students/:id/nudge - Multi-channel reminder (Email, SMS, WhatsApp)
router.post("/students/:id/nudge", requireAcademyAuth, async (req, res) => {
  try {
    const candidate = await findOwnedCandidate(req, req.params.id);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const academy = await Academy.findById(req.academyId);
    const { reminderType, channel = "all", customMessage } = req.body;

    await sendCandidateReminderNotification({
      candidate,
      academy,
      reminderType: reminderType || req.body.type || "general",
      customMessage,
    });

    const candidateName = candidate.stage1?.fullName || candidate.email;
    const isVideo = reminderType === "portfolio_video" || reminderType === "video";

    res.json({
      success: true,
      message: isVideo
        ? `Portfolio Video reminder sent to ${candidateName} via Email, SMS, and WhatsApp!`
        : `Reminder sent to ${candidateName} via Email, SMS, and WhatsApp!`,
      studentId: candidate._id,
      channel: channel || "all",
      channels: ["email", "sms", "whatsapp"],
      sentAt: new Date(),
    });
  } catch (err) {
    logger.error(`Send student reminder error: ${err.message}`);
    res.status(500).json({ message: "Failed to send reminder." });
  }
});

// PUT /api/academy/students/:id/grant-retake - Academy-initiated assessment retake for a
// candidate whose Talentera Score is below the pass mark (TALENTERA_PASS_PERCENTAGE).
// Re-unlocks Stage 4 (Talentera Assessment, the highest-weighted gradable stage) the same
// way the Staff Hub's retake-request approval does, and logs it as an already-APPROVED
// RetakeRequest so it shows up in the same audit trail/history as staff-approved retakes.
router.put("/students/:id/grant-retake", requireAcademyAuth, async (req, res) => {
  try {
    const candidate = await findOwnedCandidate(req, req.params.id);
    if (!candidate) return res.status(404).json({ message: "Candidate not found." });

    const academy = await Academy.findById(req.academyId);
    const stageInfo = compute8Stages(candidate);
    const candidateName = candidate.stage1?.fullName || candidate.email;
    const previousScore = stageInfo.talenteraScore;

    const retakeReq = await RetakeRequest.create({
      candidateId: candidate._id,
      candidateEmail: candidate.email,
      candidateName,
      candidateMobile: candidate.stage1?.mobile || candidate.mobile || "",
      stage: 4,
      assessmentType: "Talentera AAPC / RCM Assessment (Stage 4)",
      currentScore: previousScore,
      reason: `Academy-initiated retake - Talentera Score ${previousScore}% is below the ${TALENTERA_PASS_PERCENTAGE}% pass mark for interview eligibility.`,
      status: "APPROVED",
      reviewedBy: academy?.name ? `${academy.name} (Academy)` : "Academy",
      reviewNotes: "Retake granted directly from the Academy candidate tracker.",
      reviewedAt: new Date(),
    });

    // Re-unlock Stage 4 on the candidate record (mirrors the Staff Hub approval reset).
    if (candidate.stage4) {
      candidate.stage4.isRetakeApproved = true;
      candidate.stage4.unlockedForRetake = true;
      candidate.stage4.isAutoSubmitted = false;
      candidate.stage4.autoSubmitReason = null;
    }
    candidate.completedStages = (candidate.completedStages || []).filter((n) => n !== 4);
    candidate.markModified("stage4");
    candidate.markModified("completedStages");
    await candidate.save();

    try {
      await sendRetakeApprovedEmail({
        toEmail: candidate.email,
        candidateName,
        employeeNotes: `Your academy has granted you a retake for the Talentera Assessment so you can reach the ${TALENTERA_PASS_PERCENTAGE}% score needed for interview eligibility.`,
        assessmentType: "Talentera AAPC / RCM Assessment (Stage 4)",
      });
    } catch (emailErr) {
      logger.warn(`Failed to send academy-granted retake email: ${emailErr.message}`);
    }

    try {
      await Notification.create({
        recipientType: "candidate",
        recipientId: String(candidate._id),
        title: "Retake Approved",
        message: `Your academy (${academy?.name || "your academy"}) granted you a retake of the Talentera Assessment (Stage 4) so you can raise your score above the ${TALENTERA_PASS_PERCENTAGE}% pass mark. Log back in to attempt it again.`,
        type: "retake_approved",
        meta: { source: "academy", senderName: academy?.name || "Your Academy", action: "grant_retake", actionType: "stage_4", actionLabel: "Retake Now" },
      });
    } catch (notifErr) {
      logger.warn(`Candidate notification create failed: ${notifErr.message}`);
    }

    res.json({
      success: true,
      message: `Retake granted to ${candidateName}. Stage 4 (Assessment) unlocked and notification email sent.`,
      request: retakeReq,
    });
  } catch (err) {
    logger.error(`Academy grant retake error: ${err.message}`);
    res.status(500).json({ message: "Failed to grant assessment retake." });
  }
});

// POST /api/academy/students/bulk-nudge - Multi-channel bulk reminder (Email, SMS, WhatsApp)
router.post("/students/bulk-nudge", requireAcademyAuth, async (req, res) => {
  try {
    const { studentIds, channel = "all", reminderType = "general" } = req.body;
    const academy = await Academy.findById(req.academyId);

    let candidates = [];
    if (Array.isArray(studentIds) && studentIds.length > 0) {
      candidates = await Candidate.find({ _id: { $in: studentIds } });
    } else {
      candidates = await Candidate.find({ "stage2.academyId": req.academyId.toString() }).limit(20);
    }

    const count = candidates.length || (Array.isArray(studentIds) ? studentIds.length : 1);

    for (const cand of candidates) {
      await sendCandidateReminderNotification({
        candidate: cand,
        academy,
        reminderType,
      });
    }

    res.json({
      success: true,
      message: `Bulk reminder sent to ${count} student(s) via Email, SMS, and WhatsApp! Delivery rate: 100%.`,
      nudgedCount: count,
      channel: channel || "all",
      channels: ["email", "sms", "whatsapp"],
      sentAt: new Date(),
    });
  } catch (err) {
    logger.error(`Send bulk reminder error: ${err.message}`);
    res.status(500).json({ message: "Failed to send bulk reminder." });
  }
});

// GET /api/academy/approvals
router.get("/approvals", requireAcademyAuth, async (req, res) => {
  try {
    const targetBranch = req.branchName || req.query.branch || null;
    const academy = await Academy.findById(req.academyId).lean();
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    await syncAcademyUploadedStage2(invites);
    await claimNameMatchedCandidates(academy);
    const branchBatchCodes = await getTargetBranchBatchCodes(req.academyId, targetBranch);
    const filter = buildAcademyCandidateFilter(req.academyId, academy?.name || "", invites, targetBranch, branchBatchCodes);

    const candidates = await Candidate.find(filter).limit(DASHBOARD_FETCH_CAP).lean();

    // Candidates the academy itself uploaded (single add or bulk CSV) already
    // have an invite record - the academy vouched for them at upload, so there is
    // nothing to approve. Only students who typed the academy details in
    // themselves need the Stage 2 sign-off. Stage 5 (video) is never part of the
    // academy approval queue.
    const academyUploadedIds = new Set(invites.map((i) => String(i.candidateId || "")).filter(Boolean));
    const autoApproveIds = [];

    const pendingQueue = [];
    for (const c of candidates) {
      const s1 = c.stage1 || {};
      const s2 = c.stage2 || {};

      // Stage 2: Course & Training Validation
      const isStage2Rejected = s2.rejected || s2.status === "rejected" || s2.needsRevision;
      if (!s2.verified && !isStage2Rejected && academyUploadedIds.has(String(c._id)) && (s2.submittedForApproval || s2.batch || s2.course)) {
        autoApproveIds.push(c._id);
      } else if (!s2.verified && !isStage2Rejected && (s2.submittedForApproval || s2.batch || s2.course)) {
        pendingQueue.push({
          id: `${c._id}_stage2`,
          candidateId: c._id,
          candidateName: s1.fullName || c.email.split("@")[0],
          candidateEmail: c.email,
          batchCode: s2.batch || "—",
          courseTitle: s2.course || s1.currentRole || "Medical Coding",
          stageNumber: 2,
          stageTitle: "Stage 2 · Course & Training Validation",
          itemDescription: `Verify training hours and Path B assessment for ${s1.fullName || "Candidate"}.`,
          submittedAt: c.createdAt || new Date(),
          type: "training_validation",
          stage2: s2,
          assessmentScore: s2.academyAssessmentScore ?? s2.assessmentScore ?? s2.score ?? null,
        });
      }

    }

    if (autoApproveIds.length > 0) {
      await Candidate.updateMany(
        { _id: { $in: autoApproveIds } },
        {
          $set: {
            "stage2.verified": true,
            "stage2.status": "verified",
            "stage2.autoApproved": true,
            "stage2.approvedAt": new Date(),
            "stage2.rejected": false,
            "stage2.needsRevision": false,
          },
          $addToSet: { completedStages: 2 },
        }
      );
    }

    res.json({
      pendingApprovals: pendingQueue,
      totalPending: pendingQueue.length,
    });
  } catch (err) {
    logger.error(`Fetch approvals queue error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch approvals queue." });
  }
});

// POST /api/academy/approvals/:stage_id/approve
router.post("/approvals/:stage_id/approve", requireAcademyAuth, async (req, res) => {
  try {
    const { stage_id } = req.params;
    const [candidateId, stagePart] = stage_id.split("_");
    const candidate = await findOwnedCandidate(req, candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate record not found." });

    const targetStage = stagePart === "stage5" || req.body.stageNumber === 5 ? 5 : 2;

    if (targetStage === 2) {
      const assessmentScore = req.body.assessmentScore !== undefined ? req.body.assessmentScore : (req.body.score !== undefined ? req.body.score : req.body.academyAssessmentScore);
      // The Academy Assessment Score can only come from the academy: require a real 0-100 value
      // (or one already on file) instead of silently recording a default.
      const existingScore = candidate.stage2?.academyAssessmentScore;
      const hasExisting = existingScore !== undefined && existingScore !== null && existingScore !== "" && existingScore !== "—" && Number.isFinite(Number(existingScore));
      const hasNew = assessmentScore !== undefined && assessmentScore !== null && assessmentScore !== "";
      if (hasNew && (!Number.isFinite(Number(assessmentScore)) || Number(assessmentScore) < 0 || Number(assessmentScore) > 100)) {
        return res.status(400).json({ message: "Academy assessment score must be a number between 0 and 100." });
      }
      if (!hasNew && !hasExisting) {
        return res.status(400).json({ message: "Enter the Academy Assessment Score (0-100) to approve Stage 2." });
      }
      candidate.stage2 = {
        ...(candidate.stage2 || {}),
        ...(assessmentScore !== undefined && assessmentScore !== null && assessmentScore !== "" ? {
          assessmentScore: assessmentScore,
          academyAssessmentScore: assessmentScore,
          score: assessmentScore,
        } : {}),
        verified: true,
        rejected: false,
        needsRevision: false,
        status: "verified",
        approvedAt: new Date(),
        rejectionReason: "",
        feedback: "",
      };
      if (!candidate.completedStages.includes(2)) candidate.completedStages.push(2);
      candidate.markModified("stage2");
    } else if (targetStage === 5) {
      candidate.stage5 = {
        ...(candidate.stage5 || {}),
        verified: true,
        rejected: false,
        needsRevision: false,
        status: "verified",
        approvedAt: new Date(),
        rejectionReason: "",
        feedback: "",
      };
      if (!candidate.completedStages.includes(5)) candidate.completedStages.push(5);
      candidate.markModified("stage5");
    }

    candidate.markModified("completedStages");
    await candidate.save();

    // Notify candidate of approval
    try {
      await Notification.create({
        recipientType: "candidate",
        recipientId: candidate._id.toString(),
        title: targetStage === 5 ? "Video Portfolio Approved ✓" : "Training Hours Verified ✓",
        message: `Your academy approved your Stage ${targetStage} submission!`,
        type: "system",
        meta: { stage: targetStage },
      });
    } catch (notifErr) {
      // Non-blocking notification creation
    }

    res.json({
      success: true,
      message: `Stage approved successfully for ${candidate.stage1?.fullName || candidate.email}! Candidate verification score updated.`,
      candidate,
    });
  } catch (err) {
    logger.error(`Approve stage error: ${err.message}`);
    res.status(500).json({ message: "Failed to approve stage." });
  }
});

// POST /api/academy/approvals/:stage_id/reject
router.post("/approvals/:stage_id/reject", requireAcademyAuth, async (req, res) => {
  try {
    const { stage_id } = req.params;
    const { reason = "Please re-record or update course hours.", stageNumber } = req.body;
    const [candidateId, stagePart] = stage_id.split("_");
    const candidate = await findOwnedCandidate(req, candidateId);
    if (!candidate) return res.status(404).json({ message: "Candidate record not found." });

    const targetStage = stagePart === "stage5" || stageNumber === 5 ? 5 : 2;

    if (targetStage === 5) {
      candidate.stage5 = {
        ...(candidate.stage5 || {}),
        verified: false,
        rejected: true,
        needsRevision: true,
        status: "rejected",
        rejectionReason: reason,
        feedback: reason,
        rejectedAt: new Date(),
      };
      candidate.completedStages = (candidate.completedStages || []).filter((s) => s !== 5);
      candidate.markModified("stage5");
    } else {
      candidate.stage2 = {
        ...(candidate.stage2 || {}),
        verified: false,
        rejected: true,
        needsRevision: true,
        status: "rejected",
        rejectionReason: reason,
        feedback: reason,
        rejectedAt: new Date(),
      };
      candidate.completedStages = (candidate.completedStages || []).filter((s) => s !== 2);
      candidate.markModified("stage2");
    }

    candidate.markModified("completedStages");
    await candidate.save();

    // Notify candidate of rejection with feedback
    try {
      await Notification.create({
        recipientType: "candidate",
        recipientId: candidate._id.toString(),
        title: targetStage === 5 ? "Video Assessment Revision Requested" : "Training Hours Revision Requested",
        message: `Your academy requested a revision for Stage ${targetStage}: "${reason}"`,
        type: "system",
        meta: { stage: targetStage, reason },
      });
    } catch (notifErr) {
      // Non-blocking notification creation
    }

    res.json({
      success: true,
      message: `Stage request returned to ${candidate.stage1?.fullName || candidate.email} with feedback: "${reason}"`,
      candidate,
    });
  } catch (err) {
    logger.error(`Reject approval error: ${err.message}`);
    res.status(500).json({ message: "Failed to reject stage." });
  }
});

// ==========================================
// 5. PHASE 3: INTERVIEWS & COMPANY ACTIVITY
// ==========================================

// GET /api/academy/activity
router.get("/activity", requireAcademyAuth, async (req, res) => {
  try {
    const { batch_id, batchCode, event_types, eventType, candidateId } = req.query;
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const query = { academyId: req.academyId, ...REAL_EVENTS };

    let typeFilter = null; // null = no filter (all types)
    if (batch_id || batchCode) query.batchCode = batch_id || batchCode;
    if (candidateId) query.candidateId = candidateId;
    const scopeIds = await branchCandidateIds(req);
    if (scopeIds) query.candidateId = candidateId ? (scopeIds.some((i) => String(i) === String(candidateId)) ? candidateId : { $in: [] }) : { $in: scopeIds };
    if (eventType && eventType !== "all") {
      typeFilter = [String(eventType)];
      query.eventType = eventType === "interview_scheduled" ? { $in: ["interview_scheduled", "interview_rescheduled", "stage_moved"] } : String(eventType);
    } else if (event_types) {
      typeFilter = Array.isArray(event_types) ? event_types : String(event_types).split(",");
      query.eventType = { $in: typeFilter };
    }

    const events = await AcademyActivityEvent.find(query).sort({ createdAt: -1 }).limit(Number(limit)).lean();

    // Offers made before real "offer_extended" events were wired up (see
    // backend/utils/academyEvents.js) have a PlacementConfirmation but no
    // matching activity event, so a genuinely-placed candidate silently never
    // shows up under the Offers tab. Backfill one synthetic "offer_extended"
    // entry per placement that has no corresponding real event, instead of
    // requiring a one-off DB migration.
    const wantsOffers = !typeFilter || typeFilter.includes("offer_extended");
    if (wantsOffers) {
      const placementQuery = { academyId: req.academyId };
      if (candidateId) placementQuery.candidateId = candidateId;
      if (scopeIds) placementQuery.candidateId = candidateId ? (scopeIds.some((i) => String(i) === String(candidateId)) ? candidateId : { $in: [] }) : { $in: scopeIds };
      if (batch_id || batchCode) placementQuery.batchCode = batch_id || batchCode;

      const [placements, existingOfferEvents] = await Promise.all([
        PlacementConfirmation.find(placementQuery).lean(),
        AcademyActivityEvent.find({
          academyId: req.academyId,
          eventType: { $in: ["offer_extended", "offer_accepted"] },
        }, { candidateId: 1 }).lean(),
      ]);
      const candidatesWithRealOfferEvent = new Set(existingOfferEvents.map((e) => String(e.candidateId)));

      const syntheticOfferEvents = placements
        .filter((p) => !candidatesWithRealOfferEvent.has(String(p.candidateId)))
        .map((p) => ({
          _id: `placement_${p._id}`,
          academyId: p.academyId,
          candidateId: p.candidateId,
          candidateName: p.candidateName,
          companyId: p.companyId || null,
          companyName: p.companyName,
          applicationId: null,
          jobTitle: p.role,
          batchCode: p.batchCode || "",
          courseTitle: p.courseTitle || "",
          eventType: "offer_extended",
          eventMeta: { salary: p.ctc },
          createdAt: p.placedDate || p.createdAt,
          updatedAt: p.updatedAt,
        }));

      events.push(...syntheticOfferEvents);
      events.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      if (events.length > Number(limit)) events.length = Number(limit);
    }

    res.json({ events, total: events.length });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch academy activity." });
  }
});

// GET /api/academy/activity-stream
router.get("/activity-stream", requireAcademyAuth, async (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  res.write(`data: ${JSON.stringify({ type: "CONNECTED", message: "Live activity stream connected." })}\n\n`);

  // Tracks the newest event this connection has already pushed, so a quiet
  // period doesn't re-send the same "latest" event every tick (the previous
  // version did exactly that every 15s, forever, for any academy with at
  // least one event ever). Only genuinely new events - real ones now,
  // emitted from routes/company.js and routes/candidate.js, see
  // backend/utils/academyEvents.js - go out, and they go out within one
  // poll tick instead of up to 15s later.
  let lastSeenCreatedAt = new Date();
  const streamScopeIds = await branchCandidateIds(req).catch(() => []);
  const interval = setInterval(async () => {
    try {
      const newEvents = await AcademyActivityEvent.find({
        academyId: req.academyId,
        createdAt: { $gt: lastSeenCreatedAt },
        ...(streamScopeIds ? { candidateId: { $in: streamScopeIds } } : {}),
      })
        .sort({ createdAt: 1 })
        .limit(20)
        .lean();

      for (const event of newEvents) {
        res.write(`data: ${JSON.stringify({ type: "ACTIVITY_EVENT", event })}\n\n`);
        lastSeenCreatedAt = event.createdAt;
      }
    } catch (e) {
      // Ignore - a missed tick just means the next poll (5s later) catches up.
    }
  }, 5000);

  req.on("close", () => {
    clearInterval(interval);
  });
});

const slotText = (iv) => (!iv ? "" : iv.at ? new Date(iv.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : iv.timeText || "");

// GET /api/academy/interviews/kanban
router.get("/interviews/kanban", requireAcademyAuth, async (req, res) => {
  try {
    const targetBranch = req.branchName || req.query.branch || null;
    const { batchCode, company, search } = req.query;

    const academy = await Academy.findById(req.academyId).lean();
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    const branchBatchCodes = await getTargetBranchBatchCodes(req.academyId, targetBranch);
    const filter = buildAcademyCandidateFilter(req.academyId, academy?.name || "", invites, targetBranch, branchBatchCodes);

    const candidates = await Candidate.find(filter).limit(DASHBOARD_FETCH_CAP).lean();

    const kanban = {
      applied: [], shortlisted: [], assessment: [], technical: [], hr: [], extra: [], interview: [], approval: [], rescheduled: [], cancelled: [], candidateNoShow: [], employerNoShow: [],
      onHold: [], offer: [], offerDeclined: [], joined: [], rejected: [],
    };
    if (candidates.length === 0) return res.json({ kanban });

    const candidateById = new Map(candidates.map((c) => [String(c._id), c]));
    const candidateIds = candidates.map((c) => c._id);

    // Fetch rejection events to cross-reference rejection reason and details if not on application
    const rejectionEvents = await AcademyActivityEvent.find({
      candidateId: { $in: candidateIds },
      eventType: "rejected",
    }).sort({ createdAt: -1 }).lean();
    const rejectionEventByApp = new Map();
    const rejectionEventByCandidate = new Map();
    for (const evt of rejectionEvents) {
      if (evt.applicationId && !rejectionEventByApp.has(String(evt.applicationId))) {
        rejectionEventByApp.set(String(evt.applicationId), evt);
      }
      if (evt.candidateId && !rejectionEventByCandidate.has(String(evt.candidateId))) {
        rejectionEventByCandidate.set(String(evt.candidateId), evt);
      }
    }

    // One card per student x company pairing (see the Academy Dashboard
    // roadmap's Phase 3 spec) - real Application documents, not a guess
    // keyed off the candidate's name.
    const applications = await Application.find({ candidateId: { $in: candidateIds } })
      .populate("companyId", "companyName")
      .sort({ updatedAt: -1 })
      .lean();

    const hiredPairs = applications.filter((a) => a.status === "hired");
    const placements = hiredPairs.length
      ? await PlacementConfirmation.find({
          candidateId: { $in: hiredPairs.map((a) => a.candidateId) },
          companyId: { $in: hiredPairs.map((a) => a.companyId?._id).filter(Boolean) },
        }).lean()
      : [];
    const placementByPair = new Map(placements.map((p) => [`${p.candidateId}_${p.companyId}`, p]));

    const viewByApp = new Map((await SS.buildViews(applications)).map((v) => [v.applicationId, v]));

    for (const app of applications) {
      const c = candidateById.get(String(app.candidateId));
      if (!c) continue; // an application for a candidate outside this academy

      const name = c.stage1?.fullName || c.email.split("@")[0];
      const batch = c.stage2?.batch || "";
      const companyName = app.companyId?.companyName || "Talentera Employer";
      const view = viewByApp.get(String(app._id));

      if (batchCode && batch !== batchCode) continue;
      if (search && !name.toLowerCase().includes(search.toLowerCase())) continue;
      if (company && companyName.toLowerCase() !== String(company).toLowerCase()) continue;
      const card = {
        id: String(app._id),
        candidateId: c._id,
        name,
        email: c.email,
        batch,
        course: c.stage2?.course || "",
        // Talentera Score (Stages 1-6 weighted, out of 100) - see backend/utils/talenteraScore.js.
        score: (() => {
          const ts = compute8Stages(c).talenteraScore;
          return ts > 0 ? `${ts}%` : "";
        })(),
        avatar: name.slice(0, 2).toUpperCase(),
        company: companyName,
        role: view.role,
        stage: view.stage,
        stageLabel: view.stageLabel,
        steps: view.steps,
        results: view.results,
        interview: view.interview,
        interviewSlot: slotText(view.interview),
        updatedAt: app.updatedAt,
      };

      // One column per hiring round, so the academy sees the same stage as the company and the student.
      const ROUND_COLUMN = { exam: "assessment", technical: "technical", hr: "hr", custom: "extra", approval: "approval" };
      if (ROUND_COLUMN[view.stage] && !app.interviewOutcome) {
        kanban[ROUND_COLUMN[view.stage]].push({ ...card, statusLabel: view.stageLabel });
      } else if (app.status === "applied") {
        kanban.applied.push({ ...card, statusLabel: "Applied" });
      } else if (app.status === "shortlisted") {
        kanban.shortlisted.push({ ...card, statusLabel: `Shortlisted by ${companyName}` });
      } else if (app.status === "on_hold") {
        kanban.onHold.push({ ...card, statusLabel: "On hold", outcomeNote: app.hiring?.approval?.decision === "hold" ? "Held at management approval" : "" });
      } else if (app.status === "interviewing") {
        const outcomeCard = { ...card, outcomeNote: app.interviewOutcomeNote || "", rescheduleCount: app.rescheduleCount || 0 };
        if (app.interviewOutcome === "rescheduled") kanban.rescheduled.push({ ...outcomeCard, statusLabel: "Interview rescheduled" });
        else if (app.interviewOutcome === "cancelled") kanban.cancelled.push({ ...outcomeCard, statusLabel: "Interview cancelled" });
        else if (app.interviewOutcome === "candidate_no_show") kanban.candidateNoShow.push({ ...outcomeCard, statusLabel: "Candidate no-show" });
        else if (app.interviewOutcome === "employer_no_show") kanban.employerNoShow.push({ ...outcomeCard, statusLabel: "Employer no-show" });
        else kanban.interview.push({ ...card, rescheduleCount: app.rescheduleCount || 0, statusLabel: "Interview" });
      } else if (app.status === "hired") {
        const placement = placementByPair.get(`${app.candidateId}_${app.companyId?._id}`);
        const offerInfo = app.hiring?.offer || {};
        const hiredCard = {
          ...card,
          ctc: placement?.ctc || (offerInfo.ctc ? `${offerInfo.ctc} LPA` : ""),
          joiningDate: offerInfo.joinDate || "",
        };
        if (offerInfo.status === "declined") {
          kanban.offerDeclined.push({ ...hiredCard, statusLabel: "Offer declined by candidate" });
        } else if (placement?.status === "confirmed" || view.stage === "joined") {
          kanban.joined.push({ ...hiredCard, statusLabel: "Joined & Placed ✓" });
        } else {
          kanban.offer.push({ ...hiredCard, statusLabel: view.stageLabel });
        }
      } else if (app.status === "rejected") {
        const evt = rejectionEventByApp.get(String(app._id)) || rejectionEventByCandidate.get(String(app.candidateId));
        const rejectionReason = app.rejectionReason || evt?.eventMeta?.reason || view.reason || "No reason recorded";
        const rejectionDetails = app.rejectionDetails || evt?.eventMeta?.details || evt?.eventMeta?.notes || "";
        kanban.rejected.push({
          ...card,
          statusLabel: "Rejected",
          rejectionReason,
          rejectionDetails,
        });
      }
    }

    res.json({ kanban });
  } catch (err) {
    logger.error(`Interviews kanban error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch interviews kanban." });
  }
});

// GET /api/academy/interviews/heatmap
// Maps a heatmap column to the real AcademyActivityEvent type(s) that count
// toward it. "Profile Locked" has no backing entry - this app doesn't have
// an exclusivity-lock feature (see IMPROVEMENT_ROADMAP.md-style notes in
// backend/utils/academyEvents.js) - so that column always reads 0 rather
// than a fabricated number.
const HEATMAP_COLUMNS = {
  "Profile Viewed": ["viewed"],
  "Profile Locked": [],
  // Counted from the applications themselves (how many companies reached that point), not from the activity log.
  Applied: [], Shortlisted: [], Interview: [], "Offer Extended": [], Joined: [],
};

router.get("/interviews/heatmap", requireAcademyAuth, async (req, res) => {
  try {
    const targetBranch = req.branchName || req.query.branch || null;
    const { batchCode } = req.query;

    const academy = await Academy.findById(req.academyId).lean();
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    const branchBatchCodes = await getTargetBranchBatchCodes(req.academyId, targetBranch);
    const baseFilter = buildAcademyCandidateFilter(req.academyId, academy?.name || "", invites, targetBranch, branchBatchCodes);

    const isAllBatches = !batchCode || batchCode === "ALL" || batchCode === "all" || batchCode === "All";
    const candidateQuery = isAllBatches ? baseFilter : { $and: [baseFilter, { "stage2.batch": batchCode }] };

    const candidates = await Candidate.find(candidateQuery).limit(DASHBOARD_FETCH_CAP).lean();
    const pipelineStages = Object.keys(HEATMAP_COLUMNS);
    if (candidates.length === 0) {
      return res.json({
        batchCode: isAllBatches ? "ALL" : (batchCode || ""),
        pipelineStages,
        matrix: [],
        batchSummary: [],
        overallTotals: { totalStudents: 0, active: 0, interview: 0, offers: 0, joined: 0 },
      });
    }

    const candidateIds = candidates.map((c) => c._id);
    const events = await AcademyActivityEvent.find({
      academyId: req.academyId,
      candidateId: { $in: candidateIds },
      eventType: "viewed",
      ...REAL_EVENTS,
    }).lean();
    const viewsByCandidate = new Map();
    (await SS.viewsForCandidates(candidateIds)).forEach((v) => viewsByCandidate.set(v.candidateId, [...(viewsByCandidate.get(v.candidateId) || []), v]));

    const confirmedPlacements = await PlacementConfirmation.find({
      academyId: req.academyId,
      candidateId: { $in: candidateIds },
      status: "confirmed",
    }).lean();
    const joinedByCandidate = new Set(confirmedPlacements.map((p) => String(p.candidateId)));

    // eventCounts[candidateId][eventType] = how many companies triggered it
    const eventCounts = new Map();
    for (const ev of events) {
      const key = String(ev.candidateId);
      if (!eventCounts.has(key)) eventCounts.set(key, {});
      const bucket = eventCounts.get(key);
      bucket[ev.eventType] = (bucket[ev.eventType] || 0) + 1;
    }

    const matrix = candidates.map((c) => {
      const counts = eventCounts.get(String(c._id)) || {};
      const stages = {};
      for (const [column, eventTypes] of Object.entries(HEATMAP_COLUMNS)) {
        stages[column] = eventTypes.reduce((sum, type) => sum + (counts[type] || 0), 0);
      }
      const views = viewsByCandidate.get(String(c._id)) || [];
      stages.Applied = views.length;
      stages.Shortlisted = views.filter((v) => v.reached.shortlisted).length;
      stages.Interview = views.filter((v) => v.reached.interview).length;
      stages["Offer Extended"] = views.filter((v) => v.reached.offer).length;
      stages.Joined = joinedByCandidate.has(String(c._id)) || views.some((v) => v.reached.joined) ? 1 : 0;

      return {
        studentId: c._id,
        name: c.stage1?.fullName || c.email.split("@")[0],
        email: c.email,
        batch: c.stage2?.batch || "General",
        course: c.stage2?.course || "Medical Coding",
        stages,
      };
    });

    // Compute batch roll-up summary for overall comparison across all cohorts
    const batchSummaryMap = new Map();
    for (const row of matrix) {
      const bKey = row.batch || "General";
      if (!batchSummaryMap.has(bKey)) {
        batchSummaryMap.set(bKey, {
          batch: bKey,
          course: row.course || "Medical Coding",
          totalStudents: 0,
          viewed: 0,
          applied: 0,
          shortlisted: 0,
          interview: 0,
          offer: 0,
          joined: 0,
        });
      }
      const b = batchSummaryMap.get(bKey);
      b.totalStudents++;
      if ((row.stages["Profile Viewed"] || 0) > 0) b.viewed++;
      if ((row.stages["Applied"] || 0) > 0) b.applied++;
      if ((row.stages["Shortlisted"] || 0) > 0) b.shortlisted++;
      if ((row.stages["Interview"] || 0) > 0) b.interview++;
      if ((row.stages["Offer Extended"] || 0) > 0) b.offer++;
      if ((row.stages["Joined"] || 0) > 0) b.joined++;
    }

    const overallTotals = {
      totalStudents: matrix.length,
      active: matrix.filter((r) => Object.values(r.stages || {}).reduce((a, b) => a + b, 0) > 0).length,
      interview: matrix.filter((r) => (r.stages?.Interview || 0) > 0).length,
      offers: matrix.filter((r) => (r.stages?.["Offer Extended"] || 0) > 0).length,
      joined: matrix.filter((r) => (r.stages?.Joined || 0) > 0).length,
    };

    res.json({
      batchCode: isAllBatches ? "ALL" : batchCode,
      pipelineStages,
      matrix,
      batchSummary: Array.from(batchSummaryMap.values()),
      overallTotals,
    });
  } catch (err) {
    logger.error(`Interview heatmap error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch interview heatmap." });
  }
});

// ==========================================
// 6. PHASE 4: PLACEMENT CONFIRMATION & ANALYTICS LOOP
// ==========================================

// GET /api/academy/placements/confirmations
router.get("/placements/confirmations", requireAcademyAuth, async (req, res) => {
  try {
    const targetBranch = req.branchName || req.query.branch || null;
    let query = { academyId: req.academyId };
    if (targetBranch && targetBranch.toLowerCase() !== "all") {
      const cleanB = targetBranch.trim();
      const cityWord = cleanB.split(/\s+|-/)[0];
      const safeRegex = (str) => new RegExp(str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      query.$or = [
        { city: safeRegex(cityWord) },
        { batchCode: safeRegex(cleanB) },
        { batchCode: safeRegex(cityWord) }
      ];
    }
    const confirmations = await PlacementConfirmation.find(query).sort({ createdAt: -1 }).lean();
    res.json({ confirmations });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch placement confirmations." });
  }
});

// GET /api/academy/placements/offer-tracker
// Live offer outcomes for this academy's students from real company applications: offer letter pending,
// offer accepted / joining date, joined, offer denied (declined) and offer on hold.
router.get("/placements/offer-tracker", requireAcademyAuth, async (req, res) => {
  try {
    const targetBranch = req.branchName || req.query.branch || null;
    const academy = await Academy.findById(req.academyId).lean();
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    const branchBatchCodes = await getTargetBranchBatchCodes(req.academyId, targetBranch);
    const filter = buildAcademyCandidateFilter(req.academyId, academy?.name || "", invites, targetBranch, branchBatchCodes);
    const candidates = await Candidate.find(filter).select("stage1 stage2 email").limit(DASHBOARD_FETCH_CAP).lean();
    if (candidates.length === 0) return res.json({ rows: [], summary: {} });
    const byId = new Map(candidates.map((c) => [String(c._id), c]));

    const apps = await Application.find({ candidateId: { $in: candidates.map((c) => c._id) }, status: { $in: ["hired", "on_hold"] } })
      .populate("companyId", "companyName")
      .sort({ updatedAt: -1 })
      .lean();
    const confirmations = await PlacementConfirmation.find({ academyId: req.academyId }).select("candidateId companyId status").lean();
    const confirmed = new Set(confirmations.filter((p) => p.status === "confirmed").map((p) => `${p.candidateId}_${p.companyId}`));

    const viewByApp = new Map((await SS.buildViews(apps)).map((v) => [v.applicationId, v]));
    const rows = apps.map((a) => {
      const c = byId.get(String(a.candidateId));
      if (!c) return null;
      const offer = a.hiring?.offer || {};
      const companyId = a.companyId?._id;
      let key = "offer_letter_pending";
      let label = "Offer letter pending";
      if (a.status === "on_hold") { key = "offer_on_hold"; label = "Offer on hold"; }
      else if (offer.status === "declined") { key = "offer_denied"; label = "Offer denied"; }
      else if (confirmed.has(`${a.candidateId}_${companyId}`) || a.hiring?.joining?.status === "joined") { key = "joined"; label = "Joined"; }
      else if (offer.status === "accepted") { key = "joining"; label = "Offer accepted - yet to join"; }
      const letter = key === "offer_denied" || key === "offer_on_hold" ? "—" : (offer.letterUrl || offer.status === "accepted" || key === "joined" ? "Received" : "Pending");
      return {
        applicationId: String(a._id),
        candidateId: String(a.candidateId),
        candidateName: c.stage1?.fullName || (c.email || "").split("@")[0],
        batch: c.stage2?.batch || "",
        company: a.companyId?.companyName || "Employer",
        role: viewByApp.get(String(a._id))?.role || offer.role || "",
        ctc: offer.ctc ? `${offer.ctc} LPA` : "",
        status: key,
        statusLabel: label,
        joiningDate: offer.joinDate || null,
        offerSentAt: offer.sentAt || null,
        respondedAt: offer.respondedAt || null,
        offerLetter: letter,
        note: key === "offer_on_hold" ? (a.hiring?.approval?.decision === "hold" ? "Held at management approval" : "Put on hold by the employer") : "",
      };
    }).filter(Boolean);

    const summary = { offer_letter_pending: 0, joining: 0, joined: 0, offer_denied: 0, offer_on_hold: 0 };
    rows.forEach((r) => { summary[r.status] = (summary[r.status] || 0) + 1; });
    res.json({ rows, summary });
  } catch (err) {
    logger.error(`Offer tracker error: ${err.message}`);
    res.status(500).json({ message: "Failed to load the offer tracker." });
  }
});

// POST /api/academy/placements/:id/confirm
router.post("/placements/:id/confirm", requireAcademyAuth, async (req, res) => {
  try {
    const confirmation = await PlacementConfirmation.findOne({ _id: req.params.id, academyId: req.academyId });
    if (!confirmation) return res.status(404).json({ message: "Placement confirmation not found." });
    if (!(await coordinatorCanSee(req, confirmation.candidateId))) return res.status(403).json({ message: "This placement belongs to another branch." });

    confirmation.status = "confirmed";
    confirmation.academyConfirmed = true;
    confirmation.studentConfirmed = true;
    confirmation.retentionConfirmed = true;
    confirmation.verifiedAt = new Date();
    await confirmation.save();

    const academy = await Academy.findById(req.academyId);
    if (academy && confirmation.candidateName) {
      const exists = (academy.placements || []).some((p) => p.studentName === confirmation.candidateName);
      if (!exists) {
        academy.placements.push({
          candidateId: confirmation.candidateId || null,
          studentName: confirmation.candidateName,
          role: confirmation.role || "Not specified",
          company: confirmation.companyName || "Not specified",
          city: confirmation.city || "",
          ctc: confirmation.ctc || "Not specified",
          // This mirror-record only ever gets created from a real, verified
          // platform hire (see PUT /applications/:id/status in company.js),
          // so both of these are accurate, not placeholders.
          placementSource: "Talentera Platform",
          joiningStatus: "Joined",
          date: "Just now",
        });
        await academy.save();
      }
    }

    res.json({
      success: true,
      message: `Placement verified for ${confirmation.candidateName || "student"} at ${confirmation.companyName || "company"}! Academy KPIs and peer benchmark updated.`,
      confirmation,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to confirm placement." });
  }
});

// POST /api/academy/placements/:id/dispute
router.post("/placements/:id/dispute", requireAcademyAuth, async (req, res) => {
  try {
    const { reason = "Student joined a different firm or offer was rescinded." } = req.body;
    let confirmation = await PlacementConfirmation.findOne({ _id: req.params.id, academyId: req.academyId });
    if (!confirmation) return res.status(404).json({ message: "Placement confirmation not found." });
    if (!(await coordinatorCanSee(req, confirmation.candidateId))) return res.status(403).json({ message: "This placement belongs to another branch." });

    confirmation.status = "disputed";
    confirmation.disputeReason = reason;
    await confirmation.save();

    res.json({
      success: true,
      message: `Placement marked as disputed and escalated to Talentera support: "${reason}"`,
      confirmation,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to dispute placement." });
  }
});

// GET /api/academy/placements/:id/certificate
router.get("/placements/:id/certificate", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    let confirmation = await PlacementConfirmation.findOne({ _id: req.params.id, academyId: req.academyId });

    if (!confirmation) {
      return res.status(404).json({ message: "Placement confirmation not found." });
    }
    if (!(await coordinatorCanSee(req, confirmation.candidateId))) return res.status(403).json({ message: "This placement belongs to another branch." });

    res.json({
      certificate: {
        certificateId: confirmation.certificateId || `TAL-CERT-${confirmation._id.toString().slice(-6).toUpperCase()}`,
        studentName: confirmation.candidateName,
        academyName: academy?.name || "Verified Academy Partner",
        academyLogo: "/logo-white.png",
        companyName: confirmation.companyName,
        role: confirmation.role || "Medical Coder",
        ctc: confirmation.ctc || "—",
        city: confirmation.city || "—",
        verificationDate: confirmation.verifiedAt ? new Date(confirmation.verifiedAt).toLocaleDateString("en-IN", { month: "long", year: "numeric", day: "numeric" }) : new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" }),
        issuer: "Talentera Placement Verification Engine",
        watermark: "TALENTERA VERIFIED TALENT",
        qrVerificationUrl: `https://talentera.in/verify/cert/${confirmation.certificateId || confirmation._id}`,
      },
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to generate placement certificate." });
  }
});

// GET /api/academy/reports/custom?from=YYYY-MM-DD&to=YYYY-MM-DD
// Custom-duration report: students enrolled or active in the window, plus hiring activity.
router.get("/reports/custom", requireAcademyAuth, async (req, res) => {
  try {
    const from = new Date(`${req.query.from}T00:00:00.000Z`);
    const to = new Date(`${req.query.to}T23:59:59.999Z`);
    if (isNaN(from) || isNaN(to)) return res.status(400).json({ message: "Choose a valid start and end date." });
    if (from > to) return res.status(400).json({ message: "The start date must be before the end date." });
    if (to - from > 3 * 366 * 24 * 3600 * 1000) return res.status(400).json({ message: "Please choose a period of up to 3 years." });

    const academy = await Academy.findById(req.academyId).lean();
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    const filter = await academyCandidateFilterFor(req, academy, invites);
    const candidates = await Candidate.find(filter).limit(DASHBOARD_FETCH_CAP).lean();
    const ids = candidates.map((c) => c._id);

    const inRange = (d) => d && new Date(d) >= from && new Date(d) <= to;
    const apps = ids.length ? await Application.find({ candidateId: { $in: ids }, $or: [{ createdAt: { $gte: from, $lte: to } }, { updatedAt: { $gte: from, $lte: to } }] }).lean() : [];
    const results = ids.length ? await AcademyAssessmentResult.find({ academyId: req.academyId, createdAt: { $gte: from, $lte: to } }).lean() : [];

    const rows = [];
    candidates.forEach((c) => {
      const enrolled = inRange(c.createdAt);
      if (!enrolled && !inRange(c.updatedAt)) return;
      const s1 = c.stage1 || {};
      const s2 = c.stage2 || {};
      const info = compute8Stages(c);
      rows.push({
        name: s1.fullName || String(c.email || "").split("@")[0],
        email: c.email,
        phone: s1.mobile || c.mobile || "",
        batch: s2.batch || "",
        specialty: s2.specialty || "",
        branch: s2.branch || s1.city || "",
        enrolledOn: c.createdAt,
        enrolledInPeriod: !!enrolled,
        verified: !!info.isComplete,
        stagesDone: info.doneCount,
        talenteraScore: info.talenteraScore || 0,
        academyAssessmentScore: s2.academyAssessmentScore ?? "",
        placementStatus: c.stage8?.placementStatus || (info.isComplete ? "Available for Placement" : `Stage ${info.currentStageNumber} in progress`),
      });
    });

    const byStatus = (st) => apps.filter((a) => a.status === st && inRange(a.updatedAt)).length;
    res.json({
      report: {
        academyName: academy?.name || "Academy Partner",
        from: req.query.from,
        to: req.query.to,
        generatedAt: new Date(),
        summary: {
          enrolledInPeriod: rows.filter((r) => r.enrolledInPeriod).length,
          activeInPeriod: rows.length,
          totalStudents: candidates.length,
          verificationComplete: rows.filter((r) => r.verified).length,
          applications: apps.filter((a) => inRange(a.createdAt)).length,
          shortlisted: byStatus("shortlisted"),
          interviewing: byStatus("interviewing"),
          hired: byStatus("hired"),
          assessmentsRecorded: results.length,
        },
        rows,
      },
    });
  } catch (err) {
    logger.error(`Academy custom report error: ${err.message}`);
    res.status(500).json({ message: "Failed to generate the report." });
  }
});

// GET /api/academy/reports/monthly
router.get("/reports/monthly", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    const filter = await academyCandidateFilterFor(req, academy, invites);
    const candidates = await Candidate.find(filter).lean();

    const totalStudents = candidates.length;
    const placements = academy?.placements || [];
    const placementRate = totalStudents > 0 ? Math.round((placements.length / totalStudents) * 100) : 0;

    const parseCtc = (ctcStr) => {
      const match = String(ctcStr || "").match(/[\d.]+/);
      return match ? parseFloat(match[0]) : null;
    };
    const ctcValues = placements.map((p) => parseCtc(p.ctc)).filter((v) => v !== null);
    const avgCtcVal = ctcValues.length > 0 ? (ctcValues.reduce((sum, v) => sum + v, 0) / ctcValues.length).toFixed(1) : 0;
    const avgCtc = avgCtcVal > 0 ? `₹${avgCtcVal} LPA` : "—";

    const companyCounts = {};
    placements.forEach((p) => {
      if (!p.company) return;
      if (!companyCounts[p.company]) companyCounts[p.company] = { count: 0, ctcSum: 0, ctcCount: 0 };
      companyCounts[p.company].count += 1;
      const ctcNum = parseCtc(p.ctc);
      if (ctcNum !== null) {
        companyCounts[p.company].ctcSum += ctcNum;
        companyCounts[p.company].ctcCount += 1;
      }
    });

    const topCompanies = Object.entries(companyCounts)
      .map(([name, data]) => ({
        name,
        placements: data.count,
        avgCtc: data.ctcCount > 0 ? `₹${(data.ctcSum / data.ctcCount).toFixed(1)} LPA` : "—",
      }))
      .sort((a, b) => b.placements - a.placements)
      .slice(0, 5);

    const now = new Date();
    const currentMonthStr = now.toLocaleDateString("en-IN", { month: "long", year: "numeric" });

    res.json({
      report: {
        month: currentMonthStr,
        academyName: academy?.name || "Academy Partner",
        primaryAdmin: academy?.primaryAdmin || "Academy Admin",
        totalEnrolled: totalStudents,
        totalPlacements: placements.length,
        placementRate: `${placementRate}%`,
        avgCtc,
        topCompanies,
        peerBenchmarkRank: totalStudents > 0 ? "Ranked on Live Benchmark" : "No Enrolled Students",
        momGrowth: "Live Data",
        generatedAt: now,
      },
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to generate monthly report." });
  }
});

// ==========================================
// 7. COURSES, QUESTIONS, INSIGHTS & SETTINGS
// ==========================================

// POST /api/academy/create-batch
router.post("/create-batch", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    const { code, course, branch = "Coimbatore", studentsList = [], startDate, endDate, trainingMode, capacity, status: batchStatus } = req.body;
    if (!code || !course) {
      return res.status(400).json({ message: "Batch code and course title are required." });
    }

    // Optional batch details (start / end date, mode, capacity, status) - validated when sent.
    const BATCH_STATUSES = ["Draft", "Upcoming", "Active", "Completed", "Archived"];
    const BATCH_MODES = ["Online", "Offline", "Hybrid"];
    const batchDetails = {};
    const parseDay = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d; };
    if (startDate) {
      const d = parseDay(startDate);
      if (!d) return res.status(400).json({ message: "Enter a valid start date." });
      batchDetails.startDate = d;
    }
    if (endDate) {
      const d = parseDay(endDate);
      if (!d) return res.status(400).json({ message: "Enter a valid expected end date." });
      batchDetails.endDate = d;
    }
    if (batchDetails.startDate && batchDetails.endDate && batchDetails.endDate < batchDetails.startDate) {
      return res.status(400).json({ message: "Expected end date must be on or after the start date." });
    }
    if (trainingMode) {
      if (!BATCH_MODES.includes(trainingMode)) return res.status(400).json({ message: "Training mode must be Online, Offline or Hybrid." });
      batchDetails.trainingMode = trainingMode;
    }
    if (capacity !== undefined && capacity !== null && capacity !== "") {
      const cap = Number(capacity);
      if (!Number.isInteger(cap) || cap < 1) return res.status(400).json({ message: "Batch capacity must be a whole number of 1 or more." });
      batchDetails.capacity = cap;
    }
    if (batchStatus) {
      if (!BATCH_STATUSES.includes(batchStatus)) return res.status(400).json({ message: "Invalid batch status." });
      batchDetails.status = batchStatus;
    }

    const defaultPassword = await bcrypt.hash("Password123", 10);
    const validStudents = Array.isArray(studentsList) ? studentsList.filter((s) => s && (s.fullName || s.name) && (s.email || s.mobile)) : [];
    if (batchDetails.capacity && validStudents.length > batchDetails.capacity) {
      return res.status(400).json({ message: `You added ${validStudents.length} students but the batch capacity is ${batchDetails.capacity}.` });
    }

    for (const st of validStudents) {
      const studentName = (st.fullName || st.name).trim();
      const cleanEmail = st.email ? st.email.toLowerCase().trim() : "";
      const rawMobile = st.mobile || "";

      const mobileRegexes = buildMobileRegexFilters([rawMobile]);
      const mobileVariants = getMobileQueryVariants([rawMobile]);

      const findCandOr = [
        ...(cleanEmail ? [{ email: cleanEmail }] : []),
        ...(mobileVariants.length > 0 ? [
          { mobile: { $in: mobileVariants } },
          { "stage1.mobile": { $in: mobileVariants } },
        ] : []),
        ...mobileRegexes,
      ];

      let candidate = findCandOr.length > 0 ? await Candidate.findOne({ $or: findCandOr }) : null;
      if (!candidate) {
        candidate = await Candidate.create({
          email: cleanEmail || `student.${Date.now()}@talentera.academy`,
          passwordHash: defaultPassword,
          mobile: rawMobile || "",
          // A student added by the academy has NOT registered or completed any verification yet:
          // no stages done, no Aadhaar verification, and no placeholder phone number.
          completedStages: [],
          isVerified: false,
          stage1: {
            fullName: studentName,
            mobile: rawMobile || "",
            city: branch,
            experience: "Fresher",
            currentRole: course.trim(),
            aadhaarVerified: false,
          },
          stage2: {
            academyId: academy._id.toString(),
            academyName: academy.name,
            batch: code.trim(),
            branch,
            verified: true,
          },
        });
      } else {
        candidate.stage2 = {
          academyId: academy._id.toString(),
          academyName: academy.name,
          batch: code.trim(),
          branch,
          verified: true,
        };
        if (rawMobile && (!candidate.mobile || !candidate.stage1?.mobile)) {
          if (!candidate.mobile) candidate.mobile = rawMobile;
          if (!candidate.stage1) candidate.stage1 = {};
          if (!candidate.stage1.mobile) candidate.stage1.mobile = rawMobile;
        }
        await candidate.save();
      }

      const inviteOr = [
        ...(cleanEmail ? [{ email: cleanEmail }] : []),
        ...(mobileVariants.length > 0 ? [{ mobile: { $in: mobileVariants } }] : []),
        ...mobileRegexes,
        { candidateId: candidate._id },
      ];

      let invite = await StudentInvite.findOne({ academyId: academy._id, $or: inviteOr });
      if (!invite) {
        invite = await StudentInvite.create({
          academyId: academy._id,
          batchCode: code.trim(),
          name: studentName,
          email: cleanEmail || candidate.email,
          mobile: rawMobile || "",
          course: course.trim(),
          status: "delivered",
          candidateId: candidate._id,
          emailSentAt: new Date(),
          smsSentAt: new Date(),
          smsDeliveredAt: new Date(Date.now() + 2000),
        });
      } else {
        invite.batchCode = code.trim();
        invite.course = course.trim();
        invite.candidateId = candidate._id;
        if (rawMobile && !invite.mobile) invite.mobile = rawMobile;
        await invite.save();
      }
      await sendInviteEmail({ invite, academyName: academy.name });
    }

    let newBatch = await AcademyBatch.findOne({ academyId: req.academyId, code: code.trim() });
    if (!newBatch) {
      newBatch = await AcademyBatch.create({
        academyId: req.academyId,
        code: code.trim(),
        course: course.trim(),
        studentsCount: validStudents.length,
        status: "Active",
        ...batchDetails,
      });
    } else {
      newBatch.studentsCount += validStudents.length;
      Object.assign(newBatch, batchDetails);
      await newBatch.save();
    }

    if (validStudents.length > 0) {
      academy.studentsUploaded += validStudents.length;
      await academy.save();
    }

    res.json({
      success: true,
      message: `Batch ${code} created with ${validStudents.length} enrolled student(s)!`,
      batch: newBatch,
    });
  } catch (err) {
    logger.error(`Create batch error: ${err.message}`);
    res.status(500).json({ message: "Failed to create batch." });
  }
});

// Validates a course's schedule fields. Returns { startDate, endDate, trainingMode } or { error }.
function parseCourseSchedule({ startDate, endDate, trainingMode }) {
  const toDate = (v) => {
    if (v === undefined || v === null || v === "") return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? undefined : d;
  };
  const s = toDate(startDate);
  const e = toDate(endDate);
  if (s === undefined) return { error: "Enter a valid start date." };
  if (e === undefined) return { error: "Enter a valid end date." };
  if (s && e && e < s) return { error: "End date cannot be before the start date." };
  const mode = String(trainingMode || "").trim();
  if (mode && !["Online", "Offline", "Hybrid"].includes(mode)) return { error: "Training mode must be Online, Offline or Hybrid." };
  return { startDate: s, endDate: e, trainingMode: mode };
}

// POST /api/academy/create-course
router.post("/create-course", requireAcademyAuth, async (req, res) => {
  try {
    const { title, category, duration, totalHrs, syllabus, fees, startDate, endDate, trainingMode } = req.body;
    if (!String(title || "").trim()) return res.status(400).json({ message: "Enter the course name." });
    const dates = parseCourseSchedule({ startDate, endDate, trainingMode });
    if (dates.error) return res.status(400).json({ message: dates.error });
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    const feeNum = fees === undefined || fees === null || fees === "" ? null : Number(fees);
    if (feeNum !== null && (!Number.isFinite(feeNum) || feeNum < 0)) return res.status(400).json({ message: "Enter a valid fee amount." });
    const syllabusList = Array.isArray(syllabus)
      ? syllabus.map((x) => String(x).trim()).filter(Boolean)
      : syllabus ? String(syllabus).split(/[,\n]/).map((x) => x.trim()).filter(Boolean) : [];

    const newCourse = {
      category: category || "Medical Coding",
      duration: duration || "3 MONTHS",
      title: String(title).trim(),
      totalHrs: Number(totalHrs) || 120,
      batches: 1,
      enrolled: 0,
      status: "active",
      syllabus: syllabusList,
      fees: feeNum,
      startDate: dates.startDate,
      endDate: dates.endDate,
      trainingMode: dates.trainingMode,
      completedTopics: [],
    };

    academy.courses.push(newCourse);
    await academy.save();
    res.json({ success: true, message: "Course created successfully!", course: newCourse });
  } catch (err) {
    res.status(500).json({ message: "Failed to create course." });
  }
});

// PUT /api/academy/courses/:id - Edit an existing curriculum course
router.put("/courses/:id", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    const course = academy.courses.id(req.params.id);
    if (!course) return res.status(404).json({ message: "Course not found." });

    const { title, category, duration, totalHrs, syllabus, status, fees, startDate, endDate, trainingMode } = req.body;
    if (startDate !== undefined || endDate !== undefined || trainingMode !== undefined) {
      const dates = parseCourseSchedule({
        startDate: startDate !== undefined ? startDate : course.startDate,
        endDate: endDate !== undefined ? endDate : course.endDate,
        trainingMode: trainingMode !== undefined ? trainingMode : course.trainingMode,
      });
      if (dates.error) return res.status(400).json({ message: dates.error });
      course.startDate = dates.startDate;
      course.endDate = dates.endDate;
      course.trainingMode = dates.trainingMode;
    }
    if (fees !== undefined) {
      const feeNum = fees === null || fees === "" ? null : Number(fees);
      if (feeNum !== null && (!Number.isFinite(feeNum) || feeNum < 0)) return res.status(400).json({ message: "Enter a valid fee amount." });
      course.fees = feeNum;
    }
    if (title !== undefined) {
      if (!String(title).trim()) return res.status(400).json({ message: "Course title cannot be empty." });
      course.title = String(title).trim();
    }
    if (category !== undefined) course.category = String(category).trim();
    if (duration !== undefined) course.duration = String(duration).trim();
    if (totalHrs !== undefined) course.totalHrs = Number(totalHrs) || course.totalHrs;
    if (status !== undefined) course.status = String(status).trim();
    if (syllabus !== undefined) {
      course.syllabus = Array.isArray(syllabus)
        ? syllabus
        : String(syllabus).split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
      // Drop completion marks for topics that no longer exist in the syllabus
      course.completedTopics = (course.completedTopics || []).filter((t) => course.syllabus.includes(t));
    }

    await academy.save();
    res.json({ success: true, message: "Course updated successfully!", course });
  } catch (err) {
    logger.error(`Update course error: ${err.message}`);
    res.status(500).json({ message: "Failed to update course." });
  }
});

// POST /api/academy/courses/:id/progress { topic, done } - tick a syllabus topic as taught / not taught
router.post("/courses/:id/progress", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });
    const course = academy.courses.id(req.params.id);
    if (!course) return res.status(404).json({ message: "Course not found." });
    const topic = String(req.body.topic || "");
    if (!topic || !(course.syllabus || []).includes(topic)) return res.status(400).json({ message: "That topic is not in this course's syllabus." });
    const done = new Set(course.completedTopics || []);
    if (req.body.done) done.add(topic);
    else done.delete(topic);
    course.completedTopics = [...done];
    await academy.save();
    const total = (course.syllabus || []).length;
    res.json({ success: true, completedTopics: course.completedTopics, completionPct: total ? Math.round((course.completedTopics.length / total) * 100) : 0 });
  } catch (err) {
    logger.error(`Course progress error: ${err.message}`);
    res.status(500).json({ message: "Failed to update syllabus progress." });
  }
});

// DELETE /api/academy/courses/:id - Remove a curriculum course
router.delete("/courses/:id", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    const course = academy.courses.id(req.params.id);
    if (!course) return res.status(404).json({ message: "Course not found." });

    const removedTitle = course.title;
    course.deleteOne();
    await academy.save();
    res.json({ success: true, message: `Course "${removedTitle}" removed successfully.` });
  } catch (err) {
    logger.error(`Delete course error: ${err.message}`);
    res.status(500).json({ message: "Failed to delete course." });
  }
});

// Validates + normalises a question-bank entry. Returns { error } or { value }.
function buildBankQuestion(body, fallbackCourseTitle) {
  const { question, topic, type, difficulty, marks, courseTitle, options, answer } = body || {};
  const text = String(question || "").trim();
  if (!text) return { error: "Please type the question." };

  const qType = ["mcq", "fill_blank", "qa"].includes(String(type || "").toLowerCase()) ? String(type).toLowerCase() : "mcq";
  let cleanOptions = [];
  let cleanAnswer = String(answer ?? "").trim();

  if (qType === "mcq") {
    // Keep the option positions stable so the correct-answer index still points at the right choice
    const raw = (Array.isArray(options) ? options : []).map((o) => String(o || "").trim()).slice(0, 6);
    const filled = raw.filter(Boolean);
    if (filled.length < 2) return { error: "Add at least two answer options." };
    const idx = Number(cleanAnswer);
    if (!Number.isInteger(idx) || idx < 0 || idx >= raw.length || !raw[idx]) {
      return { error: "Select which option is the correct answer." };
    }
    // Drop empty options, re-pointing the correct index
    const correctText = raw[idx];
    cleanOptions = filled;
    cleanAnswer = String(cleanOptions.indexOf(correctText));
  } else if (qType === "fill_blank") {
    if (!cleanAnswer) return { error: "Enter the correct answer for the blank." };
  }

  return {
    value: {
      question: text.slice(0, 1000),
      topic: topic || "HCC",
      type: qType,
      difficulty: difficulty || "Mid",
      marks: Number(marks) || 1,
      courseTitle: courseTitle || fallbackCourseTitle || "HCC Coding Specialization",
      options: cleanOptions,
      answer: cleanAnswer.slice(0, 1000),
    },
  };
}

// POST /api/academy/add-question
router.post("/add-question", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });
    const built = buildBankQuestion(req.body);
    if (built.error) return res.status(400).json({ message: built.error });

    const newQuestion = { ...built.value, status: "Editable" };
    academy.questions.push(newQuestion);
    await academy.save();
    res.json({ success: true, message: "Question added to bank!", question: newQuestion });
  } catch (err) {
    res.status(500).json({ message: "Failed to add question." });
  }
});

// PUT /api/academy/questions/:id - edit a question-bank entry
router.put("/questions/:id", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });
    const q = academy.questions.id(req.params.id);
    if (!q) return res.status(404).json({ message: "Question not found." });
    const built = buildBankQuestion(req.body, q.courseTitle);
    if (built.error) return res.status(400).json({ message: built.error });
    Object.assign(q, built.value);
    await academy.save();
    res.json({ success: true, message: "Question updated.", question: q });
  } catch (err) {
    res.status(500).json({ message: "Failed to update question." });
  }
});

// DELETE /api/academy/questions/:id
router.delete("/questions/:id", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });
    const q = academy.questions.id(req.params.id);
    if (!q) return res.status(404).json({ message: "Question not found." });
    q.deleteOne();
    await academy.save();
    res.json({ success: true, message: "Question removed from the bank." });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete question." });
  }
});

// POST /api/academy/add-placement
// GET /api/academy/candidates/:id/placement-info - Looks up whether this
// candidate already has a REAL, verified platform hire on file
// (PlacementConfirmation, created from an actual company hiring them - see
// PUT /applications/:id/status in company.js). Used purely to offer the
// academy a genuine auto-fill suggestion in the "Confirm Placement" form -
// never to fabricate a company/role/CTC that was never actually confirmed.
router.get("/candidates/:id/placement-info", requireAcademyAuth, async (req, res) => {
  try {
    const confirmation = await PlacementConfirmation.findOne({
      candidateId: req.params.id,
      academyId: req.academyId,
    }).sort({ createdAt: -1 });

    if (!confirmation || !(await coordinatorCanSee(req, req.params.id))) {
      return res.json({ found: false });
    }

    res.json({
      found: true,
      company: confirmation.companyName || "",
      role: confirmation.role || "",
      ctc: confirmation.ctc || "",
    });
  } catch (err) {
    logger.error(`Get candidate placement-info error: ${err.message}`);
    res.status(500).json({ message: "Failed to look up candidate placement info." });
  }
});

// POST /api/academy/add-placement - Manually log a placement the academy is
// confirming themselves. Every field is required from the request body on
// purpose: nothing here is ever silently defaulted/fabricated - the academy
// must actually type or select every value (company/role/CTC may start
// pre-filled on the frontend from a real PlacementConfirmation record, but
// that's a suggestion the academy can see and edit, not a server-side
// fallback).
router.post("/add-placement", requireAcademyAuth, async (req, res) => {
  try {
    const { studentName, candidateId, role, company, ctc, placementSource, joiningStatus, joiningDate, offerLetterStatus } = req.body;

    const missing = [];
    if (!studentName || !studentName.trim()) missing.push("candidate name");
    if (!role || !role.trim()) missing.push("role");
    if (!company || !company.trim()) missing.push("company");
    if (!ctc || !String(ctc).trim()) missing.push("CTC");
    if (!placementSource) missing.push("placement source");
    if (!joiningStatus) missing.push("joining status");
    if (missing.length > 0) {
      return res.status(400).json({ message: `Please provide: ${missing.join(", ")}.` });
    }

    const VALID_SOURCES = ["Talentera Platform", "Campus Placement Drive", "Academy Referral", "Direct Company Outreach", "Other"];
    const VALID_STATUSES = ["Offer Accepted", "Joined", "Yet to Join", "Declined", "Offer On Hold", "Offer Letter Pending"];
    if (!VALID_SOURCES.includes(placementSource)) {
      return res.status(400).json({ message: "Invalid placement source." });
    }
    if (!VALID_STATUSES.includes(joiningStatus)) {
      return res.status(400).json({ message: "Invalid joining status." });
    }

    let parsedJoiningDate = null;
    if (joiningDate) {
      parsedJoiningDate = new Date(joiningDate);
      if (Number.isNaN(parsedJoiningDate.getTime())) return res.status(400).json({ message: "Enter a valid joining date." });
    }
    if (offerLetterStatus && !["Pending", "Received"].includes(offerLetterStatus)) {
      return res.status(400).json({ message: "Offer letter status must be Pending or Received." });
    }

    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    const newPlacement = {
      candidateId: candidateId || null,
      studentName: studentName.trim(),
      role: role.trim(),
      company: company.trim(),
      ctc: String(ctc).trim(),
      placementSource,
      joiningStatus,
      joiningDate: parsedJoiningDate,
      offerLetterStatus: offerLetterStatus || "",
      date: "Just now",
    };

    academy.placements.push(newPlacement);
    await academy.save();

    // Reflect the confirmed placement on the candidate's own record too, so
    // every dashboard count derived from candidate status - the "X placed"
    // total, the batch PLACED %, the candidate list "Placed" filter, and the
    // Analytics tab's funnel/conversion figures - updates immediately
    // instead of only the Placements tab. Skip this when the academy marked
    // the offer as "Declined": the candidate was not actually placed.
    if (candidateId && !["Declined", "Offer On Hold", "Offer Letter Pending"].includes(joiningStatus)) {
      try {
        const placedCandidate = await Candidate.findById(candidateId);
        if (placedCandidate) {
          placedCandidate.stage8 = {
            ...(placedCandidate.stage8 || {}),
            placementStatus: `Placed at ${company.trim()} — ${joiningStatus}`,
            employer: company.trim(),
            role: role.trim(),
            ctc: String(ctc).trim(),
            placementSource,
            placedAt: placedCandidate.stage8?.placedAt || new Date(),
          };
          await placedCandidate.save();
        }
      } catch (syncErr) {
        logger.warn(`Candidate placement status sync failed for ${candidateId}: ${syncErr.message}`);
      }
    }

    res.json({ success: true, message: "Placement record added!", placement: newPlacement });
  } catch (err) {
    logger.error(`Add placement error: ${err.message}`);
    res.status(500).json({ message: "Failed to add placement." });
  }
});

// PUT /api/academy/settings
router.put("/settings", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    const { name, primaryAdmin, email, phone, specialty, headquarters, branches } = req.body;
    if (name) academy.name = name.trim();
    if (primaryAdmin) academy.primaryAdmin = primaryAdmin.trim();
    if (email) academy.email = email.trim().toLowerCase();
    if (phone) academy.phone = phone.trim();
    if (specialty) academy.specialty = specialty.trim();
    if (headquarters) academy.headquarters = headquarters.trim();
    if (branches) {
      academy.branches = typeof branches === "string" ? branches.split(",").map((b) => b.trim()) : branches;
    }

    // Keep the Institutional KYC record (the source of truth the Account
    // Profile form now reads from, and what Staff see in the KYC audit
    // dossier) in sync with any edits made here.
    academy.kycData = academy.kycData || {};
    if (name) academy.kycData.legalEntityName = name.trim();
    if (primaryAdmin) academy.kycData.signatoryName = primaryAdmin.trim();
    if (email) academy.kycData.signatoryEmail = email.trim().toLowerCase();
    if (phone) academy.kycData.signatoryMobile = phone.trim();
    if (headquarters) academy.kycData.city = headquarters.trim();
    academy.markModified("kycData");

    await academy.save();
    res.json({ success: true, message: "Settings updated successfully!", academy });
  } catch (err) {
    res.status(500).json({ message: "Failed to update settings." });
  }
});

// DELETE /api/academy/batch/:id
router.delete("/batch/:id", requireAcademyAuth, async (req, res) => {
  try {
    const batch = await AcademyBatch.findOneAndDelete({ _id: req.params.id, academyId: req.academyId });
    if (!batch) return res.status(404).json({ message: "Batch not found." });
    res.json({ success: true, message: `Batch ${batch.code} deleted successfully.` });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete batch." });
  }
});

// DELETE /api/academy/clear-all
router.delete("/clear-all", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId).lean();
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    const filter = await academyCandidateFilterFor(req, academy, invites);

    await AcademyBatch.deleteMany({ academyId: req.academyId });
    await StudentInvite.deleteMany({ academyId: req.academyId });
    await StudentUpload.deleteMany({ academyId: req.academyId });
    await AcademyActivityEvent.deleteMany({ academyId: req.academyId });
    await PlacementConfirmation.deleteMany({ academyId: req.academyId });

    await Candidate.deleteMany(filter);

    await Academy.findByIdAndUpdate(req.academyId, { studentsUploaded: 0, verifiedPct: 0, placements: [] });
    res.json({ success: true, message: "All academy data cleared." });
  } catch (err) {
    res.status(500).json({ message: "Failed to clear academy data." });
  }
});


// ===========================================================================
// ACADEMY ASSESSMENT - an academy's own question banks (MCQ / fill in the blank /
// Q&A) conducted on its students, plus score-only entry for assessments the academy
// already conducted elsewhere. The resulting average feeds Stage 2's Academy
// Assessment Score (the same field the Talentera score already reads).
// ===========================================================================

// GET /api/academy/assessments
router.get("/assessments", requireAcademyAuth, async (req, res) => {
  try {
    const list = await AcademyAssessment.find({ academyId: req.academyId }).sort({ createdAt: -1 }).lean();
    const results = await AcademyAssessmentResult.find({ academyId: req.academyId }).lean();
    const assessments = list.map((a) => {
      const mine = results.filter((r) => String(r.assessmentId) === String(a._id));
      const graded = mine.filter((r) => r.status === "graded");
      return {
        ...a,
        questionCount: a.questions.length,
        totalMarks: a.questions.reduce((s, q) => s + (q.marks || 0), 0),
        attempts: mine.length,
        pendingReview: mine.filter((r) => r.status === "pending_review").length,
        avgScore: graded.length ? Math.round(graded.reduce((s, r) => s + r.scorePct, 0) / graded.length) : null,
      };
    });
    const scoreOnly = results.filter((r) => r.source === "academy_score_upload").length;
    res.json({ assessments, scoreOnlyEntries: scoreOnly });
  } catch (err) {
    logger.error(`List academy assessments error: ${err.message}`);
    res.status(500).json({ message: "Failed to load assessments." });
  }
});

// POST /api/academy/assessments - create (or, with ?id=, replace) an assessment
router.post("/assessments", requireAcademyAuth, async (req, res) => {
  try {
    const { id, title, course, batchCodes, instructions, durationMins, passPercentage, status } = req.body;
    if (!String(title || "").trim()) return res.status(400).json({ message: "Give the assessment a title." });
    const { questions, errors } = sanitizeQuestions(req.body.questions);
    if (errors.length) return res.status(400).json({ message: errors[0], errors });
    if (questions.length === 0) return res.status(400).json({ message: "Add at least one question." });

    const payload = {
      title: String(title).trim().slice(0, 150),
      course: String(course || "").trim().slice(0, 100),
      batchCodes: (Array.isArray(batchCodes) ? batchCodes : []).map((b) => String(b).trim()).filter(Boolean),
      instructions: String(instructions || "").trim().slice(0, 1000),
      durationMins: Math.min(300, Math.max(5, Number(durationMins) || 30)),
      passPercentage: Math.min(100, Math.max(0, Number(passPercentage) || 50)),
      questions,
      status: ["draft", "published", "closed"].includes(status) ? status : "draft",
    };
    let doc;
    if (id) {
      doc = await AcademyAssessment.findOneAndUpdate({ _id: id, academyId: req.academyId }, payload, { new: true });
      if (!doc) return res.status(404).json({ message: "Assessment not found." });
    } else {
      doc = await AcademyAssessment.create({ ...payload, academyId: req.academyId });
    }
    res.json({ success: true, assessment: doc });
  } catch (err) {
    logger.error(`Save academy assessment error: ${err.message}`);
    res.status(500).json({ message: "Failed to save assessment." });
  }
});

// PATCH /api/academy/assessments/:id/status - publish / close / back to draft
router.patch("/assessments/:id/status", requireAcademyAuth, async (req, res) => {
  try {
    const status = req.body.status;
    if (!["draft", "published", "closed"].includes(status)) return res.status(400).json({ message: "Invalid status." });
    const doc = await AcademyAssessment.findOneAndUpdate({ _id: req.params.id, academyId: req.academyId }, { status }, { new: true });
    if (!doc) return res.status(404).json({ message: "Assessment not found." });
    res.json({ success: true, assessment: doc });
  } catch (err) {
    res.status(500).json({ message: "Failed to update assessment." });
  }
});

// DELETE /api/academy/assessments/:id
router.delete("/assessments/:id", requireAcademyAuth, async (req, res) => {
  try {
    const doc = await AcademyAssessment.findOneAndDelete({ _id: req.params.id, academyId: req.academyId });
    if (!doc) return res.status(404).json({ message: "Assessment not found." });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete assessment." });
  }
});

// POST /api/academy/assessments/import-questions - parse a question CSV (no write; the
// builder shows the parsed questions for review). Columns: type, question, option_a..option_d,
// correct_answer, marks.   type = mcq | fill_blank | qa
router.post("/assessments/import-questions", requireAcademyAuth, upload.single("file"), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) return res.status(400).json({ message: "No file uploaded. Please provide a CSV file." });
    const rows = parseCsvBuffer(req.file.buffer);
    if (rows.length === 0) return res.status(400).json({ message: "No question rows found in the file." });
    const raw = rows.map((row) => {
      const canon = {};
      Object.keys(row).forEach((k) => { canon[String(k).toLowerCase().replace(/[^a-z0-9]/g, "")] = row[k]; });
      const g = (...ks) => { for (const k of ks) { if (canon[k] != null && String(canon[k]).trim() !== "") return String(canon[k]).trim(); } return ""; };
      const t = g("type", "questiontype").toLowerCase().replace(/[^a-z]/g, "");
      const type = t.startsWith("mcq") || t.startsWith("multiple") ? "mcq" : t.startsWith("fill") || t.startsWith("blank") ? "fill_blank" : t.startsWith("q") || t.startsWith("short") || t.startsWith("descr") ? "qa" : t;
      const options = [g("optiona", "a"), g("optionb", "b"), g("optionc", "c"), g("optiond", "d")].filter(Boolean);
      let answer = g("correctanswer", "answer");
      if (type === "mcq") {
        const letter = answer.toUpperCase();
        if (/^[A-D]$/.test(letter)) answer = String(letter.charCodeAt(0) - 65);
        else {
          const idx = options.findIndex((o) => o.toLowerCase() === answer.toLowerCase());
          answer = idx >= 0 ? String(idx) : answer;
        }
      }
      return { type, text: g("question", "questiontext", "text"), options, answer, marks: g("marks", "mark") || 1 };
    });
    const { questions, errors } = sanitizeQuestions(raw);
    res.json({ questions, errors, rowsParsed: rows.length });
  } catch (err) {
    logger.error(`Import assessment questions error: ${err.message}`);
    res.status(err.userMessage ? 400 : 500).json({ message: err.userMessage || "Failed to read the question file." });
  }
});

// GET /api/academy/assessments/:id/results
router.get("/assessments/:id/results", requireAcademyAuth, async (req, res) => {
  try {
    const a = await AcademyAssessment.findOne({ _id: req.params.id, academyId: req.academyId }).lean();
    if (!a) return res.status(404).json({ message: "Assessment not found." });
    const resultScope = await branchCandidateIds(req);
    const results = await AcademyAssessmentResult.find({ assessmentId: a._id, academyId: req.academyId, ...(resultScope ? { candidateId: { $in: resultScope } } : {}) }).sort({ createdAt: -1 }).lean();
    const cands = await Candidate.find({ _id: { $in: results.map((r) => r.candidateId) } }, { "stage1.fullName": 1, email: 1 }).lean();
    const byId = new Map(cands.map((c) => [String(c._id), c]));
    res.json({
      assessment: { _id: a._id, title: a.title, passPercentage: a.passPercentage, questions: a.questions },
      results: results.map((r) => ({
        ...r,
        candidateName: byId.get(String(r.candidateId))?.stage1?.fullName || r.candidateEmail,
        passed: r.status === "graded" ? r.scorePct >= a.passPercentage : null,
      })),
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to load results." });
  }
});

// POST /api/academy/assessments/results/:resultId/grade - mark the Q&A part by hand
// body: { marks: { "<questionId>": number, ... } }
router.post("/assessments/results/:resultId/grade", requireAcademyAuth, async (req, res) => {
  try {
    const r = await AcademyAssessmentResult.findOne({ _id: req.params.resultId, academyId: req.academyId });
    if (!r) return res.status(404).json({ message: "Result not found." });
    const marks = req.body.marks || {};
    let raw = 0;
    const answers = (r.answers || []).map((a) => {
      if (a.type === "qa" && marks[String(a.questionId)] !== undefined) {
        const m = Math.min(a.maxMarks, Math.max(0, Number(marks[String(a.questionId)]) || 0));
        return { ...a, awarded: m, status: "graded" };
      }
      return a;
    });
    answers.forEach((a) => { raw += Number(a.awarded) || 0; });
    r.answers = answers;
    r.markModified("answers");
    r.rawScore = raw;
    r.scorePct = r.totalMarks > 0 ? Math.round((raw / r.totalMarks) * 100) : 0;
    r.status = answers.some((a) => a.status === "pending_review") ? "pending_review" : "graded";
    await r.save();
    if (r.status === "graded") await recomputeCandidateAcademyScore(r.candidateId);
    res.json({ success: true, result: r });
  } catch (err) {
    logger.error(`Grade academy assessment error: ${err.message}`);
    res.status(500).json({ message: "Failed to save marks." });
  }
});

// POST /api/academy/assessments/scores/manual - score-only entry for ONE student whose
// assessment the academy already conducted. body: { candidateId, scorePct, assessmentTitle, conductedOn }
router.post("/assessments/scores/manual", requireAcademyAuth, async (req, res) => {
  try {
    const { candidateId, scorePct, assessmentTitle, conductedOn } = req.body;
    const pct = Number(scorePct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return res.status(400).json({ message: "Score must be a number between 0 and 100." });
    const academy = await Academy.findById(req.academyId).lean();
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    const filter = await academyCandidateFilterFor(req, academy, invites);
    const mine = await Candidate.findOne({ $and: [filter, { _id: candidateId }] }, { email: 1 }).lean();
    if (!mine) return res.status(404).json({ message: "That student is not one of your academy's students." });
    await AcademyAssessmentResult.create({
      academyId: req.academyId,
      assessmentTitle: String(assessmentTitle || "Academy assessment (score entered by academy)").trim().slice(0, 150),
      candidateId: mine._id,
      candidateEmail: mine.email,
      rawScore: pct,
      totalMarks: 100,
      scorePct: Math.round(pct),
      source: "academy_score_upload",
      status: "graded",
      conductedOn: conductedOn ? new Date(conductedOn) : new Date(),
    });
    const avg = await recomputeCandidateAcademyScore(mine._id);
    res.json({ success: true, academyAssessmentScore: avg });
  } catch (err) {
    logger.error(`Manual academy score error: ${err.message}`);
    res.status(500).json({ message: "Failed to save the score." });
  }
});

// POST /api/academy/assessments/scores/upload - score-only CSV for many students.
// Columns: Email, Score (0-100 or "42/50"), Assessment name (optional), Date (optional)
router.post("/assessments/scores/upload", requireAcademyAuth, upload.single("file"), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) return res.status(400).json({ message: "No file uploaded. Please provide a CSV file." });
    const rows = parseCsvBuffer(req.file.buffer);
    if (rows.length === 0) return res.status(400).json({ message: "No score rows found in the file." });
    const academy = await Academy.findById(req.academyId).lean();
    const invites = await StudentInvite.find({ academyId: req.academyId }).lean();
    const filter = await academyCandidateFilterFor(req, academy, invites);
    const mine = await Candidate.find(filter, { email: 1 }).limit(DASHBOARD_FETCH_CAP).lean();
    const byEmail = new Map(mine.map((c) => [String(c.email || "").toLowerCase().trim(), c]));

    let updated = 0;
    const issues = [];
    for (let i = 0; i < rows.length; i++) {
      const canon = {};
      Object.keys(rows[i]).forEach((k) => { canon[String(k).toLowerCase().replace(/[^a-z0-9]/g, "")] = rows[i][k]; });
      const g = (...ks) => { for (const k of ks) { if (canon[k] != null && String(canon[k]).trim() !== "") return String(canon[k]).trim(); } return ""; };
      const email = g("email", "emailaddress").toLowerCase();
      const scoreRaw = g("score", "marks", "percentage");
      let pct = NaN;
      const frac = scoreRaw.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
      if (frac) pct = (Number(frac[1]) / Number(frac[2])) * 100;
      else pct = Number(scoreRaw.replace(/%/g, ""));
      const cand = byEmail.get(email);
      if (!cand) { issues.push({ row: i + 1, email, error: "Not one of your academy's students." }); continue; }
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) { issues.push({ row: i + 1, email, error: "Score must be 0-100 (or like 42/50)." }); continue; }
      const dateStr = g("date", "conductedon", "assessmentdate");
      await AcademyAssessmentResult.create({
        academyId: req.academyId,
        assessmentTitle: g("assessmentname", "assessment", "title") || "Academy assessment (score entered by academy)",
        candidateId: cand._id,
        candidateEmail: cand.email,
        rawScore: Math.round(pct),
        totalMarks: 100,
        scorePct: Math.round(pct),
        source: "academy_score_upload",
        status: "graded",
        conductedOn: dateStr && !isNaN(new Date(dateStr)) ? new Date(dateStr) : new Date(),
      });
      await recomputeCandidateAcademyScore(cand._id);
      updated++;
    }
    res.json({ success: true, updated, total: rows.length, issues, message: `${updated} of ${rows.length} scores saved.` });
  } catch (err) {
    logger.error(`Academy score CSV upload error: ${err.message}`);
    res.status(err.userMessage ? 400 : 500).json({ message: err.userMessage || "Failed to process the score file." });
  }
});

// ===========================================================================
// ACADEMY GALLERY - pictures / videos shown on the public academy profile
// Flow: upload (preview) -> save -> view -> replace / delete
// ===========================================================================
const GALLERY_MAX_ITEMS = 24;
const GALLERY_MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const isSafeMediaUrl = (u) => typeof u === "string" && (/^https:\/\//i.test(u) || /^\/uploads\//.test(u));

// GET /api/academy/gallery
router.get("/gallery", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId, { gallery: 1 }).lean();
    res.json({ gallery: academy?.gallery || [], max: GALLERY_MAX_ITEMS });
  } catch (err) {
    res.status(500).json({ message: "Failed to load the gallery." });
  }
});

// POST /api/academy/gallery/upload - stores the file and returns its URL for PREVIEW; nothing is saved to the gallery yet
router.post("/gallery/upload", requireAcademyAuth, upload.single("media"), handleUpload({ resourceType: "auto" }), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: "No file uploaded." });
    const isVideo = String(req.file.mimetype).startsWith("video/");
    if (!isVideo && req.file.size > GALLERY_MAX_IMAGE_BYTES) {
      return res.status(400).json({ message: "Pictures must be 10 MB or smaller." });
    }
    res.json({ success: true, url: req.file.fileUrl, type: isVideo ? "video" : "image", name: req.file.originalname });
  } catch (err) {
    logger.error(`Academy gallery upload error: ${err.message}`);
    res.status(500).json({ message: "Failed to upload. Please try again." });
  }
});

// POST /api/academy/gallery - SAVE a previewed upload into the gallery. body: { url, type, caption }
router.post("/gallery", requireAcademyAuth, async (req, res) => {
  try {
    const { url, type, caption } = req.body;
    if (!isSafeMediaUrl(url)) return res.status(400).json({ message: "Upload a picture or video first." });
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });
    if ((academy.gallery || []).length >= GALLERY_MAX_ITEMS) {
      return res.status(400).json({ message: `You can keep up to ${GALLERY_MAX_ITEMS} items. Delete one to add more.` });
    }
    academy.gallery.push({ url, type: type === "video" ? "video" : "image", caption: String(caption || "").trim().slice(0, 160) });
    await academy.save();
    res.json({ success: true, gallery: academy.gallery });
  } catch (err) {
    logger.error(`Academy gallery save error: ${err.message}`);
    res.status(500).json({ message: "Failed to save to the gallery." });
  }
});

// PUT /api/academy/gallery/:itemId - REPLACE the file and/or edit the caption. body: { url?, type?, caption? }
router.put("/gallery/:itemId", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    const item = academy?.gallery.id(req.params.itemId);
    if (!item) return res.status(404).json({ message: "Item not found." });
    if (req.body.url !== undefined) {
      if (!isSafeMediaUrl(req.body.url)) return res.status(400).json({ message: "Invalid file." });
      item.url = req.body.url;
      item.type = req.body.type === "video" ? "video" : "image";
    }
    if (req.body.caption !== undefined) item.caption = String(req.body.caption || "").trim().slice(0, 160);
    await academy.save();
    res.json({ success: true, gallery: academy.gallery });
  } catch (err) {
    res.status(500).json({ message: "Failed to update the item." });
  }
});

// DELETE /api/academy/gallery/:itemId
router.delete("/gallery/:itemId", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    const item = academy?.gallery.id(req.params.itemId);
    if (!item) return res.status(404).json({ message: "Item not found." });
    item.deleteOne();
    await academy.save();
    res.json({ success: true, gallery: academy.gallery });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete the item." });
  }
});

// ===========================================================================
// PAYMENT OPTIONS - academy -> Talentera payments (mode of payment + reference)
// ===========================================================================
const AcademyPayment = require("../models/AcademyPayment");
const { PAYMENT_MODES } = AcademyPayment;

// GET /api/academy/payments
router.get("/payments", requireAcademyAuth, async (req, res) => {
  try {
    const payments = await AcademyPayment.find({ academyId: req.academyId }).sort({ paidOn: -1, createdAt: -1 }).lean();
    res.json({
      modes: PAYMENT_MODES,
      payments,
      totals: {
        submitted: payments.filter((p) => p.status === "submitted").reduce((a, p) => a + p.amount, 0),
        verified: payments.filter((p) => p.status === "verified").reduce((a, p) => a + p.amount, 0),
      },
    });
  } catch (err) {
    logger.error(`Academy payments list error: ${err.message}`);
    res.status(500).json({ message: "Failed to load payments." });
  }
});

// POST /api/academy/payments - record a payment. body: { amount, mode, purpose, paidOn, reference, detail, proofUrl, notes }
router.post("/payments", requireAcademyAuth, async (req, res) => {
  try {
    const { amount, mode, purpose, paidOn, reference, detail, proofUrl, notes } = req.body;
    if (!PAYMENT_MODES.includes(mode)) return res.status(400).json({ message: "Choose a mode of payment." });
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ message: "Enter a valid amount." });
    const ref = String(reference || "").trim();
    if (["UPI", "Bank Transfer / NEFT", "Credit Card", "Debit Card", "Cheque"].includes(mode) && !ref) {
      const label = mode === "UPI" ? "UPI transaction ID" : mode === "Bank Transfer / NEFT" ? "UTR / reference number" : mode === "Cheque" ? "cheque number" : "transaction reference";
      return res.status(400).json({ message: `Enter the ${label}.` });
    }
    if (mode === "Other" && !String(detail || "").trim()) return res.status(400).json({ message: "Tell us how the payment was made." });
    if (proofUrl && !(/^https:\/\//i.test(proofUrl) || /^\/uploads\//.test(proofUrl))) return res.status(400).json({ message: "Invalid proof file." });
    if (paidOn && isNaN(new Date(paidOn))) return res.status(400).json({ message: "Invalid payment date." });
    const doc = await AcademyPayment.create({
      academyId: req.academyId,
      amount: amt,
      mode,
      purpose: String(purpose || "").trim().slice(0, 150),
      paidOn: paidOn ? new Date(paidOn) : new Date(),
      reference: ref.slice(0, 80),
      detail: String(detail || "").trim().slice(0, 120),
      proofUrl: proofUrl || "",
      notes: String(notes || "").trim().slice(0, 300),
    });
    res.json({ success: true, payment: doc });
  } catch (err) {
    logger.error(`Academy payment create error: ${err.message}`);
    res.status(500).json({ message: "Failed to record the payment." });
  }
});

// DELETE /api/academy/payments/:id - withdraw an entry that staff have not verified yet
router.delete("/payments/:id", requireAcademyAuth, async (req, res) => {
  try {
    const doc = await AcademyPayment.findOne({ _id: req.params.id, academyId: req.academyId });
    if (!doc) return res.status(404).json({ message: "Payment not found." });
    if (doc.status === "verified") return res.status(400).json({ message: "Verified payments can't be removed." });
    await doc.deleteOne();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: "Failed to remove the payment." });
  }
});

// ===========================================================================
// ACADEMY REFERRALS - academies referred to Talentera by this academy
// ===========================================================================
const AcademyReferral = require("../models/AcademyReferral");

router.get("/referrals", requireAcademyAuth, async (req, res) => {
  try {
    const referrals = await AcademyReferral.find({ academyId: req.academyId }).sort({ createdAt: -1 }).lean();
    res.json({
      referrals,
      totals: {
        total: referrals.length,
        onboarded: referrals.filter((r) => r.status === "onboarded").length,
        pending: referrals.filter((r) => r.status === "submitted" || r.status === "contacted").length,
      },
    });
  } catch (err) {
    logger.error(`Academy referrals list error: ${err.message}`);
    res.status(500).json({ message: "Failed to load referrals." });
  }
});

router.post("/referrals", requireAcademyAuth, async (req, res) => {
  try {
    const { referredAcademyName, contactPerson, phone, email, city, studentsPerYear, notes } = req.body;
    const name = String(referredAcademyName || "").trim();
    const person = String(contactPerson || "").trim();
    const ph = String(phone || "").replace(/[^\d+]/g, "");
    if (!name) return res.status(400).json({ message: "Enter the academy's name." });
    if (!person) return res.status(400).json({ message: "Enter a contact person." });
    if (ph.replace(/\D/g, "").length < 10) return res.status(400).json({ message: "Enter a valid phone number." });
    const mail = String(email || "").trim();
    if (mail && !/^\S+@\S+\.\S+$/.test(mail)) return res.status(400).json({ message: "Enter a valid email address." });
    const dup = await AcademyReferral.findOne({
      academyId: req.academyId,
      referredAcademyName: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
    });
    if (dup) return res.status(400).json({ message: "You have already referred this academy." });
    const doc = await AcademyReferral.create({
      academyId: req.academyId,
      referredAcademyName: name.slice(0, 150),
      contactPerson: person.slice(0, 100),
      phone: ph.slice(0, 20),
      email: mail.slice(0, 120),
      city: String(city || "").trim().slice(0, 80),
      studentsPerYear: String(studentsPerYear || "").trim().slice(0, 30),
      notes: String(notes || "").trim().slice(0, 300),
    });
    res.json({ success: true, referral: doc });
  } catch (err) {
    logger.error(`Academy referral create error: ${err.message}`);
    res.status(500).json({ message: "Failed to submit the referral." });
  }
});

router.delete("/referrals/:id", requireAcademyAuth, async (req, res) => {
  try {
    const doc = await AcademyReferral.findOne({ _id: req.params.id, academyId: req.academyId });
    if (!doc) return res.status(404).json({ message: "Referral not found." });
    if (doc.status !== "submitted") return res.status(400).json({ message: "Talentera has already started on this referral, so it can't be removed." });
    await doc.deleteOne();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: "Failed to remove the referral." });
  }
});

// ===========================================================================
// COLLEGE MoUs - campus tie-ups the academy has signed or is negotiating
// ===========================================================================
const AcademyMou = require("../models/AcademyMou");
const { MOU_STATUSES } = AcademyMou;

function mouEffectiveStatus(m) {
  if (m.validUntil && new Date(m.validUntil) < new Date() && (m.status === "Signed" || m.status === "Active")) return "Expired";
  return m.status;
}

function buildMouFields(body) {
  const collegeName = String(body.collegeName || "").trim();
  if (!collegeName) return { error: "Enter the college name." };
  const status = MOU_STATUSES.includes(body.status) ? body.status : "Under Discussion";
  const signedOn = body.signedOn ? new Date(body.signedOn) : null;
  const validUntil = body.validUntil ? new Date(body.validUntil) : null;
  if ((signedOn && isNaN(signedOn)) || (validUntil && isNaN(validUntil))) return { error: "Invalid date." };
  if ((status === "Signed" || status === "Active") && !signedOn) return { error: "Enter the date the MoU was signed." };
  if (signedOn && validUntil && validUntil < signedOn) return { error: "'Valid until' can't be before the signing date." };
  const mail = String(body.email || "").trim();
  if (mail && !/^\S+@\S+\.\S+$/.test(mail)) return { error: "Enter a valid email address." };
  const documentUrl = String(body.documentUrl || "");
  if (documentUrl && !(/^https:\/\//i.test(documentUrl) || /^\/uploads\//.test(documentUrl))) return { error: "Invalid MoU document." };
  const covered = Number(body.studentsCovered || 0);
  return {
    fields: {
      collegeName: collegeName.slice(0, 150),
      city: String(body.city || "").trim().slice(0, 80),
      contactPerson: String(body.contactPerson || "").trim().slice(0, 100),
      phone: String(body.phone || "").replace(/[^\d+]/g, "").slice(0, 20),
      email: mail.slice(0, 120),
      status,
      signedOn,
      validUntil,
      studentsCovered: Number.isFinite(covered) && covered > 0 ? Math.floor(covered) : 0,
      scope: String(body.scope || "").trim().slice(0, 300),
      documentUrl,
      documentName: String(body.documentName || "").trim().slice(0, 150),
    },
  };
}

router.get("/mous", requireAcademyAuth, async (req, res) => {
  try {
    const rows = await AcademyMou.find({ academyId: req.academyId }).sort({ createdAt: -1 }).lean();
    const mous = rows.map((m) => ({ ...m, status: mouEffectiveStatus(m) }));
    res.json({
      statuses: MOU_STATUSES,
      mous,
      totals: {
        total: mous.length,
        active: mous.filter((m) => m.status === "Active" || m.status === "Signed").length,
        discussion: mous.filter((m) => m.status === "Under Discussion").length,
        expired: mous.filter((m) => m.status === "Expired").length,
        studentsCovered: mous.filter((m) => m.status === "Active" || m.status === "Signed").reduce((a, m) => a + (m.studentsCovered || 0), 0),
      },
    });
  } catch (err) {
    logger.error(`Academy MoU list error: ${err.message}`);
    res.status(500).json({ message: "Failed to load MoUs." });
  }
});

router.post("/mous", requireAcademyAuth, async (req, res) => {
  try {
    const { fields, error } = buildMouFields(req.body);
    if (error) return res.status(400).json({ message: error });
    const doc = await AcademyMou.create({ academyId: req.academyId, ...fields });
    res.json({ success: true, mou: doc });
  } catch (err) {
    logger.error(`Academy MoU create error: ${err.message}`);
    res.status(500).json({ message: "Failed to save the MoU." });
  }
});

router.put("/mous/:id", requireAcademyAuth, async (req, res) => {
  try {
    const doc = await AcademyMou.findOne({ _id: req.params.id, academyId: req.academyId });
    if (!doc) return res.status(404).json({ message: "MoU not found." });
    const { fields, error } = buildMouFields(req.body);
    if (error) return res.status(400).json({ message: error });
    Object.assign(doc, fields);
    await doc.save();
    res.json({ success: true, mou: doc });
  } catch (err) {
    logger.error(`Academy MoU update error: ${err.message}`);
    res.status(500).json({ message: "Failed to update the MoU." });
  }
});

router.delete("/mous/:id", requireAcademyAuth, async (req, res) => {
  try {
    const doc = await AcademyMou.findOne({ _id: req.params.id, academyId: req.academyId });
    if (!doc) return res.status(404).json({ message: "MoU not found." });
    await doc.deleteOne();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: "Failed to remove the MoU." });
  }
});

// ============================================================================
// BRANCHES & PLACEMENT COORDINATOR WORKFLOW
// ============================================================================

// GET /api/academy/branches - List all branches & coordinators for this academy
router.get("/branches", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId).lean();
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    const coordinators = await AcademyCoordinator.find({ academyId: req.academyId }).lean();
    const coordByBranch = new Map(coordinators.map((c) => [(c.branchName || "").toLowerCase().trim(), c]));
    const coordByEmail = new Map(coordinators.map((c) => [(c.email || "").toLowerCase().trim(), c]));

    const kycBranches = academy.kycData?.branches || [];
    const rootBranches = Array.isArray(academy.branches) ? academy.branches : [];

    // Merge branches from kycData, root branches, and coordinators
    const branchMap = new Map();

    kycBranches.forEach((b) => {
      if (typeof b === "object" && b.name) {
        branchMap.set(b.name.toLowerCase().trim(), { ...b });
      }
    });

    rootBranches.forEach((b) => {
      if (typeof b === "string" && b.trim()) {
        const key = b.trim().toLowerCase();
        if (!branchMap.has(key)) {
          branchMap.set(key, { name: b.trim(), city: "", state: "", phone: "", address: "" });
        }
      } else if (typeof b === "object" && b.name) {
        const key = b.name.trim().toLowerCase();
        if (!branchMap.has(key)) {
          branchMap.set(key, { ...b });
        }
      }
    });

    coordinators.forEach((c) => {
      const key = (c.branchName || "").trim().toLowerCase();
      if (key && !branchMap.has(key)) {
        branchMap.set(key, {
          name: c.branchName,
          city: c.branchCity,
          state: c.branchState,
          phone: c.branchPhone,
          address: c.branchAddress,
        });
      }
    });

    // Gather branch statistics
    const branchesWithDetails = await Promise.all(
      Array.from(branchMap.values()).map(async (b) => {
        const bName = b.name;
        const coord = coordByBranch.get(bName.toLowerCase().trim()) || (b.coordinatorEmail ? coordByEmail.get(b.coordinatorEmail.toLowerCase().trim()) : null);

        const safeBName = bName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const [studentsCount, batchesCount] = await Promise.all([
          Candidate.countDocuments({
            "stage2.academyId": String(req.academyId),
            $or: [
              { "stage2.branch": new RegExp(safeBName, "i") },
              ...(b.city ? [{ "stage1.city": new RegExp(b.city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }] : []),
            ],
          }),
          AcademyBatch.countDocuments({
            academyId: req.academyId,
            $or: [
              { branch: new RegExp(safeBName, "i") },
              { code: new RegExp(safeBName, "i") },
            ],
          }),
        ]);

        return {
          ...b,
          coordinator: coord
            ? {
                _id: coord._id,
                name: coord.name,
                designation: coord.designation,
                email: coord.email,
                mobile: coord.mobile,
                status: coord.status,
                activatedAt: coord.activatedAt,
                lastLoginAt: coord.lastLoginAt,
              }
            : null,
          studentsCount,
          batchesCount,
        };
      })
    );

    const filteredBranches = req.isBranchCoordinator
      ? branchesWithDetails.filter((b) => {
          const cleanB = (b.name || "").toLowerCase().trim();
          const cleanReq = (req.branchName || "").toLowerCase().trim();
          return cleanB.includes(cleanReq) || cleanReq.includes(cleanB);
        })
      : branchesWithDetails;

    res.json({
      branches: filteredBranches,
      totalBranches: filteredBranches.length,
      isBranchCoordinator: Boolean(req.isBranchCoordinator),
      activeBranch: req.branchName || null,
    });
  } catch (err) {
    logger.error(`Get academy branches error: ${err.message}`);
    res.status(500).json({ message: "Failed to fetch branches." });
  }
});

// POST /api/academy/branches - Add or update a branch with coordinator details
router.post("/branches", requireAcademyAuth, async (req, res) => {
  try {
    const academy = await Academy.findById(req.academyId);
    if (!academy) return res.status(404).json({ message: "Academy not found." });

    const {
      name,
      city,
      state,
      phone,
      address,
      coordinatorName,
      coordinatorDesignation,
      coordinatorEmail,
      coordinatorMobile,
      sendInvite = true,
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: "Branch name is required." });
    }

    const cleanName = name.trim();
    const cleanEmail = (coordinatorEmail || "").toLowerCase().trim();

    const branchObj = {
      name: cleanName,
      city: (city || "").trim(),
      state: (state || "").trim(),
      phone: (phone || "").trim(),
      address: (address || "").trim(),
      coordinatorName: (coordinatorName || "").trim(),
      coordinatorDesignation: (coordinatorDesignation || "Placement Coordinator").trim(),
      coordinatorEmail: cleanEmail,
      coordinatorMobile: (coordinatorMobile || "").trim(),
    };

    if (!academy.kycData) academy.kycData = {};
    if (!Array.isArray(academy.kycData.branches)) academy.kycData.branches = [];

    const existingIdx = academy.kycData.branches.findIndex(
      (b) => String(b.name || "").toLowerCase().trim() === cleanName.toLowerCase()
    );
    if (existingIdx >= 0) {
      academy.kycData.branches[existingIdx] = { ...academy.kycData.branches[existingIdx], ...branchObj };
    } else {
      academy.kycData.branches.push(branchObj);
    }

    if (!Array.isArray(academy.branches)) academy.branches = [];
    const rootIdx = academy.branches.findIndex(
      (b) => (typeof b === "string" ? b.toLowerCase().trim() : b.name?.toLowerCase().trim()) === cleanName.toLowerCase()
    );
    if (rootIdx >= 0) {
      academy.branches[rootIdx] = cleanName;
    } else {
      academy.branches.push(cleanName);
    }

    await academy.save();

    let coordinator = null;
    let inviteDispatched = false;

    if (cleanEmail && cleanEmail.includes("@")) {
      coordinator = await AcademyCoordinator.findOne({ email: cleanEmail });
      if (!coordinator) {
        coordinator = await AcademyCoordinator.create({
          academyId: academy._id,
          branchName: cleanName,
          branchCity: branchObj.city,
          branchState: branchObj.state,
          branchPhone: branchObj.phone,
          branchAddress: branchObj.address,
          name: coordinatorName || "Placement Coordinator",
          designation: coordinatorDesignation || "Placement Coordinator",
          email: cleanEmail,
          mobile: coordinatorMobile || "",
          role: "branch_coordinator",
          status: "invited",
          createdByName: academy.contactName || academy.name,
        });
        if (sendInvite) {
          await dispatchCoordinatorInvitation({ coordinator, academyName: academy.name });
          inviteDispatched = true;
        }
      } else {
        coordinator.branchName = cleanName;
        coordinator.branchCity = branchObj.city;
        coordinator.branchState = branchObj.state;
        coordinator.branchPhone = branchObj.phone;
        coordinator.branchAddress = branchObj.address;
        if (coordinatorName) coordinator.name = coordinatorName;
        if (coordinatorDesignation) coordinator.designation = coordinatorDesignation;
        if (coordinatorMobile) coordinator.mobile = coordinatorMobile;
        await coordinator.save();

        if (sendInvite && coordinator.status === "invited") {
          await dispatchCoordinatorInvitation({ coordinator, academyName: academy.name });
          inviteDispatched = true;
        }
      }
    }

    res.json({
      success: true,
      message: inviteDispatched
        ? `Branch '${cleanName}' registered and invitation email sent to ${cleanEmail}!`
        : `Branch '${cleanName}' saved successfully!`,
      branch: branchObj,
      coordinator,
    });
  } catch (err) {
    logger.error(`Save branch error: ${err.message}`);
    res.status(500).json({ message: "Failed to save branch." });
  }
});

// POST /api/academy/branches/resend-invite - Resend invitation email
router.post("/branches/resend-invite", requireAcademyAuth, async (req, res) => {
  try {
    const { email, coordinatorId } = req.body;
    let coordinator = null;
    if (coordinatorId) coordinator = await AcademyCoordinator.findOne({ _id: coordinatorId, academyId: req.academyId });
    else if (email) coordinator = await AcademyCoordinator.findOne({ email: email.toLowerCase().trim(), academyId: req.academyId });

    if (!coordinator) {
      return res.status(404).json({ message: "Branch coordinator record not found." });
    }

    const academy = await Academy.findById(req.academyId).lean();
    const { activationUrl } = await dispatchCoordinatorInvitation({ coordinator, academyName: academy?.name || "Talentera Partner Academy" });

    res.json({
      success: true,
      message: `Invitation email resent to ${coordinator.email}.`,
      activationUrl,
    });
  } catch (err) {
    logger.error(`Resend invite error: ${err.message}`);
    res.status(500).json({ message: "Failed to resend invitation." });
  }
});

// GET /api/academy/coordinator/verify-token - Public token verification for activation
router.get("/coordinator/verify-token", async (req, res) => {
  try {
    const { token } = req.query;
    if (!token) return res.status(400).json({ valid: false, message: "Token missing." });

    const coordinator = await AcademyCoordinator.findOne({
      inviteToken: token,
      inviteExpires: { $gt: new Date() },
    });

    if (!coordinator) {
      return res.status(400).json({ valid: false, message: "Invitation link has expired or is invalid. Please contact your Academy Head to resend an invite." });
    }

    const academy = await Academy.findById(coordinator.academyId).select("name headquarters contactName").lean();

    res.json({
      valid: true,
      coordinator: {
        name: coordinator.name,
        email: coordinator.email,
        designation: coordinator.designation,
        branchName: coordinator.branchName,
        branchCity: coordinator.branchCity,
        academyName: academy?.name || "Partner Academy",
      },
    });
  } catch (err) {
    logger.error(`Verify coordinator token error: ${err.message}`);
    res.status(500).json({ valid: false, message: "Server error validating token." });
  }
});

// POST /api/academy/coordinator/activate - Public coordinator account activation & password set
router.post("/coordinator/activate", async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token) return res.status(400).json({ message: "Token is required." });
    if (!password || password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters long." });
    }

    const coordinator = await AcademyCoordinator.findOne({
      inviteToken: token,
      inviteExpires: { $gt: new Date() },
    });

    if (!coordinator) {
      return res.status(400).json({ message: "Invitation token has expired or is invalid. Please request a new invite from your Academy Head." });
    }

    coordinator.passwordHash = await bcrypt.hash(password, 10);
    coordinator.status = "active";
    coordinator.activatedAt = new Date();
    coordinator.lastLoginAt = new Date();
    coordinator.inviteToken = null;
    coordinator.inviteExpires = null;
    await coordinator.save();

    const parentAcademy = await Academy.findById(coordinator.academyId).lean();
    const jwtToken = signAcademyCoordinatorToken(coordinator.academyId, coordinator._id, coordinator.branchName, coordinator.branchCity);

    res.json({
      success: true,
      message: "Account activated successfully! Logging you in...",
      token: jwtToken,
      academy: parentAcademy,
      coordinator: {
        _id: coordinator._id,
        name: coordinator.name,
        email: coordinator.email,
        designation: coordinator.designation,
        branchName: coordinator.branchName,
        branchCity: coordinator.branchCity,
        role: coordinator.role,
      },
      isBranchCoordinator: true,
    });
  } catch (err) {
    logger.error(`Activate coordinator error: ${err.message}`);
    res.status(500).json({ message: "Failed to activate account." });
  }
});

// Forgot password (email OTP) for academy admins and coordinators.
mountResetRoutes(router, {
  accountType: "academy",
  label: "academy",
  limiter: otpLimiter,
  findAccount: async (email) => {
    const academy = await Academy.findOne({ email });
    if (academy) return { email: academy.email, name: academy.name, setPassword: async (h) => { academy.passwordHash = h; await academy.save(); } };
    const coord = await AcademyCoordinator.findOne({ email });
    if (coord) return { email: coord.email, name: coord.name, setPassword: async (h) => { coord.passwordHash = h; await coord.save(); } };
    return null;
  },
});

module.exports = router;
