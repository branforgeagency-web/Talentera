/** Authorized resume access: the storage URL is never sent to the browser; the server streams the file after the caller's checks. */
const { loadDocBuffer, docHeaders } = require("./safeDocFetch");

const MIME = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

function resumeOf(cand) {
  const c = cand || {};
  const url = c.resumeUrl || (c.stage7 && c.stage7.resumeUrl) || "";
  if (!url) return null;
  const name = c.resumeFileName || "resume.pdf";
  const ext = String(name).split(".").pop().toLowerCase();
  return { url, docName: name, mimetype: MIME[ext] || "application/octet-stream" };
}

/** Sends the resume, or the right error. Returns true when the file was sent. */
async function sendResume(res, cand) {
  const r = resumeOf(cand);
  if (!r) { res.status(404).json({ message: "This candidate has no resume on file." }); return false; }
  const loaded = await loadDocBuffer(r.url);
  if (!loaded.ok) { res.status(loaded.status).json({ message: loaded.message }); return false; }
  res.set(docHeaders(r));
  res.send(loaded.buf);
  return true;
}

module.exports = { resumeOf, sendResume };
