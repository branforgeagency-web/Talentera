// Email + in-app (bell) notifications for chapter webinars:
//   1) right after a member registers, and
//   2) when the join link becomes active (JOIN_OPENS_MIN before the start) for everyone registered.
const Notification = require("../models/Notification");
const ChapterEvent = require("../models/ChapterEvent");
const ChapterEventRegistration = require("../models/ChapterEventRegistration");
const Candidate = require("../models/Candidate");
const { sendTransactionalEmail, wrapEmailTemplate } = require("./email");
const { appUrl } = require("./appUrl");
const logger = require("./logger");

const JOIN_OPENS_MIN = 30;
const IST = { dateStyle: "full", timeStyle: "short", timeZone: "Asia/Kolkata" };

const sessionEnd = (ev) => (ev.endsAt ? new Date(ev.endsAt).getTime() : new Date(ev.startsAt).getTime() + 2 * 3600 * 1000);
// The join link is active from JOIN_OPENS_MIN before the start until the session ends.
function joinWindowOpen(ev, now = Date.now()) {
  return now >= new Date(ev.startsAt).getTime() - JOIN_OPENS_MIN * 60000 && now <= sessionEnd(ev);
}

async function send({ candidateId, email, name, title, message, bodyHtml, key }) {
  try {
    if (key && (await Notification.exists({ recipientType: "candidate", recipientId: String(candidateId), "meta.key": key }))) return;
    await Notification.create({
      recipientType: "candidate", recipientId: String(candidateId), type: "reminder", title, message,
      meta: { key, source: "admin", senderName: "Talentera CEUs & Webinars", actionLabel: "View webinars" },
    });
  } catch (e) { logger.warn(`[CHAPTER] bell notification failed: ${e.message}`); }
  if (email) {
    sendTransactionalEmail({
      to: email, toName: name || "there", subject: title,
      html: wrapEmailTemplate(title, bodyHtml, { cta: { label: "Open CEUs & Webinars", url: `${appUrl()}/dashboard` }, preheader: message }),
    }).catch((e) => logger.warn(`[CHAPTER] email failed for ${email}: ${e.message}`));
  }
}

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const detailsHtml = (ev, name, intro, link) => {
  const row = (k, v) => (v ? `<tr><td style="padding:6px 12px 6px 0;color:#64748B;font-size:13px;vertical-align:top;white-space:nowrap;">${k}</td><td style="padding:6px 0;color:#0F172A;font-size:14px;font-weight:600;">${v}</td></tr>` : "");
  return `<p style="margin:0 0 12px;">Hi ${esc(name || "there")},</p><p style="margin:0 0 12px;">${intro}</p>
<table style="border-collapse:collapse;margin:12px 0;">${row("Event", esc(ev.title))}${row("Chapter", esc(ev.chapterName))}${row("When", new Date(ev.startsAt).toLocaleString("en-IN", IST))}${row("Topic", esc(ev.topic))}${row("Speaker", esc(ev.speaker))}${row("CEUs", ev.ceus ? `${ev.ceus}` : "")}${ev.mode === "in-person" ? row("Venue", esc(ev.venue)) : ""}${link ? row("Join link", `<a href="${esc(link)}">${esc(link)}</a>`) : ""}</table>`;
};

// Sent right after registering. If the link is already active, says so and marks the link notice as sent.
async function notifyRegistered(ev, reg) {
  const cand = await Candidate.findById(reg.candidateId).select("email stage1").lean();
  if (!cand) return;
  const name = cand.stage1 && cand.stage1.fullName;
  const when = new Date(ev.startsAt).toLocaleString("en-IN", IST);
  const active = ev.mode === "virtual" && joinWindowOpen(ev);
  const link = active ? reg.zoomJoinUrl || ev.joinLink : "";
  const title = `Registered: ${ev.title}`;
  const message = ev.mode === "virtual"
    ? `You are registered for "${ev.title}" (${ev.chapterName}) on ${when}. ${active ? "The join link is active now - open CEUs & Webinars and click Join webinar." : "The join link will be sent to you 30 minutes before the start."}`
    : `You are registered for "${ev.title}" (${ev.chapterName}) on ${when}.${ev.venue ? " Venue: " + ev.venue + "." : ""}`;
  const intro = ev.mode === "virtual"
    ? `You are registered for this webinar. ${active ? "The join link is active now." : "We will email you the join link and notify you here 30 minutes before it starts."}`
    : "You are registered for this chapter meeting.";
  await send({ candidateId: reg.candidateId, email: cand.email, name, title, message, bodyHtml: detailsHtml(ev, name, intro, link), key: `chapter-reg:${ev._id}:${reg.candidateId}` });
  if (active && !reg.linkNotifiedAt) { reg.linkNotifiedAt = new Date(); await reg.save(); }
}

// Every few minutes: tell registered members their join link is now active.
async function runJoinLinkSweep(now = Date.now()) {
  const events = await ChapterEvent.find({ status: "published", mode: "virtual", startsAt: { $lte: new Date(now + JOIN_OPENS_MIN * 60000) } }).lean();
  let sent = 0;
  for (const ev of events.filter((e) => joinWindowOpen(e, now))) {
    const regs = await ChapterEventRegistration.find({ eventId: ev._id, status: "registered", linkNotifiedAt: null }).select("_id").lean();
    for (const r of regs) {
      // atomic claim so two server instances never send twice
      const reg = await ChapterEventRegistration.findOneAndUpdate({ _id: r._id, linkNotifiedAt: null, status: "registered" }, { $set: { linkNotifiedAt: new Date() } }, { new: true });
      if (!reg) continue;
      const cand = await Candidate.findById(reg.candidateId).select("email stage1").lean();
      if (!cand) continue;
      const name = cand.stage1 && cand.stage1.fullName;
      const link = reg.zoomJoinUrl || ev.joinLink;
      const when = new Date(ev.startsAt).toLocaleString("en-IN", IST);
      await send({
        candidateId: reg.candidateId, email: cand.email, name,
        title: `Your webinar link is active: ${ev.title}`,
        message: `The join link for "${ev.title}" is now active. It starts ${when}. Open CEUs & Webinars and click Join webinar.`,
        bodyHtml: detailsHtml(ev, name, "Your webinar link is now active. You can join from Talentera (CEUs & Webinars) or use the link below.", link),
        key: `chapter-link:${ev._id}:${reg.candidateId}`,
      });
      sent += 1;
    }
  }
  return sent;
}

function initChapterNotifier() {
  setTimeout(() => runJoinLinkSweep().catch((e) => logger.warn(`[CHAPTER] startup sweep failed: ${e.message}`)), 30000);
  setInterval(() => runJoinLinkSweep().catch((e) => logger.warn(`[CHAPTER] sweep failed: ${e.message}`)), 2 * 60 * 1000).unref?.();
  logger.info("[CHAPTER] Webinar join-link notifier initialized (every 2 minutes).");
}

module.exports = { joinWindowOpen, notifyRegistered, runJoinLinkSweep, initChapterNotifier, JOIN_OPENS_MIN };
