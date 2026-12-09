// Loads the fictional seed data into a fresh database (repeatable reset).
import { seedDemo } from './demo-data.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getDb, q, DATA_DIR, UPLOAD_DIR } from './db.js';
import { USERS, TEAMS, CATEGORIES, ITEMS, HISTORY_TICKETS } from './seed-data.js';
import { hashPassword, itemByName, userByName, teamByName, addBusinessDays } from './engine.js';

const ENV_FILE = path.resolve(DATA_DIR, '../../.env');

// Reads app/.env (KEY=VALUE). Creates it with random test-only values when missing.
export function loadEnv() {
  if (process.env.HELIO_SERVERLESS === '1') { // hosted: settings come from the host's environment variables only
    const missing = ['HELIO_SEED_PASSWORD', 'HELIO_API_REFRESH_TOKEN'].filter((k) => !process.env[k]);
    if (missing.length) throw new Error(`Missing environment variables: ${missing.join(', ')}`);
    process.env.HELIO_ADMIN_LOGIN ||= 'admin';
    return;
  }
  if (!fs.existsSync(ENV_FILE)) {
    fs.writeFileSync(ENV_FILE, [
      '# Generated test-only values for Helio ServiceDesk (local use). Not production credentials.',
      '# Sign-in for the main persona (user 416875) and password shared by all seed users. Change both here, then run npm run reset.',
      'HELIO_ADMIN_LOGIN=admin',
      'HELIO_SEED_PASSWORD=admin@123',
      `HELIO_API_REFRESH_TOKEN=rt-${crypto.randomBytes(18).toString('hex')}`,
      `HELIO_SESSION_SECRET=${crypto.randomBytes(24).toString('hex')}`,
      '# Intentional defects that reproduce the reference run failures: on | off | comma list (HD-01,...). See server/src/defects.js',
      'HELIO_CX_DEFECTS=on',
      '# Demo tickets BSR8600001... created on every reset: on | off',
      'HELIO_DEMO_DATA=on',
      'HELIO_AGENT_PORT=4100',
      'HELIO_EUP_PORT=4200',
      '',
    ].join('\n'), { mode: 0o600 });
  }
  if (!/^HELIO_ADMIN_LOGIN=/m.test(fs.readFileSync(ENV_FILE, 'utf8'))) fs.appendFileSync(ENV_FILE, 'HELIO_ADMIN_LOGIN=admin\n');
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const TABLES = ['users', 'teams', 'team_members', 'categories', 'items', 'tickets', 'tasks', 'approvals', 'approval_approvers', 'notes', 'attachments', 'watchers', 'history', 'sla', 'sessions', 'api_tokens', 'counters'];

export function resetDatabase() {
  loadEnv();
  const db = getDb();
  db.exec('BEGIN');
  try {
    for (const t of TABLES) db.exec(`DELETE FROM ${t}`);
    const pwHash = hashPassword(process.env.HELIO_SEED_PASSWORD);
    for (const u of USERS) {
      q.run(`INSERT INTO users(id,name,email,login,password_hash,initials,is_agent,division,location,business_phone,mobile_phone,room,sub_company,supplier,okta_id,start_date)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, u.id, u.name, u.email, u.id === 416875 ? (process.env.HELIO_ADMIN_LOGIN || 'admin') : u.login, pwHash,
      u.initials || u.name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase(), u.is_agent ?? 1,
      u.division || 'Demo Division', u.location || 'Demo Remote Location', u.business_phone || '', u.mobile_phone || '',
      u.room || 'Unallocated', u.sub_company || 'Example Corp', u.supplier || '', u.okta_id || '', u.start_date || '');
    }
    for (const u of USERS) {
      const mgr = u.manager ? userByName(u.manager) : userByName('Manager One');
      if (mgr && mgr.id !== u.id) q.run('UPDATE users SET manager_id=? WHERE id=?', mgr.id, u.id);
    }
    for (const t of TEAMS) {
      q.run('INSERT INTO teams(id,name,lead_id) VALUES(?,?,?)', t.id, t.name, userByName(t.lead).id);
      for (const m of t.members) q.run('INSERT OR IGNORE INTO team_members(team_id,user_id) VALUES(?,?)', t.id, userByName(m).id);
    }
    for (const [id, name, parent, sort] of CATEGORIES) q.run('INSERT INTO categories(id,name,parent_id,sort) VALUES(?,?,?,?)', id, name, parent, sort);
    ITEMS.forEach((it, i) => {
      const { id, name, cat, sub, ...config } = it;
      q.run('INSERT INTO items(id,name,category_id,subcategory_id,config,sort) VALUES(?,?,?,?,?,?)', id, name, cat, sub, JSON.stringify(config), i);
    });
    // historical closed tickets for SLA data-driven scenarios
    const demo = userByName('Demo Admin');
    for (const h of HISTORY_TICKETS) {
      const it = itemByName(h.item);
      const team = teamByName(it.config.team), owner = userByName(it.config.owner);
      const start = new Date(h.start);
      const closed = new Date(start.getTime() + 26 * 3600e3);
      const r = q.run(`INSERT INTO tickets(display_id,ticket_type,subject,requester_id,requester_email,creator_id,item_id,category_id,subcategory_id,team_id,owner_id,status,sub_status,origin,legacy_id,priority,description,fields,created_at,updated_at,opened_at,closed_at,resolved_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, h.display_id, 'Service Request', it.name, demo.id, demo.email, demo.id, it.id, it.category_id, it.subcategory_id,
      team.id, owner.id, 'Closed', 'Closed', 'Portal', '', 'High - P2', `<div>${it.name}</div>`, '{}', start.toISOString(), closed.toISOString(), start.toISOString(), closed.toISOString(), closed.toISOString());
      const tid = Number(r.lastInsertRowid);
      if (it.config.sla) {
        q.run("INSERT INTO sla(ticket_id,kind,definition,start_time,due_time,status,breached,completed_at) VALUES(?,?,?,?,?,'Completed',0,?)", tid, 'Response', it.config.sla.response,
          start.toISOString(), new Date(start.getTime() + 24 * 3600e3 + 1000).toISOString(), new Date(start.getTime() + 3600e3).toISOString());
        q.run("INSERT INTO sla(ticket_id,kind,definition,start_time,due_time,status,breached,completed_at) VALUES(?,?,?,?,?,'Completed',0,?)", tid, 'Resolution', it.config.sla.resolution,
          start.toISOString(), new Date(addBusinessDays(start, 5).getTime() + 5000).toISOString(), closed.toISOString());
      }
      q.run('INSERT INTO history(ticket_id,text,actor_id,created_at) VALUES(?,?,?,?)', tid, `Ticket ${h.display_id} has been created`, demo.id, start.toISOString());
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  for (const f of fs.readdirSync(UPLOAD_DIR)) fs.rmSync(path.join(UPLOAD_DIR, f), { force: true });
  const demo = /^(off|0|false)$/i.test(process.env.HELIO_DEMO_DATA || '') ? [] : seedDemo();
  return { users: USERS.length, items: ITEMS.length, historyTickets: HISTORY_TICKETS.length, demoTickets: demo.length };
}
