// 30 Dec: Training Manager = specialty-based hiring. Shortlisting and the panel are HR's, unless the main admin gives that access.
const CompanyRole = require("../models/CompanyRole");
const { effectivePermissions } = require("../utils/companyAccess");
const { permissionFor } = require("../utils/companyGate");
const OLD = ["jobs.view", "applicants.view", "applicants.shortlist", "interviews.assign", "panels.manage", "team.view"];
const user = { companyId: "c", role: "training_manager" };
const saved = (role) => { CompanyRole.findOne = jest.fn(() => ({ select: () => ({ lean: async () => role }) })); };
const perms = async () => [...(await effectivePermissions({ companyUser: user }))].sort();
const t = new Date("2026-12-28T10:00:00Z"), later = new Date("2026-12-29T10:00:00Z");

test("standard access: see and allocate, not shortlist, manage the panel or approve", async () => {
  saved(null);
  const p = await perms();
  expect(p).toEqual(["applicants.view", "interviews.assign", "jobs.view"]);
  const can = (m, url) => p.includes(permissionFor(m, `/api/company${url}`));
  expect(can("POST", "/hiring/members/assign")).toBe(true);
  expect(can("GET", "/hiring/members/interview-records")).toBe(true);
  for (const [m, u] of [["POST", "/hiring/applications/select"], ["POST", "/hiring/approval/bulk"], ["POST", "/jobs"], ["PUT", "/hiring/setup"]]) expect([u, can(m, u)]).toEqual([u, false]);
});
test("an old saved copy nobody edited follows the new standard; the main admin's own choice stays", async () => {
  saved({ key: "training_manager", permissions: OLD, createdAt: t, updatedAt: t });
  expect(await perms()).not.toContain("applicants.shortlist");
  saved({ key: "training_manager", permissions: OLD, createdAt: t, updatedAt: later });
  expect(await perms()).toContain("applicants.shortlist");
  saved({ key: "training_manager", permissions: ["applicants.view"], createdAt: t, updatedAt: t });
  expect(await perms()).toEqual(["applicants.view"]);
});
