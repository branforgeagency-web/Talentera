import React, { useState } from "react";
import { CITIES_BY_STATE } from "../data/indianCities.js";

const OTHER = "__other__";
const FIELD = { width: "100%", padding: "11px 14px", border: "1.5px solid var(--border)", borderRadius: "9px", fontSize: "13.5px", background: "var(--white)" };
const ALL = new Set(Object.values(CITIES_BY_STATE).flat());
const REMOTE = ["Remote", "Hybrid"];

/** Work location: pick a city from the dropdown, or choose "Other" and type it manually. */
export default function WorkLocationField({ value, onChange }) {
  const v = value || "";
  const known = ALL.has(v) || REMOTE.includes(v);
  const [manual, setManual] = useState(!!v && !known);
  const selectValue = manual ? OTHER : known ? v : "";

  return (
    <>
      <select
        value={selectValue}
        onChange={(e) => {
          const next = e.target.value;
          if (next === OTHER) { setManual(true); onChange(""); }
          else { setManual(false); onChange(next); }
        }}
        style={FIELD}
      >
        <option value="">-- Select work location --</option>
        <optgroup label="Work mode">
          {REMOTE.map((r) => <option key={r} value={r}>{r}</option>)}
        </optgroup>
        {Object.entries(CITIES_BY_STATE).map(([state, cities]) => (
          <optgroup key={state} label={state}>
            {cities.map((c) => <option key={state + c} value={c}>{c}</option>)}
          </optgroup>
        ))}
        <option value={OTHER}>Other (type location manually)</option>
      </select>
      {manual && (
        <input
          type="text"
          value={v}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type your work location, e.g. Coimbatore · Onsite"
          style={{ ...FIELD, marginTop: 8 }}
          autoFocus
        />
      )}
    </>
  );
}
