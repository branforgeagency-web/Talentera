// One source for the public site address used in emails and links.
// Set APP_URL in the server's environment (e.g. https://your-aws-domain). No hard-coded hosting domains.
function appUrl() {
  const fromEnv = process.env.APP_URL || process.env.FRONTEND_URL || "";
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  const origins = String(process.env.CLIENT_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean);
  const pub = origins.find((o) => !/localhost|127\.0\.0\.1/i.test(o));
  return (pub || origins[0] || "http://localhost:5173").replace(/\/$/, "");
}
module.exports = { appUrl };
