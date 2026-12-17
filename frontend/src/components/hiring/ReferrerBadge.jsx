import React from "react";
import Icon from "../Icon.jsx";

/**
 * Displays who referred a candidate (information only — never exposes reward fields).
 * Format: "Referred by <name> (<id>)" with a small "unverified" marker when verified is false.
 */
export default function ReferrerBadge({ referral, style = {} }) {
  if (!referral || !referral.employeeId) return null;
  const label = referral.employeeName
    ? `${referral.employeeName} (${referral.employeeId})`
    : referral.employeeId;

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        background: "#EFF6FF",
        color: "#1E40AF",
        border: "1px solid #BFDBFE",
        borderRadius: 999,
        padding: "2px 9px",
        fontSize: 11,
        fontWeight: 700,
        lineHeight: 1.4,
        ...style,
      }}
    >
      <Icon n="user" size={12} />
      <span>Referred by {label}</span>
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
