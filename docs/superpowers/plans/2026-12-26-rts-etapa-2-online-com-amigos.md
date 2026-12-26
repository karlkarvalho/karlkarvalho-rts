# Etapa 2: jogar com pessoas

**Objetivo:** 2 a 4 amigos entram numa sala por link ou código, ficam prontos e jogam a mesma partida, em ambos os modos. "Jogar" encontra uma pessoa quando houver uma à procura; senão, o adversário simulado de sempre.

**Desenho:** `docs/superpowers/specs/2026-12-26-rts-mobile-pwa-design.md`, secções 3, 5, 6 e 8.

**Arquitetura:** um processo Node serve a página e um WebSocket em `/jogo`. O servidor corre as mesmas regras de `src/sim/`, 10 vezes por segundo, e manda a cada jogador só o que mudou no que ele pode ver. O cliente guarda essas vistas atrás da mesma interface `Session` e mostra de imediato o efeito das suas ordens.

## Limites
- Uma instância no Cloud Run (mínimo 0, máximo 1): as salas vivem na memória desse processo.
- Única dependência nova em execução: `ws`, no servidor. Colyseus era só proposta: sincroniza um estado igual para todos, e aqui cada jogador vê uma parte diferente.
- O servidor não acredita em nada do cliente: forma das mensagens, dono, custo, frequência e tamanho são verificados.

## Tarefas (testes primeiro em cada uma)
1. **Mensagens** `src/net/protocol.ts`, `src/net/wire.ts`: `createPacker()` guarda o que um jogador já recebeu e dá só a diferença; `unpack(prev, delta)` refaz a vista. Ordens dos inimigos e recursos fora da vista não são enviados. Menos de 15 KB por segundo numa partida a 4.
2. **Partida no servidor** `server/match.ts`: ordens limpas (`cleanCommand`), bots, substituição ao fim de 10 s, regresso, pausa até 3 min sem ninguém, desistência em equipa.
3. **Salas** `server/lobby.ts`: criar, entrar, prontos, contagem de 3 s, modos, equipas, bots, anfitrião que passa, lugares guardados 3 min, fila do "Jogar", carregamento até 30 s, volta à sala no fim. Relógio e envio injetados.
4. **Processo** `server/index.ts`: ficheiros, WebSocket, batimento, limites. `npm run server`.
5. **Sessão remota** `src/session/remoteSession.ts`, `src/client/link.ts`: vistas com um passo de folga, ordens mostradas logo, religação automática.
6. **Ecrãs**: alcunha, sala, convite, código, sem ligação, a assistir; interface e resultado para até 4.
7. **Prova**: quatro browsers contra um servidor verdadeiro, ligação cortada e regresso, consumo de rede e de processador.

## Atenção na revisão
1. Quem partilha o link no WhatsApp perde a ligação por instantes: a sala e o lugar têm de estar lá quando voltar.
2. Duas ordens rápidas com recursos para uma: só uma vale, e o ecrã não salta.
3. Mensagens malformadas ou enormes nunca derrubam o servidor.
4. Ninguém recebe o que não pode ver.
5. Sair a meio do carregamento ou da contagem não deixa os outros presos.
