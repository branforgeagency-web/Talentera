process.env.JWT_SECRET = "test_jwt_secret_key_1234567890123456";

const request = require("supertest");
const express = require("express");

jest.mock("../models/Candidate");
jest.mock("../models/Company");
jest.mock("../models/Academy");
jest.mock("../models/Job");
jest.mock("../models/Application");
jest.mock("../models/PlacementConfirmation");
jest.mock("../utils/logger", () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const Candidate = require("../models/Candidate");
const publicRouter = require("../routes/public");

const app = express();
app.use(express.json());
app.use("/api/public", publicRouter);

describe("GET /api/public/verify/candidate/:id", () => {
  test("returns verification payload for candidate ObjectId and for TLR verificationId", async () => {
    const cand = {
      _id: "67d1a2b3c4e5f60718293a4b",
      email: "madhu@example.com",
      completedStages: [1, 2, 3, 4],
      stage1: { fullName: "M Madhumitha", city: "Chennai", aadhaarVerified: true },
      stage3: { certName: "CPC", certStatus: "verified", memberId: "123456" },
      stage4: { foundationScore: 86 },
      stage7: { verificationId: "TLR-2026-EBBD7B", slug: "m-madhumitha" },
    };

    Candidate.findById = jest.fn().mockReturnValue({ lean: async () => cand });
    Candidate.findOne = jest.fn().mockReturnValue({ lean: async () => cand });

    const byId = await request(app).get("/api/public/verify/candidate/67d1a2b3c4e5f60718293a4b");
    expect(byId.status).toBe(200);
    expect(byId.body.name).toBe("M Madhumitha");
    expect(byId.body.completedStages).toEqual([1, 2, 3, 4]);

    const byCode = await request(app).get("/api/public/verify/candidate/TLR-2026-EBBD7B");
    expect(byCode.status).toBe(200);
    expect(byCode.body.name).toBe("M Madhumitha");
  });
});
