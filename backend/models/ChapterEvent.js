const mongoose = require("mongoose");

// A webinar / meeting / workshop run by an AAPC local chapter (or Talentera with a chapter), entered by the Talentera team.
const ChapterEventSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    chapterName: { type: String, required: true, trim: true, maxlength: 120 }, // e.g. "AAPC Coimbatore Local Chapter"
    chapterCity: { type: String, default: "", trim: true, maxlength: 80 },
    chapterState: { type: String, default: "", trim: true, maxlength: 80 },
    topic: { type: String, default: "", trim: true, maxlength: 120 }, // e.g. "ICD-10-CM updates"
    description: { type: String, default: "", maxlength: 3000 },
    speaker: { type: String, default: "", trim: true, maxlength: 160 },
    startsAt: { type: Date, required: true, index: true },
    endsAt: { type: Date, default: null },
    mode: { type: String, enum: ["virtual", "in-person"], default: "virtual" },
    minAttendancePct: { type: Number, default: 75, min: 0, max: 100 }, // % of the session a member must stay connected (0 = not required)
    zoomMeetingId: { type: String, default: "", trim: true, maxlength: 40 }, // set when Talentera created / linked the Zoom meeting (enables the Zoom attendance sync)
    zoomManaged: { type: Boolean, default: false }, // true = Talentera created the meeting through the Zoom API
    joinLink: { type: String, default: "", trim: true, maxlength: 500 }, // shown only to registered members
    venue: { type: String, default: "", trim: true, maxlength: 300 },
    ceus: { type: Number, default: 0, min: 0, max: 50 }, // CEUs awarded for attending
    ceuNote: { type: String, default: "", maxlength: 300 }, // how/when the official CEU certificate is issued
    fee: { type: Number, default: 0, min: 0 }, // INR, 0 = free
    capacity: { type: Number, default: 0, min: 0 }, // 0 = unlimited
    registrationDeadline: { type: Date, default: null },
    status: { type: String, enum: ["draft", "published", "cancelled"], default: "draft", index: true },
    createdBy: { type: String, default: "" },
    updatedBy: { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("ChapterEvent", ChapterEventSchema);
