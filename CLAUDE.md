# Três Eras

RTS para telemóvel, no browser. TypeScript, three.js e Vite. Começa pelo [README](README.md) e pelo desenho em `docs/superpowers/specs/`.

- `src/sim/` e `src/bot/` são puros e deterministas: sem DOM, relógio nem `Math.random`. O cliente só envia `Command` e lê `PlayerView`.
- `server/` corre as mesmas regras: nunca acredita no que o cliente manda, e só envia a cada jogador a sua `PlayerView`. Mudou uma mensagem? Sobe `PROTOCOL` em `src/net/protocol.ts`.
- Num jogo encontrado por "Jogar", nada pode mostrar que o adversário é o computador.
- Números do jogo em `data/`, nunca no código. Depois de os mudar, corre `npm run sim`.
- Textos em `src/client/strings.ts`, em português europeu.
- Testes primeiro. Mudanças visíveis: vê-as a correr e guarda a imagem em `production/qa/evidence/`.
- Botões com pelo menos 44 px e longe das zonas seguras do ecrã. Até 250 desenhos e 300 mil triângulos por imagem.
- Assets só com licença CC0, registados em `assets/provenance.yaml`.
- Commits no formato Conventional Commits.
