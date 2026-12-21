const express = require("express");
const axios = require("axios");
const logger = require("../utils/logger");
const { otpLimiter } = require("../middleware/rateLimit");

const router = express.Router();

const mongoose = require("mongoose");
const OtpCode = require("../models/OtpCode");

// Active email OTP codes. Kept in MongoDB when connected so they survive restarts and work across
// several API instances; falls back to process memory only when there is no database (local tests).
const memoryOtpStore = new Map();
const dbReady = () => mongoose.connection.readyState === 1;
const localOtpStore = {
  async set(email, rec) {
    if (dbReady()) {
      try { await OtpCode.updateOne({ email }, { $set: { otp: rec.otp, expiresAt: new Date(rec.expiresAt) } }, { upsert: true }); return; }
      catch (e) { logger.warn(`OTP store write failed, using memory: ${e.message}`); }
    }
    memoryOtpStore.set(email, rec);
  },
  async get(email) {
    if (dbReady()) {
      try {
        const d = await OtpCode.findOne({ email }).lean();
        if (d) return { otp: d.otp, expiresAt: new Date(d.expiresAt).getTime() };
      } catch (e) { logger.warn(`OTP store read failed, using memory: ${e.message}`); }
    }
    return memoryOtpStore.get(email);
  },
  async delete(email) {
    memoryOtpStore.delete(email);
    if (dbReady()) { try { await OtpCode.deleteOne({ email }); } catch (e) { /* TTL index clears it anyway */ } }
  },
};

function cleanEmail(identifier) {
  if (!identifier) return "";
  return identifier.trim().toLowerCase();
}

// Only ever log a real OTP code outside production.
function logOtpForDev(label, email, otp) {
  if (process.env.NODE_ENV === "production") return;
  logger.info(`[DEV ONLY - ${label}] Email: ${email} | OTP: ${otp}`);
}

// POST /api/otp/send - Sends 6-digit OTP via Brevo Email REST API
router.post("/send", otpLimiter, async (req, res) => {
  const { identifier, email: reqEmail } = req.body;
  const email = cleanEmail(reqEmail || identifier);

  if (!email || !email.includes("@")) {
    return res.status(400).json({ message: "A valid email address is required for Email OTP verification." });
  }

  const generatedOtp = Math.floor(100000 + Math.random() * 900000).toString();
  await localOtpStore.set(email, { otp: generatedOtp, expiresAt: Date.now() + 10 * 60 * 1000 });

  const brevoApiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL || "noreply@talentera.in";
  const senderName = process.env.BREVO_SENDER_NAME || "Talentera Verification";

  const isPlaceholderKey = !brevoApiKey || brevoApiKey.includes("your_brevo_api_key");

  if (!isPlaceholderKey) {
    try {
      logger.info(`Dispatching Brevo Email OTP to ${email}`);

      await axios.post(
        "https://api.brevo.com/v3/smtp/email",
        {
          sender: { name: senderName, email: senderEmail },
          to: [{ email }],
          subject: "Your Talentera Verification OTP Code",
          htmlContent: `
            <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #E2E8F0; border-radius: 12px; background-color: #ffffff;">
              <h2 style="color: #0A1F3D; margin-top: 0; font-size: 22px;">Talentera Verification Code</h2>
              <p style="color: #475569; font-size: 15px; line-height: 1.5;">Use the following 6-digit OTP code to complete your verification:</p>
              <div style="background: #0A1F3D; color: #E5A82E; padding: 18px; text-align: center; border-radius: 10px; font-size: 32px; font-weight: bold; letter-spacing: 6px; margin: 24px 0;">
                ${generatedOtp}
              </div>
              <p style="color: #64748B; font-size: 13px; margin-bottom: 0;">This OTP code is valid for 10 minutes. If you did not request this code, please ignore this email.</p>
            </div>
          `,
        },
        {
          headers: {
            "api-key": brevoApiKey,
            "Content-Type": "application/json",
            accept: "application/json",
          },
          timeout: 10000,
        }
      );

      return res.json({
        success: true,
        message: `OTP sent successfully to ${email} via Email.`,
        devOtp: process.env.NODE_ENV !== "production" ? generatedOtp : undefined,
      });
    } catch (err) {
      const errorData = err.response?.data || err.message;
      logger.error(`Brevo Email OTP send error: ${typeof errorData === "object" ? JSON.stringify(errorData) : errorData}`);
      const errMsg = typeof errorData === "object" ? (errorData.message || errorData.code || JSON.stringify(errorData)) : errorData;

      logOtpForDev("BREVO OTP FALLBACK", email, generatedOtp);

      if (process.env.NODE_ENV === "production") {
        return res.status(502).json({
          success: false,
          message: "We couldn't send your verification email right now. Please try again in a moment.",
        });
      }

      return res.json({
        success: true,
        fallback: true,
        otpCode: generatedOtp,
        message: `Brevo Delivery Note: ${errMsg} (Development Backup Code: ${generatedOtp})`,
      });
    }
  }

  // Fallback for local development when Brevo key is not configured
  logOtpForDev("BREVO DEV OTP", email, generatedOtp);

  if (process.env.NODE_ENV === "production") {
    return res.status(503).json({
      success: false,
      message: "Email verification is temporarily unavailable. Please try again later.",
    });
  }

  return res.json({
    success: true,
    fallback: true,
    otpCode: generatedOtp,
    message: `OTP sent to ${email} (Development Code: ${generatedOtp})`,
  });
});

// POST /api/otp/verify - Verifies Email OTP
router.post("/verify", otpLimiter, async (req, res) => {
  const { identifier, email: reqEmail, otp } = req.body;
  const email = cleanEmail(reqEmail || identifier);

  if (!email || !otp) {
    return res.status(400).json({ message: "Email and OTP code are required." });
  }

  const record = await localOtpStore.get(email);

  if (!record) {
    return res.status(400).json({ message: "No OTP was requested for this email or it has expired." });
  }

  if (Date.now() > record.expiresAt) {
    await localOtpStore.delete(email);
    return res.status(400).json({ message: "OTP has expired. Please request a new OTP." });
  }

  if (record.otp.trim() === otp.trim()) {
    await localOtpStore.delete(email);
    const token = require("../utils/msg91Widget").issueOtpToken(email);
    return res.json({
      success: true,
      accessToken: token,
      message: "Email OTP verified successfully.",
    });
  }

  return res.status(400).json({ message: "Invalid OTP verification code. Please check and try again." });
});

// Server-side check used by other routes (e.g. college registration) so an OTP gate cannot be
// bypassed by calling the registration endpoint directly. Consumes the code on success.
router.verifyEmailOtp = async function verifyEmailOtp(identifier, otp) {
  const email = cleanEmail(identifier);
  const record = await localOtpStore.get(email);
  if (!record || !otp) return { ok: false, message: "Please verify your email with the OTP sent to it." };
  if (Date.now() > record.expiresAt) {
    await localOtpStore.delete(email);
    return { ok: false, message: "OTP has expired. Please request a new OTP." };
  }
  if (String(record.otp).trim() !== String(otp).trim()) {
    return { ok: false, message: "Invalid OTP. Please check and try again." };
  }
  await localOtpStore.delete(email);
  return { ok: true };
};

module.exports = router;
