/**
 * Sends a company's hiring notices to its own tools: a Slack channel (incoming webhook) and / or a webhook of its ATS or other system.
 * The addresses come from the company (Setup > Integrations), so only public https addresses are ever contacted.
 */
const dns = require("dns");
const https = require("https");
const net = require("net");
const mongoose = require("mongoose");
const logger = require("./logger");

const TIMEOUT_MS = 6000;

/** Private, local and reserved addresses must never be reached from our server. */
function isPublicIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b, c] = ip.split(".").map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113));
  }
  // IPv6: only global unicast (2000::/3), without the ranges that wrap an IPv4 address or are for documentation
  return net.isIPv6(ip) && /^[23]/i.test(ip) && !/^(2002:|2001:0?db8:|2001:0{0,4}:)/i.test(ip);
}

/** "" when the address may be used, otherwise what is wrong with it. */
function urlProblem(value, tool = "webhook") {
  if (!value) return "";
  let u;
  try { u = new URL(String(value)); } catch { return "Enter a complete web address that starts with https://"; }
  if (u.protocol !== "https:") return "The address must start with https://";
  if (u.username || u.password || (u.port && u.port !== "443")) return "The address cannot contain a user name, a password or a port number.";
  if (tool === "slack") return u.hostname === "hooks.slack.com" && u.pathname.startsWith("/services/") ? "" : "Paste the Slack webhook address. It starts with https://hooks.slack.com/services/";
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if ((net.isIP(host) && !isPublicIp(host)) || /(^|\.)(localhost|local|internal|lan)$/i.test(host) || !host.includes(".")) return "This address is not reachable from the internet.";
  return "";
}

/** Resolves the name and refuses private addresses at the moment of connecting, so a name cannot be re-pointed after a check. */
function publicLookup(hostname, options, cb) {
  dns.lookup(hostname, { ...options, all: true }, (err, list) => {
    if (err) return cb(err);
    if (!list.length || list.some((x) => !isPublicIp(x.address))) return cb(new Error("address is not public"));
    return options.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
  });
}

/** POST json. Resolves { ok, status } and never throws; redirects are not followed. */
function postJson(url, body) {
  return new Promise((resolve) => {
    try {
      const data = Buffer.from(JSON.stringify(body));
      const req = https.request(url, { method: "POST", lookup: publicLookup, timeout: TIMEOUT_MS, headers: { "Content-Type": "application/json", "Content-Length": data.length, "User-Agent": "Talentera-Webhook" } }, (res) => {
        res.resume();
        resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode });
      });
      req.on("timeout", () => req.destroy(new Error("timeout")));
      req.on("error", (e) => resolve({ ok: false, status: 0, error: e.message }));
      req.end(data);
    } catch (e) { resolve({ ok: false, status: 0, error: e.message }); }
  });
}

const slackText = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const bodyFor = (tool, n) => (tool === "slack"
  ? { text: `*${slackText(n.title)}*\n${slackText(n.message)}` }
  : { event: n.type || "notice", title: n.title || "", message: n.message || "", company: n.company || "", at: new Date(n.at || Date.now()).toISOString() });

/** Send one notice to one tool. */
async function sendTo(tool, url, notice) {
  if (!url || urlProblem(url, tool)) return { ok: false, status: 0, error: "address" };
  return module.exports.postJson(url, bodyFor(tool, notice));
}

/** Remember how a delivery went, for the Technical dashboard. Never delays or breaks the sending. */
function logDelivery(companyId, tool, title, r, test = false) {
  if (mongoose.connection.readyState !== 1) return;
  require("../models/CompanyHookLog").create({ companyId, tool, title: String(title || "").slice(0, 200), ok: Boolean(r.ok), status: r.status || 0, test }).catch((e) => logger.warn(`Tool delivery log failed: ${e.message}`));
}

/** Pass a company notification on to the tools the company connected. Best effort: it never delays or breaks the hiring step. */
async function forwardNotice(doc) {
  try {
    if (!doc || doc.recipientType !== "company" || !/^[a-f0-9]{24}$/i.test(String(doc.recipientId))) return;
    const company = await require("../models/Company").findById(doc.recipientId).select("companyName stage8.integrations").lean();
    const cfg = (company && company.stage8 && company.stage8.integrations) || {};
    const notice = { type: doc.type, title: doc.title, message: doc.message, company: company && company.companyName, at: doc.createdAt };
    await Promise.all([["slack", cfg.slackWebhookUrl], ["webhook", cfg.atsWebhookUrl]].filter(([, url]) => url).map(async ([tool, url]) => {
      const r = await sendTo(tool, url, notice);
      module.exports.logDelivery(doc.recipientId, tool, notice.title, r);
      if (!r.ok) logger.warn(`Company tool notice (${tool}) not delivered: ${r.status || r.error}`);
    }));
  } catch (err) { logger.warn(`Company tool notice failed: ${err.message}`); }
}

module.exports = { isPublicIp, urlProblem, postJson, sendTo, logDelivery, forwardNotice };
