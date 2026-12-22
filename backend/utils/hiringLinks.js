// Connects the batch hiring flow (routes/hiring.js) to the Academy, College and Company dashboards.
// Every hiring stage change / offer response is mirrored (best effort - never throws) into:
//   * Academy: Live Activity feed (AcademyActivityEvent), notification bell, placement confirmation queue, student placement status
//   * College: student placementLifecycle (Shortlisted / Interview / Offer / Placed), notification bell
//   * Company: notification when a candidate accepts or declines an offer
// Triggered from Application's post-save hook (models/Application.js) so every code path is covered.
const mongoose = require("mongoose");
const logger = require("./logger");
const S = require("./studentStage");

const STAGE_META = {
  exam: { label: "Assessment", event: "shortlisted", college: "SHORTLISTED" },
  technical: { label: "Technical interview", event: "stage_moved", college: "INTERVIEW_SCHEDULED" },
  hr: { label: "HR interview", event: "stage_moved", college: "INTERVIEW_SCHEDULED" },
  custom: { label: "Interview round", event: "stage_moved", college: "INTERVIEW_SCHEDULED" },
  approval: { label: "Final approval", event: "stage_moved", college: "INTERVIEW_SCHEDULED" },
  offered: { label: "Offer released", event: "offer_extended", college: "OFFER_EXTENDED" },
  hold: { label: "On hold", event: "on_hold", college: null },
  rejected: { label: "Not selected", event: "rejected", college: "REJECTED" },
};
const ACTIVE_STAGES = ["exam", "technical", "hr", "custom", "approval", "offered"];

function linkKey(h) {
  return `${h.stage || ""}|${h.offer?.status || ""}`;
}

function label(h) {
  if (h.stage === "offered" && h.offer?.status === "accepted") return "Offer accepted - placed";
  if (h.stage === "offered" && h.offer?.status === "declined") return "Offer declined";
  if (h.stage === "custom" && h.custom && h.custom.name) return h.custom.name;
  return STAGE_META[h.stage]?.label || "Applied";
}

async function notify(Notification, recipientType, recipientId, title, message, meta) {
  try {
    await Notification.create({ recipientType, recipientId: String(recipientId), title, message, type: "hiring_update", meta: { source: "hiring-flow", ...(meta || {}) } });
  } catch (err) {
    logger.warn(`Hiring link notification failed: ${err.message}`);
  }
}

const COLLEGE_STATUS = {
  shortlisted: "SHORTLISTED", exam: "SHORTLISTED", interview: "INTERVIEW_SCHEDULED", technical: "INTERVIEW_SCHEDULED", hr: "INTERVIEW_SCHEDULED",
  custom: "INTERVIEW_SCHEDULED", approval: "INTERVIEW_SCHEDULED", offered: "OFFER_EXTENDED", hold: null, rejected: "REJECTED",
};

async function roleOf(app, company, deps) {
  if (company && company.jobId && company.jobId === app.jobId && company.stage9 && company.stage9.roletitle) return company.stage9.roletitle;
  try {
    const Job = deps.Job || mongoose.model("Job");
    const j = await Job.findOne({ jobId: app.jobId }).select("fields.roletitle").lean();
    return (j && j.fields && j.fields.roletitle) || "";
  } catch (_) { return ""; }
}

// Runs after an Application is saved. Idempotent: a marker (hiring.linked) remembers what was already mirrored.
async function syncAfterSave(app, deps = {}) {
  try {
    const h = app && app.hiring;
    if (!h) return;
    const inPipeline = Boolean(h.stage && h.stage !== "applied");
    const stage = S.stageKey(app);
    const was = h.linked || {};
    // What the other dashboards were last told. Each part is compared on its own, so one save can report a new stage,
    // a newly booked interview, or both - and saving again reports nothing.
    const key = inPipeline ? linkKey(h) : was.key || "";
    const iv = S.interviewOf(app, stage);
    const slot = iv && iv.at && !iv.done ? `${stage}|${new Date(iv.at).toISOString()}|${iv.type}` : "";
    const college = `${stage}|${(h.offer && h.offer.status) || ""}`;
    const jobId = app.jobId || "";
    const stageChanged = inPipeline && was.key !== key;
    // jobId is compared only once it has been recorded: older records have none
    const jobChanged = Boolean(was.jobId && was.jobId !== jobId);
    const slotChanged = Boolean(slot && was.slot !== slot && new Date(iv.at).getTime() > Date.now());
    // `college` is missing on records linked before it existed: those were already reported, so only a new stage counts
    const collegeChanged = stage !== "applied" && (was.college === undefined && was.key ? stageChanged : was.college !== college);
    if (!stageChanged && !jobChanged && !slotChanged && !collegeChanged && (was.jobId || !inPipeline)) return;
    // The interview-outcome route announces its own reschedule; do not announce it twice.
    const announced = app.interviewOutcome === "rescheduled" && app.interviewOutcomeAt && Date.now() - new Date(app.interviewOutcomeAt).getTime() < 60000;

    const Application = deps.Application || mongoose.model("Application");
    const Candidate = deps.Candidate || mongoose.model("Candidate");
    const Company = deps.Company || mongoose.model("Company");
    const Notification = deps.Notification || mongoose.model("Notification");
    const PlacementConfirmation = deps.PlacementConfirmation || require("../models/PlacementConfirmation");
    const emitAcademyEvent = deps.emitAcademyEvent || require("./academyEvents").emitAcademyEvent;

    // Mark first so a failure below can never cause a duplicate storm on the next save.
    const linked = { key, slot: slot || was.slot || "", college, jobId, at: new Date().toISOString() };
    h.linked = linked; // also kept in memory so a later save of this same document keeps it
    await Application.updateOne({ _id: app._id }, { $set: { "hiring.linked": linked } });
    if (!stageChanged && !jobChanged && !slotChanged && !collegeChanged) return; // only the bookkeeping was missing

    const candidate = await Candidate.findById(app.candidateId);
    if (!candidate) return;
    const academyId = await (deps.academyIdOf || require("./academyEvents").academyIdOf)(candidate);
    const collegeId = candidate.collegeId || null;
    const company = await Company.findById(app.companyId).select("companyName jobId jdPublished stage9.roletitle").lean();
    const companyName = company?.companyName || "the employer";
    const name = candidate.stage1?.fullName || (candidate.email || "").split("@")[0] || "Candidate";
    const offer = h.offer || {};
    const role = offer.role || (await roleOf(app, company, deps));
    const roleText = role ? ` for ${role}` : "";
    const stageLabel = label(h);
    const accepted = h.stage === "offered" && offer.status === "accepted";
    const declined = h.stage === "offered" && offer.status === "declined";
    const meta = STAGE_META[h.stage] || {};

    // ---------------- Academy ----------------
    const emit = (eventType, eventMeta) => emitAcademyEvent({ candidate, eventType, companyId: app.companyId, companyName, jobTitle: role || undefined, applicationId: app._id, eventMeta });
    if (jobChanged) {
      const last = (h.jobHistory || []).slice(-1)[0] || {};
      if (academyId) await emit("job_changed", { stage: h.stage, from: last.fromTitle || "", to: last.toTitle || role });
      for (const [who, id] of [["academy", academyId], ["college", collegeId]]) if (id) await notify(Notification, who, id, `${name}: moved to another job at ${companyName}`, `${companyName} moved ${name}${last.fromTitle ? ` from ${last.fromTitle}` : ""} to ${last.toTitle || role || "another opening"}. The rounds start again for the new job.`, { candidateId: String(candidate._id), companyName, stage: h.stage, actionType: "interviews" });
    }
    if (academyId && stageChanged) {
      let eventType = meta.event;
      if (accepted) eventType = "offer_accepted";
      if (declined) eventType = "offer_declined";
      if (eventType) {
        await emitAcademyEvent({
          candidate,
          eventType,
          companyId: app.companyId,
          companyName,
          jobTitle: role || undefined,
          applicationId: app._id,
          eventMeta: {
            stage: h.stage,
            stageLabel,
            ...(offer.ctc ? { salary: `${offer.ctc} LPA` } : {}),
            ...(declined ? { reason: "Candidate declined the offer" } : {}),
            ...(h.stage === "rejected" && h.rejection?.reason ? { reason: h.rejection.reason } : {}),
          },
        });
      }
      await notify(
        Notification, "academy", academyId,
        accepted ? `Placement confirmed: ${name} at ${companyName}` : `${name}: ${stageLabel} at ${companyName}`,
        accepted
          ? `${name} accepted the offer${role ? ` for ${role}` : ""}${offer.ctc ? ` (${offer.ctc} LPA)` : ""}. It is in your placement confirmations queue.`
          : `${name} is now at "${stageLabel}"${roleText} in ${companyName}'s hiring process.`,
        { candidateId: String(candidate._id), companyName, stage: h.stage, actionType: h.stage === "offered" ? "placements" : "interviews" }
      );

      if (accepted) {
        const existing = await PlacementConfirmation.findOne({ candidateId: candidate._id, companyId: app.companyId });
        if (!existing) {
          await PlacementConfirmation.create({
            academyId,
            candidateId: candidate._id,
            candidateName: name,
            candidateEmail: candidate.email || "",
            companyId: app.companyId,
            companyName,
            batchCode: candidate.stage2?.batch || "",
            courseTitle: candidate.stage2?.course || "",
            role: role || "Medical Coder",
            ctc: offer.ctc ? `${offer.ctc} LPA` : "To be confirmed",
            city: candidate.stage1?.city || "",
          });
        }
        candidate.stage8 = {
          ...(candidate.stage8 || {}),
          placementStatus: `Placed at ${companyName} — Pending Confirmation`,
          employer: companyName,
          role: role || candidate.stage8?.role || "",
          ctc: offer.ctc ? `${offer.ctc} LPA` : candidate.stage8?.ctc || "",
          placedAt: new Date(),
        };
        candidate.markModified("stage8");
      }
    }

    // A company that shortlists / rejects / holds by hand: that route records the academy event itself, the bell comes from here.
    if (academyId && collegeChanged && !stageChanged && stage !== "offered") {
      const text = S.stageLabelOf(app, stage);
      await notify(Notification, "academy", academyId, `${name}: ${text} at ${companyName}`, `${name} is now at "${text}"${roleText} in ${companyName}'s hiring process.`, { candidateId: String(candidate._id), companyName, stage, actionType: stage === "joined" ? "placements" : "interviews" });
    }

    if (slotChanged && !announced) {
      const moved = was.slot && was.slot.split("|")[0] === stage && was.slot.split("|")[1] !== slot.split("|")[1];
      const when = new Date(iv.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
      const title = `${name}: ${iv.round} ${moved ? "rescheduled" : "scheduled"} at ${companyName}`;
      const message = `${iv.round}${roleText} with ${companyName} on ${when}${iv.type ? ` (${iv.type})` : ""}${iv.place ? ` at ${iv.place}` : ""}.`;
      const info = { candidateId: String(candidate._id), companyName, stage, actionType: "interviews" };
      if (academyId) {
        await emit(moved ? "interview_rescheduled" : "interview_scheduled", { stage, stageLabel: iv.round, interviewTime: when, interviewType: iv.type, place: iv.place });
        await notify(Notification, "academy", academyId, title, message, info);
      }
      if (collegeId) await notify(Notification, "college", collegeId, title, message, info);
    }

    // ---------------- College ----------------
    // Also covers companies that shortlist / reject / hold by hand, outside the hiring rounds. A hire set by hand is
    // written by routes/company.js itself.
    if (collegeId && collegeChanged && !(stage === "offered" && h.stage !== "offered")) {
      const collegeLabel = S.stageLabelOf(app, stage);
      const lc = { ...(candidate.placementLifecycle || {}) };
      let next = accepted || stage === "joined" ? "PLACED" : COLLEGE_STATUS[stage] || null;
      if (declined) next = "AVAILABLE";
      if (next && lc.currentStatus !== "PLACED") {
        if (next === "REJECTED" || next === "AVAILABLE") {
          // Don't mark rejected/available while another company process is still active for this student.
          const others = await Application.countDocuments({ candidateId: candidate._id, _id: { $ne: app._id }, $or: [{ "hiring.stage": { $in: ACTIVE_STAGES } }, { status: { $in: ["shortlisted", "interviewing", "hired"] } }] });
          if (others > 0) next = null;
        }
        if (next) {
          lc.previousStatus = lc.currentStatus || "AVAILABLE";
          lc.currentStatus = next;
          if (next === "PLACED") {
            lc.placedCompanyId = app.companyId;
            lc.placedCompanyName = companyName;
            lc.placedRole = role || lc.placedRole || "";
            lc.placedCtc = offer.ctc ? `${offer.ctc} LPA` : lc.placedCtc || "";
            lc.placedDate = lc.placedDate || new Date();
            if (offer.joinDate) lc.joiningDate = offer.joinDate;
          }
          candidate.placementLifecycle = lc;
          candidate.markModified("placementLifecycle");
        }
      }
      await notify(
        Notification, "college", collegeId,
        accepted && stage !== "joined" ? `Student placed: ${name} at ${companyName}` : `${name}: ${collegeLabel} at ${companyName}`,
        accepted
          ? `${name} accepted ${companyName}'s offer${role ? ` for ${role}` : ""}${offer.ctc ? ` (${offer.ctc} LPA)` : ""}. Placement record updated.`
          : `${name} is now at "${collegeLabel}"${roleText} in ${companyName}'s hiring process.`,
        { candidateId: String(candidate._id), companyName, stage, actionType: "placements" }
      );
    }

    if (candidate.isModified && candidate.isModified()) await candidate.save();

    // ---------------- Company ----------------
    if (stageChanged && (accepted || declined)) {
      await notify(
        Notification, "company", app.companyId,
        accepted ? `${name} accepted your offer` : `${name} declined your offer`,
        accepted ? `${name} accepted the ${role || "offered role"} offer. Joining ${offer.joinDate ? new Date(offer.joinDate).toDateString() : "date as agreed"}.` : `${name} declined the ${role || "offered role"} offer.`,
        { candidateId: String(candidate._id), applicationId: String(app._id), actionType: "hiring" }
      );
    }
  } catch (err) {
    logger.warn(`Hiring dashboard sync failed: ${err.message}`);
  }
}

// One summary per candidate (their most advanced company process) for the Academy / College candidate lists.
async function hiringSummary(candidateIds) {
  const out = {};
  try {
    (await S.viewsForCandidates(candidateIds)).forEach((v) => {
      const cur = out[v.candidateId];
      const processes = (cur ? cur.processes : 0) + 1;
      out[v.candidateId] = cur && S.rank(cur) <= S.rank(v) ? { ...cur, processes }
        : { processes, stage: v.stage, stageLabel: v.stageLabel, company: v.company, role: v.role, offer: v.offer, offerStatus: (v.offer && v.offer.status) || "", interview: v.interview, updatedAt: v.updatedAt };
    });
  } catch (err) { logger.warn(`hiringSummary failed: ${err.message}`); }
  return out;
}

module.exports = { syncAfterSave, hiringSummary, STAGE_META };
