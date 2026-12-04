// Texturas generadas en lienzos 2D para la mesa 3D (sin imágenes externas).
// Todas devuelven un <canvas>; NachoTable las convierte en THREE.CanvasTexture.

export const rng = (seed) => { let a = seed >>> 0 || 1; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; };
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// --- Dips ---------------------------------------------------------------------------
export const DIPS = {
  queso: { base: '#f1dc9e', hi: '#fff6dc', shade: '#c9a24e', chunks: null, label: 'queso' },
  guac: { base: '#7ba338', hi: '#b5d66e', shade: '#4a6a20', chunks: ['#3c5c19', '#a6c95c'] },
  frijol: { base: '#6b3f26', hi: '#946042', shade: '#3c2113', chunks: ['#2c180d', '#86522f'] },
  salsa: { base: '#c33a1e', hi: '#ec6c48', shade: '#7a1c0d', chunks: ['#f3eee2', '#3e8d2e'] },
  crema: { base: '#f8f5ec', hi: '#ffffff', shade: '#d3ccbb', chunks: null },
};
// Zonas en coordenadas locales del bol (x, z)
export const ZONES = [
  { kind: 'guac', x: -1.15, z: 0.25, r: 1.5, p: 0.4, q: 2.1 },
  { kind: 'frijol', x: 0.35, z: 1.6, r: 0.95, p: 1.7, q: 0.3 },
  { kind: 'salsa', x: 1.45, z: 0.45, r: 0.95, p: 2.6, q: 1.2 },
  { kind: 'crema', x: 0.15, z: -0.45, r: 0.62, p: 0.9, q: 3.3 },
];
export const zoneR = (zn, th) => zn.r * (1 + 0.13 * Math.sin(3 * th + zn.p) + 0.06 * Math.sin(7 * th + zn.q));
export const inZone = (zn, x, z) => Math.hypot(x - zn.x, z - zn.z) < zoneR(zn, Math.atan2(z - zn.z, x - zn.x));
export const dipAt = (x, z) => {
  for (let i = ZONES.length - 1; i >= 0; i--) if (inZone(ZONES[i], x, z)) return ZONES[i].kind;
  return 'queso';
};

// Vista cenital de la superficie de los dips. (x,z) local → píxel:
// px = (0.5 + x / (2R)) * S, py = (0.5 + z / (2R)) * S
export function makeDipsCanvas(S, R) {
  const c = mk(S, S);
  const g = c.getContext('2d');
  const toPx = (x, z) => [(0.5 + x / (2 * R)) * S, (0.5 + z / (2 * R)) * S];
  const k = S / (2 * R); // px por unidad
  // queso fundido de base
  const q = DIPS.queso;
  const g0 = g.createRadialGradient(S * 0.42, S * 0.4, 0, S / 2, S / 2, S * 0.55);
  g0.addColorStop(0, q.hi); g0.addColorStop(0.5, q.base); g0.addColorStop(1, q.shade);
  g.fillStyle = g0;
  g.fillRect(0, 0, S, S);
  // vetas y burbujas del queso
  const r = rng(91);
  g.lineCap = 'round';
  for (let i = 0; i < 40; i++) {
    const [x, y] = [r() * S, r() * S];
    g.strokeStyle = `rgba(255,250,232,${0.25 + r() * 0.35})`;
    g.lineWidth = (2 + r() * 5) * (S / 1024);
    g.beginPath(); g.moveTo(x, y);
    g.bezierCurveTo(x + (r() - 0.5) * 160, y + (r() - 0.5) * 160, x + (r() - 0.5) * 160, y + (r() - 0.5) * 160, x + (r() - 0.5) * 220, y + (r() - 0.5) * 220);
    g.stroke();
  }
  for (let i = 0; i < 160; i++) {
    g.fillStyle = `rgba(190,140,50,${0.12 + r() * 0.15})`;
    g.beginPath(); g.arc(r() * S, r() * S, (1 + r() * 4) * (S / 1024), 0, Math.PI * 2); g.fill();
  }
  // zonas
  for (const zn of ZONES) {
    const d = DIPS[zn.kind];
    const path = new Path2D();
    for (let i = 0; i <= 64; i++) {
      const th = (i / 64) * Math.PI * 2;
      const rr = zoneR(zn, th);
      const [px, py] = toPx(zn.x + Math.cos(th) * rr, zn.z + Math.sin(th) * rr);
      if (i) path.lineTo(px, py); else path.moveTo(px, py);
    }
    const [zx, zy] = toPx(zn.x, zn.z);
    g.save();
    g.translate(0, 6 * (S / 1024));
    g.fillStyle = 'rgba(80,45,10,0.25)';
    g.fill(path);
    g.restore();
    const gr = g.createRadialGradient(zx - zn.r * k * 0.35, zy - zn.r * k * 0.35, 0, zx, zy, zn.r * k * 1.2);
    gr.addColorStop(0, d.hi); gr.addColorStop(0.5, d.base); gr.addColorStop(1, d.shade);
    g.fillStyle = gr;
    g.fill(path);
    g.save();
    g.clip(path);
    const tr = rng(Math.round(zn.p * 1000) + 3);
    if (d.chunks) {
      for (let i = 0; i < 420; i++) {
        const a = tr() * Math.PI * 2, rr = Math.sqrt(tr()) * zn.r * 1.1;
        const [px, py] = toPx(zn.x + Math.cos(a) * rr, zn.z + Math.sin(a) * rr);
        g.fillStyle = d.chunks[i % 2];
        g.globalAlpha = 0.35 + tr() * 0.4;
        g.beginPath(); g.ellipse(px, py, (2 + tr() * 6) * (S / 1024), (1.5 + tr() * 4) * (S / 1024), tr() * 3, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
    }
    if (zn.kind === 'crema' || zn.kind === 'salsa') {
      g.strokeStyle = zn.kind === 'crema' ? 'rgba(195,185,165,0.55)' : 'rgba(255,150,120,0.4)';
      g.lineWidth = 3 * (S / 1024);
      g.beginPath();
      for (let i = 0; i <= 40; i++) {
        const th = i * 0.4, rr = zn.r * 0.75 * (i / 40);
        const [px, py] = toPx(zn.x + Math.cos(th) * rr, zn.z + Math.sin(th) * rr);
        if (i) g.lineTo(px, py); else g.moveTo(px, py);
      }
      g.stroke();
    }
    g.restore();
  }
  // ingredientes por encima
  const t = rng(777);
  const spot = () => { const a = t() * Math.PI * 2, rr = Math.sqrt(t()) * (R - 0.2); return toPx(Math.cos(a) * rr, Math.sin(a) * rr); };
  const each = (n, fn) => { for (let i = 0; i < n; i++) { const [x, y] = spot(); g.save(); g.translate(x, y); g.rotate(t() * Math.PI * 2); fn(t); g.restore(); } };
  // solo picadillo muy fino pintado (lo grande —jalapeño, aceituna, tomate,
  // cebolla, cilantro, cheddar, maíz— son piezas 3D con física: toppings.js)
  each(90, () => { const s = (0.025 + t() * 0.02) * k; g.fillStyle = t() > 0.5 ? '#d43f28' : '#b52d1b'; g.fillRect(-s / 2, -s / 2, s, s); }); // tomate picadito
  each(60, () => { const s = 0.018 * k; g.fillStyle = t() > 0.5 ? '#2e7829' : '#3d9233'; g.beginPath(); g.arc(0, 0, s, 0, Math.PI * 2); g.fill(); }); // cilantro picado
  each(50, () => { const s = (0.06 + t() * 0.05) * k; g.strokeStyle = t() > 0.5 ? '#f2a23c' : '#e5872a'; g.lineWidth = 0.016 * k; g.lineCap = 'round'; g.beginPath(); g.moveTo(-s / 2, 0); g.quadraticCurveTo(0, s * 0.2, s / 2, 0); g.stroke(); }); // cheddar rallado fino
  return c;
}

// Agujero/surco en el dip (al sacar o arrastrar un nacho). Devuelve el
// rectángulo modificado en px.
export function dentDips(c, R, x, z, rad, kind, strength = 1) {
  const S = c.width, k = S / (2 * R);
  const g = c.getContext('2d');
  const px = (0.5 + x / (2 * R)) * S, py = (0.5 + z / (2 * R)) * S;
  const r = rad * k;
  const d = DIPS[kind] || DIPS.queso;
  const gr = g.createRadialGradient(px + r * 0.15, py + r * 0.2, 0, px, py, r);
  gr.addColorStop(0, d.shade);
  gr.addColorStop(0.65, d.base);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = 0.55 * strength;
  g.fillStyle = gr;
  g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 0.5 * strength;
  g.strokeStyle = d.hi;
  g.lineWidth = Math.max(1, r * 0.18);
  g.beginPath(); g.arc(px - r * 0.1, py - r * 0.12, r * 0.8, Math.PI * 0.95, Math.PI * 1.75); g.stroke();
  g.globalAlpha = 1;
  return [px - r - 2, py - r - 2, r * 2 + 4, r * 2 + 4];
}

// --- Mesa de madera -----------------------------------------------------------------
// (x,z) del mundo → píxel: px = (0.5 + x / SIZE) * S
export function makeWoodCanvas(S) {
  const c = mk(S, S);
  const g = c.getContext('2d');
  const planks = 9;
  const pw = S / planks;
  const r = rng(4242);
  const tones = ['#93592f', '#83502b', '#9e6436', '#7a4828', '#8c5631'];
  for (let i = 0; i < planks; i++) {
    const x0 = i * pw;
    const tone = tones[i % tones.length];
    g.fillStyle = tone;
    g.fillRect(x0, 0, pw, S);
    // veta: líneas onduladas a lo largo del tablón
    const lines = 46;
    for (let l = 0; l < lines; l++) {
      const bx = x0 + r() * pw;
      const amp = 2 + r() * 9;
      const freq = 0.004 + r() * 0.01;
      const ph = r() * 6.28;
      const dark = r() > 0.45;
      g.strokeStyle = dark ? `rgba(45,20,6,${0.08 + r() * 0.2})` : `rgba(255,214,160,${0.04 + r() * 0.08})`;
      g.lineWidth = (0.6 + r() * 2.4) * (S / 2048);
      g.beginPath();
      for (let y = 0; y <= S; y += 16) {
        const x = bx + Math.sin(y * freq + ph) * amp + Math.sin(y * freq * 3.1 + ph) * amp * 0.3;
        if (y) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
    }
    // nudos
    for (let n = 0; n < 1 + Math.floor(r() * 2); n++) {
      const kx = x0 + pw * (0.25 + r() * 0.5), ky = r() * S, kr = (8 + r() * 14) * (S / 2048);
      for (let ring = 6; ring > 0; ring--) {
        g.strokeStyle = `rgba(40,16,4,${0.12 + ring * 0.03})`;
        g.lineWidth = 1.4 * (S / 2048);
        g.beginPath(); g.ellipse(kx, ky, kr * ring * 0.5, kr * ring * 1.6, 0, 0, Math.PI * 2); g.stroke();
      }
      g.fillStyle = 'rgba(35,14,3,0.7)';
      g.beginPath(); g.ellipse(kx, ky, kr * 0.5, kr * 1.2, 0, 0, Math.PI * 2); g.fill();
    }
    // juntas
    g.fillStyle = 'rgba(20,8,2,0.85)';
    g.fillRect(x0, 0, Math.max(2, 3 * (S / 2048)), S);
    g.fillStyle = 'rgba(255,220,170,0.08)';
    g.fillRect(x0 + 3 * (S / 2048), 0, 2 * (S / 2048), S);
    // cortes de tablón
    const cut = r() * S;
    g.fillStyle = 'rgba(20,8,2,0.7)';
    g.fillRect(x0, cut, pw, 2 * (S / 2048));
  }
  // desgaste y barniz irregular
  for (let i = 0; i < 260; i++) {
    g.fillStyle = r() > 0.5 ? `rgba(255,225,180,${r() * 0.04})` : `rgba(30,12,2,${r() * 0.05})`;
    g.beginPath(); g.ellipse(r() * S, r() * S, 20 + r() * 120, 6 + r() * 30, r() * 3, 0, Math.PI * 2); g.fill();
  }
  return c;
}

// Mancha de salsa en la mesa (o goterón). Devuelve el rectángulo en px.
export function stainWood(c, SIZE, x, z, rad, color, { smear = null, drop = false } = {}) {
  const S = c.width, k = S / SIZE;
  const g = c.getContext('2d');
  const px = (0.5 + x / SIZE) * S, py = (0.5 + z / SIZE) * S;
  const r = rad * k;
  const t = rng(Math.round(px * 13 + py * 7));
  g.save();
  g.fillStyle = color;
  g.globalAlpha = drop ? 0.85 : 0.78;
  g.beginPath();
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const rr = r * (0.75 + t() * 0.4);
    const qx = px + Math.cos(a) * rr, qy = py + Math.sin(a) * rr;
    if (i) g.lineTo(qx, qy); else g.moveTo(qx, qy);
  }
  g.closePath();
  g.fill();
  let bx0 = px - r * 1.3, by0 = py - r * 1.3, bx1 = px + r * 1.3, by1 = py + r * 1.3;
  if (smear) {
    // arrastre: estela en la dirección del deslizamiento
    const [dx, dz, len] = smear;
    const ex = px + dx * len * k, ey = py + dz * len * k;
    g.globalAlpha = 0.55;
    g.strokeStyle = color;
    g.lineCap = 'round';
    g.lineWidth = r * 1.2;
    g.beginPath(); g.moveTo(px, py); g.lineTo(ex, ey); g.stroke();
    g.lineWidth = r * 0.5;
    g.globalAlpha = 0.4;
    g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex + dx * r * 1.5, ey + dz * r * 1.5); g.stroke();
    bx0 = Math.min(bx0, ex - r * 2); by0 = Math.min(by0, ey - r * 2); bx1 = Math.max(bx1, ex + r * 2); by1 = Math.max(by1, ey + r * 2);
  }
  if (!drop) {
    // salpicaduras
    for (let i = 0; i < 6; i++) {
      const a = t() * Math.PI * 2, d = r * (1.1 + t() * 0.8);
      g.globalAlpha = 0.7;
      g.beginPath(); g.arc(px + Math.cos(a) * d, py + Math.sin(a) * d, r * (0.06 + t() * 0.12), 0, Math.PI * 2); g.fill();
    }
  }
  // brillo húmedo
  g.globalAlpha = 0.25;
  g.fillStyle = '#ffffff';
  g.beginPath(); g.ellipse(px - r * 0.25, py - r * 0.3, r * 0.35, r * 0.15, -0.4, 0, Math.PI * 2); g.fill();
  g.restore();
  return [bx0 - 2, by0 - 2, bx1 - bx0 + 4, by1 - by0 + 4];
}

// --- Barro del bol (lathe: u alrededor, v a lo largo del perfil) --------------------
// bands: { outer: [v0,v1], band: [v0,v1], lip: [v0,v1], inner: [v0,v1] } con v en 0..1
export function makeBowlCanvas(W, H, bands) {
  const c = mk(W, H);
  const g = c.getContext('2d');
  const Y = (v) => v * H; // flipY = false
  // exterior: terracota vidriada
  const go = g.createLinearGradient(0, Y(bands.outer[0]), 0, Y(bands.outer[1]));
  go.addColorStop(0, '#6a3016'); go.addColorStop(0.5, '#b8642f'); go.addColorStop(1, '#d98a50');
  g.fillStyle = go;
  g.fillRect(0, Y(bands.outer[0]), W, Y(bands.outer[1]) - Y(bands.outer[0]));
  // franja de talavera
  const b0 = Y(bands.band[0]), b1 = Y(bands.band[1]);
  g.fillStyle = '#f2e8d4';
  g.fillRect(0, b0 - 6, W, b1 - b0 + 12);
  g.fillStyle = '#1b4896';
  g.fillRect(0, b0, W, b1 - b0);
  const n = 24;
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * W, y = (b0 + b1) / 2, s = (b1 - b0) * 0.36;
    g.fillStyle = '#f2e8d4';
    for (let p = 0; p < 4; p++) { const a = p * Math.PI / 2 + Math.PI / 4; g.beginPath(); g.ellipse(x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.6, s * 0.5, s * 0.28, a, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#e8a321';
    g.beginPath(); g.arc(x, y, s * 0.28, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f2e8d4';
    g.beginPath(); g.arc(x + W / n / 2, y, s * 0.16, 0, Math.PI * 2); g.fill();
  }
  // labio y el interior, vidriado crema
  g.fillStyle = '#f0dfc4';
  g.fillRect(0, Y(bands.lip[0]), W, Y(bands.lip[1]) - Y(bands.lip[0]));
  const gi = g.createLinearGradient(0, Y(bands.inner[0]), 0, Y(bands.inner[1]));
  gi.addColorStop(0, '#efdcbf'); gi.addColorStop(1, '#b89a72');
  g.fillStyle = gi;
  g.fillRect(0, Y(bands.inner[0]), W, Y(bands.inner[1]) - Y(bands.inner[0]));
  // irregularidades del vidriado
  const r = rng(55);
  for (let i = 0; i < 500; i++) {
    g.fillStyle = r() > 0.5 ? `rgba(255,240,220,${r() * 0.06})` : `rgba(40,15,0,${r() * 0.06})`;
    g.beginPath(); g.ellipse(r() * W, r() * H, 4 + r() * 24, 2 + r() * 8, 0, 0, Math.PI * 2); g.fill();
  }
  return c;
}

// --- Plato de las croquetas ---------------------------------------------------------
export function makePlateCanvas(W, H, rimV) {
  const c = mk(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#f6f2ea';
  g.fillRect(0, 0, W, H);
  // filetes azules del ala
  g.fillStyle = '#25539c';
  g.fillRect(0, rimV[0] * H, W, Math.max(3, (rimV[1] - rimV[0]) * H * 0.18));
  g.fillRect(0, (rimV[0] + (rimV[1] - rimV[0]) * 0.55) * H, W, Math.max(2, (rimV[1] - rimV[0]) * H * 0.08));
  const r = rng(8);
  for (let i = 0; i < 300; i++) {
    g.fillStyle = `rgba(150,140,120,${r() * 0.05})`;
    g.beginPath(); g.ellipse(r() * W, r() * H, 3 + r() * 20, 2 + r() * 6, 0, 0, Math.PI * 2); g.fill();
  }
  return c;
}

// --- Nacho: condimento de Dorito (se multiplica por el color de vértice) ----------
export function makeSeasoningCanvas(S) {
  const c = mk(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#fff3e2';
  g.fillRect(0, 0, S, S);
  const r = rng(303);
  // polvo irregular (zonas con más y menos condimento)
  for (let i = 0; i < 90; i++) {
    const tint = r();
    g.fillStyle = tint > 0.6 ? `rgba(230,120,40,${0.08 + r() * 0.1})` : tint > 0.3 ? `rgba(255,236,190,${0.1 + r() * 0.15})` : `rgba(170,70,20,${0.05 + r() * 0.08})`;
    g.beginPath(); g.ellipse(r() * S, r() * S, 10 + r() * 60, 8 + r() * 40, r() * 3, 0, Math.PI * 2); g.fill();
  }
  // burbujas del frito (más claras con borde tostado)
  for (let i = 0; i < 70; i++) {
    const x = r() * S, y = r() * S, rr = 2 + r() * 7;
    g.fillStyle = 'rgba(140,60,10,0.25)';
    g.beginPath(); g.arc(x + 1, y + 1, rr, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,248,230,0.55)';
    g.beginPath(); g.arc(x, y, rr * 0.8, 0, Math.PI * 2); g.fill();
  }
  // especias: puntitos rojos, granate y amarillos
  const cols = ['rgba(190,40,15,0.75)', 'rgba(120,25,8,0.7)', 'rgba(255,200,60,0.8)', 'rgba(230,90,20,0.7)'];
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = cols[i % cols.length];
    const s = 0.6 + r() * 1.8;
    g.fillRect(r() * S, r() * S, s, s);
  }
  return c;
}
// Condimento + título grabado a fuego (nachos de los juegos). La uv del nacho es
// 0.5 + pos * 0.42, y clavado tiene la punta abajo: el texto se escribe derecho
// en la parte de arriba del triángulo (lo que asoma del dip)
export function makeBurntCanvas(S, title) {
  const c = makeSeasoningCanvas(S);
  const g = c.getContext('2d');
  const words = title.toUpperCase().split(/\s+/);
  // repartir en líneas cortas
  const lines = [];
  for (const w of words) {
    const lastLine = lines[lines.length - 1];
    if (lastLine && (lastLine + ' ' + w).length <= 9) lines[lines.length - 1] = lastLine + ' ' + w;
    else lines.push(w);
  }
  const n = lines.length;
  const size = S * (n === 1 ? 0.11 : n === 2 ? 0.085 : 0.066);
  const cx = S * 0.5, cy = S * (0.36 + (n - 1) * 0.02);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `900 ${size}px "Archivo", "Arial Black", Impact, sans-serif`;
  const draw = (fill, blur, shadow, dy = 0) => {
    g.save();
    g.fillStyle = fill;
    g.shadowColor = shadow;
    g.shadowBlur = blur;
    lines.forEach((l, i) => {
      const y = cy + (i - (n - 1) / 2) * size * 1.02 + dy;
      // el ancho del triángulo se estrecha hacia la punta
      const maxW = S * (0.62 - (y / S - 0.3) * 0.5);
      g.save();
      const w = g.measureText(l).width;
      g.translate(cx, y);
      if (w > maxW) g.scale(maxW / w, 1);
      g.fillText(l, 0, 0);
      g.restore();
    });
    g.restore();
  };
  // chamuscado alrededor, quemado y brasa en el borde de las letras
  draw('rgba(90,35,5,0.55)', S * 0.03, 'rgba(70,25,0,0.9)');
  draw('rgba(255,140,40,0.5)', S * 0.008, 'rgba(255,120,20,0.6)', S * 0.002);
  draw('#2a1206', S * 0.004, 'rgba(20,6,0,0.9)');
  return c;
}

// relieve (granulado) para bumpMap
export function makeGrainCanvas(S, seed = 9, dots = 5000) {
  const c = mk(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, S, S);
  const r = rng(seed);
  for (let i = 0; i < dots; i++) {
    const v = Math.floor(r() * 255);
    g.fillStyle = `rgba(${v},${v},${v},0.5)`;
    const s = 1 + r() * 3;
    g.beginPath(); g.arc(r() * S, r() * S, s, 0, Math.PI * 2); g.fill();
  }
  return c;
}

// --- Croqueta: empanado ---------------------------------------------------------------
export function makeCrumbCanvas(S) {
  const c = mk(S, S);
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, S);
  gr.addColorStop(0, '#c98a3c'); gr.addColorStop(0.5, '#d9a050'); gr.addColorStop(1, '#b8752e');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  const r = rng(1234);
  for (let i = 0; i < 3800; i++) {
    const t = r();
    g.fillStyle = t > 0.7 ? `rgba(245,200,120,${0.5 + r() * 0.4})` : t > 0.35 ? `rgba(150,85,25,${0.4 + r() * 0.4})` : `rgba(110,55,15,${0.3 + r() * 0.3})`;
    const x = r() * S, y = r() * S, s = 1 + r() * 4;
    g.beginPath();
    g.moveTo(x, y); g.lineTo(x + s, y + r() * s); g.lineTo(x + r() * s, y + s); g.closePath();
    g.fill();
  }
  return c;
}
