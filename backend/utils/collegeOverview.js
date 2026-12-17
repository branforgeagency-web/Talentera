// Builds the staff "College KYC" detail view: batches, departments and placements for one registered college.
// Kept pure (plain objects in, plain objects out) so it can be tested without a database.

const str = (v) => (v === undefined || v === null ? "" : String(v).trim());

function candidateName(c) {
  return str(c && c.stage1 && c.stage1.fullName) || str(c && c.email);
}

/**
 * @param {object} college      lean College document
 * @param {object[]} students   lean Candidate documents with collegeId = college._id
 * @param {object[]} uploads    lean CollegeBulkUpload documents for the college
 */
function buildCollegeOverview(college, students = [], uploads = []) {
  // ---- Departments: what the college declared + what the enrolled students actually say.
  const deptMap = new Map();
  const touch = (name) => {
    const key = str(name).toLowerCase();
    if (!key) return null;
    if (!deptMap.has(key)) deptMap.set(key, { name: str(name), degrees: [], declaredStudents: 0, enrolledStudents: 0, placed: 0 });
    return deptMap.get(key);
  };
  for (const d of college.departments || []) {
    const row = touch(d.name);
    if (!row) continue;
    row.degrees = Array.isArray(d.degrees) ? d.degrees.map(str).filter(Boolean) : [];
    row.declaredStudents = Number(d.studentCount) || 0;
  }

  // ---- Graduation-year batches built from the students themselves.
  const yearMap = new Map();
  const placements = [];
  let placed = 0;
  for (const s of students) {
    const en = s.studentEnrollment || {};
    const dept = touch(en.department);
    if (dept) {
      dept.enrolledStudents += 1;
      const dg = str(en.degree);
      if (dg && !dept.degrees.some((x) => x.toLowerCase() === dg.toLowerCase())) dept.degrees.push(dg);
    }
    const yr = str(en.graduationYear) || "Not specified";
    if (!yearMap.has(yr)) yearMap.set(yr, { graduationYear: yr, students: 0, placed: 0 });
    const y = yearMap.get(yr);
    y.students += 1;

    const pl = s.placementLifecycle || {};
    if (str(pl.currentStatus).toUpperCase() === "PLACED") {
      placed += 1;
      y.placed += 1;
      if (dept) dept.placed += 1;
      placements.push({
        candidateId: String(s._id),
        name: candidateName(s),
        department: str(en.department),
        graduationYear: str(en.graduationYear),
        companyName: str(pl.placedCompanyName),
        role: str(pl.placedRole),
        ctc: str(pl.placedCtc),
        placedDate: pl.placedDate || null,
      });
    }
  }
  placements.sort((a, b) => new Date(b.placedDate || 0) - new Date(a.placedDate || 0));

  const graduationYears = [...yearMap.values()].sort((a, b) => String(b.graduationYear).localeCompare(String(a.graduationYear)));
  const uploadBatches = uploads.map((u) => ({
    id: String(u._id),
    batchName: str(u.batchName),
    fileName: str(u.fileName),
    uploadedBy: str(u.uploadedBy),
    totalRows: u.totalRows || 0,
    validRows: u.validRows || 0,
    duplicateRows: u.duplicateRows || 0,
    errorRows: u.errorRows || 0,
    status: str(u.status),
    uploadedAt: u.createdAt || null,
  }));

  const totalStudents = students.length;
  return {
    counts: {
      totalStudents,
      declaredStudents: Number(college.totalStudentsCount) || 0,
      departments: deptMap.size,
      batches: uploadBatches.length,
      placed,
      placementRate: totalStudents > 0 ? Math.round((placed / totalStudents) * 100) : 0,
    },
    batches: { uploads: uploadBatches, graduationYears },
    departments: [...deptMap.values()].sort((a, b) => b.enrolledStudents - a.enrolledStudents || a.name.localeCompare(b.name)),
    placements,
  };
}

module.exports = { buildCollegeOverview };
