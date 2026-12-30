const express = require("express");
const Company = require("../models/Company");
const { requireCompanyAuth } = require("../middleware/auth");
const { hasPermission } = require("../utils/companyAccess");
const logger = require("../utils/logger");
const Notification = require("../models/Notification");
const hooks = require("../utils/companyHooks");
const CompanyHookLog = require("../models/CompanyHookLog");

const router = express.Router();
router.use(requireCompanyAuth);

async function requireIntegrationsView(req, res, next) {
  if (await hasPermission(req, "integrations.view")) return next();
  return res.status(403).json({ message: "Technical Department / integration access required." });
}

async function requireIntegrationsManage(req, res, next) {
  if (await hasPermission(req, "integrations.manage")) return next();
  return res.status(403).json({ message: "Integration management permission required." });
}

const DEFAULT_INTEGRATIONS = {
  atsProvider: "none",
  atsWebhookUrl: "",
  hrisProvider: "none",
  calendarProvider: "none", // google_meet | zoom | ms_teams | none
  slackWebhookUrl: "",
  ssoEnabled: false,
  apiAccessRequested: false,
  notes: "",
  toolsList: [],
  status: "not_configured", // not_configured | requested | configured
};

// GET /api/company/integrations - Load company's tool & plug-in settings
router.get("/", requireIntegrationsView, async (req, res) => {
  try {
    const company = await Company.findById(req.companyId).select("companyName stage8").lean();
    if (!company) return res.status(404).json({ message: "Company not found." });
    const saved = (company.stage8 && company.stage8.integrations) || {};
    res.json({ integrations: { ...DEFAULT_INTEGRATIONS, ...saved } });
  } catch (err) {
    logger.error(`Fetch integrations error: ${err.message}`);
    res.status(500).json({ message: "Could not load integrations." });
  }
});

// GET /api/company/integrations/activity - the latest deliveries to the company's tools (kept for 30 days)
router.get("/activity", requireIntegrationsView, async (req, res) => {
  try {
    const rows = await CompanyHookLog.find({ companyId: req.companyId }).sort({ at: -1 }).limit(100).lean();
    res.json({ activity: rows.map((r) => ({ id: String(r._id), tool: r.tool, title: r.title, test: Boolean(r.test), ok: r.ok, status: r.status || 0, at: r.at })) });
  } catch (err) {
    logger.error(`Integration activity error: ${err.message}`);
    res.status(500).json({ message: "Could not load the activity." });
  }
});

// PUT /api/company/integrations - Save ATS/HRIS webhooks, calendar, plug-ins, and API requests
router.put("/", requireIntegrationsManage, async (req, res) => {
  try {
    const company = await Company.findById(req.companyId);
    if (!company) return res.status(404).json({ message: "Company not found." });
    const b = req.body || {};
    const problem = hooks.urlProblem(String(b.slackWebhookUrl || "").trim(), "slack") || hooks.urlProblem(String(b.atsWebhookUrl || "").trim(), "webhook");
    if (problem) return res.status(400).json({ message: problem });
    const before = (company.stage8 && company.stage8.integrations) || {};
    const integrations = {
      atsProvider: String(b.atsProvider || "none").trim(),
      atsWebhookUrl: String(b.atsWebhookUrl || "").trim().slice(0, 500),
      hrisProvider: String(b.hrisProvider || "none").trim(),
      calendarProvider: String(b.calendarProvider || "none").trim(),
      slackWebhookUrl: String(b.slackWebhookUrl || "").trim().slice(0, 500),
      ssoEnabled: Boolean(b.ssoEnabled),
      apiAccessRequested: Boolean(b.apiAccessRequested),
      notes: String(b.notes || "").trim().slice(0, 1000),
      toolsList: Array.isArray(b.toolsList)
        ? b.toolsList.map((t) => String(t || "").trim()).filter(Boolean).slice(0, 30)
        : [],
      status: b.slackWebhookUrl || b.atsWebhookUrl ? "configured" : b.apiAccessRequested || b.ssoEnabled || (Array.isArray(b.toolsList) && b.toolsList.length > 0) ? "requested" : "not_configured",
      updatedAt: new Date().toISOString(),
    };
    company.stage8 = { ...(company.stage8 || {}), integrations };
    company.markModified("stage8");
    await company.save();

    // Tools Talentera has to connect: tell the team when the list changes.
    const wants = (x) => [...(x.toolsList || []), ...(x.ssoEnabled ? ["Single sign-on"] : []), ...(x.apiAccessRequested ? ["API key"] : [])].sort().join(", ");
    if (wants(integrations) && wants(integrations) !== wants(before)) {
      Promise.resolve(Notification.create({ recipientType: "staff", recipientId: "staff", type: "system", title: "Tool connection requested", message: `${company.companyName || company.email} wants: ${wants(integrations)}.${integrations.notes ? ` Note: ${integrations.notes.slice(0, 200)}` : ""}`, meta: { companyId: String(company._id) } })).catch((e) => logger.warn(`Integration request notice failed: ${e.message}`));
    }

    res.json({ integrations, message: "Integration settings saved." });
  } catch (err) {
    logger.error(`Save integrations error: ${err.message}`);
    res.status(500).json({ message: "Could not save integrations." });
  }
});

// POST /api/company/integrations/test { tool: "slack" | "webhook" } - send a test message to the saved address
router.post("/test", requireIntegrationsManage, async (req, res) => {
  try {
    const tool = req.body.tool === "slack" ? "slack" : "webhook";
    const company = await Company.findById(req.companyId).select("companyName stage8").lean();
    const cfg = (company && company.stage8 && company.stage8.integrations) || {};
    const url = tool === "slack" ? cfg.slackWebhookUrl : cfg.atsWebhookUrl;
    if (!url) return res.status(400).json({ message: "Save the address first, then send a test." });
    const r = await hooks.sendTo(tool, url, { type: "test", title: "Test from Talentera", message: "Your hiring updates will arrive here.", company: company.companyName });
    hooks.logDelivery(req.companyId, tool, "Test from Talentera", r, true);
    if (!r.ok) return res.status(400).json({ message: r.status ? `The other side answered with an error (${r.status}). Check the address.` : "We could not reach this address. Check that it is correct." });
    return res.json({ message: tool === "slack" ? "Test sent. Check your Slack channel." : "Test sent and accepted." });
  } catch (err) {
    logger.error(`Integration test error: ${err.message}`);
    return res.status(500).json({ message: "Could not send the test." });
  }
});

module.exports = router;
