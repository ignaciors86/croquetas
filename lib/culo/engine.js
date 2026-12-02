// Motor de "El Culo" (variante española habitual). Funciones puras sobre un
// objeto de estado serializable (se guarda tal cual en la base de datos).
//
// Reglas implementadas:
//  - Baraja española de 40 cartas, se reparte entera entre 4 jugadores.
//  - Orden de menor a mayor: 3 4 5 6 7 sota caballo rey as 2.
//  - Se juegan sueltas, parejas, tríos o cuatros del mismo número. Para seguir
//    hay que echar el mismo número de cartas y de valor igual o superior.
//    Igualar el valor = "salto": el siguiente jugador pierde el turno.
//  - Se puede pasar (y volver a entrar en la misma baza). Cuando todos los
//    demás pasan, quien echó la última jugada limpia la mesa y sale.
//  - Primera mano: sale quien tenga el 3 de oros. Siguientes: sale el Culo.
//  - Puestos por orden de salida: Presi, Vice, Viceculo, Culo.
//  - Intercambio al empezar cada mano (desde la 2ª): el Culo da sus 2 mejores
//    cartas al Presi y el Presi le devuelve 2 a su elección; el Viceculo da su
//    mejor carta al Vice y el Vice le devuelve 1.

export const SUITS = ['espadas', 'copas', 'oros', 'bastos'];
export const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];
export const RANK_ORDER = [3, 4, 5, 6, 7, 10, 11, 12, 1, 2]; // de menor a mayor
export const ROLE_LABELS = {
  presi: 'Presi',
  vice: 'Vicepresi',
  neutro: 'Neutral',
  viceculo: 'Viceculo',
  culo: 'Culo',
};
// Se reparte la baraja entera (regla oficial): con 4 jugadores son 10 cartas,
// con 5 son 8 y con 6, 6-7. Por defecto 5 para manos más manejables.
export const MIN_SEATS = 4;
export const MAX_SEATS = 6;
export const DEFAULT_SEATS = 5;
export const rolesFor = (n) => {
  const middle = Array.from({ length: Math.max(0, n - 4) }, () => 'neutro');
  return ['presi', 'vice', ...middle, 'viceculo', 'culo'];
};
export const ROLES = rolesFor(4);
export const BOT_DELAY_MS = 900;

const BOT_NAMES = ['Bot Pedro', 'Bot Yolanda', 'Bot Irene', 'Bot Gabriel', 'Bot Ione', 'Bot Ada'];

export const cardId = (suit, number) => `${suit}-${number}`;
export const parseCard = (id) => {
  const [suit, n] = id.split('-');
  return { suit, number: Number(n) };
};
export const rankOf = (id) => RANK_ORDER.indexOf(parseCard(id).number);
export const fullDeck = () => SUITS.flatMap(s => NUMBERS.map(n => cardId(s, n)));

export const sortHand = (hand) =>
  [...hand].sort((a, b) => rankOf(a) - rankOf(b) || SUITS.indexOf(parseCard(a).suit) - SUITS.indexOf(parseCard(b).suit));

const shuffle = (arr, rnd = Math.random) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const now = () => Date.now();

// Eventos: { t, text, seat?, kind?, cards? } — la interfaz los usa para los
// bocadillos de cada asiento y la crónica de la partida.
let logSeq = 0;
const log = (state, text, extra = {}) => {
  state.log = [...(state.log || []), { t: now() * 1000 + (logSeq++ % 1000), text, ...extra }].slice(-40);
};

// --- Creación y asientos ----------------------------------------------------

export function createGame({ id, hostName, hostToken, seatCount = DEFAULT_SEATS }) {
  const usedNames = new Set();
  const botName = () => {
    const name = BOT_NAMES.find(n => !usedNames.has(n)) || `Bot ${usedNames.size}`;
    usedNames.add(name);
    return name;
  };
  const count = Math.max(MIN_SEATS, Math.min(MAX_SEATS, Number(seatCount) || DEFAULT_SEATS));
  const seats = Array.from({ length: count }, (_, i) => (
    i === 0
      ? { name: hostName || 'Tú', kind: 'human', token: hostToken, hand: [], role: null }
      : { name: botName(), kind: 'bot', token: null, hand: [], role: null }
  ));
  const state = {
    id,
    version: 0,
    createdAt: now(),
    updatedAt: now(),
    lastActionAt: now(),
    phase: 'lobby',
    round: 0,
    host: 0,
    seats,
    turn: null,
    lastPlay: null, // { seat, cards, rank, count }
    passes: [],
    finishOrder: [],
    exchange: [],
    log: [],
  };
  log(state, `${seats[0].name} ha montado la partida.`);
  return state;
}

export function joinGame(state, { name, token }) {
  const existing = state.seats.findIndex(s => s.token === token);
  if (existing >= 0) return { state, seat: existing };
  const seat = state.seats.findIndex(s => s.kind === 'bot');
  if (seat < 0) throw new GameError('La mesa está llena.');
  const s = structuredClone(state);
  const old = s.seats[seat].name;
  s.seats[seat] = { ...s.seats[seat], name: name || `Jugador ${seat + 1}`, kind: 'human', token };
  log(s, `${s.seats[seat].name} se sienta (sustituye a ${old}).`);
  return { state: s, seat };
}

export class GameError extends Error {}

// --- Reparto ------------------------------------------------------------------

function deal(s) {
  const deck = shuffle(fullDeck());
  s.seats.forEach((seat, i) => {
    seat.hand = sortHand(deck.filter((_, k) => k % s.seats.length === i));
  });
  s.lastPlay = null;
  s.passes = [];
  s.finishOrder = [];
  s.round += 1;
}

export function startRound(state) {
  const s = structuredClone(state);
  const hadRoles = s.seats.every(seat => seat.role);
  deal(s);
  if (hadRoles) {
    // Intercambio
    const bySeat = (role) => s.seats.findIndex(seat => seat.role === role);
    const presi = bySeat('presi'), vice = bySeat('vice'), viceculo = bySeat('viceculo'), culo = bySeat('culo');
    // Los de abajo dan sus mejores cartas automáticamente
    const giveBest = (from, to, count) => {
      const best = sortHand(s.seats[from].hand).slice(-count);
      s.seats[from].hand = s.seats[from].hand.filter(c => !best.includes(c));
      s.seats[to].hand = sortHand([...s.seats[to].hand, ...best]);
      return best;
    };
    giveBest(culo, presi, 2);
    giveBest(viceculo, vice, 1);
    s.exchange = [
      { from: presi, to: culo, count: 2, done: false },
      { from: vice, to: viceculo, count: 1, done: false },
    ];
    s.phase = 'exchange';
    s.turn = null;
    log(s, `Mano ${s.round}: ${s.seats[culo].name} (Culo) da sus 2 mejores cartas a ${s.seats[presi].name} (Presi) y ${s.seats[viceculo].name} (Viceculo) su mejor carta a ${s.seats[vice].name}.`);
  } else {
    s.phase = 'playing';
    s.exchange = [];
    s.turn = s.seats.findIndex(seat => seat.hand.includes('oros-3'));
    log(s, `Mano ${s.round}. Sale ${s.seats[s.turn].name}, que tiene el 3 de oros.`);
  }
  s.lastActionAt = now();
  return s;
}

// --- Acciones -------------------------------------------------------------------

const isActive = (s, i) => s.seats[i].hand.length > 0 && !s.finishOrder.includes(i);
const nextActive = (s, from) => {
  const n = s.seats.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (isActive(s, i)) return i;
  }
  return null;
};

export function giveCards(state, seat, cards) {
  const s = structuredClone(state);
  if (s.phase !== 'exchange') throw new GameError('No es momento de intercambiar.');
  const ex = s.exchange.find(e => e.from === seat && !e.done);
  if (!ex) throw new GameError('No tienes que dar cartas.');
  if (!Array.isArray(cards) || cards.length !== ex.count) throw new GameError(`Tienes que elegir ${ex.count} carta(s).`);
  if (!cards.every(c => s.seats[seat].hand.includes(c))) throw new GameError('Esas cartas no son tuyas.');
  s.seats[seat].hand = s.seats[seat].hand.filter(c => !cards.includes(c));
  s.seats[ex.to].hand = sortHand([...s.seats[ex.to].hand, ...cards]);
  ex.done = true;
  log(s, `${s.seats[seat].name} da ${cards.length} carta(s) a ${s.seats[ex.to].name}.`, { seat, kind: 'give' });
  if (s.exchange.every(e => e.done)) {
    s.phase = 'playing';
    s.turn = s.seats.findIndex(x => x.role === 'culo');
    log(s, `Sale ${s.seats[s.turn].name}, el Culo.`);
  }
  s.lastActionAt = now();
  return s;
}

export function validatePlay(state, seat, cards) {
  if (state.phase !== 'playing') return 'No se está jugando.';
  if (state.turn !== seat) return 'No es tu turno.';
  if (!Array.isArray(cards) || cards.length < 1 || cards.length > 4) return 'Elige de 1 a 4 cartas.';
  const hand = state.seats[seat].hand;
  if (!cards.every(c => hand.includes(c))) return 'Esas cartas no son tuyas.';
  if (new Set(cards).size !== cards.length) return 'Cartas repetidas.';
  const rank = rankOf(cards[0]);
  if (!cards.every(c => rankOf(c) === rank)) return 'Tienen que ser del mismo número.';
  const lp = state.lastPlay;
  if (lp) {
    if (cards.length !== lp.count) return `Tienes que echar ${lp.count} carta(s).`;
    if (rank < lp.rank) return 'Tiene que ser igual o más alta.';
  }
  return null;
}

export function playCards(state, seat, cards) {
  const error = validatePlay(state, seat, cards);
  if (error) throw new GameError(error);
  const s = structuredClone(state);
  const rank = rankOf(cards[0]);
  const salto = s.lastPlay && rank === s.lastPlay.rank;
  s.seats[seat].hand = s.seats[seat].hand.filter(c => !cards.includes(c));
  s.lastPlay = { seat, cards, rank, count: cards.length, salto: !!salto, at: now() };
  s.passes = [];
  const label = numberLabel(parseCard(cards[0]).number);
  log(s, `${s.seats[seat].name} echa ${cards.length > 1 ? `${cards.length} × ` : ''}${label}${salto ? ' — ¡salto!' : ''}.`, {
    seat, kind: salto ? 'salto' : 'play', cards, short: `${cards.length > 1 ? `${cards.length} × ` : ''}${label}`,
  });

  if (s.seats[seat].hand.length === 0) {
    s.finishOrder.push(seat);
    log(s, `${s.seats[seat].name} se queda sin cartas: ${ROLE_LABELS[rolesFor(s.seats.length)[s.finishOrder.length - 1]]}.`, { seat, kind: 'out' });
  }
  if (finishIfDone(s)) return s;

  let next = nextActive(s, seat);
  if (salto && next !== null) {
    log(s, `${s.seats[next].name} pierde el turno.`, { seat: next, kind: 'skipped' });
    s.passes.push(next);
    next = nextActive(s, next);
  }
  s.turn = next;
  resolveTrick(s);
  s.lastActionAt = now();
  return s;
}

export function pass(state, seat) {
  if (state.phase !== 'playing') throw new GameError('No se está jugando.');
  if (state.turn !== seat) throw new GameError('No es tu turno.');
  if (!state.lastPlay) throw new GameError('Sales tú: no puedes pasar.');
  const s = structuredClone(state);
  s.passes.push(seat);
  log(s, `${s.seats[seat].name} pasa.`, { seat, kind: 'pass' });
  s.turn = nextActive(s, seat);
  resolveTrick(s);
  s.lastActionAt = now();
  return s;
}

// Si todos los que siguen jugando (salvo el autor de la última jugada) han
// pasado, se limpia la mesa y sale el autor (o el siguiente si ya acabó).
function resolveTrick(s) {
  const lp = s.lastPlay;
  if (!lp) return;
  const others = s.seats.map((_, i) => i).filter(i => i !== lp.seat && isActive(s, i));
  const allPassed = others.every(i => s.passes.includes(i));
  const authorActive = isActive(s, lp.seat);
  if (allPassed && (others.length > 0 || !authorActive)) {
    s.lastPlay = null;
    s.passes = [];
    s.turn = authorActive ? lp.seat : nextActive(s, lp.seat);
    if (s.turn !== null) log(s, `Mesa limpia. Sale ${s.seats[s.turn].name}.`, { seat: s.turn, kind: 'clear' });
  } else if (allPassed && others.length === 0 && authorActive) {
    // Solo queda el autor: limpia y sigue
    s.lastPlay = null;
    s.passes = [];
    s.turn = lp.seat;
  }
}

function finishIfDone(s) {
  const active = s.seats.map((_, i) => i).filter(i => isActive(s, i));
  if (active.length > 1) return false;
  if (active.length === 1) s.finishOrder.push(active[0]);
  const roles = rolesFor(s.seats.length);
  s.finishOrder.forEach((seat, pos) => { s.seats[seat].role = roles[pos]; });
  s.phase = 'roundEnd';
  s.turn = null;
  s.lastPlay = null;
  s.passes = [];
  log(s, `Fin de la mano ${s.round}. Presi: ${s.seats[s.finishOrder[0]].name}. Culo: ${s.seats[s.finishOrder[s.seats.length - 1]].name}.`, { kind: 'end' });
  s.lastActionAt = now();
  return true;
}

export const numberLabel = (n) => ({ 1: 'As', 10: 'Sota', 11: 'Caballo', 12: 'Rey' }[n] || String(n));

// --- Bots ---------------------------------------------------------------------

function groupsByRank(hand) {
  const groups = new Map();
  for (const c of hand) {
    const r = rankOf(c);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(c);
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0]);
}

export function botMove(s, seat) {
  const hand = s.seats[seat].hand;
  const groups = groupsByRank(hand);
  if (!s.lastPlay) {
    // Sale: el grupo más bajo, entero
    const [, cards] = groups[0];
    return { type: 'play', cards };
  }
  const { count, rank } = s.lastPlay;
  // El grupo válido más bajo; prefiere no romper grupos más grandes
  const candidates = groups.filter(([r, cards]) => r >= rank && cards.length >= count);
  if (candidates.length === 0) return { type: 'pass' };
  const exact = candidates.find(([, cards]) => cards.length === count);
  const [r, cards] = exact || candidates[0];
  // No gastar las cartas top (as, 2) en bazas baratas si aún tiene muchas cartas
  if (r >= RANK_ORDER.indexOf(1) && hand.length > 6 && rank < RANK_ORDER.indexOf(12) && Math.random() < 0.6) {
    return { type: 'pass' };
  }
  return { type: 'play', cards: cards.slice(0, count) };
}

/** Avanza un paso de bot si toca y ha pasado el tiempo mínimo. Devuelve el nuevo estado o null. */
export function advanceBots(state, at = now()) {
  if (at - (state.lastActionAt || 0) < BOT_DELAY_MS) return null;
  if (state.phase === 'exchange') {
    const ex = state.exchange.find(e => !e.done && state.seats[e.from].kind === 'bot');
    if (!ex) return null;
    const worst = sortHand(state.seats[ex.from].hand).slice(0, ex.count);
    return giveCards(state, ex.from, worst);
  }
  if (state.phase === 'playing' && state.turn !== null && state.seats[state.turn].kind === 'bot') {
    const move = botMove(state, state.turn);
    return move.type === 'play' ? playCards(state, state.turn, move.cards) : pass(state, state.turn);
  }
  return null;
}

// --- Acción genérica y vista por jugador ------------------------------------------

export function applyAction(state, seat, action) {
  switch (action?.type) {
    case 'start':
      if (state.phase !== 'lobby' && state.phase !== 'roundEnd') throw new GameError('La mano ya ha empezado.');
      return startRound(state);
    case 'play':
      return playCards(state, seat, action.cards);
    case 'pass':
      return pass(state, seat);
    case 'give':
      return giveCards(state, seat, action.cards);
    case 'seats': {
      // Cambiar el nº de jugadores en el lobby (se añaden/quitan bots)
      if (state.phase !== 'lobby') throw new GameError('Solo antes de repartir.');
      if (seat !== state.host) throw new GameError('Solo el anfitrión.');
      const target = Math.max(MIN_SEATS, Math.min(MAX_SEATS, Number(action.value) || DEFAULT_SEATS));
      const s = structuredClone(state);
      while (s.seats.length < target) {
        const used = new Set(s.seats.map(x => x.name));
        s.seats.push({ name: BOT_NAMES.find(n => !used.has(n)) || `Bot ${s.seats.length}`, kind: 'bot', token: null, hand: [], role: null });
      }
      while (s.seats.length > target) {
        const idx = s.seats.map(x => x.kind).lastIndexOf('bot');
        if (idx < 0) throw new GameError('Hay demasiadas personas sentadas para quitar sitios.');
        s.seats.splice(idx, 1);
      }
      return s;
    }
    case 'rename': {
      const s = structuredClone(state);
      s.seats[seat].name = String(action.name || '').slice(0, 24) || s.seats[seat].name;
      return s;
    }
    default:
      throw new GameError('Acción desconocida.');
  }
}

export function viewFor(state, seat) {
  return {
    id: state.id,
    version: state.version,
    phase: state.phase,
    round: state.round,
    you: seat,
    host: state.host,
    turn: state.turn,
    lastPlay: state.lastPlay,
    passes: state.passes,
    finishOrder: state.finishOrder,
    exchange: state.exchange,
    log: state.log.slice(-12),
    seats: state.seats.map((s, i) => ({
      name: s.name,
      kind: s.kind,
      role: s.role,
      count: s.hand.length,
      hand: i === seat ? s.hand : undefined,
    })),
  };
}
