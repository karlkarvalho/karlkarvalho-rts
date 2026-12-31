# Três Eras

Jogo de estratégia em tempo real para o browser do telemóvel, inspirado em Age of Empires. Recolhe comida, madeira e ouro, constrói a tua vila, avança três eras e derrota o adversário, com uma de quatro civilizações. Não há limite de tempo: a partida só acaba quando alguém é derrotado ou desiste.

**Nesta versão:** "Jogar" encontra um adversário em segundos; "Partida com amigos" abre uma sala para 2 a 4 pessoas, por link ou código, todos contra todos ou em equipas. Cada partida do "Jogar" conta para uma liga, de Ferro a Lenda, com um emblema junto da alcunha e uma tabela com os primeiros e os teus vizinhos; as partidas com amigos e o desafio do dia não contam ([desenho](docs/superpowers/specs/2026-12-27-classificacao-ligas-design.md)). Cada pessoa escolhe a sua alcunha, e há mensagens prontas também no "Jogar" ([desenho](docs/superpowers/specs/2026-12-27-populacao-chat-convites-design.md)). O exército marcha junto, com cada tipo de tropa no seu lugar, cada tropa procura o inimigo que vence e há um botão "Recuar" ([desenho](docs/superpowers/specs/2026-12-27-ataque-em-formacao-design.md)). Perto do Centro da Vila ou do Castelo, sem inimigos por perto, os feridos curam-se (3% da vida por segundo), e o botão "Grito" dá a todo o exército 8 segundos com mais 25% de dano e 20% de velocidade, a cada 60 segundos ([desenho](docs/superpowers/specs/2026-12-27-cura-e-grito-de-guerra-design.md)). A batalha ouve-se (arcos, cerco, cascos, passos, vozes, fogo e um toque de trompa para "Atacar" e outro para "Recuar"), o exército em marcha levanta pó, a carga de cavalaria nota-se, as ordens marcam o chão com anéis e, onde o telemóvel o permite, há vibração ([desenho](docs/superpowers/specs/2026-12-27-som-e-efeitos-de-combate-design.md)). Os sons de ferramentas e de combate e os instrumentos da música são gravações de uso livre (CC0), de Kenney, rubberduck, Ben Jaszczak e Brian Nelson, qubodup, artisticdude, EZduzziteh, Fantozzi, HaelDB, AntumDeluge e Versilian Studios, listadas em [provenance.yaml](assets/provenance.yaml). Jogar sem ligação é a etapa seguinte, descrita no [desenho do jogo](docs/superpowers/specs/2026-12-26-rts-mobile-pwa-design.md).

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

A primeira publicação sai sem a base de dados da classificação: joga-se na mesma, mas nenhuns pontos ficam guardados e a tabela não aparece. Para a ligar, segue uma vez os passos à mão explicados em `deploy.sh` e publica outra vez.

## O que o servidor guarda

Só o que a classificação precisa, na base de dados Firestore do mesmo projeto Google:

- **Coleção `ligas`**: um registo por telemóvel com pelo menos uma partida do "Jogar" que contou. Tem a alcunha, o aspeto da vila, os pontos, as partidas contadas, as vitórias, o dia da última partida e os últimos 10 adversários, com o dia de cada um. O telemóvel é reconhecido por um código baralhado (SHA-256); o original não é guardado.
- **Coleção `ligas-elenco`**: um só documento, `atual`, com os adversários do computador e os pontos deles.

Não guarda email, endereço de rede, localização, aparelho nem as partidas. Quem não joga há 180 dias é apagado quando o servidor arranca. Neste computador (`npm run server`) nada fica guardado: a classificação dura enquanto o servidor estiver ligado. Se a base de dados falhar, joga-se na mesma. Quem entrar durante a falha não ganha nem perde pontos.

Com a base de dados ligada, o servidor deve ficar acordado alguns minutos depois de sair o último jogador, para que as partidas abandonadas contem como derrota. Esse tempo é pago e liga-se em `deploy.sh` (`--no-cpu-throttling`); até lá está desligado.

Para apagar um registo à mão: na consola do Google Cloud, abre Firestore, a coleção `ligas`, filtra por `name` igual à alcunha e apaga o documento. A alcunha pode repetir-se: confirma os pontos antes de apagar. Faz isto com a pessoa fora do jogo há mais de 3 minutos, senão a partida seguinte volta a gravar o registo.

## Onde está cada coisa

| Pasta | O que tem |
|---|---|
| `src/sim/` | As regras: recursos, construção, eras, combate, pontos. Sem ecrã nem relógio, sempre com o mesmo resultado |
| `server/` | As salas, as partidas online e a classificação: valida cada ordem e manda a cada um só o que pode ver |
| `src/net/` | As mensagens entre a página e o servidor |
| `src/bot/` | O adversário, com três estratégias |
| `src/session/` | A ligação entre quem joga e a partida |
| `src/client/` | Cena 3D, toques, interface, ecrãs, efeitos e sons |
| `data/` | Todos os números do jogo |
| `assets/` | Modelos 3D; a origem e licença de cada um está em `assets/provenance.yaml` |
| `public/` | Ícones e manifesto da app |
| `tools/asset-pipeline/` | Prepara os modelos a partir dos pacotes KayKit, em `assets/source/` (fora do git) |

Os modelos são de [Kay Lousberg](https://kaylousberg.itch.io) (KayKit), CC0.
