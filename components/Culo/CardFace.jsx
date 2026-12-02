'use client';

import { memo } from 'react';
import { SUIT_THEMES } from '@/lib/culo/cards';
import { parseCard, numberLabel } from '@/lib/culo/engine';

// Palos españoles en SVG (forma clásica, color del tema)
export const SuitGlyph = memo(function SuitGlyph({ suit, className = '' }) {
  const color = SUIT_THEMES[suit]?.color || '#fff';
  const common = { className: `culo-suit ${className}`, viewBox: '0 0 24 24', 'aria-hidden': true };
  switch (suit) {
    case 'espadas':
      return (
        <svg {...common}>
          <path d="M12 2 L14 5 L14 15 L10 15 L10 5 Z" fill={color} />
          <rect x="6.5" y="15" width="11" height="2" rx="1" fill={color} />
          <rect x="11" y="17" width="2" height="4" fill={color} />
          <circle cx="12" cy="22" r="1.4" fill={color} />
        </svg>
      );
    case 'copas':
      return (
        <svg {...common}>
          <path d="M5 3 H19 C19 9 16 12 12 12 C8 12 5 9 5 3 Z" fill={color} />
          <rect x="11" y="12" width="2" height="6" fill={color} />
          <path d="M7 21 C7 18.5 17 18.5 17 21 Z" fill={color} />
        </svg>
      );
    case 'oros':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" fill={color} />
          <circle cx="12" cy="12" r="5.5" fill="none" stroke="#0b0f1a" strokeWidth="1.6" />
          <circle cx="12" cy="12" r="1.8" fill="#0b0f1a" />
        </svg>
      );
    case 'bastos':
    default:
      return (
        <svg {...common}>
          <path d="M9 21 L8 6 C8 3 11 1.5 13 2.5 C16 4 15.5 7 15 9 L13 21 Z" fill={color} />
          <circle cx="10.5" cy="10" r="1.2" fill="#0b0f1a" />
          <circle cx="13" cy="14" r="1.1" fill="#0b0f1a" />
          <circle cx="11" cy="17.5" r="1" fill="#0b0f1a" />
        </svg>
      );
  }
});

export default memo(function CardFace({ id, card, compact = false }) {
  const { suit, number } = parseCard(id);
  const theme = SUIT_THEMES[suit];
  const label = numberLabel(number);
  const short = { As: 'A', Sota: 'S', Caballo: 'C', Rey: 'R' }[label] || label;
  return (
    <div
      className={`culo-card ${compact ? 'is-compact' : ''} tone-${card?.tone || 'neutro'}`}
      style={{ '--suit': theme.color }}
    >
      <div className="culo-card__corner">
        <span className="culo-card__num">{short}</span>
        <SuitGlyph suit={suit} />
      </div>
      <div className="culo-card__corner culo-card__corner--br">
        <span className="culo-card__num">{short}</span>
        <SuitGlyph suit={suit} />
      </div>
      <div className="culo-card__body">
        <span className="culo-card__theme">{theme.label}</span>
        <SuitGlyph suit={suit} className="culo-card__big" />
        <span className="culo-card__title">{card?.title || `${label} de ${suit}`}</span>
        {!compact && <span className="culo-card__text">{card?.text}</span>}
      </div>
      <span className="culo-card__tone" aria-label={card?.tone === 'bueno' ? 'evento bueno' : 'evento malo'}>
        {card?.tone === 'bueno' ? '▲' : '▼'}
      </span>
    </div>
  );
});

export function CardBack({ className = '', style }) {
  return <div className={`culo-card culo-card--back ${className}`} style={style} aria-hidden="true" />;
}
