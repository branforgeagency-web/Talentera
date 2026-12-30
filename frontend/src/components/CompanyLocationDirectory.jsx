import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";

export default function CompanyLocationDirectory() {
  const [companies, setCompanies] = useState([]);
  const [facets, setFacets] = useState({ cities: [], states: [] });
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams();
    if (city) params.set("city", city);
    if (state) params.set("state", state);
    if (q.trim()) params.set("q", q.trim());
    setLoading(true);
    fetch(`/api/public/companies?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        setCompanies(data.companies || []);
        if (data.facets) setFacets(data.facets);
      })
      .catch(() => setCompanies([]))
      .finally(() => setLoading(false));
  }, [city, state, q]);

  return (
    <div style={{ minHeight: "100vh", background: "#F8FAFC", padding: "40px 20px 80px" }}>
      <div style={{ maxWidth: 1120, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 24 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#D97706", letterSpacing: "0.08em", textTransform: "uppercase" }}>
              Verified Healthcare RCM Employers
            </div>
            <h1 style={{ margin: "4px 0 6px", fontSize: 30, fontWeight: 900, color: "#0F1B3D" }}>
              Companies by Location
            </h1>
            <p style={{ margin: 0, color: "#64748B", fontSize: 14.5 }}>
              Browse verified hiring companies across cities, states, and branches on Talentera.
            </p>
          </div>
          <Link to="/jobs" style={{ padding: "10px 18px", borderRadius: 8, background: "#0F1B3D", color: "#fff", textDecoration: "none", fontWeight: 800, fontSize: 13 }}>
            Browse Open Jobs →
          </Link>
        </div>

        {/* Filters */}
        <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 12, marginBottom: 22 }}>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search company name, city, or specialty…"
            style={{ padding: "11px 14px", borderRadius: 10, border: "1.5px solid #CBD5E1", background: "#fff", fontSize: 14 }}
          />
          <select value={state} onChange={(e) => setState(e.target.value)} style={{ padding: "11px 14px", borderRadius: 10, border: "1.5px solid #CBD5E1", background: "#fff", fontSize: 14 }}>
            <option value="">All States</option>
            {facets.states.map((st) => <option key={st} value={st}>{st}</option>)}
          </select>
          <select value={city} onChange={(e) => setCity(e.target.value)} style={{ padding: "11px 14px", borderRadius: 10, border: "1.5px solid #CBD5E1", background: "#fff", fontSize: 14 }}>
            <option value="">All Cities</option>
            {facets.cities.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        {loading ? (
          <div style={{ padding: 40, textAlign: "center", color: "#64748B", fontWeight: 600 }}>Loading verified companies…</div>
        ) : companies.length === 0 ? (
          <div style={{ padding: 40, textAlign: "center", color: "#64748B", background: "#fff", borderRadius: 14, border: "1px dashed #CBD5E1" }}>
            No verified companies matched these location filters.
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 16 }}>
            {companies.map((c) => (
              <div key={c.id} style={{ background: "#fff", border: "1px solid #E2E8F0", borderRadius: 14, padding: 20, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  {c.logo ? (
                    <img src={c.logo} alt="" style={{ width: 44, height: 44, borderRadius: 10, objectFit: "contain", border: "1px solid #E2E8F0", background: "#fff" }} />
                  ) : (
                    <div style={{ width: 44, height: 44, borderRadius: 10, background: "#0F1B3D", color: "#F5B41A", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 18 }}>
                      {(c.companyName || "C")[0].toUpperCase()}
                    </div>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 15.5, fontWeight: 800, color: "#0F1B3D" }}>{c.companyName}</div>
                    <div style={{ fontSize: 12, color: "#059669", fontWeight: 700 }}>{c.verified ? "✓ Verified Employer" : "Partner Company"}</div>
                  </div>
                </div>
                <div style={{ fontSize: 12.5, color: "#475569" }}>
                  <strong>Locations:</strong> {c.locations.length ? c.locations.join(", ") : "India"}
                  {c.state ? ` · ${c.state}` : ""}
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "auto", paddingTop: 8, borderTop: "1px solid #F1F5F9" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: c.activeJobsCount > 0 ? "#0284C7" : "#64748B" }}>
                    {c.activeJobsCount} active opening{c.activeJobsCount === 1 ? "" : "s"}
                  </span>
                  <Link to="/jobs" style={{ fontSize: 12.5, fontWeight: 800, color: "#0F1B3D", textDecoration: "none" }}>
                    View Jobs →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
