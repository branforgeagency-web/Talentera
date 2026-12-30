import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import companyApi from "../../api/companyClient";
import { companyStatus } from "../../utils/companyWaiting.js";

const gold = { display: "inline-block", background: "var(--t-acc, #E5A82E)", color: "var(--t-ink, #0F1B3D)", border: "none", borderRadius: 10, padding: "11px 18px", fontWeight: 800, fontSize: 14, textDecoration: "none", cursor: "pointer", whiteSpace: "nowrap" };

/** One clear message about the company profile, with the one thing to do next (used on Job Posts). */
export function StatusNotice({ company, kycStatus, isHead = true }) {
  const s = companyStatus(company || {}, kycStatus);
  if (s.key === "verified") return null;
  return (
    <div role="status" style={{ background: "var(--t-tint, #FFFBEB)", border: "1px solid var(--t-line2, #FDE68A)", borderRadius: 12, padding: "16px 18px", marginBottom: 24, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap", color: "#78350F" }}>
      <div style={{ flex: "1 1 280px", minWidth: 0 }}>
        <strong style={{ display: "block", fontSize: 15, color: "var(--t-ink, #0F1B3D)" }}>{s.title}</strong>
        <span style={{ fontSize: 13.5 }}>{s.text}</span>
      </div>
      {isHead && s.action && <Link to={s.action.to} style={gold}>{s.action.label}</Link>}
    </div>
  );
}

/** The steps from registering to hiring, for the main admin or for the HR Manager. Exactly one step is "now". */
export function setupSteps({ company, jobs = 0, users = [], hrManager = false }) {
  const s = companyStatus(company);
  const verified = s.key === "verified";
  const has = (role) => users.some((u) => u.role === role && u.active !== false);
  const steps = hrManager ? [
    { title: verified ? "Company profile approved" : s.title, text: "Your main admin approves the company profile. You can post jobs after that.", done: verified },
    { title: "Post your first job", text: "Candidates can apply as soon as it is posted.", done: jobs > 0, goto: ["jobs"], button: "Post a job" },
    { title: "Add interview panel members", text: "They interview the candidates you allocate to them.", done: has("panel_member"), goto: ["panel"], button: "Add panel members" },
  ] : [
    { title: "Register your company", done: true },
    { title: verified ? "Company profile approved" : s.title, text: verified ? "" : s.text, done: verified, link: s.action },
    { title: "Add your HR Manager", text: "They post jobs, add interviewers and run the hiring. You can add Training, Technical and Finance logins there too.", done: has("hr_manager"), goto: ["settings", "team"], button: "Open Setup" },
    { title: "HR posts the first job", text: "Nothing for you to do. You can follow the whole hiring process from this dashboard.", done: jobs > 0 },
  ];
  const now = steps.findIndex((x) => !x.done);
  // A company that already hires with its own team logins does not need the guide.
  const settled = !hrManager && verified && jobs > 0 && users.length > 0;
  return { steps: steps.map((x, k) => ({ ...x, now: k === now })), finished: now === -1 || settled };
}

export function StepsCard({ company, jobs, users, goto, hrManager }) {
  const { steps, finished } = setupSteps({ company, jobs, users, hrManager });
  if (finished) return null;
  return (
    <section aria-label="Getting started" style={{ background: "#fff", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 16, padding: "20px 22px", marginBottom: 20 }}>
      <h2 style={{ fontSize: 18, fontWeight: 800, margin: "0 0 8px", color: "var(--t-ink, #0F1B3D)" }}>Getting started</h2>
      <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {steps.map((s, i) => (
          <li key={i} aria-current={s.now ? "step" : undefined} style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", padding: "12px 0", borderTop: i ? "1px solid #F1F5F9" : "none" }}>
            <span aria-hidden="true" style={{ flex: "0 0 30px", height: 30, borderRadius: "50%", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 14, background: s.done ? "#DCFCE7" : s.now ? "var(--t-acc, #E5A82E)" : "#F1F5F9", color: s.done ? "#166534" : s.now ? "var(--t-ink, #0F1B3D)" : "#64748B" }}>{s.done ? "✓" : i + 1}</span>
            <div style={{ flex: "1 1 220px", minWidth: 0 }}>
              <strong style={{ fontSize: 14.5, color: s.done || s.now ? "var(--t-ink, #0F1B3D)" : "#64748B" }}>{s.title}</strong>
              {s.now && s.text && <div style={{ fontSize: 13.5, color: "#475569", marginTop: 2 }}>{s.text}</div>}
            </div>
            {s.now && s.link && <Link to={s.link.to} style={gold}>{s.link.label}</Link>}
            {s.now && s.goto && <button type="button" style={gold} onClick={() => goto(...s.goto)}>{s.button}</button>}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Guide on the overview page for the main admin and the HR Manager. */
export default function GettingStarted({ goto, hrManager = false }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    let live = true;
    Promise.all([companyApi.get("/company/me"), companyApi.get("/company/jobs"), companyApi.get("/company/team")])
      .then(([me, jobs, team]) => { if (live) setD({ company: me.data.company, jobs: (jobs.data.jobs || []).length, users: team.data.users || [] }); })
      .catch(() => {}); // only a guide: the dashboard works without it
    return () => { live = false; };
  }, []);
  return d?.company ? <StepsCard {...d} goto={goto} hrManager={hrManager} /> : null;
}
