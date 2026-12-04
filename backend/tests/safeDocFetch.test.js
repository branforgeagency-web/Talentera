const { loadDocBuffer, docHeaders, safeFileName, isAllowedRemote } = require("../utils/safeDocFetch");

describe("safe document access", () => {
  test("only https storage hosts on the allow-list are fetched (no SSRF)", () => {
    expect(isAllowedRemote("https://res.cloudinary.com/x/y.pdf")).toBe(true);
    expect(isAllowedRemote("http://res.cloudinary.com/x/y.pdf")).toBe(false);
    expect(isAllowedRemote("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isAllowedRemote("https://evil.com/res.cloudinary.com")).toBe(false);
    expect(isAllowedRemote("https://res.cloudinary.com.evil.com/x")).toBe(false);
  });
  test("a blocked host never triggers a network call", async () => {
    const fetchImpl = jest.fn();
    const r = await loadDocBuffer("https://internal.local/secret", { fetchImpl });
    expect(r.ok).toBe(false); expect(fetchImpl).not.toHaveBeenCalled();
  });
  test("path traversal out of /uploads is rejected", async () => {
    expect((await loadDocBuffer("../.env")).ok).toBe(false);
    expect((await loadDocBuffer("/uploads/../../.env")).ok).toBe(false);
  });
  test("allowed host is fetched without following redirects", async () => {
    const fetchImpl = jest.fn().mockResolvedValue({ ok: true, headers: { get: () => "4" }, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer });
    const r = await loadDocBuffer("https://res.cloudinary.com/a.pdf", { fetchImpl });
    expect(r.ok).toBe(true); expect(fetchImpl.mock.calls[0][1].redirect).toBe("manual");
  });
  test("candidate-controlled mimetype cannot make the browser run HTML", () => {
    const h = docHeaders({ mimetype: "text/html", docName: 'x".html\r\nSet-Cookie: a=b' });
    expect(h["Content-Type"]).toBe("application/octet-stream");
    expect(h["Content-Disposition"]).toMatch(/^attachment/);
    expect(h["Content-Disposition"]).not.toMatch(/[\r\n]/);
    expect(docHeaders({ mimetype: "application/pdf", docName: "a.pdf" })["Content-Type"]).toBe("application/pdf");
    expect(docHeaders({ mimetype: "image/svg+xml" })["Content-Type"]).toBe("application/octet-stream");
  });
  test("file names are cleaned", () => { expect(safeFileName("../../a b.pdf")).not.toMatch(/\//); });
});
