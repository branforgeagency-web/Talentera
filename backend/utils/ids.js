/** Human-readable IDs derived from the database id, so they are stable and need no extra storage. */
const tail = (id, n) => String(id || "").replace(/[^a-f0-9]/gi, "").slice(-n).toUpperCase();
const candidateCode = (id) => (id ? `TLN-${tail(id, 8)}` : "");
const memberCode = (id) => (id ? `PM-${tail(id, 6)}` : "");
module.exports = { candidateCode, memberCode };
