const { HR_QUESTION_BANK, buildQuestionList, MAX_QUESTIONS } = require("../utils/hrQuestions");

describe("HR question bank", () => {
  it("has 10 predefined questions", () => {
    expect(HR_QUESTION_BANK).toHaveLength(10);
  });
  it("builds a list from selected + custom questions", () => {
    const r = buildQuestionList(["q1", "q5", "bogus", "q1"], ["  Why Hyderabad? "]);
    expect(r.ok).toBe(true);
    expect(r.list.map((q) => q.id)).toEqual(["q1", "q5", "c1"]);
    expect(r.list[2]).toMatchObject({ custom: true, text: "Why Hyderabad?" });
  });
  it("rejects an empty selection", () => {
    expect(buildQuestionList([], []).ok).toBe(false);
  });
  it("rejects more than the maximum number of questions", () => {
    const r = buildQuestionList(["q1", "q2", "q3", "q4"], ["a", "b"]);
    expect(MAX_QUESTIONS).toBe(5);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/5 important questions/);
  });
});
