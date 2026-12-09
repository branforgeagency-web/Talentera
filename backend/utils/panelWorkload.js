/** How many candidates each panel member is holding right now: the Technical and HR rounds AND any extra interview round the admin defined. */
const idsOf = (r) => (r ? (Array.isArray(r.assignedMemberIds) && r.assignedMemberIds.length ? r.assignedMemberIds : r.assignedMemberId ? [r.assignedMemberId] : []) : []).map(String);

/** The members who hold this candidate in the round the candidate is in now (empty when the candidate is in no interview round). */
function workloadIds(app) {
  const h = (app && app.hiring) || {};
  if (h.stage === "technical") return idsOf(h.technical);
  if (h.stage === "hr") return idsOf(h.hr);
  if (h.stage === "custom") return idsOf(h.custom);
  return [];
}

/** { memberId: count } for a list of applications. */
function loadMap(apps) {
  const load = {};
  (apps || []).forEach((a) => workloadIds(a).forEach((id) => { load[id] = (load[id] || 0) + 1; }));
  return load;
}

/** Has this member already submitted feedback for the round the candidate is in? Extra rounds are told apart by their id. */
function hasFeedback(app, memberId) {
  const h = (app && app.hiring) || {};
  const rid = h.stage === "custom" && h.custom ? h.custom.roundId : null;
  return (h.panelFeedback || []).some((f) => f.memberId === memberId && f.round === h.stage && (rid === null || f.roundId === rid));
}

module.exports = { idsOf, workloadIds, loadMap, hasFeedback };
