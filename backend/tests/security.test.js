const request = require("supertest");
const express = require("express");
const security = require("../middleware/security");

const logger = { error: jest.fn(), warn: jest.fn(), info: jest.fn() };

describe("security layer", () => {
  test("MongoDB operators are stripped from body, query and params", async () => {
    const app = express(); app.use(express.json()); app.use(security.stripMongoOperators);
    app.post("/x", (req, res) => res.json({ body: req.body, query: req.query }));
    const r = await request(app).post("/x?a[$ne]=1&b=ok").send({ email: { $ne: null }, ok: "yes", nested: [{ $gt: "" , keep: 1 }], __proto__x: 1 });
    expect(r.body.body.email).toEqual({});
    expect(r.body.body.ok).toBe("yes");
    expect(r.body.body.nested[0]).toEqual({ keep: 1 });
    expect(r.body.query.a).toEqual({});
    expect(r.body.query.b).toBe("ok");
  });

  test("server errors hide internal text in production, not in development", async () => {
    const mk = () => { const a = express(); a.get("/boom", () => { throw new Error("E11000 duplicate key collection: candidates index: email_1"); }); a.get("/bad", (q, s, n) => n(Object.assign(new Error("Name is required."), { status: 400 }))); a.use(security.errorHandler(logger)); return a; };
    process.env.NODE_ENV = "production";
    const prod = await request(mk()).get("/boom");
    expect(prod.status).toBe(500); expect(prod.body.message).not.toMatch(/E11000|candidates/);
    expect((await request(mk()).get("/bad")).body.message).toBe("Name is required."); // client errors keep their message
    process.env.NODE_ENV = "test";
  });

  test("CORS and bad JSON get clean replies", async () => {
    const a = express(); a.use(express.json());
    a.post("/j", (q, s) => s.json({}));
    a.get("/c", (q, s, n) => n(new Error("Not allowed by CORS for this origin.")));
    a.use(security.errorHandler(logger));
    expect((await request(a).get("/c")).status).toBe(403);
    const bad = await request(a).post("/j").set("Content-Type", "application/json").send("{oops");
    expect(bad.status).toBe(400); expect(bad.body.message).not.toMatch(/Unexpected|JSON at position/);
  });

  test("uploaded files can never be served as web pages", () => {
    const hdr = {}; const res = { setHeader: (k, v) => { hdr[k] = v; } };
    security.uploadsHeaders(res, "/uploads/a/evil.html");
    expect(hdr["Content-Type"]).toBe("application/octet-stream"); expect(hdr["Content-Disposition"]).toBe("attachment"); expect(hdr["X-Content-Type-Options"]).toBe("nosniff");
    const h2 = {}; security.uploadsHeaders({ setHeader: (k, v) => { h2[k] = v; } }, "/uploads/a/resume.pdf");
    expect(h2["Content-Disposition"]).toBeUndefined(); expect(h2["Content-Security-Policy"]).toMatch(/sandbox/);
    const h3 = {}; security.uploadsHeaders({ setHeader: (k, v) => { h3[k] = v; } }, "/uploads/a/x.SVG");
    expect(h3["Content-Disposition"]).toBe("attachment");
  });

  test("API limiter caps one login without throttling anonymous visitors behind an unconfigured proxy", async () => {
    delete process.env.TRUST_PROXY; process.env.API_RATE_LIMIT_AUTH = "3"; process.env.API_RATE_LIMIT_ANON = "1";
    jest.resetModules();
    const sec = require("../middleware/security");
    const a = express(); a.use("/api", sec.apiLimiter); a.get("/api/ping", (q, s) => s.json({ ok: 1 }));
    const tok = "Bearer " + "a".repeat(40), tok2 = "Bearer " + "b".repeat(40);
    const codes = []; for (let i = 0; i < 5; i++) codes.push((await request(a).get("/api/ping").set("Authorization", tok)).status);
    expect(codes).toEqual([200, 200, 200, 429, 429]);
    expect((await request(a).get("/api/ping").set("Authorization", tok2)).status).toBe(200); // another login is unaffected
    for (let i = 0; i < 4; i++) expect((await request(a).get("/api/ping")).status).toBe(200); // anonymous not limited without TRUST_PROXY
    delete process.env.API_RATE_LIMIT_AUTH; delete process.env.API_RATE_LIMIT_ANON;
  });

  test("startup warnings fire for the risky settings", () => {
    const msgs = []; const keep = { ...process.env };
    process.env.NODE_ENV = "production"; process.env.JWT_SECRET = "short"; process.env.ALLOW_DEMO_AUTH = "true"; delete process.env.TRUST_PROXY;
    security.startupChecks((m) => msgs.push(m));
    expect(msgs.join(" ")).toMatch(/JWT_SECRET/); expect(msgs.join(" ")).toMatch(/ALLOW_DEMO_AUTH/); expect(msgs.join(" ")).toMatch(/TRUST_PROXY/);
    Object.assign(process.env, keep); process.env.NODE_ENV = "test";
  });
});
