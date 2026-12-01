// v2 build: stitches the recorded frames into an H.264/AAC MP4 using their real timing,
// fast-forwards the AI-agent waits, places every narration clip at its timestamp, adds fades and
// embedded chapter markers, and writes matching .srt subtitles and a chapters.json.
//   node build_v2.mjs ../BackOnTrack_Demo_v2.mp4
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { execFileSync } from 'child_process';
import path from 'path';
import ffmpegPath from 'ffmpeg-static';

const OUT = process.argv[2] || '../BackOnTrack_Demo_v2.mp4';
const TARGET_FAST_SEC = 5; // each AI wait is compressed to about this much screen time
const { recStart, recEnd, frames, marks } = JSON.parse(readFileSync('timeline_v2.json', 'utf8'));
const narration = JSON.parse(readFileSync('narration_v2.json', 'utf8'));
const textById = Object.fromEntries(narration.map((l) => [l.id, l.text.replace(/\s\|\s/g, ' ')]));
const durations = JSON.parse(readFileSync('audio_v2/durations.json', 'utf8').replace(/^﻿/, ''));

const windows = marks.fast.filter((w) => w.end > w.start).map((w) => {
  const len = w.end - w.start;
  return { ...w, factor: Math.min(24, Math.max(1, len / TARGET_FAST_SEC)) };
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

const usable = frames.filter((f) => existsSync(path.join('frames_v2', f.file))).sort((a, b) => a.t - b.t);
let list = 'ffconcat version 1.0\n';
for (let i = 0; i < usable.length; i++) {
  const cur = usable[i];
  const next = usable[i + 1];
  const d = next ? v(next.t) - v(cur.t) : Math.max(0.5, v(recEnd) - v(cur.t));
  list += `file 'frames_v2/${cur.file}'\nduration ${Math.max(0.001, d).toFixed(4)}\n`;
}
list += `file 'frames_v2/${usable[usable.length - 1].file}'\n`;
writeFileSync('concat_v2.txt', list);
const videoDur = v(recEnd);

// Chapters (embedded as MP4 chapter markers and exported for the README).
const chapterList = [{ title: 'Introduction & agenda', at: 0 }];
for (const c of marks.chapters) {
  if (c.idx == null) chapterList.push({ title: 'Architecture & wrap-up', at: v(c.t) });
  else if (c.idx === 0) chapterList.push({ title: `Overview · ${c.title}`, at: v(c.t) });
  else chapterList.push({ title: `${String(c.idx).padStart(2, '0')} · ${c.title}`, at: v(c.t) });
}
let meta = ';FFMETADATA1\ntitle=BackOnTrack product walkthrough (v2)\nartist=BackOnTrack\n';
chapterList.forEach((c, i) => {
  const end = i + 1 < chapterList.length ? chapterList[i + 1].at : videoDur;
  meta += `\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=${Math.round(c.at * 1000)}\nEND=${Math.round(end * 1000)}\ntitle=${c.title}\n`;
});
writeFileSync('chapters_v2.ffmeta', meta);

const clips = marks.narration.map((m) => ({ ...m, at: v(m.t) }));
const args = ['-y', '-loglevel', 'error', '-stats', '-f', 'concat', '-safe', '0', '-i', 'concat_v2.txt'];
clips.forEach((c) => args.push('-i', path.join('audio_v2', `${c.id}.wav`)));
const metaIdx = clips.length + 1;
args.push('-i', 'chapters_v2.ffmeta');

const fadeOut = Math.max(0, videoDur - 1.2).toFixed(3);
const vchain = `[0:v]fps=30,scale=1440:900:flags=lanczos,fade=t=in:st=0:d=0.8,fade=t=out:st=${fadeOut}:d=1.2,format=yuv420p[vout]`;
const fc = clips.map((c, i) => `[${i + 1}:a]aresample=48000,adelay=${Math.round(c.at * 1000)}:all=1[a${i}]`).join(';')
  + `;${clips.map((_, i) => `[a${i}]`).join('')}amix=inputs=${clips.length}:normalize=0:dropout_transition=0,`
  + `highpass=f=70,acompressor=threshold=-20dB:ratio=2.5:attack=15:release=200,loudnorm=I=-16:TP=-1.5:LRA=9,`
  + `afade=t=out:st=${fadeOut}:d=1.2,apad[aout];` + vchain;
args.push(
  '-filter_complex', fc,
  '-map', '[vout]', '-map', '[aout]', '-map_metadata', String(metaIdx), '-map_chapters', String(metaIdx),
  '-c:v', 'libx264', '-preset', 'slow', '-crf', process.env.CRF || '20', '-tune', 'stillimage', '-profile:v', 'high',
  '-c:a', 'aac', '-b:a', '160k', '-ar', '48000',
  '-t', videoDur.toFixed(3), '-movflags', '+faststart', OUT,
);
execFileSync(ffmpegPath, args, { stdio: 'inherit' });

// Matching .srt subtitles
const ts = (s) => { const ms = Math.round(s * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
const srt = clips.map((c, i) => `${i + 1}\n${ts(c.at)} --> ${ts(c.at + durations[c.id] + 0.3)}\n${textById[c.id]}\n`).join('\n');
writeFileSync(OUT.replace(/\.mp4$/i, '.srt'), srt);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
writeFileSync('chapters_v2.json', JSON.stringify(chapterList.map((c) => ({ ...c, time: mmss(c.at) })), null, 1));

console.log(JSON.stringify({
  frames: usable.length,
  wallSeconds: +(recEnd - recStart).toFixed(1),
  videoSeconds: +videoDur.toFixed(1),
  chapters: chapterList.map((c) => `${mmss(c.at)} ${c.title}`),
  fastWindows: windows.map((w) => ({ label: w.label, wall: +(w.end - w.start).toFixed(1), factor: +w.factor.toFixed(1) })),
}, null, 1));
