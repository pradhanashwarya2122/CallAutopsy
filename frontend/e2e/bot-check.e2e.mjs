// Full demo run of the product in a real browser: check calls, company facts, account, API key, import and alert screens,
// team invite, sign out and in, deletion, and every page at phone size. Real backend and providers (about 5 cents).
//   run:  node e2e/bot-check.e2e.mjs        SHOTS=<folder> also saves the README screenshots
//   API_URL, E2E_URL, PLAYWRIGHT_DIR and CHROMIUM work as in app.e2e.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(`${process.env.PLAYWRIGHT_DIR ?? '/opt/node22/lib/node_modules'}/`);
const { chromium } = require('playwright');
const API = process.env.API_URL ?? 'http://localhost:3000';
const APP = process.env.E2E_URL ?? 'http://localhost:5173';
const SHOTS = process.env.SHOTS;
const CALLS = path.resolve(import.meta.dirname, '../../backend/samples/bot-calls');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// What each bundled example must be diagnosed as.
const EXPECT = { misheard: ['misheard'], invented: ['invented_answer'], 'wrong-action': ['wrong_action'], silence: ['dead_air'], 'talks-over': ['talked_over'], loop: ['repeated'], 'cut-off': ['reply_cut_off'], 'gives-up': ['caller_gave_up', 'misheard'], drops: ['connection_drop'], healthy: [] };

let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed += 1; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : `  -> ${String(extra).slice(0, 300)}`}`); };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium' });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 850 }, deviceScaleFactor: 1.5 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)));
page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('DELETE') : d.accept()));
let auth = {};
page.on('request', (r) => { if (r.url().startsWith(API)) for (const k of ['authorization', 'x-workspace-id']) { const v = r.headers()[k]; if (v) auth[k] = v; } });
const api = async (p, o = {}) => { const r = await fetch(API + p, { ...o, headers: { ...(o.auth ?? auth), ...(o.json ? { 'content-type': 'application/json' } : {}) }, body: o.json ? JSON.stringify(o.json) : o.body }); return { status: r.status, json: await r.json().catch(() => null) }; };
const text = () => page.evaluate(() => document.body.innerText);
const shot = async (name) => { if (SHOTS) { await sleep(1800); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
const finished = async (id) => { for (let n = 0; n < 60; n++) { const c = (await api(`/bot-calls/${id}`)).json?.call; if (/completed|failed/.test(c?.status)) return c; await sleep(1000); } return null; };

// 1. landing page leads to the check
await page.goto(APP); if (SHOTS) { await page.waitForSelector('.case .sts.ok', { timeout: 30000 }); await sleep(600); await page.screenshot({ path: path.join(SHOTS, 'landing.png') }); }
let t = await text();
ok('landing: states the problem, the features and a contact', /The problem/.test(t) && /Company facts/.test(t) && /Interested in CallAutopsy/.test(t));
await page.click('text=Check my bot\'s call'); await page.waitForSelector('.bt-example');
ok('landing: the main button opens the call checker', page.url().endsWith('/bot'));

// 2. one example through the page, the rest through the same request the page makes
await page.click('.bt-example:has-text("Made-up refund policy")');
await page.waitForSelector('audio', { timeout: 60000 });
const first = page.url().split('/').pop();
t = await text();
ok('report: names the problem and shows the policy next to it', /Made up an answer/.test(t) && /Your facts say/.test(t) && /30 days/.test(t) && /Cause found/i.test(t), t.slice(0, 300));
await page.click('.bt-play'); await sleep(1500);
const at = await page.evaluate(() => document.querySelector('audio').currentTime);
ok('report: play jumps to the moment', at > 4, at);
await page.evaluate(() => document.querySelector('audio').pause());
if (SHOTS) { await page.reload(); await page.waitForSelector('audio'); await shot('report'); }
const ids = { invented: first };
for (const name of Object.keys(EXPECT)) if (name !== 'invented') { await sleep(3100); ids[name] = (await api('/bot-calls', { method: 'POST', json: { exampleId: `example-${name}.wav` } })).json?.callId; }
for (const [name, want] of Object.entries(EXPECT)) {
  const c = await finished(ids[name]);
  const got = c?.report?.issues?.[0]?.type;
  ok(`example ${name}: ${want.join(' or ') || 'healthy'}`, c && (want.length ? want.includes(got) : c.status === 'completed' && !got), `${c?.status} ${got} ${c?.error_message ?? ''}`);
}

// 3. create an account; the calls come along
const email = `demo${Date.now()}@example.com`; const password = `demo-run-${Date.now()}`;
await page.goto(`${APP}/account`); await page.waitForSelector('text=come with you');
await page.fill('label:has-text("Company") input', 'Northwind Support'); await page.fill('input[type=email]', email); await page.fill('input[type=password]', password);
await page.click('form .pc-btn'); await page.waitForURL('**/bot'); await page.waitForSelector('.bt-call');
ok('account: the calls made before signing up are still there', (await api('/bot-calls')).json.calls.length === 10);
await shot('my-bot');

// 4. company facts, then the visitor's own recording is checked against them
await page.goto(`${APP}/bot?tab=facts`); await page.click('text=Add facts');
await page.fill('form input.pc-input', 'Returns policy'); await page.fill('textarea', 'Items can be returned within 30 days of delivery. We never pay bonuses.');
await page.click('form .pc-btn:has-text("Save")'); await page.waitForSelector('.pc-h:has-text("Returns policy")');
await sleep(3000); await page.goto(`${APP}/bot`);
await page.setInputFiles('input[type=file]', path.join(CALLS, 'example-invented.wav'));
await page.waitForURL('**/bot/*', { timeout: 30000 }); await page.waitForSelector('audio', { timeout: 60000 });
const up = await finished(page.url().split('/').pop());
ok('upload: checked against the facts typed in', up.report.issues[0]?.type === 'invented_answer' && /30 days/.test(up.report.issues[0]?.fact ?? ''), JSON.stringify(up.report.issues));

// 5. API key
await page.goto(`${APP}/bot?tab=import`); await page.fill('[aria-label="Name for the new key"]', 'Demo'); await page.click('.pc-btn:has-text("Create")');
await page.waitForSelector('[aria-label="New API key"]');
const key = await page.inputValue('[aria-label="New API key"]');
const form = new FormData(); form.set('audio', new Blob([fs.readFileSync(path.join(CALLS, 'example-loop.wav'))], { type: 'audio/wav' }), 'loop.wav'); form.set('externalId', 'demo-1');
const sent = await api('/v1/calls', { method: 'POST', body: form, auth: { authorization: `Bearer ${key}` } });
const viaApi = sent.json?.callId && await finished(sent.json.callId);
ok('API: a call sent with a key is checked', sent.status === 202 && viaApi?.report?.issues[0]?.type === 'repeated', JSON.stringify(sent.json));
await page.reload(); await page.waitForSelector('text=Twilio'); ok('import: Twilio, Vapi and Retell are offered', /Vapi/.test(await text()) && /Retell/.test(await text())); await shot('import');

// 6. alerts and team
await page.goto(`${APP}/ops`); await page.waitForSelector('text=Send a test'); t = await text();
ok('monitor: alerts and weekly summary are there', /Slack/.test(t) && /every Monday/.test(t)); await shot('monitor');
await page.goto(`${APP}/account`); await page.fill('[aria-label="Email to invite"]', 'colleague@example.com'); await page.click('.pc-btn:has-text("Invite")');
await page.waitForSelector('[aria-label="Invitation link"], .bt-msg.ok'); ok('team: an invitation is created', true);
await page.goto(`${APP}/analyze`); await shot('accuracy');

// 7. sign out, wrong password, sign in
await page.goto(`${APP}/account`); await page.click('text=Sign out'); await sleep(1500);
await page.goto(`${APP}/account`); await page.waitForSelector('form'); await page.click('form .pc-tabs button:has-text("Sign in")');
await page.fill('input[type=email]', email); await page.fill('input[type=password]', 'not-the-password'); await page.click('form .pc-btn'); await page.waitForSelector('.bt-msg');
ok('sign in: a wrong password is refused', page.url().includes('/account'));
errors.splice(0, errors.length, ...errors.filter((e) => !/401/.test(e))); // the browser logs that refusal itself
await page.fill('input[type=password]', password); await page.click('form .pc-btn'); await page.waitForURL('**/bot'); await page.waitForSelector('.bt-call');
ok('sign in: the calls are back', (await api('/bot-calls')).json.calls.length === 12);

// 8. delete one call
await page.goto(`${APP}/bot/${first}`); await page.waitForSelector('audio'); await page.click('text=Delete call'); await page.waitForURL('**/bot');
ok('delete: the call and its audio are gone', (await api(`/bot-calls/${first}`)).status === 404);

// 9. every page on a phone
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await ctx.storageState() });
const m = await phone.newPage(); m.on('pageerror', (e) => errors.push(e.message));
const other = (await api('/bot-calls')).json.calls.find((c) => /order/i.test(c.title)).id;
for (const [name, url] of [['landing', '/'], ['my-bot', '/bot'], ['report', `/bot/${other}`], ['simulator', '/app'], ['compare', '/ab'], ['accuracy', '/analyze'], ['monitor', '/ops'], ['account', '/account'], ['privacy', '/privacy']]) {
  await m.goto(APP + url); await sleep(1500);
  const r = await m.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, nav: [...document.querySelectorAll('.ca-nav a,.ca-nav .on')].map((e) => e.getBoundingClientRect()).filter((b) => b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1 && b.height >= 44).length }));
  ok(`phone ${name}: nothing runs off the screen${name === 'landing' ? '' : ', all six tabs reachable'}`, r.over <= 0 && (name === 'landing' || r.nav === 6), JSON.stringify(r));
  if (SHOTS && ['landing', 'my-bot', 'report'].includes(name)) await m.screenshot({ path: path.join(SHOTS, `phone-${name}.png`) });
}
ok('no page or console errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(failed ? `\n${failed} FAILED` : '\nAll passed');
process.exit(failed ? 1 : 0);
