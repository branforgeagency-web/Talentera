const { allocationEvents } = require("../utils/allocationHistory");
const { candidateCode, memberCode } = require("../utils/ids");

const app = (id, name, audit) => ({ _id: id, jobId: "j1", candidateId: { _id: "64b000000000000000000c01", stage1: { fullName: name }, email: "x@y.in" }, hiring: { audit } });

test("ids are stable, readable codes", () => {
  expect(candidateCode("64b000000000000000000c01")).toBe("TLN-000000C01".replace("000000C01", "00000C01"));
  expect(memberCode("64b000000000000000000b01")).toBe("PM-000B01");
  expect(candidateCode("")).toBe("");
});

test("only allocation events are returned, newest first", () => {
  const rows = allocationEvents([
    app("a1", "Asha", [
      { at: "2026-12-01T10:00:00Z", by: "Admin", action: "Allocated to panel member", detail: "Dharsh (technical)" },
      { at: "2026-12-01T09:00:00Z", by: "System", action: "Stage changed", detail: "technical" },
      { at: "2026-12-02T10:00:00Z", by: "Admin", action: "Interview reassigned", detail: "Dharsh -> Ravi (technical)" },
    ]),
  ]);
  expect(rows.map((r) => r.action)).toEqual(["Interview reassigned", "Allocated to panel member"]);
  expect(rows[0].candidate).toBe("Asha");
  expect(rows[0].candidateCode).toMatch(/^TLN-/);
});

test("can be narrowed to one panel member", () => {
  const rows = allocationEvents([
    app("a1", "Asha", [{ at: "2026-12-01T10:00:00Z", by: "Admin", action: "Allocated to panel member", detail: "Dharsh (technical)" }]),
    app("a2", "Bala", [{ at: "2026-12-01T11:00:00Z", by: "Admin", action: "Allocated to panel member", detail: "Ravi (technical)" }]),
  ], { memberName: "ravi" });
  expect(rows).toHaveLength(1);
  expect(rows[0].candidate).toBe("Bala");
});
