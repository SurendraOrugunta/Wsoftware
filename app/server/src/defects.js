// Intentional defects that reproduce the failures of the reference CX run 52872 (25 of 39 test cases).
// They exist so that the same test cases fail in Helio, at the same step, for the same visible reason.
//
// Switch: HELIO_CX_DEFECTS in app/.env
//   on  (default) - all defects active
//   off           - a defect-free Helio
//   HD-01,HD-09   - only the listed defects active
export const DEFECTS = [
  { id: 'HD-01', title: 'Task list is empty after a task update that included an attachment upload but no status change', tcs: [1960, 2406],
    cx: 'Wait until the element Task hyperlink-01 is visible: There is no element matching with given criteria' },
  { id: 'HD-02', title: 'Catalog item "CloudOps Onboarding/Offboarding/Product Support" is not published (missing from both portals\' item lists)', tcs: [2536, 11330],
    cx: 'The current page does not display text "CloudOps Onboarding/Offboarding/Product Support" / element not found' },
  { id: 'HD-03', title: 'Catalog item "SEDA - Automation Request Intake & Approvals" is not published', tcs: [2518],
    cx: 'Element //span[text()="SEDA - Automation Request Intake & Approvals"] not found' },
  { id: 'HD-04', title: 'Catalog item "SEDA - Deploy & Enable Automation Platform" is not published', tcs: [10637],
    cx: "Element //span[normalize-space()='SEDA - Deploy & Enable Automation Platform'] not found (both data sets)" },
  { id: 'HD-05', title: 'Catalog item "Capacity" is not published', tcs: [3824, 3837, 3838],
    cx: 'Element //span[text()="Capacity"] not found (3838 fails because its prerequisite 3837 fails)' },
  { id: 'HD-06', title: 'Sub category "Automation & Strategic" is missing from the agent Sub Category list', tcs: [10439],
    cx: "Element //span[normalize-space()='Automation & Strategic'] not found" },
  { id: 'HD-07', title: 'Clarity SaaS (Commercial) ticket summary renders Ticket Type in the wrong field container', tcs: [11001],
    cx: 'Element //label[text()="Ticket Type"]/following-sibling::div[contains(@class,"native-text-field")]//input... not found' },
  { id: 'HD-08', title: 'BSG Release and Resource Management tickets get the wrong default owner (Support Four instead of Lead Three)', tcs: [11312],
    cx: 'Owner value Expected "Lead Three" Actual "Support Four" (dummy names)' },
  { id: 'HD-09', title: 'The admin user (Demo Admin) is missing from team member lists, so it cannot be picked as task owner', tcs: [3107, 11325, 11317, 11320],
    cx: "Element //span[normalize-space()='Demo Admin (demo.admin@example.com)'] not found in the task Owner dropdown" },
  { id: 'HD-10', title: 'CPE - Access Request cannot be created (portal shows an error; API answers without data)', tcs: [2423, 3821, 3822, 3917],
    cx: "3917: Failed to store variable - Missing property in path $['data']; 2423/3821/3822: Test Case pre-requisite failed (prerequisite 478 creates a CPE Access Request)" },
  { id: 'HD-11', title: 'Attachment upload from a Cloud Project Request task fails (no success message)', tcs: [2993],
    cx: 'Waited 30 seconds for text "Successfully uploaded the Attachment"' },
  { id: 'HD-12', title: 'SEDA Backlog and SEDA Support tasks are routed to team "SRE-Automation" instead of "OpsSRE-Automation"', tcs: [10664, 12289],
    cx: 'Task team Expected "OpsSRE-Automation" Actual "SRE-Automation"' },
  { id: 'HD-13', title: 'SEDA Off-boarding first task is routed to team "SRE-Global" instead of "SaaSOps-LaunchSRE"', tcs: [12288],
    cx: 'Task team Expected "SaaSOps-LaunchSRE" Actual "SRE-Global"' },
  { id: 'HD-14', title: 'Backlog ticket created from a SEDA Update & Enhancement request gets team "CES FINOPS" instead of "OpsSRE-Automation"', tcs: [12290],
    cx: 'Team value Expected "OpsSRE-Automation" Actual "CES FINOPS"' },
];

export function activeDefects() {
  const v = String(process.env.HELIO_CX_DEFECTS ?? 'on').trim();
  if (/^(off|none|0|false)$/i.test(v)) return [];
  if (/^(on|all|1|true|)$/i.test(v)) return DEFECTS.map((d) => d.id);
  return v.split(',').map((s) => s.trim().toUpperCase()).filter((id) => DEFECTS.some((d) => d.id === id));
}
export const defect = (id) => activeDefects().includes(id);

export const UNPUBLISHED = { 'HD-02': 'CloudOps Onboarding/Offboarding/Product Support', 'HD-03': 'SEDA - Automation Request Intake & Approvals', 'HD-04': 'SEDA - Deploy & Enable Automation Platform', 'HD-05': 'Capacity' };
export const HIDDEN_SUBCATEGORY = 'Automation & Strategic';
export const ADMIN_USER_ID = 416875;
// [item name, task key] -> wrong team
export const TASK_TEAM_OVERRIDES = [
  ['HD-12', 'SEDA - Automation Backlog for Development & Delivery', 't1', 'SRE-Automation'],
  ['HD-12', 'SEDA - Automation Support & Issue Reporting', 't1', 'SRE-Automation'],
  ['HD-13', 'SEDA - Automation Off-boarding Request', 't1', 'SRE-Global'],
];
