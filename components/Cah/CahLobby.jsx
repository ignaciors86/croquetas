'use client';

import { useState } from 'react';
import GameLobby from '@/components/Table/GameLobby';
import CahCard from './CahCard';
import config from '@/lib/croquetas26/sections.json';

const section = config.sections.find(s => s.slug === 'cartas-contra-la-humanidad');

export default function CahLobby() {
  const [target, setTarget] = useState(5);
  return (
    <GameLobby
      theme="cah"
      section={section}
      title="Cartas contra la Humanidad"
      tagline="Edición 2026. Un juego para gente horrible, pero de izquierdas."
      api="/api/cah"
      path="/cartas-contra-la-humanidad"
      prefix="cah"
      extraBody={{ target }}
      hero={
        <div className="tbl-lobby__pair">
          <CahCard color="black" text="El brindis de este año va por ____." />
          <CahCard text="Un impuesto a los ricos que sí se paga" />
          <CahCard text="Que 2027 sea mejor (ja)" />
        </div>
      }
      rules={[
        'Cada ronda una persona es el Zar 👑 y se revela una carta negra con huecos.',
        'El resto elige en secreto las cartas blancas que mejor (o peor) la completan y las arrastra a la mesa. Mientras eliges, ves cómo queda la frase.',
        'El Zar lee las respuestas, anónimas y barajadas, y elige su favorita: un punto para quien la jugó.',
        'Se reponen las manos a 10 cartas y el Zar pasa al siguiente. Gana quien llegue antes a los puntos.',
        'Comparte el QR: cada persona que entra sustituye a un bot (o se suma, hasta 10).',
      ]}
    >
      <select className="tbl-select" value={target} onChange={(e) => setTarget(Number(e.target.value))} aria-label="Puntos para ganar">
        {[3, 5, 7, 10].map(n => <option key={n} value={n}>Partida a {n} puntos</option>)}
      </select>
    </GameLobby>
  );
}
