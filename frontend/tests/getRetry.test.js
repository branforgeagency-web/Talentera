import { describe, test, expect } from "vitest";
import axios from "axios";
import { attachGetRetry } from "../src/api/retry.js";

function make(statuses) {
  let calls = 0;
  const inst = axios.create({
    adapter: async (config) => {
      calls += 1;
      const status = statuses[Math.min(calls - 1, statuses.length - 1)];
      const res = { data: { ok: status === 200 }, status, statusText: "", headers: { "retry-after": "0" }, config };
      if (status >= 400) { const e = new Error("fail"); e.config = config; e.response = res; throw e; }
      return res;
    },
  });
  attachGetRetry(inst);
  return { inst, calls: () => calls };
}

describe("attachGetRetry", () => {
  test("retries a GET that hits 503 and then succeeds", async () => {
    const { inst, calls } = make([503, 200]);
    const r = await inst.get("/x");
    expect(r.status).toBe(200); expect(calls()).toBe(2);
  }, 10000);
  test("never retries a POST", async () => {
    const { inst, calls } = make([503, 200]);
    await expect(inst.post("/x", {})).rejects.toBeTruthy(); expect(calls()).toBe(1);
  });
  test("does not retry a 400", async () => {
    const { inst, calls } = make([400, 200]);
    await expect(inst.get("/x")).rejects.toBeTruthy(); expect(calls()).toBe(1);
  });
});
