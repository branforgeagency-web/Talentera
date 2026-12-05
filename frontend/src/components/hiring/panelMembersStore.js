import companyApi from "../../api/companyClient";

// One shared fetch of the panel members list (and who is allocated to whom) for the whole hiring screen.
let cache = { at: 0, promise: null, data: null };
const listeners = new Set();

export function fetchPanelMembers(force) {
  if (!force && cache.promise && Date.now() - cache.at < 4000) return cache.promise;
  cache.at = Date.now();
  cache.promise = companyApi.get("/company/hiring/members").then((r) => { cache.data = r.data; listeners.forEach((fn) => fn(r.data)); return r.data; });
  return cache.promise;
}
export const cachedPanelMembers = () => cache.data;
export const subscribePanelMembers = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
