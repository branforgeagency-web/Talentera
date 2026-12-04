/**
 * Safe loading + serving of candidate documents.
 * - Remote files only from an allow-listed storage host (stops SSRF through a client-supplied docUrl), https only, no redirects,
 *   size cap and timeout.
 * - Local files only from inside /uploads.
 * - Response headers: allow-listed content types only (so a candidate cannot get HTML/SVG served from our origin), safe filename,
 *   sandboxed, never cached.
 */
const path = require("path");
const fs = require("fs");

const MAX_BYTES = 15 * 1024 * 1024;
const SAFE_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"];

function allowedHosts() {
  const extra = String(process.env.ALLOWED_DOC_HOSTS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  return ["res.cloudinary.com", ...extra];
}

function isAllowedRemote(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    return allowedHosts().some((h) => host === h || host.endsWith("." + h));
  } catch (e) { return false; }
}

/** Returns { ok, buf } or { ok:false, status, message } */
async function loadDocBuffer(docUrl, { fetchImpl } = {}) {
  const raw = String(docUrl || "");
  if (/^https?:/i.test(raw)) {
    if (!isAllowedRemote(raw)) return { ok: false, status: 400, message: "This document is stored in an unsupported location." };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const r = await (fetchImpl || fetch)(raw, { redirect: "manual", signal: ctrl.signal });
      if (!r.ok) return { ok: false, status: 502, message: "Could not fetch the document." };
      const len = Number(r.headers && r.headers.get && r.headers.get("content-length"));
      if (len && len > MAX_BYTES) return { ok: false, status: 413, message: "Document is too large." };
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > MAX_BYTES) return { ok: false, status: 413, message: "Document is too large." };
      return { ok: true, buf };
    } catch (e) { return { ok: false, status: 502, message: "Could not fetch the document." }; }
    finally { clearTimeout(timer); }
  }
  const root = path.resolve(__dirname, "..", "uploads");
  const p = path.resolve(__dirname, "..", raw.replace(/^\/+/, ""));
  if (p !== root && !p.startsWith(root + path.sep)) return { ok: false, status: 400, message: "Invalid file." };
  try {
    const st = await fs.promises.stat(p);
    if (!st.isFile() || st.size > MAX_BYTES) return { ok: false, status: 404, message: "Document not found." };
    return { ok: true, buf: await fs.promises.readFile(p) };
  } catch (e) { return { ok: false, status: 404, message: "Document not found." }; }
}

function safeFileName(name) {
  const n = String(name || "document").replace(/[^\w .\-()]/g, "_").replace(/_{2,}/g, "_").trim().slice(0, 80);
  return n || "document";
}

function docHeaders(doc) {
  const type = String(doc && doc.mimetype || "").toLowerCase().split(";")[0].trim();
  const safe = SAFE_TYPES.includes(type);
  return {
    "Content-Type": safe ? type : "application/octet-stream",
    "Content-Disposition": `${safe ? "inline" : "attachment"}; filename="${safeFileName(doc && doc.docName)}"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'",
    "Cross-Origin-Resource-Policy": "same-site",
  };
}

module.exports = { loadDocBuffer, docHeaders, safeFileName, isAllowedRemote, SAFE_TYPES, MAX_BYTES };
