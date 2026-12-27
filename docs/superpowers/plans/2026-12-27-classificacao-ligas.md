# Classificação e ligas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada partida do "Jogar" mexe nos pontos de liga do jogador, calculados e guardados pelo servidor, e ele vê o seu emblema e uma tabela.

**Architecture:** Todas as partidas do "Jogar" passam a correr no servidor, contra uma pessoa ou contra um de um elenco fixo de 200 adversários do computador; nada do que chega ao telemóvel os distingue. As contas (Elo, ligas, elenco) são ficheiros puros em `server/`; `server/lobby.ts` continua síncrono e fala com um "livro" em memória; `server/index.ts` é o único que conhece a base de dados (Firestore, pela API REST com `fetch`) e o relógio.

**Tech Stack:** TypeScript 7, Vite 8, `ws` 8, Vitest 5, Playwright 1.64, Node 24 (`fetch` e `node:crypto` nativos).

**Spec:** `docs/superpowers/specs/2026-12-27-classificacao-ligas-design.md`. Ler antes de começar; este plano cita secções dele.

## Global Constraints

- "Num jogo encontrado por "Jogar", nada pode mostrar que o adversário é o computador": tempo de procura, atraso, pontos, tabela, desforra, mensagens da rede.
- O servidor nunca acredita no telemóvel: pontos, liga, lugar, adversário e resultado nascem no servidor.
- Não tocar em `src/sim/`, `src/bot/`, `data/game_balance.json`, na HUD da partida, na cena nem nos sons (projetos 2 e 3 em paralelo).
- `PROTOCOL` sobe uma vez, de 7 para 8 (tarefa 5). Se outro ramo já o tiver subido ao juntar, fica o número seguinte ao maior.
- Números em `data/ranking.json`, nunca no código. Textos em `src/client/strings.ts`, em português europeu.
- Nenhuma dependência nova: Firestore por REST com `fetch`.
- `server/lobby.ts` não conhece rede, relógio nem base de dados.
- Não se guarda email, endereço de rede, localização, aparelho nem partidas.
- Base de dados em baixo não impede ninguém de jogar.
- Botões com pelo menos 44 px, fora das zonas seguras; tudo cabe em 568×320.
- Testes primeiro. Unitários: `npx vitest run <ficheiro>`. Integração: `npm run test:e2e`.
- Mudança visível: vê-la a correr e guardar a imagem em `production/qa/evidence/`.
- Conventional Commits. Não publicar (`./deploy.sh`), não fazer push nem merge sem ordem do dono.

## Review Focus

1. Jogador fecha a página a meio de uma partida contra o elenco: a partida não fica parada nem se perde; ao fim de 180 s conta como derrota, uma só vez (tarefa 7).
2. Base de dados em baixo ao chegar o `hi`: entra, joga, e o ecrã final diz que os pontos não mudaram; nada rebenta (tarefas 7 e 10).
3. Dois telemóveis com a mesma alcunha na tabela: duas linhas, cada uma no seu lugar, só uma marcada "tu" (tarefa 9).
4. O mesmo telemóvel aberto em dois separadores a meio da procura: o antigo recebe `moved`, o novo não fica em duas filas nem em duas partidas (tarefa 6).
5. Mudança de dia (UTC) com o servidor ligado: o limite de 3 partidas por adversário recomeça e o elenco oscila uma vez, não uma por jogador que entra (tarefas 2 e 7).

## Ficheiros

| Ficheiro | Papel |
|---|---|
| `data/ranking.json` (novo) | Todos os números da liga |
| `server/rating.ts` (novo) | Elo, ligas e as regras de uma partida que conta. Puro |
| `server/cast.ts` (novo) | O elenco: criá-lo, oscilá-lo, escolher um adversário. Puro |
| `server/book.ts` (novo) | O "livro": registos em memória de quem está ligado e do elenco; síncrono |
| `server/store.ts` (novo) | A interface da base de dados e a forma em memória |
| `server/firestore.ts` (novo) | A forma Firestore, por REST |
| `server/match.ts` | Força do computador por lugar; partida que conta nunca fica parada |
| `server/lobby.ts` | Fila do "Jogar", pontos no fim, desforra do elenco |
| `server/index.ts` | Liga livro, base de dados, relógio e tabela |
| `src/net/protocol.ts` | Mensagens novas, `PROTOCOL` 8 |
| `src/client/league.ts` (novo) | O emblema e a linha de pontos |
| `src/client/tablescreen.ts` (novo) | A janela da tabela |
| `src/main.ts`, `src/client/screens.ts`, `profilescreen.ts`, `strings.ts`, `screens.css` | Ligar tudo na página |

Tipos partilhados por várias tarefas (definidos na tarefa indicada):

```ts
// src/net/protocol.ts (tarefa 5)
export const LEAGUES = ['iron', 'bronze', 'silver', 'gold', 'diamond', 'legend'] as const;
export type League = typeof LEAGUES[number];
/** `league` null e `left` > 0 enquanto por classificar; `next`: pontos da liga seguinte, null na última. */
export interface Standing { points: number; league: League | null; left: number; next: number | null }
export interface Row { pos: number; name: string; look: Look; league: League; points: number; me?: true }

// server/store.ts (tarefa 3)
export interface Rec { name: string; look: Look; points: number; counted: number; won: number; day: number; met: { id: string; day: number }[] }
```

---

### Task 1: Os números e as contas da liga

**Files:**
- Create: `data/ranking.json`, `server/rating.ts`
- Test: `tests/unit/server/rating.test.ts`

**Interfaces:**
- Produces:
  - `leagueOf(points: number): League`, `standing(r: { points: number; counted: number }): Standing`
  - `type Why = 'short' | 'same' | 'away' | 'off'`
  - `interface Side { points: number; counted: number; met: { id: string; day: number }[]; id: string; weight?: number }` (`weight` fixa o peso, usado pelo elenco)
  - `interface Ended { winner: 0 | 1 | null; seconds: number; resigned: 0 | 1 | null; awayAtEnd: [boolean, boolean]; day: number }`
  - `settle(two: [Side, Side], e: Ended): [Moved, Moved]`, com `interface Moved { points: number; counts: boolean; won: boolean; why?: Why }`
  - (`League` e `Standing` vivem aqui até à tarefa 5 os mudar para `src/net/protocol.ts`.)

`data/ranking.json`, com os valores do desenho (secções 3 a 7):

```json
{
  "start": 1000, "placement": 5, "weight": { "placement": 40, "usual": 24, "cast": 12 }, "scale": 400,
  "leagues": [{ "id": "iron", "from": 0 }, { "id": "bronze", "from": 900 }, { "id": "silver", "from": 1050 }, { "id": "gold", "from": 1200 }, { "id": "diamond", "from": 1350 }, { "id": "legend", "from": 1500 }],
  "short": 120, "sameADay": 3, "remember": 10, "away": 180,
  "queue": { "close": 150, "least": 5 },
  "cast": { "size": 200, "seed": 1927, "home": [750, 900, 1050, 1200, 1350, 1500], "spread": 60, "drift": 12, "pull": 0.15, "nearest": 5 },
  "table": { "top": 10, "around": 2, "fresh": 60 }, "forgetAfterDays": 180
}
```

- [ ] **Step 1: Testes que falham**, em `tests/unit/server/rating.test.ts`:

```ts
const side = (points: number, counted = 20, id = 'a', met: Side['met'] = []): Side => ({ points, counted, met, id });
const ended = (o: Partial<Ended> = {}): Ended => ({ winner: 0, seconds: 600, resigned: null, awayAtEnd: [false, false], day: 100, ...o });

it('iguais: quem ganha sobe 12 e quem perde desce 12', () => { const [a, b] = settle([side(1000), side(1000, 20, 'b')], ended()); expect([a.points, b.points]).toEqual([1012, 988]); });
it('nas 5 primeiras o peso é 40', () => { expect(settle([side(1000, 2), side(1000, 20, 'b')], ended())[0].points).toBe(1020); });
it('ganhar a um mais forte dá mais', () => { expect(settle([side(1000), side(1200, 20, 'b')], ended())[0].points).toBe(1018); });
it('empate entre iguais não mexe, e conta', () => { const [a] = settle([side(1000), side(1000, 20, 'b')], ended({ winner: null })); expect(a).toMatchObject({ points: 1000, counts: true, won: false }); });
it('os pontos nunca descem de 0', () => { expect(settle([side(5), side(5, 20, 'b')], ended({ winner: 1 }))[0].points).toBe(0); });
it('desistência antes dos 120 s: quem desiste perde e conta-lhe, quem ganha não recebe nem lhe conta', () => {
  const [a, b] = settle([side(1000), side(1000, 20, 'b')], ended({ winner: 0, resigned: 1, seconds: 119 }));
  expect(a).toMatchObject({ points: 1000, counts: false, why: 'short' }); expect(b).toMatchObject({ points: 988, counts: true });
});
it('a quarta partida do dia contra o mesmo não mexe em ninguém', () => {
  const met = [1, 2, 3].map(() => ({ id: 'b', day: 100 }));
  const [a, b] = settle([side(1000, 20, 'a', met), side(1000, 20, 'b')], ended());
  expect(a).toMatchObject({ points: 1000, counts: false, why: 'same' }); expect(b).toMatchObject({ points: 1000, counts: false, why: 'same' });
});
it('três de ontem não contam para hoje', () => { const met = [1, 2, 3].map(() => ({ id: 'b', day: 99 })); expect(settle([side(1000, 20, 'a', met), side(1000, 20, 'b')], ended())[0].points).toBe(1012); });
it('vitória do substituto com o jogador fora: ele não recebe, o adversário perde', () => {
  const [a, b] = settle([side(1000), side(1000, 20, 'b')], ended({ awayAtEnd: [true, false] }));
  expect(a).toMatchObject({ points: 1000, counts: false, why: 'away' }); expect(b.points).toBe(988);
});
it('derrota com o jogador fora conta', () => { expect(settle([side(1000), side(1000, 20, 'b')], ended({ winner: 1, awayAtEnd: [true, false] }))[0]).toMatchObject({ points: 988, counts: true }); });
it('ligas e classificação', () => {
  expect([0, 899, 900, 1049, 1050, 1200, 1350, 1500, 2400].map(leagueOf)).toEqual(['iron', 'iron', 'bronze', 'bronze', 'silver', 'gold', 'diamond', 'legend', 'legend']);
  expect(standing({ points: 1020, counted: 2 })).toEqual({ points: 1020, league: null, left: 3, next: null });
  expect(standing({ points: 1132, counted: 9 })).toEqual({ points: 1132, league: 'silver', left: 0, next: 1200 });
  expect(standing({ points: 1600, counted: 9 }).next).toBeNull();
});
```

- [ ] **Step 2:** `npx vitest run tests/unit/server/rating.test.ts` → FALHA (módulo não existe).
- [ ] **Step 3: Implementar `server/rating.ts`.** Elo: esperado `1 / (1 + 10 ** ((outro - eu) / scale))`; variação `Math.round(peso * (resultado - esperado))`, com peso `side.weight ?? (counted < placement ? weight.placement : weight.usual)`. `settle` não altera os `Side`: devolve o que mudar. A regra do mesmo adversário olha para `two[0].met` com `id === two[1].id && day === e.day`, e para o inverso; basta um dos lados ter 3.
- [ ] **Step 4:** correr de novo → PASSA.
- [ ] **Step 5: Commit** `feat: the sums of the league, from data/ranking.json`.

### Task 2: O elenco

**Files:**
- Create: `server/cast.ts`
- Test: `tests/unit/server/cast.test.ts`

**Interfaces:**
- Consumes: `data/ranking.json` (`cast`), `data/opponents.json` (`first`, `surname`, `nick`, `tail`), `CHOICES`, `LOOK_PARTS`, `PLAIN` de `src/net/look.ts`, `CIVS`, `cleanName`, `makeRng` de `src/sim/rng.ts`.
- Produces:
  - `interface Member { id: string; name: string; look: Look; civ: Civ; level: number; points: number }` (`id` é `c0` … `c199`)
  - `interface CastDoc { day: number; members: Member[] }`
  - `newCast(day: number): CastDoc` — sempre o mesmo para a mesma semente
  - `drift(c: CastDoc, today: number): boolean` — altera no sítio; devolve se mexeu
  - `pick(c: CastDoc, me: { points: number; counted: number; met: { id: string }[] }, rng: () => number): Member`

- [ ] **Step 1: Testes que falham:**

```ts
it('200 membros, sempre os mesmos, com nomes diferentes e limpos', () => {
  const a = newCast(100), b = newCast(100); expect(a).toEqual(b); expect(a.members).toHaveLength(200);
  expect(new Set(a.members.map(m => m.name.toLowerCase())).size).toBe(200);
  for (const m of a.members) { expect(cleanName(m.name)).toBe(m.name); expect(m.name.length).toBeLessThanOrEqual(14); }
});
it('há membros de todas as forças, e os pontos seguem a força', () => {
  const { members } = newCast(100);
  for (let l = 0; l <= 5; l++) { const of = members.filter(m => m.level === l); expect(of.length).toBeGreaterThan(15); for (const m of of) expect(Math.abs(m.points - R.cast.home[l])).toBeLessThanOrEqual(R.cast.spread); }
});
it('oscila uma vez por dia e fica perto da força', () => {
  const c = newCast(100), before = c.members.map(m => m.points);
  expect(drift(c, 100)).toBe(false); expect(drift(c, 101)).toBe(true); expect(c.day).toBe(101); expect(c.members.map(m => m.points)).not.toEqual(before); expect(drift(c, 101)).toBe(false);
  for (let d = 102; d < 500; d++) drift(c, d);
  for (const m of c.members) expect(Math.abs(m.points - R.cast.home[m.level])).toBeLessThan(150);
});
it('muitos dias de uma vez dão o mesmo que um a um', () => { const a = newCast(100), b = newCast(100); drift(a, 130); for (let d = 101; d <= 130; d++) drift(b, d); expect(a).toEqual(b); });
it('escolhe entre os 5 de pontos mais próximos que não encontrou', () => {
  const c = newCast(100), by = [...c.members].sort((x, y) => Math.abs(x.points - 1100) - Math.abs(y.points - 1100)), met = by.slice(0, 3).map(m => ({ id: m.id }));
  for (let i = 0; i < 50; i++) expect(by.slice(3, 8)).toContain(pick(c, { points: 1100, counted: 9, met }, makeRng(i)));
});
it('a primeira partida de sempre é contra a força 0', () => { for (let i = 0; i < 20; i++) expect(pick(newCast(100), { points: 1000, counted: 0, met: [] }, makeRng(i)).level).toBe(0); });
```

- [ ] **Step 2:** correr → FALHA.
- [ ] **Step 3: Implementar.** Nomes pelas mesmas oito maneiras de `src/client/opponents.ts` (`ways`), sem repetir. A oscilação de um dia usa `makeRng(seed + dia)`: `points += round((home - points) * pull + (rng() * 2 - 1) * drift)`; vários dias aplicam-se um a um.
- [ ] **Step 4:** correr → PASSA.
- [ ] **Step 5: Commit** `feat: a standing cast of opponents for the computer`.

### Task 3: A base de dados, em memória

**Files:**
- Create: `server/store.ts`
- Test: `tests/unit/server/store.test.ts`

**Interfaces:**
- Produces:
  - `keyOf(token: string): string` — SHA-256 em hexadecimal, com `node:crypto`
  - `Rec` (acima) e `interface Listed { key: string; name: string; look: Look; points: number }`
  - ```ts
    export interface Store {
      get(key: string): Promise<Rec | null>;
      put(key: string, r: Rec): Promise<void>;
      remove(key: string): Promise<void>;
      /** Só quem já tem liga (counted >= placement), mais pontos primeiro. */
      top(n: number): Promise<Listed[]>;
      /** Os n logo acima e os n logo abaixo de uns pontos, sem `key`. */
      near(points: number, key: string, n: number): Promise<{ above: Listed[]; below: Listed[] }>;
      /** Quantos com liga têm mais pontos. */
      ahead(points: number): Promise<number>;
      cast(): Promise<CastDoc | null>; saveCast(c: CastDoc): Promise<void>;
      /** Apaga quem não joga desde antes desse dia; devolve quantos. */
      sweep(before: number): Promise<number>;
    }
    export function memoryStore(): Store
    ```

- [ ] **Step 1: Testes que falham** (uma função `contract(make: () => Store)` exportada do teste, para a tarefa 10 a reutilizar): `get` de chave desconhecida é `null`; `put` e `get` devolvem uma cópia igual; `top(2)` ordena por pontos e exclui quem tem `counted: 4`; `near(1100, 'eu', 2)` dá os dois acima por ordem crescente de distância e os dois abaixo, sem `'eu'`; `ahead(1100)` conta só quem tem liga; `remove` apaga; `sweep(50)` apaga `day: 49` e deixa `day: 50`; `cast()` é `null` até `saveCast`; `keyOf('abc')` tem 64 caracteres, é estável e diferente de `keyOf('abd')`.
- [ ] **Step 2:** correr → FALHA.
- [ ] **Step 3: Implementar `memoryStore`** com um `Map`.
- [ ] **Step 4:** correr → PASSA.
- [ ] **Step 5: Commit** `feat: what the server keeps of a player, behind one interface`.

### Task 4: Partidas que contam nunca ficam paradas

**Files:**
- Modify: `server/match.ts`
- Test: `tests/unit/server/match.test.ts`

**Interfaces:**
- Produces: `createMatch(o: { seed: number; rated?: boolean; seats: { team: number; bot: boolean; civ?: Civ | null; level?: number }[] })`; em `ServerMatch`: `awayFor(p: PlayerId): number` (segundos seguidos fora, 0 se presente) e `awayAtEnd(p: PlayerId): boolean`.

- [ ] **Step 1: Testes que falham:**
  - `rated: true`, um lugar de pessoa e um de computador: `loaded(0)`, `away(0)`, 30 s de `step()` → `state.tick` avançou cerca de 300 e `over` é falso (hoje ficaria parado).
  - o mesmo sem `rated` → `state.tick` não avança (regra antiga intacta).
  - `rated`: aos 10 s fora `botPlays(0)` é verdadeiro; `back(0)` → falso; `awayFor(0)` volta a 0.
  - `level: 0` num lugar de computador cria-o com `newBot(plano, semente, 0)` (verificar por `vi.spyOn` no módulo do bot, ou comparando o estado ao fim de 60 s com o de `level: 5`: diferentes).
  - `awayAtEnd(0)` é verdadeiro quando o resultado chega com o jogador fora.
- [ ] **Step 2:** correr → FALHA.
- [ ] **Step 3: Implementar.** Com `rated`, o ramo `if (!here)` não pausa; o substituto entra aos `data.botAfter` com a força habitual. Um lugar de computador usa `seat.level` quando dado.
- [ ] **Step 4:** `npx vitest run tests/unit/server/match.test.ts` → PASSA, com os testes antigos.
- [ ] **Step 5: Commit** `feat: a match that counts goes on while its player is away`.

### Task 5: Mensagens novas, `PROTOCOL` 8

**Files:**
- Modify: `src/net/protocol.ts`, `server/rating.ts` (passa a importar `League`, `Standing` daqui)
- Test: `tests/unit/net/protocol.test.ts`

**Interfaces:**
- Produces, em `src/net/protocol.ts`: `PROTOCOL = 8`; `LEAGUES`, `League`, `Standing`, `Row` (acima); `Why = 'short' | 'same' | 'away' | 'off'`;
  - `Rival` ganha `league: League | null`
  - `ToPage` `hi` ganha `rank: Standing | null` (null: base de dados em baixo)
  - `ToPage` novo: `{ t: 'rated'; before: Standing; after: Standing; why?: Why }`, `{ t: 'table'; top: Row[]; near: Row[]; me: number | null }`, `{ t: 'forgot' }`
  - `ToServer` novo: `{ t: 'table' }`, `{ t: 'forget' }`
  - O lugar na tabela vem só em `table` (o desenho deixa a forma das mensagens a quem constrói).

- [ ] **Step 1: Teste que falha:** `expect(PROTOCOL).toBe(8)`; `LEAGUES` tem os seis ids pela ordem de `data/ranking.json`.
- [ ] **Step 2:** correr → FALHA.
- [ ] **Step 3: Implementar** os tipos; onde o código antigo constrói `hi` e `go`, pôr `rank: null` e `league: null` para compilar.
- [ ] **Step 4:** `npx tsc --noEmit && npx vitest run tests/unit` → PASSA.
- [ ] **Step 5: Commit** `feat!: the messages of the league (protocol 8)`.

### Task 6: O livro e a fila do "Jogar"

**Files:**
- Create: `server/book.ts`
- Modify: `server/lobby.ts`, `data/online.json` (nada ainda; só leitura)
- Test: `tests/unit/server/book.test.ts`, `tests/unit/server/lobby.test.ts`

**Interfaces:**
- Consumes: tarefas 1 a 5.
- Produces:
  - ```ts
    export interface Book {
      /** O dia de hoje (UTC, dias desde 1970); oscila o elenco quando muda. */
      today(day: number): void;
      /** O que a base de dados tem desta pessoa: null se nada, undefined se não se conseguiu ler. */
      learn(key: string, rec: Rec | null | undefined): void;
      /** Null quando não se conseguiu ler: esta visita não conta. */
      of(key: string): Rec | null;
      drop(key: string): void;
      readonly cast: CastDoc;
      /** Aplica uma partida acabada; `b` é a chave de uma pessoa ou o id de um do elenco. */
      end(a: string, b: string, e: Ended): [Moved, Moved];
      /** O que mudou desde a última pergunta, para gravar. */
      changed(): { recs: { key: string; rec: Rec }[]; cast: boolean };
      forget(key: string): void; readonly forgotten: string[];
    }
    export function createBook(cast: CastDoc, day: number): Book
    ```
  - `createLobby(rng?: () => number, book?: Book): Lobby` — sem livro, cria um com `newCast(0)`.
  - `Lobby.hear(line, raw, key?: string)`: `index.ts` passa a chave (`keyOf(token)`) com cada `hi`.
  - Uma pessoa nova no livro começa com `{ points: start, counted: 0, won: 0, met: [] }`; só fica "mudada" (para gravar) depois da primeira partida que lhe conta ou em que perde pontos.

- [ ] **Step 1: Testes do livro que falham:** `end` entre duas pessoas atualiza `points`, `counted`, `won`, `day` e acrescenta ao `met` de cada uma (no máximo `remember`); contra `c12` atualiza os pontos do membro com `weight.cast` e marca `cast: true` em `changed()`; `changed()` esvazia-se depois de lido; `of` de quem foi aprendido como `undefined` é `null` e `end` devolve `why: 'off'` sem mexer em ninguém; `today(d+1)` oscila o elenco uma vez.
- [ ] **Step 2: Testes da fila que falham**, em `lobby.test.ts` (a classe `Friend` passa a enviar a chave; acrescentar `seek(f)` = `f.say({ t: 'find' })`):
  - sozinho: nenhum `go` antes de 5 s; um `go` até aos 11 s; `players[1 - me]` tem nome do elenco e `league` não nula; nenhum campo `bot`.
  - duas pessoas a procurar ao mesmo tempo com pontos iguais: ambas recebem `go` uma com a outra, não antes de 5 s.
  - A procura aos 0 s com espera sorteada de 6 s, B entra aos 3 s: juntam-se aos 8 s (a espera de A estica).
  - A com espera 6 s, B entra aos 5,5 s: juntam-se aos 10,5 s (a espera de A estica, porque 10,5 não passa de 11).
  - A com espera 7 s, B entra aos 6,5 s: esticar daria 11,5, que passa de 11; A recebe o elenco aos 7 s e B continua a sua espera.
  - pontos a 400 de distância: não se juntam nos primeiros segundos, juntam-se antes do fim da espera do primeiro.
  - primeira partida de sempre (`counted: 0`, sem registo): com outra pessoa à espera, recebe mesmo assim o elenco de força 0.
  - `stop` durante a procura: `stopped`, e nenhum `go` depois.
  - Review Focus 4: segundo `hi` com o mesmo token a meio da procura → o antigo recebe `moved`; um só `go`, uma só partida (`lobby.size.matches === 1`).
  - `hi` responde com `rank` igual a `standing(rec)`; com o livro a `undefined`, `rank: null`.
  - servidor cheio (`data.matches` partidas): `no` com `why: 'busy'`, e continua sem partida.
- [ ] **Step 3:** correr → FALHA.
- [ ] **Step 4: Implementar.** `Person` ganha `key`, `since` (quando começou a procurar) e `until` (fim da espera, sorteado entre `opponents.wait.shortest` e `.longest`). `tick` trata a fila: junta duas pessoas quando ambas esperaram `queue.least` e a diferença de pontos é no máximo `queue.close`, alargada linearmente até infinito no fim da espera da mais antiga; estica a espera da mais antiga até o recém-chegado cumprir `queue.least`, sem passar de `wait.longest`. No fim da espera, `pick` do elenco e `begin` com `rated: true`, `level` do membro, civilização e aspeto dele; a ordem dos lugares sorteia-se. `Playing` guarda `ids: string[]` (chave ou `c…`) e `rated`. O `go` leva `league` de cada um (`standing(...).league`).
- [ ] **Step 5:** `npx vitest run tests/unit/server` → PASSA.
- [ ] **Step 6: Commit** `feat: the server finds every opponent of Jogar, person or cast`.

### Task 7: Os pontos no fim da partida

**Files:**
- Modify: `server/lobby.ts`
- Test: `tests/unit/server/lobby.test.ts`

**Interfaces:**
- Consumes: `Book.end`, `ServerMatch.awayFor`, `awayAtEnd`, `standing`.
- Produces: a mensagem `rated` a cada pessoa de uma partida que conta, uma só vez por partida.

- [ ] **Step 1: Testes que falham** (helper `finish(l, f, 'resign')` que manda `{ t: 'do', n: 1, c: { t: 'resign' } }` e avança):
  - contra o elenco, o jogador desiste aos 5 min: `rated` com `after.points < before.points`, `after.left === before.left - 1`; `book.changed().cast` verdadeiro.
  - duas pessoas, uma desiste: uma `rated` para cada, somas simétricas quando os pesos são iguais.
  - desistência aos 60 s: quem ganha recebe `rated` com `why: 'short'` e os mesmos pontos.
  - partida de sala de amigos e desforra em sala: nenhuma `rated`.
  - quarta partida do dia contra a mesma pessoa (desforras): `why: 'same'`; depois de `book.today(dia + 1)`, volta a contar (Review Focus 5).
  - Review Focus 1: contra o elenco, `gone(line)`; aos 60 s a partida continua (`size.matches === 1`); aos 181 s acabou, o registo tem uma derrota contada, e um novo `hi` recebe `rank` com os pontos novos e `playing: false`. Avançar mais 60 s não muda os pontos outra vez.
  - volta aos 100 s: `go` de novo, a partida segue, nada foi contado.
  - `leave` a meio de uma partida que conta: derrota contada na hora.
  - Review Focus 2: livro a `undefined` para o jogador: joga até ao fim, recebe `rated` com `why: 'off'` e `before` igual a `after`; o membro do elenco também não mexe.
- [ ] **Step 2:** correr → FALHA.
- [ ] **Step 3: Implementar.** Uma partida que conta fecha as contas uma vez, no primeiro destes: `state.result` existe; uma pessoa sai de vez (`quit`); `awayFor(p) >= ranking.away` (o lobby desiste por ela). `Ended.resigned` é o lugar de quem desistiu ou saiu; `seconds` é `state.tick * TICK`.
- [ ] **Step 4:** correr → PASSA.
- [ ] **Step 5: Commit** `feat: a match from Jogar moves the points of both sides`.

### Task 8: A desforra do elenco, e o teste que guarda o segredo

**Files:**
- Modify: `server/lobby.ts`
- Test: `tests/unit/server/lobby.test.ts`, `tests/unit/server/secret.test.ts` (novo)

**Interfaces:**
- Consumes: `data/progress.json` (`rematch`).
- Produces: depois de uma partida contra o elenco, o servidor representa o adversário com `wants` e `alone`, e `again` leva a novo `go` contra o mesmo membro.

- [ ] **Step 1: Testes que falham:**
  - com 200 sementes de `rng`, depois de uma partida contra o elenco e sem `again`: cerca de 35% recebem `wants` entre 2 e 6 s, cerca de 20% recebem `alone` entre 7 e 20 s (margens de ±10 pontos percentuais).
  - `again` do jogador: ou `alone` (cerca de 15%) ou um `go` entre 1,2 e 7 s depois, contra o mesmo nome.
  - `find` depois do fim desfaz a desforra pendente: nenhum `go` de desforra aparece depois.
  - **`secret.test.ts`:** jogar a mesma sequência (procurar, carregar, desistir aos 5 min, pedir desforra) uma vez contra uma pessoa e outra contra o elenco, com as esperas alinhadas; para cada tipo de mensagem recebida pelo jogador, o conjunto de nomes de campos (percorridos em profundidade, exceto dentro de `s.d`) é igual nos dois casos; nenhuma mensagem tem um campo chamado `bot`, `cast` ou `level`; o primeiro `go` chega no mesmo intervalo de 5 a 11 s nos dois casos.
- [ ] **Step 2:** correr → FALHA.
- [ ] **Step 3: Implementar**, levando para o servidor a lógica de `src/client/rematch.ts` (`createRematch(true, rng)`), movida em tempo por `tick`.
- [ ] **Step 4:** `npx vitest run tests/unit/server` → PASSA.
- [ ] **Step 5: Commit** `feat: the cast asks for a rematch as people do`.

### Task 9: A tabela e sair da classificação

**Files:**
- Create: `server/table.ts`
- Modify: `server/lobby.ts` (só `forget`)
- Test: `tests/unit/server/table.test.ts`, `tests/unit/server/lobby.test.ts`

**Interfaces:**
- Consumes: `Store`, `Book`, `standing`, `leagueOf`.
- Produces:
  - `createTable(store: Store, book: Book, now: () => number): { of(key: string): Promise<{ top: Row[]; near: Row[]; me: number | null }> }` — junta pessoas (da base de dados) e elenco (do livro); o topo da base de dados lê-se no máximo uma vez a cada `table.fresh` segundos.
  - No lobby: `forget` chama `book.forget(key)`, repõe a pessoa por classificar e responde `forgot`; recusado a meio de uma partida.

- [ ] **Step 1: Testes que falham:**
  - três pessoas com liga (1700, 1300, 1100) e o elenco: `top` tem 10 linhas por pontos decrescentes, `pos` de 1 a 10, pessoas e elenco misturados; nenhuma linha tem campo além de `pos, name, look, league, points, me`.
  - para a pessoa de 1100: `me` é `1 + (pessoas à frente) + (elenco à frente)`; `near` tem 5 linhas com `pos` seguidos, a do meio com `me: true`.
  - quem está no topo 10: `near` vazio e a sua linha em `top` tem `me: true`.
  - por classificar: `me: null`, `near: []`, `top` cheio.
  - Review Focus 3: duas pessoas chamadas "Rui" com os mesmos pontos: duas linhas, só uma com `me`.
  - duas chamadas dentro de 60 s leem `store.top` uma vez (contar chamadas com um `Store` embrulhado).
  - `store.top` a falhar: `of` devolve só o elenco, sem rebentar.
  - lobby: `forget` → `forgot`, `book.forgotten` tem a chave, `hi` seguinte traz `rank` por classificar; a meio de uma partida não faz nada.
- [ ] **Step 2:** correr → FALHA.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4:** correr → PASSA.
- [ ] **Step 5: Commit** `feat: the table, and a way out of it`.

### Task 10: Firestore e a ligação no servidor

**Files:**
- Create: `server/firestore.ts`
- Modify: `server/index.ts`, `deploy.sh`, `README.md`
- Test: `tests/unit/server/firestore.test.ts`

**Interfaces:**
- Consumes: `Store`, `contract` de `store.test.ts`, `createBook`, `createTable`, `keyOf`.
- Produces: `firestoreStore(o: { project: string; collection: string; fetch: typeof fetch; token: () => Promise<string> }): Store`.

Decisões:
- Coleção `ligas`; documento por `keyOf(token)`; o elenco em `ligas-elenco/atual`. Cada registo leva um campo `table` igual aos pontos só quando `counted >= placement`: `top`, `near` e `ahead` ordenam e contam por `table`, e quem não o tem fica de fora sem índice composto.
- REST: `https://firestore.googleapis.com/v1/projects/{project}/databases/(default)/documents/...` (`GET`, `PATCH`, `DELETE`, `:runQuery`, `:runAggregationQuery`). O `token` no Cloud Run vem de `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token` (cabeçalho `Metadata-Flavor: Google`), guardado até 5 minutos antes de expirar.
- `index.ts` usa `firestoreStore` quando existe `K_SERVICE`, senão `memoryStore()`.
- No `hi`: `index.ts` espera por `store.get(key)` (no máximo 2 s; erro ou demora → `undefined`), faz `book.learn`, e só então entrega a mensagem ao lobby. As mensagens seguintes da mesma ligação esperam atrás desta.
- A cada segundo: `book.today(Math.floor(Date.now() / 86_400_000))`; grava `book.changed()` e apaga `book.forgotten`; falhas ficam no livro para a próxima tentativa e saem no registo uma vez por minuto, sem chaves nem nomes.
- `table` é respondida por `index.ts` (`createTable`), não pelo lobby.
- Ao arrancar: `store.cast()` ou `newCast(hoje)` gravado; `store.sweep(hoje - forgetAfterDays)`. Se a leitura do elenco falhar, arranca com `newCast(hoje)` e não o grava por cima.
- Quando a ligação fecha e a pessoa sai do lobby, `book.drop(key)` depois de gravada.

- [ ] **Step 1: Testes que falham:** `contract(() => firestoreStore({ ..., fetch: fake }))`, com um `fake` em memória que entende os cinco pedidos acima; mais: cada pedido leva `Authorization: Bearer …`; um `404` no `GET` é `null`; um `500` rejeita; `token()` é pedido uma vez para dez pedidos.
- [ ] **Step 2:** correr → FALHA.
- [ ] **Step 3: Implementar `server/firestore.ts` e a ligação em `server/index.ts`.**
- [ ] **Step 4:** `npx vitest run tests/unit/server && npm run build:server` → PASSA.
- [ ] **Step 5: `deploy.sh`:** juntar `firestore.googleapis.com` aos serviços ativados e um comentário com os dois passos manuais (criar a base de dados `(default)` em `europe-west1` se o projeto não tiver nenhuma; dar `roles/datastore.user` à conta do serviço). Não correr. `README.md`: o que o servidor guarda, onde, e como apagar um registo na consola do Firestore (coleção `ligas`, procurar por `name`).
- [ ] **Step 6: Commit** `feat: the league is kept in Firestore, and the game goes on without it`.

### Task 11: A página deixa o servidor encontrar o adversário

**Files:**
- Modify: `src/main.ts`, `src/client/strings.ts`
- Test: `tests/integration/flow.spec.ts`, `tests/integration/online.spec.ts`

**Interfaces:**
- Consumes: mensagens da tarefa 5.
- Produces, em `src/main.ts`: `let rank: Standing | null` (do `hi` e de cada `rated`), `let lastRated: Extract<ToPage, { t: 'rated' }> | null` (limpo ao começar uma partida), entregues aos ecrãs nas tarefas 12 e 13.

- [ ] **Step 1: Testes de integração que falham** (`online.spec.ts`, com o servidor verdadeiro):
  - um telemóvel sozinho toca em "Jogar": aparece um adversário entre 5 e 13 s, a partida começa, e `window.game.online` (ou o equivalente já exposto para os testes) é verdadeiro: a partida corre no servidor.
  - dois telemóveis tocam em "Jogar": jogam um com o outro.
  - "Cancelar" durante a procura volta ao início e nenhuma partida começa depois.
  - em `flow.spec.ts` (sem servidor): "Jogar" continua a levar a uma partida no telemóvel, e o ecrã final mostra `T.leagueOffline`.
- [ ] **Step 2:** `npm run test:e2e` → FALHA nos novos.
- [ ] **Step 3: Implementar.** Com ligação, `seek` envia `find` e espera: `look` já não sorteia nome nem envia `stop` por tempo; o `go` mostra o encontro (nome, civilização, liga) durante `FOUND_FOR` e segue pelo caminho que hoje serve as partidas entre pessoas. Só quando a ligação não abre (`link` nulo, ou sem resposta ao `hi` em 4 s) se usa o caminho antigo (`against`). `no` com `busy` durante a procura volta ao início com `T.sorry.busy`. A desforra, com ligação, é sempre a do servidor (`createRematch(false)`). `skill.add` só conta partidas jogadas no telemóvel. Texto novo: `leagueOffline: 'Sem ligação: os teus pontos de liga não mudaram'`.
- [ ] **Step 4:** `npm run test:e2e` → PASSA.
- [ ] **Step 5: Commit** `feat: Jogar is played on the server whenever there is a line to it`.

### Task 12: O emblema, no início, no encontro e no fim

**Files:**
- Create: `src/client/league.ts`
- Modify: `src/client/screens.ts`, `src/client/screens.css`, `src/client/strings.ts`, `src/main.ts`
- Test: `tests/unit/client/league.test.ts`, `tests/integration/online.spec.ts`

**Interfaces:**
- Produces:
  - `emblem(league: League | null): HTMLElement` — SVG desenhado no código, um por liga; `null` é um escudo vazio
  - `leagueLine(s: Standing): string` e `leagueGain(m: { before: Standing; after: Standing; why?: Why }): { words: string; delta: string; note: string; moved: 'up' | 'down' | null; share: number }`
  - Em `Screens`: `rank(s: Standing | null): void`; `search(seconds, found, civ, league: League | null)`; `end(..., rated: … | null, offline: boolean)`.
- Textos em `T`: `leagues: { iron: 'Ferro', bronze: 'Bronze', silver: 'Prata', gold: 'Ouro', diamond: 'Diamante', legend: 'Lenda' }`, `unplaced: (n) => n === 1 ? 'Por classificar: falta 1 partida' : \`Por classificar: faltam ${n} partidas\``, `leaguePoints: (n) => \`${n.toLocaleString('pt-PT')} pontos\``, `toLeague: (n, l) => \`faltam ${n} para ${l}\``, `leagueUp: l => \`Subiste a ${l}!\``, `leagueDown: l => \`Desceste a ${l}\``, `leagueWhy: { short: 'Partida curta de mais: os pontos não mudaram', same: 'Já jogaram três vezes hoje: os pontos não mudaram', away: 'Estavas fora quando acabou: os pontos não mudaram', off: 'Não foi possível guardar: os pontos não mudaram' }`, `table: 'Classificação'`.

- [ ] **Step 1: Testes unitários que falham:** `leagueGain` de 1114 para 1132 em Prata → `delta: '+18'`, `note: 'faltam 68 para Ouro'`, `moved: null`, `share` cerca de 0,55; de 1195 para 1213 → `moved: 'up'`, `words` contém "Ouro"; descida → `delta: '−18'` (sinal menos verdadeiro); por classificar com `left: 3` → `words: 'Por classificar: faltam 3 partidas'`, `delta: ''`; `why: 'same'` → `note` é `T.leagueWhy.same`; `emblem('gold')` e `emblem(null)` têm `aria-hidden="true"` e SVG diferentes.
- [ ] **Step 2:** correr → FALHA.
- [ ] **Step 3: Implementar** `league.ts`; no início, um botão `chip` ao lado do do perfil com emblema e `leagueLine` (abre a tabela na tarefa 13; até lá não faz nada); no encontro, o emblema junto do nome do adversário; no fim, uma linha por cima das figuras com emblema, palavras, `delta`, barra e `note`; subir de liga toca `sounds.play('age')`. Sem `rated` e sem `offline` (amigos, desafio do dia) a linha não aparece.
- [ ] **Step 4: Integração:** em `online.spec.ts`, depois de uma partida do "Jogar" desistida aos 130 s, o ecrã final mostra "Por classificar: faltam 4 partidas"; todos os botões novos medem pelo menos 44 px e cabem em 568×320. Guardar `production/qa/evidence/liga-inicio.png`, `liga-encontro.png`, `liga-fim.png`.
- [ ] **Step 5:** `npx vitest run tests/unit/client && npm run test:e2e` → PASSA. Abrir as três imagens e confirmar que nada tapa nada.
- [ ] **Step 6: Commit** `feat: a league emblem at home, at the meeting and at the end`.

### Task 13: A janela da tabela e "Sair da classificação"

**Files:**
- Create: `src/client/tablescreen.ts`
- Modify: `src/client/screens.ts`, `src/client/profilescreen.ts`, `src/client/screens.css`, `src/client/strings.ts`, `src/main.ts`
- Test: `tests/integration/online.spec.ts`

**Interfaces:**
- Consumes: `Row`, `emblem`, `swatch` de `profilescreen.ts`.
- Produces: `createTableScreen(root: HTMLElement, ask: () => void): { open(): void; show(t: { top: Row[]; near: Row[]; me: number | null }, mine: Standing | null): void; failed(): void; close(): void }`.
- Textos: `tableYou: 'Tu'`, `tableLoading: 'A carregar…'`, `tableOffline: 'Sem ligação. A classificação aparece quando voltares a ter internet.'`, `leaveTable: 'Sair da classificação'`, `leaveSure: 'Apagar os teus pontos de liga? Voltas a começar por classificar.'`, `leaveYes: 'Apagar'`, `leaveDone: 'Saíste da classificação'`.

- [ ] **Step 1: Testes de integração que falham:** tocar no botão da liga abre a janela "Classificação" com 10 linhas numeradas de 1 a 10; por classificar, lê-se a frase das partidas que faltam por baixo; cada linha tem lugar, emblema, estandarte, alcunha e pontos, e mais nada; Escape e o botão de fechar fecham-na. No perfil, "Sair da classificação" pede confirmação; "Apagar" mostra `T.leaveDone` e o botão da liga volta a "Por classificar: faltam 5 partidas". Sem servidor (`flow.spec.ts`): a janela mostra `T.tableOffline` e o perfil não mostra "Sair da classificação".
- [ ] **Step 2:** correr → FALHA.
- [ ] **Step 3: Implementar.** `<dialog>` com a classe `panel`, como o perfil; a lista é uma `<ol>`; a linha do jogador lê-se "Tu (alcunha)". Abrir pede `table`; a resposta preenche; 5 s sem resposta mostra `T.tableOffline`.
- [ ] **Step 4:** `npm run test:e2e` → PASSA. Guardar `production/qa/evidence/liga-tabela.png` e `liga-sair.png`, e vê-las.
- [ ] **Step 5: Commit** `feat: the table, and leaving it from the profile`.

### Task 14: Lotação, documentos e verificação final

**Files:**
- Modify: `data/online.json`, `tests/simulation/load.sim.ts`, `README.md`, `docs/superpowers/specs/2026-12-26-rts-mobile-pwa-design.md`, `docs/superpowers/specs/2026-12-27-classificacao-ligas-design.md`

- [ ] **Step 1: Medir.** Em `tests/simulation/load.sim.ts`, um caso com 40 partidas `rated` de uma pessoa contra o computador de força 5, a 10 passos por segundo durante 5 minutos de jogo: o tempo médio de um `lobby.tick()` tem de ficar abaixo de 40 ms (40% de um passo) e o pior abaixo de 100 ms. Correr `npm run sim`.
- [ ] **Step 2: `data/online.json`:** `matches` passa a 40, ou ao maior número que cumpra o passo 1; escrever o valor medido no desenho, secção 7.
- [ ] **Step 3: Documentos.** `README.md`: "Nesta versão" fala da liga e da tabela e liga ao desenho. No desenho geral, as secções "Fora desta versão", "Jogar" e "Alojamento" apontam para o desenho novo. No desenho novo, uma nota "Emendado depois de construído" com o que ficou diferente (pelo menos: o lugar vem só na tabela).
- [ ] **Step 4: Tudo.** `npm test && npm run build && npm run build:server` → PASSA.
- [ ] **Step 5: À mão,** com `npm run server` e dois separadores em telemóveis diferentes (ou perfis do browser): uma partida entre os dois, uma contra o elenco, fechar o separador a meio de outra e voltar 3 minutos depois. Confirmar pontos, tabela e que nada distingue os casos.
- [ ] **Step 6: Commit** `docs: the league in the README and the designs; room for 40 matches`.

Fica por fazer com o dono, antes de publicar: confirmar se o projeto `frontline-518123` já tem base de dados Firestore, dar a permissão à conta do serviço, confirmar os preços do Cloud Run, e correr `./deploy.sh`.
