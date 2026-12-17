import React from "react";
import { HR_RATINGS, ratingLabelFor } from "../../utils/hrRating";

/**
 * Poor / Average / Good / Excellent picker for an HR category. value and onChange use the 0-10 mark (as a string,
 * like the number input it replaces), so the surrounding forms and the API are unchanged.
 * A mark saved earlier that is not one of the four (e.g. 7.5) is kept and shown as "7.5 / 10 (earlier entry)".
 */
export default function RatingSelect({ value, onChange, disabled, className, style }) {
  const v = value === "" || value === null || value === undefined ? "" : String(value);
  const known = ratingLabelFor(v) !== "";
  return (
    <select className={className} style={style} disabled={disabled} value={v} onChange={(e) => onChange(e.target.value)}>
      <option value="">Select rating…</option>
      {HR_RATINGS.map((r) => <option key={r.label} value={String(r.marks)}>{r.label}</option>)}
      {v !== "" && !known && <option value={v}>{v} / 10 (earlier entry)</option>}
    </select>
  );
}
