// Which jobs belong in this candidate's list. The server decides the facts per job (backend/utils/jobFit.js):
//   roleFit  - same line of work as the candidate (billing / AR / coding / eligibility)
//   levelFit - freshers: the role accepts freshers
//   cityFit  - in one of the candidate's preferred cities (or remote / international / no city given)
// Freshers never see other roles or levels. Experienced candidates can choose to (anyRole).
// Everyone can choose to look beyond their preferred cities (anyCity).
export function jobFitsCandidate(job, { experienced = false, anyRole = false, anyCity = false } = {}) {
  if (job.levelFit === false && !experienced) return false;
  if (job.roleFit === false && !(experienced && anyRole)) return false;
  return anyCity || job.cityFit !== false;
}
