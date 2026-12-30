const express = require("express");
const Company = require("../models/Company");
const CompanyInvoice = require("../models/CompanyInvoice");
const CompanyPayment = require("../models/CompanyPayment");
const { requireCompanyAuth } = require("../middleware/auth");
const { hasPermission } = require("../utils/companyAccess");
const { getPlan, BILLING_ENABLED = false } = require("../config/plans");
const { billingView } = require("../utils/companyBilling");
const { GSTIN_RE, PAN_RE } = require("../utils/companyDraft");
const { cashfreeVerificationService: cashfree } = require("../utils/cashfreeVerificationService");
const logger = require("../utils/logger");

const router = express.Router();
router.use(requireCompanyAuth);

async function requireFinanceView(req, res, next) {
  if (await hasPermission(req, "finance.view")) return next();
  return res.status(403).json({ message: "Finance / Billing access is required to view this section." });
}

async function requireFinancePay(req, res, next) {
  if (await hasPermission(req, "finance.pay")) return next();
  return res.status(403).json({ message: "Finance edit permission is required to update billing details." });
}

// GET /api/company/finance/summary - Charges, GST profile, invoices, and payment history
router.get("/summary", requireFinanceView, async (req, res) => {
  try {
    const [company, invoices, payments] = await Promise.all([
      Company.findById(req.companyId)
        .select("companyName email plan planAssignedAt kycStatus stage1a stage8 seatLimits")
        .lean(),
      CompanyInvoice.find({ companyId: req.companyId }).sort({ createdAt: -1 }).lean(),
      CompanyPayment.find({ companyId: req.companyId }).sort({ paidAt: -1 }).lean(),
    ]);
    if (!company) return res.status(404).json({ message: "Company not found." });

    const plan = getPlan(company.plan);
    const bills = billingView(invoices, payments);

    const s1a = company.stage1a || {};
    const billingProfile = company.stage8?.billingProfile || {};

    res.json({
      plan: {
        id: plan.id,
        name: plan.name,
        monthlyPriceInr: plan.monthlyPriceInr,
        maxActiveJobPosts: plan.maxActiveJobPosts,
        charging: BILLING_ENABLED, // false: plan charges are not switched on yet
      },
      seatLimits: company.seatLimits || {},
      gstProfile: {
        legalName: billingProfile.legalName || s1a.legalname || company.companyName || "",
        gstin: billingProfile.gstin || s1a.gstin || "",
        pan: billingProfile.pan || s1a.pan || "",
        address: billingProfile.address || s1a.regaddress || "",
        state: billingProfile.state || s1a.state || "",
        billingEmail: billingProfile.billingEmail || company.email || "",
        kycStatus: company.kycStatus || "pending",
        gstCheck: billingProfile.gstCheck || null,
      },
      ...bills,
    });
  } catch (err) {
    logger.error(`Company finance summary error: ${err.message}`);
    res.status(500).json({ message: "Could not load finance summary." });
  }
});

// PUT /api/company/finance/billing-profile - Update company GST & billing contact details
router.put("/billing-profile", requireFinancePay, async (req, res) => {
  try {
    const company = await Company.findById(req.companyId);
    if (!company) return res.status(404).json({ message: "Company not found." });

    const b = req.body || {};
    const billingProfile = {
      legalName: String(b.legalName || "").trim(),
      gstin: String(b.gstin || "").trim().toUpperCase(),
      pan: String(b.pan || "").trim().toUpperCase(),
      address: String(b.address || "").trim(),
      state: String(b.state || "").trim(),
      billingEmail: String(b.billingEmail || "").trim().toLowerCase(),
      updatedAt: new Date().toISOString(),
    };
    const problem = billingProfile.gstin && !GSTIN_RE.test(billingProfile.gstin) ? "The GSTIN is not valid. It must look like 33AAAAA0000A1Z5."
      : billingProfile.pan && !PAN_RE.test(billingProfile.pan) ? "The PAN is not valid. It must look like AAAAA0000A."
        : billingProfile.gstin && billingProfile.pan && billingProfile.gstin.slice(2, 12) !== billingProfile.pan ? "The PAN does not match the GSTIN. Characters 3 to 12 of the GSTIN are the PAN."
          : billingProfile.billingEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billingProfile.billingEmail) ? "Enter a valid billing email address." : "";
    if (problem) return res.status(400).json({ message: problem });

    // A GST check belongs to the number it was made for.
    const checked = company.stage8?.billingProfile?.gstCheck;
    if (checked && checked.gstin === billingProfile.gstin) billingProfile.gstCheck = checked;
    company.stage8 = { ...(company.stage8 || {}), billingProfile };
    company.markModified("stage8");
    await company.save();

    res.json({ billingProfile, message: "Billing & GST profile updated." });
  } catch (err) {
    logger.error(`Update billing profile error: ${err.message}`);
    res.status(500).json({ message: "Could not update billing profile." });
  }
});

// POST /api/company/finance/verify-gst - look the saved GSTIN up in the GST records
router.post("/verify-gst", requireFinancePay, async (req, res) => {
  try {
    const company = await Company.findById(req.companyId);
    if (!company) return res.status(404).json({ message: "Company not found." });
    const saved = company.stage8?.billingProfile || {};
    const gstin = String(saved.gstin || company.stage1a?.gstin || "").trim().toUpperCase();
    if (!GSTIN_RE.test(gstin)) return res.status(400).json({ message: gstin ? "The GSTIN is not valid. It must look like 33AAAAA0000A1Z5." : "Add your GSTIN first." });
    // Only the live service reads the real GST records. The test service and the built-in example answer must never show as verified.
    const notLive = () => res.json({ verified: false, formatOk: true, message: "The GSTIN format is correct. The live check with the GST records is not switched on yet." });
    if (!cashfree.isProduction || /sandbox/i.test(cashfree.baseUrl || "")) return notLive();
    let r;
    try { r = await cashfree.verifyGstin(gstin, saved.legalName || company.companyName); }
    catch (e) { return res.status(400).json({ message: e.message || "The GSTIN could not be verified." }); }
    if (r.provider === "cashfree_simulator") return notLive();
    if (!r.verified || !/^active$/i.test(r.status || "Active")) return res.status(400).json({ message: "This GSTIN is not active in the GST records." });
    const gstCheck = { gstin, verified: true, legalName: r.legalName || "", at: new Date().toISOString() };
    company.stage8 = { ...(company.stage8 || {}), billingProfile: { ...saved, gstin, gstCheck } };
    company.markModified("stage8");
    await company.save();
    return res.json({ verified: true, gstCheck, message: `Verified: ${gstCheck.legalName || gstin}.` });
  } catch (err) {
    logger.error(`GST check error: ${err.message}`);
    return res.status(500).json({ message: "Could not check the GSTIN. Please try again." });
  }
});

module.exports = router;
