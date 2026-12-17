# JWT Logout / Session Revocation - Implementation Patch

*Prepared 2026-12-15. Review, apply on a branch, run the unit tests, then verify on staging before merging. Nothing in the live auth files was changed to produce this - an auth change must be tested against a real DB, which can't be done from the assistant session that wrote this.*

## What this adds and why

Today the five **primary** account types (candidate, company head, academy head, staff, college) get a 30-day JWT with no way to revoke it before expiry - logout is client-side only, and a leaked token works for 30 days. (Delegated logins - company team `subId` and academy `coordinatorId` - are already re-checked live in `middleware/auth.js`, so they are not part of this patch.)

This adds a `tokenVersion` counter per account. A token carries the version it was signed with (`tv`); bumping the account's `tokenVersion` instantly invalidates every token issued before the bump. Two triggers bump it: **logout-all** and **password reset** (the high-value case - a reset should kill old sessions).

**Backward compatible:** existing tokens have no `tv` claim and are treated as legacy - accepted until they expire. Only newly issued tokens carry and enforce `tv`. No one is logged out by deploying this.

---

## 1. Models - add the field (safe, non-breaking)

Add this one line to each of the five schemas: `Candidate.js`, `Company.js`, `Academy.js`, `Staff.js`, `College.js`.

```js
    // Bumped on logout-all and password reset to revoke every token issued before the bump. See middleware/auth.js tokenVersionOk().
    tokenVersion: { type: Number, default: 0 },
```

A defaulted field is backward compatible: existing documents read back as `tokenVersion: 0`, which matches the `tv: 0` that new tokens start with.

---

## 2. middleware/auth.js

### 2a. Sign the version into the token

Replace `signToken`:

```js
function signToken(id, role = "candidate", tokenVersion = 0) {
  return jwt.sign({ id, role, tv: tokenVersion }, JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "30d",
  });
}
```

(Leave `signCompanyUserToken` and `signAcademyCoordinatorToken` as they are - those logins are already live-revoked by the `active`/`status` checks.)

### 2b. Add the shared check helper (near the top, after JWT_SECRET)

```js
/**
 * True if the token's version still matches the account's current tokenVersion.
 * Legacy tokens (signed before this feature, no `tv` claim) are accepted until
 * they expire - that's the backward-compatible path. Only tokens carrying a
 * numeric `tv` incur the extra findById lookup.
 */
async function tokenVersionOk(decoded, Model) {
  if (typeof decoded.tv !== "number") return true; // legacy token
  const doc = await Model.findById(decoded.id).select("tokenVersion").lean();
  if (!doc) return false;
  return (doc.tokenVersion || 0) === decoded.tv;
}
```

### 2c. Enforce it in each primary requireXAuth

In `requireAuth` (candidate), after `req.candidateId = decoded.id;` and before `next();`:

```js
    const Candidate = require("../models/Candidate");
    if (!(await tokenVersionOk(decoded, Candidate))) {
      return res.status(401).json({ message: "Your session has ended. Please log in again." });
    }
```

Do the same in each of the others, using the right model and id, placed after the role check and before `next()`:

- `requireCompanyAuth` -> `Company` on `decoded.id`. **Only for head logins** - skip when `decoded.subId` is present (those are already live-checked just below). i.e. `if (!decoded.subId && !(await tokenVersionOk(decoded, Company))) return res.status(401)...`
- `requireAcademyAuth` -> `Academy` on `decoded.id`, and skip when `decoded.coordinatorId` is present.
- `requireStaffAuth` -> `Staff`. It already does `Staff.findById(decoded.id)` for name/role; add `tokenVersion` to that `.select(...)` and compare inline instead of a second lookup: `if (typeof decoded.tv === "number" && (staff?.tokenVersion || 0) !== decoded.tv) return res.status(401)...`
- `requireCollegeAuth` -> `College` on `decoded.id`.

Cost: one indexed `findById` per request, and only for tokens that carry `tv` (new ones). `_id` is always indexed, so this is a light lookup; staff/company-sub/academy-coordinator already do one.

---

## 3. Pass the version at every login (token issuance)

At each `signToken(...)` login call site, pass the loaded account's `tokenVersion`. Make sure the account doc was loaded with `tokenVersion` (routes that load the full doc already have it; if a route uses `.select(...)`, add `tokenVersion`).

| File | Lines (approx) | Change |
|---|---|---|
| `routes/auth.js` | 149, 190, 232, 282, 315 | `signToken(candidate._id, "candidate", candidate.tokenVersion || 0)` |
| `routes/companyAuth.js` | 110, 161, 185, 304 | `signToken(company._id, "company", company.tokenVersion || 0)` |
| `routes/academy.js` | 697, 777, 833, 873 | `signToken(academy._id, "academy", academy.tokenVersion || 0)` |
| `routes/staff.js` | 131, 168 | `signToken(staff._id, "staff", staff.tokenVersion || 0)` |
| `routes/college.js` | 114, 163 | `signToken(college._id / newCollege._id, "college", <doc>.tokenVersion || 0)` |

(The `signCompanyUserToken` call at `companyAuth.js:151` and the `signAcademyCoordinatorToken` calls are left unchanged.)

---

## 4. Logout-all endpoints (the revoke trigger)

A normal single-device logout is just the client discarding its token - no server change needed. These endpoints are "log out of **all** devices / revoke sessions", which is what `tokenVersion` is for.

Add one per portal router, guarded by that portal's auth middleware so the caller's id is known:

```js
// routes/auth.js (candidate)
router.post("/logout-all", requireAuth, async (req, res) => {
  await Candidate.findByIdAndUpdate(req.candidateId, { $inc: { tokenVersion: 1 } });
  res.json({ message: "Signed out of all devices." });
});
```

Analogous: `companyAuth.js` (`requireCompanyAuth` -> `req.companyId`, head only), `academy.js` (`requireAcademyAuth` -> `req.academyId`), `staff.js` (`requireStaffAuth` -> `req.staffId`), `college.js` (`requireCollegeAuth` -> `req.collegeId`). Import the model in each router if not already imported.

---

## 5. Password reset - bump on reset (highest-value case)

In each password-reset handler, after the new password is saved, bump the version so old sessions die with the old password:

- `routes/auth.js` `reset-password` (~line 372): after saving, `candidate.tokenVersion = (candidate.tokenVersion || 0) + 1;` before/at the final `save()` (or a `$inc` update).
- `routes/companyAuth.js` `reset-password` (~line 206 area): same on the company doc.
- Any other portal reset handler: same.

---

## 6. Unit tests (add tests/tokenVersion.test.js)

These exercise the version-check logic with a mocked model - matching how the existing suite mocks models, so `npm test` runs them offline.

```js
process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";
const jwt = require("jsonwebtoken");

// Pull the helper out of middleware/auth.js by exporting it there:
//   module.exports = { ...existing, tokenVersionOk };
const { tokenVersionOk } = require("../middleware/auth");

const modelReturning = (doc) => ({
  findById: () => ({ select: () => ({ lean: async () => doc }) }),
});

describe("tokenVersionOk", () => {
  test("legacy token with no tv is accepted", async () => {
    expect(await tokenVersionOk({ id: "a" }, modelReturning({ tokenVersion: 5 }))).toBe(true);
  });
  test("matching version is accepted", async () => {
    expect(await tokenVersionOk({ id: "a", tv: 2 }, modelReturning({ tokenVersion: 2 }))).toBe(true);
  });
  test("stale version (after a bump) is rejected", async () => {
    expect(await tokenVersionOk({ id: "a", tv: 1 }, modelReturning({ tokenVersion: 2 }))).toBe(false);
  });
  test("tv 0 against a default-0 account is accepted", async () => {
    expect(await tokenVersionOk({ id: "a", tv: 0 }, modelReturning({ tokenVersion: 0 }))).toBe(true);
  });
  test("missing account is rejected", async () => {
    expect(await tokenVersionOk({ id: "a", tv: 0 }, modelReturning(null))).toBe(false);
  });
});
```

(Export `tokenVersionOk` from `middleware/auth.js` for the test.)

---

## 7. Staging verification checklist (must pass before merge)

1. Deploy to staging. Confirm existing users stay logged in (legacy tokens still accepted) - **no mass logout**.
2. Log in fresh as each of the five types; decode the JWT and confirm it now carries `tv`.
3. With a fresh token, hit a protected route for each portal - works.
4. Call `logout-all` for one account, then reuse its old token -> expect 401 "session has ended". Log in again -> works.
5. Run a password reset, then reuse a token issued before the reset -> expect 401. New login -> works.
6. Confirm delegated logins are unaffected: a company team login and an academy coordinator still work and are still cut off by disabling them (existing behavior).
7. Sanity-check latency on a high-traffic authenticated route - the added `findById` is on `_id`, so overhead should be negligible; confirm.
8. `npm test` green, including the new file.

---

## Rollback

If anything misbehaves: revert the `middleware/auth.js` enforcement block (step 2c). Tokens keep working; the `tokenVersion` fields and endpoints are harmless if unused. The model field can stay.
