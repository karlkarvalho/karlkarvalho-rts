# Três Eras

Jogo de estratégia em tempo real para o browser do telemóvel, inspirado em Age of Empires. Recolhe comida, madeira e ouro, constrói a tua vila, avança três eras e derrota o adversário, com uma de quatro civilizações. Não há limite de tempo: a partida só acaba quando alguém é derrotado ou desiste.

**Nesta versão:** "Jogar" encontra um adversário em segundos; "Partida com amigos" abre uma sala para 2 a 4 pessoas, por link ou código, todos contra todos ou em equipas. Cada pessoa escolhe a sua alcunha, e há mensagens prontas também no "Jogar" ([desenho](docs/superpowers/specs/2026-12-27-populacao-chat-convites-design.md)). O exército marcha junto, com cada tipo de tropa no seu lugar, cada tropa procura o inimigo que vence e há um botão "Recuar" ([desenho](docs/superpowers/specs/2026-12-27-ataque-em-formacao-design.md)). Perto do Centro da Vila ou do Castelo, sem inimigos por perto, os feridos curam-se (3% da vida por segundo), e o botão "Grito" dá a todo o exército 8 segundos com mais 25% de dano e 20% de velocidade, a cada 60 segundos ([desenho](docs/superpowers/specs/2026-12-27-cura-e-grito-de-guerra-design.md)); o equilíbrio destas regras ainda não foi simulado (`npm run sim`), e falta fazê-lo antes de publicar. A batalha ouve-se (arcos, cerco, cascos, passos, vozes, fogo e um toque de trompa para "Atacar" e outro para "Recuar"), o exército em marcha levanta pó, a carga de cavalaria nota-se, as ordens marcam o chão com anéis e, onde o telemóvel o permite, há vibração ([desenho](docs/superpowers/specs/2026-12-27-som-e-efeitos-de-combate-design.md)). Os sons de ferramentas e de combate e os instrumentos da música são gravações de uso livre (CC0), de Kenney, rubberduck, Ben Jaszczak e Brian Nelson, qubodup, artisticdude, EZduzziteh, Fantozzi, HaelDB, AntumDeluge e Versilian Studios, listadas em [provenance.yaml](assets/provenance.yaml). Jogar sem ligação é a etapa seguinte, descrita no [desenho do jogo](docs/superpowers/specs/2026-12-26-rts-mobile-pwa-design.md).

## Jogar no computador ou no telemóvel

```sh
npm install
npm run dev      # neste computador, sem partidas online
npm run server   # o jogo completo, com salas, em http://localhost:8080
npm run phone    # e em qualquer telemóvel na mesma rede: abre o endereço "Network" que aparece
```

No iPhone: abre o jogo no Safari, toca em Partilhar e em "Adicionar ao ecrã principal". Fica com ícone e abre em ecrã inteiro.

## Verificar

```sh
npm test         # regras, interface e fluxo completo no browser (precisa do Chrome)
npm run sim      # 200 partidas bot contra bot: duração e equilíbrio
npm run build    # a página final, em dist/
```

Os testes no browser usam o Chrome instalado; outro browser indica-se em `PAGE_SHOT_BROWSER`.

## Publicar no Google Cloud Run

```sh
./deploy.sh
```

Publica o que está nesta pasta (a página e o servidor das partidas, num só processo), no mesmo projeto Google do Frontline FPS, com mínimo de 0 instâncias e máximo de 1. Precisa apenas da sessão iniciada em `gcloud`. `PROJECT_ID`, `REGION` e `SERVICE` mudam o destino. As salas vivem na memória: publicar uma versão nova termina as partidas que estiverem a decorrer.

## Onde está cada coisa

| Pasta | O que tem |
|---|---|
| `src/sim/` | As regras: recursos, construção, eras, combate, pontos. Sem ecrã nem relógio, sempre com o mesmo resultado |
| `server/` | As salas e as partidas online: valida cada ordem e manda a cada um só o que pode ver |
| `src/net/` | As mensagens entre a página e o servidor |
| `src/bot/` | O adversário, com três estratégias |
| `src/session/` | A ligação entre quem joga e a partida |
| `src/client/` | Cena 3D, toques, interface, ecrãs, efeitos e sons |
| `data/` | Todos os números do jogo |
| `assets/` | Modelos 3D; a origem e licença de cada um está em `assets/provenance.yaml` |
| `public/` | Ícones e manifesto da app |
| `tools/asset-pipeline/` | Prepara os modelos a partir dos pacotes KayKit, em `assets/source/` (fora do git) |

Os modelos são de [Kay Lousberg](https://kaylousberg.itch.io) (KayKit), CC0.
