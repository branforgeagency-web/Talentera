// The two ways an interviewer can run a round, shared by the panel card and its filter.
export const INTERVIEW_TYPES = [["offline", "Direct Walk-in"], ["virtual", "Virtual"]];

/** "offline" | "virtual" | "" (nothing set yet, or a phone interview). Extra rounds store virtual as "online". */
export const typeOfInterview = (schedule) => {
  const m = schedule && schedule.mode;
  return m === "offline" ? "offline" : m === "virtual" || m === "online" ? "virtual" : "";
};

/** First problem with the schedule form, or "". `original` is the saved slot: correcting the address or link of a past slot is allowed. */
export function scheduleProblem({ type, address, link, when }, original = "", now = Date.now()) {
  if (!type) return "Choose Direct Walk-in or Virtual.";
  if (type === "offline" && String(address || "").trim().length < 5) return "Enter the interview address.";
  if (type === "virtual" && !/^https?:\/\/\S+$/i.test(String(link || "").trim())) return "Paste a valid Zoom link starting with https://";
  if (!when) return "Choose the interview date and time.";
  if (when !== original && new Date(when).getTime() <= now) return "The interview date and time must be in the future.";
  return "";
}

/** 75 -> "1h 15m", 40 -> "40m", null -> "—" */
export const fmtMinutes = (m) => (m == null ? "—" : m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`);
