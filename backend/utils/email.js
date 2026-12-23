const axios = require("axios");
const logger = require("./logger");
const kit = require("./emailKit");

const BREVO_URL = "https://api.brevo.com/v3/smtp/email";

function isBrevoConfigured() {
  const key = process.env.BREVO_API_KEY;
  return Boolean(key) && !key.includes("your_brevo_api_key");
}

/**
 * Shared transactional-email sender (candidate lifecycle emails - see
 * IMPROVEMENT_ROADMAP.md "No transactional email on funnel events" - and
 * anything else that wants to send a one-off email via Brevo). Mirrors the
 * fallback behavior already used for OTP email in routes/otp.js: if Brevo
 * isn't configured, this logs instead of throwing, so local dev and demo
 * environments keep working without an API key.
 */
async function sendTransactionalEmail({ to, toName, subject, html, fromName, fromEmail, replyTo, replyToName }) {
  if (!to || !to.includes("@")) {
    return { sent: false, reason: "invalid_recipient" };
  }
  // Placeholder address of a student added without an email (utils/academyUploadRules.js): never a real mailbox.
  if (/\.invalid$/i.test(String(to).trim())) return { sent: false, reason: "placeholder_recipient" };

  if (!isBrevoConfigured()) {
    logger.info(`[EMAIL SKIPPED - Brevo not configured] To: ${to} | Subject: ${subject}`);
    return { sent: false, reason: "not_configured" };
  }

  const senderEmail = fromEmail || process.env.BREVO_SENDER_EMAIL || "noreply@talentera.in";
  const senderName = fromName || process.env.BREVO_SENDER_NAME || "Talentera";
  const payload = {
    sender: { name: senderName, email: senderEmail },
    to: [{ email: to, name: toName || undefined }],
    subject,
    htmlContent: html,
    textContent: kit.toText(html),
  };
  if (replyTo && String(replyTo).includes("@")) {
    payload.replyTo = { email: String(replyTo).trim(), name: replyToName || undefined };
  }

  try {
    await axios.post(
      BREVO_URL,
      payload,
      {
        headers: {
          "api-key": process.env.BREVO_API_KEY,
          "Content-Type": "application/json",
          accept: "application/json",
        },
        timeout: 10000,
      }
    );
    return { sent: true };
  } catch (err) {
    logger.error(`Transactional email failed (to ${to}, subject "${subject}"): ${err.response?.data?.message || err.message}`);
    return { sent: false, reason: "send_failed" };
  }
}

// The frame every email uses (header, title, body, button, sign-off, footer). Building blocks for the body are in utils/emailKit.js.
const wrapEmailTemplate = kit.wrap;

module.exports = { sendTransactionalEmail, wrapEmailTemplate, isBrevoConfigured };
