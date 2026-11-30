// Builds the full-stack demo videos from the recorded chapters (ffmpeg + ffprobe):
//   node record/assemble.js <rawDir> <outDir>
// rawDir: 00-start.mp4 (VHS), 01..07-*.webm + *.captions.json (Playwright), 08-console.mp4 (VHS)
// outDir: SecureShift-fullstack-FULL.mp4 (+ parts < 120 MB if needed), one video per chapter (= per role), .srt subtitles,
//         CHAPTERS.md and check/ (contact sheets to look at the frames).
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const RAW = path.resolve(process.argv[2] || 'C:/Demo/output-fullstack/raw');
const OUT = path.resolve(process.argv[3] || 'C:/Demo/output-fullstack');
const TOOLS = 'C:/SecureShiftTools/ffmpeg/ffmpeg-9.1-essentials_build/bin';
const FFMPEG = path.join(TOOLS, 'ffmpeg.exe'), FFPROBE = path.join(TOOLS, 'ffprobe.exe');
const CARD = 2.5, MAX_PART = 115 * 1024 * 1024;
const X264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-r', '25', '-g', '50', '-c:a', 'aac', '-b:a', '64k', '-ar', '48000', '-ac', '2'];

const VHS = {
  '00-start': { title: 'Start the app', small: 'db status (baseline V001 + migration V002), then dotnet run --project src\\SecureShift.Api',
    captions: [[0, 'Terminal: db status shows 28 tables, 4 views, 49 foreign keys - the baseline + migration V002 (Company Reviewer)'],
               [0.55, 'dotnet run --project src\\SecureShift.Api: the Web API and the pages on http://localhost:5080']] },
  '08-console': { title: 'The console app', small: 'The same services and the same database: reports, company logins, the CareWell reviewer',
    captions: [[0, 'Console: the Cloud Admin sees RPT-1111 Rejected (with the reason) and RPT-1112 Accepted'],
               [0.35, 'Companies > CareWell Hospitals > Company logins: Anita Desai'],
               [0.6, 'Anita (Company Reviewer) logs in to the console: only CareWell Hospitals']] },
};

function run(args) { execFileSync(FFMPEG, ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] }); }
function duration(file) { return Number(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim()); }
function esc(p) { return p.replace(/\\/g, '/').replace(/:/g, '\\:'); }
function hms(s, srt) {
  const ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60, r = ms % 1000;
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return srt ? `${p(h)}:${p(m)}:${p(sec)},${p(r, 3)}` : (h ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`);
}
function concat(files, out) {
  const list = out + '.txt';
  fs.writeFileSync(list, files.map(f => `file '${f.replace(/\\/g, '/')}'`).join('\n'));
  run(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', out]);
  fs.unlinkSync(list);
}

const work = path.join(OUT, 'work'), check = path.join(OUT, 'check');
for (const d of [OUT, work, check]) fs.mkdirSync(d, { recursive: true });

const names = fs.readdirSync(RAW).filter(f => /^\d\d-.*\.(webm|mp4)$/.test(f)).sort();
const chapters = [];
for (const f of names) {
  const id = f.replace(/\.(webm|mp4)$/, '');
  const n = Number(id.slice(0, 2));
  const meta = VHS[id] || JSON.parse(fs.readFileSync(path.join(RAW, id + '.captions.json'), 'utf8'));
  chapters.push({ id, n, file: path.join(RAW, f), title: meta.title, small: meta.small, meta });
}
if (chapters.length === 0) throw new Error('No recorded chapters in ' + RAW);

const fontB = esc('C:/Windows/Fonts/segoeuib.ttf'), font = esc('C:/Windows/Fonts/segoeui.ttf');
let t = 0;
const srt = [];
for (const c of chapters) {
  // title card
  const bigF = path.join(work, c.id + '-title.txt'), smallF = path.join(work, c.id + '-small.txt');
  fs.writeFileSync(bigF, `${c.n} · ${c.title}`); fs.writeFileSync(smallF, c.small);
  const card = path.join(work, c.id + '-card.mp4');
  const vf = `drawtext=fontfile='${fontB}':textfile='${esc(bigF)}':expansion=none:fontsize=64:fontcolor=white:x=(w-text_w)/2:y=h*0.40,` +
             `drawtext=fontfile='${font}':textfile='${esc(smallF)}':expansion=none:fontsize=30:fontcolor=0xB8C4D0:x=(w-text_w)/2:y=h*0.40+115,` +
             `drawtext=fontfile='${font}':text='SecureShift full-stack demo':expansion=none:fontsize=28:fontcolor=0x8B7CF6:x=(w-text_w)/2:y=h*0.40-85`;
  run(['-f', 'lavfi', '-i', `color=c=0x0D1117:s=1920x1080:r=25:d=${CARD}`, '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000', '-t', String(CARD), '-vf', vf, ...X264, card]);
  // the clip itself, same codec settings so the parts can be joined without re-encoding
  const enc = path.join(work, c.id + '-clip.mp4');
  run(['-i', c.file, '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000', '-map', '0:v', '-map', '1:a', '-shortest',
       '-vf', 'fps=25,scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0D1117,format=yuv420p', ...X264, enc]);
  c.out = path.join(OUT, `SecureShift-fullstack-${c.id}.mp4`);
  concat([card, enc], c.out);
  c.start = t;
  c.duration = duration(c.out);
  c.clip = c.duration - CARD;
  c.size = fs.statSync(c.out).size;
  // subtitles: the title card, then the captions of the chapter (each until the next one)
  srt.push([t, t + CARD, `${c.n} · ${c.title} - ${c.small}`]);
  const caps = c.meta.captions.map(x => Array.isArray(x) ? { t: x[0] * c.clip, text: x[1] } : x);
  caps.forEach((cap, i) => {
    const s = t + CARD + Math.min(cap.t, c.clip - 0.5);
    const e = t + CARD + Math.min(i + 1 < caps.length ? caps[i + 1].t : c.clip, c.clip);
    if (e > s) srt.push([s, e, cap.text]);
  });
  t += c.duration;
  console.log(`[OK] ${c.id}  ${hms(c.duration)}  ${(c.size / 1048576).toFixed(1)} MB`);
}

// the FULL video + parts under the GitHub release limit (cut where a chapter starts, nothing re-encoded)
const full = path.join(OUT, 'SecureShift-fullstack-FULL.mp4');
concat(chapters.map(c => c.out), full);
const fullSize = fs.statSync(full).size, fullDur = duration(full);
const parts = [];
if (fullSize > MAX_PART) {
  let cur = [];
  for (const c of chapters) {
    if (cur.length && cur.reduce((s, x) => s + x.size, 0) + c.size > MAX_PART) { parts.push(cur); cur = []; }
    cur.push(c);
  }
  if (cur.length) parts.push(cur);
  parts.forEach((p, i) => {
    p.file = path.join(OUT, `SecureShift-fullstack-FULL-part${i + 1}.mp4`);
    concat(p.map(c => c.out), p.file);
    p.size = fs.statSync(p.file).size; p.duration = duration(p.file);
  });
}

fs.writeFileSync(path.join(OUT, 'SecureShift-fullstack-FULL.srt'),
  srt.map((s, i) => `${i + 1}\n${hms(s[0], true)} --> ${hms(s[1], true)}\n${s[2]}\n`).join('\n'));
for (const c of chapters) {   // one .srt per chapter video too
  const own = srt.filter(s => s[0] >= c.start - 0.01 && s[0] < c.start + c.duration - 0.01).map(s => [s[0] - c.start, s[1] - c.start, s[2]]);
  fs.writeFileSync(c.out.replace(/\.mp4$/, '.srt'), own.map((s, i) => `${i + 1}\n${hms(s[0], true)} --> ${hms(s[1], true)}\n${s[2]}\n`).join('\n'));
}

const md = [
  '# SecureShift full-stack demo - chapters', '',
  `SecureShift-fullstack-FULL.mp4 · ${hms(fullDur)} · ${(fullSize / 1048576).toFixed(1)} MB · ${chapters.length} chapters, each starts with a ${CARD} s title card.`,
  'Subtitles: SecureShift-fullstack-FULL.srt (and one .srt per chapter video). Web: Playwright 1920x1080; terminal: VHS.', '',
  ...(parts.length ? ['The FULL video is also published in parts (cut where a chapter starts, nothing re-encoded):', '',
    '| Part | Chapters | Length | Size |', '|---|---|---|---:|',
    ...parts.map((p, i) => `| ${path.basename(p.file)} | ${p[0].n}-${p[p.length - 1].n} | ${hms(p.duration)} | ${(p.size / 1048576).toFixed(1)} MB |`), ''] : []),
  '| Start (FULL) | Chapter | Video of this chapter / role | Length | What you see |', '|---|---|---|---|---|',
  ...chapters.map(c => `| ${hms(c.start)} | ${c.n} · ${c.title} | ${path.basename(c.out)} | ${hms(c.duration)} | ${c.small} |`), '',
  '## Logins used', '',
  '| Role | Email | Password |', '|---|---|---|',
  '| Super Admin | arya.mujumdar@secureshift.io | Super@2026 |', '| Cloud Admin | aarav.mehta@secureshift.io | Cloud@2026 |',
  '| Company Reviewer (CareWell Hospitals, created in chapter 2) | anita.desai@carewellhospitals.in | temporary password, then CareWell@2026x |',
  '| Admin | sachin.kumar@secureshift.io | Admin@2026 |', '| Architect | amanjeet.sharma@secureshift.io | Architect@2026 |',
  '| Executive | shivanand.kumatekar@secureshift.io | Exec@2026 |', '',
  'All companies and people are fictional. The flow of chapters 2-3 is docs/demo/ONBOARD_NEW_COMPANY.md.', '',
];
fs.writeFileSync(path.join(OUT, 'CHAPTERS.md'), md.join('\n'));

// contact sheets: 12 frames spread over each chapter video, to check the frames without watching it
for (const c of chapters) {
  run(['-i', c.out, '-vf', `fps=${(12 / c.duration).toFixed(5)},scale=480:-1,tile=4x3`, '-frames:v', '1', '-update', '1', path.join(check, c.id + '.png')]);
}
console.log(`[OK] FULL ${hms(fullDur)} ${(fullSize / 1048576).toFixed(1)} MB, ${parts.length} part(s), ${srt.length} subtitles -> ${OUT}`);
