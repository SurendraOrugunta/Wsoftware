// Local stand-in for the Netlify site: static pages + redirects from ../../netlify.toml, the real
// function code (netlify/functions/helio.mjs config + server/src/serverless.js) and an in-memory Blobs store.
// Serves the same site on ports 4100 and 4200 so the local test URLs keep working.
//   npm run netlify:local      (needs HELIO_SEED_PASSWORD, HELIO_API_REFRESH_TOKEN, HELIO_RESET_KEY; taken from app/.env if set there)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(here, '..');
const PUBLIC = path.join(APP, 'public');
for (const line of (fs.existsSync(path.join(APP, '.env')) ? fs.readFileSync(path.join(APP, '.env'), 'utf8') : '').split('\n')) {
  const m = line.match(/^([A-Z_]+)=(.*)$/); if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
}
process.env.HELIO_RESET_KEY ||= `local-${crypto.randomBytes(12).toString('hex')}`;
process.env.HELIO_DATA_DIR ||= fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'helio-netlify-'));

class MemoryStore { // the parts of @netlify/blobs' Store that serverless.js uses
  constructor() { this.m = new Map(); }
  async getMetadata(k) { const e = this.m.get(k); return e ? { etag: e.etag, metadata: {} } : null; }
  async getWithMetadata(k) { const e = this.m.get(k); return e ? { data: e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + e.data.byteLength), etag: e.etag, metadata: {} } : null; }
  async get(k) { const e = this.m.get(k); return e ? e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + e.data.byteLength) : null; }
  async set(k, data, o = {}) {
    const e = this.m.get(k);
    if (o.onlyIfNew && e) return { modified: false };
    if (o.onlyIfMatch && (!e || e.etag !== o.onlyIfMatch)) return { modified: false };
    const etag = `"${crypto.randomUUID()}"`; this.m.set(k, { data: Buffer.from(data instanceof Blob ? await data.arrayBuffer() : data), etag }); return { modified: true, etag };
  }
  async list() { return { blobs: [...this.m.entries()].map(([key, e]) => ({ key, etag: e.etag })), directories: [] }; }
  async delete(k) { this.m.delete(k); }
}
const stores = { db: new MemoryStore(), files: new MemoryStore() };

const fn = await import('./functions/helio.mjs');
const { createHandler } = await import('../server/src/serverless.js');
const handler = createHandler(() => stores);
const fnPaths = fn.config.path.map((p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`));

const toml = fs.readFileSync(path.resolve(APP, '../netlify.toml'), 'utf8');
const redirects = [...toml.matchAll(/from = "([^"]+)"\s+to = "([^"]+)"\s+status = 200/g)].map(([, from, to]) => ({ from, to }));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
function sendFile(res, f) { res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }

async function onRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (fnPaths.some((r) => r.test(url.pathname))) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
    const r = await handler(new Request(url, { method: req.method, headers: req.headers, body }));
    const headers = {}; for (const [k, v] of r.headers) if (k !== 'set-cookie') headers[k] = v;
    const cookies = r.headers.getSetCookie(); if (cookies.length) headers['set-cookie'] = cookies;
    res.writeHead(r.status, headers); res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  const f = path.join(PUBLIC, path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, ''));
  if (f.startsWith(PUBLIC) && fs.existsSync(f) && fs.statSync(f).isFile()) return sendFile(res, f);
  const rule = redirects.find((r) => (r.from.endsWith('/*') ? url.pathname.startsWith(r.from.slice(0, -1)) : url.pathname === r.from));
  if (rule) return sendFile(res, path.join(PUBLIC, rule.to));
  res.writeHead(404).end('Not found');
}
const serve = (req, res) => onRequest(req, res).catch((e) => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); });
for (const port of [4100, 4200]) http.createServer(serve).listen(port, '127.0.0.1', () => console.log(`Netlify stand-in on http://localhost:${port}  (agent /login, end-user /internal-login)`));
