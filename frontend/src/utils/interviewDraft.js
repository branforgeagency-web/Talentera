/** An interviewer's unsaved answers and notes, kept in this browser tab only, so going back or refreshing does not lose them. */
const KEY = (id, round) => `talentera-interview-${id}-${round}`;
export function readDraft(id, round) {
  try { return JSON.parse(window.sessionStorage.getItem(KEY(id, round)) || "null") || null; } catch { return null; }
}
export function writeDraft(id, round, value) {
  try { window.sessionStorage.setItem(KEY(id, round), JSON.stringify(value)); } catch { /* storage is off or full: the form still works */ }
}
export function clearDraft(id, round) {
  try { window.sessionStorage.removeItem(KEY(id, round)); } catch { /* ignore */ }
}

/** Questions to start with: the company's own saved ones, otherwise the bank that fits the candidate's work. */
export function startingQuestions(saved, presets, bank, max = 10) {
  const own = (saved || []).map((x) => (typeof x === "string" ? { q: x, a: "" } : { q: x?.q || "", a: x?.a || "" })).filter((x) => x.q.trim());
  if (own.length) return own;
  const list = (presets || {})[bank] || Object.values(presets || {})[0] || [];
  return list.slice(0, max).map((x) => ({ q: x.q, a: x.a || "" }));
}
