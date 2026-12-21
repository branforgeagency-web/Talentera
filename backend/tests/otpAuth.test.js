// Signed OTP tokens need a server secret; CI does not set one, so give the tests their own.
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-only-secret-for-otp-tokens";
const request = require("supertest");
const express = require("express");
const otpRoutes = require("../routes/otp");
const { verifyWidgetAccessToken } = require("../utils/msg91Widget");

const app = express();
app.use(express.json());
app.use("/api/otp", otpRoutes);

describe("OTP Send and Verify Flow", () => {
  test("sends and verifies Email OTP successfully", async () => {
    const sendRes = await request(app)
      .post("/api/otp/send")
      .send({ email: "student.test@example.com" });

    expect(sendRes.status).toBe(200);
    expect(sendRes.body.success).toBe(true);
    expect(sendRes.body.otpCode).toBeDefined();

    const otpCode = sendRes.body.otpCode;

    const verifyRes = await request(app)
      .post("/api/otp/verify")
      .send({ email: "student.test@example.com", otp: otpCode });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    expect(verifyRes.body.accessToken).toMatch(/^otp_token_/);

    // Verify token with verifyWidgetAccessToken
    const tokenCheck = await verifyWidgetAccessToken(verifyRes.body.accessToken, { email: "student.test@example.com" });
    expect(tokenCheck.success).toBe(true);
  });

  test("a token only works for the e-mail it was issued for, and not once altered or expired", async () => {
    const { issueOtpToken } = require("../utils/msg91Widget");
    const t = issueOtpToken("Asha@Example.com");
    await expect(verifyWidgetAccessToken(t, { email: "asha@example.com" })).resolves.toMatchObject({ success: true });
    await expect(verifyWidgetAccessToken(t, { email: "someone.else@example.com" })).rejects.toMatchObject({ code: "OTP_VERIFY_FAILED" });
    await expect(verifyWidgetAccessToken(t)).rejects.toMatchObject({ code: "OTP_VERIFY_FAILED" });
    await expect(verifyWidgetAccessToken(t.slice(0, -1) + (t.endsWith("0") ? "1" : "0"), { email: "asha@example.com" })).rejects.toMatchObject({ code: "OTP_VERIFY_FAILED" });
    const realNow = Date.now;
    Date.now = () => realNow() + 16 * 60 * 1000;
    try { await expect(verifyWidgetAccessToken(t, { email: "asha@example.com" })).rejects.toMatchObject({ code: "OTP_VERIFY_FAILED" }); } finally { Date.now = realNow; }
  });

  test("made-up tokens that used to be trusted are now refused", async () => {
    for (const fake of ["otp_token_1_1", "otp_token_9999999999999_" + "a".repeat(40), "brevo_token_x", "msg91_token_x", "demo_x"]) {
      await expect(verifyWidgetAccessToken(fake, { email: "asha@example.com" })).rejects.toBeTruthy();
    }
  });

  test("rejects invalid OTP code", async () => {
    await request(app)
      .post("/api/otp/send")
      .send({ email: "wrong@example.com" });

    const verifyRes = await request(app)
      .post("/api/otp/verify")
      .send({ email: "wrong@example.com", otp: "000000" });

    expect(verifyRes.status).toBe(400);
    expect(verifyRes.body.message).toMatch(/Invalid OTP/i);
  });

  test("rejects send request without valid email", async () => {
    const sendRes = await request(app)
      .post("/api/otp/send")
      .send({ email: "not-an-email" });

    expect(sendRes.status).toBe(400);
    expect(sendRes.body.message).toMatch(/valid email address/i);
  });
});
