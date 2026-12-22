// One source for the public site address used in emails and links.
// APP_URL (or FRONTEND_URL) in the server's environment decides it; without one, the live site address is used.
const LIVE_SITE = "https://talentera.in";

// The site moved off Vercel. A server still configured with the old address must not put it in emails.
const isRetired = (url) => /^(https?:\/\/)?[^/]*\.vercel\.app(:\d+)?(\/|$)/i.test(url);
const isLocal = (url) => /localhost|127\.0\.0\.1/i.test(url);

function appUrl() {
  const usable = [process.env.APP_URL, process.env.FRONTEND_URL].map((u) => String(u || "").trim()).find((u) => u && !isRetired(u));
  if (usable) return usable.replace(/\/+$/, "");
  const origins = String(process.env.CLIENT_ORIGINS || "").split(",").map((o) => o.trim()).filter((o) => o && !isRetired(o));
  const pub = origins.find((o) => !isLocal(o));
  const fallback = process.env.NODE_ENV === "production" ? LIVE_SITE : origins[0] || "http://localhost:5173";
  return (pub || fallback).replace(/\/+$/, "");
}
module.exports = { appUrl };
