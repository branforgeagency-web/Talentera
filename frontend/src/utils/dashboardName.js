// The dashboard name shown at the top for each company login.
const NAMES = {
  hr_manager: "HR Manager Dashboard",
  training_manager: "Training Manager Dashboard",
  technical_admin: "Technical Dashboard",
  finance_admin: "Finance Dashboard",
  branch_admin: "Branch Admin Dashboard",
  recruiter: "Recruiter Dashboard",
  viewer: "Viewer Dashboard",
  panel_member: "Panel Member Dashboard",
  hr_member: "HR Executive Dashboard",
};

// No team login means the company's own login: the main admin.
export function dashboardName(teamUser) {
  if (!teamUser) return "Main Admin Dashboard";
  return NAMES[teamUser.role] || "Team Dashboard";
}
