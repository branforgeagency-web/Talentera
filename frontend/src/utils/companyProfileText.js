/** Turn a saved company-profile value into plain text for the review page. Returns { text } or { file, url }. */
const clean = (v) => String(v ?? "").trim();
const HIDDEN = new Set(["id", "_id", "key"]);

function one(v) {
  if (v === null || v === undefined) return "";
  if (typeof v !== "object") return clean(v);
  if (Array.isArray(v)) return v.map(one).filter(Boolean).join(", ");
  return Object.entries(v).filter(([k]) => !HIDDEN.has(k)).map(([, x]) => one(x)).filter(Boolean).join(" · ");
}

export function profileValue(v) {
  const url = v && typeof v === "object" && !Array.isArray(v) ? clean(v.docUrl || v.url || v.fileUrl) : "";
  if (url) return { file: clean(v.docName) || "Document", url: /^(https?:\/\/|\/)/i.test(url) ? url : "" };
  if (Array.isArray(v) && v.some((x) => x && typeof x === "object")) return { text: v.map(one).filter(Boolean).join("\n") };
  return { text: one(v) };
}
