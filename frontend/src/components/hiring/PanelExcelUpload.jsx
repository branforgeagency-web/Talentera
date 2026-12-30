import React, { useRef, useState } from "react";
import companyApi from "../../api/companyClient";
import { Btn } from "./hiringUi.jsx";

const ROUND = { technical: "Technical", hr: "HR" };
const cell = { padding: "7px 10px", borderTop: "1px solid var(--t-line, #E2E8F0)", fontSize: 12.5, textAlign: "left", verticalAlign: "top" };

// A file response (blob) hides the server's error text; read it back
const errorOf = async (e, fallback) => {
  const d = e.response?.data;
  if (d instanceof Blob) { try { return JSON.parse(await d.text()).message || fallback; } catch { return fallback; } }
  return d?.message || fallback;
};

/** Every row of the uploaded sheet, with what is wrong with it. */
export function ImportRows({ rows }) {
  return (
    <div style={{ overflowX: "auto", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 10, maxHeight: 360, overflowY: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr style={{ background: "var(--t-tint, #F8FAFC)" }}>{["Row", "Name", "Email", "Contact", "Designation", "Branch", "Round", "Check"].map((h) => <th key={h} style={{ ...cell, borderTop: "none", fontWeight: 800, whiteSpace: "nowrap" }}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.row} style={{ background: r.errors.length ? "#FEF2F2" : "#fff" }}>
              <td style={cell}>{r.row}</td><td style={cell}>{r.name || "—"}</td><td style={cell}>{r.email || "—"}</td><td style={cell}>{r.mobile || "—"}</td>
              <td style={cell}>{r.designation || "—"}</td><td style={cell}>{r.branch}</td><td style={cell}>{r.rounds.map((x) => ROUND[x]).join(" + ") || "—"}</td>
              <td style={{ ...cell, fontWeight: 700, color: r.errors.length ? "#B91C1C" : "#15803D" }}>{r.errors.length ? r.errors.join(". ") : "Ready"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PanelExcelUpload({ onDone }) {
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  const send = (f, previewOnly) => {
    const fd = new FormData();
    fd.append("doc", f);
    return companyApi.post(`/company/team/panel/import${previewOnly ? "?preview=1" : ""}`, fd, { headers: { "Content-Type": "multipart/form-data" }, timeout: 120000 });
  };
  const download = async () => {
    setErr("");
    try {
      const r = await companyApi.get("/company/team/panel/template", { responseType: "blob" });
      const url = window.URL.createObjectURL(r.data);
      const a = document.createElement("a");
      a.href = url; a.download = "Talentera-panel-members-template.xlsx";
      document.body.appendChild(a); a.click(); a.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) { setErr(await errorOf(e, "Could not download the template.")); }
  };
  const choose = async (f) => {
    if (!f) return;
    setFile(f); setPreview(null); setResult(null); setErr(""); setBusy("check");
    try { setPreview((await send(f, true)).data); } catch (e) { setErr(await errorOf(e, "Could not read this file.")); }
    setBusy("");
  };
  const register = async () => {
    setBusy("save"); setErr("");
    try {
      const r = await send(file, false);
      setResult(r.data); setPreview(null);
      if (onDone) await onDone();
    } catch (e) { setErr(await errorOf(e, "Could not register the panel members.")); }
    setBusy("");
  };
  const unsent = (result?.created || []).filter((c) => !c.emailSent);

  return (
    <div style={{ background: "#fff", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 14, padding: 18, marginBottom: 18 }}>
      <div style={{ fontSize: 15, fontWeight: 800 }}>Register many members with Excel</div>
      <div style={{ fontSize: 13, color: "#64748B", margin: "4px 0 12px" }}>Download the template, fill in one member per row and upload it. Each member gets a login, and the password goes to them by email and SMS.</div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Btn kind="ghost" onClick={download}>Download Excel template</Btn>
        <Btn kind="gold" disabled={Boolean(busy)} onClick={() => input.current?.click()}>{busy === "check" ? "Checking the file…" : preview || result ? "Upload another Excel" : "Upload filled Excel"}</Btn>
        <input ref={input} type="file" accept=".xlsx" style={{ display: "none" }} onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      {err && <div role="alert" style={{ color: "#B91C1C", fontSize: 13, fontWeight: 600, marginTop: 10 }}>{err}</div>}

      {preview && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 13, marginBottom: 8 }}><b>{preview.valid} of {preview.rows.length}</b> ready to register from {file?.name}. You can add {preview.slotsLeft} more (limit {preview.limit} per company).{preview.valid < preview.rows.length ? " Rows in red will be skipped." : ""}</div>
          <ImportRows rows={preview.rows} />
          <div style={{ marginTop: 12 }}><Btn disabled={!preview.valid || Boolean(busy)} onClick={register}>{busy === "save" ? "Registering…" : `Register ${preview.valid} member${preview.valid === 1 ? "" : "s"} and send logins`}</Btn></div>
        </div>
      )}

      {result && (
        <div style={{ marginTop: 14 }}>
          <div role="status" style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", color: "#166534", borderRadius: 10, padding: "10px 14px", fontSize: 13 }}><b>{result.message}</b> You can now select them in Candidate Allocation.</div>
          {unsent.length > 0 && <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", borderRadius: 10, padding: "10px 14px", fontSize: 13, marginTop: 8 }}>The login email could not be sent to {unsent.map((c) => c.name).join(", ")}. Set a new password for them in Team Logins and share it.</div>}
          {result.failed.length > 0 && <div style={{ marginTop: 10 }}><div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Not registered. Correct these rows and upload again:</div><ImportRows rows={result.failed} /></div>}
        </div>
      )}
    </div>
  );
}
