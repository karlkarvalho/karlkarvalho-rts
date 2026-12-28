// Turns the downloaded recordings (assets/source/sounds/, never committed) into the two files
// the game ships, assets/sounds/*.m4a, and data/sound_index.json, which says where in them each
// sound begins. What goes in is data/sound_catalog.json. There, a file is its name, or
//   { "file": name, "from"?: seconds, "mix"?: name, "mixAt"?: seconds }
// 'from' cuts into a longer recording at exactly that point; 'mix' lays a second recording over
// the first, 'mixAt' seconds after the start of the cut when 'from' is given, otherwise after the
// start of the file (leading silence is trimmed after mixing).
//   node tools/asset-pipeline/build-sounds.mjs
// Needs a Mac (afconvert) and Chrome. Fails when the result passes 1 MB.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const SOURCE = 'assets/source/sounds', OUT = 'assets/sounds', LIMIT = 1024 * 1024;
const RATE = 44100, GAP = 0.12; // silence between two sounds, so that neither is heard in the other
const MARK = 0.1; // a click here tells the page how much the phone's decoder pushed everything along
const BITS = { effects: 64000, instruments: 64000 };
const LOUDNESS = 0.2, PEAK = 0.9; // the loudest twentieth of a second of every sound; and what no sound passes
const catalog = JSON.parse(readFileSync('data/sound_catalog.json', 'utf8'));

const browser = await chromium.launch({ channel: 'chrome' }), page = await browser.newPage();
/** One recording as a single channel. */
const decode = async file => Float32Array.from(await page.evaluate(async ({ data, rate }) => {
  const b = await new OfflineAudioContext(1, 1, rate).decodeAudioData(Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer), out = new Float32Array(b.length);
  for (let k = 0; k < b.numberOfChannels; k++) { const d = b.getChannelData(k); for (let i = 0; i < d.length; i++) out[i] += d[i] / b.numberOfChannels; }
  return Array.from(out);
}, { data: readFileSync(join(SOURCE, file)).toString('base64'), rate: RATE }));

const loudest = d => { const n = Math.round(RATE / 20); let best = 0; for (let at = 0; at < d.length; at += n >> 1) { let e = 0; for (let i = at; i < Math.min(d.length, at + n); i++) e += d[i] * d[i]; best = Math.max(best, Math.sqrt(e / n)); } return best; };
/** One entry of the catalog, cut and mixed but not yet trimmed. */
async function take({ file, from = 0, mix, mixAt = 0 }) {
  const d = (await decode(file)).slice(Math.round(RATE * from));
  if (!d.length) throw new Error(`${file} ends before ${from} s`);
  if (!mix) return d;
  const over = await decode(mix), at = Math.round(RATE * mixAt), out = new Float32Array(Math.max(d.length, at + over.length));
  out.set(d); for (let i = 0; i < over.length; i++) out[at + i] += over[i];
  return out;
}
/** Without the silence before it (unless it was cut by hand), no longer than asked, dying away at the end, as loud as the others. */
function trim(d, seconds, cut) {
  const peak = d.reduce((a, x) => Math.max(a, Math.abs(x)), 0), first = cut ? 0 : d.findIndex(x => Math.abs(x) > peak * 0.03);
  const out = d.slice(Math.max(0, first - Math.round(RATE * 0.003)), first + Math.round(RATE * seconds)), fade = Math.round(out.length * 0.3);
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= (i / fade) ** 1.5;
  for (let i = 0; i < 60; i++) out[i] *= i / 60;
  const gain = Math.min(LOUDNESS / loudest(out), PEAK / out.reduce((a, x) => Math.max(a, Math.abs(x)), 0));
  return out.map(x => x * gain);
}
/** The note a recording sounds, as a midi number with its cents: the names of the files are not to be trusted. */
function pitch(d) {
  const at = Math.round(RATE * 0.25), n = Math.min(8192, d.length - at - 1200), score = new Float64Array(1200);
  for (let lag = 24; lag < 1200; lag++) { let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { const x = d[at + i], y = d[at + i + lag]; a += x * y; b += x * x; c += y * y; } score[lag] = a / Math.sqrt(b * c); }
  let top = 0; for (let lag = 24; lag < 1200; lag++) top = Math.max(top, score[lag]);
  let lag = 25; while (!(score[lag] > top * 0.93 && score[lag] >= score[lag - 1] && score[lag] >= score[lag + 1])) lag++;
  const l = score[lag - 1], m = score[lag], r = score[lag + 1], exact = lag + (l - r) / (2 * (l - 2 * m + r));
  return 69 + 12 * Math.log2(RATE / exact / 440);
}
function wav(d) {
  const b = Buffer.alloc(44 + d.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + d.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(d.length * 2, 40);
  d.forEach((x, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32767), 44 + i * 2)); return b;
}

mkdirSync(OUT, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'sounds-')), index = { mark: MARK }; let total = 0;
for (const sheet of ['effects', 'instruments']) {
  const parts = []; let at = Math.round(RATE * MARK * 3); index[sheet] = {};
  for (const [name, { seconds, level, pitched, files }] of Object.entries(catalog[sheet])) {
    const takes = [];
    for (const entry of files) {
      const f = typeof entry === 'string' ? { file: entry } : entry;
      const d = trim(await take(f), seconds, f.from !== undefined), midi = pitched ? +pitch(d).toFixed(2) : undefined;
      if (pitched) console.log(name, f.file, midi);
      takes.push({ at: +(at / RATE).toFixed(4), time: +(d.length / RATE).toFixed(3), ...(pitched ? { midi } : {}) });
      parts.push([at, d]); at += d.length + Math.round(RATE * GAP);
    }
    index[sheet][name] = { level, takes };
  }
  const all = new Float32Array(at); for (const [p, d] of parts) all.set(d, p);
  for (let i = 0; i < 20; i++) all[Math.round(RATE * MARK) + i] = i % 2 ? -0.9 : 0.9;
  const raw = join(work, `${sheet}.wav`), out = join(OUT, `${sheet}.m4a`); writeFileSync(raw, wav(all));
  execFileSync('/usr/bin/afconvert', [raw, out, '-f', 'm4af', '-d', 'aac', '-b', String(BITS[sheet]), '-q', '127', '-s', '0']);
  const size = statSync(out).size; total += size; console.log(sheet, (at / RATE).toFixed(1), 's', Math.round(size / 1024), 'KB');
}
await browser.close();
writeFileSync('data/sound_index.json', JSON.stringify(index, null, 1).replace(/\{\n\s+"at": ([\d.]+),\n\s+"time": ([\d.]+)(?:,\n\s+"midi": ([\d.]+))?\n\s+\}/g, (_, a, t, m) => `{ "at": ${a}, "time": ${t}${m ? `, "midi": ${m}` : ''} }`) + '\n');
if (total > LIMIT) throw new Error(`the sounds take ${total} bytes, more than ${LIMIT}`);
