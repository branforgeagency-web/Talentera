const axios = require("axios");
const crypto = require("crypto");

const OTP_TOKEN_TTL_MS = 15 * 60 * 1000;
const secret = () => process.env.JWT_SECRET || "";
const normEmail = (e) => String(e || "").toLowerCase().trim();
const sign = (email, exp) => crypto.createHmac("sha256", secret()).update(`otp|${normEmail(email)}|${exp}`).digest("hex").slice(0, 40);

/** Token handed out by POST /api/otp/verify after the emailed code was checked. Signed, tied to that e-mail, short-lived. */
function issueOtpToken(email) {
  const exp = Date.now() + OTP_TOKEN_TTL_MS;
  return `otp_token_${exp}_${sign(email, exp)}`;
}

/** True only for a token this server issued for exactly this e-mail and that has not run out. */
function checkOtpToken(token, email) {
  const m = /^otp_token_(\d{10,15})_([0-9a-f]{40})$/.exec(String(token || ""));
  if (!m || !secret() || !normEmail(email)) return false;
  const exp = Number(m[1]);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const a = Buffer.from(m[2]), b = Buffer.from(sign(email, exp));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Verifies an MSG91 OTP Widget Access Token server-side.
 * MSG91 Widget documentation:
 * POST https://control.msg91.com/api/v5/widget/verifyAccessToken
 * Headers: authkey: <MSG91_AUTH_KEY>
 * Body (JSON): { "access-token": "<TOKEN>" }
 *
 * Tokens from our own e-mail OTP (otp_token_...) are signed and must be checked together with the e-mail they were issued for:
 * verifyWidgetAccessToken(token, { email }). Anything else is checked with MSG91.
 */
async function verifyWidgetAccessToken(accessToken, { email } = {}) {
  if (!accessToken) {
    const err = new Error("MSG91 Access token is required.");
    err.code = "OTP_TOKEN_MISSING";
    throw err;
  }

  if (typeof accessToken === "string" && accessToken.startsWith("otp_token_")) {
    if (checkOtpToken(accessToken, email)) return { success: true, message: "OTP access token verified." };
    const err = new Error("Your email verification has expired or does not match this email. Please verify your email again.");
    err.code = "OTP_VERIFY_FAILED";
    throw err;
  }
  // Development shortcut only; never accepted on a production server.
  if (typeof accessToken === "string" && accessToken.startsWith("demo_") && process.env.ALLOW_DEMO_AUTH === "true" && process.env.NODE_ENV !== "production") {
    return { success: true, message: "Demo OTP accepted." };
  }

  const authKey = process.env.MSG91_AUTH_KEY || process.env.MSG91_AUTHKEY || "";
  if (!authKey) {
    // No hardcoded fallback here on purpose - a shared credential baked
    // into the source is a leak risk. Deployments that only use Brevo
    // (like this one) never reach this branch: their accessToken always
    // starts with "brevo_token_" and is verified above without calling
    // MSG91 at all. Genuine MSG91 widget tokens require MSG91_AUTH_KEY to
    // be configured for real verification.
    const err = new Error("MSG91 verification is not configured on this server.");
    err.code = "OTP_VERIFY_FAILED";
    throw err;
  }

  try {
    const response = await axios.post(
      "https://control.msg91.com/api/v5/widget/verifyAccessToken",
      { "access-token": accessToken },
      {
        headers: {
          authkey: authKey,
          "Content-Type": "application/json",
        },
        timeout: 10000,
      }
    );

    const data = response.data;
    if (data.type === "error" || data.status === "error" || data.code === "401") {
      const err = new Error(data.message || data.msg || "OTP Verification Failed.");
      err.code = "OTP_VERIFY_FAILED";
      throw err;
    }

    return data;
  } catch (err) {
    if (err.code === "OTP_VERIFY_FAILED") throw err;
    console.error("MSG91 API error:", err.response?.data || err.message);
    const error = new Error(err.response?.data?.message || err.response?.data?.msg || "Failed to verify OTP with MSG91.");
    error.code = "OTP_VERIFY_FAILED";
    throw error;
  }
}

module.exports = { verifyWidgetAccessToken, issueOtpToken, checkOtpToken };
