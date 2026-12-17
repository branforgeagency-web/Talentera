jest.mock("../utils/aiProvider", () => ({
  generateText: jest.fn(),
  hasLlmKey: jest.fn(() => false),
}));

const { generateText, hasLlmKey } = require("../utils/aiProvider");
const { evaluateAiVideoAssessment } = require("../utils/aiAssessment");

describe("Stage 5 AI Fluency evaluation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    hasLlmKey.mockReturnValue(false);
  });

  test("scores unpunctuated 75-word ASR transcripts without zeroing fluency or false-matching 'um' substrings", async () => {
    const transcript =
      "Hello good morning my name is Madhumitha I am a life science graduate trained in medical coding and revenue cycle management I have practiced ICD 10 CM and CPT guidelines and documentation review including summary sheets resume preparation number verification column checking and hospital billing compliance workflows I am confident and eager to contribute accurately as a trainee medical coder in your healthcare organization thank you very much for this opportunity";
    const res = await evaluateAiVideoAssessment(
      [{ questionId: 1, question: "Introduce yourself", transcript }],
      { tabSwitches: 0, livenessVerified: true }
    );
    expect(res.rubric.clarity).toBeGreaterThanOrEqual(70);
    expect(res.rubric.fluency).toBeGreaterThanOrEqual(70);
    expect(res.overallScore).toBeGreaterThanOrEqual(65);
  });

  test("never lets a null or spurious 0 fluency from the LLM wipe out spoken answers", async () => {
    hasLlmKey.mockReturnValue(true);
    generateText
      .mockResolvedValueOnce(JSON.stringify({ translations: [{ index: 1, language: "English", translatedText: "Hello I am trained in medical coding and ICD-10-CM billing compliance and ready to join." }] }))
      .mockResolvedValueOnce(JSON.stringify({
        clarity: 79,
        fluency: null,
        vocabularyGrammar: 70,
        confidenceDelivery: 83,
        contentRelevance: 63,
        overallFeedback: "Good spoken overview.",
        answerNotes: [{ note: "Clear response." }],
      }));
    const res = await evaluateAiVideoAssessment(
      [{
        questionId: 1,
        question: "Introduce yourself",
        transcript: "Hello I am trained in medical coding and ICD-10-CM billing compliance and chart review and I am ready to join your team right away",
      }],
      { tabSwitches: 0, livenessVerified: true }
    );
    expect(res.rubric.fluency).toBeGreaterThanOrEqual(50);
  });

  test("returns 0 across all dimensions when no spoken response is present", async () => {
    const res = await evaluateAiVideoAssessment(
      [{ questionId: 1, question: "Introduce yourself", transcript: "" }],
      { tabSwitches: 0, livenessVerified: true }
    );
    expect(res.rubric.fluency).toBe(0);
    expect(res.overallScore).toBe(0);
  });
});
