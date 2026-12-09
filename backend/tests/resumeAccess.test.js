const { resumeOf } = require("../utils/resumeAccess");
test("resume is found on the candidate or stage 7, with a safe type", () => {
  expect(resumeOf({})).toBeNull();
  expect(resumeOf({ resumeUrl: "/uploads/r.pdf", resumeFileName: "Asha.pdf" })).toMatchObject({ mimetype: "application/pdf", docName: "Asha.pdf" });
  expect(resumeOf({ stage7: { resumeUrl: "https://res.cloudinary.com/x/r.png" }, resumeFileName: "cv.png" }).mimetype).toBe("image/png");
  expect(resumeOf({ resumeUrl: "/uploads/r.exe", resumeFileName: "cv.exe" }).mimetype).toBe("application/octet-stream");
});
