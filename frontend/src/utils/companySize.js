// Company Size (Global) and Employee Strength in India use the same bands, smallest first, so the two can match.
export const SIZE_BANDS = ["1 – 50", "51 – 200", "201 – 500", "501 – 1,000", "1,001 – 5,000", "5,000+"];
export const GLOBAL_SIZES = SIZE_BANDS.map((b) => `${b} employees`);

const bandOf = (v) => SIZE_BANDS.indexOf(String(v || "").replace(/\s*employees$/i, "").trim());

/** Old India bands: "1,001 – 3,000" sits inside the new "1,001 – 5,000". "3,000+" could be either band, so it is left for the company to pick. */
export const indiaSizeValue = (v) => (v === "1,001 – 3,000" ? "1,001 – 5,000" : v);

/** A company cannot have more people in India than it has in total, so only bands up to the global size are offered. */
export function indiaSizeOptions(globalSize) {
  const i = bandOf(globalSize);
  return i < 0 ? SIZE_BANDS : SIZE_BANDS.slice(0, i + 1);
}

/** What is wrong with the pair, or "". */
export function indiaSizeProblem(globalSize, india) {
  const v = indiaSizeValue(india);
  if (!v) return "";
  if (bandOf(v) < 0) return `"${v}" is an old option. Please choose the new range that fits.`;
  return bandOf(globalSize) >= 0 && bandOf(v) > bandOf(globalSize) ? "This is more than your Company Size (Global). Please correct one of them." : "";
}
