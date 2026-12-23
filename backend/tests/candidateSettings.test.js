process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";

const request = require("supertest");
const express = require("express");

jest.mock("../models/Candidate");
jest.mock("../models/Company");
jest.mock("../models/Application");
jest.mock("../models/Notification");
jest.mock("../models/Job");
jest.mock("../models/AcademyActivityEvent");
jest.mock("../models/PlacementConfirmation");
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const Candidate = require("../models/Candidate");
const candidateRoutes = require("../routes/candidate");
const { signToken } = require("../middleware/auth");

const app = express();
app.use(express.json());
app.use("/api/candidate", candidateRoutes);

const CAND_ID = "64b000000000000000000d99";
const candTok = signToken(CAND_ID, "candidate");

describe("Candidate Dashboard Settings (GET / PUT /api/candidate/settings)", () => {
  test("saves Visibility & Hiring, Notifications, Privacy, and Account toggles and returns them on GET", async () => {
    const stored = {
      _id: CAND_ID,
      stage8: {},
      dashboardSettings: {},
      isSubmitted: false,
      markModified: jest.fn(),
      save: jest.fn().mockResolvedValue(true),
    };
    Candidate.findById = jest.fn().mockResolvedValue(stored);

    const initial = await request(app)
      .get("/api/candidate/settings")
      .set("Authorization", `Bearer ${candTok}`);
    expect(initial.status).toBe(200);
    expect(initial.body.settings).toEqual({
      liveForHiring: false,
      availableImmediately: false,
      openToRelocation: false,
      usNightShift: false,
      smsOnInterview: true,
      learningReminders: false,
      dataConsentActive: true,
      anonymizeRejections: true,
      twoFactorAuth: false,
    });

    const put1 = await request(app)
      .put("/api/candidate/settings")
      .set("Authorization", `Bearer ${candTok}`)
      .send({
        liveForHiring: true,
        availableImmediately: true,
        openToRelocation: true,
        learningReminders: true,
        smsOnInterview: false,
        twoFactorAuth: true,
      });
    expect(put1.status).toBe(200);
    expect(stored.stage8.liveForHiring).toBe(true);
    expect(stored.stage8.isLive).toBe(true);
    expect(stored.dashboardSettings.availableImmediately).toBe(true);
    expect(stored.dashboardSettings.openToRelocation).toBe(true);
    expect(stored.dashboardSettings.learningReminders).toBe(true);
    expect(stored.dashboardSettings.smsOnInterview).toBe(false);
    expect(stored.dashboardSettings.twoFactorAuth).toBe(true);
    expect(stored.markModified).toHaveBeenCalledWith("stage8");
    expect(stored.markModified).toHaveBeenCalledWith("dashboardSettings");
    expect(stored.save).toHaveBeenCalled();

    const reloaded = await request(app)
      .get("/api/candidate/settings")
      .set("Authorization", `Bearer ${candTok}`);
    expect(reloaded.status).toBe(200);
    expect(reloaded.body.settings).toEqual({
      liveForHiring: true,
      availableImmediately: true,
      openToRelocation: true,
      usNightShift: false,
      smsOnInterview: false,
      learningReminders: true,
      dataConsentActive: true,
      anonymizeRejections: true,
      twoFactorAuth: true,
    });
  });
});
