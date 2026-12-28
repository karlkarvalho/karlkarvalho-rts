# Três Eras: ataque em formação

Estado: **aprovado** · 2026-12-27. Completa `2026-12-26-rts-mobile-pwa-design.md` (secções 4, 5 e 6)
e resolve o ponto "formações" que a secção 11 deixava a quem constrói.

**Emendado a 2026-12-27, depois de construído:** o texto descreve o que ficou feito (secções 3 a 6) e os limites
conhecidos (secção 8). A simulação de equilíbrio foi corrida a 2026-12-28, já com a cura e o
Grito (versão 7), e passou: `production/qa/sim-depois-cura-e-grito.txt`.

Marcas: **[D]** decidido pelo dono do jogo; **[P]** proposta ou escolha nossa, que pode ser corrigida.

É o primeiro de quatro projetos saídos da análise do jogo [D, a ordem]: 1. ataque e formações (este);
2. sons, efeitos e modelos novos; 3. profundidade estratégica; 4. classificação e ligas. Cada um
tem o seu desenho.

## 1. Intenção

Hoje o exército ataca como um monte disperso [D]. As tropas têm tipos diferentes e há uma ordem em
que faz sentido posicionarem-se; o ataque deve ser mais estratégico sem deixar de ser simples de
usar [D].

**O que se passa hoje, lido no código**

1. "Atacar" (`attackNearest`, em `src/sim/commands.ts`) dá a cada tropa a mesma ordem de andar até ao
   Centro da Vila inimigo, cada uma à sua velocidade: o cavaleiro a 3,4 casas/s, a catapulta a 1,2.
   A cavalaria chega sozinha; o cerco chega no fim, sem escolta.
2. Ao mover um grupo (`march`, no mesmo ficheiro), os lugares são um quadrado entregue pela ordem
   da lista, sem olhar ao tipo.
3. Cada tropa escolhe o inimigo mais próximo (`look`, em `src/sim/combat.ts`), sem preferir o que vence.
4. Não há forma de mandar recuar.

**Objetivos**
- O exército chega junto, com cada tipo no seu lugar.
- Cada tropa procura o inimigo que vence.
- Um único botão novo: "Recuar".

**Não objetivos:** formações à escolha do jogador, posturas por grupo, ponto de reunião escolhido
pelo jogador, grupos numerados, sons ou efeitos novos (projeto 2), mudar vida, dano ou custo das
tropas.

**Seria um falhanço, mesmo funcionando**
- Uma tropa ficar parada a levar dano por estar "em formação": a formação nunca impede ninguém de
  ripostar.
- O exército ficar à espera de um atrasado ou de uma tropa presa.
- Mais do que um botão novo, ou qualquer escolha obrigatória antes de atacar.
- Partidas mais longas, ou telemóveis mais lentos.
- Algo no ecrã distinguir o adversário do computador de uma pessoa.

## 2. Abordagens

| Caminho | A favor | Contra |
|---|---|---|
| **Formação com guia** (escolhido [D]) | Mantém a forma durante toda a marcha; estreita sozinha nas passagens | Mais trabalho; mexe nas regras e na versão delas |
| Só igualar o passo | Barato | A forma perde-se à primeira árvore; os arqueiros acabam misturados |
| Formar só à partida e à chegada | Simples | A meio do caminho, onde se é atacado, volta a ser um monte |

Quanto ao controlo dado ao jogador, a escolha foi **formação automática mais "Recuar"** [D], contra
posturas por grupo e contra formações à escolha.

## 3. Como se joga

```
        sentido da marcha →

  C          L L L L          C
  C    A A A L L L L          C
       A A A
     K   R R
```
L lanceiros · A arqueiros · R aríetes · K catapultas · C cavalaria

### 3.1 Atacar [D, o comportamento; P, os números]
- O botão é o mesmo. O exército forma onde está, à volta da tropa mais próxima do meio do grupo, e
  só depois marcha, ao passo do mais lento.
- A marcha arranca quando 80% das tropas estão no lugar, ou ao fim de 8 segundos, o que vier primeiro.
  "No lugar" quer dizer a 3 casas dele, ou menos.
- Quem é treinado depois não entra: espera em casa pela ordem seguinte. Tocar outra vez em
  "Atacar" forma uma marcha nova só com quem não está já a atacar; quem já vai a caminho ou está a
  combater não é interrompido nem volta a esperar [P].
- Com menos de 3 tropas não há formação: vão como hoje.

### 3.2 Ao encontrar o inimigo [D]
- Assim que uma tropa da marcha a 10 casas do guia, ou menos, vê um inimigo, o guia para e todos combatem
  por si, como hoje, mas partindo dos seus lugares: a linha da frente trava o inimigo, os arqueiros disparam de trás, a
  cavalaria solta-se pelos flancos, as catapultas param ao seu alcance.
- A marcha partilha o que vê [P], mas só entre quem está a 10 casas do guia: uma dessas tropas sem inimigo à
  sua própria vista avança para o inimigo mais próximo visto por outra delas, com as preferências de 3.3.
  Assim as linhas de trás não ficam paradas enquanto a frente combate, nem seguem sozinhas para o destino.
- Uma atrasada, a mais de 10 casas do guia, combate o que ela própria vê e, sem isso, continua para o seu
  lugar: não faz parar a marcha nem a puxa para trás.
- O edifício para onde a marcha vai não a faz parar.
- Sem inimigos à vista durante 2 segundos, voltam aos lugares e a marcha continua.
- Quando o guia chega a 10 casas do meio do Centro da Vila inimigo, a marcha desfaz-se e cada tropa ataca
  a base, como hoje.

### 3.3 Alvos [D]
Cada tropa prefere um inimigo contra o qual tem bónus, desde que esteja até 3 casas mais longe do que
o mais próximo. A cavalaria prefere também as catapultas. Vale sempre, em marcha ou parada. O cerco
continua a preferir edifícios.

### 3.4 Mover com o dedo [D]
Três ou mais tropas mandadas para um sítio vão em formação, sem a espera inicial, e ficam paradas
nos seus lugares, viradas para onde iam. Como hoje, quem só se move não para para lutar. Aldeões
escolhidos junto com tropas andam como hoje.

### 3.5 Atacar um edifício com um grupo [P]
Tocar num edifício inimigo, visto ou só lembrado, com três ou mais tropas escolhidas, estando ele a
mais de 10 casas, também as leva em formação até lá, sem a espera inicial. Pelo caminho combatem
quem virem, como em 3.2. A 10 casas do edifício a marcha desfaz-se e cada tropa fica com a ordem de
hoje de atacar esse edifício. Se o edifício já não existir, vão ver ao sítio dele e atacam o que lá
houver, como hoje.

Atacar uma tropa ou um aldeão fica exatamente como hoje, a qualquer distância: perseguir em formação
ao passo do mais lento nunca apanharia ninguém. A defesa da base e as caçadas a aldeões do
adversário do computador não mudam por isso.

### 3.6 Recuar [D, o botão; P, o resto]
- "Atacar" está sempre lá, e "Recuar" aparece ao lado dele enquanto houver tropas nossas a atacar
  [D, 2026-12-27]. Só assim se mandam reforços sem primeiro recuar. A alternativa, "Recuar" no
  lugar de "Atacar", foi posta de parte por isso.
- "A atacar" quer dizer: uma tropa nossa, que não seja aldeão, com ordem de marcha para atacar, de
  atacar a caminho (`attackMove`) ou de atacar um alvo (`attack`). Tropas paradas a defender a base
  não contam. O ataque continua a contar depois de a marcha se desfazer junto da base inimiga.
- Recuar manda todas as tropas para a frente do Centro da Vila, do lado do meio do mapa, dentro do
  alcance das flechas dele. Vão cada uma à sua velocidade e sem parar para lutar, sem marcha nem guia pelo
  caminho; lá, cada uma fica no seu lugar da formação.
- **Mudança face ao que foi conversado [P]:** tinha dito que "os mais lentos saem primeiro". Fica
  "saem todos ao mesmo tempo, cada um à sua velocidade": recuar ao passo da catapulta, ou esperar por
  ela, mata o exército inteiro.

### 3.7 Adversário do computador [D]
Usa as mesmas ordens, por isso marcha em formação. Quando desiste de um ataque usa "Recuar" em vez
de "mover". Depois disso, não dá outras ordens ao exército parado enquanto houver tropas a andar; defender
a base ou começar um ataque novo passa à frente.

## 4. Regras

### 4.1 A marcha
- Uma marcha pertence a um jogador e tem: guia (um ponto que anda), sentido, destino, o que fazer no
  fim (atacar a base, atacar um alvo, ficar parado) e fase (juntar, marchar, combater).
- Vive no estado da partida, fora da vista do jogador, e nunca é enviada a ninguém.
- Cada tropa da marcha tem uma ordem nova, `march`, com o seu lugar em relação ao guia (à frente ou
  atrás, à esquerda ou à direita) e o fim da marcha. A vista do próprio jogador já mostra as ordens
  das suas tropas; é por aí que a página sabe se mostra "Recuar".
- O guia anda pelo mesmo mapa de distâncias das tropas, a 90% da velocidade da tropa mais lenta da
  marcha. Para enquanto menos de 60% das tropas estiverem a 3 casas do seu lugar, mas nunca mais de 8
  segundos: passados esses, segue sem os atrasados.
- Cada tropa anda para o seu lugar à sua própria velocidade: quem se atrasa apanha a marcha. Vai mesmo até
  ao lugar, sem folga, para não andar aos solavancos.
- Um lugar em chão fechado, ou sem caminho direto a partir do guia, passa para o rasto do guia: nas
  passagens estreitas a formação torna-se uma fila e volta a abrir depois.
- Uma tropa que recebe outra ordem, ou morre, sai da marcha. Uma marcha sem tropas desaparece. Uma
  marcha que fica com menos de 3 tropas continua até ao fim.
- O destino de uma marcha contra um edifício é o sítio dele e não muda. Se o edifício cair antes de
  a marcha chegar, o fim passa a ser "atacar a caminho" até esse sítio.
- Numa marcha para ficar parado (3.4), depois de o guia chegar espera-se pelos atrasados no máximo 8
  segundos. A marcha acaba então: quem está perto do lugar, ou no monte à volta do guia, fica onde está; os
  outros recebem uma ordem de andar até ao seu lugar e vão sozinhos.
- **Quem não se aproxima, para [regra nova]:** uma tropa ou um aldeão com ordem de andar ou de atacar a
  caminho que passe 3 segundos sem se aproximar do destino (contado pelo caminho a percorrer) desiste e fica
  parado. Assim os montes assentam. Uma luta pelo caminho recomeça a contagem. Não vale para quem vai a um
  acontecimento do mapa.
- Dar uma ordem nova a tropas que estão numa marcha cria uma marcha nova só para elas.
- Marchas e tropas são percorridas por ordem de identificador. Nada usa relógio nem acaso.

### 4.2 Os lugares
- O papel de cada tropa é o da tropa comum que substitui (`roleOf`): o berserker é lanceiro, o
  besteiro e o arqueiro montado são arqueiros, o paladino é cavaleiro.
- Da frente para trás: lanceiros; arqueiros; aríetes; catapultas. A cavalaria divide-se pelos dois
  flancos, em duas filas de cada lado, a começar à altura da primeira linha, do lado de fora da linha mais larga
  da formação (para não chocar com uma linha de trás mais comprida), e a crescer para trás.
  Sem lanceiros na marcha, a cavalaria forma ela a linha da frente, pela regra das 8 por linha.
- Cada linha enche do meio para fora, com 0,8 casas entre tropas e 1 casa entre linhas, e no máximo
  8 tropas por linha; o resto passa para uma linha nova atrás, ainda do mesmo tipo.
- Dentro de cada tipo, os lugares entregam-se por ordem de identificador.

### 4.3 Ordens
- `attackNearest`: como em 3.1, só para as tropas que não estão "a atacar" (3.6). O destino é o
  Centro da Vila inimigo mais próximo desse grupo. Sem nenhuma tropa livre não muda nada e não é
  recusada. O adversário do computador repete esta ordem de poucos em poucos segundos; por isso
  repeti-la nunca pode interromper nem atrasar quem já ataca.
- `move`, com 3 ou mais tropas que não sejam aldeões: como em 3.4.
- `attack`, com 3 ou mais tropas e um edifício a mais de 10 casas do meio do grupo: como em 3.5.
  Com uma tropa ou um aldeão como alvo, como hoje.
- `retreat`, nova, sem argumentos: como em 3.6. Recusada com `requirement` quando não há tropas.
  O ponto de recuo fica a 6 casas do meio do Centro da Vila, no sentido do meio do mapa, ou no chão
  livre mais próximo disso.

### 4.4 Números
Todos em `data/game_balance.json`, numa entrada nova `formation` (mínimo de tropas, espaços, largura,
filas dos flancos, passo e viragem do guia, espera e partes que têm de estar prontas, distância a que se
está no lugar, distância a que se partilha o que se vê, distância para marchar até um alvo, segundos de
calma, distância do recuo, ordem das linhas por papel), em `combat.prefer` (as 3 casas) e em
`combat.give_up` (os 3 segundos). A
preferência da cavalaria pelas catapultas fica na ficha do cavaleiro, como `prefers`.

### 4.5 Versões
- `rules` passa de 5 para 6: as mesmas ordens dão outra partida.
- `PROTOCOL` passa de 6 para 7: há uma ordem nova, `retreat`, validada em `src/net/protocol.ts`.

## 5. Ecrã

- "Recuar" aparece por cima de "Treinar", na diagonal de "Atacar", porque "Treinar" está logo ao lado de
  "Atacar". Só se vê enquanto há tropas nossas a atacar; "Atacar", "Todos" e "Treinar" não mudam de sítio.
  44 px ou mais, fora das zonas seguras, com ícone próprio.
- Textos novos em `src/client/strings.ts`: "Recuar" e o aviso "A recuar para a base".
- Não há indicador de formação, nem dica nova na primeira partida: a dica de "Atacar" que existe basta.
- Uma imagem de um exército misto em marcha e outra parado em formação ficam em
  `production/qa/evidence/`.

## 6. Como sabemos que está pronto

Testes primeiro, em `tests/unit/sim/`:

- Um exército de 8 lanceiros, 6 arqueiros, 4 cavaleiros, 1 aríete e 1 catapulta mandado atacar, sem
  inimigos pelo caminho: quando a primeira tropa chega a 10 casas do Centro da Vila inimigo, todas
  estão a 6 casas do guia. Hoje falha.
- Nesse momento, ao longo do sentido da marcha, a média dos lanceiros está à frente da dos arqueiros,
  e esta à frente da do cerco.
- No mesmo exército, nenhum cavaleiro se afasta mais de 6 casas do guia antes de haver um inimigo à vista.
- 16 cavaleiros sozinhos formam duas linhas de 8.
- Com a frente em combate, um arqueiro da mesma marcha que não vê inimigo nenhum avança até ter um
  ao alcance, em vez de ficar no lugar ou seguir para o destino.
- Com uma marcha a caminho, repetir "Atacar" não muda as ordens de quem já lá vai e põe em marcha
  quem estava parado em casa.
- Três tropas mandadas atacar um aldeão a 20 casas recebem a ordem de hoje, sem marcha.
- A marcha atravessa uma passagem de 2 casas sem ninguém ficar preso, e volta a abrir do outro lado.
- Uma tropa fechada num sítio sem saída não impede a marcha de arrancar aos 8 segundos.
- Uma tropa em marcha que é atacada por um inimigo à vista riposta no mesmo passo em que hoje ripostaria.
- Um lanceiro com um cavaleiro e um arqueiro inimigos à mesma distância escolhe o cavaleiro; com o
  cavaleiro 4 casas mais longe, escolhe o arqueiro.
- Recuar: todas as tropas, em combate ou não, passam a andar para o ponto de recuo e não atacam
  pelo caminho.
- "Recuar" só se vê enquanto há tropas nossas a atacar, incluindo depois de a marcha se desfazer
  junto da base inimiga; a lição de "Atacar" da primeira partida (`src/client/guide.ts`) dá-se por
  cumprida também com a ordem `march`.
- Os testes que já existem do triângulo lanceiro, cavaleiro, arqueiro continuam a passar.

Depois:

(A simulação foi corrida a 2026-12-28, já com a versão 7 das regras, e passou: `production/qa/sim-depois-cura-e-grito.txt`.)

- `npm run sim`: os critérios da secção 10 do desenho do jogo mantêm-se (duração mediana de 8 a 12
  minutos, nenhum plano acima de 60%, cada civilização entre 42% e 58%, todas as partidas acabam).
  Para lá voltar afinam-se primeiro os números de `formation` e de `bot`; mexer em tropas ou edifícios
  só em último caso, e fica dito na entrega.
- `tests/integration/perf.spec.ts` e `tests/simulation/load.sim.ts` continuam a passar.
- Uma partida jogada à mão no browser, com as duas imagens guardadas.

## 7. Deixado a quem constrói

A forma dos dados da marcha no estado; como o guia escolhe o sentido e o suaviza nas curvas; como um
lugar passa para o rasto do guia; os valores finais dos números de 4.4; o ícone de "Recuar"; se as
tropas paradas em formação ficam viradas para o sentido da marcha (só se a vista já levar a direção
de cada tropa; se não, fica de fora).

## 8. Limites conhecidos

- Numa fila muito longa (60 tropas ou mais) por uma passagem de 1 casa, uma ou duas podem desistir antes de
  passar, pela regra dos 3 segundos; basta mandá-las outra vez.
- "Recuar" desaparece ao ser tocado: um segundo toque rápido no mesmo sítio chega ao mapa e, com tropas
  escolhidas, pode mandá-las para lá.
- Numa vila muito construída, depois de recuar o exército fica amontoado entre os edifícios, sem ar de
  formação. Se o ponto de recuo calhar num canto fechado, as tropas param o mais perto que conseguem.
- Uma tropa a mais de 10 casas do guia não se junta a uma luta que ela própria não vê.
- Um único inimigo que ande a fugir à vista pode prender a marcha em combate enquanto lá andar.
- Numa partida no servidor, se o Centro da Vila inimigo ainda não foi visto, "Recuar" só aparece quando o
  servidor responde ao "Atacar".
