import { chromium } from 'playwright-core';
import { readFileSync } from 'fs';
const text = JSON.parse(readFileSync('narration.json','utf8')).find(l=>l.id==='approval3').text;
const b = await chromium.launch({ channel:'msedge', headless:true });
const p = await b.newPage({ viewport:{width:800,height:120} });
await p.setContent(`<html><body style="margin:0;background:transparent"><div id="pill" style="display:inline-block;box-sizing:border-box;width:760px;min-height:92px;padding:14px 24px;border-radius:14px;background:rgb(42,52,76);color:#fff;font:500 19px/1.45 Inter,system-ui,sans-serif;text-align:center;display:flex;align-items:center;justify-content:center">${text}</div></body></html>`);
await p.locator('#pill').screenshot({ path:'pill.png', omitBackground:true });
console.log(await p.locator('#pill').boundingBox()); await b.close();
