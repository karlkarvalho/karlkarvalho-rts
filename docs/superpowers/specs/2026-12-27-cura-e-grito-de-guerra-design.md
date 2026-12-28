# Três Eras: curar em casa e Grito de guerra

Estado: **aprovado** [D] · 2026-12-27. Completa `2026-12-26-rts-mobile-pwa-design.md`
(secções 4, 5 e 6) e assenta em `2026-12-27-ataque-em-formacao-design.md` (o botão "Recuar").

Marcas: **[D]** decidido pelo dono do jogo; **[P]** proposta ou escolha nossa, que pode ser corrigida.

É o terceiro de quatro projetos saídos da análise do jogo: 1. ataque e formações; 2. sons, efeitos e
modelos; 3. profundidade estratégica (este); 4. classificação e ligas.

## Emendado depois de construído

O que saiu diferente do desenho aprovado. O texto abaixo já está corrigido.

1. **Lugar do botão** [P]: o "Grito" fica à esquerda do "Recuar", e não por baixo do "Atacar": um
   quarto botão de 44 px não cabe nessa coluna num telemóvel pequeno (568×320). Fica sempre no mesmo
   sítio (3.2).
2. **Fim da espera pela cura** [P]: depois de um "Recuar", o computador só avalia os 80% quando já
   ninguém vem a caminho de casa. Senão, os recém-treinados em casa acabavam a espera com os feridos
   ainda na estrada (3.3).
3. **Defender a base não acaba essa espera** [P]: o computador defende como sempre, volta a chamar o
   exército para casa e continua a curá-lo (3.3).
4. **Sinais** [P]: o Grito é um pequeno galão, na cor do jogador, por cima de cada tropa; a cura é um
   "+" verde, que fica um segundo depois da última subida de vida. A recarregar, o botão mostra os
   segundos inteiros que faltam (3.1 e 3.2).
5. **Guia** [P]: ganhou uma oitava lição, com a frase do Grito (3.2).
6. **Obras do inimigo não travam a cura** [P]: um edifício inimigo só conta depois de acabado. O texto
   aprovado dizia "acabado ou por acabar", mas marcar uma obra custa quase nada (cancelar devolve 75%)
   e, a 9 casas, os feridos não a veem: bastava uma para ninguém se curar em casa (3.1 e 4.1).
7. **A espera pela cura tem fim certo** [P]: acaba com os 80%, quando já ninguém vem a caminho de casa;
   com o ataque de partida longa; com o de exército cheio; quando nenhuma tropa está ao alcance da
   cura; quando já não sobra exército; ou ao fim de 60 segundos (`mend_seconds`), contados desde o
   "Recuar" que a começou. Sem este último limite, um inimigo que travasse a cura prendia o exército
   em casa durante minutos (3.3).

## 1. Intenção

Depois de a batalha começar já não há nada a decidir [D]: carrega-se em "Atacar" e vê-se quem ganha.
O jogo deve dar escolhas a meio da luta sem ficar mais difícil de usar num telemóvel [D].

**O que se passa hoje, lido no código**

1. As tropas nunca recuperam vida. Os edifícios reparam-se com aldeões (`repair`, em
   `src/sim/construction.ts`); para as tropas não há nada.
2. "Recuar" (`retreat`, em `src/sim/commands.ts`) leva o exército para a frente do Centro da Vila, mas
   quem lá chega fica tão ferido como estava. Recuar só adia a perda.
3. Durante a luta o jogador não tem nenhuma ordem que mude o resultado: dois exércitos iguais dão
   sempre o mesmo.

**Objetivos**
- Recuar a tempo passa a ser uma boa jogada: salva-se parte do exército, cura-se e volta-se.
- Há uma decisão de momento durante a batalha, num único botão novo.
- O adversário do computador joga com as mesmas duas coisas, pelas mesmas ordens.

**Não objetivos:** monges ou qualquer tropa que cure, cura junto à relíquia (abordagem C, fica para
depois de ver esta a funcionar), muralhas, melhorias novas ou aos pares, tropa de elite, outra
maneira de ganhar, corrigir a diferença entre lugares em partidas de 3 e 4 (é uma correção à parte,
que precisa da simulação), sons e efeitos novos (projeto 2: aqui só se emite o acontecimento e se
põe um sinal simples).

**Seria um falhanço, mesmo funcionando**
- Mais do que um botão novo, ou um botão que é preciso usar para não perder.
- Partidas mais longas: o defensor a curar-se sem fim e ninguém a conseguir acabar.
- Curar a meio de uma luta, ou o atacante a curar-se à porta do inimigo.
- O Grito decidir sozinho uma batalha entre exércitos muito desiguais.
- Algo no ecrã distinguir o adversário do computador de uma pessoa.

## 2. Abordagens

| Caminho | A favor | Contra |
|---|---|---|
| A. Só curar em casa | Nenhum botão; dá sentido ao "Recuar" | Uma só decisão por batalha (fico ou fujo) |
| **B. Curar em casa + Grito de guerra** (escolhido [D]) | Junta uma decisão de momento; dois exércitos iguais deixam de dar o mesmo resultado | Um botão e uma regra novos; mexe no equilíbrio |
| C. B + curar junto à relíquia que se controla | O meio do mapa passa a valer mais do que ouro | Favorece quem já está à frente; mais uma regra para explicar |

## 3. Como se joga

### 3.1 Curar em casa [D, a ideia; P, os números e os pormenores]
- Uma unidade nossa (tropa, máquina de cerco ou aldeão) recupera vida quando está perto de um Centro
  da Vila ou de um Castelo, acabado, nosso ou de um parceiro de equipa, e não há inimigos por perto.
- "Perto do edifício": a 7 casas das paredes dele, ou menos. É o alcance das flechas do Centro da
  Vila, e o sítio para onde o "Recuar" leva o exército fica lá dentro.
- "Sem inimigos por perto": nenhuma tropa inimiga (aldeões não contam) e nenhum edifício inimigo,
  já acabado, a 9 casas da unidade, ou menos (para os edifícios, contadas até às paredes). Uma obra
  por acabar não conta [P]: marcá-la custa quase nada e, a 9 casas, os feridos não a veem.
  Assim ninguém se cura durante um cerco à própria base, nem enquanto é alvejado por catapultas
  (alcance 8), nem junto de um Castelo levantado à porta do inimigo [P].
- Recupera 3% da vida máxima por segundo: de quase morta a inteira em cerca de meio minuto. A vida
  máxima conta com a melhoria do Ferreiro.
- É de graça e automático. Não importa o que a unidade está a fazer (parada, a andar, a trabalhar).
- No ecrã: um pequeno sinal verde (um "+" [P]) por cima de cada unidade nossa cuja vida está
  a subir. Nada mais; não há texto nem botão.

### 3.2 Grito de guerra [D, o botão; P, os números e os pormenores]

```
                                    [ Todos  ]
   [ Grito  ]  [ Recuar  ]
                     ↑         [ Treinar ]  [ Atacar ]
                     só enquanto há tropas a atacar (como hoje)

   "Grito" é o novo; a recarregar mostra os segundos: [ 42 ]
```

- Um botão novo, "Grito", à esquerda do "Recuar", por cima e ao lado de "Treinar". Aparece quando o
  jogador tem pelo menos uma tropa (aldeões não contam) e fica sempre no mesmo sítio, haja ou não
  "Recuar" [P].
- Ao tocar: durante 8 segundos todas as tropas e máquinas do jogador, estejam onde estiverem, causam
  mais 25% de dano e andam 20% mais depressa. Aldeões e edifícios não.
- Depois fica a recarregar 60 segundos, contados desde o toque. Enquanto recarrega, o botão fica
  esbatido e mostra os segundos inteiros que faltam; tocar-lhe dá o aviso "Ainda a recarregar".
- Está disponível desde o início da partida e não custa recursos.
- Tropas treinadas durante os 8 segundos também o têm, até ao fim desses 8 segundos.
- Em equipa cada jogador tem o seu Grito; só vale para as próprias tropas.
- Quem vê as tropas vê o Grito: cada tropa desse jogador fica com um pequeno galão na sua cor [P]
  enquanto dura, para amigos e para inimigos que as tenham à vista, mesmo que só as vejam a meio. Sai também um
  acontecimento, para o som e o efeito do projeto 2. O tempo de recarga dos outros não se vê.
- **Som, luz e legenda [D, 2026-12-28]:** o exército grita no próprio toque, sem esperar pelo servidor;
  o grito de outro ouve-se de onde está. Enquanto dura, as tropas ganham um brilho dourado, brasas e uma
  luz no chão, e ao começar sai de cada uma um anel. O botão mostra, em pequeno, uma espada com "+25%"
  (dano) e umas setas com "+20%" (velocidade), lidos dos números do jogo.
- Aviso ao tocar: "Grito de guerra!".

Para que serve, dito ao jogador numa frase (guia do jogo): "O Grito dá 8 segundos de força e
velocidade às tuas tropas. Escolhe bem o momento: demora um minuto a voltar." É a oitava e última
lição do guia [P], e passa assim que o jogador der um Grito.

### 3.3 Adversário do computador [P]
Usa as mesmas ordens e sabe o mesmo que um jogador (`PlayerView`).
- **Grito:** dá-o quando há luta a sério: pelo menos 4 tropas suas têm, cada uma, uma tropa inimiga
  a 8 casas ou menos, e essas tropas inimigas são pelo menos 3. Só contam os inimigos que ele já
  notou (com o atraso de reação do nível). Não se usa o meio do exército: quem ficou em casa à espera
  da vaga seguinte não conta nem atrapalha. Vale no ataque e na defesa da base. Conta para o limite
  de ordens por vez do nível, como as outras.
- Os dois níveis mais fáceis não usam o Grito: quem joga a primeira partida ainda não o conhece.
- **Cura:** depois de um "Recuar", o exército fica em casa a curar-se: não sai para a relíquia nem
  para os prémios, e não lança ataque novo, até a vida média chegar a 80% da máxima. A média é a das
  tropas que estão ao alcance da cura (3.1); as recém-treinadas contam. A média só é avaliada quando
  já ninguém vem a caminho de casa. As exceções de hoje mantêm-se e passam à frente: partida longa
  (`press_after`), exército cheio (`full_wave`) e defesa da base. Sem elas uma partida podia não
  acabar. As duas primeiras são ataques e acabam a espera; a defesa não: defende como sempre, volta a
  chamar o exército para casa e continua a curá-lo. Fora de um recuo, nada muda.
- **Fim da espera:** o que vier primeiro: a média chega a 80% e já ninguém vem a caminho de casa; o
  ataque de partida longa; o de exército cheio; nenhuma tropa ao alcance da cura, quando já ninguém
  vem a caminho; já não sobra exército; ou passaram 60 segundos (`mend_seconds`) desde o "Recuar" que
  a começou. Voltar a chamar o exército depois de uma defesa não recomeça a contagem.
- Não muda quando ele decide recuar (hoje: quando lhe resta menos de 35% do que enviou).

## 4. Regras

### 4.1 Cura
- Corre em cada passo, na ordem fixa do passo, depois do combate: quem morre nesse passo não se cura.
- Para cada unidade viva com vida abaixo da máxima, de um jogador vivo: se cumpre 3.1, a vida sobe
  `vida máxima × heal.rate × passo`, sem passar da máxima.
- Dos edifícios só contam os acabados, tanto os que curam como os inimigos que travam a cura [P]: uma
  obra marca-se por quase nada e não se vê a 9 casas.
- A regra não guarda memória: decide-se só com as posições desse passo. Não há campo novo na unidade.
- O sinal verde no cliente decide-se por a vida de uma unidade nossa ter subido entre duas imagens
  seguidas do jogo, e fica um segundo depois da última subida [P]; a subida única da melhoria de vida
  do Ferreiro pode acendê-lo um instante, e não faz mal.

### 4.2 Grito
- Ordem nova: `{ t: 'warCry' }`, sem mais nada. Recusas: sem tropas, `requirement`; a recarregar,
  motivo novo `notReady`; partida acabada ou jogador caído, `gameOver`.
- O jogador passa a ter dois tempos, em segundos, que descem a cada passo até zero: o que resta do
  efeito e o que resta da recarga. Vão na `PlayerView` só para o próprio (em `me`).
- O dano a mais multiplica o golpe da tropa depois da melhoria do Ferreiro e antes dos bónus; vale
  contra tropas e contra edifícios, e para a área da catapulta. As flechas dos edifícios não mudam.
- A velocidade a mais vale onde quer que a velocidade da tropa seja lida, incluindo o passo de uma
  marcha em formação (o mais lento também anda 20% mais depressa).
- O sinal vem do estado e não do acontecimento: cada um dos `others` da `PlayerView` passa a dizer
  se esse jogador está em Grito, mas só é verdade para parceiros de equipa ou enquanto quem olha tem
  à vista pelo menos uma tropa dele. Assim não se fica a saber de um Grito dado longe da vista, e
  quem chega a meio ou volta a ligar-se vê o sinal.
- Acontecimento novo `cry`, com o jogador e o sítio (a tropa dele mais próxima do meio das suas
  tropas), que segue a regra de vista dos outros acontecimentos. Serve só para som e efeito.
- Mudam as mensagens (ordem, motivo, acontecimento, campos do jogador): `PROTOCOL` sobe de 7 para 8 (9 depois de juntar a classificação).
  O servidor valida a ordem como as outras.

### 4.3 Números (em `data/game_balance.json`; `rules` sobe de 6 para 7)

```json
"heal": { "rate": 0.03, "radius": 7, "calm_radius": 9, "at": ["town_center", "castle"] },
"war_cry": { "seconds": 8, "cooldown": 60, "damage": 0.25, "speed": 0.2 },
"bot": { "levels": [ { "...": "...", "cry": false }, { "cry": false }, { "cry": true }, "…" ],
         "cry": { "own": 4, "foes": 3, "within": 8 }, "healed": 0.8, "mend_seconds": 60 }
```

Todos são [P] e provisórios: só a simulação de equilíbrio diz se ficam.

## 5. O que se verifica

Testes primeiro, em `tests/unit/sim`, `tests/unit/bot`, `tests/unit/net` e `tests/integration`:
- Cura: sobe perto do Centro da Vila e do Castelo, próprios e de parceiro; não sobe com tropa inimiga
  a 9 casas, junto a edifício inimigo acabado, longe de casa, junto a edifício nosso por acabar, nem
  passa da máxima; uma obra inimiga por acabar não a trava; aldeões e cerco curam.
- Grito: dano e velocidade durante 8 s e nem um passo mais; recarga de 60 s; recusas certas; não
  toca em aldeões nem em edifícios; só o próprio vê os seus tempos; o acontecimento só chega a quem vê.
- Mesmas ordens, mesma partida: a mesma semente com as mesmas ordens dá o mesmo resultado.
- Computador: dá o Grito em luta e não fora dela; os dois níveis mais fáceis nunca; espera pela cura
  depois de recuar, exceto nas exceções, e nunca mais de 60 s.
- Protocolo: uma página com a versão 7 é recusada; a ordem nova passa a validação.
- Ecrã: botão com pelo menos 44 px, fora das zonas seguras, com todos os botões da direita visíveis
  num telemóvel pequeno; imagens em `production/qa/evidence/` do botão pronto, a recarregar, e do sinal
  de cura.
- `npm run sim` **não** se corre sem ordem do dono [D]. Quando correr, olha-se para: duração das
  partidas (não pode crescer além dos limites de hoje), partidas por acabar, equilíbrio entre planos
  e entre civilizações. Foi corrida a 2026-12-28 (secção 6).

## 6. Limites conhecidos e riscos
- A cura favorece quem defende. O travão é o "sem inimigos a 9 casas"; se as partidas ficarem mais
  longas, baixa-se `heal.rate` antes de mexer em mais nada.
- O Grito vale para todas as tropas, mesmo as que ficaram em casa: é a regra mais simples de explicar.
- Gravações de partidas das regras antigas deixam de se poder rever, como em qualquer subida de `rules`.
- Os níveis do computador podem precisar de novo acerto, porque quatro deles ganham uma arma.
- A simulação de equilíbrio passou a 2026-12-28: `production/qa/sim-depois-cura-e-grito.txt`. As partidas de quatro ficaram
  mais longas (mediana de 14,8 para 17,5 minutos) e, com três, o segundo lugar só ganha 23% das vezes.
- Quando o "Recuar" está escondido, fica um espaço vazio entre o "Grito" e o "Todos".
- Sobre um exército muito junto, os galões amontoam-se.
- Se um edifício inimigo acabado, ou uma tropa inimiga parada a 8 ou 9 casas, travar a cura do
  computador, ele espera em casa no máximo 60 segundos desde o "Recuar"; depois volta às ordens do
  costume, ainda ferido.
- O teste de desempenho no browser "a hundred units fighting" (número de triângulos) falha neste ramo
  por uma razão anterior a este trabalho. Já está corrigido em `main` (commit `22cf72d`), que este ramo
  ainda não tem.

## 7. Fica para quem constrói
O desenho exato do sinal de cura e do sinal do Grito, o ícone do botão, onde ficam os dois tempos no
estado do jogador, como a velocidade a mais chega à marcha, o texto exato do guia e a ordem das
tarefas. Textos em `src/client/strings.ts`, em português europeu.

## 8. Fica para depois
Melhorias aos pares em que só se escolhe uma; tropa de elite por civilização na era dos Castelos;
cura junto à relíquia; vitória por pontos ou pela relíquia; lugares justos em partidas de 3 e 4.
