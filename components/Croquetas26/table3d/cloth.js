// Mantel de tela real: malla de partículas (Verlet) con restricciones de
// distancia y de flexión, apoyada en el tablero y colgando por los bordes.
// Se agarra por cualquier punto; al tirar hace pliegues, arrastra lo que tiene
// encima por rozamiento y, si se tira fuerte, se escurre por debajo (truco del mantel).

const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

export function createCloth(THREE, { table, floorY, texture, spacing = 0.55, overhang = 1.7 }) {
  const { x0, x1, z0, z1 } = table; // rectángulo del tablero (arriba en y = 0)
  const CW = x1 - x0 + overhang * 2, CD = z1 - z0 + overhang * 2;
  const NX = Math.round(CW / spacing) + 1, NZ = Math.round(CD / spacing) + 1;
  const sx = CW / (NX - 1), sz = CD / (NZ - 1);
  const N = NX * NZ;
  const p = new Float32Array(N * 3), o = new Float32Array(N * 3), f = new Float32Array(N * 3);
  const hold = new Float32Array(N); // rozamiento extra (objetos encima)
  const loose = new Uint8Array(N); // pies de un pliegue de pie: resbalan
  const TOP = 0.022; // un pelín por encima del tablero (sin parpadeos con la madera)
  const SLAB = 0.72; // grosor del tablero: la tela no atraviesa el canto
  const SKIN = 0.06; // separación de la tela con el canto
  const GRAV = 30; // gravedad (escala de la escena: la tela cae y se aplana enseguida)
  const H = 1 / 120; // subpaso de la simulación
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = (j * NX + i) * 3;
    p[k] = x0 - overhang + i * sx; p[k + 1] = TOP; p[k + 2] = z0 - overhang + j * sz;
  }
  o.set(p);
  // restricciones: estructurales (i±1, j±1) y de flexión (i±2, j±2), más blandas
  const cons = [];
  const add = (a, b, rest, stiff) => cons.push(a, b, rest, stiff);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const a = j * NX + i;
    if (i + 1 < NX) add(a, a + 1, sx, 1);
    if (j + 1 < NZ) add(a, a + NX, sz, 1);
    // flexión blanda: las arrugas no se quedan de pie, caen y se aplanan
    if (i + 2 < NX) add(a, a + 2, sx * 2, 0.1);
    if (j + 2 < NZ) add(a, a + NX * 2, sz * 2, 0.1);
  }
  const C = new Float32Array(cons);

  // malla
  const geo = new THREE.BufferGeometry();
  const uv = new Float32Array(N * 2);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; uv[k * 2] = i / (NX - 1); uv[k * 2 + 1] = j / (NZ - 1); }
  const idx = [];
  for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  // lo que se pinta: la simulación + arrugas donde la tela se amontona
  const r = new Float32Array(N * 3);
  r.set(p);
  const wrinkle = () => {
    r.set(p);
    for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) {
      const n = j * NX + i, k = n * 3;
      if (p[k + 1] > TOP + 0.01) continue;
      const dist = (m) => Math.hypot(p[m * 3] - p[k], p[m * 3 + 2] - p[k + 2]);
      const avg = (dist(n - 1) + dist(n + 1)) / (2 * sx) * 0.5 + (dist(n - NX) + dist(n + NX)) / (2 * sz) * 0.5;
      const c = clampN(1 - avg, 0, 0.6);
      if (c > 0.02) r[k + 1] = TOP + c * 0.32 * (0.65 + 0.35 * Math.sin(i * 1.7 + j * 2.3));
    }
  };
  geo.setAttribute('position', new THREE.BufferAttribute(r, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  mesh.receiveShadow = true;
  mesh.castShadow = true;

  let pin = -1;
  const pinTarget = new Float32Array(3);
  const inside = (x, z, m = 0) => x > x0 + m && x < x1 - m && z > z0 + m && z < z1 - m;

  const collide = (k) => {
    const x = p[k], z = p[k + 2];
    if (p[k + 1] < TOP && inside(x, z)) {
      // ¿claramente por debajo del tablero (llega por el canto)? sale hacia el lado
      // más cercano, sin velocidad (si no, mete energía y la tela se arruga sola)
      if (p[k + 1] < -0.15) {
        const dl = x - x0, dr = x1 - x, dn = z - z0, df = z1 - z, m = Math.min(dl, dr, dn, df);
        if (m === dl) p[k] = x0 - SKIN; else if (m === dr) p[k] = x1 + SKIN; else if (m === dn) p[k + 2] = z0 - SKIN; else p[k + 2] = z1 + SKIN;
        o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2];
      } else {
        p[k + 1] = TOP;
        // rozamiento con la madera: estático (si apenas se mueve, no se mueve: así
        // no se escurre sola por el peso de lo que cuelga) y dinámico al tirar
        const hd = hold[k / 3];
        const dx = p[k] - o[k], dz = p[k + 2] - o[k + 2], d = Math.hypot(dx, dz);
        // < 1,6 u/s: casi no se mueve (cede un pelín bajo carga: así un pliegue de
        // pie se va abriendo y cae, pero el mantel no se escurre solo)
        if (!loose[k / 3] && d < (1.6 + hd * 3) * H) { const cr = hd > 0 ? 0 : 0.07; p[k] = o[k] + dx * cr; p[k + 2] = o[k + 2] + dz * cr; }
        else { const fr = 0.25 + hd * 0.45; p[k] = o[k] + dx * (1 - fr); p[k + 2] = o[k + 2] + dz * (1 - fr); }
        o[k + 1] = p[k + 1];
      }
    }
    else if (p[k + 1] < TOP && p[k + 1] > -SLAB && inside(x, z, -SKIN)) {
      // pegada al canto por fuera: se separa un poco (no se mete en la madera)
      const dl = x0 - x, dr = x - x1, dn = z0 - z, df = z - z1, m = Math.max(dl, dr, dn, df);
      if (m === dl) p[k] = x0 - SKIN; else if (m === dr) p[k] = x1 + SKIN; else if (m === dn) p[k + 2] = z0 - SKIN; else p[k + 2] = z1 + SKIN;
    }
    if (p[k + 1] < floorY + 0.01) { p[k + 1] = floorY + 0.01; o[k] += (p[k] - o[k]) * 0.6; o[k + 2] += (p[k + 2] - o[k + 2]) * 0.6; }
  };

  const sub = (dt) => {
    const g = -GRAV * dt * dt;
    for (let n = 0; n < N; n++) {
      const k = n * 3;
      const vx = (p[k] - o[k]) * 0.985, vy = (p[k + 1] - o[k + 1]) * 0.985, vz = (p[k + 2] - o[k + 2]) * 0.985;
      o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2];
      p[k] += vx; p[k + 1] += vy + g; p[k + 2] += vz;
      // un soplo de aire en lo que no está apoyado: rompe los equilibrios
      // imposibles (una "tienda de campaña" perfecta) y el pliegue cae
      if (p[k + 1] > TOP + 0.04 && n !== pin) { p[k] += (Math.random() - 0.5) * 0.0012; p[k + 2] += (Math.random() - 0.5) * 0.0012; }
    }
    for (let it = 0; it < 4; it++) {
      for (let c = 0; c < C.length; c += 4) {
        const a = C[c] * 3, b = C[c + 1] * 3, rest = C[c + 2], st = C[c + 3];
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        // la flexión solo actúa si se dobla casi del todo (la tela real apenas
        // tiene rigidez: los pliegues caen por su peso)
        if (st < 1 && d > rest * 0.55) continue;
        // junto al tablero la tela se amontona sin resistencia (cae plana por su peso)
        if (st === 1 && d < rest && p[a + 1] < 0.6 && p[b + 1] < 0.6) continue;
        // la tela apenas resiste que la compriman (se arruga y cae); estirarla, sí
        const diff = ((d - rest) / d) * 0.5 * (st === 1 && d < rest ? 0.12 : st);
        const wa = C[c] === pin ? 0 : 1 - hold[C[c]] * 0.7, wb = C[c + 1] === pin ? 0 : 1 - hold[C[c + 1]] * 0.7;
        const s = wa + wb || 1;
        p[a] += dx * diff * (2 * wa / s); p[a + 1] += dy * diff * (2 * wa / s); p[a + 2] += dz * diff * (2 * wa / s);
        p[b] -= dx * diff * (2 * wb / s); p[b + 1] -= dy * diff * (2 * wb / s); p[b + 2] -= dz * diff * (2 * wb / s);
      }
      if (pin >= 0) { const k = pin * 3; p[k] = pinTarget[0]; p[k + 1] = pinTarget[1]; p[k + 2] = pinTarget[2]; }
    }
    // pliegues "de pie" (una cresta con los dos vecinos apoyados): en la tela de
    // verdad se vencen hacia un lado. Se empuja la cresta y sus pies pueden
    // resbalar (si no, el rozamiento la sostiene como un caballete)
    loose.fill(0);
    for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) {
      const n = j * NX + i, k = n * 3;
      if (n === pin || p[k + 1] < TOP + 0.03 || p[k + 1] > 1.5) continue;
      const low = (m) => p[m * 3 + 1] < TOP + 0.01;
      if (low(n - 1) && low(n + 1)) { p[k] += 0.003; loose[n - 1] = loose[n + 1] = 1; }
      else if (low(n - NX) && low(n + NX)) { p[k + 2] += 0.003; loose[n - NX] = loose[n + NX] = 1; }
    }
    for (let n = 0; n < N; n++) collide(n * 3);
  };

  // objetos encima: { x, z, r } → más rozamiento bajo ellos
  const setWeights = (list) => {
    hold.fill(0);
    for (const w of list) {
      for (let n = 0; n < N; n++) {
        const k = n * 3;
        if (p[k + 1] > 0.4) continue;
        const dx = p[k] - w.x, dz = p[k + 2] - w.z;
        if (dx * dx + dz * dz < w.r * w.r) hold[n] = 1;
      }
    }
  };

  // subpaso fijo: el comportamiento no depende de los fps
  let acc = 0;
  const step = (dt, weights) => {
    f.set(p);
    if (weights) setWeights(weights);
    acc = Math.min(acc + dt, H * 3);
    while (acc >= H) { sub(H); acc -= H; }
    wrinkle();
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  };

  // la tela bajo un punto (sobre el tablero): cuánto se ha movido este fotograma y su altura
  const sample = (x, z) => {
    let best = -1, bd = Infinity;
    for (let n = 0; n < N; n++) {
      const k = n * 3;
      if (p[k + 1] > 0.6 || p[k + 1] < -0.05) continue;
      const dx = p[k] - x, dz = p[k + 2] - z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = n; }
    }
    if (best < 0 || bd > (sx * 1.2) ** 2) return null;
    const k = best * 3;
    return { dx: p[k] - f[k], dz: p[k + 2] - f[k + 2], y: p[k + 1] - TOP, idx: best };
  };

  const nearest = (pt) => {
    let best = -1, bd = Infinity;
    for (let n = 0; n < N; n++) { const k = n * 3; const d = (p[k] - pt.x) ** 2 + (p[k + 1] - pt.y) ** 2 + (p[k + 2] - pt.z) ** 2; if (d < bd) { bd = d; best = n; } }
    return best;
  };
  const grab = (pt) => { pin = nearest(pt); const k = pin * 3; pinTarget[0] = p[k]; pinTarget[1] = p[k + 1]; pinTarget[2] = p[k + 2]; };
  const drag = (t) => { pinTarget[0] = t.x; pinTarget[1] = t.y; pinTarget[2] = t.z; };
  const release = () => { pin = -1; };
  // uv de la tela en un punto del mundo (para manchas y quemaduras)
  const uvAt = (x, z) => {
    const s = sample(x, z);
    if (!s) return null;
    return [uv[s.idx * 2], uv[s.idx * 2 + 1]];
  };

  // asentar la tela al empezar (cuelga por los bordes)
  for (let i = 0; i < 180; i++) sub(H);
  r.set(p);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  return { mesh, step, sample, grab, drag, release, uvAt, inside, grabbed: () => pin >= 0, size: [CW, CD] };
}
