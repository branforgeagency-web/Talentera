const express = require("express");
const mongoose = require("mongoose");
const CompanyRole = require("../models/CompanyRole");
const CompanyUser = require("../models/CompanyUser");
const Company = require("../models/Company");
const { requireCompanyAuth } = require("../middleware/auth");
const { hasPermission, canAdmin } = require("../utils/companyAccess");
const logger = require("../utils/logger");

const router = express.Router();
router.use(requireCompanyAuth);

const { ALL_PERMISSIONS, ALL_PERMISSION_KEYS, seedDefaultRolesForCompany } = CompanyRole;
const VALID_DEPARTMENTS = ["management", "training_hiring", "technical", "finance", "hiring", "hr", "panel", "custom"];

async function requireRolesManage(req, res, next) {
  try {
    // Nobody may widen their own access: an HR Manager, or a login with its own access list, needs the role permission itself.
    const u = req.companyUser;
    const limited = Boolean(u && (u.role === "hr_manager" || Array.isArray(u.accessList)));
    if ((!limited && canAdmin(req)) || (await hasPermission(req, "roles.manage"))) return next();
    return res.status(403).json({ message: "Only Admin or users with role management access can do this." });
  } catch (err) {
    return res.status(500).json({ message: "Permission check failed." });
  }
}

function slugKey(name) {
  return String(name || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

// GET /api/company/roles/permissions - Catalog of all toggleable permissions
router.get("/permissions", (_req, res) => {
  res.json({ permissions: ALL_PERMISSIONS });
});

// GET /api/company/roles - All roles for this company (auto-seeds defaults if missing)
router.get("/", async (req, res) => {
  try {
    const roles = await seedDefaultRolesForCompany(req.companyId);
    res.json({ roles });
  } catch (err) {
    logger.error(`Fetch company roles error: ${err.message}`);
    res.status(500).json({ message: "Failed to load company roles." });
  }
});

// POST /api/company/roles - Create a custom role for this company
router.post("/", requireRolesManage, async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    if (name.length < 2) {
      return res.status(400).json({ message: "Role name must be at least 2 characters." });
    }
    const baseKey = slugKey(req.body.key || name) || `role_${Date.now().toString(36)}`;
    let key = baseKey;
    const exists = await CompanyRole.findOne({ companyId: req.companyId, key });
    if (exists) {
      key = `${baseKey}_${Math.random().toString(36).slice(2, 5)}`;
    }

    const department = VALID_DEPARTMENTS.includes(req.body.department) ? req.body.department : "custom";
    const scope = req.body.scope === "all_branches" ? "all_branches" : "branch";
    const permissions = Array.isArray(req.body.permissions)
      ? [...new Set(req.body.permissions.filter((p) => ALL_PERMISSION_KEYS.includes(p)))]
      : [];

    const role = await CompanyRole.create({
      companyId: req.companyId,
      key,
      name,
      department,
      scope,
      description: String(req.body.description || "").trim().slice(0, 300),
      color: /^#[0-9a-fA-F]{6}$/.test(req.body.color || "") ? req.body.color : "#0F1B3D",
      permissions,
      isSystem: false,
    });

    res.status(201).json({ role, message: `Role "${role.name}" created.` });
  } catch (err) {
    logger.error(`Create company role error: ${err.message}`);
    res.status(500).json({ message: "Failed to create role." });
  }
});

// PUT /api/company/roles/:id - Update role name, scope, description, permissions
router.put("/:id", requireRolesManage, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid role ID." });
    }
    const role = await CompanyRole.findOne({ _id: req.params.id, companyId: req.companyId });
    if (!role) return res.status(404).json({ message: "Role not found." });

    if (req.body.name !== undefined) {
      const name = String(req.body.name || "").trim();
      if (name.length < 2) return res.status(400).json({ message: "Role name must be at least 2 characters." });
      role.name = name;
    }
    if (req.body.description !== undefined) {
      role.description = String(req.body.description || "").trim().slice(0, 300);
    }
    if (VALID_DEPARTMENTS.includes(req.body.department)) {
      role.department = req.body.department;
    }
    if (req.body.scope === "branch" || req.body.scope === "all_branches") {
      if (!role.isSystem) role.scope = req.body.scope;
    }
    if (/^#[0-9a-fA-F]{6}$/.test(req.body.color || "")) {
      role.color = req.body.color;
    }
    if (Array.isArray(req.body.permissions)) {
      const clean = [...new Set(req.body.permissions.filter((p) => ALL_PERMISSION_KEYS.includes(p)))];
      // Guardrail: locked Admin role must always keep roles.manage and team.manage
      if (role.isSystem) {
        if (!clean.includes("roles.manage")) clean.push("roles.manage");
        if (!clean.includes("team.manage")) clean.push("team.manage");
      }
      role.permissions = clean;
    }

    await role.save();
    res.json({ role, message: `Role "${role.name}" updated.` });
  } catch (err) {
    logger.error(`Update company role error: ${err.message}`);
    res.status(500).json({ message: "Failed to update role." });
  }
});

// DELETE /api/company/roles/:id - Delete a custom role if unassigned
router.delete("/:id", requireRolesManage, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid role ID." });
    }
    const role = await CompanyRole.findOne({ _id: req.params.id, companyId: req.companyId });
    if (!role) return res.status(404).json({ message: "Role not found." });
    if (role.isSystem) return res.status(400).json({ message: "The root Admin role cannot be deleted." });

    const assignedCount = await CompanyUser.countDocuments({ companyId: req.companyId, customRoleId: role._id });
    if (assignedCount > 0) {
      return res.status(400).json({
        message: `${assignedCount} team member(s) are assigned to this role. Reassign them before deleting.`,
      });
    }
    await role.deleteOne();
    res.json({ success: true, message: `Role "${role.name}" deleted.` });
  } catch (err) {
    logger.error(`Delete company role error: ${err.message}`);
    res.status(500).json({ message: "Failed to delete role." });
  }
});

// GET /api/company/roles/hierarchy - Org tree data (head admin + all sub-logins + roles + branches + seatLimits)
router.get("/hierarchy", async (req, res) => {
  try {
    const [company, roles, users] = await Promise.all([
      Company.findById(req.companyId).select("companyName contactName email branches seatLimits onboardingSource accountStatus isSampleMode").lean(),
      seedDefaultRolesForCompany(req.companyId),
      CompanyUser.find({ companyId: req.companyId }).sort({ createdAt: 1 }).lean(),
    ]);

    const roleById = new Map(roles.map((r) => [String(r._id), r]));
    const roleByKey = new Map(roles.map((r) => [r.key, r]));

    const members = users.map((u) => {
      const roleDoc = u.customRoleId ? roleById.get(String(u.customRoleId)) : roleByKey.get(u.role);
      return {
        _id: u._id,
        name: u.name,
        email: u.email,
        mobile: u.mobile,
        designation: u.designation,
        branch: u.branch,
        branchScope: u.branchScope || (roleDoc?.scope || "branch"),
        role: u.role,
        department: u.department || roleDoc?.department || "custom",
        customRoleId: u.customRoleId || null,
        roleLabel: roleDoc?.name || u.role,
        roleColor: roleDoc?.color || "#475569",
        reportsToUserId: u.reportsToUserId || null,
        active: u.active,
        isBackupAdmin: u.isBackupAdmin,
        permissions: u.permissions || [],
        effectivePermissions: [...new Set([...(roleDoc?.permissions || []), ...(u.permissions || [])])],
      };
    });

    res.json({
      rootAdmin: company
        ? {
            name: company.contactName || "Company Admin",
            email: company.email,
            companyName: company.companyName,
            roleLabel: "Admin (Founder / MD / Chairman)",
          }
        : null,
      branches: company?.branches || [],
      seatLimits: company?.seatLimits || {},
      roles,
      members,
    });
  } catch (err) {
    logger.error(`Fetch hierarchy error: ${err.message}`);
    res.status(500).json({ message: "Failed to load org hierarchy." });
  }
});

// PUT /api/company/roles/users/:id/assignment - Assign custom role, reportsTo manager, branch, scope, permission overrides
router.put("/users/:id/assignment", requireRolesManage, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid user ID." });
    }
    const user = await CompanyUser.findOne({ _id: req.params.id, companyId: req.companyId });
    if (!user) return res.status(404).json({ message: "Team member not found." });

    if (req.body.customRoleId !== undefined) {
      if (!req.body.customRoleId) {
        user.customRoleId = null;
      } else {
        const roleDoc = await CompanyRole.findOne({ _id: req.body.customRoleId, companyId: req.companyId }).lean();
        if (!roleDoc) return res.status(404).json({ message: "Selected role not found." });
        user.customRoleId = roleDoc._id;
        user.accessList = undefined; // the new role decides again
        user.department = roleDoc.department || user.department;
        if (!req.body.branchScope) user.branchScope = roleDoc.scope || "branch";
      }
    }
    if (req.body.reportsToUserId !== undefined) {
      if (!req.body.reportsToUserId) {
        user.reportsToUserId = null;
      } else if (String(req.body.reportsToUserId) === String(user._id)) {
        return res.status(400).json({ message: "A user cannot report to themselves." });
      } else {
        const mgr = await CompanyUser.findOne({ _id: req.body.reportsToUserId, companyId: req.companyId }).lean();
        if (!mgr) return res.status(404).json({ message: "Selected manager not found." });
        user.reportsToUserId = mgr._id;
      }
    }
    if (req.body.branch !== undefined && String(req.body.branch).trim()) {
      user.branch = String(req.body.branch).trim();
    }
    if (req.body.branchScope === "branch" || req.body.branchScope === "all_branches") {
      user.branchScope = req.body.branchScope;
    }
    if (Array.isArray(req.body.permissions)) {
      user.permissions = [...new Set(req.body.permissions.filter((p) => ALL_PERMISSION_KEYS.includes(p)))];
    }

    await user.save();
    res.json({ user, message: "Assignment & reporting line updated." });
  } catch (err) {
    logger.error(`Update user assignment error: ${err.message}`);
    res.status(500).json({ message: "Failed to update assignment." });
  }
});

module.exports = router;
