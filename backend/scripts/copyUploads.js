/**
 * Copies files kept on the old server's disk (/uploads/...) to this server's uploads folder.
 * It reads the database for every /uploads/ path in use, then downloads each missing file. The database is never changed.
 * Safe to run again: files already copied are skipped.
 *
 *   node scripts/copyUploads.js https://talentera-1.onrender.com            (copy)
 *   node scripts/copyUploads.js https://talentera-1.onrender.com --dry-run  (only count)
 */
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const UPLOADS = path.join(__dirname, "..", "uploads");
// Own-server paths only: the value starts with /uploads/, or is http(s)://host/uploads/... (cloud storage URLs do not match)
const REF = /(?:"|(https?:\/\/[^"\s/]+))(\/uploads\/[A-Za-z0-9._\-/]+)/g;

function findRefs(json, paths, hosts) {
  for (const m of json.matchAll(REF)) {
    paths.add(m[2]);
    if (m[1]) hosts.set(m[1], (hosts.get(m[1]) || 0) + 1);
  }
}

// Absolute target path, or null if the path would leave the uploads folder
function targetFor(ref) {
  const target = path.resolve(UPLOADS, ref.slice("/uploads/".length));
  return target.startsWith(UPLOADS + path.sep) ? target : null;
}

async function main() {
  const base = String(process.argv[2] || "").replace(/\/+$/, "");
  const dryRun = process.argv.includes("--dry-run");
  if (!/^https?:\/\//.test(base)) throw new Error("Give the old server address, e.g. https://talentera-1.onrender.com");

  await require("../config/db")();
  const paths = new Set();
  const hosts = new Map();
  for (const { name, type } of await mongoose.connection.db.listCollections().toArray()) {
    if (type !== "collection" || name.startsWith("system.")) continue;
    for await (const doc of mongoose.connection.db.collection(name).find({})) findRefs(JSON.stringify(doc), paths, hosts);
  }
  console.log(`${paths.size} files on server disk are referenced in the database.`);
  for (const [host, n] of hosts) console.log(`Note: ${n} records store the full address ${host}/uploads/... and will stop working when that server is turned off.`);

  let copied = 0, present = 0;
  const failed = [];
  for (const ref of paths) {
    const target = targetFor(ref);
    if (!target) { failed.push(`${ref} (unsafe path)`); continue; }
    if (fs.existsSync(target)) { present++; continue; }
    if (dryRun) continue;
    try {
      const res = await fetch(base + ref, { signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = Buffer.from(await res.arrayBuffer());
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(`${target}.part`, data);
      fs.renameSync(`${target}.part`, target);
      copied++;
    } catch (err) { failed.push(`${ref} (${err.message})`); }
  }
  console.log(`Copied ${copied}, already here ${present}, failed ${failed.length}${dryRun ? " (dry run)" : ""}.`);
  failed.forEach((f) => console.log(`  missing: ${f}`));
}

if (require.main === module) {
  main().then(() => process.exit(0)).catch((err) => { console.error(err.message); process.exit(1); });
}
module.exports = { findRefs, targetFor };
