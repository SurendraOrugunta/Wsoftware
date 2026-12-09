import { chromium } from 'playwright-core';
const b = await chromium.launch(); const p = await b.newPage();
p.on('pageerror', e => console.log('pageerror', e.message)); p.on('console', m => console.log('console', m.type(), m.text()));
await p.goto(process.argv[2]); await p.waitForTimeout(1500);
console.log((await p.content()).slice(0, 1500)); await b.close();
