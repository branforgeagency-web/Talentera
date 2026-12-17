// HR round scoring: panel members and HR pick a rating word; the stored value is still the 0-10 mark the backend
// scores and compares against the pass mark, so nothing on the server changes and older saved marks still count.
export const HR_RATINGS = [
  { label: "Poor", marks: 2 },
  { label: "Average", marks: 5 },
  { label: "Good", marks: 8 },
  { label: "Excellent", marks: 10 },
];

/** The rating word for a saved mark, or "" when the mark is empty or not one of the four. */
export function ratingLabelFor(marks) {
  if (marks === "" || marks === null || marks === undefined) return "";
  const hit = HR_RATINGS.find((r) => r.marks === Number(marks));
  return hit ? hit.label : "";
}

/**
 * The marking guide on each HR category reads "0-3 <poor>; 4-6 <average>; 7-10 <strong>". Re-word it for the rating words.
 * Anything that does not match that shape is returned unchanged.
 */
export function ratingGuide(guide) {
  const m = /^\s*0-3\s+(.+?);\s*4-6\s+(.+?);\s*7-10\s+(.+?)\.?\s*$/.exec(String(guide || ""));
  if (!m) return String(guide || "");
  return `Poor: ${m[1]}. Average: ${m[2]}. Good / Excellent: ${m[3]}.`;
}
