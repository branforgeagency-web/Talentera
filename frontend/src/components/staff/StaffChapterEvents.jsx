import React, { useCallback, useEffect, useState } from "react";

const inp = { width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box", fontFamily: "inherit" };
const lbl = { display: "block", fontSize: 11, fontWeight: 800, letterSpacing: "0.05em", textTransform: "uppercase", color: "#64748B", marginBottom: 4 };
const btn = (bg, color = "#fff", border = "none") => ({ padding: "8px 16px", borderRadius: 8, border, background: bg, color, fontWeight: 800, cursor: "pointer", fontSize: 13 });
const toLocal = (v) => { if (!v) return ""; const d = new Date(v); if (Number.isNaN(d.getTime())) return ""; const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const fmt = (v) => (v ? new Date(v).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "-");
const blank = { title: "", chapterName: "", chapterCity: "", chapterState: "", topic: "", description: "", speaker: "", startsAt: "", endsAt: "", mode: "virtual", joinLink: "", venue: "", ceus: "", ceuNote: "", fee: "", capacity: "", registrationDeadline: "", minAttendancePct: 75, zoomMode: "none", zoomMeetingId: "" };

// Defined OUTSIDE the page component so inputs keep focus while typing (a component defined inside re-mounts on every keystroke).
function Field({ form, set, label, k, type = "text", ph, rows }) {
  return (
    <div><label style={lbl}>{label}</label>{rows ? <textarea rows={rows} value={form[k]} onChange={set(k)} style={inp} placeholder={ph} /> : <input type={type} value={form[k]} onChange={set(k)} style={inp} placeholder={ph} />}</div>
  );
}

// Talentera team: add AAPC local chapter webinars/meetings, publish them to candidates, and record attendance + CEUs.
export default function StaffChapterEvents({ getAuthHeader, showToast }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null); // { id?, ...fields }
  const [regs, setRegs] = useState(null); // { event, list }
  const [busy, setBusy] = useState(false);

  const api = useCallback(async (url, method = "GET", body) => {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json", ...getAuthHeader() }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Request failed.");
    return data;
  }, [getAuthHeader]);

  const load = useCallback(async () => {
    try { setEvents((await api("/api/staff/chapter-events")).events || []); } catch (e) { showToast(e.message); } finally { setLoading(false); }
  }, [api, showToast]);
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const edit = (ev) => setForm({ id: ev._id, status: ev.status, ...Object.fromEntries(Object.keys(blank).map((k) => [k, ["startsAt", "endsAt", "registrationDeadline"].includes(k) ? toLocal(ev[k]) : (ev[k] ?? "")])) });

  const save = async (publish) => {
    setBusy(true);
    try {
      const body = { ...form, startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : "", endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : "", registrationDeadline: form.registrationDeadline ? new Date(form.registrationDeadline).toISOString() : "" };
      const r = form.id ? await api(`/api/staff/chapter-events/${form.id}`, "PUT", { ...body, status: publish ? "published" : form.status || "draft" }) : await api("/api/staff/chapter-events", "POST", { ...body, publish });
      showToast(publish ? "Published to candidates." : r.message || "Saved.");
      setForm(null); load();
    } catch (e) { showToast(e.message); } finally { setBusy(false); }
  };
  const setStatus = async (ev, status) => {
    if (status === "cancelled" && !window.confirm("Cancel this event? Registered candidates will be notified.")) return;
    try { await api(`/api/staff/chapter-events/${ev._id}`, "PUT", { ...ev, status }); showToast(status === "cancelled" ? "Event cancelled. Registered candidates notified." : "Updated."); load(); } catch (e) { showToast(e.message); }
  };
  const remove = async (ev) => {
    if (!window.confirm(`Delete "${ev.title}" permanently? Registrations for it are removed too${ev.registered ? " and the " + ev.registered + " registered candidate(s) are notified" : ""}.`)) return;
    try { await api(`/api/staff/chapter-events/${ev._id}`, "DELETE"); showToast("Event deleted."); load(); } catch (e) { showToast(e.message); }
  };
  const [syncNote, setSyncNote] = useState("");
  const syncZoom = async () => {
    setSyncNote("Syncing from Zoom…");
    try { const r = await api(`/api/staff/chapter-events/${regs.event._id}/zoom-sync`, "POST"); setSyncNote(r.message + (r.unmatchedEmails && r.unmatchedEmails.length ? ` Not matched to any member: ${r.unmatchedEmails.join(", ")}` : "")); openRegs(regs.event, true); }
    catch (e) { setSyncNote(e.message); }
  };
  const importReport = (ev) => {
    const f = ev.target.files && ev.target.files[0]; ev.target.value = "";
    if (!f) return;
    const rd = new FileReader();
    rd.onload = async () => {
      setSyncNote("Importing report…");
      try { const r = await api(`/api/staff/chapter-events/${regs.event._id}/import-report`, "POST", { csv: String(rd.result || "") }); setSyncNote(r.message + (r.unmatchedEmails && r.unmatchedEmails.length ? ` Not matched to any member: ${r.unmatchedEmails.join(", ")}` : "")); openRegs(regs.event, true); }
      catch (e) { setSyncNote(e.message); }
    };
    rd.readAsText(f);
  };
  const openRegs = async (ev, keepNote) => { try { const d = await api(`/api/staff/chapter-events/${ev._id}/registrations`); setRegs({ event: ev, list: d.registrations || [], zoomLinked: d.zoomLinked }); if (!keepNote) setSyncNote(""); } catch (e) { showToast(e.message); } };
  const mark = async (body) => {
    try { const r = await api(`/api/staff/chapter-events/${regs.event._id}/attendance`, "POST", body); showToast(r.message); openRegs(regs.event); load(); } catch (e) { showToast(e.message); }
  };



  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>CEUs &amp; AAPC Local Chapter Webinars</h2>
          <div style={{ fontSize: 12.5, color: "#64748B", marginTop: 4, maxWidth: 680, lineHeight: 1.5 }}>
            Add webinars and meetings from AAPC local chapters. Published events appear for candidates under My Profile → CEUs &amp; Webinars, where they register. After the event, confirm who attended to record their CEUs.
          </div>
        </div>
        {!form && <button type="button" style={btn("#0F1B3D")} onClick={() => setForm({ ...blank })}>+ Add event</button>}
      </div>

      {form && (
        <div style={{ border: "1px solid #E2E8F0", borderRadius: 12, padding: 16, marginBottom: 16, background: "#fff" }}>
          <h3 style={{ margin: "0 0 12px", fontSize: 15 }}>{form.id ? "Edit event" : "New event"}</h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field form={form} set={set} label="Event title *" k="title" ph="e.g. ICD-10-CM FY2027 code updates" />
            <Field form={form} set={set} label="AAPC local chapter *" k="chapterName" ph="e.g. AAPC Coimbatore Local Chapter" />
            <Field form={form} set={set} label="Chapter city" k="chapterCity" />
            <Field form={form} set={set} label="Chapter state" k="chapterState" />
            <Field form={form} set={set} label="Topic" k="topic" ph="e.g. Coding updates, Compliance, Auditing" />
            <Field form={form} set={set} label="Speaker" k="speaker" />
            <Field form={form} set={set} label="Starts at *" k="startsAt" type="datetime-local" />
            <Field form={form} set={set} label="Ends at" k="endsAt" type="datetime-local" />
            <div>
              <label style={lbl}>Mode</label>
              <select value={form.mode} onChange={set("mode")} style={inp}><option value="virtual">Virtual (webinar)</option><option value="in-person">In person (chapter meeting)</option></select>
            </div>
            {form.mode === "virtual" ? <Field form={form} set={set} label="Join link (shown only to registered members)" k="joinLink" ph="https://…" /> : <Field form={form} set={set} label="Venue" k="venue" />}
            <Field form={form} set={set} label="CEUs awarded" k="ceus" type="number" ph="e.g. 1" />
            <Field form={form} set={set} label="Fee (₹, 0 = free)" k="fee" type="number" />
            <Field form={form} set={set} label="Seats (0 = unlimited)" k="capacity" type="number" />
            <Field form={form} set={set} label="Registration closes" k="registrationDeadline" type="datetime-local" />
            {form.mode === "virtual" && <Field form={form} set={set} label="Minimum time in the meeting (% of session, 0 = not required)" k="minAttendancePct" type="number" ph="75" />}
            {form.mode === "virtual" && (
              <div style={{ gridColumn: "1 / -1", padding: 12, borderRadius: 10, background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                <label style={lbl}>Zoom attendance tracking</label>
                {form.zoomMeetingId && form.zoomMode === "none" ? <div style={{ fontSize: 13, color: "#166534", fontWeight: 700 }}>✓ Zoom meeting {form.zoomMeetingId} is connected. Attendance can be synced from Zoom after the session.</div> : (
                  <>
                    <select value={form.zoomMode} onChange={set("zoomMode")} style={inp}>
                      <option value="none">Don&apos;t connect Zoom (paste a join link above; mark attendance by hand or import a report)</option>
                      <option value="create">Create the Zoom meeting automatically (Talentera Zoom account)</option>
                      <option value="link">Link an existing Zoom meeting by ID</option>
                    </select>
                    {form.zoomMode === "link" && <div style={{ marginTop: 8 }}><input value={form.zoomMeetingId} onChange={set("zoomMeetingId")} style={inp} placeholder="Zoom meeting ID, e.g. 123 4567 8901" /></div>}
                    <div style={{ fontSize: 12, color: "#64748B", marginTop: 6, lineHeight: 1.5 }}>With Zoom connected, members who register on Talentera are registered on the Zoom meeting with their account email and get a personal join link. After the session, attendance is read from Zoom&apos;s participant report. Works for meetings on the Zoom account connected to Talentera.</div>
                  </>
                )}
              </div>
            )}
          </div>
          <div style={{ marginTop: 12 }}><Field form={form} set={set} label="Description" k="description" rows={3} /></div>
          <div style={{ marginTop: 12 }}><Field form={form} set={set} label="CEU certificate note (shown to candidates)" k="ceuNote" ph="e.g. The chapter issues the official CEU certificate within 7 days." /></div>
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <button type="button" disabled={busy} style={btn("#0F1B3D")} onClick={() => save(true)}>{form.status === "published" ? "Save & keep published" : "Publish to candidates"}</button>
            <button type="button" disabled={busy} style={btn("#fff", "#334155", "1px solid #CBD5E1")} onClick={() => save(false)}>Save as draft</button>
            <button type="button" disabled={busy} style={btn("#fff", "#64748B", "1px solid #E2E8F0")} onClick={() => setForm(null)}>Cancel</button>
          </div>
        </div>
      )}

      {loading ? <div style={{ padding: 20, color: "#64748B" }}>Loading…</div> : events.length === 0 ? <div style={{ padding: 20, color: "#64748B" }}>No events yet. Click “+ Add event”.</div> : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", background: "#F8FAFC" }}>{["Event", "Chapter", "When", "CEUs", "Status", "Registered / Attended", ""].map((h) => <th key={h} style={{ padding: "8px 10px", fontSize: 11, color: "#64748B", textTransform: "uppercase" }}>{h}</th>)}</tr></thead>
            <tbody>
              {events.map((ev) => (
                <tr key={ev._id} style={{ borderTop: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "8px 10px" }}><strong>{ev.title}</strong><div style={{ fontSize: 11.5, color: "#64748B" }}>{ev.topic} · {ev.mode === "virtual" ? "Virtual" : "In person"}</div>{ev.mode === "virtual" && ev.zoomMeetingId ? <div style={{ fontSize: 11.5, color: "#166534", fontWeight: 800 }}>Zoom connected</div> : null}</td>
                  <td style={{ padding: "8px 10px" }}>{ev.chapterName}</td>
                  <td style={{ padding: "8px 10px" }}>{fmt(ev.startsAt)}</td>
                  <td style={{ padding: "8px 10px" }}>{ev.ceus || 0}</td>
                  <td style={{ padding: "8px 10px" }}><span style={{ fontWeight: 800, fontSize: 11.5, padding: "2px 8px", borderRadius: 999, background: ev.status === "published" ? "#DCFCE7" : ev.status === "cancelled" ? "#FEE2E2" : "#FEF3C7", color: ev.status === "published" ? "#15803D" : ev.status === "cancelled" ? "#B91C1C" : "#92400E" }}>{ev.status}</span></td>
                  <td style={{ padding: "8px 10px" }}>{ev.registered}{ev.capacity ? ` / ${ev.capacity} seats` : ""} · {ev.attended} attended</td>
                  <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>
                    <button type="button" style={{ ...btn("#fff", "#1D4ED8", "none"), padding: "4px 8px" }} onClick={() => edit(ev)}>Edit</button>
                    <button type="button" style={{ ...btn("#fff", "#1D4ED8", "none"), padding: "4px 8px" }} onClick={() => openRegs(ev)}>Registrations</button>
                    {ev.status === "draft" && <button type="button" style={{ ...btn("#fff", "#15803D", "none"), padding: "4px 8px" }} onClick={() => setStatus(ev, "published")}>Publish</button>}
                    {ev.status !== "cancelled" && <button type="button" style={{ ...btn("#fff", "#B91C1C", "none"), padding: "4px 8px" }} onClick={() => setStatus(ev, "cancelled")}>Cancel</button>}
                    <button type="button" style={{ ...btn("#fff", "#7F1D1D", "none"), padding: "4px 8px" }} onClick={() => remove(ev)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {regs && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.5)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={() => setRegs(null)}>
          <div style={{ background: "#fff", borderRadius: 14, padding: 20, width: "min(720px, 100%)", maxHeight: "85vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>{regs.event.title} · registrations ({regs.list.length})</h3>
              <button type="button" style={btn("#fff", "#64748B", "1px solid #E2E8F0")} onClick={() => setRegs(null)}>Close</button>
            </div>
            <div style={{ fontSize: 12.5, color: "#64748B", marginBottom: 10 }}>
              {regs.event.mode === "virtual"
                ? "Time in the meeting comes from Zoom's own participant report, matched to each member by their registered email. Sync after the session ends, then confirm attendance to record " + (regs.event.ceus || 0) + " CEU(s)."
                : "Mark attendance for members who came to the venue to record " + (regs.event.ceus || 0) + " CEU(s)."}
            </div>
            {regs.event.mode === "virtual" && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                {regs.zoomLinked && <button type="button" style={btn("#2563EB")} onClick={syncZoom}>Sync attendance from Zoom</button>}
                <label style={{ ...btn("#fff", "#1D4ED8", "1px solid #BFDBFE"), display: "inline-block" }}>Import Zoom report (.csv)<input type="file" accept=".csv,text/csv" style={{ display: "none" }} onChange={importReport} /></label>
                <button type="button" style={btn("#0F1B3D")} onClick={() => mark({ allQualified: true, attended: true })}>Confirm attendance for everyone who qualifies ({regs.list.filter((r) => r.zoomSyncedAt && r.qualifies).length})</button>
              </div>
            )}
            {syncNote && <div style={{ fontSize: 12.5, color: "#3730A3", fontWeight: 700, marginBottom: 8 }}>{syncNote}</div>}
            {regs.list.length === 0 ? <div style={{ color: "#64748B" }}>No registrations yet.</div> : regs.list.map((r) => (
              <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: "1px solid #F1F5F9" }}>
                <div style={{ flex: 1 }}><strong>{r.name}</strong><div style={{ fontSize: 11.5, color: "#64748B" }}>{r.email} · registered {fmt(r.registeredAt)}{r.joinedAt ? ` · opened link ${fmt(r.joinedAt)}` : ""}{regs.event.mode === "virtual" && r.zoomSyncedAt ? ` · in meeting ${r.connectedMinutes}/${r.totalMinutes} min (${r.pct}%)${r.qualifies ? " ✓ qualifies" : " ✗ too short"}` : ""}</div></div>
                {r.attended ? <span style={{ fontSize: 12, fontWeight: 800, color: "#15803D" }}>✓ Attended · {r.ceusAwarded} CEU</span> : null}
                <button type="button" style={{ ...btn("#fff", r.attended ? "#B91C1C" : "#1D4ED8", "1px solid #CBD5E1"), padding: "4px 10px" }} onClick={() => mark({ registrationIds: [r.id], attended: !r.attended })}>{r.attended ? "Undo" : "Mark attended"}</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
