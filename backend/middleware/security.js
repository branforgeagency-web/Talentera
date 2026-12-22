/**
 * Site-wide safety layer (mounted from server.js).
 *  - stripMongoOperators: removes "$..." keys from body / query / params so a request cannot inject MongoDB operators ({"email": {"$ne": null}}).
 *  - apiLimiter: per-login request cap (keyed by the login token, never the shared proxy address) + a per-IP cap for anonymous callers
 *    only when TRUST_PROXY is configured, so users behind one proxy are not throttled together.
 *  - uploadsHeaders: files in /uploads can never be run as web pages or scripts from our own origin.
 *  - errorHandler: no internal error text or stack traces in server errors when running in production.
 *  - corsOrigin: preview-site wildcards only outside production unless explicitly enabled.
 */
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");

function cleanKeys(obj, depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 12) return obj;
  if (Array.isArray(obj)) { obj.forEach((x) => cleanKeys(x, depth + 1)); return obj; }
  for (const k of Object.keys(obj)) {
    if (k.startsWith("$") || k === "__proto__" || k === "constructor" || k === "prototype") { delete obj[k]; continue; }
    cleanKeys(obj[k], depth + 1);
  }
  return obj;
}
function stripMongoOperators(req, _res, next) {
  try { cleanKeys(req.body); cleanKeys(req.query); cleanKeys(req.params); } catch (e) { /* never block a request on clean-up */ }
  next();
}

const tokenKey = (req) => {
  const h = String(req.headers.authorization || "");
  return h.startsWith("Bearer ") && h.length > 20 ? "t:" + crypto.createHash("sha256").update(h.slice(7)).digest("hex").slice(0, 24) : null;
};
const proxyConfigured = () => Boolean(process.env.TRUST_PROXY);
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: (req) => (tokenKey(req) ? Number(process.env.API_RATE_LIMIT_AUTH || 600) : Number(process.env.API_RATE_LIMIT_ANON || 240)),
  keyGenerator: (req) => tokenKey(req) || req.ip,
  skip: (req) => req.path === "/health" || req.path === "/api/health" || (!tokenKey(req) && !proxyConfigured()),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false, trustProxy: false },
  message: { message: "Too many requests. Please slow down and try again in a minute." },
});

const RISKY_EXT = /\.(html?|xhtml|svg|xml|js|mjs|php|exe|sh|bat)$/i;
function uploadsHeaders(res, filePath) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'; media-src 'self'; img-src 'self'");
  if (RISKY_EXT.test(filePath)) {
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Disposition", "attachment");
  }
}

function errorHandler(logger) {
  return (err, req, res, _next) => {
    logger.error(`${req.method} ${req.originalUrl} - ${err && err.message}`, { stack: err && err.stack });
    if (err && err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: "Uploaded video file is too large. Maximum allowed size is 100 MB.", error: "LIMIT_FILE_SIZE" });
    }
    if (err && /Not allowed by CORS/i.test(err.message || "")) return res.status(403).json({ message: "This origin is not allowed." });
    if (err && (err.type === "entity.parse.failed" || err.type === "entity.too.large")) return res.status(err.status || 400).json({ message: err.type === "entity.too.large" ? "The request is too large." : "The request could not be read." });
    const status = Number(err && err.status) >= 400 && Number(err.status) < 600 ? Number(err.status) : 500;
    const prod = process.env.NODE_ENV === "production";
    res.status(status).json({ message: prod && status >= 500 ? "Something went wrong. Please try again." : (err && err.message) || "Server error." });
  };
}

function previewOriginsAllowed() {
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_PREVIEW_ORIGINS === "true";
}

function startupChecks(log = console.warn) {
  const prod = process.env.NODE_ENV === "production";
  if (!prod) log("[security] NODE_ENV is not 'production': OTPs are returned in API responses and dev shortcuts are active. Set NODE_ENV=production on the live server.");
  if (prod && process.env.DEMO_LOGIN !== "false") log("[security] Demo logins are on in production: anyone can enter every dashboard, including staff, without a password. Set DEMO_LOGIN=false before real people use the site.");
  if (prod && process.env.ACADEMY_STRICT_UPLOAD !== "true") log("[config] ACADEMY_STRICT_UPLOAD is not set: academies can add students without an Aadhaar number or email.");
  if (process.env.ALLOW_DEMO_AUTH === "true") log("[security] ALLOW_DEMO_AUTH is on: demo_* tokens are accepted. Never enable this on a production server.");
  if (String(process.env.JWT_SECRET || "").length < 32) log("[security] JWT_SECRET is shorter than 32 characters. Use a long random value.");
  if (prod && !process.env.TRUST_PROXY) log("[security] TRUST_PROXY is not set: if the API runs behind a load balancer, set it (e.g. TRUST_PROXY=1) so per-IP limits use the real visitor address.");
  if (prod && !process.env.GCP_STORAGE_BUCKET) log("[security] GCP_STORAGE_BUCKET is not set: uploaded resumes and videos are kept on the server's own disk and are lost when the host restarts or redeploys. Configure cloud storage before going live.");
  if (prod && !process.env.MONGO_URI) log("[security] MONGO_URI is not set.");
  if (prod && !(process.env.BREVO_API_KEY || process.env.BREVO_KEY)) log("[security] No Brevo e-mail key found: OTP and hiring e-mails will not be delivered.");
  if (prod && process.env.CLIENT_ORIGINS === undefined && !process.env.APP_URL && !process.env.FRONTEND_URL) log("[security] CLIENT_ORIGINS / app URL is not set: only the default talentera.in origins can call this API.");
  if (prod && process.env.ALLOW_PREVIEW_ORIGINS === "true") log("[security] ALLOW_PREVIEW_ORIGINS is on: any *.vercel.app / *.amplifyapp.com site can call this API.");
}

module.exports = { stripMongoOperators, apiLimiter, uploadsHeaders, errorHandler, previewOriginsAllowed, startupChecks, cleanKeys };
