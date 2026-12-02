// Geometría procedural de una croqueta: cilindro con puntas redondeadas
// (ligeramente achatadas), proporción ~2.2:1, con pequeñas irregularidades
// "hechas a mano" deterministas a partir de una semilla.
// Coordenadas en "unidades mundo": la croqueta mide ~2.8 de largo.

const TAU = Math.PI * 2;

export const mulberry32 = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const cache = new Map();

export function getCroquetaGeometry(seed = 1, { rings = 22, segments = 32, crumbs = 320 } = {}) {
  const key = `${seed}:${rings}:${segments}:${crumbs}`;
  if (cache.has(key)) return cache.get(key);

  const rnd = mulberry32(seed * 9973 + 17);
  const radius = 0.6 + rnd() * 0.06;
  const capLength = radius * (0.78 + rnd() * 0.12); // puntas algo achatadas
  const bodyHalf = 0.72 + rnd() * 0.16; // mitad del tramo cilíndrico
  const halfLength = bodyHalf + capLength;
  const bend = (rnd() - 0.5) * 0.08;
  const squash = 0.9 + rnd() * 0.05; // base un poco aplanada (apoyada en el plato)
  const waves = Array.from({ length: 4 }, () => ({
    kt: 2 + Math.floor(rnd() * 4),
    kx: (rnd() * 2 - 1) * 2,
    ph: rnd() * TAU,
    a: 0.006 + rnd() * 0.012,
  }));

  // Perfil tipo cápsula: radio constante en el cuerpo, casquetes en las puntas
  const profile = (x) => {
    const ax = Math.abs(x);
    if (ax <= bodyHalf) return radius;
    const u = Math.min(1, (ax - bodyHalf) / capLength);
    return radius * Math.sqrt(Math.max(0, 1 - u * u));
  };

  const surface = (x, theta, out) => {
    let wobble = 1;
    for (const w of waves) wobble += w.a * Math.sin(w.kt * theta + w.kx * x + w.ph);
    const rho = profile(x) * wobble;
    let y = rho * Math.cos(theta);
    const z = rho * Math.sin(theta);
    if (y < 0) y *= squash;
    const t = x / halfLength;
    y += bend * t * t;
    out[0] = x;
    out[1] = y;
    out[2] = z;
    return out;
  };

  const a = [0, 0, 0];
  const b = [0, 0, 0];
  const c = [0, 0, 0];
  const normalAt = (x, theta, out) => {
    const ax = Math.abs(x);
    // En la punta exacta la normal es el eje
    if (ax >= halfLength - 1e-4) {
      out[0] = Math.sign(x); out[1] = 0; out[2] = 0;
      return out;
    }
    const e = 1e-3;
    surface(x, theta, a);
    surface(x + e, theta, b);
    surface(x, theta + e, c);
    const tx = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const tt = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nx = tt[1] * tx[2] - tt[2] * tx[1];
    let ny = tt[2] * tx[0] - tt[0] * tx[2];
    let nz = tt[0] * tx[1] - tt[1] * tx[0];
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    // Asegurar que apunta hacia fuera
    if (a[0] * nx + a[1] * ny + a[2] * nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    out[0] = nx; out[1] = ny; out[2] = nz;
    return out;
  };

  // Anillos: repartidos para que haya resolución en las puntas redondeadas
  const xs = [];
  const capRings = Math.max(3, Math.round(rings * 0.25));
  const bodyRings = rings - capRings * 2;
  for (let k = 0; k < capRings; k++) {
    const phi = (k / capRings) * (Math.PI / 2);
    xs.push(-(bodyHalf + capLength * Math.cos(phi)));
  }
  for (let k = 0; k < bodyRings; k++) {
    xs.push(-bodyHalf + (2 * bodyHalf * k) / Math.max(1, bodyRings - 1));
  }
  for (let k = capRings - 1; k >= 0; k--) {
    const phi = (k / capRings) * (Math.PI / 2);
    xs.push(bodyHalf + capLength * Math.cos(phi));
  }

  const ringCount = xs.length;
  const count = ringCount * segments;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const p = [0, 0, 0];
  const n = [0, 0, 0];
  for (let i = 0; i < ringCount; i++) {
    const x = xs[i];
    for (let j = 0; j < segments; j++) {
      const theta = (TAU * j) / segments;
      surface(x, theta, p);
      normalAt(x, theta, n);
      const k = (i * segments + j) * 3;
      positions[k] = p[0]; positions[k + 1] = p[1]; positions[k + 2] = p[2];
      normals[k] = n[0]; normals[k + 1] = n[1]; normals[k + 2] = n[2];
    }
  }

  // Pan rallado: motas sobre la superficie (no "pelos")
  const crumbPositions = new Float32Array(crumbs * 3);
  const crumbNormals = new Float32Array(crumbs * 3);
  const crumbTone = new Float32Array(crumbs); // 0 = tostado oscuro, 1 = claro
  const crumbSize = new Float32Array(crumbs);
  for (let i = 0; i < crumbs; i++) {
    // Distribuir por superficie: más en el cuerpo, algunas en las puntas
    const x = halfLength * (rnd() * 1.9 - 0.95);
    const theta = rnd() * TAU;
    surface(x, theta, p);
    normalAt(x, theta, n);
    // Separar un pelín de la superficie para que no parpadee con el relleno
    crumbPositions[i * 3] = p[0] + n[0] * 0.004;
    crumbPositions[i * 3 + 1] = p[1] + n[1] * 0.004;
    crumbPositions[i * 3 + 2] = p[2] + n[2] * 0.004;
    crumbNormals.set(n, i * 3);
    crumbTone[i] = rnd();
    crumbSize[i] = 0.6 + rnd() * 1.1;
  }

  const geometry = {
    seed,
    rings: ringCount,
    segments,
    positions,
    normals,
    crumbPositions,
    crumbNormals,
    crumbTone,
    crumbSize,
    crumbCount: crumbs,
    halfLength,
    radius,
    // Medidas "de plano" en milímetros para las cotas (croqueta de ~6 cm)
    lengthMm: Math.round(halfLength * 2 * 22),
    diameterMm: Math.round(radius * 2 * 22),
  };
  cache.set(key, geometry);
  return geometry;
}
