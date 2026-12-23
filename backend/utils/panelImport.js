// Panel Member Registration through Excel: the template, and reading a filled one.
const crypto = require("crypto");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_ROWS = 200;
const COLUMNS = [
  { key: "name", title: "Name *", width: 26, match: /^(full |member )?name$/ },
  { key: "email", title: "Email ID *", width: 32, match: /^(work |official )?e ?mail( id| address)?$/ },
  { key: "mobile", title: "Contact Number *", width: 20, match: /^(contact|mobile|phone)( number| no)?$/ },
  { key: "designation", title: "Designation *", width: 28, match: /^designation$/ },
  { key: "branch", title: "Branch / Location", width: 22, match: /^(branch|location|branch location)$/ },
  { key: "rounds", title: "Interview Round", width: 20, match: /^(interview )?rounds?$/ },
  { key: "expertise", title: "Expertise", width: 28, match: /^expertise$/ },
  { key: "availability", title: "Availability", width: 24, match: /^availability$/ },
  { key: "interviewLimit", title: "Max Interviews", width: 16, match: /^max interviews?$/ },
];
const ROUND_CHOICES = ["Technical", "HR", "Technical + HR"];
const NOTES = [
  ["How to fill the Panel Members sheet"],
  ["1. Enter one panel member per row. Columns marked * are required: Name, Email ID, Contact Number and Designation."],
  ["2. Each email can have only one Talentera login. The email becomes the member's login ID."],
  ["3. Contact Number is a 10-digit Indian mobile number."],
  ["4. Branch / Location is optional. If it is empty, 'Head office' is used."],
  ["5. Interview Round is Technical, HR or Technical + HR. If it is empty, Technical is used."],
  ["6. Expertise, Availability and Max Interviews are optional. An empty Max Interviews means no limit."],
  ["7. Save the file as .xlsx and upload it. You can check every row before the logins are created."],
  ["Example: Priya Sharma | priya@yourcompany.com | 9876543210 | Senior Medical Coder | Chennai | Technical | Inpatient coding | Mon-Fri, 10am-6pm | 20"],
];

async function buildTemplate() {
  const ExcelJS = require("exceljs");
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Panel Members");
  ws.addRow(COLUMNS.map((c) => c.title));
  ws.columns = COLUMNS.map((c) => ({ width: c.width }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A1F3D" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.getColumn(3).numFmt = "@"; // keep phone numbers as typed
  ws.dataValidations.add(`F2:F${MAX_ROWS + 1}`, { type: "list", allowBlank: true, formulae: [`"${ROUND_CHOICES.join(",")}"`], showErrorMessage: true, errorTitle: "Interview Round", error: "Choose Technical, HR or Technical + HR." });
  const guide = wb.addWorksheet("How to fill");
  NOTES.forEach((r) => guide.addRow(r));
  guide.getColumn(1).width = 120;
  guide.eachRow((row) => { row.alignment = { wrapText: true, vertical: "top" }; });
  guide.getRow(1).font = { bold: true, size: 14 };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// Excel cells can hold plain values, links (emails), formatted text or formulas
function cellText(v) {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join("");
    if (v.text !== undefined) return cellText(v.text);
    return v.result !== undefined ? cellText(v.result) : "";
  }
  return String(v);
}
const clean = (v, max) => cellText(v).replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const headerKey = (v) => {
  const t = cellText(v).toLowerCase().replace(/[^a-z]+/g, " ").trim();
  const c = COLUMNS.find((x) => x.match.test(t));
  return c ? c.key : "";
};

function mobileOf(text) {
  let d = text.replace(/\.0+$/, "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
}
function roundsOf(text) {
  const t = text.toLowerCase();
  if (!t) return ["technical"];
  const both = /both|any|all/.test(t);
  const out = [];
  if (both || /tech/.test(t)) out.push("technical");
  if (both || /\bhr\b/.test(t)) out.push("hr");
  return out;
}

/** Reads the sheet into rows: [{ row, name, email, mobile, designation, branch, rounds, expertise, availability, interviewLimit, errors }] */
async function readMembers(buffer) {
  const ExcelJS = require("exceljs");
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buffer); } catch { return { error: "This file could not be read. Please upload the .xlsx template." }; }
  const ws = wb.getWorksheet("Panel Members") || wb.worksheets[0];
  if (!ws) return { error: "The file has no sheet to read." };
  const cols = {};
  ws.getRow(1).eachCell((cell, n) => { const k = headerKey(cell.value); if (k && !cols[k]) cols[k] = n; });
  const missing = COLUMNS.filter((c) => c.title.endsWith("*") && !cols[c.key]).map((c) => c.title.replace(" *", ""));
  if (missing.length) return { error: `These columns are missing from row 1: ${missing.join(", ")}. Please use the template.` };

  const rows = [];
  let tooMany = false;
  ws.eachRow({ includeEmpty: false }, (r, n) => {
    if (n === 1) return;
    const get = (k, max) => (cols[k] ? clean(r.getCell(cols[k]).value, max) : "");
    const m = { row: n, name: get("name", 100), email: get("email", 150).toLowerCase(), mobile: mobileOf(get("mobile", 30)), designation: get("designation", 100), branch: get("branch", 100) || "Head office", expertise: get("expertise", 200), availability: get("availability", 200) };
    if (!m.name && !m.email && !m.mobile && !m.designation) return;
    if (rows.length >= MAX_ROWS) { tooMany = true; return; }
    const roundText = get("rounds", 40), limitText = get("interviewLimit", 10);
    m.rounds = roundsOf(roundText);
    m.interviewLimit = Math.min(500, parseInt(limitText, 10) || 0);
    m.errors = [];
    if (!m.name) m.errors.push("Name is missing");
    if (!m.email) m.errors.push("Email ID is missing");
    else if (!EMAIL_RE.test(m.email)) m.errors.push("Email ID is not valid");
    if (!m.mobile) m.errors.push("Contact number is missing");
    else if (!/^[6-9]\d{9}$/.test(m.mobile)) m.errors.push("Contact number must be a 10-digit mobile number");
    if (!m.designation) m.errors.push("Designation is missing");
    if (!m.rounds.length) m.errors.push("Interview round must be Technical, HR or Technical + HR");
    if (limitText && !/^\d+(\.0+)?$/.test(limitText)) m.errors.push("Max interviews must be a number");
    if (m.email && rows.some((x) => x.email === m.email)) m.errors.push("This email is repeated in the file");
    rows.push(m);
  });
  if (tooMany) return { error: `The file has more than ${MAX_ROWS} rows. Please split it.` };
  if (!rows.length) return { error: "No panel members found. Fill in the rows below the heading and upload again." };
  return { rows };
}

function newPassword() {
  const pick = (chars, n) => Array.from({ length: n }, () => chars[crypto.randomInt(chars.length)]).join("");
  return `${pick("ABCDEFGHJKLMNPQRSTUVWXYZ", 3)}${pick("abcdefghjkmnpqrstuvwxyz", 5)}#${pick("23456789", 3)}`;
}

module.exports = { buildTemplate, readMembers, newPassword };
