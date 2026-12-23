import React, { useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { Pill, Btn, Modal, Table, td, inputStyle } from "./hiringUi.jsx";

const errMsg = (e, d) => e?.response?.data?.message || d;

const MODE_LABEL = {
  auto: "Automatic - an HR is assigned the moment the Technical round ends",
  confirm: "Suggest and confirm - the system suggests an HR and you confirm",
  manual: "Manual - you choose the HR for each candidate",
};
export const modeLabel = (m) => MODE_LABEL[m] || MODE_LABEL.confirm;

// Sends an allocation; when an HR would go over their limit the admin is asked once more before it is forced.
async function postConfirm(assignments, { toast, reload }) {
  const send = (force) => companyApi.post("/company/hiring/hr/confirm", { assignments, ...(force ? { force: true } : {}) });
  try {
    let res;
    try {
      res = await send(false);
    } catch (e) {
      if (e?.response?.status === 409 && e.response.data?.needsForce && window.confirm(e.response.data.message)) res = await send(true);
      else throw e;
    }
    toast(`${res.data.assigned} candidate${res.data.assigned === 1 ? "" : "s"} allocated to HR. The HR${res.data.assigned === 1 ? " is" : "s are"} notified.`, "✓");
    if (reload) await reload();
    return true;
  } catch (e) {
    toast(errMsg(e, "Could not allocate."), "!");
    return false;
  }
}

/** Preview of the system's suggestion for every candidate waiting for an HR. The admin can change any row, then confirms. */
export function HrAllocationModal({ jobId, onClose, toast, reload }) {
  const [st, setSt] = useState({ loading: true });
  const [pick, setPick] = useState({});
  const [on, setOn] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    companyApi.post("/company/hiring/hr/preview", { jobId: jobId || undefined })
      .then((r) => {
        if (!live) return;
        setSt({ data: r.data });
        const p = {}; const o = {};
        (r.data.items || []).forEach((i) => { p[i.id] = i.hrId; o[i.id] = !!i.hrId; });
        setPick(p); setOn(o);
      })
      .catch((e) => { if (live) setSt({ error: errMsg(e, "Could not load the suggestion.") }); });
    return () => { live = false; };
  }, [jobId]);

  const items = st.data?.items || [];
  const hrs = st.data?.hrs || [];
  const chosen = items.filter((i) => on[i.id] && pick[i.id]);
  const confirm = async () => {
    setBusy(true);
    const ok = await postConfirm(chosen.map((i) => ({ applicationId: i.id, hrId: pick[i.id] })), { toast, reload });
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Modal title="Allocate candidates to HR" onClose={onClose} width={760}>
      {st.loading && <div style={{ fontSize: 13, color: "#64748B" }}>Loading the suggestion...</div>}
      {st.error && <div style={{ fontSize: 13, color: "#B91C1C", fontWeight: 700 }}>{st.error}</div>}
      {st.data && (
        <>
          <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 10 }}>
            The system suggests an HR for each candidate (city first, then specialty, then the lightest load). Change any row, untick a candidate to leave them for later, then confirm. Nothing is sent until you confirm.
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            {hrs.map((h) => (
              <Pill key={h.id} bg={h.full ? "#FEE2E2" : "#FEF3C7"} color={h.full ? "#B91C1C" : "#92400E"}>
                {h.name}{h.city ? ` · ${h.city}` : ""}: {h.load}{h.limit ? ` of ${h.limit}` : ""}
              </Pill>
            ))}
          </div>
          <Table head={["", "CANDIDATE", "CITY", "SUGGESTED BECAUSE", "HR"]} empty="No candidates are waiting for an HR.">
            {items.map((i) => (
              <tr key={i.id}>
                <td style={td}><input type="checkbox" checked={!!on[i.id]} disabled={!pick[i.id]} onChange={(e) => setOn((o) => ({ ...o, [i.id]: e.target.checked }))} /></td>
                <td style={{ ...td, fontWeight: 800 }}>{i.name}</td>
                <td style={td}>{i.city || "-"}</td>
                <td style={{ ...td, fontSize: 12, color: "#64748B" }}>{i.reason}</td>
                <td style={td}>
                  <select value={pick[i.id] || ""} onChange={(e) => { setPick((p) => ({ ...p, [i.id]: e.target.value })); setOn((o) => ({ ...o, [i.id]: !!e.target.value })); }} style={{ ...inputStyle, padding: "5px 8px", fontSize: 12 }}>
                    <option value="">Choose HR</option>
                    {hrs.map((h) => <option key={h.id} value={h.id}>{h.name}{h.city ? ` · ${h.city}` : ""} ({h.load}{h.limit ? `/${h.limit}` : ""})</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </Table>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
            <Btn kind="ghost" onClick={onClose}>Cancel</Btn>
            <Btn kind="green" disabled={busy || chosen.length === 0} onClick={confirm}>Confirm allocation ({chosen.length})</Btn>
          </div>
        </>
      )}
    </Modal>
  );
}

/** HR owner cell for one candidate: current HR, or the suggestion, with a dropdown for the admin to choose another HR. */
export function HrOwnerCell({ app, logins, toast, reload, locked }) {
  const h = app.hr || {};
  const [busy, setBusy] = useState(false);
  const proposed = !h.hrId && h.allocStatus === "proposed" && h.proposedHrName;
  const choose = async (hrId) => {
    if (!hrId) return;
    setBusy(true);
    await postConfirm([{ applicationId: app.id, hrId }], { toast, reload });
    setBusy(false);
  };
  return (
    <div style={{ display: "grid", gap: 6, justifyItems: "start" }}>
      {h.hrId ? <span style={{ fontWeight: 700 }}>{h.hrName}</span>
        : proposed ? <Pill bg="#DBEAFE" color="#1D4ED8">Suggested: {h.proposedHrName}</Pill>
        : <Pill bg="#FEF3C7" color="#92400E">Unassigned</Pill>}
      {logins.length > 0 && !locked && (
        <select disabled={busy} value="" onChange={(e) => choose(e.target.value)} style={{ ...inputStyle, padding: "6px 8px", fontSize: 12, width: 145, textOverflow: "ellipsis" }}>
          <option value="">{h.hrId ? "Change HR" : proposed ? `Confirm ${h.proposedHrName} or choose` : "Choose HR"}</option>
          {logins.map((l) => <option key={l.id} value={l.id}>{l.name}{l.city ? ` · ${l.city}` : ""} ({l.load}{l.limit ? `/${l.limit}` : ""})</option>)}
        </select>
      )}
    </div>
  );
}
