import re
def sub(path, pairs):
    s=open(path).read()
    for old,new,*n in pairs:
        want=n[0] if n else 1
        c=s.count(old)
        assert c==want, (path, c, old[:90])
        s=s.replace(old,new)
    open(path,'w').write(s)

sub('middleware/auth.js',[("(hr-schedule|hr-questions|","(hr-schedule|interview-timer|hr-questions|")])
sub('utils/hiringReminders.js',[('location: r.location || "", memberIds','location: r.location || r.office || "", memberIds')])

# ---- hiringFlow: role + company in the exam invite
sub('utils/hiringFlow.js',[
('deadlineText, external = false, isRetake = false })','deadlineText, external = false, isRetake = false, roleTitle = "", detailsHtml = "" })'),
('  const hDeadline = escapeHtml(deadlineText || "");\n','  const hDeadline = escapeHtml(deadlineText || "");\n  const forRole = roleTitle ? ` for the ${roleTitle} role` : "";\n  const hForRole = roleTitle ? ` for the <strong>${escapeHtml(roleTitle)}</strong> role` : "";\n'),
('You have been shortlisted by ${safeCo} for "${safeTitle}"','You have been shortlisted by ${safeCo}${forRole}. Your assessment is "${safeTitle}"',2),
('You have been shortlisted by <strong>${hCo}</strong> for the <strong>${hTitle}</strong> assessment.</p>','You have been shortlisted by <strong>${hCo}</strong>${hForRole}. Your next step is the <strong>${hTitle}</strong> assessment.</p>\n      ${detailsHtml}'),
('You have been shortlisted by <strong>${hCo}</strong> for the online assessment round.`','You have been shortlisted by <strong>${hCo}</strong>${hForRole}. The online assessment round is next.`'),
('Please review the details and instructions below before starting.\n    </p>\n','Please review the details and instructions below before starting.\n    </p>\n    ${detailsHtml}\n'),
])

# ---- candidate history: time per interviewer
sub('utils/candidateHistory.js',[
('const { sanitizeReferralSummary } = require("./referrals");','const { sanitizeReferralSummary } = require("./referrals");\nconst { timesOf } = require("./interviewTimes");'),
('    rounds,\n    feedback:','    rounds,\n    interviewTimes: timesOf(h).map((x) => ({ round: x.round, roundName: x.roundName, member: x.member, startedAt: x.startedAt, endedAt: x.endedAt, endedBy: x.endedBy, minutes: x.minutes, status: x.status })),\n    jobHistory: h.jobHistory || [],\n    feedback:'),
])

# ---- company.js shortlist notice
sub('routes/company.js',[
('const company = await Company.findById(req.companyId).select("companyName stage9 jobId jdPublished").lean();\n    const companyName = company?.companyName || "Employer";\n    const roleTitle = await resolveJobTitle(application.jobId, company);\n    const jobLocation',
 'const company = await Company.findById(req.companyId).select(SD.COMPANY_SELECT).lean();\n    const companyName = company?.companyName || "Employer";\n    const roleTitle = await resolveJobTitle(application.jobId, company);\n    const jobLocation'),
])
