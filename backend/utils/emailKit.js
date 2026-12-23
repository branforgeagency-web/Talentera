// Building blocks for every email Talentera sends, so all of them look and read the same.
// Email clients ignore <style> blocks and modern CSS, so everything is inline and laid out with tables.
const esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const isUrl = (v) => /^https?:\/\/\S+$/i.test(String(v || ""));

const TONES = {
  neutral: ["#F8FAFC", "#E2E8F0", "#334155"], info: ["#EFF6FF", "#BFDBFE", "#1E40AF"], good: ["#F0FDF4", "#BBF7D0", "#166534"],
  warn: ["#FFFBEB", "#FDE68A", "#92400E"], bad: ["#FEF2F2", "#FECACA", "#B91C1C"],
};

/** A paragraph. `html` may contain tags: escape any name or text that a person typed. */
const para = (html) => `<p style="margin:0 0 14px;">${html}</p>`;
const hello = (name, fallback = "Candidate") => para(`Dear ${esc(String(name || "").trim() || fallback)},`);
const heading = (text) => `<div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#475569;margin:0 0 8px;">${esc(text)}</div>`;
const link = (url, label) => `<a href="${esc(url)}" style="color:#1D4ED8;word-break:break-all;">${esc(label || url)}</a>`;

/** A titled table of facts. rows: [label, value]; empty values are left out. Values are escaped unless given as { html }. */
function details(title, rows) {
  const list = (rows || []).filter((r) => r && r[1] !== undefined && r[1] !== null && r[1] !== "" && !(typeof r[1] === "object" && !r[1].html));
  if (!list.length) return "";
  const cell = (v) => (typeof v === "object" ? v.html : isUrl(v) ? link(v) : esc(v));
  return `<div style="margin:0 0 18px;">${title ? heading(title) : ""}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E2E8F0;border-radius:8px;border-collapse:separate;background:#FFFFFF;">${list.map(([k, v], i) => {
    const line = i < list.length - 1 ? "border-bottom:1px solid #EEF2F7;" : "";
    return `<tr><td width="36%" style="padding:10px 14px;${line}font-size:13px;color:#64748B;vertical-align:top;background:#F8FAFC;">${esc(k)}</td><td style="padding:10px 14px;${line}font-size:14px;color:#0F172A;font-weight:600;vertical-align:top;word-break:break-word;">${cell(v)}</td></tr>`;
  }).join("")}</table></div>`;
}

/** A password or ID inside details(): monospace, so 0/O and 1/l can be told apart. */
const mono = (v) => ({ html: `<code style="background:#E2E8F0;padding:3px 8px;border-radius:4px;font-family:Consolas,Menlo,monospace;font-size:14px;color:#0A1F3D;">${esc(v)}</code>` });

/** A highlighted note. */
function note(html, tone = "neutral") {
  const [bg, border, color] = TONES[tone] || TONES.neutral;
  return `<div style="background:${bg};border:1px solid ${border};border-radius:8px;padding:12px 16px;margin:0 0 18px;font-size:13.5px;line-height:1.6;color:${color};">${html}</div>`;
}

/** "What happens next": numbered when the order matters. Items may contain tags. */
function steps(title, items, { ordered = true } = {}) {
  const list = (items || []).filter(Boolean);
  if (!list.length) return "";
  const tag = ordered ? "ol" : "ul";
  return `<div style="margin:0 0 18px;">${heading(title)}<${tag} style="margin:0;padding-left:20px;color:#334155;font-size:14px;line-height:1.7;">${list.map((x) => `<li style="margin:0 0 4px;">${x}</li>`).join("")}</${tag}></div>`;
}

/** A one-time code. */
const code = (value) => `<div style="background:#0A1F3D;color:#F5B41A;padding:18px;text-align:center;border-radius:8px;font-size:32px;font-weight:700;letter-spacing:8px;margin:0 0 18px;">${esc(value)}</div>`;

/** Body of a "here is your code" email. */
const codeBody = ({ name, intro, value, minutes = 10, onceOnly = false }) =>
  `${name ? hello(name) : para("Hello,")}${para(intro)}${code(value)}${steps("Please note", [
    `The code is valid for <strong>${minutes} minutes</strong>${onceOnly ? " and can be used once" : ""}.`,
    "Never share this code with anyone. Talentera will not ask you for it by phone, email or message.",
    "If you did not request it, you can ignore this email. No change will be made to your account.",
  ], { ordered: false })}`;

/** Sign-off. lines: extra lines under the name. */
const signoff = (name = "Team Talentera", lines = []) =>
  `<div style="margin:20px 0 0;font-size:14px;line-height:1.6;color:#334155;">Regards,<br/><strong style="color:#0A1F3D;">${esc(name)}</strong>${lines.filter(Boolean).map((l) => `<br/>${esc(l)}`).join("")}</div>`;

/**
 * The frame around every email.
 * opts: cta {label,url} | preheader (grey text in the inbox list) | footerNote (why they got it) | signoffHtml (false = the body signs off itself)
 */
function wrap(title, bodyHtml, opts = {}) {
  const o = opts || {};
  const cta = o.cta && o.cta.url ? o.cta : null;
  const sign = o.signoffHtml === false ? "" : o.signoffHtml || signoff();
  const site = require("./appUrl").appUrl();
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="margin:0;padding:0;background:#F1F5F9;">
    ${o.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(o.preheader)}</div>` : ""}
    <div style="background:#F1F5F9;padding:28px 12px;font-family:Arial,Helvetica,sans-serif;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;">
        <tr><td style="background:#0A1F3D;padding:20px 32px;border-bottom:3px solid #F5B41A;">
          <span style="font-size:22px;font-weight:800;color:#ffffff;letter-spacing:.3px;">Talent<span style="color:#F5B41A;">era</span></span>
          <div style="font-size:11.5px;color:#C8D1E0;margin-top:3px;">Healthcare RCM and medical coding careers</div>
        </td></tr>
        <tr><td style="padding:30px 32px 26px;">
          <h1 style="margin:0 0 18px;color:#0A1F3D;font-size:20px;line-height:1.35;font-weight:700;">${title}</h1>
          <div style="color:#334155;font-size:14.5px;line-height:1.65;">${bodyHtml}</div>
          ${cta ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 8px;"><tr><td style="background:#F5B41A;border-radius:6px;"><a href="${esc(cta.url)}" style="display:inline-block;padding:12px 26px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:#0F172A;text-decoration:none;">${esc(cta.label || "Open Talentera")}</a></td></tr></table><div style="font-size:12px;color:#64748B;margin:0 0 6px;">If the button does not work, open ${link(cta.url)}</div>` : ""}
          ${sign}
        </td></tr>
        <tr><td style="background:#F8FAFC;border-top:1px solid #E2E8F0;padding:18px 32px;color:#64748B;font-size:12px;line-height:1.6;">
          ${o.footerNote || "This is an automated message from Talentera. Please do not reply to this email."}<br/>
          <a href="${site}" style="color:#475569;">${site.replace(/^https?:\/\//, "")}</a> &middot; &copy; ${new Date().getFullYear()} Talentera
        </td></tr>
      </table>
    </div></body></html>`;
}

/** Plain-text copy of an email, for clients that do not show HTML (and fewer spam flags). */
function toText(html) {
  return String(html || "")
    .replace(/<head[\s\S]*?<\/head>/gi, "").replace(/<div style="display:none[\s\S]*?<\/div>/gi, "")
    .replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, url, t) => { const s = t.replace(/<[^>]+>/g, "").trim(); return s === url || !/^https?:/i.test(url) || url.includes(s) ? s : `${s} (${url})`; })
    .replace(/<\/td>\s*<td[^>]*>/gi, ": ").replace(/<li[^>]*>/gi, "- ").replace(/<br\s*\/?>|<\/(p|div|tr|li|h1|h2|h3|table)>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&middot;/g, "-").replace(/&copy;/g, "(c)").replace(/&#8377;/g, "Rs. ").replace(/&rarr;/g, "").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

module.exports = { esc, isUrl, para, hello, heading, link, details, mono, note, steps, code, codeBody, signoff, wrap, toText };
