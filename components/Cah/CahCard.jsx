'use client';

import { memo } from 'react';

export const BLANK = '____';

/** Devuelve trozos de la carta negra con los huecos rellenados por las blancas. */
export function fillBlanks(blackText = '', answers = []) {
  const parts = blackText.split(BLANK);
  const out = [];
  parts.forEach((part, i) => {
    if (part) out.push({ text: part });
    if (i < parts.length - 1) {
      const a = answers[i];
      out.push({ text: a ? a.replace(/\.$/, '') : BLANK, filled: !!a });
    }
  });
  // Cartas sin hueco explícito: añadir la respuesta al final
  if (parts.length === 1 && answers.length) out.push({ text: ` ${answers.join(' / ')}`, filled: true });
  return out;
}

export const FilledSentence = ({ black, answers }) => (
  <span className="cah-sentence">
    {fillBlanks(black, answers).map((p, i) => (
      <span key={i} className={p.filled ? 'is-filled' : p.text === BLANK ? 'is-blank' : ''}>{p.text}</span>
    ))}
  </span>
);

export default memo(function CahCard({ text, color = 'white', pick = 1, compact = false, order, children }) {
  return (
    <div className={`cah-card cah-card--${color} ${compact ? 'is-compact' : ''}`}>
      {order ? <span className="cah-card__order">{order}</span> : null}
      <div className="cah-card__text">{children || text}</div>
      <div className="cah-card__foot">
        <span className="cah-card__brand">Croquetas 26</span>
        {color === 'black' && pick > 1 && <span className="cah-card__pick">Elige {pick}</span>}
      </div>
    </div>
  );
});
