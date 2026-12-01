// v2 walkthrough recorder: drives the live BackOnTrack console end to end in headless Edge and
// captures screencast frames plus timing marks for build_v2.mjs. Every agent result is produced
// live by the running application; overlays (captions, cursor, chapter titles, highlights and the
// title/agenda/architecture cards) are drawn on top of the page.
//
// Run it against an ISOLATED stack (a backend with no TWILIO_*/SMTP_*/DEMO_TRAVELER_* settings and
// its own database), so the recording cannot message real people.
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { writeFile } from 'fs/promises';
import path from 'path';

const DIR = path.resolve('.');
const FRAMES = path.join(DIR, 'frames_v2');
const URL = process.env.DEMO_URL || 'http://127.0.0.1:3010/';
const W = 1440, H = 900;
const narration = Object.fromEntries(JSON.parse(readFileSync('narration_v2.json', 'utf8')).map((l) => [l.id, l.text.replace(/\s\|\s/g, ' ')]));
const durations = JSON.parse(readFileSync('audio_v2/durations.json', 'utf8').replace(/^﻿/, ''));
// Numbered like the console's own stages (sidebar 01-07); the landing page is an unnumbered overview.
const CHAPTERS = ['Live feed', 'Impact', 'Recovery', 'Approval & alerts', 'Voice desk', 'Vision desk', 'Work orders'];

rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });

const now = () => Date.now() / 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = [];
const marks = { narration: [], fast: [], chapters: [] };
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-video-capture=${path.join(DIR, 'crowd.y4m')}`,
    '--autoplay-policy=no-user-gesture-required',
    '--mute-audio',
    `--window-size=${W},${H}`,
  ],
});
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await context.grantPermissions(['camera', 'microphone'], { origin: URL });
const page = await context.newPage();

// ---------- On-page overlays ----------
await page.addInitScript(() => {
  const css = `
  #demo-cursor{position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
    background:rgba(29,134,255,.25);border:2px solid #1D86FF;box-shadow:0 2px 12px rgba(29,134,255,.45);
    z-index:2147483647;pointer-events:none;transition:transform .12s ease;}
  #demo-cursor.down{transform:scale(.7);background:rgba(29,134,255,.55)}
  .demo-ripple{position:fixed;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;border:3px solid #1D86FF;
    z-index:2147483646;pointer-events:none;animation:demoRip .6s ease-out forwards}
  @keyframes demoRip{to{transform:scale(4.2);opacity:0}}
  #demo-caption{position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(10px);max-width:1080px;
    padding:13px 26px;border-radius:14px;background:rgba(8,18,40,.88);color:#fff;font:500 19px/1.5 Manrope,Inter,system-ui,sans-serif;
    text-align:center;z-index:2147483645;pointer-events:none;opacity:0;transition:opacity .35s, transform .35s;
    box-shadow:0 12px 40px rgba(8,18,40,.35);border:1px solid rgba(124,192,255,.18)}
  #demo-caption.on{opacity:1;transform:translateX(-50%) translateY(0)}
  #demo-caption.top{bottom:auto;top:104px}
  #demo-progress{position:fixed;left:0;top:0;height:4px;width:0;background:linear-gradient(90deg,#1D86FF,#3C2CDA);
    z-index:2147483645;pointer-events:none;transition:width .8s ease;box-shadow:0 0 12px rgba(29,134,255,.6)}
  #demo-chapter{position:fixed;right:22px;top:62px;padding:7px 14px;border-radius:999px;background:rgba(8,18,40,.84);
    color:#fff;font:600 13px Manrope,Inter,system-ui,sans-serif;z-index:2147483645;pointer-events:none;opacity:0;transition:opacity .4s;
    letter-spacing:.2px}
  #demo-chapter.on{opacity:1}
  #demo-chapter b{color:#7cc0ff;margin-right:8px;font-variant-numeric:tabular-nums}
  #demo-lower{position:fixed;left:28px;bottom:118px;padding:16px 26px 16px 20px;border-radius:14px;
    background:linear-gradient(120deg,rgba(8,18,40,.94),rgba(22,44,92,.92));color:#fff;z-index:2147483644;pointer-events:none;
    opacity:0;transform:translateX(-24px);transition:opacity .45s, transform .45s;border-left:4px solid #1D86FF;
    box-shadow:0 16px 44px rgba(8,18,40,.4);font-family:Manrope,Inter,system-ui,sans-serif}
  #demo-lower.on{opacity:1;transform:translateX(0)}
  #demo-lower .n{font:700 12px Manrope,Inter,sans-serif;letter-spacing:3px;color:#7cc0ff;text-transform:uppercase}
  #demo-lower .t{font:800 26px/1.2 Manrope,Inter,sans-serif;margin-top:4px;letter-spacing:-.4px}
  #demo-lower .s{font:500 14px Manrope,Inter,sans-serif;color:#b7c8e6;margin-top:4px}
  #demo-ff{position:fixed;left:50%;top:18px;transform:translateX(-50%);padding:8px 16px;border-radius:999px;
    background:#1D86FF;color:#fff;font:600 14px Manrope,Inter,system-ui,sans-serif;z-index:2147483645;pointer-events:none;
    opacity:0;transition:opacity .3s;box-shadow:0 6px 24px rgba(29,134,255,.45)}
  #demo-ff.on{opacity:1}
  .demo-hl{position:absolute;border:3px solid #1D86FF;border-radius:12px;z-index:2147483643;pointer-events:none;
    box-shadow:0 0 0 6px rgba(29,134,255,.18),0 0 30px rgba(29,134,255,.45);opacity:0;transition:opacity .35s}
  .demo-hl.on{opacity:1}
  #demo-card{position:fixed;inset:0;z-index:2147483640;display:flex;flex-direction:column;align-items:center;justify-content:center;
    background:radial-gradient(1200px 760px at 25% 15%,#ffffff 0%,#eaf2fe 42%,#d3e3fa 100%);opacity:0;pointer-events:none;
    transition:opacity .7s;font-family:Manrope,Inter,system-ui,sans-serif;color:#0E1730}
  #demo-card.on{opacity:1}
  #demo-card .badge{width:84px;height:84px;border-radius:22px;background:linear-gradient(160deg,#4aa3ff,#1D86FF 60%,#0f6ee0);
    display:flex;align-items:center;justify-content:center;box-shadow:0 18px 50px rgba(29,134,255,.4);margin-bottom:26px}
  #demo-card h1{font-size:66px;font-weight:800;letter-spacing:-1.6px;margin:0}
  #demo-card h1 span{color:#1D86FF}
  #demo-card h2{font-size:40px;font-weight:800;letter-spacing:-.8px;margin:0 0 6px}
  #demo-card p{font-size:23px;color:#41557a;margin:14px 0 0}
  #demo-card .kicker{font-size:14px;letter-spacing:4px;text-transform:uppercase;color:#1D86FF;font-weight:700;margin-bottom:14px}
  #demo-card .sub{margin-top:34px;font-size:14px;letter-spacing:3px;text-transform:uppercase;color:#6b7fa3}
  #demo-card ul.pills{list-style:none;padding:0;margin:30px 0 0;display:flex;gap:12px;flex-wrap:wrap;justify-content:center;max-width:960px}
  #demo-card ul.pills li{padding:8px 16px;border-radius:999px;background:#fff;border:1px solid #c9d9f1;font-size:15px;color:#24406e}
  #demo-card .grid{display:grid;grid-template-columns:repeat(4,220px);gap:16px;margin-top:30px}
  #demo-card .tile{background:#fff;border:1px solid #cddcf3;border-radius:16px;padding:16px 18px;box-shadow:0 8px 24px rgba(20,60,130,.08)}
  #demo-card .tile .no{font:800 13px Manrope,sans-serif;color:#1D86FF;letter-spacing:2px}
  #demo-card .tile .nm{font:700 17px/1.3 Manrope,sans-serif;margin-top:6px;color:#0E1730}
  #demo-card .tile .ds{font:500 13px/1.4 Manrope,sans-serif;margin-top:4px;color:#5a6f95}
  #demo-card .flow{display:flex;align-items:center;gap:10px;margin-top:28px}
  #demo-card .node{background:#fff;border:1px solid #cddcf3;border-radius:14px;padding:12px 14px;min-width:132px;text-align:center;
    box-shadow:0 8px 22px rgba(20,60,130,.08)}
  #demo-card .node b{display:block;font:800 14px Manrope,sans-serif;color:#0E1730}
  #demo-card .node i{display:block;font:500 12px Manrope,sans-serif;color:#5a6f95;font-style:normal;margin-top:3px}
  #demo-card .node.human{border:2px solid #10b981}
  #demo-card .arrow{color:#1D86FF;font:800 20px sans-serif}
  #demo-card .row2{display:flex;gap:14px;margin-top:22px}
  #demo-card .chip{padding:9px 14px;border-radius:12px;background:#0E1730;color:#fff;font:600 13px Manrope,sans-serif}
  #demo-card .chip em{color:#7cc0ff;font-style:normal;margin-right:6px}
  #demo-card .trust{display:grid;grid-template-columns:repeat(4,250px);gap:14px;margin-top:26px}
  #demo-card .trust div{background:rgba(16,185,129,.08);border:1px solid rgba(16,185,129,.35);border-radius:12px;padding:12px 14px;
    font:600 14px/1.4 Manrope,sans-serif;color:#0b5c44}`;
  const mount = () => {
    if (document.getElementById('demo-cursor')) return;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    for (const id of ['demo-cursor', 'demo-caption', 'demo-progress', 'demo-chapter', 'demo-lower', 'demo-ff', 'demo-card']) {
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
  caption: (text, top = false) => page.evaluate(([t, top]) => { const c = document.getElementById('demo-caption'); if (!c) return; if (t) { c.textContent = t; c.classList.toggle('top', top); c.classList.add('on'); } else c.classList.remove('on'); }, [text, top]),
  ff: (on) => page.evaluate((o) => { const c = document.getElementById('demo-ff'); if (!c) return; c.textContent = '⏩  Fast-forward · AI agents working'; c.classList.toggle('on', o); }, on),
  card: (html) => page.evaluate((h) => { const c = document.getElementById('demo-card'); if (!c) return; const cur = document.getElementById('demo-cursor'); if (cur) cur.style.opacity = h ? '0' : '1'; if (h) { c.innerHTML = h; c.classList.add('on'); } else c.classList.remove('on'); }, html),
  chapter: async (idx, title, subtitle) => {
    marks.chapters.push({ idx, title, t: now() });
    await page.evaluate(([idx, title, subtitle, total, names]) => {
      const pill = document.getElementById('demo-chapter'), bar = document.getElementById('demo-progress'), low = document.getElementById('demo-lower');
      if (!pill) return;
      if (idx == null) { pill.classList.remove('on'); bar.style.width = '100%'; return; }
      const n = String(idx).padStart(2, '0');
      pill.innerHTML = idx === 0 ? '<b>Overview</b>Landing page' : `<b>${n} / ${String(total).padStart(2, '0')}</b>${names[idx - 1]}`;
      pill.classList.add('on');
      bar.style.width = `${(idx / total) * 100}%`;
      low.innerHTML = `<div class="n">${idx === 0 ? 'Overview' : 'Stage ' + n}</div><div class="t">${title}</div><div class="s">${subtitle}</div>`;
      low.classList.add('on');
      clearTimeout(window.__lowT); window.__lowT = setTimeout(() => low.classList.remove('on'), 3600);
    }, [idx, title, subtitle, CHAPTERS.length, CHAPTERS]);
  },
};

// Spotlight ring around an element for a few seconds.
async function highlight(locator, ms = 3200, pad = 8) {
  try {
    await locator.waitFor({ state: 'visible', timeout: 8000 });
    const b = await locator.boundingBox();
    if (!b) return;
    await page.evaluate(([b, ms, pad]) => {
      const d = document.createElement('div'); d.className = 'demo-hl';
      Object.assign(d.style, { left: `${b.x + scrollX - pad}px`, top: `${b.y + scrollY - pad}px`, width: `${b.width + pad * 2}px`, height: `${b.height + pad * 2}px` });
      document.body.appendChild(d); requestAnimationFrame(() => d.classList.add('on'));
      setTimeout(() => { d.classList.remove('on'); setTimeout(() => d.remove(), 400); }, ms);
    }, [b, ms, pad]);
  } catch (e) { log('highlight skipped:', e.message.split('\n')[0]); }
}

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
async function say(id, { hold = 0.45, top = false } = {}) {
  const text = narration[id];
  const d = durations[id];
  if (!text || d === undefined) throw new Error('missing narration ' + id);
  marks.narration.push({ id, t: now() });
  await ui.caption(text, top);
  await sleep((d + hold) * 1000);
  await ui.caption(null);
  await sleep(250);
}
let mx = W / 2, my = H / 2;
async function moveTo(locator, { steps = 26 } = {}) {
  try {
    await locator.waitFor({ state: 'visible', timeout: 15000 });
    await locator.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
    const b = await locator.boundingBox({ timeout: 5000 });
    if (!b) return false;
    const tx = b.x + b.width / 2, ty = b.y + b.height / 2;
    await page.mouse.move(tx, ty, { steps });
    mx = tx; my = ty;
    await sleep(160);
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
  await sleep(420);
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
    await page.screenshot({ path: `fail_v2_${label}.png` });
  } finally {
    marks.fast[marks.fast.length - 1].end = now();
    await ui.ff(false);
    await sleep(500);
  }
}
let demoEventId = null;
async function ensureEvent() {
  if (!demoEventId) return;
  const header = await page.evaluate(() => document.querySelector('main')?.previousElementSibling?.textContent || '');
  if (header.includes(demoEventId)) return;
  log('event switched away; re-selecting', demoEventId);
  await page.locator('aside button', { hasText: demoEventId }).first().click({ timeout: 10000 }).catch((e) => log('reselect failed', e.message.split('\n')[0]));
  await sleep(800);
}
const textVisible = (re) => (timeout) => page.getByText(re).first().waitFor({ state: 'visible', timeout });
async function typeInto(locator, text, delay = 26) {
  try {
    await click(locator);
    await locator.fill('');
    await locator.pressSequentially(text, { delay });
  } catch (e) {
    log('typeInto failed:', e.message.split('\n')[0]);
  }
  await sleep(300);
}
const countText = (re) => page.getByText(re).count();

// ---------- Cards ----------
const LOGO_SVG = `<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>`;
const INTRO_CARD = `<div class="badge">${LOGO_SVG}</div><h1>Back<span>On</span>Track</h1><p>Disruption happens. We keep you moving.</p><div class="sub">Product walkthrough · AI disruption recovery for air &amp; rail</div>`;
const tile = (no, nm, ds) => `<div class="tile"><div class="no">${no}</div><div class="nm">${nm}</div><div class="ds">${ds}</div></div>`;
const AGENDA_CARD = `<div class="kicker">What you'll see</div><h2>One disruption, end to end</h2>
<div class="grid">${[
  tile('Stage 01', 'Live feed', 'Telemetry breach detected and scored'),
  tile('Stage 02', 'Impact', 'Flights, trains, travelers and crew at risk'),
  tile('Stage 03', 'Recovery', 'Three AI plans with trade-offs'),
  tile('Stage 04', 'Approval & alerts', 'Human sign-off, once-only delivery, voice call'),
  tile('Desk 05', 'Voice rebooking', 'Kiosk and phone, seven languages'),
  tile('Desk 06', 'Vision queue', 'Queue density from camera frames'),
  tile('Desk 07', 'Work orders', 'Maintenance tickets from asset breaches'),
  tile('Closing', 'Architecture & trust', 'How it works and stays safe'),
].join('')}</div>`;
const node = (b, i, cls = '') => `<div class="node ${cls}"><b>${b}</b><i>${i}</i></div>`;
const ARCH_CARD = `<div class="kicker">Under the hood</div><h2>Agents propose. People approve.</h2>
<div class="flow">${[
  node('Telemetry', 'weather · asset health'), node('Detector', 'breach + severity'), node('Impact', 'services · pax · crew'),
  node('Planner', '3 ranked plans'), node('Controller', 'human approval', 'human'), node('Dispatch', 'SMS · WhatsApp · email · push'),
].join('<div class="arrow">→</div>')}</div>
<div class="row2"><div class="chip"><em>Agents</em>LangGraph pipelines</div><div class="chip"><em>Models</em>Azure OpenAI · text &amp; vision</div>
<div class="chip"><em>Service</em>FastAPI · WebSocket live stream</div><div class="chip"><em>Console</em>React · TypeScript</div><div class="chip"><em>Channels</em>Twilio · Brevo</div></div>
<div class="trust"><div>Human approval before any real message</div><div>Each real contact messaged at most once</div>
<div>Decisions made in code; AI writes the words</div><div>Safe fallbacks when a model is unreachable</div></div>`;
const OUTRO_CARD = `<div class="badge">${LOGO_SVG}</div><h1>Back<span>On</span>Track</h1><p>Disruption happens. We keep you moving.</p>
<ul class="pills"><li>Live disruption detection</li><li>Impact analysis</li><li>AI recovery plans</li><li>Human approval</li><li>SMS · WhatsApp · email · push</li><li>Voice rebooking in 7 languages</li><li>Vision queue monitoring</li><li>Automated work orders</li></ul>`;

// ---------- Storyboard ----------
await page.goto(URL, { waitUntil: 'networkidle' });
await sleep(1500);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
const recStart = now();
await page.mouse.move(mx, my);

// Intro + agenda
await ui.card(INTRO_CARD);
await sleep(1400);
await say('intro');
await ui.card(AGENDA_CARD);
await sleep(900);
await say('agenda', { hold: 0.8 });
await ui.card(null);
await sleep(900);

// 1. Landing
await ui.chapter(0, 'The operations console', 'Air and rail disruption recovery, run by AI agents');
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
await page.getByText(/Operations Link: Live/).first().waitFor({ timeout: 20000 }).catch(() => {});
await sleep(1200);

// 2. Feed & simulator
await ui.chapter(1, 'Live feed & telemetry simulator', 'Stage 01 · detect and score threshold breaches');
await highlight(page.getByText(/Autonomous Agent Execution Console/).first().locator('xpath=ancestor::div[contains(@class,"p-")][1]'), 4200, 6);
await moveTo(page.getByText(/Autonomous Agent Execution Console/).first());
await say('feed1');
const preset = btn(/Crosswind Microburst/);
await scrollToEl(preset, 'center');
const feed2 = say('feed2');
await click(preset);
await sleep(900);
await highlight(page.getByText(/Threshold Breach Detected/).first(), 3500);
await moveTo(page.locator('input[type=range]').first(), { steps: 18 });
await sleep(700);
await moveTo(page.locator('input[type=range]').nth(2), { steps: 18 });
await feed2;
await click(btn(/Dispatch Autonomous Pipeline/));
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
await sleep(1500);
await highlight(page.locator('aside button', { hasText: demoEventId || 'EVT' }).first(), 3500, 4);
await sleep(1800);
await moveTo(proceedImpact);
await feed4;
await click(proceedImpact);
await smoothScroll(0, 800);

// 3. Impact
await ui.chapter(2, 'Impacted operations', 'Stage 02 · flights, trains, travelers and crew exposure');
await sleep(700);
const impactTabs = page.getByRole('button', { name: /^Services \(/ }).first();
const i1 = (async () => { await sleep(1500); await highlight(page.getByText(/Impacted Flights & Trains/).first().locator('xpath=..'), 3200); await sleep(1200); await scrollToEl(impactTabs, 'start'); })();
await say('impact1');
await i1;
const i2 = say('impact2');
await click(page.getByRole('button', { name: /^Travelers \(/ }).first());
await sleep(1200);
await highlight(page.getByText(/Notify Channel/).first(), 3000, 6);
await smoothScroll((await page.evaluate(() => scrollY)) + 260, 2500);
await i2;
const i3 = say('impact3');
await click(page.getByRole('button', { name: /^Crew \(/ }).first());
await i3;
await smoothScroll(0, 1000);
await ensureEvent();
await click(btn(/Proceed to Recovery Options/));

// 4. Recovery
await ui.chapter(3, 'Recovery options', 'Stage 03 · three AI strategies, compared on real trade-offs');
await sleep(700);
const r1 = (async () => { await sleep(2500); await highlight(page.locator('table').first(), 3800, 6); await sleep(3000); await smoothScroll(420, 4000); await sleep(1200); await smoothScroll(980, 4000); })();
await say('recovery1');
await r1;
const recRow = page.locator('tr', { hasText: 'Recommended' }).first();
await smoothScroll(0, 1500);
await scrollToEl(recRow, 'center');
const r2 = say('recovery2');
await sleep(1200);
await click(recRow);
await r2;
await smoothScroll(0, 1200);
await ensureEvent();
await click(btn(/Review & Approve Plan/));

// 5. Approval, delivery, voice call
await ui.chapter(4, 'Approval & traveler alerts', 'Stage 04 · human sign-off, once-only delivery, voice follow-up');
await sleep(700);
await scrollToEl(page.getByText(/Pre-Dispatch Operational Checklist/).first(), 'start');
const a1 = say('approval1');
await moveTo(page.getByText(/ATC Slot/).first());
await sleep(500);
await moveTo(page.getByText(/Crew Duty Legality/).first());
await sleep(500);
await click(page.getByText(/Gate \/ Platform Agents/).first());
await typeInto(page.locator('#dispatch-note'), 'Microburst at DEN: recommended plan approved. Gate and platform teams briefed.');
await a1;
await click(btn(/Approve & Send Notifications/));
await agentWait('dispatch_graph', textVisible(/Recovery Plan Approved & Recorded/));
await scrollToEl(page.getByText(/Recovery Plan Approved & Recorded/).first(), 'start');
const a2 = say('approval2');
await sleep(2500);
await highlight(page.getByText(/Recovery Plan Approved & Recorded/).first().locator('xpath=..'), 3000);
await sleep(2500);
await scrollToEl(page.getByText(/Traveler Notification Delivery Log/).first(), 'start');
await highlight(page.getByRole('button', { name: /^WhatsApp$/ }).first(), 2600, 5);
await a2;
const a3 = say('approval3');
await click(page.getByRole('button', { name: /^WhatsApp$/ }).first());
await sleep(1800);
await click(page.getByRole('button', { name: /^All Channels$/ }).first());
await a3;
await ensureEvent();

const callHeader = page.getByText(/Post-Notification Recovery Voice Call/).first();
await scrollToEl(callHeader, 'start');
const c1 = say('call1');
await sleep(1800);
// A fictional number: the isolated backend has no telephony, and the call runs in browser mode.
await typeInto(page.getByPlaceholder('9876543210'), '5550100199', 45);
await click(btn(/Place Call/));
await c1;
await agentWait('recovery_call', (t) => page.getByPlaceholder(/Rebook me on Alternative 1/).waitFor({ state: 'visible', timeout: t }));
await ensureEvent();
const speech = page.getByPlaceholder(/Rebook me on Alternative 1/);
await scrollToEl(speech, 'center');
const c2 = say('call2', { top: true });
await typeInto(speech, 'Sorry, the line is breaking up. What about the weather?', 24);
await click(btn(/Confirm Speech Rebooking/));
await agentWait('call_unclear', textVisible(/Awaiting Clear Choice/), 60000);
await highlight(page.getByText(/Awaiting Clear Choice/).first(), 3000, 6);
await c2;
const c3 = say('call3', { top: true });
await typeInto(speech, 'Alternative two please, the train.', 32);
await click(btn(/Confirm Speech Rebooking/));
await agentWait('call_rebook', textVisible(/Rebooked via Voice Call/), 90000);
await scrollToEl(page.getByText(/Rebooked via Voice Call/).first(), 'center');
await highlight(page.getByText(/Rebooked via Voice Call/).first().locator('xpath=..'), 3200);
await c3;
await sleep(1200);

// 6. Voice desk
await smoothScroll(0, 900);
await ensureEvent();
await click(btn(/Voice Rebooking/));
await ui.chapter(5, 'Voice rebooking desk', 'Agent desk · kiosk and phone, seven languages');
await sleep(700);
const v1 = say('voice1');
await sleep(2200);
await click(btn(/Phone IVR/));
await sleep(1000);
await click(btn(/Terminal Kiosk/));
await highlight(page.locator('#voice-lang'), 2600, 5);
await v1;
const logHeading = () => page.evaluate(() => [...document.querySelectorAll('h2')].find((h) => h.textContent.startsWith('Multilingual Rebooking Log ('))?.textContent || '');
const waitLog = (before) => (t) => page.waitForFunction((b) => {
  const el = [...document.querySelectorAll('h2')].find((h) => h.textContent.startsWith('Multilingual Rebooking Log ('));
  return el && el.textContent !== b;
}, before, { timeout: t });
const v2 = say('voice2', { top: true });
await page.locator('#voice-lang').selectOption('es-ES');
await sleep(500);
await typeInto(page.locator('#voice-transcript'), 'Perdí mi conexión. Por favor, cámbienme al próximo tren hacia mi destino.', 22);
let before = await logHeading();
await click(btn(/Process Voice Rebooking/));
await v2;
await agentWait('voice_es', waitLog(before), 90000);
await highlight(page.getByText(/Agent Spoken Reply/).first().locator('xpath=..'), 3200);
await sleep(2500);
const v3 = say('voice3', { top: true });
await page.locator('#voice-lang').selectOption('hi-IN');
await page.locator('#voice-pnr').selectOption({ index: 1 }).catch(() => {});
await sleep(400);
await typeInto(page.locator('#voice-transcript'), 'कृपया मुझे मेरे गंतव्य की अगली ट्रेन में बदल दें।', 30);
before = await logHeading();
await click(btn(/Process Voice Rebooking/));
await v3;
await agentWait('voice_hi', waitLog(before), 90000);
await highlight(page.getByText(/Agent Spoken Reply/).first().locator('xpath=..'), 3200);
await sleep(3000);

// 7. Vision desk
await ensureEvent();
await click(btn(/Vision Queue Desk/));
await ui.chapter(6, 'Vision queue desk', 'Agent desk · crowd density and passenger rerouting');
await sleep(700);
const vi1 = say('vision1');
await sleep(2200);
await click(btn(/Start Webcam/));
await vi1;
const vi2 = say('vision2', { top: true });
await sleep(1200);
await click(btn(/Capture & Estimate Crowd/));
await agentWait('vision_scan', textVisible(/^(AI vision|Offline estimate)$/), 120000);
await moveTo(page.getByText(/Latest Queue & Reroute Assessment/).first());
await highlight(page.getByText(/^(AI vision|Offline estimate)$/).first(), 3000, 5);
await vi2;
await smoothScroll((await page.evaluate(() => scrollY)) + 300, 2500);
await sleep(2200);

// 8. Work orders
await smoothScroll(0, 800);
await ensureEvent();
await click(btn(/Work Orders/));
await ui.chapter(7, 'Automated work orders', 'Agent desk · maintenance tickets from asset breaches');
await sleep(700);
const w1 = say('work1', { top: true });
const woBefore = await countText(/^Created /);
await sleep(2200);
await click(btn(/Create Automated Work Order/));
await w1;
await agentWait('work_order', (t) => page.waitForFunction((n) => [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && /^Created /.test(e.textContent || '')).length > n, woBefore, { timeout: t }), 150000);
await sleep(900);
await ensureEvent();
const inProgress = page.getByRole('button', { name: /^In Progress$/ }).first();
await scrollToEl(inProgress, 'center');
const w2 = say('work2', { top: true });
await click(inProgress);
await sleep(1600);
await click(page.getByRole('button', { name: /^Completed$/ }).first());
await w2;
await sleep(1000);

// Architecture + outro
await ui.chapter(null);
await ui.card(ARCH_CARD);
await sleep(1200);
await say('arch', { hold: 1.2 });
await ui.card(OUTRO_CARD);
await sleep(1100);
await say('outro', { hold: 1.6 });
await sleep(1600);

await cdp.send('Page.stopScreencast');
await sleep(800);
const recEnd = now();
writeFileSync('timeline_v2.json', JSON.stringify({ recStart, recEnd, frames, marks, demoEventId }, null, 1));
log(`recorded ${frames.length} frames over ${(recEnd - recStart).toFixed(1)} s`);
await browser.close();
