// Fictional, sanitised seed data for Helio ServiceDesk.
// All people, e-mails and company names are invented. Numeric ids of the
// requester (416875), SaaS Platform Engineering team (1709) and catalog ids
// match the ids used inside the CX REST payloads so those payloads work as-is.

export const ORG = { name: 'Example Corp', domain: 'example.com', supplier: 'Demo Supplier Ltd' };

const P = (id, name, login, extra = {}) => ({ id, name, email: `${login}@example.com`, login: `${login}@example.com`, ...extra });
export const USERS = [
  P(416875, 'Demo Admin', 'demo.admin', { initials: 'DA', division: 'Demo Division', location: 'Demo Remote Location',
    business_phone: '+1 (555) 010-0100', mobile_phone: '+1 (555) 010-0100', manager: 'Manager One', room: 'Unallocated',
    sub_company: 'Example Corp', supplier: 'Demo Supplier Ltd', okta_id: 'hx000101', start_date: '01-Jan-2024' }),
  { id: 230766, name: 'Demo Agent', email: 'demo.agent@example.net', login: 'demo.agent@example.net', initials: 'DA',
    division: 'Demo Division', location: 'Demo Remote Location', business_phone: '+1 (555) 010-0100',
    mobile_phone: '+1 (555) 010-0100', manager: 'Manager One', room: 'Unallocated', sub_company: 'Example Corp', supplier: 'Demo Supplier Ltd' },
  P(300001, 'Manager One', 'manager.one', { division: 'Demo Division', location: 'Demo HQ' }),
  P(300002, 'Owner One', 'owner.one'),
  P(203785, 'Approver One', 'approver.one'),
  P(300004, 'Tester Two', 'tester.two'),
  P(300005, 'Tester Three', 'tester.three'),
  P(300006, 'Lead Three', 'lead.three'),
  P(300007, 'Lead Four', 'lead.four'),
  P(300008, 'Lead Five', 'lead.five'),
  P(300009, 'Lead Six', 'lead.six'),
  P(300010, 'Lead Two', 'lead.two'),
  P(300011, 'Lead One', 'lead.one'),
  P(300012, 'Analyst One', 'analyst.one'),
  P(300013, 'Engineer One', 'engineer.one'),
  P(300014, 'Watcher Alpha', 'watcher.alpha'),
  P(300015, 'Watcher Bravo', 'watcher.bravo'),
  P(300016, 'Reviewer One', 'reviewer.one'),
  P(300017, 'Requester Two', 'requester.two'),
  P(300018, 'Support One', 'support.one'),
  P(300019, 'Support Two', 'support.two'),
  P(300020, 'Support Three', 'support.three'),
  P(300021, 'Support Four', 'support.four'),
  { id: 205969, name: 'svc-chatbot ', email: 'svc-chatbot@example.com', login: 'svc-chatbot@example.com', is_agent: 0 },
  P(300022, 'Test PDL', 'test.pdl', { is_agent: 0 }),
];

// team name -> [id, lead, members]
const everyone = ['Demo Admin', 'Tester Three', 'Tester Two', 'Analyst One', 'Engineer One', 'Watcher Alpha'];
export const TEAMS = [
  [1701, 'BSG-LAB-ADMINS', 'Owner One'],
  [1709, 'SaaS Platform Engineering', 'Approver One'],
  [1710, 'Software Portfolio Management', 'Lead Three'],
  [1711, 'CES FINOPS', 'Lead Four'],
  [1712, 'Vendor Admin', 'Lead Five'],
  [1713, 'CES CloudOps Admin', 'Lead Five'],
  [1714, 'SaaSOps-LaunchSRE', 'Lead Six'],
  [1715, 'SaaS PPM Dev Ops - L3', 'Lead Two'],
  [1716, 'SaaS Database - L2', 'Lead Two'],
  [1717, 'CloudOps-Automations-Champions', 'Lead One'],
  [1718, 'OpsSRE-Automation', 'Lead One'],
  [1719, 'CloudOps-Automations-Gatekeepers', 'Lead One'],
  [1720, 'CloudOps-Automations-TZL', 'Lead One'],
  [1721, 'SaaS Ops Service Managers', 'Manager One'],
  [1722, 'Data & Analytics', 'Tester Three'],
  [1723, 'REQ Vendor SaaS Admin', 'Lead Five'],
  [1724, 'Application Owners', 'Reviewer One'],
  [1725, 'SRE-Automation', 'Lead One'],
  [1726, 'SRE-Global', 'Lead Six'],
].map(([id, name, lead]) => ({ id, name, lead, members: [...new Set([lead, ...everyone])] }));

// [id, name, parentId, sort]
export const CATEGORIES = [
  [279, 'CES', null, 1], [284, 'CloudOps', null, 2], [290, 'FinOps Sec/Risk/Compliance', null, 3],
  [288, 'CPE', null, 4], [307, 'Clarity', null, 5], [310, 'ConnectAll', null, 6],
  [4432, 'BSG LABs', 279, 1], [4433, 'FedRAMP', 279, 2], [4434, 'FPS', 279, 3],
  [4445, 'Automation & Strategic', 284, 1], [4446, 'CloudOps', 284, 2],
  [4450, 'FinOps Sec/Risk/Compliance', 290, 1], [4436, 'CPE', 288, 1], [4470, 'Clarity', 307, 1], [4480, 'ConnectAll', 310, 1],
];

export const LISTS = {
  businessServices: ['AI Platform and Services', 'CES Vendor', 'CloudOps Tools - Agentic AI', 'Carbon Black', 'Carbon Black - Augmentation', 'Carbon Black - Host Based Firewall', 'Clarity PPM'],
  tenants: ['AOD-COMMON', 'AODNETOPS', 'ANS', 'APIM', 'CES-CORE'],
  orgs: ['example.com'],
  environments: ['Production', 'Verify', 'Demo', 'Development'],
};

const BJ = (slot) => ({ slot, name: 'Business Justification', type: 'textarea', req: true });
const DESC = (slot, req = true) => ({ slot, name: 'Description', type: 'textarea', req });
const BS_YN = (slot, name = 'Does this Request Relate to a specific Business service?', req = true) => ({ slot, name, type: 'select', req, options: ['No', 'Yes'] });

const SLA = (prefix) => ({ response: `${prefix} REQ ACK (24Hrs)`, resolution: `${prefix} REQ RES (5 Business Days)` });

const FAQ_BSG = [
  ['What will I receive with this request?', 'This Service catalog consists of all the BSG LAB related service requests, choose appropriate Request types to get the right support."'],
  ['Who should apply ?', 'Example Corp software group associated BU LAB owners and users'],
  ['Who will need to approve?', "Requester's Manager"],
  ['When will I receive this item or service?', "After the request is approved by both Requester's Manager and service owner, the request will be full filled within 5 working days.\u00a0"],
  ['Where can I get more information?', 'Follow LAB support confluence page for more information'],
  ['Special Instructions', "Make sure to properly fill up the required Project name and necessary information's to avoid the request fulfillment time decay"],
];

// Item definitions. slot = 1-based position of the field inside #fields-container
// (positions 1-14 are reserved for hidden system fields, as in the reference DOM).
export const ITEMS = [
  {
    id: 2975, name: 'BSG Labs Request', cat: 279, sub: 4432, team: 'BSG-LAB-ADMINS', owner: 'Owner One',
    approvals: [{ desc: 'Immediate Manager', approver: 'manager' }],
    tasks: [{ key: 't1', subject: 'Provision request', team: 'BSG-LAB-ADMINS' }],
    sla: SLA('BSG-LAB-ADMIN'), faq: FAQ_BSG,
    fields: [
      { slot: 15, name: 'Request Type', type: 'select', req: true, options: ['Backup Add/remove Request', 'GCP LAB Network - New subnet Request', 'GCP LAB Other Requests', 'GCP LAB Self Service Portal Access Request', 'IAM - GCP LAB Project and resources Access Request', 'LAB Cloud Resources Quota Management', 'LAB Firewall Change Request'] },
      { slot: 17, name: 'Type of request', type: 'select', req: true, options: ['add systems to backup', 'remove systems from backup'], showIf: ['Request Type', 'Backup Add/remove Request'] },
      { slot: 16, name: 'Firewall Change Request Template', type: 'html', showIf: ['Request Type', 'LAB Firewall Change Request'], html: '<p>Firewall change request template. Download, fill in and attach it to this request.</p>' },
      { slot: 18, name: 'What resources needs to be backed up?', type: 'multiselect', req: true, options: ['Database', 'GCP Compute Engine', 'GCVE VM'], showIf: ['Request Type', 'Backup Add/remove Request'] },
      { slot: 19, name: 'Have you fulfilled the FW CR form with enough info and attached with this request?', type: 'checkbox', showIf: ['Request Type', 'LAB Firewall Change Request'] },
      { slot: 23, name: 'Project Name & ID', type: 'text', req: true, eupId: 'ccContact' },
      { slot: 25, name: 'Enable Bot Notification', type: 'checkbox', hidden: true },
      BJ(31),
    ],
  },
  {
    id: 3384, name: 'CPE - Access Request', cat: 288, sub: 4436, team: 'SaaS Platform Engineering', owner: 'Approver One',
    approvals: [
      { desc: 'Immediate Manager', approver: 'manager' },
      { desc: 'Application Owner Approval Group (Dynamic)', approver: { team: 'Application Owners' } },
      { desc: 'SaaS Platform Engg Team Approval', approver: { team: 'SaaS Platform Engineering' } },
      { desc: 'Break Glass Security Approval', approver: { team: 'SaaS Platform Engineering' }, when: ['Access Level', 'Break Glass'] },
    ],
    tasks: [{ key: 't1', subject: 'Task for SaaS Platform Engineering', team: 'SaaS Platform Engineering', short: 'Task for SaaS Platform Engineering' }],
    sla: { response: 'SPE REQ ACK (24Hrs)', resolution: 'SPE REQ RES (5 Business Days )' },
    fields: [
      { slot: 15, name: 'Team', type: 'select', options: ['Legacy', 'Modern'] },
      { slot: 16, name: 'Cloud Name', type: 'select', options: ['GCP', 'AWS', 'Azure'] },
      { slot: 17, name: 'Tenant/Product Group', type: 'lookup', req: true, list: 'tenants' },
      { slot: 18, name: 'Org', type: 'lookup', req: true, list: 'orgs' },
      { slot: 19, name: 'Environment', type: 'lookup', req: true, list: 'environments' },
      { slot: 20, name: 'Access Level', type: 'select', req: true, options: ['Break Glass', 'Exception', 'Level 1 - Read', 'Level 2 - Deploy'] },
      { slot: 21, name: 'Action', type: 'select', req: true, options: ['Add', 'Remove'] },
      { slot: 22, name: 'Is Access Request for Service Account?', type: 'select', req: true, options: ['No', 'Yes'] },
      { slot: 23, name: 'Provide Service Account Details', type: 'text', req: true, showIf: ['Is Access Request for Service Account?', 'Yes'] },
      DESC(24), BJ(25),
      { slot: 26, name: 'Users', type: 'users', req: true },
      { slot: 27, name: 'Selected Users', type: 'text', hidden: true },
    ],
  },
  {
    id: 3390, name: 'Cloud Project Request', cat: 288, sub: 4436, team: 'SaaS Platform Engineering', owner: 'Approver One',
    approvals: [
      { desc: 'Immediate Manager', approver: 'manager' },
      { desc: 'Application Owner Approval Group (Dynamic)', approver: { team: 'Application Owners' } },
      { desc: 'SaaS Platform Engg Team Approval', approver: { team: 'SaaS Platform Engineering' } },
    ],
    tasks: [{ key: 't1', subject: 'Task for SaaS Platform Engineering', team: 'SaaS Platform Engineering', short: 'Task for SaaS Platform Engineering' }],
    sla: { response: 'SPE REQ ACK (24Hrs)', resolution: 'SPE REQ RES (5 Business Days )' },
    fields: [
      { slot: 15, name: 'Project Owner Name', type: 'user', req: true },
      { slot: 16, name: 'Request Type', type: 'select', req: true, options: ['Create Project', 'Modify Project', 'Delete Project'] },
      { slot: 17, name: 'Tenant/Product Group', type: 'select', req: true, options: ['AOD-COMMON', 'ANS', 'APIM', 'CES-CORE'] },
      { slot: 18, name: 'Cloud Provider', type: 'select', req: true, options: ['AWS', 'Azure', 'GCP'] },
      { slot: 19, name: 'Cloud Regions', type: 'select', options: ['af-south-1-Africa (Cape Town)', 'ap-east-1-Asia Pacific (Hong Kong)', 'us-east-1-US East (N. Virginia)'] },
      { slot: 20, name: 'Domain Name', type: 'select', req: true, options: ['AWS', 'Azure', 'GCP'] },
      { slot: 21, name: 'Environment', type: 'select', options: ['Demo', 'Development', 'Production'] },
      { slot: 23, name: 'Project/Subscription/Account Name', type: 'text' },
      { slot: 24, name: 'Example Corp Division (Finops_productBu)', type: 'select', req: true, options: ['ANS', 'CES', 'SED'] },
      { slot: 25, name: 'Product Family (Finops_productFamily)', type: 'select', req: true, options: ['ANSCOMMON', 'AVI LOAD BALANCER', 'LASTLINE'] },
      { slot: 26, name: 'Product Mid Family (Finops_productMidFamily)', type: 'select', req: true, options: ['ANSCOMMON'] },
      { slot: 27, name: 'Product Sub Family (Finops_productSubFamily)', type: 'select', req: true, options: ['ANSCOMMON', 'CODEASSIST'] },
      { slot: 28, name: 'Expense type (Finops_expenseType)', type: 'select', req: true, options: ['COGS', 'R&D', 'SG&A'] },
      { slot: 29, name: 'Network (No of IPs)', type: 'select', options: ['256', '512', '1024', '2048'] },
      { slot: 30, name: 'Project Description (Finops_description)', type: 'textarea', req: true },
      { slot: 33, name: 'Custom Tag4 (Finops_customTag4)', type: 'select', req: true, options: ['FEDRAMP', 'NON-FEDRAMP'] },
      BJ(34),
      { slot: 35, name: 'Essential Contact(s)', type: 'chips', req: true },
    ],
  },
  {
    id: 3391, name: 'Capacity', cat: 284, sub: 4446, team: 'Data & Analytics', owner: 'Tester Three',
    approvals: [{ desc: 'Immediate Manager', approver: 'manager' }],
    tasks: [{ key: 't1', subject: 'Capacity - Task 1', team: 'Data & Analytics', short: 'Capacity - Task 1' }],
    sla: { response: 'Data & Analytics REQ-ACK (24Hrs)', resolution: 'Data & Analytics REQ RES (5 Business Days)' },
    fields: [
      { slot: 15, name: 'Request Type', type: 'select', req: true, options: ['New CloudOps Measure/Metric', 'Capacity Review', 'Report Change'] },
      DESC(16), BJ(17),
    ],
  },
  {
    id: 3393, name: 'BSG Release and Resource Management', cat: 307, sub: 4470, team: 'Software Portfolio Management', owner: 'Lead Three',
    approvals: [{ desc: 'Immediate Manager', approver: 'manager' }],
    tasks: [{ key: 't1', subject: 'Provision request', team: 'Software Portfolio Management' }],
    fields: [
      { slot: 15, name: 'Request Type', type: 'select', req: true, options: ['Release Management', 'Resource Management', 'Value Stream Management'] },
      DESC(16), BJ(17),
    ],
  },
  {
    id: 3394, name: 'CES FinOps Security', cat: 290, sub: 4450, team: 'CES FINOPS', owner: 'Lead Four',
    approvals: [],
    tasks: [{ key: 't1', subject: 'Provision request', team: 'CES FINOPS' }],
    fields: [
      { slot: 15, name: 'Request Type', type: 'select', req: true, options: ['Firewall Audit Review', 'Quarterly Access Review', 'Vulnerability Management'] },
      BS_YN(16),
      { slot: 17, name: 'Please Select a Business Service', type: 'select', req: true, list: 'businessServices', showIf: ['Does this Request Relate to a specific Business service?', 'Yes'] },
      BJ(18),
    ],
  },
  {
    id: 3395, name: 'TPR Admin', cat: 284, sub: 4446, team: 'Vendor Admin', owner: 'Lead Five',
    approvals: [{ desc: 'Service Owner Approval', approver: { team: 'REQ Vendor SaaS Admin' }, group: 'REQ Vendor SaaS Admin' }],
    tasks: [{ key: 't1', subject: 'Provision Request', team: 'CES CloudOps Admin', short: 'Provision Request' }],
    sla: SLA('Vendor Admin'),
    fields: [
      { slot: 15, name: 'Request Type', type: 'select', req: true, options: ['Account Access - Dev Instance', 'Automation / Integration - Update / Create', 'Bulk Records - Update', 'Business Services - Update / Create', 'Central Mail Management', 'Monitoring/Incident Configuration', 'On-Call - Create', 'Reporting & Dashboards - Create / Update', 'Service Catalog - Update / Create', 'Transfer service to ServiceOps', 'User & Group - Update / Create', 'Vendor UI / BI - Enhancement / Update', 'Workflow & Business Rules - Update / Create'] },
      DESC(16), BJ(17),
      { slot: 18, name: 'Does this relate to a Business Service?', type: 'select', req: true, options: ['No', 'Yes'] },
      { slot: 19, name: 'Business Service :', type: 'lookup', list: 'businessServices', showIf: ['Does this relate to a Business Service?', 'Yes'] },
    ],
  },
  {
    id: 3396, name: 'CloudOps Onboarding/Offboarding/Product Support', cat: 284, sub: 4446, team: 'SaaSOps-LaunchSRE', owner: 'Lead Six',
    approvals: [],
    tasks: [{ key: 't1', subject: 'Launch SRE - Task 1', team: 'SaaSOps-LaunchSRE', short: 'Launch SRE - Task 1' }],
    sla: SLA('SaaSOps-LaunchSRE'),
    onCreate: { message: { when: ['Type -', 'CloudOps Onboarding'], text: 'Onboarding RITM created: The onboarding catalog request has been created for this ticket' } },
    fields: [
      { slot: 15, name: 'Type -', type: 'select', req: true, options: ['CloudOps Offboarding', 'CloudOps Onboarding', 'Existing Product Support'] },
      DESC(16), BJ(17),
      BS_YN(18, 'Does this Request Relate to a specific Business service?', false),
      { slot: 19, name: 'Please Select a Business Service', type: 'select', req: true, list: 'businessServices', showIf: ['Does this Request Relate to a specific Business service?', 'Yes'] },
    ],
  },
  {
    id: 3397, name: 'SEDA - Automation Request Intake & Approvals', cat: 284, sub: 4445, team: 'CloudOps-Automations-TZL', owner: 'Lead One',
    approvals: [],
    tasks: [{ key: 't1', subject: 'Task for CloudOps-Automations-TZL', team: 'CloudOps-Automations-TZL', short: 'Discovery: Review the Automation Request',
      fields: [{ name: 'Discovery Outcome', type: 'select', options: ['Automatable', 'Not Automatable'] }, { name: 'Automation Effort Size', type: 'select', req: true, options: ['Small (40 Hours)', 'Medium (80 Hours)', 'Large (160 Hours)'] }],
      onClose: { child: 'SEDA - Automation Backlog for Development & Delivery', when: ['Discovery Outcome', 'Automatable'], message: 'The RITM for Automation Backlog for Development & Delivery has been created' } }],
    fields: [
      { slot: 15, name: 'Request Type', type: 'select', req: true, options: ['Create - New Automation', 'Update - Existing Automation'] },
      { slot: 16, name: 'Is this automation request reviewed with your manager?', type: 'select', req: true, options: ['No', 'Yes'] },
      { slot: 17, name: 'Sub Category', type: 'select', req: true, tabindex: 1010, options: ['Incident Automation', 'Request Automation', 'Change Automation'] },
      { slot: 18, name: 'Business Service', type: 'select', req: true, list: 'businessServices' },
      DESC(19),
      { slot: 20, name: 'Summary', type: 'text', req: true },
      { slot: 21, name: 'AlertID', type: 'text', req: true },
      { slot: 22, name: 'Current Process Method', type: 'select', req: true, options: ['Manual (Hands On)', 'Semi Automated'] },
      { slot: 23, name: 'Runbook Link', type: 'text', req: true },
      { slot: 24, name: 'Script Location', type: 'text' },
      { slot: 26, name: 'Frequency Period', type: 'select', req: true, options: ['Daily', 'Weekly', 'Monthly'] },
      { slot: 27, name: 'Occurrences per Period', type: 'number', req: true, htmlId: 'numberInput0.7323359884128795' },
      { slot: 28, name: 'Processing Time Per Occurrence', type: 'number', req: true, htmlId: 'numberInput0.6382811333112351' },
    ],
  },
  {
    id: 2988, name: 'SEDA - Automation Backlog for Development & Delivery', cat: 284, sub: 4445, team: 'CloudOps-Automations-Champions', owner: 'Lead One',
    approvals: [],
    tasks: [
      { key: 't1', subject: 'Task for CloudOps-Automations-Champions', team: 'OpsSRE-Automation', short: 'Automation Lifecycle Task: Design, Development and Testing',
        onSubStatus: { 'Move To Review': { create: 'peer', unique: 'Peer review task [0] Already Exists: The SCTASK for peer review has already been created and exists.' } } },
      { key: 'peer', manual: true, subject: 'Task for CloudOps-Automations-Gatekeepers', team: 'CloudOps-Automations-Gatekeepers', short: 'Peer Review: Review and Approve the Automation Request',
        fields: [{ name: 'Automation Approvals', type: 'select', req: true, options: ['Approve', 'Reject'] }],
        onClose: { createWhen: ['Automation Approvals', 'Approve'], create: ['svcops', 'svcmgr'] } },
      { key: 'svcops', manual: true, subject: 'Task for CloudOps-Automations-TZL', team: 'CloudOps-Automations-TZL', short: 'Approval Task - SvcOps: Review the Automation Request' },
      { key: 'svcmgr', manual: true, subject: 'Approval Task - Service Manager', team: 'SaaS Ops Service Managers', short: 'Approval Task - Service Manager: Review the Automation Request' },
    ],
    fields: [
      { slot: 15, name: 'Request Type', type: 'select', options: ['Create - New Automation', 'Update - Existing Automation', 'Code Module Creations'] },
      { slot: 16, name: 'Sub Category', type: 'select', options: ['Incident Automation', 'Request Automation', 'Common scripts / playbooks'] },
      { slot: 17, name: 'Business Service', type: 'select', list: 'businessServices' },
      { slot: 18, name: 'AlertID', type: 'text' }, { slot: 19, name: 'Runbook Link', type: 'text' }, DESC(20, false),
      { slot: 21, name: 'Current Process Method', type: 'select', options: ['Manual (Hands On)', 'Semi Automated'] },
      { slot: 22, name: 'Script Location', type: 'text' },
      { slot: 23, name: 'Frequency Period', type: 'select', options: ['Daily', 'Weekly', 'Monthly'] },
      { slot: 24, name: 'Occurrences per Period', type: 'number' }, { slot: 25, name: 'Processing Time Per Occurrence', type: 'number' },
    ],
  },
  {
    id: 2998, name: 'SEDA - Automation Off-boarding Request', cat: 284, sub: 4445, team: 'SaaSOps-LaunchSRE', owner: 'Lead Six',
    approvals: [],
    tasks: [
      { key: 't1', subject: 'Task for SaaSOps-LaunchSRE', team: 'SaaSOps-LaunchSRE', short: 'Deactivate or Remove Automation from Production & Archive Documentation', onClose: { create: ['t2'] } },
      { key: 't2', manual: true, subject: 'Task for CloudOps-Automations-Champions', team: 'CloudOps-Automations-Champions', short: 'Deactivate or Remove Automation from Production & Archive Documentation' },
    ],
    fields: [
      { slot: 15, name: 'Category', type: 'select', options: ['Incident Automation', 'Request Automation'] },
      { slot: 16, name: 'Business Service', type: 'select', list: 'businessServices' },
      { slot: 17, name: 'Automation Information', type: 'textarea', req: true }, BJ(18),
    ],
  },
  {
    id: 3015, name: 'SEDA - Automation Support & Issue Reporting', cat: 284, sub: 4445, team: 'CloudOps-Automations-Champions', owner: 'Lead One',
    approvals: [],
    tasks: [{ key: 't1', subject: 'Task for CloudOps-Automations-Champions', team: 'OpsSRE-Automation',
      shortBy: ['Request Type', { 'Support Requests': 'Admin Support Request', 'Report an Issue': 'Report issues or Admin Support Request' }],
      fields: [{ name: 'Automation Task Type', type: 'select', options: ['Admin Support', 'Report Issue'] }],
      presetBy: ['Request Type', { 'Support Requests': { 'Automation Task Type': 'Admin Support' }, 'Report an Issue': { 'Automation Task Type': 'Report Issue' } }] }],
    fields: [
      { slot: 15, name: 'Request Type', type: 'select', req: true, options: ['Support Requests', 'Report an Issue'] },
      { slot: 16, name: 'Business Service', type: 'select', list: 'businessServices' }, DESC(17), BJ(18),
    ],
  },
  {
    id: 3018, name: 'SEDA - Automation Update & Enhancement Request', cat: 284, sub: 4445, team: 'CloudOps-Automations-TZL', owner: 'Lead One',
    approvals: [],
    tasks: [],
    onCreate: { child: 'SEDA - Automation Backlog for Development & Delivery', message: 'The RITM for Automation Backlog for Development & Delivery has been created' },
    fields: [
      { slot: 15, name: 'Request Type', type: 'select', req: true, options: ['Code Module Creations', 'Enhancement - Existing Automation'] },
      { slot: 16, name: 'Sub Category', type: 'select', options: ['Common scripts / playbooks', 'Incident Automation'] },
      { slot: 17, name: 'Business Service', type: 'select', list: 'businessServices' },
      { slot: 18, name: 'AlertID', type: 'text' }, { slot: 19, name: 'Runbook Link', type: 'text' }, DESC(20),
    ],
  },
  {
    id: 3020, name: 'SEDA - Deploy & Enable Automation Platform', cat: 284, sub: 4445, team: 'SaaS Platform Engineering', owner: 'Approver One',
    approvals: [],
    tasks: [
      { key: 't1', subject: 'Task for Saas Platform Engineering', team: 'SaaS Platform Engineering', short: 'SEDA Environment Provisioning Task', onClose: { create: ['t2'] } },
      { key: 't2', manual: true, subject: 'Task for SaaSOps-LaunchSRE', team: 'SaaSOps-LaunchSRE', short: 'Documentation: Update Infrastructure Blueprint with platform details',
        onClose: { createWhen: ['Product Escalation Method', 'JIRA - BSG'], create: ['t3'] } },
      { key: 't3', manual: true, subject: 'Task for SaaSOps-LaunchSRE', team: 'SaaSOps-LaunchSRE', short: 'JIRA - BSG Automation User Access Request' },
    ],
    fields: [
      { slot: 15, name: 'Business Service', type: 'select', req: true, list: 'businessServices' },
      { slot: 16, name: 'Product Escalation Method', type: 'select', req: true, options: ['JIRA - BSG', 'JSD'] },
      DESC(17), { slot: 18, name: 'Project Details', type: 'text', req: true }, BJ(19),
    ],
  },
  {
    id: 3392, name: 'Clarity SaaS (Commercial)', cat: 307, sub: 4470, team: 'SaaS PPM Dev Ops - L3', owner: 'Lead Two',
    teamBy: ['Category', { 'Support Triage': ['SaaS Database - L2', 'Lead Two'] }],
    approvals: [],
    tasks: [{ key: 't1', subject: 'Provision request', team: '$ticketTeam' }],
    fields: [
      { slot: 15, name: 'Category', type: 'select', req: true, options: ['Config Update', 'Support Triage'] },
      { slot: 16, name: 'Sub Category', type: 'select', req: true, options: ['Addins/Pluggins', 'Clarity Config Issue', 'Performance'] },
      DESC(17), BJ(18),
    ],
  },
  // Items listed in the catalog without evidenced forms (U2): minimal form.
  ...[['FedRAMP Request', 279, 4433, 3401], ['VM Armorcode Service Request', 279, 4434, 3402], ['VPAT Mgmt Service Request', 279, 4434, 3403],
    ['FinOps Service Request', 279, 4434, 3404], ['ServiceOps Request', 284, 4446, 3405], ['CPE Catalog Form Request', 284, 4446, 3406],
    ['CPE - Cloud Platform Engineering', 288, 4436, 3407], ['CPE - Cloud Security Request', 288, 4436, 3408], ['ConnectAll Request', 310, 4480, 3409]]
    .map(([name, cat, sub, id]) => ({ id, name, cat, sub, team: 'CES CloudOps Admin', owner: 'Lead Five', approvals: [], tasks: [{ key: 't1', subject: 'Provision request', team: 'CES CloudOps Admin' }], fields: [DESC(15), BJ(16)], minimal: true })),
];

// Historical tickets referenced by the SLA data-driven test data (profiles 57/58).
export const HISTORY_TICKETS = [
  { display_id: 'BSR4522230', item: 'Capacity', start: '2026-06-12T12:54:36' },
  { display_id: 'BSR4522227', item: 'CPE - Access Request', start: '2026-10-12T14:40:28' },
  { display_id: 'BSR8492268', item: 'CPE - Access Request', start: '2026-10-14T10:39:55' },
  { display_id: 'BSR8492186', item: 'BSG Labs Request', start: '2026-10-09T11:48:09' },
  { display_id: 'BSR8492195', item: 'TPR Admin', start: '2026-10-09T12:25:26' },
  { display_id: 'BSR8633721', item: 'BSG Labs Request', start: '2026-11-24T14:51:46' },
  { display_id: 'BSR8633726', item: 'TPR Admin', start: '2026-11-24T15:22:46' },
];
