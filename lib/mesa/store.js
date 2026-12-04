// Persistencia de la sala global (tabla mesa_rooms, una fila 'global').
import { makeGameStore } from '@/lib/db/gameStore';
import { ROOM_ID, emptyRoom } from './room';

const store = makeGameStore({ table: 'mesa_rooms' });

export async function getRoom() {
  const r = await store.getGame(ROOM_ID);
  if (r) return r;
  try { return await store.insertGame(emptyRoom()); } catch { return store.getGame(ROOM_ID); }
}

export async function updateRoom(transform) {
  await getRoom();
  return store.updateGame(ROOM_ID, transform);
}
