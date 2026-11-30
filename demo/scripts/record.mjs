// Drives the BackOnTrack demo end-to-end and captures screencast frames + timing marks.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { writeFile } from 'fs/promises';
import path from 'path';

const DIR = path.resolve('.');
const FRAMES = path.join(DIR, 'frames');
// Point at a running BackOnTrack frontend (ideally one whose backend has telephony disabled).
const URL = process.env.DEMO_URL || 'http://127.0.0.1:3000/';
const W = 1440, H = 900;
const narration = Object.fromEntries(JSON.parse(readFileSync('narration.json', 'utf8')).map((l) => [l.id, l.text]));
const durations = JSON.parse(readFileSync('audio/durations.json', 'utf8').replace(/^﻿/, ''));

rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });

const now = () => Date.now() / 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = []; // {file, t}
const marks = { narration: [], fast: [] };
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-video-capture=${path.join(DIR, 'crowd.y4m')}`,
    '--autoplay-policy=no-user-gesture-required',
    `--window-size=${W},${H}`,
  ],
});
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await context.grantPermissions(['camera'], { origin: URL });
const page = await context.newPage();

// ---------- On-page overlays: captions, cursor, chapter pill, title cards, fast-forward badge ----------
await page.addInitScript(() => {
  const css = `
  #demo-cursor{position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
    background:rgba(29,134,255,.28);border:2px solid #1D86FF;box-shadow:0 2px 10px rgba(29,134,255,.45);
    z-index:2147483647;pointer-events:none;transition:transform .12s ease;}
  #demo-cursor.down{transform:scale(.7);background:rgba(29,134,255,.55)}
  .demo-ripple{position:fixed;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;border:3px solid #1D86FF;
    z-index:2147483646;pointer-events:none;animation:demoRip .6s ease-out forwards}
  @keyframes demoRip{to{transform:scale(4.2);opacity:0}}
  #demo-caption{position:fixed;left:50%;bottom:28px;transform:translateX(-50%) translateY(10px);max-width:1040px;
    padding:14px 24px;border-radius:14px;background:rgba(10,22,48,.86);color:#fff;font:500 19px/1.45 Inter,system-ui,sans-serif;
    text-align:center;z-index:2147483645;pointer-events:none;opacity:0;transition:opacity .35s, transform .35s;
    box-shadow:0 10px 40px rgba(10,22,48,.35);backdrop-filter:blur(6px)}
  #demo-caption.on{opacity:1;transform:translateX(-50%) translateY(0)}
  #demo-chapter{position:fixed;right:22px;top:16px;padding:7px 14px;border-radius:999px;background:rgba(10,22,48,.82);
    color:#fff;font:600 13px Inter,system-ui,sans-serif;z-index:2147483645;pointer-events:none;opacity:0;transition:opacity .4s}
  #demo-chapter.on{opacity:1}
  #demo-chapter b{color:#7cc0ff;margin-right:8px}
  #demo-ff{position:fixed;left:50%;top:18px;transform:translateX(-50%);padding:8px 16px;border-radius:999px;
    background:#1D86FF;color:#fff;font:600 14px Inter,system-ui,sans-serif;z-index:2147483645;pointer-events:none;
    opacity:0;transition:opacity .3s;box-shadow:0 6px 24px rgba(29,134,255,.45)}
  #demo-ff.on{opacity:1}
  #demo-card{position:fixed;inset:0;z-index:2147483640;display:flex;flex-direction:column;align-items:center;justify-content:center;
    background:radial-gradient(1200px 700px at 30% 20%,#ffffff 0%,#e8f1fd 45%,#d3e4fa 100%);opacity:0;pointer-events:none;
    transition:opacity .7s;font-family:Inter,system-ui,sans-serif;color:#0E1730}
  #demo-card.on{opacity:1}
  #demo-card .badge{width:84px;height:84px;border-radius:22px;background:linear-gradient(160deg,#4aa3ff,#1D86FF 60%,#0f6ee0);
    display:flex;align-items:center;justify-content:center;box-shadow:0 18px 50px rgba(29,134,255,.4);margin-bottom:26px}
  #demo-card h1{font-size:64px;font-weight:800;letter-spacing:-1.5px;margin:0}
  #demo-card h1 span{color:#1D86FF}
  #demo-card p{font-size:24px;color:#41557a;margin:14px 0 0}
  #demo-card .sub{margin-top:34px;font-size:15px;letter-spacing:3px;text-transform:uppercase;color:#6b7fa3}
  #demo-card ul{list-style:none;padding:0;margin:30px 0 0;display:flex;gap:12px;flex-wrap:wrap;justify-content:center;max-width:900px}
  #demo-card li{padding:8px 16px;border-radius:999px;background:#fff;border:1px solid #c9d9f1;font-size:15px;color:#24406e}`;
  const mount = () => {
    if (document.getElementById('demo-cursor')) return;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    for (const id of ['demo-cursor', 'demo-caption', 'demo-chapter', 'demo-ff', 'demo-card']) {
      const d = document.createElement('div'); d.id = id; document.body.appendChild(d);
    }
    const cur = document.getElementById('demo-cursor');
    cur.style.transform = 'translate(-100px,-100px)';
    let cx = -100, cy = -100;
    document.addEventListener('mousemove', (e) => { cx = e.clientX; cy = e.clientY; cur.style.left = cx + 'px'; cur.style.top = cy + 'px'; cur.style.transform = ''; }, true);
    document.addEventListener('mousedown', () => { cur.classList.add('down'); const r = document.createElement('div'); r.className = 'demo-ripple'; r.style.left = cx + 'px'; r.style.top = cy + 'px'; document.body.appendChild(r); setTimeout(() => r.remove(), 700); }, true);
    document.addEventListener('mouseup', () => cur.classList.remove('down'), true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
});

const ui = {
  caption: (text) => page.evaluate((t) => { const c = document.getElementById('demo-caption'); if (!c) return; if (t) { c.textContent = t; c.classList.add('on'); } else c.classList.remove('on'); }, text),
  chapter: (n, label) => page.evaluate(([n, l]) => { const c = document.getElementById('demo-chapter'); if (!c) return; if (l) { c.innerHTML = `<b>${n}</b>${l}`; c.classList.add('on'); } else c.classList.remove('on'); }, [n, label]),
  ff: (on) => page.evaluate((o) => { const c = document.getElementById('demo-ff'); if (!c) return; c.textContent = '⏩  Fast-forward · AI agents working'; c.classList.toggle('on', o); }, on),
  card: (html) => page.evaluate((h) => { const c = document.getElementById('demo-card'); if (!c) return; if (h) { c.innerHTML = h; c.classList.add('on'); } else c.classList.remove('on'); }, html),
};

// ---------- Screencast capture ----------
const cdp = await context.newCDPSession(page);
let frameNo = 0;
cdp.on('Page.screencastFrame', async ({ data, sessionId }) => {
  const t = now();
  const file = `f${String(frameNo++).padStart(6, '0')}.jpg`;
  frames.push({ file, t });
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  await writeFile(path.join(FRAMES, file), Buffer.from(data, 'base64'));
});

// ---------- Helpers ----------
async function say(id, { hold = 0.5 } = {}) {
  const text = narration[id];
  const d = durations[id];
  if (!text || d === undefined) throw new Error('missing narration ' + id);
  marks.narration.push({ id, t: now() });
  await ui.caption(text);
  await sleep((d + hold) * 1000);
  await ui.caption(null);
  await sleep(250);
}
let mx = W / 2, my = H / 2;
async function moveTo(locator, { steps = 28 } = {}) {
  try {
    await locator.waitFor({ state: 'visible', timeout: 15000 });
    await locator.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
    const b = await locator.boundingBox({ timeout: 5000 });
    if (!b) return false;
    const tx = b.x + b.width / 2, ty = b.y + b.height / 2;
    await page.mouse.move(tx, ty, { steps });
    mx = tx; my = ty;
    await sleep(180);
    return true;
  } catch (e) {
    log('moveTo skipped:', e.message.split('\n')[0]);
    return false;
  }
}
async function click(locator, opts) {
  if (await moveTo(locator, opts)) {
    await page.mouse.down(); await sleep(90); await page.mouse.up();
  } else {
    await locator.click({ timeout: 10000 }).catch((e) => log('click failed:', e.message.split('\n')[0]));
  }
  await sleep(450);
}
const btn = (name) => page.getByRole('button', { name }).first();
async function smoothScroll(toY, ms = 1800) {
  await page.evaluate(([toY, ms]) => new Promise((res) => {
    const y0 = window.scrollY, dy = (toY === 'bottom' ? document.documentElement.scrollHeight - innerHeight : toY) - y0, t0 = performance.now();
    const step = (t) => { const p = Math.min(1, (t - t0) / ms); const e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; window.scrollTo(0, y0 + dy * e); p < 1 ? requestAnimationFrame(step) : res(); };
    requestAnimationFrame(step);
  }), [toY, ms]);
  await sleep(300);
}
async function scrollToEl(locator, block = 'center') {
  await locator.evaluate((el, block) => el.scrollIntoView({ behavior: 'smooth', block }), block, { timeout: 15000 })
    .catch((e) => log('scrollToEl skipped:', e.message.split('\n')[0]));
  await sleep(1100);
}
async function agentWait(label, fn, timeout = 240000) {
  const t0 = now();
  log('waiting for', label);
  await ui.ff(true);
  marks.fast.push({ label, start: t0 });
  try {
    await fn(timeout);
    log('done', label, (now() - t0).toFixed(1) + 's');
  } catch (e) {
    log('WAIT FAILED', label, e.message.split('\n')[0]);
    await page.screenshot({ path: `fail_${label}.png` });
  } finally {
    marks.fast[marks.fast.length - 1].end = now();
    await ui.ff(false);
    await sleep(600);
  }
}
// Keep the demo pinned to the event our own pipeline run created, even if another
// client connected to the backend broadcasts a new event mid-recording.
let demoEventId = null;
async function ensureEvent() {
  if (!demoEventId) return;
  const topbar = await page.evaluate(() => document.querySelector('main')?.previousElementSibling?.textContent || '');
  if (topbar.includes(demoEventId)) return;
  log('event switched away; re-selecting', demoEventId);
  await page.locator('aside button', { hasText: demoEventId }).first().click({ timeout: 10000 }).catch((e) => log('reselect failed', e.message.split('\n')[0]));
  await sleep(800);
}
const textVisible = (re) => (timeout) => page.getByText(re).first().waitFor({ state: 'visible', timeout });
async function typeInto(locator, text, delay = 28) {
  try {
    await click(locator);
    await locator.fill('');
    await locator.pressSequentially(text, { delay });
  } catch (e) {
    log('typeInto failed:', e.message.split('\n')[0]);
  }
  await sleep(300);
}

// ---------- Storyboard ----------
await page.goto(URL, { waitUntil: 'networkidle' });
await sleep(1500);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
const recStart = now();
await page.mouse.move(mx, my);

const LOGO_SVG = `<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>`;

// 0. Intro card
await ui.card(`<div class="badge">${LOGO_SVG}</div><h1>Back<span>On</span>Track</h1><p>Disruption happens. We keep you moving.</p><div class="sub">Product walkthrough</div>`);
await sleep(1200);
await say('intro');
await ui.card(null);
await sleep(900);

// 1. Landing page
await ui.chapter('01', 'Landing page');
const landingScroll = smoothScroll(520, 7000);
await say('landing1');
await landingScroll;
const s2 = (async () => { await smoothScroll(1300, 4500); await smoothScroll('bottom', 4000); })();
await say('landing2');
await s2;
await smoothScroll(0, 2200);
const enterSay = say('enter');
await click(btn(/Enter Console/));
await enterSay;
await page.getByText(/Feed & Simulator/).first().waitFor({ timeout: 20000 });
await sleep(1500);

// 2. Feed & Simulator
await ui.chapter('02', 'Live feed & simulator');
await moveTo(page.getByText(/Agent|Pipeline/).first());
await say('feed1');
const preset = btn(/Crosswind Microburst/);
await scrollToEl(preset, 'center');
const feed2 = say('feed2');
await click(preset);
await sleep(1200);
await moveTo(page.locator('input[type=range]').first(), { steps: 20 });
await sleep(800);
await moveTo(page.locator('input[type=range]').nth(2), { steps: 20 });
await feed2;
const dispatch = btn(/Dispatch Autonomous Pipeline/);
await click(dispatch);
await smoothScroll(0, 1200);
await say('feed3');
await agentWait('disruption_graph', textVisible(/verified and active/));
await sleep(800);
demoEventId = ((await page.getByText(/verified and active/).first().textContent()) || '').match(/EVT-\d+/)?.[0] ?? null;
log('demo event', demoEventId);
await ensureEvent();
const proceedImpact = btn(/Proceed to Impacted Operations/);
await scrollToEl(proceedImpact, 'end');
const feed4 = say('feed4');
await sleep(2000);
await moveTo(proceedImpact);
await feed4;
await click(proceedImpact);
await smoothScroll(0, 800);

// 3. Impact analysis
await ui.chapter('03', 'Impacted operations');
await sleep(800);
const impactTabs = page.getByRole('button', { name: /^Services \(/ }).first();
const i1 = (async () => { await sleep(2500); await scrollToEl(impactTabs, 'start'); })();
await say('impact1');
await i1;
const i2 = say('impact2');
await click(page.getByRole('button', { name: /^Travelers \(/ }).first());
await sleep(1500);
await smoothScroll((await page.evaluate(() => scrollY)) + 280, 2500);
await i2;
const i3 = say('impact3');
await click(page.getByRole('button', { name: /^Crew \(/ }).first());
await i3;
await smoothScroll(0, 1000);
await ensureEvent();
await click(btn(/Proceed to Recovery Options/));

// 4. Recovery options
await ui.chapter('04', 'Recovery options');
await sleep(800);
const r1 = (async () => { await sleep(3500); await smoothScroll(420, 4000); await sleep(1500); await smoothScroll(980, 4000); })();
await say('recovery1');
await r1;
// The trade-off matrix row carrying the "Recommended" badge selects that plan.
const recBtn = page.locator('tr', { hasText: 'Recommended' }).first();
await smoothScroll(0, 1500);
await scrollToEl(recBtn, 'center');
const r2 = say('recovery2');
await sleep(1500);
await click(recBtn);
await r2;
await smoothScroll(0, 1200);
await ensureEvent();
await click(btn(/Review & Approve Plan/));

// 5. Approval & alerts
await ui.chapter('05', 'Approval & traveler alerts');
await sleep(800);
const checklist = page.getByText(/Pre-Dispatch Operational Checklist/).first();
await scrollToEl(checklist, 'start');
const a1 = say('approval1');
await moveTo(page.getByText(/ATC Slot/).first());
await sleep(600);
await moveTo(page.getByText(/Crew Duty Legality/).first());
await sleep(600);
await click(page.getByText(/Gate \/ Platform Agents/).first());
await typeInto(page.locator('#dispatch-note'), 'Microburst at DEN: recommended plan approved. Gate teams briefed.');
await a1;
await click(btn(/Approve & Send Notifications/));
await agentWait('dispatch_graph', textVisible(/Recovery Plan Approved & Recorded/));
await scrollToEl(page.getByText(/Recovery Plan Approved & Recorded/).first(), 'start');
const a2 = say('approval2');
await sleep(3500);
await smoothScroll((await page.evaluate(() => scrollY)) + 380, 3500);
await a2;
await say('approval3');
await ensureEvent();
const callHeader = page.getByText(/Post-Notification Recovery Voice Call/).first();
await scrollToEl(callHeader, 'start');
const a4 = say('approval4');
await sleep(2500);
// Use a fictional number so no real phone number appears on screen (telephony is disabled anyway).
await typeInto(page.getByPlaceholder('8300040320'), '5550100199', 45);
const placeCall = btn(/Place Call/);
await click(placeCall);
await a4;
await agentWait('recovery_call', (t) => page.getByPlaceholder(/Rebook me on Alternative 1/).waitFor({ state: 'visible', timeout: t }));
await ensureEvent();
const speech = page.getByPlaceholder(/Rebook me on Alternative 1/);
await scrollToEl(speech, 'center');
const a5 = say('approval5');
await typeInto(speech, 'Please rebook me on Alternative 1.');
await click(btn(/Confirm Speech Rebooking/));
await a5;
await agentWait('call_rebook', textVisible(/Rebooked via Voice Call/));
await scrollToEl(page.getByText(/Rebooked via Voice Call/).first(), 'center');
await sleep(3000);

// 6. Voice rebooking desk
await smoothScroll(0, 1000);
await ensureEvent();
await click(btn(/Voice Rebooking/));
await ui.chapter('06', 'Voice rebooking desk');
await sleep(800);
const v1 = say('voice1');
await sleep(2500);
await click(btn(/Phone IVR/));
await sleep(1200);
await click(btn(/Terminal Kiosk/));
await v1;
const v2 = say('voice2');
await click(page.locator('#voice-lang'));
await page.locator('#voice-lang').selectOption('es-ES');
await page.keyboard.press('Escape').catch(() => {});
await sleep(600);
await typeInto(page.locator('#voice-transcript'), 'Perdí mi conexión. Necesito cambiar al próximo vuelo disponible a Chicago, por favor.', 22);
const logBefore = await page.getByText(/Multilingual Rebooking Log \(/).first().textContent();
await click(btn(/Process Voice Rebooking/));
await v2;
await agentWait('voice_rebook', (t) => page.waitForFunction((before) => {
  const el = [...document.querySelectorAll('h2')].find((h) => h.textContent.startsWith('Multilingual Rebooking Log ('));
  return el && el.textContent !== before;
}, logBefore, { timeout: t }));
await moveTo(page.getByText(/Multilingual Rebooking Log/).first());
await sleep(4000);

// 7. Vision queue desk
await ensureEvent();
await click(btn(/Vision Queue Desk/));
await ui.chapter('07', 'Vision queue desk');
await sleep(800);
const vi1 = say('vision1');
await sleep(2500);
await click(btn(/Start Webcam/));
await vi1;
const vi2 = say('vision2');
await sleep(1500);
await click(btn(/Capture & Estimate Crowd/));
await vi2;
await agentWait('vision_scan', textVisible(/Latest Queue & Reroute Assessment/));
await moveTo(page.getByText(/Latest Queue & Reroute Assessment/).first());
await sleep(2500);
await smoothScroll((await page.evaluate(() => scrollY)) + 300, 2500);
await sleep(2500);

// 8. Work orders
await smoothScroll(0, 800);
await ensureEvent();
await click(btn(/Work Orders/));
await ui.chapter('08', 'Automated work orders');
await sleep(800);
const w1 = say('work1');
await sleep(2500);
await click(btn(/Create Automated Work Order/));
await w1;
await agentWait('work_order', (t) => page.getByText(/^Created /).first().waitFor({ state: 'visible', timeout: t }));
await sleep(1200);
await ensureEvent();
const inProgress = page.getByRole('button', { name: /^In Progress$/ }).first();
await scrollToEl(inProgress, 'center');
const w2 = say('work2');
await click(inProgress);
await sleep(1800);
await click(page.getByRole('button', { name: /^Completed$/ }).first());
await w2;
await sleep(1500);

// 9. Outro card
await ui.chapter(null, null);
await ui.card(`<div class="badge">${LOGO_SVG}</div><h1>Back<span>On</span>Track</h1><p>Disruption happens. We keep you moving.</p>
<ul><li>Live disruption detection</li><li>Impact analysis</li><li>AI recovery plans</li><li>Human approval</li><li>Multichannel alerts</li><li>Voice &amp; vision agents</li><li>Work orders</li></ul>`);
await sleep(1000);
await say('outro', { hold: 1.5 });
await sleep(1500);

await cdp.send('Page.stopScreencast');
await sleep(800);
const recEnd = now();
writeFileSync('timeline.json', JSON.stringify({ recStart, recEnd, frames, marks }, null, 1));
log(`recorded ${frames.length} frames over ${(recEnd - recStart).toFixed(1)} s`);
await browser.close();
