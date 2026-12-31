# Três Eras: classificação e ligas

Estado: **aprovado** · 2026-12-27. Completa `2026-12-26-rts-mobile-pwa-design.md` (secções 3, 7 e 8),
que deixava "contas, classificações" fora da primeira versão.

> **Mudado a 2026-12-31:** a liga passou a ser só de quem tem conta, no projeto `treseras`, e a base de dados deixou de ser a do projeto do jogo. Onde este texto fala de um registo por telemóvel, de não haver email ou de `--no-cpu-throttling`, vale o [desenho da conta](2026-12-31-conta-do-jogador-design.md).

Marcas: **[D]** decidido pelo dono do jogo; **[P]** proposta ou escolha nossa, que pode ser corrigida.

É o quarto de quatro projetos saídos da análise do jogo: 1. ataque e formações; 2. sons, efeitos e
modelos; 3. profundidade estratégica; 4. classificação e ligas (este). Os projetos 2 e 3 correm em
paralelo: este não toca em `src/sim/`, `src/bot/` nem em `data/game_balance.json`.

## Emendado depois de construído

O que ficou diferente do que aqui se desenhou. O texto abaixo já está corrigido onde dizia outra coisa.

- **O lugar** do jogador vem só na tabela: a mensagem do fim da partida não o traz.
- **Encontrar uma pessoa:** não há janela de 150 pontos. Duas pessoas à procura encontram-se quando
  acaba a espera de qualquer das duas, se a outra já esperou pelo menos 5 segundos; entre várias,
  ganha a mais próxima em pontos, seja qual for a diferença.
- **O computador também "carrega":** demora um tempo ao acaso a ter a partida no ecrã, e até lá ela não
  anda: entre 2,4 e 4,5 segundos na primeira partida, em que a página de uma pessoa mostra antes, durante
  2,2 segundos, quem encontrou; entre 0,3 e 1,5 na desforra, em que já tem tudo carregado.
- **O peso do elenco** é 24, igual ao das pessoas, e não 12: com 12, quem visse o adversário na tabela
  antes e depois da partida sabia se era o computador.
- **A tabela** mostra pessoas e elenco como estavam na mesma leitura, no máximo há um minuto. Só os
  pontos do próprio jogador são sempre os de agora. Se a base de dados falhar, a tabela não aparece.
- **Quem nunca chega a ter a partida no ecrã** conta como ausente: não ganha pontos com o que o
  substituto fizer por ele.
- **Lotação:** um só orçamento, em que uma partida de sala pesa 1/12 e uma do "Jogar" 1/32 (secção 7).
- **Adversário por classificar:** mostra-se com a liga dos pontos que tem. Só o próprio jogador vê
  "Por classificar".
- **Desforra:** os lados do mapa são sorteados de novo, também entre duas pessoas.
- **Cancelar** no instante em que a partida começa leva o jogador para essa partida.
- **Sem ligação:** a página só joga no telemóvel depois de 4 segundos sem ligação ao servidor. Um
  servidor lento a acordar ainda dá uma partida que conta.
- **A primeira publicação sai sem Firestore** [D]: joga-se, mas não há pontos nem tabela. Até haver base
  de dados, `deploy.sh` usa `--cpu-throttling`, e o ponto seguinte não se aplica.
- **O servidor fica acordado** alguns minutos depois de sair o último jogador (`--no-cpu-throttling`
  em `deploy.sh`), para as partidas abandonadas contarem como derrota. Esse tempo é pago.

Os limites que se ficaram a conhecer estão na secção 9.

## 1. Intenção

Dar aos jogadores uma razão para voltar e competir: uma liga que sobe e desce com os resultados e
uma tabela onde se vê o lugar de cada um [D].

**O que se passa hoje, lido no código**

1. Não há classificação em lado nenhum.
2. O servidor não guarda nada entre partidas: vive na memória de um só processo, que se desliga
   quando ninguém joga (`server/lobby.ts`, `deploy.sh`).
3. O jogador é o telemóvel: um código secreto e uma alcunha, que pode repetir-se
   (`src/client/self.ts`).
4. Nível, reino, vitórias e recordes ficam só no telemóvel (`src/client/profile.ts`). Quem mexer no
   browser altera-os.
5. Quando o "Jogar" não encontra uma pessoa, a partida contra o computador corre **no telemóvel**
   (`seek`, `look` e `against`, em `src/main.ts`). O servidor não sabe que existiu. O nome do
   adversário (`src/client/opponents.ts`), a força dele (`src/client/skill.ts`) e a desforra
   (`src/client/rematch.ts`) são decididos no telemóvel.

**Objetivos**
- Cada partida do "Jogar" mexe nos pontos de liga do jogador, e ele vê quanto.
- Um emblema de liga junto da alcunha, e uma tabela com os primeiros e com os vizinhos do jogador.
- O servidor decide tudo: nenhum número da liga vem do telemóvel.
- Continua a jogar-se sem registo.

**Não objetivos:** contas (email, Google) e passar a liga para outro telemóvel: ficam para depois
[D]. Épocas com recomeço: ficam para depois [D]. Ligas para partidas com amigos, para equipas e
para o desafio do dia. Prémios, loja, tabelas por país ou por civilização. Mudar regras do jogo.

**Seria um falhanço, mesmo funcionando**
- Algo distinguir o adversário do computador de uma pessoa: no tempo de procura, no atraso das
  ordens, nos pontos ganhos, na tabela, na desforra, nas mensagens da rede.
- Precisar de registo ou de mais um toque para começar a jogar.
- Um telemóvel alterado conseguir subir na tabela sem ganhar partidas.
- O servidor guardar dados pessoais: email, endereço de rede, localização.
- Uma falha da base de dados impedir alguém de jogar.

## 2. Abordagens

| Caminho | A favor | Contra |
|---|---|---|
| **Todas as partidas do "Jogar" correm no servidor** (escolhido [P]) | O servidor vê tudo; partidas contra pessoas e contra o computador ficam iguais em tudo, até no atraso | O servidor fica ligado enquanto alguém joga; sem internet a partida não conta |
| O telemóvel joga contra o computador e o servidor repete a partida para conferir | Servidor mais barato; joga-se com rede fraca | Um telemóvel alterado vê o mapa todo ou joga por programa sem ser apanhado; as partidas contra o computador continuam sem atraso, o que as denuncia |
| O servidor acredita no resultado enviado pelo telemóvel | Quase sem trabalho | Qualquer pessoa escreve o resultado que quiser |

Decisões do dono que moldam o resto:
- **Quem aparece na tabela:** pessoas e nomes inventados, misturados [D]. Só pessoas daria uma
  tabela curta e denunciaria os adversários do computador, que nunca lá estariam.
- **Quem é o jogador:** só o telemóvel, como hoje; a conta fica para o futuro [D].
- **O que se vê:** emblema e tabela; épocas depois [D].

## 3. O que o jogador vê

### Ligas [P]
Seis ligas, por pontos: **Ferro, Bronze, Prata, Ouro, Diamante, Lenda**. Os limites estão em
`data/ranking.json`. O reino (de Acampamento a Império) continua como está: mede o tempo jogado e
nunca desce. A liga mede quão bem se joga e pode descer.

Quem começa está **por classificar** durante as primeiras 5 partidas do "Jogar": vê "Por
classificar: faltam 3 partidas" em vez de um emblema, e não aparece na tabela. À quinta recebe a
liga. Assim ninguém começa por descer.

### Início
Ao lado do botão do perfil, um botão com o emblema da liga e os pontos (ou "Por classificar").
Abre a tabela. Pelo menos 44 px, fora das zonas seguras.

### Procura e encontro
Como hoje. Quando aparece o adversário, mostra-se o emblema dele junto do nome e da civilização; um
adversário ainda por classificar mostra o da liga dos pontos que tem.

### Fim da partida
Uma linha nova por cima das figuras:

```
  [emblema Prata]  Prata · 1 132 pontos   +18
  [=========·····]  faltam 68 para Ouro
```

Ao subir ou descer de liga, o emblema novo aparece em destaque, com o som que hoje marca a subida
de nível. Em partidas que não contam (amigos, desafio do dia, sem ligação) a linha não aparece;
sem ligação lê-se "Sem ligação: os teus pontos de liga não mudaram".

### Tabela
Uma janela como a do perfil:

```
  Classificação
   1  [Lenda]     Vasco_Rocha        1 684
   2  [Lenda]     maria.neves        1 651
   ...
  10  [Diamante]  Leo77              1 492
  ─────────────────────────────────────────
 131  [Prata]     Rita_12            1 139
 132  [Prata]     Tu (Carlos)        1 132     <- destacado
 133  [Prata]     Fabio.reis         1 130
```

Os dez primeiros, e o jogador com os dois de cima e os dois de baixo. Cada linha: lugar, emblema,
estandarte e cor, alcunha, pontos. Nada mais sobre os outros: nem vitórias, nem última partida.
Quem está por classificar vê os dez primeiros e a frase das partidas que faltam.

### Sair da classificação [P]
No perfil, "Sair da classificação": apaga do servidor tudo o que ele guarda sobre este telemóvel,
depois de confirmar. Voltar a jogar começa por classificar.

## 4. Como contam os pontos

Todos os números desta secção vivem em `data/ranking.json` [P].

- **Contam:** as partidas de 1 contra 1 encontradas por "Jogar", e as desforras dessas. Não contam
  salas de amigos, equipas nem o desafio do dia.
- **Conta:** método Elo. Cada jogador tem pontos; quem ganha a alguém mais forte ganha mais, quem
  perde com alguém mais fraco perde mais. Começa-se em 1000. O peso de cada partida é 40 nas 5 de
  classificação e 24 depois. Empate conta como meia vitória para cada um. Os pontos nunca descem
  abaixo de 0.
- **Limites das ligas:** Ferro até 899; Bronze 900; Prata 1050; Ouro 1200; Diamante 1350; Lenda 1500.
- **Desistir** é perder, sempre, tenha passado um segundo ou meia hora.
- **Perder a ligação** [P]: numa partida que conta, as regras são as mesmas seja o adversário quem
  for. Ao fim de 10 segundos um substituto joga pelo ausente (força habitual) e a partida
  **continua, nunca fica parada**. O ausente pode voltar enquanto ela durar. Se não voltar em 180
  segundos, desistiu: perde. Se a partida acabar enquanto está fora, o resultado vale para o
  adversário; para o ausente, uma derrota conta e uma vitória ou um empate do substituto não dá pontos
  nem conta para a classificação. É ausente quem está sem ligação e também quem, ligado, nunca chegou a
  ter a partida no ecrã e tem ainda o substituto no seu lugar. Isto muda a regra de hoje, em que uma partida sem ninguém ligado
  ficava em pausa até 3 minutos: a pausa mantém-se só nas salas de amigos.
- **Partida curta:** se a partida acaba por desistência antes dos 120 segundos (o mesmo limite que
  já existe para a experiência), quem desiste perde os pontos normais e a partida conta-lhe; quem
  ganha não recebe nada e a partida não lhe conta, nem para a classificação. Vale também para um do
  elenco. Tira o interesse a combinar derrotas rápidas entre dois telemóveis.
- **O mesmo adversário:** só as 3 primeiras partidas contra o mesmo adversário em cada dia mexem
  nos pontos. As seguintes jogam-se, não mexem nos pontos de nenhum dos dois nem contam para a
  classificação, e o ecrã final diz "Já jogaram três vezes hoje: os pontos não mudaram". A regra é
  igual seja o adversário quem for.
- **O dia** muda à meia-noite UTC, aqui e em tudo o que este desenho conta por dias.
- **A primeira partida de sempre** continua a ser contra o adversário mais fraco, com o guia. É o
  servidor que sabe que é a primeira (não tem registo do jogador), não o telemóvel. Conta como
  primeira de classificação.

## 5. Os adversários do computador

Deixam de ser sorteados em cada partida. Passam a ser um **elenco fixo de 200** [P], guardado no
servidor, criado uma vez a partir das listas de nomes que já existem em `data/opponents.json`.

Cada um tem: alcunha, estandarte, cor e estilo de vila, civilização preferida, pontos, e uma
**força** escondida de 0 a 5 (os seis níveis de `balance.bot.levels`), que nunca muda. Os pontos
iniciais seguem a força (de cerca de 750 para a força 0 a cerca de 1500 para a 5, com alguma
dispersão), e depois mexem como os de qualquer jogador, pelas partidas que jogam contra pessoas, com o
mesmo peso, 24: um peso diferente via-se na tabela e dizia quem é o computador. O que os mantém perto da
força verdadeira é a oscilação diária.

Para a tabela ter vida, uma vez por dia os pontos de cada um oscilam um pouco, puxados de volta
para o valor da sua força. Faz-se quando o servidor acorda e nota que o dia mudou; não precisa de
estar ligado para isso.

Um membro do elenco pode estar em várias partidas ao mesmo tempo com pessoas diferentes: ninguém
tem como reparar. O plano de jogo (ataque cedo, castelo rápido, crescer primeiro) é sorteado em
cada partida, como hoje.

Nenhuma mensagem enviada a um telemóvel diz quem é do elenco. Na base de dados é um campo que
nunca sai do servidor.

## 6. Como o "Jogar" encontra adversário

Passa a ser o servidor a decidir tudo [P]:

> Desde 2026-12-28 os tempos são outros [D]: a procura dura sempre entre 10 e 18 segundos, e ninguém
> começa antes dos 10. O resto mantém-se: onde abaixo se lê 5 e 11, leia-se 10 e 18.

1. O telemóvel pede uma partida e mostra a procura, como hoje.
2. O servidor sorteia para esse jogador um tempo de espera (entre 5 e 11 segundos, os valores de
   hoje em `data/opponents.json`).
3. Duas pessoas à procura juntam-se quando acaba a espera de qualquer das duas, se a outra já esperou
   pelo menos 5 segundos; entre várias, a mais próxima em pontos, sem limite de diferença.
   **Nenhuma partida começa antes de os dois terem esperado 5 segundos**: um encontro imediato diria
   que é uma pessoa. Se o tempo de quem já esperava acabar antes de o recém-chegado cumprir os 5
   segundos, o servidor estica-o até um momento ao acaso depois disso, desde que não passe dos 11; se
   passasse, segue para o ponto 4. A primeira partida de sempre de um jogador nunca é contra uma
   pessoa; as restantes de classificação podem ser.
4. Acabado o tempo sem ninguém, o servidor escolhe um do elenco: ao acaso entre os 5 de pontos mais
   próximos que o jogador não tenha encontrado nas últimas 10 partidas. Um jogador por classificar
   recebe adversários de força crescente (0 na primeira partida, depois à volta dos seus pontos).
5. A partida começa com a mesma mensagem (`go`) nos dois casos, e corre no servidor nos dois
   casos, com as mesmas regras de ligação perdida. Só anda quando os dois a têm no ecrã: um do
   elenco demora para isso um tempo ao acaso: entre 2,4 e 4,5 segundos na primeira partida, entre 0,3 e
   1,5 na desforra.

"Cancelar" no instante em que a partida começa já não a desfaz: o jogador entra nela. O servidor tem
a última palavra, e de outro modo contava uma derrota numa partida que o jogador nunca viu.

A **desforra** contra um do elenco passa a ser representada pelo servidor (uns pedem, uns demoram,
uns saem: os números de `data/progress.json`, `rematch`), com as mesmas mensagens `wants` e `alone`
que uma pessoa provoca. Na desforra os lados do mapa são sorteados de novo, contra o elenco como
entre duas pessoas.

**Sem ligação nenhuma ao servidor:** o "Jogar" faz o que faz hoje, uma partida no telemóvel, com
nome sorteado no telemóvel e sem emblema; a liga não mexe e o ecrã final di-lo (secção 3). O
telemóvel nunca inventa pontos nem ligas. A página só passa a isto depois de 4 segundos sem ligação:
um servidor lento a acordar ainda dá uma partida que conta.

**Servidor cheio:** não há partida. O jogador vê a mensagem que já existe ("Há demasiada gente a
jogar agora. Tenta daqui a pouco.").

## 7. O que se guarda, e onde

### No servidor: uma base de dados Firestore, no mesmo projeto Google do jogo [P]

Um registo por telemóvel que tenha jogado pelo menos uma partida do "Jogar":

| Campo | Para quê |
|---|---|
| Código do telemóvel, baralhado (SHA-256) | Reconhecer o jogador; o código original nunca é guardado |
| Alcunha, estandarte, cor, estilo de vila | Mostrar na tabela |
| Pontos, partidas contadas, vitórias | A liga |
| Dia da última partida | Apagar quem deixou de jogar |
| Últimos 10 adversários e o dia | As regras da secção 4 e 6 |

Não se guarda email, endereço de rede, localização, aparelho, nem as partidas em si. Quem não
joga há 180 dias é apagado [P]. "Sair da classificação" apaga na hora.

O elenco fica num único documento, para o servidor o ler de uma vez ao acordar.

**Quando uma conta existir** (futuro), liga-se a este mesmo registo: o identificador do registo
não depende do telemóvel para sempre, só é encontrado por ele hoje.

### No telemóvel
Nada de novo. O que hoje guarda continua. A força escondida de `src/client/skill.ts` só continua
a servir as partidas sem ligação.

### Custo
- **Firestore:** o escalão gratuito dá 1 GiB, 50 000 leituras e 20 000 escritas por dia
  ([Google, quotas](https://firebase.google.com/docs/firestore/quotas)). Uma partida gasta 2
  escritas e poucas leituras; a tabela é lida da memória do servidor e refrescada no máximo uma vez
  por minuto, e o que se lê para cada jogador (o lugar e os vizinhos) também, por muitas vezes
  que a abra, enquanto os seus pontos não mudarem. Chega para milhares de partidas por dia. Só a primeira base de dados de um projeto é
  gratuita: **antes de publicar, confirmar se o projeto `frontline-518123` já tem uma**; se tiver,
  usa-se essa com uma coleção própria.
- **Servidor:** hoje uma partida contra o computador não custa nada; passa a manter o servidor
  ligado. O gratuito do Cloud Run cobre cerca de 50 horas por mês de servidor ligado; acima disso,
  perto de 9 cêntimos de dólar por hora, haja uma partida ou trinta. Fica ainda acordado alguns
  minutos depois de sair o último jogador (`--no-cpu-throttling` em `deploy.sh`), para as partidas
  abandonadas contarem como derrota, e esse tempo também é pago. Valores da tabela da Google, a
  confirmar antes de publicar.
- **Lotação:** o servidor tem um só orçamento, em peso (`data/online.json`): uma partida de sala gasta
  1/12 (`matches`) e uma do "Jogar", desforras incluídas, 1/32 (`duels`). Uma partida nova é recusada
  como "servidor cheio" quando a soma passaria de 1: cabem **12 partidas de sala ou 32 do "Jogar"**, ou
  uma mistura (por exemplo, 6 e 16). O 12 vem da regra que já havia: todos os lugares ocupados por
  partidas de 4 têm de caber num processador com metade da velocidade deste (uma dessas partidas custa
  cerca de 3,9 ms por passo, e 13 já não cabem). O 32 vem da medição de partidas de uma pessoa contra o
  computador mais forte, num Apple M1 Pro, com outras coisas a correr: um passo são 100 ms, e com 32 a média
  fica perto de 11 ms e o pior passo entre 49 e 97 ms, mas numa de quatro medições finais chegou a 132
  (as outras três deram 59); com 40, o alvo inicial, o pior foi de 121 a 175 ms, acima dos 100 aceites.
  Com 32 a folga é pouca.

## 8. Regras de construção

- **Mensagens:** `PROTOCOL` sobe para 8 (9 depois de juntar a cura e o Grito). Novidades: a resposta ao `hi` traz a liga do jogador; o
  `go` traz a liga de cada um; no fim de uma partida que conta, uma mensagem com os pontos antes e
  depois, a liga e a razão quando não mexeram; pedir e receber a tabela (só ela traz o lugar); sair
  da classificação. Os projetos 2 e 3 podem também subir `PROTOCOL`: ao juntar os ramos fica o número
  seguinte ao maior.
- **O servidor nunca acredita no telemóvel:** pontos, liga, lugar, adversário e resultado nascem
  todos no servidor. O telemóvel só pede.
- **`server/lobby.ts` continua sem saber de rede, relógio ou base de dados:** recebe o registo do
  jogador junto com o `hi` e devolve o que há para gravar. A base de dados fica atrás de uma
  interface com duas formas: memória (testes e `npm run server`) e Firestore (publicado).
- **Base de dados em baixo não para o jogo:** joga-se, a partida não conta, e o ecrã final diz que
  os pontos não mudaram. A tabela diz que não está disponível: nunca mostra o elenco sozinho, porque
  então cada nome nela seria o computador. Uma base de dados que responde e ainda não tem pessoas é
  outro caso, e aí a tabela mostra o elenco.
- **Números** em `data/ranking.json`; **textos** em `src/client/strings.ts`.
- **Testes primeiro.** Entre eles, um que percorre todas as mensagens enviadas a um jogador numa
  partida contra o elenco e noutra contra uma pessoa, e falha se alguma tiver um campo que as
  distinga.
- **Imagens** do início, do fim de partida e da tabela em `production/qa/evidence/`.

## 9. Limites conhecidos

- **Sem contas, um telemóvel novo é um jogador novo.** Quem limpar o browser perde a liga, e quem
  quiser pode recomeçar por classificar as vezes que quiser. As regras da partida curta e do mesmo
  adversário travam o abuso mais simples (dois telemóveis a combinarem derrotas), não todo.
- **De um dia para o outro**, os pontos de quase todos os adversários do computador mudam um pouco à
  meia-noite, e os de uma pessoa que não joga ficam iguais. Quem comparar a tabela ao longo de dias tem
  uma pista de quem é real.
- **Depois de alguém sair da classificação**, o seu código baralhado continua nas listas dos últimos 10
  adversários de quem jogou com ele, até outras partidas o empurrarem para fora.
- **Alcunhas repetidas** podem aparecer na tabela; distinguem-se pelo lugar e pelo estandarte.
- **Parte da tabela é inventada.** É a decisão tomada; se um dia houver jogadores suficientes, o
  elenco pode encolher sem mudar mais nada.
- **Publicar uma versão nova** termina as partidas a decorrer, como hoje; essas não contam.
- **Sem ligação joga-se, mas não se sobe.**
- **Ao longo de muitas partidas**, os tempos de procura e o que o adversário faz com a desforra podem
  dar uma pista estatística de que é o computador. Nenhuma partida sozinha o diz.
- **O computador nunca desiste.** Um adversário que perde a vila toda de uma vez e desiste é uma
  pessoa. Mudá-lo é mexer no bot, fora deste projeto.
- **Quem sai da classificação** pode continuar a ser visto pelos outros na tabela até um minuto.
- **Firestore e Cloud Run** só foram testados contra uma imitação local: na primeira publicação há
  que confirmar que os registos se gravam, que a tabela aparece e que uma partida abandonada conta.

## 10. Fica a quem constrói

- A forma exata das mensagens novas e dos registos.
- O desenho dos seis emblemas (feitos no próprio jogo, sem imagens de fora).
- A fórmula da oscilação diária do elenco, desde que os pontos fiquem perto da força.
- A arrumação dos botões no início e no ecrã final, dentro das regras de 44 px e zonas seguras.
- Uma ferramenta simples para o dono apagar um registo abusivo da tabela.
