import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRecordings, type Recordings } from '../../../src/client/recordings';
import { createSounds, type Sound } from '../../../src/client/sound';
import type { GameEvent, UnitKind } from '../../../src/sim/types';

// The real one reads the page's address as it loads; every test hands its own context in.
vi.mock('../../../src/hook', () => ({ audioContext: () => { throw new Error('a test hands its own context in'); } }));

beforeEach(() => {
  vi.stubGlobal('fetch', () => new Promise(() => {})); // the recordings never arrive
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
});
afterEach(() => { vi.unstubAllGlobals(); });

/** An AudioContext of pretend: it counts the nodes, and keeps every tone's pitch and every start. */
function pretend() {
  const log = { nodes: 0, tones: [] as number[], starts: [] as number[] };
  const param = (heard?: number[]) => ({ value: 0, setValueAtTime: (v: number) => { heard?.push(v); }, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}, setTargetAtTime: () => {} });
  const node = () => { log.nodes++; return { type: '', buffer: null, loop: false, gain: param(), frequency: param(), Q: param(), playbackRate: param(), connect: <T>(to: T): T => to, start: (t = 0) => { log.starts.push(t); }, stop: () => {} }; };
  const ctx = {
    currentTime: 0, sampleRate: 8000, state: 'running', destination: {},
    createGain: node, createBiquadFilter: node, createBufferSource: node, createConvolver: node, createDynamicsCompressor: node,
    createOscillator: () => ({ ...node(), frequency: param(log.tones) }),
    createBuffer: (_: number, length: number) => { const d = new Float32Array(length); return { getChannelData: () => d }; },
    decodeAudioData: () => new Promise(() => {}),
    resume: async () => {}, suspend: async () => {},
  };
  return { ctx, log, make: () => ctx as unknown as AudioContext };
}

/** Sounds woken, with what waking itself made forgotten. */
function woken(record?: typeof createRecordings) {
  const p = pretend(), sounds = createSounds(p.make, record);
  sounds.wake(); p.log.nodes = 0; p.log.tones.length = 0; p.log.starts.length = 0;
  return { ...p, sounds };
}
/** Sounds whose recordings are all "here": what was asked of them, and when. */
function listening() {
  const asked: { name: string; t: number; volume: number }[] = [];
  const recordings: Recordings = { play: (name, t, volume) => { asked.push({ name, t, volume }); return true; } };
  return { ...woken(() => recordings), asked, names: () => asked.map(a => a.name) };
}

const ear = { x: 20, y: 20 };
const event = (t: GameEvent['t'], kind: UnitKind, more: Partial<GameEvent> = {}): GameEvent => ({ t, kind, at: { ...ear }, player: 1, ...more });
const NEW: Sound[] = ['bow', 'thunk', 'launch', 'ram', 'grunt', 'cry', 'neigh', 'wreck', 'shout', 'hoof', 'step', 'creak', 'fire', 'attackCall', 'retreatCall'];

describe('the sounds of a battle', () => {
  it('give the ram a blow of its own, deep even before the recordings arrive', () => {
    const { sounds, log } = woken();
    sounds.hear([event('hit', 'ram')], 0, ear);
    expect(log.starts.length).toBeGreaterThan(0);
    expect(Math.min(...log.tones)).toBeLessThan(200);
    const heard = listening();
    heard.sounds.hear([event('hit', 'ram')], 0, ear);
    expect(heard.names()).toEqual(['ram']);
  });

  it('let an arrow be heard landing when it gets there', () => {
    const { sounds, log } = woken();
    sounds.hear([event('shot', 'archer', { to: { x: ear.x + 13, y: ear.y } })], 0, ear);
    expect(log.starts).toEqual([0, 1]);
    const heard = listening();
    heard.sounds.hear([event('shot', 'archer', { to: { x: ear.x + 13, y: ear.y } })], 0, ear);
    expect(heard.asked.map(a => [a.name, a.t])).toEqual([['bow', 0], ['thunk', 1]]);
    expect(heard.asked[1].volume).toBeCloseTo(0.4);
  });

  it('drop a catapult stone after its flight, however far it goes', () => {
    const heard = listening();
    heard.sounds.hear([event('shot', 'catapult', { to: { x: ear.x + 4.5, y: ear.y } })], 0, ear);
    expect(heard.asked.map(a => [a.name, a.t])).toEqual([['launch', 0], ['thud', 0.5]]);
  });

  it('let ten fall at once with one cry and no more than seven sounds', () => {
    const { sounds, log } = woken();
    sounds.hear(Array.from({ length: 10 }, () => event('death', 'spearman')), 0, ear);
    expect(log.starts.length).toBeGreaterThan(0);
    expect(log.starts.length).toBeLessThanOrEqual(7);
    const heard = listening();
    heard.sounds.hear(Array.from({ length: 10 }, () => event('death', 'spearman')), 0, ear);
    expect(heard.names().filter(n => n === 'cry')).toHaveLength(1);
  });

  it('give a rider a cry and a neigh, and an engine only its wreck', () => {
    const rider = listening();
    rider.sounds.hear([event('death', 'knight')], 0, ear);
    expect(rider.names()).toEqual(['thud', 'fall', 'cry', 'neigh']);
    const engine = listening();
    engine.sounds.hear([event('death', 'catapult')], 0, ear);
    expect(engine.names()).toEqual(['wreck']);
  });

  it('keep voices for what is near, and not too many of them', () => {
    const far = listening();
    far.sounds.hear([event('death', 'knight', { at: { x: ear.x + 12, y: ear.y } }), event('hit', 'spearman', { at: { x: ear.x + 12, y: ear.y } })], 0, ear);
    expect(far.names()).not.toContain('cry');
    expect(far.names()).not.toContain('neigh');
    expect(far.names()).not.toContain('grunt');
    const near = listening();
    for (let i = 0; i < 8; i++) { near.ctx.currentTime = i * 0.2; near.sounds.hear([event('hit', 'spearman')], 0, ear); }
    expect(near.names().filter(n => n === 'hit')).toHaveLength(8);
    expect(near.asked.filter(a => a.name === 'grunt').map(a => a.t)).toEqual([0, expect.closeTo(0.8)]);
  });

  it('make nothing before the first touch or when turned off', () => {
    const before = pretend(), quiet = createSounds(before.make);
    for (const s of NEW) quiet.play(s);
    expect(before.log.nodes).toBe(0);
    const { sounds, log } = woken();
    sounds.turn(false);
    for (const s of NEW) sounds.play(s);
    expect(log.nodes).toBe(0);
  });

  it('play every new sound or stay silent while the recordings are not here', () => {
    const { sounds, ctx, log } = woken();
    const standing: Sound[] = ['bow', 'thunk', 'launch', 'ram', 'attackCall', 'retreatCall'];
    for (const s of NEW) {
      ctx.currentTime += 1; log.starts.length = 0;
      sounds.play(s);
      expect(log.starts.length > 0, s).toBe(standing.includes(s));
    }
  });

  it('let the horns and the alarm through when every voice is taken', () => {
    const { sounds, log } = woken();
    for (const s of ['tap', 'order', 'hit', 'bow', 'ram', 'chop', 'pick'] as const) sounds.play(s);
    const full = log.starts.length;
    sounds.play('hammer');
    expect(log.starts.length).toBe(full);
    for (const s of ['attackCall', 'retreatCall', 'alarm'] as const) { const n = log.starts.length; sounds.play(s); expect(log.starts.length, s).toBeGreaterThan(n); }
  });

  it('do not let the horns take a voice from the blows', () => {
    const { sounds, log } = woken();
    for (const s of ['attackCall', 'retreatCall', 'alarm', 'tap', 'order', 'hit', 'bow', 'ram', 'chop'] as const) sounds.play(s);
    const n = log.starts.length;
    sounds.play('pick');
    expect(log.starts.length).toBeGreaterThan(n);
  });

  it('count a sound still to come when it starts, not when it is asked for', () => {
    const { sounds, log } = woken();
    for (const s of ['tap', 'order', 'hit', 'bow', 'ram', 'chop', 'pick'] as const) sounds.play(s, 1, 1);
    const n = log.starts.length;
    sounds.play('hammer');
    expect(log.starts.length).toBeGreaterThan(n);
  });
});

describe('a recording that is not on the sheet', () => {
  it('answers false', () => {
    expect(createRecordings(pretend().make()).play('no such thing', 0, 1, {} as AudioNode)).toBe(false);
  });
});
