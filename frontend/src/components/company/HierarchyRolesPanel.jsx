import React, { useEffect, useMemo, useState } from "react";
import companyApi from "../../api/companyClient";
import { useToast } from "../Toast.jsx";

const DEPT_LABELS = {
  management: "Management / Admin",
  training_hiring: "Training Manager (Specialty Hiring)",
  technical: "Technical Department",
  finance: "Finance / Billing Department",
  hiring: "Hiring / Recruiting",
  hr: "HR Department",
  panel: "Interview Panel",
  custom: "Custom Department",
};

function OrgNode({ node, allMembers, depth = 0 }) {
  const children = allMembers.filter((m) => String(m.reportsToUserId || "") === String(node._id));
  return (
    <div style={{ marginLeft: depth > 0 ? 28 : 0, marginTop: 10 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "10px 14px",
          background: "#fff",
          border: "1px solid var(--t-line, #E2E8F0)",
          borderLeft: `4px solid ${node.roleColor || "var(--t-ink, #0F1B3D)"}`,
          borderRadius: 10,
          boxShadow: "0 1px 2px rgba(15,27,61,0.04)",
          opacity: node.active === false ? 0.6 : 1,
        }}
      >
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: "50%",
            background: node.roleColor || "var(--t-ink, #0F1B3D)",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: 800,
            fontSize: 13,
            flexShrink: 0,
          }}
        >
          {(node.name || "?").slice(0, 1).toUpperCase()}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontWeight: 800, color: "var(--t-ink, #0F1B3D)", fontSize: 13.5 }}>{node.name}</span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: 999,
                background: "#F1F5F9",
                color: node.roleColor || "#334155",
              }}
            >
              {node.roleLabel}
            </span>
            <span style={{ fontSize: 11, color: "#64748B", fontWeight: 600 }}>
              {node.branch}
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
            {node.email}
            {node.designation ? ` · ${node.designation}` : ""}
          </div>
        </div>
      </div>
      {children.length > 0 && (
        <div style={{ borderLeft: "2px dashed #CBD5E1", marginLeft: 16, paddingLeft: 4 }}>
          {children.map((ch) => (
            <OrgNode key={ch._id} node={ch} allMembers={allMembers} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function HierarchyRolesPanel() {
  const toast = useToast();
  const [subTab, setSubTab] = useState("tree"); // "tree" | "roles"
  const [loading, setLoading] = useState(true);
  const [hierarchy, setHierarchy] = useState({ rootAdmin: null, roles: [], members: [], branches: [], seatLimits: {} });
  const [permissionsCatalog, setPermissionsCatalog] = useState([]);

  // Role modal state
  const [editingRole, setEditingRole] = useState(null); // null | "new" | roleObj
  const [roleForm, setRoleForm] = useState({
    name: "",
    department: "custom",
    scope: "branch",
    description: "",
    color: "var(--t-ink, #0F1B3D)",
    permissions: [],
  });
  const [savingRole, setSavingRole] = useState(false);

  // Assignment modal state
  const [assignMember, setAssignMember] = useState(null);
  const [assignForm, setAssignForm] = useState({ customRoleId: "", reportsToUserId: "", branch: "", branchScope: "branch" });
  const [savingAssign, setSavingAssign] = useState(false);

  async function loadAll() {
    setLoading(true);
    try {
      const [hRes, pRes] = await Promise.all([
        companyApi.get("/company/roles/hierarchy"),
        companyApi.get("/company/roles/permissions"),
      ]);
      setHierarchy(hRes.data || { rootAdmin: null, roles: [], members: [], branches: [], seatLimits: {} });
      setPermissionsCatalog(pRes.data?.permissions || []);
    } catch (err) {
      toast(err.response?.data?.message || "Could not load hierarchy & roles.", "!");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const groupedPermissions = useMemo(() => {
    const groups = {};
    permissionsCatalog.forEach((p) => {
      if (!groups[p.group]) groups[p.group] = [];
      groups[p.group].push(p);
    });
    return groups;
  }, [permissionsCatalog]);

  const topLevelMembers = useMemo(
    () => (hierarchy.members || []).filter((m) => !m.reportsToUserId || !(hierarchy.members || []).some((x) => String(x._id) === String(m.reportsToUserId))),
    [hierarchy.members]
  );

  function openNewRole() {
    setRoleForm({ name: "", department: "custom", scope: "branch", description: "", color: "#0284C7", permissions: ["jobs.view", "applicants.view"] });
    setEditingRole("new");
  }

  function openEditRole(r) {
    setRoleForm({
      name: r.name,
      department: r.department || "custom",
      scope: r.scope || "branch",
      description: r.description || "",
      color: r.color || "var(--t-ink, #0F1B3D)",
      permissions: Array.isArray(r.permissions) ? r.permissions : [],
    });
    setEditingRole(r);
  }

  function togglePerm(key) {
    setRoleForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(key) ? prev.permissions.filter((p) => p !== key) : [...prev.permissions, key],
    }));
  }

  async function saveRole(e) {
    e.preventDefault();
    setSavingRole(true);
    try {
      if (editingRole === "new") {
        await companyApi.post("/company/roles", roleForm);
        toast("Custom role created.", "✓");
      } else {
        await companyApi.put(`/company/roles/${editingRole._id}`, roleForm);
        toast("Role updated.", "✓");
      }
      setEditingRole(null);
      await loadAll();
    } catch (err) {
      toast(err.response?.data?.message || "Could not save role.", "!");
    } finally {
      setSavingRole(false);
    }
  }

  async function deleteRole(r) {
    if (!window.confirm(`Delete custom role "${r.name}"?`)) return;
    try {
      await companyApi.delete(`/company/roles/${r._id}`);
      toast("Role deleted.", "✓");
      await loadAll();
    } catch (err) {
      toast(err.response?.data?.message || "Could not delete role.", "!");
    }
  }

  function openAssign(m) {
    setAssignMember(m);
    setAssignForm({
      customRoleId: m.customRoleId || "",
      reportsToUserId: m.reportsToUserId || "",
      branch: m.branch || "Head Office",
      branchScope: m.branchScope || "branch",
    });
  }

  async function saveAssign(e) {
    e.preventDefault();
    if (!assignMember) return;
    setSavingAssign(true);
    try {
      await companyApi.put(`/company/roles/users/${assignMember._id}/assignment`, assignForm);
      toast("Reporting line & role updated.", "✓");
      setAssignMember(null);
      await loadAll();
    } catch (err) {
      toast(err.response?.data?.message || "Could not update assignment.", "!");
    } finally {
      setSavingAssign(false);
    }
  }

  if (loading) {
    return <div style={{ padding: 30, color: "#64748B", fontWeight: 600 }}>Loading organization hierarchy & roles…</div>;
  }

  return (
    <div style={{ marginTop: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 8 }}>
          {[
            ["tree", "Org Hierarchy Tree"],
            ["roles", `Custom Roles & Permissions (${hierarchy.roles.length})`],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubTab(k)}
              style={{
                padding: "8px 16px",
                borderRadius: 999,
                border: subTab === k ? "1.5px solid #0F1B3D" : "1.5px solid #CBD5E1",
                background: subTab === k ? "var(--t-ink, #0F1B3D)" : "#fff",
                color: subTab === k ? "#fff" : "#334155",
                fontWeight: 700,
                fontSize: 12.5,
                cursor: "pointer",
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {subTab === "roles" && (
          <button
            type="button"
            onClick={openNewRole}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              border: "none",
              background: "#D97706",
              color: "#fff",
              fontWeight: 800,
              fontSize: 12.5,
              cursor: "pointer",
            }}
          >
            + Create Custom Role
          </button>
        )}
      </div>

      {subTab === "tree" && (
        <div style={{ background: "var(--t-tint, #F8FAFC)", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 14, padding: 18 }}>
          <div
            style={{
              padding: "14px 18px",
              borderRadius: 12,
              background: "linear-gradient(135deg, #0F1B3D 0%, #1E3A5F 100%)",
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: "0.08em", color: "#FBBF24", textTransform: "uppercase" }}>
                Root Admin · Full Access
              </div>
              <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>
                {hierarchy.rootAdmin?.name || "Company Admin"} — {hierarchy.rootAdmin?.companyName}
              </div>
              <div style={{ fontSize: 12, color: "#CBD5E1" }}>{hierarchy.rootAdmin?.email}</div>
            </div>
            <div style={{ fontSize: 11.5, background: "rgba(255,255,255,0.12)", padding: "6px 12px", borderRadius: 999, fontWeight: 700 }}>
              {hierarchy.members.length} Sub-Login(s)
              {hierarchy.seatLimits?.totalUsers > 0 ? ` / ${hierarchy.seatLimits.totalUsers} Seats` : ""}
            </div>
          </div>

          {topLevelMembers.length === 0 ? (
            <div style={{ padding: 24, textAlign: "center", color: "#64748B", fontSize: 13 }}>
              No sub-admins or department logins created yet. Use <strong>Add Team Login</strong> above to add your Training Manager, Technical Team, Finance Dept, or Branch MDs.
            </div>
          ) : (
            <div style={{ borderLeft: "2px dashed #CBD5E1", marginLeft: 18, paddingLeft: 12, marginTop: 8 }}>
              {topLevelMembers.map((m) => (
                <div key={m._id} style={{ position: "relative" }}>
                  <OrgNode node={m} allMembers={hierarchy.members} />
                  <div style={{ marginTop: 4, textAlign: "right" }}>
                    <button
                      type="button"
                      onClick={() => openAssign(m)}
                      style={{ fontSize: 11.5, fontWeight: 700, color: "#0284C7", background: "none", border: "none", cursor: "pointer" }}
                    >
                      Edit Role / Reporting Line →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {hierarchy.members.length > 0 && (
            <div style={{ marginTop: 20, borderTop: "1px solid var(--t-line, #E2E8F0)", paddingTop: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#475569", marginBottom: 8 }}>
                Quick Reassign Reporting Line & Role
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {hierarchy.members.map((m) => (
                  <button
                    key={m._id}
                    type="button"
                    onClick={() => openAssign(m)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 8,
                      border: "1px solid #CBD5E1",
                      background: "#fff",
                      fontSize: 12,
                      fontWeight: 700,
                      color: "var(--t-ink, #0F1B3D)",
                      cursor: "pointer",
                    }}
                  >
                    {m.name} · <span style={{ color: "#64748B", fontWeight: 600 }}>{m.roleLabel}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === "roles" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 14 }}>
          {hierarchy.roles.map((r) => (
            <div
              key={r._id}
              style={{
                background: "#fff",
                border: "1px solid var(--t-line, #E2E8F0)",
                borderTop: `4px solid ${r.color || "var(--t-ink, #0F1B3D)"}`,
                borderRadius: 12,
                padding: 16,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 14.5, fontWeight: 800, color: "var(--t-ink, #0F1B3D)" }}>{r.name}</div>
                  <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
                    {DEPT_LABELS[r.department] || r.department}
                  </div>
                </div>
                {r.isSystem && (
                  <span style={{ fontSize: 10, fontWeight: 800, background: "#FEF3C7", color: "#B45309", padding: "3px 8px", borderRadius: 999 }}>
                    LOCKED
                  </span>
                )}
              </div>
              {r.description && <div style={{ fontSize: 12.5, color: "#475569", lineHeight: 1.45 }}>{r.description}</div>}
              <div style={{ fontSize: 11.5, color: "var(--t-ink, #0F1B3D)", fontWeight: 700, marginTop: 4 }}>
                {(r.permissions || []).length} permission(s) enabled
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: "auto", paddingTop: 8 }}>
                <button
                  type="button"
                  onClick={() => openEditRole(r)}
                  style={{ flex: 1, padding: "7px 10px", borderRadius: 7, border: "1px solid #CBD5E1", background: "var(--t-tint, #F8FAFC)", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
                >
                  Edit Permissions
                </button>
                {!r.isSystem && (
                  <button
                    type="button"
                    onClick={() => deleteRole(r)}
                    style={{ padding: "7px 10px", borderRadius: 7, border: "1px solid #FECACA", background: "#FEF2F2", color: "#B91C1C", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Role Create/Edit Modal */}
      {editingRole && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(15,27,61,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999, padding: 16 }}>
          <form
            onSubmit={saveRole}
            style={{ background: "#fff", borderRadius: 14, width: "100%", maxWidth: 640, maxHeight: "90vh", overflowY: "auto", padding: 24 }}
          >
            <h3 style={{ margin: "0 0 14px", fontSize: 18, fontWeight: 800, color: "var(--t-ink, #0F1B3D)" }}>
              {editingRole === "new" ? "Create Custom Role" : `Edit Role: ${editingRole.name}`}
            </h3>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Role Name</label>
                <input
                  required
                  value={roleForm.name}
                  onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                  placeholder="e.g. Specialty Hiring Head"
                  style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Department</label>
                <select
                  value={roleForm.department}
                  onChange={(e) => setRoleForm({ ...roleForm, department: e.target.value })}
                  style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }}
                >
                  {Object.entries(DEPT_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 120px", gap: 12, marginBottom: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Badge Color</label>
                <input
                  type="color"
                  value={roleForm.color}
                  onChange={(e) => setRoleForm({ ...roleForm, color: e.target.value })}
                  style={{ width: "100%", height: 38, border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4, cursor: "pointer" }}
                />
              </div>
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Description</label>
              <input
                value={roleForm.description}
                onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                placeholder="What this role owns inside your company"
                style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }}
              />
            </div>

            <div style={{ fontSize: 12.5, fontWeight: 800, color: "var(--t-ink, #0F1B3D)", marginBottom: 8 }}>Permissions</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 18 }}>
              {Object.entries(groupedPermissions).map(([group, list]) => (
                <div key={group} style={{ background: "var(--t-tint, #F8FAFC)", border: "1px solid var(--t-line, #E2E8F0)", borderRadius: 10, padding: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", color: "#64748B", marginBottom: 6 }}>{group}</div>
                  {list.map((p) => (
                    <label key={p.key} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "#1E293B", marginBottom: 5, cursor: "pointer" }}>
                      <input type="checkbox" checked={roleForm.permissions.includes(p.key)} onChange={() => togglePerm(p.key)} />
                      <span>{p.label}</span>
                    </label>
                  ))}
                </div>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button type="button" onClick={() => setEditingRole(null)} style={{ padding: "9px 16px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#fff", fontWeight: 700, cursor: "pointer" }}>
                Cancel
              </button>
              <button type="submit" disabled={savingRole} style={{ padding: "9px 18px", borderRadius: 8, border: "none", background: "var(--t-ink, #0F1B3D)", color: "#fff", fontWeight: 800, cursor: "pointer" }}>
                {savingRole ? "Saving…" : "Save Role"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* User Assignment Modal */}
      {assignMember && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(15,27,61,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999, padding: 16 }}>
          <form onSubmit={saveAssign} style={{ background: "#fff", borderRadius: 14, width: "100%", maxWidth: 460, padding: 24 }}>
            <h3 style={{ margin: "0 0 6px", fontSize: 17, fontWeight: 800, color: "var(--t-ink, #0F1B3D)" }}>
              Assign Role & Reporting Line
            </h3>
            <div style={{ fontSize: 12.5, color: "#64748B", marginBottom: 14 }}>{assignMember.name} ({assignMember.email})</div>

            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Custom Role</label>
              <select
                value={assignForm.customRoleId}
                onChange={(e) => setAssignForm({ ...assignForm, customRoleId: e.target.value })}
                style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }}
              >
                <option value="">Use default role ({assignMember.role})</option>
                {hierarchy.roles.filter((r) => !r.isSystem).map((r) => (
                  <option key={r._id} value={r._id}>{r.name}</option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Reports To</label>
              <select
                value={assignForm.reportsToUserId}
                onChange={(e) => setAssignForm({ ...assignForm, reportsToUserId: e.target.value })}
                style={{ width: "100%", padding: "9px 11px", border: "1.5px solid #CBD5E1", borderRadius: 8, marginTop: 4 }}
              >
                <option value="">Root Admin (Founder / MD / Chairman)</option>
                {hierarchy.members
                  .filter((x) => String(x._id) !== String(assignMember._id))
                  .map((x) => (
                    <option key={x._id} value={x._id}>{x.name} ({x.roleLabel})</option>
                  ))}
              </select>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button type="button" onClick={() => setAssignMember(null)} style={{ padding: "9px 16px", borderRadius: 8, border: "1px solid #CBD5E1", background: "#fff", fontWeight: 700, cursor: "pointer" }}>
                Cancel
              </button>
              <button type="submit" disabled={savingAssign} style={{ padding: "9px 18px", borderRadius: 8, border: "none", background: "var(--t-ink, #0F1B3D)", color: "#fff", fontWeight: 800, cursor: "pointer" }}>
                {savingAssign ? "Saving…" : "Save Assignment"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
