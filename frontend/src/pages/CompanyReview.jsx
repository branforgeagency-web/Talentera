import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import companyApi from "../api/companyClient";
import { useCompanyAuth } from "../context/CompanyAuthContext.jsx";
import OnboardingField from "../components/company/OnboardingField.jsx";
import { effectivePlan } from "../utils/billing";
import { ONBOARDING_STAGES } from "../data/companyOnboardingStages";
import { profileValue } from "../utils/companyProfileText";

const btn = { padding: "12px 22px", borderRadius: 10, fontWeight: 800, fontSize: 14, cursor: "pointer", border: "none", textDecoration: "none", display: "inline-block" };
const gold = { ...btn, background: "#E5A82E", color: "#0F1B3D" };
const line = { ...btn, background: "#fff", color: "#0F1B3D", border: "1.5px solid #CBD5E1" };
const card = { background: "#fff", border: "1px solid #E2E8F0", borderRadius: 14, padding: 22, marginBottom: 16 };

/** Everything that was filled in, section by section. With onSave, each section (except locked ones) can be edited. */
export function ProfileSections({ stages, onSave = null, locked = [], plan = "free" }) {
  const [editing, setEditing] = useState("");
  return ONBOARDING_STAGES.map((s) => {
    const rows = s.items.map((item) => ({ item, v: profileValue((stages[item.stage || s.id] || {})[item.id]) })).filter((r) => r.v.text || r.v.file || r.item.tag === "must");
    if (!rows.length) return null;
    return (
      <section key={s.id} style={card} aria-label={s.name}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 8 }}>
          <h2 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>{s.name}</h2>
          {onSave && !locked.includes(s.id) && <button type="button" aria-label={`${editing === s.id ? "Finish editing" : "Edit"} ${s.name}`} aria-expanded={editing === s.id} onClick={() => setEditing(editing === s.id ? "" : s.id)} style={{ ...line, padding: "8px 16px", fontSize: 13.5 }}>{editing === s.id ? "Done" : "Edit"}</button>}
        </div>
        {editing === s.id ? (
          <div className="conb-field-list" style={{ borderTop: "1px solid #F1F5F9", paddingTop: 14 }}>
            <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "#475569" }}>Your changes save as you go.</p>
            {s.items.map((item) => {
              const target = item.stage || s.id;
              return (
                <React.Fragment key={item.id}>
                  {item.section && <div className="conb-section-head"><h3 className="conb-section-title">{item.section}</h3></div>}
                  <OnboardingField item={item} value={(stages[target] || {})[item.id]} stageValues={stages[target] || {}} stageId={target} companyPlan={effectivePlan(plan)} registeredAddress={stages["1a"]?.regaddress || ""} onSave={(id, value) => onSave(target, id, value)} />
                </React.Fragment>
              );
            })}
          </div>
        ) : <dl style={{ margin: 0 }}>
          {rows.map(({ item, v }) => (
            <div key={item.id} style={{ display: "flex", flexWrap: "wrap", gap: "2px 18px", padding: "9px 0", borderTop: "1px solid #F1F5F9", fontSize: 14 }}>
              <dt style={{ flex: "0 1 230px", color: "#64748B" }}>{item.name}</dt>
              <dd style={{ flex: "1 1 260px", margin: 0, fontWeight: 600, whiteSpace: "pre-line", overflowWrap: "anywhere", minWidth: 0 }}>
                {v.file ? (v.url ? <a href={v.url} target="_blank" rel="noopener noreferrer" style={{ color: "#1D4ED8" }}>{v.file}</a> : v.file) : v.text || <span style={{ color: "#B45309", fontWeight: 600 }}>Not filled yet</span>}
              </dd>
            </div>
          ))}
        </dl>}
      </section>
    );
  });
}

/** The company has nothing to do: a Talentera employee is filling in (or correcting) the profile. */
export function Waiting({ company, reason = "new" }) {
  const [title, now, text] = {
    new: ["We are preparing your company profile", "We fill in the rest", "A Talentera employee completes your company profile and may call you for details or documents."],
    changes: ["We are correcting your profile", "We make your changes", "Your request has reached the Talentera team."],
    rejected: ["We are correcting your company documents", "We correct the documents", "A Talentera employee may call you for a new document."],
    missing: ["We are adding the last company details", "We add the missing KYC details", "A Talentera employee may call you for details or documents."],
  }[reason];
  const steps = [
    ["You registered", "Your basic details are saved.", "done"],
    [now, text, "now"],
    ["You approve it", `We email ${company.email} when it is ready to check.`, ""],
    ["You add your HR Manager", "They post jobs and run the hiring. You can follow everything on your dashboard.", ""],
  ];
  return (
    <div style={card}>
      <h1 style={{ fontSize: 24, margin: "0 0 6px" }}>{title}</h1>
      <p style={{ margin: "0 0 18px", fontSize: 15, color: "#475569" }}>You don't need to fill in anything else now.</p>
      <ol style={{ listStyle: "none", margin: "0 0 20px", padding: 0 }}>
        {steps.map(([title, text, state], i) => (
          <li key={title} aria-current={state === "now" ? "step" : undefined} style={{ display: "flex", gap: 14, padding: "12px 0", borderTop: i ? "1px solid #F1F5F9" : "none" }}>
            <span aria-hidden="true" style={{ flex: "0 0 30px", height: 30, borderRadius: "50%", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 14, background: state === "done" ? "#DCFCE7" : state === "now" ? "#E5A82E" : "#F1F5F9", color: state === "done" ? "#166534" : state === "now" ? "#0F1B3D" : "#64748B" }}>{state === "done" ? "✓" : i + 1}</span>
            <div><strong style={{ fontSize: 15 }}>{title}</strong><div style={{ fontSize: 13.5, color: "#64748B", overflowWrap: "anywhere" }}>{text}</div></div>
          </li>
        ))}
      </ol>
      <Link to="/companies/home" style={gold}>Go to dashboard</Link>
    </div>
  );
}

/** The company checks the profile Talentera filled in, then approves it or asks for changes. */
export default function CompanyReview() {
  const { refreshCompany } = useCompanyAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  useEffect(() => {
    let live = true;
    companyApi.get("/company/profile-review").then((r) => { if (live) setData(r.data); }).catch((e) => { if (live) setErr(e.response?.data?.message || "Could not load your profile. Please refresh the page."); });
    return () => { live = false; };
  }, []);
  // Fields save one after another, so two quick edits can never overwrite each other.
  const queue = useRef(Promise.resolve());
  const inOrder = (fn) => { const next = queue.current.catch(() => {}).then(fn); queue.current = next; return next; };
  const save = (stage, id, value) => inOrder(async () => {
    setErr("");
    try { const r = await companyApi.put(`/company/profile-review/${stage}`, { [id]: value }); setData(r.data); }
    catch (e) { setErr(e.response?.data?.message || "Could not save this change. Please try again."); throw e; }
  });
  const send = async (path, body) => {
    try { document.activeElement?.blur?.(); } catch { /* ignore */ }
    setBusy(true); setErr("");
    try { await queue.current; } catch { setBusy(false); return; } // the last edit did not save: its message is showing
    try {
      const r = await companyApi.post(`/company/profile-review/${path}`, body);
      setData(r.data); setDone({ text: r.data.message, kyc: r.data.kyc || "", approved: path === "approve" });
      if (refreshCompany) await refreshCompany();
      // Approved: straight to the main dashboard, where "Getting started" shows the next step.
      if (path === "approve" && r.data.kyc !== "pending") { navigate("/companies/home", { replace: true }); return; }
      window.scrollTo({ top: 0 });
    } catch (e) { setErr(e.response?.data?.message || "That did not work. Please try again."); }
    setBusy(false);
  };
  const status = data?.draft?.status;
  // Approved earlier: the profile can be viewed, and changes are asked for. Employees make them.
  const onFile = Boolean(data?.company?.verified || data?.company?.kycStatus === "under_review");
  const changeForm = (
    <>
      <label htmlFor="change-note" style={{ display: "block", fontWeight: 800, fontSize: 15, marginBottom: 8 }}>What should we change?</label>
      <textarea id="change-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1500} placeholder="e.g. The registered address is wrong. It should be…" style={{ width: "100%", minHeight: 100, boxSizing: "border-box", padding: 12, borderRadius: 10, border: "1.5px solid #CBD5E1", fontSize: 14, fontFamily: "inherit" }} />
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
        <button type="button" style={gold} disabled={busy || note.trim().length < 5} onClick={() => send("changes", { note })}>{busy ? "Sending…" : "Send to Talentera"}</button>
        <button type="button" style={line} disabled={busy} onClick={() => setAsking(false)}>Back</button>
      </div>
    </>
  );
  const missing = data?.company?.verified ? [] : data?.kycGaps || [];
  const by = data?.draft?.filledByName || "Talentera";

  return (
    <div style={{ minHeight: "100vh", background: "#F8FAFC", color: "#0F1B3D" }}>
      <header style={{ background: "#0F1B3D", padding: "14px 24px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <img src="/logo-white.png" alt="Talentera" style={{ height: 34 }} />
        <Link to="/companies/home" style={{ color: "#fff", fontSize: 14, fontWeight: 700 }}>Go to dashboard</Link>
      </header>
      <main style={{ maxWidth: 860, margin: "0 auto", padding: "28px 18px 60px" }}>
        {!data && !err && <div>Loading your company profile…</div>}
        {err && <div role="alert" style={{ ...card, background: "#FEF2F2", borderColor: "#FECACA", color: "#B91C1C", fontWeight: 600 }}>{err}</div>}

        {done && (
          <div role="status" style={{ ...card, background: "#F0FDF4", borderColor: "#BBF7D0" }}>
            <h1 style={{ fontSize: 22, margin: "0 0 6px" }}>{done.approved ? "Profile approved" : "Changes requested"}</h1>
            <p style={{ margin: 0, fontSize: 14.5 }}>{done.text}</p>
            {done.approved && (
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
                <Link to="/companies/home" style={gold}>Go to dashboard</Link>
              </div>
            )}
          </div>
        )}

        {data && !done && status !== "sent" && !onFile && <Waiting company={data.company} reason={status === "changes_requested" ? "changes" : data.company.kycStatus === "rejected" ? "rejected" : status === "approved" ? "missing" : "new"} />}

        {data && !done && status !== "sent" && onFile && (
          <>
            <h1 style={{ fontSize: 26, margin: "0 0 6px" }}>Your company profile</h1>
            <p style={{ margin: "0 0 20px", fontSize: 15, color: "#475569", maxWidth: 640 }}>{status === "changes_requested" ? "Your change request is with the Talentera team. We will email you when it is ready to check." : "Talentera keeps these details up to date for you."}</p>
            <ProfileSections stages={data.stages} />
            {status !== "changes_requested" && <div style={card}>{asking ? changeForm : <button type="button" style={line} onClick={() => setAsking(true)}>Ask for a change</button>}</div>}
          </>
        )}

        {status === "sent" && (
          <>
            <h1 style={{ fontSize: 26, margin: "0 0 6px" }}>Check your company profile</h1>
            <p style={{ margin: "0 0 20px", fontSize: 15, color: "#475569", maxWidth: 640 }}>{by} from Talentera filled this in for {data.company.companyName || "your company"}. Correct anything that is wrong with Edit, then approve it.</p>
            <ProfileSections stages={data.stages} onSave={save} locked={data.company.verified ? ["1a"] : []} plan={data.company.plan} />
            <div style={card}>
              {asking ? changeForm : (
                <>
                  {missing.length > 0
                    ? <p role="status" style={{ margin: "0 0 14px", fontSize: 14, color: "#B45309", fontWeight: 600 }}>Fill these in under Account & KYC before you approve: {missing.join(", ")}</p>
                    : <p style={{ margin: "0 0 14px", fontSize: 14, color: "#475569" }}>By approving, you confirm that these details are correct.{data.draft.kycRecheck ? " You changed a KYC detail, so Talentera will check the documents again before jobs can be posted." : ""}</p>}
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <button type="button" style={{ ...gold, opacity: busy || missing.length ? 0.5 : 1 }} disabled={busy || missing.length > 0} onClick={() => send("approve", { sentAt: data.draft.sentAt })}>{busy ? "Approving…" : "Approve profile"}</button>
                    <button type="button" style={line} disabled={busy} onClick={() => setAsking(true)}>Ask Talentera to change it</button>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
