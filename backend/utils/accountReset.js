// Shared "Forgot password" routes (email OTP) for the Academy, College and Staff logins.
// Candidate and Company have their own routes (routes/auth.js, routes/companyAuth.js) that use
// the same OTP store in utils/passwordReset.js: one-time code, 10 minutes, 5 tries.
const bcrypt = require("bcryptjs");
const { generateResetOtp, verifyAndConsumeResetOtp } = require("./passwordReset");
const { sendTransactionalEmail, wrapEmailTemplate } = require("./email");
const logger = require("./logger");
const K = require("./emailKit");

// findAccount(identifier) -> { email, name, setPassword(hash) -> Promise } | null
function mountResetRoutes(router, { accountType, label, limiter, findAccount }) {
  router.post("/forgot-password", limiter, async (req, res) => {
    const ident = String((req.body && (req.body.email || req.body.username)) || "").toLowerCase().trim();
    if (!ident) return res.status(400).json({ message: "Your registered email is required." });
    try {
      const account = await findAccount(ident);
      if (account && account.email) {
        const key = account.email.toLowerCase().trim();
        const otp = generateResetOtp(accountType, key);
        await sendTransactionalEmail({
          to: key,
          toName: account.name || undefined,
          subject: `Your Talentera ${label} password reset code`,
          html: wrapEmailTemplate(
            `Reset your ${label} password`,
            K.codeBody({ name: account.name, intro: `We received a request to reset your Talentera ${K.esc(label)} password. Use this code to set a new password.`, value: otp, onceOnly: true }),
            { preheader: "Your password reset code is valid for 10 minutes" }
          ),
        });
      }
      // Same answer whether or not the account exists.
      res.json({ success: true, message: "If an account exists for this email, a password reset code has been sent." });
    } catch (err) {
      logger.error(`${label} forgot-password error: ${err.message}`);
      res.status(500).json({ message: "Failed to process password reset request." });
    }
  });

  router.post("/reset-password", limiter, async (req, res) => {
    const ident = String((req.body && (req.body.email || req.body.username)) || "").toLowerCase().trim();
    const { otp, newPassword } = req.body || {};
    if (!ident || !otp || !newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ message: "Email, reset code, and a new password (min 6 characters) are required." });
    }
    try {
      const account = await findAccount(ident);
      if (!account || !account.email) return res.status(400).json({ message: "No password reset was requested for this account, or the code has expired." });
      const check = verifyAndConsumeResetOtp(accountType, account.email.toLowerCase().trim(), otp);
      if (!check.ok) return res.status(400).json({ message: check.message });
      await account.setPassword(await bcrypt.hash(String(newPassword), 10));
      res.json({ success: true, message: "Password updated successfully. You can now log in with your new password." });
    } catch (err) {
      logger.error(`${label} reset-password error: ${err.message}`);
      res.status(500).json({ message: "Failed to reset password." });
    }
  });
}

module.exports = { mountResetRoutes };
