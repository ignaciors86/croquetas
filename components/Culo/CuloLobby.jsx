'use client';

import GameLobby from '@/components/Table/GameLobby';
import CardFace from './CardFace';
import deck from '@/lib/culo/cards';
import config from '@/lib/croquetas26/sections.json';

const section = config.sections.find(s => s.slug === 'el-culo');
const HERO = ['bastos-3', 'oros-12', 'espadas-2', 'copas-1', 'bastos-1'];
const byId = Object.fromEntries(deck.map(c => [`${c.suit}-${c.number}`, c]));

export default function CuloLobby() {
  return (
    <GameLobby
      theme="culo"
      section={section}
      title="El Culo"
      tagline="Presi, Vice, Viceculo y Culo. Edición 2026: cuanto más fuerte la carta, más gordo el evento."
      api="/api/culo"
      path="/el-culo"
      prefix="culo"
      hero={
        <div className="tbl-lobby__fan">
          {HERO.map((id, i) => (
            <div key={id} className="tbl-lobby__fan-card" style={{ '--k': i - 2 }}>
              <CardFace id={id} card={byId[id]} compact />
            </div>
          ))}
        </div>
      }
      rules={[
        'Baraja española de 40 cartas repartida entera entre 4. Palos: Política (espadas), Series (copas), IA (oros) y España (bastos).',
        'De menor a mayor: 3 · 4 · 5 · 6 · 7 · Sota · Caballo · Rey · As · 2.',
        'Echa sueltas, parejas, tríos o cuatros del mismo número. Hay que superar con el mismo número de cartas. Si igualas: ¡salto! y el siguiente pierde el turno.',
        'Si todos pasan, quien echó lo último limpia la mesa y sale.',
        'El primero en quedarse sin cartas es Presi 👑; luego Vice 🎩, Viceculo 🧻 y Culo 🍑.',
        'Cada mano nueva el Culo da sus 2 mejores cartas al Presi y recibe 2; el Viceculo da 1 al Vice.',
        'Comparte el QR: cada persona que entra ocupa el sitio de un bot.',
      ]}
    />
  );
}
