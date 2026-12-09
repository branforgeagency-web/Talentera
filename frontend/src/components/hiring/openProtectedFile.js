// Candidate files are protected: fetch with the logged-in company/panel session, then open the blob in a new tab.
export async function openProtectedFile(client, url) {
  try {
    const r = await client.get(url, { responseType: "blob" });
    window.open(URL.createObjectURL(r.data), "_blank", "noopener");
  } catch (e) {
    let m = "Could not open the document.";
    try { m = JSON.parse(await e.response.data.text()).message || m; } catch { /* keep default */ }
    window.alert(m);
  }
}
