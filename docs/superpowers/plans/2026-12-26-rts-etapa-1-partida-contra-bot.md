# RTS para telemóvel, etapa 1: partida contra o bot — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Uma partida completa de 1 contra 1 frente a um bot, jogável por toque no browser do telemóvel, com todas as regras do design.

**Architecture:** As regras vivem em `src/sim/`, TypeScript puro sem browser nem rede, a 10 passos por segundo. O cliente só envia `Command` e só lê `PlayerView`, através da interface `Session`. Nesta etapa a `LocalSession` corre a simulação no browser; na etapa 2 uma sessão remota substitui-a sem mexer no cliente nem nas regras.

**Tech Stack:** TypeScript 7.0.2, Vite 8.3.4, Three.js 0.186.1, Vitest 5.0.5, Playwright 1.64.1, Node 24. Interface em HTML/CSS por cima do canvas.

**Spec:** `docs/superpowers/specs/2026-12-26-rts-mobile-pwa-design.md`

**Fora desta etapa:** servidor, fila, salas, alcunhas e fim da partida após 3 minutos em pausa (etapa 2); música, sons finais, aldeões e cavalo definitivos, aspeto por era, construção por fases (etapa 3); instalação como app, alojamento (etapa 4). Cada uma terá o seu plano.

## Global Constraints

- Antes de usar uma API do Three.js ou do Vite, ler `docs/engine-reference/web/threejs.md` e `breaking-changes.md`.
- Versões exatas de `docs/engine-reference/web/VERSION.md`; nenhuma outra dependência de execução além de `three`.
- `src/sim/` e `src/bot/` não importam `three`, DOM, relógio nem `Math.random`. Mesma semente e mesmos comandos dão o mesmo resultado.
- Nenhum valor de equilíbrio no código: tudo em `data/balance.json`.
- Todas as funções públicas têm comentário de documentação (regra do projeto).
- Textos em português de Portugal, todos em `src/client/strings.ts`.
- Telemóvel deitado; alvos de toque com pelo menos 44 px, fora das zonas do entalhe (`env(safe-area-inset-*)`).
- 60 imagens por segundo como meta e 30 como mínimo num telemóvel médio; até 15 MB de modelos e sons.
- Só assets CC0, cada ficheiro registado em `assets/provenance.yaml`. Orçamento zero.
- Transferências de packs: dizer ficheiro, origem e tamanho ao dono e esperar pelo sim.
- Commits em Conventional Commits, no ramo `feat/rts-etapa-1`, com `Design: 2026-12-26-rts-mobile-pwa` no corpo. Só depois de o dono autorizar commits; nunca push.
- Nome provisório do jogo: "Três Eras".

## Review Focus

1. A app vai para segundo plano a meio da partida: fica em pausa e, ao voltar, continua no mesmo instante, sem saltos (Tarefa 11).
2. Dois toques rápidos num botão com recursos só para um: só um é aceite, e os recursos nunca ficam negativos (Tarefa 6).
3. O alvo morre ou desaparece na zona não visível enquanto as tropas vão a caminho: param ou escolhem outro alvo, sem erro (Tarefa 7).
4. Um edifício fecha a passagem ou é colocado sobre unidades: as unidades são afastadas, e um destino inacessível leva ao ponto acessível mais próximo (Tarefa 5).
5. Um zoom com dois dedos ou um toque interrompido nunca dá uma ordem às tropas (Tarefa 12).

## Ficheiros

| Caminho | Responsabilidade |
|---|---|
| `data/balance.json` | Todos os números do design |
| `src/sim/types.ts`, `balance.ts`, `rng.ts` | Tipos, leitura dos números, aleatório com semente |
| `src/sim/map.ts`, `movement.ts` | Geração do mapa; caminhos e movimento |
| `src/sim/economy.ts`, `construction.ts`, `production.ts` | Recolha; edifícios; treino, eras e melhorias |
| `src/sim/combat.ts`, `relic.ts`, `scoring.ts`, `vision.ts` | Combate; relíquia; pontos e fim; visão e `PlayerView` |
| `src/sim/commands.ts`, `step.ts` | Validação de ordens; um passo da partida |
| `src/bot/bot.ts` | Decisões do bot |
| `src/session/session.ts`, `localSession.ts` | Contrato cliente–partida; versão local |
| `src/client/scene/*` | Câmara, terreno, unidades, edifícios, efeitos |
| `src/client/input.ts`, `selection.ts` | Gestos; seleção e ordens |
| `src/client/hud/*`, `screens.ts`, `strings.ts` | Interface, ecrãs, textos |
| `src/client/assets.ts`, `data/catalog.json`, `tools/asset-pipeline/build-models.mjs` | Catálogo e preparação de modelos |
| `src/main.ts` | Liga tudo e instala `window.game` para os testes |

---

### Task 1: Base do projeto, tipos e números

**Files:** Create: ficheiros do scaffold, `data/balance.json`, `src/sim/types.ts`, `src/sim/balance.ts`, `src/sim/rng.ts` · Modify: `project.yaml` · Delete: `src/game/rules.ts`, `tests/unit/rules.test.ts` · Test: `tests/unit/sim/balance.test.ts`

**Interfaces — Produces:**

```ts
type PlayerId = number; type EntityId = number;
type Resource = 'food' | 'wood' | 'gold';
type Cost = Partial<Record<Resource, number>>;
type Age = 0 | 1 | 2;                       // Aldeia, Feudal, Castelos
type UnitKind = 'villager' | 'spearman' | 'archer' | 'knight' | 'ram' | 'catapult';
type BuildingKind = 'townCenter' | 'house' | 'farm' | 'warehouse' | 'barracks' | 'range'
  | 'stable' | 'smith' | 'tower' | 'workshop' | 'castle';
type NodeKind = 'bush' | 'tree' | 'mine';
type Upgrade = 'attack' | 'health' | 'gather1' | 'gather2';
type Priority = 'balanced' | Resource;
type Vec = { x: number; y: number };        // em casas; x para a direita, y para baixo
type Order =
  | { t: 'idle' } | { t: 'move'; to: Vec } | { t: 'attack'; target: EntityId }
  | { t: 'attackMove'; to: Vec } | { t: 'gather'; node: EntityId }
  | { t: 'deliver'; building: EntityId } | { t: 'build' | 'repair'; building: EntityId }
  | { t: 'flee'; safeSince: number | null };
interface Unit { id: EntityId; owner: PlayerId; kind: UnitKind; pos: Vec; hp: number;
  order: Order; cooldown: number; carry: { res: Resource; amount: number } | null; guard: Vec }
interface Building { id: EntityId; owner: PlayerId; kind: BuildingKind; at: Vec; hp: number;
  progress: number /* 0..1 */; queue: { kind: UnitKind; left: number }[]; cooldown: number }
interface ResourceNode { id: EntityId; kind: NodeKind; at: Vec; left: number }
interface Player { id: PlayerId; team: number; bot: boolean; res: Record<Resource, number>;
  age: Age; ageLeft: number | null; upgrades: Upgrade[]; researching: { up: Upgrade; left: number }[];
  priority: Priority; alive: boolean; score: { economy: number; military: number; ages: number; relic: number };
  explored: Uint8Array; visible: Uint8Array; seenBuildings: Map<EntityId, Building> }
interface GameState { tick: number; size: number; seed: number; theme: 'meadow' | 'autumn' | 'snow';
  blocked: Uint8Array; players: Player[]; units: Map<EntityId, Unit>; buildings: Map<EntityId, Building>;
  nodes: Map<EntityId, ResourceNode>; relic: { at: Vec; owner: PlayerId | null; claim: { by: PlayerId; left: number } | null };
  nextId: number; rng: () => number; events: GameEvent[]; result: Result | null }
type Result = { winners: PlayerId[]; reason: 'conquest' | 'time' | 'resign' }; // winners vazio = empate
type GameEvent = { t: 'hit' | 'shot' | 'death' | 'built' | 'collapse' | 'age' | 'relic' | 'underAttack';
  at: Vec; to?: Vec; player?: PlayerId; entity?: EntityId };
const TICK = 0.1;                            // segundos
export const balance: Balance;               // balance.json com tipo
export function makeRng(seed: number): () => number;
```

- [ ] **Step 1:** Criar o ramo: `git switch -c feat/rts-etapa-1`.
- [ ] **Step 2:** `bash .claude/scripts/web-scaffold.sh --starter three --title "Três Eras" --gitignore`, depois `npm ci`. Em `project.yaml`, definir `engine.name: Web` e a versão do Vite segundo `.claude/docs/effects-map.md`. Mover `makeRng` para `src/sim/rng.ts` e apagar o jogo de exemplo. `src/main.ts` fica só com um ecrã vazio do Three.js que instala `window.game`, e `boot.spec.ts` verifica apenas que abre sem erros. `npm run build` e `npm run smoke` passam.
- [ ] **Step 3:** Escrever `balance.json` com **todas** as tabelas da secção 5 do design (custos, vidas, tempos, danos, alcances, velocidades, bónus, eras, melhorias, pontos, relíquia, início). Acrescentar os valores que o design deixa abertos:

| Valor | |
|---|---|
| Lado do edifício, em casas | Centro 4, castelo 4, quinta 3, quartel 3, campo de tiro 3, estábulo 3, oficina 3, casa 2, armazém 2, ferreiro 2, torre 1 |
| Reservas | arbusto 150 (6 por base), árvore 100, mina da base 600, 2 minas centrais de 1500 |
| Visão, em casas | aldeão 5, tropas 7, cavaleiro 8, edifícios 6, Centro e torre 9, castelo 10 |
| Intervalo entre golpes | 1 s; catapulta 3 s (36 de dano por tiro) |
| Dano de não-cerco a edifícios | 0,25 |

- [ ] **Step 4:** Testes: `knight.cost` é `{food: 80, gold: 40}`; `townCenter.hp` é 3000; `ages[2].cost` é `{food: 500, gold: 300}`; cada `UnitKind` e `BuildingKind` tem entrada; `makeRng(7)` repete a mesma sequência. Correr `npx vitest run tests/unit/sim`: passa.
- [ ] **Step 5:** Commit `chore: base web do jogo e números de equilíbrio`.

### Task 2: Mapa

**Files:** Create: `src/sim/map.ts` · Test: `tests/unit/sim/map.test.ts`

**Interfaces — Produces:** `newGame(opts: { seed: number; players: { team: number; bot: boolean }[] }): GameState`; `isBlocked(s: GameState, x: number, y: number): boolean`; `footprint(b: Building): Vec[]`

- [ ] **Step 1: Testes que falham.** Para as sementes 1 a 20:
  - lado 64 com 2 jogadores, 88 com 3 e com 4;
  - cada jogador começa com 1 Centro, 5 aldeões, `{food: 200, wood: 200, gold: 0}`, 6 arbustos a menos de 10 casas, 1 mina a menos de 12 e pelo menos 20 árvores a menos de 14;
  - com 2 jogadores, rodar o mapa 180° devolve o mesmo mapa; com 4, 90°; com 3, usa-se a disposição de 4 com um canto vazio, mantendo os recursos;
  - a relíquia está em `size / 2` e há caminho livre de cada Centro até ela (procura em largura no teste);
  - a mesma semente dá o mesmo mapa.
- [ ] **Step 2:** Correr e ver falhar. **Step 3:** Implementar: gerar um setor e rodá-lo; bases a 20% dos cantos; bosques por manchas de ruído; `theme` pela semente. **Step 4:** Correr: passa. **Step 5:** Commit `feat: geração do mapa`.

### Task 3: Movimento

**Files:** Create: `src/sim/movement.ts` · Test: `tests/unit/sim/movement.test.ts`

**Interfaces — Produces:** `moveToward(s: GameState, u: Unit, goal: Vec, reach: number): boolean` (true quando chegou); `nearestReachable(s: GameState, from: Vec, goal: Vec): Vec`; `ejectUnits(s: GameState, cells: Vec[]): void`; `invalidatePaths(s: GameState): void`

- [ ] **Step 1: Testes que falham:** um lanceiro percorre 20 casas livres em 10 s (±0,3); contorna uma parede de casas bloqueadas; 20 unidades enviadas para o mesmo ponto acabam todas a menos de 4 casas dele e nenhuma a menos de 0,3 de outra; um destino dentro de uma árvore ou fechado leva a `nearestReachable`; `ejectUnits` deixa todas as unidades em casas livres.
- [ ] **Step 2:** Ver falhar. **Step 3:** Implementar com um campo de distâncias por casa de destino (Dijkstra em 8 direções, sem cortar cantos), guardado até `invalidatePaths`, e afastamento suave entre unidades. **Step 4:** Passa. **Step 5:** Commit `feat: movimento e caminhos`.

### Task 4: Aldeões e recursos

**Files:** Create: `src/sim/economy.ts` · Test: `tests/unit/sim/economy.test.ts`

**Interfaces — Produces:** `stepEconomy(s: GameState): void`; `assignIdle(s: GameState, p: Player): void`; `canAfford(p: Player, c: Cost): boolean`; `pay(p: Player, c: Cost): void`; `refund(p: Player, c: Cost, share: number): void`

- [ ] **Step 1: Testes que falham:**
  - junto a um arbusto, um aldeão recolhe 6 de comida em 10 s; com `gather1`, 7,2; com `gather1` e `gather2`, 8,4 (os bónus somam-se);
  - com 10 de carga entrega no Centro ou Armazém completo mais próximo e volta sozinho ao trabalho;
  - 20 aldeões em `balanced` repartem-se 9/7/4 por comida, madeira e ouro; em `wood`, 14 na madeira e 3 em cada outro;
  - um recurso esgotado desaparece, liberta a casa e o aldeão procura outro do mesmo tipo;
  - uma quinta ocupa só um aldeão e não se esgota; sem arbustos nem quintas livres, os da comida vão para a madeira;
  - um inimigo militar a menos de 5 casas faz o aldeão fugir para o Centro; volta ao trabalho 5 s depois de o perigo passar;
  - o total entregue soma a `score.economy` a dividir por 10.
- [ ] **Step 2:** Ver falhar. **Step 3:** Implementar. Uma ordem do jogador a um aldeão prevalece até terminar. **Step 4:** Passa. **Step 5:** Commit `feat: recolha automática de recursos`.

### Task 5: Construção

**Files:** Create: `src/sim/construction.ts` · Test: `tests/unit/sim/construction.test.ts`

**Interfaces — Consumes:** `canAfford`, `pay`, `refund`, `ejectUnits`, `invalidatePaths`. **Produces:** `canPlace(s: GameState, p: PlayerId, kind: BuildingKind, at: Vec): Reason | null`; `placeBuilding(s: GameState, p: PlayerId, kind: BuildingKind, at: Vec): Building`; `findFarmSpot(s: GameState, p: PlayerId): Vec | null`; `popCap(s: GameState, p: PlayerId): number`; `stepConstruction(s: GameState): void`

```ts
type Reason = 'resources' | 'age' | 'requirement' | 'population' | 'queueFull' | 'blocked'
  | 'limit' | 'notYours' | 'notVisible' | 'alreadyDone' | 'gameOver' | 'invalid';
```

- [ ] **Step 1: Testes que falham:**
  - uma casa demora 10 s com 1 aldeão, 5 s com 3 e 4 s com 4; um quinto não acelera;
  - a vida cresce com o progresso; só um edifício completo dá população, entrega ou treino;
  - `popCap`: 10 no início, +5 por casa, +10 pelo castelo, nunca acima de 50;
  - recusa sobre árvore, edifício, fora do mapa ou em terreno nunca visto (`blocked`), era insuficiente (`age`), 5.ª torre e 2.º castelo (`limit`), Centro da Vila (`invalid`);
  - cancelar devolve 75%; reparar de metade até ao total custa 25% do preço;
  - `findFarmSpot` devolve um lugar válido a menos de 8 casas do Centro ou de um Armazém, ou `null`;
  - colocar sobre 6 unidades afasta-as todas para casas livres;
  - uma construção sem trabalhadores chama os 2 aldeões mais próximos que não estejam a construir.
- [ ] **Step 2:** Ver falhar. **Step 3:** Implementar. **Step 4:** Passa. **Step 5:** Commit `feat: construção de edifícios`.

### Task 6: Treino, eras, melhorias e ordens

**Files:** Create: `src/sim/production.ts`, `src/sim/commands.ts` · Test: `tests/unit/sim/production.test.ts`, `tests/unit/sim/commands.test.ts`

**Interfaces — Produces:** `stepProduction(s: GameState): void`; `applyCommand(s: GameState, p: PlayerId, c: Command): Reason | null` (null = aceite; uma recusa nunca altera o estado); `checkCommand(s: GameState, p: PlayerId, c: Command): Reason | null`

```ts
type Command =
  | { t: 'move'; units: EntityId[]; to: Vec } | { t: 'attack'; units: EntityId[]; target: EntityId }
  | { t: 'attackNearest' }
  | { t: 'build'; kind: BuildingKind; at: Vec } | { t: 'buildFarm' }
  | { t: 'cancelBuild' | 'repair'; building: EntityId }
  | { t: 'train'; kind: UnitKind } | { t: 'priority'; value: Priority }
  | { t: 'advanceAge' } | { t: 'research'; up: Upgrade } | { t: 'resign' };
```

- [ ] **Step 1: Testes que falham:**
  - `train` escolhe o edifício certo com a fila mais curta; a sexta unidade na mesma fila dá `queueFull`; o cerco ocupa 3 de população; as unidades em fila contam para o limite;
  - uma unidade treinada nasce numa casa livre ao lado do edifício;
  - `advanceAge`: exige quartel completo e 300 de comida, demora 20 s, suspende o treino de aldeões e soma 150 pontos; Castelos exige 2 edifícios Feudais completos entre campo de tiro, estábulo, torre e ferreiro, contando dois do mesmo tipo;
  - cada melhoria demora 25 s e só se faz uma vez (`alreadyDone`); `gather2` exige `gather1` e a era dos Castelos; `health` aumenta também a vida atual das tropas em 20%;
  - com 50 de comida, dois `train villager` seguidos: o segundo dá `resources` e a comida fica a 0;
  - `move` com unidades de outro jogador ou inexistentes dá `notYours`; atacar um alvo não visível dá `notVisible`; coordenadas fora do mapa ou `NaN` dão `invalid`;
  - uma ordem recusada deixa o estado igual, comparado campo a campo.
- [ ] **Step 2:** Ver falhar. **Step 3:** Implementar; `applyCommand` chama sempre `checkCommand` primeiro. **Step 4:** Passa. **Step 5:** Commit `feat: treino, eras, melhorias e validação de ordens`.

### Task 7: Combate

**Files:** Create: `src/sim/combat.ts` · Test: `tests/unit/sim/combat.test.ts`

**Interfaces — Produces:** `stepCombat(s: GameState): void`; `damage(attacker: UnitKind | BuildingKind, target: UnitKind | BuildingKind, up: { attack: boolean }): number`

- [ ] **Step 1: Testes que falham:**
  - `damage`: lanceiro→cavaleiro 16, arqueiro→lanceiro 14, cavaleiro→arqueiro 21, lanceiro→casa 2, aríete→Centro 50, catapulta→casa 108, arqueiro→aríete 2,4;
  - com o mesmo custo (840 recursos), em 5 sementes: 12 lanceiros vencem 7 cavaleiros, 7 cavaleiros vencem 13 arqueiros, 13 arqueiros vencem 12 lanceiros;
  - um Centro sem defesa resiste a 10 lanceiros e cai com 3 aríetes escoltados por 6 lanceiros;
  - a catapulta fere todos os inimigos a 1,5 casas do impacto e nunca os aliados;
  - tropas paradas atacam quem entra na visão, param de perseguir a 8 casas de `guard` e voltam;
  - `attackMove` luta com o que encontra e segue caminho; o alvo morre a meio: atacam o inimigo visível mais próximo ou ficam paradas, sem erro; o alvo sai da visão: vão até à última posição e param;
  - mortes somam a `score.military` o custo a dividir por 5.
- [ ] **Step 2:** Ver falhar. **Step 3:** Implementar; edifícios que disparam escolhem o inimigo mais próximo. Dano aplicado em conjunto no fim do passo, para a ordem dos jogadores não dar vantagem. **Step 4:** Passa. **Step 5:** Commit `feat: combate`.

### Task 8: Relíquia, pontos e fim da partida

**Files:** Create: `src/sim/relic.ts`, `src/sim/scoring.ts` · Test: `tests/unit/sim/relic.test.ts`, `tests/unit/sim/scoring.test.ts`

**Interfaces — Produces:** `stepRelic(s: GameState): void`; `total(p: Player): number`; `teamTotal(s: GameState, team: number): number`; `eliminate(s: GameState, p: PlayerId, by: PlayerId | null): void`; `checkEnd(s: GameState): void`

- [ ] **Step 1: Testes que falham:**
  - relíquia: 8 s sozinho a menos de 4 casas toma-a; um inimigo na zona reinicia a contagem; mantém-se depois de sair; dá 1 de ouro por segundo, ou 0,5 a cada membro da equipa; 1 ponto por cada 2 s, uma só vez por equipa;
  - perder o Centro remove unidades e edifícios do jogador e dá 300 pontos a quem o destruiu, e nada pelo que desaba;
  - desistir em 1 contra 1 dá a vitória ao outro com `reason: 'resign'` e sem pontos extra; em equipa, `bot` passa a true e a base fica;
  - vitória quando só resta uma equipa com Centro; aos 720 s ganha a equipa com mais pontos; os eliminados contam na equipa, mas não ganham em todos contra todos; empate decide-se pela vida do Centro e, se persistir, `winners` fica vazio;
  - dois Centros destruídos no mesmo passo: decidem os pontos.
- [ ] **Step 2:** Ver falhar. **Step 3:** Implementar. **Step 4:** Passa. **Step 5:** Commit `feat: relíquia, pontuação e fim da partida`.

### Task 9: Visão, passo completo e sessão local

**Files:** Create: `src/sim/vision.ts`, `src/sim/step.ts`, `src/session/session.ts`, `src/session/localSession.ts` · Test: `tests/unit/sim/vision.test.ts`, `tests/unit/sim/step.test.ts`, `tests/unit/session/localSession.test.ts`

**Interfaces — Produces:**

```ts
interface PlayerView { tick: number; timeLeft: number; size: number; theme: GameState['theme'];
  me: Player; popCap: number; pop: number;
  others: { id: PlayerId; team: number; age: Age; alive: boolean; score: number; base: Vec }[];
  units: Unit[]; buildings: (Building & { stale: boolean })[]; nodes: ResourceNode[];
  relic: GameState['relic']; visible: Uint8Array; events: GameEvent[]; result: Result | null }
function viewFor(s: GameState, p: PlayerId): PlayerView;
function step(s: GameState, commands: { player: PlayerId; command: Command }[]): void;
interface Session { readonly me: PlayerId; send(c: Command): Reason | null;
  check(c: Command): Reason | null; /* sem enviar; para apagar botões */ view(): PlayerView;
  prevView(): PlayerView; alpha(): number /* 0..1 entre passos */;
  update(dt: number): void; pause(on: boolean): void; dispose(): void }
function localSession(seed: number): Session;
```

- [ ] **Step 1: Testes que falham:** `viewFor` nunca inclui unidades nem eventos inimigos fora da visão; um edifício já visto continua com `stale: true` e o estado da última vez; aliados partilham visão; árvores e minas são sempre visíveis; `base` vem sempre preenchida; 3000 passos com as mesmas ordens dão estados iguais; `events` é esvaziado a cada passo; `update(5)` avança no máximo 0,25 s; em pausa não avança; 1000 passos com 100 unidades em menos de 3 s.
- [ ] **Step 2:** Ver falhar. **Step 3:** Implementar. Ordem do passo: ordens, produção, construção, economia, combate, movimento, relíquia, eliminações, visão (a cada 5 passos), fim. A `LocalSession` junta os eventos de todos os passos entre duas leituras. **Step 4:** Passa. **Step 5:** Commit `feat: visão, passo da partida e sessão local`.

### Task 10: Bot e afinação

**Files:** Create: `src/bot/bot.ts`, `vitest.sim.config.ts`, `tests/simulation/bots.sim.ts` · Modify: `package.json` (`"sim": "vitest run --config vitest.sim.config.ts"`), `localSession.ts` · Test: `tests/unit/bot/bot.test.ts`

**Interfaces — Produces:** `type Plan = 'rush' | 'fastCastle' | 'boom'`; `newBot(plan: Plan, seed: number): Bot`; `Bot.think(v: PlayerView): Command[]`, chamada uma vez por segundo de jogo. O bot recebe só `PlayerView`, para não poder fazer batota.

| Plano | Aldeões | Avanço Feudal | Primeiro ataque |
|---|---|---|---|
| `rush` | 14 | quando puder, após 6 lanceiros | 6 lanceiros, cerca dos 3 min |
| `fastCastle` | 20 | assim que tiver 300 de comida | com cerco, após Castelos |
| `boom` | 26 | aos 18 aldeões | 20 tropas, cerca dos 7 min |

- [ ] **Step 1: Testes que falham:** a partir do início, cada plano tem quartel até aos 2 min e Feudal até aos 5; constrói casa quando faltam 3 ou menos de população; ao ver sobretudo cavaleiros, a maioria do treino seguinte são lanceiros (e o equivalente nos outros dois tipos); com inimigos junto à base, traz as tropas de volta; nenhuma ordem é recusada por `notYours` ou `invalid` em 5 partidas.
- [ ] **Step 2:** Ver falhar. **Step 3:** Implementar como lista de prioridades por plano. Dificuldade em `balance.json`: atraso de reação de 3 s e no máximo 2 ordens por segundo. **Step 4:** Passa.
- [ ] **Step 5:** Em `bots.sim.ts`, jogar 200 partidas (planos em rotação, lados trocados) e exigir: duração mediana entre 8 e 12 min, menos de 5% antes dos 5 min, nenhum plano com mais de 60% de vitórias nas partidas entre planos diferentes. Correr `npm run sim`; afinar **só** `balance.json` até passar, mantendo verdes os testes de combate. Registar no design os números que mudarem.
- [ ] **Step 6:** Commit `feat: bot com três estratégias`.

### Task 11: Modelos e cena 3D

**Files:** Create: `tools/asset-pipeline/build-models.mjs`, `data/catalog.json`, `src/client/assets.ts`, `src/client/scene/{scene,camera,terrain,units,buildings}.ts`, `assets/models/*.glb` · Modify: `src/main.ts`, `index.html`, `assets/provenance.yaml` · Test: `tests/unit/client/camera.test.ts`, `tests/integration/match.spec.ts`

**Interfaces — Produces:** `loadAssets(onProgress: (f: number) => void): Promise<Assets>`; `createScene(canvas: HTMLCanvasElement, a: Assets): { draw(s: Session, sel: ReadonlySet<EntityId>): void; camera: CameraRig; resize(): void }`; `CameraRig`: `pan(dx: number, dy: number)`, `zoom(factor: number, at: Vec)`, `centerOn(v: Vec)`, `toGround(px: number, py: number): Vec`, `toScreen(v: Vec): Vec`

`catalog.json`: por `UnitKind`, `BuildingKind` e `NodeKind`, `{ file, node, scale, clips?: { idle, walk, attack, death, work? } }`. O resto do código só conhece o catálogo.

- [ ] **Step 1:** Pedir ao dono autorização para transferir as versões **gratuitas** de KayKit Medieval Hexagon, Adventurers e Character Animations, indicando os tamanhos que a página mostrar. Extrair cada uma para a sua pasta em `assets/source/` (acrescentar ao `.gitignore`).
- [ ] **Step 2:** Listar nós e animações reais dos ficheiros e preencher o catálogo. Nesta etapa: aldeão = personagem sem armadura com ferramenta; lanceiro e cavaleiro = Knight (o cavaleiro 15% maior, com estandarte); arqueiro = Ranger; aríete e catapulta = modelos simples gerados pelo script, com a paleta KayKit. O que faltar assinala-se com `placeholder: true` na proveniência.
- [ ] **Step 3:** O script junta as malhas de cada personagem numa só, guarda só os clips usados e escreve `.glb`. Falha se o total passar 15 MB.
- [ ] **Step 4: Testes que falham:** `toGround(toScreen(v))` devolve `v` (±0,01) em 5 pontos e 3 níveis de zoom; a câmara não sai do mapa; o zoom mantém o ponto sob os dedos. Playwright, a 844×390 com `?seed=1&manual=1`: `window.game.step(100)` mostra 5 aldeões e um Centro, sem erros na consola; ao simular página escondida durante 60 s, `tick` não avança e, ao voltar, continua sem salto.
- [ ] **Step 5:** Implementar: câmara ortográfica inclinada, posições interpoladas com `prevView`, `view` e `alpha`, sombras simples, anel da cor do jogador com símbolo próprio, barra de vida só em feridos, terreno não visível escurecido. `main.ts` mantém o contrato de `hook.ts`, com `state` a devolver `PlayerView`.
- [ ] **Step 6:** Correr os testes, capturar `production/qa/evidence/etapa1-cena.png` e olhar para ela. Commit `feat: cena 3D com modelos KayKit`.

### Task 12: Controlos por toque

**Files:** Create: `src/client/input.ts`, `src/client/selection.ts` · Test: `tests/unit/client/input.test.ts`, `tests/unit/client/selection.test.ts`

**Interfaces — Produces:** `createGestures(cb: GestureHandlers): { down(id: number, x: number, y: number, t: number): void; move(...mesmos): void; up(...mesmos): void; cancel(id: number): void }` com `GestureHandlers = { tap(x, y); doubleTap(x, y); pan(dx, dy); pinch(factor, x, y) }`; `pick(v: PlayerView, at: Vec): Pick`; `groupAround(v: PlayerView, u: Unit): EntityId[]`; `sameKind(v: PlayerView, kind: UnitKind, onScreen: (p: Vec) => boolean): EntityId[]`; `orderFor(v: PlayerView, sel: ReadonlySet<EntityId>, at: Vec): Command | null`

`type Pick = { t: 'unit' | 'building'; id: EntityId; mine: boolean } | { t: 'ground'; at: Vec }`

- [ ] **Step 1: Testes que falham:**
  - menos de 10 px e 250 ms é toque; mais é arrastar; dois toques em 300 ms e 24 px são duplo toque;
  - com dois dedos nunca sai `tap`, mesmo levantando um de cada vez; `cancel` não produz nada;
  - `groupAround` escolhe só tropas próprias a 6 casas, sem aldeões; tocar num aldeão escolhe só esse;
  - `orderFor`: chão → `move`, inimigo → `attack`, sem seleção → `null`; aldeões num edifício próprio danificado → `repair`;
  - `pick` escolhe a unidade mais próxima num raio de toque de 22 px e prefere unidades a edifícios.
- [ ] **Step 2:** Ver falhar. **Step 3:** Implementar sobre eventos `pointer`. O duplo toque não atrasa o primeiro toque: a seleção do grupo é imediata e o segundo alarga-a. Unidades mortas saem da seleção. **Step 4:** Passa. **Step 5:** Commit `feat: controlos por toque`.

### Task 13: Interface da partida

**Files:** Create: `src/client/hud/{hud,buildMenu,trainMenu,villagerMenu,buildingPanel,minimap}.ts`, `src/client/hud/hud.css`, `src/client/strings.ts` · Test: `tests/integration/hud.spec.ts`

**Interfaces — Consumes:** `Session`, `CameraRig`, `Session.check`. **Produces:** `createHud(root: HTMLElement, s: Session, cam: CameraRig, ui: { sel: Set<EntityId> }): { update(): void }`

- [ ] **Step 1: Testes que falham (Playwright, 844×390):** a disposição segue a secção 4 do design; construir uma casa pelo menu, arrastar a sombra e confirmar desconta 50 de madeira; num lugar inválido a sombra fica vermelha e o confirmar desativado; "Quinta" coloca com um toque; sem recursos o botão fica apagado e diz o que falta ("Faltam 30 de madeira"); mudar a prioridade muda `me.priority`; "Atacar" envia todas as tropas; tocar no mini-mapa move a câmara; todos os botões têm 44×44 ou mais e nenhum se sobrepõe a 667×375.
- [ ] **Step 2:** Ver falhar.
- [ ] **Step 3:** Implementar. Aspeto: madeira escura e dourado do esboço aprovado, com letra legível ao sol. "Treinar" mostra custo e "Vence: cavalaria". Tocar num edifício próprio abre um painel com melhorias, reparar ou cancelar. O alerta "Estás a ser atacado" leva ao local. Aviso aos 10 minutos.
- [ ] **Step 4:** Passa; captura `etapa1-hud.png`, vista e guardada. **Step 5:** Commit `feat: interface da partida`.

### Task 14: Ecrãs, efeitos e prova no telemóvel

**Files:** Create: `src/client/screens.ts`, `src/client/scene/effects.ts`, `src/client/sound.ts` · Modify: `src/main.ts`, `package.json` (`"phone": "vite --host"`) · Test: `tests/integration/flow.spec.ts`, `tests/integration/perf.spec.ts`

**Interfaces — Consumes:** `PlayerView.events`, `Session`, `Assets`. **Produces:** `showScreen(name: 'home' | 'loading' | 'match' | 'end'): void`

- [ ] **Step 1: Testes que falham:** um toque em "Jogar" chega à partida; "Partida com amigos" aparece desativado com "Em breve"; telemóvel ao alto mostra "Roda o telemóvel" e a partida continua; desistir pede confirmação e mostra a derrota; o ecrã final mostra pontos por categoria e "Jogar outra vez" começa com outra semente; as três dicas aparecem só na primeira partida; o som só arranca após um toque e respeita o botão de silêncio.
- [ ] **Step 2:** Ver falhar.
- [ ] **Step 3:** Implementar. Efeitos: marca no destino, flecha com rasto, clarão de impacto, pó de construção e queda. Sons provisórios gerados por código (golpe, flecha, construção, alerta, era, vitória, derrota). Limite de 200 partículas; a resolução baixa sozinha quando a média passa 33 ms por imagem.
- [ ] **Step 4:** `perf.spec.ts`: com 100 unidades em combate, `renderer.info.render.calls` abaixo de 250 e abaixo de 300 mil triângulos.
- [ ] **Step 5:** Correr `npm test`, `npm run build` e `npm run sim`: tudo passa. Capturas de início, cada era, combate e fim em `production/qa/evidence/`.
- [ ] **Step 6:** Commit `feat: ecrãs, efeitos e fluxo completo contra o bot`.
- [ ] **Step 7: Decisão do dono.** `npm run phone` e o endereço da rede local, para jogar 3 partidas no telemóvel. Perguntar: é divertida? O que irrita? A imagem é fluida? Só com o sim dele se escreve o plano da etapa 2.
