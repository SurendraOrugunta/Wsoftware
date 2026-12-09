// Runs Helio inside a serverless function (Netlify). The whole SQLite database lives in memory (sql.js)
// and is saved as one blob after every request that changed it; uploaded files are saved as blobs too.
// Two function instances never overwrite each other's changes: a save only succeeds if the stored
// database is still the version this instance loaded (etag), otherwise the request is replayed on the
// newer data.
//
// createHandler(getStores) -> async (Request) => Response
//   getStores() returns { db, files }: stores with getMetadata / getWithMetadata / set / list / delete / get
//   (the @netlify/blobs Store API; tests pass an in-memory implementation).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

process.env.HELIO_SERVERLESS = '1';
process.env.HELIO_DB_DRIVER = 'memory';
process.env.HELIO_DATA_DIR ||= '/tmp/helio';

const DB_KEY = 'helio.db';
const MAX_ATTEMPTS = 4;

export function createHandler(getStores) {
  let started, port, etag = null, M;
  const known = new Set(); // upload files present in the file store
  let queue = Promise.resolve();

  async function start() {
    const db = await import('./db.js');
    const seed = await import('./seed.js');
    const server = await import('./server.js');
    seed.loadEnv();
    await db.initMemoryDriver();
    M = { ...db, resetDatabase: seed.resetDatabase };
    const { combined } = server.buildApps();
    const srv = http.createServer(combined);
    await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
    port = srv.address().port;
  }
  const changes = () => M.q.get('SELECT total_changes() AS n').n;

  // bring the in-memory database up to the stored version (or create the first one)
  async function syncIn(stores, force) {
    const meta = await stores.db.getMetadata(DB_KEY);
    if (!meta) {
      M.loadDb(); M.resetDatabase();
      const r = await stores.db.set(DB_KEY, new Blob([M.exportDb()]), { onlyIfNew: true });
      if (r.modified) { etag = r.etag; return; }
      return syncIn(stores, true); // another instance created it first
    }
    if (!force && meta.etag === etag) return;
    const r = await stores.db.getWithMetadata(DB_KEY, { type: 'arrayBuffer' });
    M.loadDb(r.data); etag = r.etag;
  }

  async function ensureFiles(stores, names) {
    for (const n of names) {
      const f = path.join(M.UPLOAD_DIR, path.basename(n));
      if (fs.existsSync(f)) continue;
      const data = await stores.files.get(path.basename(n), { type: 'arrayBuffer' });
      if (data) { fs.mkdirSync(M.UPLOAD_DIR, { recursive: true }); fs.writeFileSync(f, Buffer.from(data)); known.add(path.basename(n)); }
    }
  }
  function filesNeeded(method, p) {
    if (method !== 'GET') return [];
    const m = p.match(/^\/files\/([^/]+)$/);
    if (m) return [decodeURIComponent(m[1])];
    if (/attachments|download|zip/i.test(p)) return M.q.all('SELECT stored FROM attachments WHERE deleted=0').map((r) => r.stored);
    return [];
  }
  async function pushNewFiles(stores) {
    if (!fs.existsSync(M.UPLOAD_DIR)) return;
    for (const n of fs.readdirSync(M.UPLOAD_DIR)) {
      if (known.has(n)) continue;
      await stores.files.set(n, new Blob([fs.readFileSync(path.join(M.UPLOAD_DIR, n))]));
      known.add(n);
    }
  }
  async function clearFiles(stores) {
    const { blobs } = await stores.files.list();
    for (const b of blobs) await stores.files.delete(b.key);
    known.clear();
  }

  async function forward(req, body) {
    const url = new URL(req.url);
    const headers = {};
    for (const [k, v] of req.headers) if (!['host', 'connection', 'content-length', 'transfer-encoding'].includes(k)) headers[k] = v;
    const r = await fetch(`http://127.0.0.1:${port}${url.pathname}${url.search}`, { method: req.method, headers, body, redirect: 'manual' });
    return { status: r.status, headers: r.headers, body: await r.arrayBuffer() };
  }
  function toResponse(r) {
    const h = new Headers();
    for (const [k, v] of r.headers) if (!['set-cookie', 'content-encoding', 'transfer-encoding', 'connection', 'content-length'].includes(k)) h.set(k, v);
    for (const c of r.headers.getSetCookie()) h.append('set-cookie', c);
    return new Response([204, 304].includes(r.status) ? null : r.body, { status: r.status, headers: h });
  }

  async function handle(req) {
    started ||= start();
    await started;
    const stores = getStores();
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.from(await req.arrayBuffer());
    const p = new URL(req.url).pathname;
    let force = false;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      await syncIn(stores, force);
      await ensureFiles(stores, filesNeeded(req.method, p));
      const before = changes();
      const r = await forward(req, body);
      if (changes() === before) return toResponse(r);
      if (p === '/__admin/reset' && r.status === 200) await clearFiles(stores);
      await pushNewFiles(stores); // files first, so a saved database never points at a missing file
      const w = await stores.db.set(DB_KEY, new Blob([M.exportDb()]), { onlyIfMatch: etag });
      if (w.modified) { etag = w.etag; return toResponse(r); }
      force = true; // someone else saved first: replay this request on their version
    }
    return new Response(JSON.stringify({ status: 'error', message: 'The service is busy. Please try again.' }), { status: 503, headers: { 'content-type': 'application/json' } });
  }

  // one request at a time per instance (the database is shared in-process state)
  return (req) => { const run = queue.then(() => handle(req)); queue = run.catch(() => {}); return run; };
}
