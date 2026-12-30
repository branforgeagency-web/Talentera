import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import companyApi from "../api/companyClient";
import { useCompanyAuth } from "../context/CompanyAuthContext.jsx";

export default function CompanyActivate() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setCompany } = useCompanyAuth();
  const token = searchParams.get("token") || "";

  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [confirmDetails, setConfirmDetails] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      setError("Activation token is missing from the link.");
      setLoading(false);
      return;
    }
    companyApi
      .get(`/company/auth/activate/info?token=${encodeURIComponent(token)}`)
      .then((res) => setInfo(res.data?.company || null))
      .catch((err) => setError(err.response?.data?.message || "This activation link is invalid or expired."))
      .finally(() => setLoading(false));
  }, [token]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await companyApi.post("/company/auth/activate", { token, password, confirmDetails });
      localStorage.setItem("talentera_company_token", res.data.token);
      if (setCompany) setCompany(res.data.company);
      navigate(res.data.company?.profileDraft?.status === "sent" ? "/companies/review" : "/companies/dashboard", { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || "Could not activate account.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "linear-gradient(135deg, #0F1B3D 0%, #1E3A5F 100%)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#fff", borderRadius: 18, width: "100%", maxWidth: 480, padding: 32, boxShadow: "0 24px 60px rgba(0,0,0,0.3)" }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: "#D97706", letterSpacing: "0.08em", textTransform: "uppercase" }}>
          Talentera Company Activation
        </div>
        <h1 style={{ margin: "6px 0 4px", fontSize: 24, fontWeight: 900, color: "#0F1B3D" }}>Activate Your Account</h1>
        <p style={{ margin: "0 0 20px", fontSize: 13.5, color: "#64748B", lineHeight: 1.5 }}>
          Set your Admin password (Founder / MD / Chairman login) to access your pre-filled Talentera Company Dashboard.
        </p>

        {loading && <div style={{ padding: 24, textAlign: "center", color: "#64748B", fontWeight: 600 }}>Verifying your activation link…</div>}

        {!loading && error && !info && (
          <div>
            <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", padding: 14, borderRadius: 10, fontSize: 13.5, fontWeight: 600, marginBottom: 16 }}>
              {error}
            </div>
            <Link to="/companies/register?tab=login" style={{ display: "inline-block", fontSize: 13, fontWeight: 700, color: "#0F1B3D" }}>
              ← Go to Company Login
            </Link>
          </div>
        )}

        {!loading && info && (
          <form onSubmit={handleSubmit}>
            <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 12, padding: 14, marginBottom: 18 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#64748B", textTransform: "uppercase", marginBottom: 6 }}>Pre-filled Company Details</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: "#0F1B3D" }}>{info.companyName}</div>
              <div style={{ fontSize: 13, color: "#334155", marginTop: 2 }}>{info.email}</div>
              {(info.contactName || info.hq || info.gstin) && (
                <div style={{ fontSize: 12, color: "#64748B", marginTop: 4 }}>
                  {[info.contactName, info.hq, info.gstin ? `GSTIN: ${info.gstin}` : ""].filter(Boolean).join(" · ")}
                </div>
              )}
              {info.branchName && (
                <div style={{ fontSize: 12, color: "#0284C7", fontWeight: 700, marginTop: 4 }}>
                  Branch: {info.branchName}
                </div>
              )}
            </div>

            {error && (
              <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", padding: "10px 12px", borderRadius: 8, fontSize: 12.5, fontWeight: 600, marginBottom: 12 }}>
                {error}
              </div>
            )}

            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 12.5, fontWeight: 700, color: "#334155" }}>Create Admin Password *</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                style={{ width: "100%", padding: "11px 12px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4, fontSize: 14 }}
              />
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 12.5, fontWeight: 700, color: "#334155" }}>Confirm Password *</label>
              <input
                type="password"
                required
                minLength={6}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Re-enter password"
                style={{ width: "100%", padding: "11px 12px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4, fontSize: 14 }}
              />
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#334155", marginBottom: 18, cursor: "pointer" }}>
              <input type="checkbox" checked={confirmDetails} onChange={(e) => setConfirmDetails(e.target.checked)} />
              <span>I confirm the pre-filled company details above are accurate.</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              style={{ width: "100%", padding: "12px 18px", borderRadius: 10, border: "none", background: "#0F1B3D", color: "#fff", fontWeight: 800, fontSize: 14.5, cursor: "pointer" }}
            >
              {submitting ? "Activating…" : "Activate & Enter Dashboard →"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
