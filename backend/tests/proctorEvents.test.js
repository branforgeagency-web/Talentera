const { applyProctorEvent, strikesOf } = require("../utils/proctorEvents");

describe("proctoring events", () => {
  afterEach(() => { delete process.env.PROCTOR_MAX_STRIKES; });

  test("counts each kind separately and logs the event", () => {
    const s = { proctorLogs: { tabSwitches: 0, focusLosses: 0 } };
    applyProctorEvent(s, "multiple_faces");
    applyProctorEvent(s, "person_body");
    applyProctorEvent(s, "background_movement");
    applyProctorEvent(s, "no_face");
    applyProctorEvent(s, "head_turned");
    applyProctorEvent(s, "tab_switch");
    expect(s.proctorLogs).toMatchObject({ multiplePersons: 2, backgroundMovement: 1, faceMissing: 1, lookingAway: 1, tabSwitches: 1 });
    expect(s.proctorLogs.events.map((e) => e.type)).toEqual(["multiple_faces", "person_body", "background_movement", "no_face", "head_turned", "tab_switch"]);
  });

  test("only extra people and background movement are strikes; the interview ends at the limit", () => {
    process.env.PROCTOR_MAX_STRIKES = "3";
    const s = {};
    expect(applyProctorEvent(s, "no_face").strikes).toBe(0);
    expect(applyProctorEvent(s, "head_turned").terminate).toBe(false);
    expect(applyProctorEvent(s, "multiple_faces")).toMatchObject({ strikes: 1, limit: 3, terminate: false });
    expect(applyProctorEvent(s, "background_movement")).toMatchObject({ strikes: 2, terminate: false });
    expect(applyProctorEvent(s, "person_body")).toMatchObject({ strikes: 3, terminate: true });
    expect(strikesOf(s.proctorLogs)).toBe(3);
  });

  test("unknown event types are ignored and the log is capped", () => {
    const s = {};
    expect(applyProctorEvent(s, "rm -rf").recorded).toBe(false);
    expect(s.proctorLogs).toBeUndefined();
    for (let i = 0; i < 100; i++) applyProctorEvent(s, "no_face");
    expect(s.proctorLogs.events).toHaveLength(60);
    expect(s.proctorLogs.faceMissing).toBe(100);
  });

  test("camera checks that could not start are recorded but never count as a strike", () => {
    process.env.PROCTOR_MAX_STRIKES = "1";
    const s = {};
    const out = applyProctorEvent(s, "proctor_unavailable");
    expect(out).toMatchObject({ recorded: true, strikes: 0, terminate: false });
    expect(s.proctorLogs.proctorUnavailable).toBe(1);
    expect(s.proctorLogs.events.map((e) => e.type)).toEqual(["proctor_unavailable"]);
  });
});
