'use client';

// Menú de Nachitos: un bol de barro lleno de dips (queso fundido, guacamole,
// frijoles, salsa roja, crema agria + jalapeños, pico de gallo, cilantro,
// cheddar y aceitunas) con los nachos 3D CLAVADOS en la mezcla.
// Se arrancan arrastrando, se lanzan y, al caer, se vuelven a clavar donde
// aterrizan. Los nachos de las secciones (más grandes, con etiqueta) llevan a
// cada sección con un clic o con la rueda.

import { useEffect, useRef, useState } from 'react';
import { getNachoGeometry, drawNacho } from './engine/nacho';
import { CAMERA_DISTANCE } from './engine/render';
import { useCroquetaTransition, HOME_BACKGROUND } from './TransitionLayer';
import { prefersReducedMotion } from './motion';

// --- Álgebra mínima ------------------------------------------------------------
const mul = (a, b) => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
];
const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const apply = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const wrapNear = (a, ref) => { while (a - ref > Math.PI) a -= Math.PI * 2; while (a - ref < -Math.PI) a += Math.PI * 2; return a; };

// --- Bol --------------------------------------------------------------------------
const RIM_R = 3.1;
const RIM_Y = 0.55;
const BOTTOM_Y = -1.25;
const OUT_R = RIM_R + 0.25; // labio exterior
const FOOT_R = 1.5;

// Superficie de los dips: algo abombada (el bol va "colmado")
const DIP_Y = 0.24;
const DIP_R = 2.86;
const DOME = 0.2;
const surfaceAt = (r) => DIP_Y + DOME * Math.max(0, 1 - (r / DIP_R) ** 2);

const CAM_PITCH = -0.9; // negativo = la cámara mira desde arriba hacia el bol
const CAM_DIST = 10.5;
const CAM = rotX(CAM_PITCH);
const CAM_SHIFT = [0, -0.2, 0];

const GRAVITY = 14;

// --- Dips (zonas sobre la superficie, en coordenadas x/z del mundo) -------------
// z negativa = hacia la cámara
const DIPS = {
  queso: { base: '#f1dfa8', hi: '#fff8e2', shade: '#cfae62', chunks: null },
  guac: { base: '#7ea33a', hi: '#b9d872', shade: '#4d6d22', chunks: ['#3f5f1b', '#a7c95f'] },
  frijol: { base: '#6e4128', hi: '#9a6443', shade: '#3f2314', chunks: ['#2f1a0f', '#8a5536'] },
  salsa: { base: '#c63a1f', hi: '#f0704d', shade: '#7c1d0e', chunks: ['#f4efe4', '#3f8f2f'] },
  crema: { base: '#f9f6ee', hi: '#ffffff', shade: '#d6cfbf', chunks: null },
};
const ZONES = [
  { kind: 'guac', x: -1.15, z: 0.25, r: 1.5, p: 0.4, q: 2.1 },
  { kind: 'frijol', x: 0.35, z: 1.6, r: 0.95, p: 1.7, q: 0.3 },
  { kind: 'salsa', x: 1.45, z: 0.45, r: 0.95, p: 2.6, q: 1.2 },
  { kind: 'crema', x: 0.15, z: -0.45, r: 0.62, p: 0.9, q: 3.3 },
];
const zoneR = (zn, th) => zn.r * (1 + 0.13 * Math.sin(3 * th + zn.p) + 0.06 * Math.sin(7 * th + zn.q));
const inZone = (zn, x, z) => {
  const dx = x - zn.x, dz = z - zn.z;
  return Math.hypot(dx, dz) < zoneR(zn, Math.atan2(dz, dx));
};
const dipAt = (x, z) => {
  for (let i = ZONES.length - 1; i >= 0; i--) if (inZone(ZONES[i], x, z)) return ZONES[i].kind;
  return 'queso';
};

// Sitios de partida: las secciones delante y en el centro, el resto alrededor
const PIECE_SLOTS = [[-0.75, -0.75], [0.85, -0.55], [-1.55, 0.75], [1.5, 0.95]];

export default function NachoBowl({ pieces }) {
  const canvasRef = useRef(null);
  const labelRefs = useRef({});
  const transition = useCroquetaTransition();
  const transitionRef = useRef(transition);
  transitionRef.current = transition;
  const [hover, setHover] = useState(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const reduced = prefersReducedMotion();
    const mobile = window.innerWidth < 640;
    let W = 0, H = 0, dpr = 1, unit = 1, cx = 0, cy = 0;

    const rnd = (() => { let a = 12345; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();

    // --- Nachos ---------------------------------------------------------------
    const fillers = mobile ? 8 : 12;
    const bodies = [];
    const slots = [];
    pieces.forEach((p, i) => {
      const s = PIECE_SLOTS[i % PIECE_SLOTS.length];
      slots.push([s[0] + (rnd() - 0.5) * 0.2, s[1] + (rnd() - 0.5) * 0.2]);
    });
    for (let i = 0; i < fillers; i++) {
      // corona alrededor del borde y algunos hacia el centro-fondo
      let best = null;
      for (let t = 0; t < 30; t++) {
        const a = (i / fillers) * Math.PI * 2 + 0.35 + (rnd() - 0.5) * 0.5;
        const r = i % 4 === 3 ? 0.6 + rnd() * 0.8 : 1.85 + rnd() * 0.45;
        const c = [Math.cos(a) * r, Math.sin(a) * r];
        const d = Math.min(...slots.map(s => Math.hypot(s[0] - c[0], s[1] - c[1])), 9);
        if (!best || d > best.d) best = { c, d };
        if (d > 0.95) break;
      }
      slots.push(best.c);
    }
    pieces.forEach((p, i) => {
      bodies.push({
        id: p.slug,
        piece: p,
        geo: getNachoGeometry(p.seed, { segments: 24, rings: 3, specks: 70 }),
        size: p.kind === 'game' ? 1.02 : 0.88,
        slot: slots[i],
      });
    });
    for (let i = 0; i < fillers; i++) {
      bodies.push({
        id: `f${i}`,
        geo: getNachoGeometry(101 + i * 5, { segments: 12, rings: 2, specks: 0 }),
        size: 0.7 + rnd() * 0.12,
        slot: slots[pieces.length + i],
      });
    }
    bodies.forEach((b) => {
      b.tip = Math.max(...b.geo.verts.map(v => v[1])); // la punta (esquina +Y local)
      // pose de "clavado": punta abajo, de cara a la cámara, algo inclinado
      b.th = (rnd() - 0.5) * (b.piece ? 0.5 : 1.3);
      b.tt = -Math.PI / 2 + 0.18 + rnd() * 0.3;
      b.td = 0.4 + rnd() * 0.12;
      b.seedm = rnd() * 10;
      b.v = [0, 0, 0];
      b.av = [0, 0, 0];
      b.mound = 1;
    });
    const pieceBodies = bodies.filter(b => b.piece);

    // ¿Volvemos de una sección? Ese nacho cae al bol; los demás ya están clavados
    const ret = typeof window !== 'undefined' ? window.__nachoReturn : null;
    const returning = ret && Date.now() - ret.at < 6000 ? bodies.find(b => b.piece?.slug === ret.slug) : null;
    if (ret) window.__nachoReturn = null;

    let grabbed = null;
    let raf = 0;
    let wheel = { body: null, acc: 0, timer: 0 };
    let bowlBack = null, bowlFront = null, scene = null;
    let sceneDirty = true;

    const focal = () => unit * CAMERA_DISTANCE;
    const project = (P) => {
      const q = apply(CAM, P);
      const z = q[2] + CAM_DIST;
      const f = focal() / z;
      return [cx + (q[0] + CAM_SHIFT[0]) * f, cy - (q[1] + CAM_SHIFT[1]) * f, z];
    };
    // Punto del mundo bajo el puntero en el plano horizontal y = planeY
    const unproject = (sx, sy, planeY) => {
      const f = focal();
      const dirC = [(sx - cx) / f, -(sy - cy) / f, 1];
      const inv = [CAM[0], CAM[3], CAM[6], CAM[1], CAM[4], CAM[7], CAM[2], CAM[5], CAM[8]];
      const o = apply(inv, [-CAM_SHIFT[0], -CAM_SHIFT[1], -CAM_DIST]);
      const d = apply(inv, dirC);
      const t = (planeY - o[1]) / (d[1] || 1e-6);
      return [o[0] + d[0] * t, planeY, o[2] + d[2] * t];
    };

    const orient = (b) => mul(rotY(b.heading), mul(rotX(-Math.PI / 2 + b.tilt), rotZ(b.spin)));

    // --- Clavado ----------------------------------------------------------------
    const sideLean = (x) => clamp(x / DIP_R, -1, 1) * 0.42; // los de los lados se abren hacia fuera
    // Coloca el centro del nacho a partir del punto de inserción y la profundidad
    const poseCenter = (b, depth) => {
      const up = apply(orient(b), [0, -1, 0]); // de la punta hacia el centro
      const k = (b.tip - depth) * b.size;
      return [b.I[0] + up[0] * k, b.I[1] + up[1] * k, b.I[2] + up[2] * k];
    };
    const updateStuck = (b) => {
      const s = Math.min(1, b.settle);
      const e = easeOutCubic(s);
      const eb = easeOutBack(s);
      b.heading = lerp(b.from.h, b.th, e);
      b.tilt = lerp(b.from.t, b.tt, e);
      b.spin = lerp(b.from.s, b.ts, e);
      b.depth = b.td * Math.min(1.12, eb);
      b.mound = eb;
      const c = poseCenter(b, b.depth);
      b.p = s < 1 ? [lerp(b.fromP[0], c[0], e), lerp(b.fromP[1], c[1], e), lerp(b.fromP[2], c[2], e)] : c;
    };
    // Busca hueco junto al punto de caída (sin meterse dentro de otro nacho)
    const freeSpot = (b, x, z) => {
      for (let it = 0; it < 6; it++) {
        let moved = false;
        for (const o of bodies) {
          if (o === b || o.state !== 'stuck') continue;
          const dx = x - o.I[0], dz = z - o.I[2];
          const d = Math.hypot(dx, dz);
          const min = 0.42 * (b.size + o.size);
          if (d < min) {
            const a = d > 1e-3 ? Math.atan2(dz, dx) : rnd() * Math.PI * 2;
            x = o.I[0] + Math.cos(a) * min;
            z = o.I[2] + Math.sin(a) * min;
            moved = true;
          }
        }
        const r = Math.hypot(x, z), maxR = DIP_R - 0.45;
        if (r > maxR) { x *= maxR / r; z *= maxR / r; }
        if (!moved) break;
      }
      return [x, z];
    };
    const stick = (b, x, z, speed, animate) => {
      [x, z] = freeSpot(b, x, z);
      b.state = 'stuck';
      b.I = [x, surfaceAt(Math.hypot(x, z)), z];
      b.dip = dipAt(x, z);
      b.ts = sideLean(x) + (rnd() - 0.5) * 0.25;
      b.td = clamp(0.38 + speed * 0.012, 0.38, 0.56);
      b.v = [0, 0, 0];
      b.av = [0, 0, 0];
      if (animate) {
        b.from = { h: wrapNear(b.heading, b.th), t: wrapNear(b.tilt, b.tt), s: wrapNear(b.spin, b.ts) };
        b.fromP = b.p.slice();
        b.settle = 0;
      } else {
        b.from = { h: b.th, t: b.tt, s: b.ts };
        b.heading = b.th; b.tilt = b.tt; b.spin = b.ts;
        b.settle = 1;
      }
      updateStuck(b);
      sceneDirty = true;
    };
    const launch = (b, p, wait) => {
      b.state = 'fly';
      b.p = p;
      b.v = [0, 0, 0];
      b.heading = b.th; b.tilt = b.tt + 0.25; b.spin = (rnd() - 0.5) * 0.6;
      b.av = [(rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 1.2];
      b.wait = wait;
      b.mound = 0;
    };

    // Situación inicial
    bodies.forEach((b, i) => {
      if (reduced) { stick(b, b.slot[0], b.slot[1], 0, false); return; }
      if (returning) {
        if (b === returning) launch(b, [b.slot[0], 7, b.slot[1]], 0.35);
        else stick(b, b.slot[0], b.slot[1], 0, false);
        return;
      }
      // al cargar, caen uno tras otro y se van clavando ("plop")
      launch(b, [b.slot[0], 4.5 + rnd() * 0.5, b.slot[1]], 0.15 + i * 0.07);
    });

    // --- Física -------------------------------------------------------------
    const step = (dt) => {
      for (const b of bodies) {
        if (grabbed?.body === b && grabbed.out) continue;
        if (b.state === 'stuck') {
          if (b.settle < 1) {
            b.settle += dt / 0.26;
            updateStuck(b);
            if (b.settle >= 1) sceneDirty = true;
          }
          continue;
        }
        if (b.wait > 0) { b.wait -= dt; continue; }
        b.v[1] -= GRAVITY * dt;
        b.p[0] += b.v[0] * dt; b.p[1] += b.v[1] * dt; b.p[2] += b.v[2] * dt;
        b.heading += b.av[0] * dt;
        b.tilt += b.av[1] * dt;
        b.spin += b.av[2] * dt;
        // el bol contiene (si no, se perderían por la mesa)
        const r = Math.hypot(b.p[0], b.p[2]);
        const maxR = DIP_R - 0.4;
        if (r > maxR && b.p[1] < RIM_Y + 1.5) {
          b.p[0] *= maxR / r; b.p[2] *= maxR / r;
          const vr = (b.v[0] * b.p[0] + b.v[2] * b.p[2]) / maxR;
          if (vr > 0) { b.v[0] -= (b.p[0] / maxR) * vr * 1.5; b.v[2] -= (b.p[2] / maxR) * vr * 1.5; }
        }
        // ¿llega a la mezcla? se clava
        const land = surfaceAt(Math.hypot(b.p[0], b.p[2])) + (b.tip - b.td) * b.size * 0.85;
        if (b.p[1] <= land && b.v[1] < 0) stick(b, b.p[0], b.p[2], Math.hypot(b.v[0], b.v[1], b.v[2]), true);
      }
    };
    const busy = () => !!grabbed || bodies.some(b => b.state !== 'stuck' || b.settle < 1);

    // --- Dibujo: capas estáticas ---------------------------------------------
    const ring = (y, r, n = 48) => Array.from({ length: n }, (_, i) => {
      const t = (i / n) * Math.PI * 2;
      return project([Math.cos(t) * r, y, Math.sin(t) * r]);
    });
    const pathOf = (c, pts) => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); };

    // Pinta una capa estática recortada al tamaño del bol (copiar un lienzo de
    // pantalla completa en cada fotograma cuesta mucho)
    const renderLayer = (fn) => {
      const pts = [...ring(RIM_Y + 0.1, OUT_R + 0.3, 24), ...ring(BOTTOM_Y - 0.4, 2.8, 24)];
      const pad = 30 * dpr;
      const x = Math.max(0, Math.floor(Math.min(...pts.map(p => p[0])) - pad));
      const y = Math.max(0, Math.floor(Math.min(...pts.map(p => p[1])) - pad));
      const x2 = Math.min(W, Math.ceil(Math.max(...pts.map(p => p[0])) + pad));
      const y2 = Math.min(H, Math.ceil(Math.max(...pts.map(p => p[1])) + pad * 2));
      const layer = document.createElement('canvas');
      layer.width = Math.max(1, x2 - x);
      layer.height = Math.max(1, y2 - y);
      const c = layer.getContext('2d');
      c.translate(-x, -y);
      fn(c);
      return { canvas: layer, x, y };
    };

    // Ingredientes sueltos por encima (posiciones fijas, generadas una vez)
    const toppings = [];
    {
      const tr = (() => { let a = 777; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
      const spot = (rmax = DIP_R - 0.25) => { const a = tr() * Math.PI * 2, r = Math.sqrt(tr()) * rmax; return [Math.cos(a) * r, Math.sin(a) * r]; };
      const add = (kind, n, extra) => { for (let i = 0; i < n; i++) { const [x, z] = spot(); toppings.push({ kind, x, z, rot: tr() * Math.PI * 2, s: 0.85 + tr() * 0.35, k: tr(), ...extra }); } };
      add('jalapeno', mobile ? 9 : 13);
      add('tomate', 46);
      add('cebolla', 24);
      add('cilantro', 24);
      add('cheddar', 30);
      add('aceituna', 9);
      toppings.forEach((t) => { t.y = surfaceAt(Math.hypot(t.x, t.z)) + 0.035; });
      toppings.sort((a, b) => b.z - a.z); // del fondo hacia delante
    }

    const drawDips = (c) => {
      const f = focal();
      // disco base: queso fundido
      const edge = ring(DIP_Y, DIP_R, 64);
      c.save();
      pathOf(c, edge);
      c.clip();
      const [tx, ty] = project([0, DIP_Y + DOME, 0]);
      const R0 = DIP_R * f / CAM_DIST;
      const q = DIPS.queso;
      const g0 = c.createRadialGradient(tx - R0 * 0.3, ty - R0 * 0.25, 0, tx, ty, R0 * 1.15);
      g0.addColorStop(0, q.hi); g0.addColorStop(0.45, q.base); g0.addColorStop(1, q.shade);
      c.fillStyle = g0;
      c.fillRect(tx - R0 * 1.5, ty - R0, R0 * 3, R0 * 2);
      // vetas brillantes del queso
      c.strokeStyle = 'rgba(255,250,235,0.55)';
      c.lineWidth = 2.2 * dpr;
      c.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        const a = i * 0.7 + 0.3, r = 0.6 + (i % 4) * 0.5;
        const pts = [0, 1, 2, 3].map(k => project([Math.cos(a + k * 0.18) * (r + k * 0.05), surfaceAt(r) + 0.02, Math.sin(a + k * 0.18) * (r + k * 0.05)]));
        c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
        c.bezierCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
        c.stroke();
      }
      // zonas: guacamole, frijoles, salsa, crema
      for (const zn of ZONES) {
        const d = DIPS[zn.kind];
        const pts = [];
        for (let i = 0; i < 40; i++) {
          const th = (i / 40) * Math.PI * 2;
          const rr = zoneR(zn, th);
          const x = zn.x + Math.cos(th) * rr, z = zn.z + Math.sin(th) * rr;
          pts.push(project([x, surfaceAt(Math.hypot(x, z)) + 0.04, z]));
        }
        const [zx, zy, zz] = project([zn.x, surfaceAt(Math.hypot(zn.x, zn.z)) + 0.1, zn.z]);
        const zr = zn.r * f / zz;
        // sombra de contacto sobre el queso
        c.save();
        c.translate(0, 3 * dpr);
        pathOf(c, pts);
        c.fillStyle = 'rgba(90,50,10,0.22)';
        c.fill();
        c.restore();
        const g = c.createRadialGradient(zx - zr * 0.35, zy - zr * 0.35, 0, zx, zy, zr * 1.25);
        g.addColorStop(0, d.hi); g.addColorStop(0.5, d.base); g.addColorStop(1, d.shade);
        c.fillStyle = g;
        pathOf(c, pts);
        c.fill();
        // textura
        if (zn.kind === 'guac' || zn.kind === 'frijol') {
          const tr = (() => { let a = Math.round(zn.p * 1000) + 1; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
          for (let i = 0; i < 70; i++) {
            const a = tr() * Math.PI * 2, r = Math.sqrt(tr()) * zn.r * 0.92;
            const x = zn.x + Math.cos(a) * r, z = zn.z + Math.sin(a) * r;
            if (!inZone(zn, x, z) || Math.hypot(x, z) > DIP_R) continue;
            const [px, py, pz] = project([x, surfaceAt(Math.hypot(x, z)) + 0.05, z]);
            const s = (0.025 + tr() * 0.035) * f / pz;
            c.fillStyle = d.chunks[i % 2];
            c.globalAlpha = 0.55;
            c.beginPath(); c.ellipse(px, py, s, s * 0.7, tr() * 3, 0, Math.PI * 2); c.fill();
          }
          c.globalAlpha = 1;
        }
        if (zn.kind === 'crema' || zn.kind === 'salsa') {
          // remolino de cuchara
          c.strokeStyle = zn.kind === 'crema' ? 'rgba(200,190,170,0.6)' : 'rgba(255,150,120,0.45)';
          c.lineWidth = 1.6 * dpr;
          c.beginPath();
          for (let i = 0; i <= 30; i++) {
            const th = i * 0.42, rr = zn.r * 0.7 * (i / 30);
            const x = zn.x + Math.cos(th) * rr, z = zn.z + Math.sin(th) * rr;
            const [px, py] = project([x, surfaceAt(Math.hypot(x, z)) + 0.06, z]);
            if (i) c.lineTo(px, py); else c.moveTo(px, py);
          }
          c.stroke();
        }
        // brillo húmedo
        c.fillStyle = 'rgba(255,255,255,0.28)';
        c.beginPath();
        c.ellipse(zx - zr * 0.3, zy - zr * 0.22, zr * 0.28, zr * 0.09, -0.25, 0, Math.PI * 2);
        c.fill();
      }
      // ingredientes sueltos
      for (const t of toppings) {
        const [px, py, pz] = project([t.x, t.y, t.z]);
        const u = f / pz;
        c.save();
        c.translate(px, py);
        c.scale(1, 0.8);
        c.rotate(t.rot);
        if (t.kind === 'jalapeno') {
          const r = 0.16 * t.s * u;
          c.fillStyle = 'rgba(40,30,0,0.25)';
          c.beginPath(); c.arc(1.5 * dpr, 2.5 * dpr, r, 0, Math.PI * 2); c.fill();
          c.fillStyle = '#3d7322';
          c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
          c.fillStyle = '#a3c35d';
          c.beginPath(); c.arc(0, 0, r * 0.8, 0, Math.PI * 2); c.fill();
          c.fillStyle = '#e3ebb2';
          c.beginPath(); c.arc(0, 0, r * 0.42, 0, Math.PI * 2); c.fill();
          c.fillStyle = '#f6f1d0';
          for (let k = 0; k < 6; k++) {
            const a = k * 1.05;
            c.beginPath(); c.ellipse(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.11, r * 0.07, a, 0, Math.PI * 2); c.fill();
          }
          c.strokeStyle = 'rgba(255,255,255,0.5)';
          c.lineWidth = 1.2 * dpr;
          c.beginPath(); c.arc(0, 0, r * 0.9, 3.6, 4.6); c.stroke();
        } else if (t.kind === 'tomate' || t.kind === 'cebolla') {
          const s = (t.kind === 'tomate' ? 0.075 : 0.06) * t.s * u;
          c.fillStyle = t.kind === 'tomate' ? (t.k > 0.5 ? '#d8402a' : '#b92e1c') : '#f3efe4';
          c.fillRect(-s / 2, -s / 2, s, s);
          c.fillStyle = t.kind === 'tomate' ? 'rgba(255,150,120,0.7)' : 'rgba(255,255,255,0.9)';
          c.fillRect(-s / 2, -s / 2, s * 0.5, s * 0.35);
        } else if (t.kind === 'cilantro') {
          const s = 0.04 * t.s * u;
          c.fillStyle = t.k > 0.5 ? '#2f7a2a' : '#3f9334';
          for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(Math.cos(k * 2.1) * s, Math.sin(k * 2.1) * s, s, 0, Math.PI * 2); c.fill(); }
        } else if (t.kind === 'cheddar') {
          const s = 0.16 * t.s * u;
          c.strokeStyle = t.k > 0.5 ? '#f2a23c' : '#e8892a';
          c.lineWidth = 0.035 * u;
          c.lineCap = 'round';
          c.beginPath(); c.moveTo(-s / 2, 0); c.quadraticCurveTo(0, s * 0.25 * (t.k - 0.5), s / 2, 0); c.stroke();
        } else if (t.kind === 'aceituna') {
          const r = 0.07 * t.s * u;
          c.strokeStyle = '#26211d';
          c.lineWidth = r * 0.65;
          c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
        }
        c.restore();
      }
      c.restore();
      // sombra en el borde (la mezcla se hunde contra la pared)
      c.strokeStyle = 'rgba(70,35,10,0.35)';
      c.lineWidth = 5 * dpr;
      pathOf(c, edge);
      c.stroke();
    };

    // Pared exterior del bol a la altura y (cono del labio al pie)
    const wallR = (y) => lerp(FOOT_R, OUT_R, clamp((y - (BOTTOM_Y - 0.25)) / (RIM_Y + 0.05 - (BOTTOM_Y - 0.25)), 0, 1));
    const silhouette = () => {
      const rim = ring(RIM_Y + 0.05, OUT_R);
      const foot = ring(BOTTOM_Y - 0.25, FOOT_R);
      return hull([...rim, ...foot].map(p => [p[0], p[1]]));
    };

    const drawBowlBack = (c) => {
      const sil = silhouette();
      // sombra en la mesa
      const sh = ring(BOTTOM_Y - 0.3, 2.9);
      const shX = sh.reduce((t, p) => t + p[0], 0) / sh.length;
      const shY = sh.reduce((t, p) => t + p[1], 0) / sh.length + 12 * dpr;
      const shR = (Math.max(...sh.map(p => p[0])) - Math.min(...sh.map(p => p[0]))) / 2;
      const sg = c.createRadialGradient(shX, shY, 0, shX, shY, shR);
      sg.addColorStop(0, 'rgba(25,10,2,0.65)');
      sg.addColorStop(0.6, 'rgba(25,10,2,0.3)');
      sg.addColorStop(1, 'rgba(25,10,2,0)');
      c.fillStyle = sg;
      c.save();
      c.translate(shX, shY);
      c.scale(1, 0.4);
      c.translate(-shX, -shY);
      c.beginPath();
      c.arc(shX, shY, shR, 0, Math.PI * 2);
      c.fill();
      c.restore();
      // cuerpo del bol (barro vidriado)
      const minY = Math.min(...sil.map(p => p[1])), maxY = Math.max(...sil.map(p => p[1]));
      const g = c.createLinearGradient(0, minY, 0, maxY);
      g.addColorStop(0, '#d98a52');
      g.addColorStop(0.5, '#a95a2c');
      g.addColorStop(1, '#4f2410');
      c.fillStyle = g;
      pathOf(c, sil);
      c.fill();
      // interior (vidriado crema)
      const inner = ring(RIM_Y, RIM_R);
      const [ix, iy] = project([0, RIM_Y, RIM_R * 0.4]);
      const gi = c.createRadialGradient(ix, iy, 0, ix, iy, unit * 3.2);
      gi.addColorStop(0, '#8c6a4a');
      gi.addColorStop(1, '#ecdcc2');
      c.fillStyle = gi;
      pathOf(c, inner);
      c.fill();
      drawDips(c);
    };

    const drawBowlFront = (c) => {
      const n = 48;
      const arc = (y, r) => {
        const out = [];
        for (let i = 0; i <= n / 2; i++) {
          const t = Math.PI + (i / (n / 2)) * Math.PI; // de izquierda a derecha por delante
          out.push(project([Math.cos(t) * r, y, Math.sin(t) * r]));
        }
        return out;
      };
      const front = arc(RIM_Y, RIM_R);
      const outer = arc(RIM_Y + 0.05, OUT_R);
      const sil = silhouette();
      c.save();
      c.beginPath();
      front.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
      c.lineTo(W, front[front.length - 1][1]);
      c.lineTo(W, H);
      c.lineTo(0, H);
      c.lineTo(0, front[0][1]);
      c.closePath();
      c.clip();
      const minY = Math.min(...sil.map(p => p[1])), maxY = Math.max(...sil.map(p => p[1]));
      const g = c.createLinearGradient(0, minY, 0, maxY);
      g.addColorStop(0, '#e9a066');
      g.addColorStop(0.4, '#bf6a35');
      g.addColorStop(1, '#5a2a12');
      c.fillStyle = g;
      pathOf(c, sil);
      c.fill();
      // franja de talavera (azul cobalto con puntitos)
      const y1 = RIM_Y - 0.3, y2 = RIM_Y - 0.62;
      const a1 = arc(y1, wallR(y1)), a2 = arc(y2, wallR(y2));
      c.fillStyle = '#1d4b9a';
      c.beginPath();
      a1.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
      for (let i = a2.length - 1; i >= 0; i--) c.lineTo(a2[i][0], a2[i][1]);
      c.closePath();
      c.fill();
      c.strokeStyle = '#f4ead6';
      c.lineWidth = 1.6 * dpr;
      [a1, a2].forEach((a) => { c.beginPath(); a.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke(); });
      const ym = (y1 + y2) / 2, am = arc(ym, wallR(ym));
      c.fillStyle = '#f4ead6';
      for (let i = 1; i < am.length - 1; i += 2) {
        c.beginPath(); c.arc(am[i][0], am[i][1], 2.2 * dpr, 0, Math.PI * 2); c.fill();
      }
      // brillo del vidriado
      const lx = project([-OUT_R * 0.55, RIM_Y - 0.5, -OUT_R * 0.75]);
      const lg = c.createRadialGradient(lx[0], lx[1], 0, lx[0], lx[1], unit * 1.2);
      lg.addColorStop(0, 'rgba(255,235,210,0.35)');
      lg.addColorStop(1, 'rgba(255,235,210,0)');
      c.fillStyle = lg;
      pathOf(c, sil);
      c.fill();
      c.restore();
      // labio del borde
      c.strokeStyle = '#f2dcc0';
      c.lineWidth = 4 * dpr;
      c.beginPath();
      outer.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
      c.stroke();
      c.strokeStyle = 'rgba(60,25,5,0.35)';
      c.lineWidth = 2 * dpr;
      c.beginPath();
      front.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
      c.stroke();
    };

    // --- Dibujo: nachos ------------------------------------------------------
    const drawRaw = (c, b) => {
      const R = mul(CAM, orient(b));
      const q = apply(CAM, b.p);
      if (b.piece) {
        const [sx, sy] = project(b.p);
        const rad = b.size * focal() / (q[2] + CAM_DIST) * 1.25;
        const g = c.createRadialGradient(sx, sy, 0, sx, sy, rad);
        const strong = b.piece.kind === 'game';
        g.addColorStop(0, strong ? 'rgba(255,170,60,0.5)' : 'rgba(255,255,255,0.16)');
        g.addColorStop(1, 'rgba(255,170,60,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(sx, sy, rad, 0, Math.PI * 2);
        c.fill();
      }
      b.box = drawNacho(c, b.geo, {
        cx, cy, unit, rotation: R, dist: CAM_DIST,
        offset: [q[0] + CAM_SHIFT[0], q[1] + CAM_SHIFT[1], q[2]],
        size: b.size, scale: dpr, specks: !!b.piece, stroke: !!b.piece,
      });
    };

    // Montoncito de dip alrededor del nacho clavado (tapa el corte)
    const drawMound = (c, b) => {
      const m = b.mound;
      if (m <= 0.02) return;
      const d = DIPS[b.dip] || DIPS.queso;
      const [sx, sy, z] = project([b.I[0], b.I[1] + 0.02, b.I[2] - 0.06]);
      const rad = 0.36 * b.size * m * focal() / z;
      c.save();
      c.translate(sx, sy);
      c.scale(1, 0.5);
      const g = c.createRadialGradient(-rad * 0.3, -rad * 0.55, 0, 0, 0, rad * 1.1);
      g.addColorStop(0, d.hi); g.addColorStop(0.55, d.base); g.addColorStop(1, d.shade);
      c.fillStyle = g;
      c.beginPath();
      const k = b.seedm;
      for (let i = 0; i <= 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const rr = rad * (1 + 0.14 * Math.sin(a * 3 + k) + 0.08 * Math.sin(a * 5 + k * 2));
        if (i) c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      c.closePath();
      c.fill();
      if (d.chunks) {
        c.fillStyle = d.chunks[0];
        c.beginPath(); c.arc(-rad * 0.4, rad * 0.1, rad * 0.12, 0, Math.PI * 2); c.fill();
        c.fillStyle = d.chunks[1];
        c.beginPath(); c.arc(rad * 0.35, -rad * 0.15, rad * 0.1, 0, Math.PI * 2); c.fill();
      }
      c.fillStyle = 'rgba(255,255,255,0.4)';
      c.beginPath(); c.ellipse(-rad * 0.2, -rad * 0.45, rad * 0.35, rad * 0.14, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    };

    // Nacho clavado: se dibuja solo lo que asoma por encima de la mezcla
    const drawStuck = (c, b) => {
      const M = orient(b);
      const nrm = apply(M, [0, 0, 1]);
      const hl = Math.hypot(nrm[0], nrm[2]);
      c.save();
      if (hl > 0.15) {
        const dx = -nrm[2] / hl, dz = nrm[0] / hl; // línea del corte (horizontal, en el plano del nacho)
        const I = b.I;
        const p1 = project([I[0] - dx, I[1], I[2] - dz]);
        const p2 = project([I[0] + dx, I[1], I[2] + dz]);
        const pu = project([I[0], I[1] + 1, I[2]]);
        let ux = p2[0] - p1[0], uy = p2[1] - p1[1];
        const ul = Math.hypot(ux, uy) || 1;
        ux /= ul; uy /= ul;
        let nx = -uy, ny = ux;
        if ((pu[0] - p1[0]) * nx + (pu[1] - p1[1]) * ny < 0) { nx = -nx; ny = -ny; }
        const L = 5000;
        c.beginPath();
        c.moveTo(p1[0] - ux * L, p1[1] - uy * L);
        c.lineTo(p1[0] + ux * L, p1[1] + uy * L);
        c.lineTo(p1[0] + ux * L + nx * L, p1[1] + uy * L + ny * L);
        c.lineTo(p1[0] - ux * L + nx * L, p1[1] - uy * L + ny * L);
        c.closePath();
        c.clip();
      }
      drawRaw(c, b);
      c.restore();
      drawMound(c, b);
    };

    const zOf = (b) => apply(CAM, b.p)[2];
    const stuckSorted = () => bodies.filter(b => b.state === 'stuck' && !(grabbed?.body === b && grabbed.out)).sort((a, c) => zOf(c) - zOf(a));

    const drawScene = (c) => {
      if (bowlBack) c.drawImage(bowlBack.canvas, bowlBack.x, bowlBack.y);
      for (const b of stuckSorted()) drawStuck(c, b);
      if (bowlFront) c.drawImage(bowlFront.canvas, bowlFront.x, bowlFront.y);
    };

    // Toda la parte quieta (bol + nachos clavados) en un solo lienzo recortado:
    // al arrastrar un nacho solo se redibuja ese
    const buildScene = () => {
      let x1 = bowlBack.x, y1 = bowlBack.y;
      let x2 = bowlBack.x + bowlBack.canvas.width, y2 = bowlBack.y + bowlBack.canvas.height;
      for (const b of bodies) {
        if (b.state !== 'stuck') continue;
        const [sx, sy, z] = project(b.p);
        const rr = (b.tip + 0.4) * b.size * focal() / z;
        x1 = Math.min(x1, sx - rr); y1 = Math.min(y1, sy - rr);
        x2 = Math.max(x2, sx + rr); y2 = Math.max(y2, sy + rr);
      }
      x1 = Math.max(0, Math.floor(x1)); y1 = Math.max(0, Math.floor(y1));
      x2 = Math.min(W, Math.ceil(x2)); y2 = Math.min(H, Math.ceil(y2));
      const layer = scene?.canvas || document.createElement('canvas');
      layer.width = Math.max(1, x2 - x1);
      layer.height = Math.max(1, y2 - y1);
      const c = layer.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, layer.width, layer.height);
      c.translate(-x1, -y1);
      drawScene(c);
      scene = { canvas: layer, x: x1, y: y1 };
      sceneDirty = false;
    };

    const draw = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const settling = bodies.some(b => b.state === 'stuck' && b.settle < 1);
      if (settling) {
        drawScene(ctx);
      } else {
        if (sceneDirty || !scene) buildScene();
        ctx.drawImage(scene.canvas, scene.x, scene.y);
      }
      // los que vuelan (y el que tienes en la mano), por encima
      const flying = bodies
        .filter(b => b.state === 'fly' && !(b.wait > 0) && grabbed?.body !== b)
        .sort((a, c) => zOf(c) - zOf(a));
      for (const b of flying) drawRaw(ctx, b);
      if (grabbed?.out) drawRaw(ctx, grabbed.body);
      placeLabels();
    };

    // Etiquetas: solo aparecen (poco a poco) cuando el puntero o el dedo se
    // acerca a su nacho; se apartan entre ellas si se solapan
    let pointer = null; // [x, y] en px del lienzo, o null si no hay
    let pointerTimer = 0;
    const NEAR = 40, FAR = 170; // px CSS: a NEAR del nacho, visible del todo; más allá de FAR, oculta
    const placeLabels = () => {
      const placed = [];
      const items = pieceBodies
        .map((b) => {
          const el = labelRefs.current[b.id];
          if (!el) return null;
          const [nx, ny, nz] = project(b.p);
          let vis = 0;
          if (!(b.wait > 0)) {
            if (grabbed?.body === b) vis = 1;
            else if (pointer) {
              const rad = b.size * focal() / nz * 0.6;
              const d = Math.max(0, Math.hypot(pointer[0] - nx, pointer[1] - ny) - rad) / dpr;
              vis = clamp(1 - (d - NEAR) / (FAR - NEAR), 0, 1);
            }
          }
          if (b.vis !== vis) {
            b.vis = vis;
            el.style.opacity = vis.toFixed(3);
            el.style.pointerEvents = vis > 0.4 ? 'auto' : 'none';
            el.style.setProperty('--near', vis.toFixed(3));
          }
          if (vis <= 0) return null;
          const [sx, sy] = project([b.p[0], b.p[1] + 0.95 * b.size, b.p[2]]);
          if (!b.labelSize) b.labelSize = [el.offsetWidth, el.offsetHeight];
          return { b, el, x: sx / dpr, y: sy / dpr, w: b.labelSize[0], h: b.labelSize[1] };
        })
        .filter(Boolean)
        .sort((a, c) => (a.b.piece.kind === 'game' ? -1 : 0) - (c.b.piece.kind === 'game' ? -1 : 0) || c.y - a.y);
      for (const it of items) {
        let y = it.y;
        for (let tries = 0; tries < 8; tries++) {
          const clash = placed.find(p => Math.abs(p.x - it.x) < (p.w + it.w) / 2 + 4 && Math.abs(p.y - y) < (p.h + it.h) / 2 + 4);
          if (!clash) break;
          y = clash.y - (clash.h + it.h) / 2 - 6;
        }
        placed.push({ x: it.x, y, w: it.w, h: it.h });
        it.el.style.transform = `translate(${it.x}px, ${y}px) translate(-50%, -100%)`;
      }
    };

    let last = performance.now();
    const frame = (now) => {
      raf = 0;
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      step(dt / 2);
      step(dt / 2);
      draw();
      if (busy()) schedule();
    };
    const schedule = () => {
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      // Resolución limitada: el 3D no necesita retina completa para verse bien
      dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.35);
      W = Math.round(r.width * dpr);
      H = Math.round(r.height * dpr);
      canvas.width = W;
      canvas.height = H;
      const half = Math.min(W * (W < 900 * dpr ? 0.36 : 0.22), H * 0.3);
      unit = half / (RIM_R * CAMERA_DISTANCE / CAM_DIST);
      cx = W / 2;
      cy = H * 0.58;
      bowlBack = renderLayer(drawBowlBack);
      bowlFront = renderLayer(drawBowlFront);
      sceneDirty = true;
      draw();
      schedule();
    };

    // --- Interacción ----------------------------------------------------------
    const pick = (x, y) => {
      let best = null;
      for (const b of bodies) {
        if (b.wait > 0) continue;
        const [sx, sy, z] = project(b.p);
        const rad = b.size * focal() / z * 0.75;
        const d = Math.hypot(sx - x, sy - y);
        if (d < rad && (!best || z < best.z)) best = { b, z };
      }
      return best?.b || null;
    };
    const toCanvas = (e) => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr];
    };

    const infoFor = (b) => ({
      key: b.id,
      href: b.piece.href || `/${b.piece.slug}`,
      seed: b.piece.seed,
      shape: 'nacho',
      accent: b.piece.accent,
      background: HOME_BACKGROUND,
      getRect: () => {
        const r = canvas.getBoundingClientRect();
        const bx = b.box || { minX: 0, maxX: 0, minY: 0, maxY: 0 };
        return { left: r.left + bx.minX / dpr, top: r.top + bx.minY / dpr, width: (bx.maxX - bx.minX) / dpr, height: (bx.maxY - bx.minY) / dpr };
      },
      getOrientation: () => ({ yaw: 0, pitch: -0.42, roll: b.spin }),
    });

    const setPointer = (p) => {
      pointer = p;
      if (!raf) placeLabels(); // si está animando, ya lo hace el fotograma
    };
    const onLeave = () => { clearTimeout(pointerTimer); setPointer(null); };

    const onDown = (e) => {
      const [x, y] = toCanvas(e);
      clearTimeout(pointerTimer);
      setPointer([x, y]);
      const b = pick(x, y);
      if (!b) return;
      canvas.setPointerCapture?.(e.pointerId);
      const grabY = Math.max(b.p[1], RIM_Y + 0.7);
      const hit = unproject(x, y, grabY);
      // no se arranca hasta que se mueve (un clic en una sección no lo saca del bol)
      grabbed = { body: b, out: false, off: [b.p[0] - hit[0], b.p[2] - hit[2]], grabY, last: [x, y], lastT: performance.now(), down: [x, y], vel: [0, 0, 0] };
      schedule();
    };
    const onMove = (e) => {
      const [x, y] = toCanvas(e);
      if (e.pointerType === 'mouse' || grabbed) setPointer([x, y]);
      if (!grabbed) {
        const b = pick(x, y);
        canvas.style.cursor = b ? 'grab' : 'default';
        setHover(b?.piece ? b.id : null);
        return;
      }
      const g = grabbed;
      const b = g.body;
      if (!g.out) {
        if (Math.hypot(x - g.down[0], y - g.down[1]) < 6 * dpr) return;
        // ¡fuera de la mezcla!
        g.out = true;
        b.state = 'held';
        b.wait = 0;
        sceneDirty = true;
      }
      const target = unproject(x, y, g.grabY);
      const nx = target[0] + g.off[0], nz = target[2] + g.off[1];
      const now = performance.now();
      const dt = Math.max(0.008, (now - g.lastT) / 1000);
      g.vel = [(nx - b.p[0]) / dt, 0, (nz - b.p[2]) / dt];
      b.p = [nx, g.grabY + 0.6, nz];
      // cuelga con la punta hacia abajo y se balancea con el gesto
      const sw = clamp(-(x - g.last[0]) * 0.02, -0.7, 0.7);
      const pt = clamp((y - g.last[1]) * 0.015, -0.5, 0.5);
      b.heading = lerp(b.heading, b.th, 0.2);
      b.spin = lerp(b.spin, sw, 0.25);
      b.tilt = lerp(b.tilt, -Math.PI / 2 + 0.3 + pt, 0.25);
      g.last = [x, y];
      g.lastT = now;
      canvas.style.cursor = 'grabbing';
      schedule();
    };
    const onUp = (e) => {
      // con el dedo no hay "pasar por encima": se ven un rato tras tocar
      if (e?.pointerType && e.pointerType !== 'mouse') {
        clearTimeout(pointerTimer);
        pointerTimer = setTimeout(() => setPointer(null), 1800);
      }
      const g = grabbed;
      if (!g) return;
      grabbed = null;
      const b = g.body;
      if (!g.out) {
        if (b.piece) transitionRef.current.enter(infoFor(b), b.piece.href || `/${b.piece.slug}`);
        return;
      }
      // lanzamiento con la velocidad del gesto (limitada); al caer se clava
      const sp = Math.hypot(g.vel[0], g.vel[2]);
      const k = sp > 9 ? 9 / sp : 1;
      b.state = 'fly';
      b.wait = 0;
      b.v = [g.vel[0] * k, 1.5 + sp * k * 0.12, g.vel[2] * k];
      b.av = [(Math.random() - 0.5) * 2, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 3];
      b.mound = 0;
      schedule();
    };
    const onWheel = (e) => {
      const [x, y] = toCanvas(e);
      const b = pick(x, y);
      if (!b?.piece) return;
      e.preventDefault();
      if (wheel.body !== b) wheel = { body: b, acc: 0, timer: 0 };
      wheel.acc = Math.min(1, wheel.acc + Math.abs(e.deltaY) / 600);
      const info = infoFor(b);
      transitionRef.current.preview(info, wheel.acc);
      clearTimeout(wheel.timer);
      if (wheel.acc >= 1) { wheel.acc = 0; transitionRef.current.enter(info, info.href); return; }
      wheel.timer = setTimeout(() => { wheel.acc = 0; transitionRef.current.cancel(); }, 240);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    document.documentElement.addEventListener('mouseleave', onLeave);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      clearTimeout(wheel.timer);
      clearTimeout(pointerTimer);
      document.documentElement.removeEventListener('mouseleave', onLeave);
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [pieces]);

  return (
    <div className="bowl">
      <canvas ref={canvasRef} className="bowl__canvas" aria-label="Bol de nachos con dips: arrastra un nacho para arrancarlo y lánzalo para clavarlo en otro sitio; toca uno con etiqueta para entrar" />
      {pieces.map(p => (
        <a
          key={p.slug}
          href={p.href || `/${p.slug}`}
          ref={(el) => { labelRefs.current[p.slug] = el; }}
          className={`bowl__label ${p.kind === 'game' ? 'is-game' : ''} ${hover === p.slug ? 'is-hover' : ''}`}
          onClick={(e) => {
            e.preventDefault();
            transition.enter({ key: p.slug, seed: p.seed, shape: 'nacho', accent: p.accent, background: HOME_BACKGROUND }, p.href || `/${p.slug}`);
          }}
        >
          <span className="bowl__label-title">{p.title}</span>
          <span className="bowl__label-sub">{p.kind === 'game' ? 'Jugar' : p.subtitle}</span>
        </a>
      ))}
    </div>
  );
}

// Convex hull (cadena monótona) para la silueta del bol
function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  const upper = [];
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}
