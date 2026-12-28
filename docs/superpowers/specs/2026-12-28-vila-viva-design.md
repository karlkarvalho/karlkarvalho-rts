# Três Eras: Vila viva

Estado: **aprovado** [D] · 2026-12-28. Completa `2026-12-26-rts-mobile-pwa-design.md`.

Marcas: **[D]** decidido pelo dono do jogo; **[P]** proposta nossa, que pode ser corrigida.

## Emendado depois de construído

1. **Chão** [P]: cada edifício tem um chão seu, de terra batida na Aldeia e de pedra a partir da Feudal.
   É o que mais distingue as duas eras.
2. **Estandarte** [P]: fica no canto da frente; onde já há bandeira, passa para o canto da esquerda.
3. **Ao longe ou em multidão** [P]: ficam o chão e o estandarte; o resto não se desenha.
4. **Festa** [P]: o movimento que vinha no pacote mal se via num telemóvel. As tropas levantam os braços e
   a arma e dão saltos (sem saltos para quem pediu menos movimento), viradas para o jogador.
5. **Som novo** [P]: só o arco a esticar, de um pacote CC0 que o jogo já usava.

## 1. Para quê

A vila tem hoje o mesmo aspeto nas três eras, as tropas não reagem aos golpes nem às ordens, e a
vitória não se festeja. Queremos que o jogador veja a sua vila crescer e sinta o exército vivo.

- **Objetivos:** perceber a era de uma vila só de olhar para ela, a própria e a do adversário;
  sentir cada ordem e cada golpe; um fim de partida que dê vontade de jogar outra vez.
- **Fora:** números do jogo, regras, mensagens do servidor (`PROTOCOL` fica igual), botões, tropas e
  edifícios novos para construir.
- **Falha se:** um edifício deixar de se reconhecer, o som cansar, ou o telemóvel ficar mais lento.

## 2. Caminhos vistos

| Caminho | A favor | Contra |
|---|---|---|
| **A. Os mesmos edifícios, mais ricos** [D] | Reconhecem-se sempre; leve | Muda menos do que trocar o edifício |
| B. Um modelo diferente por era | A mudança mais forte | A coleção só traz duas casas, e uma é o nosso estábulo |
| C. Só as cores | Rápido e sem peso | Confunde-se com os estilos de vila que se abrem por nível |

## 3. A vila em cada era

### 3.1 O que se vê [P]

| Era | Todos os edifícios | Centro da Vila | Quintas |
|---|---|---|---|
| Aldeia | Como hoje, com cerca de madeira, barris ou lenha encostados | Lenha e barris | Como hoje |
| Feudal | Base de pedra | Um poço | Um moinho a rodar, um por vila |
| Castelos | Cantos em pedra e um estandarte com a cor do jogador | Tochas acesas | Igual |

- Cada era junta-se à anterior, sem lhe tirar nada.
- A Torre e o Castelo já são de pedra: ganham só o estandarte e, o Castelo, as tochas. A Oficina e o
  Castelo só existem na última era e nascem completos.
- **As peças ficam dentro do lugar do edifício** e não tapam a porta. Nada fica solto no caminho,
  porque as tropas passariam através disso. Por isso não há muralhas à volta da vila.
- O moinho fica no canto da quinta acabada mais antiga do jogador. Se essa cair, passa para a seguinte.
- A pedra das peças leva o tom do estilo de vila escolhido (Calcário, Barro...), como as paredes.
- As cores dos jogadores e a bandeira ficam como estão.
- Um edifício em obras mostra as peças só depois de acabado. Quando cai, as peças caem com ele.

### 3.2 A mudança [P]

- Ao chegar a uma era, os edifícios mudam um a um, do Centro da Vila para fora, em 2,5 segundos ao
  todo. Cada um dá um pequeno salto, com pó e faíscas. Junta-se às faíscas que já há.
- O mesmo se vê na vila do adversário, se estiver à vista. A era de cada jogador já é pública.
- Quem entra a meio, ou volta depois de perder a ligação, vê logo a vila certa, sem a animação.
- Com "menos movimento" ligado no telemóvel, muda sem salto.

## 4. O exército vivo

### 4.1 Golpes [P]

Quem perde vida recua um pouco e volta, em 0,2 segundos, para longe de quem lhe bateu, ou para trás se
não se souber quem foi. É só desenho: a posição verdadeira, o ataque e o clarão de hoje ficam iguais.
Com vários golpes seguidos não treme: só volta a recuar 0,5 segundos depois. Aríetes e catapultas não
recuam.

### 4.2 Resposta às ordens [P]

- Quando o jogador manda tropas andar ou atacar, ouve-se **uma** resposta curta, sem palavras: um
  grunhido (a pé), o arco a esticar (arqueiros), cascos (cavalaria), madeira a ranger (cerco).
  Responde a tropa que houver em maior número.
- No máximo uma a cada 1,5 segundos. O som de ordem de hoje continua sempre.
- Só o próprio ouve. "Atacar", "Recuar" e "Grito" já têm o seu som e não levam resposta.
- Usa gravações que já temos, todas CC0. Os dois ficheiros de som continuam abaixo de 1 MB.

### 4.3 Vitória [P]

- Quando a partida acaba, as tropas e os aldeões vencedores à vista levantam os braços e festejam, cada
  um a seu tempo, durante os 3,6 segundos que já há antes do resumo. Quem vai a cavalo ergue a arma;
  as máquinas ficam paradas.
- Ouve-se o exército a gritar, uma vez, se o jogador ganhou. Num empate ninguém festeja.
- Uma vitória por desistência também se festeja.

## 5. Limites

- Continuam a valer 250 desenhos e 300 mil triângulos por imagem. As batalhas enormes já passam um
  pouco dos 300 mil: **este projeto não as pode piorar**.
- Para isso, as peças de era não se desenham quando a câmara está longe ou há multidão à vista. O
  estandarte fica sempre, para a última era se reconhecer de longe.
- As peças de um edifício, juntas, não passam de 500 triângulos. O moinho e o poço são um por vila.
- As partidas não demoram mais do que hoje a abrir, a menos de meio segundo.
- Os números de aspeto e de som (tempos, distâncias, volumes) vivem em `data/`, e não no código.
- Modelos só CC0, do pacote KayKit que já usamos, ou feitos no próprio jogo; registados em
  `assets/provenance.yaml`.

## 6. Como se faz

1. **Primeiro a imagem:** as três eras lado a lado, nos três cenários, para o dono ver antes do resto.
2. Mudança de era, golpes, respostas e vitória, cada um com os seus testes primeiro.
3. Testes: que peças cabem a cada edifício e era; que nada sai do lugar do edifício; que o recuo não
   mexe na posição verdadeira; que as respostas não se repetem antes do tempo; quem festeja; e o peso,
   numa vila cheia na última era e na batalha grande que já medimos.
4. Imagens em `production/qa/evidence/`. As regras não mudam, por isso não são precisas partidas
   simuladas.

## 7. O que fica por confirmar

- Como soam as respostas: precisa de ser ouvido pelo dono.
- A fluidez num telemóvel verdadeiro.
