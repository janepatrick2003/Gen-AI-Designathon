// Stitches screencast frames into an H.264 MP4 using real frame timing,
// fast-forwards AI-wait windows, and lays narration clips at their timestamps.
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { execFileSync } from 'child_process';
import path from 'path';
import ffmpegPath from 'ffmpeg-static';

const OUT = process.argv[2];
const TARGET_FAST_SEC = 6; // each AI wait is compressed to about this much screen time
const { recStart, recEnd, frames, marks } = JSON.parse(readFileSync('timeline.json', 'utf8'));
const narration = JSON.parse(readFileSync('narration.json', 'utf8'));
const textById = Object.fromEntries(narration.map((l) => [l.id, l.text]));
const durations = JSON.parse(readFileSync('audio/durations.json', 'utf8').replace(/^﻿/, ''));

const windows = marks.fast.filter((w) => w.end > w.start).map((w) => {
  const len = w.end - w.start;
  return { ...w, factor: Math.min(20, Math.max(1, len / TARGET_FAST_SEC)) };
});
// Wall-clock seconds -> video seconds.
const v = (t) => {
  let s = Math.max(0, Math.min(t, recEnd) - recStart);
  for (const w of windows) {
    const a = Math.max(w.start, recStart), b = Math.min(w.end, t);
    if (b > a) s -= (b - a) * (1 - 1 / w.factor);
  }
  return s;
};

const usable = frames.filter((f) => existsSync(path.join('frames', f.file))).sort((a, b) => a.t - b.t);
let list = 'ffconcat version 1.0\n';
for (let i = 0; i < usable.length; i++) {
  const cur = usable[i];
  const next = usable[i + 1];
  const d = next ? v(next.t) - v(cur.t) : Math.max(0.5, v(recEnd) - v(cur.t));
  list += `file 'frames/${cur.file}'\nduration ${Math.max(0.001, d).toFixed(4)}\n`;
}
list += `file 'frames/${usable[usable.length - 1].file}'\n`;
writeFileSync('concat.txt', list);
const videoDur = v(recEnd);

// Narration placement
const clips = marks.narration.map((m) => ({ ...m, at: v(m.t) }));
const args = ['-y', '-loglevel', 'error', '-stats', '-f', 'concat', '-safe', '0', '-i', 'concat.txt'];
clips.forEach((c) => args.push('-i', path.join('audio', `${c.id}.wav`)));
// Optional caption patch: if pill.png exists (made by pill.mjs), an opaque replacement caption is
// drawn over the burned-in 'approval3' caption, so its narration can be changed without re-recording.
const patch = existsSync('pill.png') ? clips.find((c) => c.id === 'approval3') : null;
const pillIdx = clips.length + 1;
if (patch) args.push('-loop', '1', '-i', 'pill.png');
// Optional take-specific blur: hides the call dialer's pre-filled phone number while it is on
// screen. The box and time windows were measured for the published take; re-measure (or set
// BLUR_WINDOWS="") after re-recording.
const BLUR_WINDOWS = process.env.BLUR_WINDOWS ?? '204.8-207.5,225.2-227.05';
const blurEnable = BLUR_WINDOWS.split(',').filter(Boolean).map((w) => { const [a, b] = w.split('-'); return `between(t,${a},${b})`; }).join('+');
const BLUR = blurEnable
  ? `,split[s1][s2];[s2]crop=240:56:730:806,boxblur=12:2[bl];[s1][bl]overlay=730:806:enable='${blurEnable}'`
  : '';
const vchain = '[0:v]fps=30,scale=1440:900:flags=lanczos' + BLUR + (patch
  ? `[base];[base][${pillIdx}:v]overlay=x=340:y=784:shortest=1:enable='between(t,${(patch.at - 0.15).toFixed(3)},${(patch.at + 7.6).toFixed(3)})',format=yuv420p[vout]`
  : ',format=yuv420p[vout]');
const fc = clips.map((c, i) => `[${i + 1}:a]aresample=48000,adelay=${Math.round(c.at * 1000)}:all=1[a${i}]`).join(';')
  + `;${clips.map((_, i) => `[a${i}]`).join('')}amix=inputs=${clips.length}:normalize=0:dropout_transition=0,`
  + `loudnorm=I=-16:TP=-1.5:LRA=11,apad[aout];` + vchain;
args.push(
  '-filter_complex', fc,
  '-map', '[vout]', '-map', '[aout]',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', process.env.CRF || '18', '-tune', 'stillimage',
  '-c:a', 'aac', '-b:a', '160k', '-ar', '48000',
  '-t', videoDur.toFixed(3), '-movflags', '+faststart', OUT,
);
execFileSync(ffmpegPath, args, { stdio: 'inherit' });

// Matching .srt subtitles
const ts = (s) => { const ms = Math.round(s * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
const srt = clips.map((c, i) => `${i + 1}\n${ts(c.at)} --> ${ts(c.at + durations[c.id] + 0.3)}\n${textById[c.id]}\n`).join('\n');
writeFileSync(OUT.replace(/\.mp4$/i, '.srt'), srt);

console.log(JSON.stringify({
  frames: usable.length,
  wallSeconds: +(recEnd - recStart).toFixed(1),
  videoSeconds: +videoDur.toFixed(1),
  fastWindows: windows.map((w) => ({ label: w.label, wall: +(w.end - w.start).toFixed(1), factor: +w.factor.toFixed(1) })),
}, null, 1));
