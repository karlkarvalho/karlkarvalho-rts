// The recorded sounds: tools at work, steel, and the instruments of the music. They come in two
// small files, fetched at the first touch. Until they arrive, or if a phone cannot read them,
// `play` answers false and whoever asked makes the sound in code instead.

import index from '../../data/sound_index.json';

const FILES = { effects: new URL('../../assets/sounds/effects.m4a', import.meta.url).href, instruments: new URL('../../assets/sounds/instruments.m4a', import.meta.url).href };
const LOOK = 3; // the click that measures the delay is looked for in the first `mark` times this

/** One recording inside a file: where it begins, how long it lasts and, for instruments, its note. */
export interface Take { at: number; time: number; midi?: number }
/** A recorded effect's name. */
export type Effect = keyof typeof index.effects;
/** A recorded instrument's name. */
export type Instrument = keyof typeof index.instruments;
/** How to play a recording. */
export interface Manner {
  /** The note, for an instrument that has them. */
  midi?: number;
  /** Seconds after which it dies away; without it, it rings out. */
  time?: number;
  /** Faster and higher above 1, slower and deeper below. */
  rate?: number;
}
/** The recordings of the page. */
export interface Recordings {
  /** Plays one at `t`; false when it is not here, and nothing was played. */
  play(name: Effect | Instrument, t: number, volume: number, to: AudioNode, how?: Manner): boolean;
}

/** Another take than the last one, so that nothing sounds like a machine; `roll` from 0 to 1. */
export function other(n: number, last: number, roll: number): number {
  if (n < 2) return 0;
  if (last < 0) return Math.floor(roll * n);
  return (last + 1 + Math.floor(roll * (n - 1))) % n;
}
/** The take whose note is closest to `midi`. */
export function nearest<T extends Take>(takes: readonly T[], midi: number): T { return takes.reduce((a, b) => Math.abs((b.midi ?? 0) - midi) < Math.abs((a.midi ?? 0) - midi) ? b : a); }
/** Seconds by which a decoder pushed everything along, told by where the click at `mark` ended up. */
export function drift(samples: Float32Array, rate: number, mark: number): number {
  let at = -1, top = 0.1; for (let i = 0; i < Math.min(samples.length, rate * mark * LOOK * 0.95); i++) if (Math.abs(samples[i]) > top) { top = Math.abs(samples[i]); at = i; }
  return at < 0 ? 0 : at / rate - mark;
}

/** Fetches the recordings; they can be asked for at once, and are heard once they are here. */
export function createRecordings(ctx: BaseAudioContext, rng: () => number = Math.random): Recordings {
  const here = new Map<string, { buffer: AudioBuffer; late: number; level: number; takes: readonly Take[] }>(), last = new Map<string, number>();
  const load = async (sheet: keyof typeof FILES): Promise<void> => {
    const buffer = await ctx.decodeAudioData(await (await fetch(FILES[sheet])).arrayBuffer()), late = drift(buffer.getChannelData(0), buffer.sampleRate, index.mark);
    for (const [name, { level, takes }] of Object.entries(index[sheet])) here.set(name, { buffer, late, level, takes });
  };
  // One that fails is simply never here.
  void load('effects').catch(() => {}); void load('instruments').catch(() => {});
  return {
    play(name, t, volume, to, how = {}) {
      const r = here.get(name); if (!r) return false;
      let take: Take, rate = how.rate ?? 1;
      if (how.midi !== undefined) { take = nearest(r.takes, how.midi); rate = 2 ** ((how.midi - take.midi!) / 12); } else { const k = other(r.takes.length, last.get(name) ?? -1, rng()); last.set(name, k); take = r.takes[k]; }
      const b = ctx.createBufferSource(), g = ctx.createGain(), v = volume * r.level;
      b.buffer = r.buffer; b.playbackRate.value = rate; g.gain.setValueAtTime(v, t);
      if (how.time !== undefined) { const end = t + how.time; g.gain.setValueAtTime(v, Math.max(t, end - 0.1)); g.gain.linearRampToValueAtTime(0, end + 0.06); }
      b.connect(g).connect(to); b.start(t, take.at + r.late, take.time); if (how.time !== undefined) b.stop(t + how.time + 0.08);
      return true;
    },
  };
}
