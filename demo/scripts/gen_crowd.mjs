// Renders an animated, illustrated airport-gate queue scene to PNG frames and converts them to
// crowd.y4m, which record.mjs feeds to the browser as a simulated webcam (the recording machine
// had no camera device). Usage: node gen_crowd.mjs <frames-dir>
import { chromium } from 'playwright-core';
import { mkdirSync } from 'fs';
import { execFileSync } from 'child_process';
import ffmpegPath from 'ffmpeg-static';

const OUT = process.argv[2] || 'crowd_frames';
const FRAMES = 80; // 8 s loop at 10 fps
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
await page.setContent(`<html><body style="margin:0;background:#000"><canvas id="c" width="960" height="540"></canvas>
<script>
const c = document.getElementById('c'), x = c.getContext('2d');
function rnd(s){ return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const r = rnd(42);
const palette = ['#c0392b','#2c3e50','#16a085','#8e44ad','#d35400','#2980b9','#7f8c8d','#27ae60','#f39c12','#34495e','#e84393','#6d4c41'];
const skins = ['#f1c27d','#e0ac69','#c68642','#8d5524','#ffdbac','#a1665e'];
const people = [];
// Serpentine queue towards the gate desk (4 lanes)
for (let lane = 0; lane < 4; lane++) {
  const y = 330 + lane * 48;
  for (let i = 0; i < 13; i++) {
    const xx = lane % 2 === 0 ? 250 + i * 46 : 802 - i * 46;
    people.push({ x: xx + (r()-.5)*10, y: y + (r()-.5)*8, s: 0.78 + lane*0.09, col: palette[(r()*palette.length)|0], skin: skins[(r()*skins.length)|0], bag: r() > .55, ph: r()*6.28 });
  }
}
// Seated waiting passengers
for (let i = 0; i < 16; i++) people.push({ x: 60 + (i%8)*24 + (i>7?8:0), y: 300 + (i>7?55:0), s: 0.62, col: palette[(r()*palette.length)|0], skin: skins[(r()*skins.length)|0], seated: true, ph: r()*6.28 });
const walkers = Array.from({length: 4}, (_, i) => ({ x0: r()*960, y: 505 + i*8, v: (i%2?-1:1)*(4+r()*3), s: 1.15, col: palette[(r()*palette.length)|0], skin: skins[(r()*skins.length)|0], ph: r()*6.28, bag: true }));

function person(p, t) {
  const bob = Math.sin(t*0.6 + p.ph) * 1.2 * p.s;
  const s = p.s, px = p.x, py = p.y + bob;
  x.fillStyle = 'rgba(0,0,0,.18)'; x.beginPath(); x.ellipse(px, py+2, 11*s, 4*s, 0, 0, 7); x.fill();
  if (!p.seated) { x.fillStyle = '#263238'; x.fillRect(px-6*s, py-22*s, 5*s, 22*s); x.fillRect(px+1*s, py-22*s, 5*s, 22*s); }
  x.fillStyle = p.col; x.beginPath(); x.roundRect(px-9*s, py-(p.seated?36:52)*s, 18*s, 32*s, 6*s); x.fill();
  x.fillStyle = p.skin; x.beginPath(); x.arc(px, py-(p.seated?44:60)*s, 7.5*s, 0, 7); x.fill();
  x.fillStyle = '#3e2723'; x.beginPath(); x.arc(px, py-(p.seated?46:62)*s, 7.5*s, Math.PI, 0); x.fill();
  if (p.bag) { x.fillStyle = '#455a64'; x.fillRect(px+10*s, py-14*s, 9*s, 14*s); x.fillStyle='#90a4ae'; x.fillRect(px+13*s, py-20*s, 3*s, 6*s); }
}

window.draw = (f) => {
  const t = f / 10;
  // Back wall + windows
  const g = x.createLinearGradient(0,0,0,240); g.addColorStop(0,'#cfd8dc'); g.addColorStop(1,'#b0bec5');
  x.fillStyle = g; x.fillRect(0,0,960,250);
  for (let i = 0; i < 6; i++) { const sg = x.createLinearGradient(0,30,0,190); sg.addColorStop(0,'#7fa8c9'); sg.addColorStop(1,'#d6e4ef'); x.fillStyle = sg; x.fillRect(30+i*155, 30, 140, 160); x.fillStyle='#90a4ae'; x.fillRect(30+i*155+68, 30, 4, 160); }
  // Aircraft tail outside
  x.fillStyle = '#eceff1'; x.beginPath(); x.moveTo(520,190); x.lineTo(600,70); x.lineTo(640,70); x.lineTo(620,190); x.fill();
  x.fillStyle = '#1d86ff'; x.fillRect(585,95,48,14);
  // Floor
  const fg = x.createLinearGradient(0,250,0,540); fg.addColorStop(0,'#9e9e9e'); fg.addColorStop(1,'#d7ccc8'); x.fillStyle = fg; x.fillRect(0,250,960,290);
  x.strokeStyle = 'rgba(255,255,255,.18)'; for (let i=0;i<20;i++){ x.beginPath(); x.moveTo(480+(i-10)*20,250); x.lineTo(480+(i-10)*140,540); x.stroke(); }
  // Gate desk + sign
  x.fillStyle = '#37474f'; x.fillRect(820,250,120,70); x.fillStyle='#546e7a'; x.fillRect(815,245,130,10);
  x.fillStyle = '#0d1b2a'; x.fillRect(640,205,300,36);
  x.fillStyle = '#ffd54f'; x.font = 'bold 18px Arial'; x.fillText('GATE B12  DEN → ORD', 652, 229);
  x.fillStyle = (Math.floor(t*2)%2) ? '#ff5252' : '#b71c1c'; x.fillText('DELAYED', 862, 229);
  // Stanchions
  x.strokeStyle = '#1565c0'; x.lineWidth = 3;
  for (let lane = 0; lane < 3; lane++) { const y = 352 + lane*48; x.beginPath(); x.moveTo(250,y); x.lineTo(800,y); x.stroke(); for (let k=0;k<6;k++){ x.fillStyle='#90a4ae'; x.fillRect(250+k*110-2,y-18,4,20);} }
  x.lineWidth = 1;
  // Seats
  x.fillStyle = '#455a64'; x.fillRect(45,290,205,14); x.fillRect(53,345,205,14);
  // Queue shuffles forward slowly (loops)
  const shift = (t % 8) * 2.2;
  const all = people.map(p => p.seated ? p : ({...p, x: p.x + ((Math.round((p.y-330)/48)%2===0) ? shift : -shift)}));
  const ws = walkers.map(w => ({...w, x: ((w.x0 + w.v * f * 3) % 1100 + 1100) % 1100 - 70, y: w.y}));
  [...all, ...ws].sort((a,b) => a.y - b.y).forEach(p => person(p, t));
  // CCTV overlay
  x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(0,0,960,26);
  x.fillStyle = '#fff'; x.font = '13px monospace';
  x.fillText('CAM-07  GATE B12 KIOSK  ●REC', 10, 18);
  const ss = String(12 + Math.floor(t) % 60).padStart(2,'0');
  x.fillText('2026-11-30  14:32:' + ss, 770, 18);
  x.fillStyle = 'rgba(255,255,255,.04)'; for (let y=0;y<540;y+=3) x.fillRect(0,y,960,1);
};
</script></body></html>`);
for (let f = 0; f < FRAMES; f++) {
  await page.evaluate((n) => window.draw(n), f);
  await page.locator('#c').screenshot({ path: `${OUT}/f${String(f).padStart(3, '0')}.png` });
}
await browser.close();
execFileSync(ffmpegPath, ['-y', '-loglevel', 'error', '-framerate', '10', '-i', `${OUT}/f%03d.png`, '-pix_fmt', 'yuv420p', 'crowd.y4m'], { stdio: 'inherit' });
console.log(`rendered ${FRAMES} frames -> crowd.y4m`);
