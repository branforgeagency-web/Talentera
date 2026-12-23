import React from "react";

const AUTO = {
  auto: "Automatic - assign the best match now",
  confirm: "Automatic - suggest the best match, the admin confirms",
  manual: "Let the admin choose",
};

/** Technical interviewer chooses who takes the HR round, or leaves it to the company's usual allocation. */
export default function HrChoice({ list = [], mode = "confirm", value, onChange }) {
  if (!list.length) return null;
  // Companies without HR executive logins have no automatic matching: the admin assigns the HR interviewer.
  const auto = list[0].kind === "panel" ? "Usual allocation" : AUTO[mode] || AUTO.confirm;
  return (
    <>
      <div className="pd-label">HR ROUND INTERVIEWER</div>
      <select className="pd-input" aria-label="HR round interviewer" value={list.some((x) => x.id === value) ? value : ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">{auto}</option>
        {list.map((x) => (
          <option key={x.id} value={x.id} disabled={x.full}>
            {x.name}{x.city ? ` · ${x.city}` : ""} · {x.load}{x.limit ? ` of ${x.limit}` : ""} candidate{x.load === 1 && !x.limit ? "" : "s"}{x.full ? " · full" : ""}
          </option>
        ))}
      </select>
      <div className="pd-muted" style={{ marginTop: 4 }}>If you choose someone, the candidate goes straight to them and they are notified. The admin can still change it.</div>
    </>
  );
}
