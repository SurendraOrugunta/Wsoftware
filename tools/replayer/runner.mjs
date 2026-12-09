// Helio replayer: executes the exported CX test-case definitions (tools/replayer/cases.json)
// against the LOCAL Helio ServiceDesk only. Every request the browser or the API steps make is
// checked: anything that is not localhost/127.0.0.1 is blocked and fails the step.
//
// usage: node runner.mjs [tcId ...] [--headed] [--out dir]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const args = process.argv.slice(2);
const headed = args.includes('--headed');
const outDir = args.includes('--out') ? path.resolve(args[args.indexOf('--out') + 1]) : path.join(ROOT, 'verification');
const only = args.filter((a, i) => /^\d+$/.test(a) && args[i - 1] !== '--out');

export const RUN_ORDER = [402, 1641, 1926, 1929, 1960, 2351, 2536, 2556, 2668, 2406, 2518, 2996, 3052, 3295, 3107, 3197, 3815, 3821, 3822, 3837, 3838, 3824, 10439, 2423, 2993, 10637, 11001, 11312, 11317, 11325, 11324, 1644, 3917, 10664, 12288, 12289, 12290, 11320, 11330];
const cases = JSON.parse(fs.readFileSync(path.join(HERE, 'cases.json'), 'utf8'));
const subs = JSON.parse(fs.readFileSync(path.join(ROOT, 'arcus/substitutions.json'), 'utf8'));
const env = Object.fromEntries(fs.readFileSync(path.join(ROOT, 'app/.env'), 'utf8').split('\n').filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const AGENT = `http://localhost:${env.HELIO_AGENT_PORT || 4100}`;
const ENVIRONMENT = { Base_url2: AGENT };
const profile63 = JSON.parse(fs.readFileSync(path.join(ROOT, 'reference/raw/testdata_profile_63.json'), 'utf8')).sets[0]?.data || {};
const FIXTURES = path.join(HERE, 'fixtures');
const T = { el: 10000, short: 3000 };

// ---------- localhost guard ----------
function assertLocal(url) {
  const u = new URL(url, AGENT);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) throw new Error(`BLOCKED non-local host ${u.hostname}`);
  return u.toString();
}

// ---------- substitution ----------
function sub(v) {
  if (v === null || v === undefined) return v;
  let s = String(v);
  for (const [a, b] of subs.urls) s = s.split(a).join(b);
  for (const [a, b] of subs.text) s = s.split(a).join(b);
  s = s.split('[REDACTED-PASSWORD]').join(env.HELIO_SEED_PASSWORD);
  return s;
}

// ---------- run state ----------
class Run {
  constructor(tcId, iteration, dataSet) { this.tcId = tcId; this.iteration = iteration; this.data = { ...(dataSet?.data || {}) }; this.vars = {}; this.rows = []; this.locators = []; }
  interp(s) {
    return String(s).replace(/\$\|([^|]+)\|/g, (_, k) => this.vars[k] ?? '').replace(/\*\|([^|]+)\|/g, (_, k) => ENVIRONMENT[k] ?? '').replace(/@\|([^|]+)\|/g, (_, k) => this.param(k) ?? '');
  }
  param(k) { const v = this.data[k] ?? this.data[k.trim()] ?? profile63[k]; return v === undefined ? undefined : sub(String(v)); }
  value(d) {
    if (!d) return undefined;
    switch (d.type) {
      case 'runtime': return this.vars[d.value];
      case 'parameter': return this.param(d.value);
      case 'environment': return ENVIRONMENT[d.value];
      case 'function': return this.fn(d.fn, d.args);
      default: return this.interp(sub(d.value));
    }
  }
  fn(name, argv) {
    if (/Concat/.test(name)) return argv.map((a) => this.interp(sub(a))).join('');
    throw new Error(`Unsupported function ${name}`);
  }
}

// ---------- element resolution ----------
function selectorOf(e) {
  const def = sub(e.definition);
  switch (e.locatorType) {
    case 'xpath': return `xpath=${def}`;
    case 'csspath': return `css=${def}`;
    case 'id_value': return `css=[id=${JSON.stringify(def)}]`;
    case 'link_text': return `xpath=//a[normalize-space(.)=${xq(def)}]`;
    case 'name': return `css=[name=${JSON.stringify(def)}]`;
    case 'class_name': return `css=.${def}`;
    default: return `xpath=${def}`;
  }
}
function xq(s) { return s.includes('"') ? `concat("${s.split('"').join('",\'"\',"')}")` : `"${s}"`; }
async function find(page, run, step, { wait = 'attached', timeout = T.el } = {}) {
  const e = step.elements[0];
  if (!e) throw new Error('Step has no element');
  const loc = page.locator(selectorOf(e)).first();
  const rec = { tc: run.tcId, step: step.num, name: sub(e.name), locatorType: e.locatorType, definition: sub(e.definition), ok: false };
  run.locators.push(rec);
  try { await loc.waitFor({ state: wait, timeout }); rec.ok = true; } catch (err) { rec.error = 'not found'; throw new Error(`Element "${rec.name}" not ${wait}: ${rec.definition}`); }
  return loc;
}
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
async function textOf(loc) { return loc.evaluate((n) => (n.matches('input,textarea,select') ? n.value : n.innerText ?? n.textContent)); }
async function valueOf(loc) { return loc.evaluate((n) => ('value' in n && n.tagName !== 'BUTTON' && n.tagName !== 'LI' ? n.value : n.innerText ?? n.textContent)); }
async function pageText(page) { return page.evaluate(() => document.body.innerText); }
async function clickLoc(loc, opts = {}) {
  try { await loc.click({ timeout: 4000, ...opts }); } catch (e) {
    if (/intercept|not visible|outside of the viewport|Timeout/i.test(e.message)) await loc.evaluate((n) => { n.scrollIntoView({ block: 'center' }); n.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); n.click(); });
    else throw e;
  }
}
function compare(a, op, b) {
  switch (op) { case '==': case 'equals': return norm(a) === norm(b); case '!=': return norm(a) !== norm(b); case 'contains': return norm(a).includes(norm(b));
    case '>': return Number(a) > Number(b); case '<': return Number(a) < Number(b); default: return norm(a) === norm(b); }
}
function fixturePaths(list) {
  fs.mkdirSync(FIXTURES, { recursive: true });
  return list.split(',').map((n) => n.trim()).filter(Boolean).map((n) => {
    const name = path.basename(n).replace(/[^\w.\- ]/g, '_');
    const p = path.join(FIXTURES, name);
    if (!fs.existsSync(p)) fs.writeFileSync(p, `Helio test fixture ${name}\n`);
    return p;
  });
}

// ---------- NLP step execution ----------
async function nlp(page, ctx, run, s) {
  const d = (k) => run.value(s.data[k]);
  const td = d('testData');
  switch (s.tpl) {
    case 4: await page.waitForLoadState('load'); return {};
    case 27: await page.waitForTimeout(Math.min(Number(td) * 1000, 1500)); return { input: td, note: 'wait compressed to <=1.5s' };
    case 1044: await page.goto(assertLocal(td)); return { input: td };
    case 109: await clickLoc(await find(page, run, s, { wait: 'visible' })); return {};
    case 328: {
      const e = s.elements[0]; const loc = page.locator(selectorOf(e)).first();
      const vis = await loc.isVisible().catch(() => false);
      if (vis) await clickLoc(loc);
      run.locators.push({ tc: run.tcId, step: s.num, name: sub(e.name), locatorType: e.locatorType, definition: sub(e.definition), ok: vis, optional: true });
      return { actual: vis ? 'clicked' : 'not visible (skipped)' };
    }
    case 971: { const loc = await find(page, run, s, { wait: 'visible' }); await loc.click({ timeout: 3000 }).catch(() => loc.focus()); await loc.pressSequentially(String(td ?? ''), { delay: 0 }); return { input: td }; }
    case 111: { const loc = await find(page, run, s, { wait: 'visible' }); await loc.fill(''); return {}; }
    case 1008: await page.keyboard.press('Enter'); return {};
    case 85: { const loc = await find(page, run, s, { wait: 'visible' }); await loc.hover({ timeout: 3000 }).catch(() => loc.evaluate((n) => n.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })))); return {}; }
    case 84: { const loc = await find(page, run, s, { wait: 'visible' }); await loc.click({ button: 'right', timeout: 4000 }); return {}; }
    case 1080: await find(page, run, s, { wait: 'visible', timeout: 15000 }); return {};
    case 1081: case 40022: { const loc = await find(page, run, s); await loc.scrollIntoViewIfNeeded().catch(() => {}); return {}; }
    case 40023: { const loc = await find(page, run, s, { wait: 'visible' }); const b = await loc.boundingBox(); if (b) { await page.mouse.move(b.x + 2, b.y + 2); await page.mouse.down(); await page.mouse.move(b.x + 2 + Number(d('testData1')), b.y + 2 + Number(d('testData2'))); await page.mouse.up(); } return {}; }
    case 36: await find(page, run, s); return { expected: 'element present', actual: 'present' };
    case 1079: await find(page, run, s, { wait: 'visible' }); return { expected: 'displayed', actual: 'displayed' };
    case 1055: { const loc = await find(page, run, s, { wait: 'visible' }); if (!(await loc.isEnabled())) throw new Error('Element is not clickable (disabled)'); return { expected: 'clickable', actual: 'clickable' }; }
    case 627: { const loc = await find(page, run, s); const dis = await loc.isDisabled(); if (!dis) throw new Error('Element is enabled'); return { expected: 'disabled', actual: 'disabled' }; }
    case 35: case 1: {
      const want = norm(td); const end = Date.now() + (s.tpl === 1 ? 15000 : T.short);
      let txt = '';
      do { txt = norm(await pageText(page)); if (txt.includes(want)) return { expected: want, actual: 'present' }; await page.waitForTimeout(250); } while (Date.now() < end);
      throw new Error(`Text "${want}" is not present on the page`);
    }
    case 71: case 970: case 1125: case 48: case 70: case 43: case 44: {
      const loc = await find(page, run, s);
      const want = norm(td);
      const read = [70, 48, 43, 44].includes(s.tpl) ? valueOf : textOf;
      const ok = (got) => (s.tpl === 43 ? norm(got) !== '' : s.tpl === 44 ? norm(got) === '' : [970, 1125].includes(s.tpl) ? norm(got).includes(want) : norm(got) === want);
      let got = await read(loc); const end = Date.now() + T.short;
      while (!ok(got) && Date.now() < end) { await page.waitForTimeout(250); got = await read(loc); }
      const expected = s.tpl === 43 ? 'non-empty' : s.tpl === 44 ? 'empty' : want;
      if (!ok(got)) throw new Error(`Expected "${expected}" but was "${norm(got)}"`);
      return { expected, actual: norm(got) };
    }
    case 67: { const loc = await find(page, run, s); run.vars[td] = norm(await textOf(loc)); return { actual: run.vars[td], note: `stored in ${td}` }; }
    case 60: { const loc = await find(page, run, s); run.vars[td] = norm(await valueOf(loc)); return { actual: run.vars[td], note: `stored in ${td}` }; }
    case 30161: { const v = d('testData1'); run.vars[s.data.testData2.value] = v; return { actual: v }; }
    case 1065: { const name = td; const c = (await ctx.cookies()).find((x) => x.name === name); if (!c) throw new Error(`Cookie ${name} not found`); run.vars.cookie = c.value; return { actual: '(session cookie stored)' }; }
    case 1104: { run.data[s.data.parameter.value] = td; return { input: td, note: `wrote to column ${s.data.parameter.value}` }; }
    case 61121: case 1096: { const a = d('testData1'), op = d('testData2'), b = d('testData3'); if (!compare(a, op, b)) throw new Error(`"${a}" ${op} "${b}" is false`); return { expected: `${b}`, actual: `${a}` }; }
    case 969: {
      const loc = await find(page, run, s); const files = fixturePaths(td);
      if (await loc.evaluate((e) => e.tagName === 'INPUT')) await loc.setInputFiles(files);
      else { // a button that opens the file picker (e.g. the editor's image "Source" button)
        const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10000 }), loc.click()]);
        await fc.setFiles(fc.isMultiple() ? files : files.slice(0, 1));
      }
      return { input: td };
    }
    case 40013: case 40014: return { note: 'screenshot/clipboard step: no effect on the application' };
    case 1086: return {};
    default:
      if (s.plugin && s.plugin['regex-pattern']) {
        const input = run.value(s.plugin['Input-Data']); const re = new RegExp(s.plugin['regex-pattern'].value);
        const m = String(input ?? '').match(re); if (!m) throw new Error(`No match for ${re} in "${input}"`);
        run.vars[s.plugin['Variable-Name'].value] = m[0]; return { input, actual: m[0] };
      }
      if (!s.tpl && !s.elements.length && !s.action) return { note: 'empty step' };
      throw new Error(`Unsupported template ${s.tpl}: ${s.action}`);
  }
}

// ---------- API steps ----------
const jpath = (obj, p) => p.replace(/^\$\.?/, '').split('.').filter(Boolean).reduce((o, k) => (o == null ? undefined : o[k]), obj);
async function apiStep(run, s) {
  const a = s.api;
  const url = assertLocal(run.interp(sub(a.url)));
  const headers = {};
  for (const h of a.headersRaw || []) {
    if (/^authorization$/i.test(h.headerName)) continue; // never forward reference credentials
    let v = h.headerValue;
    if (h.headerType === 'PARAMETER') v = run.param(v);
    else if (h.headerType === 'RUNTIME_VARIABLE') v = run.vars[v];
    else if (h.headerType === 'DATA_GENERATOR') v = run.fn(h.headerValue, h.args);
    else v = run.interp(sub(v));
    if (/^(origin|referer|domain|clientid|serviceaccount)$/i.test(h.headerName)) continue;
    if (v != null) headers[h.headerName] = String(v);
  }
  if (a.auth === 'BEARER_TOKEN' && a.bearer) headers.Authorization = `Bearer ${a.bearer.bearerTokenType === 'RUNTIME_VARIABLE' ? run.vars[a.bearer.bearerToken] : a.bearer.bearerToken}`;
  let body;
  if (a.bodyType === 'FORM_DATA') {
    body = new FormData();
    for (const f of a.formRaw) {
      if (!f.keyName || f.isDisabled) continue;
      let v = f.keyValue;
      if (f.keyType === 'PARAMETER') v = run.param(v);
      else if (f.keyType === 'DATA_GENERATOR') v = run.fn('Concat', f.dataGeneratorArguments.map((x) => x.argumentValue));
      else if (f.keyName === 'refresh_token') v = env.HELIO_API_REFRESH_TOKEN;
      else v = run.interp(sub(v));
      body.append(f.keyName, String(v ?? ''));
    }
  }
  const r = await fetch(url, { method: a.method, headers, body });
  const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = null; }
  if (r.status >= 400) throw new Error(`HTTP ${r.status}: ${text.slice(0, 200)}`);
  const stored = [];
  for (const [name, p] of a.vars) {
    const v = jpath(json, p);
    if (v === undefined) throw new Error(`Failed to store variable - Missing property in path ${p} (response: ${text.slice(0, 160)})`);
    run.vars[name] = typeof v === 'object' ? JSON.stringify(v) : v; stored.push(`${name}=${String(run.vars[name]).slice(0, 60)}`);
  }
  return { input: `${a.method} ${url}`, expected: 'HTTP 2xx', actual: `HTTP ${r.status}`, note: stored.join('; ') };
}

// ---------- tree execution ----------
class StepFail extends Error {}
async function runSteps(page, ctx, run, caseId, prefix = '') {
  const c = cases[String(caseId)];
  if (!c) throw new Error(`Unknown case ${caseId}`);
  const steps = c.steps.filter((s) => !s.disabled);
  const kids = (id) => steps.filter((s) => String(s.parent) === String(id));
  async function list(arr) {
    for (const s of arr) {
      if (s.cond === 'CONDITION_ELSE' || s.cond === 'CONDITION_ELSE_IF') continue;
      if (s.cond === 'CONDITION_IF') {
        const ok = await evalCond(page, run, s);
        log(run, prefix, s, ok ? 'pass' : 'pass', { actual: `condition ${ok}` });
        const branch = kids(s.id).filter((k) => !k.cond || k.cond === 'CONDITION_IF');
        const els = kids(s.id).find((k) => k.cond === 'CONDITION_ELSE');
        if (ok) await list(branch); else if (els) await list(kids(els.id));
        continue;
      }
      if (s.cond === 'LOOP_WHILE') {
        let i = 0;
        for (; i < (s.maxIter || 10); i++) { if (!(await evalCond(page, run, s))) break; await list(kids(s.id)); }
        log(run, prefix, s, 'pass', { actual: `${i} iteration(s)` });
        continue;
      }
      await exec(s);
    }
  }
  async function exec(s) {
    const t0 = Date.now();
    try {
      if (s.type === 'STEP_GROUP') { log(run, prefix, s, 'group', {}); await runSteps(page, ctx, run, s.group, `${prefix}${s.num}>`); return; }
      const r = s.type === 'API_STEP' ? await apiStep(run, s) : await nlp(page, ctx, run, s);
      log(run, prefix, s, 'pass', { ...r, ms: Date.now() - t0 });
    } catch (e) {
      if (e instanceof StepFail) throw e;
      log(run, prefix, s, s.ignore ? 'fail-ignored' : 'fail', { actual: e.message.split('\n')[0], ms: Date.now() - t0 });
      if (!s.ignore) throw new StepFail(`${prefix}${s.num}: ${e.message.split('\n')[0]}`);
    }
  }
  await list(steps.filter((s) => !s.parent));
}
async function evalCond(page, run, s) {
  if (s.tpl === 1096 || s.tpl === 61121) return compare(run.value(s.data.testData1), run.value(s.data.testData2), run.value(s.data.testData3));
  let e = s.elements[0];
  if (!e && s.plugin) { // "While <element> is Present in the page"
    const m = s.action.match(/^While (.+) is (Present|Visible|Not Present)/i);
    e = m && elementByName(m[1]);
  }
  if (!e) return false;
  const vis = await page.locator(selectorOf(e)).first().isVisible().catch(() => false);
  return /not present/i.test(s.action) ? !vis : vis;
}
let catalogByName;
function elementByName(name) {
  if (!catalogByName) { const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'reference/raw/element_catalog.json'), 'utf8')); catalogByName = Object.fromEntries(Object.entries(cat).map(([k, v]) => [k, { name: k, ...v }])); }
  return catalogByName[name];
}
function log(run, prefix, s, status, r) {
  run.rows.push({ tc: run.tcId, iteration: run.iteration, ts: new Date().toISOString(), step: `${prefix}${s.num}`, type: s.type, action: sub(s.action), status, input: r.input, expected: r.expected, actual: r.actual, note: r.note, ms: r.ms });
}

// ---------- main ----------
async function resetDb() { const r = await fetch(`${AGENT}/__admin/reset`, { method: 'POST', headers: process.env.HELIO_RESET_KEY ? { 'X-Helio-Reset-Key': process.env.HELIO_RESET_KEY } : {} }); if (!r.ok) throw new Error(`reset failed ${r.status}`); }
function chainOf(id) { const out = []; let cur = cases[String(id)]; const seen = new Set(); while (cur && !seen.has(cur.id)) { seen.add(cur.id); out.unshift(cur.id); cur = cur.prereq ? cases[String(cur.prereq)] : null; } return out; }

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: !headed });
  const ids = only.length ? only.map(Number) : RUN_ORDER;
  const results = [];
  const allRows = [], allLoc = [];
  for (const id of ids) {
    const c = cases[String(id)];
    const sets = c.dataDriven && c.dataSets?.length ? c.dataSets : [null];
    for (let it = 0; it < sets.length; it++) {
      await resetDb();
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
      await ctx.route('**/*', (route) => { try { assertLocal(route.request().url()); route.continue(); } catch { route.abort('blockedbyclient'); } });
      const page = await ctx.newPage();
      const run = new Run(id, sets[it]?.name || 1, sets[it]);
      const started = new Date().toISOString();
      let status = 'PASS', reason = '';
      const chain = chainOf(id);
      let current = id;
      try { for (const cid of chain) { current = cid; await runSteps(page, ctx, run, cid, String(cid) === String(id) ? '' : `pre:${cid}>`); } }
      catch (e) { status = 'FAIL'; reason = String(current) === String(id) ? e.message : `Test Case pre-requisite failed (${current}): ${e.message}`; await page.screenshot({ path: path.join(outDir, `fail-${id}-${it + 1}.png`) }).catch(() => {}); }
      await ctx.close();
      const counts = run.rows.reduce((m, r) => ((m[r.status] = (m[r.status] || 0) + 1), m), {});
      results.push({ tc: id, name: sub(c.name), iteration: run.iteration, prerequisites: chain.slice(0, -1), started, finished: new Date().toISOString(), status, reason, steps: counts });
      allRows.push(...run.rows); allLoc.push(...run.locators);
      console.log(`${status}  ${id}  ${sub(c.name).slice(0, 70)}${sets.length > 1 || c.dataDriven ? ` [${run.iteration}]` : ''}${reason ? `\n      -> ${reason}` : ''}`);
    }
  }
  await browser.close();
  const tag = only.length ? `-partial` : '';
  fs.writeFileSync(path.join(outDir, `results${tag}.json`), JSON.stringify(results, null, 1));
  fs.writeFileSync(path.join(outDir, `steps${tag}.jsonl`), allRows.map((r) => JSON.stringify(r)).join('\n'));
  fs.writeFileSync(path.join(outDir, `locators${tag}.jsonl`), allLoc.map((r) => JSON.stringify(r)).join('\n'));
  const p = results.filter((r) => r.status === 'PASS').length;
  console.log(`\n${p}/${results.length} passed`);
}
main().catch((e) => { console.error(e); process.exit(1); });
