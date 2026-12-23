import { test, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import JobDescription from "../src/components/hiring/JobDescription.jsx";

const show = (p) => renderToStaticMarkup(<JobDescription {...p} />);
test("shows the position, and a link only when there is a description", () => {
  const full = show({ title: "x", role: { title: "ED Coder", experience: "2-4 years", location: "Chennai", certs: [], details: [] } });
  expect(full).toContain("ED Coder");
  expect(full).toContain("2-4 years · Chennai");
  expect(full).toContain("View job description");
  expect(show({ title: "AR Caller" })).toContain("not available");
  expect(show({})).toBe("");
});
