import feel from '../../../data/sound_feel.json';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRecordings, type Recordings } from '../../../src/client/recordings';
import { createSounds, type Sound } from '../../../src/client/sound';
import { balance, TICK } from '../../../src/sim/balance';
import type { Building, BuildingKind, GameEvent, Unit, UnitKind } from '../../../src/sim/types';
import type { PlayerView } from '../../../src/sim/vision';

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
const nobody = { tick: 0, units: [], me: { id: 0 } } as unknown as PlayerView;
const event = (t: GameEvent['t'], kind: UnitKind, more: Partial<GameEvent> = {}): GameEvent => ({ t, kind, at: { ...ear }, player: 1, ...more });
const NEW: Sound[] = ['bow', 'thunk', 'launch', 'ram', 'grunt', 'cry', 'neigh', 'wreck', 'shout', 'hoof', 'step', 'creak', 'fire', 'attackCall', 'retreatCall', 'warCry', 'answerFoot', 'answerBow', 'answerHorse', 'answerSiege'];

describe('the sounds of a battle', () => {
  it('give the ram a blow of its own, deep even before the recordings arrive', () => {
    const { sounds, log } = woken();
    sounds.hear([event('hit', 'ram')], 0, ear, nobody);
    expect(log.starts.length).toBeGreaterThan(0);
    expect(Math.min(...log.tones)).toBeLessThan(200);
    const heard = listening();
    heard.sounds.hear([event('hit', 'ram')], 0, ear, nobody);
    expect(heard.names()).toEqual(['ram']);
  });

  it('let an arrow be heard landing when it gets there', () => {
    const { sounds, log } = woken();
    sounds.hear([event('shot', 'archer', { to: { x: ear.x + 13, y: ear.y } })], 0, ear, nobody);
    expect(log.starts).toEqual([0, 1]);
    const heard = listening();
    heard.sounds.hear([event('shot', 'archer', { to: { x: ear.x + 13, y: ear.y } })], 0, ear, nobody);
    expect(heard.asked.map(a => [a.name, a.t])).toEqual([['bow', 0], ['thunk', 1]]);
    expect(heard.asked[1].volume).toBeCloseTo(0.4);
  });

  it('drop a catapult stone after its flight, however far it goes', () => {
    const heard = listening();
    heard.sounds.hear([event('shot', 'catapult', { to: { x: ear.x + 4.5, y: ear.y } })], 0, ear, nobody);
    expect(heard.asked.map(a => [a.name, a.t])).toEqual([['launch', 0], ['thud', 0.5]]);
  });

  it('let ten fall at once with one cry and no more than seven sounds', () => {
    const { sounds, log } = woken();
    sounds.hear(Array.from({ length: 10 }, () => event('death', 'spearman')), 0, ear, nobody);
    expect(log.starts.length).toBeGreaterThan(0);
    expect(log.starts.length).toBeLessThanOrEqual(7);
    const heard = listening();
    heard.sounds.hear(Array.from({ length: 10 }, () => event('death', 'spearman')), 0, ear, nobody);
    expect(heard.names().filter(n => n === 'cry')).toHaveLength(1);
  });

  it('give a rider a cry and a neigh, and an engine only its wreck', () => {
    const rider = listening();
    rider.sounds.hear([event('death', 'knight')], 0, ear, nobody);
    expect(rider.names()).toEqual(['thud', 'fall', 'cry', 'neigh']);
    const engine = listening();
    engine.sounds.hear([event('death', 'catapult')], 0, ear, nobody);
    expect(engine.names()).toEqual(['planks', 'thud']);
  });

  it('keep voices for what is near, and not too many of them', () => {
    const far = listening();
    far.sounds.hear([event('death', 'knight', { at: { x: ear.x + 12, y: ear.y } }), event('hit', 'spearman', { at: { x: ear.x + 12, y: ear.y } })], 0, ear, nobody);
    expect(far.names()).not.toContain('cry');
    expect(far.names()).not.toContain('neigh');
    expect(far.names()).not.toContain('grunt');
    const near = listening();
    for (let i = 0; i < 8; i++) { near.ctx.currentTime = i * 0.2; near.sounds.hear([event('hit', 'spearman')], 0, ear, nobody); }
    expect(near.names().filter(n => n === 'hit')).toHaveLength(8);
    expect(near.asked.filter(a => a.name === 'grunt').map(a => a.t)).toEqual([0, expect.closeTo(0.8)]);
  });

  it('keep a villager quiet as it fights, and leave the next grunt to a soldier', () => {
    const heard = listening();
    heard.sounds.hear([event('hit', 'villager')], 0, ear, nobody);
    expect(heard.names()).toEqual(['hit']);
    heard.ctx.currentTime = 1;
    heard.sounds.hear([event('hit', 'spearman')], 0, ear, nobody);
    expect(heard.names()).toContain('grunt');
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

  it('let the war cry through when every voice is taken', () => {
    const heard = listening();
    for (const s of ['tap', 'order', 'hit', 'bow', 'ram', 'chop', 'pick', 'shout'] as const) heard.sounds.play(s);
    expect(heard.names()).toContain('shout');
  });

  it('give no voice, nor any wait, to a sound that made none', () => {
    const asked: string[] = [];
    const recordings: Recordings = { play: name => { asked.push(name); return name !== 'neigh'; } };
    const { sounds } = woken(() => recordings);
    for (const s of ['tap', 'order', 'hit', 'bow', 'ram', 'chop', 'neigh', 'neigh', 'pick'] as const) sounds.play(s);
    expect(asked.filter(n => n === 'neigh')).toHaveLength(2);
    expect(asked).toContain('pick');
  });

  it('count a sound still to come when it starts, not when it is asked for', () => {
    const { sounds, log } = woken();
    for (const s of ['tap', 'order', 'hit', 'bow', 'ram', 'chop', 'pick'] as const) sounds.play(s, 1, 1);
    const n = log.starts.length;
    sounds.play('hammer');
    expect(log.starts.length).toBeGreaterThan(n);
  });
});

type Army = { kind: UnitKind; walks: boolean }[];
const unit = (id: number, kind: UnitKind, x: number): Unit => ({ id, kind, pos: { x, y: ear.y }, owner: 0, order: { t: 'idle' } }) as unknown as Unit;
const building = (kind: BuildingKind, share: number, away = 5, more: object = {}): Building => {
  const { size, hp } = balance.buildings[kind];
  return { id: 100, kind, at: { x: ear.x + away - size / 2, y: ear.y - size / 2 }, hp: hp * share, progress: 1, ...more } as unknown as Building;
};
const view = (tick: number, units: Unit[], buildings: Building[] = [], result: object | null = null): PlayerView =>
  ({ tick, theme: 'meadow', result, units, buildings, nodes: [] }) as unknown as PlayerView;

/** Two seconds of frames with the match going on: `army` side by side by the ear, those that walk doing so. */
function watch(army: Army, buildings: Building[] = [], result: object | null = null) {
  const heard = listening();
  for (let frame = 0; frame < 120; frame++) {
    const tick = Math.floor(frame / 60 / TICK);
    heard.ctx.currentTime = frame / 60;
    heard.sounds.live(view(tick, army.map((a, i) => unit(i + 1, a.kind, ear.x + (a.walks ? tick * TICK : 0))), buildings, result), ear, 1 / 60);
  }
  const of = (name: string) => heard.asked.filter(a => a.name === name);
  return { ...heard, of };
}
const walking = (kind: UnitKind, n: number): Army => Array.from({ length: n }, () => ({ kind, walks: true }));

describe('an army on the move', () => {
  it('is heard marching when three walk together, not two', () => {
    const steps = watch(walking('spearman', 3)).of('step').length;
    expect(steps).toBeGreaterThanOrEqual(5);
    expect(steps).toBeLessThanOrEqual(8);
    expect(watch(walking('spearman', 2)).of('step')).toEqual([]);
  });

  it('has hoofs under a rider and a creak under an engine, only while they move', () => {
    expect(watch(walking('knight', 1)).of('hoof').length).toBeGreaterThan(0);
    expect(watch(walking('ram', 1)).of('creak').length).toBeGreaterThan(0);
    expect(watch([{ kind: 'knight', walks: false }]).of('hoof')).toEqual([]);
  });

  it('is not heard once the match is decided and everyone is frozen mid step', () => {
    expect(watch(walking('knight', 3), [], { winners: [0] }).of('hoof')).toEqual([]);
  });

  it('is not heard when the match stops advancing, as with a lost connection', () => {
    const heard = watch(walking('knight', 3)), last = Math.floor(119 / 60 / TICK);
    const frozen = view(last, [1, 2, 3].map(id => unit(id, 'knight', ear.x + last * TICK)));
    const frames = (from: number, to: number) => { for (let frame = from; frame < to; frame++) { heard.ctx.currentTime = frame / 60; heard.sounds.live(frozen, ear, 1 / 60); } };
    frames(120, 180);
    const n = heard.of('hoof').length;
    frames(180, 300);
    expect(heard.of('hoof').length).toBe(n);
  });

  it('does not take the places of the last match for movement in a new one', () => {
    const heard = listening(), at = (tick: number, x: number) => view(tick, [unit(1, 'knight', x)]);
    heard.sounds.live(at(900, ear.x - 3), ear, 1 / 60);
    heard.sounds.live(at(0, ear.x), ear, 1 / 60);
    expect(heard.names()).not.toContain('hoof');
  });

  it('comes back with no burst after the page was away', () => {
    const heard = listening(), at = (tick: number) => view(tick, [0, 1, 2].map(i => unit(i + 1, 'spearman', ear.x + i * 0.1 + tick * TICK)));
    const steps = () => heard.names().filter(n => n === 'step').length;
    heard.sounds.live(at(0), ear, 1 / 60);
    heard.sounds.live(at(1), ear, 1 / 60);
    expect(steps()).toBe(1);
    heard.ctx.currentTime = 600;
    heard.sounds.live(at(30), ear, 600);
    expect(steps()).toBe(1); // the time away counts as one long frame at most
  });
});

describe('a burning building', () => {
  it('crackles when it is about to fall and near, softer the farther it is', () => {
    const close = watch([], [building('house', 0.3, 2)]).of('fire'), farther = watch([], [building('house', 0.3, 5)]).of('fire');
    expect(farther.length).toBeGreaterThan(0);
    expect(close[0].volume).toBeGreaterThan(farther[0].volume);
  });

  it('crackles faster with more of them', () => {
    const one = [building('house', 0.3)], three = [...one, ...one, ...one];
    expect(watch([], three).of('fire').length).toBeGreaterThan(watch([], one).of('fire').length);
  });

  it('is silent when barely hurt, far off, unfinished, remembered or a farm', () => {
    for (const b of [building('house', 0.4), building('house', 0.3, 30), building('house', 0.3, 5, { progress: 0.5 }), building('house', 0.3, 5, { stale: true }), building('farm', 0.3)])
      expect(watch([], [b]).of('fire')).toEqual([]);
  });
});

describe('the horns of the army orders', () => {
  const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
  /** The notes made in code for a call: each has two voices, the first on the note itself. */
  const notes = (call: Sound) => { const { sounds, log } = woken(); sounds.play(call); return log.tones.filter((_, i) => i % 2 === 0); };
  it('climb three notes to attack and fall two to retreat', () => {
    // The calls are written as the recorded horn's notes; what stands in for it sounds an octave above them.
    const up = notes('attackCall'), down = notes('retreatCall');
    expect(up.map(Math.round)).toEqual(feel.calls.attack.map(m => Math.round(hz(m + 12))));
    expect(down.map(Math.round)).toEqual(feel.calls.retreat.map(m => Math.round(hz(m + 12))));
    expect(up).toEqual([...up].sort((a, b) => a - b));
    expect(down).toEqual([...down].sort((a, b) => b - a));
  });

  it('hold the last note longer, and roll the drum under the attack only', () => {
    const asked: [string, number, number | undefined][] = [];
    const recordings: Recordings = { play: (name, t, _v, _to, how) => { asked.push([name, t, how?.time]); return true; } };
    const { sounds, ctx } = woken(() => recordings);
    sounds.play('attackCall');
    expect(asked).toEqual([['horn', 0, 0.2], ['horn', 0.2, 0.2], ['horn', 0.4, 0.35], ['drum', 0, undefined], ['drum', 0.2, undefined], ['drum', 0.4, undefined]]);
    asked.length = 0; ctx.currentTime = 1;
    sounds.play('retreatCall');
    expect(asked).toEqual([['horn', 1, 0.2], ['horn', 1.2, 0.6]]);
  });
});

describe('the army\'s shout when the war cry is given', () => {
  const cry = (player: number, at = ear): GameEvent => ({ t: 'cry', player, at: { ...at } });
  const shouts = (h: ReturnType<typeof listening>) => h.names().filter(n => n === 'shout').length;
  it('is many voices over a drum, at once', () => {
    const heard = listening(); heard.sounds.play('warCry');
    expect(shouts(heard)).toBe(1 + feel.war_cry.more.length); expect(heard.names()).toContain('drum'); expect(heard.asked[0].t).toBe(0);
  });
  it('is not heard a second time when the match tells of our own', () => {
    const heard = listening(); heard.sounds.play('warCry'); const n = shouts(heard);
    heard.ctx.currentTime = 0.3; heard.sounds.hear([cry(0)], 0, ear, nobody); expect(shouts(heard)).toBe(n);
  });
  it('is heard from another\'s army where it is, and not from too far', () => {
    const near = listening(); near.sounds.hear([cry(1)], 0, ear, nobody); expect(shouts(near)).toBeGreaterThan(0);
    const far = listening(); far.sounds.hear([cry(1, { x: 60, y: 60 })], 0, ear, nobody); expect(shouts(far)).toBe(0);
  });
});

describe('the war cry', () => {
  const ours = { id: 7, owner: 0, kind: 'spearman', pos: { ...ear }, order: { t: 'attackMove', to: ear } } as unknown as Unit;
  const at = (tick: number) => ({ tick, units: [ours], me: { id: 0 } }) as unknown as PlayerView;
  const blow = event('hit', 'spearman', { entity: 7, player: 0 });
  const shouts = (h: ReturnType<typeof listening>) => h.names().filter(n => n === 'shout').length;
  const fight = (h: ReturnType<typeof listening>, now: number, tick: number) => { h.ctx.currentTime = now; h.sounds.hear([blow], 0, ear, at(tick)); };

  it('goes up when the attack meets the enemy, and not again five seconds on', () => {
    const heard = listening();
    fight(heard, 10, 100);
    expect(shouts(heard)).toBe(1);
    fight(heard, 15, 150);
    expect(shouts(heard)).toBe(1);
  });

  it('does not go up on top of the cry the player has just given', () => {
    const heard = listening(); heard.ctx.currentTime = 10; heard.sounds.play('warCry'); const n = shouts(heard);
    fight(heard, 10 + feel.war_cry.hush - 0.1, 100); expect(shouts(heard)).toBe(n);
  });

  it('gets a voice before the blows of a crowded moment', () => {
    const heard = listening();
    for (const s of ['tap', 'order', 'bow', 'ram', 'chop', 'pick'] as const) heard.sounds.play(s);
    heard.sounds.hear([blow], 0, ear, at(100));
    expect(shouts(heard)).toBe(1);
  });

  it('goes up at once in the next match, however soon it comes', () => {
    const heard = listening();
    fight(heard, 10, 900);
    heard.sounds.hear([], 0, ear, at(0));
    fight(heard, 11, 5);
    expect(shouts(heard)).toBe(2);
  });
});

describe('a recording that is not on the sheet', () => {
  it('answers false', () => {
    expect(createRecordings(pretend().make()).play('no such thing', 0, 1, {} as AudioNode)).toBe(false);
  });
});
