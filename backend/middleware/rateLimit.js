const rateLimit = require("express-rate-limit");

/**
 * Login/register throttling. Previously nothing on these routes was rate
 * limited at all - see IMPROVEMENT_ROADMAP.md "No rate limiting anywhere."
 * Keyed by IP (express-rate-limit's default), which is a coarse but
 * standard first line of defense against scripted brute-forcing.
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many attempts from this device. Please wait a few minutes and try again." },
});

/**
 * OTP send/verify and password-reset-code endpoints - the most brute-forceable
 * (6-digit codes) and the most damaging if abused (email delivery cost).
 *
 * Two layers, run in order:
 *  1. Per-IP, generous: stops one machine spraying many addresses, but does not
 *     lock out everyone behind a shared office/college/proxy address.
 *  2. Per-email, tight: stops brute-forcing one code or mail-bombing one inbox.
 *     Keyed by the address in the request, not the IP, so a proxy that hides the
 *     visitor IP can no longer make unrelated users share one small bucket.
 */
const prod = process.env.NODE_ENV === "production";
const WINDOW = 10 * 60 * 1000;
const emailOf = (req) => String((req.body && (req.body.email || req.body.identifier)) || "").trim().toLowerCase();
const tooMany = { message: "Too many OTP requests. Please wait a few minutes before trying again." };

const otpIpLimiter = rateLimit({
  windowMs: WINDOW,
  max: prod ? Number(process.env.OTP_RATE_LIMIT_IP || 120) : 100000,
  standardHeaders: true,
  legacyHeaders: false,
  // Behind a proxy with TRUST_PROXY unset every visitor looks like one IP, so a per-IP cap would
  // throttle all users together. Only apply it once the real visitor IP is known.
  skip: () => !process.env.TRUST_PROXY,
  validate: { trustProxy: false },
  message: tooMany,
});
const otpEmailLimiter = rateLimit({
  windowMs: WINDOW,
  max: prod ? Number(process.env.OTP_RATE_LIMIT_EMAIL || 12) : 100000,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => "e:" + emailOf(req),
  skip: (req) => !emailOf(req),
  validate: { ip: false },
  message: tooMany,
});
const otpLimiter = (req, res, next) => otpIpLimiter(req, res, (err) => (err ? next(err) : otpEmailLimiter(req, res, next)));

module.exports = { authLimiter, otpLimiter };
