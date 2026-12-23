import React, { useEffect, useState } from "react";
import api from "../api/client";
import InternationalPrefs from "./InternationalPrefs";
import InternshipPrefs from "./InternshipPrefs";

function deriveSettingsFromProfile(profile, isProfileLive) {
  const s8 = profile?.stage8 || {};
  const ds = profile?.dashboardSettings || {};
  const live = isProfileLive ? Boolean(isProfileLive(profile)) : (typeof s8.liveForHiring === "boolean" ? s8.liveForHiring : Boolean(s8.isLive || s8.consent || profile?.isSubmitted));
  return {
    liveForHiring: live,
    availableImmediately: ds.availableImmediately !== undefined ? Boolean(ds.availableImmediately) : Boolean(s8.availableImmediately),
    openToRelocation: ds.openToRelocation !== undefined ? Boolean(ds.openToRelocation) : Boolean(s8.openToRelocation),
    usNightShift: ds.usNightShift !== undefined ? Boolean(ds.usNightShift) : Boolean(s8.usNightShift),
    smsOnInterview: ds.smsOnInterview !== undefined ? Boolean(ds.smsOnInterview) : true,
    learningReminders: Boolean(ds.learningReminders),
    dataConsentActive: ds.dataConsentActive !== undefined ? Boolean(ds.dataConsentActive) : true,
    anonymizeRejections: ds.anonymizeRejections !== undefined ? Boolean(ds.anonymizeRejections) : true,
    twoFactorAuth: Boolean(ds.twoFactorAuth),
  };
}

export default function CandidateSettingsSection({
  profile,
  setProfile,
  isProfileLive,
  updatePrefs,
  toggleUpdatePref,
  candidateEmail,
  candidatePhone,
  triggerToast,
}) {
  const [settings, setSettings] = useState(() => deriveSettingsFromProfile(profile, isProfileLive));
  const [savingKeys, setSavingKeys] = useState({});

  useEffect(() => {
    setSettings((prev) => ({
      ...prev,
      ...deriveSettingsFromProfile(profile, isProfileLive),
    }));
  }, [profile, isProfileLive]);

  useEffect(() => {
    let active = true;
    api
      .get("/candidate/settings")
      .then((res) => {
        if (!active || !res.data?.settings) return;
        const s = res.data.settings;
        setSettings((prev) => ({ ...prev, ...s }));
        if (typeof setProfile === "function") {
          setProfile((prev) =>
            prev
              ? {
                  ...prev,
                  stage8: {
                    ...(prev.stage8 || {}),
                    liveForHiring: s.liveForHiring,
                    isLive: s.liveForHiring,
                    availableImmediately: s.availableImmediately,
                    openToRelocation: s.openToRelocation,
                    usNightShift: s.usNightShift,
                  },
                  dashboardSettings: {
                    ...(prev.dashboardSettings || {}),
                    ...s,
                  },
                }
              : prev
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [setProfile]);

  const handleToggle = async (key, label) => {
    if (savingKeys[key]) return;
    const prevValue = Boolean(settings[key]);
    const nextValue = !prevValue;

    setSavingKeys((prev) => ({ ...prev, [key]: true }));
    setSettings((prev) => ({ ...prev, [key]: nextValue }));
    if (typeof setProfile === "function") {
      setProfile((prev) => {
        if (!prev) return prev;
        const nextStage8 = { ...(prev.stage8 || {}) };
        if (key === "liveForHiring") {
          nextStage8.liveForHiring = nextValue;
          nextStage8.isLive = nextValue;
        } else if (["availableImmediately", "openToRelocation", "usNightShift"].includes(key)) {
          nextStage8[key] = nextValue;
        }
        return {
          ...prev,
          stage8: nextStage8,
          dashboardSettings: {
            ...(prev.dashboardSettings || {}),
            [key]: nextValue,
          },
        };
      });
    }

    try {
      const res = await api.put("/candidate/settings", { [key]: nextValue });
      const saved = res.data?.settings;
      if (saved) {
        setSettings((prev) => ({ ...prev, ...saved }));
      }
      if (typeof setProfile === "function" && (res.data?.stage8 || res.data?.dashboardSettings || saved)) {
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                stage8: res.data?.stage8 || prev.stage8,
                dashboardSettings: res.data?.dashboardSettings || saved || prev.dashboardSettings,
              }
            : prev
        );
      }
      if (typeof triggerToast === "function") {
        triggerToast(`${label} ${nextValue ? "enabled" : "disabled"} and saved.`);
      }
    } catch (_err) {
      setSettings((prev) => ({ ...prev, [key]: prevValue }));
      if (typeof setProfile === "function") {
        setProfile((prev) => {
          if (!prev) return prev;
          const revertedStage8 = { ...(prev.stage8 || {}) };
          if (key === "liveForHiring") {
            revertedStage8.liveForHiring = prevValue;
            revertedStage8.isLive = prevValue;
          } else if (["availableImmediately", "openToRelocation", "usNightShift"].includes(key)) {
            revertedStage8[key] = prevValue;
          }
          return {
            ...prev,
            stage8: revertedStage8,
            dashboardSettings: {
              ...(prev.dashboardSettings || {}),
              [key]: prevValue,
            },
          };
        });
      }
      if (typeof triggerToast === "function") {
        triggerToast(`Could not save ${label}. Please try again.`);
      }
    } finally {
      setSavingKeys((prev) => ({ ...prev, [key]: false }));
    }
  };

  const renderToggle = (key, label) => {
    const on = Boolean(settings[key]);
    const busy = Boolean(savingKeys[key]);
    return (
      <div
        role="switch"
        tabIndex={0}
        aria-label={label}
        aria-checked={on}
        aria-busy={busy}
        className={"toggle " + (on ? "on" : "")}
        onClick={() => handleToggle(key, label)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleToggle(key, label);
          }
        }}
      />
    );
  };

  return (
    <div className="page active" id="page-settings">
      <div className="page-head">
        <div className="page-eyebrow">Account preferences · Privacy · Notifications</div>
        <h1 className="page-title">Settings</h1>
      </div>
      <div className="settings-grid">
        <div className="settings-card">
          <h3 style={{ fontSize: "15px", fontWeight: "800", color: "var(--navy)", margin: "0 0 12px" }}>
            Visibility &amp; Hiring
          </h3>
          <div className="setting-row">
            <div>
              <div className="setting-label">Profile Live for Hiring</div>
              <div className="setting-desc">Companies can find you</div>
            </div>
            {renderToggle("liveForHiring", "Profile Live for Hiring")}
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Available Immediately</div>
              <div className="setting-desc">Show green available badge</div>
            </div>
            {renderToggle("availableImmediately", "Available Immediately")}
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Open to Relocation</div>
              <div className="setting-desc">Anywhere in India</div>
            </div>
            {renderToggle("openToRelocation", "Open to Relocation")}
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">US Night Shift</div>
              <div className="setting-desc">Accept US-facing roles</div>
            </div>
            {renderToggle("usNightShift", "US Night Shift")}
          </div>
        </div>

        <div className="settings-card">
          <h3 style={{ fontSize: "15px", fontWeight: "800", color: "var(--navy)", margin: "0 0 12px" }}>
            Notifications
          </h3>
          <div className="setting-row">
            <div>
              <div className="setting-label">WhatsApp Updates</div>
              <div className="setting-desc">Jobs, companies, training &amp; reminders (twice a week)</div>
            </div>
            <div
              role="switch"
              tabIndex={0}
              aria-label="WhatsApp Updates"
              aria-checked={Boolean(updatePrefs?.whatsapp)}
              className={"toggle " + (updatePrefs?.whatsapp ? "on" : "")}
              onClick={() => toggleUpdatePref("whatsapp")}
            />
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Email Updates</div>
              <div className="setting-desc">Jobs, companies, training &amp; reminders (twice a week)</div>
            </div>
            <div
              role="switch"
              tabIndex={0}
              aria-label="Email Updates"
              aria-checked={Boolean(updatePrefs?.email)}
              className={"toggle " + (updatePrefs?.email ? "on" : "")}
              onClick={() => toggleUpdatePref("email")}
            />
          </div>
          <InternationalPrefs />
          <InternshipPrefs />
          <div className="setting-row">
            <div>
              <div className="setting-label">SMS on Interview</div>
              <div className="setting-desc">Urgent slot reminders</div>
            </div>
            {renderToggle("smsOnInterview", "SMS on Interview")}
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Learning Reminders</div>
              <div className="setting-desc">Daily practice nudge</div>
            </div>
            {renderToggle("learningReminders", "Learning Reminders")}
          </div>
        </div>

        <div className="settings-card">
          <h3 style={{ fontSize: "15px", fontWeight: "800", color: "var(--navy)", margin: "0 0 12px" }}>
            Privacy &amp; DPDP
          </h3>
          <div className="setting-row">
            <div>
              <div className="setting-label">Data Consent Active</div>
              <div className="setting-desc">DPDP Act compliance</div>
            </div>
            {renderToggle("dataConsentActive", "Data Consent Active")}
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Anonymize Rejections</div>
              <div className="setting-desc">Hide from other companies</div>
            </div>
            {renderToggle("anonymizeRejections", "Anonymize Rejections")}
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Request Data Export</div>
              <div className="setting-desc">GDPR-style download</div>
            </div>
            <button className="btn-secondary" onClick={() => triggerToast("Export request submitted")}>
              Export
            </button>
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Delete Account</div>
              <div className="setting-desc">Right to be forgotten</div>
            </div>
            <button
              className="btn-secondary"
              style={{ background: "var(--red-soft)", color: "var(--red)", borderColor: "var(--red-soft)" }}
              onClick={() => triggerToast("Confirmation email sent")}
            >
              Delete
            </button>
          </div>
        </div>

        <div className="settings-card">
          <h3 style={{ fontSize: "15px", fontWeight: "800", color: "var(--navy)", margin: "0 0 12px" }}>Account</h3>
          <div className="setting-row">
            <div>
              <div className="setting-label">Email</div>
              <div className="setting-desc">{candidateEmail || "Not set"}</div>
            </div>
            <button className="btn-secondary" onClick={() => triggerToast("Verification email sent")}>
              Change
            </button>
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Mobile</div>
              <div className="setting-desc">{candidatePhone || "Not set"}</div>
            </div>
            <button className="btn-secondary" onClick={() => triggerToast("OTP sent to new number")}>
              Change
            </button>
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Password</div>
              <div className="setting-desc">••••••••</div>
            </div>
            <button className="btn-secondary" onClick={() => triggerToast("Password reset email sent")}>
              Change
            </button>
          </div>
          <div className="setting-row">
            <div>
              <div className="setting-label">Two-Factor Auth</div>
              <div className="setting-desc">Extra security</div>
            </div>
            {renderToggle("twoFactorAuth", "Two-Factor Auth")}
          </div>
        </div>
      </div>
    </div>
  );
}
