// The music, written here note by note. A harp and a flute keep company with the village; drums
// and horns come in as the fighting grows. The instruments are recordings; until those arrive,
// others made in code play the same notes.
// The page asks for a little more of it every frame; nothing is ever planned far ahead.

import type { Recordings } from './recordings';

const STEP = 0.205; // seconds of one eighth; six to a bar
const LEVEL = { harp: 1.45, flute: 0.42, horn: 1.6, drum: 1.6, tambourine: 0.7 }; // the recorded instruments next to the ones made in code
const BARS = 4, PART = 6 * BARS;
/** The bottom note of each bar's chord, and whether its third is minor. */
type Chord = readonly [root: number, minor: boolean];
const Dm: Chord = [50, true], C: Chord = [48, false], Am: Chord = [45, true], F: Chord = [53, false], G: Chord = [55, false];
type Note = readonly [midi: number, eighths: number];
interface Phrase { chords: readonly Chord[]; tune: readonly Note[] }
const PHRASES: readonly Phrase[] = [
  { chords: [Dm, C, Dm, Am], tune: [[74, 2], [76, 1], [77, 3], [76, 2], [74, 1], [72, 3], [74, 2], [76, 1], [77, 2], [79, 1], [81, 6]] },
  { chords: [F, C, Dm, Dm], tune: [[81, 2], [79, 1], [77, 3], [79, 2], [77, 1], [76, 3], [77, 1], [76, 1], [74, 1], [72, 1], [74, 8]] },
  { chords: [G, Dm, C, Dm], tune: [[79, 2], [81, 1], [83, 3], [81, 2], [77, 1], [74, 3], [76, 1], [77, 1], [79, 1], [76, 3], [74, 6]] },
  { chords: [Dm, Am, C, Dm], tune: [[69, 3], [74, 3], [72, 2], [71, 1], [69, 3], [67, 2], [69, 1], [72, 3], [74, 6]] },
];
/** The order of a turn: which phrase, and whether the flute sings it. Quiet parts leave room for the village. */
const TURN: readonly (readonly [phrase: number, flute: boolean, lute: boolean])[] = [
  [0, false, true], [1, false, true], [0, true, true], [1, true, true], [2, true, true], [1, true, true], [3, false, false], [3, false, false],
  [3, true, true], [2, false, true], [3, true, true], [1, true, true], [0, false, false], [1, false, false],
];

/** Every flute note of a phrase, by the eighth it begins on. */
export function starts(tune: readonly Note[]): Map<number, Note> { const out = new Map<number, Note>(); let at = 0; for (const n of tune) { out.set(at, n); at += n[1]; } return out; }
/** What the checks read. */
export const SCORE = { PHRASES, TURN, PART };

/** The music of the page. */
export interface Music {
  /** Plans the notes that begin before `until`; `heat` from 0, peace, to 1, a great battle. */
  play(until: number, heat: number): void;
  volume(to: number): void;
}

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Sets the instruments up; everything goes to `to`. Without `real` they are the ones made in code. */
export function createMusic(ctx: BaseAudioContext, to: AudioNode, rng: () => number = Math.random, real?: Recordings): Music {
  const out = ctx.createGain(), hall = ctx.createConvolver(), wet = ctx.createGain(), calm = ctx.createGain(), war = ctx.createGain();
  const echo = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.5), ctx.sampleRate);
  for (const k of [0, 1]) { const d = echo.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = (rng() * 2 - 1) * (1 - i / d.length) ** 3.2; }
  hall.buffer = echo; wet.gain.value = 0.22; war.gain.value = 0;
  calm.connect(out); war.connect(out); out.connect(to); calm.connect(hall); war.connect(hall); hall.connect(wet).connect(out);
  const strings = [45, 57, 69].map(midi => ({ midi, buffer: string(ctx, hz(midi), rng) }));
  const hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); { const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rng() * 2 - 1; }

  const swell = (t: number, attack: number, time: number, vol: number, into: AudioNode): GainNode => {
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.setValueAtTime(vol, t + Math.max(attack, time - 0.12)); g.gain.linearRampToValueAtTime(0.0001, t + time); g.connect(into); return g;
  };
  const pluck = (t: number, midi: number, vol: number, into: AudioNode = calm): void => {
    if (real?.play('harp', t + rng() * 0.012, vol * LEVEL.harp * (0.85 + rng() * 0.3), into, { midi })) return;
    const s = strings.reduce((a, b) => Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a), b = ctx.createBufferSource(), g = ctx.createGain();
    b.buffer = s.buffer; b.playbackRate.value = 2 ** ((midi - s.midi) / 12); g.gain.value = vol * (0.85 + rng() * 0.3); b.connect(g).connect(into); b.start(t + rng() * 0.012);
  };
  const flute = (t: number, midi: number, time: number): void => {
    if (real?.play('flute', t, LEVEL.flute, calm, { midi, time })) return;
    const g = swell(t, 0.07, time, 0.085, calm), o = ctx.createOscillator(), o2 = ctx.createOscillator(), g2 = ctx.createGain(), shiver = ctx.createOscillator(), depth = ctx.createGain(), air = ctx.createBufferSource(), band = ctx.createBiquadFilter(), ag = ctx.createGain(), f = hz(midi);
    o.type = 'triangle'; o.frequency.value = f; o2.frequency.value = f * 2; g2.gain.value = 0.18; shiver.frequency.value = 5.2; depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(time, 0.5));
    shiver.connect(depth); depth.connect(o.frequency); air.buffer = hiss; air.loop = true; band.type = 'bandpass'; band.frequency.value = f * 2; band.Q.value = 2; ag.gain.value = 0.12;
    o.connect(g); o2.connect(g2).connect(g); air.connect(band).connect(ag).connect(g);
    for (const x of [o, o2, shiver, air]) { x.start(t); x.stop(t + time + 0.02); }
  };
  const drone = (t: number, midi: number, time: number): void => {
    const g = swell(t, 0.5, time, 0.05, calm), low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 420; low.connect(g);
    for (const [m, d] of [[midi - 12, 0.4], [midi - 12, -0.4], [midi - 5, 0]]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m) + d; o.connect(low); o.start(t); o.stop(t + time + 0.02); }
  };
  const drum = (t: number, vol: number, high: boolean): void => {
    if (real?.play(high ? 'tambourine' : 'drum', t, vol * (high ? LEVEL.tambourine : LEVEL.drum), war)) return;
    if (high) { const b = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); b.buffer = hiss; f.type = 'bandpass'; f.frequency.value = 1500 + rng() * 300; f.Q.value = 0.9; g.gain.setValueAtTime(vol * 0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09); b.connect(f).connect(g).connect(war); b.start(t, rng() * 0.8); b.stop(t + 0.1); return; }
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(135, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.16); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36); o.connect(g).connect(war); o.start(t); o.stop(t + 0.38);
  };
  const horns = (t: number, midi: number, time: number, vol: number): void => {
    if (real?.play('horn', t, vol * LEVEL.horn, war, { midi, time })) { for (const m of [midi + 7, midi + 12]) real.play('horn', t, vol * LEVEL.horn * 0.7, war, { midi: m, time }); return; }
    const g = swell(t, 0.05, time, vol, war), low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.setValueAtTime(350, t); low.frequency.linearRampToValueAtTime(1300, t + 0.12); low.connect(g);
    for (const m of [midi, midi + 7, midi + 12]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m) * (1 + (rng() - 0.5) * 0.004); o.connect(low); o.start(t); o.stop(t + time + 0.02); }
  };

  const tunes = PHRASES.map(p => starts(p.tune));
  let step = 0, next = -1;
  function eighth(t: number, heat: number): void {
    const part = Math.floor(step / PART) % TURN.length, at = step % PART, beat = at % 6, bar = Math.floor(at / 6), [which, sings, plays] = TURN[part], [root, minor] = PHRASES[which].chords[bar], hot = heat > 0.35;
    const low = root > 52 ? root - 12 : root, chord = [low, low + 7, low + 12, low + 12 + (minor ? 3 : 4), low + 12, low + 7];
    if (beat === 0) drone(t, low + 12 > 60 ? low : low + 12, STEP * 6.4);
    if (plays || hot) pluck(t, chord[beat], beat === 0 ? 0.34 : 0.2);
    if ((plays && beat === 0) || (hot && beat % 3 === 0)) pluck(t, low + 24, 0.12);
    const note = tunes[which].get(at); if (sings && note && !hot) flute(t, note[0], note[1] * STEP * 0.96);
    if (heat > 0.06) {
      // Marching drums, busier as it grows hotter; horns once it is a battle.
      if (beat === 0 || beat === 3) drum(t, beat ? 0.5 : 0.8, false);
      if (beat === 2 || beat === 5) drum(t, 0.4, true);
      if (heat > 0.4) { if (beat === 1 || beat === 4) drum(t, 0.25, true); drum(t + STEP / 2, 0.14, true); if (beat === 5) drum(t + STEP / 2, 0.45, false); }
      if (heat > 0.3) { pluck(t, low - (beat % 3 === 2 ? 2 : 0), 0.36, war); if (beat === 0 && bar % 2 === 0) horns(t, low, STEP * 2.6, 0.05); if (beat === 3 && bar === 3) horns(t, low + 5, STEP * 2.6, 0.045); }
    }
  }

  return {
    play(until, heat) {
      if (next < ctx.currentTime) next = ctx.currentTime + 0.05; // the page was away: go on from here
      const t = Math.max(ctx.currentTime, 0);
      war.gain.setTargetAtTime(Math.min(1, heat * 1.6), t, heat > 0.2 ? 0.25 : 1.2);
      for (; next < until; next += STEP, step++) eighth(next, heat);
    },
    volume(v) { out.gain.setTargetAtTime(v, ctx.currentTime, 0.1); },
  };
}

/** A plucked string: a burst of noise that goes round and round, losing its edge each time. */
function string(ctx: BaseAudioContext, f: number, rng: () => number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * 1.8), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), loop = Math.round(ctx.sampleRate / f - 0.5);
  let was = 0; for (let i = 0; i < loop; i++) { was = d[i] = was * 0.45 + (rng() * 2 - 1) * 0.55; }
  for (let i = loop; i < n; i++) d[i] = (d[i - loop] + d[Math.max(0, i - loop - 1)]) * 0.5 * 0.9975;
  let top = 0; for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] = d[i] / top * Math.min(1, (n - i) / 4000);
  return b;
}
