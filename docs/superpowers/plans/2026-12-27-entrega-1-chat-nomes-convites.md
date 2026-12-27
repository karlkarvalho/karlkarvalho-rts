# Entrega 1: correções, chat, nomes e convites — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jogar com pessoas reais funciona bem do convite ao fim da partida: nome escolhido, código visível, chat no Jogar e Castelo desbloqueado.

**Architecture:** O servidor continua a mandar: passa a entregar mensagens também nas partidas do Jogar e a recusar quem não tem nome. Na página, o teclado do código e o ecrã do convite são ficheiros novos e pequenos; `main.ts` só os liga. A versão das regras separa-se da versão do protocolo.

**Tech Stack:** TypeScript 7, three.js 0.186, Vite 8, `ws` 8, Vitest 5, Playwright 1.64.

**Spec:** `docs/superpowers/specs/2026-12-27-populacao-chat-convites-design.md`, secções 1, 3, 4.3, 5 e 6.

## Global Constraints

- "Num jogo encontrado por "Jogar", nada pode mostrar que o adversário é o computador."
- Textos em `src/client/strings.ts`, em português europeu. Números em `data/`, nunca no código.
- Botões com pelo menos 44 px, fora das zonas seguras; tudo cabe em 568×320.
- `src/sim/` e `src/bot/` puros: sem DOM, relógio nem `Math.random`.
- `PROTOCOL` sobe uma vez nesta entrega, de 4 para 5 (tarefa 5).
- Nenhuma dependência nova. Conventional Commits. Não publicar (`./deploy.sh`) sem ordem do dono.
- Testes unitários: `npx vitest run <ficheiro>`. Integração: `npm run test:e2e`, ou, depois das três construções, `npx playwright test <ficheiro>`.
- Mudança visível: vê-la a correr e guardar a imagem em `production/qa/evidence/`.

## Review Focus

1. Abrir um convite com uma partida guardada a meio: "Agora não" ou Escape volta a ela, sem derrota (tarefa 7).
2. Colar a mensagem inteira do WhatsApp, e não só o código: encontra-se o código do link (tarefa 6).
3. Quem tinha um nome gerado e está a meio de uma sala quando a versão muda: volta à sala sem ser interrompido (tarefa 5).
4. Desistir de escrever o nome depois de tocar em Jogar: fica no início e nada começa (tarefa 5).
5. Várias pessoas na mesma rede de casa ou da escola: 20 ligações entram e, quando uma sai, abre-se o lugar (tarefa 9).

## Ficheiros

| Ficheiro | Papel |
|---|---|
| `src/net/code.ts` (novo) | As letras de um código e como o encontrar num texto |
| `src/client/codepad.ts` (novo) | A janela do código, com o seu teclado |
| `src/client/invite.ts` (novo) | O ecrã de quem abre um convite |
| `server/gate.ts` (novo) | Quem pode ligar-se: origem e ligações por endereço |
| `src/client/self.ts`, `room.ts`, `screens.ts`, `src/main.ts` | Nome escolhido e ligação dos ecrãs |
| `src/client/scene/living.ts` | O bando preso ao mapa |
| `src/client/hud/{hud,menus}.ts`, `hud.css`, `src/client/screens.css` | Chat, era, Castelo |
| `server/lobby.ts`, `server/index.ts`, `src/net/protocol.ts` | Mensagens, nome, porta |

---

### Task 1: O Castelo no máximo de população

**Files:**
- Modify: `src/client/refusal.ts`, `src/client/hud/menus.ts:41-48`, `src/client/strings.ts`, `src/stage.ts`
- Test: `tests/unit/client/refusal.test.ts`, `tests/integration/hud.spec.ts`

**Interfaces:**
- Produces: `buildRefusal(kind: BuildingKind, v: PlayerView): string | null` em `refusal.ts`; `T.housed = 'Já tens lugar para toda a gente'`; cena `full` em `STAGES`: jogador 0 na era dos Castelos, `popCap === balance.popMax`, sem Castelo, com 640 comida, 480 madeira e 350 ouro.

- [ ] **Step 1: Testes que falham** em `refusal.test.ts`

```ts
it('lets a Castle be built with room for everybody, and no more houses', () => {
  const s = arena(); s.players[0].age = 2; s.players[0].res = { food: 900, wood: 900, gold: 900 };
  for (let i = 0; i < balance.popMax / balance.buildings.house.pop!; i++) addBuilding(s, 0, 'house', { x: 4 + (i % 12) * 3, y: 4 + Math.floor(i / 12) * 3 });
  const v = viewFor(s, 0); expect(v.popCap).toBe(balance.popMax);
  expect(buildRefusal('castle', v)).toBeNull();
  expect(buildRefusal('house', v)).toBe('Já tens lugar para toda a gente');
});
it('still says what a building lacks', () => {
  const s = arena(); s.players[0].res = { food: 0, wood: 10, gold: 0 };
  expect(buildRefusal('house', viewFor(s, 0))).toBe('Faltam 40 de madeira');
  expect(buildRefusal('castle', viewFor(s, 0))).toBe(T.ageOf[2]);
});
```

- [ ] **Step 2:** `npx vitest run tests/unit/client/refusal.test.ts`. Esperado: FAIL, `buildRefusal` não existe.
- [ ] **Step 3:** Mover para `buildRefusal` a escolha que está em `buildMenu` (era, número máximo, recursos) e trocar `!!b.pop` por `kind === 'house'`. `buildMenu` passa a usar `off: buildRefusal(kind, v)`.
- [ ] **Step 4:** O mesmo comando. Esperado: PASS.
- [ ] **Step 5:** Criar a cena `full` e, em `hud.spec.ts`, o teste `a Castle can be built with every place taken`: abre `scene=full`, toca em Construir e no cartão `[data-kind=castle]`, e espera que o nome "Castelo" apareça na barra de colocação (`.placing`). Guardar `58-castelo-maximo.png`.
- [ ] **Step 6:** `npm run test:e2e -- tests/integration/hud.spec.ts`. Esperado: PASS.
- [ ] **Step 7:** Commit `fix: a Castle can be built when there is room for everybody`.

### Task 2: Pássaros presos ao mapa

**Files:**
- Modify: `src/client/scene/living.ts:137-147`
- Test: `tests/unit/client/living.test.ts`

**Interfaces:**
- Produces: `interface Sky { center: Vec; wide: number; high: number }` e `createFlight(): (turn: number, now: Sky) => Sky`, exportados de `living.ts`. A função devolve a vista guardada quando o número do bando (`turn`) apareceu pela primeira vez.

- [ ] **Step 1: Teste que falha**

```ts
it('keeps a flock over the ground where it began, wherever the view goes', () => {
  const of = createFlight(), first = of(3, { center: { x: 10, y: 12 }, wide: 20, high: 9 });
  expect(of(3, { center: { x: 40, y: 50 }, wide: 30, high: 14 })).toEqual({ center: { x: 10, y: 12 }, wide: 20, high: 9 });
  expect(first.center).toEqual({ x: 10, y: 12 });
  expect(of(4, { center: { x: 40, y: 50 }, wide: 30, high: 14 }).center).toEqual({ x: 40, y: 50 });
});
it('is not moved by a view that changes in place', () => {
  const of = createFlight(), center = { x: 1, y: 1 }; of(1, { center, wide: 5, high: 5 }); center.x = 9;
  expect(of(1, { center, wide: 5, high: 5 }).center.x).toBe(1);
});
```

- [ ] **Step 2:** `npx vitest run tests/unit/client/living.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar `createFlight` (guarda cópias) e usar o que devolve em vez de `cam.center`, `cam.camera.right + 6` e `cam.camera.top` no bloco do bando. Só esse bloco: a neve e os pombos já estão certos.
- [ ] **Step 4:** O mesmo comando. Esperado: PASS.
- [ ] **Step 5:** Com `npm run dev`, arrastar o mapa durante a passagem de um bando e confirmar que fica para trás.
- [ ] **Step 6:** Commit `fix: birds fly over the map instead of following the view`.

### Task 3: Chat no Jogar

**Files:**
- Modify: `server/lobby.ts:114-119`, `src/main.ts` (`begin`, caso `said`), `src/client/hud/hud.ts:38-76` e a atualização, `src/net/protocol.ts:22` (comentário)
- Test: `tests/unit/server/lobby.test.ts:221`, `tests/integration/online.spec.ts`, `tests/integration/flow.spec.ts`

**Interfaces:**
- Consumes: `HudExtras.speak?(what: Saying, at: Vec): void`, `Hud.said(by, what, at?)`.
- Produces: nenhuma assinatura nova. Em `main.ts`, uma função `heard(by: PlayerId, what: Saying, at?: Vec): void` com o que o caso `said` faz hoje, usada pelo servidor e pelo jogo local.

- [ ] **Step 1: Teste do servidor.** Substituir a afirmação da linha 221 (estranhos não se ouvem) por:

```ts
it('carries what is said between two who met by Jogar, until it is over', () => {
  const l = lobby(), a = new Friend(l, token(1), 'Rita').say({ t: 'find' }), b = new Friend(l, token(2), 'Bruno').say({ t: 'find' });
  for (const x of [a, b]) x.say({ t: 'loaded' }); wait(l, 1);
  a.say({ t: 'say', what: 'luck' }); const by = a.last('go')!.me;
  for (const x of [a, b]) expect(x.last('said')).toEqual({ t: 'said', by, what: 'luck' });
  wait(l, 2 * SECOND); a.say({ t: 'say', what: 'help' }); expect(b.last('said')!.what).toBe('luck'); // plans are for partners
  b.say({ t: 'do', n: 1, c: { t: 'resign' } }); wait(l, 2 * SECOND);
  const n = b.heard.filter(m => m.t === 'said').length; a.say({ t: 'say', what: 'game' }); expect(b.heard.filter(m => m.t === 'said')).toHaveLength(n);
});
```

- [ ] **Step 2:** `npx vitest run tests/unit/server/lobby.test.ts`. Esperado: FAIL, `said` indefinido.
- [ ] **Step 3:** Em `speak`, aceitar qualquer `g`, com ou sem sala. O resto (intervalo, `PLAN`, partida acabada) fica como está.
- [ ] **Step 4:** O mesmo comando. Esperado: PASS.
- [ ] **Step 5: Página.** `begin` passa `speak` sempre que `day` é nulo. Com `online`, envia `say` como hoje; sem `online`, chama `heard(session.me, what)`. Sem resposta e sem nada no ecrã que distinga os dois casos. O botão de mensagens esconde-se, e o menu de mensagens fecha-se, assim que `v.result` existe.
- [ ] **Step 6: Integração.** Em `online.spec.ts`, no teste da desforra, trocar `toHaveCount(0)` por: "Mensagens" visível nos dois, `a` diz "Boa sorte!" e `.heard` de `b` contém "RitaBoa sorte!"; os botões "Ajuda!", "Ataca aqui!" e "Vou a caminho" não existem; na desforra o botão continua. Em `flow.spec.ts`, contra o computador: o botão existe, "Boa sorte!" aparece em `.heard` com o nome de quem joga, o botão descansa o mesmo intervalo, e continua a existir depois de `page.reload()`. Em `daily.spec.ts`: "Mensagens" não existe. Imagem `59-chat-jogar.png`.
- [ ] **Step 7:** `npm run test:e2e`. Esperado: PASS.
- [ ] **Step 8:** Commit `feat: messages in every match found by Jogar`.

### Task 4: O botão da última era

**Files:**
- Modify: `src/client/hud/hud.ts:144`, `src/client/hud/hud.css:26-29,74`
- Test: `tests/integration/hud.spec.ts`

- [ ] **Step 1: Teste que falha** `the last age is a plain sign on one line`: abre `scene=castles` a 568×320, 667×375 e 844×390 (o botão de mensagens existe desde a tarefa 3). Em cada uma: `.age` tem a classe `last`; a largura de `.age > i` é 0; a altura de `.age-name` é inferior a 1,6 vezes o seu tamanho de letra; `.age` não se sobrepõe a nenhum outro botão visível. Para o caso de avançar em direto: abre `scene=feudal`, dá a ordem pelo botão da era, avança até à era dos Castelos com `step` e repete a verificação da largura.
- [ ] **Step 2:** Correr. Esperado: FAIL na largura depois de avançar.
- [ ] **Step 3:** No ramo `v.me.age >= 2`, pôr `ageFill.style.width = '0'`. Em CSS, `.age-name { white-space: nowrap; }`; se não couber, reduzir espaços a menos de 720 px, sem descer dos 44 px nem dos 13 px de letra.
- [ ] **Step 4:** Correr. Esperado: PASS. Imagens `60-ultima-era-{568,667,844}.png`.
- [ ] **Step 5:** Commit `fix: the last age no longer looks like a button still filling`.

### Task 5: Nome obrigatório

**Files:**
- Modify: `src/client/self.ts`, `src/client/room.ts`, `src/client/screens.ts`, `src/client/saved.ts`, `src/sim/balance.ts`, `data/game_balance.json`, `src/net/protocol.ts`, `server/lobby.ts:153`, `src/main.ts`, `src/client/strings.ts`
- Create: `tests/unit/client/self.test.ts`
- Test: `tests/unit/client/saved.test.ts`, `tests/unit/server/lobby.test.ts`, `tests/integration/{online,flow,daily,windows}.spec.ts`

**Interfaces:**
- Produces:
  - `Self.name: string` (`''` se não há nenhum) e `Self.named: boolean` (foi escolhido). Chave nova: `tres-eras.alcunha-escolhida`, com o valor `1`.
  - `RoomScreen.askName(then?: () => void): void`; `Screens.askName(then?: () => void): void`.
  - Em `main.ts`: `withName(go: () => void): void`: se `self.named`, corre `go`; senão abre a janela e corre `go` só depois de guardar.
  - `PROTOCOL = 5`; `Refusal` ganha `'name'`; `balance.rules: number`, em `data/game_balance.json` como `"rules": 4`.
  - Textos: `T.pickName = 'Escolher alcunha'`, `T.sorry.name = 'Escolhe uma alcunha para jogares com outras pessoas.'`.

- [ ] **Step 1: Testes de `self`**

```ts
const phone = (kept: Record<string, string> = {}) => { const m = new Map(Object.entries(kept)); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
it('makes up no name', () => { const s = createSelf(phone()); expect(s.name).toBe(''); expect(s.named).toBe(false); });
it('keeps a name from before, but still asks for one', () => { const s = createSelf(phone({ 'tres-eras.alcunha': 'Lobo_Rita' })); expect(s.name).toBe('Lobo_Rita'); expect(s.named).toBe(false); });
it('remembers that a name was chosen', () => {
  const p = phone(), s = createSelf(p); expect(s.rename('  ')).toBe(false); expect(s.named).toBe(false);
  expect(s.rename('Rita')).toBe(true); expect(s.named).toBe(true); expect(createSelf(p)).toMatchObject({ name: 'Rita', named: true });
});
it('takes no insult kept from before for a name', () => { expect(createSelf(phone({ 'tres-eras.alcunha': 'merda', 'tres-eras.alcunha-escolhida': '1' })).named).toBe(false); });
```

- [ ] **Step 2: Testes do servidor**

```ts
it('takes nobody in without a name, but keeps the one they had', () => {
  const l = lobby(), a = new Friend(l, token(1), ''); expect(a.last('no')).toEqual({ t: 'no', why: 'name', back: false }); expect(a.last('hi')).toBeUndefined(); expect(l.size.people).toBe(0);
  a.say({ t: 'hi', v: PROTOCOL, token: token(1), name: 'Rita' }); expect(a.last('hi')!.name).toBe('Rita');
  const again = new Friend(l, token(1), ''); expect(again.last('hi')!.name).toBe('Rita');
});
```

- [ ] **Step 3: Teste das regras guardadas** em `saved.test.ts`: uma partida guardada tem `rules === balance.rules`, e o ficheiro não importa `PROTOCOL`. Uma partida guardada pela versão atual (`rules: 4`) continua a encontrar-se.
- [ ] **Step 4:** `npx vitest run`. Esperado: FAIL nos testes novos.
- [ ] **Step 5:** Implementar `self`, `saved`, `balance.rules` e o servidor. Em `greet`, a recusa acontece antes de criar a pessoa.
- [ ] **Step 6:** `npx vitest run`. Esperado: PASS.
- [ ] **Step 7: Página.**
  - `play`, `friends`, `enter` e `another` passam por `withName`. A religação (`wasBusy`, `lastRoom`) e a desforra não perguntam: usam `self.name`.
  - A janela abre vazia se `!self.named`, com o nome atual se já foi escolhido. Cancelar não faz mais nada.
  - Sem nome escolhido, o botão do nome no início e no perfil mostra `T.pickName`. No Desafio do dia e nas cenas de teste usa-se `self.named ? self.name : T.you`.
  - `no` com `why: 'name'`: volta ao início e abre a janela do nome.
  - `createSelf` deixa de importar `createOpponents`.
- [ ] **Step 8: Integração.** Os ajudantes `phone()` e `open()` passam a gravar as duas chaves do nome, com uma opção para não as gravar. Testes novos em `online.spec.ts`:
  - `nobody plays under a name they did not choose`: sem nome, tocar em Jogar abre "A tua alcunha" vazia; Cancelar deixa `scene === 'home'`; tocar de novo, escrever "Rita" e guardar leva à procura.
  - `a name from before is asked for once, but never in the middle of a room`: com `tres-eras.alcunha` e sem a chave nova, criar uma sala pede o nome; tirar a chave nova, recarregar a página na sala e confirmar que se volta à sala sem janela.
  Em `daily.spec.ts`: sem nome, o desafio começa e a coluna do resumo diz "Tu".
- [ ] **Step 9:** `npm run test:e2e`. Esperado: PASS. Imagem `61-nome.png`.
- [ ] **Step 10:** Commit `feat: everyone chooses the name they play under`.

### Task 6: O código da sala à vista

**Files:**
- Create: `src/net/code.ts`, `src/client/codepad.ts`, `tests/unit/net/code.test.ts`
- Modify: `src/client/room.ts:98-106`, `src/client/hud/dom.ts:21-32`, `src/client/screens.css`, `index.html`, `src/client/strings.ts`, `server/lobby.ts` (usa `LETTERS` de `code.ts`), `src/main.ts` (`enter`)
- Test: `tests/integration/online.spec.ts`

**Interfaces:**
- Produces:
  - `src/net/code.ts`: `LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'`; `isCode(s: string): boolean`; `codeFrom(text: string): string | null`.
  - `src/client/codepad.ts`: `createCodePad(root: HTMLElement, done: (code: string, pasted: boolean) => void): { open(): void; close(): void }`.
  - `RoomActions.enter(code: string, pasted: boolean): void`; em `main.ts` envia `{ t: 'join', code, keep: pasted }`.
  - Textos: `paste: 'Colar'`, `erase: 'Apagar'`, `noPaste: 'Não deu para colar. Escreve as quatro letras.'`, `noCode: 'Não há nenhum código no que copiaste.'`.

- [ ] **Step 1: Reproduzir.** No simulador do iPhone, em Safari e deitado, abrir o jogo atual (`npm run phone`), tocar em "Tenho um código" e escrever. Guardar `62-codigo-antes.png` e anotar no commit se o teclado tapa o campo. Se a causa for outra, corrigi-la também e dizê-lo no resumo da tarefa.
- [ ] **Step 2: Testes que falham** em `code.test.ts`

```ts
it.each([
  ['BCDF', 'BCDF'], [' bcdf\n', 'BCDF'], ['https://jogo.pt/?sala=BCDF', 'BCDF'], ['https://jogo.pt/?x=1&sala=bcdf#a', 'BCDF'],
  ['Joga Três Eras comigo! (código BCDF). https://jogo.pt/?sala=BCDF', 'BCDF'], ['Joga comigo (código BCDF).', 'BCDF'],
  ['AEIO', null], ['BCD', null], ['BCDFG', null], ['', null], ['olá, tudo bem?', null], ['https://jogo.pt/?sala=AEIO', null],
])('finds the code in %j', (text, code) => { expect(codeFrom(text)).toBe(code); });
```

- [ ] **Step 3:** `npx vitest run tests/unit/net/code.test.ts`. Esperado: FAIL.
- [ ] **Step 4:** Implementar `code.ts`. Ordem: `sala=XXXX` num link; o texto inteiro sem espaços; `código XXXX`. Correr de novo. Esperado: PASS.
- [ ] **Step 5: O teclado.** Uma janela `dialog` com quatro casas (`output` com o nome "Código da sala"), duas filas de 10 letras e uma fila com Cancelar, Apagar, Colar e Entrar. Sem `input`, para o teclado do telemóvel não abrir. Entrar só fica ativo com quatro letras. As teclas físicas de `LETTERS`, Backspace e Enter funcionam enquanto está aberta. Colar usa `navigator.clipboard.readText()`, preenche as casas e não entra sozinho; mexer nas letras depois de colar põe `pasted` a falso.
- [ ] **Step 6: A janela do nome.** A viewport passa a `interactive-widget=resizes-visual`. `show()` põe as janelas com campo de escrita no topo da parte visível (`offsetTop + 4`), logo ao abrir.
- [ ] **Step 7: Integração**
  - O teste atual do código errado passa a usar as teclas do jogo ("Z" quatro vezes) e continua a esperar "Essa sala não existe".
  - `a pasted invitation opens the code, even of a closed room`: com permissão de área de transferência, copiar `${home}?sala=BCDF`, Colar, Entrar e ver a sala `BCDF`. Escrever o mesmo tipo de código à mão dá "Essa sala não existe".
  - `a phone that keeps its clipboard to itself says so`: `readText` rejeita; aparece `T.noPaste`.
  - A 568×320, 667×375 e 844×390: todos os botões da janela têm pelo menos 44×44 px e estão dentro do ecrã. Imagens `62-codigo-{568,667,844}.png`.
- [ ] **Step 8:** `npm run test:e2e`. Esperado: PASS.
- [ ] **Step 9:** No simulador do iPhone, confirmar que o campo do nome se vê com o teclado aberto (`63-nome-teclado.png`).
- [ ] **Step 10:** Commit `feat: the room code is typed on the game's own keys, or pasted`.

### Task 7: O ecrã do convite

**Files:**
- Create: `src/client/invite.ts`
- Modify: `src/main.ts` (arranque, de `const invited` ao `try`), `src/client/screens.ts`, `src/client/screens.css`, `src/client/strings.ts`
- Test: `tests/integration/online.spec.ts`

**Interfaces:**
- Consumes: `codeFrom`, `isCode`; `Self.named`, `Self.rename`.
- Produces: `createInvite(root: HTMLElement, act: { named(): boolean; rename(name: string): boolean; enter(code: string): void; later(): void; copyable: boolean }): { open(code: string): void; close(): void }`; `Screens.invited(code: string): void`.
- Textos: `invitedTo: 'Convite para a sala'`, `enterRoom: 'Entrar na sala'`, `notNow: 'Agora não'`, `haveApp: 'Tens a aplicação instalada?'`, `copyCode: 'Copiar código'`, `codeCopied: 'Copiado. Abre o Três Eras, toca em Tenho um código e em Colar.'`. `inviteText` passa a "Abre o link e entra na sala (código X)." e `waitFriends` a "Quem abrir o link pode entrar nesta sala".

- [ ] **Step 1: Testes que falham**
  - `an invitation asks for a name before it lets anyone in`: sem nome, abrir `?sala=CODE`; vê-se o código e o campo; a sala do anfitrião continua com 1 pessoa; "Entrar na sala" sem nome mostra "Escolhe outra alcunha"; com "Marta" entra e o anfitrião vê "Marta".
  - `an invitation does not end a match left in the middle`: jogar contra o computador, dar uma ordem, abrir `?sala=CODE` na mesma página; "Agora não" volta à partida no mesmo passo ou depois, com `played` igual no perfil. Repetir com Escape. Repetir com "Entrar na sala": entra, e conta uma partida perdida.
  - `the code can be taken to the installed game`: em telemóvel (`hasTouch`, `isMobile`), "Copiar código" copia só as quatro letras e mostra `T.codeCopied`; com `display-mode: fullscreen` simulado, ou num computador, o botão não existe.
  - `a link with no real code says so`: `?sala=AEIO` mostra "Essa sala não existe".
- [ ] **Step 2:** `npm run test:e2e -- tests/integration/online.spec.ts`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** No arranque com `sala`: nada se liga nem se apaga antes da escolha. O endereço só perde `?sala=` quando se escolhe. "Entrar na sala" dá a partida guardada por perdida, se houver, e corre `{ t: 'join', code, keep: true }`. "Agora não" e Escape seguem o arranque normal: `goBack(left)`, ou `link.start()` se `self.wasBusy()`, ou o início. Uma partida guardada há demasiado tempo conta como perdida, como hoje. `copyable` = ponteiro grosso e fora de `display-mode` `fullscreen` e `standalone` e de `navigator.standalone`.
- [ ] **Step 4:** O ajudante `party()` passa a tocar em "Entrar na sala". Correr de novo. Esperado: PASS.
- [ ] **Step 5:** Verificar a 568×320, com e sem campo de nome. Imagens `64-convite-{nome,copiar}.png`.
- [ ] **Step 6:** Commit `feat: an invitation shows the room and asks for a name first`.

### Task 8: O convite na aplicação, em Android

**Files:**
- Modify: `public/manifest.webmanifest`
- Test: `tests/integration/install.spec.ts`

- [ ] **Step 1: Teste que falha:** o manifesto contém `launch_handler: { client_mode: 'navigate-existing' }`, `scope: './'` e `id: './'`.
- [ ] **Step 2:** Acrescentar `"launch_handler": { "client_mode": "navigate-existing" }`. Uma partida aberta na aplicação não se perde: a tarefa 7 volta a ela com "Agora não".
- [ ] **Step 3:** `npx playwright test tests/integration/install.spec.ts`. Esperado: PASS.
- [ ] **Step 4:** Commit `feat: invitations open in the installed game where the phone allows it`.

### Task 9: A porta do servidor

**Files:**
- Create: `server/gate.ts`, `tests/unit/server/gate.test.ts`
- Modify: `server/index.ts`, `data/online.json` (`"perAddress": 20`)

**Interfaces:**
- Produces:
  - `sameSite(origin: string | undefined, host: string | undefined): boolean`
  - `addressOf(forwarded: string | undefined, socket: string | undefined, behindProxy: boolean): string`
  - `createGate(most: number): { enter(address: string): boolean; leave(address: string): void }`

- [ ] **Step 1: Testes que falham**

```ts
it('lets in only the pages of the game itself', () => {
  expect(sameSite('https://jogo.pt', 'jogo.pt')).toBe(true); expect(sameSite('http://localhost:8080', 'localhost:8080')).toBe(true);
  for (const o of ['https://outro.pt', 'https://jogo.pt.outro.pt', 'null', 'lixo', undefined]) expect(sameSite(o, 'jogo.pt')).toBe(false);
});
it('believes the address the proxy adds, and never the ones before it', () => {
  expect(addressOf('1.1.1.1, 2.2.2.2', '10.0.0.1', true)).toBe('2.2.2.2'); expect(addressOf('1.1.1.1', '10.0.0.1', false)).toBe('10.0.0.1'); expect(addressOf(undefined, '10.0.0.1', true)).toBe('10.0.0.1');
});
it('holds twenty from one address, and gives a place back', () => {
  const g = createGate(20); for (let i = 0; i < 20; i++) expect(g.enter('a')).toBe(true);
  expect(g.enter('a')).toBe(false); expect(g.enter('b')).toBe(true); g.leave('a'); expect(g.enter('a')).toBe(true);
});
```

- [ ] **Step 2:** `npx vitest run tests/unit/server/gate.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar e ligar: `sameSite` em `verifyClient`; `enter` antes de guardar a ligação, com `close(1013)` se falhar; `leave` uma só vez, no `close` de quem entrou. `behindProxy = !!process.env.K_SERVICE`, que só existe no Cloud Run.
- [ ] **Step 4:** Confirmar na documentação do Cloud Run em que posição de `X-Forwarded-For` vem o cliente quando não há balanceador, e ajustar `addressOf` e o teste se não for a última. Um engano aqui poria toda a gente no mesmo limite.
- [ ] **Step 5:** `npx vitest run && npm run test:e2e`. Esperado: PASS.
- [ ] **Step 6:** Commit `feat: the server takes only the game's own pages, twenty from one address`.

### Task 10: Fecho da entrega

**Files:**
- Modify: `docs/superpowers/specs/2026-12-26-rts-mobile-pwa-design.md` (secções do início, das salas, do nome e das mensagens), `README.md` se descrever o convite ou o nome

- [ ] **Step 1:** Atualizar o desenho original com o que mudou, com ligação ao desenho novo.
- [ ] **Step 2:** `npx tsc --noEmit && npm run test && npm run sim`. Esperado: tudo passa; o `sim` não muda, porque nenhuma regra mudou.
- [ ] **Step 3:** Duas janelas contra `npm run server`: convite, nome, sala, partida, mensagens, desforra. Sem erros na consola.
- [ ] **Step 4:** Commit `docs: names, invitations and messages as they are now`.
- [ ] **Step 5:** Entregar ao dono a lista do que só ele pode confirmar: abrir um convite com a aplicação instalada em Android e em iPhone, copiar e colar o código, e, depois de publicar, entrar a partir de duas redes diferentes. Perguntar se pode publicar.
