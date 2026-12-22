exec(open('/dev/stdin').read()) if False else None
def sub(path, pairs):
    s=open(path).read()
    for old,new,*n in pairs:
        want=n[0] if n else 1
        c=s.count(old)
        assert c==want, (path, c, old[:100])
        s=s.replace(old,new)
    open(path,'w').write(s)

sub('utils/jobMove.js',[
('    exam: e ? { examId: e.examId || "", title: e.title || "", score: e.completedAt ? e.score ?? null : null, passed: e.completedAt ? Boolean(e.passed) : null, completedAt: e.completedAt || null } : null,\n',
 '    exam: e ? { ...e, answers: undefined, pool: undefined, order: undefined } : null, // result, flags and recordings stay on record\n'),
])

sub('routes/company.js',[
('const { canAdmin } = require("../utils/companyAccess");','const { canAdmin } = require("../utils/companyAccess");\nconst SD = require("../utils/shortlistDetails");'),
('    // In-app Candidate Notification from Company\n    try {',
'''    // A shortlisted candidate is told exactly which company and role this is.
    let detailsHtml = "";
    if (status === "shortlisted") {
      try {
        const legacy = company?.jdPublished && company.jobId === application.jobId;
        const jobDoc = legacy ? null : await Job.findOne({ jobId: application.jobId }).select("fields").lean();
        detailsHtml = SD.detailsEmailHtml(SD.companyDetails(company), SD.roleDetails(legacy ? company.stage9 : jobDoc?.fields, application.jobId));
      } catch (detailErr) { logger.warn(`Shortlist details skipped: ${detailErr.message}`); }
    }

    // In-app Candidate Notification from Company
    try {'''),
('has been shortlisted by ${companyName}. Your assessment and interview rounds will appear under Hiring Rounds as the company schedules them.`;',
 'has been shortlisted by ${companyName}${jobLocation ? ` (${jobLocation})` : ""}. Open Hiring Rounds to see the company and role details. Your assessment and interview rounds will appear there as the company schedules them.`;'),
('''            applicationId: String(application._id),
            actionType: "applications",
            actionLabel: "View in Applications",''','''            applicationId: String(application._id),
            actionType: status === "shortlisted" ? "hiring" : "applications",
            actionLabel: status === "shortlisted" ? "Open Hiring Rounds" : "View in Applications",'''),
('<strong>${APPLICATION_STATUS_LABELS[status]}</strong>.</p>\n           <p style="color: #64748B','<strong>${APPLICATION_STATUS_LABELS[status]}</strong>.</p>\n           ${detailsHtml}\n           <p style="color: #64748B'),
])

sub('routes/hiring.js',[
('const { canAdmin, pushInbox } = require("../utils/companyAccess");','const { canAdmin, pushInbox } = require("../utils/companyAccess");\nconst IT = require("../utils/interviewTimes");\nconst JM = require("../utils/jobMove");\nconst SD = require("../utils/shortlistDetails");'),
('    composite: H.compositeScore(app, cs.talentScore),\n','    composite: H.compositeScore(app, cs.talentScore),\n    changeJob: JM.canChangeJob(app),\n    interviewTimes: IT.timesOf(h),\n'),
# allocate: role + company in the invite
('    const allocSetup = await getSetup(req.companyId);\n    await H.runParallel(apps, async (app) => {','    const allocSetup = await getSetup(req.companyId);\n    const detailsFor = await shortlistInfo(req.companyId, apps);\n    await H.runParallel(apps, async (app) => {'),
('        external,\n        isRetake: Boolean(isReallocate),\n      });','        external,\n        isRetake: Boolean(isReallocate),\n        ...detailsFor(app.jobId),\n      });'),
# tech reschedule address
('    let link = "";\n    if (mode === "virtual") {\n      link = String(req.body.meetingLink || t.meetingLink || "")','    // The address typed here, else the one already set for this candidate, else the office address from Setup.\n    const address = mode === "offline" ? String(req.body.address || t.office || setup.officeAddress || "").trim().slice(0, 300) : "";\n    let link = "";\n    if (mode === "virtual") {\n      link = String(req.body.meetingLink || t.meetingLink || "")'),
('    t.office = mode === "offline" ? setup.officeAddress : "";\n','    t.office = address;\n    t.panelStarts = {}; IT.clearOpenTimes(app.hiring, "technical");\n'),
('has been rescheduled to ${whenText}${setup.officeAddress ? ` at ${setup.officeAddress}` : ""}. Check','has been rescheduled to ${whenText}${address ? ` at ${address}` : ""}. Check'),
# hr schedule address
('      office: mode === "offline" ? setup.officeAddress || "" : "",\n','      office: mode === "offline" ? String(req.body.address || app.hiring.hr?.interview?.office || setup.officeAddress || "").trim().slice(0, 300) : "",\n'),
('interview: iv, joinedAt: null, panelJoinedAt: null, rescheduleRequest: null };\n    H.audit(app, "Recruiter", "HR interview scheduled"','interview: iv, joinedAt: null, panelJoinedAt: null, panelStarts: {}, rescheduleRequest: null };\n    IT.clearOpenTimes(app.hiring, "hr");\n    H.audit(app, "Recruiter", "HR interview scheduled"'),
# custom schedule
('    c.panelJoinedAt = null;\n    c.rescheduleRequest = null;\n    c.status = "scheduled";','    c.panelJoinedAt = null;\n    c.panelStarts = {}; IT.clearOpenTimes(app.hiring, "custom");\n    c.rescheduleRequest = null;\n    c.status = "scheduled";'),
# hr submit closes the HR login's timer
('    H.audit(app, app.hiring.hr.hrName || "HR", "HR decision",','    if (isHrLogin(req)) IT.endTime(app.hiring, { round: "hr", memberId: String(req.companyUser._id), member: req.companyUser.name, by: "feedback" });\n    H.audit(app, app.hiring.hr.hrName || "HR", "HR decision",'),
('// GET /hr/question-bank - the predefined','''// POST /applications/:id/interview-timer { action: "start" | "end" } - an HR executive times their own HR interview
// (panel members use /panel/:id/start and /end). The admin sees the duration per recruiter and round.
companyRouter.post("/applications/:id/interview-timer", async (req, res) => {
  try {
    if (!isHrLogin(req)) return res.status(403).json({ message: "Only the HR executive taking the interview can time it." });
    const [app] = await loadApps(req.companyId, { ids: [req.params.id] });
    if (!app || app.hiring?.stage !== "hr") return res.status(400).json({ message: "This candidate is not in the HR round." });
    const who = { round: "hr", memberId: String(req.companyUser._id), member: req.companyUser.name };
    if (!["start", "end"].includes(req.body.action)) return res.status(400).json({ message: "Choose start or end." });
    const t = req.body.action === "start" ? IT.startTime(app.hiring, { ...who, scheduledAt: app.hiring.hr?.interview?.scheduledAt }) : IT.endTime(app.hiring, who);
    if (!t) return res.status(400).json({ message: "Start the interview first." });
    H.audit(app, req.companyUser.name, `HR interview ${req.body.action === "start" ? "started" : "ended"}`, "");
    app.markModified("hiring");
    await app.save();
    res.json({ time: { ...t, minutes: IT.minutesOf(t) } });
  } catch (err) { logger.error(`Interview timer: ${err.message}`); res.status(500).json({ message: "Could not save the interview time." }); }
});

// GET /hr/question-bank - the predefined'''),
# candidate view
('"hiring.stage": { $in: IN_FLOW } }).populate("companyId", "companyName stage9 jobId jdPublished logo companyLogo stage2.logo stage2.logosquare stage4.blogo").sort({ updatedAt: -1 });',
 '$or: [{ "hiring.stage": { $in: IN_FLOW } }, { status: "shortlisted" }] }).populate("companyId", `${SD.COMPANY_SELECT} logo companyLogo`).sort({ updatedAt: -1 });\n    const jobFields = await jobFieldsFor(apps);'),
('role: titles[app.jobId] || "Role", stage: (exam','role: titles[app.jobId] || "Role", companyDetails: safeDetails(() => SD.companyDetails(company)), roleDetails: safeDetails(() => SD.roleDetails(jobFields(app), app.jobId)), stage: !IN_FLOW.includes(h.stage) ? "shortlisted" : (exam'),
('// GET / - everything the candidate has going on','''const safeDetails = (fn) => { try { return fn(); } catch (e) { logger.warn(`Company / role details skipped: ${e.message}`); return null; } };
/** (application) => the fields of its job post. Needs companyId populated. */
async function jobFieldsFor(apps) {
  const map = {};
  try {
    const ids = [...new Set(apps.map((a) => a.jobId).filter(Boolean))];
    if (ids.length) (await Job.find({ jobId: { $in: ids } }).select("jobId fields").lean()).forEach((j) => { map[j.jobId] = j.fields; });
  } catch (e) { logger.warn(`Job details skipped: ${e.message}`); }
  return (a) => (a.companyId && a.companyId.jdPublished && a.companyId.jobId === a.jobId ? a.companyId.stage9 : map[a.jobId]) || null;
}

// GET / - everything the candidate has going on'''),
# job move + helper
('// ---------------------------------------------------------------- Assessments & Evaluations\n','''// ---------------------------------------------------------------- Company / role facts for the candidate, and moving between openings
/** (jobId) => { roleTitle, detailsHtml } for a candidate email. Never throws. */
async function shortlistInfo(companyId, apps) {
  try {
    const company = await Company.findById(companyId).select(SD.COMPANY_SELECT).lean();
    const ids = [...new Set((apps || []).map((a) => a.jobId).filter(Boolean))];
    const fields = {};
    ((await Job.find({ jobId: { $in: ids } }).select("jobId fields").lean()) || []).forEach((j) => { fields[j.jobId] = j.fields; });
    if (company?.jdPublished && company.jobId) fields[company.jobId] = company.stage9;
    const co = SD.companyDetails(company);
    return (jobId) => {
      const role = SD.roleDetails(fields[jobId], jobId);
      return role ? { roleTitle: role.title, detailsHtml: SD.detailsEmailHtml(co, role) } : {};
    };
  } catch (e) { logger.warn(`Shortlist details skipped: ${e.message}`); return () => ({}); }
}

/** This company's openings that candidates can currently be hired into: [{ jobId, fields }]. */
async function openJobs(companyId) {
  const company = await Company.findById(companyId).select("companyName jobId jdPublished jdApprovalStatus stage9").lean();
  const jobs = (await Job.find({ companyId, published: true, approvalStatus: "approved", isDraft: { $ne: true } }).select("jobId fields").lean()) || [];
  const out = jobs.map((j) => ({ jobId: j.jobId, fields: j.fields || {} }));
  if (company?.jdPublished && company.jobId && company.jdApprovalStatus === "approved" && !out.some((j) => j.jobId === company.jobId)) out.unshift({ jobId: company.jobId, fields: company.stage9 || {} });
  return { company, jobs: out };
}

// GET /change-job/options - every opening with its interview workflow and the assessment that fits it
companyRouter.get("/change-job/options", async (req, res) => {
  try {
    const [{ jobs }, setup, exams, used] = await Promise.all([
      openJobs(req.companyId), getSetup(req.companyId),
      HiringExam.find({ companyId: req.companyId, active: { $ne: false } }).select("title type source durationMin cutoffPct active").sort({ createdAt: -1 }).lean(),
      Application.find({ companyId: req.companyId, "hiring.exam.examId": { $exists: true } }).select("jobId hiring.exam.examId hiring.exam.allocatedAt").lean(),
    ]);
    const last = {};
    (used || []).forEach((a) => { const e = a.hiring.exam; if (!last[a.jobId] || String(e.allocatedAt || "") > last[a.jobId].at) last[a.jobId] = { id: e.examId, at: String(e.allocatedAt || "") }; });
    res.json({
      jobs: jobs.map(({ jobId, fields }) => {
        const cfg = H.forJob(setup, jobId);
        const rounds = H.roundSequence(cfg).filter((r) => H.roundOn(cfg, r));
        return {
          jobId, title: fields.roletitle || "Untitled role", location: fields.location || "", specialty: fields.specialty || "",
          rounds: rounds.map((r) => ({ key: r, label: r === "exam" ? "Assessment" : roundLabel(r, setup) })),
          interviewMode: inferJobInterviewMode(fields.interviewmode, setup), assessmentType: cfg.assessmentType || "",
          suggested: JM.suggestExam({ title: `${fields.roletitle || ""} ${fields.department || ""}`, exams, assessmentType: cfg.assessmentType, lastExamId: last[jobId]?.id, defaultExamId: setup.defaultExamId }),
        };
      }),
      exams: exams.map((e) => ({ id: String(e._id), title: e.title, type: e.type || "technical", durationMin: e.durationMin, cutoffPct: e.cutoffPct })),
    });
  } catch (err) { logger.error(`Change job options: ${err.message}`); res.status(500).json({ message: "Could not load your job openings." }); }
});

// POST /applications/change-job { applicationIds, jobId, examId?, deadline? } - move shortlisted candidates to another opening.
// Only before their first interview. The job, assessment and interview rounds are rebuilt from the new opening's own workflow.
companyRouter.post("/applications/change-job", async (req, res) => {
  try {
    const ids = [...new Set((Array.isArray(req.body.applicationIds) ? req.body.applicationIds : []).map(String))].filter(_isOid);
    if (!ids.length) return res.status(400).json({ message: "Choose at least one candidate." });
    const toJobId = String(req.body.jobId || "");
    const { company, jobs } = await openJobs(req.companyId);
    const target = jobs.find((j) => j.jobId === toJobId);
    if (!target) return res.status(400).json({ message: "Choose one of your open job posts." });
    const toTitle = target.fields.roletitle || "Untitled role";
    const setup = await getSetup(req.companyId);
    const cfg = H.forJob(setup, toJobId);
    const first = H.nextRound(cfg, null);

    let exam = null, expiresAt = "", deadlineText = "";
    if (first === "exam" && req.body.examId) {
      exam = _isOid(req.body.examId) ? await HiringExam.findOne({ _id: req.body.examId, companyId: req.companyId }) : null;
      if (!exam || exam.active === false) return res.status(400).json({ message: "Choose an active assessment." });
      if (cfg.assessmentType && cfg.assessmentType !== (exam.type || "technical")) return res.status(400).json({ message: `The workflow for "${toTitle}" needs a ${typeLabel(cfg.assessmentType)} assessment, but "${exam.title}" is a ${typeLabel(exam.type)} assessment.` });
      const d = req.body.deadline ? new Date(req.body.deadline) : null;
      if (!d || Number.isNaN(d.getTime()) || d <= new Date()) return res.status(400).json({ message: "Choose an assessment deadline in the future." });
      expiresAt = d.toISOString();
      deadlineText = H.formatIst(d, { dateStyle: "medium", timeStyle: "short" });
    }

    const apps = await loadApps(req.companyId, { ids });
    const titles = await jobTitles(company, apps);
    const by = req.companyUser?.name || "Company admin";
    const info = await shortlistInfo(req.companyId, [{ jobId: toJobId }]);
    const { detailsHtml = "" } = info(toJobId);
    const companyName = company?.companyName || "the employer";
    const moved = [], skipped = [];
    // One at a time: panel / HR allocation in the new workflow depends on the load left by the previous candidate.
    for (const app of apps) {
      const name = app.candidateId?.stage1?.fullName || app.candidateId?.email || "Candidate";
      const skip = (reason) => skipped.push({ id: String(app._id), name, reason });
      const may = JM.canChangeJob(app);
      if (!may.ok) { skip(may.reason); continue; }
      if (app.jobId === toJobId) { skip(`Already in "${toTitle}".`); continue; }
      if (await Application.findOne({ candidateId: app.candidateId?._id || app.candidateId, jobId: toJobId }).select("_id")) { skip(`Already has a separate application for "${toTitle}".`); continue; }

      const h = H.ensureHiring(app);
      const fromTitle = titles[app.jobId] || "Untitled role";
      const holders = [h.technical, h.hr, h.custom].flatMap((r) => [...PW.idsOf(r), r?.hrId]).filter(_isOid);
      JM.resetForNewJob(app, { toJobId, fromTitle, toTitle, by });
      H.audit(app, by, "Moved to another job opening", `${fromTitle} -> ${toTitle}`);
      if (first !== "exam") {
        if (first === "approval") H.setStage(app, "approval"); else await enterRound(app, first, req.companyId);
      } else if (exam) {
        const jobCut = Number(setup.jobConfigs?.[toJobId]?.examCutoffPct);
        h.exam = {
          examId: String(exam._id), title: exam.title, type: exam.type || "technical", source: exam.source === "library" ? "talentera" : exam.source,
          status: "allocated", allocatedAt: new Date().toISOString(), expiresAt, durationMin: exam.durationMin, cutoffPct: jobCut > 0 ? jobCut : exam.cutoffPct, maxMarks: exam.maxMarks || 100, attempt: 1,
        };
        H.setStage(app, "exam");
        H.audit(app, by, "Exam allocated", `${exam.title} (${exam.source})`);
      } else {
        H.setStage(app, "applied");
        app.status = "shortlisted"; // still shortlisted, waiting in Stage 2 for the new opening's assessment
      }
      app.markModified("hiring");
      try { await app.save(); } catch (e) {
        if (e && e.code === 11000) { skip(`Already has a separate application for "${toTitle}".`); continue; }
        throw e;
      }
      moved.push({ id: String(app._id), name, stage: h.stage });

      const next = first !== "exam" ? `Your next step is the ${roundWord(first, setup)}. The details will appear in Hiring Rounds.`
        : exam ? `Your new assessment is "${exam.title}" (${exam.durationMin} min). Complete it before ${deadlineText}.`
        : "Your new assessment will appear in Hiring Rounds soon.";
      const safe = (v) => String(v || "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
      await H.notifyCandidate(app, {
        title: `Your ${companyName} application moved to ${toTitle}`,
        message: `${companyName} moved your application from ${fromTitle} to ${toTitle}. ${next}`,
        type: "hiring_update", companyName, email: app.candidateId?.email, name: app.candidateId?.stage1?.fullName,
        emailHtml: `<p style="margin:0 0 12px;">Dear ${safe(app.candidateId?.stage1?.fullName || "Candidate")},</p><p style="margin:0 0 14px;"><strong>${safe(companyName)}</strong> moved your application from <strong>${safe(fromTitle)}</strong> to <strong>${safe(toTitle)}</strong>. ${safe(next)}</p>${detailsHtml}`,
      });
      if (holders.length) await pushInbox([...new Set(holders.map(String))], { title: "Candidate moved to another opening", message: `${name} moved from ${fromTitle} to ${toTitle}. The earlier interview allocation is cancelled.` });
    }
    if (!moved.length) return res.status(409).json({ message: skipped.length ? `${skipped[0].name}: ${skipped[0].reason}` : "Candidate not found.", skipped });
    res.json({ moved, skipped, title: toTitle, needsAssessment: first === "exam" && !exam });
  } catch (err) { logger.error(`Change job: ${err.message}`); res.status(500).json({ message: "Could not move the candidate to the other opening." }); }
});

// ---------------------------------------------------------------- Assessments & Evaluations
'''),
])
