def sub(path, pairs):
    s=open(path).read()
    for old,new,*n in pairs:
        want=n[0] if n else 1
        c=s.count(old)
        assert c==want, (path, c, old[:100])
        s=s.replace(old,new)
    open(path,'w').write(s)

sub('routes/hiring.js',[
('      const mode = explicitMode || inferJobInterviewMode(rawModes[app.jobId], setup);\n      const h = H.ensureHiring(app);\n',
 '      const h = H.ensureHiring(app);\n      // A schedule the interviewer already set from their own dashboard is kept unless the admin overrides it here.\n      const own = h.technical && h.technical.scheduledByPanel ? h.technical : null;\n      const mode = explicitMode || (own && own.mode) || inferJobInterviewMode(rawModes[app.jobId], setup);\n'),
('        scheduledAt: when && !Number.isNaN(when.getTime()) ? when.toISOString() : null,\n        meetingLink: finalLink,','        scheduledAt: when && !Number.isNaN(when.getTime()) ? when.toISOString() : (own && own.scheduledAt) || null,\n        meetingLink: finalLink,'),
('        office: mode === "offline" ? setup.officeAddress : "",\n        scores: []','        office: mode === "offline" ? (own && own.office) || setup.officeAddress : "",\n        scores: []'),
('interview on ${whenText}${setup.officeAddress ? ` at ${setup.officeAddress}` : ""}. Use your check-in','interview on ${whenText}${t.office ? ` at ${t.office}` : ""}. Use your check-in'),
])

sub('routes/panelAccess.js',[
('const { findClash } = require("../utils/interviewClash");','const { findClash } = require("../utils/interviewClash");\nconst IT = require("../utils/interviewTimes");'),
('office: r.office || r.interview?.location || "",','office: r.office || r.interview?.office || r.interview?.location || "",'),
('        startedAt: (r.panelStarts && r.panelStarts[me]) || null,\n','        startedAt: (r.panelStarts && r.panelStarts[me]) || null,\n        myTime: IT.timesOf(h).find((x) => x.memberId === me && x.round === round && x.roundId === cid) || null,\n'),
('res.json({ canAddRounds:','res.json({ officeAddress: (setup && setup.officeAddress) || "", canAddRounds:'),
# reschedule
('    r.panelStarts = {};\n    r.rescheduleRequest = null;\n    app.interviewScheduledAt = d;','    r.panelStarts = {};\n    IT.clearOpenTimes(h, round);\n    r.rescheduleRequest = null;\n    app.interviewScheduledAt = d;'),
('    const link = r.meetingLink || (r.interview && r.interview.meetingLink) || app.interviewMeetingLink || "";\n','    const link = r.meetingLink || (r.interview && r.interview.meetingLink) || app.interviewMeetingLink || "";\n    const place = (r.mode || (r.interview && r.interview.mode)) === "offline" ? r.office || (r.interview && (r.interview.office || r.interview.location)) || "" : "";\n'),
('has been moved to ${whenText}.${link ? ` Meeting link: ${link}` : ""}`','has been moved to ${whenText}.${place ? ` Address: ${place}` : link ? ` Meeting link: ${link}` : ""}`'),
('rescheduled to <strong>${esc(whenText)}</strong>.${link ?','rescheduled to <strong>${esc(whenText)}</strong>.${place ? ` Address: <strong>${esc(place)}</strong>` : link ?'),
# start
('''      r.panelStarts[me] = new Date().toISOString();
      H.audit(''','''      r.panelStarts[me] = new Date().toISOString();
      IT.startTime(h, { round, memberId: me, member: req.companyUser.name, at: r.panelStarts[me] });
      H.audit('''),
('// Panel member clicks "Join meeting"','''// End Interview: stops the clock. The admin sees how long each interviewer took for each round.
router.post("/panel/:id/end", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId });
    if (!app) return res.status(404).json({ message: "Not found." });
    const h = H.ensureHiring(app);
    const round = h.stage === "hr" ? "hr" : h.stage === "custom" ? "custom" : "technical";
    const r = round === "custom" ? h.custom : h[round];
    if (!["technical", "hr", "custom"].includes(h.stage) || !idsOf(r).includes(me)) return res.status(403).json({ message: "This interview is not allocated to you." });
    const already = IT.findTime(h, round, me);
    const t = IT.endTime(h, { round, memberId: me, member: req.companyUser.name });
    if (!t) return res.status(400).json({ message: "Start the interview first." });
    if (!already || t !== already || !already.auditedEnd) {
      t.auditedEnd = true;
      H.audit(app, req.companyUser.name || "Panel member", `${t.roundName} interview ended`, IT.minutesOf(t) ? `${IT.minutesOf(t)} min` : "");
      app.markModified("hiring");
      await app.save();
    }
    res.json({ endedAt: t.endedAt, minutes: IT.minutesOf(t) });
  } catch (err) { logger.error(`End interview: ${err.message}`); res.status(500).json({ message: "Could not end the interview." }); }
});

// Panel member clicks "Join meeting"'''),
('''    if (!r.panelStarts[me]) r.panelStarts[me] = now;
''','''    if (!r.panelStarts[me]) r.panelStarts[me] = now;
    IT.startTime(h, { round, memberId: me, member: req.companyUser.name, at: now, scheduledAt: r.scheduledAt || (r.interview && r.interview.scheduledAt) });
'''),
('    const fb = { memberId: me,','    IT.endTime(h, { round, memberId: me, member: req.companyUser.name, by: "feedback" });\n    const fb = { memberId: me,'),
# dashboard
('.select("workflow technicalCutoffPct").lean()','.select("workflow technicalCutoffPct technicalDurationMin hrDurationMin jobConfigs").lean()'),
('    const rows = inFlow.map((a) => {\n      const h = a.hiring; const t','''    // Interview time: one row per interviewer, round and candidate, next to the planned length for that job.
    const interviewTimes = inFlow.flatMap((a) => {
      const cfg = H.forJob(setup || {}, a.jobId);
      const planned = (x) => (x.round === "hr" ? cfg.hrDurationMin || 30 : x.round === "technical" ? cfg.technicalDurationMin || 45
        : ((a.hiring.customDone || {})[x.roundId] || (a.hiring.custom && String(a.hiring.custom.roundId) === x.roundId ? a.hiring.custom : {})).durationMin || null);
      return IT.timesOf(a.hiring).map((x) => ({
        id: String(a._id), candidate: candName(a.candidateId), code: candidateCode(a.candidateId && a.candidateId._id), jobTitle: titles[a.jobId] || "",
        memberId: x.memberId, member: x.member, round: x.round, roundId: x.roundId || "", roundName: x.roundName, startedAt: x.startedAt, endedAt: x.endedAt, endedBy: x.endedBy, minutes: x.minutes, status: x.status, plannedMin: planned(x),
      }));
    }).sort((x, y) => String(y.startedAt || y.endedAt || "").localeCompare(String(x.startedAt || x.endedAt || "")));
    const rows = inFlow.map((a) => {
      const h = a.hiring; const t'''),
('      stages, members, candidates: rows,\n','      stages, members, candidates: rows,\n      interviewTimes, interviewTimeSummary: IT.summarizeTimes(interviewTimes),\n'),
('mode: t.mode || "", meetingLink: t.meetingLink || "", locked','mode: t.mode || "", meetingLink: t.meetingLink || "", address: t.office || "", locked'),
('phone: (hr.interview && hr.interview.phone) || "",','phone: (hr.interview && hr.interview.phone) || "", address: (hr.interview && hr.interview.office) || "",'),
('      workflow: setup?.workflow ||','      officeAddress: setup?.officeAddress || "",\n      workflow: setup?.workflow ||'),
('technicalDurationMin hrDurationMin jobConfigs").lean()','technicalDurationMin hrDurationMin jobConfigs officeAddress").lean()'),
# schedule route
('// Panel member asks for a new slot after','''// PUT /panel/:id/schedule { mode: "offline" | "virtual", scheduledAt, address? , meetingLink? }
// The interviewer picks how this round happens: Direct Walk-in (address + date & time) or Virtual (Zoom link + date & time).
// Works for the Technical, HR and extra rounds; the admin record and the candidate's Hiring Rounds show the same details.
router.put("/panel/:id/schedule", requireCompanyAuth, panelOnly, async (req, res) => {
  try {
    const me = String(req.companyUser._id);
    const mode = ["offline", "virtual"].includes(req.body.mode) ? req.body.mode : null;
    if (!mode) return res.status(400).json({ message: "Choose Direct Walk-in or Virtual." });
    const walkIn = mode === "offline";
    const address = String(req.body.address || "").replace(/\\s+/g, " ").trim().slice(0, 300);
    const link = String(req.body.meetingLink || "").trim().slice(0, 400);
    if (walkIn && address.length < 5) return res.status(400).json({ message: "Enter the interview address." });
    if (!walkIn && !/^https?:\\/\\/\\S+$/i.test(link)) return res.status(400).json({ message: "Paste a valid Zoom link starting with https://" });
    const d = new Date(req.body.scheduledAt || "");
    if (Number.isNaN(d.getTime())) return res.status(400).json({ message: "Choose the interview date and time." });

    const app = await Application.findOne({ _id: req.params.id, companyId: req.companyId }).populate("candidateId");
    if (!app) return res.status(404).json({ message: "Not found." });
    const h = H.ensureHiring(app);
    const round = h.stage;
    const r = h[round];
    if (!["technical", "hr", "custom"].includes(round) || !r || !idsOf(r).includes(me)) return res.status(403).json({ message: "This interview is not allocated to you." });
    if (r.interviewCompletedAt || r.completedAt || r.decision) return res.status(400).json({ message: "This interview is already completed." });

    // Correcting only the address or link keeps the slot (it may already have started); a new slot must be in the future and free.
    const oldWhen = r.scheduledAt || (r.interview && r.interview.scheduledAt) || null;
    const minute = (v) => Math.floor(new Date(v).getTime() / 60000);
    const newSlot = !oldWhen || minute(oldWhen) !== minute(d);
    const whenIso = newSlot ? d.toISOString() : new Date(oldWhen).toISOString();
    if (newSlot) {
      if (d <= new Date()) return res.status(400).json({ message: "The interview date and time must be in the future." });
      const clash = await findClash({ companyId: req.companyId, memberIds: idsOf(r), atMs: d.getTime(), excludeAppId: app._id });
      if (clash) return res.status(409).json({ message: clashText(namesOf(r)[idsOf(r).indexOf(clash.memberId)], clash.at) });
      Object.assign(r, { joinedAt: null, panelJoinedAt: null, panelStarts: {}, rescheduleRequest: null });
      IT.clearOpenTimes(h, round);
    }
    const by = req.companyUser.name || req.companyUser.email || "Panel member";
    if (round === "technical") {
      Object.assign(r, { mode, scheduledAt: whenIso, meetingLink: walkIn ? "" : link, office: walkIn ? address : "", scheduledByPanel: true });
      if (walkIn && !r.checkinToken) r.checkinToken = H.randomToken(6);
      if (!walkIn) r.checkinToken = "";
    } else {
      const setup = walkIn && round === "hr" ? await HiringSetup.findOne({ companyId: req.companyId }).select("documentsToCarry").lean().catch(() => null) : null;
      const prev = r.interview || {};
      r.interview = {
        ...prev, scheduledAt: whenIso, phone: "", meetingLink: walkIn ? "" : link, scheduledBy: by, scheduledOn: new Date().toISOString(),
        ...(newSlot ? { joinedAt: null } : {}),
        ...(round === "hr"
          ? { mode, modeLabel: walkIn ? "In person / walk-in" : "Virtual (camera on)", type: prev.type || "standard", typeLabel: prev.typeLabel || "Standard HR round", office: walkIn ? address : "", documentsToCarry: walkIn ? prev.documentsToCarry || (setup && setup.documentsToCarry) || "" : "" }
          : { mode: walkIn ? "offline" : "online", modeLabel: CRN.MODES[walkIn ? "offline" : "online"], location: walkIn ? address : "" }),
      };
      if (round === "custom" && r.status === "pending") r.status = "scheduled";
    }
    app.interviewType = walkIn ? "In-office" : "Virtual";
    app.interviewMeetingLink = walkIn ? "" : link;
    app.interviewScheduledAt = new Date(whenIso);
    app.interviewTimeText = whenIso;

    const roundLabel = round === "hr" ? "HR round" : round === "custom" ? r.name || "Extra round" : "Technical round";
    const typeText = walkIn ? "Direct Walk-in" : "Virtual";
    const whenText = H.formatIst(whenIso, { dateStyle: "medium", timeStyle: "short" });
    H.audit(app, by, "Interview scheduled by panel", `${roundLabel} - ${typeText} - ${whenText} - ${walkIn ? address : link}`);
    app.markModified("hiring");
    await app.save();

    const company = await Company.findById(req.companyId).select("companyName").lean();
    const companyName = (company && company.companyName) || "employer";
    const c = app.candidateId || {};
    const name = c.stage1 && c.stage1.fullName;
    const esc = (v) => String(v || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
    const code = walkIn && round === "technical" ? r.checkinToken : "";
    const line = (k, v) => (v ? `<strong>${k}:</strong> ${v}<br/>` : "");
    await H.notifyCandidate(app, {
      title: `${roundLabel} scheduled (${typeText}) - ${companyName}`,
      message: `Your ${roundLabel.toLowerCase()} with ${companyName} is a ${typeText.toLowerCase()} interview on ${whenText}. ${walkIn ? `Address: ${address}.${code ? ` Check-in code: ${code}.` : ""}` : `Zoom link: ${link}`}`,
      type: "interview_scheduled", companyName, email: c.email, name,
      emailHtml: `<p style="color:#475569;font-size:15px;line-height:1.5;">Hi ${esc(name || "there")},</p><p style="color:#475569;font-size:15px;line-height:1.5;">Your <strong>${esc(roundLabel)}</strong> with <strong>${esc(companyName)}</strong> is scheduled.</p><p style="margin:12px 0;line-height:1.7;">${line("Interview type", typeText)}${line("Date &amp; time", esc(whenText))}${walkIn ? line("Address", esc(address)) + line("Check-in code", esc(code)) : line("Zoom link", `<a href="${esc(link)}">${esc(link)}</a>`)}</p><p style="color:#475569;font-size:13px;">You can see these details any time under <strong>Hiring Rounds</strong> in your Talentera dashboard.</p>`,
    });
    res.json({ mode, scheduledAt: whenIso, address: walkIn ? address : "", meetingLink: walkIn ? "" : link });
  } catch (err) {
    logger.error(`Panel schedule: ${err.message}`);
    res.status(500).json({ message: "Could not save the interview schedule." });
  }
});

// Panel member asks for a new slot after'''),
])
# simplify end-audit logic
sub('routes/panelAccess.js',[
('''    const already = IT.findTime(h, round, me);
    const t =''','''    const before = IT.findTime(h, round, me);
    const wasEnded = Boolean(before && before.endedAt);
    const t ='''),
('''    if (!already || t !== already || !already.auditedEnd) {
      t.auditedEnd = true;
      H.audit''','''    if (!wasEnded) {
      H.audit'''),
])
