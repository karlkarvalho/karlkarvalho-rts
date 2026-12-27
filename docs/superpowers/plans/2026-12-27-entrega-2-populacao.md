# Entrega 2: população — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ninguém fica sem lugar para tropas: até 80 de população, dos quais no máximo 40 aldeões.

**Architecture:** Um limite novo nos dados e uma razão nova para recusar o treino, verificados nas regras que a página, o servidor e o computador já partilham. Depois afina-se o computador com `npm run sim` e mede-se o custo no telemóvel e no servidor.

**Tech Stack:** TypeScript 7, three.js 0.186, Vitest 5, Playwright 1.64.

**Spec:** `docs/superpowers/specs/2026-12-27-populacao-chat-convites-design.md`, secção 4.

**Começa depois da entrega 1:** usa `balance.rules` e a janela do nome dos testes.

## Global Constraints

- "Máximo **80** por jogador, dos quais no máximo **40 aldeões**." Sempre 40 lugares ou mais que só tropas ocupam.
- Pode afinar-se: população dada pelas casas, todo o comportamento do computador, e o máximo de aldeões entre 35 e 40. "Custos, tempos e força de unidades e edifícios não mudam."
- Não se afrouxam os limites dos testes. Se não couber depois de otimizar, para-se e volta-se ao dono.
- `src/sim/` e `src/bot/` puros. Números em `data/`. Textos em `strings.ts`, em português europeu.
- `PROTOCOL` sobe para 6 e `rules` para 5.
- Não publicar sem ordem do dono.

## Review Focus

1. Dois toques rápidos em Aldeão com 39: só um entra na fila (tarefa 1).
2. Com 40 aldeões e casas cheias, a razão é o limite de aldeões, não "Faltam casas" (tarefa 1).
3. Morre um aldeão com 40: pode treinar-se outro (tarefa 1).
4. Uma partida guardada antes da mudança não se retoma nem conta como derrota (tarefa 1).
5. Uma partida longa entre quatro, com tudo cheio, continua a acabar e fluida (tarefas 2 e 3).

---

### Task 1: As regras e o que se vê

**Files:**
- Modify: `data/game_balance.json`, `src/sim/balance.ts`, `src/sim/types.ts` (`Reason`), `src/sim/construction.ts`, `src/sim/commands.ts:70-81`, `src/net/protocol.ts`, `src/client/refusal.ts`, `src/client/strings.ts`, `src/client/hud/menus.ts` (`villagerMenu`)
- Test: `tests/unit/sim/production.test.ts`, `tests/unit/sim/construction.test.ts:66`, `tests/unit/client/{refusal,saved}.test.ts`, `tests/integration/hud.spec.ts`

**Interfaces:**
- Produces: `balance.popMax === 80`; `balance.villagersMax === 40` (`"villagers_max"` nos dados); `villagersOf(s: GameState, p: PlayerId): number` em `construction.ts`, vivos mais em fila; `Reason` ganha `'villagers'`; `T.villagersMax = 'Já tens todos os aldeões. Treina tropas.'`.

- [ ] **Step 1:** Guardar a medida de partida: `npm run sim 2>&1 | tee production/qa/sim-antes-populacao.txt`.
- [ ] **Step 2: Testes que falham** em `production.test.ts`

```ts
describe('the most villagers', () => {
  /** A town with room for all and so many villagers. */
  const crowd = (n: number) => {
    const s = arena({ keepBases: true }); s.players[0].res = { food: 9000, wood: 9000, gold: 9000 };
    for (const [id, u] of s.units) if (u.owner === 0) s.units.delete(id);
    for (let i = 0; i < 14; i++) addBuilding(s, 0, 'house', { x: 4 + (i % 10) * 3, y: 40 + Math.floor(i / 10) * 3 });
    addBuilding(s, 0, 'barracks', { x: 30, y: 30 });
    for (let i = 0; i < n; i++) addUnit(s, 0, 'villager', { x: 5 + i % 10, y: 52 + Math.floor(i / 10) });
    return s;
  };
  it('leaves room for soldiers', () => {
    const s = crowd(balance.villagersMax); expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBe('villagers'); expect(applyCommand(s, 0, { t: 'train', kind: 'spearman' })).toBeNull();
    expect(balance.popMax - balance.villagersMax).toBeGreaterThanOrEqual(40);
  });
  it('counts those on their way', () => {
    const s = crowd(balance.villagersMax - 1); expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBeNull(); expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBe('villagers');
  });
  it('gives the place back when one dies', () => {
    const s = crowd(balance.villagersMax); s.units.delete([...s.units.values()].find(u => u.owner === 0)!.id); expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBeNull();
  });
  it('is the reason given even with no house free', () => {
    const s = crowd(balance.villagersMax); for (const [id, b] of s.buildings) if (b.owner === 0 && b.kind === 'house') s.buildings.delete(id);
    expect(applyCommand(s, 0, { t: 'train', kind: 'villager' })).toBe('villagers');
  });
});
```

  Em `refusal.test.ts`: `refusal({ t: 'train', kind: 'villager' }, 'villagers', v)` dá `'Já tens todos os aldeões. Treina tropas.'`. Trocar os `50` fixos de `construction.test.ts` por `balance.popMax`, com casas suficientes para lá chegar.
- [ ] **Step 3:** `npx vitest run`. Esperado: FAIL.
- [ ] **Step 4:** Implementar. A verificação de aldeões vem antes da de população. `PROTOCOL = 6`, `"rules": 5`.
- [ ] **Step 5:** Em `saved.test.ts`: uma partida com `rules: 4` dá `find() === null`. Em `flow.spec.ts`: com essa partida no telemóvel, a página abre no início e `played` do perfil não muda.
- [ ] **Step 6:** No menu de aldeões, o título passa a `Aldeões 32/40`, contando os em fila; atualiza-se com o menu aberto. Teste em `hud.spec.ts`: a cena `village` mostra `Aldeões N/40`, e treinar um soma 1. Imagem `65-aldeoes-limite.png` a 568, 667 e 844.
- [ ] **Step 7:** `npx vitest run && npm run test:e2e`. Esperado: PASS, exceto testes do computador que dependam da afinação da tarefa 2; esses ficam anotados, não alterados.
- [ ] **Step 8:** Commit `feat: up to eighty people, of whom at most forty villagers`.

### Task 2: O computador aproveita os lugares

**Files:**
- Modify: `src/bot/bot.ts:98,174,238-239`, `data/game_balance.json` (`bot`, e `pop` da casa se preciso), `src/sim/balance.ts` (`Balance.bot`)
- Test: `tests/unit/bot/bot.test.ts`, `tests/simulation/*.sim.ts` (sem mudar limites)

**Interfaces:**
- Produces: `balance.bot.fullWave: number` (`"full_wave"`, começa em 24), no lugar dos dois `24` de `bot.ts:238-239`.

- [ ] **Step 1: Testes que falham** em `bot.test.ts`: em 20 minutos simulados com cada plano e nível, o computador nunca pede um aldeão acima de `villagersMax` (vivos mais fila), e pelo menos um plano no nível usual passa de 50 de população.
- [ ] **Step 2:** Correr. Esperado: FAIL.
- [ ] **Step 3:** Limitar os aldeões pedidos a `villagersMax`, trocar os `24` por `fullWave`, e deixar o resto igual.
- [ ] **Step 4:** `npx vitest run tests/unit/bot`. Esperado: PASS.
- [ ] **Step 5:** `npm run sim`. Têm de passar todos: mediana entre 8 e 12 minutos, menos de 5% antes dos 5 minutos, nenhum plano acima de 60%, civilizações entre 42% e 58%, níveis por ordem, lugares justos a 3 e 4, 90% das partidas abaixo de 40 minutos e todas acabadas.
- [ ] **Step 6:** Se algum falhar, afinar nesta ordem, um valor de cada vez e com o `sim` a seguir: `full_wave` e `wave_step`; aldeões por plano; `press_after` e `grow_after`; `pop` da casa (5 a 8); `villagers_max` (35 a 40). Ao fim de 10 tentativas sem passar, parar e levar os números ao dono.
- [ ] **Step 7:** Guardar `production/qa/sim-depois-populacao.txt` e commit `feat: the computer fields larger armies`, com os valores escolhidos e o antes e depois no corpo.

### Task 3: Telemóvel e servidor com tudo cheio

**Files:**
- Modify: `src/stage.ts`, `tests/integration/perf.spec.ts`, `tests/simulation/load.sim.ts`
- Só se falhar: `src/client/scene/units.ts`, `server/match.ts`, `src/net/wire.ts`

**Interfaces:**
- Produces: cena `crowd`: 320 unidades; 40 contra 40 em combate junto à base do jogador 0, com a mistura de `ARMY`, e as outras 240 espalhadas pelas duas bases, fora da vista inicial.

- [ ] **Step 1:** Em `perf.spec.ts`, `two armies of forty, with three hundred and twenty on the map, stay within what a phone can draw`: 844×390, vista normal sobre a batalha, 60 passos; `units >= 320`; `calls < 250` e `triangles < 300_000`. Depois, com a vista o mais afastada possível, 60 passos sem erro, e escrever na consola os valores e o tempo por imagem, sem limite.
- [ ] **Step 2:** Em `load.sim.ts`, um segundo teste: quatro jogadores com 80 unidades cada, metade em combate, 600 passos. O limite é o que já existe: `mean * 2 * data.matches < 100`. Acrescentar o tráfego: menos de 15 KB por segundo para cada telemóvel na partida inteira, como no plano da etapa 2.
- [ ] **Step 3:** `npm run test:e2e -- tests/integration/perf.spec.ts` e `npx vitest run --config vitest.sim.config.ts tests/simulation/load.sim.ts`. Esperado: PASS.
- [ ] **Step 4:** Se falhar, medir antes de mexer e otimizar o que a medição mostrar. Mudar o aspeto das unidades só com o acordo do dono.
- [ ] **Step 5:** Imagem `66-batalha-320.png`. Jogar 5 minutos da cena `crowd` no simulador do iPhone. O simulador não prova a fluidez: isso fica para o telemóvel do dono.
- [ ] **Step 6:** Commit `test: a full map stays within what phones and the server can take`.

### Task 4: Fecho da entrega

**Files:**
- Modify: `docs/superpowers/specs/2026-12-26-rts-mobile-pwa-design.md` (população máxima, tabela de edifícios, computador)

- [ ] **Step 1:** Atualizar o desenho com os números finais.
- [ ] **Step 2:** `npx tsc --noEmit && npm run test && npm run sim`. Esperado: tudo passa.
- [ ] **Step 3:** Jogar uma partida no Jogar até ter 40 aldeões e mais de 40 lugares de tropas, e confirmar o Castelo, as mensagens de recusa e o fim.
- [ ] **Step 4:** Commit `docs: the population as it is now`. Entregar ao dono o antes e depois das simulações, pedir o teste no telemóvel, e perguntar se pode publicar.
