// La Mesa: una sala online global para todos los juegos de Nachitos.
// Quien entra se sienta con su nombre y su Dorito; desde la mesa se arranca
// una partida de cualquiera de los juegos (los motores de cada juego no cambian:
// la sala solo guarda quién está y qué partida hay en marcha).
import { createHash } from 'crypto';

export const ROOM_ID = 'global';
export const ACTIVE_MS = 40_000; // sin noticias en este tiempo = se ha ido
export const GAMES = ['culo', 'cah'];

const now = () => Date.now();
export const pidOf = (token) => createHash('sha256').update(String(token)).digest('base64url').slice(0, 10);

export const emptyRoom = () => ({ id: ROOM_ID, version: 0, players: [], game: null, events: [] });

const pushEvent = (s, ev) => { s.events = [...(s.events || []), { t: now(), ...ev }].slice(-24); };

export class RoomError extends Error {}

export function joinRoom(state, { token, name }) {
  const s = structuredClone(state);
  const clean = String(name || '').trim().slice(0, 24) || 'Nachito';
  const p = s.players.find(x => x.token === token);
  if (p) { p.name = clean; p.seen = now(); }
  else s.players.push({ token, pid: pidOf(token), name: clean, seen: now(), x: null, z: null, movedAt: 0 });
  // limpieza de los que se fueron hace mucho
  s.players = s.players.filter(x => now() - x.seen < 6 * 3600_000);
  pushEvent(s, { kind: 'join', from: pidOf(token) });
  return s;
}

export function applyRoomAction(state, token, action) {
  const s = structuredClone(state);
  const p = s.players.find(x => x.token === token);
  if (!p) throw new RoomError('No estás en la mesa.');
  p.seen = now();
  switch (action?.type) {
    case 'ping':
      return s;
    case 'move': {
      // posición del Dorito respecto al centro del corro
      const x = Number(action.x), z = Number(action.z);
      if (!Number.isFinite(x) || !Number.isFinite(z)) throw new RoomError('Posición no válida.');
      p.x = Math.max(-9, Math.min(9, x));
      p.z = Math.max(-9, Math.min(9, z));
      p.movedAt = now();
      return s;
    }
    case 'poke': {
      const to = s.players.find(x => x.pid === action.to || x.name === action.to);
      pushEvent(s, { kind: 'poke', from: p.pid, to: to ? to.pid : null, toName: to ? to.name : String(action.to || '').slice(0, 24) });
      return s;
    }
    case 'end':
      if (s.game) pushEvent(s, { kind: 'end', from: p.pid, game: s.game.type });
      s.game = null;
      return s;
    default:
      throw new RoomError('Acción desconocida.');
  }
}

export function viewRoom(state, token) {
  const t = now();
  const active = state.players.filter(p => t - p.seen < ACTIVE_MS);
  const me = token ? state.players.find(p => p.token === token) : null;
  return {
    version: state.version,
    you: me ? me.pid : null,
    players: active.map(({ pid, name, x, z, movedAt }) => ({ pid, name, x, z, movedAt })),
    game: state.game,
    events: (state.events || []).slice(-12),
  };
}
