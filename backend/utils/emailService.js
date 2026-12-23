const axios = require("axios");
const logger = require("./logger");
const K = require("./emailKit");

/**
 * Dispatches an email via Brevo REST API, with fallback console logger for dev environments.
 */
async function sendEmail({ to, subject, htmlContent, textContent }) {
  const brevoApiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL || "support@talentera.in";
  const senderName = process.env.BREVO_SENDER_NAME || "Talentera Assessment Team";

  const isPlaceholderKey = !brevoApiKey || brevoApiKey.includes("your_brevo_api_key");

  if (!isPlaceholderKey) {
    try {
      logger.info(`Dispatching Brevo email to ${to}: ${subject}`);
      await axios.post(
        "https://api.brevo.com/v3/smtp/email",
        {
          sender: { name: senderName, email: senderEmail },
          to: [{ email: to }],
          subject,
          htmlContent,
          textContent: textContent || "",
        },
        {
          headers: {
            "api-key": brevoApiKey,
            "Content-Type": "application/json",
          },
          timeout: 10000,
        }
      );
      return { success: true };
    } catch (err) {
      logger.warn(`Brevo email dispatch failed (${to}): ${err.response?.data?.message || err.message}`);
    }
  }

  // Development fallback log
  logger.info(`[DEV EMAIL DISPATCH] To: ${to} | Subject: "${subject}"`);
  return { success: true, devMode: true };
}

/**
 * Sends an assessment retake approval email to the candidate with direct login & retake link.
 */
async function sendRetakeApprovedEmail({ toEmail, candidateName, retakeUrl = `${require("./appUrl").appUrl()}/dashboard`, employeeNotes, assessmentType }) {
  const cleanName = candidateName || "Candidate";
  const assessmentTitle = assessmentType || "Talentera AAPC / RCM Proctored Assessment";
  const finalRetakeUrl = retakeUrl || `${require("./appUrl").appUrl()}/dashboard`;
  const subject = `Your ${assessmentTitle} retake request is approved`;

  const htmlContent = K.wrap("Your retake request is approved", `${K.hello(candidateName)}${K.para("Your request to retake the assessment has been reviewed and <strong>approved</strong>. The assessment is open for you again.")}${K.details("Retake details", [["Assessment", assessmentTitle], ["Status", "Approved"], ["Reviewer's note", employeeNotes]])}${K.steps("Before you start", [
    "Use a laptop or desktop with a working camera, microphone and stable internet connection.", "Sit alone in a quiet, well-lit place.", "Do not switch tabs or leave full screen during the assessment.",
  ], { ordered: false })}${K.para("We wish you all the best.")}`, { cta: { label: "Start the retake", url: finalRetakeUrl }, preheader: "You can take the assessment again" });

  const textContent = `Hello ${cleanName},\n\nYour request to retake the ${assessmentTitle} has been APPROVED.\n\nLogin and retake your test here: ${finalRetakeUrl}\n\n${
    employeeNotes ? `Review Note: ${employeeNotes}\n\n` : ""
  }Best regards,\nTalentera Assessment Team`;

  return sendEmail({ to: toEmail, subject, htmlContent, textContent });
}

/**
 * Sends a notification email when a retake request is rejected.
 */
async function sendRetakeRejectedEmail({ toEmail, candidateName, employeeNotes }) {
  const cleanName = candidateName || "Candidate";
  const subject = "Update on your Talentera assessment retake request";

  const htmlContent = K.wrap("Update on your retake request", `${K.hello(candidateName)}${K.para("Thank you for your request to retake the Talentera assessment. After reviewing it, we are not able to approve a retake at this time.")}${K.details("Request details", [["Request", "Assessment retake"], ["Status", "Not approved"], ["Reviewer's note", employeeNotes]])}${K.steps("What this means for you", [
    "Your current score stays on your profile and is still used for matching with employers.", "You can continue with the other steps of your profile.",
  ], { ordered: false })}`, { cta: { label: "Open my dashboard", url: `${require("./appUrl").appUrl()}/dashboard` }, preheader: "Your retake request has been reviewed" });

  return sendEmail({
    to: toEmail,
    subject,
    htmlContent,
    textContent: `Hello ${cleanName},\n\nYour retake request was reviewed. Details: ${
      employeeNotes || "Request declined"
    }\n\nTalentera Team`,
  });
}

module.exports = {
  sendEmail,
  sendRetakeApprovedEmail,
  sendRetakeRejectedEmail,
};
