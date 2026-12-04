'use client';

// "Bultitos": personajes originales generados por código (SVG). Nubes
// grumosas flotantes con mucha actitud: parpadean, miran a la mesa, sujetan
// sus cartas con dos bracitos y cambian de gesto según lo que pasa.

import { memo, useEffect, useMemo, useState } from 'react';

const INK = '#1d1626';

const rand = (seed) => {
  let a = (seed * 9301 + 49297) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Contorno grumoso: elipse con bultos (más grandes arriba, base más plana)
function bodyPath(seed) {
  const rnd = rand(seed);
  const n = 44;
  const cx = 50, cy = 50, rx = 38, ry = 31;
  const lumps = Array.from({ length: 3 }, () => ({ k: 3 + Math.floor(rnd() * 4), ph: rnd() * Math.PI * 2, a: 0.05 + rnd() * 0.07 }));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    let r = 1;
    for (const l of lumps) r += l.a * Math.max(0, Math.sin(l.k * t + l.ph)) * 1.6;
    const top = Math.sin(t) < 0; // en SVG, y negativa = arriba
    if (!top) r = 1 + (r - 1) * 0.35;
    let x = cx + Math.cos(t) * rx * r;
    let y = cy + Math.sin(t) * ry * r * (top ? 1.08 : 0.88);
    pts.push([x, y]);
  }
  // Curva suave pasando por los puntos medios
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let d = '';
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const m = mid(p, q);
    if (i === 0) d += `M ${mid(pts[n - 1], p).join(' ')} `;
    d += `Q ${p[0].toFixed(1)} ${p[1].toFixed(1)} ${m[0].toFixed(1)} ${m[1].toFixed(1)} `;
  }
  return d + 'Z';
}

// Cuerpo de nacho: triángulo con esquinas redondeadas, lados algo abombados
// y pequeñas irregularidades (cada uno distinto según su semilla)
function nachoPath(seed) {
  const rnd = rand(seed + 77);
  const C = [
    [50 + (rnd() - 0.5) * 6, 4 + rnd() * 3],
    [92 - rnd() * 4, 90 - rnd() * 4],
    [8 + rnd() * 4, 90 - rnd() * 4],
  ];
  const r = 0.14; // redondeo de esquinas (fracción del lado)
  const P = (i, j, t) => [C[i][0] + (C[j][0] - C[i][0]) * t, C[i][1] + (C[j][1] - C[i][1]) * t];
  const f = (p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  let d = `M ${f(P(0, 1, r))} `;
  for (let e = 0; e < 3; e++) {
    const i = e, j = (e + 1) % 3, k = (e + 2) % 3;
    // lado i→j abombado hacia fuera
    const a = P(i, j, r), b = P(j, i, r);
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const nl = Math.hypot(nx, ny) || 1;
    const bulge = 3 + rnd() * 3;
    // la normal debe apuntar hacia fuera del triángulo
    const cx = (C[0][0] + C[1][0] + C[2][0]) / 3, cy = (C[0][1] + C[1][1] + C[2][1]) / 3;
    const sgn = ((mx - cx) * nx + (my - cy) * ny) > 0 ? 1 : -1;
    d += `Q ${f([mx + (nx / nl) * bulge * sgn, my + (ny / nl) * bulge * sgn])} ${f(b)} `;
    // esquina redondeada en j
    d += `Q ${f(C[j])} ${f(P(j, k, r))} `;
  }
  return d + 'Z';
}

function nachoSpecks(seed) {
  const rnd = rand(seed + 991);
  return Array.from({ length: 22 }, () => {
    // punto aleatorio dentro del triángulo (baricéntricas)
    let u = rnd(), v = rnd();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const x = 50 + (92 - 50) * u + (8 - 50) * v;
    const y = 8 + (88 - 8) * u + (88 - 8) * v;
    return { x, y, r: 0.6 + rnd() * 1.1, dark: rnd() < 0.6 };
  }).filter(s => !(s.y > 40 && s.y < 72 && s.x > 32 && s.x < 68)); // la cara, limpia
}

export const NACHO_FLAVORS = ['#f28a2e', '#e8b856', '#d94a2b', '#7a5aa6', '#c9c25a', '#f2a65a', '#b8d36a', '#e06b4f'];

// Gestos: párpados (0 abierto..1 cerrado), cejas, boca y pupilas
const MOODS = {
  neutral: { lid: 0.1, brow: [0, 0], mouth: 'M 42 66 Q 50 70 58 66', eye: 1 },
  think: { lid: 0.15, brow: [-4, 3], mouth: 'M 46 67 Q 52 64 56 67', eye: 1, look: [-0.6, -0.9] },
  smug: { lid: 0.45, brow: [3, -3], mouth: 'M 41 66 Q 52 70 60 62', eye: 1 },
  shock: { lid: 0, brow: [-6, -6], mouth: 'M 46 64 Q 50 74 54 64 Q 50 60 46 64', eye: 1.25, pupil: 0.6 },
  happy: { lid: 0, brow: [-3, -3], mouth: 'M 38 62 Q 50 78 62 62 Q 50 68 38 62', eye: 1, closedHappy: true },
  bored: { lid: 0.6, brow: [1, 1], mouth: 'M 44 67 L 57 67', eye: 1 },
  annoyed: { lid: 0.35, brow: [5, 5], mouth: 'M 42 69 Q 50 64 58 69', eye: 1, browTilt: true },
  sad: { lid: 0.3, brow: [-2, -2], mouth: 'M 42 70 Q 50 64 58 70', eye: 1, browSad: true },
  // Irónicos
  skeptic: { lid: 0.3, brow: [-7, 3], mouth: 'M 43 67 Q 50 67 57 64', eye: 1 }, // una ceja arriba, boca torcida
  unimpressed: { lid: 0.55, brow: [2, 2], mouth: 'M 44 68 Q 50 66 56 68', eye: 1 }, // me da igual
  eyeroll: { lid: 0.3, brow: [-3, -3], mouth: 'M 44 68 L 57 66', eye: 1, roll: true }, // ojos en blanco
  raspberry: { lid: 0, brow: [-2, -4], mouth: 'M 42 64 Q 50 70 58 64', eye: 1, squint: true, tongue: true }, // pedorreta
};

function Eye({ x, mood, look, blink }) {
  const m = MOODS[mood] || MOODS.neutral;
  const r = 6.2 * (m.eye || 1);
  // Las miradas de reojo (look) mandan sobre la del gesto, salvo al pensar
  const [lx, ly] = mood === 'think' ? m.look : (look || m.look || [0, 0]);
  const pr = 2.6 * (m.pupil || 1);
  const lid = blink ? 1 : m.lid;
  if (m.closedHappy) {
    return <path d={`M ${x - 5} 50 Q ${x} 44 ${x + 5} 50`} fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />;
  }
  if (m.squint) {
    // ojos apretados > <
    const dir = x < 50 ? 1 : -1;
    return <path d={`M ${x - 5 * dir} 45 L ${x + 4 * dir} 49 L ${x - 5 * dir} 53`} fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />;
  }
  return (
    <g>
      <ellipse cx={x} cy={49} rx={r} ry={r * 1.1} fill="#fff" stroke={INK} strokeWidth="2.2" />
      <g className={m.roll ? 'blt__pupil blt__pupil--roll' : 'blt__pupil'} style={m.roll ? { transformOrigin: `${x}px 49px` } : undefined}>
        <circle cx={x + lx * 2.6} cy={49 + ly * 2.6} r={pr} fill={INK} />
        <circle cx={x + lx * 2.6 + 0.9} cy={48 + ly * 2.6} r={0.9} fill="#fff" />
      </g>
      {lid > 0.02 && (
        <path
          d={`M ${x - r - 1} ${49 - r * 1.1 - 1} L ${x + r + 1} ${49 - r * 1.1 - 1} L ${x + r + 1} ${49 - r * 1.1 + lid * r * 2.3} Q ${x} ${49 - r * 1.1 + lid * r * 2.6} ${x - r - 1} ${49 - r * 1.1 + lid * r * 2.3} Z`}
          className="blt__lid"
          stroke={INK}
          strokeWidth="2"
        />
      )}
    </g>
  );
}

function Brows({ mood }) {
  const m = MOODS[mood] || MOODS.neutral;
  const [l, r] = m.brow;
  if (m.closedHappy) return null;
  const tiltL = m.browTilt ? 4 : m.browSad ? -4 : 0;
  return (
    <g stroke={INK} strokeWidth="2.6" strokeLinecap="round">
      <line x1={36} y1={34 + l + tiltL * -0.5} x2={45} y2={34 + l + tiltL * 0.5} />
      <line x1={55} y1={34 + r + tiltL * 0.5} x2={64} y2={34 + r + tiltL * -0.5} />
    </g>
  );
}

function Crown() {
  return (
    <g className="blt__crown">
      <path d="M 38 18 L 42 8 L 47 15 L 50 5 L 53 15 L 58 8 L 62 18 Z" fill="#ffd23f" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
      <circle cx="50" cy="12" r="1.8" fill="#ff4f6d" stroke={INK} strokeWidth="1" />
    </g>
  );
}

function HeldCards({ count, back = '#9b1b30' }) {
  const n = Math.min(count, 6);
  if (!n) return null;
  return (
    <g className="blt__cards">
      {Array.from({ length: n }, (_, i) => {
        const k = i - (n - 1) / 2;
        return (
          <g key={i} transform={`rotate(${k * 11} 50 104)`}>
            <rect x={44} y={66} width={12} height={17} rx={2} fill={back} stroke={INK} strokeWidth="1.6" />
            <rect x={46} y={68} width={8} height={13} rx={1} fill="none" stroke="#f7f1e3" strokeWidth="0.8" />
          </g>
        );
      })}
    </g>
  );
}

/**
 * props:
 *  seed, color, mood, cards (nº de cartas que sujeta), crown, look [x,y],
 *  action (clave: al cambiar, da un saltito), anim ('hop'|'shake'|'spin'|'droop')
 */
function Bultito({ seed = 1, color = '#c9a3ff', shape = 'nacho', mood = 'neutral', cards = 0, crown = false, look = [0, 0.4], glance, action, anim = 'hop', size, cardBack, walking = false }) {
  const d = useMemo(() => (shape === 'nacho' ? nachoPath(seed) : bodyPath(seed)), [seed, shape]);
  const specks = useMemo(() => (shape === 'nacho' ? nachoSpecks(seed) : []), [seed, shape]);
  const [blink, setBlink] = useState(false);
  const [doAnim, setDoAnim] = useState(null);
  const [idle, setIdle] = useState(null); // mirada suelta mientras espera: { look, mood }
  const [move, setMove] = useState(null); // movimiento corporal suelto

  // Repertorio de movimientos del cuerpo mientras espera (al azar)
  useEffect(() => {
    let t;
    const MOVES = ['sway', 'lean', 'peek-l', 'peek-r', 'stretch', 'dance', 'bounce', 'tilt', 'wiggle'];
    const loop = () => {
      t = setTimeout(() => {
        setMove(MOVES[Math.floor(Math.random() * MOVES.length)]);
        t = setTimeout(() => { setMove(null); loop(); }, 1800);
      }, 2500 + Math.random() * 4000);
    };
    loop();
    return () => clearTimeout(t);
  }, []);

  // Mientras no pasa nada, de vez en cuando mira a alguien (a ti, o de reojo
  // a un lado) con cara de suficiencia o de "me aburro"
  useEffect(() => {
    if (glance) { setIdle(null); return undefined; }
    let t;
    const IDLE = [
      { look: [0, 1], mood: 'smug' }, // te mira a ti
      { look: [-1, 0.2], mood: 'skeptic' },
      { look: [1, 0.2], mood: 'unimpressed' },
      { look: [0, 1], mood: 'unimpressed' },
      null,
      null,
    ];
    const loop = () => {
      t = setTimeout(() => {
        const pick = IDLE[Math.floor(Math.random() * IDLE.length)];
        setIdle(pick);
        t = setTimeout(() => { setIdle(null); loop(); }, 1400 + Math.random() * 900);
      }, 3500 + Math.random() * 4500);
    };
    loop();
    return () => clearTimeout(t);
  }, [glance]);

  // Prioridad de la mirada: reojo hacia quien actúa > mirada suelta > reposo
  const eyeLook = glance || idle?.look || look;
  // Las miradas sueltas solo cambian el gesto si está en reposo
  const shownMood = mood === 'neutral' && idle?.mood ? idle.mood : mood;
  mood = shownMood;

  // Parpadeo a intervalos irregulares
  useEffect(() => {
    let t;
    const loop = () => {
      t = setTimeout(() => {
        setBlink(true);
        setTimeout(() => setBlink(false), 130);
        loop();
      }, 2200 + Math.random() * 3200);
    };
    loop();
    return () => clearTimeout(t);
  }, []);

  // Animación puntual cuando cambia la acción
  useEffect(() => {
    if (!action) return undefined;
    setDoAnim(anim);
    const t = setTimeout(() => setDoAnim(null), 900);
    return () => clearTimeout(t);
  }, [action]); // eslint-disable-line react-hooks/exhaustive-deps

  const delay = `${(seed % 7) * -0.37}s`;

  return (
    <div className={`blt ${walking ? 'blt--walk' : doAnim ? `blt--${doAnim}` : ''} blt--mood-${mood} ${move && !doAnim && !walking ? `blt--move-${move}` : ''}`} style={{ ...(size ? { '--blt-size': `${size}px` } : {}), '--blt-delay': delay, '--blt-color': color }}>
      <svg viewBox="0 0 100 110" className="blt__svg" aria-hidden="true">
        {/* sombra en la mesa */}
        <ellipse cx="50" cy="104" rx="26" ry="4" fill="rgba(0,0,0,0.35)" className="blt__shadow" />
        {/* piececitos (solo asoman al caminar) */}
        <g className="blt__feet">
          <ellipse className="blt__foot blt__foot--l" cx="40" cy="100" rx="7" ry="4" fill={INK} />
          <ellipse className="blt__foot blt__foot--r" cx="60" cy="100" rx="7" ry="4" fill={INK} />
        </g>
        <g className="blt__body">
          <path d={d} fill={color} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          {/* brillo y sombra interna de dibujo animado */}
          <path d={d} fill="url(#blt-shade)" opacity="0.5" />
          {shape === 'nacho' ? (
            <>
              {/* borde tostado y especias del nacho */}
              <path d={d} fill="none" stroke="rgba(120,50,10,0.35)" strokeWidth="7" strokeLinejoin="round" transform="translate(50 54) scale(0.9) translate(-50 -54)" />
              {specks.map((s, i) => (
                <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={s.dark ? 'rgba(120,30,10,0.7)' : 'rgba(255,240,200,0.8)'} />
              ))}
              <path d="M 44 18 Q 40 26 38 34" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.45" />
            </>
          ) : (
            <ellipse cx="36" cy="30" rx="9" ry="5" fill="#fff" opacity="0.45" transform="rotate(-20 36 30)" />
          )}
          {/* mofletes */}
          <ellipse cx="34" cy="60" rx="5" ry="3" fill="#ff7aa8" opacity="0.55" />
          <ellipse cx="66" cy="60" rx="5" ry="3" fill="#ff7aa8" opacity="0.55" />
          <Brows mood={mood} />
          <Eye x={41} mood={mood} look={eyeLook} blink={blink} />
          <Eye x={59} mood={mood} look={eyeLook} blink={blink} />
          <path d={(MOODS[mood] || MOODS.neutral).mouth} fill={mood === 'happy' || mood === 'shock' ? '#7a2340' : 'none'} stroke={INK} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          {(MOODS[mood] || {}).tongue && (
            <path className="blt__tongue" d="M 46 66 Q 46 76 51 76 Q 56 76 56 66 Z" fill="#ff6f91" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
          )}
          {crown && <g transform={shape === 'nacho' ? 'translate(0 -5)' : undefined}><Crown /></g>}
          {/* En el nacho, cartas y bracitos más abajo (la cara queda libre) */}
          <g transform={shape === 'nacho' ? 'translate(0 8)' : undefined}>
            <HeldCards count={cards} back={cardBack} />
            <g className="blt__arms">
              <ellipse cx={cards ? 41 : 22} cy={cards ? 78 : 72} rx="6.5" ry="5" fill={color} stroke={INK} strokeWidth="2.4" />
              <ellipse cx={cards ? 59 : 78} cy={cards ? 78 : 72} rx="6.5" ry="5" fill={color} stroke={INK} strokeWidth="2.4" />
            </g>
          </g>
        </g>
        <defs>
          <radialGradient id="blt-shade" cx="0.35" cy="0.25" r="0.9">
            <stop offset="0.55" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.45" />
          </radialGradient>
        </defs>
      </svg>
    </div>
  );
}

export default memo(Bultito);

// --- Onomatopeyas de cómic ---------------------------------------------------------------

export const ONOMAS = {
  play: ['¡ZAS!', '¡TOMA!', '¡PAF!', '¡CHAS!'],
  salto: ['¡SALTO!', '¡JA!', '¡CHÚPATE ESA!'],
  pass: ['Bah…', 'Paso', 'Meh', 'Uff'],
  skipped: ['¡¿EH?!', '¡OYE!', '¡¿QUÉ?!'],
  out: ['¡YUJUU!', '¡ME VOY!', '¡ADIÓS!'],
  think: ['Mmm…', 'Hmm…', '¿…?'],
  bored: ['Zzz', 'Bostezo…'],
  submit: ['¡LISTO!', '¡HALA!', '¡AHÍ VA!'],
  win: ['¡TOMA YA!', '¡SÍÍÍ!', '¡OLÉ!'],
};

export const pickOnoma = (kind, seed = 0) => {
  const list = ONOMAS[kind];
  if (!list) return null;
  return list[Math.abs(Math.floor(seed)) % list.length];
};

export function Onoma({ text, tone = 'yellow', id }) {
  if (!text) return null;
  const rot = ((id || 0) % 7) * 4 - 12;
  return (
    <span className={`onoma onoma--${tone}`} key={id} style={{ '--rot': `${rot}deg` }} aria-hidden="true">
      {text}
    </span>
  );
}
