// Educational documents (10th / Intermediate / Graduation marks memos + other education docs)
// that a candidate uploads to "My Documents". Companies see them only once the candidate has
// been shortlisted by that company or has reached the HR round; before that they stay locked.
const EDU_TYPES = [
  "10th Class Marks Memo",
  "Intermediate Marks Memo",
  "Graduation Marks Memo",
  "Other Educational Document",
];

function isEduDoc(d) {
  if (!d) return false;
  if (d.isEducationDoc) return true;
  return EDU_TYPES.includes(String(d.docType || ""));
}

// application: Application doc / lean object
function eduUnlocked(application) {
  if (!application) return false;
  if (["shortlisted", "interviewing", "hired"].includes(application.status)) return true;
  return ["hr", "approval", "offered"].includes(application.hiring?.stage);
}

function eduDocsOf(candidate) {
  return (Array.isArray(candidate?.documentVault) ? candidate.documentVault : []).filter(isEduDoc);
}

// Shape sent to a company: documents only when unlocked, otherwise just how many are on file.
function eduDocsForCompany(candidate, unlocked, appId) {
  const docs = eduDocsOf(candidate);
  return {
    locked: !unlocked,
    count: docs.length,
    docs: unlocked
      ? docs.map((d) => ({ id: d.id, title: d.title, docType: d.docType, docName: d.docName, uploadedAt: d.uploadedAt, fileApi: appId ? `/company/hiring/applications/${appId}/education-docs/${encodeURIComponent(d.id)}/file` : "" }))
      : [],
  };
}

module.exports = { EDU_TYPES, isEduDoc, eduUnlocked, eduDocsOf, eduDocsForCompany };
