// Panel dashboard: has the scheduled interview time (plus the interview length and a 15 min grace) passed
// while the round is still open for this panel member?
export const OVERDUE_GRACE_MIN = 15;
export const DEFAULT_INTERVIEW_MIN = 60;

export function isOverdue(it, now = Date.now()) {
  const sc = it && it.schedule;
  if (!it || !it.active || !sc || !sc.joinOpen || !sc.scheduledAt) return false;
  const start = new Date(sc.scheduledAt).getTime();
  const end = start + ((Number(it.durationMin) || DEFAULT_INTERVIEW_MIN) + OVERDUE_GRACE_MIN) * 60000;
  return Number.isFinite(end) && now > end;
}

/** wa.me link for an Indian mobile (10 digits get the 91 prefix); "" when there is no number. */
export function waLink(mobile) {
  const d = String(mobile || "").replace(/\D/g, "");
  return d ? `https://wa.me/${d.length === 10 ? `91${d}` : d}` : "";
}
