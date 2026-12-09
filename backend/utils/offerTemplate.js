// A company's own offer-letter file with {{placeholders}}: validation, HTML clean-up and per-candidate merge (HTML or Word .docx).
const JSZip = require("jszip");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");
const { day } = require("./offerLetter");

const MAX_BYTES = 1024 * 1024;
const PDF_MAX_BYTES = 3 * 1024 * 1024; // a PDF with a letterhead / signature image is bigger than a Word or HTML file
const PLACEHOLDERS = {
  candidate_name: "Candidate's full name",
  candidate_email: "Candidate's email",
  company_name: "Company name",
  company_address: "Company / office address",
  designation: "Designation offered",
  department: "Department",
  work_location: "Work location",
  ctc_lpa: "Annual CTC in LPA (number)",
  joining_date: "Date of joining",
  probation: "Probation period",
  offer_valid_till: "Offer valid till",
  letter_no: "Letter reference number",
  issue_date: "Date the letter was issued",
  signatory: "Authorized signatory",
  extra_terms: "Extra terms added by HR",
};
const PH_RE = /\{\{\s*([a-zA-Z_]+)\s*\}\}/g;
const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** The {{names}} used in a piece of text. */
function placeholdersIn(text) {
  const out = new Set();
  String(text || "").replace(PH_RE, (_, n) => { out.add(n.toLowerCase()); return ""; });
  return [...out];
}

/** Remove anything that could run code from an uploaded HTML letter. */
function sanitizeHtml(html) {
  return String(html || "")
    .replace(/<\s*(script|iframe|object|embed|style\b[^>]*\bsrc)\b[\s\S]*?<\/\s*(script|iframe|object|embed|style)\s*>/gi, "")
    .replace(/<\s*(script|iframe|object|embed|link|base|form)\b[^>]*>/gi, "")
    .replace(/<\s*meta\b[^>]*http-equiv[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src|action|formaction)\s*=\s*("|')?\s*javascript:[^"'>\s]*("|')?/gi, "$1=\"#\"");
}

/** The fillable text fields of a PDF whose name is one of the offer placeholders, e.g. a field called candidate_name or {{candidate_name}}. */
const fieldKey = (n) => String(n || "").replace(/[{}\s]/g, "").toLowerCase();
async function pdfInfo(buffer) {
  const doc = await PDFDocument.load(buffer, { updateMetadata: false });
  let fields = [];
  try { fields = doc.getForm().getFields(); } catch (e) { fields = []; }
  const matched = [...new Set(fields.filter((f) => typeof f.setText === "function").map((f) => fieldKey(f.getName())).filter((k) => PLACEHOLDERS[k]))];
  return { doc, matched };
}

/** Check an uploaded file and return { ok, kind, placeholders, data (Buffer), fixed } or { ok:false, message }.
 *  fixed = a PDF with no fillable fields: it is sent as it is, with the offer details added on an extra last page. */
async function inspectUpload(file) {
  if (!file || !file.buffer || !file.buffer.length) return { ok: false, message: "Attach your offer letter file (.docx, .html or .pdf)." };
  const name = String(file.originalname || "").toLowerCase();
  let kind = null;
  if (/\.docx$/.test(name)) kind = "docx";
  else if (/\.html?$/.test(name)) kind = "html";
  else if (/\.pdf$/.test(name)) kind = "pdf";
  if (!kind) return { ok: false, message: "Upload a Word (.docx), HTML (.html) or PDF (.pdf) file." };
  if (file.buffer.length > (kind === "pdf" ? PDF_MAX_BYTES : MAX_BYTES)) return { ok: false, message: `The offer letter file must be ${kind === "pdf" ? "3" : "1"} MB or smaller.` };
  if (kind === "pdf") {
    if (file.buffer.slice(0, 5).toString("latin1") !== "%PDF-") return { ok: false, message: "That is not a valid PDF file." };
    let info;
    try { info = await pdfInfo(file.buffer); } catch (e) { return { ok: false, message: /encrypt/i.test(String(e && e.message)) ? "That PDF is password-protected. Remove the password and upload it again." : "That is not a valid PDF file." }; }
    let pages = 0;
    try { pages = info.doc.getPageCount(); } catch (e) { return { ok: false, message: "That is not a valid PDF file." }; }
    if (!pages) return { ok: false, message: "The PDF has no pages." };
    return { ok: true, kind, data: file.buffer, placeholders: info.matched, fixed: info.matched.length === 0 };
  }
  let text = "";
  let data = file.buffer;
  if (kind === "html") {
    data = Buffer.from(sanitizeHtml(file.buffer.toString("utf8")), "utf8");
    text = data.toString("utf8");
    if (text.replace(/<[^>]*>/g, "").trim().length < 20) return { ok: false, message: "The HTML file looks empty." };
  } else {
    let zip;
    try { zip = await JSZip.loadAsync(file.buffer); } catch (e) { return { ok: false, message: "That is not a valid Word (.docx) file." }; }
    if (!zip.file("word/document.xml")) return { ok: false, message: "That is not a valid Word (.docx) file." };
    for (const n of Object.keys(zip.files).filter((x) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(x))) {
      const xml = await zip.file(n).async("string");
      // join the text of each paragraph so a placeholder split over several runs is still found
      xml.replace(/<w:p[ >][\s\S]*?<\/w:p>/g, (p) => { text += [...p.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]).join("") + "\n"; return ""; });
    }
  }
  const found = placeholdersIn(text);
  const unknown = found.filter((p) => !PLACEHOLDERS[p]);
  if (unknown.length) return { ok: false, message: `Unknown placeholder${unknown.length > 1 ? "s" : ""}: ${unknown.map((u) => `{{${u}}}`).join(", ")}. Check the spelling against the list of fields.` };
  if (!found.length) return { ok: false, message: "Add at least one placeholder such as {{candidate_name}} so each candidate's details are filled in." };
  return { ok: true, kind, data, placeholders: found };
}

/** The {{placeholder}} values for one offer. */
function valuesFor({ companyName, companyAddress, candidateName, candidateEmail, offer, issuedAt, signatory }, forDocx = false) {
  const o = offer || {};
  const prob = Number(o.probationMonths) || 0;
  const terms = Array.isArray(o.extraTerms) ? o.extraTerms : [];
  return {
    candidate_name: candidateName || "Candidate",
    candidate_email: candidateEmail || "",
    company_name: companyName || "",
    company_address: companyAddress || "",
    designation: o.role || "",
    department: o.department || "",
    work_location: o.workLocation || "",
    ctc_lpa: o.ctc != null ? String(o.ctc) : "",
    joining_date: day(o.joinDate),
    probation: prob ? `${prob} month${prob === 1 ? "" : "s"}` : "None",
    offer_valid_till: day(o.validTill),
    letter_no: o.letterNo || "",
    issue_date: day(issuedAt || o.sentAt),
    signatory: signatory || "Authorized Signatory",
    extra_terms: terms.join(forDocx ? "; " : "\n"),
  };
}

/** Merge into an HTML template. Values are escaped; extra terms become a list. */
function mergeHtml(html, values) {
  return String(html).replace(PH_RE, (_, n) => {
    const k = n.toLowerCase();
    if (k === "extra_terms") {
      const lines = String(values.extra_terms || "").split("\n").filter(Boolean);
      return lines.length ? `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "";
    }
    return esc(values[k]);
  });
}

/** Merge into a Word template; returns a Buffer. */
async function mergeDocx(buffer, values) {
  const zip = await JSZip.loadAsync(buffer);
  for (const n of Object.keys(zip.files).filter((x) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(x))) {
    const xml = await zip.file(n).async("string");
    const out = xml.replace(/<w:p[ >][\s\S]*?<\/w:p>/g, (p) => {
      const parts = [...p.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g)];
      const joined = parts.map((m) => m[1]).join("");
      if (!PH_RE.test(joined)) { PH_RE.lastIndex = 0; return p; }
      PH_RE.lastIndex = 0;
      const merged = joined.replace(PH_RE, (_, name) => esc(values[name.toLowerCase()]));
      let i = 0;
      return p.replace(/<w:t(?: [^>]*)?>[\s\S]*?<\/w:t>/g, () => (i++ === 0 ? `<w:t xml:space="preserve">${merged}</w:t>` : "<w:t></w:t>"));
    });
    zip.file(n, out);
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

// pdf-lib's built-in fonts only draw Latin-1 text; anything else is shown as "?" instead of failing the whole letter
const latin = (v) => String(v == null ? "" : v).replace(/\r?\n/g, "; ").replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");

/** Merge into a PDF template; returns a Buffer.
 *  A PDF with fillable text fields named like the placeholders is filled in and locked. A plain PDF is kept as it is
 *  and an "Offer details" page is added at the end so every candidate still gets their own details. */
async function mergePdf(buffer, values) {
  const doc = await PDFDocument.load(buffer, { updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let filled = 0;
  try {
    const form = doc.getForm();
    form.getFields().forEach((f) => {
      const k = fieldKey(f.getName());
      if (typeof f.setText === "function" && PLACEHOLDERS[k]) { f.setText(latin(values[k])); filled += 1; }
    });
    if (filled) { form.updateFieldAppearances(font); form.flatten(); }
  } catch (e) { /* a broken form leaves the PDF as it is; the details page below still goes in */ }
  if (!filled) {
    const rows = [["Candidate", values.candidate_name], ["Company", values.company_name], ["Designation", values.designation], ["Department", values.department], ["Work location", values.work_location],
      ["Annual CTC", values.ctc_lpa ? `${values.ctc_lpa} LPA` : ""], ["Date of joining", values.joining_date], ["Probation", values.probation], ["Offer valid till", values.offer_valid_till],
      ["Letter reference", values.letter_no], ["Issued on", values.issue_date], ["Authorized signatory", values.signatory]];
    const terms = String(values.extra_terms || "").split(/\n|; /).map((x) => x.trim()).filter(Boolean);
    const page = doc.addPage([595, 842]);
    let y = 780;
    page.drawText("Offer details", { x: 56, y, size: 20, font: bold, color: rgb(0.04, 0.12, 0.24) });
    y -= 18;
    page.drawText(latin(`${values.company_name || ""} - for ${values.candidate_name || "the candidate"}`), { x: 56, y, size: 10, font, color: rgb(0.4, 0.45, 0.52) });
    y -= 30;
    rows.filter(([, v]) => v).forEach(([l, v]) => {
      page.drawText(l.toUpperCase(), { x: 56, y, size: 8.5, font: bold, color: rgb(0.4, 0.45, 0.52) });
      page.drawText(latin(v).slice(0, 80), { x: 190, y, size: 11, font, color: rgb(0.06, 0.09, 0.16) });
      y -= 24;
    });
    if (terms.length) {
      y -= 8;
      page.drawText("ADDITIONAL TERMS", { x: 56, y, size: 8.5, font: bold, color: rgb(0.4, 0.45, 0.52) });
      y -= 18;
      terms.slice(0, 12).forEach((t) => { page.drawText(latin(`- ${t}`).slice(0, 95), { x: 56, y, size: 10.5, font, color: rgb(0.06, 0.09, 0.16) }); y -= 16; });
    }
  }
  return Buffer.from(await doc.save());
}

const SAMPLE = {
  companyName: "Sample Company Pvt Ltd", companyAddress: "12 Main Road, Chennai", candidateName: "Asha Raman", candidateEmail: "asha@example.com",
  offer: { role: "Medical Coder", department: "Operations", workLocation: "Chennai", ctc: 4.2, joinDate: new Date(Date.now() + 30 * 864e5).toISOString(), validTill: new Date(Date.now() + 10 * 864e5).toISOString(), probationMonths: 3, letterNo: "SAM/OL/2026/000123", extraTerms: ["Sample extra term"], sentAt: new Date().toISOString() },
  signatory: "HR Head",
};

module.exports = { MAX_BYTES, PLACEHOLDERS, placeholdersIn, sanitizeHtml, inspectUpload, valuesFor, mergeHtml, mergeDocx, mergePdf, SAMPLE };
