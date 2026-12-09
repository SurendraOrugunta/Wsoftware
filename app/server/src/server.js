// Helio ServiceDesk HTTP server.
//  - Agent portal + REST API  : http://localhost:4100  (/login)
//  - End-user portal (EUP)    : http://localhost:4200  (/internal-login)
import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { q, UPLOAD_DIR } from './db.js';
import { loadEnv, resetDatabase } from './seed.js';
import * as E from './engine.js';
import { DEFECTS, activeDefects, defect, UNPUBLISHED, HIDDEN_SUBCATEGORY, ADMIN_USER_ID } from './defects.js';

const SERVERLESS = process.env.HELIO_SERVERLESS === '1';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.resolve(here, '../../public');
const AGENT_COOKIE = 'helio-agent-session';
const EUP_COOKIE = 'helio-portal-session';
const upload = multer({ storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (_r, _f, cb) => cb(null, crypto.randomUUID()) }), limits: { fileSize: 25 * 1024 * 1024, files: 20 } });
const formOnly = multer().none();

// ---------- helpers ----------
const wrap = (fn) => (req, res) => {
  try {
    const out = fn(req, res);
    if (out !== undefined && !res.headersSent) res.json(out);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    res.status(status).json({ status: 'error', message: status === 500 ? 'Unexpected server error' : e.message });
  }
};
function parseCookies(h = '') { return Object.fromEntries(h.split(';').map((c) => c.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))])); }
function sessionUser(req, cookieName) {
  const c = parseCookies(req.headers.cookie);
  let token = c[cookieName] || req.headers[cookieName];
  // a Cookie header that carries only the session value (as stored by a 'store cookie' test step)
  if (!token && req.headers.cookie && !req.headers.cookie.includes('=')) token = req.headers.cookie.trim();
  if (!token && /^Session /.test(req.headers.authorization || '')) token = req.headers.authorization.slice(8);
  if (!token) return null;
  const s = q.get('SELECT * FROM sessions WHERE token=?', token);
  return s ? E.userById(s.user_id) : null;
}
const auth = (cookieName) => (req, res, next) => {
  const u = sessionUser(req, cookieName);
  if (!u) return res.status(401).json({ status: 'error', message: 'Session expired. Please login again' });
  req.user = u; next();
};
function bearer(req, res, next) {
  const tok = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const row = tok && q.get('SELECT * FROM api_tokens WHERE token=?', tok);
  if (!row || new Date(row.expires_at) < new Date()) return res.status(401).json({ status: 'error', message: 'Invalid or expired access token' });
  req.user = E.userById(row.user_id); next();
}
function resolveTicket(idOrDisplay) {
  const s = String(idOrDisplay).trim();
  const t = /^\d+$/.test(s) ? E.getTicketRow(Number(s)) : E.ticketByDisplay(s.toUpperCase());
  if (!t) throw new E.AppError(404, 'Ticket not found');
  return t;
}
function lenientJson(v) {
  if (v && typeof v === 'object') return v;
  if (typeof v !== 'string' || !v.trim()) throw new E.AppError(400, 'data is required');
  try { return JSON.parse(v); } catch { /* python-style dict */ }
  try { return JSON.parse(v.replace(/'/g, '"').replace(/\bNone\b/g, 'null').replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false')); } catch { throw new E.AppError(400, 'data is not valid JSON'); }
}
const b64 = (s) => { try { return Buffer.from(String(s), 'base64').toString('utf8'); } catch { return String(s); } };

function catalogPayload() {
  const cats = q.all('SELECT * FROM categories ORDER BY sort');
  const hidden = Object.entries(UNPUBLISHED).filter(([id]) => defect(id)).map(([, n]) => n); // HD-02..HD-05
  const items = q.all('SELECT * FROM items ORDER BY sort').filter((i) => !hidden.includes(i.name)).map((i) => ({ id: i.id, name: i.name, categoryId: i.category_id, subCategoryId: i.subcategory_id, ...JSON.parse(i.config) }));
  return {
    ticketTypes: ['GCP PaloAlto Firewall Change Request', 'Normal Change Request', 'Standard Change Request', 'Emergency Change Request', 'Incident', 'Service Request', 'Problem'],
    categories: cats.filter((c) => !c.parent_id), subCategories: cats.filter((c) => c.parent_id && !(defect('HD-06') && c.name === HIDDEN_SUBCATEGORY)), items,
    defects: activeDefects(),
    lists: Object.fromEntries(['businessServices', 'tenants', 'orgs', 'environments'].map((k) => [k, E.listValues(k)])),
    taskSubStatuses: E.taskSubStatuses,
    teams: q.all('SELECT id,name FROM teams ORDER BY name'),
  };
}
function userJson(u) { return u && { id: u.id, name: u.name, email: u.email, initials: u.initials, label: E.userLabel(u) }; }
function requesterInfo(u) {
  const m = u.manager_id ? E.userById(u.manager_id) : null;
  return { Name: u.name, 'Division (BU)': u.division, Email: u.email, Location: u.location, 'Business Phone': u.business_phone, 'Mobile Phone': u.mobile_phone,
    Manager: m?.name || '', 'Manager Email': m?.email || '', 'Employee Room Location': u.room, 'Sub Company': u.sub_company, 'Supplier Name': u.supplier,
    'Okta ID': u.okta_id, 'Start Date': u.start_date };
}

// values posted by UI forms: {fieldName: value}
function cleanValues(itemId, raw = {}) {
  const item = E.itemById(itemId);
  if (!item) throw new E.AppError(400, 'Item Name is required');
  const out = {};
  for (const f of item.config.fields) if (raw[f.name] !== undefined && raw[f.name] !== '') out[f.name] = raw[f.name];
  return out;
}
// values from CX-style itemFlexMapValueList
function flexToValues(list = []) {
  const out = {};
  for (const f of list) {
    const name = f.attributeName;
    const v = f.lovName ?? f.textValue ?? f.numberValue ?? f.dateValue ?? f.value;
    if (name && v !== undefined && v !== null) out[name] = typeof v === 'string' ? v.trim() : v;
  }
  return out;
}
function createFromVO(data, actor, origin) {
  const m = data.requestMasterVO || {};
  const item = E.itemById(Number(m.itemId));
  if (!item) throw new E.AppError(400, `Item ${m.itemId} not found`);
  const requester = E.userById(Number(m.requestedUserId)) || actor;
  const desc = data.descDetailsVO?.descLarge ? b64(data.descDetailsVO.descLarge) : m.requestDesc ? `<div>${b64(m.requestDesc)}</div>` : undefined;
  const t = E.createTicket({ itemId: item.id, values: flexToValues(data.itemFlexMapValueList), requesterId: requester.id, creatorId: actor.id, origin, description: desc, skipValidation: false });
  return { status: 'success', message: 'Request created successfully', data: { requestId: t.id, requestFormattedId: t.display_id } };
}

function zipFiles(files) { // minimal stored ZIP
  const chunks = []; const central = []; let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name); const data = fs.readFileSync(f.path); const crc = zlib.crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
    chunks.push(lh, name, data); central.push(ch, name); offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, cd, end]);
}

// ---------- shared API router (portal-aware) ----------
function apiRouter(portal) {
  const cookieName = portal === 'agent' ? AGENT_COOKIE : EUP_COOKIE;
  const r = express.Router();
  r.use(express.json({ limit: '5mb' }));

  r.post('/login', formOnly, wrap((req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) throw new E.AppError(400, 'Please enter user name and password');
    const u = E.userByEmail(String(username).trim());
    if (!u || !E.verifyPassword(password, u.password_hash)) throw new E.AppError(401, 'Invalid user name or password');
    if (portal === 'agent' && !u.is_agent) throw new E.AppError(403, 'You do not have access to the agent portal');
    const token = crypto.randomBytes(24).toString('hex');
    q.run('INSERT INTO sessions(token,user_id,portal,created_at) VALUES(?,?,?,?)', token, u.id, portal, E.nowIso());
    res.setHeader('Set-Cookie', `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax${SERVERLESS ? '; Secure' : ''}`);
    return { status: 'success', user: userJson(u) };
  }));
  r.post('/logout', wrap((req, res) => {
    const c = parseCookies(req.headers.cookie)[cookieName];
    if (c) q.run('DELETE FROM sessions WHERE token=?', c);
    res.setHeader('Set-Cookie', `${cookieName}=; Path=/; Max-Age=0`);
    return { status: 'success' };
  }));

  r.use(auth(cookieName));
  r.get('/me', wrap((req) => ({ ...userJson(req.user), info: requesterInfo(req.user) })));
  r.get('/catalog', wrap(() => catalogPayload()));
  r.get('/users', wrap((req) => {
    const s = `%${String(req.query.q || '').trim().toLowerCase()}%`;
    return q.all("SELECT * FROM users WHERE is_agent=1 AND (lower(name) LIKE ? OR lower(email) LIKE ?) ORDER BY name LIMIT 100", s, s).map(userJson);
  }));
  r.get('/users/:id/info', wrap((req) => requesterInfo(E.userById(Number(req.params.id)) || (() => { throw new E.AppError(404, 'User not found'); })())));
  r.get('/teams/:id/members', wrap((req) => q.all('SELECT u.* FROM team_members m JOIN users u ON u.id=m.user_id WHERE m.team_id=? ORDER BY u.name', Number(req.params.id))
    .filter((u) => !(defect('HD-09') && u.id === ADMIN_USER_ID)).map(userJson))); // HD-09

  r.post('/tickets', wrap((req) => {
    const b = req.body || {};
    if (!b.ticketType) throw new E.AppError(400, 'Ticket Type is required');
    const requesterId = portal === 'eup' ? req.user.id : Number(b.requesterId || req.user.id);
    const t = E.createTicket({ itemId: Number(b.itemId), values: cleanValues(Number(b.itemId), b.values), requesterId, creatorId: req.user.id, origin: portal === 'eup' ? 'Self Service' : 'Portal', ticketType: b.ticketType });
    for (const w of b.watchers || []) addWatcher(t.id, w, req.user.id);
    return { status: 'success', id: t.id, displayId: t.display_id };
  }));
  r.get('/tickets', wrap(() => q.all(`SELECT t.id, t.display_id, t.subject, t.status, t.sub_status, t.created_at, r.name AS requester, o.name AS owner, tm.name AS team
      FROM tickets t LEFT JOIN users r ON r.id=t.requester_id LEFT JOIN users o ON o.id=t.owner_id LEFT JOIN teams tm ON tm.id=t.team_id
      WHERE t.id >= 8600000 ORDER BY t.id DESC LIMIT 200`)));
  r.get('/tickets/:id', wrap((req) => E.ticketView(resolveTicket(req.params.id).id)));
  r.get('/search', wrap((req) => {
    const s = String(req.query.q || '').trim();
    if (!s) return [];
    const like = `%${s}%`;
    const rows = q.all('SELECT id, display_id, subject, status, sub_status FROM tickets WHERE display_id LIKE ? OR subject LIKE ? OR CAST(id AS TEXT)=? ORDER BY id DESC LIMIT 20', like, like, s);
    return portal === 'eup' ? rows.filter((x) => { const t = E.getTicketRow(x.id); return t.requester_id === req.user.id || isApprover(t.id, req.user.id); }) : rows;
  }));
  r.post('/tickets/:id/approvers', wrap((req) => { E.addApprover(resolveTicket(req.params.id).id, (req.body.userIds || []).map(Number), req.user.id); return { status: 'success' }; }));
  r.post('/tickets/:id/decision', wrap((req) => {
    const t = E.decideApproval(resolveTicket(req.params.id).id, req.user.id, req.body.decision, req.body.note);
    return { status: 'success', ticketStatus: t.status, subStatus: t.sub_status };
  }));
  r.get('/my-approvals', wrap((req) => q.all(`SELECT t.id, t.display_id, t.subject, t.status, t.sub_status, a.description AS step, a.created_at, u.name AS requester, aa.status AS my_status
      FROM approval_approvers aa JOIN approvals a ON a.id=aa.approval_id JOIN tickets t ON t.id=a.ticket_id JOIN users u ON u.id=t.requester_id
      WHERE aa.user_id=? AND aa.status='Pending' ORDER BY t.id DESC`, req.user.id)));
  r.post('/tickets/:id/tasks', wrap((req) => {
    const b = req.body; const t = resolveTicket(req.params.id);
    const id = E.createTask(t.id, { subject: b.taskName, shortDesc: b.taskShortDesc, description: b.taskDesc, teamId: Number(b.teamId), ownerId: b.ownerId ? Number(b.ownerId) : null, source: 'Manual' }, req.user.id);
    return { status: 'success', id };
  }));
  r.put('/tasks/:id', wrap((req) => {
    const b = req.body;
    const task = E.updateTask(Number(req.params.id), { status: b.status, subStatus: b.subStatus, teamId: b.teamId ? Number(b.teamId) : undefined, ownerId: b.ownerId === undefined ? undefined : (b.ownerId ? Number(b.ownerId) : null),
      shortDesc: b.shortDesc, internalNote: b.internalNote, externalComment: b.externalComment, fields: b.fields }, req.user.id);
    return { status: 'success', task };
  }));
  r.post('/tickets/:id/notes', wrap((req) => { E.addNote(resolveTicket(req.params.id).id, req.body.body, req.user.id); return { status: 'success' }; }));
  r.post('/tickets/:id/responses', wrap((req) => { E.addResponse(resolveTicket(req.params.id).id, req.body.body, req.user.id); return { status: 'success' }; }));
  r.post('/tickets/:id/attachments', upload.array('files'), wrap((req) => {
    const t = resolveTicket(req.params.id);
    if (!req.files?.length) throw new E.AppError(400, 'Please select a file');
    if (defect('HD-11') && req.body.taskId && E.itemById(t.item_id)?.name === 'Cloud Project Request') throw new E.AppError(500, 'Attachment could not be stored. Please try again later'); // HD-11
    for (const f of req.files) {
      q.run('INSERT INTO attachments(ticket_id,task_id,filename,stored,size,mime,uploaded_by,created_at) VALUES(?,?,?,?,?,?,?,?)', t.id, req.body.taskId ? Number(req.body.taskId) : null,
        path.basename(f.originalname), f.filename, f.size, f.mimetype, req.user.id, E.nowIso());
      E.addHistory(t.id, `${path.basename(f.originalname)} has been uploaded`, req.user.id);
    }
    // R5.9 (evidence: CX TC 1641 group 6093) a ticket attachment while awaiting the user counts as the user's response
    const cur = E.getTicketRow(t.id);
    if (!req.body.taskId && cur.status === 'On Hold' && cur.sub_status === 'Awaiting User') E.setTicketStatus(t.id, 'Open', 'User Responded', req.user.id);
    return { status: 'success', message: 'Successfully uploaded the Attachment' };
  }));
  r.delete('/attachments/:id', wrap((req) => {
    const a = q.get('SELECT * FROM attachments WHERE id=? AND deleted=0', Number(req.params.id));
    if (!a) throw new E.AppError(404, 'Attachment not found');
    q.run('UPDATE attachments SET deleted=1 WHERE id=?', a.id);
    E.addHistory(a.ticket_id, `${a.filename} has been deleted`, req.user.id);
    return { status: 'success' };
  }));
  r.get('/attachments/:id/download', (req, res) => {
    const a = q.get('SELECT * FROM attachments WHERE id=? AND deleted=0', Number(req.params.id));
    if (!a) return res.status(404).json({ status: 'error', message: 'Attachment not found' });
    res.download(path.join(UPLOAD_DIR, a.stored), a.filename);
  });
  r.get('/tickets/:id/attachments.zip', wrap((req, res) => {
    const t = resolveTicket(req.params.id);
    const files = q.all('SELECT * FROM attachments WHERE ticket_id=? AND deleted=0', t.id).map((a) => ({ name: a.filename, path: path.join(UPLOAD_DIR, a.stored) }));
    if (!files.length) throw new E.AppError(404, 'No attachments');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${t.display_id}-attachments.zip"`);
    res.end(zipFiles(files));
  }));
  r.post('/tickets/:id/watchers', wrap((req) => {
    const t = resolveTicket(req.params.id);
    for (const w of req.body.watchers || []) addWatcher(t.id, w, req.user.id);
    for (const id of req.body.remove || []) q.run('DELETE FROM watchers WHERE id=? AND ticket_id=?', Number(id), t.id);
    return { status: 'success' };
  }));
  r.post('/images', upload.single('file'), wrap((req) => {
    if (!req.file || !/^image\//.test(req.file.mimetype)) throw new E.AppError(400, 'Please select an image');
    return { location: `/files/${req.file.filename}` };
  }));
  return r;
}
function isApprover(ticketId, userId) {
  return !!q.get('SELECT 1 FROM approval_approvers aa JOIN approvals a ON a.id=aa.approval_id WHERE a.ticket_id=? AND aa.user_id=?', ticketId, userId);
}
function addWatcher(ticketId, w, actorId) {
  if (typeof w === 'number' || /^\d+$/.test(String(w))) {
    const u = E.userById(Number(w)); if (!u) throw new E.AppError(400, 'Unknown watcher');
    if (!q.get('SELECT 1 FROM watchers WHERE ticket_id=? AND user_id=?', ticketId, u.id)) q.run('INSERT INTO watchers(ticket_id,user_id,email,external) VALUES(?,?,?,0)', ticketId, u.id, u.email);
    E.addHistory(ticketId, `${u.name} has been added as watcher`, actorId);
  } else {
    const email = String(w).trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new E.AppError(400, `Invalid e-mail ${email}`);
    const u = E.userByEmail(email);
    q.run('INSERT INTO watchers(ticket_id,user_id,email,external) VALUES(?,?,?,?)', ticketId, u?.id || null, email, u ? 0 : 1);
    E.addHistory(ticketId, `${email} has been added as watcher`, actorId);
  }
}

// ---------- CX-compatible REST API (R12) ----------
function restRouter() {
  const r = express.Router();
  r.use(express.json({ limit: '5mb' }), express.urlencoded({ extended: false }));
  const withData = (req) => lenientJson(req.body?.data ?? req.body);
  r.post('/secure/oauth/token', formOnly, wrap((req) => {
    const { grant_type: gt, refresh_token: rt } = req.body || {};
    if (gt !== 'refresh_token') throw new E.AppError(400, 'Unsupported grant_type');
    const expected = process.env.HELIO_API_REFRESH_TOKEN || '';
    if (!rt || rt.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(rt), Buffer.from(expected))) throw new E.AppError(401, 'Invalid refresh token');
    const token = crypto.randomBytes(24).toString('hex');
    q.run('INSERT INTO api_tokens(token,user_id,expires_at) VALUES(?,?,?)', token, 205969, new Date(Date.now() + 3600e3).toISOString());
    return { access_token: token, token_type: 'bearer', expires_in: 3600, scope: 'read write' };
  }));
  r.post('/secure/api/service_requests', formOnly, bearer, wrap((req) => {
    try { return createFromVO(withData(req), req.user, 'API'); } catch (e) {
      if (defect('HD-10') && /approval rule evaluation failed/.test(e.message)) return { status: 'failure', message: e.message }; // HD-10: 200 without data
      throw e;
    }
  }));
  r.get('/secure/api/service_requests/:id', bearer, wrap((req) => ({ status: 'success', data: [E.apiTicket(resolveTicket(req.params.id).id)] })));
  r.post('/secure/api/service_requests/add_notes/:id', formOnly, bearer, wrap((req) => {
    const d = withData(req); const t = resolveTicket(req.params.id);
    const kind = d.threadVO?.responseTypeDesc || 'INTERNAL_NOTES';
    if (kind === 'INTERNAL_NOTES') E.addNote(t.id, d.threadVO?.resDesc, req.user.id); else E.addResponse(t.id, d.threadVO?.resDesc, req.user.id);
    return { status: 'success', message: 'Notes added successfully', data: { requestId: t.id } };
  }));
  r.post('/secure/api/service_requests/:id/tasks', formOnly, bearer, wrap((req) => {
    const d = withData(req); const t = resolveTicket(req.params.id);
    const id = E.createTask(t.id, { subject: d.taskName, shortDesc: d.taskShortDesc, description: d.taskDesc, teamId: Number(d.teamId), source: 'API' }, req.user.id);
    return { status: 'success', data: { requestTaskId: id } };
  }));
  const cookieAuth = auth(AGENT_COOKIE);
  r.post('/request/create_request', formOnly, cookieAuth, wrap((req) => createFromVO(withData(req), req.user, 'API')));
  r.put('/task/edit_specific_task_details', formOnly, cookieAuth, wrap((req) => {
    const d = withData(req);
    const taskId = Number(d.requestTaskId ?? d.requestTasksId ?? d.taskId);
    const task = E.updateTask(taskId, { teamId: d.teamId ? Number(d.teamId) : undefined, ownerId: d.assignedUserId ? Number(d.assignedUserId) : undefined }, req.user.id);
    return { status: 'success', data: { requestTaskId: task.id } };
  }));
  r.put('/task/add_task_response', formOnly, cookieAuth, wrap((req) => {
    const d = withData(req);
    const taskId = Number(d.requestTaskId ?? d.requestTasksId ?? d.taskId);
    const ST = { 1: 'Open', 2: 'On Hold', 3: 'Closed' };
    const SUB = { Open: { 7: 'Assigned', 8: 'Work in Progress' }, 'On Hold': { 4: 'Awaiting User', 5: 'Awaiting Vendor', 6: 'Awaiting Change' }, Closed: { 3: 'Closed', 4: 'Cancelled' } };
    const status = ST[d.statusId]; if (!status) throw new E.AppError(400, 'Invalid statusId');
    const subStatus = SUB[status][d.subStatusId] || E.taskSubStatuses[status][0];
    const task = E.updateTask(taskId, { status, subStatus, internalNote: d.internalNote || d.resDesc || 'Updated through API' }, req.user.id);
    return { status: 'success', data: { requestTaskId: task.id, statusName: task.status, subStatusName: task.sub_status } };
  }));
  return r;
}

// ---------- apps ----------
function baseApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin'); next(); });
  app.use('/assets', express.static(path.join(PUBLIC, 'assets')));
  app.use('/shared', express.static(path.join(PUBLIC, 'shared')));
  app.get('/files/:name', (req, res) => {
    const f = path.join(UPLOAD_DIR, path.basename(req.params.name));
    if (!fs.existsSync(f)) return res.status(404).end();
    res.sendFile(f, { headers: { 'Content-Type': 'image/*' } });
  });
  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
  app.get('/__admin/defects', (_req, res) => res.json({ active: activeDefects(), defects: DEFECTS }));
  if (process.env.HELIO_ENABLE_RESET !== '0') {
    app.post('/__admin/reset', (req, res) => {
      // allowed from this machine (local only), or with the reset key (header X-Helio-Reset-Key)
      const key = process.env.HELIO_RESET_KEY || '', given = String(req.headers['x-helio-reset-key'] || '');
      const keyOk = key.length >= 16 && given.length === key.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(key));
      const local = !SERVERLESS && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
      if (!keyOk && !local) return res.status(403).json({ status: 'error', message: 'Reset not allowed' });
      res.json({ status: 'success', ...resetDatabase() });
    });
  }
  return app;
}
// Agent portal + REST API, and end-user portal. The end-user portal's API is also served at /portal-api,
// so both portals can share one origin (single-site hosting).
export function buildApps() {
  const agent = baseApp();
  agent.use('/agent', express.static(path.join(PUBLIC, 'agent')));
  agent.use('/api', apiRouter('agent'));
  agent.use(restRouter());
  agent.get(['/', '/login', '/home', '/create-ticket', '/my-approvals', '/request/:id', '/case-view'], (_req, res) => res.sendFile(path.join(PUBLIC, 'agent/index.html')));

  const eup = baseApp();
  eup.use('/eup', express.static(path.join(PUBLIC, 'eup')));
  const eupApi = apiRouter('eup');
  eup.use('/api', eupApi);
  eup.use('/portal-api', eupApi);
  eup.get(['/', '/internal-login', '/portal', '/portal/*'], (_req, res) => res.sendFile(path.join(PUBLIC, 'eup/index.html')));

  // one origin for both: end-user pages and /portal-api go to the end-user app, the rest to the agent app
  const EUP_PATH = /^\/(internal-login|portal|portal-api|eup)(\/|$)/;
  const combined = express();
  combined.disable('x-powered-by');
  combined.use((req, res, next) => (EUP_PATH.test(req.path) ? eup : agent)(req, res, next));
  return { agent, eup, combined };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  loadEnv();
  if (!q.get('SELECT 1 FROM users LIMIT 1')) resetDatabase();
  const { agent, eup } = buildApps();
  const AP = Number(process.env.HELIO_AGENT_PORT || 4100), EP = Number(process.env.HELIO_EUP_PORT || 4200);
  const HOST = process.env.HELIO_HOST || '127.0.0.1';
  agent.listen(AP, HOST, () => console.log(`Helio agent portal + REST API  http://localhost:${AP}/login`));
  eup.listen(EP, HOST, () => console.log(`Helio end-user portal          http://localhost:${EP}/internal-login`));
}
