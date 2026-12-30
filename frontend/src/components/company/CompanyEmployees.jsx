import React, { useCallback, useEffect, useRef, useState } from "react";
import companyApi from "../../api/companyClient";
import { Card, Btn, Pill, Modal, Table, Field, td, inputStyle } from "../hiring/hiringUi.jsx";
import Icon from "../Icon.jsx";

const reqStar = <span style={{ color: "#DC2626", marginLeft: 3 }}>*</span>;

export default function CompanyEmployees() {
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Add employee form
  const [form, setForm] = useState({ employeeId: "", name: "", email: "", department: "" });
  // Edit modal
  const [editing, setEditing] = useState(null);
  // CSV import
  const csvRef = useRef(null);
  const [csvFile, setCsvFile] = useState(null);
  const [importSummary, setImportSummary] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await companyApi.get("/company/employees");
      setEmployees(res.data?.employees || []);
    } catch (err) {
      setMsg({ type: "error", text: err.response?.data?.message || "Could not load employee directory." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    setMsg({ type: "", text: "" });
    if (!form.employeeId.trim() || !form.name.trim()) {
      setMsg({ type: "error", text: "Employee ID and Name are required." });
      return;
    }
    setBusy(true);
    try {
      await companyApi.post("/company/employees", {
        employeeId: form.employeeId.trim(),
        name: form.name.trim(),
        email: form.email.trim(),
        department: form.department.trim(),
      });
      setForm({ employeeId: "", name: "", email: "", department: "" });
      setMsg({ type: "ok", text: "Employee added to directory." });
      await load();
    } catch (err) {
      setMsg({ type: "error", text: err.response?.data?.message || "Could not add employee." });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editing) return;
    if (!String(editing.employeeId || "").trim() || !String(editing.name || "").trim()) {
      setMsg({ type: "error", text: "Employee ID and Name cannot be blank." });
      return;
    }
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      await companyApi.put(`/company/employees/${editing._id}`, {
        employeeId: editing.employeeId.trim(),
        name: editing.name.trim(),
        email: (editing.email || "").trim(),
        department: (editing.department || "").trim(),
        active: editing.active !== false,
      });
      setEditing(null);
      setMsg({ type: "ok", text: "Employee updated." });
      await load();
    } catch (err) {
      setMsg({ type: "error", text: err.response?.data?.message || "Could not update employee." });
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (emp) => {
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      if (emp.active !== false) {
        await companyApi.delete(`/company/employees/${emp._id}`);
        setMsg({ type: "ok", text: `${emp.name} deactivated.` });
      } else {
        await companyApi.put(`/company/employees/${emp._id}`, { active: true });
        setMsg({ type: "ok", text: `${emp.name} reactivated.` });
      }
      await load();
    } catch (err) {
      setMsg({ type: "error", text: err.response?.data?.message || "Could not update employee status." });
    } finally {
      setBusy(false);
    }
  };

  const handleCsvImport = async () => {
    if (!csvFile) return;
    setBusy(true);
    setMsg({ type: "", text: "" });
    setImportSummary(null);
    try {
      const fd = new FormData();
      fd.append("doc", csvFile);
      const res = await companyApi.post("/company/employees/import", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setImportSummary(res.data);
      setCsvFile(null);
      if (csvRef.current) csvRef.current.value = "";
      setMsg({ type: "ok", text: `CSV processed: ${res.data.created} created, ${res.data.skipped} skipped.` });
      await load();
    } catch (err) {
      setMsg({ type: "error", text: err.response?.data?.message || "Could not import CSV." });
    } finally {
      setBusy(false);
    }
  };

  const downloadSampleCsv = () => {
    const csv = "employeeId,name,email,department\r\nEMP101,Kavya Nair,kavya@company.com,Medical Coding\r\nEMP102,Rohan Verma,rohan@company.com,Medical Billing\r\n";
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Talentera-employees-sample.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const filtered = employees.filter((emp) => {
    if (statusFilter === "active" && emp.active === false) return false;
    if (statusFilter === "inactive" && emp.active !== false) return false;
    const needle = q.trim().toLowerCase();
    if (needle && !`${emp.employeeId} ${emp.name} ${emp.email} ${emp.department}`.toLowerCase().includes(needle)) return false;
    return true;
  });

  return (
    <div style={{ display: "grid", gap: 16 }}>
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

      <Card title="Add Employee">
        <form onSubmit={handleAdd} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, alignItems: "end" }}>
          <Field label={<>EMPLOYEE ID{reqStar}</>}>
            <input value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} placeholder="e.g. EMP101" style={{ ...inputStyle, width: "100%" }} />
          </Field>
          <Field label={<>NAME{reqStar}</>}>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Full name" style={{ ...inputStyle, width: "100%" }} />
          </Field>
          <Field label="WORK EMAIL">
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@company.com" style={{ ...inputStyle, width: "100%" }} />
          </Field>
          <Field label="DEPARTMENT">
            <input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} placeholder="e.g. Medical Coding" style={{ ...inputStyle, width: "100%" }} />
          </Field>
          <div>
            <Btn type="submit" kind="gold" disabled={busy}>
              <Icon n="plus" size={14} /> Add Employee
            </Btn>
          </div>
        </form>
      </Card>

      <Card
        title="Bulk CSV Import"
        right={<Btn small kind="ghost" onClick={downloadSampleCsv}>Download Sample CSV</Btn>}
      >
        <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 10 }}>
          Upload a CSV with columns: <code>employeeId,name,email,department</code>. Duplicate Employee IDs are skipped automatically.
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <input ref={csvRef} type="file" accept=".csv" onChange={(e) => setCsvFile(e.target.files?.[0] || null)} style={{ display: "none" }} />
          <Btn small kind="ghost" onClick={() => csvRef.current?.click()}>
            <Icon n="upload" size={14} /> Upload CSV File
          </Btn>
          <span style={{ fontSize: 12.5, color: csvFile ? "var(--t-ink, #0F172A)" : "#64748B", fontWeight: csvFile ? 600 : 400 }}>
            {csvFile ? csvFile.name : "No CSV selected"}
          </span>
          <Btn small kind="navy" disabled={busy || !csvFile} onClick={handleCsvImport}>
            {busy ? "Importing…" : "Import Employees"}
          </Btn>
        </div>

        {importSummary && (
          <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: "var(--t-tint, #F8FAFC)", border: "1px solid var(--t-line, #E2E8F0)", fontSize: 12.5 }}>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: importSummary.errors?.length ? 8 : 0 }}>
              <Pill bg="#DCFCE7" color="#166534">Created: {importSummary.created}</Pill>
              <Pill bg="#FEF3C7" color="#92400E">Skipped (duplicates): {importSummary.skipped}</Pill>
              <Pill bg="#FEE2E2" color="#B91C1C">Errors: {importSummary.errors?.length || 0}</Pill>
            </div>
            {(importSummary.errors || []).length > 0 && (
              <ul style={{ margin: "6px 0 0", paddingLeft: 18, color: "#B91C1C" }}>
                {importSummary.errors.map((er, i) => (
                  <li key={i}>Row {er.row || "?"}{er.employeeId ? ` (${er.employeeId})` : ""}: {er.reason}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>

      <Card title={`Employee Directory (${filtered.length})`}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search ID, name, email, department"
            style={{ ...inputStyle, minWidth: 240 }}
          />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={inputStyle}>
            <option value="all">All statuses</option>
            <option value="active">Active only</option>
            <option value="inactive">Deactivated only</option>
          </select>
        </div>

        {loading ? (
          <div style={{ color: "#64748B", fontSize: 13 }}>Loading employees…</div>
        ) : (
          <Table head={["EMPLOYEE ID", "NAME", "WORK EMAIL", "DEPARTMENT", "STATUS", "ACTIONS"]} empty="No employees in directory yet.">
            {filtered.map((emp) => (
              <tr key={emp._id}>
                <td style={td}><strong>{emp.employeeId}</strong></td>
                <td style={td}>{emp.name}</td>
                <td style={td}>{emp.email || <span style={{ color: "#94A3B8" }}>—</span>}</td>
                <td style={td}>{emp.department || <span style={{ color: "#94A3B8" }}>—</span>}</td>
                <td style={td}>
                  {emp.active !== false
                    ? <Pill bg="#DCFCE7" color="#166534">Active</Pill>
                    : <Pill bg="#F1F5F9" color="#475569">Deactivated</Pill>}
                </td>
                <td style={td}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <Btn small kind="ghost" disabled={busy} onClick={() => setEditing({ ...emp })}>Edit</Btn>
                    <Btn small kind={emp.active !== false ? "red" : "green"} disabled={busy} onClick={() => toggleActive(emp)}>
                      {emp.active !== false ? "Deactivate" : "Activate"}
                    </Btn>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {editing && (
        <Modal title={`Edit Employee · ${editing.employeeId}`} onClose={() => setEditing(null)} width={520}>
          <form onSubmit={handleSaveEdit} style={{ display: "grid", gap: 12 }}>
            <Field label={<>EMPLOYEE ID{reqStar}</>}>
              <input value={editing.employeeId} onChange={(e) => setEditing({ ...editing, employeeId: e.target.value })} style={{ ...inputStyle, width: "100%" }} />
            </Field>
            <Field label={<>NAME{reqStar}</>}>
              <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} style={{ ...inputStyle, width: "100%" }} />
            </Field>
            <Field label="WORK EMAIL">
              <input type="email" value={editing.email || ""} onChange={(e) => setEditing({ ...editing, email: e.target.value })} style={{ ...inputStyle, width: "100%" }} />
            </Field>
            <Field label="DEPARTMENT">
              <input value={editing.department || ""} onChange={(e) => setEditing({ ...editing, department: e.target.value })} style={{ ...inputStyle, width: "100%" }} />
            </Field>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <Btn small kind="ghost" disabled={busy} onClick={() => setEditing(null)}>Cancel</Btn>
              <Btn type="submit" small kind="gold" disabled={busy}>Save Changes</Btn>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
