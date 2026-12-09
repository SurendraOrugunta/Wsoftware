// Business rules of Helio ServiceDesk: ticket creation, approvals, task/ticket
// status cascade, SLA clocks, history. Each rule references the functional
// specification id (docs/02-functional-specification.md).
import crypto from 'node:crypto';
import { q, tx, nextCounter } from './db.js';
import { LISTS } from './seed-data.js';
import { defect, TASK_TEAM_OVERRIDES } from './defects.js';

export class AppError extends Error { constructor(status, message) { super(message); this.status = status; } }

// ---------- time helpers ----------
export const nowIso = () => new Date().toISOString();
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');
export function fmtLong(iso) { // 18-June-2026 13:45:35 (local time)
  if (!iso) return '';
  const d = new Date(iso);
  return `${pad(d.getDate())}-${MONTHS[d.getMonth()]}-${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
export function fmtShort(iso) { // 2026-10-14 05:50:07
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
export function addBusinessDays(date, days) { // R9.2: Mon-Fri
  const d = new Date(date);
  let left = days;
  while (left > 0) { d.setDate(d.getDate() + 1); const w = d.getDay(); if (w !== 0 && w !== 6) left--; }
  return d;
}

// ---------- lookups ----------
export const userById = (id) => q.get('SELECT * FROM users WHERE id=?', id);
export const userByEmail = (e) => q.get('SELECT * FROM users WHERE lower(email)=lower(?) OR lower(login)=lower(?)', e, e);
export const userByName = (n) => q.get('SELECT * FROM users WHERE name=?', n);
export const teamById = (id) => q.get('SELECT * FROM teams WHERE id=?', id);
export const teamByName = (n) => q.get('SELECT * FROM teams WHERE name=?', n);
export const itemById = (id) => { const r = q.get('SELECT * FROM items WHERE id=?', id); return r && { ...r, config: JSON.parse(r.config) }; };
export const itemByName = (n) => { const r = q.get('SELECT * FROM items WHERE name=?', n); return r && { ...r, config: JSON.parse(r.config) }; };
export const userLabel = (u) => (u ? `${u.name} (${u.email})` : '');
export const listValues = (name) => LISTS[name] || [];

export function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return `${salt}:${crypto.scryptSync(pw, salt, 32).toString('hex')}`;
}
export function verifyPassword(pw, stored) {
  const [salt, h] = String(stored).split(':');
  const calc = crypto.scryptSync(String(pw), salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(calc, 'hex'));
}

export function addHistory(ticketId, text, actorId) {
  q.run('INSERT INTO history(ticket_id,text,actor_id,created_at) VALUES(?,?,?,?)', ticketId, text, actorId || null, nowIso());
}
function touch(ticketId) { q.run('UPDATE tickets SET updated_at=? WHERE id=?', nowIso(), ticketId); }

// ---------- ticket creation (R2.11, R3) ----------
function cond(when, values) { return !when || String(values[when[0]] ?? '') === when[1]; }

export function validateFields(item, values) {
  const errors = [];
  for (const f of item.config.fields) {
    if (!f.req || f.hidden || f.type === 'html') continue;
    if (f.showIf && !cond(f.showIf, values)) continue;
    const v = values[f.name];
    if (v === undefined || v === null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === '')) errors.push(f.name);
  }
  return errors;
}

export function createTicket({ itemId, values = {}, requesterId, creatorId, origin = 'Portal', ticketType = 'Service Request', description, parentId, skipValidation }) {
  const item = itemById(itemId);
  if (!item) throw new AppError(400, 'Item Name is required');
  if (ticketType !== 'Service Request') throw new AppError(400, `Ticket Type ${ticketType} is not configured`);
  const requester = userById(requesterId);
  if (!requester) throw new AppError(400, 'Requester is required');
  if (!skipValidation) {
    const missing = validateFields(item, values);
    if (missing.length) throw new AppError(400, `Please fill the mandatory fields: ${missing.join(', ')}`);
  }
  // HD-10 (intentional defect, see defects.js)
  if (defect('HD-10') && item.name === 'CPE - Access Request') throw new AppError(500, 'Unable to submit the request: approval rule evaluation failed for field "Access Level"');
  const cfg = item.config;
  let teamName = cfg.team, ownerName = cfg.owner;
  if (defect('HD-08') && item.name === 'BSG Release and Resource Management') ownerName = 'Support Four'; // HD-08
  if (cfg.teamBy && cfg.teamBy[1][values[cfg.teamBy[0]]]) [teamName, ownerName] = cfg.teamBy[1][values[cfg.teamBy[0]]];
  const team = teamByName(teamName), owner = userByName(ownerName);
  return tx(() => {
    const seq = nextCounter('ticket', 8700001);
    const displayId = `BSR${seq}`;
    const now = nowIso();
    const r = q.run(`INSERT INTO tickets(id,display_id,ticket_type,subject,requester_id,requester_email,creator_id,item_id,category_id,subcategory_id,team_id,owner_id,
      status,sub_status,origin,legacy_id,priority,description,fields,parent_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      seq, displayId, ticketType, item.name, requester.id, requester.email, creatorId || requester.id, item.id, item.category_id, item.subcategory_id,
      team?.id || null, owner?.id || null, 'Pending Approval', 'Pending Approval', origin, '', 'High - P2', description || `<div>${item.name}</div>`,
      JSON.stringify(values), parentId || null, now, now);
    const ticketId = Number(r.lastInsertRowid);
    addHistory(ticketId, `Ticket ${displayId} has been created`, creatorId);
    const steps = (cfg.approvals || []).filter((a) => cond(a.when, values));
    if (steps.length) {
      steps.forEach((s, i) => {
        const ar = q.run('INSERT INTO approvals(ticket_id,step_no,description,status,created_at,sent_at) VALUES(?,?,?,?,?,?)',
          ticketId, i + 1, s.desc, i === 0 ? 'Pending' : 'Not Started', now, i === 0 ? now : null);
        if (i === 0) assignApprovers(Number(ar.lastInsertRowid), s, requester);
      });
      addHistory(ticketId, `Approval requested: ${steps[0].desc}`, creatorId);
    } else {
      openTicket(ticketId, creatorId);
    }
    if (cfg.onCreate) runOnCreate(ticketId, cfg.onCreate, values, creatorId);
    return getTicketRow(ticketId);
  });
}

function approverUsers(step, requester) {
  if (step.approver === 'manager') {
    const m = q.get('SELECT * FROM users WHERE id=?', requester.manager_id);
    return m ? [m] : [];
  }
  if (step.approver?.team) {
    const t = teamByName(step.approver.team);
    return t ? [userById(t.lead_id)].filter(Boolean) : [];
  }
  return [];
}
function assignApprovers(approvalId, step, requester) {
  for (const u of approverUsers(step, requester)) {
    q.run('INSERT INTO approval_approvers(approval_id,user_id,from_user_id,status,created_at) VALUES(?,?,?,?,?)', approvalId, u.id, requester.id, 'Pending', nowIso());
  }
}
function stepConfig(ticket, stepNo) {
  const item = itemById(ticket.item_id);
  const values = JSON.parse(ticket.fields || '{}');
  return (item.config.approvals || []).filter((a) => cond(a.when, values))[stepNo - 1];
}

// R7.3 Add approvers to the pending step
export function addApprover(ticketId, userIds, actorId) {
  const step = q.get("SELECT * FROM approvals WHERE ticket_id=? AND status='Pending' ORDER BY step_no LIMIT 1", ticketId);
  if (!step) throw new AppError(400, 'There is no pending approval step');
  for (const uid of userIds) {
    if (!userById(uid)) throw new AppError(400, 'Unknown approver');
    if (!q.get("SELECT 1 FROM approval_approvers WHERE approval_id=? AND user_id=? AND status='Pending'", step.id, uid)) {
      q.run('INSERT INTO approval_approvers(approval_id,user_id,from_user_id,status,created_at) VALUES(?,?,?,?,?)', step.id, uid, actorId, 'Pending', nowIso());
      addHistory(ticketId, `${userById(uid).name} has been added as approver for ${step.description}`, actorId);
    }
  }
  touch(ticketId);
}

// R7.4-R7.7, R5.2, R5.3
export function decideApproval(ticketId, userId, decision, note) {
  if (!['Approved', 'Rejected'].includes(decision)) throw new AppError(400, 'Invalid decision');
  if (!note || !String(note).trim()) throw new AppError(400, 'Add Notes is required');
  return tx(() => {
    const ticket = getTicketRow(ticketId);
    const step = q.get("SELECT * FROM approvals WHERE ticket_id=? AND status='Pending' ORDER BY step_no LIMIT 1", ticketId);
    if (!step) throw new AppError(400, 'There is no pending approval for this ticket');
    const mine = q.get("SELECT * FROM approval_approvers WHERE approval_id=? AND user_id=? AND status='Pending'", step.id, userId);
    if (!mine) throw new AppError(403, 'You are not an approver of this ticket');
    const now = nowIso();
    q.run('UPDATE approval_approvers SET status=?, note=?, decided_at=? WHERE id=?', decision, note, now, mine.id);
    q.run("UPDATE approval_approvers SET status='No Action Required' WHERE approval_id=? AND status='Pending'", step.id);
    q.run('UPDATE approvals SET status=?, decided_at=? WHERE id=?', decision, now, step.id);
    const who = userById(userId).name;
    addHistory(ticketId, `${step.description} has been ${decision} by ${who}`, userId);
    if (decision === 'Rejected') {
      q.run("UPDATE approvals SET status='Cancelled' WHERE ticket_id=? AND status='Not Started'", ticketId);
      setTicketStatus(ticketId, 'Closed', 'Rejected', userId);
      return getTicketRow(ticketId);
    }
    const next = q.get("SELECT * FROM approvals WHERE ticket_id=? AND status='Not Started' ORDER BY step_no LIMIT 1", ticketId);
    if (next) {
      q.run("UPDATE approvals SET status='Pending', sent_at=? WHERE id=?", now, next.id);
      assignApprovers(next.id, stepConfig(ticket, next.step_no), userById(ticket.requester_id));
      addHistory(ticketId, `Approval requested: ${next.description}`, userId);
    } else {
      openTicket(ticketId, userId);
    }
    return getTicketRow(ticketId);
  });
}

// ---------- open ticket: SLA + tasks (R5.2, R9.3) ----------
function openTicket(ticketId, actorId) {
  const t = getTicketRow(ticketId);
  const now = nowIso();
  q.run("UPDATE tickets SET status='Open', sub_status='Assigned', opened_at=?, updated_at=? WHERE id=?", now, now, ticketId);
  addHistory(ticketId, 'Status has been updated to Open/Assigned', actorId);
  const item = itemById(t.item_id);
  startSla(ticketId, item, now);
  const values = JSON.parse(t.fields || '{}');
  for (const def of item.config.tasks || []) if (!def.manual) createTaskFromDef(ticketId, def, values, actorId);
}

export function startSla(ticketId, item, startIso) {
  const sla = item.config.sla;
  if (!sla) return;
  const start = new Date(startIso);
  q.run('INSERT INTO sla(ticket_id,kind,definition,start_time,due_time,status,breached) VALUES(?,?,?,?,?,?,0)', ticketId, 'Response', sla.response,
    start.toISOString(), new Date(start.getTime() + 24 * 3600e3).toISOString(), 'In progress');
  q.run('INSERT INTO sla(ticket_id,kind,definition,start_time,due_time,status,breached) VALUES(?,?,?,?,?,?,0)', ticketId, 'Resolution', sla.resolution,
    start.toISOString(), addBusinessDays(start, 5).toISOString(), 'In progress');
}

// R9.4 pause/resume/complete
function slaOnStatus(ticketId, status) {
  const now = new Date();
  for (const s of q.all("SELECT * FROM sla WHERE ticket_id=? AND status!='Completed'", ticketId)) {
    if (status === 'Closed') {
      let paused = s.paused_ms;
      if (s.pause_started) paused += now - new Date(s.pause_started);
      const due = new Date(new Date(s.due_time).getTime() + (s.pause_started ? now - new Date(s.pause_started) : 0));
      q.run("UPDATE sla SET status='Completed', completed_at=?, pause_started=NULL, paused_ms=?, due_time=?, breached=? WHERE id=?",
        now.toISOString(), paused, due.toISOString(), now > due ? 1 : 0, s.id);
    } else if (status === 'On Hold' && s.kind === 'Resolution' && !s.pause_started) {
      q.run("UPDATE sla SET status='Paused', pause_started=? WHERE id=?", now.toISOString(), s.id);
    } else if (status === 'Open' && s.pause_started) {
      const delta = now - new Date(s.pause_started);
      q.run("UPDATE sla SET status='In progress', pause_started=NULL, paused_ms=paused_ms+?, due_time=? WHERE id=?",
        delta, new Date(new Date(s.due_time).getTime() + delta).toISOString(), s.id);
    }
  }
}
function completeResponseSla(ticketId) {
  const s = q.get("SELECT * FROM sla WHERE ticket_id=? AND kind='Response' AND status!='Completed'", ticketId);
  if (s) { const now = new Date(); q.run("UPDATE sla SET status='Completed', completed_at=?, breached=? WHERE id=?", now.toISOString(), now > new Date(s.due_time) ? 1 : 0, s.id); }
}

export function setTicketStatus(ticketId, status, sub, actorId) {
  const t = getTicketRow(ticketId);
  if (t.status === status && t.sub_status === sub) return;
  const now = nowIso();
  q.run('UPDATE tickets SET status=?, sub_status=?, updated_at=?, closed_at=CASE WHEN ?=\'Closed\' THEN ? ELSE closed_at END, resolved_at=CASE WHEN ?=\'Closed\' AND ?=\'Closed\' THEN ? ELSE resolved_at END WHERE id=?',
    status, sub, now, status, now, status, sub, now, ticketId);
  addHistory(ticketId, `Status has been updated to ${status}/${sub}`, actorId);
  slaOnStatus(ticketId, status);
}

// ---------- tasks (R5.4-R5.8, R6) ----------
function taskShort(def, values) {
  if (def.shortBy) return def.shortBy[1][values[def.shortBy[0]]] || def.subject;
  return def.short || def.subject;
}
export function createTaskFromDef(ticketId, def, values, actorId) {
  const t = getTicketRow(ticketId);
  let teamName = def.team;
  const item = itemById(t.item_id);
  for (const [id, itemName, key, wrong] of TASK_TEAM_OVERRIDES) if (defect(id) && item?.name === itemName && def.key === key) teamName = wrong; // HD-12, HD-13
  const teamId = teamName === '$ticketTeam' ? t.team_id : teamByName(teamName)?.id;
  const preset = def.presetBy ? def.presetBy[1][values[def.presetBy[0]]] || {} : {};
  return createTask(ticketId, { subject: def.subject, shortDesc: taskShort(def, values), description: `<div>${def.subject}</div>`, teamId, defKey: def.key, fields: preset, source: 'Workflow' }, actorId);
}
export function createTask(ticketId, { subject, shortDesc, description, teamId, ownerId, defKey, fields = {}, source = 'Manual' }, actorId) {
  if (!subject || !String(subject).trim()) throw new AppError(400, 'Task name is required');
  if (!teamId || !teamById(teamId)) throw new AppError(400, 'Team is required');
  const seq = nextCounter('task', 738601);
  const displayId = `SCTASK${seq}`; // shown as e.g. SCTASK738601
  const now = nowIso();
  const r = q.run(`INSERT INTO tasks(id,display_id,ticket_id,def_key,subject,short_desc,description,team_id,owner_id,status,sub_status,fields,source,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, seq, displayId, ticketId, defKey || null, subject, shortDesc || subject, description || '', teamId, ownerId || null,
  'Open', 'Assigned', JSON.stringify(fields), source, now, now);
  addHistory(ticketId, `${subject} has been created`, actorId);
  recomputeTicket(ticketId, actorId);
  return Number(r.lastInsertRowid);
}
export const getTask = (id) => q.get('SELECT * FROM tasks WHERE id=?', id);

const TASK_SUBS = { Open: ['Assigned', 'Work in Progress'], 'On Hold': ['Awaiting User', 'Awaiting Vendor', 'Awaiting Change', 'Move To Review', 'On Hold'], Closed: ['Closed', 'Cancelled'] };
export const taskSubStatuses = TASK_SUBS;

export function updateTask(taskId, { status, subStatus, teamId, ownerId, shortDesc, internalNote, externalComment, fields }, actorId) {
  return tx(() => {
    const task = getTask(taskId);
    if (!task) throw new AppError(404, 'Task not found');
    const ticket = getTicketRow(task.ticket_id);
    status = status || task.status; subStatus = subStatus || task.sub_status;
    if (!TASK_SUBS[status]) throw new AppError(400, `Invalid status ${status}`);
    if (!TASK_SUBS[status].includes(subStatus)) throw new AppError(400, `Sub Status ${subStatus} is not valid for status ${status}`);
    const statusChanged = status !== task.status || subStatus !== task.sub_status;
    if (statusChanged && !(internalNote && String(internalNote).trim())) throw new AppError(400, 'Task Internal Note is required'); // R5.10
    const item = itemById(ticket.item_id);
    const def = (item.config.tasks || []).find((d) => d.key === task.def_key);
    const newFields = { ...JSON.parse(task.fields || '{}'), ...(fields || {}) };
    if (status === 'Closed' && subStatus === 'Closed' && def?.fields) {
      const miss = def.fields.filter((f) => f.req && !String(newFields[f.name] ?? '').trim()).map((f) => f.name);
      if (miss.length) throw new AppError(400, `Please fill the mandatory fields: ${miss.join(', ')}`);
    }
    // SEDA peer review uniqueness (evidenced message)
    const subRule = def?.onSubStatus?.[subStatus];
    if (statusChanged && subRule?.unique && q.get('SELECT 1 FROM tasks WHERE ticket_id=? AND def_key=?', ticket.id, subRule.create)) {
      throw new AppError(409, subRule.unique);
    }
    const now = nowIso();
    const newTeam = teamId ?? task.team_id;
    const newOwner = ownerId === undefined ? task.owner_id : ownerId;
    q.run('UPDATE tasks SET status=?, sub_status=?, team_id=?, owner_id=?, short_desc=?, fields=?, updated_at=?, closed_at=? WHERE id=?',
      status, subStatus, newTeam, newOwner, shortDesc ?? task.short_desc, JSON.stringify(newFields), now, status === 'Closed' ? now : null, taskId);
    if (newOwner !== task.owner_id || newTeam !== task.team_id) {
      const parts = [];
      if (newOwner && newOwner !== task.owner_id) parts.push(`${task.subject} has been Assigned to ${userById(newOwner).name}.`);
      if (newTeam !== task.team_id) parts.push(`Team has been updated to ${teamById(newTeam).name}.`);
      if (parts.length) addHistory(ticket.id, parts.join(' '), actorId);
    }
    if (internalNote) q.run('INSERT INTO notes(ticket_id,task_id,kind,body,author_id,created_at) VALUES(?,?,?,?,?,?)', ticket.id, taskId, 'TASK_INTERNAL', internalNote, actorId, now);
    if (externalComment) q.run('INSERT INTO notes(ticket_id,task_id,kind,body,author_id,created_at) VALUES(?,?,?,?,?,?)', ticket.id, taskId, 'TASK_EXTERNAL', externalComment, actorId, now);
    if (statusChanged) {
      addHistory(ticket.id, `${task.display_id} status has been updated to ${status}/${subStatus}`, actorId);
      const values = { ...JSON.parse(ticket.fields || '{}'), ...newFields };
      if (subRule?.create) createTaskFromDef(ticket.id, item.config.tasks.find((d) => d.key === subRule.create), values, actorId);
      if (status === 'Closed' && subStatus === 'Closed' && def?.onClose) runOnClose(ticket, def.onClose, values, actorId);
    }
    recomputeTicket(ticket.id, actorId);
    return getTask(taskId);
  });
}

function runOnClose(ticket, rule, values, actorId) {
  const item = itemById(ticket.item_id);
  if (rule.create && cond(rule.createWhen, values)) {
    for (const key of rule.create) createTaskFromDef(ticket.id, item.config.tasks.find((d) => d.key === key), values, actorId);
  }
  if (rule.child && cond(rule.when, values)) createChild(ticket, rule.child, rule.message, actorId);
}
function runOnCreate(ticketId, rule, values, actorId) {
  const ticket = getTicketRow(ticketId);
  if (rule.child) createChild(ticket, rule.child, rule.message, actorId);
  if (rule.message && !rule.child && cond(rule.message.when, values)) {
    q.run('INSERT INTO notes(ticket_id,kind,body,author_id,created_at) VALUES(?,?,?,?,?)', ticketId, 'INBOUND', rule.message.text, actorId, nowIso());
  }
}
// R10.2 child ticket with inbound message containing [child id]
function createChild(parent, childItemName, message, actorId) {
  const child = itemByName(childItemName);
  const pv = JSON.parse(parent.fields || '{}');
  const values = {};
  for (const f of child.config.fields) if (pv[f.name] !== undefined) values[f.name] = pv[f.name];
  const c = createTicket({ itemId: child.id, values, requesterId: parent.requester_id, creatorId: actorId, origin: 'API', parentId: parent.id, skipValidation: true,
    description: `<div>${childItemName} - created from ${parent.display_id}</div>` });
  if (defect('HD-14') && itemById(parent.item_id)?.name === 'SEDA - Automation Update & Enhancement Request') q.run('UPDATE tickets SET team_id=? WHERE id=?', teamByName('CES FINOPS').id, c.id); // HD-14
  q.run('INSERT INTO notes(ticket_id,kind,body,author_id,created_at) VALUES(?,?,?,?,?)', parent.id, 'INBOUND', `${message} [${c.display_id}]`, actorId, nowIso());
  addHistory(parent.id, `Child ticket ${c.display_id} has been created`, actorId);
  return c;
}

// Ticket status derived from its tasks (R5.4-R5.8)
export function recomputeTicket(ticketId, actorId) {
  const t = getTicketRow(ticketId);
  if (t.status === 'Pending Approval' || (t.status === 'Closed' && t.sub_status === 'Rejected')) return;
  const tasks = q.all('SELECT status, sub_status FROM tasks WHERE ticket_id=?', ticketId);
  if (!tasks.length) return;
  let st, sub;
  if (tasks.every((x) => x.status === 'Closed')) [st, sub] = ['Closed', 'Closed'];
  else if (tasks.some((x) => x.status === 'On Hold' && x.sub_status === 'Awaiting User')) [st, sub] = ['On Hold', 'Awaiting User'];
  else if (tasks.some((x) => x.status === 'On Hold')) [st, sub] = ['On Hold', 'On Hold'];
  else if (t.status === 'Open' && t.sub_status === 'User Responded') return;
  else [st, sub] = ['Open', 'Assigned'];
  setTicketStatus(ticketId, st, sub, actorId);
}

// R4.4 / R5.5 agent response
export function addResponse(ticketId, body, actorId, kind = 'RESPONSE') {
  if (!body || !String(body).replace(/<[^>]*>/g, '').trim()) throw new AppError(400, 'Response cannot be empty');
  const t = getTicketRow(ticketId);
  q.run('INSERT INTO notes(ticket_id,kind,body,author_id,created_at) VALUES(?,?,?,?,?)', ticketId, kind, body, actorId, nowIso());
  if (kind === 'RESPONSE') {
    completeResponseSla(ticketId);
    if (t.status === 'On Hold' && t.sub_status === 'Awaiting User') setTicketStatus(ticketId, 'Open', 'User Responded', actorId);
    addHistory(ticketId, 'A response has been sent', actorId);
  }
  touch(ticketId);
}
export function addNote(ticketId, body, actorId, kind = 'INTERNAL_NOTES') {
  if (!body || !String(body).replace(/<[^>]*>/g, '').trim() && !/<img/i.test(body)) throw new AppError(400, 'Note cannot be empty');
  q.run('INSERT INTO notes(ticket_id,kind,body,author_id,created_at) VALUES(?,?,?,?,?)', ticketId, kind, body, actorId, nowIso());
  touch(ticketId);
}

// ---------- read models ----------
export const getTicketRow = (id) => q.get('SELECT * FROM tickets WHERE id=?', id);
export const ticketByDisplay = (d) => q.get('SELECT * FROM tickets WHERE display_id=?', String(d).trim());

export function ticketView(id) {
  const t = getTicketRow(id);
  if (!t) throw new AppError(404, 'Ticket not found');
  const item = itemById(t.item_id);
  const cat = q.get('SELECT name FROM categories WHERE id=?', t.category_id)?.name;
  const sub = q.get('SELECT name FROM categories WHERE id=?', t.subcategory_id)?.name;
  const req = userById(t.requester_id), creator = userById(t.creator_id), owner = userById(t.owner_id), team = teamById(t.team_id);
  const tasks = q.all('SELECT * FROM tasks WHERE ticket_id=? ORDER BY id DESC', id).map((k) => ({
    ...k, fields: JSON.parse(k.fields || '{}'), team: teamById(k.team_id)?.name || '', owner: k.owner_id ? userById(k.owner_id)?.name : '',
    defFields: (item.config.tasks || []).find((d) => d.key === k.def_key)?.fields || [],
  }));
  const trow = getTicketRow(id);
  const approvals = q.all('SELECT * FROM approvals WHERE ticket_id=? ORDER BY step_no', id).map((a) => ({
    ...a, group: (() => { const c = stepConfig(trow, a.step_no); return c?.group || c?.approver?.team || ''; })(), approvers: q.all('SELECT aa.*, u.name, u.email, f.name AS from_name FROM approval_approvers aa JOIN users u ON u.id=aa.user_id LEFT JOIN users f ON f.id=aa.from_user_id WHERE approval_id=? ORDER BY aa.id', a.id),
  }));
  const notes = q.all('SELECT n.*, u.name AS author FROM notes n LEFT JOIN users u ON u.id=n.author_id WHERE ticket_id=? ORDER BY n.id DESC', id);
  const attachments = q.all('SELECT a.id,a.filename,a.size,a.created_at,a.task_id,u.name AS uploaded_by FROM attachments a LEFT JOIN users u ON u.id=a.uploaded_by WHERE ticket_id=? AND deleted=0 ORDER BY a.id', id);
  const watchers = q.all('SELECT w.*, u.name, u.email AS uemail FROM watchers w LEFT JOIN users u ON u.id=w.user_id WHERE ticket_id=?', id);
  const history = q.all('SELECT h.*, u.name AS actor FROM history h LEFT JOIN users u ON u.id=h.actor_id WHERE ticket_id=? ORDER BY h.id DESC', id);
  const now = Date.now();
  const sla = q.all('SELECT * FROM sla WHERE ticket_id=? ORDER BY id', id).map((s) => {
    const runningPause = s.pause_started ? now - new Date(s.pause_started) : 0;
    const runningDue = new Date(new Date(s.due_time).getTime() + runningPause).toISOString();
    const breached = s.status === 'Completed' ? !!s.breached : now > new Date(runningDue).getTime();
    return { ...s, breached, runningDue, runningPauseMs: s.paused_ms + runningPause };
  });
  const children = q.all('SELECT display_id, subject, status, sub_status FROM tickets WHERE parent_id=?', id);
  return {
    id: t.id, displayId: t.display_id, ticketType: t.ticket_type, subject: t.subject, status: t.status, subStatus: t.sub_status,
    requester: req && { id: req.id, name: req.name, email: req.email, label: userLabel(req) }, requesterEmail: t.requester_email,
    creator: creator && { id: creator.id, name: creator.name }, owner: owner && { id: owner.id, name: owner.name }, team: team && { id: team.id, name: team.name },
    item: { id: item.id, name: item.name, fields: item.config.fields }, category: cat, subCategory: sub, origin: t.origin, legacyId: t.legacy_id,
    priority: t.priority, description: t.description, fields: JSON.parse(t.fields || '{}'), createdAt: t.created_at, updatedAt: t.updated_at,
    resolvedAt: t.resolved_at, closedAt: t.closed_at, openedAt: t.opened_at, parent: t.parent_id ? getTicketRow(t.parent_id)?.display_id : null,
    tasks, approvals, notes, attachments, watchers, history, sla, children,
  };
}

// API representation (R12.3)
export function apiTicket(id) {
  const v = ticketView(id);
  const t = getTicketRow(id);
  const req = userById(t.requester_id), cr = userById(t.creator_id), ow = v.owner && userById(v.owner.id);
  return {
    ticketId: t.id, requestId: t.display_id, subject: v.subject, createdTime: fmtShort(t.created_at), requesterId: req.id, requesterName: req.name, requesterEmail: req.email,
    creatorId: cr?.id, creatorName: cr?.name, creatorEmail: cr?.email, unitId: 1, unitName: 'Example Corp', categoryId: t.category_id, categoryName: v.category,
    subCategoryId: t.subcategory_id, subCategoryName: v.subCategory, itemId: t.item_id, itemName: v.item.name, teamId: t.team_id, teamName: v.team?.name,
    priorityId: 2, priorityName: t.priority, assignedUserId: ow?.id || null, assignedUserName: ow?.name || null, assignedUserEmail: ow?.email || null,
    updatedTimestamp: fmtShort(t.updated_at), statusName: t.status, subStatusName: t.sub_status, lastUpdatedByUser: cr?.name, description: t.description,
    ticketOrigin: t.origin, closureTimeStamp: fmtShort(t.closed_at), resolutionTimeStamp: fmtShort(t.resolved_at), attachments: [],
    flexFields: v.item.fields.filter((f) => v.fields[f.name] !== undefined).map((f) => ({ flexName: f.name, flexType: f.type, flexValue: Array.isArray(v.fields[f.name]) ? v.fields[f.name].join(', ') : v.fields[f.name] })),
    tasks: v.tasks.map((k) => ({ requestTaskId: k.id, taskFormattedId: k.display_id, taskName: k.subject, taskShortDesc: k.short_desc, teamName: k.team, assignedUserName: k.owner, statusName: k.status, subStatusName: k.sub_status })),
  };
}
