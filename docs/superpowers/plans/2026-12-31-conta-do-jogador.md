# Conta do jogador Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Uma conta gratuita (Google, ou email e palavra-passe) que guarda o progresso e a liga do jogador.

**Architecture:** O Firebase Authentication corre na página e dá um passe; o servidor confere-o com as chaves públicas da Google e passa a conhecer a pessoa pela conta. Só o servidor fala com o Firestore do projeto `treseras`, pela interface `Store` que já existe. O progresso junta-se com uma função pura, partilhada por página e servidor.

**Tech Stack:** TypeScript, Vite, Vitest, Playwright, `ws`; novo na página: `firebase` (só `firebase/app` e `firebase/auth`). No servidor, nenhuma dependência nova: `node:crypto`.

**Spec:** `docs/superpowers/specs/2026-12-31-conta-do-jogador-design.md`

## Global Constraints

- `src/sim/` e `src/bot/` não se tocam. `server/lobby.ts` continua sem saber de rede, relógio ou Firebase.
- `PROTOCOL` sobe de 10 para 11, uma só vez, na Tarefa 4.
- Nada mostra que o adversário é o computador: `tests/unit/server/secret.test.ts` passa sempre.
- Joga-se sem conta e sem mais um toque; uma falha do Firebase nunca impede de jogar.
- Os pontos da liga nunca vêm do telemóvel.
- O email e o passe nunca se escrevem nos registos do servidor.
- Textos em `src/client/strings.ts`, em português europeu. Botões com pelo menos 44 px, longe das zonas seguras.
- Nenhuma chave secreta existe neste desenho. `data/firebase.json` só tem valores públicos.
- Testes primeiro. Commits no formato Conventional Commits, no ramo `feat/conta-do-jogador`.

## Review Focus

1. A ligação cai a meio de uma partida e o passe não se renova: a pessoa volta à mesma partida, com a mesma conta (Tarefa 5).
2. Dois irmãos no mesmo telemóvel, cada um com a sua conta: o progresso de um não passa para o outro sem resposta (Tarefa 6).
3. A mesma conta em dois telemóveis, um deles em partida: a partida passa para o segundo e não se perde (Tarefa 5).
4. Progresso estragado ou absurdo vindo do telemóvel ou da base de dados: não rebenta nem apaga o que é bom (Tarefa 1).
5. Toque duplo em "Entrar", ou janela fechada a meio do pedido: uma só entrada, sem erro solto (Tarefa 8).

## Ficheiros

| Ficheiro | Responsabilidade |
|---|---|
| Criar `src/net/progress.ts` | `Progress`, limpar e juntar. Puro |
| Criar `server/pass.ts` | Conferir o passe do Firebase |
| Criar `src/client/keeping.ts` | De quem é o progresso deste telemóvel, o que falta enviar, aplicar o que volta |
| Criar `src/client/firebase.ts` | O único ficheiro que importa `firebase`; carregado só quando é preciso |
| Criar `src/client/accountscreen.ts` | A janela da conta |
| Criar `data/firebase.json` | `{ "apiKey", "authDomain", "projectId", "appId" }`, públicos |
| Criar `tests/integration/account.spec.ts`, `tests/integration/pass.ts` | Fluxo no browser, com um Firebase imitado |
| Modificar `server/{store,firestore,book,lobby,keeper,index}.ts` | Contas atrás do que já existe |
| Modificar `src/client/{self,profile,daily,skill,link,screens,profilescreen,strings}.ts`, `src/main.ts`, `src/net/protocol.ts` | Página |
| Modificar `deploy.sh`, `README.md` | Publicação e privacidade |

---

### Task 0: Preparar o projeto `treseras` (com o dono)

Nada disto se faz sem o dono: são mudanças na conta Google dele. Bloqueia só a Tarefa 9 e o valor final de `data/firebase.json`.

- [ ] **Step 1: O dono, em https://console.firebase.google.com/project/treseras**
  - Firestore Database → Criar base de dados → `(default)`, região `europe-west1`, **modo de produção**.
  - Authentication → Sign-in method → ligar **Google** e **Email/Password** (sem "Email link").
  - Definições do projeto → As tuas apps → Web → registar "Três Eras", sem Hosting. Copiar `apiKey`, `authDomain`, `projectId`, `appId`.
  - Authentication → Settings → Authorized domains → juntar o endereço `*.run.app` do jogo.
- [ ] **Step 2: Confirmar, só a ler**

Run: `gcloud firestore databases describe --database="(default)" --project treseras --format="value(locationId,type)"`
Expected: `europe-west1	FIRESTORE_NATIVE`

- [ ] **Step 3: Pôr os quatro valores em `data/firebase.json`**, ainda por gravar no git até à Tarefa 2.

---

### Task 1: Progresso: limpar e juntar

**Files:**
- Create: `src/net/progress.ts`
- Test: `tests/unit/net/progress.test.ts`

**Interfaces:**
- Consumes: `cleanLook`, `PLAIN`, `Look` (`src/net/look.ts`); `cleanName` (`src/net/names.ts`); `cleanCiv`, `CIVS` (`src/sim/civs.ts`).
- Produces:

```ts
export interface DailyKept { last: number; run: number; day: number; best: number }
export interface Progress {
  xp: number; played: number; won: number; challenges: number; best: number; fastest: number | null; run: number; longestRun: number;
  look: Look; civ: Civ; name: string; /** 0 a 5, com casas decimais. */ skill: number; daily: DailyKept;
}
export function cleanProgress(raw: unknown): Progress | null;
/** `mine`: o telemóvel já era desta conta e tem mudanças por enviar. */
export function mergeProgress(account: Progress | null, phone: Progress, mine: boolean): Progress;
```

- [ ] **Step 1: Write the failing test**

```ts
const p = (o: Partial<Progress> = {}): Progress => ({ xp: 100, played: 5, won: 2, challenges: 3, best: 900, fastest: 600, run: 1, longestRun: 2, look: PLAIN, civ: 'lusos', name: 'Ana', skill: 1.5, daily: { last: 10, run: 3, day: 10, best: 700 }, ...o });

it('gives a new account all the phone has', () => { expect(mergeProgress(null, p(), false)).toEqual(p()); });
it('keeps the best of each number', () => {
  const m = mergeProgress(p({ xp: 500, best: 800, fastest: 700, longestRun: 4 }), p({ xp: 100, best: 900, fastest: 600, won: 9, played: 12 }), false);
  expect(m).toMatchObject({ xp: 500, best: 900, fastest: 600, longestRun: 4, won: 9, played: 12 });
});
it('takes a time over none', () => { expect(mergeProgress(p({ fastest: null }), p({ fastest: 640 }), false).fastest).toBe(640); expect(mergeProgress(p({ fastest: 640 }), p({ fastest: null }), true).fastest).toBe(640); });
it('goes by the account in what is chosen, unless the phone has news', () => {
  const a = p({ civ: 'norse', name: 'Rui', run: 4, skill: 3 }), b = p({ civ: 'moors', name: 'Ana', run: 0, skill: 2 });
  expect(mergeProgress(a, b, false)).toMatchObject({ civ: 'norse', name: 'Rui', run: 4, skill: 3 });
  expect(mergeProgress(a, b, true)).toMatchObject({ civ: 'moors', name: 'Ana', run: 0, skill: 2 });
});
it('never swaps a name for none', () => { expect(mergeProgress(p({ name: 'Rui' }), p({ name: '' }), true).name).toBe('Rui'); expect(mergeProgress(p({ name: '' }), p({ name: 'Ana' }), false).name).toBe('Ana'); });
it('goes by the latest day in the challenge of the day', () => {
  const m = mergeProgress(p({ daily: { last: 10, run: 9, day: 12, best: 100 } }), p({ daily: { last: 12, run: 1, day: 12, best: 300 } }), false);
  expect(m.daily).toEqual({ last: 12, run: 1, day: 12, best: 300 });
});
it('takes nonsense for nothing, and mends what it can', () => {
  for (const raw of [null, 7, 'x', []]) expect(cleanProgress(raw)).toBeNull();
  expect(cleanProgress({ xp: -5, won: 1e99, fastest: 0, skill: 99, civ: 'aztecs', name: 'merda', daily: 'x' })).toMatchObject({ xp: 0, won: 1e9, fastest: null, skill: 5, civ: CIVS[0], name: '', daily: { last: 0, run: 0, day: 0, best: 0 } });
});
it('is the same after a second time', () => { const m = mergeProgress(p({ xp: 500 }), p(), false); expect(mergeProgress(m, m, true)).toEqual(m); });
```

- [ ] **Step 2:** Run: `npx vitest run tests/unit/net/progress.test.ts` · Expected: FAIL, módulo inexistente.
- [ ] **Step 3: Implementar as duas funções.** Contagens: inteiras, de 0 a 1e9 (a regra `count` de `createProfile`). `daily`: `last` e `run` vêm juntos do maior `last` (empate: maior `run`); `day` e `best` juntos do maior `day` (empate: maior `best`). `skill` entre 0 e `balance.bot.levels.length - 1`.
- [ ] **Step 4:** Run: o mesmo · Expected: PASS.
- [ ] **Step 5:** `git add src/net/progress.ts tests/unit/net/progress.test.ts && git commit -m "feat: a player's progress can be cleaned and merged"`

---

### Task 2: Conferir o passe

**Files:**
- Create: `server/pass.ts`, `data/firebase.json`
- Test: `tests/unit/server/pass.test.ts`

**Interfaces:**
- Produces:

```ts
/** O identificador da conta, ou null se o passe não vale ou as chaves não se conseguem ler. Nunca falha. */
export type Verify = (pass: string) => Promise<string | null>;
export function firebasePass(o: { project: string; fetch: typeof fetch; now?: () => number; keys?: string }): Verify;
export const KEYS = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
```

`keys` devolve `{ [kid]: PEM }`; aceita certificados X.509 e chaves públicas, porque `createPublicKey` lê os dois. É o que deixa os testes usar uma chave deles.

- [ ] **Step 1: Write the failing test.** Par RSA de 2048 bits com `generateKeyPairSync`; `sign(payload, header?)` faz o JWT; `fetch` imitado responde `{ k1: pem }` com `Cache-Control: public, max-age=3600`. O passe bom: `aud: 'treseras'`, `iss: 'https://securetoken.google.com/treseras'`, `sub: 'u1'`, `iat` e `auth_time` há 10 s, `exp` daqui a 3600 s.

```ts
it('knows whose a good pass is', async () => { expect(await verify(sign(good))).toBe('u1'); });
it.each([
  ['is out of date', { exp: NOW - 120 }], ['is from the future', { iat: NOW + 600 }], ['signed in later than now', { auth_time: NOW + 600 }],
  ['is for another project', { aud: 'outro' }], ['is from another issuer', { iss: 'https://securetoken.google.com/outro' }],
  ['names nobody', { sub: '' }], ['names somebody without end', { sub: 'x'.repeat(129) }],
])('refuses one that %s', async (_, more) => { expect(await verify(sign({ ...good, ...more }))).toBeNull(); });
it('refuses another algorithm, an unknown key, a changed body and plain nonsense', async () => {
  for (const x of [sign(good, { alg: 'none' }), sign(good, { alg: 'HS256' }), sign(good, { kid: 'k9' }), tampered, '', 'a.b.c', 'x'.repeat(5000)]) expect(await verify(x)).toBeNull();
});
it('reads the keys once while they last, and again after', async () => { await verify(sign(good)); await verify(sign(good)); expect(asked).toBe(1); /* passadas 2 horas, com um passe novo */ expect(asked).toBe(2); });
it('says nobody when the keys cannot be read, and tries again next time', async () => { /* fetch falha uma vez: null; à segunda: 'u1' */ });
```

- [ ] **Step 2:** Run: `npx vitest run tests/unit/server/pass.test.ts` · Expected: FAIL.
- [ ] **Step 3: Implementar com `node:crypto`.** Só `RS256`; tolerância de 60 s nos relógios; passe até 4096 caracteres; `AbortSignal.timeout(2000)` no pedido; chaves guardadas durante o `max-age`; um só pedido de chaves de cada vez. Sem os valores da Tarefa 0, `data/firebase.json` leva `projectId: "treseras"` e os outros `""`.
- [ ] **Step 4:** Run: o mesmo · Expected: PASS.
- [ ] **Step 5:** `git add server/pass.ts data/firebase.json tests/unit/server/pass.test.ts && git commit -m "feat: the server can tell whose a Firebase pass is"`

---

### Task 3: Guardar o progresso, e pontos iguais contra quem não tem conta

**Files:**
- Modify: `server/store.ts`, `server/firestore.ts`, `server/book.ts` (só `end`)
- Test: `tests/unit/server/store-contract.ts`, `tests/unit/server/firestore.test.ts`, `tests/unit/server/book.test.ts:44-48`, `tests/unit/server/lobby.test.ts:444-447`

**Interfaces:**
- Consumes: `Progress`, `cleanProgress` (Tarefa 1).
- Produces, em `Store`:

```ts
account(key: string): Promise<Progress | null>;
putAccount(key: string, p: Progress, day: number): Promise<void>;
removeAccount(key: string): Promise<void>;
```

- `firestoreStore` ganha a opção `accounts: string`, o nome da coleção.

- [ ] **Step 1: Write the failing tests.** No contrato, para as duas formas: devolve cópia do que se pôs, com `skill: 1.5` intacto; `null` para quem não existe; `removeAccount` apaga e pode repetir-se; `sweep` não apaga contas; `remove` não apaga a conta. No Firestore: um documento com texto estragado dá `null`. Em `book.test.ts`, o teste da linha 44 passa a:

```ts
it('moves one of the cast against whoever could not be read as it would a person', () => {
  const b = book({ a: undefined, p: rec({ points: 1000 }) }), m = b.cast.members[3]; m.points = 1000;
  const person = b.end('p', 'a', ended())[0], [cast, off] = b.end('c3', 'a', ended());
  expect(cast.points).toBe(person.points); expect(m.points).toBe(person.points); expect(off).toMatchObject({ counts: false, why: 'off' }); expect(b.changed().cast).toBe(true);
});
it('counts nothing between two who could not be read', () => {
  const b = book({ a: undefined, d: undefined }), before = pointsOf(b);
  for (const m of b.end('a', 'd', ended())) expect(m).toMatchObject({ counts: false, won: false, why: 'off' });
  expect(pointsOf(b)).toEqual(before); expect(b.changed()).toEqual({ recs: [], cast: false });
});
```

  O teste da linha 444 do lobby passa a dizer que o jogador fica como estava e o do elenco mexe.
- [ ] **Step 2:** Run: `npx vitest run tests/unit/server` · Expected: FAIL nos testes novos.
- [ ] **Step 3: Implementar.** Em `end`, só sai cedo quando `!x && !y`. No Firestore, o documento de `contas` é `{ text: JSON.stringify(p), day }`: o conversor de hoje só escreve números inteiros.
- [ ] **Step 4:** Run: `npx vitest run tests/unit/server` · Expected: PASS, `secret.test.ts` incluído.
- [ ] **Step 5:** `git commit -am "feat: the server keeps accounts, and guests move the cast like anyone"`

---

### Task 4: As mensagens

**Files:**
- Modify: `src/net/protocol.ts`, `src/client/link.ts`
- Test: `tests/unit/net/protocol.test.ts`, `tests/unit/client/link.test.ts`

**Interfaces:**
- Produces, `PROTOCOL = 11`:

```ts
// ToServer
{ t: 'hi'; …; /** Ausente: sem conta. '' : há conta, mas o passe não se renovou. */ pass?: string; /** A força que o telemóvel calculou, para quem não tem conta. */ level?: number }
/** `progress` ausente: só ler o da conta. */
{ t: 'keep'; progress?: Progress; mine: boolean }
{ t: 'erase' }
// ToPage
{ t: 'hi'; …; account: boolean }
/** `progress` null: a conta ainda não tem nenhum. */
{ t: 'kept'; progress: Progress | null }
{ t: 'erased' }
```

- `createLink(url, greet: () => ToServer | Promise<ToServer>, …)`.

- [ ] **Step 1: Write the failing test** em `link.test.ts`:

```ts
it('waits for its first words, and forgets them if the line changed meanwhile', async () => {
  const waits: ((m: ToServer) => void)[] = []; Wire.all = [];
  const link = createLink('ws://x', () => new Promise(ok => waits.push(ok)), () => {}, () => {}, Wire as never);
  link.start(); Wire.all[0].readyState = 1; Wire.all[0].onopen!(); expect(Wire.all[0].sent).toEqual([]);
  link.renew(); Wire.all[1].readyState = 1; Wire.all[1].onopen!();
  for (const go of waits) go({ t: 'hi', v: 11, token: 'k', name: 'Ana' }); await vi.advanceTimersByTimeAsync(0);
  expect(Wire.all[0].sent).toEqual([]); expect(Wire.all[1].sent).toHaveLength(1);
});
```

- [ ] **Step 2:** Run: `npx vitest run tests/unit/client/link.test.ts` · Expected: FAIL.
- [ ] **Step 3: Implementar.** Um `greet` que devolve já o valor continua a ser enviado no mesmo instante, para os testes de hoje passarem sem mudar.
- [ ] **Step 4:** Run: `npx vitest run tests/unit/client/link.test.ts tests/unit/net` · Expected: PASS. `npx tsc --noEmit` só pode falhar em `server/lobby.ts`, por faltar `account`; responde-se `account: false` até à Tarefa 5.
- [ ] **Step 5:** `git commit -am "feat: messages for accounts"`

---

### Task 5: O servidor conhece a conta

**Files:**
- Modify: `server/lobby.ts`, `server/keeper.ts`, `server/index.ts`
- Test: `tests/unit/server/keeper.test.ts`, `tests/unit/server/lobby.test.ts`, `tests/unit/server/secret.test.ts`

**Interfaces:**
- Consumes: `Verify`, `firebasePass`, `KEYS` (Tarefa 2); `Store.account…` (Tarefa 3); mensagens (Tarefa 4); `mergeProgress`, `cleanProgress` (Tarefa 1).
- Produces:

```ts
// Lobby
hear(line: Line, raw: unknown, key?: string, account?: boolean): void;
/** A conta com que está cá quem tem este código, ou null. */
accountOf(token: string): string | null;
// Keeper: opção nova
createKeeper(o: { …; verify: Verify })
```

- [ ] **Step 1: Write the failing tests.** Em `keeper.test.ts`, `setup()` usa `verify: async p => p.startsWith('pass-') ? p.slice(5) : null`, `hi(who)` manda também `pass: 'pass-' + who` e `keyFor(who)` passa a `keyOf(who)`; os testes de hoje ficam iguais. Novos:

```ts
it('is nobody the league knows without an account', …)            // hi sem pass: account false, rank null; joga e nada fica em kept
it('stays who they were when the pass fails on coming back', …)    // hi com pass, find até go, gone, hi com pass '' → back true, playing true, account true; o fim da partida grava em keyFor
it('is without an account once a page says so', …)                 // hi com pass, gone, hi sem pass → account false
it('takes the match over on another phone', …)                     // tokens t1 e t2, mesma conta, t1 em partida → t2 recebe 'go' com o mesmo id, t1 recebe 'moved', ninguém perde
it('is not held up by a slow check', …)                            // verify pendente: aos 2000 ms entra sem conta
it('merges what the phone brings, and keeps it', …)                // keep com xp 100 sobre 500 → kept.progress.xp 500, e o mesmo em store.account
it('only reads when nothing is brought', …)                        // keep sem progress → kept null, nada escrito
it('writes nothing when nothing changed', …)
it('says nothing when the database is down, so that the phone tries again', …)
it('hears no keep, erase nor forget from whoever has no account', …)  // e book.forgotten fica vazio: um registo esquecido voltava a contar
it('erases an account, league and all', …)                         // erase → erased; account e get dão null
it('does not erase in the middle of a match', …)
```

  Em `lobby.test.ts`: sem conta e `level: 4`, o adversário do elenco tem `points` a menos de 200 de `cast.home[4]`; com `level: 0`, tem `level` 0; `level: 99` ou `'x'` não rebenta. Em `secret.test.ts`, repetir a comparação entre pessoa e elenco com um jogador sem conta.
- [ ] **Step 2:** Run: `npx vitest run tests/unit/server` · Expected: FAIL nos novos.
- [ ] **Step 3: Implementar.**
  - `keeper.greet`: `pass` ausente → sem conta; passe bom → `keyOf(uid)`; passe que falha → `lobby.accountOf(token)`, ou sem conta. Conferir e ler contam para os mesmos 2 segundos. Sem conta: a chave é `keyOf(token)` e chama-se `book.learn(chave, undefined)`, sem ir à base de dados.
  - `lobby.greet`: com conta, quem já cá está com a mesma chave e outro código passa a responder pelo código novo; o registo vazio do código novo sai. Uma pessoa em partida não muda de chave. Ao mudar, `book.drop` da antiga.
  - Sem conta, `stranger` procura como quem tem `points: ranking.cast.home[level]` e `counted: level ? ranking.placement : 0`.
  - `keep`, só com conta: lê, junta, grava se mudou, responde `kept`; um de cada vez por ligação; se falhar, conta a falha e não responde.
  - `erase`: passa ao lobby um `forget`; se vier `forgot`, apaga a conta e responde `erased` em vez dele.
  - `index.ts`: `firestoreStore({ project: firebase.projectId, collection: 'ligas', accounts: 'contas', … })`; `PROJECT_ID` deixa de ser preciso. `verify` usa `KEYS`; fora do Cloud Run (`!process.env.K_SERVICE`), `PASS_KEYS` pode dar outro endereço, para os testes.
- [ ] **Step 4:** Run: `npx vitest run tests/unit/server && npx tsc --noEmit` · Expected: PASS.
- [ ] **Step 5:** `git commit -am "feat: the server knows players by their account"`

---

### Task 6: O progresso deste telemóvel

**Files:**
- Create: `src/client/keeping.ts`
- Modify: `src/client/self.ts`, `src/client/profile.ts`, `src/client/daily.ts`, `src/client/skill.ts`
- Test: `tests/unit/client/keeping.test.ts`

**Interfaces:**
- Produces:

```ts
// Profile: set(k: Kept): void · Daily: now(): DailyKept; set(d: DailyKept): void · Skill: readonly exact: number; set(x: number): void
// Self: forget(): void   (código secreto novo, sem alcunha)
export interface Keeping {
  /** De quem é o progresso daqui: '' de ninguém. */
  readonly owner: string;
  /** Há mudanças que a conta não tem. */
  readonly unsent: boolean;
  /** O que mandar ao entrar com esta conta; 'ask' quando o progresso é de outra. */
  bring(uid: string): { t: 'keep'; progress?: Progress; mine: boolean } | 'ask';
  /** Resposta à pergunta: usar só o da conta apaga o daqui. */
  settle(uid: string, both: boolean): { t: 'keep'; progress?: Progress; mine: boolean };
  /** O que voltou do servidor. */
  take(uid: string, p: Progress | null): void;
  /** O telemóvel fica como novo. */
  clear(): void;
}
export function createKeeping(store: Pick<Storage, 'getItem' | 'setItem'>, of: { self: Self; profile: Profile; daily: Daily; skill: Skill }): Keeping;
```

- [ ] **Step 1: Write the failing test**

```ts
it('brings all there is to a first account', …)                    // owner '' → keep com o progresso, mine false
it('has news only after something changed', …)                     // take → unsent false; profile.wear ou skill.add → unsent true; bring → mine true
it('asks when the progress is of somebody else', …)                // owner 'u1', bring('u2') → 'ask', e nada mudou
it('starts from nothing when only the account counts', …)          // settle('u2', false) → keep sem progress; profile.now.xp 0; name ''
it('joins the two when told to', …)                                // settle('u2', true) → keep com o progresso, mine false
it('wears what comes back, and is still so when opened again', …)  // take(p) → profile, daily, skill, self.name; createKeeping de novo: owner e unsent iguais
it('does not lose what happened while the answer was on its way', …) // bring, depois profile.add, depois take → xp não desce, unsent true
it('is as new once cleared', …)                                    // token diferente, owner '', profile a zeros
it('works where nothing can be stored', …)
```

- [ ] **Step 2:** Run: `npx vitest run tests/unit/client/keeping.test.ts` · Expected: FAIL.
- [ ] **Step 3: Implementar.** Chave `tres-eras.conta`, com `{ owner, last }`; `last` é o texto do último progresso igual ao da conta, e `unsent` é a comparação com o de agora. `take` junta o que volta com o de agora por `mergeProgress(p, agora, mudou desde bring)`.
- [ ] **Step 4:** Run: `npx vitest run tests/unit/client` · Expected: PASS.
- [ ] **Step 5:** `git add -A src/client tests/unit/client && git commit -m "feat: the phone knows whose its progress is"`

---

### Task 7: O Firebase na página

**Files:**
- Create: `src/client/firebase.ts`
- Modify: `package.json` (`npm install firebase --save-exact`)
- Test: `tests/unit/client/firebase.test.ts` (só `problemOf`)

**Interfaces:**
- Produces:

```ts
export type Problem = 'wrong' | 'taken' | 'weak' | 'email' | 'offline' | 'often' | 'closed' | 'blocked' | 'other';
export function problemOf(e: unknown): Problem;
export interface Account { uid: string; email: string; google: boolean }
/** Todas as entradas e `again` falham com um erro que `problemOf` lê. */
export interface Accounts {
  readonly now: Account | null;
  google(): Promise<void>; enter(email: string, password: string): Promise<void>; create(email: string, password: string): Promise<void>;
  reset(email: string): Promise<void>;
  /** Um passe que ainda vale; '' se não se conseguir em 3 segundos. */
  pass(): Promise<string>;
  /** Confirma quem é, antes de apagar; sem palavra-passe, pelo Google. */
  again(password?: string): Promise<void>;
  leave(): Promise<void>; erase(): Promise<void>;
}
/** Resolve depois de se saber se há alguém com sessão. */
export function openAccounts(): Promise<Accounts>;
```

- [ ] **Step 1: Write the failing test**

```ts
it.each([['auth/invalid-credential', 'wrong'], ['auth/wrong-password', 'wrong'], ['auth/user-not-found', 'wrong'], ['auth/email-already-in-use', 'taken'], ['auth/weak-password', 'weak'],
  ['auth/invalid-email', 'email'], ['auth/network-request-failed', 'offline'], ['auth/too-many-requests', 'often'], ['auth/popup-closed-by-user', 'closed'], ['auth/cancelled-popup-request', 'closed'],
  ['auth/popup-blocked', 'blocked'], ['auth/operation-not-supported-in-this-environment', 'blocked'], ['auth/whatever', 'other']])('reads %s as %s', (code, problem) => { expect(problemOf({ code })).toBe(problem); });
it('reads anything else as other', () => { for (const e of [null, 'x', new Error('x')]) expect(problemOf(e)).toBe('other'); });
```

- [ ] **Step 2:** Run: `npx vitest run tests/unit/client/firebase.test.ts` · Expected: FAIL.
- [ ] **Step 3: Implementar** com `initializeAuth`, `indexedDBLocalPersistence` e depois `browserLocalPersistence`, `browserPopupRedirectResolver`, `signInWithPopup`; `auth.languageCode = 'pt-PT'`. Ler a versão instalada de `firebase/auth` antes de escrever: os nomes vêm dos tipos dela, não de memória.
- [ ] **Step 4:** Run: o mesmo, e `npm run build` · Expected: PASS, e o Firebase num ficheiro à parte em `dist/assets/`, fora do principal.
- [ ] **Step 5:** `git add package.json package-lock.json src/client/firebase.ts tests/unit/client/firebase.test.ts && git commit -m "feat: the page can sign in with Firebase"`

---

### Task 8: A janela, e tudo ligado

**Files:**
- Create: `src/client/accountscreen.ts`, `tests/integration/account.spec.ts`, `tests/integration/pass.ts`
- Modify: `src/client/profilescreen.ts`, `src/client/screens.ts`, `src/client/screens.css`, `src/client/strings.ts`, `src/main.ts`, `tests/integration/online.spec.ts`
- Test: os dois de integração; `production/qa/evidence/conta-{entrar,erro,perfil,fim-sem-conta}.png`

**Interfaces:**
- Consumes: `openAccounts`, `problemOf` (Tarefa 7); `Keeping` (Tarefa 6); mensagens (Tarefa 4).
- Produces: `createAccountScreen(root: HTMLElement, act: { google(): Promise<void>; enter(email: string, password: string): Promise<void>; create(email: string, password: string): Promise<void>; reset(email: string): Promise<void> }): { open(): void; close(): void }`.

Textos, em `T.account`:

| Chave | Texto |
|---|---|
| `way` | Guardar o meu progresso |
| `google` | Continuar com o Google |
| `email` / `password` | Email / Palavra-passe |
| `enter` / `create` | Entrar / Criar conta |
| `forgot` / `sent` | Esqueci-me da palavra-passe / Se esse email tiver conta, vai receber uma mensagem |
| `wrong` / `taken` | Email ou palavra-passe errados / Esse email já tem conta: toca em Entrar |
| `weak` / `badEmail` | Escolhe uma palavra-passe mais comprida / Esse email não parece certo |
| `offline` / `often` | Sem ligação. Tenta outra vez. / Demasiadas tentativas. Espera um pouco. |
| `closed` / `blocked` | A janela do Google fechou-se antes do fim / O Google não abriu aqui. Entra com email e palavra-passe. |
| `other` | Não foi possível entrar. Tenta outra vez. |
| `leave` / `unsent` | Sair da conta / Há progresso que ainda não foi guardado. Se saíres agora, perde-se. |
| `erase` / `eraseSure` / `eraseFailed` | Apagar conta / Apagar a conta, o progresso e os pontos de liga? Não se pode desfazer. / Não conseguimos apagar a conta. Tenta outra vez. |
| `whose` / `only` / `both` | Este telemóvel tem progresso de outra conta / Usar só o da conta / Juntar os dois |
| `guest` | Com conta, esta partida contava para a liga |

- [ ] **Step 1: Write the failing integration test.** `pass.ts` faz um par RSA, serve a chave num endereço local (`PASS_KEYS`) e imita, com `page.route`, `identitytoolkit.googleapis.com` e `securetoken.googleapis.com`, para o Firebase verdadeiro correr sem rede. `online.spec.ts` passa a entrar com conta nos testes da liga. Casos:

```ts
test('plays without an account, and is told what one would do', …)
test('keeps the progress, and finds it on another phone', …)        // dois contextos, mesma conta: o segundo mostra o nível do primeiro
test('asks before mixing two people on one phone', …)
test('says what went wrong, and lets them try again', …)            // INVALID_LOGIN_CREDENTIALS → T.account.wrong; o botão volta a servir
test('signs in once for two taps, and minds no window closed meanwhile', …)
test('goes back to the match after a break with no pass to be had', …)
test('leaves the phone as new after signing out', …)
test('erases the account after asking who it is again', …)
test('has every button of the window at least 44 px tall, inside the screen', …)   // 844×390 e 667×375
```

- [ ] **Step 2:** Run: `npm run build:single && npm run build && npm run build:server && npx playwright test account` · Expected: FAIL.
- [ ] **Step 3: Implementar.**
  - `openAccounts` importa-se com `import('./client/firebase')`, só ao abrir a janela ou se `keeping.owner` não for ''. O botão do Google fica inativo até estar carregado: no Safari, a janela tem de abrir no próprio toque.
  - Sem `apiKey`, ou sem servidor: nenhum botão de conta.
  - `greet`: sem sessão, sem `pass` e com `level: skill.level`; com sessão, `pass: await accounts.pass()`. Enquanto o Firebase carrega e há `owner`, `pass: ''`.
  - Enviar `keep` por `reach`, como a tabela: ao entrar, ao abrir com conta, e depois de `count()`. `reach`, `asking` e `spare` passam a contar também com isto.
  - Entrar e sair com a linha aberta: `link.renew()`.
  - `count()`: `skill.add` em todas as partidas do "Jogar" com `seconds >= SHORT`, não só com `foe.here`.
  - Sem conta, `rank` é null e o que `createStanding` guardou apaga-se ao sair; "Sair da classificação" só aparece com conta.
  - `rated` com `why: 'off'` e sem conta mostra `T.account.guest`.
  - Apagar: `again` → `erase` ao servidor → `erased` → `accounts.erase()` → `keeping.clear()`. Sem resposta em 5 segundos: `eraseFailed`, e nada se apaga no telemóvel.
  - Formulário com `autocomplete` `email`, `current-password` e `new-password`; letra de 16 px, para o iPhone não ampliar.
- [ ] **Step 4:** Run: `npm test` · Expected: PASS, tudo.
- [ ] **Step 5: Ver a correr.** `npm run server`, percorrer a janela num ecrã de telemóvel deitado, guardar as quatro imagens.
- [ ] **Step 6:** `git add -A src tests production/qa/evidence && git commit -m "feat: players can keep their progress in an account"`

---

### Task 9: Publicar

**Files:**
- Modify: `deploy.sh`, `README.md`, `docs/superpowers/specs/2026-12-27-classificacao-ligas-design.md` (nota no topo que aponta para o desenho novo)

- [ ] **Step 1:** Em `deploy.sh`, trocar os passos do Firestore pelo único que resta, e tirar `PROJECT_ID` das variáveis do serviço. `--cpu-throttling` fica.

```
gcloud projects add-iam-policy-binding treseras --member "serviceAccount:CONTA_DO_SERVICO" --role roles/datastore.user
```

- [ ] **Step 2:** No README, "O que o servidor guarda": as três coleções, o email no Firebase, como apagar a conta no jogo, e como apagar uma à mão.
- [ ] **Step 3:** `git commit -am "docs: accounts, and what is kept of them"`
- [ ] **Step 4: Com o sim do dono**, dar a permissão, correr `./deploy.sh` e confirmar no endereço público:
  - entrar com email num telemóvel e ver o mesmo nível noutro;
  - entrar com Google no Safari, e com o jogo instalado no ecrã principal do iPhone;
  - uma partida mexe nos pontos, e estes continuam lá depois de o servidor adormecer;
  - com a `apiKey` e sem passar pelo servidor, ler `contas` dá "permission denied":

```bash
curl -s "https://firestore.googleapis.com/v1/projects/treseras/databases/(default)/documents/contas" | grep PERMISSION_DENIED
```
