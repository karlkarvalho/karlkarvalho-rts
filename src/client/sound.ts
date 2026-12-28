// The sounds, the music and the air of the place. Work, steel and instruments are recordings;
// each has a stand-in made in code from noise and tones, heard until the recordings arrive.
// Nothing sounds before the first touch: phones do not allow it.

import feel from '../../data/sound_feel.json';
import { audioContext } from '../hook';
import { balance } from '../sim/balance';
import type { EntityId, GameEvent, UnitKind, Vec } from '../sim/types';
import type { PlayerView } from '../sim/vision';
import { by, createEncounter, dying, gate, oneIn, strike, tread } from './feel';
import { createMusic, type Music } from './music';
import { createRecordings, type Recordings } from './recordings';

const KEY = 'tres-eras.som', MUSIC_KEY = 'tres-eras.musica';
const AHEAD = 0.35; // seconds of music planned in advance
const COOL = 7; // seconds for the heat of a battle to go
const MUSIC = 0.8, AIR = { meadow: 0.018, autumn: 0.03, snow: 0.05 } as const; // how loud the music and the wind are
const HEAR = 22; // tiles from the middle of the screen where a sound has faded out
/** How near the middle of the screen `at` is: 1 right there, 0 where nothing is heard. */
export const nearness = (at: Vec, ear: Vec): number => Math.max(0, 1 - Math.hypot(at.x - ear.x, at.y - ear.y) / HEAR);
const VOICES = 7, WINDOW = 0.12; // sounds that may start in so many seconds
const LOUD = 0.5;
const HORN = 4; // the recorded horn next to the one made in code
const UNCOUNTED = new Set<Sound>(['attackCall', 'retreatCall', 'alarm', 'shout', 'warCry']); // what the player must hear, however loud the battle
/** The note `midi` for `horn`, which plays it on the recording. */
const called = (midi: number): number => 440 * 2 ** ((midi - 57) / 12);

/** One sound's name. */
export type Sound = 'tap' | 'order' | 'hit' | 'bow' | 'thunk' | 'launch' | 'boulder' | 'ram' | 'grunt' | 'death' | 'cry' | 'neigh' | 'wreck' | 'shout' | 'hoof' | 'step' | 'creak' | 'fire' | 'attackCall' | 'retreatCall' | 'warCry' | 'answerFoot' | 'answerBow' | 'answerHorse' | 'answerSiege' | 'built' | 'collapse' | 'alarm' | 'age' | 'relic' | 'victory' | 'defeat' | 'refused' | 'chop' | 'pick' | 'hammer' | 'bird' | 'message';
/** The game's sounds. */
export interface Sounds {
  readonly on: boolean;
  /** Turns the sound on or off, and remembers it. */
  turn(on: boolean): void;
  /** Called at a touch, the only moment a phone lets sound begin. */
  wake(): void;
  /** Lets go of the sound while the page is hidden. */
  sleep(on: boolean): void;
  readonly music: boolean;
  turnMusic(on: boolean): void;
  /** `after` is in seconds, for what is heard once it gets there. */
  play(s: Sound, volume?: number, after?: number): void;
  /** Every frame: the music goes on, and the place sounds of what is done in it. `v` null is the first screen. */
  live(v: PlayerView | null, ear: Vec, dt: number): void;
  hear(events: readonly GameEvent[], me: number, ear: Vec, v: PlayerView): void;
}

/** Makes the sounds, silent until woken. `make` and `record` are there for the tests. */
export function createSounds(make: () => AudioContext = audioContext, record: typeof createRecordings = createRecordings): Sounds {
  let ctx: AudioContext | null = null, out: GainNode, hiss: AudioBuffer, on = true, musicOn = true, recent: number[] = [], music: Music | null = null, wind: GainNode, recordings: Recordings, heat = 0, beat = 0, bird = 4;
  const lastOf = new Map<Sound, number>();
  let tick = -1, here = new Map<EntityId, Vec>(), was = here, still = 0; // where each unit is in this step of the match, and was the step before; seconds since the step changed
  const due = { hoof: 0, step: 0, creak: 0, fire: 0 }; // seconds until each may be heard again
  const grunts = oneIn(feel.voices.grunt_one_in), grunting = gate(feel.voices.grunt_every), crying = gate(feel.voices.cry_every), neighing = gate(feel.voices.cry_every);
  let encounter = createEncounter(), heard = 0; // the step last heard of: a match gone back to an earlier one is another match
  try { on = localStorage.getItem(KEY) !== 'nao'; musicOn = localStorage.getItem(MUSIC_KEY) !== 'nao'; } catch { /* private browsing: the sound is simply on */ }

  const tone = (t: number, from: number, to: number, time: number, vol: number, type: OscillatorType = 'sine'): void => {
    const o = ctx!.createOscillator(), g = ctx!.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + time);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    o.connect(g).connect(out); o.start(t); o.stop(t + time + 0.02);
  };
  const noise = (t: number, freq: number, to: number, time: number, vol: number, q = 1, type: BiquadFilterType = 'bandpass'): void => {
    const b = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
    b.buffer = hiss; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, t + time);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    b.connect(f).connect(g).connect(out); b.start(t, Math.random()); b.stop(t + time + 0.02);
  };
  /** A recording, a little higher or lower each time; false when it is not here. */
  const real = (name: string, t: number, v: number, rate = 1): boolean => recordings.play(name, t, v, out, { rate: rate * (0.94 + Math.random() * 0.12) });
  // The recorded horn plays an octave down, where a real one is at home.
  const horn = (t: number, f: number, time: number, vol: number): void => { if (recordings.play('horn', t, vol * HORN, out, { midi: 57 + 12 * Math.log2(f / 440), time })) return; tone(t, f, f, time, vol, 'sawtooth'); tone(t, f * 1.005, f, time, vol * 0.6, 'triangle'); };
  /** The notes of one of the army's calls, the last held longer. */
  const call = (kind: 'attack' | 'retreat', t: number, v: number): void => { const { gap, note, volume, last } = feel.calls; feel.calls[kind].forEach((m, i, all) => horn(t + i * gap, called(m), i === all.length - 1 ? last[kind] : note, volume * v)); };
  // Each answers false when it played nothing.
  const voices: Record<Sound, (t: number, v: number) => boolean | void> = {
    tap: (t, v) => tone(t, 520, 380, 0.06, 0.18 * v, 'triangle'),
    refused: (t, v) => { tone(t, 210, 170, 0.12, 0.2 * v, 'triangle'); },
    order: (t, v) => { tone(t, 440, 440, 0.07, 0.16 * v, 'triangle'); tone(t + 0.06, 660, 660, 0.09, 0.16 * v, 'triangle'); },
    hit: (t, v) => { if (real('hit', t, v)) return; noise(t, 3200 + Math.random() * 1400, 1800, 0.09, 0.32 * v, 3); tone(t, 1500 + Math.random() * 500, 900, 0.11, 0.07 * v, 'square'); },
    bow: (t, v) => { if (real('bow', t, v)) return; noise(t, 1400, 4200, 0.13, 0.6 * v, 2); },
    thunk: (t, v) => { if (real('thunk', t, v)) return; noise(t, 1400, 4200, 0.13, 0.6 * v, 2); },
    launch: (t, v) => { if (real('launch', t, v)) return; noise(t, 500, 1400, 0.3, 0.25 * v, 1); },
    // Where a catapult's stone comes down.
    boulder: (t, v) => { tone(t, 120, 45, 0.35, 0.5 * v); real('thud', t, v, 0.7); },
    ram: (t, v) => { if (real('ram', t, v)) return; real('thud', t, v, 0.6); tone(t, 90, 40, 0.3, 0.5 * v); },
    // Voices, hoofs, feet and fire have nothing made in code to stand for them: silent until they are here.
    grunt: (t, v) => real('grunt', t, v),
    cry: (t, v) => real('cry', t, v),
    neigh: (t, v) => real('neigh', t, v),
    shout: (t, v) => real('shout', t, v),
    hoof: (t, v) => real('hoof', t, v),
    step: (t, v) => real('step', t, v),
    fire: (t, v) => real('fire', t, v),
    creak: (t, v) => real('creak', t, v),
    wreck: (t, v) => { const planks = real('planks', t, v, 0.8), thud = real('thud', t + 0.1, v, 0.7); return planks || thud; },
    // The drum under the attack has nothing made in code to stand for it.
    attackCall: (t, v) => { call('attack', t, v); const { beats, gap, volume } = feel.calls.drum; for (let i = 0; i < beats; i++) recordings.play('drum', t + i * gap, volume * v, out); },
    retreatCall: (t, v) => { call('retreat', t, v); },
    // The whole army: the same shout over itself, deeper and higher, a moment apart.
    warCry: (t, v) => {
      const { more, drum } = feel.war_cry; real('shout', t, v); for (const m of more) real('shout', t + m.after, v * m.volume, m.rate);
      for (let i = 0; i < drum.beats; i++) recordings.play('drum', t + i * drum.gap, drum.volume * v, out);
    },
    // What the troops answer an order with: low and short, so that it can be heard often.
    answerFoot: (t, v) => real('grunt', t, v, 0.82),
    answerBow: (t, v) => real('draw', t, v),
    answerHorse: (t, v) => { const first = real('hoof', t, v); real('hoof', t + 0.13, v * 0.8); real('hoof', t + 0.3, v * 0.9); return first; },
    answerSiege: (t, v) => real('creak', t, v, 1.15),
    death: (t, v) => { if (real('thud', t, v * 0.35, 0.85)) { real('fall', t + 0.12, v * 0.35, 0.9); return; } tone(t, 190, 90, 0.22, 0.2 * v, 'triangle'); noise(t + 0.08, 400, 160, 0.16, 0.25 * v); },
    built: (t, v) => { if (real('hammer', t, v * 0.7)) { real('hammer', t + 0.16, v * 0.7); real('bell', t + 0.34, v * 0.3); return; } for (const k of [0, 0.13]) noise(t + k, 1100, 700, 0.06, 0.4 * v, 4); tone(t + 0.26, 784, 784, 0.28, 0.16 * v, 'triangle'); },
    collapse: (t, v) => { if (real('creak', t, v * 0.7, 0.8)) for (const [k, name] of (['planks', 'thud', 'planks', 'pick', 'planks', 'planks'] as const).entries()) real(name, t + 0.12 + k * 0.13, v * (1 - k * 0.1), 0.72); noise(t, 700, 90, 1.1, 0.75 * v, 0.6, 'lowpass'); tone(t, 95, 35, 0.8, 0.5 * v); },
    alarm: (t, v) => { for (const k of [0, 0.24, 0.48]) horn(t + k, k === 0.24 ? 392 : 523, 0.2, 0.13 * v); },
    age: (t, v) => { [392, 523, 659, 784].forEach((f, i) => horn(t + i * 0.13, f, i === 3 ? 0.8 : 0.2, 0.11 * v)); },
    relic: (t, v) => { real('coins', t, v * 0.8); [880, 1109, 1319].forEach((f, i) => tone(t + i * 0.09, f, f, 0.5, 0.13 * v)); },
    victory: (t, v) => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => horn(t + i * 0.16, f, i === 5 ? 1.2 : 0.22, 0.12 * v)); },
    defeat: (t, v) => { [392, 370, 330, 247].forEach((f, i) => horn(t + i * 0.3, f, i === 3 ? 1.2 : 0.35, 0.1 * v)); },
    chop: (t, v) => { if (real('chop', t, v)) return; noise(t, 900 + Math.random() * 300, 420, 0.07, 0.5 * v, 2.5); tone(t, 210, 130, 0.07, 0.16 * v, 'triangle'); },
    pick: (t, v) => { if (real('pick', t, v)) return; tone(t, 2300 + Math.random() * 500, 1900, 0.12, 0.05 * v, 'triangle'); noise(t, 2600, 1500, 0.05, 0.28 * v, 4); },
    hammer: (t, v) => { if (real('hammer', t, v)) return; noise(t, 1300 + Math.random() * 200, 800, 0.05, 0.42 * v, 4); tone(t, 330, 240, 0.05, 0.1 * v, 'square'); },
    bird: (t, v) => { const f = 2300 + Math.random() * 1500, n = 2 + Math.floor(Math.random() * 4), up = Math.random() < 0.5 ? 1.25 : 0.8; for (let i = 0; i < n; i++) tone(t + i * 0.11, f, f * up, 0.075, 0.035 * v); },
    message: (t, v) => { tone(t, 660, 660, 0.09, 0.16 * v, 'triangle'); tone(t + 0.09, 990, 990, 0.16, 0.14 * v, 'triangle'); },
  };

  return {
    get on() { return on; },
    turn(next) { on = next; try { localStorage.setItem(KEY, on ? 'sim' : 'nao'); } catch { /* not remembered, still obeyed */ } if (ctx) out.gain.value = on ? LOUD : 0; },
    get music() { return musicOn; },
    turnMusic(next) { musicOn = next; try { localStorage.setItem(MUSIC_KEY, next ? 'sim' : 'nao'); } catch { /* not remembered, still obeyed */ } music?.volume(next ? MUSIC : 0); },
    wake() {
      if (!ctx) {
        ctx = make(); out = ctx.createGain(); out.gain.value = on ? LOUD : 0;
        const squeeze = ctx.createDynamicsCompressor(); out.connect(squeeze).connect(ctx.destination);
        hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        recordings = record(ctx); music = createMusic(ctx, out, Math.random, recordings); music.volume(musicOn ? MUSIC : 0);
        // The wind: the same noise, very low, coming and going.
        const air = ctx.createBufferSource(), low = ctx.createBiquadFilter(), gust = ctx.createOscillator(), sway = ctx.createGain(); wind = ctx.createGain(); wind.gain.value = 0;
        air.buffer = hiss; air.loop = true; low.type = 'lowpass'; low.frequency.value = 420; gust.frequency.value = 0.11; sway.gain.value = 190; gust.connect(sway).connect(low.frequency); air.connect(low).connect(wind).connect(out); air.start(); gust.start();
      }
      if (ctx.state !== 'running') void ctx.resume();
    },
    sleep(hidden) { if (ctx) void (hidden ? ctx.suspend() : ctx.resume()); },
    play(s, volume = 1, after = 0) {
      if (!ctx || !on || volume < 0.03) return;
      // The ceiling is on sounds that start together, so one still to come is counted where it starts.
      const now = ctx.currentTime, t = now + after, counted = !UNCOUNTED.has(s);
      recent = recent.filter(x => now - x < WINDOW);
      if (Math.abs(t - (lastOf.get(s) ?? -1)) < 0.045 || (counted && recent.filter(x => Math.abs(t - x) < WINDOW).length >= VOICES)) return;
      if (voices[s](t, volume) === false) return; // silence takes no voice
      if (counted) recent.push(t);
      lastOf.set(s, t);
    },
    live(v, ear, dt) {
      if (!ctx || !on || ctx.state !== 'running') return;
      heat = Math.max(0, heat - dt / COOL);
      if (musicOn) music!.play(ctx.currentTime + AHEAD, v ? heat : 0);
      wind.gain.setTargetAtTime(AIR[v?.theme ?? 'meadow'], ctx.currentTime, 0.8);
      bird -= dt; if (bird <= 0) { bird = 2.5 + Math.random() * 7; if (v?.theme !== 'snow' && heat < 0.2) this.play('bird', 0.4 + Math.random() * 0.6); }
      if (v) {
        if (v.tick < tick) here = new Map(); // another match: nobody has walked in it yet
        if (v.tick !== tick) { tick = v.tick; still = 0; was = here; here = new Map(v.units.map(u => [u.id, { ...u.pos }])); } else still += dt;
        // A decided match stands still, often mid step; so does one whose connection is lost.
        const going = v.result || still > feel.tread.stale ? null : tread(v.units, was, ear, heat);
        const burning = v.buildings.flatMap(b => {
          const { size, hp } = balance.buildings[b.kind], d = Math.hypot(b.at.x + size / 2 - ear.x, b.at.y + size / 2 - ear.y);
          return b.progress >= 1 && !b.stale && b.kind !== 'farm' && b.hp / hp < feel.ember && d < feel.near ? [d] : [];
        });
        const { every, most, volume } = feel.fire;
        const fire = burning.length ? { every: by(every, burning.length, 1, most), volume: volume * (1 - Math.min(...burning) / feel.near) } : null;
        // One just back from being hidden has been away for one long frame, no more.
        for (const s of ['hoof', 'step', 'creak', 'fire'] as const) {
          const next = s === 'fire' ? fire : going?.[s];
          due[s] -= Math.min(dt, feel.longest_frame);
          if (next && due[s] <= 0) { due[s] = next.every; this.play(s, next.volume); }
        }
      }
      beat -= dt; if (!v || beat > 0) return;
      beat = 0.24 + Math.random() * 0.2;
      // One of those at work near the middle of the screen is heard at a time.
      const at = v.units.filter(u => u.kind === 'villager' && (u.order.t === 'gather' || u.order.t === 'build' || u.order.t === 'repair') && Math.hypot(u.pos.x - ear.x, u.pos.y - ear.y) < 11), u = at[Math.floor(Math.random() * at.length)]; if (!u) return;
      const vol = 0.42 * (1 - Math.hypot(u.pos.x - ear.x, u.pos.y - ear.y) / 13), o = u.order;
      if (o.t === 'gather') {
        const n = v.nodes.find(x => x.id === o.node); if (!n || Math.hypot(n.at.x + 0.5 - u.pos.x, n.at.y + 0.5 - u.pos.y) > 1.8) return;
        if (n.kind === 'tree') this.play('chop', vol); else if (n.kind === 'mine') this.play('pick', vol);
      } else if (o.t === 'build' || o.t === 'repair') { const b = v.buildings.find(x => x.id === o.building), h = b ? balance.buildings[b.kind].size / 2 : 0; if (b && Math.hypot(b.at.x + h - u.pos.x, b.at.y + h - u.pos.y) < h + 1.6) this.play('hammer', vol); }
    },
    hear(events, me, ear, v) {
      if (v.tick < heard) encounter = createEncounter(); // or the last one's calm would hush the first cry of this one
      heard = v.tick;
      // Before the blows, so that they leave it a voice.
      if (ctx && encounter(ctx.currentTime, events, v) && ctx.currentTime - (lastOf.get('warCry') ?? -Infinity) >= feel.war_cry.hush) this.play('shout', feel.encounter.volume);
      for (const e of events) if (e.t === 'hit' || e.t === 'shot' || e.t === 'collapse') heat = Math.min(1, heat + (e.t === 'collapse' ? 0.2 : 0.022) * Math.max(0.25, 1 - Math.hypot(e.at.x - ear.x, e.at.y - ear.y) / HEAR / 1.5));
      for (const e of events) {
        const near = nearness(e.at, ear);
        if (e.t === 'shot') {
          const voice = strike('shot', e.kind); this.play(voice, near);
          if (!e.to) continue;
          const flown = Math.hypot(e.to.x - e.at.x, e.to.y - e.at.y);
          if (voice === 'bow') this.play('thunk', feel.flight.thunk * near, flown / feel.flight.arrow); else this.play('boulder', near, flown / feel.flight.stone);
        } else if (e.t === 'hit') {
          const voice = strike('hit', e.kind); this.play(voice, near);
          if (voice === 'hit' && e.kind !== 'villager' && near > feel.voices.near && grunts() && grunting(ctx?.currentTime ?? 0)) this.play('grunt', near);
        } else if (e.t === 'death') for (const voice of dying(e.kind as UnitKind | undefined)) {
          if (voice === 'cry' || voice === 'neigh') { if (near <= feel.voices.near || !(voice === 'cry' ? crying : neighing)(ctx?.currentTime ?? 0)) continue; }
          this.play(voice, near);
        }
        else if (e.t === 'collapse') this.play('collapse', Math.max(near, e.player === me ? 0.5 : 0)); else if (e.t === 'built') { if (e.player === me) this.play('built', Math.max(0.35, near)); }
        else if (e.t === 'cry') { if (e.player !== me) this.play('warCry', near); } // our own was heard at the touch
        else if (e.t === 'age') this.play('age', e.player === me ? 1 : 0.4); else if (e.t === 'relic' || e.t === 'fortune' || e.t === 'prize') this.play('relic', e.t === 'prize' && e.player !== me ? 0.5 : 1);
      }
    },
  };
}
