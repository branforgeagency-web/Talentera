import { test, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import HrChoice from "../src/components/hiring/HrChoice.jsx";

const hr = [{ id: "1", kind: "hr", name: "Meena", city: "Chennai", load: 1, limit: 1, full: true }, { id: "2", kind: "hr", name: "Ravi", load: 0, limit: 0 }];
const show = (p) => renderToStaticMarkup(<HrChoice onChange={() => {}} value="" {...p} />);

test("automatic is the first choice, and a full HR cannot be picked", () => {
  const html = show({ list: hr, mode: "auto" });
  expect(html).toContain("Automatic - assign the best match now");
  expect(html).toMatch(/<option value="1" disabled="">Meena · Chennai · 1 of 1 candidates · full/);
  expect(html).toContain("Ravi · 0 candidates");
});
test("hidden when there is nobody to choose", () => expect(show({ list: [] })).toBe(""));
