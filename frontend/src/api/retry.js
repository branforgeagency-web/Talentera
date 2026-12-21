// Quietly retries read requests (GET/HEAD) that fail for a moment: the server waking up or restarting
// (502/503/504), a dropped connection, or a short rate-limit pause (429). Writes are never retried,
// so nothing can be submitted twice. Gives up after two retries and shows the normal error.
const RETRYABLE = new Set([429, 502, 503, 504]);
const MAX_RETRIES = 2;

export function attachGetRetry(instance) {
  instance.interceptors.response.use(undefined, async (err) => {
    const cfg = err?.config;
    if (!cfg || err?.code === "ERR_CANCELED") return Promise.reject(err);
    const method = String(cfg.method || "get").toLowerCase();
    if (method !== "get" && method !== "head") return Promise.reject(err);
    const status = err.response?.status;
    if (status ? !RETRYABLE.has(status) : false) return Promise.reject(err);
    cfg.__retries = (cfg.__retries || 0) + 1;
    if (cfg.__retries > MAX_RETRIES) return Promise.reject(err);
    const retryAfter = Number(err.response?.headers?.["retry-after"]);
    const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 5) * 1000 : 700 * 2 ** (cfg.__retries - 1) + Math.random() * 300;
    await new Promise((r) => setTimeout(r, wait));
    return instance(cfg);
  });
}
