/**
 * Technical-round panel routing.
 *
 * Goals: (1) the right specialty panel, (2) no panel overloaded, (3) fully explainable, (4) deterministic.
 *
 * For every candidate:
 *   1. Specialty match - the candidate's profile text is compared with each non-floater panel's keywords. Words are
 *      stemmed ("coder"/"coding"/"coders" match "coding"), and a keyword only counts when ALL of its words are found.
 *      Panels are ranked by how many keywords matched (best fit first), then by current load.
 *   2. Capacity - a panel with a limit (panel.capacity > 0) is skipped once it is full; the next-best match is used.
 *   3. Floater - candidates with no match (or whose matching panels are full) go to a floater panel, again by load.
 *   4. Last resort - if every panel is full the least-loaded one is used and the result is flagged "overCapacity"
 *      so the recruiter sees it before confirming.
 */
const SYN = { mgmt: "management", ar: "receivable", rcm: "revenue", hcc: "hcc", billing: "bill", biller: "bill" };

function stem(w) {
  let x = String(w || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (SYN[x]) x = SYN[x];
  if (x.length > 5) x = x.replace(/(ers|er|ing|ings|ed|es|s)$/, "");
  else if (x.length > 3) x = x.replace(/(ers|er|ing|s)$/, "");
  return x;
}
const tokens = (text) => String(text || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(stem).filter(Boolean);

function keywordsOf(panel) {
  return String(`${panel.keywords || ""},${panel.specialty || ""}`)
    .toLowerCase().split(",").map((k) => k.trim()).filter(Boolean);
}

/** Which of the panel's keywords does this candidate text satisfy? */
function matchedKeywords(text, panel) {
  const have = new Set(tokens(text));
  const out = [];
  keywordsOf(panel).forEach((k) => {
    const parts = tokens(k);
    if (parts.length && parts.every((t) => have.has(t)) && !out.includes(k)) out.push(k);
  });
  return out;
}

const capacityOf = (panel) => (Number(panel.capacity) > 0 ? Number(panel.capacity) : Infinity);

/**
 * @param {Array<{id:string,text:string}>} items candidates (text = profile text)
 * @param {Array} panels setup panels (with _id)
 * @param {Object} load  panelId -> candidates already assigned
 * @returns {Array<{id, panel, reason, matched, overCapacity}>}
 */
function routeCandidates(items, panels, load = {}) {
  const used = { ...load };
  const loadOf = (p) => used[String(p._id)] || 0;
  const hasRoom = (p) => loadOf(p) < capacityOf(p);
  const byLoad = (a, b) => loadOf(a) - loadOf(b) || String(a.name).localeCompare(String(b.name));
  const floaters = panels.filter((p) => p.isFloater);

  return items.map((it) => {
    const scored = panels
      .filter((p) => !p.isFloater)
      .map((p) => ({ p, m: matchedKeywords(it.text, p) }))
      .filter((x) => x.m.length > 0)
      .sort((a, b) => b.m.length - a.m.length || byLoad(a.p, b.p));

    let chosen = null;
    let reason = "";
    let matched = [];
    let overCapacity = false;

    const open = scored.find((x) => hasRoom(x.p));
    if (open) {
      chosen = open.p; matched = open.m;
      reason = open === scored[0] ? `Specialty match: ${open.m.join(", ")}` : `Best match was full - next match: ${open.m.join(", ")}`;
    } else {
      const fl = floaters.filter(hasRoom).sort(byLoad)[0];
      if (fl) {
        chosen = fl;
        reason = scored.length ? "Matching panel(s) full - sent to floater panel" : "No specialty match - floater panel";
      } else {
        const pool = scored.length ? scored.map((x) => x.p) : (floaters.length ? floaters : panels);
        chosen = pool.slice().sort(byLoad)[0];
        matched = scored.find((x) => x.p === chosen)?.m || [];
        overCapacity = true;
        reason = "All suitable panels are at capacity - least loaded panel used";
      }
    }
    if (chosen) used[String(chosen._id)] = loadOf(chosen) + 1;
    return { id: it.id, panel: chosen, reason, matched, overCapacity };
  });
}

module.exports = { routeCandidates, matchedKeywords, stem, capacityOf };
