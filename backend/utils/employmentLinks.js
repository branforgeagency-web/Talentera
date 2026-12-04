/** Relieving confirmation + company review helpers (Requirements 7 & 8). Pure functions, easy to unit test. */
const ONE_LINE_MAX = 150;
const RELIEVING_STATES = ["notice", "relieved"];

const oneLine = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, ONE_LINE_MAX);
const ymd = (d) => { const x = new Date(d); return Number.isNaN(x.getTime()) ? "" : x.toISOString().slice(0, 10); };

/** Validate a relieving update. Returns { ok, message, data }. */
function validateRelieving(body, joinDate, now = new Date()) {
  const status = String(body?.status || "");
  if (!RELIEVING_STATES.includes(status)) return { ok: false, message: "Choose a relieving status: Serving notice or Relieved." };
  const today = ymd(now), joined = ymd(joinDate);
  const lwd = body?.lastWorkingDate ? ymd(body.lastWorkingDate) : "";
  if (body?.lastWorkingDate && !lwd) return { ok: false, message: "Last working date is not a valid date." };
  if (joined && joined > today) return { ok: false, message: "This candidate has not joined yet (joining date is in the future)." };
  if (status === "relieved") {
    if (!lwd) return { ok: false, message: "Enter the last working date to confirm relieving." };
    if (lwd > today) return { ok: false, message: "A relieved candidate's last working date cannot be in the future." };
  }
  if (lwd && joined && lwd < joined) return { ok: false, message: "Last working date cannot be before the joining date." };
  const remark = oneLine(body?.remark);
  if (status === "relieved" && remark.length < 5) return { ok: false, message: "Add a one-line remark about the candidate's employment and professional experience." };
  return { ok: true, data: { status, lastWorkingDate: lwd || null, remark } };
}

/** Insert / update the employment-history record for a Talentera hire. Returns the new history array + the record. */
function applyRelievingToHistory(history, { applicationId, companyId, companyName, role, joinDate, ctc, relieving }) {
  const list = Array.isArray(history) ? [...history] : [];
  const norm = (x) => String(x || "").trim().toLowerCase();
  let idx = list.findIndex((j) => j && j.applicationId === String(applicationId));
  if (idx < 0) idx = list.findIndex((j) => j && !j.verified && norm(j.companyName) === norm(companyName) && j.status === "active");
  const base = idx >= 0 ? list[idx] : {
    id: `emp-tln-${String(applicationId).slice(-8)}`, companyName, role: role || "", specialty: "", location: "", joiningDate: ymd(joinDate),
    endDate: null, ctc: ctc ? String(ctc) : "", employmentType: "Full Time", uan: "", manager: "", project: "", status: "active", createdAt: new Date(),
  };
  const done = relieving.status === "relieved";
  const rec = {
    ...base, companyName: base.companyName || companyName, applicationId: String(applicationId), companyId: String(companyId), verified: true,
    endDate: done ? relieving.lastWorkingDate : base.endDate || null,
    status: done ? "past" : base.status || "active",
    relieving: { ...relieving, companyName },
  };
  if (idx >= 0) list[idx] = rec; else list.unshift(rec);
  list.sort((a, b) => String(b.joiningDate || "").localeCompare(String(a.joiningDate || "")));
  return { history: list, record: rec };
}

/** Validate a candidate's review. */
function validateReview(body, job) {
  if (!job) return { ok: false, message: "Employment record not found." };
  if (job.status !== "past" && !job.endDate) return { ok: false, message: "You can review a company after you have left it. Add your last working date first." };
  const rating = Number(body?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, message: "Give a rating from 1 to 5." };
  if (typeof body?.recommend !== "boolean") return { ok: false, message: "Say whether you would recommend this company." };
  const line = oneLine(body?.oneLine);
  if (line.length < 5) return { ok: false, message: "Write a short one-line review (at least 5 characters)." };
  return { ok: true, data: { rating, recommend: body.recommend, oneLine: line, anonymous: body.anonymous !== false } };
}

function summarizeReviews(reviews) {
  const n = reviews.length;
  if (!n) return { count: 0, avgRating: null, recommendPct: null };
  return {
    count: n,
    avgRating: Math.round((reviews.reduce((s, r) => s + r.rating, 0) / n) * 10) / 10,
    recommendPct: Math.round((reviews.filter((r) => r.recommend).length / n) * 100),
  };
}

module.exports = { ONE_LINE_MAX, validateRelieving, applyRelievingToHistory, validateReview, summarizeReviews, oneLine };
