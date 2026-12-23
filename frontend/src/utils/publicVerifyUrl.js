export function getPublicSiteOrigin() {
  if (typeof window !== "undefined" && window.location && window.location.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  return "https://talentera.in";
}

export function getCandidateVerifyUrl(candidateObj = {}) {
  const origin = getPublicSiteOrigin();
  const id = candidateObj && candidateObj._id ? String(candidateObj._id).trim() : "";
  if (id) return `${origin}/verify/${id}`;
  const vid = candidateObj && candidateObj.verificationId ? String(candidateObj.verificationId).trim() : "";
  if (vid) return `${origin}/verify/${encodeURIComponent(vid)}`;
  const rawName = candidateObj?.stage1?.fullName || candidateObj?.fullName || "candidate";
  const slug = String(rawName).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "candidate";
  return `${origin}/verify/${slug}`;
}
