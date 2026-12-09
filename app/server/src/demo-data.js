// Dummy demo tickets so the application is not empty when you open it.
// They go through the normal business rules (approvals, tasks, notes, history) and use their own
// number ranges (BSR8600001..., SCTASK737001...) so the test cases still create BSR8700001 / SCTASK738601 first.
import { q } from './db.js';
import * as E from './engine.js';

const u = (name) => E.userByName(name);
const item = (name) => E.itemByName(name);
const pendingApprover = (ticketId) => q.get(`SELECT aa.user_id FROM approval_approvers aa JOIN approvals a ON a.id=aa.approval_id
  WHERE a.ticket_id=? AND a.status='Pending' AND aa.status='Pending' ORDER BY aa.id LIMIT 1`, ticketId)?.user_id;
function approveAll(ticketId, note) {
  for (let i = 0; i < 6; i++) { const a = pendingApprover(ticketId); if (!a) return; E.decideApproval(ticketId, a, 'Approved', note); }
}
const tasksOf = (ticketId) => q.all('SELECT * FROM tasks WHERE ticket_id=? ORDER BY id', ticketId);

const DEMO = [
  { item: 'BSG Labs Request', requester: 'Tester Two', values: { 'Request Type': 'Backup Add/remove Request', 'Type of request': 'add systems to backup', 'What resources needs to be backed up?': ['Database'], 'Project Name & ID': 'Demo Project Atlas - PRJ-1001', 'Business Justification': 'Nightly backups for the demo database.' },
    note: 'Waiting for the manager to approve.', approverAdmin: true },
  { item: 'BSG Labs Request', requester: 'Watcher Alpha', values: { 'Request Type': 'LAB Cloud Resources Quota Management', 'Project Name & ID': 'Demo Project Borealis - PRJ-1002', 'Business Justification': 'Quota increase for load tests.' },
    approve: true, owner: 'Owner One', note: 'Quota request reviewed; provisioning scheduled.' },
  { item: 'Clarity SaaS (Commercial)', requester: 'Analyst One', values: { Category: 'Config Update', 'Sub Category': 'Performance', Description: 'Timesheet page loads slowly for the demo tenant.', 'Business Justification': 'Users cannot submit timesheets on time.' },
    approve: true, owner: 'Lead Two', response: 'Could you share the time of day when it is slowest?', hold: true },
  { item: 'TPR Admin', requester: 'Engineer One', values: { 'Request Type': 'On-Call - Create', Description: 'Create an on-call rotation for the demo service.', 'Business Justification': 'New service going live.', 'Does this relate to a Business Service?': 'No' } },
  { item: 'CES FinOps Security', requester: 'Support One', values: { Description: 'Review cloud spend alerts for the demo account.', 'Business Justification': 'Monthly FinOps review.' },
    approve: true, close: true },
  { item: 'Cloud Project Request', requester: 'Reviewer One', values: { 'Project Owner Name': 'Reviewer One', 'Request Type': 'Create Project', 'Tenant/Product Group': 'AOD-COMMON', 'Cloud Provider': 'GCP', 'Domain Name': 'GCP', Environment: 'Development', 'Project/Subscription/Account Name': 'demo-sandbox-01' } },
  { item: 'SEDA - Automation Support & Issue Reporting', requester: 'Tester Three', values: { 'Request Type': 'Report an Issue', 'Business Service': 'AI Platform and Services', Description: 'The demo runbook automation stopped at step 3.', 'Business Justification': 'Manual work is piling up.' },
    approve: true, owner: 'Lead One' },
  { item: 'BSG Release and Resource Management', requester: 'Requester Two', values: { Description: 'Release window for demo build 2.4.', 'Business Justification': 'Quarterly release.' }, approve: true },
  { item: 'SEDA - Automation Off-boarding Request', requester: 'Lead Three', values: { Category: 'Request Automation', 'Business Service': 'Clarity PPM', 'Automation Information': 'Retire the legacy demo report bot.', 'Business Justification': 'Replaced by a new workflow.' }, approve: true },
  { item: 'BSG Labs Request', requester: 'Support Two', values: { 'Request Type': 'GCP LAB Other Requests', 'Project Name & ID': 'Demo Project Cirrus - PRJ-1003', 'Business Justification': 'Access to a shared lab VM.' }, reject: true },
];

export function seedDemo() {
  const admin = E.userById(416875);
  q.run("INSERT INTO counters(name,value) VALUES('ticket',8600000),('task',737000) ON CONFLICT(name) DO UPDATE SET value=excluded.value");
  const made = [];
  for (const d of DEMO) {
    const it = item(d.item); const req = u(d.requester);
    if (!it || !req) continue;
    const t = E.createTicket({ itemId: it.id, values: d.values, requesterId: req.id, creatorId: req.id, origin: 'Self Service', skipValidation: true,
      description: `<div>${d.values.Description || d.item} (demo data)</div>` });
    made.push(t.display_id);
    if (d.approverAdmin) E.addApprover(t.id, [admin.id], req.id);
    if (d.reject) { const a = pendingApprover(t.id); if (a) E.decideApproval(t.id, a, 'Rejected', 'Not in scope for the lab this quarter.'); }
    if (d.approve || d.close) approveAll(t.id, 'Approved (demo data).');
    const tasks = tasksOf(t.id);
    if (d.owner && tasks[0]) E.updateTask(tasks[0].id, { ownerId: u(d.owner)?.id }, admin.id);
    if (d.hold && tasks[0]) E.updateTask(tasks[0].id, { status: 'On Hold', subStatus: 'Awaiting User', internalNote: 'Waiting for details from the requester.' }, admin.id);
    if (d.close) for (const k of tasksOf(t.id)) E.updateTask(k.id, { status: 'Closed', subStatus: 'Closed', internalNote: 'Completed (demo data).' }, admin.id);
    if (d.note) E.addNote(t.id, `<div>${d.note}</div>`, admin.id);
    if (d.response) E.addResponse(t.id, `<div>${d.response}</div>`, admin.id);
  }
  q.run("DELETE FROM counters WHERE name IN ('ticket','task')"); // test cases start at BSR8700001 / SCTASK738601
  return made;
}
