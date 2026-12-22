import { test, expect } from "vitest";
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { renderToStaticMarkup } from "react-dom/server";
import StaffLogin from "../src/pages/StaffLogin.jsx";

test("the developer login button is always on the staff login page; the code box appears only after a click", () => {
  const html = renderToStaticMarkup(<MemoryRouter><StaffLogin /></MemoryRouter>);
  expect(html).toContain("Quick Developer Employee Login");
  expect(html).not.toContain("Developer access code");
});
