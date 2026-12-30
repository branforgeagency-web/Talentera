/**
 * AWS only: ECS passes one Secrets Manager secret to the container as APP_ENV. It holds the same text as a .env file
 * (or a flat JSON object). This expands it into process.env. Loaded through NODE_OPTIONS in the Dockerfile, so it also
 * covers the one-off scripts. Does nothing when APP_ENV is not set (local development, Render).
 *
 * Variables already set on the task (PORT, NODE_ENV, TRUST_PROXY, RUN_SCHEDULERS) win over the secret.
 */
const raw = process.env.APP_ENV;
if (raw) {
  const text = raw.replace(/^\uFEFF/, "").trim();
  let values = {};
  try {
    values = text.startsWith("{") ? JSON.parse(text) : require("dotenv").parse(text);
  } catch (_) {
    // Never print the parse error: it can contain part of the secret
    console.error("[secrets] APP_ENV could not be read. It must be .env text (KEY=value lines) or a flat JSON object.");
    process.exit(1);
  }
  for (const [key, value] of Object.entries(values)) {
    if (process.env[key] === undefined && value !== null && value !== "") process.env[key] = String(value);
  }
  delete process.env.APP_ENV;
}
