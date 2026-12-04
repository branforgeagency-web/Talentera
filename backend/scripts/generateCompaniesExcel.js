const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);
const path = require('path');
const baseDir = 'C:/office websires/Talentera/backend';
require(path.join(baseDir, 'node_modules/dotenv')).config({ path: path.join(baseDir, '.env') });
const mongoose = require(path.join(baseDir, 'node_modules/mongoose'));
const ExcelJS = require(path.join(baseDir, 'node_modules/exceljs'));

async function exportToExcel() {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 20000 });
  const db = mongoose.connection.db;

  const companies = await db.collection('companies').find({}).toArray();
  const jobs = await db.collection('jobs').find({}).toArray();
  const applications = await db.collection('applications').find({}).toArray();

  console.log(`Fetched ${companies.length} companies, ${jobs.length} jobs, ${applications.length} applications.`);

  // Create workbook
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Talentera Platform';
  workbook.lastModifiedBy = 'Talentera Admin';
  workbook.created = new Date();
  workbook.modified = new Date();

  // Helper for styling headers
  function styleHeader(row) {
    row.font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    row.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F1B3D' } // Navy
    };
    row.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    row.height = 28;
  }

  // -------------------------------------------------------------
  // SHEET 1: REGISTERED COMPANIES
  // -------------------------------------------------------------
  const compSheet = workbook.addWorksheet('Registered Companies', {
    views: [{ showGridLines: true }]
  });

  compSheet.columns = [
    { header: 'Company ID', key: 'id', width: 26 },
    { header: 'Company Name', key: 'companyName', width: 28 },
    { header: 'Legal Entity Name', key: 'legalName', width: 28 },
    { header: 'Login Email', key: 'email', width: 30 },
    { header: 'Contact Person (POC)', key: 'pocName', width: 22 },
    { header: 'POC Designation', key: 'pocTitle', width: 20 },
    { header: 'POC Mobile / Phone', key: 'mobile', width: 18 },
    { header: 'POC Email', key: 'pocEmail', width: 28 },
    { header: 'KYC Status', key: 'kycStatus', width: 16 },
    { header: 'Verified Account', key: 'isVerified', width: 16 },
    { header: 'Subscription Plan', key: 'plan', width: 18 },
    { header: 'GSTIN', key: 'gstin', width: 18 },
    { header: 'PAN Number', key: 'pan', width: 15 },
    { header: 'CIN / Reg No', key: 'cin', width: 18 },
    { header: 'Headquarters', key: 'headquarters', width: 22 },
    { header: 'City', key: 'city', width: 16 },
    { header: 'State', key: 'state', width: 18 },
    { header: 'Pincode', key: 'pincode', width: 12 },
    { header: 'Company Size', key: 'size', width: 16 },
    { header: 'Website', key: 'website', width: 26 },
    { header: 'Year Established', key: 'yearEstablished', width: 16 },
    { header: 'Departments', key: 'departments', width: 28 },
    { header: 'Operating Branches', key: 'branches', width: 28 },
    { header: 'Jobs Posted', key: 'jobsCount', width: 14 },
    { header: 'Total Applicants', key: 'applicantsCount', width: 16 },
    { header: 'Registered At', key: 'createdAt', width: 18 },
    { header: 'About / Overview', key: 'about', width: 45 }
  ];

  styleHeader(compSheet.getRow(1));

  companies.forEach((c) => {
    const s1a = c.stage1a || {};
    const s1b = c.stage1b || {};
    const s2 = c.stage2 || {};
    const cp = c.candidateProfile || {};

    const compJobs = jobs.filter(j => String(j.companyId) === String(c._id) || String(j.company) === String(c._id));
    const compApps = applications.filter(a => String(a.companyId) === String(c._id));

    const row = compSheet.addRow({
      id: String(c._id),
      companyName: c.companyName || s1a.cname || cp.name || 'N/A',
      legalName: s1a.legalName || s1a.cname || c.companyName || '',
      email: c.email || '',
      pocName: s1b.pocname || c.contactName || '',
      pocTitle: s1b.poctitle || '',
      mobile: s1b.pocmobile || c.mobile || '',
      pocEmail: s1b.pocemail || c.email || '',
      kycStatus: (c.kycStatus || 'pending').toUpperCase(),
      isVerified: c.isVerified ? 'YES' : 'NO',
      plan: (c.plan || 'free').toUpperCase(),
      gstin: s1a.gstin || '',
      pan: s1a.pan || '',
      cin: s1a.cin || '',
      headquarters: s2.hq || cp.headquarters || s1a.city || '',
      city: s1a.city || s2.city || '',
      state: s1a.state || s2.state || '',
      pincode: s1a.pincode || '',
      size: s2.size || cp.size || '',
      website: s2.website || cp.website || '',
      yearEstablished: s1a.yoi || cp.yearEstablished || '',
      departments: Array.isArray(cp.departments) ? cp.departments.join(', ') : (s2.departments || ''),
      branches: Array.isArray(cp.branches) ? cp.branches.join(', ') : (s2.branches || ''),
      jobsCount: compJobs.length || (c.jobId ? 1 : 0),
      applicantsCount: compApps.length,
      createdAt: c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN') : '',
      about: cp.about || s2.about || ''
    });

    row.font = { name: 'Segoe UI', size: 10 };
    row.alignment = { vertical: 'middle', horizontal: 'left' };
    row.height = 22;

    // Status coloring
    const kycCell = row.getCell('kycStatus');
    if (kycCell.value === 'VERIFIED') {
      kycCell.font = { bold: true, color: { argb: 'FF15803D' } }; // green
    } else if (kycCell.value === 'UNDER_REVIEW') {
      kycCell.font = { bold: true, color: { argb: 'FFB45309' } }; // amber
    }
  });

  // -------------------------------------------------------------
  // SHEET 2: ACTIVE & POSTED JOBS
  // -------------------------------------------------------------
  const jobSheet = workbook.addWorksheet('Posted Jobs & Openings', {
    views: [{ showGridLines: true }]
  });

  jobSheet.columns = [
    { header: 'Job ID / Code', key: 'jobCode', width: 18 },
    { header: 'Job Title', key: 'title', width: 28 },
    { header: 'Company Name', key: 'companyName', width: 28 },
    { header: 'Role / Track', key: 'roleTrack', width: 20 },
    { header: 'Location(s)', key: 'location', width: 24 },
    { header: 'Work Mode', key: 'workMode', width: 15 },
    { header: 'Salary / CTC', key: 'salary', width: 18 },
    { header: 'Openings', key: 'openings', width: 12 },
    { header: 'Experience Req.', key: 'experience', width: 18 },
    { header: 'Approval Status', key: 'approvalStatus', width: 16 },
    { header: 'Is Active', key: 'isActive', width: 12 },
    { header: 'Total Applicants', key: 'applicantCount', width: 16 },
    { header: 'Posted Date', key: 'createdAt', width: 16 }
  ];

  styleHeader(jobSheet.getRow(1));

  jobs.forEach(j => {
    const parentComp = companies.find(c => String(c._id) === String(j.companyId));
    const compName = j.companyName || j.company || (parentComp ? parentComp.companyName : 'Unknown');
    const jobApps = applications.filter(a => String(a.jobId) === String(j._id) || a.jobCode === j.jobCode);

    const row = jobSheet.addRow({
      jobCode: j.jobCode || j.jobId || String(j._id),
      title: j.title || j.jobTitle || j.role || 'RCM Specialist',
      companyName: compName,
      roleTrack: j.track || j.role || j.specialization || 'Healthcare RCM',
      location: Array.isArray(j.locations) ? j.locations.join(', ') : (j.location || j.city || 'Pan-India'),
      workMode: j.workMode || j.jobType || 'Full-time / Onsite',
      salary: j.salaryRange || j.ctc || j.salary || 'Best in Industry',
      openings: j.vacancies || j.openings || j.headcount || 1,
      experience: j.experience || j.minExperience || 'Fresher / 0-2 yrs',
      approvalStatus: (j.approvalStatus || 'approved').toUpperCase(),
      isActive: j.isActive !== false ? 'YES' : 'NO',
      applicantCount: jobApps.length,
      createdAt: j.createdAt ? new Date(j.createdAt).toLocaleDateString('en-IN') : ''
    });

    row.font = { name: 'Segoe UI', size: 10 };
    row.alignment = { vertical: 'middle', horizontal: 'left' };
    row.height = 22;
  });

  // -------------------------------------------------------------
  // SHEET 3: HEALTHCARE RCM INDUSTRY DIRECTORY (From Website Hubs)
  // -------------------------------------------------------------
  const dirSheet = workbook.addWorksheet('RCM Industry Hubs Directory', {
    views: [{ showGridLines: true }]
  });

  dirSheet.columns = [
    { header: 'Company Name', key: 'name', width: 30 },
    { header: 'Industry Category', key: 'typeLabel', width: 22 },
    { header: 'Hub City', key: 'city', width: 18 },
    { header: 'State', key: 'state', width: 20 },
    { header: 'Hiring Focus', key: 'focus', width: 35 },
    { header: 'Status on Talentera', key: 'platformStatus', width: 22 }
  ];

  styleHeader(dirSheet.getRow(1));

  const hubDirectory = [
    // Mumbai
    { name: "Atos Healthcare", typeLabel: "RCM", city: "Mumbai", state: "Maharashtra", focus: "End-to-end Hospital Revenue Cycle Management", platformStatus: "Partner Network" },
    { name: "H2 RCM Healthcare", typeLabel: "BILLING/AR", city: "Mumbai", state: "Maharashtra", focus: "Medical Billing & Denial Management", platformStatus: "Partner Network" },
    { name: "Health Prime", typeLabel: "RCM", city: "Mumbai", state: "Maharashtra", focus: "Physician & Clinic Practice RCM", platformStatus: "Partner Network" },
    { name: "IKS Health", typeLabel: "BILLING/AR", city: "Mumbai", state: "Maharashtra", focus: "Clinical Support, Billing & Revenue Operations", platformStatus: "Partner Network" },
    { name: "Sagility Healthcare", typeLabel: "BILLING/AR", city: "Mumbai", state: "Maharashtra", focus: "US Payer & Provider Solutions", platformStatus: "Partner Network" },
    { name: "Ascent Business Solutions", typeLabel: "RCM", city: "Mumbai", state: "Maharashtra", focus: "Healthcare BPO & Accounts Receivable", platformStatus: "Partner Network" },
    // Chennai
    { name: "Access Healthcare", typeLabel: "RCM", city: "Chennai", state: "Tamil Nadu", focus: "Hospital & Health System RCM Automation", platformStatus: "Registered / Live" },
    { name: "Omega Healthcare", typeLabel: "MEDICAL CODING", city: "Chennai", state: "Tamil Nadu", focus: "AAPC/AHIMA Certified Specialty Coding", platformStatus: "Registered / Live" },
    { name: "GeBBS Healthcare Solutions", typeLabel: "BILLING/AR", city: "Chennai", state: "Tamil Nadu", focus: "HIM, Coding & Revenue Integrity", platformStatus: "Partner Network" },
    { name: "Vee Technologies", typeLabel: "MEDICAL CODING", city: "Chennai", state: "Tamil Nadu", focus: "Inpatient, Outpatient & Risk Adjustment Coding", platformStatus: "Partner Network" },
    { name: "AGS Health", typeLabel: "RCM", city: "Chennai", state: "Tamil Nadu", focus: "Healthcare Analytics & Revenue Cycle Advisory", platformStatus: "Registered / Live" },
    { name: "CareStack", typeLabel: "BILLING/AR", city: "Chennai", state: "Tamil Nadu", focus: "Dental Practice Management & Cloud RCM", platformStatus: "Partner Network" },
    // Hyderabad
    { name: "Optum Global Solutions", typeLabel: "RCM", city: "Hyderabad", state: "Telangana", focus: "UnitedHealth Group Clinical & RCM Services", platformStatus: "Partner Network" },
    { name: "CorroHealth", typeLabel: "MEDICAL CODING", city: "Hyderabad", state: "Telangana", focus: "Emergency, Inpatient & ProFee Coding", platformStatus: "Partner Network" },
    { name: "Legato Health Technologies", typeLabel: "BILLING/AR", city: "Hyderabad", state: "Telangana", focus: "Anthem/Elevance Healthcare Ops", platformStatus: "Partner Network" },
    { name: "R1 RCM Global", typeLabel: "RCM", city: "Hyderabad", state: "Telangana", focus: "Enterprise Hospital Revenue Optimization", platformStatus: "Partner Network" },
    // Bengaluru
    { name: "Episource Healthcare", typeLabel: "MEDICAL CODING", city: "Bengaluru", state: "Karnataka", focus: "Risk Adjustment & HCC Coding", platformStatus: "Partner Network" },
    { name: "Cognizant Healthcare BPO", typeLabel: "RCM", city: "Bengaluru", state: "Karnataka", focus: "Payer/Provider Claims Processing", platformStatus: "Partner Network" },
    { name: "Wipro HealthPlan", typeLabel: "BILLING/AR", city: "Bengaluru", state: "Karnataka", focus: "US Health Insurance & Claims Administration", platformStatus: "Partner Network" },
    // Coimbatore
    { name: "KGiSL Healthcare", typeLabel: "MEDICAL CODING", city: "Coimbatore", state: "Tamil Nadu", focus: "Specialty Medical Coding & Audit Services", platformStatus: "Partner Network" },
    { name: "Appasamy Healthcare BPO", typeLabel: "RCM", city: "Coimbatore", state: "Tamil Nadu", focus: "Ophthalmology & Surgical Billing", platformStatus: "Partner Network" },
    // Noida / Delhi NCR
    { name: "EXL Healthcare", typeLabel: "RCM", city: "Noida", state: "Uttar Pradesh", focus: "Analytics & Clinical Data Operations", platformStatus: "Partner Network" },
    { name: "Genpact Health Operations", typeLabel: "BILLING/AR", city: "Gurugram", state: "Haryana", focus: "US Commercial Claims & AR Collections", platformStatus: "Partner Network" }
  ];

  hubDirectory.forEach(d => {
    const row = dirSheet.addRow(d);
    row.font = { name: 'Segoe UI', size: 10 };
    row.alignment = { vertical: 'middle', horizontal: 'left' };
    row.height = 22;
  });

  // Save to file
  const outPath = path.join('c:/office websires/Talentera', 'Talentera_Companies_Data.xlsx');
  await workbook.xlsx.writeFile(outPath);
  console.log(`Excel exported successfully to: ${outPath}`);

  await mongoose.disconnect();
}

exportToExcel().catch(console.error);
