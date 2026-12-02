// Render de la croqueta como "esquema 3D" en Canvas 2D:
// cuerpo sólido iluminado (rebozado dorado) + motas de pan rallado +
// líneas de plano en el color de acento por encima.
// Sin WebGL a propósito: funciona en cualquier navegador/dispositivo y no
// consume contextos WebGL (iOS limita cuántos puede haber a la vez).

export const CAMERA_DISTANCE = 4.4; // distancia de cámara "normal"
const NEAR = 0.06;

// Unidad (px por unidad mundo a distancia normal) para un rectángulo dado.
export const unitForRect = (w, h) => Math.min(w / 3.4, h / 2.1);

const hexToRgb = (hex) => {
  const v = hex.replace('#', '');
  const n = parseInt(v.length === 3 ? v.split('').map(c => c + c).join('') : v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgbaCache = new Map();
export const rgba = (hex, alpha) => {
  let rgb = rgbaCache.get(hex);
  if (!rgb) { rgb = hexToRgb(hex); rgbaCache.set(hex, rgb); }
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
};

// Paleta del rebozado: de tostado oscuro a dorado claro
const CRUST_DARK = [92, 46, 14];
const CRUST_MID = [196, 120, 44];
const CRUST_LIGHT = [246, 194, 108];
const SHADE_LEVELS = 14;
const crustColor = (t, alpha) => {
  const [a, b, u] = t < 0.55 ? [CRUST_DARK, CRUST_MID, t / 0.55] : [CRUST_MID, CRUST_LIGHT, (t - 0.55) / 0.45];
  const r = Math.round(a[0] + (b[0] - a[0]) * u);
  const g = Math.round(a[1] + (b[1] - a[1]) * u);
  const bl = Math.round(a[2] + (b[2] - a[2]) * u);
  return `rgba(${r},${g},${bl},${alpha.toFixed(3)})`;
};

// Luz en espacio de vista: arriba-izquierda y hacia el espectador (-z)
const LIGHT = (() => {
  const v = [-0.45, 0.72, -0.55];
  const l = Math.hypot(...v);
  return v.map(c => c / l);
})();

// Buffers reutilizados entre frames (evita basura para el GC en móviles)
let sx = new Float32Array(0);
let sy = new Float32Array(0);
let sz = new Float32Array(0);
let nxv = new Float32Array(0);
let nyv = new Float32Array(0);
let nzv = new Float32Array(0);
let facing = new Uint8Array(0);
const ensureBuffers = (n) => {
  if (sx.length < n) {
    sx = new Float32Array(n);
    sy = new Float32Array(n);
    sz = new Float32Array(n);
    nxv = new Float32Array(n);
    nyv = new Float32Array(n);
    nzv = new Float32Array(n);
    facing = new Uint8Array(n);
  }
};

export function makeRotation(yaw, pitch, roll = 0) {
  const cy = Math.cos(yaw), syw = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  return [
    cr * cy + sr * sp * syw, -sr * cp, cr * -syw + sr * sp * cy,
    sr * cy - cr * sp * syw, cr * cp, sr * -syw - cr * sp * cy,
    cp * syw, sp, cp * cy,
  ];
}

/**
 * Dibuja la croqueta.
 * o: { cx, cy, unit, rotation(makeRotation), dist, color (acento), alpha,
 *      reveal(0..1), scale (grosor de línea, normalmente dpr), solid(0..1) }
 * Devuelve el bounding box en pantalla { minX, maxX, minY, maxY } o null.
 */
export function drawCroqueta(ctx, g, o) {
  const {
    cx, cy, unit, rotation: m, dist = CAMERA_DISTANCE, color, alpha = 1,
    reveal = 1, scale = 1,
  } = o;
  const focal = unit * CAMERA_DISTANCE;
  const { positions, normals, rings, segments } = g;
  const count = rings * segments;
  ensureBuffers(count);
  const inside = dist < 1.7;
  // El cuerpo sólido se desvanece al acercarse la cámara (para "entrar")
  const solid = (o.solid ?? 1) * Math.max(0, Math.min(1, (dist - 1.7) / 0.9)) * alpha;

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let k = 0; k < count; k++) {
    const i3 = k * 3;
    const x = positions[i3], y = positions[i3 + 1], z = positions[i3 + 2];
    const rx = m[0] * x + m[1] * y + m[2] * z;
    const ry = m[3] * x + m[4] * y + m[5] * z;
    const rz = m[6] * x + m[7] * y + m[8] * z + dist;
    sz[k] = rz;
    if (rz > NEAR) {
      const inv = focal / rz;
      const px = cx + rx * inv;
      const py = cy - ry * inv;
      sx[k] = px; sy[k] = py;
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (py < minY) minY = py; if (py > maxY) maxY = py;
    }
    const nx = normals[i3], ny = normals[i3 + 1], nz = normals[i3 + 2];
    const rnx = m[0] * nx + m[1] * ny + m[2] * nz;
    const rny = m[3] * nx + m[4] * ny + m[5] * nz;
    const rnz = m[6] * nx + m[7] * ny + m[8] * nz;
    nxv[k] = rnx; nyv[k] = rny; nzv[k] = rnz;
    facing[k] = (rnx * rx + rny * ry + rnz * rz) < 0 ? 1 : 0;
  }

  // Revelado progresivo: aparece desde el centro hacia las puntas
  const mid = (rings - 1) / 2;
  const ringLimit = reveal >= 1 ? Infinity : reveal * (mid + 2);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1) Cuerpo sólido iluminado. La croqueta es convexa: las caras visibles no
  //    se solapan, así que no hace falta ordenarlas. Se agrupan por tono para
  //    hacer ~14 rellenos por frame en vez de cientos.
  if (solid > 0.01 && !inside) {
    const buckets = Array.from({ length: SHADE_LEVELS }, () => new Path2D());
    const used = new Uint8Array(SHADE_LEVELS);
    for (let i = 0; i < rings - 1; i++) {
      if (Math.abs(i + 0.5 - mid) > ringLimit) continue;
      for (let j = 0; j < segments; j++) {
        const a = i * segments + j;
        const b = i * segments + ((j + 1) % segments);
        const c = (i + 1) * segments + ((j + 1) % segments);
        const d = (i + 1) * segments + j;
        if (facing[a] + facing[b] + facing[c] + facing[d] < 2) continue;
        if (sz[a] <= NEAR || sz[b] <= NEAR || sz[c] <= NEAR || sz[d] <= NEAR) continue;
        const nx = nxv[a] + nxv[b] + nxv[c] + nxv[d];
        const ny = nyv[a] + nyv[b] + nyv[c] + nyv[d];
        const nz = nzv[a] + nzv[b] + nzv[c] + nzv[d];
        const len = Math.hypot(nx, ny, nz) || 1;
        const lambert = Math.max(0, (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / len);
        // Borde (rim) un poco más claro para dar volumen sobre fondo oscuro
        const rim = Math.pow(1 - Math.abs(nz / len), 3) * 0.18;
        const shade = Math.min(1, 0.12 + lambert * 0.88 + rim);
        const level = Math.min(SHADE_LEVELS - 1, Math.floor(shade * SHADE_LEVELS));
        const path = buckets[level];
        path.moveTo(sx[a], sy[a]);
        path.lineTo(sx[b], sy[b]);
        path.lineTo(sx[c], sy[c]);
        path.lineTo(sx[d], sy[d]);
        path.closePath();
        used[level] = 1;
      }
    }
    ctx.lineWidth = 0.8 * scale; // tapa las juntas entre caras
    for (let l = 0; l < SHADE_LEVELS; l++) {
      if (!used[l]) continue;
      const col = crustColor((l + 0.5) / SHADE_LEVELS, solid);
      ctx.fillStyle = col;
      ctx.strokeStyle = col;
      ctx.fill(buckets[l]);
      ctx.stroke(buckets[l]);
    }

    // 2) Pan rallado: motas oscuras y claras sobre la cara visible
    const { crumbPositions: cp, crumbNormals: cn, crumbTone, crumbSize, crumbCount } = g;
    const dark = new Path2D();
    const light = new Path2D();
    const crumbScale = (unit / 90) * scale;
    for (let k = 0; k < crumbCount; k++) {
      const i3 = k * 3;
      const x = cp[i3], y = cp[i3 + 1], z = cp[i3 + 2];
      const rx = m[0] * x + m[1] * y + m[2] * z;
      const ry = m[3] * x + m[4] * y + m[5] * z;
      const rz = m[6] * x + m[7] * y + m[8] * z + dist;
      if (rz <= NEAR) continue;
      const nx = cn[i3], ny = cn[i3 + 1], nz = cn[i3 + 2];
      const rnx = m[0] * nx + m[1] * ny + m[2] * nz;
      const rny = m[3] * nx + m[4] * ny + m[5] * nz;
      const rnz = m[6] * nx + m[7] * ny + m[8] * nz;
      if (rnx * rx + rny * ry + rnz * rz >= 0) continue;
      const inv = focal / rz;
      const px = cx + rx * inv;
      const py = cy - ry * inv;
      // Más pequeñas cuanto más de canto (escorzo)
      const fore = Math.max(0.35, -rnz);
      const s = crumbSize[k] * crumbScale * fore * (CAMERA_DISTANCE / rz);
      (crumbTone[k] < 0.6 ? dark : light).rect(px - s / 2, py - s / 2, s, s * 0.8);
    }
    ctx.fillStyle = `rgba(70,32,8,${(0.55 * solid).toFixed(3)})`;
    ctx.fill(dark);
    ctx.fillStyle = `rgba(255,222,150,${(0.5 * solid).toFixed(3)})`;
    ctx.fill(light);
  }

  // 3) Líneas de plano (acento)
  const front = new Path2D();
  const back = new Path2D();
  const seg = (a, b) => {
    if (sz[a] <= NEAR || sz[b] <= NEAR) return;
    const path = inside || facing[a] + facing[b] >= 1 ? front : back;
    path.moveTo(sx[a], sy[a]);
    path.lineTo(sx[b], sy[b]);
  };
  // Anillos alternos (menos densidad = más legible)
  for (let i = 1; i < rings - 1; i++) {
    if (Math.abs(i - mid) > ringLimit) continue;
    if (!inside && i % 2 === 1 && i !== Math.round(mid)) continue;
    const base = i * segments;
    for (let j = 0; j < segments; j++) {
      seg(base + j, base + ((j + 1) % segments));
    }
  }
  const meridianStep = inside ? 2 : 4;
  const meridianReveal = reveal >= 1 ? 1 : Math.max(0, (reveal - 0.25) / 0.75);
  if (meridianReveal > 0) {
    const half = Math.floor((rings - 1) / 2);
    const span = Math.ceil(half * meridianReveal) + 1;
    for (let j = 0; j < segments; j += meridianStep) {
      for (let i = Math.max(0, half - span); i < Math.min(rings - 1, half + span); i++) {
        seg(i * segments + j, (i + 1) * segments + j);
      }
    }
  }

  // Líneas ocultas: solo cuando no hay cuerpo sólido que las tape
  const hiddenAlpha = 0.16 * alpha * (1 - solid);
  if (hiddenAlpha > 0.01) {
    ctx.strokeStyle = rgba(color, hiddenAlpha);
    ctx.lineWidth = 0.9 * scale;
    ctx.stroke(back);
  }
  // Halo barato (sin shadowBlur, que es carísimo en móviles)
  ctx.strokeStyle = rgba(color, 0.14 * alpha);
  ctx.lineWidth = 4 * scale;
  ctx.stroke(front);
  ctx.strokeStyle = rgba(color, (solid > 0.5 ? 0.75 : 0.95) * alpha);
  ctx.lineWidth = (solid > 0.5 ? 1 : 1.25) * scale;
  ctx.stroke(front);

  return minX === Infinity ? null : { minX, maxX, minY, maxY };
}

// Cota horizontal bajo la croqueta (se actualiza al girarla)
export function drawDimension(ctx, box, label, color, scale = 1) {
  if (!box) return;
  const y = box.maxY + 14 * scale;
  const x1 = box.minX, x2 = box.maxX;
  if (x2 - x1 < 40 * scale) return;
  ctx.save();
  ctx.strokeStyle = rgba(color, 0.55);
  ctx.fillStyle = rgba(color, 0.8);
  ctx.lineWidth = 1 * scale;
  ctx.beginPath();
  ctx.moveTo(x1, y - 5 * scale); ctx.lineTo(x1, y + 5 * scale);
  ctx.moveTo(x2, y - 5 * scale); ctx.lineTo(x2, y + 5 * scale);
  ctx.moveTo(x1, y); ctx.lineTo(x2, y);
  const a = 5 * scale;
  ctx.moveTo(x1 + a, y - a * 0.6); ctx.lineTo(x1, y); ctx.lineTo(x1 + a, y + a * 0.6);
  ctx.moveTo(x2 - a, y - a * 0.6); ctx.lineTo(x2, y); ctx.lineTo(x2 - a, y + a * 0.6);
  ctx.stroke();
  ctx.font = `${10 * scale}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(label, (x1 + x2) / 2, y + 6 * scale);
  ctx.restore();
}

// Gizmo de ejes (gira con la croqueta)
export function drawAxes(ctx, m, x, y, color, scale = 1) {
  const L = 16 * scale;
  const axes = [
    [1, 0, 0, 'x', 1],
    [0, 1, 0, 'y', 0.75],
    [0, 0, 1, 'z', 0.45],
  ];
  ctx.save();
  ctx.lineWidth = 1.2 * scale;
  ctx.font = `${9 * scale}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [ax, ay, az, name, alpha] of axes) {
    const px = m[0] * ax + m[1] * ay + m[2] * az;
    const py = m[3] * ax + m[4] * ay + m[5] * az;
    ctx.strokeStyle = rgba(color, alpha * 0.8);
    ctx.fillStyle = rgba(color, alpha);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + px * L, y - py * L);
    ctx.stroke();
    ctx.fillText(name, x + px * (L + 7 * scale), y - py * (L + 7 * scale));
  }
  ctx.restore();
}
