// Poster image for the v2 video: a frame from the recording with a play button and title bar.
//   node poster_v2.mjs <frame.png|jpg> ../poster_v2.jpg "7:45"
import { chromium } from 'playwright-core';
import { readFileSync } from 'fs';

const [, , src, out, duration = ''] = process.argv;
const mime = /\.png$/i.test(src) ? 'image/png' : 'image/jpeg';
const b64 = readFileSync(src).toString('base64');
const b = await chromium.launch({ channel: 'msedge', headless: true });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.setContent(`<html><body style="margin:0"><div style="position:relative;width:1440px;height:900px;background:url(data:${mime};base64,${b64}) center/cover;font-family:Manrope,Inter,system-ui,sans-serif">
<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,18,40,.10),rgba(8,18,40,.55))"></div>
<div style="position:absolute;left:44px;top:40px;padding:8px 16px;border-radius:999px;background:#1D86FF;color:#fff;font:700 15px Manrope,Inter,sans-serif;letter-spacing:1px">NEW · v2 WALKTHROUGH</div>
<div style="position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);width:140px;height:140px;border-radius:50%;background:rgba(29,134,255,.96);box-shadow:0 20px 70px rgba(8,18,40,.5);display:flex;align-items:center;justify-content:center">
<svg width="60" height="60" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="#fff"/></svg></div>
<div style="position:absolute;left:0;right:0;bottom:56px;text-align:center"><span style="display:inline-block;padding:16px 30px;border-radius:16px;background:rgba(8,18,40,.9);font:700 28px Manrope,Inter,sans-serif;color:#fff;box-shadow:0 12px 44px rgba(8,18,40,.4)">▶ BackOnTrack product walkthrough${duration ? ` · ${duration}` : ''}</span>
<div style="margin-top:14px;font:600 17px Manrope,Inter,sans-serif;color:#dbe7fb">Detection · Impact · AI recovery plans · Human approval · Multichannel alerts · Voice · Vision · Work orders</div></div>
</div></body></html>`);
await p.screenshot({ path: out, type: 'jpeg', quality: 88 });
await b.close();
console.log('poster ->', out);
