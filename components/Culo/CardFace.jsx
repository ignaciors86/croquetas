'use client';

import { memo } from 'react';
import { SUIT_THEMES } from '@/lib/culo/cards';
import { parseCard, numberLabel } from '@/lib/culo/engine';

// Palos españoles en SVG (forma clásica, color del tema)
export const SuitGlyph = memo(function SuitGlyph({ suit, className = '' }) {
  const color = SUIT_THEMES[suit]?.ink || SUIT_THEMES[suit]?.color || '#000';
  const common = { className: `sp-suit ${className}`, viewBox: '0 0 24 24', 'aria-hidden': true };
  switch (suit) {
    case 'espadas':
      return (
        <svg {...common}>
          <path d="M12 1.5 L14.2 5 L14.2 15 L9.8 15 L9.8 5 Z" fill={color} />
          <rect x="6" y="15" width="12" height="2.2" rx="1.1" fill={color} />
          <rect x="10.9" y="17.2" width="2.2" height="3.6" fill={color} />
          <circle cx="12" cy="22" r="1.5" fill={color} />
        </svg>
      );
    case 'copas':
      return (
        <svg {...common}>
          <path d="M4.5 3 H19.5 C19.5 9.5 16.2 12.5 12 12.5 C7.8 12.5 4.5 9.5 4.5 3 Z" fill={color} />
          <rect x="10.9" y="12.5" width="2.2" height="5.5" fill={color} />
          <path d="M6.5 21.5 C6.5 18.6 17.5 18.6 17.5 21.5 Z" fill={color} />
        </svg>
      );
    case 'oros':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9.5" fill={color} />
          <circle cx="12" cy="12" r="6" fill="none" stroke="#f7f1e3" strokeWidth="1.6" />
          <circle cx="12" cy="12" r="2" fill="#f7f1e3" />
        </svg>
      );
    case 'bastos':
    default:
      return (
        <svg {...common}>
          <path d="M9 21.5 L7.8 6 C7.8 2.8 11 1.2 13.2 2.3 C16.4 3.9 15.9 7 15.4 9 L13.2 21.5 Z" fill={color} />
          <circle cx="10.4" cy="9.6" r="1.25" fill="#f7f1e3" />
          <circle cx="12.9" cy="13.8" r="1.15" fill="#f7f1e3" />
          <circle cx="11" cy="17.6" r="1" fill="#f7f1e3" />
        </svg>
      );
  }
});

/** Carta del Culo con aspecto de naipe real (papel crema, palo y evento). */
export default memo(function CardFace({ id, card, compact = false }) {
  const { suit, number } = parseCard(id);
  const theme = SUIT_THEMES[suit];
  const label = numberLabel(number);
  const short = { As: 'A', Sota: 'S', Caballo: 'C', Rey: 'R' }[label] || label;
  return (
    <div
      className={`sp-card ${compact ? 'is-compact' : ''} tone-${card?.tone || 'neutro'}`}
      style={{ '--suit': theme.color, '--ink': theme.ink || theme.color }}
    >
      <div className="sp-card__band">
        <SuitGlyph suit={suit} />
        <span>{theme.label}</span>
      </div>
      <div className="sp-card__corner">
        <span className="sp-card__num">{short}</span>
      </div>
      <div className="sp-card__corner sp-card__corner--br">
        <span className="sp-card__num">{short}</span>
      </div>
      <div className="sp-card__body">
        <span className="sp-card__title">{card?.title || `${label} de ${suit}`}</span>
        {!compact && <span className="sp-card__text">{card?.text}</span>}
      </div>
      <span className="sp-card__tone" aria-label={card?.tone === 'bueno' ? 'evento bueno' : 'evento malo'}>
        {card?.tone === 'bueno' ? '▲' : '▼'}
      </span>
    </div>
  );
});

export function CardBack({ className = '', style }) {
  return <div className={`sp-card sp-card--back ${className}`} style={style} aria-hidden="true"><span>C·26</span></div>;
}
