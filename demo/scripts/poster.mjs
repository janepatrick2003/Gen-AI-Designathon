import { chromium } from 'playwright-core';
import { readFileSync } from 'fs';
const [,, src, out] = process.argv;
const b64 = readFileSync(src).toString('base64');
const b = await chromium.launch({ channel: 'msedge', headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
await p.setContent(`<html><body style="margin:0"><div style="position:relative;width:1280px;height:800px;background:url(data:image/png;base64,${b64}) center/cover">
<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(14,23,48,.05),rgba(14,23,48,.45))"></div>
<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:132px;height:132px;border-radius:50%;background:rgba(29,134,255,.95);box-shadow:0 18px 60px rgba(14,23,48,.45);display:flex;align-items:center;justify-content:center">
<svg width="56" height="56" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="#fff"/></svg></div>
<div style="position:absolute;left:0;right:0;bottom:40px;text-align:center"><span style="display:inline-block;padding:14px 28px;border-radius:14px;background:rgba(10,22,48,.88);font:600 26px Inter,system-ui,sans-serif;color:#fff;box-shadow:0 10px 40px rgba(10,22,48,.35)">▶ Watch the BackOnTrack product walkthrough · 6:30</span></div>
</div></body></html>`);
await p.screenshot({ path: out, type: 'jpeg', quality: 86 });
await b.close();
