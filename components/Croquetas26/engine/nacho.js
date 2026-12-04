// Nachitos de Hierro y Cromo — nacho/dorito 3D realista en Canvas 2D.
//
// Geometría: triángulo de esquinas redondeadas, curvado (teja / silla de
// montar) con ondulaciones, y grosor real (cara, dorso y canto = sólido
// cerrado). Render: descarte de caras traseras + orden por profundidad,
// luz difusa + brillo especular "de aceite", bordes más tostados y especias.

import { mulberry32 } from './geometry';
import { CAMERA_DISTANCE } from './render';

const TAU = Math.PI * 2;
const NEAR = 0.06;

// Variedades (color base, tostado, especias)
export const NACHO_TYPES = [
  { name: 'queso', base: [242, 132, 34], toast: [150, 58, 14], specks: [[196, 52, 16], [255, 208, 96], [214, 80, 20]] },
  { name: 'natural', base: [231, 182, 82], toast: [150, 96, 34], specks: [[255, 252, 240], [176, 112, 44], [250, 236, 200]] },
  { name: 'chile', base: [214, 74, 40], toast: [120, 30, 14], specks: [[120, 16, 10], [255, 150, 60], [70, 10, 6]] },
  { name: 'azul', base: [86, 64, 112], toast: [40, 28, 56], specks: [[230, 220, 250], [150, 110, 180], [255, 255, 255]] },
  { name: 'lima', base: [222, 190, 84], toast: [140, 110, 34], specks: [[120, 170, 50], [255, 250, 220], [170, 200, 70]] },
];

const cache = new Map();

export function getNachoGeometry(seed = 1, { segments = 42, rings = 8, specks = 120 } = {}) {
  const key = `${seed}:${segments}:${rings}:${specks}`;
  if (cache.has(key)) return cache.get(key);
  const rnd = mulberry32(seed * 7919 + 3);
  const type = NACHO_TYPES[seed % NACHO_TYPES.length];

  // --- Contorno: triángulo con esquinas redondeadas --------------------------
  const size = 1.1 + rnd() * 0.1;
  const stretch = 0.9 + rnd() * 0.22; // triángulo más alto o más chato
  const cornerR = 0.06 + rnd() * 0.05;
  const corners = [0, 1, 2].map((i) => {
    const a = Math.PI / 2 + (i * TAU) / 3 + (rnd() - 0.5) * 0.12;
    return [Math.cos(a) * size, Math.sin(a) * size * stretch];
  });
  // Triángulo "encogido" en cornerR y luego engordado con arcos (Minkowski)
  const cx = (corners[0][0] + corners[1][0] + corners[2][0]) / 3;
  const cy = (corners[0][1] + corners[1][1] + corners[2][1]) / 3;
  const inner = corners.map(([x, y]) => {
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
    const k = (d - cornerR * 2) / d;
    return [cx + dx * k, cy + dy * k];
  });
  const outline = [];
  for (let i = 0; i < 3; i++) {
    const p = inner[i];
    const prev = inner[(i + 2) % 3];
    const next = inner[(i + 1) % 3];
    const nIn = Math.atan2(p[1] - prev[1], p[0] - prev[0]) - Math.PI / 2;
    const nOut = Math.atan2(next[1] - p[1], next[0] - p[0]) - Math.PI / 2;
    let a0 = nIn, a1 = nOut;
    while (a1 < a0) a1 += TAU;
    const steps = 6;
    for (let s = 0; s <= steps; s++) {
      const a = a0 + ((a1 - a0) * s) / steps;
      outline.push([p[0] + Math.cos(a) * cornerR * 2, p[1] + Math.sin(a) * cornerR * 2]);
    }
  }
  // Remuestrear el contorno en `segments` puntos equidistantes
  const per = [];
  let total = 0;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    per.push(l);
    total += l;
  }
  const boundary = [];
  for (let s = 0; s < segments; s++) {
    let target = (s / segments) * total;
    let i = 0;
    while (target > per[i]) { target -= per[i]; i = (i + 1) % per.length; }
    const a = outline[i], b = outline[(i + 1) % outline.length];
    const t = per[i] ? target / per[i] : 0;
    // Pequeñas mordidas/irregularidades del borde
    const wob = 1 + (rnd() - 0.5) * 0.025;
    boundary.push([(cx + (a[0] + (b[0] - a[0]) * t - cx) * wob), (cy + (a[1] + (b[1] - a[1]) * t - cy) * wob)]);
  }

  // --- Curvatura y ondas ----------------------------------------------------
  const c1 = (rnd() - 0.5) * 0.5; // curvatura en x
  const c2 = (rnd() - 0.5) * 0.45; // curvatura en y (signo opuesto = silla)
  const waves = Array.from({ length: 3 }, () => ({ kx: 1 + rnd() * 2.5, ky: 1 + rnd() * 2.5, ph: rnd() * TAU, a: 0.015 + rnd() * 0.025 }));
  const height = (x, y) => {
    let z = c1 * x * x + c2 * y * y;
    for (const w of waves) z += w.a * Math.sin(w.kx * x + w.ky * y + w.ph);
    return z;
  };
  const normalAt = (x, y) => {
    const e = 1e-3;
    const dzdx = (height(x + e, y) - height(x - e, y)) / (2 * e);
    const dzdy = (height(x, y + e) - height(x, y - e)) / (2 * e);
    const l = Math.hypot(dzdx, dzdy, 1);
    return [-dzdx / l, -dzdy / l, 1 / l];
  };

  const thickness = 0.045;
  const verts = []; // [x,y,z]
  const vnorm = []; // normal (cara frontal)
  const vtone = []; // 0..1 tostado
  const idx = (k, i) => (k === 0 ? 0 : 1 + (k - 1) * segments + i);

  // Cara frontal (z+) — centro + anillos hasta el borde
  const pushVert = (x, y, k) => {
    const z = height(x, y);
    const n = normalAt(x, y);
    verts.push([x + n[0] * thickness / 2, y + n[1] * thickness / 2, z + n[2] * thickness / 2]);
    vnorm.push(n);
    const edge = k / rings;
    vtone.push(Math.min(1, Math.pow(edge, 4) * 0.7 + rnd() * 0.08));
  };
  pushVert(cx, cy, 0);
  for (let k = 1; k <= rings; k++) {
    for (let i = 0; i < segments; i++) {
      const f = k / rings;
      pushVert(cx + (boundary[i][0] - cx) * f, cy + (boundary[i][1] - cy) * f, k);
    }
  }
  const frontCount = verts.length;
  // Dorso (z-): mismos puntos desplazados por el grosor en sentido contrario
  for (let v = 0; v < frontCount; v++) {
    const [x, y, z] = verts[v];
    const n = vnorm[v];
    verts.push([x - n[0] * thickness, y - n[1] * thickness, z - n[2] * thickness]);
    vnorm.push([-n[0], -n[1], -n[2]]);
    vtone.push(Math.min(1, vtone[v] + 0.08));
  }

  // Caras (índices de vértices, en orden antihorario visto desde fuera)
  const faces = [];
  const addFace = (list, side) => faces.push({ v: list, side });
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    addFace([idx(0, 0), idx(1, i), idx(1, j)], 'front');
    addFace([frontCount + idx(0, 0), frontCount + idx(1, j), frontCount + idx(1, i)], 'back');
    for (let k = 1; k < rings; k++) {
      addFace([idx(k, i), idx(k + 1, i), idx(k + 1, j), idx(k, j)], 'front');
      addFace([frontCount + idx(k, i), frontCount + idx(k, j), frontCount + idx(k + 1, j), frontCount + idx(k + 1, i)], 'back');
    }
    // Canto
    addFace([idx(rings, i), frontCount + idx(rings, i), frontCount + idx(rings, j), idx(rings, j)], 'edge');
  }

  // Especias: puntos sobre ambas caras
  const speckList = [];
  for (let s = 0; s < specks; s++) {
    const i = Math.floor(rnd() * segments);
    const f = Math.sqrt(rnd()) * 0.95;
    const x = cx + (boundary[i][0] - cx) * f;
    const y = cy + (boundary[i][1] - cy) * f;
    const z = height(x, y);
    const n = normalAt(x, y);
    const side = rnd() < 0.62 ? 1 : -1;
    const off = side > 0 ? thickness / 2 + 0.006 : -thickness / 2 - 0.006;
    speckList.push({
      p: [x + n[0] * off, y + n[1] * off, z + n[2] * off],
      n: [n[0] * side, n[1] * side, n[2] * side],
      c: type.specks[Math.floor(rnd() * type.specks.length)],
      r: 0.007 + rnd() * 0.012,
    });
  }

  const geometry = {
    seed,
    type,
    verts,
    vnorm,
    vtone,
    faces,
    specks: speckList,
    widthMm: Math.round((Math.max(...boundary.map(b => b[0])) - Math.min(...boundary.map(b => b[0]))) * 22),
  };
  cache.set(key, geometry);
  return geometry;
}

// Luz en espacio de vista (arriba-izquierda, hacia el espectador)
const L = (() => { const v = [-0.4, 0.75, -0.55]; const l = Math.hypot(...v); return v.map(c => c / l); })();

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * Dibuja el nacho. Mismos parámetros que drawCroqueta.
 * o: { cx, cy, unit, rotation, dist, color (acento para el filo), alpha, reveal, scale }
 */
export function drawNacho(ctx, g, o) {
  const { cx, cy, unit, rotation: m, dist = CAMERA_DISTANCE, alpha = 1, reveal = 1, scale = 1, offset = [0, 0, 0], size = 1, specks: drawSpecks = true, tint } = o;
  const [ox, oy, oz] = offset;
  const focal = unit * CAMERA_DISTANCE;
  const { verts, vnorm, vtone, faces, type } = g;
  const n = verts.length;
  // Buffers reutilizados por geometría (sin basura para el GC en cada fotograma)
  if (!g._buf) g._buf = { px: new Float32Array(n), py: new Float32Array(n), pz: new Float32Array(n), rv: new Float32Array(n * 3) };
  const { px, py, pz, rv } = g._buf;
  const stroke = o.stroke ?? true;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  // Aparición: crece desde el centro
  const grow = reveal >= 1 ? 1 : 0.2 + 0.8 * reveal;
  for (let i = 0; i < n; i++) {
    const [x0, y0, z0] = verts[i];
    const x = x0 * grow * size, y = y0 * grow * size, z = z0 * grow * size;
    const rx = m[0] * x + m[1] * y + m[2] * z + ox;
    const ry = m[3] * x + m[4] * y + m[5] * z + oy;
    const rz = m[6] * x + m[7] * y + m[8] * z + dist + oz;
    rv[i * 3] = rx; rv[i * 3 + 1] = ry; rv[i * 3 + 2] = rz;
    pz[i] = rz;
    if (rz > NEAR) {
      const inv = focal / rz;
      px[i] = cx + rx * inv;
      py[i] = cy - ry * inv;
      if (px[i] < minX) minX = px[i]; if (px[i] > maxX) maxX = px[i];
      if (py[i] < minY) minY = py[i]; if (py[i] > maxY) maxY = py[i];
    }
  }

  // Caras visibles con su profundidad y sombreado
  const visible = [];
  for (let f = 0; f < faces.length; f++) {
    const { v, side } = faces[f];
    let clipped = false;
    let zsum = 0;
    for (const k of v) { if (pz[k] <= NEAR) { clipped = true; break; } zsum += pz[k]; }
    if (clipped) continue;
    // Normal geométrica de la cara (en vista)
    const a = v[0] * 3, b = v[1] * 3, c = v[2] * 3;
    const ux = rv[b] - rv[a], uy = rv[b + 1] - rv[a + 1], uz = rv[b + 2] - rv[a + 2];
    const wx = rv[c] - rv[a], wy = rv[c + 1] - rv[a + 1], wz = rv[c + 2] - rv[a + 2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    // Orientación: hacia fuera según la normal suavizada del vértice
    const vn = vnorm[v[0]];
    const sx = m[0] * vn[0] + m[1] * vn[1] + m[2] * vn[2];
    const sy = m[3] * vn[0] + m[4] * vn[1] + m[5] * vn[2];
    const sz = m[6] * vn[0] + m[7] * vn[1] + m[8] * vn[2];
    if (side !== 'edge' && nx * sx + ny * sy + nz * sz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    // Descarte de caras traseras (sólido cerrado)
    const vx = rv[a], vy = rv[a + 1], vz = rv[a + 2];
    if (nx * vx + ny * vy + nz * vz > 0 && dist > 1.2) continue;
    const lambert = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
    // Especular (Blinn) para el brillo de aceite
    const hx = L[0], hy = L[1], hz = L[2] - 1;
    const hl = Math.hypot(hx, hy, hz) || 1;
    const spec = Math.pow(Math.max(0, (nx * hx + ny * hy + nz * hz) / hl), 28);
    let tone = 0;
    for (const k of v) tone += vtone[k];
    tone /= v.length;
    if (side === 'edge') tone = Math.min(1, tone + 0.2);
    visible.push({ v, z: zsum / v.length, lambert, spec, tone });
  }
  visible.sort((p, q) => q.z - p.z);

  ctx.lineJoin = 'round';
  const fade = Math.max(0, Math.min(1, (dist - 0.5) / 0.8)) * alpha;
  // tint: color forzado (p.ej. nachos de relleno del bol, todos de maíz natural)
  const base = tint?.base || type.base;
  const toast = tint?.toast || type.toast;
  for (const f of visible) {
    const baseCol = mix(base, toast, f.tone);
    const light = 0.5 + f.lambert * 0.62;
    let r = baseCol[0] * light + f.spec * 170;
    let gC = baseCol[1] * light + f.spec * 160;
    let b = baseCol[2] * light + f.spec * 130;
    r = Math.min(255, r) | 0; gC = Math.min(255, gC) | 0; b = Math.min(255, b) | 0;
    const col = fade >= 0.999 ? `rgb(${r},${gC},${b})` : `rgba(${r},${gC},${b},${fade.toFixed(3)})`;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(px[f.v[0]], py[f.v[0]]);
    for (let k = 1; k < f.v.length; k++) ctx.lineTo(px[f.v[k]], py[f.v[k]]);
    ctx.closePath();
    ctx.fill();
    if (stroke) {
      // tapa las juntas entre caras (solo en los nachos grandes)
      ctx.strokeStyle = col;
      ctx.lineWidth = 0.9 * scale;
      ctx.stroke();
    }
  }

  // Especias (solo las de la cara visible)
  if (drawSpecks && reveal > 0.5 && fade > 0.05) {
    for (const s of g.specks) {
      const [x0, y0, z0] = s.p;
      const x = x0 * grow * size, y = y0 * grow * size, z = z0 * grow * size;
      const rx = m[0] * x + m[1] * y + m[2] * z + ox;
      const ry = m[3] * x + m[4] * y + m[5] * z + oy;
      const rz = m[6] * x + m[7] * y + m[8] * z + dist + oz;
      if (rz <= NEAR) continue;
      const nx = m[0] * s.n[0] + m[1] * s.n[1] + m[2] * s.n[2];
      const ny = m[3] * s.n[0] + m[4] * s.n[1] + m[5] * s.n[2];
      const nz = m[6] * s.n[0] + m[7] * s.n[1] + m[8] * s.n[2];
      if (nx * rx + ny * ry + nz * rz >= 0) continue;
      const inv = focal / rz;
      const rad = Math.max(0.6, s.r * inv * Math.max(0.35, -nz));
      ctx.fillStyle = `rgba(${s.c[0]},${s.c[1]},${s.c[2]},${(0.85 * fade).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(cx + rx * inv, cy - ry * inv, rad, 0, TAU);
      ctx.fill();
    }
  }

  return minX === Infinity ? null : { minX, maxX, minY, maxY };
}
