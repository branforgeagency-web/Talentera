import { describe, test, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SIZE_BANDS, GLOBAL_SIZES, indiaSizeOptions, indiaSizeProblem, indiaSizeValue } from "../src/utils/companySize.js";
import AddressListField, { headOfficeLabel } from "../src/components/company/AddressListField.jsx";
import { getStage } from "../src/data/companyOnboardingStages.js";

describe("company size", () => {
  test("India offers the same bands as global, up to the global size", () => {
    expect(indiaSizeOptions("5,000+ employees")).toEqual(SIZE_BANDS);
    expect(indiaSizeOptions("201 – 500 employees")).toEqual(["1 – 50", "51 – 200", "201 – 500"]);
    expect(indiaSizeOptions("")).toEqual(SIZE_BANDS);
    GLOBAL_SIZES.forEach((g) => expect(indiaSizeProblem(g, g.replace(" employees", ""))).toBe(""));
  });
  test("mismatches and old answers are pointed out, never silently changed to a guess", () => {
    expect(indiaSizeProblem("51 – 200 employees", "5,000+")).toMatch(/more than/);
    expect(indiaSizeProblem("5,000+ employees", "3,000+")).toMatch(/old option/);
    expect(indiaSizeValue("1,001 – 3,000")).toBe("1,001 – 5,000");
  });
});

test("the specialization is just Medical Coding", () => {
  const opts = getStage("2").items.find((i) => i.id === "specializations").options;
  expect(opts).toContain("Medical Coding");
  expect(opts.join()).not.toMatch(/CPC/);
});

describe("same as registered address", () => {
  const reg = "No. 15, IndiQube Platina, 1st Floor, Commissariat Road, Ashok Nagar, Bangalore North, Bengaluru, Karnataka – 560025";
  const html = (p) => renderToStaticMarkup(<AddressListField onCommit={() => {}} sameLabel="Same as Registered Address" {...p} />);
  test("ticked when the address is in the list, whatever the punctuation", () => {
    expect(html({ value: [{ branch: "A", address: reg.replace(/,/g, " ,") }], registeredAddress: reg })).toMatch(/checked=""/);
    expect(html({ value: [{ branch: "A", address: "Elsewhere" }], registeredAddress: reg })).not.toMatch(/checked=""/);
  });
  test("cannot be used before the KYC address is filled", () => {
    expect(html({ value: [], registeredAddress: "" })).toMatch(/disabled=""/);
  });
  test("the head office label takes the city from the end of the address", () => {
    expect(headOfficeLabel(reg)).toBe("Bengaluru – Head Office");
    expect(headOfficeLabel("No. 24, Anna Salai, Teynampet, Chennai, Tamil Nadu 600018")).toBe("Chennai – Head Office");
    expect(headOfficeLabel("Unit 4, Somewhere")).toBe("Head Office");
  });
});
