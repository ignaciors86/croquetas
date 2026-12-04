// Caras de las cartas para la mesa 3D (lienzos 2D → texturas).
import { SUIT_THEMES } from '@/lib/culo/cards';
import { parseCard, numberLabel } from '@/lib/culo/engine';

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const round = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };

function wrap(g, text, maxW) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

function suitGlyph(g, suit, x, y, s, color) {
  g.save();
  g.translate(x, y);
  g.scale(s / 24, s / 24);
  g.translate(-12, -12);
  g.fillStyle = color;
  if (suit === 'espadas') {
    g.beginPath(); g.moveTo(12, 1.5); g.lineTo(14.2, 5); g.lineTo(14.2, 15); g.lineTo(9.8, 15); g.lineTo(9.8, 5); g.closePath(); g.fill();
    g.fillRect(6, 15, 12, 2.2); g.fillRect(10.9, 17.2, 2.2, 3.6);
    g.beginPath(); g.arc(12, 22, 1.5, 0, Math.PI * 2); g.fill();
  } else if (suit === 'copas') {
    g.beginPath(); g.moveTo(4.5, 3); g.lineTo(19.5, 3); g.bezierCurveTo(19.5, 9.5, 16.2, 12.5, 12, 12.5); g.bezierCurveTo(7.8, 12.5, 4.5, 9.5, 4.5, 3); g.fill();
    g.fillRect(10.9, 12.5, 2.2, 5.5);
    g.beginPath(); g.moveTo(6.5, 21.5); g.bezierCurveTo(6.5, 18.6, 17.5, 18.6, 17.5, 21.5); g.fill();
  } else if (suit === 'oros') {
    g.beginPath(); g.arc(12, 12, 9.5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#f7f1e3'; g.lineWidth = 1.6; g.beginPath(); g.arc(12, 12, 6, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#f7f1e3'; g.beginPath(); g.arc(12, 12, 2, 0, Math.PI * 2); g.fill();
  } else {
    g.beginPath(); g.moveTo(9, 21.5); g.lineTo(7.8, 6); g.bezierCurveTo(7.8, 2.8, 11, 1.2, 13.2, 2.3); g.bezierCurveTo(16.4, 3.9, 15.9, 7, 15.4, 9); g.lineTo(13.2, 21.5); g.fill();
  }
  g.restore();
}

// Naipe del Culo: papel crema, palo, número y el evento
export function culoCardCanvas(id, card) {
  const W = 320, H = 480;
  const c = mk(W, H);
  const g = c.getContext('2d');
  const { suit, number } = parseCard(id);
  const theme = SUIT_THEMES[suit] || { color: '#333' };
  const ink = theme.ink || theme.color;
  round(g, 4, 4, W - 8, H - 8, 26);
  g.fillStyle = '#f4ecdc'; g.fill();
  g.lineWidth = 8; g.strokeStyle = theme.color; g.stroke();
  round(g, 20, 20, W - 40, H - 40, 16);
  g.lineWidth = 2; g.strokeStyle = 'rgba(60,40,20,0.35)'; g.stroke();
  const label = numberLabel(number);
  const short = { As: 'A', Sota: 'S', Caballo: 'C', Rey: 'R' }[label] || label;
  g.fillStyle = ink;
  g.font = '900 86px "Archivo", "Arial Black", sans-serif';
  g.textBaseline = 'top';
  g.fillText(short, 34, 30);
  suitGlyph(g, suit, W - 70, 76, 64, ink);
  suitGlyph(g, suit, W / 2, 200, 120, theme.color);
  if (card) {
    g.fillStyle = '#241a10';
    g.font = '800 30px "Fraunces", Georgia, serif';
    g.textAlign = 'center';
    const tl = wrap(g, card.title, W - 60).slice(0, 2);
    tl.forEach((l, i) => g.fillText(l, W / 2, 290 + i * 34));
    g.font = '500 20px "Fraunces", Georgia, serif';
    g.fillStyle = 'rgba(36,26,16,0.8)';
    wrap(g, card.text, W - 64).slice(0, 4).forEach((l, i) => g.fillText(l, W / 2, 300 + tl.length * 34 + i * 24));
  }
  return c;
}

// Carta de Cartas contra la Humanidad (blanca o negra)
export function cahCardCanvas(text, color = 'white') {
  const W = 320, H = 440;
  const c = mk(W, H);
  const g = c.getContext('2d');
  round(g, 4, 4, W - 8, H - 8, 22);
  g.fillStyle = color === 'black' ? '#121212' : '#f6f3ec';
  g.fill();
  g.fillStyle = color === 'black' ? '#ffffff' : '#141414';
  let size = 34;
  g.font = `800 ${size}px "Archivo", Helvetica, sans-serif`;
  let lines = wrap(g, text, W - 52);
  while (lines.length * size * 1.15 > H - 120 && size > 18) { size -= 2; g.font = `800 ${size}px "Archivo", Helvetica, sans-serif`; lines = wrap(g, text, W - 52); }
  g.textBaseline = 'top';
  lines.forEach((l, i) => g.fillText(l, 26, 30 + i * size * 1.15));
  g.font = '700 16px "IBM Plex Mono", monospace';
  g.globalAlpha = 0.6;
  g.fillText('NACHITOS', 26, H - 46);
  return c;
}

export function cardBackCanvas(kind = 'culo') {
  const W = 160, H = 240;
  const c = mk(W, H);
  const g = c.getContext('2d');
  round(g, 2, 2, W - 4, H - 4, 14);
  g.fillStyle = kind === 'cah' ? '#f6f3ec' : '#a5281b';
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = kind === 'cah' ? 'rgba(0,0,0,0.12)' : 'rgba(255,220,170,0.35)';
  g.lineWidth = 3;
  for (let i = -H; i < W + H; i += 14) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + H, H); g.stroke(); }
  g.restore();
  g.fillStyle = kind === 'cah' ? '#141414' : '#f4ecdc';
  g.font = '900 30px "Archivo", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(kind === 'cah' ? 'CCH' : 'NCH', W / 2, H / 2);
  return c;
}
