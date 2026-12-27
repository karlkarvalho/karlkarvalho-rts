import { describe, expect, it } from 'vitest';
import { botOrders, newBot, type Plan } from '../../../src/bot/bot';
import { balance, TICK } from '../../../src/sim/balance';
import { checkCommand } from '../../../src/sim/commands';
import { popUsed, villagersOf } from '../../../src/sim/construction';
import { addBuilding, addUnit } from '../../../src/sim/map';
import { startGame, step } from '../../../src/sim/step';
import type { BuildingKind, Command, GameState, Unit, UnitKind } from '../../../src/sim/types';
import { updateVision, viewFor } from '../../../src/sim/vision';
import { arena } from '../sim/helpers';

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
    play(1);
    expect(left.map(u => u.order.t)).toEqual(left.map(() => 'move'));
    return { s, home, left, play };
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
