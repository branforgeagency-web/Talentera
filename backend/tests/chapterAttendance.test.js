const { summary, unionSeconds, matchParticipants, parseReportCsv } = require("../utils/chapterAttendance");
const ev = { startsAt: new Date("2026-12-10T10:00:00Z"), endsAt: new Date("2026-12-10T11:00:00Z"), minAttendancePct: 75 };
const T = (hm) => new Date(`2026-12-10T${hm}:00Z`).getTime();

describe("zoom attendance", () => {
  test("overlapping sessions are counted once", () => {
    expect(unionSeconds([{ join: T("10:00"), leave: T("10:30") }, { join: T("10:20"), leave: T("10:40") }])).toBe(40 * 60);
    expect(unionSeconds([{ join: T("10:00"), leave: T("10:10") }, { join: T("10:30"), leave: T("10:40") }])).toBe(20 * 60);
  });
  test("matches by registrant id first, then email (case-insensitive)", () => {
    const regs = [{ id: "a", email: "Ann@x.com", registrantId: "R1" }, { id: "b", email: "bob@x.com", registrantId: "" }];
    const rows = [
      { email: "other@zoom.us", registrantId: "R1", join: T("10:00"), leave: T("10:50") },
      { email: "BOB@x.com", join: T("10:05"), leave: T("10:35") },
      { email: "stranger@x.com", join: T("10:00"), leave: T("10:10") },
    ];
    const { seconds, unmatched } = matchParticipants(rows, regs);
    expect(seconds.get("a")).toBe(50 * 60);
    expect(seconds.get("b")).toBe(30 * 60);
    expect(unmatched).toHaveLength(1);
  });
  test("qualifies at or above the required percentage", () => {
    expect(summary(ev, 44 * 60).qualifies).toBe(false);
    expect(summary(ev, 45 * 60).qualifies).toBe(true);
    expect(summary({ ...ev, minAttendancePct: 0 }, 0).qualifies).toBe(true);
  });
  test("parses a Zoom participant report CSV", () => {
    const csv = 'Topic,ID\nICD talk,123\n\nName (original name),User email,Join time,Leave time,Duration (minutes)\nAnn,ann@x.com,2026-12-10 10:00:00,2026-12-10 10:45:00,45\nBob,bob@x.com,2026-12-10 10:10:00,2026-12-10 10:20:00,10\n';
    const rows = parseReportCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0].email).toBe("ann@x.com");
    expect(rows[0].leave - rows[0].join).toBe(45 * 60000);
  });
});
