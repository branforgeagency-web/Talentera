# Talentera: Current-State Audit and What's Left

*Re-audit — December 15, 2026. Supersedes the August 21, 2026 roadmap, which is now badly out of date: nearly every item it listed has since been implemented. Verified by reading the current `backend` (Express/Mongoose) and `frontend` (React/Vite) code directly — routes, models, middleware, utils, and both `package.json` files.*

## Why this rewrite

The previous version of this file described a system that no longer exists. It listed live security bugs (CORS, OTP-in-logs), a total absence of tests/CI, and "exactly one database index" — all of which have been fixed since August. Left in place, it actively misleads: it nearly caused a "fix" pass to re-apply changes already in the code. Treat the status below as the real baseline.

---

## 1. Done since the August audit (verified in code)

These were open in August and are now implemented — do **not** re-do them:

- **CORS** — `server.js` now rejects non-whitelisted origins (`callback(new Error(...))`), with an env-driven whitelist, LAN/localhost allowances, and gated preview origins. The old "allow every origin" bug is gone.
- **helmet** — installed and configured (`server.js`), with `crossOriginResourcePolicy` tuned for the frontend.
- **Rate limiting** — `middleware/security.js` `apiLimiter` (per-login-token + per-IP) on all `/api`, plus `middleware/rateLimit.js` `authLimiter` / `otpLimiter` on login, OTP send/verify, forgot-password and reset.
- **OTP logging** — real codes are logged only outside production (`routes/otp.js` `logOtpForDev`), and `devOtp` is returned only when `NODE_ENV !== "production"`.
- **Upload type-checking** — `middleware/upload.js` enforces a per-field MIME allowlist via `fileFilter`, alongside the size cap.
- **Candidate forgot/reset password** — present in `routes/auth.js` (`forgot-password` / `reset-password`).
- **Candidate notifications** — `utils/hiringFlow.js` `notifyCandidate` is wired throughout the pipeline (in-app + email) for stage changes, interviews, and offers.
- **Database indexes** — ~30 index declarations across the models, including `Application`'s `companyId + createdAt` and `candidateId` (August claimed only one existed).
- **Automated tests + CI** — a full `backend/tests/` suite (Jest) and `.github/workflows/ci.yml` now exist.
- **Structured logging** — `utils/logger.js` uses winston (JSON lines in production, colorized in dev), replacing raw `console.*`.
- **Candidate job search/filter** — `frontend/src/pages/Jobs.jsx` + `utils/jobFilters.js` provide search/filter state (August said there was none).
- **`.env.example`** — now present in `backend/`.
- **Dead code** — `utils/aiInterviewConversation.js` has been removed.

## 2. The hiring flow — production-grade, nothing broken

Reviewed end to end (`routes/hiring.js`, `routes/panelAccess.js`, `utils/hiringFlow.js`, `models/HiringSetup.js`, `models/CompanyUser.js`). It is correct and well-guarded:

- **Flow:** applicants -> exam (auto-scored + cutoff gate) -> technical round (specialty panels, keyword routing + floater + capacity) -> HR round -> management approval -> offer release. Round order, cutoffs, durations and workflow are configurable company-wide and per job (`jobConfigs`).
- **Role separation is enforced, not cosmetic.** Panel members (`role: panel_member`) can only see their allocated interviews and submit scores + a recommendation; they never decide. `canAdmin` gates final selection and offer release to the head/branch admin (or a designated backup admin). Recruiters allocate and schedule but cannot approve.
- **Offer release is a deliberate two-step gate.** `approval/select` records the admin's final selection; `approval/bulk` (action=approve) releases offers only for selected candidates and is blocked until selection is done ("Approve the final selection first..."). BGV must be cleared; joining date and offered CTC are validated before any letter goes out.
- **HR proposes, management decides the number.** HR records current/expected CTC and recommends; the admin sets the offered CTC. When a panel member submits the HR scorecard, those marks are locked against admin overwrite.
- **Audit trail** on every action (`H.audit`).

No code change is warranted here. The remaining improvements for this area are operational, not code: (a) set `isBackupAdmin` on at least one recruiter per branch so approvals/offers don't stall when the head admin is away; (b) standardise on one scorecard mode per role so panel recommendations are comparable.

## 3. Genuinely still open (verified today)

Ordered by risk/compliance first. Each names its file and its blast radius, because several touch auth or sensitive data and must not be changed casually.

- **Aadhaar encryption at rest - NOT a gap (corrected Dec 15).** The August roadmap listed this, and an earlier version of this rewrite repeated it, but reading the code shows there is no raw Aadhaar number stored at rest to encrypt. `routes/aadhaar.js` only ever persists the *masked* value ("XXXX XXXX 1234") and a transaction id to `candidate.stage1`; the full 12-digit number lives only transiently in `aadhaarService.js`'s in-memory map during the OTP flow and is never written to the DB. `utils/encryption.js` is deliberately left unwired (see its header): encrypting the masked value would protect nothing and would break every call site that reads it for display. No action needed unless a raw-number field is ever added - that is the only scenario the helper is for.
- **JWT revocation on logout - partial today; full version is a risky cross-cutting change.** Already present: company team logins (`subId`) and academy branch coordinators (`coordinatorId`) are re-checked against the DB on every request (`middleware/auth.js`), so disabling one of those delegated logins cuts access immediately. Missing: the five *primary* account types (candidate, company head, academy head, staff, college) have no logout/compromise revocation - their 30-day token stays valid until expiry. Implementing it means a `tokenVersion` on five models, threading it through `signToken`/`signCompanyUserToken`/etc., a new per-request DB lookup on paths that currently do none (latency/load cost), and a logout endpoint per portal, plus bumping the version on password reset. Backward-compatible approach: tokens with no `tv` claim keep working until expiry; only new tokens carry and enforce it. Blast radius is all six auth paths and must be tested against a live DB/staging before shipping (not doable from this session), because an error locks out an entire user class. Treat as a deliberate, reviewed change, not a one-pass edit.
- **No error monitoring.** No Sentry (or equivalent) wired into `server.js`'s central error handler. The handler is the natural single integration point. Low risk, high operational value.
- **Reports tab has no charts.** No charting library in `frontend/package.json` (no Recharts/Chart.js/D3), so pipeline metrics render as raw numbers. A lightweight Recharts setup on the admin/ops reports view (funnel per stage, drop-off, time-to-offer) is the highest-value pure-feature addition for visibility.
- **`loadApps` is unbounded at scale.** `routes/hiring.js` `loadApps` loads and populates *every* application for a company with no limit. This is not the "silent truncation" the old audit feared (nothing is cut off) — it is a memory/performance concern as a company passes a few thousand applications. Do NOT naively paginate it: the pipeline board's funnel counts, auto-allocation, and bulk operations all depend on the full set. The right fix is a separate lightweight aggregation/count query for the board and paginated fetches only for the detailed lists — a deliberate refactor, not a one-liner.
- **Billing / plans / subscriptions** remain unbuilt — no payment integration, plan tiers, or seat limits anywhere. A from-scratch project when the business model needs it (Razorpay vs Stripe given the India focus; seat- vs usage-based).
- **Academy portal** was not deeply reviewed in this pass; flag if a dedicated audit is wanted.

## 4. Suggested sequence

1. **Security hardening (deliberate, tested):** full JWT revocation for the primary account types - a reviewed change tested on staging first (see section 3), not a rushed edit. (Aadhaar encryption was removed from this list: there is no raw Aadhaar at rest - see section 3.)
2. **Next:** wire an error monitor into the central handler (small, high-leverage), then add Recharts to the reports tab.
3. **Before the next scale-up:** the `loadApps` board-vs-list refactor.
4. **When the business model needs it:** the billing/subscription build.

---

*Found by reading the current code on 2026-12-15: `backend/server.js`, `routes/{hiring,panelAccess,auth,otp,companyAuth}.js`, `middleware/{security,rateLimit,upload,auth}.js`, `utils/{hiringFlow,encryption,logger,companyAccess}.js`, `models/{HiringSetup,CompanyUser,InterviewPipeline,Application,Candidate}.js`, and both `package.json` files. Static-analysis-certain for the security/flow findings; the Aadhaar and JWT gaps were confirmed by the absence of any wiring (grep), which is worth a quick manual double-check before acting.*
