# Jogo de estratégia em tempo real para telemóvel (PWA): design

Data: 2026-12-26 · Estado: **aprovado** · Nome do jogo: por escolher

Legenda: **[D]** decidido pelo dono do jogo · **[P]** proposta nossa, aberta a correção.
Todos os números de equilíbrio são valores de partida, a afinar em testes, e vivem
em ficheiros de dados, nunca no código.

O início, as salas, o nome, as mensagens, as versões e os limites do servidor foram revistos a
2026-12-27: ver o [desenho novo](2026-12-27-populacao-chat-convites-design.md) (secções 1, 3, 4.3, 5 e 6).

O ataque em formação, os alvos preferidos e o botão "Recuar" (versão 6 das regras) juntaram-se depois: ver o
[desenho do ataque em formação](2026-12-27-ataque-em-formacao-design.md). 

A cura em casa e o botão "Grito de guerra" (versão 7 das regras) juntaram-se a seguir: ver o
[desenho da cura e do Grito](2026-12-27-cura-e-grito-de-guerra-design.md). A simulação de
equilíbrio das versões 6 e 7 foi corrida a 2026-12-28 e passou: `production/qa/sim-depois-cura-e-grito.txt`.

## 1. Intenção

Um jogo no browser, instalável no telemóvel, inspirado no Age of Empires: recolher
recursos, construir a civilização e derrotar o adversário [D]. Tem de ser
extremamente simples de começar, para todos e sem complicações [D].

Leitura nossa do porquê, apresentada e não corrigida [P]: jogar com amigos em
segundos, sem contas nem instruções.

### Objetivos
- Abrir o endereço e estar numa partida com dois toques, no máximo.
- Um amigo entra na sala só por abrir o link.
- Partidas de cerca de 10 a 12 minutos, sem limite de tempo [D] com decisões reais: economia, eras, composição do exército.
- Aspeto profissional, divertido, low poly, com animações detalhadas, efeitos e sons [D].

### Fora desta versão [P]
Contas, classificações, loja, conversa livre, barcos, muralhas, monges, Maravilha, modo sem internet, matchmaking para 4.

As classificações entraram depois: ver o [desenho da classificação e ligas](2026-12-27-classificacao-ligas-design.md). As contas continuam de fora.

### O que seria falhar, mesmo funcionando
- Precisar de registo, tutorial obrigatório ou explicação para começar.
- Obrigar a gerir aldeões um a um num ecrã pequeno.
- Modelos de estilos misturados, ou unidades que deslizam sem animação.
- Uma ligação que cai estragar a partida dos outros.

## 2. Abordagens consideradas

1. **Web em 3D com servidor a mandar: escolhida [D].** Arranque rápido, dificulta a
   batota, torna simples voltar à partida e substituir jogadores por bots. Custa um
   servidor sempre ligado.
2. **Web com telemóveis sincronizados.** Servidor mais leve e exércitos maiores, mas uma
   diferença mínima entre telemóveis estraga a partida, e regressar é difícil.
3. **Unity exportado para web.** O pack pago entraria diretamente, mas o download e o
   peso no telemóvel contrariam o arranque em segundos.

## 3. Fluxo dos ecrãs

### Início
Nome do jogo, alcunha (escolhida por quem joga, editável, guardada no telemóvel) e três
botões: **Jogar**, em destaque, **Desafio do dia** e **Partida com amigos**. Nos cantos, sem ser preciso tocar-lhes para jogar:
som, perfil e civilização.

O jogo não gera nomes para quem joga: a alcunha pede-se antes de Jogar, criar uma sala, entrar com
código ou por um link, e sem uma válida não se avança. Quem já jogava é perguntado uma vez,
mas nunca a meio de voltar a uma partida ou sala. Sem alcunha, o início mostra "Escolher alcunha"
([desenho novo](2026-12-27-populacao-chat-convites-design.md), 3.3).

### Jogar [D]
Com ligação, a partida corre sempre no servidor, conta para a liga, e a espera, o adversário e a desforra são os do [desenho da classificação e ligas](2026-12-27-classificacao-ligas-design.md) (secção 6). Os passos abaixo são os da primeira versão: valem onde esse desenho não diz outra coisa.

1. Entra na fila de 1 contra 1 e vê uma contagem de até 15 segundos, com "Cancelar".
2. Aparece um oponente: a partida começa logo.
3. Aos 15 segundos sem oponente: entra um bot. Aparece com um nome de jogador, diferente
   em cada partida, e nada no ecrã diz que é um bot [D, 2026-12-26].
4. Os modelos 3D descarregam durante a espera. O relógio só arranca quando ambos
   carregaram, com limite de 30 segundos; quem falhar é substituído por um bot.
5. A partida tem mensagens prontas (ver "Mensagens", na secção 4), seja o adversário quem for.

### Desafio do dia
Um mapa, um rival, duas civilizações e um objetivo por dia, calculados só a partir da data do
telemóvel: iguais para toda a gente, sem servidor. O rival joga sempre com a mesma força. Pode
repetir-se à vontade; conta-se um dia por data, seguidos, e guarda-se a melhor pontuação do dia
no telemóvel. No fim, o cartão para partilhar leva a data, o objetivo e os dias seguidos. Os
objetivos estão em `data/progress.json` (`daily`). Sem alcunha, o resumo diz "Tu".

### Partida com amigos [D]
1. Tocar cria logo a sala, com código de 4 letras e botão **Partilhar link**, que abre a
   partilha do telemóvel (WhatsApp, etc.); no computador, **Copiar link**. O link volta a abrir
   a sala com o mesmo código se ela entretanto tiver fechado. Até 3 convidados, 4 jogadores ao todo.
2. Quem abre o link escolhe a alcunha, se ainda não tiver uma, e cai na sala. Só tem um botão:
   **Pronto**. Também se entra pelo código. As janelas do código e da alcunha abrem no topo do ecrã,
   para o teclado do telemóvel não as tapar.
3. O botão de modo na sala alterna **Todos contra todos** (por omissão) e **Equipas** [D].
   Só o anfitrião o muda [P].
4. Equipas: 4 pessoas jogam 2 contra 2; 2 pessoas jogam juntas contra 2 bots; com 3
   pessoas, um bot completa a equipa de duas. Tocar num jogador troca-o de equipa [P].
5. Todos contra todos: 2 a 4 lugares; o anfitrião pode acrescentar bots [P].
6. Com pelo menos 2 participantes e todas as pessoas prontas, a partida começa após 3
   segundos. Mudar o modo ou os lugares retira os "Pronto".
7. Se o anfitrião sair, a sala passa ao jogador seguinte. Uma sala vazia fecha.
8. Sala cheia, partida em curso ou código inválido: mensagem clara e botão para o início.

### Fim
Vitória ou derrota, pontos por categoria e **Jogar outra vez**, que na partida com
amigos volta à mesma sala.

## 4. Ecrã de jogo

Telemóvel deitado [D], com esta disposição, aprovada em esboço:

```
[comida madeira ouro  Pop.] [Avançar de era]      7:42 [mini-mapa]

                       mapa isométrico
                                                       (Todos)
(Construir) (Aldeões)    (Grito) (Recuar)
                                           (Treinar) (Atacar)
```

- Um dedo arrasta o mapa; dois fazem zoom.
- Tocar numa tropa escolhe o grupo à volta dela (raio de 6 casas). Tocar no chão move;
  tocar num inimigo ataca. Tocar em "Todos" escolhe o exército inteiro.
- "Atacar" envia contra a base adversária mais próxima todas as tropas que ainda não estão a atacar. Com
  3 ou mais, formam e marcham juntas, cada tipo no seu lugar. Tocar outra vez não interrompe quem já vai
  ([desenho](2026-12-27-ataque-em-formacao-design.md), 3.1 e 3.2). Três ou mais tropas mandadas para um sítio, ou contra um edifício a mais
  de 10 casas, também vão em formação (3.4 e 3.5).
- "Recuar" só aparece enquanto houver tropas nossas a atacar, por cima de "Treinar", na diagonal de "Atacar".
  Manda todas as tropas, cada uma à sua velocidade e sem parar para lutar, para a frente do Centro da Vila
  ([desenho](2026-12-27-ataque-em-formacao-design.md), 3.6).
- "Grito" (o Grito de guerra, secção 5) [D, o botão] fica à esquerda de "Recuar", sempre no mesmo sítio, a
  partir da primeira tropa. A recarregar fica esbatido e mostra os segundos que faltam; tocar-lhe
  avisa "Ainda a recarregar" [P] ([desenho](2026-12-27-cura-e-grito-de-guerra-design.md), 3.2).
- Tocar duas vezes numa tropa escolhe todas as do mesmo tipo no ecrã, para mandar os
  lanceiros contra a cavalaria ou deixar as catapultas atrás.
- Tocar no mini-mapa salta para lá. Um ataque à base mostra um alerta que leva ao local.
- **Construir:** abre a lista; escolhe-se, arrasta-se a sombra e confirma-se. Verde é
  válido, vermelho não. Os aldeões livres mais próximos vão construir.
- **Aldeões:** treinar mais e dizer quantos apanham comida, madeira e ouro, com − e + em cada um
  (premido, continua). Um a mais num lado sai de onde houver mais, sem mexer no último que o jogador
  acertou. "Equilibrado" reparte sozinho. Quem chega depois segue a mesma repartição.
- **Treinar:** mostra as tropas disponíveis, custo e o que cada uma vence. Escolhe o
  edifício livre certo sem obrigar a procurá-lo.
- Opções sem recursos ou era suficientes ficam apagadas e dizem o que falta.
- Alvos de toque com pelo menos 44 px, fora das zonas do entalhe e dos cantos.
- Telemóvel ao alto: mensagem "Roda o telemóvel". A partida continua.
- Primeira partida: três dicas curtas, sem bloquear o jogo [P].

### Mensagens
Só frases prontas, sem texto livre, nas partidas com amigos e em todas as do Jogar, desforras e
partidas retomadas incluídas: "Boa sorte!", "Boa jogada!", "Vou atacar-te!", "Trégua?" e "Bom jogo!".
"Ajuda!", "Ataca aqui!" e "Vou a caminho" só chegam aos parceiros de equipa. Há um intervalo entre
mensagens, e o chat fecha quando a partida acaba. As próprias aparecem de imediato. No Jogar, contra o
computador tudo se comporta como contra uma pessoa, mas não há resposta: nada no ecrã o pode revelar.
O Desafio do dia não tem mensagens ([desenho novo](2026-12-27-populacao-chat-convites-design.md), 3.2).

## 5. Regras da partida

### Eras (3)
| Era | Custo e tempo | Requisito | Desbloqueia |
|---|---|---|---|
| Aldeia | — | — | Casa, Quinta, Armazém, Quartel, lanceiro |
| Feudal | 300 comida, 20 s | Quartel | Campo de tiro, Estábulo, Torre, Ferreiro; arqueiro, cavaleiro |
| Castelos | 500 comida + 300 ouro, 30 s | 2 edifícios da era Feudal | Castelo, Oficina de cerco; aríete, catapulta |

O avanço acontece no Centro da Vila, que entretanto não treina aldeões. Os edifícios
mudam de aspeto com a era.

### Recursos
Comida (arbustos, depois quintas), madeira (árvores) e ouro (minas). Sem pedra [P]. Um
aldeão recolhe 1 por segundo (era 0,6; afinado com 200 partidas simuladas), carrega 10 e entrega no ponto mais próximo. Há uma mina
pequena junto de cada base e minas grandes no centro. Arbustos, árvores e minas esgotam-se;
quintas não. Cada quinta ocupa um aldeão. Tocar em "Quinta" mostra-a num lugar livre junto do
Centro da Vila ou do Armazém mais próximo; arrasta-se e confirma-se como os outros edifícios. Sem arbustos nem quintas livres, os
aldeões da comida passam para a madeira e o botão Construir assinala que faltam quintas.

**Trabalho automático:** um aldeão sem tarefa vai para onde falte gente, segundo a repartição escolhida.
"Equilibrado" aponta para 45% comida, 35% madeira e 20% ouro. Os adversários do
computador escolhem antes um recurso: 70% para esse e 15% para cada um dos outros. Sob ataque, os aldeões fogem
para o Centro da Vila e voltam ao trabalho 5 segundos após o perigo passar.

**Início:** Centro da Vila, 5 aldeões, 200 comida, 200 madeira, 0 ouro.

### Edifícios
| Edifício | Custo | Vida | Tempo | Função |
|---|---|---|---|---|
| Centro da Vila | — | 3000 | — | Aldeões, eras, entrega, 10 de população; dispara (20 de dano/s, alcance 7) |
| Casa | 50 madeira | 400 | 10 s | +5 população |
| Quinta | 60 madeira | 200 | 8 s | Comida sem fim |
| Armazém | 80 madeira | 500 | 10 s | Entrega; melhorias de recolha |
| Quartel | 120 madeira | 900 | 15 s | Lanceiros |
| Campo de tiro | 140 madeira | 800 | 15 s | Arqueiros |
| Estábulo | 140 madeira | 800 | 15 s | Cavaleiros |
| Ferreiro | 120 madeira | 700 | 15 s | Melhorias de combate |
| Torre | 100 madeira + 50 ouro | 700 | 15 s | Defesa, dano/s 8, alcance 7; máximo 4 |
| Oficina de cerco | 200 madeira + 50 ouro | 900 | 20 s | Aríetes e catapultas |
| Castelo | 300 madeira + 300 ouro | 2200 | 35 s | Dano/s 20, alcance 8, +10 população; máximo 1 |

Os tempos são para um aldeão; cada ajudante acrescenta 50% de velocidade, até 4 aldeões.
Os aldeões reparam por metade do custo. Sem recursos ou sem aldeões livres, reparar é recusado e diz
porquê. Aldeões escolhidos podem ser mandados ajudar numa obra. Uma obra por acabar quase não dá visão. Cancelar uma construção devolve 75%. O Centro da
Vila não pode ser reconstruído.

### Tropas
| Unidade | Custo | Treino | Vida | Dano/s | Alcance | Velocidade | Bónus |
|---|---|---|---|---|---|---|---|
| Aldeão | 50 comida | 10 s | 40 | 3 | 1 | 2,0 | — |
| Lanceiro | 50 comida + 20 madeira | 10 s | 70 | 8 | 1 | 2,0 | ×2 contra cavaleiro |
| Arqueiro | 40 madeira + 25 ouro | 12 s | 45 | 8 | 5 | 2,1 | ×1,75 contra lanceiro |
| Cavaleiro | 80 comida + 40 ouro | 16 s | 130 | 12 | 1 | 3,4 | ×1,75 contra arqueiro |
| Aríete | 150 madeira + 50 ouro | 20 s | 250 | 5 | 1 | 1,3 | ×10 contra edifícios; −70% dano de flechas |
| Catapulta | 150 madeira + 120 ouro | 25 s | 90 | 12, em área de 1,5 | 8 | 1,2 | ×3 contra edifícios |

Vida em pontos; alcance em casas; velocidade em casas por segundo. Só o cerco é
eficaz contra edifícios: todas as outras tropas, aldeões e flechas causam-lhes 25% do dano.
Assim, um ataque cedo serve para matar aldeões e atrasar o adversário. Sozinhos, são precisos
cerca de 30 lanceiros para derrubar um Centro da Vila, mas bastam 3 aríetes com escolta.
Os bónus da tabela comparam grupos do mesmo custo, não um contra um. População máxima: 80 por
jogador, dos quais no máximo 40 aldeões, para haver sempre lugar para tropas; cada unidade ocupa 1, o
cerco 3. Tropas paradas atacam quem se
aproxima e não perseguem mais de 8 casas. Cada edifício tem fila de 5.

**Alvos preferidos:** cada tropa prefere um inimigo contra o qual tem bónus, desde que esteja até 3 casas mais
longe do que o mais próximo; a cavalaria (cavaleiro e paladino) prefere também as catapultas. Vale em marcha ou
parada. O cerco continua a preferir edifícios ([desenho](2026-12-27-ataque-em-formacao-design.md), 3.3).

**Quem não consegue chegar, para:** uma tropa ou um aldeão mandado para um sítio, a lutar ou não pelo caminho,
que passe 3 segundos sem se aproximar do destino para e fica por ali (não vale para quem vai a um
acontecimento do mapa).

### Civilizações
Escolhe-se no início ou na sala, todas abertas desde a primeira partida; fica guardada no
telemóvel. A tropa própria toma o lugar de uma das comuns e herda-lhe os bónus sofridos. Mudar de
civilização na sala retira os "Pronto". Os bots recebem uma ao acaso.

| Civilização | Vantagem | Tropa própria | No lugar de |
|---|---|---|---|
| Lusos | +10% de madeira recolhida | Besteiro: mais alcance e dano, mais lento | Arqueiro |
| Nórdicos | Tropas treinadas em 15% menos tempo | Berserker: mais rápido e forte | Lanceiro |
| Francos | +10% de comida recolhida | Paladino: mais vida, mais caro | Cavaleiro |
| Mouros | +15% de ouro recolhido | Arqueiro montado: rápido, dispara a cavalo | Arqueiro |

Os números estão em `data/game_balance.json`. `npm run sim` põe-nas umas contra as outras: cada uma
tem de ganhar entre 42% e 58% das partidas entre bots.

### Melhorias
Uma vez por partida cada, 25 segundos:
- Ferreiro: +20% dano (150 comida + 100 ouro); +20% vida das tropas (150 comida + 100 ouro).
- Armazém: +20% recolha (100 comida + 100 madeira); segundo nível, +20% na era dos Castelos
  (200 comida + 200 madeira).

### Cura em casa
As tropas, as máquinas de cerco e os aldeões recuperam vida em casa [D]; os números e os pormenores são
[P] ([desenho](2026-12-27-cura-e-grito-de-guerra-design.md), 3.1):
- a 7 casas, ou menos, de um Centro da Vila ou de um Castelo acabado, próprio ou de um parceiro;
- sem nenhuma tropa inimiga (aldeões não contam) nem edifício inimigo já acabado a 9 casas, ou menos;
- 3% da vida máxima por segundo, de graça e sem ordem nenhuma. Um "+" verde assinala quem está a
  recuperar.

### Grito de guerra
Um botão, "Grito" [D]; os números e os pormenores são [P] ([desenho](2026-12-27-cura-e-grito-de-guerra-design.md), 3.2):
- durante 8 segundos, todas as tropas e máquinas do jogador causam mais 25% de dano e andam 20% mais
  depressa; aldeões e edifícios não;
- recarrega em 60 segundos, contados desde o toque; não custa recursos e há desde o início;
- quem vê essas tropas vê um galão, na cor do jogador, por cima de cada uma enquanto dura.

### Relíquia
No centro exato do mapa. Quem tiver tropas a menos de 4 casas, sem inimigos nessa zona,
durante 8 segundos fica a controlá-la, e mantém o controlo até outro a tomar. Dá 1 de ouro
por segundo. Em equipa, cada membro recebe 0,5. É a versão simples das relíquias do Age of
Empires.

### Acontecimentos
Em cada partida há dois, diferentes, perto dos 6 e dos 9 minutos. O mapa decide quais; todos
são avisados ao mesmo tempo e nenhum fica mais perto de uma base do que de outra.
- **Caravana de ouro:** atravessa o mapa e para quando há tropas ao pé. Quem ficar 4 segundos
  sozinho ao lado dela ganha 100 de ouro e 100 pontos.
- **Arcas de ouro:** uma por jogador, entre as bases. 5 segundos, 50 de ouro e 50 pontos cada.
- **Relíquia abençoada:** durante 1 minuto rende o dobro.

O ouro divide-se pela equipa. Mais ouro, ou mais cedo, faz o ataque rápido ganhar quase sempre
(medido: 75% com 200 de ouro aos 4 minutos). Os números estão em `data/game_balance.json` (`fortune`).

### Mapa
Quadrado, simétrico, gerado a partir de uma semente: 64×64 casas para 2 jogadores e 104×104
para 3 ou 4. Três cenários de cor: prado, outono e neve. O terreno vê-se todo desde o
início; unidades e edifícios inimigos só dentro da visão das nossas tropas e edifícios.
Edifícios já vistos ficam marcados [P]. A base adversária está sempre assinalada no mini-mapa.

### Fim da partida
- **Eliminação:** perder o Centro da Vila elimina o jogador; tudo o que é dele cai. Pode
  ficar a assistir ou sair. Quem for eliminado de uma equipa também assiste.
- **Vitória:** ser o último jogador ou a última equipa com Centro da Vila.
- **Sem limite de tempo:** só a queda do adversário, ou a sua desistência, acaba a partida. Para que
  ninguém fique sem meios de a acabar quando as minas se esgotam, o Armazém troca comida ou madeira
  por ouro a partir da Era Feudal. Os acontecimentos do mapa repetem-se enquanto a partida durar.
  Se os últimos Centros da Vila caírem no mesmo instante, ganha quem tiver mais pontos.
- **Desistir** está no menu e pede confirmação. Em 1 contra 1 e em todos contra todos, a base
  cai e ninguém recebe pontos por isso. Em equipas, um bot assume o lugar.
- Dois Centros destruídos no mesmo instante: decidem os pontos.

**Pontos** = recursos recolhidos ÷ 10 + custo das tropas inimigas mortas ÷ 5 + custo dos
edifícios inimigos destruídos ÷ 5 + 150 por era avançada + 300 por Centro da Vila destruído
+ 1 por cada 2 segundos com a relíquia. Quem dá o último golpe recebe os pontos.
Quando um Centro cai, só ele dá pontos: o que desaba com ele não conta. Em equipa, os pontos da
relíquia contam uma vez para a equipa, não uma vez por membro.

Aliados partilham visão, não se ferem e não partilham recursos.

## 6. Bots

- Jogam pelas mesmas regras e ordens dos jogadores, sem recursos extra nem visão especial.
- Três planos, escolhidos ao acaso: atacar cedo, avançar depressa de era e investir na
  economia. São as estratégias clássicas do Age of Empires.
- Seis níveis de força, da rapidez a reagir e a dar ordens ao tamanho do primeiro ataque;
  nunca recursos extra. Em Jogar, o nível acompanha os resultados do jogador, para que ganhe
  cerca de metade das vezes, e nada no ecrã o mostra. A primeira partida é sempre a mais mansa.
  Com amigos usa-se sempre o nível do meio (`bot.usual`). Reagem às tropas que viram do adversário e defendem a base.
- Curam-se e dão o Grito pelas mesmas ordens [P]: depois de recuar, esperam em casa até a vida média
  chegar a 80% da máxima, no máximo 60 segundos, salvo em partida longa ou com o exército cheio; o
  Grito é dado em luta, e os dois níveis mais fáceis não o usam
  ([desenho](2026-12-27-cura-e-grito-de-guerra-design.md), 3.3).
- Havendo mais pessoas ligadas, quem perde a ligação é substituído por um bot ao fim de 10 segundos. Pode voltar até ao
  fim da partida, no mesmo telemóvel, e retoma o controlo de imediato.
- Se nenhuma pessoa estiver ligada, a partida fica em pausa até 3 minutos, em vez de passar para
  bots. Atender uma chamada contra um bot não faz perder. Depois disso, termina.
- Quem desiste não pode voltar.
- Recarregar a página volta à mesma partida, em Jogar também: o telemóvel guarda as ordens dadas
  e refaz a partida a partir delas. Passados 20 minutos conta como desistência.

## 7. Aspeto e som

- **Direção [D]:** low poly, profissional, divertido, com animações detalhadas. O pedido
  falava em "realista"; o dono viu a KayKit e aceitou o estilo "cartoon detalhado" [D].
  Acrescentamos luz quente, sombras e cores menos saturadas [P].
- **Base:** KayKit, livre para uso comercial. Medieval Hexagon para edifícios em 4 cores;
  Adventurers para personagens; Character Animations para movimento.
- **Por resolver com adaptação própria:** aldeões, cavaleiro com cavalo animado, aspeto dos
  edifícios por era e em construção. Só se juntam peças de licença CC0, ajustadas à mesma
  paleta. As versões "Extra" pagas só com autorização do dono. O orçamento de arte é zero até ele
  dizer o contrário. Se faltar uma peça, modelamo-la nós sobre o esqueleto KayKit; no limite, a era
  distingue-se por telhados, bandeiras e adereços sobre o mesmo edifício.
- **Toony Tiny RTS (35 $):** só entra com autorização escrita do autor para uso na web. O
  dono envia o pedido, que nós redigimos. O jogo não depende da resposta. Os modelos são
  referidos por um catálogo, para poderem ser trocados.
- **Animações mínimas:** parado, andar, morrer, atacar; nos aldeões, cortar, minerar,
  cultivar, construir e carregar o recurso visível às costas.
- **Efeitos:** pó de construção, lascas, faíscas do ouro, flechas com rasto, impacto,
  fumo e fogo em edifícios danificados, queda do edifício, brilho ao avançar de era.
- **Som:** só CC0 ou de produção própria. Uma ação, um som: cortar, minerar, martelar,
  espada, flecha, cavalo, impacto, queda, alerta, toque de era, vitória e derrota. Uma música
  calma e outra de combate.
  Ferramentas, aço, quedas e instrumentos são gravações CC0 em dois ficheiros (cerca de
  570 KB), pedidos ao primeiro toque; enquanto não chegam, ou se o telemóvel não os lê, ouve-se
  o som feito em código. Flecha, pássaros, vento e toques continuam feitos em código.
- As cores de jogador têm também um símbolo, para quem distingue mal as cores.
- Cada ficheiro fica registado com origem e licença.

## 8. Construção

- **Cliente:** TypeScript, Vite e Three.js, nas versões fixadas em
  `docs/engine-reference/web/VERSION.md`. Interface em HTML por cima do 3D.
- **Servidor:** Node e TypeScript, com salas e WebSocket. Colyseus tinha sido proposto, mas
  sincroniza um estado igual para todos; aqui cada jogador vê uma parte diferente, por isso as
  salas e as mensagens são nossas, sobre a biblioteca `ws`.
- **Regras:** módulo próprio, sem gráficos nem rede, usado pelo servidor e pelos testes.
- **Divisão:** regras · bots · servidor (fila, salas, partidas) · cliente (ligação, cena,
  comandos, interface, som) · dados de equilíbrio · catálogo de modelos.
- **Ritmo:** o servidor calcula 10 vezes por segundo; o cliente suaviza o movimento e mostra
  de imediato que a ordem foi recebida.
- O cliente só envia ordens. O servidor valida cada uma (dono, custo, era, lugar, limite de
  frequência) e só envia a cada jogador o que ele pode ver.
- **Sem base de dados:** nada persiste além da partida. Se o servidor reiniciar, as partidas
  em curso perdem-se e o jogador volta ao início com uma mensagem.
- Alcunhas limitadas a 16 caracteres, com filtro simples de insultos. O servidor recusa quem chega
  sem uma válida.
- **Versões:** a das mensagens (`PROTOCOL`, em `src/net/protocol.ts`) e a das regras (`rules`, em
  `data/game_balance.json`) são separadas. Uma página antiga é convidada a atualizar; uma partida
  guardada com outras regras não se retoma nem conta como derrota.
- **Porta do servidor:** só aceita páginas do próprio jogo e no máximo 20 ligações por endereço
  (`perAddress` em `data/online.json`; 0 é sem limite). No Cloud Run o endereço é o último de
  `X-Forwarded-For`, o que se supõe e se confirma depois de publicar, a partir de duas redes. O registo
  conta as recusas, no máximo uma linha por minuto, sem endereços ([desenho novo](2026-12-27-populacao-chat-convites-design.md), 3.6).
- **Idioma:** português de Portugal, com os textos num só ficheiro.

### Limites a respeitar
- 60 imagens por segundo como meta e 30 como mínimo num telemóvel médio, com 4 jogadores e
  200 unidades. A qualidade baixa sozinha quando for preciso.
- Ecrã inicial utilizável em 3 segundos em 4G; até 15 MB de modelos e sons para jogar.
- Chrome no Android e Safari no iPhone, nas duas últimas versões principais.
- No iPhone a página não consegue forçar a rotação, o som só começa após um toque, e o link
  de convite abre no browser e não na app instalada. O código da sala cobre esse caso.
- A app instala-se com ícone e guarda os ficheiros para abrir mais depressa. Sem internet,
  mostra uma mensagem.

### Alojamento
Um servidor sempre ligado, numa região europeia, entregue como contentor para poder mudar de
fornecedor. O fornecedor e o custo escolhem-se com o dono antes de publicar. Até lá corre no
computador e testa-se com telemóveis na mesma rede.

A classificação trouxe uma base de dados e mudou quando o servidor fica ligado, e o que isso custa: ver o [desenho da classificação e ligas](2026-12-27-classificacao-ligas-design.md) (secção 7).

## 9. Ordem de construção

1. **Partida contra bot** com modelos KayKit, regras completas e controlos por toque.
   Verificação: é divertida? Se não for, afina-se antes de avançar.
2. **Jogar com pessoas:** servidor, fila de 15 segundos, sala com amigos, equipas, regresso.
3. **Aspeto e som completos:** aldeões, cavaleiro, eras, efeitos, música.
4. **App e publicação:** instalação, desempenho em telemóveis reais, alojamento.

## 10. Como sabemos que está pronto

- Da página inicial à partida em dois toques; bot em jogo no máximo 15 segundos depois,
  mais o carregamento.
- Quatro telemóveis entram por link, ficam prontos e acabam uma partida, em ambos os modos.
- Desligar a rede a um jogador não para os outros, e ele consegue voltar.
- Em 200 partidas simuladas entre bots: duração mediana entre 8 e 12 minutos, todas acabam por si, menos de 5%
  antes dos 5, e nenhum dos três planos ganha mais de 60%.
- Em testes com 10 principiantes, entre 3 e 7 vencem o bot na segunda partida.
- Com grupos do mesmo custo, lanceiros vencem cavaleiros, cavaleiros vencem arqueiros e arqueiros
  vencem lanceiros, em testes automáticos.
- Regras, custos, pontos, permissões das ordens e visão cobertos por testes automáticos.
- Capturas de ecrã de cada ecrã e era guardadas em `production/qa/evidence/`.
- Cinco pessoas que nunca viram o jogo começam uma partida sem ajuda.

## 11. Deixado a quem constrói

Procura de caminhos, formato das mensagens de rede, técnica de desenho de muitas
unidades, geração do mapa dentro das regras acima, disposição fina da interface, compressão
dos modelos e valores finais de equilíbrio. As formações deixaram de estar por decidir: ver o
[desenho do ataque em formação](2026-12-27-ataque-em-formacao-design.md).
