// The sounds of stage 1, made in code from noise and tones until recorded ones take their
// place. Nothing sounds before the first touch: phones do not allow it.

import { audioContext } from '../hook';
import type { GameEvent, Vec } from '../sim/types';

const KEY = 'tres-eras.som';
const HEAR = 22; // tiles from the middle of the screen where a sound has faded out
const VOICES = 7, WINDOW = 0.12; // sounds that may start in so many seconds
const LOUD = 0.5;

/** One sound's name. */
export type Sound = 'tap' | 'order' | 'hit' | 'arrow' | 'stone' | 'death' | 'built' | 'collapse' | 'alarm' | 'age' | 'relic' | 'victory' | 'defeat' | 'refused';
/** The game's sounds. */
export interface Sounds {
  readonly on: boolean;
  /** Turns the sound on or off, and remembers it. */
  turn(on: boolean): void;
  /** Called at a touch, the only moment a phone lets sound begin. */
  wake(): void;
  /** Lets go of the sound while the page is hidden. */
  sleep(on: boolean): void;
  play(s: Sound, volume?: number): void;
  hear(events: readonly GameEvent[], me: number, ear: Vec): void;
}

/** Makes the sounds, silent until woken. */
export function createSounds(): Sounds {
  let ctx: AudioContext | null = null, out: GainNode, hiss: AudioBuffer, on = true, recent: number[] = [];
  const lastOf = new Map<Sound, number>();
  try { on = localStorage.getItem(KEY) !== 'nao'; } catch { /* private browsing: the sound is simply on */ }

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
  const horn = (t: number, f: number, time: number, vol: number): void => { tone(t, f, f, time, vol, 'sawtooth'); tone(t, f * 1.005, f, time, vol * 0.6, 'triangle'); };
  const make: Record<Sound, (t: number, v: number) => void> = {
    tap: (t, v) => tone(t, 520, 380, 0.06, 0.18 * v, 'triangle'),
    refused: (t, v) => { tone(t, 210, 170, 0.12, 0.2 * v, 'triangle'); },
    order: (t, v) => { tone(t, 440, 440, 0.07, 0.16 * v, 'triangle'); tone(t + 0.06, 660, 660, 0.09, 0.16 * v, 'triangle'); },
    hit: (t, v) => { noise(t, 3200 + Math.random() * 1400, 1800, 0.09, 0.32 * v, 3); tone(t, 1500 + Math.random() * 500, 900, 0.11, 0.07 * v, 'square'); },
    arrow: (t, v) => noise(t, 1400, 4200, 0.13, 0.2 * v, 2),
    stone: (t, v) => { noise(t, 500, 1400, 0.3, 0.25 * v, 1); tone(t + 0.55, 120, 45, 0.35, 0.5 * v); },
    death: (t, v) => { tone(t, 190, 90, 0.22, 0.2 * v, 'triangle'); noise(t + 0.08, 400, 160, 0.16, 0.25 * v); },
    built: (t, v) => { for (const k of [0, 0.13]) noise(t + k, 1100, 700, 0.06, 0.4 * v, 4); tone(t + 0.26, 784, 784, 0.28, 0.16 * v, 'triangle'); },
    collapse: (t, v) => { noise(t, 700, 90, 1.1, 0.75 * v, 0.6, 'lowpass'); tone(t, 95, 35, 0.8, 0.5 * v); },
    alarm: (t, v) => { for (const k of [0, 0.24, 0.48]) horn(t + k, k === 0.24 ? 392 : 523, 0.2, 0.13 * v); },
    age: (t, v) => { [392, 523, 659, 784].forEach((f, i) => horn(t + i * 0.13, f, i === 3 ? 0.8 : 0.2, 0.11 * v)); },
    relic: (t, v) => { [880, 1109, 1319].forEach((f, i) => tone(t + i * 0.09, f, f, 0.5, 0.13 * v)); },
    victory: (t, v) => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => horn(t + i * 0.16, f, i === 5 ? 1.2 : 0.22, 0.12 * v)); },
    defeat: (t, v) => { [392, 370, 330, 247].forEach((f, i) => horn(t + i * 0.3, f, i === 3 ? 1.2 : 0.35, 0.1 * v)); },
  };

  return {
    get on() { return on; },
    turn(next) { on = next; try { localStorage.setItem(KEY, on ? 'sim' : 'nao'); } catch { /* not remembered, still obeyed */ } if (ctx) out.gain.value = on ? LOUD : 0; },
    wake() {
      if (!ctx) {
        ctx = audioContext(); out = ctx.createGain(); out.gain.value = on ? LOUD : 0;
        const squeeze = ctx.createDynamicsCompressor(); out.connect(squeeze).connect(ctx.destination);
        hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state !== 'running') void ctx.resume();
    },
    sleep(hidden) { if (ctx) void (hidden ? ctx.suspend() : ctx.resume()); },
    play(s, volume = 1) {
      if (!ctx || !on || volume < 0.03) return;
      const t = ctx.currentTime;
      recent = recent.filter(x => t - x < WINDOW);
      if (recent.length >= VOICES || t - (lastOf.get(s) ?? -1) < 0.045) return;
      recent.push(t); lastOf.set(s, t); make[s](t, volume);
    },
    hear(events, me, ear) {
      for (const e of events) {
        const near = Math.max(0, 1 - Math.hypot(e.at.x - ear.x, e.at.y - ear.y) / HEAR);
        if (e.t === 'shot') this.play(e.kind === 'catapult' ? 'stone' : 'arrow', near); else if (e.t === 'hit') this.play('hit', near); else if (e.t === 'death') this.play('death', near);
        else if (e.t === 'collapse') this.play('collapse', Math.max(near, e.player === me ? 0.5 : 0)); else if (e.t === 'built') { if (e.player === me) this.play('built', Math.max(0.35, near)); }
        else if (e.t === 'age') this.play('age', e.player === me ? 1 : 0.4); else if (e.t === 'relic') this.play('relic', 1);
      }
    },
  };
}
