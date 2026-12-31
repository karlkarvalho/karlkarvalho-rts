// Every word the player reads, in European Portuguese.

import type { Plan } from '../bot/bot';
import type { RealmId } from './realm';
import { kindFor } from '../sim/civs';
import type { League, Saying, Why } from '../net/protocol';
import type { ChallengeId } from './challenges';
import type { Lesson } from './guide';
import type { BuildingKind, Civ, Cost, Reason, Resource, UnitKind, Upgrade } from '../sim/types';

/** What a building is for; one that trains names the player's own soldiers instead. */
const USE = {
    townCenter: 'Aldeões e eras', house: '+5 população', farm: 'Comida sem fim', warehouse: 'Entrega perto e trocas por ouro', barracks: '', range: '',
    stable: '', smith: 'Melhora tropas', tower: 'Defende', workshop: 'Cerco', castle: 'Defende, +10 população',
  } satisfies Record<BuildingKind, string>;
const TRAINS: Partial<Record<BuildingKind, UnitKind>> = { barracks: 'spearman', range: 'archer', stable: 'knight' };
const days = (n: number): string => n === 1 ? '1 dia' : `${n} dias seguidos`;
/** The names and lines of the game. */
export const T = {
  title: 'Três Eras',
  resources: { food: 'Comida', wood: 'Madeira', gold: 'Ouro' } satisfies Record<Resource, string>,
  population: 'População',
  ages: ['Aldeia', 'Feudal', 'Castelos'],
  ageOf: ['Era da Aldeia', 'Era Feudal', 'Era dos Castelos'],
  advanceTo: ['', 'Avançar para a era Feudal', 'Avançar para a era dos Castelos'],
  advancing: ['', 'A avançar para a era Feudal', 'A avançar para a era dos Castelos'],
  lastAge: 'Era dos Castelos', ageNeeds: (next: number, n: number): string => next === 1 ? 'Falta um Quartel' : `Requer ${n} feudais`, ageIn: (s: number): string => `${T.lack(s)} ${s} s`, lack: (n: number): string => n === 1 ? 'Falta' : 'Faltam',
  build: 'Construir', villagers: 'Aldeões', train: 'Treinar', attack: 'Atacar', everyone: 'Todos', retreat: 'Recuar', cry: 'Grito', cryIn: (s: number): string => `Grito, ${s} s`, /** What the war cry gives, from shares such as 0.25. */ cryGains: (damage: number, speed: number): string[] => [`+${Math.round(damage * 100)}% dano`, `+${Math.round(speed * 100)}% velocidade`],
  close: 'Fechar', placeHere: 'Construir aqui', dontPlace: 'Não construir', drag: 'Arrasta para o lugar certo', badPlace: 'Aqui não cabe',
  deselect: 'Largar a seleção', minimap: 'Mini-mapa', menu: 'Menu', points: 'Pontos',
  buildings: {
    townCenter: 'Centro da Vila', house: 'Casa', farm: 'Quinta', warehouse: 'Armazém', barracks: 'Quartel', range: 'Campo de tiro',
    stable: 'Estábulo', smith: 'Ferreiro', tower: 'Torre', workshop: 'Oficina de cerco', castle: 'Castelo',
  } satisfies Record<BuildingKind, string>,
  buildingUse: (k: BuildingKind, civ: Civ | null): string => { const role = TRAINS[k]; return role ? T.troops[kindFor(civ, role)] : USE[k]; },
  units: { villager: 'Aldeão', spearman: 'Lanceiro', archer: 'Arqueiro', knight: 'Cavaleiro', ram: 'Aríete', catapult: 'Catapulta', crossbow: 'Besteiro', berserker: 'Berserker', paladin: 'Paladino', horseArcher: 'Arqueiro montado' } satisfies Record<UnitKind, string>,
  troops: { villager: 'Aldeões', spearman: 'Lanceiros', archer: 'Arqueiros', knight: 'Cavaleiros', ram: 'Aríetes', catapult: 'Catapultas', crossbow: 'Besteiros', berserker: 'Berserkers', paladin: 'Paladinos', horseArcher: 'Arqueiros montados' } satisfies Record<UnitKind, string>,
  beats: { villager: 'Recolhe e constrói', spearman: 'Vence cavaleiros', archer: 'Vence lanceiros', knight: 'Vence arqueiros', ram: 'Derruba edifícios', catapult: 'Vence grupos e edifícios', crossbow: 'Vence lanceiros', berserker: 'Vence cavaleiros', paladin: 'Vence arqueiros', horseArcher: 'Vence lanceiros' } satisfies Record<UnitKind, string>,
  civ: 'Civilização', chooseCiv: 'Escolhe a tua civilização', civs: { lusos: 'Lusos', norse: 'Nórdicos', franks: 'Francos', moors: 'Mouros' } satisfies Record<Civ, string>,
  civGift: { lusos: 'Recolhem mais 10% de madeira', norse: 'Treinam tropas 15% mais depressa', franks: 'Recolhem mais 10% de comida', moors: 'Recolhem mais 15% de ouro' } satisfies Record<Civ, string>,
  civUnit: { lusos: 'Dispara mais longe e com mais força', norse: 'Mais rápido e forte do que o lanceiro', franks: 'Aguenta mais do que o cavaleiro', moors: 'Dispara a cavalo e foge depressa' } satisfies Record<Civ, string>,
  upgrades: { attack: 'Armas afiadas', health: 'Armaduras', gather1: 'Ferramentas', gather2: 'Ferramentas de aço' } satisfies Record<Upgrade, string>,
  upgradeUse: { attack: '+20% dano', health: '+20% vida', gather1: '+20% recolha', gather2: '+20% recolha' } satisfies Record<Upgrade, string>,
  popMax: 'Chegaste ao máximo de população', villagersMax: 'Já tens todos os aldeões. Treina tropas.', housed: 'Já tens lugar para toda a gente', crewFull: 'Já lá estão aldeões que cheguem', waitAge: 'à espera da nova era',
  trade: { food: 'Trocar comida', wood: 'Trocar madeira', gives: (gold: number): string => `Recebes ${gold} de ouro`, hint: 'O ouro acabou. Troca comida ou madeira por ouro no Armazém.' },
  done: 'Feito', underway: 'Em curso',
  priority: { title: 'Quantos aldeões apanham cada coisa', balanced: 'Equilibrado', food: 'Comida', wood: 'Madeira', gold: 'Ouro', more: (what: string): string => `Mais um aldeão: ${what}`, less: (what: string): string => `Menos um aldeão: ${what}`, now: (n: number): string => `agora ${n}` },
  repair: 'Reparar', cancelBuild: 'Cancelar obra', building: 'Em construção', queue: 'Em treino',
  needFarms: 'Falta comida por perto: constrói quintas', needGold: 'Sem ouro por perto: constrói um Armazém junto a uma mina',
  underAttack: 'Estás a ser atacado',
  toBattle: 'Ao ataque!', goingHome: 'A recuar para a base', warCry: 'Grito de guerra!', built: (b: string): string => `${b}: pronto`,
  newAge: (mine: boolean, age: string, foe: string): string => mine ? `Chegaste à ${age}` : `${foe} chegou à ${age}`,
  relic: (mine: boolean, foe: string): string => mine ? 'A relíquia é tua: +1 ouro por segundo' : `${foe} tomou a relíquia`,
  fortune: {
    cart: { name: 'Caravana de ouro', begins: 'Uma caravana de ouro atravessa o mapa. Leva lá tropas.' }, chest: { name: 'Arcas de ouro', begins: 'Apareceram arcas de ouro no mapa. Leva lá tropas.' }, blessing: { name: 'Relíquia abençoada', begins: 'Durante 1 minuto, a relíquia vale o dobro.' },
    taken: (mine: boolean, foe: string, what: 'cart' | 'chest', gold: number, points: number): string => mine ? `${what === 'cart' ? 'A caravana é tua' : 'A arca é tua'}: +${gold} de ouro, +${points} pontos` : `${foe} ficou com uma ${what === 'cart' ? 'caravana' : 'arca'} de ouro`,
  },
  daily: 'Desafio do dia', dailyState: (met: boolean, run: number): string => met ? `Cumprido, ${run} ${run === 1 ? 'dia' : 'dias'}` : run ? days(run) : 'Novo todos os dias', dailyDate: (d: Date): string => d.toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' }),
  dailyRules: 'Hoje, todos os jogadores enfrentam este comandante do jogo, no mesmo mapa.', dailyLevel: 'Dificuldade', dailyLevels: ['Muito fácil', 'Fácil', 'Média', 'Difícil', 'Muito difícil', 'Extrema'],
  dailyFoe: { lusos: 'Comandante dos Lusos', norse: 'Comandante dos Nórdicos', franks: 'Comandante dos Francos', moors: 'Comandante dos Mouros' } satisfies Record<Civ, string>, dailyWay: { rush: 'Ataca cedo e sem descanso', fastCastle: 'Corre para a Era dos Castelos', boom: 'Enriquece primeiro, ataca em força' } satisfies Record<Plan, string>, dailyCiv: 'Jogas com', dailyRun: 'Dias seguidos', dailyBest: 'O teu melhor hoje', dailyGo: 'Começar', dailyAgain: 'Tentar outra vez', dailyMet: 'Desafio cumprido', dailyMissed: 'Desafio por cumprir', dailyRunNow: (n: number): string => `${days(n)} a cumprir o desafio`,
  dailyShare: (date: string, met: boolean, goal: string, run: number, points: number): string => `Três Eras, desafio de ${date}: ${goal}. ${met ? `Cumpri! ${run > 1 ? `Vou em ${days(run)}. ` : ''}` : 'Ainda não consegui. '}Fiz ${points.toLocaleString('pt-PT')} pontos. E tu?`,
  play: 'Jogar', friends: 'Partida com amigos', haveCode: 'Tenho um código', nickname: 'A tua alcunha', pickName: 'Escolher alcunha', change: 'Mudar', save: 'Guardar', badName: 'Escolhe outra alcunha', loading: 'A preparar o campo de batalha',
  searching: 'À procura de adversário', found: 'Adversário encontrado', cancel: 'Cancelar', versus: 'contra',
  tagline: 'Recolhe, constrói, conquista.',
  rotate: 'Roda o telemóvel', rotateWhy: 'O jogo joga-se com o telemóvel deitado',
  resume: 'Continuar', resign: 'Desistir', resignSure: 'Desistir da partida?', resignWhy: { two: 'A tua vila cai e o adversário ganha.', partner: 'O computador fica com a tua vila e o teu parceiro continua.', many: 'A tua vila cai e os outros continuam.' }, keepPlaying: 'Continuar a jogar',
  sound: 'Som', soundOn: 'Som ligado', soundOff: 'Som desligado', musicOn: 'Música ligada', musicOff: 'Música desligada', vibrationOn: 'Vibração ligada', vibrationOff: 'Vibração desligada',
  victory: 'Vitória', defeat: 'Derrota', draw: 'Empate',
  ending: {
    conquest: { won: 'O Centro da Vila adversário caiu', lost: 'O teu Centro da Vila caiu' },
    resign: { won: 'O adversário desistiu', lost: 'Desististe da partida' },
  },
  drawWhy: 'Ninguém ficou à frente',
  you: 'Tu', summary: 'Resumo da partida', lasted: (t: string): string => `Durou ${t}`,
  figures: { total: 'Pontos', gathered: 'Recursos recolhidos', villagers: 'Aldeões treinados', soldiers: 'Tropas treinadas', defeated: 'Inimigos derrotados', lost: 'Unidades perdidas', built: 'Edifícios construídos', razed: 'Edifícios destruídos' },
  makeCard: 'Cartão para partilhar', makeCardShort: 'Cartão', card: { won: 'Vitória', wonMany: 'Vitória da equipa', lost: 'Derrota', gathered: 'recursos', defeated: 'inimigos', length: 'duração' },
  share: 'Partilhar', download: 'Descarregar', making: 'A desenhar o cartão', cardFailed: 'Não foi possível criar o cartão. Tenta outra vez.', cardAlt: 'Cartão da partida, com o vencedor e os derrotados',
  leagueOffline: 'Sem ligação: os teus pontos de liga não mudaram',
  tableYou: 'Tu', tableLoading: 'A carregar…', tableDown: 'A classificação não está disponível agora. Tenta outra vez mais tarde.', tableOffline: 'Sem ligação. A classificação aparece quando voltares a ter internet.',
  leaveTable: 'Sair da classificação', leaveSure: 'Apagar os teus pontos de liga? Voltas a começar por classificar.', leaveYes: 'Apagar', leaveDone: 'Saíste da classificação', leaveFailed: 'Não conseguimos confirmar a saída da classificação. Vê se os teus pontos ainda lá estão e, se for preciso, tenta outra vez.',
  table: 'Classificação', leagues: { iron: 'Ferro', bronze: 'Bronze', silver: 'Prata', gold: 'Ouro', diamond: 'Diamante', legend: 'Lenda' } satisfies Record<League, string>,
  unplaced: (n: number): string => n === 1 ? 'Por classificar: falta 1 partida' : `Por classificar: faltam ${n} partidas`, leaguePoints: (n: number): string => `${n.toLocaleString('pt-PT')} pontos`, toLeague: (n: number, league: string): string => `faltam ${n.toLocaleString('pt-PT')} para ${league}`, leagueUp: (league: string): string => `Subiste a ${league}!`, leagueDown: (league: string): string => `Desceste a ${league}`,
  leagueWhy: { short: 'Partida curta de mais: os pontos não mudaram', same: 'Já jogaram três vezes hoje: os pontos não mudaram', away: 'Estavas fora quando acabou: os pontos não mudaram', off: 'Não foi possível guardar: os pontos não mudaram' } satisfies Record<Why, string>,
  account: {
    way: 'Guardar o meu progresso', mine: 'A tua conta', google: 'Continuar com o Google', or: 'ou', email: 'Email', password: 'Palavra-passe', enter: 'Entrar', create: 'Criar conta', working: 'Um momento…',
    forgot: 'Esqueci-me da palavra-passe', sent: 'Se esse email tiver conta, vai receber uma mensagem',
    wrong: 'Email ou palavra-passe errados', taken: 'Esse email já tem conta: toca em Entrar', weak: 'Escolhe uma palavra-passe mais comprida', badEmail: 'Esse email não parece certo', offline: 'Sem ligação. Tenta outra vez.', often: 'Demasiadas tentativas. Espera um pouco.',
    closed: 'A janela do Google fechou-se antes do fim', blocked: 'O Google não abriu aqui. Entra com email e palavra-passe.', other: 'Não foi possível entrar. Tenta outra vez.',
    leave: 'Sair da conta', unsent: 'Há progresso que ainda não foi guardado. Se saíres agora, perde-se.', leaveYes: 'Sair mesmo assim',
    erase: 'Apagar conta', eraseSure: 'Apagar a conta, o progresso e os pontos de liga? Não se pode desfazer.', eraseAgain: 'Para confirmar, entra outra vez com o Google.', erasePassword: 'Para confirmar, escreve a tua palavra-passe.', eraseFailed: 'Não conseguimos apagar a conta. Tenta outra vez.', erased: 'A tua conta foi apagada',
    whose: 'Este telemóvel tem progresso de outra conta', only: 'Usar só o da conta', both: 'Juntar os dois', guest: 'Com conta, esta partida contava para a liga',
  },
  again: 'Jogar outra vez', home: 'Início',
  lessons: {
    villager: 'Toca em Aldeões e treina mais um. São eles que apanham comida, madeira e ouro.', house: 'Toca em Construir e faz uma Casa. Sem casas não cabe mais gente.', barracks: 'Agora constrói um Quartel. É ele que treina soldados e abre a era Feudal.',
    spearmen: (civ: Civ | null): string => `Quando o Quartel estiver pronto, toca em Treinar e pede 3 ${T.troops[kindFor(civ, 'spearman')]}.`, feudal: 'Junta 300 de comida e toca em Era Feudal, em cima. Ganhas tropas e edifícios novos.',
    relic: 'Toca em Todos e depois na taça dourada, a meio do mapa. Dá ouro e pontos a quem a segurar.', attack: 'Tens tropas? Toca em Atacar. Derruba o Centro da Vila adversário e ganhas.',
    cry: 'O Grito dá 8 segundos de força e velocidade às tuas tropas. Escolhe bem o momento: demora um minuto a voltar.',
  } satisfies Record<Lesson, string | ((civ: Civ | null) => string)>, lessonOf: (n: number, all: number): string => `Passo ${n} de ${all}`, skip: 'Saltar', skipGuide: 'Saltar a explicação',
  rematch: { open: 'Desforra', asked: (n: string): string => `À espera de ${n}`, wanted: 'Aceitar desforra', wants: (n: string): string => `${n} quer a desforra`, gone: (n: string): string => `${n} saiu` }, another: 'Outro adversário',
  realms: { camp: 'Acampamento', hamlet: 'Aldeia', town: 'Vila', stronghold: 'Fortaleza', city: 'Cidade', county: 'Condado', duchy: 'Ducado', kingdom: 'Reino', empire: 'Império' } satisfies Record<RealmId, string>, realmNext: (name: string, level: number): string => `${name} no nível ${level}`, realmNow: (name: string): string => `O teu povo cresceu: ${name}`,
  profile: 'Perfil', level: (n: number): string => `Nível ${n}`, xp: (n: number): string => `+${n} de experiência`, toNext: (n: number): string => `Faltam ${n} para o próximo nível`,
  record: { played: 'Partidas', won: 'Vitórias', best: 'Melhor pontuação', fastest: 'Vitória mais rápida', run: 'Vitórias seguidas', challenges: 'Desafios cumpridos' }, newRecord: { best: 'Novo recorde de pontos', fastest: 'A tua vitória mais rápida' },
  parts: { color: 'Cor', flag: 'Bandeira', town: 'Vila' }, opensAt: (n: number): string => `Abre no nível ${n}`, opened: 'Desbloqueaste',
  looks: {
    color: { seat: 'Cor do lugar', purple: 'Roxo', teal: 'Turquesa', pink: 'Rosa', orange: 'Laranja' }, flag: { plain: 'Lisa', cross: 'Cruz', stripes: 'Riscas', checks: 'Xadrez', sun: 'Sol' },
    town: { timber: 'Madeira', limestone: 'Calcário', clay: 'Barro', north: 'Ardósia', gilded: 'Dourada' },
  } as Record<'color' | 'flag' | 'town', Record<string, string>>, lookNote: 'Só muda o aspeto. Ninguém joga com vantagem.',
  challengesTitle: 'Desafios desta partida', challengesTab: (n: number, of: number): string => `${of > 1 ? 'Desafios' : 'Desafio'} ${n}/${of}`, met: (t: string): string => `Desafio cumprido: ${t}`,
  challenge: {
    villagers: n => `Treina ${n} aldeões`, gathered: n => `Recolhe ${n.toLocaleString('pt-PT')} recursos`, built: n => `Constrói ${n} edifícios`, castle: () => 'Constrói um Castelo', soldiers: n => `Treina ${n} tropas`, defeated: n => `Derrota ${n} inimigos`, razed: n => `Destrói ${n} edifícios inimigos`,
    hold: n => `Segura a relíquia ${n / 60} minutos`, relicBy: (_, by) => `Toma a relíquia nos primeiros ${by / 60} minutos`, feudalBy: (_, by) => `Chega à era Feudal nos primeiros ${by / 60} minutos`, castleBy: (_, by) => `Chega à era dos Castelos nos primeiros ${by / 60} minutos`, winBy: (_, by) => `Ganha em menos de ${by / 60} minutos`,
  } satisfies Record<ChallengeId, (n: number, by: number) => string>,
  messages: 'Mensagens', say: { help: 'Ajuda!', attack: 'Ataca aqui!', coming: 'Vou a caminho', luck: 'Boa sorte!', nice: 'Boa jogada!', warn: 'Vou atacar‑te!', truce: 'Trégua?', game: 'Bom jogo!', happy: 'Contente', laugh: 'A rir', wow: 'Espantado', sad: 'Triste', angry: 'Zangado', cool: 'Confiante', scared: 'Assustado', clap: 'Aplauso' } satisfies Record<Saying, string>,
  room: 'Sala', roomCode: 'Código da sala', shareLink: 'Partilhar link', copyLink: 'Copiar link', inviteText: (code: string): string => `Joga Três Eras comigo! Abre o link e entras logo na sala (código ${code}).`, copied: 'Link copiado, já o podes colar', notCopied: (code: string): string => `Não deu para copiar. Diz-lhes o código: ${code}`,
  free: 'Todos contra todos', teams: 'Equipas', team: ['Equipa 1', 'Equipa 2'],
  ready: 'Pronto', notReady: 'Ainda não', isReady: 'Pronto', isNot: 'A preparar-se', isAway: 'Sem ligação', host: 'Anfitrião', freeSeat: 'Lugar livre', addBot: 'Juntar computador', removeBot: 'Tirar computador', removeAway: 'Libertar o lugar', swap: 'Trocar de equipa',
  startsIn: (n: number): string => `Começa em ${n}`, waitFriends: 'Quem abrir o link entra logo nesta sala', waitReady: 'Começa quando todos estiverem prontos', stillPlaying: 'A partida ainda decorre. Espera aqui pela próxima.', leave: 'Sair',
  enterCode: 'Escreve o código da sala', join: 'Entrar', connecting: 'A ligar', reconnecting: 'Sem ligação. A tentar outra vez…', waitOthers: 'À espera dos outros jogadores', backToRoom: 'Voltar à sala',
  sorry: {
    unknown: 'Essa sala não existe ou já fechou. Confirma o código.', full: 'A sala está cheia: já são quatro.', playing: 'Essa sala está a meio de uma partida. Tenta daqui a pouco.',
    busy: 'Há demasiada gente a jogar agora. Tenta daqui a pouco.', version: 'Há uma versão nova do jogo. Fecha-o e volta a abrir.', offline: 'Não foi possível ligar. Verifica a internet e tenta outra vez.', lost: 'A partida ou a sala já não existe.', ended: 'A partida acabou enquanto estavas sem ligação.', moved: 'Abriste o jogo noutro sítio. Só dá para jogar num de cada vez.', name: 'Escolhe uma alcunha para jogares com outras pessoas.',
  },
  fallen: 'A tua vila caiu', fallenWhy: 'Os outros continuam. Queres ver como acaba?', watch: 'Ficar a ver', watching: 'Estás a assistir', ok: 'Está bem', place: 'Jogador',
  loadFailed: 'Não foi possível carregar o jogo. Verifica a ligação e tenta outra vez.', retry: 'Tentar outra vez',
};

const AMOUNT: Record<Resource, string> = { food: 'comida', wood: 'madeira', gold: 'ouro' };

/** What is still missing to pay a price: "Faltam 30 de madeira". */
export function missing(cost: Cost, have: Record<Resource, number>): string {
  const short = (Object.keys(cost) as Resource[]).map(r => [Math.ceil((cost[r] ?? 0) - have[r]), r] as const).filter(([n]) => n > 0);
  return short.length ? `${short[0][0] === 1 && short.length === 1 ? 'Falta' : 'Faltam'} ${short.map(([n, r]) => `${n} de ${AMOUNT[r]}`).join(' e ')}` : '';
}

/** Why something cannot be done now, in the player's words. */
export function why(reason: Reason, o: { cost?: Cost; have?: Record<Resource, number>; age?: number; needs?: string } = {}): string {
  switch (reason) {
    case 'resources': return missing(o.cost ?? {}, o.have ?? { food: 0, wood: 0, gold: 0 });
    case 'age': return T.ageOf[o.age ?? 1];
    case 'requirement': return o.needs ? `Precisas de ${o.needs}` : 'Ainda não podes';
    case 'population': return 'Faltam casas';
    case 'villagers': return T.villagersMax;
    case 'queueFull': return 'Fila cheia';
    case 'blocked': return T.badPlace;
    case 'limit': return 'Já tens o máximo';
    case 'alreadyDone': return T.done;
    case 'notVisible': return 'Já não se vê';
    case 'notReady': return 'Ainda a recarregar';
    case 'gameOver': return 'A partida acabou';
    default: return 'Não é possível';
  }
}
