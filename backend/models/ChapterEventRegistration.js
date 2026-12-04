const mongoose = require("mongoose");

const ChapterEventRegistrationSchema = new mongoose.Schema(
  {
    eventId: { type: mongoose.Schema.Types.ObjectId, ref: "ChapterEvent", required: true, index: true },
    candidateId: { type: mongoose.Schema.Types.ObjectId, ref: "Candidate", required: true, index: true },
    status: { type: String, enum: ["registered", "cancelled"], default: "registered" },
    registeredAt: { type: Date, default: Date.now },
    cancelledAt: { type: Date, default: null },
    joinedAt: { type: Date, default: null }, // candidate opened the join link
    linkNotifiedAt: { type: Date, default: null }, // "your join link is active" email + bell notice already sent
    zoomRegistrantId: { type: String, default: "" },
    zoomJoinUrl: { type: String, default: "" }, // personal Zoom join link tied to this member
    zoomSeconds: { type: Number, default: 0 }, // time connected, from the Zoom participant report
    zoomSyncedAt: { type: Date, default: null },
    attended: { type: Boolean, default: false }, // confirmed by Talentera staff
    attendedAt: { type: Date, default: null },
    ceusAwarded: { type: Number, default: 0 },
  },
  { timestamps: true }
);
ChapterEventRegistrationSchema.index({ eventId: 1, candidateId: 1 }, { unique: true });

module.exports = mongoose.model("ChapterEventRegistration", ChapterEventRegistrationSchema);
