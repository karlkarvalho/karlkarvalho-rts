# Três Eras: como o combate soa e se sente

Estado: **aprovado** [D] · 2026-12-27. Completa `2026-12-26-rts-mobile-pwa-design.md` e parte do que
`2026-12-27-ataque-em-formacao-design.md` construiu (a marcha, o encontro com o inimigo, "Recuar").

Marcas: **[D]** decidido pelo dono do jogo; **[P]** proposta ou escolha nossa, que pode ser corrigida.

É o segundo de quatro projetos saídos da análise do jogo: 1. ataque e formações (feito, no ramo
`feat/ataque-em-formacao`); 2. sons, efeitos e modelos (este); 3. profundidade estratégica;
4. classificação e ligas.

## 1. Intenção

Tornar a partida mais envolvente [D]. O dono gosta do aspeto que o jogo tem hoje e entregou-nos as
escolhas [D]. Por isso este projeto não muda o que se vê de forma que se note à primeira: dá ouvido ao
que hoje é mudo, e marca os momentos que a formação criou.

**O que existe hoje, lido no código**

- **Sons** (`src/client/sound.ts`, `recordings.ts`, `music.ts`): 10 efeitos gravados (machado, picareta,
  martelo, aço, baque, queda, tábuas, rangido, sino, moedas) e 5 instrumentos, em dois ficheiros que somam
  582 KB. A música ganha tambores e trompas com o calor da luta. Há vento e pássaros. A flecha, a pedra da
  catapulta, o alarme e os toques da interface são feitos em código, com ruído e tons.
- **O que não se ouve:** nenhuma voz; cascos; passos de um exército; o arco; a catapulta a disparar; o
  aríete a bater (soa a aço, como uma espada); fogo num edifício a arder. "Atacar" e "Recuar" tocam o mesmo
  toque de qualquer ordem.
- **Efeitos** (`src/client/scene/effects.ts`): flechas com rasto, pedras, faíscas no golpe, brilho no corpo
  atingido, pó na morte, corpos caídos, fumo e fogo nos edifícios feridos, ruínas, tremor do ecrã, anel onde
  se deu a ordem. Nada marca a formação a arrancar, o choque com o inimigo, nem o recuo.
- **Modelos** (`src/client/assets.ts`): as 10 tropas estão todas desenhadas. O cavalo, o aríete e a
  catapulta são montados em código com formas simples.

**Objetivos**
- Cada coisa que acontece numa batalha tem o seu som, gravado, e reconhece-se de olhos fechados.
- "Atacar" e "Recuar" ouvem-se como ordens de guerra: um toque de trompa para cada.
- O exército em marcha ouve-se a chegar: passos e cascos.
- Três ou quatro efeitos pequenos marcam a marcha, a carga e o recuo.

**Não objetivos:** modelos novos ou retocados (ver secção 9); vozes com palavras; sons diferentes por
civilização; música nova; mudar regras, números de jogo, mensagens com o servidor, ou qualquer coisa em
`src/sim/`, `src/bot/`, `server/` e `src/net/`.

**Seria um falhanço, mesmo funcionando**
- A batalha grande passar os 250 desenhos ou os 300 mil triângulos, ou ficar mais lenta.
- Uma barulheira: cem tropas a gritar ao mesmo tempo, ou um som que cansa ao fim de cinco minutos.
- O jogo demorar mais a abrir, ou os sons passarem de 1 MB no total.
- Um som ou efeito que permita distinguir o adversário do computador de uma pessoa, ou que revele o que
  o nevoeiro esconde.
- Um ficheiro cuja licença não seja CC0, ou que não esteja em `assets/provenance.yaml`.

## 2. Abordagens

| Caminho | A favor | Contra |
|---|---|---|
| **A. Som primeiro** (escolhido [P], com o dono a entregar a escolha [D]) | Não acrescenta desenhos nem triângulos; cerca de 250 KB; mantém o aspeto de que o dono gosta | Cavalo, aríete e catapulta continuam com formas simples |
| B. A mais modelos novos | Cerco e cavalaria mais bonitos | A batalha já está no limite de desenho e outra sessão trabalha em `src/client/scene/`; maior risco, menor ganho |
| C. Passagem completa (vozes ao escolher tropas, sons por civilização, modelos) | O mais rico | Vozes em português de uso livre praticamente não existem; muito peso e trabalho |

## 3. O que se passa a ouvir

Todos os sons novos são gravações CC0, com um som feito em código no seu lugar enquanto as gravações não
chegam ou se o telemóvel não as conseguir ler, como já acontece hoje.

### 3.1 Sons novos [P]

| Nome | O que é | Quando se ouve | Gravações |
|---|---|---|---|
| `bow` | Corda do arco a soltar | Disparo de arqueiro, besteiro, arqueiro montado, torre, castelo e Centro da Vila. Substitui o ruído de hoje | 3 |
| `thunk` | Flecha a cravar | Quando a flecha chega ao alvo, baixinho | 3 |
| `launch` | Madeira a ranger e a largar | Disparo de catapulta. Substitui o ruído de hoje; a pedra a cair continua a usar `thud` | 2 |
| `ram` | Pancada funda de madeira | Golpe de aríete. Hoje toca `hit`, que é aço | 3 |
| `hoof` | Um casco em terra | Cavalaria a andar perto do meio do ecrã (3.3) | 4 |
| `step` | Um passo em terra | Tropas a pé a andar em grupo perto do meio do ecrã (3.3) | 4 |
| `grunt` | Esforço, voz de homem, sem palavras | Num golpe corpo a corpo, de vez em quando (3.4) | 4 |
| `cry` | Grito curto de quem cai | Na morte de uma tropa a pé ou a cavalo, por cima do baque de hoje (3.4) | 4 |
| `neigh` | Relincho | Na morte de uma tropa a cavalo, e na carga (4.2). **Só entra se o dono o descarregar** (secção 6); sem ele, esses momentos ficam sem relincho | 2 |
| `shout` | Grito de guerra de vários homens | Quando o nosso ataque encontra o inimigo (3.2) | 2 |
| `fire` | Estalos de fogo | Edifício a arder no ecrã (3.5) | 4 |

Aldeões não gritam ao golpe; ao morrer usam `cry`. Aríetes e catapultas, ao morrer, usam `planks` e
`thud`, que já existem, em vez de voz.

### 3.2 Ordens de guerra [P]

Feitas com a trompa e o tambor que já estão gravados: não precisam de ficheiros novos.

"A atacar" quer dizer aqui o mesmo que para o botão "Recuar": a função `attacking` de
`src/sim/commands.ts`, que já serve o ecrã (ordem de marcha para atacar, de atacar a caminho ou de atacar
um alvo). Vale para exércitos de qualquer tamanho e continua a valer depois de a marcha se desfazer junto
da base inimiga. Mover um grupo com o dedo não conta.

- **"Atacar"**: três notas de trompa a subir (cerca de 0,7 s) e um rufo curto de tambor. Toca ao tocar no
  botão, se a ordem não for recusada na hora e se houver pelo menos uma tropa nossa que ainda não esteja a
  atacar (a página vê-o na sua vista antes de enviar a ordem). Sem tropas livres, fica o toque de botão
  de hoje.
- **"Recuar"**: duas notas de trompa a descer, a última longa (cerca de 0,9 s), se a ordem não for
  recusada na hora.
- **O ataque encontra o inimigo**: o primeiro golpe ou disparo dado por uma tropa nossa que está a atacar,
  depois de pelo menos 4 s sem nenhum: `shout`. No máximo um a cada 12 s.
- Não há grito ao arrancar [P]: a trompa já marca esse momento, e a página não sabe quando a formação
  acaba de se juntar (isso vive nas regras e não é enviado a ninguém).

Estes sons só existem para as nossas próprias ordens e tropas. Um exército inimigo ouve-se pelo que dele se
vê: passos, cascos, golpes. Assim nada distingue uma pessoa do computador.

### 3.3 O exército a andar [P]

Como o som do trabalho dos aldeões, que já existe: de poucos em poucos instantes, ouve-se **um** som de
quem anda perto do meio do ecrã, mais baixo quanto mais longe.

- `hoof`: se houver tropas a cavalo a andar a menos de 11 casas do meio do ecrã e à vista. Ritmo de galope, mais
  cerrado quanto mais cavalos houver (até 6 contam).
- `step`: se houver 3 ou mais tropas a pé a andar nessa zona. Ritmo de marcha; o volume cresce com o
  número (até 12 contam). Uma ou duas tropas sozinhas não fazem som.
- Aríetes e catapultas a andar: `creak`, que já existe, devagar.
- Vale para tropas de qualquer jogador que estejam à vista. Não vale para aldeões.
- Quem anda sabe-se comparando a posição de cada tropa na vista com a do passo anterior, dentro do próprio
  som, sem pedir nada à cena: assim este projeto não mexe em `src/client/scene/units.ts`.
- Baixa para metade quando a luta está quente, para não disputar o lugar aos golpes.

### 3.4 Vozes [P]

- `grunt`: um em cada quatro golpes corpo a corpo perto do meio do ecrã, e nunca mais de um a cada 0,35 s.
- `cry`: em cada morte de tropa perto do meio do ecrã, e nunca mais de um a cada 0,25 s. Cada gravação
  sai um pouco mais aguda ou mais grave, como os outros sons, para não parecerem sempre a mesma pessoa.
- Longe do meio do ecrã não há vozes: só o que já se ouve hoje.

### 3.5 Fogo [P]

Com um edifício abaixo de 35% de vida no ecrã (o mesmo limiar das chamas), ouvem-se estalos de `fire` de
vez em quando, mais juntos com mais edifícios a arder (até 3 contam). É o mesmo esquema de 3.3.

### 3.6 Limites do som

- Continua a valer o teto de hoje: no máximo 7 sons a começar em 0,12 s. Os sons de 3.3 e 3.5 cedem a vez
  aos golpes, às mortes e às ordens quando o teto está cheio.
- Os dois ficheiros de som juntos não passam de 1 MB (o limite que `build-sounds.mjs` já impõe); a conta
  é de cerca de 820 KB.
- Os botões "Som" e "Música" continuam a mandar em tudo. Com o som desligado nada disto corre.
- Todos os volumes, ritmos, distâncias e intervalos desta secção ficam em `data/sound_feel.json` [P], um
  ficheiro novo só da página. Não são números de jogo: não entram em `data/game_balance.json` e não pedem
  `npm run sim`.

## 4. O que se passa a ver

Tudo com os lotes de partículas e de anéis que já existem (300 partículas, 8 anéis de cada vez): **nenhum
desenho nem triângulo a mais**.

### 4.1 Pó da marcha [P]
Tropas a pé a andar em grupo (3 ou mais, a menos de 2 casas umas das outras) levantam um pouco de pó, como
já acontece com cavalos e rodas. Uma partícula por tropa de quatro em quatro batidas, e no máximo 40
partículas de pó de marcha vivas de cada vez.

### 4.2 Carga [P]
O primeiro golpe de uma tropa a cavalo depois de ter andado pelo menos 3 casas: um punhado maior de pó no
sítio do golpe, um pequeno tremor do ecrã (metade do do aríete) e `neigh`. No máximo um a cada 1,5 s.

### 4.3 Anéis das ordens [P]
- "Atacar", quando a trompa toca (3.2): um anel vermelho abre-se no chão sob o meio das nossas tropas que
  ainda não estavam a atacar.
- "Recuar", quando a trompa toca: dois anéis brancos, um a seguir ao outro, no ponto para onde recuam, junto ao nosso
  Centro da Vila. Se esse ponto não estiver no ecrã, não se vê nada: o toque de trompa basta.

### 4.4 Vibração do telemóvel [P]
Onde o telemóvel o permitir (Android; o Safari do iPhone não permite), um toque curto de vibração em três
casos apenas: o alarme "Estás a ser atacado", a queda de um edifício nosso, e o fim da partida. No menu,
ao lado de "Som" e "Música", um botão "Vibração" (ligada por omissão, lembrada como os outros, com pelo
menos 44 px). Num telemóvel que não vibra, o botão não aparece.

## 5. Como a página sabe de cada momento

Só com o que já recebe: a sua `PlayerView` e os acontecimentos da partida. Nada novo em `src/sim/`.

- Golpe de aríete, disparo de catapulta, quem morreu: o acontecimento já traz o tipo (`kind`).
- Golpe corpo a corpo ou à distância: pelo tipo de quem bate. Se um acontecimento `hit` não trouxer o tipo
  de quem bate, usa-se o som de hoje.
- Tropa a andar: para o som, pela posição na vista de um passo para o outro (3.3); para o pó da marcha,
  pelo que a cena já calcula para cada tropa desenhada (`Drawn.moving`).
- "A atacar": `attacking`, sobre as ordens das nossas tropas, que a nossa vista já mostra.
- "Atacar" e "Recuar": a resposta imediata de `session.send` no próprio botão (`src/client/hud/hud.ts`).
- O ponto de recuo: a página calcula-o pela distância de recuo das regras (`formation.rally`), a partir do
  nosso Centro da Vila na direção do meio do mapa. Não vê o chão fechado, por isso o anel pode ficar a uma
  ou duas casas do sítio exato.
- Edifício a arder: a vida do edifício na vista, como as chamas.

## 6. Ficheiros e fontes

- Os sons novos entram em `assets/sounds/effects.m4a` pelo caminho de hoje: gravações originais em
  `assets/source/sounds/` (fora do git), escolhidas e cortadas em `data/sound_catalog.json`, juntas por
  `tools/asset-pipeline/build-sounds.mjs`, que escreve `data/sound_index.json`.
- Cada pacote de origem fica registado em `assets/provenance.yaml`, na entrada de `effects.m4a`.
- As cinco pastas de gravações de hoje só existem na cópia principal do projeto
  (`KarlKarvalho RTS/assets/source/sounds/`), não nesta área de trabalho. Como o ficheiro de efeitos é
  refeito por inteiro, quem constrói começa por as copiar para cá.
- `build-sounds.mjs` ganha duas capacidades: cortar a partir de um ponto dentro de uma gravação longa
  (cascos, passos, gritos) e misturar duas gravações numa (`launch`).
- **Nada é descarregado sem o dono dizer que sim** [D]. Aprovar este desenho não é esse sim: é pedido à
  parte, com a lista do que se descarrega. A lista abaixo é de candidatos.
- **Ordem do trabalho:** primeiro os ficheiros (descarregar, ouvir, escolher, cortar, registar), depois o
  código. O código só pede gravações que estejam em `data/sound_index.json`.

Licenças lidas nas páginas a 2026-12-27. "OGA" é opengameart.org, que deixa descarregar sem conta. O
freesound.org só deixa descarregar com conta, e a licença é de cada ficheiro, não do pacote: cada um
fica registado à parte.

| Som | Primeira escolha | Onde | Reserva |
|---|---|---|---|
| `bow` | "Medieval sound effects – Weapon Textures", Ben Jaszczak e Brian Nelson (arco longo, arco recurvo, besta) | OGA `/content/medieval-sound-effects-weapon-textures`; dois arquivos de cerca de 90 MB cada | "Bow Release 1–4", Ali_6868, freesound pacote 21611 |
| `thunk` | "ARROW_WOOD_IMPACT" e "ARROW_TARGET_IMPACT", JoeDinesSound | freesound pacote 30151 | `wood_hit_01-02` do rubberduck, que já está na coleção que o jogo usa |
| `launch` | Montado de duas gravações: "Wood Wobbling & Rattling" (qubodup) e "Swishes Sound Pack" (artisticdude) | OGA, 140 KB e 385 KB | "R01-04 Catapult Launch", craigsmith, freesound 479922 (gravação de cinema antiga) |
| `ram` | "S10-24 Battering ram hits castle door", craigsmith | freesound 675970 | "25 CC0 bang sfx" e `wood_hit` do rubberduck, da coleção que o jogo já usa |
| `hoof` | "Horse Trotting", EZduzziteh (feito à mão, limpo, fácil de cortar em cascos) | OGA `/content/horse-trotting`, 138 KB | Cortes de "Single Horse Galopp", D4XX, freesound 564628 |
| `neigh` | "horse neigh shortened", shadoWisp (1,5 s) | freesound 269571 | "G38-15 Perfect Horse Whinny", craigsmith, freesound pacote 24828 |
| `step` | "Fantozzi's Footsteps (Grass/Sand & Stone)", 12 passos | OGA `/content/fantozzis-footsteps-grasssand-stone`, 476 KB | "Footsteps_6_Dirt_shoe", monte32, freesound 353799 |
| `grunt` | "Male Grunt/Yelling sounds", HaelDB (licença à escolha entre OGA-BY e CC0: usamos CC0) | OGA `/content/male-gruntyelling-sounds`, 9,7 MB | "Voice – Male Grunts", MrFossy, freesound pacote 30826 |
| `cry` | O mesmo pacote do HaelDB | OGA | "Medium Male Pain Grunts", unfa, freesound 610998 |
| `shout` | "Middle Ages War Cry" 1 a 3, joelcarrsound (gravado numa recriação de batalha medieval) | freesound 521830, 521831, 521832 | Vários gritos do pacote do HaelDB, sobrepostos |
| `fire` | "Fire Crackling", AntumDeluge | OGA `/content/fire-crackling`, 253 KB | "Fire Crackle and Flames 002", TheWoodlandNomad, freesound 363092 |

- **Postos de parte por a licença não servir ou não ser segura:** "Bow & Arrow Shot" de dorkster
  (CC-BY-SA), "Horse gallop on different surfaces" (CC-BY), "marching-concrete-loop" de stib (feito a partir
  de um som que pede atribuição), "grunts of male death and pain" de thebardofblasphemy (já foi GPL).
- **Não existe em CC0:** um trabuco verdadeiro, cascos soltos em terra, e muita gente a marchar em terra.
  Por isso `launch`, `hoof` e `step` são montados de peças, e o ritmo é a página que o faz (3.3).
- **Os quatro sons que só o freesound tem** (`thunk`, `ram`, `neigh`, `shout`) [P]: quem constrói usa as
  fontes sem conta e as reservas. `thunk`, `ram` e `shout` têm reserva sem conta. `neigh` não tem: fica de
  fora, e o código não o pede, a não ser que o dono o descarregue. Se o dono quiser as primeiras escolhas,
  descarrega-as ele com a sua conta, pelos endereços acima, e põe-nas em `assets/source/sounds/`. Ninguém
  cria contas por ele.
- Antes de usar cada ficheiro, quem constrói volta a ler a licença na página dele e regista-a.

## 7. Como sabemos que está pronto

Testes primeiro, em `tests/unit/client/`:

- A escolha do som de um golpe e de uma morte pelo tipo de tropa: aríete dá `ram`, cavaleiro morto dá
  `cry` e `neigh`, catapulta morta não dá voz.
- Os intervalos: dez mortes no mesmo instante dão um `cry`; `grunt` sai num golpe em cada quatro.
- O passo: duas tropas a pé a andar não dão `step`, três dão; o volume não cresce para lá de 12.
- "Atacar" recusado não toca a trompa; com todas as tropas já a atacar, também não; com uma livre, toca.
- O grito de encontro sai com um exército de duas tropas e com tropas que já não têm ordem de marcha.
- O grito de encontro não se repete antes de 12 s.
- O pó da marcha nunca passa de 40 partículas vivas.
- A vibração: sem suporte, não há botão nem erro; desligada, não vibra.
- `data/sound_index.json` tem todas as gravações que o código pede (o teste de `recordings` que já existe
  cobre os nomes).

Depois:

- `tests/integration/perf.spec.ts` continua a passar, com o mesmo número de desenhos de antes.
- `npm test` e `npm run build` passam. `npm run sim` não é preciso: nenhuma regra muda.
- Uma partida jogada à mão no browser, com som: uma marcha mista do arranque ao recuo. Imagens em
  `production/qa/evidence/` do pó da marcha, da carga e dos anéis de "Atacar" e "Recuar".
- O tamanho final dos dois ficheiros de som, dito na entrega.

## 8. Deixado a quem constrói

As notas exatas dos toques de trompa; os valores finais de `data/sound_feel.json`; qual gravação de cada
pacote fica (ouvindo-as); o som feito em código que substitui cada gravação enquanto ela não chega; como
partir `sound.ts` se crescer demais (por exemplo, um ficheiro para "o que soa a cada momento", sem
`AudioContext`, que se testa sozinho); o ícone de "Vibração".

## 9. Limites conhecidos e o que fica para depois

- **Outra sessão está a trabalhar em `src/client/scene/` para dar folga ao limite de desenho.** O ramo
  `feat/ataque-em-formacao` já tem um commit dela que este ramo não tem (`22cf72d`); o primeiro passo do
  plano é trazê-lo para cá. As mudanças deste projeto na cena ficam só em `effects.ts`, são pequenas e
  ficam para o fim, para se juntarem com menos atrito.
- Numa partida online, se o servidor recusar "Atacar" ou "Recuar" depois de a página a ter aceitado, a
  trompa já tocou.
- O iPhone não vibra em páginas web.
- Um exército inimigo fora da vista não se ouve, de propósito.
- **Modelos:** trocar o cavalo, o aríete e a catapulta por modelos CC0 fica para um projeto à parte, quando
  o limite de desenho tiver folga.

## Emendado depois de construído (2026-12-27)

O que ficou diferente do que está escrito acima.

**Som**
- Os dois ficheiros de som somam 743 161 bytes (cerca de 726 KB, o limite é 1 MB): `effects.m4a` 339 537 e
  `instruments.m4a` 403 624.
- O relincho (`neigh`) ficou de fora: não há gravação com fonte aprovada. O código pede-o na morte de um
  cavaleiro e na carga, e nesses momentos fica calado.
- As gravações foram escolhidas por medição, sem serem ouvidas. O dono ouviu depois o jogo, a 2026-12-27, e
  aceitou o som como está.
- Para `thunk`, `ram` e `shout` usaram-se fontes sem conta, que estão em `assets/provenance.yaml`. O `shout`
  são duas vozes sobrepostas em cada gravação, e não uma multidão.
- Vozes, cascos, passos, fogo e o grito não têm som feito em código no seu lugar: sem a gravação ficam
  calados.

**Efeitos**
- Os arqueiros montados nunca fazem carga: disparam, e a carga é o primeiro golpe.
- O caminho de um cavaleiro só conta para a carga se não tiver estado parado mais de 1 s (`charge.still`).
- Depois das primeiras imagens, o pó da marcha e o da carga ficaram maiores (e o da marcha dura mais). Os
  valores estão em `data/sound_feel.json`. O pó da marcha continua discreto: não se nota de relance.

**Vibração**
- No iPhone não faz nada: o Safari não a permite, e o botão não aparece.
