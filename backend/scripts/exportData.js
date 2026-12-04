/**
 * Export Talentera data to one Excel file.
 *   cd backend && node scripts/exportData.js            -> ./talentera-export-YYYY-MM-DD.xlsx
 * Sheets: Companies, Colleges, Academies, Certifications, Candidates.
 * Passwords, OTPs, Aadhaar and salary/PF documents are NOT exported.
 */
require("dotenv").config();
// Some networks block DNS SRV lookups (needed by mongodb+srv://). Use public DNS for this script.
try { require("dns").setServers(["8.8.8.8", "1.1.1.1"]); } catch (_) { /* custom DNS servers are optional */ }
const mongoose = require("mongoose");
const ExcelJS = require("exceljs");

const s = (v) => (v === undefined || v === null ? "" : typeof v === "object" ? (v instanceof Date ? v.toISOString().slice(0, 10) : JSON.stringify(v)) : String(v));
const first = (...v) => v.find((x) => x !== undefined && x !== null && x !== "") ?? "";
const arr = (v) => (Array.isArray(v) ? v : v ? [v] : []);

function addSheet(wb, name, cols, rows) {
  const ws = wb.addWorksheet(name);
  ws.columns = cols.map((c) => ({ header: c.toUpperCase(), key: c, width: Math.max(16, Math.min(40, c.length + 8)) }));
  rows.forEach((r) => ws.addRow(r));
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
}

(async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 20000 });
  const db = mongoose.connection.db;
  const get = (n) => db.collection(n).find({}).toArray().catch(() => []);
  const [companies, colleges, academies, candidates, jobs] = await Promise.all([get("companies"), get("colleges"), get("academies"), get("candidates"), get("jobs")]);

  const jobsBy = {};
  jobs.forEach((j) => { const k = s(j.companyId); (jobsBy[k] = jobsBy[k] || []).push(j.title || j.role || ""); });

  const companyRows = companies.map((c) => ({
    companyName: c.companyName, contactName: c.contactName, email: c.email, mobile: c.mobile,
    verified: c.isVerified ? "Yes" : "No", registeredOn: s(c.createdAt),
    jobsPublished: (jobsBy[s(c._id)] || []).filter(Boolean).join("; "),
  }));

  const collegeRows = colleges.map((c) => ({
    name: first(c.name, c.collegeName), code: c.code, type: c.type, affiliation: c.affiliation,
    city: c.city, state: c.state, pincode: c.pincode, website: c.website, email: c.email, phone: first(c.phone, c.mobile),
    yearEstablished: c.yearEstablished, registeredOn: s(c.createdAt),
  }));

  // Academies: academy accounts + every academy named in candidate Stage 2
  const acad = new Map();
  academies.forEach((a) => {
    const name = first(a.name, a.academyName, a.instituteName, a.title);
    const k = String(name).toLowerCase();
    acad.set(k || s(a._id), { name, email: a.email, city: a.city, courses: arr(a.courses).map((c) => c.title || c).join("; "), source: "Academy account", candidates: 0 });
  });
  const certMap = new Map();
  const candRows = candidates.map((c) => {
    const s1 = c.stage1 || {}, s2 = c.stage2 || {}, s3 = c.stage3 || {};
    const aName = first(s2.academyName, s2.instituteName, s2.academy, s2.institute);
    if (aName && !s2.skipped) {
      const k = String(aName).toLowerCase();
      if (!acad.has(k)) acad.set(k, { name: aName, email: "", city: "", courses: "", source: "Candidate profile", candidates: 0 });
      acad.get(k).candidates += 1;
    }
    const certs = [];
    const walk = (list) => arr(list).forEach((x) => { if (x && typeof x === "object") certs.push({ name: first(x.name, x.title, x.certificationName, x.certName, x.course), issuer: first(x.issuer, x.issuedBy, x.authority, x.body, x.organization) }); else if (x) certs.push({ name: String(x), issuer: "" }); });
    if (!s3.skipped) { walk(s3.certifications); walk(s3.certificates); if (!certs.length && (s3.certificationName || s3.name || s3.title)) walk([s3]); }
    certs.filter((x) => x.name).forEach((x) => {
      const k = (x.name + "|" + x.issuer).toLowerCase();
      const e = certMap.get(k) || { name: x.name, issuer: x.issuer, count: 0 };
      e.count += 1; certMap.set(k, e);
    });
    return {
      name: first(s1.fullName, c.name), email: c.email, mobile: first(s1.mobile, c.mobile), city: first(s1.city, s1.currentCity),
      type: first(c.candidateType, c.experienced && c.experienced.stage1 ? "experienced" : "fresher"),
      academy: aName, certifications: certs.map((x) => x.name).join("; "), registeredOn: s(c.createdAt),
    };
  });

  const wb = new ExcelJS.Workbook();
  addSheet(wb, "Companies", ["companyName", "contactName", "email", "mobile", "verified", "registeredOn", "jobsPublished"], companyRows);
  addSheet(wb, "Colleges", ["name", "code", "type", "affiliation", "city", "state", "pincode", "website", "email", "phone", "yearEstablished", "registeredOn"], collegeRows);
  addSheet(wb, "Academies", ["name", "email", "city", "courses", "source", "candidates"], [...acad.values()].sort((a, b) => String(a.name).localeCompare(String(b.name))));
  addSheet(wb, "Certifications", ["name", "issuer", "count"], [...certMap.values()].sort((a, b) => b.count - a.count));
  addSheet(wb, "Candidates", ["name", "email", "mobile", "city", "type", "academy", "certifications", "registeredOn"], candRows);

  const file = `talentera-export-${new Date().toISOString().slice(0, 10)}.xlsx`;
  await wb.xlsx.writeFile(file);
  console.log(`Saved ${file}: ${companyRows.length} companies, ${collegeRows.length} colleges, ${acad.size} academies, ${certMap.size} certifications, ${candRows.length} candidates.`);
  process.exit(0);
})().catch((e) => { console.error("Export failed:", e.message); process.exit(1); });
