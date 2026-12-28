# Chat com caras, e um adversário que conversa

Pedido do dono: caras com emoções no chat, e um adversário do "Jogar" que manda, ou não, mensagens conforme o que se passa, como uma pessoa.
Aprovado em 2026-12-28. [D] = decidido por ele, [P] = decisão minha.

## Caras
- Oito [P]: contente, a rir, espantado, triste, zangado, confiante, assustado, aplauso. Pequenos guerreiros com elmo da cor de quem fala.
- Desenhadas por nós em SVG [D], iguais em todos os telemóveis e sem licença de ninguém.
- Numa fila por cima das frases, no painel Mensagens. Um toque envia. Valem em todas as partidas com chat, como as frases para todos.
- O que se diz aparece à esquerda [D], por baixo dos recursos, ou do cartão dos desafios ou do guia enquanto lá estiverem.
  Linhas pequenas, a mais nova em baixo. A lista tem altura limitada, rola com o dedo, e cada mensagem desvanece-se e sai ao fim de segundos.
- Mensagens novas entre página e servidor: `PROTOCOL` sobe para 10.

## O adversário do "Jogar"
- **Nada é garantido** [D]: nem "Boa sorte!" no início. Um jogador que faça várias partidas não pode encontrar um acontecimento que se repita sempre.
- Em cada partida sorteia-se de novo [D]: se fala muito, pouco ou nada; a que momentos liga; de que frases e caras gosta; o tempo que demora.
- **Falar ou calar também é sorte** [D]: decide-se em cada situação, e a própria probabilidade muda de partida para partida.
- **No início também toma a iniciativa** [D], ao acaso: em cerca de metade das partidas, a um momento qualquer dos primeiros 40 segundos,
  com frases e caras diferentes, e às vezes com uma segunda mensagem. Este sorteio é à parte: também os calados podem começar.
- Momentos: perder um edifício, perder ou ganhar um combate, destruir um edifício, partir para o ataque, ouvir o Grito, um feito do outro,
  um feito seu, estar quase a perder ou a ganhar, e ouvir uma mensagem.
- **Quando o jogador lhe escreve** [D]: em cada partida sorteia-se se nunca responde, se responde uma vez e se cala, ou se responde algumas vezes.
  Se responder, a escolha depende do que ouviu e de estar a ganhar ou a perder.
- Responde cada vez menos a quem insiste. Nunca diz o mesmo duas vezes seguidas.
- Só sabe o que a sua `PlayerView` mostra. Não fala depois do fim, porque uma pessoa também não pode.
- Vive em `src/bot/talk.ts`, puro; usam-no o servidor e a página sem servidor. Números em `data/talk.json`. Não mexe nas ordens do jogo.
- Calados: o desafio do dia, o Computador das salas e quem substitui uma pessoa que caiu.

- **Responde ao ritmo de uma pessoa** [D]: nunca antes de 4 segundos depois de ouvir, quase sempre entre 5 e 13, no máximo 18.
  O que já ia dizer também espera, para não parecer uma resposta instantânea.

## Procura no "Jogar"
- Dura sempre entre 10 e 18 segundos, sorteados [D]. Durante todo esse tempo se procura uma pessoa; só no fim, se não houver, entra um dos nossos adversários.
- Também com uma pessoa ninguém começa antes dos 10 segundos [P]: um encontro mais rápido só podia ser com uma pessoa, e os outros ficavam denunciados.

- Qualquer pessoa pode calhar com qualquer outra, também na primeira partida de sempre [D].
- Sem ninguém, entra ao acaso um dos nossos 600, entre os 40 de força mais parecida que não tenha encontrado nas últimas 30 partidas.
- Os nomes são usernames como os de outros jogos [D], quase todos em português de Portugal [D], em 16 feitios: palavras juntas, inventados, letras trocadas por números, `xX`, siglas,
  frases, diminutivos, anos, iniciais. Poucos são só um nome próprio, e nenhum é nome com apelido por extenso [D].

## Caminhos pensados
- **Momentos com sorte e feitio por partida** (escolhido): barato, testável, sem padrão.
- Guião fixo por situação: percebe-se em duas ou três partidas.
- Texto livre escrito por um modelo de linguagem: caro, lento e difícil de controlar.
