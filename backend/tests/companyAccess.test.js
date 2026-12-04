jest.mock("../models/CompanyUser", () => ({ updateMany: jest.fn(() => Promise.resolve()) }));
const { canAdmin, pushInbox } = require("../utils/companyAccess");
const CompanyUser = require("../models/CompanyUser");

describe("canAdmin", () => {
  test("head admin (no sub-login) and branch admin can", () => {
    expect(canAdmin({})).toBe(true);
    expect(canAdmin({ companyUser: { role: "branch_admin" } })).toBe(true);
  });
  test("plain recruiter, viewer and panel member cannot", () => {
    expect(canAdmin({ companyUser: { role: "recruiter" } })).toBe(false);
    expect(canAdmin({ companyUser: { role: "viewer" } })).toBe(false);
    expect(canAdmin({ companyUser: { role: "panel_member" } })).toBe(false);
  });
  test("a recruiter named backup admin can; a backup flag on a panel member or viewer does not", () => {
    expect(canAdmin({ companyUser: { role: "recruiter", isBackupAdmin: true } })).toBe(true);
    expect(canAdmin({ companyUser: { role: "panel_member", isBackupAdmin: true } })).toBe(false);
    expect(canAdmin({ companyUser: { role: "viewer", isBackupAdmin: true } })).toBe(false);
  });
});

describe("pushInbox", () => {
  test("pushes once per unique member and skips empty lists", async () => {
    await pushInbox([], { title: "x", message: "y" });
    expect(CompanyUser.updateMany).not.toHaveBeenCalled();
    await pushInbox(["a", "a", "b", ""], { title: "t", message: "m" });
    const [q, u] = CompanyUser.updateMany.mock.calls[0];
    expect(q._id.$in).toEqual(["a", "b"]);
    expect(u.$push.inbox.$slice).toBe(50);
    expect(u.$push.inbox.$each[0].title).toBe("t");
  });
});
