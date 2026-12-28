# Curar em casa e Grito de guerra: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Units heal near their own Town Centre or Castle when no enemy is near, and a new "Grito" button gives the whole army 8 seconds of extra damage and speed with a 60 second recharge; the computer uses both.

**Architecture:** Two new pure rule modules, `src/sim/heal.ts` and `src/sim/warcry.ts`, called from the fixed step order in `src/sim/step.ts`. Healing keeps no memory (decided from positions each step). The war cry is two countdowns on `Player`, one new `Command`, one new `Reason`, one new `GameEvent`, and a `crying` flag on each of `PlayerView.others`. The bot reads only `PlayerView`. All numbers come from `data/game_balance.json`.

**Tech Stack:** TypeScript, Vitest (`npm run test:unit`), Playwright (`npm run test:e2e`), three.js client.

> **Executed 2026-12-27/28.** This plan is kept as the record of what was ordered. Where it and the built game differ, the design's note "Emendado depois de construído" is right: only finished enemy buildings stop healing; defending the base does not end the computer's wait, which lasts 60 seconds at most; the Grito button sits beside Recuar; the buttons test runs in landscape.

**Spec:** `docs/superpowers/specs/2026-12-27-cura-e-grito-de-guerra-design.md` (read it first; section numbers below refer to it).

## Global Constraints

- `src/sim/` and `src/bot/` stay pure and deterministic: no DOM, clock or `Math.random`. Iterate maps in their insertion order only.
- The client only sends `Command` and reads `PlayerView`; the server runs the same rules and trusts nothing from the client.
- Game numbers only in `data/game_balance.json` (snake_case), read through `balance` (camelCase). No literals for them in code or in the bot.
- `rules` goes from 6 to 7; `PROTOCOL` in `src/net/protocol.ts` goes from 7 to 8. Each exactly once, in the task named for it.
- Texts in `src/client/strings.ts`, in European Portuguese. Exact copy: button `Grito`; toast `Grito de guerra!`; refusal `Ainda a recarregar`; guide line `O Grito dá 8 segundos de força e velocidade às tuas tropas. Escolhe bem o momento: demora um minuto a voltar.`
- Buttons at least 44 px and clear of the screen's safe areas.
- In a match found by "Jogar" nothing may show that the opponent is the computer.
- Tests first. Visible changes get a screenshot in `production/qa/evidence/`.
- **Do not run `npm run sim`.** The owner has not ordered it. Nothing is pushed, merged or published.
- Conventional Commits, each ending with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- Another session (project 2: sounds, effects, models) is changing `src/client/scene/`, `src/client/sound.ts` and the asset catalogs. Touch `src/client/scene/marks.ts` only, as little as possible, and add no sounds.

## Review Focus

1. **Cry running when its player falls or the match ends:** no crash, no blow or step read from a missing player; `warCry` after that is refused with `gameOver`. (Task 3)
2. **Bot while the cry recharges:** it must not send `warCry` every thought and collect refusals; it reads `me.cry.ready`. (Task 6)
3. **Reconnecting or first seeing an army in the middle of a cry:** the sign and the button's countdown are right from the first view, since they come from state and not from the event. (Tasks 4 and 7)
4. **Health upgrade finishing while units heal, and units trained during a cry:** health never passes the upgraded maximum; a unit born during the 8 seconds has the cry until those 8 seconds end, not 8 of its own. (Tasks 2 and 3)
5. **A partner's base in a team match, and a partner who resigned (a bot takes the base over):** units still heal there; a fallen player's buildings are gone and heal nobody. (Task 2)

---

### Task 1: Numbers and types

**Files:**
- Modify: `data/game_balance.json`, `src/sim/balance.ts`, `src/sim/types.ts`, `src/sim/map.ts` (new players start with `cry`)
- Test: `tests/unit/sim/balance.test.ts`

**Interfaces:**
- Produces, in `Balance`:
  - `heal: { rate: number; radius: number; calmRadius: number; at: BuildingKind[] }`
  - `warCry: { seconds: number; cooldown: number; damage: number; speed: number }`
  - `BotLevel.cry: boolean`
  - `bot.cry: { own: number; foes: number; within: number }`, `bot.healed: number`
- Produces, in `types.ts`:
  - `Player.cry: { left: number; ready: number }` (seconds of effect left; seconds until it can be given again). New players: `{ left: 0, ready: 0 }`.
  - `Command` gains `{ t: 'warCry' }`; `Reason` gains `'notReady'`; `GameEvent['t']` gains `'cry'`.

- [ ] **Step 1: Failing test** in `balance.test.ts`, `it('has the numbers of healing and of the war cry')`:

```ts
expect(balance.rules).toBe(7);
expect(balance.heal).toEqual({ rate: 0.03, radius: 7, calmRadius: 9, at: ['townCenter', 'castle'] });
expect(balance.warCry).toEqual({ seconds: 8, cooldown: 60, damage: 0.25, speed: 0.2 });
expect(balance.bot.levels.map(l => l.cry)).toEqual([false, false, true, true, true, true]);
expect(balance.bot.cry).toEqual({ own: 4, foes: 3, within: 8 });
expect(balance.bot.healed).toBe(0.8);
```

- [ ] **Step 2:** `npx vitest run tests/unit/sim/balance.test.ts` fails on `rules`.
- [ ] **Step 3:** Add to the JSON: `"rules": 7`; `"heal": { "rate": 0.03, "radius": 7, "calm_radius": 9, "at": ["town_center", "castle"] }`; `"war_cry": { "seconds": 8, "cooldown": 60, "damage": 0.25, "speed": 0.2 }`; `"cry": false` on the first two bot levels and `true` on the other four; `"cry": { "own": 4, "foes": 3, "within": 8 }` and `"healed": 0.8` inside `bot`. Add the types above, with a doc comment each in the file's style. Check that `convert` in `balance.ts` turns `"castle"`/`"town_center"` inside `heal.at` correctly (it already maps `town_center`).
- [ ] **Step 4:** `npx tsc --noEmit` fails where `Command`/`Reason` switches are exhaustive and where players are built by hand: fix only what the compiler names (give `cry` to hand-built players in tests and helpers; leave `warCry` out of `checkCommand` for Task 3 by returning `'invalid'` from its `default`, which already exists). `npm run test:unit` passes except tests that pin `rules` 6 or saved recordings of rules 6: update those expectations to 7 the way the rules 5 to 6 change did (see `git log -S'"rules": 6' --oneline`).
- [ ] **Step 5:** Commit `feat: numbers and types for healing and the war cry`.

### Task 2: Healing rule

**Files:**
- Create: `src/sim/heal.ts`
- Modify: `src/sim/step.ts`
- Test: `tests/unit/sim/heal.test.ts` (new), `tests/unit/sim/step.test.ts`

**Interfaces:**
- Consumes: `balance.heal`, `maxHealth(p, kind)` from `src/sim/map.ts`, `gapTo(pos, building)` from `src/sim/economy.ts`.
- Produces: `export function stepHeal(s: GameState): void`, called in `step()` right after `stepCombat(...)` and before `separate(s)`.

Rule (spec 3.1 and 4.1): a living unit of a living player, below its maximum health, gains `maxHealth × heal.rate × TICK`, capped at the maximum, when (a) some finished building of a kind in `heal.at`, owned by a player of its team, has `gapTo(unit.pos, building) <= heal.radius`, and (b) no hostile non-villager unit is within `heal.calmRadius` of it (centre to centre) and no hostile building, finished or not, has `gapTo(unit.pos, building) <= heal.calmRadius`.

- [ ] **Step 1: Failing tests** in `heal.test.ts`, built with `arena({ keepBases: true })` and `addUnit`/`addBuilding` from `src/sim/map.ts`. Each wounds a unit, runs `step(s, [])` ten times (1 second) and checks `hp`:

```ts
it('heals a soldier, an engine and a villager beside their own Town Centre')
  // spearman 70 hp set to 10 → toBeCloseTo(10 + 70 * 0.03, 5); same shape for ram and villager
it('heals beside a finished Castle and not beside one still going up')
it('heals beside a partner\'s Town Centre')            // arena({ teams: [0, 0, 1], keepBases: true })
it('does not heal 7.5 tiles from the walls, and does at 6.5')
it('does not heal with an enemy soldier 8.5 tiles away, and does with one 9.5 away')
it('an enemy villager near does not stop it')
it('does not heal with an enemy building 8.5 tiles from it')
it('never passes full health, the smith\'s upgrade counted')  // player with 'health': cap is 70 * 1.2
it('heals nobody of a fallen player and nobody beside a fallen player\'s ground')
it('a unit that dies in a step is not brought back by it')
```

- [ ] **Step 2:** `npx vitest run tests/unit/sim/heal.test.ts` fails: no `stepHeal`.
- [ ] **Step 3:** Implement `stepHeal` and call it from `step.ts`. Gather the healing buildings and the hostile soldiers once per step, not once per unit (the load test in `tests/simulation/load.sim.ts` is not run here, so keep it linear in units × a handful of buildings, and skip units at full health first).
- [ ] **Step 4:** Add to `step.test.ts`: `it('the same seed and the same orders still make the same match')` if no such test covers a wounded army at home; otherwise extend the existing determinism test so its match includes a retreat. Run `npm run test:unit`: all pass.
- [ ] **Step 5:** Commit `feat: units heal near home when no enemy is near`.

### Task 3: War cry rule

**Files:**
- Create: `src/sim/warcry.ts`
- Modify: `src/sim/commands.ts`, `src/sim/combat.ts` (`damage`, `engage`), `src/sim/movement.ts` (line reading `balance.units[u.kind!].speed`), `src/sim/march.ts` (guide pace), `src/sim/step.ts`
- Test: `tests/unit/sim/warcry.test.ts` (new), `tests/unit/sim/commands.test.ts`, `tests/unit/sim/combat.test.ts`

**Interfaces:**
- Consumes: `Player.cry`, `balance.warCry`.
- Produces, in `warcry.ts`:
  - `export function crying(p: Pick<Player, 'cry'>): boolean` (true while `cry.left > 1e-9`)
  - `export function speedOf(s: Pick<GameState, 'players'>, u: Pick<Unit, 'kind' | 'owner'>): number` (kind's speed, times `1 + warCry.speed` for a non-villager of a crying player)
  - `export function stepWarCry(s: GameState): void` (both countdowns down by `TICK`, never below 0), called in `step()` after `separate(s)`.
- Changes: `damage(attacker, target, up: { attack: boolean; cry?: boolean })`: for a unit attacker other than a villager, the blow is `damage × (attack upgrade) × (1 + warCry.damage if cry)` and then the bonuses, against units and buildings alike. Building arrows never change.
- `checkCommand` for `warCry`: no army (`army(s, p).length === 0`) → `'requirement'`; `me.cry.ready > 1e-9` → `'notReady'`; else null (`gameOver` is already checked first). `applyCommand`: `me.cry = { left: warCry.seconds, ready: warCry.cooldown }` and push `{ t: 'cry', player: p, at }` where `at` is a copy of the position of the player's non-villager unit nearest to the mean position of all of them (ties: lowest id).

- [ ] **Step 1: Failing tests** in `warcry.test.ts`:

```ts
it('is refused without soldiers, and while it recharges')        // 'requirement'; then 'notReady' on the step after a cry
it('lasts 80 steps and not one more')                            // crying(p) true after 79 steps, false after 80
it('can be given again after 600 steps and not after 599')
it('a spearman hits a villager for 8 * 1.25 during it')          // damage('spearman','villager',{attack:false,cry:true}) === 10
it('counts after the smith and before the bonus')                // damage('spearman','knight',{attack:true,cry:true}) toBeCloseTo(8*1.2*1.25*2)
it('a ram hits a house harder during it, and a Town Centre\'s arrows are the same')
it('soldiers walk a fifth faster during it, villagers do not')   // speedOf: knight 3.4*1.2, villager 2.0; and a 1 s walk covers 1.2× the ground
it('a march goes a fifth faster during it')                      // guide of a 3-spearman march moves 1.2× as far in 1 s
it('a soldier trained during it has it only until it ends')
it('tells of it where the army is')                              // s.events has { t:'cry', player, at } at a unit's position
it('is refused once the match is over, and a fallen player\'s running cry breaks nothing') // eliminate mid-cry, step 100 times
it('a partner\'s soldiers are not touched by it')
```

- [ ] **Step 2:** `npx vitest run tests/unit/sim/warcry.test.ts` fails.
- [ ] **Step 3:** Implement. In `engage`, pass `cry: crying(s.players[u.owner])`. In `movement.ts`, the `Walker` with a `kind` must also carry `owner` so that the speed line can call `speedOf`; walkers with their own `speed` (prizes, the march guide) are unchanged there. In `march.ts` multiply the guide's speed by `1 + warCry.speed` while the march's owner is crying. Leave `stalled`'s detour in `combat.ts` on the plain speed.
- [ ] **Step 4:** `npm run test:unit` passes; fix callers of `damage` and any exhaustive `Reason`/`GameEvent` maps the compiler names (not the client's texts: Task 7).
- [ ] **Step 5:** Commit `feat: a war cry gives the army eight seconds of strength and speed`.

### Task 4: What each player may know of a cry

**Files:**
- Modify: `src/sim/vision.ts`
- Test: `tests/unit/sim/vision.test.ts`

**Interfaces:**
- Produces: `PlayerView['others'][number]` gains `crying: boolean`: true only when that player is crying and (they are on the viewer's team, or at least one of their non-villager units is on a tile the viewer sees). `me.cry` goes out as part of `me` (copy it, like `res`).
- The `cry` event is not in `PUBLIC`: it follows the ordinary rule (own team, or its place is lit).

- [ ] **Step 1: Failing tests** in `vision.test.ts`:

```ts
it('shows an enemy\'s cry only while one of their soldiers is in sight')  // dark map: crying false; light the unit's tile: true
it('shows a partner\'s cry wherever they are')
it('never shows another player\'s countdowns')     // no `cry` key on any of view.others
it('gives a copy of one\'s own countdowns')        // view.me.cry equals, and is not the same object as, the state's
it('the cry event reaches those who see its place and nobody else')
```

- [ ] **Step 2:** Run the file: fails. **Step 3:** Implement in `viewFor`. **Step 4:** `npm run test:unit` passes.
- [ ] **Step 5:** Commit `feat: a cry is seen by whoever sees the soldiers`.

### Task 5: The network

**Files:**
- Modify: `src/net/protocol.ts`, `src/net/wire.ts` (only if a test below fails), `server/match.ts` (only if it lists commands or reasons by name)
- Test: `tests/unit/net/protocol.test.ts`, `tests/unit/net/wire.test.ts`, `tests/unit/server/match.test.ts`

**Interfaces:**
- Produces: `PROTOCOL = 8`; the command parser accepts `{ t: 'warCry' }` (add it to the case that already returns `{ t: r.t }`) and drops any extra fields.

- [ ] **Step 1: Failing tests:**

```ts
// protocol.test.ts
it('is at version 8')
it('lets a war cry through and nothing else with it')     // parse of { t:'warCry', units:[1] } equals { t:'warCry' }
// wire.test.ts
it('carries a player\'s own countdowns and the others\' cries')   // pack → unpack keeps me.cry and others[i].crying, on a first view and on a change
it('a view packed afresh in the middle of a cry has it')          // packer.reset() then pack: me.cry.left > 0 survives
// match.test.ts
it('a war cry from the page is carried out, and one too soon comes back refused as notReady')
```

- [ ] **Step 2:** Run the three files: version and parser tests fail. **Step 3:** Implement. **Step 4:** `npm run test:unit` passes (update any test that pins `PROTOCOL` 7, and the old-page refusal test so that a page saying 7 is refused).
- [ ] **Step 5:** Commit `feat!: protocol 8 carries the war cry`.

### Task 6: The computer

**Files:**
- Modify: `src/bot/bot.ts`
- Test: `tests/unit/bot/bot.test.ts`

**Interfaces:**
- Consumes: `v.me.cry`, `balance.bot.cry`, `balance.bot.healed`, `balance.bot.levels[level].cry`, `balance.heal`, `maxHealth` from `src/sim/map.ts`.
- Behaviour (spec 3.3):
  - **Cry:** in `think`, before the economy's wants so that it is among the first `haste` orders: if the level has `cry`, `me.cry.ready` is 0, and, among the foes returned by `notice` that are still in view and are not villagers, at least `bot.cry.own` of its own non-villager units each have one within `bot.cry.within` tiles, and the foes so counted number at least `bot.cry.foes`: push `{ t: 'warCry' }`.
  - **Mending:** a new flag set with `retreating` when the bot orders a retreat. While it is set, in `command()`: the branches for a threat at home, `late && fighters >= 8` and `fighters >= balance.bot.fullWave` work as today and clear it; the ordinary wave (`fighters >= wave && engines >= way.siege`), the walk to a prize and the walk to the relic are skipped, and the army is sent to `rally()` as today. It clears when the mean of `hp / maxHealth(me, kind)` over its non-villager units within `heal.radius` of the walls of one of its finished `heal.at` buildings reaches `bot.healed`, or when it has no such unit and nobody is still walking the retreat.

- [ ] **Step 1: Failing tests** in `bot.test.ts`, in the file's existing style (a `PlayerView` built from a small arena via `viewFor`):

```ts
it('gives the war cry when four of its soldiers are among three enemies')
it('does not give it with two enemies near, nor with the enemies ten tiles off')
it('does not count the soldiers waiting at home')           // 3 in the fight + 5 at base: no cry
it('does not ask again while it recharges')                 // me.cry.ready = 30: no warCry in the orders
it('the two gentlest never give it')                        // levels 0 and 1, same scene
it('notices the fight only after its reaction time')        // level 2 (reaction 4): no cry on the first thought, cry once 4 s of memory exist
it('after a retreat keeps a wounded army at home: no relic, no prize, no new wave')
it('goes out again once the army at home is at 80% of its health')
it('wounded or not, defends its base, and strikes anyway late in the match or with a full wave')
it('without a retreat behind it, goes for the relic as before')
```

- [ ] **Step 2:** `npx vitest run tests/unit/bot/bot.test.ts` fails. **Step 3:** Implement. **Step 4:** `npm run test:unit` passes, the older bot tests included unchanged.
- [ ] **Step 5:** Commit `feat: the computer cries in a fight and heals before it strikes again`.

### Task 7: The screen

**Files:**
- Modify: `src/client/strings.ts`, `src/client/refusal.ts`, `src/client/hud/hud.ts`, `src/client/hud/hud.css`, `src/client/scene/marks.ts`, `src/client/guide.ts`
- Test: `tests/unit/client/refusal.test.ts`, `tests/unit/client/guide.test.ts`, `tests/integration/hud.spec.ts`
- Evidence: `production/qa/evidence/grito-pronto.png`, `grito-a-recarregar.png`, `cura-em-casa.png`

**Interfaces:**
- Consumes: `v.me.cry`, `v.others[i].crying`, `balance.warCry`, `{ t: 'warCry' }`, reason `'notReady'`.
- Strings: `cry: 'Grito'`, `warCry: 'Grito de guerra!'`, the `notReady` refusal `'Ainda a recarregar'`, and the guide line from Global Constraints.

- [ ] **Step 1: Failing tests:**

```ts
// refusal.test.ts
it('says a war cry is still recharging')        // refusal({ t:'warCry' }, 'notReady', view) === 'Ainda a recarregar'
// guide.test.ts — in the file's style, the guide holds the war cry's line (exact copy)
// hud.spec.ts, modelled on the Recuar test at line 266:
test('Grito: there with an army, 44 px, counts down, and comes back', ...)
  // hidden with no soldiers; visible with one; box ≥ 44×44; click → toast 'Grito de guerra!';
  // then the button shows a whole number from 60 down and has the class the stylesheet dims;
  // a click then → toast 'Ainda a recarregar'; after 600 steps it shows 'Grito' again.
test('the four army buttons fit a small phone', ...)
  // viewport 320×568, army attacking: Todos, Atacar, Recuar and Grito all visible, none overlapping
  // another (compare bounding boxes pairwise), none under env(safe-area-inset-*) padding.
```

- [ ] **Step 2:** Run them: fail.
- [ ] **Step 3: Button.** In `hud.ts`, `cryButton = big('small cry', T.cry, <an existing icon; add none>, ...)` in the `stack` after `retreatButton`; it sends `{ t: 'warCry' }` and toasts `T.warCry` or the refusal. In the per-view update: hidden when the match is over, the player has fallen or has no non-villager unit; while `v.me.cry.ready > 0` it carries class `waiting` and its label is `Math.ceil(v.me.cry.ready)`; else its label is `T.cry`. Dim `.waiting` in `hud.css`. If four buttons do not fit 320×568, shrink the stack's gap before anything else; never go under 44 px.
- [ ] **Step 4: Signs.** In `marks.ts`, where the health bars are drawn: a small green "+" above each of the viewer's own units whose `hp` is higher than in the previous view (keep a `Map<EntityId, number>` of last `hp`; show for 1 second after the last rise); and one plain mark, in the unit's player colour, above every visible non-villager unit of a player who is crying (`v.me.cry.left > 0` for one's own, `others[i].crying` for the rest). Use shapes the file already draws; no new assets, no sounds, and stay within 250 draws: batch them as the bars are batched.
- [ ] **Step 5: Guide.** Add the line to `guide.ts` where the army's buttons are explained.
- [ ] **Step 6:** `npm run test:unit` and `npm run test:e2e` pass.
- [ ] **Step 7: See it.** `npm run dev`, play a match at phone size: retreat a wounded army and watch it heal; give the cry in a fight; check an enemy's cry shows the mark. Save the three screenshots named above.
- [ ] **Step 8:** Commit `feat: a Grito button, and signs for healing and for the cry`.

### Task 8: Documents

**Files:**
- Modify: `docs/superpowers/specs/2026-12-26-rts-mobile-pwa-design.md` (section 4: the button; section 5: healing and the cry beside "Melhorias"; the list "Fora desta versão" stays as it is), `README.md` (where formations and Retreat are told), `docs/superpowers/specs/2026-12-27-cura-e-grito-de-guerra-design.md` (state → `aprovado`, plus an "Emendado depois de construído" note for anything that came out different)

- [ ] **Step 1:** Write them, in European Portuguese, with the numbers as they stand in `data/game_balance.json`. State plainly that `npm run sim` has not been run for rules 6 or 7 and is owed before publishing.
- [ ] **Step 2:** `npm run test:unit` once more; `git status` clean apart from these files.
- [ ] **Step 3:** Commit `docs: healing at home and the war cry in the design and the README`.

---

## Not in this plan

`npm run sim` and any retuning of `heal`, `war_cry` or the bot levels (owner's order needed); the unfair seats of 3 and 4; paired upgrades; elite units; healing at the relic; sounds and effects for the `cry` event (project 2 can hang them on the event).
