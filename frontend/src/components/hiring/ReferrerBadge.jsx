import React from "react";
import Icon from "../Icon.jsx";

const SOURCE_LABELS = {
  talentera_employee: "Talentera Employee",
  rcm_company: "RCM Company",
  rcm_academy: "RCM Academy",
  registered_candidate: "Registered Candidate",
};

/**
 * Displays who referred a candidate (information only — never exposes reward fields).
 * Format: "Referred by <name> (<id>)" with source tag and a small "unverified" marker when verified is false.
 */
export default function ReferrerBadge({ referral, style = {} }) {
  if (!referral || !referral.employeeId) return null;
  const label = referral.employeeName
    ? `${referral.employeeName} (${referral.employeeId})`
    : referral.employeeId;
  const sourceTag = referral.source && referral.source !== "talentera_employee"
    ? (referral.sourceLabel || SOURCE_LABELS[referral.source] || "")
    : "";

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        background: "var(--t-tint, #EFF6FF)",
        color: "var(--t-ink, #1E40AF)",
        border: "1px solid var(--t-line2, var(--t-line2, #BFDBFE))",
        borderRadius: 10, // stays a tidy box when the name wraps to a second line
        maxWidth: "100%",
        boxSizing: "border-box",
        padding: "3px 9px",
        fontSize: 11,
        fontWeight: 700,
        lineHeight: 1.4,
        ...style,
      }}
    >
      <Icon n="user" size={12} />
      <span style={{ minWidth: 0 }}>Referred by {label}{sourceTag ? ` · ${sourceTag}` : ""}</span>
      {!referral.verified && (
        <span
          style={{
            background: "#FEF3C7",
            color: "#92400E",
            border: "1px solid #FDE68A",
            borderRadius: 999,
            padding: "0 6px",
            fontSize: 10,
            fontWeight: 800,
            textTransform: "uppercase",
          }}
        >
          unverified
        </span>
      )}
    </span>
  );
}
