const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const connectDB = require("./config/db");
const logger = require("./utils/logger");

const authRoutes = require("./routes/auth");
const candidateRoutes = require("./routes/candidate");
const publicRoutes = require("./routes/public");
const academyRoutes = require("./routes/academy");
const staffRoutes = require("./routes/staff");
const companyAuthRoutes = require("./routes/companyAuth");
const companyRoutes = require("./routes/company");
const otpRoutes = require("./routes/otp");
const aadhaarRoutes = require("./routes/aadhaar");
const vapiInterviewRoutes = require("./routes/vapiInterview");
const collegeRoutes = require("./routes/college");
const { initMembershipRenewalScheduler } = require("./utils/membershipRenewalReminder");
const { initCandidateEngagementScheduler } = require("./utils/candidateEngagement");
const { initHiringReminderScheduler } = require("./utils/hiringReminders");
const { initExperienceScheduler } = require("./utils/experienceTracker");
const { initChapterNotifier } = require("./utils/chapterNotify");

const security = require("./middleware/security");

const app = express();
if (process.env.TRUST_PROXY) {
  const tp = process.env.TRUST_PROXY;
  app.set("trust proxy", /^\d+$/.test(tp) ? Number(tp) : tp === "true" ? true : tp);
}

connectDB();

const defaultOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5174",
  "http://localhost:5175",
  "http://127.0.0.1:5175",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  "https://talentera.in",
  "https://www.talentera.in",
];
// APP_URL / FRONTEND_URL are listed as configured: appUrl() skips a retired address for links, but that site may still call the API
const envOrigins = [...(process.env.CLIENT_ORIGINS || "").split(","), process.env.APP_URL || "", process.env.FRONTEND_URL || ""].map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean);
const appOrigin = require("./utils/appUrl").appUrl();
const allowedOrigins = Array.from(new Set([...defaultOrigins, ...envOrigins, appOrigin]));

app.use(
  helmet({
    // This is a JSON API, not an HTML-serving app - a default CSP has no
    // useful page to protect here and mainly just risks breaking the
    // /uploads static file responses (videos/resumes) for no benefit.
    contentSecurityPolicy: false,
    // Uploaded files (resume assets, interview videos) are fetched
    // cross-origin by the frontend - helmet's default
    // crossOriginResourcePolicy: "same-origin" would otherwise block that.
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

app.use(
  cors({
    origin: function (origin, callback) {
      // No Origin header at all (curl, mobile apps, Postman, server-to-server)
      if (!origin) return callback(null, true);

      // In development or test mode, allow any localhost port or private local network IP
      const isDev = process.env.NODE_ENV !== "production";
      if (isDev) {
        if (
          /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
          /^https?:\/\/192\.168\.\d+\.\d+(:\d+)?$/.test(origin) ||
          /^https?:\/\/10\.\d+\.\d+\.\d+(:\d+)?$/.test(origin)
        ) {
          return callback(null, true);
        }
      }

      if (
        allowedOrigins.includes(origin) ||
        (security.previewOriginsAllowed() && (/\.vercel\.app$/.test(origin) || /\.amplifyapp\.com$/.test(origin)))
      ) {
        return callback(null, true);
      }

      logger.warn(`[CORS BLOCKED] Origin '${origin}' is not in allowed origins.`);
      return callback(new Error("Not allowed by CORS for this origin."));
    },
    credentials: true,
  })
);
// Smaller responses for candidates on slow connections (the AWS load balancer does not compress for us).
// Live streams (interview voice replies, academy activity) are left alone: compressing would hold the text back.
try {
  const compression = require("compression");
  app.use(compression({ filter: (req, res) => !/event-stream/i.test(String(res.getHeader("Content-Type") || "")) && compression.filter(req, res) }));
} catch (_) { /* package not installed */ }
app.use(express.json({ limit: "100mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.use(security.stripMongoOperators);
app.use("/api", security.apiLimiter);

// Serve uploaded files (resume assets, videos) - replaces Firebase Storage public URLs
app.use("/uploads", express.static(path.join(__dirname, "uploads"), { setHeaders: security.uploadsHeaders, dotfiles: "deny", index: false }));

app.use("/api/auth", authRoutes);
// Batch hiring flow (exam -> technical -> HR -> approval -> offers). Mounted before the broader
// /api/candidate and /api/company routers so these paths are matched first.
const hiringFlow = require("./routes/hiring");
app.use("/api/candidate/hiring", hiringFlow.candidateRouter);
app.use("/api/company/hiring", require("./routes/panelAccess"));
app.use("/api/company/hiring", hiringFlow.companyRouter);
app.use("/api/hiring-public", hiringFlow.publicRouter);
app.use("/api/candidate", candidateRoutes);
app.use("/api/public", publicRoutes);
app.use("/api/academy", academyRoutes);
app.use("/api/staff/enquiries", require("./routes/staffEnquiries"));
app.use("/api/staff/company-drafts", require("./routes/companyProfileDraft").staffRouter);
app.use("/api/staff", staffRoutes);
app.use("/api/company/auth", companyAuthRoutes);
app.use("/api/company/team", require("./routes/companyTeam"));
app.use("/api/company/roles", require("./routes/companyRoles"));
app.use("/api/company/finance", require("./routes/companyFinance"));
app.use("/api/company/integrations", require("./routes/companyIntegrations"));
app.use("/api/company/profile-review", require("./routes/companyProfileDraft").companyRouter);
app.use("/api/company", companyRoutes);
app.use("/api/otp", otpRoutes);
app.use("/api/aadhaar", aadhaarRoutes);
// Not behind requireAuth - Vapi calls this server-to-server; see
// routes/vapiInterview.js for how it authenticates the candidate instead.
app.use("/api/vapi", vapiInterviewRoutes);
app.use("/api/college", collegeRoutes);
app.use("/api/support", require("./routes/support"));

const { isGcpConfigured } = require("./config/gcpStorage");

app.get("/api/health", (_req, res) => {
  const gcpActive = isGcpConfigured();
  const dbUp = require("mongoose").connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({
    status: dbUp ? "ok" : "degraded",
    db: dbUp ? "up" : "down",
    storage: gcpActive ? "gcp" : "local",
    gcpBucket: process.env.GCP_STORAGE_BUCKET || null,
  });
});

// Central error handler (multer file-size errors, CORS rejection, bad JSON). No internal text in production 5xx replies.
app.use(security.errorHandler(logger));

const PORT = process.env.PORT || 5000;
security.startupChecks();
const server = app.listen(PORT, () => {
  logger.info(`Talentera API running on port ${PORT}`);
  if (isGcpConfigured()) {
    logger.info(`[GCP STORAGE] Connected: Bucket '${process.env.GCP_STORAGE_BUCKET}'`);
  } else {
    logger.warn(`[GCP STORAGE] Not configured. Video uploads will use local disk storage.`);
  }

  // Background jobs (reminder emails etc.). If you ever run more than one API instance, set
  // RUN_SCHEDULERS=false on all but one so candidates are not emailed twice.
  if (String(process.env.RUN_SCHEDULERS || "true").toLowerCase() !== "false") {
    // Initialize daily recurring AAPC membership 1-month renewal reminder service
    initMembershipRenewalScheduler();
    // Twice-weekly job / company / training / reminder updates by Email + WhatsApp
    initCandidateEngagementScheduler();
    // Interview / assessment / offer reminders, offer expiry and stuck-candidate nudges
    initHiringReminderScheduler();
    // Daily 6-month / 1-year / ... experience milestone notifications
    initExperienceScheduler();
    initChapterNotifier();
  } else {
    logger.info("[SCHEDULERS] Disabled on this instance (RUN_SCHEDULERS=false).");
  }
});
// Must be longer than the load balancer's idle timeout, so it never reuses a socket we just closed (set in deploy/aws/backend-stack.yml)
server.keepAliveTimeout = Number(process.env.KEEP_ALIVE_TIMEOUT_MS) || 65000;
server.headersTimeout = server.keepAliveTimeout + 1000;

// One bad request or stray promise must not take the whole API down for every other user.
process.on("unhandledRejection", (reason) => logger.error(`[unhandledRejection] ${reason && reason.stack ? reason.stack : reason}`));
process.on("uncaughtException", (err) => logger.error(`[uncaughtException] ${err && err.stack ? err.stack : err}`));

// Deploys/restarts: stop taking new connections, let in-flight requests finish, then exit.
let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`[shutdown] ${signal} received, finishing in-flight requests`);
  server.close(() => {
    require("mongoose").connection.close(false).finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 25000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
