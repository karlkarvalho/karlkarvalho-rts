import { describe, expect, it } from 'vitest';
import { botOrders, newBot, type Plan } from '../../../src/bot/bot';
import { balance, TICK } from '../../../src/sim/balance';
import { checkCommand } from '../../../src/sim/commands';
import { popUsed, villagersOf } from '../../../src/sim/construction';
import { addBuilding, addUnit, maxHealth } from '../../../src/sim/map';
import { startGame, step } from '../../../src/sim/step';
import type { BuildingKind, Command, GameState, Unit, UnitKind } from '../../../src/sim/types';
import { updateVision, viewFor } from '../../../src/sim/vision';
import { arena, rich } from '../sim/helpers';

const PLANS: Plan[] = ['rush', 'fastCastle', 'boom'];

/** Plays two bots; `each` sees every step. */
function play(plans: [Plan, Plan], seed: number, seconds: number, each: (s: GameState, orders: { player: number; command: Command }[]) => void): GameState {
  const s = startGame({ seed, players: [{ team: 0, bot: true }, { team: 1, bot: true }] });
  const bots = new Map(plans.map((p, i) => [i, newBot(p, seed + i)]));
  for (let i = 0; i < seconds / TICK && !s.result; i++) { const o = botOrders(s, bots); each(s, o); step(s, o); }
  return s;
}
const owns = (s: GameState, k: BuildingKind): boolean => [...s.buildings.values()].some(b => b.owner === 0 && b.kind === k && b.progress >= 1);

describe('a plan', () => {
  it.each(PLANS)('%s has a barracks by 2 minutes, Feudal by 5, and room to grow', plan => {
    let barracks = Infinity, feudal = Infinity, crowded = 0;
    play([plan, plan], 3, 300, s => {
      const t = s.tick * TICK;
      if (barracks === Infinity && owns(s, 'barracks')) barracks = t;
      if (feudal === Infinity && s.players[0].age >= 1) feudal = t;
      if (s.tick % 10 === 0) { const v = viewFor(s, 0); if (v.pop >= v.popCap && v.popCap < balance.popMax) crowded++; }
    });
    expect(barracks).toBeLessThanOrEqual(120);
    expect(feudal).toBeLessThanOrEqual(300);
    expect(crowded).toBeLessThan(90);
  });
});

describe('training', () => {
  it.each([['knight', 'spearman'], ['spearman', 'archer'], ['archer', 'knight']] as [UnitKind, UnitKind][])('answers %s with %s', (seen, answer) => {
    // A town with nothing left to want but soldiers.
    const s = arena({ keepBases: true }); s.players[0].age = 2; s.players[0].upgrades = ['attack', 'health', 'gather1', 'gather2'];
    const home = s.players[0].base;
    (['barracks', 'range', 'stable', 'smith', 'workshop'] as const).forEach((k, i) => addBuilding(s, 0, k, { x: 2 + i * 4, y: 26 }));
    for (let i = 0; i < 8; i++) addBuilding(s, 0, 'house', { x: 2 + i * 2, y: 32 });
    addBuilding(s, 0, 'tower', { x: 22, y: 6 }); addBuilding(s, 0, 'warehouse', { x: 26, y: 6 });
    for (let i = 0; i < 13; i++) addBuilding(s, 0, 'farm', { x: 2 + (i % 7) * 4, y: 40 + Math.floor(i / 7) * 4 });
    for (let i = 0; i < 30; i++) addUnit(s, 0, 'villager', { x: home.x + 4, y: home.y });
    for (let i = 0; i < 6; i++) addUnit(s, 1, seen, { x: 26 + i, y: 26 });
    updateVision(s);
    const bot = newBot('boom', 1), trained: UnitKind[] = [];
    for (let i = 0; i < 40; i++) {
      s.players[0].res = { food: 600, wood: 600, gold: 250 };
      s.tick += 10;
      for (const c of bot.think(viewFor(s, 0))) if (c.t === 'train' && c.kind !== 'villager') trained.push(c.kind);
    }
    expect(trained.length).toBeGreaterThan(5);
    expect(trained.filter(k => k === answer).length / trained.length).toBeGreaterThan(0.5);
  });
});

describe('defence', () => {
  it('sends the army back at enemies beside the base, after 3 seconds and not before', () => {
    const s = arena({ keepBases: true }), home = s.players[0].base;
    const army = Array.from({ length: 5 }, (_, i) => addUnit(s, 0, 'spearman', { x: 40 + i, y: 40 }).id);
    const foes = Array.from({ length: 4 }, (_, i) => addUnit(s, 1, 'spearman', { x: home.x + 5, y: home.y + i }).id);
    updateVision(s);
    const bot = newBot('rush', 1), back: { at: number; c: Command }[] = [];
    for (let i = 0; i < 6; i++) { s.tick += 10; for (const c of bot.think(viewFor(s, 0))) if (c.t === 'attack') back.push({ at: i, c }); }
    expect(back[0].at).toBeGreaterThanOrEqual(3);
    const c = back[0].c;
    expect(c.t === 'attack' && foes.includes(c.target) && army.every(id => c.units.includes(id))).toBe(true);
  });
});

describe('an attack', () => {
  /** A town with an army at home, ready for its first wave. */
  function host(rams: number) {
    const s = arena({ keepBases: true }), home = s.players[0].base;
    const army = Array.from({ length: 10 + rams }, (_, i) => addUnit(s, 0, i < 10 ? 'spearman' : 'ram', { x: home.x + 4 + i % 4, y: home.y + 4 + Math.floor(i / 4) }));
    updateVision(s);
    return { s, army };
  }

  it('calls its army home with Retreat when most of an attack is lost', () => {
    const { s, army } = host(0), bot = newBot('rush', 1), think = (): Command[] => { s.tick += 10; return bot.think(viewFor(s, 0)); };
    expect(think().map(c => c.t)).toContain('move'); // the wave sets out: nothing to bring down, so it goes to where the enemy works
    for (const u of army.slice(3)) s.units.delete(u.id);
    const orders = think();
    expect(orders).toContainEqual({ t: 'retreat' });
    expect(orders.filter(c => c.t === 'move')).toEqual([]);
  });

  it('does not disturb a march by asking for the attack again', () => {
    const { s, army } = host(2), bots = new Map([[0, newBot('fastCastle', 1)]]);
    const marchOf = (u: Unit): number | null => u.order.t === 'march' ? u.order.march : null;
    let first: (number | null)[] = [], asked = 0;
    for (let i = 0; i < 30 / TICK; i++) {
      // A soldier fresh from training stands idle, so the bot asks for the attack again.
      if (i === 100) addUnit(s, 0, 'spearman', { x: s.players[0].base.x + 5, y: s.players[0].base.y + 5 });
      const o = botOrders(s, bots); asked += o.filter(x => x.command.t === 'attackNearest').length;
      step(s, o);
      if (i === 0) first = army.map(marchOf);
    }
    expect(asked).toBeGreaterThan(1);
    expect(first[0]).not.toBeNull();
    expect(army.map(marchOf)).toEqual(first);
  });
});

describe('a retreat', () => {
  type Given = Extract<Command, { t: 'move' | 'attack' | 'attackNearest' }>;
  /** A bot whose attack is all but lost, out past the middle of the map, one second after it has called the survivors home. */
  function beaten() {
    const s = arena({ keepBases: true }), home = s.players[0].base;
    const army = Array.from({ length: 20 }, (_, i) => addUnit(s, 0, 'spearman', { x: home.x + 4 + i % 5, y: home.y + 4 + Math.floor(i / 5) }));
    updateVision(s);
    const bots = new Map([[0, newBot('rush', 1)]]);
    /** Plays on, and gives back every order to the army. */
    const play = (seconds: number): Given[] => {
      const given: Given[] = [];
      for (let i = 0; i < Math.round(seconds / TICK); i++) {
        const o = botOrders(s, bots);
        for (const { command: c } of o) if (c.t === 'move' || c.t === 'attack' || c.t === 'attackNearest') given.push(c);
        step(s, o);
      }
      return given;
    };
    play(1); // the wave sets out
    // Far off to one side: more than twenty seconds from home, and out of reach of the enemy's arrows.
    const left = army.slice(0, 6), far = { x: s.size - 6, y: s.relic.at.y };
    for (const u of army.slice(6)) s.units.delete(u.id);
    left.forEach((u, i) => { u.pos = { x: far.x + i % 3, y: far.y + Math.floor(i / 3) }; });
    const called = s.tick * TICK; // when it calls them home
    play(1);
    expect(left.map(u => u.order.t)).toEqual(left.map(() => 'move'));
    return { s, home, left, called, play };
  }
  /** Plays until nobody is walking any more. */
  const arrive = (left: Unit[], play: (seconds: number) => Given[]): Given[] => {
    const given: Given[] = [];
    for (let i = 0; i < 120 && left.some(u => u.order.t === 'move'); i++) given.push(...play(1));
    return given;
  };

  it('is not undone while the army is still walking home', () => {
    const { s, left, play } = beaten();
    expect(play(20)).toEqual([]);
    expect(left.some(u => u.order.t === 'move')).toBe(true);
    expect(s.relic.owner).toBeNull();
  });

  it('once over, leaves the army to its usual orders: for the relic again', () => {
    const { s, left, play } = beaten();
    const given = [...arrive(left, play), ...play(2)];
    expect(given[0]).toMatchObject({ t: 'move', to: s.relic.at });
  });

  it('gives way to the defence of the base', () => {
    const { s, home, left, play } = beaten();
    const foes = Array.from({ length: 4 }, (_, i) => addUnit(s, 1, 'spearman', { x: home.x + 5, y: home.y + i }).id);
    const [first] = play(5);
    expect(first?.t === 'attack' && foes.includes(first.target) && left.every(u => first.units.includes(u.id))).toBe(true);
  });

  /** The same bot with its survivors home again, wounded, and `more` soldiers trained since beside them. */
  function wounded(more = 0, rams = 0) {
    const b = beaten(), { s, home, left, play } = b;
    const fresh = Array.from({ length: more + rams }, (_, i) => addUnit(s, 0, i < more ? 'spearman' : 'ram', { x: home.x + 4 + i % 5, y: home.y + 4 + Math.floor(i / 5) }));
    const army = [...left, ...fresh];
    /** Plays on with the whole army at this share of its health at every thought. */
    const at = (share: number, seconds: number): Given[] => {
      const given: Given[] = [];
      for (let i = 0; i < seconds; i++) { for (const u of army) u.hp = share * maxHealth(s.players[0], u.kind); given.push(...play(1)); }
      return given;
    };
    const walk = arrive(left, () => at(HURT, 1));
    return { ...b, army, at, walk };
  }
  const HURT = balance.bot.healed - 0.01, WELL = balance.bot.healed + 0.01;
  /** What would call a rested army out, how many soldiers it takes, and the order that answers it. */
  const calls: [string, number, number, (s: GameState) => Partial<Given>][] = [
    ['the relic', 0, 0, s => ({ t: 'move', to: s.relic.at })],
    ['a prize', 0, 0, s => {
      const { base } = s.players[0], id = s.nextId++;
      s.fortune.prizes.push({ id, kind: 'chest', at: { x: base.x + 12, y: base.y }, claim: null, left: 10_000 });
      return { t: 'move', prize: id };
    }],
    ['a new wave', 8, 1, () => ({ t: 'attackNearest' })],
  ];

  it.each(calls)('keeps a wounded army at home afterwards, whatever calls: %s', (_, more, rams, call) => {
    const { s, at, walk } = wounded(more, rams); call(s);
    expect([...walk, ...at(HURT, 20)]).toEqual([]);
  });

  it.each(calls)('lets the army out again once it is well again: %s', (_, more, rams, call) => {
    const { s, at } = wounded(more, rams), answer = call(s);
    expect(at(HURT, 10)).toEqual([]);
    expect(at(WELL, 2)[0]).toMatchObject(answer);
  });

  /** Whole seconds until the wait that began at `called` has lasted as long as it may. */
  const toGo = (s: GameState, called: number): number => Math.round(called + balance.bot.mendSeconds - s.tick * TICK);

  it.each(calls)('keeps an army that does not heal at home for so long and no longer: %s', (_, more, rams, call) => {
    const { s, called, at, walk } = wounded(more, rams), answer = call(s);
    expect(toGo(s, called)).toBeGreaterThan(5);
    expect([...walk, ...at(HURT, toGo(s, called))]).toEqual([]);
    expect(at(HURT, 1)[0]).toMatchObject(answer);
  });

  it('is waited on for so long and no longer beside a finished enemy building, where nobody heals', () => {
    const { s, home, army, called, play } = wounded();
    addBuilding(s, 1, 'house', { x: home.x + 9, y: home.y + 9 });
    for (const u of army) u.hp = 20;
    expect(play(toGo(s, called))).toEqual([]);
    expect(army.map(u => u.hp)).toEqual(army.map(() => 20));
    expect(play(1)[0]).toMatchObject({ t: 'move', to: s.relic.at });
  });

  it('is not waited on for longer because a defence called the army home again', () => {
    const { s, home, called, at } = wounded();
    const foes = Array.from({ length: 4 }, (_, i) => addUnit(s, 1, 'spearman', { x: home.x + 5, y: home.y + i }).id);
    expect(at(HURT, 5)[0]).toMatchObject({ t: 'attack' });
    for (const id of foes) s.units.delete(id);
    expect(toGo(s, called)).toBeGreaterThan(8); // time enough to be called home again
    expect(at(HURT, toGo(s, called))).toEqual([]);
    expect(at(HURT, 1)[0]).toMatchObject({ t: 'move', to: s.relic.at });
  });

  it('has a wait of its own, however long the one before it lasted', () => {
    const { s, army, called, at } = wounded(8, 1);
    expect(at(HURT, toGo(s, called) + 1)).toEqual([{ t: 'attackNearest' }]);
    for (const u of army.slice(5)) s.units.delete(u.id);
    expect(at(HURT, 20)).toEqual([]);
  });

  it('is not over for the wounded still on the way because the newly trained at home are well', () => {
    const { s, home, left, play } = beaten();
    for (let i = 0; i < 3; i++) addUnit(s, 0, 'spearman', { x: home.x + 4 + i, y: home.y + 4 });
    const hurt = (): void => { for (const u of left) u.hp = 0.5 * maxHealth(s.players[0], u.kind); };
    expect(arrive(left, n => { hurt(); return play(n); })).toEqual([]);
    hurt();
    expect(play(3)).toEqual([]);
  });

  it('does not keep the wounded from the defence of the base, and goes on after it', () => {
    const { s, home, army, at } = wounded();
    const foes = Array.from({ length: 4 }, (_, i) => addUnit(s, 1, 'spearman', { x: home.x + 5, y: home.y + i }).id);
    const [first] = at(HURT, 5);
    expect(first?.t === 'attack' && foes.includes(first.target) && army.every(u => first.units.includes(u.id))).toBe(true);
    for (const id of foes) s.units.delete(id);
    expect(at(HURT, 30)).toEqual([]);
    expect(at(WELL, 2)[0]).toMatchObject({ t: 'move', to: s.relic.at });
  });

  it('broken off by a defence, is walked to its end once the enemies are gone', () => {
    const { s, home, left, play } = beaten();
    // Trained meanwhile and well: they must not speak for the wounded still out there.
    for (let i = 0; i < 3; i++) addUnit(s, 0, 'spearman', { x: home.x + 4 + i, y: home.y + 4 });
    const foes = Array.from({ length: 4 }, (_, i) => addUnit(s, 1, 'spearman', { x: home.x + 5, y: home.y + i }).id);
    const hurt = (n: number): Given[] => { for (const u of left) u.hp = 0.5 * maxHealth(s.players[0], u.kind); return play(n); };
    for (let i = 0; i < 6 && left.some(u => u.order.t !== 'attack'); i++) hurt(1);
    expect(left.map(u => u.order.t)).toEqual(left.map(() => 'attack'));
    for (const id of foes) s.units.delete(id);
    const given: Given[] = [];
    for (let i = 0; i < 8; i++) given.push(...hurt(1));
    expect([...given, ...arrive(left, hurt), ...hurt(3)]).toEqual([]);
    expect(Math.max(...left.map(u => Math.hypot(u.pos.x - home.x, u.pos.y - home.y)))).toBeLessThan(14);
  });

  it('is not waited on for ever by an army that gave up short of where it heals', () => {
    const { s, left, play } = beaten();
    for (const u of left) { u.order = { t: 'idle' }; u.hp = 0.5 * maxHealth(s.players[0], u.kind); }
    expect(play(8)[0]).toMatchObject({ t: 'move', to: s.relic.at });
  });

  it('does not keep the wounded from striking late in the match', () => {
    const { s, at } = wounded(2, 1); // eight soldiers: too few for the next wave
    expect(at(HURT, 5)).toEqual([]);
    s.tick = Math.round((balance.bot.pressAfter + 1) / TICK);
    expect(at(HURT, 1)).toEqual([{ t: 'attackNearest' }]);
  });

  it('does not keep the wounded from striking with a full wave', () => {
    const { s, home, at } = wounded(8, 1);
    expect(at(HURT, 5)).toEqual([]);
    for (let i = 14; i < balance.bot.fullWave; i++) addUnit(s, 0, 'spearman', { x: home.x + 4 + i % 5, y: home.y + 6 }).hp = 1;
    expect(at(HURT, 1)).toEqual([{ t: 'attackNearest' }]);
  });

  it('is what keeps the wounded at home: without one they go for the relic', () => {
    const s = arena({ keepBases: true }), home = s.players[0].base;
    for (let i = 0; i < 6; i++) addUnit(s, 0, 'spearman', { x: home.x + 4 + i, y: home.y + 4 }).hp = 10;
    updateVision(s); s.tick += 10;
    expect(newBot('rush', 1).think(viewFor(s, 0))).toContainEqual(expect.objectContaining({ t: 'move', to: s.relic.at }));
  });
});

describe('the war cry', () => {
  /** Soldiers of both sides facing each other in the middle of nowhere, `gap` tiles apart, and more of its own at home. */
  function fight({ level = balance.bot.usual, own = 4, foes = 3, gap = 6, waiting = 0, kind = 'spearman' as UnitKind } = {}) {
    const s = arena({ keepBases: true }), me = s.players[0];
    for (let i = 0; i < own; i++) addUnit(s, 0, 'spearman', { x: 40, y: 30 + i });
    const enemy = Array.from({ length: foes }, (_, i) => addUnit(s, 1, kind, { x: 40 + gap, y: 30 + i }));
    for (let i = 0; i < waiting; i++) addUnit(s, 0, 'spearman', { x: me.base.x + 4 + i, y: me.base.y + 4 });
    updateVision(s);
    const bot = newBot('rush', 1, level);
    /** The seconds at which it cries, thinking on while nobody moves. */
    const cries = (seconds: number): number[] => {
      const at: number[] = [];
      for (let i = 0; i < seconds; i++) { s.tick += 10; if (bot.think(viewFor(s, 0)).some(c => c.t === 'warCry')) at.push(s.tick * TICK); }
      return at;
    };
    return { s, me, enemy, cries };
  }

  it('is given when four of its soldiers are among three enemies', () => {
    expect(fight().cries(6)).not.toEqual([]);
  });
  it('is not given with two enemies near, nor with the enemies ten tiles off', () => {
    expect(fight({ foes: 2 }).cries(10)).toEqual([]);
    expect(fight({ gap: 10 }).cries(10)).toEqual([]);
  });
  it('is not given over villagers', () => {
    expect(fight({ kind: 'villager' }).cries(10)).toEqual([]);
  });
  it('does not count the soldiers waiting at home', () => {
    expect(fight({ own: 3, waiting: 5 }).cries(10)).toEqual([]);
  });
  it('is not held back by the soldiers waiting at home', () => {
    expect(fight({ waiting: 12 }).cries(6)).not.toEqual([]);
  });
  it('is not asked for again while it recharges', () => {
    const { me, cries } = fight(); me.cry.ready = 30;
    expect(cries(10)).toEqual([]);
    me.cry.ready = 0;
    expect(cries(1)).toHaveLength(1);
  });
  it.each([0, 1])('is never given by the two gentlest (level %d)', level => {
    expect(fight({ level }).cries(30)).toEqual([]);
  });
  it('waits for the fight to be noticed', () => {
    // Level 2 notices after 4 seconds and thinks every other one: what it saw at 1 it knows at 5, and acts on at 6.
    expect(fight({ level: 2 }).cries(6)).toEqual([6]);
  });
  it('is not given over enemies gone from sight since they were noticed', () => {
    const { s, enemy, cries } = fight();
    expect(cries(3)).toEqual([]);
    for (const u of enemy) s.units.delete(u.id);
    expect(cries(3)).toEqual([]);
  });
  it('comes before what the town wants, for a bot of few orders', () => {
    const { s, cries } = fight({ level: 2 }); rich(s, 0);
    for (let i = 0; i < 12; i++) addUnit(s, 0, 'villager', { x: s.players[0].base.x + 4, y: s.players[0].base.y + i / 4 });
    expect(cries(6)).toEqual([6]);
  });
});

describe('orders', () => {
  it.each([1, 2, 3, 4, 5])('are never impossible or somebody else\'s, and never more than two a second (match %d)', seed => {
    let refused = 0, given = 0;
    const wrong: unknown[] = [];
    play([PLANS[seed % 3], PLANS[(seed + 1) % 3]], seed, 720, (s, orders) => {
      for (const p of [0, 1]) if (orders.filter(o => o.player === p).length > balance.bot.levels[balance.bot.usual].orders) wrong.push(orders);
      for (const o of orders) {
        const why = checkCommand(s, o.player, o.command);
        if (why === 'notYours' || why === 'invalid') wrong.push([why, o]);
        given++; if (why) refused++;
      }
    });
    expect(wrong).toEqual([]);
    expect(refused / given).toBeLessThan(0.1);
  }, 20000);

  it('keep room for rams when every place is taken, for nothing else brings a Town Centre down', () => {
    const s = arena({ keepBases: true }), me = s.players[0], at = (x: number, y: number) => ({ x: me.base.x + x, y: me.base.y + y }); me.age = 2; me.res = { food: 5000, wood: 5000, gold: 5000 };
    for (const [i, k] of (['barracks', 'range', 'stable', 'smith', 'workshop', 'warehouse'] as const).entries()) addBuilding(s, 0, k, at(-14 + i * 5, 9));
    for (let i = 0; i < 9; i++) addBuilding(s, 0, 'house', at(-14 + i * 3, 15));
    for (let i = 0; i < balance.popMax; i++) addUnit(s, 0, i % 2 ? 'villager' : 'archer', at(3 + i % 10, 3 + Math.floor(i / 10)));
    const bots = new Map([[0, newBot('rush', 1)]]); let rams = 0;
    // One soldier falls every other second, as in a war that goes nowhere.
    for (let i = 0; i < 600; i++) { if (i % 20 === 0) { const u = [...s.units.values()].find(x => x.owner === 0 && x.kind === 'archer'); if (u && i < 200) s.units.delete(u.id); } step(s, botOrders(s, bots)); rams = Math.max(rams, [...s.units.values()].filter(u => u.kind === 'ram').length); }
    expect(rams).toBeGreaterThanOrEqual(2);
  });
  it('sell what piles up for gold once the mines are spent', () => {
    const s = arena({ keepBases: true }), me = s.players[0]; me.age = 1; me.res = { food: 2000, wood: 900, gold: 10 }; addBuilding(s, 0, 'warehouse', { x: me.base.x + 5, y: me.base.y + 5 }); addUnit(s, 0, 'villager', { x: me.base.x + 4, y: me.base.y + 4 });
    const bots = new Map([[0, newBot('boom', 1)]]), sold: Command[] = [];
    for (let i = 0; i < 100; i++) { const o = botOrders(s, bots); sold.push(...o.map(x => x.command).filter(c => c.t === 'trade')); step(s, o); }
    expect(sold[0]).toEqual({ t: 'trade', give: 'food' }); expect(sold.length).toBeGreaterThan(2);
  });
  it.each(PLANS)('never ask for more villagers than there can be, and fill the places past fifty: %s', plan => {
    let most = 0, villagers = 0, wrong = 0;
    play([plan, plan], 5, 1200, (s, o) => {
      if (s.tick % 10) return;
      for (const p of [0, 1]) { most = Math.max(most, popUsed(s, p)); const n = villagersOf(s, p); villagers = Math.max(villagers, n); if (n >= balance.villagersMax && o.some(x => x.player === p && x.command.t === 'train' && x.command.kind === 'villager')) wrong++; }
    });
    console.log(plan, most, villagers); expect(wrong).toBe(0); expect(villagers).toBeLessThanOrEqual(balance.villagersMax); expect(most).toBeGreaterThan(50);
  }, 60_000);
  it('move on to the last age in a long match, even giving one order at a time with few soldiers left', () => {
    const s = arena({ keepBases: true }), me = s.players[0], at = (x: number, y: number) => ({ x: me.base.x + x, y: me.base.y + y }); me.age = 1; me.res = { food: 5000, wood: 5000, gold: 3000 }; s.tick = Math.round((balance.bot.growAfter + 10) / TICK);
    for (const [i, k] of (['barracks', 'range', 'stable', 'smith', 'warehouse', 'house', 'house', 'house', 'house'] as const).entries()) addBuilding(s, 0, k, at(-14 + (i % 6) * 5, 9 + Math.floor(i / 6) * 5));
    for (let i = 0; i < 20; i++) addUnit(s, 0, 'villager', at(3 + i % 10, 3 + Math.floor(i / 10)));
    const bots = new Map([[0, newBot('rush', 1, 0)]]);
    // No soldier ever lives long enough for there to be a first wave.
    for (let i = 0; i < 1800; i++) { for (const u of [...s.units.values()]) if (u.owner === 0 && u.kind !== 'villager') s.units.delete(u.id); step(s, botOrders(s, bots)); }
    expect(me.age === 2 || me.ageLeft !== null).toBe(true);
  });
  it('are the same again for the same seed', () => {
    const log = (): string => { const out: unknown[] = []; play(['rush', 'boom'], 7, 200, (s, o) => { if (o.length) out.push(s.tick, o); }); return JSON.stringify(out); };
    expect(log()).toBe(log());
  });
});
