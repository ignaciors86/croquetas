// Geometrías y materiales de la mesa 3D (reciben THREE para cargarlo bajo demanda).

// --- Medidas (coordenadas locales del bol; el pie apoya en y = 0) ------------------
export const BOWL = {
  RIM_Y: 2.05,
  RIM_R: 3.1,
  OUT_R: 3.38,
  FOOT_R: 1.55,
  DIP_Y: 1.72,
  DIP_R: 2.9,
  DOME: 0.2,
  INNER_BOTTOM: 0.42,
};
export const surfaceAt = (r) => BOWL.DIP_Y + BOWL.DOME * Math.max(0, 1 - (r / BOWL.DIP_R) ** 2);
export const PLATE = { R: 2.35, TOP: 0.16 };
export const CROQ = { R: 0.4, LEN: 1.0 }; // radio y longitud del cilindro central

// Perfil del bol: [r, y] de fuera (pie) a dentro (fondo). Los índices marcan las
// bandas de la textura (v = índice / (n - 1))
const BOWL_PROFILE = [
  [0, 0.0], [1.4, 0.0], [1.55, 0.05], [1.62, 0.2], // 0-3 pie
  [2.15, 0.55], [2.62, 0.95], [2.98, 1.38], [3.24, 1.78], [3.38, 2.0], // 4-8 pared
  [3.32, 2.1], [3.16, 2.08], // 9-10 labio
  [3.02, 1.9], [2.75, 1.45], [2.25, 0.98], [1.5, 0.62], [0.7, 0.46], [0, 0.42], // 11-16 interior
];
const vOf = (i) => i / (BOWL_PROFILE.length - 1);
export const BOWL_BANDS = { outer: [0, vOf(8)], band: [vOf(5), vOf(6.6)], lip: [vOf(8), vOf(10.6)], inner: [vOf(10.6), 1] };

export function bowlGeometry(THREE) {
  const pts = BOWL_PROFILE.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 96);
  return geo;
}

const PLATE_PROFILE = [[0, 0.0], [1.3, 0.0], [1.42, 0.04], [1.55, 0.1], [2.25, 0.3], [2.36, 0.34], [2.32, 0.38], [2.2, 0.36], [1.58, 0.18], [0.8, 0.16], [0, 0.16]];
export const PLATE_RIM_V = [4 / 10, 7 / 10];
export function plateGeometry(THREE) {
  return new THREE.LatheGeometry(PLATE_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 72);
}

// Superficie abombada de los dips, uv cenital (ver textures.makeDipsCanvas)
export function domeGeometry(THREE, R = BOWL.DIP_R, rings = 24, segments = 72) {
  const pos = [0, surfaceAt(0), 0], uv = [0.5, 0.5], idx = [];
  for (let k = 1; k <= rings; k++) {
    const r = (k / rings) * R;
    for (let s = 0; s < segments; s++) {
      const t = (s / segments) * Math.PI * 2;
      const x = Math.cos(t) * r, z = Math.sin(t) * r;
      pos.push(x, surfaceAt(r) + (k === rings ? -0.02 : 0), z);
      uv.push(0.5 + x / (2 * R), 0.5 + z / (2 * R));
    }
  }
  for (let s = 0; s < segments; s++) idx.push(0, 1 + ((s + 1) % segments), 1 + s);
  for (let k = 1; k < rings; k++) {
    for (let s = 0; s < segments; s++) {
      const a = 1 + (k - 1) * segments + s, b = 1 + (k - 1) * segments + ((s + 1) % segments);
      idx.push(a, b, a + segments, b, b + segments, a + segments);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Mesa: plano con uv = posición (ver textures.makeWoodCanvas)
export function tableGeometry(THREE, size) {
  const h = size / 2;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-h, 0, -h, h, 0, -h, h, 0, h, -h, 0, h], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 2, 1, 0, 3, 2]);
  return geo;
}

// --- Nacho ---------------------------------------------------------------------------
// A partir de engine/nacho.js (contorno, curvatura, grosor) con normales suaves y
// canto redondeado: sin aristas visibles. Color de vértice = degradado de
// tostado (centro claro → bordes tostados) y la textura pone el condimento.
export function nachoGeometry(THREE, g, { segments, rings }) {
  const n = g.verts.length;
  const front = n / 2;
  const [cx, cy] = g.verts[0];
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const base = g.type.base.map(c => c / 255), toast = g.type.toast.map(c => c / 255);
  const ringOf = (i) => (i === 0 ? 0 : 1 + Math.floor((i - 1) / segments));
  for (let v = 0; v < n; v++) {
    const p = g.verts[v];
    pos[v * 3] = p[0]; pos[v * 3 + 1] = p[1]; pos[v * 3 + 2] = p[2];
    const local = v % front;
    const ring = ringOf(local);
    let [nx, ny, nz] = g.vnorm[v];
    if (ring >= rings - 1 && ring > 0) {
      // canto redondeado: la normal se abre hacia fuera en los dos últimos anillos
      let ox = p[0] - cx, oy = p[1] - cy;
      const ol = Math.hypot(ox, oy) || 1; ox /= ol; oy /= ol;
      const w = ring === rings ? 1.6 : 0.35;
      nx += ox * w; ny += oy * w;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    }
    nrm[v * 3] = nx; nrm[v * 3 + 1] = ny; nrm[v * 3 + 2] = nz;
    const f = ring / rings;
    const t = Math.min(1, Math.pow(f, 3) * 0.55 + (v >= front ? 0.06 : 0));
    col[v * 3] = base[0] + (toast[0] - base[0]) * t;
    col[v * 3 + 1] = base[1] + (toast[1] - base[1]) * t;
    col[v * 3 + 2] = base[2] + (toast[2] - base[2]) * t;
    uv[v * 2] = 0.5 + p[0] * 0.42; uv[v * 2 + 1] = 0.5 + p[1] * 0.42;
  }
  const idx = [];
  for (const f of g.faces) for (let i = 1; i < f.v.length - 1; i++) idx.push(f.v[0], f.v[i], f.v[i + 1]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

// --- Croqueta ------------------------------------------------------------------------
export function croquetaGeometry(THREE, seed = 1) {
  const geo = new THREE.CapsuleGeometry(CROQ.R, CROQ.LEN, 10, 28);
  geo.rotateZ(Math.PI / 2); // a lo largo de X
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  const s = seed * 1.7;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const r = Math.hypot(v.y, v.z) || 1;
    // abultamientos del empanado + algo aplastada por debajo
    // ruido isótropo (sin direcciones dominantes: nada de "rayas")
    const bump = 0.016 * Math.sin(v.x * 9.1 + v.y * 6.3 + s) * Math.sin(v.z * 8.7 - v.x * 5.2 + s * 2)
      + 0.01 * Math.sin(v.x * 17.3 - v.z * 13.1 + v.y * 11.7 + s * 3)
      + 0.006 * Math.sin(v.y * 31.7 + v.z * 27.3 - v.x * 23.9);
    const k = 1 + bump / CROQ.R;
    v.y *= k * (v.y < 0 ? 0.9 : 1); v.z *= k;
    v.x *= 1 + 0.03 * Math.sin(s);
    p.setXYZ(i, v.x, v.y, v.z);
    void r;
  }
  // uv propias (la de la cápsula estira el empanado en rayas): alrededor y a lo largo
  const uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    uv.setXY(i, (Math.atan2(v.z, v.y) / (Math.PI * 2) + 0.5) * 2.5, v.x * 1.4 + 0.5);
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

// --- Material con salsas ------------------------------------------------------------
// Añade al MeshStandardMaterial:
//  - capa de salsa recogida (uCoatOn/uCoatColor) donde dot(pos, uCoatAxis) > uCoatLevel,
//    con borde ondulado y brillo húmedo
//  - chorretón de queso fundido por encima con goterones (uDrizzle)
export function patchSauce(THREE, mat, { axis = [0, 1, 0], side = [1, 0, 0], drizzle = false, seed = 0, mirrorBack = false } = {}) {
  const u = {
    uCoatOn: { value: 0 },
    uCoatColor: { value: new THREE.Color('#ffffff') },
    uCoatLevel: { value: 9 },
    uCoatAxis: { value: new THREE.Vector3(...axis) },
    uCoatSide: { value: new THREE.Vector3(...side) },
    uSeed: { value: seed },
    uDrizzle: { value: drizzle ? 1 : 0 },
    uCheese: { value: new THREE.Color('#f6d98c') },
  };
  mat.userData.sauce = u;
  mat.customProgramCacheKey = () => (mirrorBack ? 'sauce-v1-m' : 'sauce-v1');
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = 'varying vec3 vLocalP;\nvarying float vLocalNz;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocalP = position;\nvLocalNz = normal.z;');
    // el texto grabado se lee derecho por las dos caras del nacho
    if (mirrorBack) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec2 mUv = vMapUv;
  if (vLocalNz > 0.0) mUv.x = 1.0 - mUv.x;
  vec4 sampledDiffuseColor = texture2D( map, mUv );
  diffuseColor *= sampledDiffuseColor;
#endif`);
    }
    shader.fragmentShader = `varying vec3 vLocalP;
varying float vLocalNz;
uniform float uCoatOn; uniform vec3 uCoatColor; uniform float uCoatLevel; uniform vec3 uCoatAxis; uniform vec3 uCoatSide;
uniform float uSeed; uniform float uDrizzle; uniform vec3 uCheese;
float sauceHash(float n) { return fract(sin(n) * 43758.5453); }
` + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
float wetMask = 0.0;
if (uDrizzle > 0.5) {
  float yb = -0.34 + 0.07 * sin(vLocalP.x * 7.0 + uSeed) + 0.03 * sin(vLocalP.x * 17.0 + uSeed * 2.0);
  float band = smoothstep(0.055, 0.03, abs(vLocalP.y - yb));
  float cxx = vLocalP.x * 5.0 + uSeed;
  float cell = floor(cxx);
  float len = sauceHash(cell + uSeed) * 0.55;
  float fx = abs(fract(cxx) - 0.5);
  float w = 0.08 + 0.06 * smoothstep(yb + len - 0.09, yb + len, vLocalP.y);
  float drip = (1.0 - smoothstep(w - 0.02, w, fx)) * step(yb, vLocalP.y) * (1.0 - smoothstep(yb + len - 0.01, yb + len + 0.02, vLocalP.y)) * step(0.2, len);
  float q = max(band, drip);
  diffuseColor.rgb = mix(diffuseColor.rgb, uCheese, q);
  wetMask = max(wetMask, q * 0.85);
}
if (uCoatOn > 0.5) {
  float along = dot(vLocalP, uCoatAxis);
  float sd = dot(vLocalP, uCoatSide);
  float e = uCoatLevel + 0.04 * sin(sd * 21.0 + uSeed) + 0.025 * sin(sd * 43.0 + uSeed * 0.7);
  float c = smoothstep(e - 0.015, e + 0.015, along);
  // grumos: borde más grueso con gotas
  diffuseColor.rgb = mix(diffuseColor.rgb, uCoatColor, c);
  wetMask = max(wetMask, c);
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.2, wetMask);');
  };
  return u;
}
