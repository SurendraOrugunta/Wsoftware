// SQLite access layer (node:sqlite, synchronous)
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.HELIO_DATA_DIR || path.resolve(here, '../data');
export const DB_FILE = path.join(DATA_DIR, 'helio.db');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, login TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, initials TEXT, is_agent INTEGER DEFAULT 1, division TEXT, location TEXT,
  business_phone TEXT, mobile_phone TEXT, manager_id INTEGER, room TEXT, sub_company TEXT, supplier TEXT,
  okta_id TEXT, start_date TEXT);
CREATE TABLE IF NOT EXISTS teams (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, lead_id INTEGER);
CREATE TABLE IF NOT EXISTS team_members (team_id INTEGER, user_id INTEGER, PRIMARY KEY(team_id,user_id));
CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL, parent_id INTEGER, sort INTEGER);
CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, category_id INTEGER, subcategory_id INTEGER,
  config TEXT NOT NULL, sort INTEGER);
CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY, display_id TEXT UNIQUE, ticket_type TEXT, subject TEXT, requester_id INTEGER, requester_email TEXT,
  creator_id INTEGER, item_id INTEGER, category_id INTEGER, subcategory_id INTEGER, team_id INTEGER, owner_id INTEGER,
  status TEXT, sub_status TEXT, origin TEXT, legacy_id TEXT, priority TEXT, description TEXT, fields TEXT DEFAULT '{}',
  parent_id INTEGER, created_at TEXT, updated_at TEXT, resolved_at TEXT, closed_at TEXT, opened_at TEXT);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY, display_id TEXT UNIQUE, ticket_id INTEGER, def_key TEXT, subject TEXT, short_desc TEXT, description TEXT,
  team_id INTEGER, owner_id INTEGER, status TEXT, sub_status TEXT, fields TEXT DEFAULT '{}', source TEXT,
  created_at TEXT, updated_at TEXT, closed_at TEXT);
CREATE TABLE IF NOT EXISTS approvals (
  id INTEGER PRIMARY KEY, ticket_id INTEGER, step_no INTEGER, description TEXT, status TEXT, created_at TEXT, sent_at TEXT, decided_at TEXT);
CREATE TABLE IF NOT EXISTS approval_approvers (
  id INTEGER PRIMARY KEY, approval_id INTEGER, user_id INTEGER, from_user_id INTEGER, status TEXT, note TEXT, created_at TEXT, decided_at TEXT);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY, ticket_id INTEGER, task_id INTEGER, kind TEXT, body TEXT, author_id INTEGER, created_at TEXT);
CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY, ticket_id INTEGER, task_id INTEGER, filename TEXT, stored TEXT, size INTEGER, mime TEXT,
  uploaded_by INTEGER, created_at TEXT, deleted INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS watchers (id INTEGER PRIMARY KEY, ticket_id INTEGER, user_id INTEGER, email TEXT, external INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, ticket_id INTEGER, text TEXT, actor_id INTEGER, created_at TEXT);
CREATE TABLE IF NOT EXISTS sla (
  id INTEGER PRIMARY KEY, ticket_id INTEGER, kind TEXT, definition TEXT, start_time TEXT, due_time TEXT, status TEXT,
  breached INTEGER DEFAULT 0, pause_started TEXT, paused_ms INTEGER DEFAULT 0, completed_at TEXT);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER, portal TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS api_tokens (token TEXT PRIMARY KEY, user_id INTEGER, expires_at TEXT);
CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER);
CREATE INDEX IF NOT EXISTS ix_tasks_ticket ON tasks(ticket_id);
CREATE INDEX IF NOT EXISTS ix_appr_ticket ON approvals(ticket_id);
CREATE INDEX IF NOT EXISTS ix_hist_ticket ON history(ticket_id);
CREATE INDEX IF NOT EXISTS ix_notes_ticket ON notes(ticket_id);
`;

// Two drivers:
//  - file   (default, local): node:sqlite on app/server/data/helio.db
//  - memory (HELIO_DB_DRIVER=memory, Netlify): sql.js (WebAssembly) in memory; the host
//    loads and saves the whole database as bytes (see server/src/serverless.js)
const MEMORY = process.env.HELIO_DB_DRIVER === 'memory';
let db, SQL;

class MemoryDb { // the subset of node:sqlite's DatabaseSync used by Helio, on top of sql.js
  constructor(bytes) { this.d = new SQL.Database(bytes ? new Uint8Array(bytes) : undefined); }
  exec(sql) { this.d.exec(sql); }
  close() { this.d.close(); }
  prepare(sql) {
    const d = this.d;
    const rows = (p) => { const st = d.prepare(sql); try { st.bind(p.map((v) => (v === undefined ? null : v))); const out = []; while (st.step()) out.push(st.getAsObject()); return out; } finally { st.free(); } };
    return {
      all: (...p) => rows(p),
      get: (...p) => rows(p)[0],
      run: (...p) => { rows(p); return { changes: d.getRowsModified(), lastInsertRowid: d.exec('SELECT last_insert_rowid()')[0].values[0][0] }; },
    };
  }
  export() { return this.d.export(); }
}

export async function initMemoryDriver() {
  if (SQL) return;
  const require = createRequire(import.meta.url);
  const initSqlJs = require('sql.js');
  const wasm = fs.readFileSync(require.resolve('sql.js/dist/sql-wasm.wasm'));
  SQL = await initSqlJs({ wasmBinary: wasm });
}
// memory driver: replace the database with these bytes (or an empty one)
export function loadDb(bytes) {
  if (db) db.close();
  db = new MemoryDb(bytes);
  db.exec('PRAGMA foreign_keys=OFF;');
  db.exec(SCHEMA);
}
export function exportDb() { return db.export(); }

let DatabaseSync;
export function getDb() {
  if (!db) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    if (MEMORY) { if (!SQL) throw new Error('memory driver not initialised'); loadDb(); return db; }
    DatabaseSync ??= createRequire(import.meta.url)('node:sqlite').DatabaseSync;
    db = new DatabaseSync(DB_FILE);
    db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=OFF;');
    db.exec(SCHEMA);
  }
  return db;
}
export function closeDb() { if (db) { db.close(); db = undefined; } }

export const q = {
  all: (sql, ...p) => getDb().prepare(sql).all(...p),
  get: (sql, ...p) => getDb().prepare(sql).get(...p),
  run: (sql, ...p) => getDb().prepare(sql).run(...p),
};

let txDepth = 0;
export function tx(fn) { // re-entrant: nested calls use savepoints
  const d = getDb(); const sp = `sp${txDepth}`;
  d.exec(txDepth ? `SAVEPOINT ${sp}` : 'BEGIN'); txDepth++;
  try { const r = fn(); txDepth--; d.exec(txDepth ? `RELEASE ${sp}` : 'COMMIT'); return r; }
  catch (e) { txDepth--; d.exec(txDepth ? `ROLLBACK TO ${sp}; RELEASE ${sp}` : 'ROLLBACK'); throw e; }
}
export function nextCounter(name, start) {
  const row = q.get('SELECT value FROM counters WHERE name=?', name);
  const v = row ? row.value + 1 : start;
  q.run('INSERT INTO counters(name,value) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value', name, v);
  return v;
}
