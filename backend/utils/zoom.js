/**
 * Zoom integration (Server-to-Server OAuth app on the Zoom account that hosts the chapter webinars).
 * Env: ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET  (optional ZOOM_HOST_USER, default "me")
 * App scopes: meeting:write:admin (or meeting:write:meeting:admin), meeting:read:admin, report:read:admin
 * Only meetings on that Zoom account can be created / read through this app.
 */
const axios = require("axios");

const BASE = "https://api.zoom.us/v2";
let cached = { token: "", exp: 0 };

const isConfigured = () => !!(process.env.ZOOM_ACCOUNT_ID && process.env.ZOOM_CLIENT_ID && process.env.ZOOM_CLIENT_SECRET);

async function token() {
  if (cached.token && Date.now() < cached.exp - 60000) return cached.token;
  const basic = Buffer.from(`${process.env.ZOOM_CLIENT_ID}:${process.env.ZOOM_CLIENT_SECRET}`).toString("base64");
  const r = await axios.post("https://zoom.us/oauth/token", null, {
    params: { grant_type: "account_credentials", account_id: process.env.ZOOM_ACCOUNT_ID },
    headers: { Authorization: `Basic ${basic}` }, timeout: 15000,
  });
  cached = { token: r.data.access_token, exp: Date.now() + (r.data.expires_in || 3600) * 1000 };
  return cached.token;
}

async function call(method, path, { params, data } = {}) {
  try {
    const r = await axios({ method, url: BASE + path, params, data, headers: { Authorization: `Bearer ${await token()}` }, timeout: 20000 });
    return r.data;
  } catch (e) {
    const msg = (e.response && e.response.data && e.response.data.message) || e.message;
    const err = new Error(`Zoom: ${msg}`);
    err.status = e.response && e.response.status;
    throw err;
  }
}

// Creates a scheduled meeting with registration on (so every join is tied to a registrant email).
async function createMeeting({ topic, startsAt, endsAt, agenda }) {
  const start = new Date(startsAt);
  const minutes = endsAt ? Math.max(15, Math.round((new Date(endsAt) - start) / 60000)) : 60;
  const m = await call("post", `/users/${process.env.ZOOM_HOST_USER || "me"}/meetings`, {
    data: {
      topic: String(topic).slice(0, 200), type: 2, start_time: start.toISOString().replace(/\.\d{3}Z$/, "Z"), duration: minutes, timezone: "Asia/Kolkata",
      agenda: String(agenda || "").slice(0, 1000),
      settings: { approval_type: 0, registration_type: 1, registrants_email_notification: false, waiting_room: false, join_before_host: false },
    },
  });
  return { meetingId: String(m.id), joinUrl: m.join_url, registrationUrl: m.registration_url || "" };
}

async function updateMeeting(meetingId, { topic, startsAt, endsAt }) {
  const start = new Date(startsAt);
  const minutes = endsAt ? Math.max(15, Math.round((new Date(endsAt) - start) / 60000)) : 60;
  await call("patch", `/meetings/${meetingId}`, { data: { topic: String(topic).slice(0, 200), start_time: start.toISOString().replace(/\.\d{3}Z$/, "Z"), duration: minutes, timezone: "Asia/Kolkata" } });
}

async function deleteMeeting(meetingId) {
  await call("delete", `/meetings/${meetingId}`, { params: { schedule_for_reminder: false } });
}

// Registers one person; returns their personal join link and registrant id.
async function addRegistrant(meetingId, { email, name }) {
  const parts = String(name || "Talentera Member").trim().split(/\s+/);
  const r = await call("post", `/meetings/${meetingId}/registrants`, { data: { email, first_name: parts[0] || "Member", last_name: parts.slice(1).join(" ") || "-", auto_approve: true } });
  return { registrantId: r.registrant_id || "", joinUrl: r.join_url || "" };
}

// Participant report: one row per join session (name, user_email, join_time, leave_time, duration seconds, registrant_id).
async function getParticipants(meetingId) {
  const out = [];
  let next = "";
  do {
    const r = await call("get", `/report/meetings/${meetingId}/participants`, { params: { page_size: 300, ...(next ? { next_page_token: next } : {}) } });
    out.push(...(r.participants || []));
    next = r.next_page_token || "";
  } while (next);
  return out;
}

module.exports = { isConfigured, createMeeting, updateMeeting, deleteMeeting, addRegistrant, getParticipants };
