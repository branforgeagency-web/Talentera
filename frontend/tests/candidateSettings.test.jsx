import React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import CandidateSettingsSection from "../src/components/CandidateSettingsSection.jsx";

describe("CandidateSettingsSection", () => {
  it("reflects saved Visibility, Notifications, Privacy, and Account toggles from profile state", () => {
    const profile = {
      isSubmitted: false,
      stage8: { liveForHiring: true, isLive: true },
      dashboardSettings: {
        availableImmediately: true,
        openToRelocation: true,
        usNightShift: false,
        smsOnInterview: false,
        learningReminders: true,
        dataConsentActive: true,
        anonymizeRejections: false,
        twoFactorAuth: true,
      },
    };
    const html = renderToStaticMarkup(
      <CandidateSettingsSection
        profile={profile}
        setProfile={() => {}}
        isProfileLive={(p) => Boolean(p?.stage8?.liveForHiring)}
        updatePrefs={{ email: true, whatsapp: false }}
        toggleUpdatePref={() => {}}
        candidateEmail="anitha@example.com"
        candidatePhone="9876543210"
        triggerToast={() => {}}
      />
    );
    expect(html).toContain('aria-label="Profile Live for Hiring" aria-checked="true"');
    expect(html).toContain('aria-label="Available Immediately" aria-checked="true"');
    expect(html).toContain('aria-label="Open to Relocation" aria-checked="true"');
    expect(html).toContain('aria-label="US Night Shift" aria-checked="false"');
    expect(html).toContain('aria-label="Learning Reminders" aria-checked="true"');
    expect(html).toContain('aria-label="SMS on Interview" aria-checked="false"');
    expect(html).toContain('aria-label="Two-Factor Auth" aria-checked="true"');
  });
});
