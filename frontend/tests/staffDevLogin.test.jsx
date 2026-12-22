import { test, expect, vi } from "vitest";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { renderToStaticMarkup } from "react-dom/server";
import StaffLogin from "../src/pages/StaffLogin.jsx";
import { otpOptional } from "../src/components/DemoOnly.jsx";

test("the staff login asks for no access code, and shows no demo button before the server allows it", () => {
  const html = renderToStaticMarkup(<MemoryRouter><StaffLogin /></MemoryRouter>);
  expect(html).toContain("Sign in to Staff Portal");
  expect(html).not.toMatch(/access code|Quick Developer/i);
});
test("demo logins being on does not make the registration OTP optional", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ demoLogin: true, otpOptional: false }) })));
  expect(await otpOptional()).toBe(false);
  vi.unstubAllGlobals();
});
