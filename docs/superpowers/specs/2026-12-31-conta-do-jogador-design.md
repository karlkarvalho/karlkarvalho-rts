# Três Eras: conta do jogador

Estado: **por aprovar com o plano** · 2026-12-31. Completa `2026-12-27-classificacao-ligas-design.md`, que
deixava as contas para depois.

Marcas: **[D]** decidido pelo dono do jogo; **[P]** proposta nossa, que pode ser corrigida.

## 1. Intenção

Uma conta simples e gratuita, que guarde também o resto do que o jogo sabe do jogador [D]. Lemos nisto dois
fins [P]: ninguém perder o progresso ao trocar de telemóvel ou limpar o browser, e a liga passar a ficar
guardada, o que a configuração de publicação atual ainda não faz.

**Com quê** [D]: Firebase Authentication e Firestore, no projeto `treseras`, no plano gratuito Spark. O jogo
continua a correr no Cloud Run do projeto `frontline-518123`: o Spark não corre servidores.

**Não objetivos:** entrar com Apple ou por código no email; amigos; pagamentos; mudar regras do jogo ou a
fórmula da liga.

**Seria um falhanço, mesmo funcionando**
- Ser preciso conta, ou mais um toque, para jogar.
- Uma falha do Firebase impedir alguém de jogar, ou tirá-lo de uma partida.
- Alguma coisa mostrar que o adversário é o computador.
- Um telemóvel alterado conseguir mudar os pontos da liga.
- Perder-se o progresso que já está num telemóvel.

## 2. Abordagens

| Caminho | A favor | Contra |
|---|---|---|
| **Firebase para entrar, Firestore para guardar, só o servidor lhe toca** (escolhido) | Gratuito; sem domínio próprio; o código do Firestore já existe e ordena a tabela; a sessão não acaba ao fim de uma semana | Dois projetos Google, com uma permissão a ligar um ao outro |
| O telemóvel escreve diretamente no Firestore | Menos código no servidor | Regras de segurança a manter, e duas portas para os mesmos dados |
| Clerk | Entrar por código no email | Exige domínio, sessão de 7 dias, não ordena a tabela. Posto de lado [D] |

## 3. Limites do Spark

Lidos nas páginas do Firebase a 2026-12-31.

| Limite | Consequência |
|---|---|
| 50 000 utilizadores ativos por mês | Chega |
| Firestore: 1 GiB, 50 000 leituras e 20 000 escritas por dia | Chega para milhares de partidas por dia. Se acabar, joga-se sem contar pontos até ao dia seguinte |
| **5 emails por dia** para entrar por link | Não serve: entra-se com **Google** ou com **email e palavra-passe** [P] |
| 150 emails por dia para repor a palavra-passe | Chega |

## 4. O que o jogador vê

**Sem conta**, tudo se joga como hoje. No perfil há um botão "Guardar o meu progresso". No botão da liga
lê-se "Classificação", e a tabela continua a poder ver-se. No fim de uma partida do "Jogar", uma linha:
"Com conta, esta partida contava para a liga".

**A janela da conta:**

```
  Guardar o meu progresso                    [x]
  [ G  Continuar com o Google ]
  ───────────────── ou ─────────────────
  Email          [                      ]
  Palavra-passe  [                      ]
  [ Entrar ]   [ Criar conta ]
  Esqueci-me da palavra-passe
```

A alcunha é a do jogo, nunca o email, e ninguém mais vê o email. Erros com frase própria: email ou
palavra-passe errados, email já usado, palavra-passe fraca, sem ligação, demasiadas tentativas, janela do
Google fechada ou bloqueada. A janela só abre no início, fora de partidas, salas e procura.

**Com conta**, o perfil mostra o email, "Sair da conta" e "Apagar conta". "Sair da classificação" só aparece
com conta, e apaga só a liga.

- **Sair da conta:** envia o que falta e o telemóvel fica como novo. Se não conseguir enviar, avisa antes.
- **Apagar conta:** pede de novo a palavra-passe ou o Google, apaga os dados no servidor e depois a conta. O
  telemóvel fica como novo.
- A sessão mantém-se até o jogador sair.

## 5. Juntar o progresso

O telemóvel manda o que tem; o servidor junta e devolve o resultado, que passa a ser o de ambos. Acontece ao
entrar, ao abrir o jogo com conta e no fim de cada partida.

- **Conta nova:** fica com tudo o que está no telemóvel.
- **Conta que já tem progresso:** de cada número fica o maior (no tempo mais rápido, o menor). No desafio do
  dia vale o registo mais recente. Aspeto da vila, civilização, alcunha, série atual de vitórias e força dos
  adversários são os da conta.
- **Mais tarde, no mesmo telemóvel:** nestes últimos ganha o telemóvel se tiver mudanças por enviar.
- **Telemóvel com progresso de outra conta:** pergunta-se, com "Usar só o da conta" à frente de "Juntar os
  dois". Nada se apaga nem se junta sem resposta [P].
- Dois telemóveis usados ao mesmo tempo sem rede podem perder parte da experiência de um deles: fica o
  maior, não a soma.

O progresso vem do telemóvel e pode ser falseado, como hoje: só abre aspetos da vila. **Os pontos da liga
nunca vêm do telemóvel.** Ficam só no telemóvel: som, música, vibração, dicas vistas e a partida a meio.

## 6. Quem é quem no servidor

- O `hi` leva um passe do Firebase. O servidor confere-o com as chaves públicas da Google.
- O telemóvel continua a ter o seu código secreto, e é ele que o devolve à partida. **Se o passe falhar numa
  religação, a pessoa continua a ser quem era.** Só um `hi` sem passe nenhum quer dizer "sem conta".
- Uma conta só está num telemóvel de cada vez: ao entrar noutro, o primeiro recebe o `moved` de hoje, e a
  sala ou partida passa para o novo.
- Na base de dados, o jogador é conhecido por um código baralhado (SHA-256) do identificador da conta.
- **Sem conta**, a pessoa vale 1000 pontos para o adversário, e a partida não lhe conta a ela. Hoje, contra
  alguém cujo registo não se leu, um do elenco não mexe nos pontos e uma pessoa mexe. Quem visse a tabela
  antes e depois saberia qual era qual. Passam a mexer os dois da mesma maneira.
- **Força do adversário sem conta:** o telemóvel diz a força que calculou (0 a 5) e o servidor usa-a só para
  escolher um do elenco. Passam a mexê-la todas as partidas do "Jogar", e não só as jogadas sem servidor.

## 7. O que se guarda, e onde

No Firestore de `treseras`. As regras fecham-no a todos os telemóveis: só o servidor lê e escreve.

| Coleção | Conteúdo |
|---|---|
| `ligas` | Como hoje, um registo por conta: alcunha, aspeto, pontos, partidas, vitórias, dia, últimos adversários |
| `ligas-elenco` | Como hoje: os adversários do computador e os pontos deles |
| `contas` | Um registo por conta: o progresso, e o dia da última mudança |

**180 dias sem jogar:** apaga-se o registo em `ligas`, como hoje. A conta e o progresso ficam [P].

**Dados pessoais:** o Firebase guarda o email e, por si, dados de uso como o endereço de rede. O desenho da
liga proibia-o; com conta é inevitável. O nosso servidor não guarda o email nem o escreve nos registos. O
README passa a dizê-lo.

## 8. Quando algo falha

- **Firestore ou Firebase em baixo:** joga-se; as partidas não contam; o progresso fica no telemóvel e
  segue na próxima vez.
- **Último jogador a sair a meio de uma partida:** o servidor gratuito para de trabalhar sem ninguém ligado,
  e essa derrota pode perder-se. Aceita-se, para não pagar tempo parado [P]: `deploy.sh` mantém
  `--cpu-throttling`.
- **Google no jogo instalado no iPhone:** não há garantia escrita de que a janela do Google abra. Experimenta-se
  na publicação; email e palavra-passe funcionam sempre.
- **Sem projeto configurado, ou aberto de um ficheiro:** não há botões de conta.
