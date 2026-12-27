# Ataque em formação — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O exército marcha junto, com cada tipo de tropa no seu lugar, cada tropa procura o inimigo que vence, e há um botão "Recuar".

**Architecture:** Uma "marcha" é um objeto novo no estado da partida: um ponto-guia que anda pelo mapa de distâncias que já existe, e um lugar por tropa em relação a ele. As ordens `attackNearest`, `move` e `attack` passam a criar marchas quando há 3 ou mais tropas; `retreat` é nova. Tudo vive em `src/sim/`, por isso a página, o servidor e o adversário do computador ficam com o mesmo comportamento sem código próprio.

**Tech Stack:** TypeScript 7, three.js 0.186, Vitest 5, Playwright 1.64.

**Spec:** `docs/superpowers/specs/2026-12-27-ataque-em-formacao-design.md`. Lê-a antes de começar: este plano não repete as regras dela.

**Onde trabalhar:** num ramo `feat/ataque-em-formacao`, nunca em `main`.

## Global Constraints

- `src/sim/` e `src/bot/` puros e deterministas: sem DOM, relógio nem `Math.random`. Marchas e tropas percorrem-se por ordem de identificador.
- Números só em `data/game_balance.json`; o código lê `balance.formation` e `balance.combat.prefer`.
- Textos em `src/client/strings.ts`, em português europeu: **"Recuar"** e **"A recuar para a base"**.
- `rules` passa de **5** para **6**; `PROTOCOL` passa de **6** para **7**.
- Um único botão novo, com **44 px** ou mais e fora das zonas seguras. Nenhuma escolha obrigatória antes de atacar.
- A formação nunca impede uma tropa de ripostar, nem espera por um atrasado mais de **8 s**.
- Não muda vida, dano nem custo de tropas ou edifícios. No equilíbrio afinam-se primeiro `formation` e `bot`.
- Nada no ecrã distingue o adversário do computador de uma pessoa.
- Não se afrouxam limites de testes que já existem. Se um não couber, para-se e volta-se ao dono.
- Testes primeiro. Commits no formato Conventional Commits. Não publicar sem ordem do dono.

## Review Focus

1. O Centro da Vila de destino cai, às mãos de outro jogador, com a marcha a caminho: as tropas vão ver ao sítio e ficam paradas, sem erro (tarefa 4).
2. Dois toques rápidos em "Atacar", ou "Atacar" logo a seguir a "Recuar": fica uma só marcha e ninguém preso entre duas (tarefa 5).
3. Um edifício é construído em cima do caminho ou de um lugar com a marcha a andar: o lugar passa para o rasto do guia e a marcha segue (tarefa 3).
4. O ponto de recuo está tapado por edifícios: as tropas recuam para o chão livre mais próximo, ainda dentro do alcance do Centro da Vila (tarefa 5).
5. Um jogador é eliminado com marchas a decorrer: as marchas dele desaparecem no mesmo passo e a partida continua (tarefa 3).

## File Structure

| Ficheiro | Responsabilidade |
|---|---|
| `data/game_balance.json` | `formation`, `combat.prefer`, `prefers` do cavaleiro, `rules: 6` |
| `src/sim/balance.ts` | Tipos desses números |
| `src/sim/types.ts` | `March`, `MarchEnd`, ordem `march`, comando `retreat`, `GameState.marches` |
| `src/sim/formation.ts` (novo) | Só geometria: que lugar cabe a cada tropa. Sem estado |
| `src/sim/march.ts` (novo) | Vida de uma marcha: criar, andar, combater, acabar |
| `src/sim/combat.ts` | Alvos preferidos; o que faz uma tropa com ordem `march` |
| `src/sim/commands.ts` | As quatro ordens; ponto de recuo |
| `src/sim/step.ts`, `src/sim/map.ts` | Chamar `stepMarches`; `marches` num jogo novo |
| `src/net/protocol.ts`, `src/net/wire.ts` | `PROTOCOL: 7`, aceitar `retreat` |
| `src/bot/bot.ts` | `retreat` em vez de `move` ao desistir de um ataque |
| `src/client/hud/hud.ts`, `hud.css`, `strings.ts`, `pictures.ts`, `guide.ts` | Botão "Recuar" e lição de "Atacar" |

---

### Task 1: Alvos preferidos

**Files:**
- Modify: `data/game_balance.json`, `src/sim/balance.ts`, `src/sim/combat.ts`
- Test: `tests/unit/sim/combat.test.ts`

**Interfaces:**
- Produces: `balance.combat.prefer: number` (3); `UnitStats.prefers?: UnitKind[]`; `balance.rules === 6`.

- [ ] **Step 1: Testes que falham**, num `describe('preferred targets')` novo. Em cada um, as tropas ficam paradas (`idle`), corre-se `stepCombat` uma vez e lê-se `order`/o golpe pelo evento `hit`/`shot` (`entity` é quem bate, `to` é a posição do alvo):

```ts
it('a spearman picks the knight over an archer just as near', …)      // lanceiro em (30,30); cavaleiro em (31,30), arqueiro em (29,30): bate no cavaleiro
it('but not one 4 tiles further', …)                                   // arqueiro a 1 casa, cavaleiro a 5: anda para o arqueiro (a sua posição aproxima-se dele)
it('a knight picks a catapult over a spearman just as near', …)        // prefers
it('a ram still goes for the building', …)                             // aríete com lanceiro a 2 e casa a 4: anda para a casa
it('a paladin is preferred by a berserker as a knight is', …)          // roleOf
```

- [ ] **Step 2:** `npx vitest run tests/unit/sim/combat.test.ts -t "preferred targets"` → falha.
- [ ] **Step 3: Dados.** `combat.prefer: 3`; `"prefers": ["catapult"]` no `knight` e no `paladin`; `rules: 6`. Tipos em `balance.ts`.
- [ ] **Step 4: `look`** em `combat.ts`: ao custo de uma tropa inimiga subtrai-se `balance.combat.prefer` quando `bonus[roleOf(alvo)] > 1` ou `prefers` inclui `roleOf(alvo)`. Só para quem não é cerco. Exporta-se `look` (a tarefa 4 usa-a).
- [ ] **Step 5:** `npx vitest run tests/unit/sim` → passa tudo, incluindo `counters at the same cost` e os testes que leem `rules`.
- [ ] **Step 6: Commit** `feat: soldiers go for the enemy they beat`.

---

### Task 2: Os lugares da formação

**Files:**
- Create: `src/sim/formation.ts`
- Modify: `data/game_balance.json`, `src/sim/balance.ts`
- Test: `tests/unit/sim/formation.test.ts`

**Interfaces:**
- Produces:
  ```ts
  /** Lugar de cada tropa em relação ao guia: x casas à frente (negativo é atrás), y casas à direita. */
  export function slotsFor(units: { id: EntityId; kind: UnitKind }[]): Map<EntityId, Vec>;
  /** O ponto do mapa de um lugar, com o guia em `guide` virado para `heading` (vetor unitário). */
  export function spotOf(guide: Vec, heading: Vec, slot: Vec): Vec;
  ```
- Dados novos, lidos como `balance.formation`:
  ```json
  "formation": { "min": 3, "spacing": 0.8, "row_gap": 1, "width": 8, "flank_files": 2, "pace": 0.9,
    "muster_seconds": 8, "muster_ready": 0.8, "keep_ready": 0.6, "keep_within": 3,
    "march_from": 10, "calm_seconds": 2, "rally": 6,
    "rows": ["spearman", "archer", "ram", "catapult"], "flanks": ["knight"] }
  ```

- [ ] **Step 1: Testes que falham**, com as regras de 4.2 da spec:

```ts
it('puts spearmen ahead of archers, archers ahead of rams, rams ahead of catapults', …)  // 8 L, 6 A, 1 R, 1 K: min x de L > max x de A > x de R > x de K
it('fills a row from the middle out, 0.8 apart, at most 8 wide', …)                       // 10 L: 8 com o mesmo x, |y| ≤ 2.8, e 2 uma casa atrás
it('splits cavalry over both flanks, two files a side, growing backwards', …)             // 8 L + 6 C: 3 C com y > 2.8, 3 com y < -2.8; nenhum C à frente da primeira linha
it('makes cavalry the front line when there are no spearmen', …)                          // 16 C: duas linhas de 8
it('counts each civilization\'s own soldier as the one it stands for', …)                 // berserker na linha dos lanceiros, besteiro e horseArcher na dos arqueiros
it('gives the same places whatever order the units come in', …)                           // lista baralhada → mesmo mapa
it('turns a place with the heading', …)                                                   // spotOf({10,10},{0,1},{x:2,y:0}) ≈ {10,12}
```

- [ ] **Step 2:** `npx vitest run tests/unit/sim/formation.test.ts` → falha por não existir.
- [ ] **Step 3: Implementar** `slotsFor` e `spotOf`. A linha da frente fica em `x = 0`; dentro de cada papel, por `id` crescente. "À direita" de `heading (hx, hy)` é `(-hy, hx)`.
- [ ] **Step 4:** o mesmo comando → passa.
- [ ] **Step 5: Commit** `feat: a place in the line for each kind of soldier`.

---

### Task 3: A marcha anda

**Files:**
- Create: `src/sim/march.ts`
- Modify: `src/sim/types.ts`, `src/sim/map.ts` (`newGame`), `src/sim/step.ts`, `src/sim/combat.ts` (`act`), `src/net/wire.ts` (`tidy`, `seen`)
- Test: `tests/unit/sim/march.test.ts`, `tests/unit/net/wire.test.ts`

**Interfaces:**
- Consumes: `slotsFor`, `spotOf`, `balance.formation`.
- Produces, em `types.ts`:
  ```ts
  export type MarchEnd = 'base' | 'target' | 'stand';
  export interface March {
    id: number; owner: PlayerId; guide: Vec; heading: Vec; goal: Vec; end: MarchEnd;
    /** O edifício a atacar, com `end: 'target'`. */ target?: EntityId;
    phase: 'muster' | 'march' | 'fight';
    /** Segundos já passados a juntar, ou de calma em combate. */ clock: number;
  }
  // em Order:
  | { t: 'march'; march: number; slot: Vec; end: MarchEnd }
  // em GameState:
  marches: Map<number, March>;
  ```
- Produces, em `march.ts`:
  ```ts
  /** Põe tropas em marcha; com menos de `formation.min` devolve null e não mexe em nada. */
  export function startMarch(s: GameState, units: Unit[], goal: Vec, end: MarchEnd, opts?: { muster?: boolean; target?: EntityId }): March | null;
  /** Um passo de todas as marchas: guia, fases e fim. Antes de `stepCombat`. */
  export function stepMarches(s: GameState): void;
  ```
- Nesta tarefa `end` é sempre `'stand'` e a fase `fight` não existe ainda: é a tarefa 4.

Decisões fixas:
- O `id` da marcha sai de `s.nextId++`. O guia começa na posição da tropa mais próxima da média do grupo (empate: menor `id`); `heading` inicial aponta para `goal`.
- O guia anda com `moveToward(s, { pos: guide, speed }, goal, 0.35)`, onde `speed` = velocidade da tropa mais lenta ainda na marcha × `pace`. `heading` segue o deslocamento do guia; quem constrói suaviza-o.
- O guia só anda na fase `march` e enquanto `keep_ready` das tropas estiver a `keep_within` casas do seu lugar.
- Em `act`, uma tropa com ordem `march` anda para `spotOf(guide, heading, slot)` com `moveToward(…, 0.35)`. Se o lugar estiver em chão fechado, ou não houver linha direta do guia até ele, anda para o guia.
- `muster: true`: fase `muster` até `muster_ready` das tropas estarem a `keep_within` do lugar, ou `clock ≥ muster_seconds`. Sem `muster`, começa em `march`.
- Com `end: 'stand'`, quando o guia chega ao destino, cada tropa que chega ao seu lugar fica `idle` com `guard` nesse lugar; a marcha desaparece quando não tem tropas.
- Uma tropa cuja ordem deixa de ser `march` com este `id` já não é da marcha. Marcha sem tropas é apagada no mesmo passo.
- `wire.ts`: `tidy` manda a ordem `march` do próprio com `slot` arredondado como os outros pontos; `seen` continua a dar `idle` para a de um inimigo.

- [ ] **Step 1: Testes que falham.** Ajudantes no ficheiro: `army(s, owner, at, [8,6,4,1,1])` cria 8 lanceiros, 6 arqueiros, 4 cavaleiros, 1 aríete e 1 catapulta espalhados até 3 casas de `at`; `run(s, seconds, until?)` chama `step(s, [])`.

```ts
it('keeps everyone within 6 tiles of the guide all the way', …)            // arena(); army em (10,10); startMarch(…, {x:50,y:50}, 'stand'); a cada passo depois dos 3 s: dist(u.pos, guide) ≤ 6 para todos
it('no knight runs ahead', …)                                              // idem, só cavaleiros, e projeção no heading ≤ a do lanceiro mais avançado + 1
it('arrives with spearmen in front of archers, and archers in front of siege', …) // no fim: média da projeção no heading L > A > cerco; todos idle
it('moves at nine tenths of the slowest', …)                               // com catapulta: o guia faz 40 casas em 40/(1.2*0.9) s ± 15%
it('threads a gap two tiles wide and opens out again', …)                  // muro de blocked em x=30, aberto em y 29..30; no fim todos do outro lado e a ≤ 6 do guia
it('sets off after 8 seconds even if one of them is shut in', …)           // muster:true, uma tropa rodeada de blocked: aos 9 s o guia já saiu do sítio
it('waits for most of them before setting off', …)                         // muster:true, tropas a 12 casas: ao 1 s o guia não se mexeu
it('falls in behind the guide when a house is built on its place', …)      // a meio, addBuilding + setBlocked + invalidatePaths sobre o lugar de um lanceiro: acaba a marcha a ≤ 6 do guia
it('goes when its owner falls', …)                                         // eliminate(s, 0, 1): s.marches.size === 0 no passo seguinte, sem erro
it('needs three', …)                                                       // startMarch com 2 → null, ordens intactas
it('goes on to the end when only two are left', …)                         // 3 lanceiros, um apagado a meio: os dois chegam ao destino em formação
it('a new order takes a soldier out of its march', …)                      // a um dá-se { t:'idle' }: fica onde está, os outros seguem
it('is the same match from the same orders', …)                            // dois arenas iguais: snapshot igual ao fim de 20 s
```
Em `wire.test.ts`: uma ordem `march` do próprio chega igual; a de um inimigo chega `idle`.

- [ ] **Step 2:** `npx vitest run tests/unit/sim/march.test.ts tests/unit/net/wire.test.ts` → falha.
- [ ] **Step 3: Implementar** tipos, `marches: new Map()` em `newGame`, `startMarch`, `stepMarches`, o ramo `march` em `act`, e `stepMarches(s)` em `step.ts` imediatamente antes de `stepCombat(s)`.
- [ ] **Step 4:** `npx vitest run tests/unit` → passa tudo.
- [ ] **Step 5: Commit** `feat: an army marches as one, each kind in its place`.

---

### Task 4: A marcha combate e acaba

**Files:**
- Modify: `src/sim/march.ts`, `src/sim/combat.ts`
- Test: `tests/unit/sim/march.test.ts`

**Interfaces:**
- Consumes: `look` (tarefa 1), `March`, `startMarch`.
- Produces: `end: 'base'` e `end: 'target'` a funcionar; fase `fight`.

Decisões fixas:
- Só marchas com `end` diferente de `'stand'` combatem. Uma marcha `'stand'` não para para lutar, como o `move` de hoje.
- Passa a `fight` quando `look` de qualquer tropa da marcha encontra um alvo. Em `fight` o guia não anda.
- Em `fight`, cada tropa usa `look` e `engage` como em `attackMove`. Se o seu `look` der nada, avança para o inimigo mais próximo dela entre os vistos por qualquer tropa da marcha, com as mesmas preferências, até o ter ao seu próprio alcance de vista.
- `clock` conta os segundos seguidos sem alvo para ninguém; aos `calm_seconds` volta a `march` e as tropas voltam aos lugares.
- `end: 'base'`: quando o guia está a `march_from` casas de `goal`, cada tropa recebe `{ t: 'attackMove', to: goal }` e a marcha é apagada.
- `end: 'target'`: `goal` é o meio do edifício e não muda. A `march_from` casas, cada tropa recebe `{ t: 'attack', target }` e a marcha é apagada. Se o edifício deixar de existir antes disso, `end` passa a `'base'` (atacar a caminho até ao sítio).

- [ ] **Step 1: Testes que falham**

```ts
it('fights what it meets and then goes on', …)            // marcha 'base' de (10,30) para (55,30); 4 lanceiros inimigos parados em (30,30): morrem, e depois o guia volta a andar
it('hits back in the very step it would today', …)        // lanceiro inimigo encostado a um arqueiro da marcha: há um evento 'shot' ou 'hit' de uma tropa da marcha em ≤ 1 s
it('an archer at the back who sees nothing walks up until it has someone in reach', …) // frente em combate a 9 casas do arqueiro: a distância dele ao inimigo desce até ≤ 5; nunca fica ≥ 2 s parado
it('nobody walks on to the goal alone while the front fights', …) // durante o combate nenhuma tropa passa 8 casas além do inimigo
it('breaks up 10 tiles from the enemy Town Centre and attacks it', …) // arena({keepBases:true}): ordens passam a attackMove, s.marches vazio
it('goes and sees when the Town Centre fell on the way', …) // removeBuilding do TC a meio: as tropas chegam ao sítio e ficam idle, sem erro
it('on a building: breaks up 10 tiles away with the order to attack it', …) // end 'target': ordens { t:'attack', target: casa.id }
it('on a building that falls first: attacks its way to the place', …)
it('a march that only moves does not stop to fight', …)   // end 'stand' por entre inimigos: o guia nunca para; nenhum evento hit/shot das tropas da marcha
```

- [ ] **Step 2:** `npx vitest run tests/unit/sim/march.test.ts` → os novos falham.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4:** `npx vitest run tests/unit` → passa tudo.
- [ ] **Step 5: Commit** `feat: a marching army fights from its places`.

---

### Task 5: As ordens

**Files:**
- Modify: `src/sim/types.ts` (`Command`), `src/sim/commands.ts`, `src/net/protocol.ts`, `src/net/wire.ts`
- Test: `tests/unit/sim/commands.test.ts`, `tests/unit/net/protocol.test.ts`, `tests/unit/net/wire.test.ts`

**Interfaces:**
- Consumes: `startMarch`.
- Produces:
  ```ts
  // em Command:
  | { t: 'retreat' }
  /** Uma tropa que não é aldeão, com ordem `march` de fim 'base' ou 'target', `attackMove` ou `attack`. */
  export function attacking(u: Pick<Unit, 'kind' | 'order'>): boolean;      // em commands.ts; o HUD e o bot usam-na
  /** Onde um jogador junta as tropas ao recuar. */
  export function rallyOf(s: Pick<GameState, 'size' | 'blocked'>, p: Pick<Player, 'base'>): Vec;  // em commands.ts
  ```
  `PROTOCOL === 7`.

Decisões fixas:
- `attackNearest`: só as tropas com `!attacking(u)`. Com 3 ou mais, `startMarch(…, meio do TC inimigo mais próximo do grupo, 'base', { muster: true })`; com 1 ou 2, `attackMove` como hoje; com nenhuma livre, não faz nada e devolve `null`. Sem tropa nenhuma continua a recusar com `requirement`.
- `move` sem `prize`: os aldeões da lista vão pela função `march` de hoje; as tropas, se forem 3 ou mais, por `startMarch(…, to, 'stand')`; se forem menos, também pela de hoje. A função `march` antiga passa a chamar-se `spread`.
- `attack`: se o alvo é um edifício (vivo ou só lembrado), há 3 ou mais tropas que não são aldeões e o meio delas está a mais de `march_from` do meio do edifício: `startMarch(…, meio, 'target', { target })`; os aldeões da lista ficam como hoje. Em qualquer outro caso, como hoje.
- `retreat`: recusa `requirement` sem tropas. A cada tropa que não é aldeão dá `{ t: 'move', to }`, com os destinos em formação: `spotOf(rallyOf, sentido da base para o meio do mapa, slot)`, e chão livre mais próximo para os que caírem em chão fechado. Não cria marcha: cada uma vai à sua velocidade.
- `rallyOf`: a `formation.rally` casas de `p.base` no sentido do meio do mapa; se fechado, o chão livre mais próximo, por anéis.
- `wire.ts`: `retreat` junta-se a `attackNearest` na lista das ordens sem argumentos.

- [ ] **Step 1: Testes que falham**

```ts
it('Attack forms up a march on the nearest enemy Town Centre', …)                 // 5 tropas: todas com ordem march, end 'base'; marcha em fase 'muster'
it('Attack again leaves those on their way alone and sends the newcomers', …)     // snapshot das ordens dos primeiros igual antes e depois; os 3 novos têm outra marcha
it('Attack twice in one step makes one march', …)                                  // step(s, [cmd, cmd]) → s.marches.size === 1
it('Attack with nobody free changes nothing and is not refused', …)
it('Attack with two soldiers sends them as before', …)                             // attackMove
it('moving three soldiers and two villagers: the soldiers march, the villagers walk', …)
it('three soldiers on a house 20 tiles away march; on one 6 away they attack at once', …)
it('three soldiers on a villager 20 tiles away get today\'s order', …)             // { t:'attack' }, s.marches vazio
it('a remembered building that is gone: they march to see', …)
it('Retreat sends every soldier home, fighting or not, and they hit nobody on the way', …) // inimigos no caminho: nenhum evento hit/shot nosso; no fim todos a ≤ 7 do meio do TC
it('Retreat with the rally point built over goes to the nearest open ground', …)   // blocked à volta do ponto: destinos em chão livre, a ≤ 7 do meio do TC
it('Attack right after Retreat: one march, nobody left with the order to go home', …)
it('Retreat is refused with no soldiers', …)                                       // 'requirement'
```
Em `protocol.test.ts`/`wire.test.ts`: `{ t: 'retreat' }` atravessa a rede; `PROTOCOL` é 7.

- [ ] **Step 2:** `npx vitest run tests/unit/sim/commands.test.ts tests/unit/net` → falha.
- [ ] **Step 3: Implementar.** Corrigir os testes antigos que esperavam `attackMove` de `attackNearest` com 3 ou mais tropas: passam a esperar `march`.
- [ ] **Step 4:** `npx vitest run tests/unit` → passa tudo (o servidor e as sessões incluídos).
- [ ] **Step 5: Commit** `feat!: Attack marches in formation, and Retreat calls the army home`.

---

### Task 6: O adversário do computador

**Files:**
- Modify: `src/bot/bot.ts`
- Test: `tests/unit/bot/bot.test.ts`

**Interfaces:**
- Consumes: `{ t: 'retreat' }`, `attacking`.

- [ ] **Step 1: Testes que falham**

```ts
it('calls its army home with Retreat when most of an attack is lost', …)   // onde hoje sai { t:'move', to: rally() }
it('does not disturb a march by asking for the attack again', …)           // 30 s de partida com o bot a atacar: o id da marcha das primeiras tropas não muda
```

- [ ] **Step 2:** `npx vitest run tests/unit/bot` → falha.
- [ ] **Step 3: Implementar.** Em `command()`, o ramo `own.length < sent * 0.35` passa a `out.push({ t: 'retreat' })`. Onde o bot decide repetir a ordem por haver tropas `idle`, uma tropa com ordem `march` não conta como parada. O resto da lógica não muda.
- [ ] **Step 4:** `npx vitest run tests/unit` → passa.
- [ ] **Step 5: Commit** `feat: the computer retreats the way a player does`.

---

### Task 7: O botão "Recuar"

**Files:**
- Modify: `src/client/hud/hud.ts`, `src/client/hud/hud.css`, `src/client/strings.ts`, `src/client/pictures.ts`, `src/client/guide.ts`
- Test: `tests/unit/client/guide.test.ts`, `tests/integration/hud.spec.ts`

**Interfaces:**
- Consumes: `attacking`, `{ t: 'retreat' }`.

Decisões fixas:
- `strings.ts`: `retreat: 'Recuar'`, `goingHome: 'A recuar para a base'`.
- O botão é `big('small fall-back', T.retreat, <ícone novo>, …)`, dentro do mesmo `.stack` de "Todos" e "Atacar", com `hidden` enquanto nenhuma tropa do jogador cumpre `attacking`. Ao aparecer, "Atacar" e "Todos" não mudam de sítio. Ao tocar: `s.send({ t: 'retreat' })` e o aviso `T.goingHome`.
- O ícone desenha-se em `pictures.ts` como os que lá estão.
- `guide.ts`, lição `attack`: conta também uma tropa com ordem `march` de fim `'base'` ou `'target'` a mais de 14 casas da base.

- [ ] **Step 1: Testes que falham.** Em `guide.test.ts`: a lição `attack` dá-se por aprendida com uma tropa em `march`/`'base'` longe da base. Em `hud.spec.ts`:

```ts
test('Retreat shows beside Attack only while troops are attacking, and calls them home', …)
// sem ataque: o botão "Recuar" não se vê. Tocar em "Atacar" com 5 lanceiros: vê-se, mede ≥ 44×44 px,
// e as caixas de "Atacar" e "Todos" são as mesmas de antes. Tocar em "Recuar": aviso "A recuar para a base";
// quando as tropas ficam paradas, o botão volta a não se ver.
```
E, se já houver um teste que percorre os botões contra as zonas seguras, "Recuar" entra nele.

- [ ] **Step 2:** `npx vitest run tests/unit/client/guide.test.ts` e `npm run test:e2e -- --grep Retreat` → falham.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4:** `npm test` → passa tudo, incluindo `online.spec.ts` (a página e o servidor falam a versão 7) e `perf.spec.ts`.
- [ ] **Step 5: Ver a correr.** `npm run dev`, uma partida: treinar tropas dos vários tipos, "Atacar", "Recuar". Guardar em `production/qa/evidence/` `formacao-em-marcha.png` e `formacao-parada.png`, com o botão "Recuar" visível na primeira.
- [ ] **Step 6: Commit** `feat: a Retreat button beside Attack`.

---

### Task 8: Equilíbrio e documentos

**Files:**
- Modify: `data/game_balance.json` (só `formation` e `bot`, salvo necessidade dita na entrega), `docs/superpowers/specs/2026-12-26-rts-mobile-pwa-design.md`, `README.md`
- Create: `production/qa/sim-depois-formacao.txt`

- [ ] **Step 1:** `npm run sim 2>&1 | tee production/qa/sim-depois-formacao.txt` (cerca de 30 minutos; corre em segundo plano).
- [ ] **Step 2: Comparar** com `production/qa/sim-depois-populacao.txt` e com a secção 10 do desenho do jogo: duração mediana entre 8 e 12 minutos em partidas de dois; nenhum plano acima de 60%; cada civilização entre 42% e 58%; todas as partidas acabam; `load` passa. O caso "two of the gentlest" já falhava no relatório anterior: regista-se como estava e como ficou, sem o dar por resolvido nem por agravado sem números.
- [ ] **Step 3: Afinar se preciso,** por esta ordem: `bot.plans.*.first_wave`/`wave_step`/`full_wave`, depois `formation.pace`, `muster_seconds`, `march_from`, `combat.prefer`. Repetir o passo 1 a cada mudança. Se só mexendo em tropas ou edifícios se lá chega, parar e levar os números ao dono.
- [ ] **Step 4: Documentos.** No desenho do jogo: secção 4 ("Atacar" e "Recuar"), secção 5 (alvos preferidos) e secção 11 (formações deixam de estar por decidir), cada uma com ligação ao desenho novo. No `README.md`, uma frase em "Nesta versão".
- [ ] **Step 5:** `npm test` → passa.
- [ ] **Step 6: Commit** `chore: balance and documents after formations`.
