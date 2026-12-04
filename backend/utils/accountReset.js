// Shared "Forgot password" routes (email OTP) for the Academy, College and Staff logins.
// Candidate and Company have their own routes (routes/auth.js, routes/companyAuth.js) that use
// the same OTP store in utils/passwordReset.js: one-time code, 10 minutes, 5 tries.
const bcrypt = require("bcryptjs");
const { generateResetOtp, verifyAndConsumeResetOtp } = require("./passwordReset");
const { sendTransactionalEmail, wrapEmailTemplate } = require("./email");
const logger = require("./logger");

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
            `<p style="color: #475569; font-size: 15px; line-height: 1.5;">Use the following 6-digit code to reset your Talentera ${label} password. It expires in 10 minutes and can be used once.</p>
             <div style="background: #0A1F3D; color: #E5A82E; padding: 18px; text-align: center; border-radius: 10px; font-size: 32px; font-weight: bold; letter-spacing: 6px; margin: 24px 0;">${otp}</div>
             <p style="color: #64748B; font-size: 13px; margin-bottom: 0;">If you did not request this, you can safely ignore this email. Your password will not change.</p>`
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
