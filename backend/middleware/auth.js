const jwt = require("jsonwebtoken");

/**
 * All tokens (candidate/company/academy/staff) are signed and verified with
 * this single secret, distinguished only by their `role` claim - so a leaked
 * or guessable secret compromises every account type at once, including
 * staff/admin. There used to be a hardcoded fallback
 * ("talentera_jwt_secret_dev_key_2026") used whenever JWT_SECRET was unset,
 * which meant a misconfigured deploy would silently accept a
 * publicly-known secret and let anyone forge valid tokens for any role.
 * We fail loudly at startup instead: every route file requires this module
 * before server.js calls app.listen(), so throwing here stops the process
 * before it ever accepts a request.
 */
// Demo logins / unauthenticated fallbacks exist for local demos only. They are OFF unless ALLOW_DEMO_AUTH=true is set explicitly
// (never set it on a production server: anyone could otherwise sign in as a demo candidate, company, academy, college or staff user).
const demoAuthOn = () => process.env.ALLOW_DEMO_AUTH === "true" && process.env.NODE_ENV !== "production";

// One-click demo logins (candidate, company, academy, college, staff): on everywhere while the portal is being tested, live site included.
// BEFORE REAL PEOPLE JOIN set DEMO_LOGIN=false on the live server: until then anyone can enter every dashboard without a password.
const demoLoginOn = () => process.env.DEMO_LOGIN !== "false";
// Registering without the email OTP is a separate matter: allowed while developing, never in production unless DEMO_LOGIN=true is set there.
const otpOptional = () => (process.env.DEMO_LOGIN === "true" ? true : process.env.DEMO_LOGIN === "false" ? false : process.env.NODE_ENV !== "production");
const demoLoginGate = (req, res, next) => (demoLoginOn() ? next() : res.status(403).json({ message: "Demo login is switched off." }));

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error(
    "JWT_SECRET environment variable is required but not set. " +
      "Set it in backend/.env (see backend/.env.example) before starting the server - " +
      "refusing to start with an insecure default secret."
  );
}

/**
 * Replaces Firebase Auth's client-side session persistence.
 * Expects: Authorization: Bearer <token>
 * On success attaches req.candidateId for downstream routes.
 *
 * Tokens carry a `role` claim ("candidate" | "company") so the same JWT
 * secret can serve two separate account types without them being able to
 * use each other's routes. Tokens signed before the `role` claim existed
 * have no `role` at all - those are treated as candidate tokens for
 * backward compatibility.
 */
async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    if (demoAuthOn()) {
      try {
        const Candidate = require("../models/Candidate");
        let candidate = await Candidate.findOne({ email: "demo.candidate@talentera.in" });
        if (!candidate) candidate = await Candidate.findOne();
        if (candidate) {
          req.candidateId = candidate._id;
          return next();
        }
      } catch (_err) {
        // Fallback candidate lookup failed; proceed to 401
      }
    }
    return res.status(401).json({ message: "No auth token provided." });
  }

  if (demoAuthOn() && (token === "demo_candidate_token_12345" || token.startsWith("demo_candidate_"))) {
    try {
      const Candidate = require("../models/Candidate");
      let candidate = await Candidate.findOne({ email: "demo.candidate@talentera.in" });
      if (!candidate) {
        candidate = await Candidate.create({
          email: "demo.candidate@talentera.in",
          fullName: "Ananya Sharma",
          mobile: "+91 9876543210",
        });
      }
      req.candidateId = candidate._id;
      return next();
    } catch (err) {
      return res.status(401).json({ message: "Invalid or expired token." });
    }
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (decoded.role && decoded.role !== "candidate") {
      return res.status(401).json({ message: "Invalid or expired token." });
    }
    req.candidateId = decoded.id;
    next();
  } catch (err) {
    if (demoAuthOn()) {
      try {
        const Candidate = require("../models/Candidate");
        let candidate = await Candidate.findOne({ email: "demo.candidate@talentera.in" });
        if (!candidate) candidate = await Candidate.findOne();
        if (candidate) {
          req.candidateId = candidate._id;
          return next();
        }
      } catch (_err) {
        // Fallback candidate lookup failed; proceed to 401
      }
    }
    return res.status(401).json({ message: "Invalid or expired token." });
  }
}

// Same idea as requireAuth, but for Company accounts - attaches req.companyId.
async function requireCompanyAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: "No auth token provided." });
  }

  if (demoAuthOn() && (token === "demo_company_token_12345" || token.startsWith("demo_company_"))) {
    try {
      const Company = require("../models/Company");
      let company = await Company.findOne({ email: "demo.employer@talentera.in" });
      if (!company) {
        company = await Company.create({
          email: "demo.employer@talentera.in",
          contactName: "Rohan Varma (Demo Recruiter)",
          companyName: "Access RCM Solutions (Demo)",
          mobile: "+91 98765 00000",
        });
      }
      req.companyId = company._id;
      return next();
    } catch (err) {
      return res.status(401).json({ message: "Invalid or expired token." });
    }
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (decoded.role !== "company") {
      return res.status(401).json({ message: "Invalid or expired token." });
    }
    req.companyId = decoded.id;
    // Team (sub-admin) logins: checked live so removing/disabling a login cuts access at once.
    if (decoded.subId) {
      const CompanyUser = require("../models/CompanyUser");
      const sub = await CompanyUser.findById(decoded.subId).lean();
      if (!sub || !sub.active || String(sub.companyId) !== String(decoded.id)) {
        return res.status(401).json({ message: "This login has been disabled or removed by your company admin." });
      }
      req.companyUser = sub;
      // Panel members only reach their own interview screens (routes/panelAccess.js) and their session check.
      if (sub.role === "panel_member") {
        const url = String(req.originalUrl || "").split("?")[0];
        if (!/^\/api\/company\/(auth\/me|hiring\/panel\/)/.test(url)) {
          return res.status(403).json({ message: "Panel member logins can only open their assigned interviews." });
        }
      }
      // HR executives only reach the HR-round screens: their own candidates, the HR forms and the offer steps.
      if (sub.role === "hr_member") {
        const url = String(req.originalUrl || "").split("?")[0];
        const ok = /^\/api\/company\/(auth\/me|hiring\/(overview|hr-desk\/|hr\/question-bank|offer-template(\/preview)?|applications\/[a-f0-9]{24}\/(hr-schedule|interview-timer|hr-questions|hr-submit|bgv|resume|education-docs|audit|offer\/(edit|submit|send)|offer-letter(-preview)?|relieving|joining)))/i.test(url);
        if (!ok) return res.status(403).json({ message: "HR logins can only open the HR round and their offers." });
      }
      // Read-only logins can look but not change anything.
      if (sub.role === "viewer" && !Array.isArray(sub.accessList) && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        return res.status(403).json({ message: "Your login is view-only. Ask your head admin for edit access." });
      }
      // Training Manager, Technical and Finance logins (and custom roles) only reach what their access level allows.
      const blocked = await require("../utils/companyGate").gateProblem(req);
      if (blocked) return res.status(403).json({ message: blocked });
      // Company profile / KYC / plan are for the head admin only.
      // (The HR Manager may change the scoring rubric: sections 6 and 7.)
      const rubric = sub.role === "hr_manager" && /^\/stage\/[67]$/.test(req.path);
      const headOnly = !rubric && /^\/(stage|verify-|billing)/.test(req.path) && !["GET", "HEAD", "OPTIONS"].includes(req.method);
      if (headOnly) {
        return res.status(403).json({ message: "Only the company head admin can change the company profile, KYC or plan." });
      }
    } else {
      const viewOnly = await require("../utils/companyAccess").headWriteProblem(req);
      if (viewOnly) return res.status(403).json({ code: "ADMIN_VIEW_ONLY", message: viewOnly });
    }
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token." });
  }
}

// Same idea as requireAuth, but for Academy accounts - attaches req.academyId.
async function requireAcademyAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: "No auth token provided." });
  }

  if (demoAuthOn() && (token === "demo_academy_token_12345" || token.startsWith("demo_academy_"))) {
    try {
      const Academy = require("../models/Academy");
      let academy = await Academy.findOne({ email: "demo.academy@talentera.in" });
      if (!academy) {
        academy = await Academy.create({
          name: "Apex Healthcare Academy (Demo)",
          email: "demo.academy@talentera.in",
          contactName: "Dr. Rajesh Kumar",
          primaryAdmin: "Dr. Rajesh Kumar",
          phone: "+91 9765435676",
        });
      }
      req.academyId = academy._id;
      return next();
    } catch (err) {
      return res.status(401).json({ message: "Invalid or expired token." });
    }
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (decoded.role !== "academy") {
      return res.status(401).json({ message: "Invalid or expired academy token." });
    }
    req.academyId = decoded.id;
    if (decoded.coordinatorId) {
      try {
        const AcademyCoordinator = require("../models/AcademyCoordinator");
        const coordinator = await AcademyCoordinator.findById(decoded.coordinatorId).lean();
        if (!coordinator || coordinator.status !== "active" || String(coordinator.academyId) !== String(decoded.id)) {
          return res.status(401).json({ message: "Your branch coordinator login is disabled or invalid." });
        }
        req.coordinator = coordinator;
        req.isBranchCoordinator = true;
        req.branchName = coordinator.branchName;
        req.branchCity = coordinator.branchCity;
      } catch (cErr) {
        return res.status(401).json({ message: "Error verifying branch coordinator account." });
      }
    }
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token." });
  }
}

// Same idea as requireAuth, but for Staff/Admin accounts - attaches req.staffId.
async function requireStaffAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: "No auth token provided." });
  }

  if (demoAuthOn() && (token === "demo_staff_token_12345" || token.startsWith("demo_staff_"))) {
    try {
      const Staff = require("../models/Staff");
      let staff = await Staff.findOne({
        $or: [{ username: "anita.reddy@talentera.in" }, { email: "anita.reddy@talentera.in" }],
      });
      if (!staff) {
        staff = await Staff.create({
          username: "anita.reddy@talentera.in",
          email: "anita.reddy@talentera.in",
          name: "Anita Reddy",
          role: "Senior Operations Auditor",
        });
      }
      req.staffId = staff._id;
      req.staffName = staff.name || "";
      req.staffRole = staff.role || "";
      req.staffBadge = staff.badge || "";
      return next();
    } catch (err) {
      return res.status(401).json({ message: "Invalid or expired token." });
    }
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (decoded.role !== "staff") {
      return res.status(401).json({ message: "Invalid or expired staff token." });
    }
    req.staffId = decoded.id;
    // req.staffName/req.staffRole are read all over routes/staff.js (audit
    // log attribution, "verifiedBy"/"approvedBy" fields) but were never
    // actually set before this fix - every one of those always silently
    // wrote an empty string. Populated here from the real Staff record so
    // attribution is genuine, and the dashboard can show the real logged-in
    // staff member instead of a hardcoded name.
    try {
      const Staff = require("../models/Staff");
      const staff = await Staff.findById(decoded.id).select("name role badge").lean();
      req.staffName = staff?.name || "";
      req.staffRole = staff?.role || "";
      req.staffBadge = staff?.badge || "";
    } catch (lookupErr) {
      // Attribution is best-effort - don't fail the whole request just
      // because the name lookup hiccuped.
      req.staffName = "";
      req.staffRole = "";
      req.staffBadge = "";
    }
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token." });
  }
}

// Same idea as requireAuth, but for College accounts - attaches req.collegeId.
async function requireCollegeAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: "No auth token provided." });
  }

  if (demoAuthOn() && (token === "demo_college_token_12345" || token.startsWith("demo_college_"))) {
    try {
      const College = require("../models/College");
      let college = await College.findOne({ placementOfficerEmail: "placement@demo-college.edu.in" });
      if (!college) {
        college = await College.create({
          name: "PSG Institute of Technology & Allied Health Sciences",
          city: "Coimbatore",
          state: "Tamil Nadu",
          placementOfficerName: "Prof. S. Ranganathan",
          placementOfficerEmail: "placement@demo-college.edu.in",
          placementOfficerMobile: "+91 9443210987",
          passwordHash: "$2a$10$demoHashPlaceholderForLocalTestingOnly000",
          verificationStatus: "VERIFIED",
        });
      }
      req.collegeId = college._id;
      return next();
    } catch (err) {
      return res.status(401).json({ message: "Invalid or expired token." });
    }
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    if (decoded.role !== "college") {
      return res.status(401).json({ message: "Invalid or expired college token." });
    }
    req.collegeId = decoded.id;
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token." });
  }
}

function signToken(id, role = "candidate") {
  return jwt.sign({ id, role }, JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "30d",
  });
}

// Head-admin-only gate (use after requireCompanyAuth): team members get 403.
function requireCompanyHead(req, res, next) {
  if (req.companyUser) {
    return res.status(403).json({ message: "Only the company head admin can manage team logins." });
  }
  next();
}

// Session token for a team (sub-admin) login: same company access, plus the sub-user id.
function signCompanyUserToken(companyId, userId) {
  return jwt.sign({ id: String(companyId), role: "company", subId: String(userId) }, JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "30d",
  });
}

// Session token for a branch coordinator login: academy access scoped to branch.
function signAcademyCoordinatorToken(academyId, coordinatorId, branchName, branchCity) {
  return jwt.sign(
    {
      id: String(academyId),
      role: "academy",
      coordinatorId: String(coordinatorId),
      isCoordinator: true,
      branchName: branchName || "",
      branchCity: branchCity || "",
    },
    JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || "30d",
    }
  );
}

module.exports = { demoLoginOn, otpOptional, demoLoginGate, requireCompanyHead, signCompanyUserToken, signAcademyCoordinatorToken, requireAuth, requireCompanyAuth, requireAcademyAuth, requireStaffAuth, requireCollegeAuth, signToken, JWT_SECRET };
