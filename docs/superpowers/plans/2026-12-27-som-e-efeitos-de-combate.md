# Som e efeitos de combate — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar som gravado ao que hoje é mudo numa batalha, toques de trompa próprios a "Atacar" e "Recuar", e quatro efeitos pequenos (pó da marcha, carga, anéis das ordens, vibração), sem um único desenho ou triângulo a mais.

**Architecture:** As decisões de "o que soa em cada momento" vão para um módulo novo e puro, `src/client/feel.ts`, sem `AudioContext` nem three.js, testado sozinho. `src/client/sound.ts` continua a ser quem toca; `src/client/scene/effects.ts` continua a ser quem desenha, com os lotes que já tem. Os números ficam em `data/sound_feel.json`. Nada muda em `src/sim/`, `src/bot/`, `server/` nem `src/net/`.

**Tech Stack:** TypeScript, Web Audio, three.js, Vitest, Playwright; `tools/asset-pipeline/build-sounds.mjs` (Node, Chrome, `afconvert` do Mac).

**Spec:** `docs/superpowers/specs/2026-12-27-som-e-efeitos-de-combate-design.md`

## Global Constraints

- Assets só CC0, cada pacote de origem registado em `assets/provenance.yaml`. Reler a licença na página de cada ficheiro antes de o usar.
- **Nada é descarregado sem o sim do dono à lista exata** (Tarefa 2 pára para isso). Ninguém cria contas.
- `assets/sounds/effects.m4a` + `instruments.m4a` ≤ 1 MB no total.
- No máximo 250 desenhos e 300 mil triângulos: `tests/integration/perf.spec.ts` passa com o mesmo número de desenhos de antes. Nenhum `InstancedMesh`, `Batch` ou material novo.
- Teto de som: 7 sons a começar em 0,12 s (`VOICES`, `WINDOW` em `sound.ts`) mantém-se.
- Nada distingue o adversário do computador de uma pessoa; trompas e grito só para as ordens e tropas do próprio jogador.
- Textos em `src/client/strings.ts`, em português europeu. Botões ≥ 44 px, fora das zonas seguras.
- Números em `data/`, nunca no código. `npm run sim` **não** se corre (nenhuma regra muda; pedido do dono).
- Testes primeiro. Mudanças visíveis: imagem em `production/qa/evidence/`.
- Conventional Commits; cada commit termina com `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Nada de push, merge para `main` ou publicação sem ordem do dono.
- Outra sessão trabalha em `src/client/scene/`: aqui só se toca em `effects.ts` e em duas linhas de `scene.ts`, na Tarefa 7, a última de código.

## Review Focus

1. **Som desligado ou gravações ainda por chegar:** nenhum som novo rebenta; cada um tem substituto em código ou fica calado (`real()` devolve `false`). Teste na Tarefa 4.
2. **Cem tropas a morrer no mesmo instante:** um `cry`, não cem; o teto de 7 vozes não deixa as ordens (trompa) sem lugar. Teste na Tarefa 3 e 4.
3. **"Atacar" tocado repetidamente** (o jogador martela o botão): a trompa só toca quando há tropa livre; o anel não se acumula além dos 8. Teste na Tarefa 6.
4. **Telemóvel sem `navigator.vibrate`, ou que lança erro ao chamá-lo:** sem botão, sem erro. Teste na Tarefa 8.
5. **Página escondida e de volta** (o relógio salta): os intervalos de passo, casco e fogo não disparam uma rajada ao voltar. Teste na Tarefa 5.

---

## File Structure

| Ficheiro | Responsabilidade |
|---|---|
| `data/sound_feel.json` (novo) | Todos os volumes, ritmos, distâncias e intervalos do desenho, secções 3 e 4 |
| `src/client/feel.ts` (novo) | Puro: que som dá cada golpe e cada morte, portões de tempo, quem anda, encontro, carga, tropas livres, quem levanta pó |
| `src/client/buzz.ts` (novo) | Vibração: suporte, ligar e desligar, três toques |
| `src/client/sound.ts` | Toca os sons novos; chama `feel.ts` |
| `src/client/recordings.ts` | `play` aceita um nome qualquer e devolve `false` se não existir |
| `src/client/scene/effects.ts`, `scene.ts` | Pó da marcha, carga, anéis das ordens |
| `src/client/hud/hud.ts`, `src/main.ts`, `src/client/screens.ts`, `strings.ts` | Ligações: botões, trompa, anel, vibração |
| `tools/asset-pipeline/build-sounds.mjs`, `data/sound_catalog.json`, `data/sound_index.json`, `assets/sounds/effects.m4a`, `assets/provenance.yaml` | Os ficheiros de som |

---

### Task 1: Base em dia

**Files:** nenhum novo.

- [ ] **Step 1:** `git merge --ff-only feat/ataque-em-formacao` (traz `22cf72d`). Se não for fast-forward, parar e dizer ao dono.
- [ ] **Step 2:** `npm install && npm run test:unit` — Expected: tudo passa. Anotar o número de desenhos de hoje: `npm run build:single && npx playwright test tests/integration/perf.spec.ts` e guardar as linhas `most in one picture: … draw calls` e `near {…}` para comparar na Tarefa 9.
- [ ] **Step 3:** Copiar as gravações de origem para esta área: `cp -R "/Users/carloscarvalho/KarlKarvalho RTS/assets/source/sounds" assets/source/sounds` (está fora do git). Correr `node tools/asset-pipeline/build-sounds.mjs` e confirmar com `git status` que `data/sound_index.json` não mudou (o `.m4a` pode mudar em bytes; se mudar, `git checkout -- assets/sounds`).

### Task 2: Os ficheiros de som

**Files:**
- Modify: `tools/asset-pipeline/build-sounds.mjs`, `data/sound_catalog.json`, `data/sound_index.json`, `assets/sounds/effects.m4a`, `assets/provenance.yaml`
- Test: `tests/unit/client/recordings.test.ts`

**Interfaces:**
- Produces: em `data/sound_index.json`, `effects` passa a ter `bow` (3 gravações), `thunk` (3), `launch` (2), `ram` (3), `hoof` (4), `step` (4), `grunt` (4), `cry` (4), `shout` (2), `fire` (4) e, só se o dono o descarregar, `neigh` (2).
- Produces: em `data/sound_catalog.json`, cada entrada de `files` pode ser uma string (como hoje) ou `{ "file": string, "from"?: segundos, "mix"?: string, "mixAt"?: segundos }`.

- [ ] **Step 1: Pedir o sim do dono.** Mandar-lhe, em português simples, a lista exata do que se descarrega do opengameart.org (nome, autor, tamanho), tirada da tabela da secção 6 do desenho, coluna "Primeira escolha" quando é OGA e "Reserva" quando a primeira é freesound: Weapon Textures (2 × ~90 MB), Wood Wobbling & Rattling (140 KB), Swishes Sound Pack (385 KB), Horse Trotting (138 KB), Fantozzi's Footsteps (476 KB), Male Grunt/Yelling sounds (9,7 MB), Fire Crackling (253 KB); e dizer que `thunk` e `ram` saem de pacotes do rubberduck já presentes em `assets/source/sounds/wood-metal` ou da coleção `lavenderdotpet/CC0-Public-Domain-Sounds` (`25-CC0-bang-sfx`, `100-cc0-sfx-2`), que `shout` se faz sobrepondo gritos do pacote do HaelDB, e que `neigh` só entra se ele próprio descarregar freesound 269571. **Parar até ele responder.**
- [ ] **Step 2:** Descarregar o aprovado, cada pacote para a sua pasta nova e vazia em `assets/source/sounds/<pacote>/`. Reler a licença CC0 na página de cada um; o que não for CC0 não entra, e diz-se ao dono.
- [ ] **Step 3: Teste que falha**, em `recordings.test.ts`:

```ts
it('has every recording the battle asks for', () => {
  const need = { bow: 3, thunk: 3, launch: 2, ram: 3, hoof: 4, step: 4, grunt: 4, cry: 4, shout: 2, fire: 4 };
  for (const [name, n] of Object.entries(need)) expect((index.effects as Record<string, { takes: unknown[] }>)[name]?.takes.length, name).toBe(n);
});
it('keeps the sounds under a megabyte', () => {
  expect(statSync('assets/sounds/effects.m4a').size + statSync('assets/sounds/instruments.m4a').size).toBeLessThanOrEqual(1024 * 1024);
});
```

- [ ] **Step 4:** `npx vitest run tests/unit/client/recordings.test.ts` — Expected: FAIL, `bow` em falta.
- [ ] **Step 5:** Em `build-sounds.mjs`, aceitar a forma de objeto de `files`: `from` salta esses segundos antes de `trim` (que passa a não procurar o primeiro pico quando há `from`); `mix` soma uma segunda gravação a começar em `mixAt` segundos, antes de normalizar. As entradas em string ficam como estão.
- [ ] **Step 6:** Ouvir e escolher. Preencher `data/sound_catalog.json` com as 11 (ou 10) entradas novas em `effects`; `seconds`: bow 0.35, thunk 0.25, launch 0.9, ram 0.6, hoof 0.18, step 0.22, grunt 0.35, cry 0.6, neigh 1.2, shout 1.6, fire 0.5; `level` 1 em todas (afina-se na Tarefa 9). `hoof` e `step` são cortes com `from`; `launch` é rangido + silvo com `mix`; `shout` é dois ou três gritos com `mix`.
- [ ] **Step 7:** `node tools/asset-pipeline/build-sounds.mjs` — Expected: escreve os dois `.m4a` e o índice, sem o erro de 1 MB. Se passar, encurtar `seconds` de `shout`, `cry` e `fire` primeiro.
- [ ] **Step 8:** `npx vitest run tests/unit/client/recordings.test.ts` — Expected: PASS (incluindo o teste que já existe, "do not touch each other in the file").
- [ ] **Step 9:** Em `assets/provenance.yaml`, na entrada `assets/sounds/effects.m4a`, acrescentar a `source.vendor` e `source.product` cada autor e pacote usado, com o endereço da página, e atualizar `date`. Um pacote, uma menção; ficheiros soltos do freesound, um a um.
- [ ] **Step 10: Commit** — `feat: recordings for bows, siege, hooves, steps, voices and fire`

### Task 3: `feel.ts`, as decisões sem som

**Files:**
- Create: `data/sound_feel.json`, `src/client/feel.ts`
- Test: `tests/unit/client/feel.test.ts`

**Interfaces:**
- Produces (`src/client/feel.ts`):

```ts
export type Voice = 'hit' | 'ram' | 'bow' | 'launch' | 'thunk' | 'death' | 'cry' | 'neigh' | 'wreck' | 'grunt';
/** What a blow or a shot sounds like, by who gave it. */
export function strike(t: 'hit' | 'shot', kind: UnitKind | BuildingKind | undefined): Voice;   // hit: ram→'ram', else 'hit'; shot: catapult→'launch', else 'bow'
/** What a death sounds like. */
export function dying(kind: UnitKind | undefined): Voice[];   // ram, catapult→['wreck']; knight, paladin, horseArcher→['death','cry','neigh']; others→['death','cry']
/** Lets one through every so often; `now` in seconds. A jump back or forward in time never lets a burst through. */
export function gate(every: number): (now: number) => boolean;
/** One in `n`, counted. */
export function oneIn(n: number): () => boolean;
export interface Tread { hoof: { every: number; volume: number } | null; step: { every: number; volume: number } | null; creak: { every: number; volume: number } | null }
/** What an army on the move sounds like from `ear`. `was` is each unit's place one step before. */
export function tread(units: readonly Pick<Unit, 'id' | 'kind' | 'pos'>[], was: ReadonlyMap<EntityId, Vec>, ear: Vec, heat: number): Tread;
/** True the moment an attack of ours meets the enemy: a blow by one of ours who is attacking, after `calm` seconds without one, at most once every `every`. */
export function createEncounter(): (now: number, events: readonly GameEvent[], v: PlayerView) => boolean;
/** Our troops that are not yet attacking, and the middle of them; null when there are none. */
export function freeArmy(v: PlayerView): { units: Unit[]; middle: Vec } | null;
/** The first blow of a rider who has just ridden `run` tiles: where it landed. Fed every step. */
export function createCharges(): (now: number, v: PlayerView, events: readonly GameEvent[]) => Vec[];
/** Which of those walking on foot do so in a group: ids. */
export function marchers(walking: readonly { id: EntityId; at: Vec }[]): Set<EntityId>;
/** How many more specks of march dust may be born. */
export function dustLeft(alive: number): number;
/** Where a retreat gathers, as seen from the page: `rally` tiles from the base towards the middle of the map. */
export function rallySeen(v: PlayerView): Vec;
```

- Produces (`data/sound_feel.json`), valores do desenho:

```json
{
  "about": "How loud, how often and how near the sounds and small effects of a battle are. Read only by the page; not game rules.",
  "near": 11,
  "hot": 0.5,
  "tread": { "walks": 0.3, "hoof": { "most": 6, "every": [0.26, 0.11], "volume": 0.5 }, "step": { "least": 3, "most": 12, "every": 0.3, "volume": [0.18, 0.5] }, "creak": { "every": 0.9, "volume": 0.3 } },
  "voices": { "grunt_one_in": 4, "grunt_every": 0.35, "cry_every": 0.25 },
  "encounter": { "calm": 4, "every": 12 },
  "fire": { "most": 3, "every": [0.9, 0.35], "volume": 0.35 },
  "charge": { "run": 3, "every": 1.5, "shake": 0.035, "dust": 12 },
  "march_dust": { "least": 3, "apart": 2, "most": 40 },
  "calls": { "attack": [57, 62, 65], "retreat": [65, 57], "ring": { "size": 3, "life": 0.8, "gap": 0.25 } },
  "buzz": { "alarm": [60], "collapse": [40, 60, 40], "end": [120] },
  "flight": { "arrow": 13, "stone": 9 }
}
```

`hot` é por quanto se multiplica o volume de `tread` com o calor a 1. `every: [a, b]` vai de `a` (um só) a `b` (o máximo).

- [ ] **Step 1: Testes que falham**, `tests/unit/client/feel.test.ts`. Cada `it` com os valores do desenho:
  - `strike('hit','ram')` é `'ram'`; `strike('hit','knight')` é `'hit'`; `strike('shot','catapult')` é `'launch'`; `strike('shot','tower')` é `'bow'`; `strike('hit', undefined)` é `'hit'`.
  - `dying('knight')` contém `'cry'` e `'neigh'`; `dying('catapult')` é `['wreck']`; `dying('villager')` é `['death','cry']`.
  - dez mortes no mesmo instante: `const g = gate(0.25)`, dez chamadas com `now = 5` dão um `true`; em `5.26` volta a dar.
  - **Review Focus 5:** `gate(0.3)` com `now` a saltar de 5 para 900 dá um só `true`; a saltar de 900 para 2 (relógio para trás) dá `true` uma vez e não fica preso.
  - `oneIn(4)`: em 40 chamadas, 10 `true`.
  - `tread`: duas tropas a pé a andar perto → `step` é `null`; três → não é; trinta → o mesmo volume que doze (`0.5`); a 12 casas do ouvido → `null`; um cavaleiro a andar → `hoof.every` 0.26; seis ou vinte → 0.11; aldeões nunca contam; `heat` 1 → volumes a metade; uma tropa parada (mesma posição em `was`) não conta; uma tropa sem entrada em `was` não conta.
  - `createEncounter`: um `hit` de uma tropa nossa com ordem `attackMove`, num exército de duas, aos 10 s → `true`; outro aos 15 s → `false` (antes de 12 s); com golpes seguidos até aos 30 s → `false` (não houve 4 s de calma); golpe de uma tropa nossa com ordem `move` ou `idle` → `false`; golpe de um inimigo → `false`.
  - `freeArmy`: todas a atacar → `null`; uma livre → ela e o seu sítio; aldeões nunca contam; tropas de um parceiro de equipa não contam.
  - `createCharges`: um cavaleiro que andou 3,5 casas e bate → um sítio; outro golpe dele logo a seguir → nada; um que andou 1 casa → nada; dois cavaleiros a carregar com 0,5 s de diferença → só o primeiro (1,5 s); lanceiros nunca.
  - `marchers`: dois juntos → vazio; três a menos de 2 casas → os três; três a 5 casas uns dos outros → vazio.
  - `dustLeft(40)` é 0; `dustLeft(37)` é 3; `dustLeft(60)` é 0.
  - `rallySeen`: base em (10,10) num mapa de 64 → um ponto a `balance.formation.rally` casas da base, na direção de (32,32).
- [ ] **Step 2:** `npx vitest run tests/unit/client/feel.test.ts` — Expected: FAIL, módulo em falta.
- [ ] **Step 3:** Escrever `data/sound_feel.json` como acima e `src/client/feel.ts` com as assinaturas acima. Importa só tipos de `src/sim/`, `attacking` de `src/sim/commands`, `balance`, `MOUNTED` de `./assets` **não** (puxa three.js): definir aqui `const RIDERS = new Set<UnitKind>(['knight','paladin','horseArcher'])`. Sem `Math.random`, sem relógio: o tempo entra por parâmetro.
- [ ] **Step 4:** `npx vitest run tests/unit/client/feel.test.ts` — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: what a battle sounds like at each moment, worked out apart from the sound`

### Task 4: Golpes, disparos e mortes com as vozes novas

**Files:**
- Modify: `src/client/recordings.ts`, `src/client/sound.ts`
- Test: `tests/unit/client/sound.test.ts` (novo)

**Interfaces:**
- Consumes: `strike`, `dying`, `gate`, `oneIn` de `feel.ts`; `data/sound_feel.json`.
- Produces: `Recordings.play(name: string, …)` devolve `false` para um nome que não está no índice. `Sound` ganha `'bow' | 'thunk' | 'launch' | 'ram' | 'grunt' | 'cry' | 'neigh' | 'wreck' | 'shout' | 'hoof' | 'step' | 'creak' | 'fire' | 'attackCall' | 'retreatCall'`. `Sounds.play(s: Sound, volume?: number, after?: number): void` — `after` em segundos. `createSounds(make?: () => AudioContext)` — o parâmetro existe só para os testes; por omissão, `audioContext` de `../hook`.

- [ ] **Step 1: Testes que falham**, `sound.test.ts`, com um `AudioContext` de imitação que conta nós criados e as horas de `start` (ver como `tests/unit/client/music.test.ts` imita o contexto, e reutilizar):
  - `hear` com um `hit` de `ram` ao pé do ouvido: toca alguma coisa, e não é o som de `hit` (o substituto em código de `ram` começa abaixo de 200 Hz).
  - `hear` com um `shot` de `archer` a 13 casas do alvo: dois sons, o segundo 1 s depois (`flight.arrow` 13).
  - `hear` com dez `death` de `spearman` no mesmo sítio: no máximo 7 sons começados nesse instante (o teto), e um só `cry`.
  - **Review Focus 1:** antes de `wake()`, e com `turn(false)`, cada um dos `Sound` novos passa por `play` sem erro e sem criar nós; depois de `wake()` sem gravações carregadas (o `fetch` da imitação nunca responde), cada um toca o seu substituto ou nada, sem erro.
  - **Review Focus 2:** com o teto cheio por 7 golpes, `play('attackCall')` ainda toca.
- [ ] **Step 2:** `npx vitest run tests/unit/client/sound.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Em `recordings.ts`: `play(name: string, …)`; os tipos `Effect` e `Instrument` ficam para quem os quiser.
- [ ] **Step 4:** Em `sound.ts`:
  - `make` ganha os sons novos, cada um `if (real(nome, …)) return;` seguido do substituto em código: `bow` e `thunk` e `launch` reaproveitam o ruído de `arrow` e `stone` de hoje; `ram` é `thud` grave (`real('thud', t, v, 0.6)`) mais tom 90→40 Hz; `grunt`, `cry`, `neigh`, `shout`, `hoof`, `step`, `fire` não têm substituto (ficam calados); `wreck` é `planks` + `thud`; `creak` é a gravação que já existe.
  - `hear`: `hit` → `strike`; se a voz for `'hit'` e `grunt` deixar (um em 4, 0,35 s, só com `near > 0.5`), tocar também `grunt`. `shot` → `strike`; se for `'bow'` e houver `e.to`, tocar `thunk` a `0.4 × near` com `after = distância / flight.arrow`; se for `'launch'`, a queda da pedra (`thud`) com `after = distância / flight.stone`, em vez dos 0,55 s fixos de hoje. `death` → cada voz de `dying`; `cry` e `neigh` só com `near > 0.5` e pelo portão de 0,25 s.
  - `play`: os sons `attackCall`, `retreatCall` e `alarm` não contam para o teto nem são recusados por ele.
  - `arrow` e `stone` deixam de ser usados: tirá-los de `Sound` e de `make`.
- [ ] **Step 5:** `npx vitest run tests/unit/client` — Expected: PASS.
- [ ] **Step 6: Commit** — `feat: bows, rams, catapults and the fallen each have their own sound`

### Task 5: O exército a andar e o fogo

**Files:**
- Modify: `src/client/sound.ts`
- Test: `tests/unit/client/sound.test.ts`

**Interfaces:**
- Consumes: `tread`, `gate` de `feel.ts`; `sound_feel.json` (`near`, `tread`, `fire`).
- Produces: nada novo para fora; `Sounds.live(v, ear, dt)` mantém a assinatura.

- [ ] **Step 1: Testes que falham:**
  - três lanceiros a andar junto ao ouvido, `live` chamado durante 2 s em passos de 1/60: entre 5 e 8 `step` (um a cada 0,3 s); dois lanceiros: nenhum.
  - um cavaleiro a andar: `hoof` começa; parado: não.
  - um edifício nosso a 30% de vida a 5 casas do ouvido: `fire` toca pelo menos uma vez em 2 s; a 40%: nunca; a 30 casas: nunca.
  - **Review Focus 5:** um `live` com `dt = 600` (página voltou) dá no máximo um `step`.
- [ ] **Step 2:** `npx vitest run tests/unit/client/sound.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Em `live`: guardar a posição de cada tropa da vista quando `v.tick` muda (`was`), chamar `tread(v.units, was, ear, heat)` e, para cada um dos três, um contador próprio como o `beat` do trabalho dos aldeões (`-= Math.min(dt, 0.1)`), a tocar `hoof`, `step` ou `creak`. O fogo: contar edifícios com `progress >= 1`, não `stale`, não `farm`, com `hp / balance.buildings[kind].hp < 0.35` a menos de `near` casas do ouvido; com pelo menos um, tocar `fire` com o intervalo entre `fire.every[0]` e `[1]`. O limiar 0,35 é o `EMBER` de `effects.ts`: exportá-lo de lá não (puxa three.js); pô-lo em `sound_feel.json` como `"ember": 0.35` e fazer `effects.ts` lê-lo na Tarefa 7.
- [ ] **Step 4:** `npx vitest run tests/unit/client` — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: an army is heard coming, and a burning building crackles`

### Task 6: Trompas de "Atacar" e "Recuar", e o grito do encontro

**Files:**
- Modify: `src/client/sound.ts`, `src/client/hud/hud.ts`, `src/main.ts`
- Test: `tests/unit/client/sound.test.ts`, `tests/unit/client/hud.test.ts` (novo, se não houver teste do HUD; ver `tests/unit/client/styles.test.ts` e `tests/integration/flow.spec.ts` para o que já existe)

**Interfaces:**
- Consumes: `freeArmy`, `rallySeen`, `createEncounter` de `feel.ts`.
- Produces: `HudExtras` (em `hud.ts`) ganha `called?: (kind: 'attack' | 'retreat', at: Vec) => void`, chamado **depois** de `s.send` devolver sem recusa; para `'attack'`, só se `freeArmy(view)` (lido **antes** de enviar) não for `null`, com `at = middle`; para `'retreat'`, com `at = rallySeen(view)`.
- Produces: `main.ts` passa `called(kind, at) { sounds.play(kind === 'attack' ? 'attackCall' : 'retreatCall'); scene.call(at, kind); }` — `scene.call` nasce na Tarefa 7; até lá, só o som.

- [ ] **Step 1: Testes que falham:**
  - HUD: com `send` a devolver uma recusa, `called` não é chamado; com todas as tropas já a atacar, `called` não é chamado e o aviso "Ao ataque!" mantém-se; com uma tropa livre, `called('attack', meio)` uma vez. "Recuar" aceite: `called('retreat', ponto)`.
  - **Review Focus 3:** cinco toques seguidos em "Atacar" com uma tropa livre na vista de imitação que passa a "a atacar" depois do primeiro: `called` uma vez.
  - Som: `attackCall` cria três notas a subir e `retreatCall` duas a descer (ler as frequências dos osciladores do substituto, ou os `midi` pedidos à imitação das gravações): `calls.attack` e `calls.retreat` de `sound_feel.json`.
  - Som: `hear` com um `hit` de uma tropa nossa a atacar, depois de 4 s de calma, toca `shout`; 5 s depois, outro, não toca.
- [ ] **Step 2:** `npx vitest run tests/unit/client` — Expected: FAIL.
- [ ] **Step 3:** `sound.ts`: `attackCall` = as notas de `calls.attack` pela `horn` que já existe, a 0,2 s umas das outras, a última com 0,35 s, mais três batidas de `drum` (`recordings.play('drum', …)`, sem substituto); `retreatCall` = `calls.retreat`, a segunda com 0,6 s. `hear` ganha um quarto parâmetro `v: PlayerView` e chama o encontro; `main.ts` passa-lho.
- [ ] **Step 4:** `hud.ts`: os dois botões como em Interfaces. O clique num botão já toca `tap` (`main.ts`, linha do `ui.addEventListener('click'…)`): deixar estar, a trompa soa por cima.
- [ ] **Step 5:** `npx vitest run tests/unit/client && npx tsc --noEmit` — Expected: PASS.
- [ ] **Step 6: Commit** — `feat: a horn call for Attack and another for Retreat, and a war cry when the attack meets the enemy`

### Task 7: Pó da marcha, carga e anéis das ordens

**Files:**
- Modify: `src/client/scene/effects.ts`, `src/client/scene/scene.ts`, `src/main.ts`
- Test: `tests/unit/client/feel.test.ts` (já cobre `marchers`, `dustLeft`, `createCharges`)

**Interfaces:**
- Consumes: `marchers`, `dustLeft`, `createCharges` de `feel.ts`; `sound_feel.json` (`march_dust`, `charge`, `calls.ring`, `flight`, `ember`).
- Produces: `Effects.call(at: Vec, kind: 'attack' | 'retreat'): void` e `Effects.charge(at: Vec): void`; `Scene.call` e `Scene.charge` que os repassam.

- [ ] **Step 1:** Antes de tocar em `effects.ts`: `git fetch` não; ver `git log --oneline -3 feat/ataque-em-formacao -- src/client/scene/` e ler as notas em `/Users/carloscarvalho/Library/Application Support/Claude/side-session-notes/local_c13675fe-d2d7-4302-af6f-147bb6582df5/`. Se houver commits novos em `src/client/scene/` nesse ramo, trazê-los (`git merge feat/ataque-em-formacao`) antes de começar.
- [ ] **Step 2:** `effects.ts`:
  - `FLIGHT`, `LOB` e `EMBER` passam a ler `flight.arrow`, `flight.stone` e `ember` de `sound_feel.json`.
  - `Bit` ganha `march?: boolean`; em `draw`, no bloco "Hooves and wheels raise dust", acrescentar: das tropas `Drawn` a andar, a pé e não aldeãs, as de `marchers(...)` com `u.unit.id % 4 === Math.floor(now * 4) % 4` levantam uma partícula de `DUST` (`size: 0.09, life: 0.7, fall: 0.3, grow: 1.2, speed: 0.4`), enquanto `dustLeft(vivas com march)` der. Contar as vivas no ciclo que já percorre `bits`.
  - `call(at, 'attack')`: um anel `'#ff4a3a'`, `size` e `life` de `calls.ring`. `call(at, 'retreat')`: dois anéis `'#ffffff'`, o segundo com `born: now + calls.ring.gap`. Manter o corte a 8 anéis que `mark` já faz.
  - `charge(at)`: `burst(at, 0.2, charge.dust, DUST, { speed: 2, size: 0.16, life: 0.8, fall: 1, grow: 1 })` e `quake(at, charge.shake)`.
- [ ] **Step 3:** `main.ts`: um `createCharges()` por partida; a cada passo, depois de `scene.play(events)`, para cada sítio devolvido: `scene.charge(at)` e `sounds.play('neigh', perto)`. Ligar `scene.call(at, kind)` no `called` da Tarefa 6.
- [ ] **Step 4:** `npx tsc --noEmit && npx vitest run tests/unit/client` — Expected: PASS.
- [ ] **Step 5:** `npm run build:single && npx playwright test tests/integration/perf.spec.ts` — Expected: PASS, e as contagens de desenhos iguais às anotadas na Tarefa 1 (mais pó são mais triângulos no lote `puff`, nunca mais desenhos).
- [ ] **Step 6: Commit** — `feat: dust under a marching army, a charge that lands, and rings for Attack and Retreat`

### Task 8: Vibração

**Files:**
- Create: `src/client/buzz.ts`
- Modify: `src/client/screens.ts`, `src/client/strings.ts`, `src/client/hud/dom.ts` (ícone), `src/main.ts`
- Test: `tests/unit/client/buzz.test.ts`

**Interfaces:**
- Produces:

```ts
export interface Buzz { readonly able: boolean; readonly on: boolean; turn(on: boolean): void; pulse(what: 'alarm' | 'collapse' | 'end'): void }
/** `nav` is the browser's navigator; `store` remembers under 'tres-eras.vibra' ('sim' | 'nao'), on by default. */
export function createBuzz(nav?: { vibrate?: (p: number[]) => boolean }, store?: Pick<Storage, 'getItem' | 'setItem'>): Buzz;
```

- Produces: `ScreenActions` ganha `buzz(on: boolean): void`, `buzzOn(): boolean`, `buzzAble(): boolean`. Textos novos: `vibrationOn: 'Vibração ligada'`, `vibrationOff: 'Vibração desligada'`.

- [ ] **Step 1: Testes que falham**, `buzz.test.ts`:
  - **Review Focus 4:** sem `vibrate` no `nav`: `able` é `false`, `pulse` não faz nada nem lança; com um `vibrate` que lança erro: `pulse` não lança.
  - com `vibrate`: `pulse('collapse')` chama-o com `[40, 60, 40]`; depois de `turn(false)`, não chama; `turn(false)` grava `'nao'` e um `createBuzz` novo com o mesmo `store` começa desligado; um `store` que lança (navegação privada) não impede nada.
- [ ] **Step 2:** `npx vitest run tests/unit/client/buzz.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Escrever `buzz.ts`. Os padrões vêm de `sound_feel.json` (`buzz`).
- [ ] **Step 4:** `screens.ts`: um botão `secondary` igual ao da música, na mesma `page-row` do menu, só acrescentado quando `act.buzzAble()`. `main.ts`: `buzz.pulse('alarm')` onde hoje se toca `'alarm'` (`if (hud.alarmed())`), `'collapse'` quando chega um acontecimento `collapse` com `player === session.me`, `'end'` onde se toca `victory`/`defeat`.
- [ ] **Step 5:** `npx vitest run tests/unit/client && npx tsc --noEmit` — Expected: PASS. `tests/unit/client/styles.test.ts` (tamanhos dos botões) continua a passar.
- [ ] **Step 6: Commit** — `feat: the phone shakes when you are attacked, lose a building, or the match ends`

### Task 9: Ouvir, afinar e provar

**Files:**
- Modify: `data/sound_feel.json`, `data/sound_catalog.json` (`level`), `README.md`, o desenho (emenda "depois de construído")
- Create: `production/qa/evidence/som-po-da-marcha.png`, `som-carga.png`, `som-anel-atacar.png`, `som-anel-recuar.png`

- [ ] **Step 1:** `npm run dev`, abrir no browser com som, jogar uma partida: juntar lanceiros, arqueiros, cavaleiros, um aríete e uma catapulta; "Atacar"; deixar marchar e encontrar o inimigo; "Recuar". Ouvir cada som da tabela 3.1 do desenho pelo menos uma vez. Afinar `level` e os volumes e ritmos de `sound_feel.json` até nada tapar os golpes nem cansar; se `level` mudar, voltar a correr `build-sounds.mjs`.
- [ ] **Step 2:** Guardar as quatro imagens (pó da marcha, carga, anel de "Atacar", anel de "Recuar") em `production/qa/evidence/`.
- [ ] **Step 3:** `npm test && npm run build` — Expected: PASS. Comparar as linhas de `perf.spec.ts` com as da Tarefa 1: desenhos iguais.
- [ ] **Step 4:** `README.md`: uma frase em "Nesta versão" (o que se ouve agora, com ligação ao desenho) e os autores novos junto a "gravações de uso livre". No desenho, uma nota "Emendado depois de construído" com o que ficou diferente e o tamanho final dos dois ficheiros de som.
- [ ] **Step 5:** Deixar uma nota em `/Users/carloscarvalho/Library/Application Support/Claude/side-session-notes/local_c13675fe-d2d7-4302-af6f-147bb6582df5/` com: ficheiros tocados em `src/client/scene/`, o ficheiro novo `data/sound_feel.json`, e que `Sounds.hear` e `HudExtras` mudaram de forma.
- [ ] **Step 6: Commit** — `docs: what the battle sounds like now, with the pictures` — e dizer ao dono o tamanho final dos sons, o que ficou por fazer (`neigh`, se não o descarregou) e que nada foi enviado nem junto a `main`.
