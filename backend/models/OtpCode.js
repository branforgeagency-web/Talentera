const mongoose = require("mongoose");

// Pending email OTPs. Stored in MongoDB (not process memory) so a code still works after the API
// restarts or when more than one API instance is running; the TTL index removes expired codes.
const OtpCodeSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, index: true },
  otp: { type: String, required: true },
  expiresAt: { type: Date, required: true },
});
OtpCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.models.OtpCode || mongoose.model("OtpCode", OtpCodeSchema);
