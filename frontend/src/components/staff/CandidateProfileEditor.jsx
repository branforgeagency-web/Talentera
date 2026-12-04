import React, { useEffect, useState } from "react";

const inp = { width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid #CBD5E1", fontSize: 13, boxSizing: "border-box", fontFamily: "inherit" };
const lbl = { display: "block", fontSize: 11, fontWeight: 800, letterSpacing: "0.05em", textTransform: "uppercase", color: "#64748B", marginBottom: 4 };

const toText = (v) => (Array.isArray(v) ? v.join(", ") : v || "");

// Talentera team writes the company profile candidates see under "Company Full Details".
// Left column of each field shows what the recruiters submitted (reference only).
export default function CandidateProfileEditor({ company, getAuthHeader, showToast, onSaved }) {
  const s1 = company.stage1a || {};
  const s2 = company.stage2 || {};
  const saved = company.candidateProfile || {};
  const recruiterAddresses = Array.isArray(s1.opaddress)
    ? s1.opaddress.map((a) => (typeof a === "string" ? a : `${a?.branch ? a.branch + ": " : ""}${a?.address || ""}`)).join("\n")
    : s1.opaddress || "";

  const fromSaved = (p) => ({
    about: p.about || "",
    mission: p.mission || "",
    departments: toText(p.departments),
    size: p.size || "",
    headquarters: p.headquarters || "",
    branches: toText(p.branches),
    addresses: (p.addresses || []).map((a) => `${a.branch ? a.branch + " | " : ""}${a.address}`).join("\n"),
    policies: toText(p.policies),
    yearEstablished: p.yearEstablished || "",
    website: p.website || "",
    culture: p.culture || "",
    workMode: p.workMode || "",
    shifts: p.shifts || "",
    logoUrl: p.logoUrl || "",
    internalNote: p.internalNote || "",
    published: Boolean(p.published),
    verified: Boolean(p.verification && p.verification.verified),
    verifySources: ((p.verification && p.verification.sources) || []).map((x) => `${x.label || ""}${x.url ? " | " + x.url : ""}`).join("\n"),
    verifyNote: (p.verification && p.verification.note) || "",
  });
  const [f, setF] = useState(() => fromSaved(saved));
  const [busy, setBusy] = useState(false);
  useEffect(() => { setF(fromSaved(company.candidateProfile || {})); /* eslint-disable-next-line */ }, [company._id]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const prefill = () => {
    setF((x) => ({
      ...x,
      about: x.about || s2.about || "",
      mission: x.mission || s2.mission || "",
      departments: x.departments || toText(s2.departments),
      size: x.size || s1.cosize || "",
      headquarters: x.headquarters || s2.hq || (Array.isArray(s2.branchlocs) && s2.branchlocs[0]?.branch) || "",
      branches: x.branches || toText(s2.branches) || (Array.isArray(s2.branchlocs) ? s2.branchlocs.map((l) => l.branch).filter(Boolean).join(", ") : ""),
      addresses: x.addresses || recruiterAddresses,
      policies: x.policies || toText(s2.policies),
      yearEstablished: x.yearEstablished || s2.yearest || "",
      website: x.website || s1.website || "",
    }));
    showToast("Recruiter details copied into the empty fields. Review and edit before publishing.");
  };

  const save = async (publish) => {
    setBusy(true);
    try {
      const addresses = f.addresses.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
        const i = l.indexOf("|");
        return i > -1 ? { branch: l.slice(0, i).trim(), address: l.slice(i + 1).trim() } : { branch: "", address: l };
      });
      const res = await fetch(`/api/staff/companies/${company._id || company.id}/candidate-profile`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({
          ...f, addresses, published: publish,
          verification: {
            verified: f.verified,
            note: f.verifyNote,
            sources: f.verifySources.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
              const i = l.indexOf("|");
              return i > -1 ? { label: l.slice(0, i).trim(), url: l.slice(i + 1).trim() } : (/^https?:\/\//i.test(l) ? { label: "", url: l } : { label: l, url: "" });
            }),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setF((x) => ({ ...x, published: publish }));
        showToast(data.message || "Saved.");
        onSaved && onSaved(data.candidateProfile);
      } else {
        showToast(data.message || "Could not save.");
      }
    } catch (e) {
      showToast("Could not save. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const Ref = ({ v }) => (v ? <div style={{ fontSize: 11.5, color: "#94A3B8", marginTop: 3, whiteSpace: "pre-wrap" }}>Recruiter entered: {v}</div> : null);
  const grid2 = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, margin: "0 0 12px" }}>
        <h3 style={{ fontSize: 15, fontWeight: 800, color: "var(--navy)", margin: 0 }}>Candidate-facing Profile</h3>
        <span style={{ fontSize: 11.5, fontWeight: 800, padding: "3px 10px", borderRadius: 999, background: f.published ? "#DCFCE7" : "#FEF3C7", color: f.published ? "#15803D" : "#92400E" }}>
          {f.published ? "Published to candidates" : "Not published"}
        </span>
      </div>
      <p style={{ fontSize: 12.5, color: "#64748B", margin: "0 0 12px", lineHeight: 1.5 }}>
        Candidates see this in their dashboard under “My Profile → Company Information”, and only after you publish. Write it from the details the recruiters submitted, plus anything you verify.
        {saved.updatedAt ? ` Last saved ${new Date(saved.updatedAt).toLocaleString("en-IN")}${saved.updatedBy ? " by " + saved.updatedBy : ""}.` : ""}
      </p>
      <button type="button" onClick={prefill} style={{ ...inp, width: "auto", cursor: "pointer", fontWeight: 700, marginBottom: 14, background: "#F8FAFC" }}>Copy recruiter details into empty fields</button>

      <div style={{ marginBottom: 12 }}>
        <label style={lbl}>About the company</label>
        <textarea rows={3} value={f.about} onChange={set("about")} style={inp} />
        <Ref v={s2.about} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={lbl}>Mission &amp; vision</label>
        <textarea rows={3} value={f.mission} onChange={set("mission")} style={inp} />
        <Ref v={s2.mission} />
      </div>
      <div style={{ ...grid2, marginBottom: 12 }}>
        <div>
          <label style={lbl}>Departments (comma separated)</label>
          <input value={f.departments} onChange={set("departments")} style={inp} placeholder="Medical Coding, Medical Billing, AR Calling" />
          <Ref v={toText(s2.departments)} />
        </div>
        <div>
          <label style={lbl}>Company size (employees)</label>
          <input value={f.size} onChange={set("size")} style={inp} placeholder="e.g. 201-500" />
          <Ref v={s1.cosize} />
        </div>
        <div>
          <label style={lbl}>Headquarters</label>
          <input value={f.headquarters} onChange={set("headquarters")} style={inp} />
          <Ref v={s2.hq || (Array.isArray(s2.branchlocs) && s2.branchlocs[0]?.branch) || ""} />
        </div>
        <div>
          <label style={lbl}>Year established</label>
          <input value={f.yearEstablished} onChange={set("yearEstablished")} style={inp} placeholder="e.g. 2016" />
          <Ref v={s2.yearest} />
        </div>
        <div>
          <label style={lbl}>Branches (comma separated)</label>
          <input value={f.branches} onChange={set("branches")} style={inp} />
          <Ref v={toText(s2.branches)} />
        </div>
        <div>
          <label style={lbl}>Website</label>
          <input value={f.website} onChange={set("website")} style={inp} />
          <Ref v={s1.website} />
        </div>
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={lbl}>Office addresses (one per line, “Branch | Address”)</label>
        <textarea rows={3} value={f.addresses} onChange={set("addresses")} style={inp} placeholder={"Pune | 4th and 5th Floor, The Golden Bell 1, Pingale Wasti…"} />
        <Ref v={recruiterAddresses} />
      </div>
      <div style={{ ...grid2, marginBottom: 12 }}>
        <div>
          <label style={lbl}>Work mode</label>
          <input value={f.workMode} onChange={set("workMode")} style={inp} placeholder="e.g. Work from office" />
        </div>
        <div>
          <label style={lbl}>Shifts</label>
          <input value={f.shifts} onChange={set("shifts")} style={inp} placeholder="e.g. Day and US night shifts" />
        </div>
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={lbl}>Culture</label>
        <textarea rows={2} value={f.culture} onChange={set("culture")} style={inp} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={lbl}>Policies &amp; benefits (comma separated)</label>
        <input value={f.policies} onChange={set("policies")} style={inp} placeholder="Health insurance, Paid leave, Training allowance" />
        <Ref v={toText(s2.policies)} />
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={lbl}>Logo URL (optional, otherwise the company&apos;s uploaded logo is used)</label>
        <input value={f.logoUrl} onChange={set("logoUrl")} style={inp} />
      </div>
      <div style={{ marginBottom: 16, padding: 12, borderRadius: 10, border: "1px solid #BBF7D0", background: "#F0FDF4" }}>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 800, color: "#166534", cursor: "pointer" }}>
          <input type="checkbox" checked={f.verified} onChange={(e) => setF((x) => ({ ...x, verified: e.target.checked }))} />
          Verified by Talentera (required to publish)
        </label>
        <div style={{ fontSize: 12, color: "#475569", margin: "6px 0 8px", lineHeight: 1.5 }}>
          Research the company yourself, not just from the recruiter's form, and list where you checked. Candidates see these sources and the verified date.
        </div>
        <label style={lbl}>Sources checked (one per line: Label | link)</label>
        <textarea rows={3} value={f.verifySources} onChange={set("verifySources")} style={inp} placeholder={"Company website | https://example.com/about\nLinkedIn page | https://linkedin.com/company/example\nCall with HR, 25 Nov"} />
        <label style={{ ...lbl, marginTop: 8 }}>What you verified / corrected (shown to candidates)</label>
        <textarea rows={2} value={f.verifyNote} onChange={set("verifyNote")} style={inp} placeholder="e.g. Branch list and headcount corrected against the company website" />
        {saved.verification && saved.verification.verifiedAt ? <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 6 }}>Last verified {new Date(saved.verification.verifiedAt).toLocaleString("en-IN")}{saved.verification.verifiedBy ? " by " + saved.verification.verifiedBy : ""}.</div> : null}
      </div>
      <div style={{ marginBottom: 16 }}>
        <label style={lbl}>Internal note (staff only, never shown to candidates)</label>
        <textarea rows={2} value={f.internalNote} onChange={set("internalNote")} style={inp} placeholder="e.g. Verified with HR on call, 25 Nov" />
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button type="button" disabled={busy} onClick={() => save(true)} style={{ padding: "9px 18px", borderRadius: 8, border: "none", background: "#0F1B3D", color: "#fff", fontWeight: 800, cursor: "pointer" }}>
          {f.published ? "Save & keep published" : "Save & publish to candidates"}
        </button>
        <button type="button" disabled={busy} onClick={() => save(false)} style={{ padding: "9px 18px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#fff", fontWeight: 700, cursor: "pointer" }}>
          {f.published ? "Unpublish (hide from candidates)" : "Save draft"}
        </button>
      </div>
    </div>
  );
}
