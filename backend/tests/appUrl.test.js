// Email links must open talentera.in, also on a server whose settings still hold the old Vercel address.
const { appUrl } = require("../utils/appUrl");
const KEYS = ["APP_URL", "FRONTEND_URL", "CLIENT_ORIGINS", "NODE_ENV"];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const env = (v) => { KEYS.forEach((k) => delete process.env[k]); Object.assign(process.env, v); };
afterAll(() => KEYS.forEach((k) => (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]))));

const OLD = "https://talentera-old.vercel.app";
test.each([
  ["old APP_URL", { NODE_ENV: "production", APP_URL: `${OLD}/` }],
  ["old FRONTEND_URL", { NODE_ENV: "production", FRONTEND_URL: OLD }],
  ["old origin listed first", { NODE_ENV: "production", CLIENT_ORIGINS: `${OLD}, https://talentera.in` }],
  ["old APP_URL, new FRONTEND_URL", { NODE_ENV: "production", APP_URL: OLD, FRONTEND_URL: "https://talentera.in/" }],
  ["only local origins in production", { NODE_ENV: "production", CLIENT_ORIGINS: "http://localhost:5173" }],
  ["nothing set in production", { NODE_ENV: "production" }],
])("%s gives talentera.in", (_n, v) => { env(v); expect(appUrl()).toBe("https://talentera.in"); });

test("a real configured address is respected, and local development stays local", () => {
  env({ NODE_ENV: "production", APP_URL: "https://staging.talentera.in" });
  expect(appUrl()).toBe("https://staging.talentera.in");
  env({ NODE_ENV: "development" });
  expect(appUrl()).toBe("http://localhost:5173");
});
test("the emails themselves use it", () => {
  env({ NODE_ENV: "production", APP_URL: OLD });
  jest.isolateModules(() => {
    const { buildEmail, describeJob } = require("../utils/jobAlerts");
    const { html } = buildEmail(describeJob({ roletitle: "Medical Biller" }, { companyName: "Omega" }), {});
    expect(html).toContain("https://talentera.in/jobs");
    expect(html).not.toMatch(/vercel\.app/);
  });
});
