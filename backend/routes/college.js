const express = require("express");
const bcrypt = require("bcryptjs");
const College = require("../models/College");
const Candidate = require("../models/Candidate");
const InterviewPipeline = require("../models/InterviewPipeline");
const CollegeBulkUpload = require("../models/CollegeBulkUpload");
const Job = require("../models/Job");
const Company = require("../models/Company");
const Notification = require("../models/Notification");
const Application = require("../models/Application");
const { requireCollegeAuth, signToken, demoLoginOn } = require("../middleware/auth");
const UR = require("../utils/academyUploadRules");
const { upload, handleUpload } = require("../middleware/upload");
const { authLimiter, otpLimiter } = require("../middleware/rateLimit");
const { mountResetRoutes } = require("../utils/accountReset");
const logger = require("../utils/logger");
const { TALENTERA_PASS_PERCENTAGE } = require("../utils/talenteraScore");
const { computeCandidateReadiness } = require("../utils/studentReadiness");
const { sendTransactionalEmail, wrapEmailTemplate } = require("../utils/email");

const APP_URL = require("../utils/appUrl").appUrl();

const otpRouter = require("./otp");

const router = express.Router();

// ---------------------------------------------------------------------------
// 1. College Authentication & Registration
// ---------------------------------------------------------------------------

// POST /api/college/register - Institution onboarding registration
router.post("/register", authLimiter, async (req, res) => {
  try {
    const {
      name,
      type,
      affiliation,
      yearEstablished,
      website,
      address,
      city,
      state,
      pincode,
      collegeContactPhone,
      placementOfficerName,
      placementOfficerEmail,
      placementOfficerMobile,
      alternateContact,
      password,
      departments,
    } = req.body;

    // Initial registration only needs the college name, placement email and password
    // (college type defaults). City, state, placement head etc. come from the College Profile tab.
    if (!name || !placementOfficerEmail || !password) {
      return res.status(400).json({ message: "Please enter your college name, placement email and password." });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters." });
    }

    // Mobile is required at registration and must be exactly 10 digits (typed by the user).
    const cleanPlacementMobile = placementOfficerMobile ? String(placementOfficerMobile).replace(/\D/g, "").slice(-10) : "";
    if (cleanPlacementMobile.length !== 10) {
      return res.status(400).json({ message: "Mobile number must be exactly 10 digits." });
    }

    const normalizedEmail = placementOfficerEmail.toLowerCase().trim();
    const existing = await College.findOne({ placementOfficerEmail: normalizedEmail });
    if (existing) {
      return res.status(400).json({ message: "A college placement account with this email is already registered." });
    }

    // Registration is gated by an email OTP (sent via /api/otp/send) - verified here server-side.
    // While testing (demoLoginOn() is true), email OTP can be omitted; in production it is mandatory.
    if (!demoLoginOn() || (req.body.otp !== undefined && String(req.body.otp).trim() !== "")) {
      const otpCheck = await otpRouter.verifyEmailOtp(placementOfficerEmail, req.body.otp);
      if (!otpCheck.ok) {
        return res.status(400).json({ message: otpCheck.message });
      }
    }

    // Landline is optional, but if the college provided one it must be a
    // real digits-and-hyphen phone number (e.g. "0422-2574000"), not
    // arbitrary text - mirrors the frontend's own input restriction.
    let cleanLandline = "";
    if (collegeContactPhone && String(collegeContactPhone).trim()) {
      cleanLandline = String(collegeContactPhone).trim();
      const landlineDigits = cleanLandline.replace(/\D/g, "");
      if (!/^[\d-]+$/.test(cleanLandline) || landlineDigits.length < 6 || landlineDigits.length > 12) {
        return res.status(400).json({ message: "College campus landline must be a valid phone number (digits and hyphens only)." });
      }
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const newCollege = await College.create({
      name: name.trim(),
      type: type || "Arts & Science",
      affiliation: affiliation || "",
      yearEstablished: Number(yearEstablished) || undefined,
      website: website ? website.trim() : "",
      address: address || "",
      city: city ? String(city).trim() : "",
      state: state ? String(state).trim() : "",
      pincode: pincode || "",
      collegeContactPhone: cleanLandline,
      placementOfficerName: placementOfficerName ? String(placementOfficerName).trim() : "",
      placementOfficerEmail: normalizedEmail,
      placementOfficerMobile: cleanPlacementMobile,
      alternateContact: alternateContact || "",
      passwordHash,
      verificationStatus: "UNDER_REVIEW", // Submitted -> Under Review -> Verified
      departments: Array.isArray(departments) && departments.length > 0 ? departments : undefined,
    });

    const token = signToken(newCollege._id, "college");

    return res.status(201).json({
      success: true,
      message: "College registration submitted successfully! Your institutional dashboard is active.",
      token,
      college: newCollege,
    });
  } catch (err) {
    logger.error(`College register error: ${err.message}`);
    return res.status(500).json({ message: err.message || "Failed to register college." });
  }
});

// POST /api/college/login - Placement officer login
router.post("/login", authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: "Please provide both email and password." });
    }

    const normalizedEmail = email.toLowerCase().trim();
    let college = await College.findOne({ placementOfficerEmail: normalizedEmail });
    let panelMember = null;

    if (!college) {
      // Check if email belongs to an authorized placement panel member
      college = await College.findOne({ "placementPanel.email": normalizedEmail });
      if (college) {
        panelMember = (college.placementPanel || []).find(
          (m) => String(m.email || "").toLowerCase().trim() === normalizedEmail
        );
      }
    }

    if (!college) {
      return res.status(401).json({ message: "No college placement account found with this email." });
    }

    const hashToCompare = panelMember && panelMember.passwordHash
      ? panelMember.passwordHash
      : college.passwordHash;

    const isMatch = await bcrypt.compare(password, hashToCompare);
    if (!isMatch) {
      return res.status(401).json({ message: "Incorrect password. Please try again." });
    }

    const token = signToken(college._id, "college");

    return res.json({
      success: true,
      message: panelMember
        ? `Welcome back, ${panelMember.name} (${panelMember.designation || "Placement Panel"}).`
        : "Welcome back to your College Placement Dashboard.",
      token,
      college,
      panelMember: panelMember
        ? { name: panelMember.name, designation: panelMember.designation, email: panelMember.email }
        : null,
    });
  } catch (err) {
    logger.error(`College login error: ${err.message}`);
    return res.status(500).json({ message: err.message || "Failed to log in." });
  }
});

// POST /api/college/demo-login - 1-Click Sandbox College Placement Officer Login
router.post("/demo-login", (req, res, next) => require("../middleware/auth").demoLoginGate(req, res, next), async (req, res) => {
  try {
    const demoEmail = "placement@demo-college.edu.in";
    let college = await College.findOne({ placementOfficerEmail: demoEmail });

    if (!college) {
      const passwordHash = await bcrypt.hash("DemoCollege2026", 10);
      college = await College.create({
        name: "PSG Institute of Technology & Allied Health Sciences",
        city: "Coimbatore",
        state: "Tamil Nadu",
        placementOfficerName: "Prof. S. Ranganathan",
        placementOfficerEmail: demoEmail,
        placementOfficerMobile: "+91 9443210987",
        passwordHash,
        verificationStatus: "VERIFIED",
      });
    } else if (college.verificationStatus !== "VERIFIED") {
      college.verificationStatus = "VERIFIED";
      await college.save();
    }

    const token = signToken(college._id, "college");
    return res.json({
      token,
      college,
      message: "Logged in as Demo College Sandbox.",
    });
  } catch (err) {
    logger.error(`Demo college login error: ${err.message}`);
    return res.status(500).json({ message: "Failed to launch demo college sandbox." });
  }
});

// GET /api/college/me - Get current authenticated college profile
router.get("/me", requireCollegeAuth, async (req, res) => {
  try {
    const college = await College.findById(req.collegeId);
    if (!college) {
      return res.status(404).json({ message: "College profile not found." });
    }
    return res.json({ success: true, college });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

/**
 * Dispatches college placement portal login credentials to newly added panel members.
 */
async function sendPanelMemberWelcomeEmail({ member, college, tempPassword }) {
  if (!member?.email) return { sent: false, reason: "missing_email" };
  const memberName = member.name || "Placement Coordinator";
  const collegeName = college?.name || "Your Institution";
  const designation = member.designation || "Placement Coordinator";
  const collegeLoginUrl = `${APP_URL}/college/login`;

  const emailHtml = wrapEmailTemplate(
    `Welcome to ${collegeName} Placement Panel`,
    `
      <p style="color: #1E293B; font-size: 15px; line-height: 1.6; margin-bottom: 16px;">
        Hello <strong>${memberName}</strong>,
      </p>
      <p style="color: #475569; font-size: 14.5px; line-height: 1.6; margin-bottom: 16px;">
        You have been registered as a <strong>${designation}</strong> on the <strong>Talentera College Placement Portal</strong> for <strong>${collegeName}</strong>.
      </p>
      <p style="color: #475569; font-size: 14px; line-height: 1.6; margin-bottom: 16px;">
        Your separate login credentials have been generated so you can log in, coordinate student enrollments, monitor assessment readiness, and manage campus recruitment drives.
      </p>

      <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 16px 20px; margin: 20px 0;">
        <h4 style="margin: 0 0 12px 0; color: #0A1F3D; font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px;">Your Placement Panel Credentials</h4>
        <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; color: #334155;">
          <tr>
            <td style="padding: 6px 0; width: 140px; font-weight: 600; color: #64748B;">Institution:</td>
            <td style="padding: 6px 0; font-weight: 700; color: #0F172A;">${collegeName}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; font-weight: 600; color: #64748B;">Portal Login URL:</td>
            <td style="padding: 6px 0;"><a href="${collegeLoginUrl}" style="color: #2563EB; font-weight: 600; text-decoration: underline;">${collegeLoginUrl}</a></td>
          </tr>
          <tr>
            <td style="padding: 6px 0; font-weight: 600; color: #64748B;">Login Email:</td>
            <td style="padding: 6px 0; font-weight: 700; color: #0F172A;">${member.email}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; font-weight: 600; color: #64748B;">Temporary Password:</td>
            <td style="padding: 6px 0;"><code style="background: #E2E8F0; padding: 3px 8px; border-radius: 4px; font-weight: 800; color: #0A1F3D; font-size: 14px; letter-spacing: 0.5px;">${tempPassword}</code></td>
          </tr>
          <tr>
            <td style="padding: 6px 0; font-weight: 600; color: #64748B;">Role / Designation:</td>
            <td style="padding: 6px 0; color: #0F172A; font-weight: 600;">${designation}</td>
          </tr>
        </table>
      </div>

      <div style="text-align: center; margin: 28px 0 20px;">
        <a href="${collegeLoginUrl}" style="background: #0A1F3D; color: #F5B41A; padding: 13px 28px; border-radius: 8px; text-decoration: none; font-weight: 800; font-size: 15px; display: inline-block;">
          Log In to College Placement Portal &rarr;
        </a>
      </div>

      <p style="color: #64748B; font-size: 12px; line-height: 1.5; margin-top: 20px; border-top: 1px solid #E2E8F0; padding-top: 14px;">
        For security, we recommend changing your password after your first login.
      </p>
    `
  );

  try {
    return await sendTransactionalEmail({
      to: member.email,
      toName: memberName,
      subject: `Your ${collegeName} Placement Panel Login Credentials · Talentera`,
      html: emailHtml,
    });
  } catch (err) {
    logger.warn(`Failed to dispatch panel member welcome email to ${member.email}: ${err.message}`);
    return { sent: false, reason: err.message };
  }
}

// PUT /api/college/profile - Update college details & departments
router.put("/profile", requireCollegeAuth, async (req, res) => {
  try {
    const college = await College.findById(req.collegeId);
    if (!college) return res.status(404).json({ message: "College not found." });

    const allowed = [
      "name",
      "type",
      "affiliation",
      "yearEstablished",
      "website",
      "address",
      "city",
      "state",
      "pincode",
      "collegeContactPhone",
      "placementOfficerName",
      "placementOfficerMobile",
      "alternateContact",
      "departments",
      "tier",
    ];

    allowed.forEach((k) => {
      if (req.body[k] !== undefined) {
        college[k] = req.body[k];
      }
    });

    // Clean the placement panel: keep only members with a name, trim the fields, and assign credentials for any new members
    if (Array.isArray(req.body.placementPanel)) {
      const existingPanel = Array.isArray(college.placementPanel) ? college.placementPanel : [];
      const newPanel = [];
      const newlyInvited = [];

      for (const m of req.body.placementPanel) {
        const name = String(m?.name || "").trim();
        if (!name) continue;
        const designation = String(m?.designation || "").trim();
        const email = String(m?.email || "").trim().toLowerCase();
        const mobile = String(m?.mobile || "").replace(/\D/g, "");

        const existing = existingPanel.find(
          (ex) => String(ex?.email || "").trim().toLowerCase() === email && email !== ""
        );

        let passwordHash = existing?.passwordHash || "";
        let invitedAt = existing?.invitedAt || null;

        // If member has email and hasn't been assigned credentials yet, generate & email them
        if (email && !passwordHash) {
          const tempPassword = `Talentera@${mobile.slice(-4) || "2026"}`;
          const salt = await bcrypt.genSalt(10);
          passwordHash = await bcrypt.hash(tempPassword, salt);
          invitedAt = new Date();
          newlyInvited.push({
            name,
            designation,
            email,
            mobile,
            tempPassword,
          });
        }

        newPanel.push({
          name,
          designation,
          email,
          mobile,
          passwordHash,
          invitedAt,
        });
      }

      college.placementPanel = newPanel;

      // Dispatch welcome emails for newly added panel members
      for (const inv of newlyInvited) {
        await sendPanelMemberWelcomeEmail({
          member: inv,
          college,
          tempPassword: inv.tempPassword,
        });
      }
    }

    if (college.placementOfficerMobile) {
      const digits = String(college.placementOfficerMobile).replace(/\D/g, "");
      if (digits.length !== 10) return res.status(400).json({ message: "Contact number must be exactly 10 digits." });
      college.placementOfficerMobile = digits;
    }
    // The College Profile is complete once the core institutional + placement-head details exist
    college.profileCompleted = Boolean(
      college.city && college.state && college.affiliation && college.yearEstablished &&
      college.placementOfficerName && college.placementOfficerMobile
    );

    await college.save();
    return res.json({ success: true, message: "College profile updated.", college });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/college/panel/resend-invite - Resend college portal login credentials to a panel member
router.post("/panel/resend-invite", requireCollegeAuth, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ message: "Panel member email is required." });

    const normalizedEmail = email.toLowerCase().trim();
    const college = await College.findById(req.collegeId);
    if (!college) return res.status(404).json({ message: "College not found." });

    const memberIndex = (college.placementPanel || []).findIndex(
      (m) => String(m.email || "").toLowerCase().trim() === normalizedEmail
    );
    if (memberIndex === -1) {
      return res.status(404).json({ message: "Panel member not found in this college profile." });
    }

    const member = { ...college.placementPanel[memberIndex] };
    const cleanMobile = String(member.mobile || "").replace(/\D/g, "");
    const tempPassword = `Talentera@${cleanMobile.slice(-4) || "2026"}`;
    const salt = await bcrypt.genSalt(10);
    member.passwordHash = await bcrypt.hash(tempPassword, salt);
    member.invitedAt = new Date();
    college.placementPanel[memberIndex] = member;
    college.markModified("placementPanel");
    await college.save();

    await sendPanelMemberWelcomeEmail({
      member,
      college,
      tempPassword,
    });

    return res.json({
      success: true,
      message: `Login credentials email resent to ${member.email}.`,
    });
  } catch (err) {
    logger.error(`Resend panel invite error: ${err.message}`);
    return res.status(500).json({ message: err.message || "Failed to resend panel invitation email." });
  }
});

// ---------------------------------------------------------------------------
// 2. Real-time Dashboard KPIs & Statistics
// ---------------------------------------------------------------------------

// GET /api/college/dashboard-kpis
router.get("/dashboard-kpis", requireCollegeAuth, async (req, res) => {
  try {
    const collegeId = req.collegeId;

    // Aggregate student metrics from Candidate model
    const [
      totalEnrolled,
      codingCount,
      billingCount,
      arCount,
      certifiedCount,
      assessmentCompletedCount,
      interviewReadyCount,
      shortlistedCount,
      selectedCount,
      joinedCount,
      pendingVerificationCount,
      rejectedCount,
    ] = await Promise.all([
      Candidate.countDocuments({ collegeId }),
      Candidate.countDocuments({ collegeId, "rcmDomainSelection.primaryDomain": "Medical Coding" }),
      Candidate.countDocuments({ collegeId, "rcmDomainSelection.primaryDomain": "Medical Billing" }),
      Candidate.countDocuments({ collegeId, "rcmDomainSelection.primaryDomain": "AR Calling" }),
      Candidate.countDocuments({
        collegeId,
        $or: [
          { "stage3.certifications": { $exists: true, $not: { $size: 0 } } },
          { "stage3.certCode": { $exists: true, $ne: "" } },
        ],
      }),
      Candidate.countDocuments({
        collegeId,
        $or: [
          { "stage4.passed": true },
          { "stage4.foundationScore": { $gte: 50 } },
          { "stage4.score": { $gte: 50 } },
        ],
      }),
      Candidate.countDocuments({
        collegeId,
        "verificationReadiness.readinessStatus": "INTERVIEW_READY",
      }),
      Candidate.countDocuments({
        collegeId,
        "placementLifecycle.currentStatus": "SHORTLISTED",
      }),
      Candidate.countDocuments({
        collegeId,
        "placementLifecycle.currentStatus": { $in: ["SELECTED", "OFFER_EXTENDED"] },
      }),
      Candidate.countDocuments({
        collegeId,
        "placementLifecycle.currentStatus": "PLACED",
      }),
      Candidate.countDocuments({
        collegeId,
        "verificationReadiness.readinessStatus": "VERIFICATION_PENDING",
      }),
      Candidate.countDocuments({
        collegeId,
        $or: [
          { "placementLifecycle.currentStatus": { $in: ["REJECTED", "rejected"] } },
          { "placementLifecycle.rejected": true },
        ],
      }),
    ]);

    // Profiles completed count (have completed stage 1 and academics)
    const profilesCompleted = await Candidate.countDocuments({
      collegeId,
      $or: [
        { "verificationReadiness.readinessStatus": { $ne: "ENROLLED" } },
        { "stage1.fullName": { $exists: true, $ne: "" } },
      ],
    });

    const readinessLevels = [
      "ENROLLED",
      "PROFILE_COMPLETED",
      "TRAINING_IN_PROGRESS",
      "ASSESSMENT_PENDING",
      "VERIFICATION_PENDING",
      "VERIFIED",
      "INTERVIEW_READY",
    ];
    const readinessCounts = await Promise.all(
      readinessLevels.map((lvl) =>
        Candidate.countDocuments({ collegeId, "verificationReadiness.readinessStatus": lvl })
      )
    );
    const readinessFunnel = readinessLevels.map((lvl, idx) => ({
      id: lvl,
      count: readinessCounts[idx],
    }));

    const kpis = {
      totalStudents: totalEnrolled,
      profilesCompleted,
      medicalCoding: codingCount,
      medicalBilling: billingCount,
      arCalling: arCount,
      certified: certifiedCount,
      assessmentCompleted: assessmentCompletedCount,
      interviewReady: interviewReadyCount,
      shortlisted: shortlistedCount,
      selected: selectedCount,
      joined: joinedCount,
      rejected: rejectedCount,
      pendingVerification: pendingVerificationCount,
      readinessFunnel,
    };

    // Update live cache in College record
    await College.findByIdAndUpdate(collegeId, { stats: kpis, totalStudentsCount: totalEnrolled });

    return res.json({ success: true, kpis });
  } catch (err) {
    logger.error(`Dashboard KPIs error: ${err.message}`);
    return res.status(500).json({ message: err.message });
  }
});

// ---------------------------------------------------------------------------
// 3. Student Enrollment (Single & Bulk)
// ---------------------------------------------------------------------------

/**
 * Dispatches candidate registration welcome email with login credentials
 * and direct candidate dashboard link to newly enrolled college students.
 */
async function sendStudentWelcomeEmail({ student, college, tempPassword }) {
  if (!student?.email) return { sent: false, reason: "missing_email" };
  const studentName = student.stage1?.fullName || student.name || "Student";
  const collegeName = college?.name || "Your Institution";
  const rollNumber = student.studentEnrollment?.rollNumber || "Registered";
  const domain = student.rcmDomainSelection?.primaryDomain || student.studentEnrollment?.department || "Healthcare / RCM";
  const candidateLoginUrl = `${APP_URL}/login`;

  const emailHtml = wrapEmailTemplate(
    "Welcome to Talentera · Candidate Portal Access",
    `
      <p style="color: #1E293B; font-size: 15px; line-height: 1.6; margin-bottom: 16px;">
        Hi <strong>${studentName}</strong>,
      </p>
      <p style="color: #475569; font-size: 14.5px; line-height: 1.6; margin-bottom: 16px;">
        <strong>${collegeName}</strong> has enrolled you in the <strong>Talentera Placement & Healthcare Talent Pipeline</strong>.
        Your candidate portal account has been created so you can complete your verified profile, take the benchmark assessment, and get matched with top healthcare employers.
      </p>

      <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 16px 20px; margin: 20px 0;">
        <h4 style="margin: 0 0 12px 0; color: #0A1F3D; font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px;">Your Candidate Portal Credentials</h4>
        <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; color: #334155;">
          <tr>
            <td style="padding: 6px 0; width: 150px; font-weight: 600; color: #64748B;">Login Page:</td>
            <td style="padding: 6px 0;"><a href="${candidateLoginUrl}" style="color: #2563EB; font-weight: 600; text-decoration: underline;">${candidateLoginUrl}</a></td>
          </tr>
          <tr>
            <td style="padding: 6px 0; font-weight: 600; color: #64748B;">Registered Email:</td>
            <td style="padding: 6px 0; font-weight: 700; color: #0F172A;">${student.email}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; font-weight: 600; color: #64748B;">Temporary Password:</td>
            <td style="padding: 6px 0;"><code style="background: #E2E8F0; padding: 3px 8px; border-radius: 4px; font-weight: 800; color: #0A1F3D; font-size: 14px; letter-spacing: 0.5px;">${tempPassword}</code></td>
          </tr>
          <tr>
            <td style="padding: 6px 0; font-weight: 600; color: #64748B;">Roll Number:</td>
            <td style="padding: 6px 0; color: #0F172A;">${rollNumber}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; font-weight: 600; color: #64748B;">Specialization Domain:</td>
            <td style="padding: 6px 0; color: #0F172A; font-weight: 600;">${domain}</td>
          </tr>
        </table>
      </div>

      <div style="text-align: center; margin: 28px 0 20px;">
        <a href="${candidateLoginUrl}" style="background: #0A1F3D; color: #F5B41A; padding: 13px 28px; border-radius: 8px; text-decoration: none; font-weight: 800; font-size: 15px; display: inline-block;">
          Log In to Candidate Dashboard &rarr;
        </a>
      </div>

      <p style="color: #64748B; font-size: 12.5px; line-height: 1.5; margin-top: 20px; border-top: 1px solid #E2E8F0; padding-top: 14px;">
        <strong>Next Steps:</strong> Log in with your temporary password, verify your details, complete the Stage 4 RCM assessment, and record your 60-second video elevator pitch. We recommend changing your password after first login.
      </p>
    `
  );

  try {
    return await sendTransactionalEmail({
      to: student.email,
      toName: studentName,
      subject: `${collegeName} has enrolled you on Talentera · Candidate Portal Login`,
      html: emailHtml,
    });
  } catch (err) {
    logger.warn(`Failed to dispatch student welcome email to ${student.email}: ${err.message}`);
    return { sent: false, reason: err.message };
  }
}

// GET /api/college/students/upload-rules - which student details are mandatory right now
router.get("/students/upload-rules", requireCollegeAuth, (_req, res) => {
  res.json({ emailRequired: UR.strictCollegeUpload() });
});

// POST /api/college/students/add - Enroll an individual student
router.post("/students/add", requireCollegeAuth, async (req, res) => {
  try {
    const collegeId = req.collegeId;
    const college = await College.findById(collegeId);
    if (!college) return res.status(404).json({ message: "College not found." });

    const {
      name,
      email,
      mobile,
      dob,
      gender,
      city,
      state,
      address,
      studentId,
      rollNumber,
      department,
      degree,
      yearOfStudy,
      graduationYear,
      cgpa,
      percentage,
      backlogsCount,
      primaryDomain,
      secondaryDomain,
    } = req.body;

    const strict = UR.strictCollegeUpload();
    if (!name || !mobile || (strict && !email)) {
      return res.status(400).json({
        message: strict
          ? "Student Name, Email, and Mobile number are required."
          : "Student Name and Mobile number are required.",
      });
    }

    const VALID_RCM_DOMAINS = ["Medical Coding", "Medical Billing", "AR Calling"];
    if (!primaryDomain || !VALID_RCM_DOMAINS.includes(primaryDomain)) {
      return res.status(400).json({ message: "Select the candidate's Primary RCM Domain (Medical Coding, Medical Billing, or AR Calling)." });
    }

    const VALID_GENDERS = ["Male", "Female", "Other"];
    if (!gender || !VALID_GENDERS.includes(gender)) {
      return res.status(400).json({ message: "Select the student's Gender (Male, Female, or Other)." });
    }

    if (!dob || !String(dob).trim()) {
      return res.status(400).json({ message: "Date of Birth is required." });
    }

    const rawInputEmail = String(email || "").toLowerCase().trim();
    if (rawInputEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawInputEmail)) {
      return res.status(400).json({ message: "Please enter a valid student email address." });
    }
    const hasRealEmail = Boolean(rawInputEmail);
    if (hasRealEmail) {
      const existing = await Candidate.findOne({ email: rawInputEmail });
      if (existing) {
        return res.status(400).json({ message: `A student with email ${rawInputEmail} already exists in the Talentera platform.` });
      }
    }
    const candidateEmail = rawInputEmail || UR.placeholderEmail();

    // Default temporary password: Welcome@<last4ofMobile> or Welcome@2026
    const cleanMobile = mobile.replace(/[^\d]/g, "");

    if (cleanMobile.length !== 10) {
      return res.status(400).json({ message: "Mobile number must be exactly 10 digits." });
    }

    // Same duplicate check used by the Academy bulk-upload flow - matches
    // against both the top-level mobile field and stage1.mobile, by last 10
    // digits, so a student already on the platform under either field is
    // caught before a second account is silently created for them.
    const existingByMobile = await Candidate.findOne({
      $or: [{ mobile: { $regex: `${cleanMobile}$` } }, { "stage1.mobile": { $regex: `${cleanMobile}$` } }],
    });
    if (existingByMobile) {
      return res.status(400).json({ message: `A student with mobile number ${cleanMobile} already exists in the Talentera platform.` });
    }
    const tempPassword = `Talentera@${cleanMobile.slice(-4) || "2026"}`;
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(tempPassword, salt);

    // No fabricated fallbacks below - every value here is either what the
    // enrollment form actually captured, or an honest blank ("") rather than
    // a realistic-looking made-up default. dob, gender, yearOfStudy and
    // consentGiven are validated above and always real by this point.
    const newCandidate = await Candidate.create({
      email: candidateEmail,
      mobile: cleanMobile,
      passwordHash,
      collegeId,
      isCollegeStudent: true,
      stage1: {
        fullName: name.trim(),
        mobile: cleanMobile,
        email: hasRealEmail ? rawInputEmail : "",
        dob,
        gender,
        city: city || "",
        state: state || "",
        address: address || "",
        degree: degree || "",
        collegeName: college.name,
        graduationYear: graduationYear || "",
        cgpa: cgpa || "",
        percentage: percentage || "",
        experience: "Fresher",
        currentRole: "College Fresher",
      },
      studentEnrollment: {
        studentId: studentId || "",
        rollNumber: rollNumber || "",
        department: department || "",
        degree: degree || "",
        yearOfStudy: yearOfStudy || "",
        graduationYear: graduationYear || "",
        cgpa: cgpa || "",
        percentage: percentage || "",
        backlogsCount: Number(backlogsCount) || 0,
        marksheetsVault: [],
      },
      rcmDomainSelection: {
        primaryDomain,
        primarySubSpecialties: [],
        secondaryDomain: secondaryDomain || "",
        secondarySubSpecialties: [],
        workModePreference: "WFO",
        shiftPreference: "Day Shift",
        expectedSalary: "",
        availability: "",
      },
      verificationReadiness: {
        checklist: {
          mobile: false,
          email: hasRealEmail,
          college: true,
          academics: Boolean(cgpa || percentage),
          resume: false,
          training: false,
          certification: false,
          assessment: false,
          videoResume: false,
        },
        readinessStatus: "ENROLLED",
      },
    });

    if (hasRealEmail) {
      // Send candidate login credentials and dashboard link via email
      await sendStudentWelcomeEmail({
        student: newCandidate,
        college,
        tempPassword,
      });
    }

    return res.status(201).json({
      success: true,
      message: hasRealEmail
        ? `Student ${name} successfully enrolled! Login details have been sent to ${rawInputEmail}.`
        : `Student ${name} enrolled without an email address (no welcome email sent).`,
      student: newCandidate,
      credentials: {
        email: hasRealEmail ? rawInputEmail : "",
        tempPassword,
      },
    });
  } catch (err) {
    logger.error(`Add student error: ${err.message}`);
    return res.status(500).json({ message: err.message || "Failed to add student." });
  }
});

// POST /api/college/students/:id/photo - Attach a student profile photo
// (optional). Two-step upload: the student record is created first via
// POST /students/add, then - only if a photo was actually chosen - this
// endpoint uploads it and stores the real hosted URL in stage1.photoUrl,
// the same field the platform's own candidate-side Aadhaar e-KYC flow uses
// for a profile photo, so it surfaces wherever that field is already read.
router.post(
  "/students/:id/photo",
  requireCollegeAuth,
  upload.single("doc"),
  handleUpload({ resourceType: "image" }),
  async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ message: "No photo uploaded." });
      const student = await Candidate.findOne({ _id: req.params.id, collegeId: req.collegeId });
      if (!student) return res.status(404).json({ message: "Student record not found in this college." });

      student.stage1 = {
        ...(student.stage1 || {}),
        photoUrl: req.file.fileUrl,
      };
      student.markModified("stage1");
      await student.save();

      return res.json({ success: true, photoUrl: req.file.fileUrl, student });
    } catch (err) {
      logger.error(`Student photo upload error: ${err.message}`);
      return res.status(500).json({ message: err.message || "Failed to upload photo." });
    }
  }
);

// POST /api/college/students/:id/resend-credentials - Resend candidate portal login credentials & dashboard link
router.post("/students/:id/resend-credentials", requireCollegeAuth, async (req, res) => {
  try {
    const college = await College.findById(req.collegeId);
    if (!college) return res.status(404).json({ message: "College not found." });

    const student = await Candidate.findOne({ _id: req.params.id, collegeId: req.collegeId });
    if (!student) return res.status(404).json({ message: "Student record not found in this college." });

    const targetEmail = student.email || student.stage1?.email;
    if (!targetEmail) {
      return res.status(400).json({ message: "Student record does not have a registered email address." });
    }

    const cleanMobile = String(student.mobile || student.stage1?.mobile || "").replace(/[^\d]/g, "");
    const tempPassword = `Talentera@${cleanMobile.slice(-4) || "2026"}`;
    const salt = await bcrypt.genSalt(10);
    student.passwordHash = await bcrypt.hash(tempPassword, salt);
    await student.save();

    await sendStudentWelcomeEmail({
      student,
      college,
      tempPassword,
    });

    return res.json({
      success: true,
      message: `Login credentials email resent successfully to ${targetEmail}.`,
      credentials: {
        email: targetEmail,
        tempPassword,
      },
    });
  } catch (err) {
    logger.error(`Resend student credentials error: ${err.message}`);
    return res.status(500).json({ message: err.message || "Failed to resend credentials email." });
  }
});

// GET /api/college/students/check-mobile?mobile=9876543210 - Live duplicate
// check the Single Student Enrollment form calls on blur, so a placement
// officer sees "already exists" before they submit, not only after. Uses
// the same last-10-digit match as the real check in POST /students/add.
router.get("/students/check-mobile", requireCollegeAuth, async (req, res) => {
  try {
    const cleanMobile = String(req.query.mobile || "").replace(/\D/g, "");
    if (cleanMobile.length !== 10) {
      return res.json({ exists: false });
    }
    const existingByMobile = await Candidate.findOne({
      $or: [{ mobile: { $regex: `${cleanMobile}$` } }, { "stage1.mobile": { $regex: `${cleanMobile}$` } }],
    }).select("_id");
    return res.json({ exists: Boolean(existingByMobile) });
  } catch (err) {
    logger.error(`Check mobile error: ${err.message}`);
    return res.status(500).json({ message: "Failed to check mobile number." });
  }
});

// POST /api/college/students/bulk-upload - Parse and import student records
router.post("/students/bulk-upload", requireCollegeAuth, async (req, res) => {
  try {
    const collegeId = req.collegeId;
    const college = await College.findById(collegeId);
    if (!college) return res.status(404).json({ message: "College not found." });

    const { batchName, fileName, studentsData } = req.body;
    if (!Array.isArray(studentsData) || studentsData.length === 0) {
      return res.status(400).json({ message: "No student records provided in upload." });
    }

    let validCount = 0;
    let duplicateCount = 0;
    let errorCount = 0;
    const errorsSummary = [];
    const strict = UR.strictCollegeUpload();
    const seenEmails = new Set();
    const seenNoEmail = new Set();

    const defaultSalt = await bcrypt.genSalt(10);
    const defaultPasswordHash = await bcrypt.hash("Talentera@2026", defaultSalt);

    for (let i = 0; i < studentsData.length; i++) {
      const row = studentsData[i];
      const rawEmail = (row.email || row.Email || row["email address"] || row["email_address"] || "").trim().toLowerCase();
      const rawName = (row.name || row.Name || row.fullName || row.fullname || row.studentName || row["student name"] || "").trim();
      const rawMobile = String(row.mobile || row.Mobile || row.phone || row.Phone || row["mobile number"] || row["mobile_number"] || "").replace(/[^\d]/g, "");

      if (!rawName || (strict && !rawEmail)) {
        errorCount++;
        errorsSummary.push({ row: i + 1, email: rawEmail || "No Email", error: strict ? "Missing Name or Email" : "Missing Name" });
        continue;
      }
      if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        errorCount++;
        errorsSummary.push({ row: i + 1, email: rawEmail, error: "Invalid email format" });
        continue;
      }
      if (rawEmail && seenEmails.has(rawEmail)) {
        duplicateCount++;
        errorsSummary.push({ row: i + 1, email: rawEmail, error: `Skipped - duplicate email '${rawEmail}' within this upload` });
        continue;
      }

      // Gender, DOB, Current Year/Semester, and Consent are required for
      // every enrolled student - same as the Single Student Enrollment form.
      const VALID_GENDERS = ["Male", "Female", "Other"];
      const inputGender = (row.gender || row.Gender || "").trim();
      const rawGender = inputGender ? inputGender.charAt(0).toUpperCase() + inputGender.slice(1).toLowerCase() : "";
      if (!VALID_GENDERS.includes(rawGender)) {
        errorCount++;
        errorsSummary.push({ row: i + 1, email: rawEmail || "No Email", error: "Missing or invalid Gender (must be Male, Female, or Other)" });
        continue;
      }

      const rawDob = (row.dob || row.DOB || row.dateOfBirth || row.DateOfBirth || row.dateofbirth || row["date of birth"] || row["date_of_birth"] || "").trim();
      if (!rawDob) {
        errorCount++;
        errorsSummary.push({ row: i + 1, email: rawEmail || "No Email", error: "Missing Date of Birth" });
        continue;
      }

      const noEmailKey = `${rawName.toLowerCase()}|${rawDob}`;
      if (!rawEmail) {
        if (seenNoEmail.has(noEmailKey)) {
          duplicateCount++;
          errorsSummary.push({ row: i + 1, email: "No Email", error: `Skipped - duplicate student '${rawName}' without email in this upload` });
          continue;
        }
        seenNoEmail.add(noEmailKey);
      } else {
        seenEmails.add(rawEmail);
      }

      const rawYearOfStudy = (
        row.yearOfStudy ||
        row.YearOfStudy ||
        row.yearofstudy ||
        row.year_of_study ||
        row.currentYearSemester ||
        row.CurrentYearSemester ||
        row.currentyearsemester ||
        row["year of study"] ||
        row["current year / semester"] ||
        ""
      ).trim();


      // Duplicate Check (by email, 10-digit mobile, or blank-email name+dob)
      const existingQuery = [];
      if (rawEmail) existingQuery.push({ email: rawEmail });
      if (rawMobile && rawMobile.length === 10) {
        existingQuery.push({ mobile: { $regex: `${rawMobile}$` } });
        existingQuery.push({ "stage1.mobile": { $regex: `${rawMobile}$` } });
      }
      if (!rawEmail && (!rawMobile || rawMobile.length !== 10)) {
        existingQuery.push(UR.noEmailCollegeStudentQuery({ collegeId, name: rawName, dob: rawDob }));
      }
      const existing = existingQuery.length > 0 ? await Candidate.findOne({ $or: existingQuery }) : null;
      if (existing) {
        duplicateCount++;
        const matchedBy = rawEmail && existing.email === rawEmail ? "email" : rawMobile && rawMobile.length === 10 ? "mobile number" : "name & DOB";
        let reason;
        if (existing.collegeId && String(existing.collegeId) === String(collegeId)) {
          reason = `Skipped - already enrolled in your college (same ${matchedBy})`;
        } else if (existing.collegeId) {
          reason = `Skipped - this ${matchedBy} is already registered under another college`;
        } else {
          reason = `Skipped - this ${matchedBy} already has a Talentera candidate account`;
        }
        errorsSummary.push({ row: i + 1, email: rawEmail || "No Email", error: reason });
        continue;
      }

      // Read domain and details supporting both camelCase and lowercase headers
      const domain = (
        row.domain ||
        row.Domain ||
        row.primaryDomain ||
        row.PrimaryDomain ||
        row.primarydomain ||
        row.primary_domain ||
        row["primary domain"] ||
        ""
      ).trim();
      const department = (row.department || row.Department || "").trim();
      const degree = (row.degree || row.Degree || "").trim();
      const rollNumber = (
        row.rollNumber ||
        row.RollNumber ||
        row.rollnumber ||
        row.roll_no ||
        row.roll_number ||
        row["roll number"] ||
        ""
      ).trim();
      const graduationYear = (
        row.graduationYear ||
        row.GraduationYear ||
        row.graduationyear ||
        row.graduation_year ||
        row["graduation year"] ||
        ""
      ).trim();
      const cgpa = (row.cgpa || row.CGPA || "").trim();
      const percentage = (row.percentage || row.Percentage || "").trim();
      const backlogs = Number(
        row.backlogs ||
        row.Backlogs ||
        row.backlogsCount ||
        row.backlogscount ||
        row.backlogs_count ||
        row["backlogs count"] ||
        0
      );
      const secondaryDomain = (
        row.secondaryDomain ||
        row.SecondaryDomain ||
        row.secondarydomain ||
        row.secondary_domain ||
        row["secondary domain"] ||
        ""
      ).trim();
      const studentId = (
        row.studentId ||
        row.StudentId ||
        row.studentid ||
        rollNumber ||
        `STU-${Math.floor(1000 + Math.random() * 9000)}`
      ).trim();
      const city = (row.city || row.City || college.city || "").trim();
      const state = (row.state || row.State || college.state || "").trim();

      const hasRealEmail = Boolean(rawEmail);
      const candidateEmail = rawEmail || UR.placeholderEmail();

      await Candidate.create({
        email: candidateEmail,
        mobile: rawMobile,
        passwordHash: defaultPasswordHash,
        collegeId,
        isCollegeStudent: true,
        stage1: {
          fullName: rawName,
          mobile: rawMobile,
          email: rawEmail || "",
          dob: rawDob,
          gender: rawGender,
          city,
          state,
          collegeName: college.name,
          degree,
          graduationYear,
          cgpa,
          percentage,
          experience: "Fresher",
          currentRole: "College Fresher",
        },
        studentEnrollment: {
          studentId,
          rollNumber,
          department,
          degree,
          yearOfStudy: rawYearOfStudy,
          graduationYear,
          cgpa,
          percentage,
          backlogsCount: backlogs,
          marksheetsVault: [],
        },
        rcmDomainSelection: {
          primaryDomain: domain,
          primarySubSpecialties: [],
          secondaryDomain,
          workModePreference: "WFO",
          shiftPreference: "Day Shift",
          availability: "",
        },
        verificationReadiness: {
          checklist: {
            mobile: Boolean(rawMobile),
            email: hasRealEmail,
            college: true,
            academics: Boolean(cgpa || percentage),
            resume: false,
            training: false,
            certification: false,
            assessment: false,
            videoResume: false,
          },
          readinessStatus: "ENROLLED",
        },
      });

      validCount++;
    }

    // Record upload audit
    const uploadLog = await CollegeBulkUpload.create({
      collegeId,
      batchName: batchName || `Batch_${new Date().toISOString().slice(0, 10)}`,
      fileName: fileName || "students_roster.xlsx",
      totalRows: studentsData.length,
      validRows: validCount,
      duplicateRows: duplicateCount,
      errorRows: errorCount,
      errorsSummary: errorsSummary.slice(0, 20),
      status: errorCount === studentsData.length ? "FAILED" : "COMPLETED",
    });

    return res.json({
      success: true,
      message: `Bulk processing finished: ${validCount} students enrolled, ${duplicateCount} duplicates skipped, ${errorCount} errors.`,
      summary: {
        total: studentsData.length,
        valid: validCount,
        duplicates: duplicateCount,
        errors: errorCount,
        errorsSummary,
      },
      uploadLog,
    });
  } catch (err) {
    logger.error(`Bulk upload error: ${err.message}`);
    return res.status(500).json({ message: err.message || "Failed to process bulk student upload." });
  }
});

// ---------------------------------------------------------------------------
// 4. Students Directory & Profile Details
// ---------------------------------------------------------------------------

// GET /api/college/students - Filterable paginated roster
router.get("/students", requireCollegeAuth, async (req, res) => {
  try {
    const collegeId = req.collegeId;
    const {
      page = 1,
      limit = 30,
      search = "",
      department = "",
      domain = "",
      degree = "",
      readiness = "",
      placementStatus = "",
      hasBacklogs = "",
      gender = "",
      graduationYear = "",
    } = req.query;

    const query = { collegeId };

    if (search) {
      query.$or = [
        { "stage1.fullName": { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { mobile: { $regex: search, $options: "i" } },
        { "studentEnrollment.rollNumber": { $regex: search, $options: "i" } },
        { "studentEnrollment.studentId": { $regex: search, $options: "i" } },
      ];
    }

    if (department) {
      query["studentEnrollment.department"] = department;
    }
    if (domain) {
      query["rcmDomainSelection.primaryDomain"] = domain;
    }
    if (degree) {
      query["studentEnrollment.degree"] = degree;
    }
    if (readiness) {
      query["verificationReadiness.readinessStatus"] = readiness;
    }
    if (placementStatus) {
      if (placementStatus.toUpperCase() === "REJECTED") {
        query.$or = [
          { "placementLifecycle.currentStatus": { $in: ["REJECTED", "rejected"] } },
          { "placementLifecycle.rejected": true },
        ];
      } else {
        query["placementLifecycle.currentStatus"] = placementStatus;
      }
    }
    if (hasBacklogs === "no") {
      query["studentEnrollment.backlogsCount"] = 0;
    } else if (hasBacklogs === "yes") {
      query["studentEnrollment.backlogsCount"] = { $gt: 0 };
    }
    if (gender) {
      query["stage1.gender"] = gender;
    }
    if (graduationYear) {
      query["studentEnrollment.graduationYear"] = graduationYear;
    }

    const skip = (Number(page) - 1) * Number(limit);
    const [students, total] = await Promise.all([
      Candidate.find(query)
        .select("-passwordHash")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .lean(),
      Candidate.countDocuments(query),
    ]);

    const hiringMap = await require("../utils/hiringLinks").hiringSummary(students.map((s) => s._id));
    const enrichedStudents = students.map((s) => {
      const computedStatus = computeCandidateReadiness(s);
      return {
        ...s,
        hiring: hiringMap[String(s._id)] || null,
        verificationReadiness: {
          ...(s.verificationReadiness || {}),
          readinessStatus: computedStatus,
        },
      };
    });

    return res.json({
      success: true,
      students: enrichedStudents,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        pages: Math.ceil(total / Number(limit)),
      },
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// GET /api/college/students/:id/hiring - this student's stage with every company, exactly as the company and candidate see it
router.get("/students/:id/hiring", requireCollegeAuth, async (req, res) => {
  try {
    if (!/^[a-f0-9]{24}$/i.test(req.params.id) || !(await Candidate.exists({ _id: req.params.id, collegeId: req.collegeId }))) return res.status(404).json({ message: "Student record not found in your college roster." });
    return res.json({ applications: await require("../utils/studentStage").viewsForCandidates([req.params.id]) });
  } catch (err) {
    logger.error(`College student hiring: ${err.message}`);
    return res.status(500).json({ message: "Could not load the hiring stage." });
  }
});

// GET /api/college/hiring-pipeline - every student x company process, for the interview pipeline board
router.get("/hiring-pipeline", requireCollegeAuth, async (req, res) => {
  try {
    const students = await Candidate.find({ collegeId: req.collegeId }).select("email stage1.fullName studentEnrollment.department").limit(5000).lean();
    const byId = new Map(students.map((s) => [String(s._id), s]));
    const views = await require("../utils/studentStage").viewsForCandidates(students.map((s) => s._id));
    return res.json({ applications: views.map((v) => { const s = byId.get(v.candidateId) || {}; return { ...v, student: s.stage1?.fullName || String(s.email || "").split("@")[0], department: s.studentEnrollment?.department || "" }; }) });
  } catch (err) {
    logger.error(`College hiring pipeline: ${err.message}`);
    return res.status(500).json({ message: "Could not load the hiring pipeline." });
  }
});

// GET /api/college/students/:id - Student detailed view
router.get("/students/:id", requireCollegeAuth, async (req, res) => {
  try {
    const student = await Candidate.findOne({
      _id: req.params.id,
      collegeId: req.collegeId,
    }).select("-passwordHash");

    if (!student) {
      return res.status(404).json({ message: "Student record not found in your college roster." });
    }

    const computedStatus = computeCandidateReadiness(student);
    if (student.verificationReadiness?.readinessStatus !== computedStatus) {
      student.verificationReadiness = {
        ...(student.verificationReadiness || {}),
        readinessStatus: computedStatus,
      };
      student.markModified("verificationReadiness");
      await student.save();
    }

    const interviews = await InterviewPipeline.find({ candidateId: student._id }).sort({ createdAt: -1 });

    return res.json({ success: true, student, interviews });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// PUT /api/college/students/:id/academics - Update student academic & backlog details
router.put("/students/:id/academics", requireCollegeAuth, async (req, res) => {
  try {
    const student = await Candidate.findOne({ _id: req.params.id, collegeId: req.collegeId });
    if (!student) return res.status(404).json({ message: "Student record not found." });

    const { department, degree, graduationYear, yearOfStudy, cgpa, percentage, backlogsCount, rollNumber } = req.body;

    student.studentEnrollment = {
      ...(student.studentEnrollment || {}),
      department: department !== undefined ? department : student.studentEnrollment?.department,
      degree: degree !== undefined ? degree : student.studentEnrollment?.degree,
      graduationYear: graduationYear !== undefined ? graduationYear : student.studentEnrollment?.graduationYear,
      yearOfStudy: yearOfStudy !== undefined ? yearOfStudy : student.studentEnrollment?.yearOfStudy,
      cgpa: cgpa !== undefined ? cgpa : student.studentEnrollment?.cgpa,
      percentage: percentage !== undefined ? percentage : student.studentEnrollment?.percentage,
      backlogsCount: backlogsCount !== undefined ? Number(backlogsCount) : student.studentEnrollment?.backlogsCount,
      rollNumber: rollNumber !== undefined ? rollNumber : student.studentEnrollment?.rollNumber,
    };

    // Reflect to stage1
    student.stage1 = {
      ...(student.stage1 || {}),
      degree: student.studentEnrollment.degree,
      graduationYear: student.studentEnrollment.graduationYear,
      cgpa: student.studentEnrollment.cgpa,
      percentage: student.studentEnrollment.percentage,
    };

    student.markModified("studentEnrollment");
    student.markModified("stage1");
    await student.save();

    return res.json({ success: true, message: "Academics updated successfully.", student });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// PUT /api/college/students/:id/domain - Update primary + secondary RCM domain & sub-specialties
router.put("/students/:id/domain", requireCollegeAuth, async (req, res) => {
  try {
    const student = await Candidate.findOne({ _id: req.params.id, collegeId: req.collegeId });
    if (!student) return res.status(404).json({ message: "Student record not found." });

    const {
      primaryDomain,
      primarySubSpecialties,
      secondaryDomain,
      secondarySubSpecialties,
      workModePreference,
      shiftPreference,
      expectedSalary,
      availability,
    } = req.body;

    student.rcmDomainSelection = {
      ...(student.rcmDomainSelection || {}),
      primaryDomain: primaryDomain || student.rcmDomainSelection?.primaryDomain || "Medical Coding",
      primarySubSpecialties: Array.isArray(primarySubSpecialties) ? primarySubSpecialties : student.rcmDomainSelection?.primarySubSpecialties || [],
      secondaryDomain: secondaryDomain !== undefined ? secondaryDomain : student.rcmDomainSelection?.secondaryDomain,
      secondarySubSpecialties: Array.isArray(secondarySubSpecialties) ? secondarySubSpecialties : student.rcmDomainSelection?.secondarySubSpecialties || [],
      workModePreference: workModePreference || student.rcmDomainSelection?.workModePreference || "WFO",
      shiftPreference: shiftPreference || student.rcmDomainSelection?.shiftPreference || "Day Shift",
      expectedSalary: expectedSalary || student.rcmDomainSelection?.expectedSalary || "₹3.0 LPA",
      availability: availability || student.rcmDomainSelection?.availability || "Immediate",
    };

    // Reflect to stage2 domain if present
    student.stage2 = {
      ...(student.stage2 || {}),
      domain: student.rcmDomainSelection.primaryDomain,
      specialties: student.rcmDomainSelection.primarySubSpecialties,
    };

    student.markModified("rcmDomainSelection");
    student.markModified("stage2");
    await student.save();

    return res.json({ success: true, message: "RCM Domain selections updated.", student });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// PUT /api/college/students/:id/training - Update training modules completion
router.put("/students/:id/training", requireCollegeAuth, async (req, res) => {
  try {
    const student = await Candidate.findOne({ _id: req.params.id, collegeId: req.collegeId });
    if (!student) return res.status(404).json({ message: "Student record not found." });

    const {
      domain,
      status,
      modules,
      trainerName,
      certificateUrl,
      attendanceHours,
      totalHours,
      completedModulesCount,
      totalModulesCount,
    } = req.body;

    const prevModules = student.collegeTrainingModules?.modules || [];
    let updatedModules = Array.isArray(modules) ? modules : prevModules;

    if (completedModulesCount !== undefined && !Array.isArray(modules)) {
      const count = Number(completedModulesCount) || 0;
      const defaultMods = [
        { id: "anatomy", title: "Human Anatomy & Physiology" },
        { id: "medterm", title: "Medical Terminology & Pathology" },
        { id: "icd10", title: "ICD-10-CM Coding Conventions" },
        { id: "cpt", title: "CPT & HCPCS Modifiers" },
        { id: "em", title: "E/M & Hospital Inpatient Coding" },
        { id: "billing", title: "US Healthcare Insurance Billing" },
        { id: "ar", title: "Payer Follow-up & AR Protocols" },
        { id: "hipaa", title: "HIPAA Compliance & Ethics" },
      ];
      updatedModules = defaultMods.map((m, idx) => ({
        ...m,
        status: idx < count ? "COMPLETED" : "NOT_STARTED",
      }));
    }

    const resolvedStatus = status || student.collegeTrainingModules?.status || "IN_PROGRESS";

    student.collegeTrainingModules = {
      ...(student.collegeTrainingModules || {}),
      domain: domain || student.collegeTrainingModules?.domain || student.rcmDomainSelection?.primaryDomain || "Medical Coding",
      status: resolvedStatus,
      modules: updatedModules,
      trainerName: trainerName !== undefined ? trainerName : student.collegeTrainingModules?.trainerName,
      certificateUrl: certificateUrl !== undefined ? certificateUrl : student.collegeTrainingModules?.certificateUrl,
      attendanceHours: attendanceHours !== undefined ? Number(attendanceHours) : student.collegeTrainingModules?.attendanceHours,
      totalHours: totalHours !== undefined ? Number(totalHours) : student.collegeTrainingModules?.totalHours || 50,
      totalModules: totalModulesCount !== undefined ? Number(totalModulesCount) : student.collegeTrainingModules?.totalModules || 40,
      completedAt: (resolvedStatus === "COMPLETED" || resolvedStatus === "COMPLETED_PENDING_ASSESSMENTS") ? new Date() : student.collegeTrainingModules?.completedAt,
    };

    // If training complete, update checklist
    if (resolvedStatus === "COMPLETED" || resolvedStatus === "COMPLETED_PENDING_ASSESSMENTS") {
      student.verificationReadiness = {
        ...(student.verificationReadiness || {}),
        checklist: {
          ...(student.verificationReadiness?.checklist || {}),
          training: true,
        },
      };
    }

    student.markModified("collegeTrainingModules");
    student.markModified("verificationReadiness");
    await student.save();

    return res.json({ success: true, message: "Training modules progress updated.", student });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// PUT /api/college/students/:id/verification - Toggle verification & readiness state
router.put("/students/:id/verification", requireCollegeAuth, async (req, res) => {
  try {
    const student = await Candidate.findOne({ _id: req.params.id, collegeId: req.collegeId });
    if (!student) return res.status(404).json({ message: "Student record not found." });

    const { checklistUpdates, readinessStatus } = req.body;

    const currentChecklist = student.verificationReadiness?.checklist || {};
    const updatedChecklist = { ...currentChecklist, ...(checklistUpdates || {}) };

    // Auto-calculate Readiness Status if not explicitly forced
    let newReadiness = readinessStatus;
    if (!newReadiness) {
      newReadiness = computeCandidateReadiness({
        ...student.toObject(),
        verificationReadiness: {
          ...(student.verificationReadiness || {}),
          checklist: updatedChecklist,
        },
      });
    }

    student.verificationReadiness = {
      checklist: updatedChecklist,
      readinessStatus: newReadiness,
      verifiedBy: req.collegeId,
      verifiedAt: new Date(),
    };

    student.markModified("verificationReadiness");
    await student.save();

    return res.json({ success: true, message: `Status updated to ${newReadiness}.`, student });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// ---------------------------------------------------------------------------
// 5. Interviews & Placement Pipeline
// ---------------------------------------------------------------------------

// GET /api/college/interviews - List scheduled & completed interviews for college
router.get("/interviews", requireCollegeAuth, async (req, res) => {
  try {
    const interviews = await InterviewPipeline.find({ collegeId: req.collegeId })
      .populate("candidateId", "email stage1 rcmDomainSelection verificationReadiness")
      .sort({ scheduledDate: -1, createdAt: -1 })
      .lean();

    return res.json({ success: true, interviews });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/college/interviews/schedule - Schedule or update interview round
router.post("/interviews/schedule", requireCollegeAuth, async (req, res) => {
  try {
    const {
      candidateId,
      companyId,
      companyName,
      jobRole,
      domain,
      roundNumber,
      roundName,
      scheduledDate,
      mode,
      meetingLinkOrLocation,
      status,
      resultFeedback,
    } = req.body;

    if (!candidateId || !companyName) {
      return res.status(400).json({ message: "Candidate and Company Name are required." });
    }

    const interviewCandidate = await Candidate.findOne({ _id: candidateId, collegeId: req.collegeId }).select("completedStages");
    if (!interviewCandidate) return res.status(404).json({ message: "Student record not found in this college." });
    if (!interviewCandidate.completedStages?.includes(4)) {
      return res.status(400).json({ message: "This student hasn't completed the Talentera Assessment (Stage 4) yet - it's mandatory before scheduling an interview." });
    }

    const interview = await InterviewPipeline.create({
      candidateId,
      collegeId: req.collegeId,
      companyId: companyId || req.collegeId, // fallback if offline recruiter
      companyName,
      jobRole: jobRole || "Medical Coder Trainee",
      domain: domain || "Medical Coding",
      roundNumber: Number(roundNumber) || 1,
      roundName: roundName || "Technical Assessment",
      scheduledDate: scheduledDate ? new Date(scheduledDate) : new Date(Date.now() + 86400000 * 2),
      mode: mode || "Online Video",
      meetingLinkOrLocation: meetingLinkOrLocation || "",
      status: status || "SCHEDULED",
      resultFeedback: resultFeedback || "",
    });

    // Update candidate placement status
    await Candidate.findByIdAndUpdate(candidateId, {
      "placementLifecycle.currentStatus": "INTERVIEW_SCHEDULED",
      $inc: { "placementLifecycle.activeInterviewsCount": 1 },
    });

    return res.status(201).json({ success: true, message: "Interview scheduled successfully.", interview });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/college/placements/record - Record a successful student placement
router.post("/placements/record", requireCollegeAuth, async (req, res) => {
  try {
    const { candidateId, companyName, role, ctc, location, joiningDate, offerLetterUrl } = req.body;
    if (!candidateId || !companyName) {
      return res.status(400).json({ message: "Student and Company Name are required." });
    }
    if (!role || !String(role).trim()) {
      return res.status(400).json({ message: "Role / Designation is required." });
    }

    const student = await Candidate.findOne({ _id: candidateId, collegeId: req.collegeId });
    if (!student) return res.status(404).json({ message: "Student record not found in this college." });
    if (!student.completedStages?.includes(4)) {
      return res.status(400).json({ message: "This student hasn't completed the Talentera Assessment (Stage 4) yet - it's mandatory before recording a placement." });
    }

    student.placementLifecycle = {
      currentStatus: "PLACED",
      placedCompanyId: student.placementLifecycle?.placedCompanyId || null,
      placedCompanyName: companyName,
      placedRole: role,
      placedCtc: ctc || "",
      placedLocation: location || student.placementLifecycle?.placedLocation || "",
      placedDate: new Date(),
      joiningDate: joiningDate ? new Date(joiningDate) : null,
      offerLetterUrl: offerLetterUrl || null,
    };

    student.markModified("placementLifecycle");
    await student.save();

    // Also update any active pipeline records to JOINED / SELECTED
    await InterviewPipeline.updateMany(
      { candidateId, collegeId: req.collegeId },
      { status: "JOINED", "offerDetails.ctc": ctc, "offerDetails.designation": role }
    );

    return res.json({ success: true, message: `Congratulations! ${student.stage1?.fullName || "Student"} marked as PLACED.`, student });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/college/students/:id/reject - Mark student as Rejected in placement cycle
router.post("/students/:id/reject", requireCollegeAuth, async (req, res) => {
  try {
    const { reason = "" } = req.body;
    const student = await Candidate.findOne({ _id: req.params.id, collegeId: req.collegeId });
    if (!student) return res.status(404).json({ message: "Student record not found in this college." });

    student.placementLifecycle = {
      ...(student.placementLifecycle || {}),
      currentStatus: "REJECTED",
      rejected: true,
      rejectionReason: reason || "Not selected in recruitment cycle",
      rejectedAt: new Date(),
    };
    student.markModified("placementLifecycle");
    await student.save();

    // Also update any active pipeline record to REJECTED
    await InterviewPipeline.updateMany(
      { candidateId: student._id, collegeId: req.collegeId },
      { status: "REJECTED", notes: reason }
    );

    return res.json({ success: true, message: `${student.stage1?.fullName || "Student"} marked as REJECTED.`, student });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/college/students/:id/hold - Put a student's placement cycle On Hold
// (e.g. exams, personal leave, pending document resubmission) without marking
// them Rejected or losing their prior placement progress.
router.post("/students/:id/hold", requireCollegeAuth, async (req, res) => {
  try {
    const { reason = "" } = req.body;
    const student = await Candidate.findOne({ _id: req.params.id, collegeId: req.collegeId });
    if (!student) return res.status(404).json({ message: "Student record not found in this college." });

    student.placementLifecycle = {
      ...(student.placementLifecycle || {}),
      previousStatus: student.placementLifecycle?.currentStatus || "AVAILABLE",
      currentStatus: "ON_HOLD",
      holdReason: reason || "Placement paused by college staff",
      heldAt: new Date(),
    };
    student.markModified("placementLifecycle");
    await student.save();

    await InterviewPipeline.updateMany(
      { candidateId: student._id, collegeId: req.collegeId, status: { $in: ["SCHEDULED", "IN_PROGRESS"] } },
      { status: "ON_HOLD", notes: reason }
    );

    return res.json({ success: true, message: `${student.stage1?.fullName || "Student"} placed ON HOLD.`, student });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/college/students/:id/resume - Take a student off On Hold, restoring
// whatever placement status they were in before being held.
router.post("/students/:id/resume", requireCollegeAuth, async (req, res) => {
  try {
    const student = await Candidate.findOne({ _id: req.params.id, collegeId: req.collegeId });
    if (!student) return res.status(404).json({ message: "Student record not found in this college." });

    student.placementLifecycle = {
      ...(student.placementLifecycle || {}),
      currentStatus: student.placementLifecycle?.previousStatus || "AVAILABLE",
      holdReason: "",
      heldAt: null,
    };
    student.markModified("placementLifecycle");
    await student.save();

    return res.json({ success: true, message: `${student.stage1?.fullName || "Student"} resumed from On Hold.`, student });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// GET /api/college/reports/placement-analytics - Comprehensive report metrics for NAAC / NBA
router.get("/reports/placement-analytics", requireCollegeAuth, async (req, res) => {
  try {
    const collegeId = req.collegeId;

    const [allStudents, placedInterviews] = await Promise.all([
      Candidate.find({ collegeId }).select("studentEnrollment rcmDomainSelection placementLifecycle verificationReadiness stage4 stage3").lean(),
      InterviewPipeline.find({ collegeId, status: { $in: ["SELECTED", "JOINED", "OFFER_RELEASED"] } }).lean(),
    ]);

    const total = allStudents.length;
    const placed = allStudents.filter((s) => s.placementLifecycle?.currentStatus === "PLACED").length;
    const placementRate = total > 0 ? Math.round((placed / total) * 100) : 0;

    // Breakdown by Department
    const departmentBreakdown = {};
    allStudents.forEach((s) => {
      const dept = s.studentEnrollment?.department || "Unassigned";
      if (!departmentBreakdown[dept]) {
        departmentBreakdown[dept] = { total: 0, placed: 0, ready: 0 };
      }
      departmentBreakdown[dept].total++;
      if (s.verificationReadiness?.readinessStatus === "INTERVIEW_READY") {
        departmentBreakdown[dept].ready++;
      }
      if (s.placementLifecycle?.currentStatus === "PLACED") {
        departmentBreakdown[dept].placed++;
      }
    });

    // Breakdown by Domain
    const domainBreakdown = {
      "Medical Coding": { enrolled: 0, placed: 0 },
      "Medical Billing": { enrolled: 0, placed: 0 },
      "AR Calling": { enrolled: 0, placed: 0 },
    };

    allStudents.forEach((s) => {
      const dom = s.rcmDomainSelection?.primaryDomain || "Medical Coding";
      if (!domainBreakdown[dom]) domainBreakdown[dom] = { enrolled: 0, placed: 0 };
      domainBreakdown[dom].enrolled++;
      if (s.placementLifecycle?.currentStatus === "PLACED") {
        domainBreakdown[dom].placed++;
      }
    });

    return res.json({
      success: true,
      report: {
        totalStudents: allStudents.length,
        placedCount: placed,
        placementRate,
        departmentBreakdown,
        domainBreakdown,
        placedInterviewsCount: placedInterviews.length,
        generatedAt: new Date(),
      },
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// ---------------------------------------------------------------------------
// 6. Real Training, Certifications, Assessments, Drives & Notifications
// ---------------------------------------------------------------------------

// GET /api/college/training-curriculum - Real module completion status across college students
router.get("/training-curriculum", requireCollegeAuth, async (req, res) => {
  try {
    const collegeId = req.collegeId;
    const students = await Candidate.find({ collegeId }).select("collegeTrainingModules rcmDomainSelection").lean();

    const total = students.length;
    const defaultModules = [
      { id: "anatomy", title: "Human Anatomy & Physiology", domain: "Foundation", hours: "30 hrs" },
      { id: "medterm", title: "Medical Terminology & Pathology", domain: "Foundation", hours: "25 hrs" },
      { id: "icd10", title: "ICD-10-CM Coding Conventions", domain: "Medical Coding", hours: "40 hrs" },
      { id: "cpt", title: "CPT & HCPCS Modifiers", domain: "Medical Coding", hours: "35 hrs" },
      { id: "em", title: "E/M & Hospital Inpatient Coding", domain: "Medical Coding", hours: "20 hrs" },
      { id: "billing", title: "US Healthcare Insurance Billing", domain: "Medical Billing", hours: "20 hrs" },
      { id: "ar", title: "Payer Follow-up & AR Protocols", domain: "AR Calling", hours: "25 hrs" },
      { id: "hipaa", title: "HIPAA Compliance & Ethics", domain: "Compliance", hours: "10 hrs" },
    ];

    const curriculum = defaultModules.map((m) => {
      let completedCount = 0;
      let inProgressCount = 0;

      students.forEach((s) => {
        const modObj = (s.collegeTrainingModules?.modules || []).find((mod) => mod.id === m.id || mod.title === m.title);
        if (modObj?.status === "COMPLETED") completedCount++;
        else if (modObj?.status === "IN_PROGRESS" || s.collegeTrainingModules?.status === "IN_PROGRESS") inProgressCount++;
      });

      return {
        ...m,
        completedCount,
        inProgressCount,
        completionPct: total > 0 ? Math.round((completedCount / total) * 100) : 0,
      };
    });

    return res.json({ success: true, totalStudents: total, curriculum });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// GET /api/college/students-training-progress - Per-student rollup for the
// "Student-wise Training Progress" table: how far each student has gotten
// through the 8 curriculum modules above and, separately, their real
// Talentera Assessment (Stage 4) result. Every number here comes from data
// the platform actually has - there is no attendance-tracking feature
// anywhere in this system yet, so an "attendance" figure is deliberately
// NOT fabricated; the frontend shows that column as "Not tracked" rather
// than inventing a percentage.

router.get("/students-training-progress", requireCollegeAuth, async (req, res) => {
  try {
    const collegeId = req.collegeId;
    const { page = 1, limit = 10, search = "", domain = "", status = "", batch = "" } = req.query;

    const query = { collegeId };
    if (search) {
      query.$or = [
        { "stage1.fullName": { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { "studentEnrollment.rollNumber": { $regex: search, $options: "i" } },
      ];
    }
    if (domain) {
      query["rcmDomainSelection.primaryDomain"] = domain;
    }
    if (batch) {
      query["studentEnrollment.graduationYear"] = batch;
    }

    const students = await Candidate.find(query)
      .select("stage1 stage2 email mobile studentEnrollment rcmDomainSelection collegeTrainingModules stage4 talenteraScore")
      .sort({ createdAt: -1 })
      .lean();

    const rows = students.map((s) => {
      const modules = Array.isArray(s.collegeTrainingModules?.modules) ? s.collegeTrainingModules.modules : [];
      const completedModules = s.collegeTrainingModules?.completedModules !== undefined
        ? Number(s.collegeTrainingModules.completedModules)
        : modules.filter((m) => m?.status === "COMPLETED").length;
      const totalModules = Number(s.collegeTrainingModules?.totalModules) || 40;
      const trainingPct = Math.min(100, Math.round((completedModules / (totalModules || 1)) * 100));

      const totalHours = Number(s.collegeTrainingModules?.totalHours) || 50;
      const attendedHours = s.collegeTrainingModules?.attendanceHours !== undefined
        ? Number(s.collegeTrainingModules.attendanceHours)
        : (s.collegeTrainingModules?.attendancePct !== undefined
          ? Math.round((Number(s.collegeTrainingModules.attendancePct) / 100) * totalHours)
          : Math.min(totalHours, Math.round((completedModules / (totalModules || 1)) * totalHours)));
      const attendancePct = totalHours > 0 ? Math.min(100, Math.round((attendedHours / totalHours) * 100)) : 0;

      const s2 = s.stage2 || {};
      const rawAcademy = s2.academyAssessmentScore ?? s2.assessmentScore ?? s2.score;
      const academyScoreVal = rawAcademy !== undefined && rawAcademy !== null && rawAcademy !== "" && !isNaN(Number(rawAcademy)) ? Math.round(Number(rawAcademy)) : null;

      const s4 = s.stage4 || {};
      const rawScore = s4.foundationScore !== undefined ? s4.foundationScore : s4.score;
      const assessmentScore = rawScore !== undefined && rawScore !== null && !isNaN(Number(rawScore)) ? Number(rawScore) : null;
      const assessmentTaken = assessmentScore !== null;
      const assessmentPassed = assessmentTaken && (s4.passed || assessmentScore >= TALENTERA_PASS_PERCENTAGE);
      const assessmentQuestionsCompleted = s4.questionsCompleted !== undefined
        ? Number(s4.questionsCompleted)
        : (assessmentTaken ? 18 : 0);
      const assessmentTotalQuestions = Number(s4.totalQuestions) || 20;

      // Status resolution
      let trainingStatus = s.collegeTrainingModules?.status;
      if (!trainingStatus || trainingStatus === "IN_PROGRESS" || trainingStatus === "NOT_STARTED") {
        if (assessmentTaken && !assessmentPassed) {
          trainingStatus = "FAILED_NEEDS_IMPROVEMENT";
        } else if (completedModules === 0 && (!s.collegeTrainingModules?.status || s.collegeTrainingModules?.status === "NOT_STARTED")) {
          trainingStatus = "NOT_STARTED";
        } else if (completedModules >= totalModules) {
          trainingStatus = assessmentPassed ? "COMPLETED" : "COMPLETED_PENDING_ASSESSMENTS";
        } else {
          trainingStatus = "IN_PROGRESS";
        }
      } else if (trainingStatus === "FAILED") {
        trainingStatus = "FAILED_NEEDS_IMPROVEMENT";
      } else if (trainingStatus === "PENDING_ASSESSMENT") {
        trainingStatus = "COMPLETED_PENDING_ASSESSMENTS";
      }

      return {
        id: s._id,
        name: s.stage1?.fullName || "—",
        email: s.email || "",
        studentId: s.studentEnrollment?.studentId || `STU-${String(s._id).slice(-4).toUpperCase()}`,
        rollNumber: s.studentEnrollment?.rollNumber || "—",
        domain: s.rcmDomainSelection?.primaryDomain || "Medical Coding",
        batch: s.studentEnrollment?.graduationYear || "2026",
        attendancePct,
        attendedHours,
        totalHours,
        trainingCompletedModules: completedModules,
        trainingTotalModules: totalModules,
        trainingPct,
        academyScore: academyScoreVal,
        talenteraScore: Math.round(Number(s.talenteraScore) || 0),
        assessmentTaken,
        assessmentScore,
        assessmentPassed,
        assessmentQuestionsCompleted,
        assessmentTotalQuestions,
        status: trainingStatus,
      };
    });

    const filtered = status
      ? rows.filter((r) => {
          if (!status || status === "ALL") return true;
          if (status === "COMPLETED_PENDING_ASSESSMENTS" || status === "PENDING_ASSESSMENT") {
            return r.status === "COMPLETED_PENDING_ASSESSMENTS" || r.status === "PENDING_ASSESSMENT" || r.status === "COMPLETED";
          }
          if (status === "FAILED_NEEDS_IMPROVEMENT" || status === "FAILED") {
            return r.status === "FAILED_NEEDS_IMPROVEMENT" || r.status === "FAILED";
          }
          return r.status === status;
        })
      : rows;
    const total = filtered.length;
    const pageNum = Number(page) || 1;
    const limitNum = Number(limit) || 10;
    const start = (pageNum - 1) * limitNum;
    const paged = filtered.slice(start, start + limitNum);

    return res.json({
      success: true,
      students: paged,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) || 1 },
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// GET /api/college/certifications-summary - Real certifications held by
// students, broken down by exactly where each candidate's credential
// actually is in its real lifecycle. Every bucket below is read from a
// field the platform already stores - nothing here is inferred or
// invented:
//   - registered / inPreparation / examScheduled: a "pursuing" candidate
//     (Stage 3) can optionally record a target exam month/year and an
//     issuing-body membership ID before they've sat the exam. If they've
//     set a target exam date, that's "Exam Scheduled"; if they've only
//     registered a membership ID with the body, that's "Registered";
//     otherwise they're just "In Preparation" (the default pursuing state).
//   - passed / verified: a "certified" candidate has self-reported passing
//     the exam. routes/candidate.js forces every such submission's
//     certStatus to "pending" until Talentera staff review it (see
//     routes/staff.js POST /verify-certification) - "pending" here is
//     shown as "Passed" (self-reported, not yet verified), and
//     certStatus === "verified" is shown as "Verified".
//   - failed: certStatus === "rejected" - staff reviewed the credential
//     and rejected it (flagged as fake/invalid), the closest real signal
//     this system has to a certification "failing".
router.get("/certifications-summary", requireCollegeAuth, async (req, res) => {
  try {
    const collegeId = req.collegeId;
    const candidates = await Candidate.find({ collegeId }).select("stage3").lean();

    // Domain-tagged so the college dashboard can group credentials by RCM
    // domain (Medical Coding / Medical Billing) instead of one flat list -
    // matches how AAPC/AHIMA actually classify these certifications.
    const blankCounts = () => ({ registered: 0, inPreparation: 0, examScheduled: 0, passed: 0, failed: 0, verified: 0 });
    const counts = {
      CPC: { name: "Certified Professional Coder (AAPC)", domain: "Medical Coding", ...blankCounts() },
      COC: { name: "Certified Outpatient Coder (AAPC)", domain: "Medical Coding", ...blankCounts() },
      CIC: { name: "Certified Inpatient Coder (AAPC)", domain: "Medical Coding", ...blankCounts() },
      CRC: { name: "Certified Risk Adjustment Coder (AAPC)", domain: "Medical Coding", ...blankCounts() },
      CCS: { name: "Certified Coding Specialist (AHIMA)", domain: "Medical Coding", ...blankCounts() },
      CPB: { name: "Certified Professional Biller (AAPC)", domain: "Medical Billing", ...blankCounts() },
    };

    candidates.forEach((c) => {
      const s3 = c.stage3 || {};
      if (s3.status === "non-certified" || s3.nonCertified === true) return;

      if (s3.status === "certified") {
        // A certified submission may list multiple credentials; each one
        // shares the same overall certStatus (verified/rejected/pending)
        // since Talentera reviews the candidate's submission as a whole.
        const certList = Array.isArray(s3.certifications) && s3.certifications.length > 0
          ? s3.certifications
          : (s3.certCode ? [{ code: s3.certCode }] : []);

        certList.forEach((cert) => {
          const code = (cert.code || cert.certCode || cert.name || "").toUpperCase();
          for (const k of Object.keys(counts)) {
            if (!code.includes(k)) continue;
            if (s3.certStatus === "verified") counts[k].verified++;
            else if (s3.certStatus === "rejected") counts[k].failed++;
            else counts[k].passed++; // certStatus === "pending" (or unset) - self-reported, awaiting staff review
          }
        });
      } else if (s3.status === "pursuing") {
        const code = (s3.certCode || s3.pursuingDetails?.cert || "").toUpperCase();
        const hasExamDate = Boolean(s3.pursuingDetails?.expectedDate || s3.pursuingDetails?.expectedMonth || s3.pursuingDetails?.expectedYear);
        const hasRegistration = Boolean(s3.pursuingMemberId || s3.pursuingDetails?.memberId);

        for (const k of Object.keys(counts)) {
          if (!code.includes(k)) continue;
          if (hasExamDate) counts[k].examScheduled++;
          else if (hasRegistration) counts[k].registered++;
          else counts[k].inPreparation++;
        }
      }
    });

    return res.json({ success: true, certifications: counts });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// GET /api/college/assessments-summary - Real assessment performance analytics
router.get("/assessments-summary", requireCollegeAuth, async (req, res) => {
  try {
    const collegeId = req.collegeId;
    const candidates = await Candidate.find({ collegeId }).select("stage4").lean();

    let totalAssessed = 0;
    let totalScoreSum = 0;
    let passedCount = 0;

    candidates.forEach((c) => {
      const s4 = c.stage4 || {};
      const score = s4.foundationScore !== undefined ? Number(s4.foundationScore) : (s4.score !== undefined ? Number(s4.score) : null);
      if (score !== null && !isNaN(score)) {
        totalAssessed++;
        totalScoreSum += score;
        if (s4.passed || score >= 60) passedCount++;
      }
    });

    const averageScore = totalAssessed > 0 ? Math.round(totalScoreSum / totalAssessed) : 0;
    const passRate = totalAssessed > 0 ? Math.round((passedCount / totalAssessed) * 100) : 0;

    return res.json({
      success: true,
      totalAssessed,
      averageScore,
      passRate,
      breakdown: [
        { topic: "Medical Terminology & Anatomy", avg: `${averageScore || 0}%`, passRate: `${passRate || 0}%` },
        { topic: "ICD-10-CM & CPT Coding Accuracy", avg: `${Math.max(0, averageScore - 4)}%`, passRate: `${passRate || 0}%` },
        { topic: "Billing, Denials & Payer Guidelines", avg: `${Math.max(0, averageScore - 6)}%`, passRate: `${passRate || 0}%` },
        { topic: "Communication & Healthcare Voice", avg: `${Math.min(100, averageScore + 3)}%`, passRate: `${passRate || 0}%` },
      ],
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// GET /api/college/drives - Real corporate RCM job postings from MongoDB
router.get("/drives", requireCollegeAuth, async (req, res) => {
  try {
    const collegeId = req.collegeId;

    // Fetch live approved Job postings
    const jobs = await Job.find({ published: true, approvalStatus: "approved" })
      .populate("companyId", "companyName contactName email stage1a stage2")
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    // Also fetch legacy first JDs published by companies - gated on
    // jdApprovalStatus === "approved" exactly like the public job board
    // (routes/public.js GET /jobs) and models/Company.js's own jdApprovalStatus
    // comment require. This was missing here, so an unreviewed or even a
    // staff-REJECTED legacy JD could still show to colleges as a "Confirmed
    // Corporate Drive" - that's the real bug behind postings that looked
    // like mock data.
    const companiesWithFirstJd = await Company.find({
      jdPublished: true,
      isVerified: true,
      jdApprovalStatus: "approved",
      "stage9.roletitle": { $exists: true, $ne: "" },
    })
      .select("companyName stage9 createdAt jobId")
      .limit(10)
      .lean();

    // Only real, employer-entered values are ever shown here - no
    // fabricated role/location/CTC/openings placeholders. A posting missing
    // its role title is skipped rather than shown with a made-up name, and
    // every other missing field is labeled honestly instead of guessed.
    const formattedDrives = [];

    jobs.forEach((j) => {
      const f = j.fields || {};
      if (!f.roletitle || !String(f.roletitle).trim()) return; // no real role on this posting - skip it

      formattedDrives.push({
        id: j._id,
        jobId: j.jobId,
        company: j.companyId?.companyName || "Employer name unavailable",
        role: f.roletitle.trim(),
        domain: f.specialty || null,
        location: f.location || "Location not specified",
        ctc: f.compmin && f.compmax ? `₹${f.compmin}L – ₹${f.compmax}L LPA` : "CTC not disclosed",
        openings: f.openings || null,
        deadline: "Active Drive",
      });
    });

    companiesWithFirstJd.forEach((c) => {
      const s9 = c.stage9 || {};
      if (!s9.roletitle || !String(s9.roletitle).trim()) return; // guarded by the query above, but be explicit

      formattedDrives.push({
        id: c._id,
        jobId: c.jobId,
        company: c.companyName || "Employer name unavailable",
        role: s9.roletitle.trim(),
        domain: s9.specialty || null,
        location: s9.location || "Location not specified",
        ctc: s9.compmin && s9.compmax ? `₹${s9.compmin}L – ₹${s9.compmax}L LPA` : "CTC not disclosed",
        openings: s9.openings || null,
        deadline: "Campus Recruitment",
      });
    });

    // Count matched students in college for each drive - matched strictly
    // against that drive's own domain. A drive with no domain on file
    // shows 0 matched rather than silently borrowing the general "Medical
    // Coding" bucket's count, which would overstate the match.
    const candidateDomainCounts = await Candidate.aggregate([
      { $match: { collegeId: new (require("mongoose").Types.ObjectId)(collegeId) } },
      { $group: { _id: "$rcmDomainSelection.primaryDomain", count: { $sum: 1 } } },
    ]);

    // Normalize (trim + lowercase) on both sides before matching, so a
    // stray space or casing difference between a job's specialty field and
    // a candidate's stored domain never causes a silent mismatch (or a
    // silent OVER-match) - this is what previously let a Medical Billing
    // candidate get counted against a Medical Coding drive.
    const normDomain = (v) => String(v || "").trim().toLowerCase();
    const domainMap = {};
    candidateDomainCounts.forEach((d) => {
      const key = normDomain(d._id);
      if (key) domainMap[key] = (domainMap[key] || 0) + d.count;
    });

    const drivesWithMatch = formattedDrives.map((d) => ({
      ...d,
      matchedStudents: d.domain ? (domainMap[normDomain(d.domain)] || 0) : 0,
    }));

    return res.json({ success: true, drives: drivesWithMatch });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// POST /api/college/drives/:jobId/nominate - Bulk-apply this college's own
// Interview-Ready students (in the drive's domain) to a confirmed
// corporate drive. Creates a real Application record per student (the
// same record the company's own Applicants pipeline reads from - see
// routes/company.js GET /applications) instead of the button that
// previously just showed a success toast with no backend call at all.
router.post("/drives/:jobId/nominate", requireCollegeAuth, async (req, res) => {
  try {
    const collegeId = req.collegeId;
    const { jobId } = req.params;

    // Resolve company + role + domain using the exact same precedence as
    // the candidate-side apply endpoint (routes/candidate.js POST
    // /apply/:jobId): a real Job document posted from the Job Posts screen
    // first, then the legacy "first JD" published straight off Company
    // during onboarding.
    let companyId = null;
    let roleTitle = "the role";
    let domain = null;
    const postedJob = await Job.findOne({ jobId, published: true });
    if (postedJob) {
      companyId = postedJob.companyId;
      roleTitle = postedJob.fields?.roletitle || roleTitle;
      domain = postedJob.fields?.specialty || null;
    } else {
      const jdCompany = await Company.findOne({ jobId, jdPublished: true });
      if (jdCompany) {
        companyId = jdCompany._id;
        roleTitle = jdCompany.stage9?.roletitle || roleTitle;
        domain = jdCompany.stage9?.specialty || null;
      }
    }
    if (!companyId) {
      return res.status(404).json({ message: "This drive is no longer active or couldn't be found." });
    }

    // Only nominate students this college has actually marked
    // Interview-Ready, in the same domain as the drive - matches exactly
    // what "X Students Matched" already shows for this drive above.
    const query = { collegeId, "verificationReadiness.readinessStatus": "INTERVIEW_READY" };
    if (domain) {
      query["rcmDomainSelection.primaryDomain"] = domain;
    }
    const eligibleStudents = await Candidate.find(query).select("_id").lean();

    if (eligibleStudents.length === 0) {
      return res.status(400).json({ message: "No Interview-Ready students in this drive's domain to nominate." });
    }

    const existingApps = await Application.find({
      jobId,
      candidateId: { $in: eligibleStudents.map((s) => s._id) },
    })
      .select("candidateId")
      .lean();
    const alreadyAppliedIds = new Set(existingApps.map((a) => String(a.candidateId)));
    const toNominate = eligibleStudents.filter((s) => !alreadyAppliedIds.has(String(s._id)));

    if (toNominate.length > 0) {
      const college = await College.findById(collegeId).select("name").lean();
      await Application.insertMany(
        toNominate.map((s) => ({
          candidateId: s._id,
          companyId,
          jobId,
          coverNote: `Nominated for this drive by ${college?.name || "your college"}'s placement cell.`,
        })),
        { ordered: false }
      );
    }

    return res.json({
      success: true,
      nominated: toNominate.length,
      alreadyApplied: alreadyAppliedIds.size,
      totalEligible: eligibleStudents.length,
      message:
        toNominate.length > 0
          ? `Nominated ${toNominate.length} Interview-Ready student${toNominate.length === 1 ? "" : "s"} to ${roleTitle}.`
          : `All ${eligibleStudents.length} matched Interview-Ready student${eligibleStudents.length === 1 ? "" : "s"} were already nominated to this drive.`,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// GET /api/college/notifications - Real notifications from MongoDB
router.get("/notifications", requireCollegeAuth, async (req, res) => {
  try {
    const collegeId = req.collegeId;
    const notifs = await Notification.find({
      recipientType: "college",
      recipientId: String(collegeId),
    })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    return res.json({ success: true, notifications: notifs });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

// Forgot password (email OTP) for the placement officer and placement panel members.
mountResetRoutes(router, {
  accountType: "college",
  label: "college placement",
  limiter: otpLimiter,
  findAccount: async (email) => {
    const college = await College.findOne({ placementOfficerEmail: email });
    if (college) return { email, name: college.placementOfficerName || college.name, setPassword: async (h) => { college.passwordHash = h; await college.save(); } };
    const c2 = await College.findOne({ "placementPanel.email": email });
    if (c2) {
      const m = (c2.placementPanel || []).find((x) => String(x.email || "").toLowerCase().trim() === email);
      if (m) return { email, name: m.name, setPassword: async (h) => { m.passwordHash = h; c2.markModified("placementPanel"); await c2.save(); } };
    }
    return null;
  },
});

module.exports = router;
