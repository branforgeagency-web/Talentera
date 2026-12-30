import React, { useCallback, useEffect, useState } from "react";
import companyApi from "../../api/companyClient";
import { Card, Btn, Pill, Modal, Table, Field, td, inputStyle, fmtDay } from "./hiringUi.jsx";
import Icon from "../Icon.jsx";

const REF_STATUS_PILL = {
  submitted: ["Submitted", "var(--t-tint, #EFF6FF)", "var(--t-acct, #1D4ED8)"],
  hired: ["Hired", "#DCFCE7", "#166534"],
  joined: ["Joined", "#DCFCE7", "#15803D"],
  rejected: ["Rejected", "#FEE2E2", "#B91C1C"],
  withdrawn: ["Withdrawn", "#F1F5F9", "#475569"],
};

const REWARD_PILL = {
  none: ["None", "#F1F5F9", "#475569"],
  eligible: ["Eligible", "#FEF3C7", "#92400E"],
  paid: ["Paid", "#DCFCE7", "#166534"],
};

const REFERRAL_SOURCES = [
  { key: "talentera_employee", label: "Talentera Employee" },
  { key: "rcm_company", label: "RCM Company Employee" },
  { key: "rcm_academy", label: "RCM Academy" },
  { key: "registered_candidate", label: "Registered Candidate" },
];

export default function ReferralsTab({ jobs = [] }) {
  const [items, setItems] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [sourceCounts, setSourceCounts] = useState({ talentera_employee: 0, rcm_company: 0, rcm_academy: 0, registered_candidate: 0 });
  const [waitDays, setWaitDays] = useState(90);

  // Filters
  const [statusFilter, setStatusFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [verifiedFilter, setVerifiedFilter] = useState("");
  const [empFilter, setEmpFilter] = useState("");
  const [jobFilter, setJobFilter] = useState("");

  // Modals
  const [verifyTarget, setVerifyTarget] = useState(null);
  const [pickedEmpId, setPickedEmpId] = useState("");
  const [verifyNote, setVerifyNote] = useState("");

  const [rewardTarget, setRewardTarget] = useState(null);
  const [rewardStatus, setRewardStatus] = useState("eligible");
  const [rewardNote, setRewardNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit: 25 };
      if (statusFilter) params.status = statusFilter;
      if (sourceFilter) params.source = sourceFilter;
      if (verifiedFilter) params.verified = verifiedFilter;
      if (empFilter.trim()) params.employee = empFilter.trim();
      if (jobFilter) params.job = jobFilter;
      const [refRes, empRes] = await Promise.all([
        companyApi.get("/company/hiring/referrals", { params }),
        companyApi.get("/company/employees", { params: { active: "true" } }).catch(() => ({ data: { employees: [] } })),
      ]);
      setItems(refRes.data?.referrals || []);
      setPages(refRes.data?.pages || 1);
      setTotal(refRes.data?.total || 0);
      if (refRes.data?.sourceCounts) setSourceCounts(refRes.data.sourceCounts);
      if (refRes.data?.rewardWaitDays != null) setWaitDays(refRes.data.rewardWaitDays);
      setEmployees(empRes.data?.employees || []);
    } catch (err) {
      setMsg({ type: "error", text: err.response?.data?.message || "Could not load referrals." });
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, sourceFilter, verifiedFilter, empFilter, jobFilter]);

  useEffect(() => { load(); }, [load]);

  const exportCsv = async () => {
    try {
      const params = {};
      if (statusFilter) params.status = statusFilter;
      if (sourceFilter) params.source = sourceFilter;
      if (verifiedFilter) params.verified = verifiedFilter;
      if (empFilter.trim()) params.employee = empFilter.trim();
      if (jobFilter) params.job = jobFilter;
      const res = await companyApi.get("/company/hiring/referrals/export", { params, responseType: "blob" });
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Talentera-referrals.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setMsg({ type: "error", text: err.response?.data?.message || "Could not export referrals CSV." });
    }
  };

  const submitVerify = async (reject = false) => {
    if (!verifyTarget) return;
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      await companyApi.post(`/company/hiring/referrals/${verifyTarget.applicationId}/verify`, reject
        ? { action: "reject", note: verifyNote.trim() }
        : { employeeRef: pickedEmpId });
      setMsg({ type: "ok", text: reject ? "Referral claim rejected." : "Referral verified against employee directory." });
      setVerifyTarget(null);
      setPickedEmpId("");
      setVerifyNote("");
      await load();
    } catch (err) {
      setMsg({ type: "error", text: err.response?.data?.message || "Could not update verification." });
    } finally {
      setBusy(false);
    }
  };

  const submitReward = async (e) => {
    e.preventDefault();
    if (!rewardTarget) return;
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      await companyApi.post(`/company/hiring/referrals/${rewardTarget.applicationId}/reward`, {
        status: rewardStatus,
        note: rewardNote.trim(),
      });
      setMsg({ type: "ok", text: `Reward status updated to ${rewardStatus}.` });
      setRewardTarget(null);
      setRewardNote("");
      await load();
    } catch (err) {
      setMsg({ type: "error", text: err.response?.data?.message || "Could not update reward status." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 14 }}>
      {msg.text && (
        <div
          role="status"
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 700,
            background: msg.type === "error" ? "#FEF2F2" : "#F0FDF4",
            border: `1px solid ${msg.type === "error" ? "#FECACA" : "#BBF7D0"}`,
            color: msg.type === "error" ? "#B91C1C" : "#15803D",
          }}
        >
          {msg.text}
        </div>
      )}

      <Card
        title={`Employee Referrals (${total})`}
        right={(
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ fontSize: 11.5, color: "#64748B" }}>Reward eligibility wait: <b>{waitDays} days</b></span>
            <Btn small kind="navy" onClick={exportCsv}>
              <Icon n="download" size={14} /> Export CSV
            </Btn>
          </div>
        )}
      >
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {REFERRAL_SOURCES.map((s) => (
            <Pill key={s.key} bg="#F1F5F9" color="var(--t-ink, #0F172A)">
              {s.label}: <b>{sourceCounts[s.key] || 0}</b>
            </Pill>
          ))}
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
          <input
            value={empFilter}
            onChange={(e) => { setEmpFilter(e.target.value); setPage(1); }}
            placeholder="Filter by referrer name or ID"
            style={{ ...inputStyle, minWidth: 210 }}
          />
          <select value={sourceFilter} onChange={(e) => { setSourceFilter(e.target.value); setPage(1); }} style={inputStyle}>
            <option value="">All referral sources</option>
            {REFERRAL_SOURCES.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} style={inputStyle}>
            <option value="">All referral statuses</option>
            <option value="submitted">Submitted</option>
            <option value="hired">Hired</option>
            <option value="joined">Joined</option>
            <option value="rejected">Rejected</option>
            <option value="withdrawn">Withdrawn</option>
          </select>
          <select value={verifiedFilter} onChange={(e) => { setVerifiedFilter(e.target.value); setPage(1); }} style={inputStyle}>
            <option value="">All verification</option>
            <option value="true">Verified</option>
            <option value="false">Unverified</option>
          </select>
          <select value={jobFilter} onChange={(e) => { setJobFilter(e.target.value); setPage(1); }} style={inputStyle}>
            <option value="">All jobs</option>
            {jobs.map((j) => (
              <option key={j.jobId} value={j.jobId}>{j.title}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <div style={{ color: "#64748B", fontSize: 13 }}>Loading referrals…</div>
        ) : (
          <Table head={["CANDIDATE", "JOB", "REFERRER", "VERIFIED", "REFERRAL STATUS", "REWARD STATUS", "ACTIONS"]} empty="No employee referrals match these filters yet.">
            {items.map((item) => {
              const r = item.referral;
              const rw = r.reward || {};
              const [rLbl, rBg, rFg] = REF_STATUS_PILL[r.status] || REF_STATUS_PILL.submitted;
              const [rwLbl, rwBg, rwFg] = REWARD_PILL[rw.status] || REWARD_PILL.none;
              return (
                <tr key={item.applicationId}>
                  <td style={td}>
                    <strong>{item.candidateName}</strong>
                    <div style={{ fontSize: 11, color: "#64748B" }}>{item.candidateCode ? `${item.candidateCode} · ` : ""}{item.candidateEmail}</div>
                  </td>
                  <td style={td}>{item.jobTitle}</td>
                  <td style={td}>
                    <strong>{r.employeeName || "—"}</strong>
                    <div style={{ fontSize: 11, color: "#64748B" }}>
                      {r.sourceLabel ? `${r.sourceLabel} · ` : ""}ID: {r.employeeId}{r.relationship ? ` · ${r.relationship}` : ""}
                    </div>
                  </td>
                  <td style={td}>
                    {r.verified
                      ? <Pill bg="#DCFCE7" color="#166534">Verified</Pill>
                      : <Pill bg="#FEF3C7" color="#92400E">Unverified</Pill>}
                  </td>
                  <td style={td}>
                    <Pill bg={rBg} color={rFg}>{rLbl}</Pill>
                    {r.joinedAt && <div style={{ fontSize: 10.5, color: "#64748B", marginTop: 3 }}>Joined {fmtDay(r.joinedAt)}</div>}
                  </td>
                  <td style={td}>
                    <Pill bg={rwBg} color={rwFg}>{rwLbl}</Pill>
                    {rw.eligibleOn && rw.status === "none" && <div style={{ fontSize: 10.5, color: "#64748B", marginTop: 3 }}>Eligible {fmtDay(rw.eligibleOn)}</div>}
                    {rw.note && <div style={{ fontSize: 10.5, color: "#475569", marginTop: 2 }}>{rw.note}</div>}
                  </td>
                  <td style={td}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {!r.verified && r.status !== "rejected" && (
                        <Btn
                          small
                          kind="gold"
                          disabled={busy}
                          onClick={() => { setVerifyTarget(item); setPickedEmpId(""); setVerifyNote(""); }}
                        >
                          Verify / Reject
                        </Btn>
                      )}
                      {r.verified && (
                        <Btn
                          small
                          kind="ghost"
                          disabled={busy}
                          onClick={() => {
                            setRewardTarget(item);
                            setRewardStatus(rw.status === "eligible" ? "paid" : (rw.status || "eligible"));
                            setRewardNote(rw.note || "");
                          }}
                        >
                          Reward
                        </Btn>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}

        {pages > 1 && (
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, alignItems: "center", marginTop: 12, fontSize: 12.5 }}>
            <Btn small kind="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Btn>
            <span>Page {page} of {pages}</span>
            <Btn small kind="ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Btn>
          </div>
        )}
      </Card>

      {verifyTarget && (
        <Modal title={`Review Referral · ${verifyTarget.candidateName}`} onClose={() => setVerifyTarget(null)} width={520}>
          <div style={{ fontSize: 13, marginBottom: 12, color: "#334155" }}>
            Claimed Employee ID: <strong>{verifyTarget.referral.employeeId}</strong> · Name: <strong>{verifyTarget.referral.employeeName || "—"}</strong>
          </div>
          <Field label="MATCH WITH EMPLOYEE DIRECTORY">
            <select value={pickedEmpId} onChange={(e) => setPickedEmpId(e.target.value)} style={{ ...inputStyle, width: "100%" }}>
              <option value="">Select matching active employee…</option>
              {employees.map((e) => (
                <option key={e._id} value={e._id}>{e.name} ({e.employeeId}){e.department ? ` · ${e.department}` : ""}</option>
              ))}
            </select>
          </Field>
          <Field label="NOTE (IF REJECTING)" style={{ marginTop: 10 }}>
            <input value={verifyNote} onChange={(e) => setVerifyNote(e.target.value)} placeholder="Optional note for audit trail" style={{ ...inputStyle, width: "100%" }} />
          </Field>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 16 }}>
            <Btn small kind="red" disabled={busy} onClick={() => submitVerify(true)}>Reject Claim</Btn>
            <div style={{ display: "flex", gap: 8 }}>
              <Btn small kind="ghost" disabled={busy} onClick={() => setVerifyTarget(null)}>Cancel</Btn>
              <Btn small kind="green" disabled={busy || !pickedEmpId} onClick={() => submitVerify(false)}>Verify Referral</Btn>
            </div>
          </div>
        </Modal>
      )}

      {rewardTarget && (
        <Modal title={`Referral Reward · ${rewardTarget.referral.employeeName}`} onClose={() => setRewardTarget(null)} width={480}>
          <form onSubmit={submitReward} style={{ display: "grid", gap: 12 }}>
            <div style={{ fontSize: 12.5, color: "#475569" }}>
              Candidate: <strong>{rewardTarget.candidateName}</strong> · Role: <strong>{rewardTarget.jobTitle}</strong>
            </div>
            <Field label="REWARD STATUS">
              <select value={rewardStatus} onChange={(e) => setRewardStatus(e.target.value)} style={{ ...inputStyle, width: "100%" }}>
                <option value="none">None</option>
                <option value="eligible">Eligible</option>
                <option value="paid">Paid</option>
              </select>
            </Field>
            <Field label="NOTE / PAYOUT REFERENCE">
              <textarea rows={2} value={rewardNote} onChange={(e) => setRewardNote(e.target.value)} placeholder="e.g. Q4 payroll batch #12" style={{ ...inputStyle, width: "100%" }} />
            </Field>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Btn small kind="ghost" disabled={busy} onClick={() => setRewardTarget(null)}>Cancel</Btn>
              <Btn type="submit" small kind="gold" disabled={busy}>Save Reward Status</Btn>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
