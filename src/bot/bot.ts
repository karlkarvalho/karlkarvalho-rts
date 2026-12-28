// The computer's player. It is given what a person would be given, a PlayerView,
// and answers with the same orders, so it cannot cheat. Once a second it goes down
// a list of wants; one it cannot pay for yet keeps its price aside.

import { balance, TICK } from '../sim/balance';
import { kindFor, roleOf } from '../sim/civs';
import { gapTo } from '../sim/economy';
import { maxHealth } from '../sim/map';
import { makeRng } from '../sim/rng';
import type { Building, BuildingKind, Command, Cost, GameState, PlayerId, Priority, Unit, UnitKind, Vec } from '../sim/types';
import { RESOURCES } from '../sim/types';
import { type PlayerView, viewFor } from '../sim/vision';

/** The ways a bot can play: strike early, reach siege early, or grow large first. */
export type Plan = 'rush' | 'fastCastle' | 'boom';
/** Every plan, to pick from. */
export const PLANS: readonly Plan[] = ['rush', 'fastCastle', 'boom'];

/** One computer player. */
export interface Bot { readonly plan: Plan; think(v: PlayerView): Command[] }

const HOME_RADIUS = 13; // enemies this near a building of ours are a threat
const REFRESH = 6; // seconds before the same army order is given again
const BEATS: Partial<Record<UnitKind, UnitKind>> = { knight: 'spearman', spearman: 'archer', archer: 'knight' };
const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (b: Pick<Building, 'kind' | 'at'>): Vec => { const h = balance.buildings[b.kind].size / 2; return { x: b.at.x + h, y: b.at.y + h }; };

/** The orders of every bot in a match, once a second; none in between. */
export function botOrders(s: GameState, bots: ReadonlyMap<PlayerId, Bot>): { player: PlayerId; command: Command }[] {
  if (s.result || s.tick % Math.round(1 / TICK) !== 0) return [];
  const out: { player: PlayerId; command: Command }[] = [];
  for (const [player, bot] of bots) if (s.players[player].alive) for (const command of bot.think(viewFor(s, player))) out.push({ player, command });
  return out;
}

/** Makes a bot; the same seed always plays the same way. `level` is how well: the lowest, for a first match, is slow and stays at home for a good while. */
export function newBot(plan: Plan, seed: number, level = balance.bot.usual): Bot {
  const rng = makeRng(seed), way = balance.bot.plans[plan], taste = makeRng(seed + 7919)() * 97;
  const memory: { t: number; foes: Unit[] }[] = [];
  /** Where it has just asked to build, and the places that were refused: it does not ask for those again. */
  let asked: Vec[] = []; const refused = new Set<string>(), named = (p: Vec): string => `${p.x},${p.y}`;
  let enemyArmy: Partial<Record<UnitKind, number>> = {};
  const { peace, orders: haste, every, reaction, moreFirstWave, moreVillagers, cry: cries } = balance.bot.levels[level];
  /** True from a Retreat until nobody walks it any more, or something more pressing comes up. */
  let retreating = false;
  /** True from a Retreat until the army at home is well again, has waited long enough, or strikes all the same: late in the match, or with a full wave. */
  let mending = false;
  /** When the retreat that began that rest was ordered. */
  let mendingSince = -Infinity;
  /** True when a defence has broken off that rest: the army has to come home again before its health is judged. */
  let scattered = false;
  let wave = way.firstWave + moreFirstWave, attacking = false, sent = 0, most = 0, prey: number | null = null, lastArmyOrder = -Infinity, lastPriority = -Infinity;

  /** Enemies as they stood when the bot could last have noticed them. */
  function notice(v: PlayerView, now: number): Unit[] {
    const foe = new Set(v.others.filter(o => o.team !== v.me.team).map(o => o.id));
    memory.push({ t: now, foes: v.units.filter(u => foe.has(u.owner)) });
    while (memory.length > 1 && memory[1].t <= now - reaction) memory.shift();
    if (memory[0].t > now - reaction) return [];
    const seen: Partial<Record<UnitKind, number>> = {};
    for (const u of memory[0].foes) { const k = roleOf(u.kind); if (BEATS[k]) seen[k] = (seen[k] ?? 0) + 1; }
    if (Object.keys(seen).length) enemyArmy = seen;
    return memory[0].foes;
  }

  function think(v: PlayerView): Command[] {
    const me = v.me, home = me.base, now = v.tick * TICK, out: Command[] = [];
    for (const p of asked.splice(0)) if (!v.buildings.some(b => b.at.x === p.x && b.at.y === p.y)) refused.add(named(p));
    const foes = notice(v, now);
    if (v.result || !me.alive || Math.round(now) % every) return out;
    const purse = { ...me.res };
    /** Orders something, or keeps its price aside until it can be paid. */
    const want = (cost: Cost, c: Command | null): boolean => {
      const ok = c !== null && RESOURCES.every(r => purse[r] >= (cost[r] ?? 0));
      for (const r of RESOURCES) purse[r] -= cost[r] ?? 0;
      if (ok) out.push(c);
      return ok;
    };

    const late = now > balance.bot.growAfter, fewer = late ? 0 : moreVillagers; // in a long match even the gentlest grow, or nobody could ever end it
    const mine = v.buildings.filter(b => b.owner === me.id), units = v.units.filter(u => u.owner === me.id);
    const all = (k: BuildingKind): number => mine.filter(b => b.kind === k).length;
    const done = (k: BuildingKind): Building[] => mine.filter(b => b.kind === k && b.progress >= 1);
    const coming = (k: UnitKind): number => mine.reduce((n, b) => n + b.queue.filter(q => roleOf(q.kind) === k).length, 0);
    const have = (k: UnitKind): number => units.filter(u => roleOf(u.kind) === k).length + coming(k);
    const army = units.filter(u => u.kind !== 'villager'), villagers = have('villager');
    const soldiers = have('spearman') + have('archer') + have('knight'), siege = have('ram') + have('catapult');
    most = Math.max(most, soldiers); // the early strike is made once: its losses do not hold the next age back

    // How many engines are wanted. Nothing else brings a Town Centre down, so with every place taken the next goes to one of them.
    const rams = Math.max(way.siege, soldiers >= 8 ? 3 : 0);

    const inView = new Set(v.units.map(u => u.id));
    if (cries && me.cry.ready <= 0 && inFight()) out.push({ t: 'warCry' });
    command(army, mine);

    // With the mines spent, what piles up is sold for the gold that knights and rams take.
    const { trade, bot: { trade: habit } } = balance, spare = me.res.food > me.res.wood ? 'food' : 'wood';
    if (me.age >= trade.age && me.res.gold < habit.goldUnder && me.res[spare] >= habit.keep + trade.give && done(trade.at).length) { out.push({ t: 'trade', give: spare }); purse[spare] -= trade.give; }

    // A house before there is no room, more than one at a time later on.
    const building = mine.filter(b => b.progress < 1), room = v.popCap + building.filter(b => b.kind === 'house').length * balance.buildings.house.pop!;
    if (room < balance.popMax && room - v.pop <= (v.pop < 20 ? 3 : 6)) build('house');

    // In Feudal the first want is a second kind of soldier: spearmen alone are easily answered.
    if (me.age >= 1 && !all('range') && !all('stable')) build(choice() === 'knight' ? 'stable' : 'range');
    // Striking early means soldiers first, once there are hands enough to pay for them. Not in a long match: whoever gives one order at a time would never get to the rams that end it.
    if (plan === 'rush' && !late && villagers >= 11 && (me.age === 0 ? most < way.soldiersBeforeFeudal : soldiers < way.firstWave)) recruit();
    if (villagers < Math.min(balance.villagersMax, way.villagers[me.age] + fewer) && me.ageLeft === null && coming('villager') < 1 + (villagers > 12 ? 1 : 0)) train('villager');

    if (!all('barracks')) { if (villagers >= 7) build('barracks'); }

    // Farms take over as the bushes run out.
    const bushes = v.nodes.filter(n => n.kind === 'bush' && dist(n.at, home) < 14).reduce((n, x) => n + x.left, 0);
    const farms = all('farm'), farmers = Math.ceil(villagers * balance.gather.balanced.food);
    const fields = bushes > 500 ? 0 : bushes > 0 ? Math.ceil(farmers / 2) : farmers;
    if (farms < fields && building.filter(b => b.kind === 'farm').length < 2) want(balance.buildings.farm.cost, { t: 'buildFarm' });

    if (done('barracks').length && most < way.soldiersBeforeFeudal && me.age === 0) recruit();

    // Ages come before more soldiers, unless soldiers are what the plan is about.
    const next = me.age + 1, ready = me.age === 0
      ? done('barracks').length > 0 && villagers >= way.feudalAt && most >= way.soldiersBeforeFeudal
      : me.age === 1 && villagers >= way.castleAt && done('range').length + done('stable').length + done('smith').length >= balance.castleAgeBuildings;
    const threatened = foes.filter(f => f.kind !== 'villager' && dist(f.pos, home) < HOME_RADIUS).length >= 3;
    if (ready && next <= 2 && me.ageLeft === null && !threatened) want(balance.ages[next].cost, { t: 'advanceAge' });

    // Work near the woods and, once the home mine is spent, near the rich one.
    const drops = [...done('townCenter'), ...mine.filter(b => b.kind === 'warehouse')];
    const golden = v.nodes.some(n => n.kind === 'mine' && drops.some(d => dist(mid(d), n.at) < balance.gather.reach.mine));
    if (!golden && me.age >= 1) {
      const mines = v.nodes.filter(n => n.kind === 'mine').sort((a, b) => dist(a.at, home) - dist(b.at, home));
      if (mines[0] && !building.some(b => b.kind === 'warehouse')) build('warehouse', mines[0].at, 2.2);
    } else if (!all('warehouse') && villagers >= 11) {
      const trees = v.nodes.filter(n => n.kind === 'tree').sort((a, b) => dist(a.at, home) - dist(b.at, home));
      if (trees[8]) build('warehouse', trees[8].at, 1.5);
    }

    if (me.age >= 1) {
      const answer = choice();
      const first: BuildingKind = answer === 'knight' ? 'stable' : 'range', second: BuildingKind = first === 'range' ? 'stable' : 'range';
      if (!all(first)) build(first);
      else if (!all(second) && (plan !== 'rush' || soldiers >= 8)) build(second);
      else if (!all('smith') && (plan === 'boom' || soldiers >= 10)) build('smith');
      if (me.age === 2) {
        if (!all('workshop')) build('workshop');
        else if (done('workshop').length && siege < rams) train('ram');
      }
      if (villagers >= 16 && !all('tower') && plan === 'boom') build('tower');
      if (done('smith').length && soldiers >= 8) for (const up of ['attack', 'health'] as const) research(up);
    }
    if (done('warehouse').length && villagers >= 12) { research('gather1'); if (me.age === 2) research('gather2'); }

    const waiting = ready && me.ageLeft === null && next <= 2;
    if (me.age >= 1 || threatened) if (!waiting || threatened || soldiers < 6) for (let i = 0; i < 2; i++) recruit();

    // More of the same buildings when resources pile up.
    if (me.age >= 1 && me.res.wood > 500 && !building.length) {
      const k = balance.units[choice()].trainedAt;
      if (all(k) < 3) build(k);
    }
    if (now - lastPriority >= 15) {
      const p = priority();
      if (p !== me.priority) { lastPriority = now; out.push({ t: 'priority', value: p }); }
    }
    const said = out.slice(0, haste);
    asked = said.flatMap(c => c.t === 'build' ? [c.at] : []);
    return said;

    function train(kind: UnitKind): void {
      const u = balance.units[kindFor(me.civ, kind)];
      if (done(u.trainedAt).some(b => b.queue.length < balance.queueMax) && v.pop + u.pop <= v.popCap) want(u.cost, { t: 'train', kind });
    }

    /** What beats most of what the enemy was last seen with, or a mix. */
    function choice(): UnitKind {
      const [top] = (Object.entries(enemyArmy) as [UnitKind, number][]).sort((a, b) => b[1] - a[1]);
      if (top) return BEATS[top[0]]!;
      return plan === 'boom' ? 'knight' : 'archer';
    }
    function recruit(): void {
      const best = choice(), at = (k: UnitKind): boolean => done(balance.units[k].trainedAt).length > 0;
      const second: UnitKind = best === 'spearman' ? 'archer' : 'spearman';
      if (me.age >= 1 && !done('range').length && !done('stable').length && foes.length === 0) return;
      const queued = mine.filter(b => b.kind !== 'townCenter').reduce((n, b) => n + b.queue.length, 0);
      if (me.age === 2 && siege < rams && done('workshop').length && v.pop + balance.units.ram.pop >= balance.popMax && !threatened) return;
      if (queued >= 2 * mine.filter(b => ['barracks', 'range', 'stable'].includes(b.kind)).length) return;
      // One in four is of another kind, so one answer never beats the whole army.
      const pick = at(best) && !(have(best) > 3 * (have(second) + 1)) ? best : at(second) ? second : at(best) ? best : 'spearman';
      if (at(pick)) train(pick);
    }
    function research(up: 'attack' | 'health' | 'gather1' | 'gather2'): void {
      const x = balance.upgrades[up];
      if (me.age >= x.age && !me.upgrades.includes(up) && !me.researching.length) want(x.cost, { t: 'research', up });
    }
    function build(kind: BuildingKind, near: Vec = home, least = 7): void {
      const stats = balance.buildings[kind];
      if (building.length >= 3 || me.age < stats.age) return;
      const purseOk = RESOURCES.every(r => purse[r] >= (stats.cost[r] ?? 0)), at = purseOk ? spot(kind, near, least) : null;
      want(stats.cost, at && { t: 'build', kind, at });
    }
    /** A free place with a walkway round it, near a point but not on top of it. */
    function spot(kind: BuildingKind, near: Vec, least: number): Vec | null {
      const n = balance.buildings[kind].size, free = (x: number, y: number): boolean =>
        x >= 1 && y >= 1 && x + n < v.size && y + n < v.size
        && me.explored[y * v.size + x] === 1 && me.explored[(y + n - 1) * v.size + x + n - 1] === 1
        && !v.nodes.some(o => o.at.x >= x - 1 && o.at.x <= x + n && o.at.y >= y - 1 && o.at.y <= y + n)
        && !v.buildings.some(b => { const m = balance.buildings[b.kind].size; return b.at.x < x + n + 1 && b.at.x + m > x - 1 && b.at.y < y + n + 1 && b.at.y + m > y - 1; });
      let best: Vec | null = null, low = Infinity;
      for (let y = Math.floor(near.y) - 16; y <= near.y + 16; y++) for (let x = Math.floor(near.x) - 16; x <= near.x + 16; x++) {
        const d = dist({ x: x + n / 2, y: y + n / 2 }, near);
        if (d < least || d >= low || refused.has(named({ x, y })) || !free(x, y)) continue;
        const cost = d + rng() * 1.5;
        if (cost < low) { low = cost; best = { x, y }; }
      }
      return best;
    }

    /** What the villagers should favour: whatever the next buys are short of. */
    function priority(): Priority {
      if (villagers < 7) return 'food';
      const need = me.age === 0 ? { food: ready ? 400 : 220, wood: 200, gold: 0 }
        : { food: 400, wood: 330, gold: golden ? 300 : 0 };
      if (me.age === 1 && ready) { need.food = 550; if (golden) need.gold = 350; }
      const short = RESOURCES.map(r => ({ r, by: need[r] - me.res[r] })).sort((x, y) => y.by - x.by);
      return short[0].by > 60 && short[0].by - short[1].by > 40 ? short[0].r : 'balanced';
    }

    /** Whether enough of its soldiers have enough of the enemy's about them. Those waiting at home neither count nor weigh against it. */
    function inFight(): boolean {
      const { own, foes: least, within } = balance.bot.cry, near = (a: Unit, b: Unit): boolean => dist(a.pos, b.pos) <= within;
      const fierce = foes.filter(f => f.kind !== 'villager' && inView.has(f.id));
      return army.filter(u => fierce.some(f => near(u, f))).length >= own && fierce.filter(f => army.some(u => near(u, f))).length >= least;
    }
    /** Whether the soldiers where they heal at home are well enough on average; so too when there is none there to wait for. */
    function healed(own: Unit[], town: Building[]): boolean {
      const { at, radius } = balance.heal, homes = town.filter(b => b.progress >= 1 && at.includes(b.kind));
      const there = own.filter(u => homes.some(b => gapTo(u.pos, b) <= radius));
      return there.reduce((n, u) => n + u.hp / maxHealth(me, u.kind), 0) >= balance.bot.healed * there.length;
    }

    /** Where the army goes: home when home is in danger, else the relic, else the enemy. */
    function command(own: Unit[], town: Building[]): void {
      if (!own.length) { attacking = retreating = mending = false; return; }
      const ids = own.map(u => u.id);
      const threat = foes.filter(f => f.kind !== 'villager' && inView.has(f.id) && town.some(b => dist(mid(b), f.pos) < HOME_RADIUS));
      const again = now - lastArmyOrder >= REFRESH;
      const centre = { x: own.reduce((n, u) => n + u.pos.x, 0) / own.length, y: own.reduce((n, u) => n + u.pos.y, 0) / own.length };
      if (threat.length && (!attacking || threat.length >= 3)) {
        if (own.some(u => u.order.t === 'attack' && threat.some(f => u.order.t === 'attack' && f.id === u.order.target)) && !again) return;
        const near = [...threat].sort((a, b) => dist(a.pos, me.base) - dist(b.pos, me.base))[0];
        attacking = retreating = false; scattered = mending; lastArmyOrder = now;
        out.push({ t: 'attack', units: ids, target: near.id });
        return;
      }
      if (attacking && own.length < sent * 0.35) { fallBack(); return; }
      // A retreat is over once nobody walks it: home, or given up short of it, they stand idle. Only then is the army's health judged, or the newly trained at home would speak for the wounded on the way.
      if (retreating && !own.some(u => u.order.t === 'move')) retreating = false;
      if (mending && !retreating && !scattered && healed(own, town)) mending = false;
      // Something may be keeping them from healing: nobody waits for ever.
      if (now - mendingSince >= balance.bot.mendSeconds) mending = false;
      const fighters = own.filter(u => balance.units[u.kind].vsBuildings === undefined).length, engines = own.length - fighters;
      const late = now > balance.bot.pressAfter;
      if (!attacking && now >= peace && ((!mending && fighters >= wave && engines >= way.siege) || (late && fighters >= 8) || fighters >= balance.bot.fullWave)) {
        attacking = true; retreating = mending = false; sent = own.length; wave = Math.min(wave + way.waveStep, balance.bot.fullWave); lastArmyOrder = now;
        strike(own, ids, engines);
        return;
      }
      if (attacking) {
        const chased = prey === null ? undefined : v.units.find(u => u.id === prey);
        if (again && own.some(u => u.order.t === 'idle') || (prey !== null && (!chased || !outside(chased.pos)))) {
          lastArmyOrder = now; sent = Math.max(sent, own.length); strike(own, ids, engines);
        }
        return;
      }
      // Any other order would undo a retreat.
      if (retreating || !again) return;
      if (mending && scattered) { fallBack(); return; }
      const held = v.relic.owner !== null && (v.relic.owner === me.id || v.others.some(o => o.id === v.relic.owner && o.team === me.team));
      // A prize on the way is worth a walk; one by the enemy's walls is not, nor a fight against more soldiers than one's own.
      const others = foes.filter(f => f.kind !== 'villager').length;
      const lure = !mending && fighters >= 5 && fighters >= others && now >= peace ? v.fortune.prizes.filter(p => dist(p.at, me.base) < v.size * 0.62 && outside(p.at)).sort((a, b) => dist(a.at, centre) - dist(b.at, centre))[0] : undefined;
      if (lure) { lastArmyOrder = now; if (dist(centre, lure.at) > 1.5) out.push({ t: 'move', units: ids, to: { ...lure.at }, prize: lure.id }); return; }
      const goal = !mending && !held && fighters >= 5 && now >= peace ? v.relic.at : rally();
      if (dist(centre, goal) > 5) { lastArmyOrder = now; out.push({ t: 'move', units: ids, to: goal }); }
    }
    /** Calls the whole army home, to stay there until it is well or has waited long enough. */
    function fallBack(): void {
      if (!mending) mendingSince = now; // called home again after a defence, they go on with the same rest
      attacking = scattered = false; retreating = mending = true; lastArmyOrder = now;
      out.push({ t: 'retreat' });
    }
    /** With siege, at the enemy's base. Without it a Town Centre wins, so at the villagers and buildings out of its reach. */
    function strike(own: Unit[], all: number[], engines: number): void {
      prey = null;
      // Newcomers wait at home for the next wave instead of walking into the fight one by one.
      const away = own.filter(u => dist(u.pos, me.base) > 14).map(u => u.id), ids = away.length >= 3 ? away : all;
      // Of those about as near, each bot has its own first choice: or all would go for the same one.
      const far = (o: { id: PlayerId; base: Vec }): number => Math.round(dist(o.base, me.base) / 10) * 10 + (o.id * taste) % 1;
      const foe = v.others.filter(o => o.alive && o.team !== me.team).sort((a, b) => far(a) - far(b))[0];
      if (engines > 0 || !foe) { out.push({ t: 'attackNearest' }); return; }
      const lead = own[0].pos, close = (a: Vec, b: Vec): number => dist(a, lead) - dist(b, lead);
      const worker = v.units.filter(u => u.owner === foe.id && u.kind === 'villager' && outside(u.pos)).sort((a, b) => close(a.pos, b.pos))[0];
      const house = v.buildings.filter(b => b.owner === foe.id && !b.stale && b.kind !== 'farm' && outside(mid(b))).sort((a, b) => close(a.at, b.at))[0];
      if (worker) { prey = worker.id; out.push({ t: 'attack', units: ids, target: worker.id }); return; }
      if (house) { out.push({ t: 'attack', units: ids, target: house.id }); return; }
      const work = v.nodes.filter(n => outside(n.at)).sort((a, b) => dist(a.at, foe.base) - dist(b.at, foe.base))[0];
      out.push({ t: 'move', units: ids, to: work ? { x: work.at.x + 0.5, y: work.at.y + 0.5 } : v.relic.at });
    }
    /** Out of reach of every enemy Town Centre. */
    function outside(p: Vec): boolean {
      return v.others.every(o => o.team === me.team || !o.alive || dist(p, o.base) > balance.buildings.townCenter.range! + 2.5);
    }
    /** In front of the base, on the side of the middle of the map. */
    function rally(): Vec {
      const d = dist(me.base, v.relic.at) || 1;
      return { x: me.base.x + (v.relic.at.x - me.base.x) / d * 7, y: me.base.y + (v.relic.at.y - me.base.y) / d * 7 };
    }
  }

  return { plan, think };
}
