# Três Eras: população, chat, nomes e convites

Estado: aprovado a 2026-12-27. Completa e, onde diz o contrário, substitui
`2026-12-26-rts-mobile-pwa-design.md`.

Marcas: **[D]** decidido pelo dono do jogo; **[P]** proposta ou escolha nossa, que pode ser corrigida.


> **Mudança do dono, 2026-12-27:** as secções 3.4 e 3.5 ficam sem o teclado próprio, o "Colar" e o ecrã
> do convite. As janelas do código e da alcunha abrem no topo do ecrã, e o link entra na sala como antes.
> O manifesto também não muda.

## 1. Intenção

Jogar com pessoas reais tem de funcionar bem do convite ao fim da partida, e gastar em
economia não pode deixar ninguém sem forma de combater.

**Problemas relatados [D]**

1. Com os 50 lugares ocupados por aldeões não se treinam tropas. O Castelo também fica bloqueado:
   o menu fecha-o quando há casas para 50, mesmo com lugares livres.
2. Não há chat quando o Jogar encontra uma pessoa real.
3. Quem entra por convite fica com um nome gerado, como os do computador.
4. Não se vê o código da sala enquanto se escreve.
5. O convite devia abrir na aplicação instalada.
6. Os pássaros parecem presos ao ecrã quando se arrasta o mapa.

**Não objetivos:** texto livre no chat, contas ou nomes únicos, aplicação nativa, mudar o que
cada unidade faz, dispensar aldeões.

**Seria um falhanço:** partidas mais longas e arrastadas, telemóveis mais lentos, ou alguém não
conseguir entrar na sala de um amigo por causa dos ecrãs novos.

## 2. Abordagens

**População**

| Caminho | A favor | Contra |
|---|---|---|
| **Lugares reservados para tropas** (escolhido [D]) | Nunca se fica preso | Reequilibrar; mais unidades no ecrã |
| Dispensar aldeões | Rápido, equilíbrio igual | Só ajuda depois de preso; perde-se o que se pagou |
| Limite que cresce com as eras | Mais razão para avançar | Continua a poder encher-se tudo com aldeões |

**Chat no Jogar.** Escolhido [D]: sempre visível, e o computador não responde. A alternativa era
dizer quando o adversário é o computador. Mantém-se, assim, a regra de nada no ecrã o revelar.

**Convite no iPhone.** Os testes públicos mais recentes que encontrámos
(<https://firt.dev/notes/pwa-ios/>, outubro de 2026) dizem que um link não abre uma aplicação web
instalada. Uma aplicação nativa resolveria, mas é outro projeto. Fica copiar e colar o código.

## 3. Entrega 1: correções, nomes, convites e chat

### 3.1 Castelo e casas no máximo de população
- O bloqueio está só no menu; as regras já deixam construir. O teste tem de passar pelo menu.
- O Castelo pode construir-se sempre que as regras o permitem, mesmo no máximo.
- As casas continuam bloqueadas no menu quando já há lugar para o máximo, com "Já tens lugar para toda a gente" [P].

### 3.2 Chat no Jogar
- O botão de mensagens aparece em todas as partidas do Jogar, desforras incluídas.
- Mensagens: "Boa sorte!", "Boa jogada!", "Vou atacar-te!", "Trégua?" e "Bom jogo!". As de plano
  (ajuda, ataque, a caminho) continuam só para parceiros de equipa.
- Contra uma pessoa, o servidor entrega a mensagem aos dois. Contra o computador, a mensagem de
  quem joga aparece com o mesmo aspeto, som e intervalo entre mensagens, e não há resposta.
- Uma partida interrompida e retomada também tem o botão.
- O chat fecha quando a partida acaba, contra pessoas e contra o computador, para o comportamento
  ser igual nos dois casos [P].
- O Desafio do dia fica sem chat, porque não passa pelo Jogar [P].

### 3.3 Nome obrigatório
- Pede-se antes de Jogar, criar uma sala, entrar com código ou aceitar um convite. Sem um nome
  válido não se avança; pode voltar-se ao início. Depois de guardar, segue-se para o que se pediu.
- O campo começa vazio. As regras do nome são as atuais.
- O jogo deixa de gerar nomes para quem joga e passa a guardar que o nome foi escolhido.
- Quem já jogava é perguntado uma vez, porque não se distingue um nome gerado de um escolhido [P].
  Isto nunca interrompe uma partida ou sala a que se está a voltar: aí vale o nome guardado.
- Sem nome, o início mostra "Escolher alcunha" e o Desafio do dia usa "Tu" [P].
- O servidor deixa de inventar "Jogador123": sem nome válido recusa, e a página pede-o.

### 3.4 Código da sala
- Uma janela com quatro casas grandes em cima e, por baixo, um teclado do jogo com as 20 letras
  que os códigos usam. O teclado do telemóvel não abre.
- Botões: apagar, **Colar**, Cancelar e Entrar (ativo com quatro letras).
- Num computador, escrever no teclado físico também funciona, com Enter para entrar.
- **Colar** aceita o código ou o link inteiro. Se o telemóvel recusar o acesso, uma linha explica
  que se pode escrever o código.
- Tudo cabe em 568×320, com botões de pelo menos 44 px e fora das zonas seguras.
- A causa provável é o teclado do telemóvel tapar o campo; **ainda não foi reproduzida**. O
  primeiro passo é reproduzi-la no simulador do iPhone. A janela do nome precisa do teclado do
  telemóvel, por isso o campo fica no topo e tem de se ver enquanto se escreve, em iPhone e Android.

### 3.5 Convite
Abrir um link de convite mostra primeiro um ecrã, e só se entra na sala ao tocar:

```
        Convite para a sala  BCDF
   A tua alcunha  [______________]     (só se faltar)
            [ Entrar na sala ]
   Tens a aplicação instalada?  [ Copiar código ]
```

- "Copiar código" só aparece num navegador de telemóvel, nunca dentro da aplicação. Depois de
  copiar: "Abre o Três Eras, toca em Tenho um código e em Colar".
- **Android:** o manifesto pede que os links abram na aplicação instalada, reutilizando a janela
  aberta. Depende do navegador e das definições da pessoa; se não acontecer, vale o ecrã acima.
- Se houver uma partida a meio neste telemóvel, só se dá por perdida ao tocar em "Entrar na
  sala". Um "Agora não" volta a ela.
- Uma sala que já fechou reabre com o mesmo código ao entrar pelo link, como hoje, e também ao
  usar **Colar**. Um código escrito à mão continua a dar "Essa sala não existe", para um engano
  não criar uma sala vazia [P].

### 3.6 Pequenas correções
- **Pássaros:** cada bando atravessa o sítio do mapa que se via quando começou. Arrastar o mapa
  deixa-o para trás.
- **Botão da era:** na última era deixa de ficar dourado, e o texto cabe numa linha com o botão
  de mensagens presente, a 568, 667 e 844 px de largura.
- **Servidor:** no máximo 20 ligações por endereço [P], folgado para uma escola ou rede móvel
  partilhada, e só se aceitam páginas do próprio jogo. O número fica nos dados. O endereço é o que o Google
  Cloud encaminha, não o da ligação direta, que seria igual para todos.

## 4. Entrega 2: população

### 4.1 Regras
- Máximo **80** por jogador, dos quais no máximo **40 aldeões** [P]. Ficam sempre pelo menos 40
  lugares que só tropas podem ocupar [D, na ideia; P, nos números].
- Contam os aldeões vivos e os que estão em fila. Quando um morre, abre-se o lugar.
- As casas continuam a ser precisas: Centro da Vila 10, casa 5, Castelo 10.
- Aríetes e catapultas continuam a ocupar 3 lugares.
- Ao chegar aos 40, treinar aldeão é recusado com "Já tens todos os aldeões. Treina tropas."
- O menu de aldeões mostra "Aldeões 32/40"; o contador do topo mostra o total.
- O computador segue as mesmas regras e aproveita os lugares novos.

### 4.2 Afinação
Os números de 4.1 são o ponto de partida. Quem constrói pode mudar a população dada pelas casas,
todo o comportamento do computador e o máximo de aldeões entre 35 e 40, mantendo 40 lugares ou
mais para tropas. Custos, tempos e força de unidades e edifícios não mudam [P]. Fica bem quando:
- `npm run sim` passa com todos os limites atuais, entre eles: duração mediana entre 8 e 12 minutos, nenhum plano
  acima de 60%, civilizações entre 42% e 58%, e todas as partidas acabam;
- com quatro jogadores no máximo (320 unidades na partida) e a vista normal sobre uma batalha de
  dois exércitos de 40, cada imagem fica em 250 desenhos e 300 mil triângulos ou menos [P]. As 320
  unidades juntas no ecrã não contam para este limite, mas o jogo não pode bloquear;
- o servidor aguenta as 12 partidas simultâneas previstas.

Se não couber, otimiza-se primeiro. Se ainda assim não couber, os números voltam ao dono do jogo;
não se afrouxam os limites dos testes.

### 4.3 Compatibilidade
As regras mudam, por isso a versão do protocolo sobe, e uma página antiga é convidada a
atualizar. Uma partida guardada com as regras antigas não se retoma nem conta como derrota.

A entrega 1 também pode subir a versão do protocolo, mas não muda as regras: separa-se a versão das
regras da do protocolo, para não se perderem partidas guardadas sem necessidade [P].

## 5. Restrições
- As do `CLAUDE.md` do jogo: regras puras e deterministas, servidor que não confia na página,
  números em `data/`, textos em português europeu em `strings.ts`, testes primeiro.
- As duas entregas são independentes e podem publicar-se em separado. Publicar termina as
  partidas em curso, por isso só se faz com autorização do dono.
- Cada entrega atualiza o desenho original nas partes que substitui.

## 6. Como se confirma
- Testes automáticos: limite de aldeões com filas e mortes; Castelo no máximo; mensagens entre
  duas pessoas no Jogar e contra o computador; nome em cada entrada; convite; colar código e link;
  limite por endereço; bando parado em relação ao mapa.
- Imagens em `production/qa/evidence/`: janela do código, nome com teclado aberto, ecrã do
  convite, chat no Jogar, botão da última era, menu de aldeões, partida com 320 unidades.
- Num iPhone e num Android reais, pelo dono do jogo: abrir um convite com a aplicação instalada,
  copiar e colar o código. O simulador não prova este passo.

## 7. Fica ao critério de quem constrói
Organização do código, aspeto exato das janelas dentro do estilo atual, textos menores e ordem
das tarefas dentro de cada entrega.
