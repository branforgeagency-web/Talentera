/** Tiny in-memory per-key limiter for sensitive downloads (e.g. candidate documents). */
function lightLimiter({ windowMs = 60000, max = 40, keyFn, message = "Too many document requests. Please wait a minute and try again." } = {}) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset <= now) hits.delete(k); }, windowMs).unref();
  return (req, res, next) => {
    const key = String((keyFn ? keyFn(req) : req.companyId) || req.ip);
    const now = Date.now();
    let h = hits.get(key);
    if (!h || h.reset <= now) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
    h.n += 1;
    if (h.n > max) { res.set("Retry-After", String(Math.ceil((h.reset - now) / 1000))); return res.status(429).json({ message }); }
    next();
  };
}
module.exports = { lightLimiter };
