// Motor de Cartas contra la Humanidad (funciones puras sobre estado JSON).
//
// Cada ronda un jugador es el Zar: se revela una carta negra y el resto
// eligen en secreto tantas blancas como huecos tiene. Cuando todos han
// contestado, el Zar ve las respuestas (anónimas y barajadas) y elige su
// favorita: punto para quien la jugó. Se reponen manos a 10 y el Zar rota.
// Gana quien llegue antes a `target` puntos.

export const HAND_SIZE = 10;
export const MAX_SEATS = 10;
export const MIN_SEATS = 3;
export const BOT_SUBMIT_DELAY = 1100;
export const BOT_JUDGE_DELAY = 3200;
export const RESULT_DELAY = 6000;

const BOT_NAMES = ['Bot Clara', 'Bot Simón', 'Bot Lola', 'Bot Ramón', 'Bot Inés', 'Bot Paco', 'Bot Valeria', 'Bot Teo', 'Bot Nuria'];

export class GameError extends Error {}

const now = () => Date.now();
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
let logSeq = 0;
const log = (s, text, extra = {}) => {
  s.log = [...(s.log || []), { t: now() * 1000 + (logSeq++ % 1000), text, ...extra }].slice(-40);
};

/**
 * cards: { black: [{ id, pick }], white: [{ id }] } (de la base de datos)
 */
export function createGame({ id, hostName, hostToken, cards, bots = 3, target = 5 }) {
  const seats = [
    { name: hostName || 'Anfitrión', kind: 'human', token: hostToken, hand: [], score: 0 },
    ...Array.from({ length: bots }, (_, i) => ({ name: BOT_NAMES[i], kind: 'bot', token: null, hand: [], score: 0 })),
  ];
  const s = {
    id,
    version: 0,
    createdAt: now(),
    lastActionAt: now(),
    phase: 'lobby', // lobby | submitting | judging | result | gameOver
    round: 0,
    host: 0,
    target,
    seats,
    czar: 0,
    black: null, // { id, pick }
    submissions: [], // [{ seat, cards }]
    order: [], // orden barajado para el Zar (índices de submissions)
    winner: null, // { seat, cards, black }
    pickedIndex: null,
    blackDeck: shuffle(cards.black.map(c => ({ id: c.id, pick: c.pick || 1 }))),
    whiteDeck: shuffle(cards.white.map(c => c.id)),
    whiteDiscard: [],
    log: [],
  };
  log(s, `${seats[0].name} ha montado la mesa.`);
  return s;
}

const drawWhite = (s, n) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    if (s.whiteDeck.length === 0) {
      if (s.whiteDiscard.length === 0) break;
      s.whiteDeck = shuffle(s.whiteDiscard);
      s.whiteDiscard = [];
    }
    out.push(s.whiteDeck.pop());
  }
  return out;
};

const refillHands = (s) => {
  s.seats.forEach((seat) => {
    const need = HAND_SIZE - seat.hand.length;
    if (need > 0) seat.hand.push(...drawWhite(s, need));
  });
};

function newRound(s) {
  if (s.blackDeck.length === 0) {
    s.phase = 'gameOver';
    log(s, 'Se acabaron las cartas negras.');
    return;
  }
  s.round += 1;
  if (s.black) s.usedBlack = [...(s.usedBlack || []), s.black];
  s.black = s.blackDeck.pop();
  s.submissions = [];
  s.order = [];
  s.winner = null;
  s.pickedIndex = null;
  s.phase = 'submitting';
  refillHands(s);
  log(s, `Ronda ${s.round}. Zar: ${s.seats[s.czar].name}.`);
}

export function joinGame(state, { name, token }) {
  const existing = state.seats.findIndex(x => x.token === token);
  if (existing >= 0) return { state, seat: existing };
  const s = structuredClone(state);
  let seat = s.seats.findIndex(x => x.kind === 'bot');
  const display = name || `Jugador ${s.seats.length + 1}`;
  if (seat >= 0) {
    const old = s.seats[seat].name;
    s.seats[seat] = { ...s.seats[seat], name: display, kind: 'human', token };
    log(s, `${display} se sienta (sustituye a ${old}).`);
  } else {
    if (s.seats.length >= MAX_SEATS) throw new GameError('La mesa está llena.');
    seat = s.seats.length;
    s.seats.push({ name: display, kind: 'human', token, hand: s.phase === 'lobby' ? [] : drawWhite(s, HAND_SIZE), score: 0 });
    log(s, `${display} se suma a la mesa.`);
  }
  return { state: s, seat };
}

const nonCzar = (s) => s.seats.map((_, i) => i).filter(i => i !== s.czar);

export function submit(state, seat, cards) {
  if (state.phase !== 'submitting') throw new GameError('Ahora no se pueden jugar cartas.');
  if (seat === state.czar) throw new GameError('Eres el Zar: esta ronda eliges tú.');
  if (state.submissions.some(x => x.seat === seat)) throw new GameError('Ya has jugado esta ronda.');
  const pick = state.black.pick;
  if (!Array.isArray(cards) || cards.length !== pick || new Set(cards).size !== pick) {
    throw new GameError(`Tienes que elegir ${pick} carta(s).`);
  }
  if (!cards.every(c => state.seats[seat].hand.includes(c))) throw new GameError('Esas cartas no son tuyas.');
  const s = structuredClone(state);
  s.seats[seat].hand = s.seats[seat].hand.filter(c => !cards.includes(c));
  s.submissions.push({ seat, cards });
  log(s, `${s.seats[seat].name} ya ha elegido.`, { seat, kind: 'submit' });
  if (nonCzar(s).every(i => s.submissions.some(x => x.seat === i))) {
    s.phase = 'judging';
    s.order = shuffle(s.submissions.map((_, i) => i));
    log(s, `Todas las respuestas sobre la mesa. ${s.seats[s.czar].name} elige.`);
  }
  s.lastActionAt = now();
  return s;
}

export function choose(state, seat, orderIndex) {
  if (state.phase !== 'judging') throw new GameError('No es momento de elegir.');
  if (seat !== state.czar) throw new GameError('Solo el Zar elige.');
  const subIndex = state.order[orderIndex];
  const sub = state.submissions[subIndex];
  if (!sub) throw new GameError('Respuesta no válida.');
  const s = structuredClone(state);
  s.seats[sub.seat].score += 1;
  s.winner = { seat: sub.seat, cards: sub.cards, black: s.black };
  s.pickedIndex = orderIndex;
  s.whiteDiscard.push(...s.submissions.flatMap(x => x.cards));
  log(s, `Gana la ronda ${s.seats[sub.seat].name} (${s.seats[sub.seat].score} pts).`, { seat: sub.seat, kind: 'win' });
  if (s.seats[sub.seat].score >= s.target) {
    s.phase = 'gameOver';
    log(s, `¡${s.seats[sub.seat].name} gana la partida!`);
  } else {
    s.phase = 'result';
  }
  s.lastActionAt = now();
  return s;
}

export function nextRound(state) {
  if (state.phase !== 'result') throw new GameError('Aún no se puede pasar de ronda.');
  const s = structuredClone(state);
  s.czar = (s.czar + 1) % s.seats.length;
  newRound(s);
  s.lastActionAt = now();
  return s;
}

export function startGame(state) {
  if (state.phase !== 'lobby' && state.phase !== 'gameOver') throw new GameError('La partida ya está en marcha.');
  if (state.seats.length < MIN_SEATS) throw new GameError(`Hacen falta al menos ${MIN_SEATS} jugadores.`);
  const s = structuredClone(state);
  if (s.phase === 'gameOver') {
    // Recoger todo y volver a barajar
    s.whiteDeck = shuffle([...s.whiteDeck, ...s.whiteDiscard, ...s.seats.flatMap(x => x.hand)]);
    s.whiteDiscard = [];
    if (s.blackDeck.length < 8) {
      s.blackDeck = shuffle([...s.blackDeck, ...(s.usedBlack || []), ...(s.black ? [s.black] : [])]);
      s.usedBlack = [];
      s.black = null;
    }
  }
  s.seats.forEach((x) => { x.hand = []; x.score = 0; });
  s.czar = Math.floor(Math.random() * s.seats.length);
  s.round = 0;
  newRound(s);
  s.lastActionAt = now();
  return s;
}

export function addBot(state) {
  if (state.phase !== 'lobby') throw new GameError('Solo se pueden añadir bots antes de empezar.');
  if (state.seats.length >= MAX_SEATS) throw new GameError('La mesa está llena.');
  const s = structuredClone(state);
  const used = new Set(s.seats.map(x => x.name));
  s.seats.push({ name: BOT_NAMES.find(n => !used.has(n)) || `Bot ${s.seats.length}`, kind: 'bot', token: null, hand: [], score: 0 });
  return s;
}

export function removeBot(state) {
  if (state.phase !== 'lobby') throw new GameError('Solo se pueden quitar bots antes de empezar.');
  const idx = state.seats.map(x => x.kind).lastIndexOf('bot');
  if (idx < 0) throw new GameError('No hay bots.');
  if (state.seats.length <= MIN_SEATS) throw new GameError(`Mínimo ${MIN_SEATS} jugadores.`);
  const s = structuredClone(state);
  s.seats.splice(idx, 1);
  return s;
}

/** Un paso de bot (o avance automático) si toca y ha pasado el tiempo. */
export function advanceBots(state, at = now()) {
  const since = at - (state.lastActionAt || 0);
  if (state.phase === 'submitting' && since >= BOT_SUBMIT_DELAY) {
    const seat = nonCzar(state).find(i => state.seats[i].kind === 'bot' && !state.submissions.some(x => x.seat === i));
    if (seat === undefined) return null;
    const cards = shuffle(state.seats[seat].hand).slice(0, state.black.pick);
    return submit(state, seat, cards);
  }
  if (state.phase === 'judging' && state.seats[state.czar].kind === 'bot' && since >= BOT_JUDGE_DELAY) {
    return choose(state, state.czar, Math.floor(Math.random() * state.order.length));
  }
  if (state.phase === 'result' && since >= RESULT_DELAY) {
    return nextRound(state);
  }
  return null;
}

export function applyAction(state, seat, action) {
  switch (action?.type) {
    case 'start':
      if (seat !== state.host) throw new GameError('Solo quien montó la mesa puede empezar.');
      return startGame(state);
    case 'submit': return submit(state, seat, action.cards);
    case 'choose': return choose(state, seat, action.index);
    case 'next': return nextRound(state);
    case 'addBot':
      if (seat !== state.host) throw new GameError('Solo el anfitrión.');
      return addBot(state);
    case 'removeBot':
      if (seat !== state.host) throw new GameError('Solo el anfitrión.');
      return removeBot(state);
    case 'target': {
      if (seat !== state.host || state.phase !== 'lobby') throw new GameError('No se puede cambiar ahora.');
      const s = structuredClone(state);
      s.target = Math.max(1, Math.min(15, Number(action.value) || 5));
      return s;
    }
    default:
      throw new GameError('Acción desconocida.');
  }
}

export function viewFor(state, seat) {
  const reveal = state.phase === 'judging' || state.phase === 'result' || state.phase === 'gameOver';
  return {
    id: state.id,
    version: state.version,
    phase: state.phase,
    round: state.round,
    target: state.target,
    you: seat,
    host: state.host,
    czar: state.czar,
    black: state.black,
    // Respuestas: anónimas mientras el Zar decide
    answers: reveal
      ? state.order.map((subIndex, k) => {
          const sub = state.submissions[subIndex];
          return {
            index: k,
            cards: sub.cards,
            seat: state.phase === 'judging' ? null : sub.seat,
          };
        })
      : [],
    submitted: state.submissions.map(x => x.seat),
    winner: state.winner,
    pickedIndex: state.pickedIndex,
    log: state.log.slice(-10),
    seats: state.seats.map((x, i) => ({
      name: x.name,
      kind: x.kind,
      score: x.score,
      count: x.hand.length,
      hand: i === seat ? x.hand : undefined,
    })),
  };
}
