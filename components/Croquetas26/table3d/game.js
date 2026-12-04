// Capa de juego de la mesa 3D: los nachos del bol cobran vida como jugadores
// (sacan la cabeza, se sacuden la salsa, saltan del bol y corren a su sitio en
// el corro), y las cartas, el turno y la cámara de juego se pintan en la mesa.
//
// El estado llega de React por bridge.current.state (ver Mesa.jsx):
//  { mode: 'home'|'game', mySlug, seats: [{ key, name, isYou, count, crown, active }],
//    pile: { key, cards: [ids], seat }, cah: { black, answers, submitted, phase, winner },
//    cards, offsets: { [name]: { x, z, at } }, roundKey, pokes: [{ t, toName }] }

import { culoCardCanvas, cahCardCanvas, cardBackCanvas } from './cards';
import { BOWL, surfaceAt } from './meshes';
import { ZONES, dipAt } from './textures';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIn = (t) => t * t * t;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
// suavizado independiente de los fps (rate: cuánto tira por segundo)
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const seg = (k, a, b) => clamp((k - a) / (b - a), 0, 1);
const RUN_SPEED = 4.4;
// cada jugador elige su salsa (se mete de cabeza): el piquito queda de ese color
const SAUCES = ['salsa', 'guac', 'queso', 'frijol', 'crema'];
const rngFrom = (seed) => { let s = (Math.floor(Math.abs(seed) * 99991) % 2147483646) + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
// duraciones de la salida del bol
const T_EMERGE = 1.0, T_HOP = 0.5, T_DUNK = 1.15, T_SHAKE = 0.55;
const INTRO = new Set(['emerge', 'hop', 'dunk', 'shake']);

export function createGameLayer({ THREE, scene, items, bowl, bowlGroup, helpers, maxAniso }) {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const G = V(0, 0, 6.4); // centro del corro
  const chars = new Map(); // key → personaje
  // los personajes se fabrican con lo que hay en el bol: brazos y boca de queso
  // fundido, ojos de rodaja de jalapeño con pupila de aceituna
  const limbMat = new THREE.MeshStandardMaterial({ color: '#f2cc63', roughness: 0.22, metalness: 0 });
  const footMat = new THREE.MeshStandardMaterial({ color: '#2a1a10', roughness: 0.6 });
  const jalCanvas = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#3a7020'; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#a7c860'; g.beginPath(); g.arc(64, 64, 50, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#eef3c4'; g.beginPath(); g.arc(64, 64, 26, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fbf6d8';
    for (let i = 0; i < 6; i++) { const a = i * 1.05; g.beginPath(); g.ellipse(64 + Math.cos(a) * 36, 64 + Math.sin(a) * 36, 6, 4, a, 0, Math.PI * 2); g.fill(); }
    return c;
  })();
  const jalTex = new THREE.CanvasTexture(jalCanvas);
  jalTex.colorSpace = THREE.SRGBColorSpace;
  const eyeMat = new THREE.MeshStandardMaterial({ map: jalTex, roughness: 0.3, side: THREE.DoubleSide });
  const pupilMat = new THREE.MeshStandardMaterial({ color: '#0d0b0a', roughness: 0.15 });
  const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  // blanco del ojo con venitas finas (se notan más al enrojecerse)
  const veinsTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(200,40,40,0.45)'; g.lineWidth = 1.2;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      g.beginPath(); g.moveTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62);
      g.quadraticCurveTo(64 + Math.cos(a + 0.3) * 44, 64 + Math.sin(a + 0.3) * 44, 64 + Math.cos(a) * 34, 64 + Math.sin(a) * 34);
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const SCLERA_WHITE = new THREE.Color('#ffffff'), SCLERA_RED = new THREE.Color('#ff9c8f');
  const discGeo = new THREE.CircleGeometry(1, 24);
  const olive = new THREE.TorusGeometry(1, 0.42, 8, 18);
  const goldMat = new THREE.MeshStandardMaterial({ color: '#f2b632', roughness: 0.25, metalness: 0.8 });
  const sphere = new THREE.SphereGeometry(1, 16, 12);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
  const texCache = new Map();
  const tex = (key, make) => {
    if (!texCache.has(key)) {
      const t = new THREE.CanvasTexture(make());
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
      texCache.set(key, t);
    }
    return texCache.get(key);
  };
  const cardGeo = new THREE.PlaneGeometry(0.92, 1.38);
  const cahGeo = new THREE.PlaneGeometry(1.0, 1.375);
  const smallBack = new THREE.PlaneGeometry(0.34, 0.5);
  const backMats = {};

  // anillo de turno
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 48), new THREE.MeshBasicMaterial({ color: '#ff7a2e', transparent: true, opacity: 0.8, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  ring.visible = false;
  scene.add(ring);

  const pileGroup = new THREE.Group();
  scene.add(pileGroup);
  let pileKey = null;
  let cahKey = null;
  let cahPrev = { phase: null, black: null, count: 0 };
  const answerMeshes = [];

  let mode = 'home';
  let enteredAt = 0;
  let nextSlot = 0; // cuándo puede empezar la siguiente salida del bol
  let lastTime = 0;
  let lastThrowKey = null;
  let lastPokeT = Date.now();

  // --- Personaje ----------------------------------------------------------------
  // cada Dorito con su físico: más ancho o espigado, ojos grandes o pequeños,
  // juntos o separados, piernas cortas o largas, sonrisa amplia o de medio lado
  const lookFor = (it, isYou) => {
    const r = rngFrom((it.seedm || 1) + (it.size || 1) * 7.3);
    const v = (a, b) => lerp(a, b, r());
    return {
      w: isYou ? 1 : v(0.84, 1.2),
      h: isYou ? 1 : v(0.86, 1.2),
      scale: isYou ? 1 : v(0.9, 1.12),
      eye: v(0.78, 1.35),
      gap: v(0.16, 0.26),
      eyeY: v(-0.04, 0.07),
      leg: v(0.7, 1.45),
      smile: v(-0.03, 0.16), // curva de la boca (negativa: medio mosqueado)
      smileW: v(0.12, 0.22),
      tilt: v(-0.05, 0.05), // sonrisa torcida
      lazy: r() < 0.3 ? v(-0.012, 0.012) : 0, // un ojo algo bizco
      speed: v(0.85, 1.2),
    };
  };
  const mouthInMat = new THREE.MeshStandardMaterial({ color: '#4a120c', roughness: 0.5 });
  const tongueMat = new THREE.MeshStandardMaterial({ color: '#d8505a', roughness: 0.4 });
  const lipGeo = new THREE.TorusGeometry(1, 0.17, 6, 22);

  const buildRig = (it, look) => {
    const s = it.size;
    const rig = new THREE.Group();
    rig.rotation.order = 'YXZ'; // para voltearse de cabeza (mojarse en la salsa)
    const body = new THREE.Group(); // gira/se sacude
    rig.add(body);
    const legH = 0.24 * look.leg;
    const baseY = 0.58 * s + legH;
    body.scale.set(look.w, look.h, 1);
    rig.scale.setScalar(look.scale);
    const parts = { body, baseY, eyes: [], pupils: [], arms: [], feet: [], legs: [], look };
    // ojos: rodaja de jalapeño + aceituna (por delante y por detrás: se ve desde los dos lados)
    // ojo: aro de jalapeño, blanco con venitas (se enrojece al fumar), pupila
    // negra que se dilata y un brillito que se encoge cuando la pupila crece
    const scleraMat = new THREE.MeshStandardMaterial({ map: veinsTex, color: '#ffffff', roughness: 0.25 });
    parts.scleraMat = scleraMat;
    parts.glints = [];
    const mkEye = (x, lazy) => {
      const e = new THREE.Group();
      e.position.set(x * s, baseY + (0.02 + look.eyeY) * s, 0.1 * s);
      const es = look.eye;
      const slice = new THREE.Mesh(discGeo, eyeMat);
      slice.scale.setScalar(0.15 * s * es);
      const sclera = new THREE.Mesh(discGeo, scleraMat);
      sclera.scale.setScalar(0.105 * s * es);
      sclera.position.z = 0.006;
      const pupil = new THREE.Mesh(discGeo, pupilMat);
      pupil.scale.setScalar(0.04 * s);
      pupil.position.set(lazy * s, -0.005 * s, 0.012);
      const glint = new THREE.Mesh(discGeo, glintMat);
      glint.scale.setScalar(0.016 * s);
      glint.position.set(-0.012 * s + lazy * s, 0.014 * s, 0.016);
      e.add(slice, sclera, pupil, glint);
      body.add(e);
      parts.eyes.push(e); parts.pupils.push(pupil); parts.glints.push(glint);
    };
    mkEye(-look.gap, 0); mkEye(look.gap, look.lazy);
    // boca: sonrisa de queso (reposo) y boca abierta (morder, fumar, reír)
    const mouthG = new THREE.Group();
    mouthG.position.set(0, baseY - 0.25 * s, 0.115 * s);
    mouthG.rotation.z = look.tilt;
    body.add(mouthG);
    const sw = look.smileW * s, sc = look.smile * s;
    const smileCurve = new THREE.QuadraticBezierCurve3(V(-sw, sc * 0.45, 0), V(0, -sc * 0.55, 0.015 * s), V(sw, sc * 0.45, 0));
    const mouth = new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 20, 0.022 * s, 6, false), limbMat);
    mouthG.add(mouth);
    const open = new THREE.Group();
    const inner = new THREE.Mesh(discGeo, mouthInMat);
    const tongue = new THREE.Mesh(discGeo, tongueMat);
    tongue.scale.set(0.6, 0.38, 1); tongue.position.set(0, -0.5, 0.002);
    const lip = new THREE.Mesh(lipGeo, limbMat);
    lip.position.z = 0.004;
    open.add(inner, tongue, lip);
    open.visible = false;
    mouthG.add(open);
    parts.mouthG = mouthG;
    parts.mouth = mouth;
    parts.mouthOpen = open;
    for (const sx of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(sx * 0.42 * s, baseY - 0.12 * s, 0.02);
      const a = new THREE.Mesh(cyl, limbMat);
      a.scale.set(0.045, 0.42 * s, 0.045);
      a.position.y = -0.21 * s;
      const h = new THREE.Mesh(sphere, limbMat);
      h.scale.setScalar(0.085);
      h.position.y = -0.42 * s;
      arm.add(a, h);
      // las manos son las esquinas del nacho curvadas: los brazos solo sirven de pivote
      a.visible = false; h.visible = false;
      arm.rotation.z = sx * 0.6;
      body.add(arm);
      parts.arms.push(arm);
      const legX = sx * 0.16 * s * look.w;
      const leg = new THREE.Mesh(cyl, footMat);
      leg.scale.set(0.035, legH, 0.035);
      leg.position.set(legX, legH / 2 + 0.05, 0);
      rig.add(leg);
      parts.legs.push(leg);
      const foot = new THREE.Mesh(sphere, footMat);
      foot.scale.set(0.11 * (0.8 + look.leg * 0.2), 0.06, 0.17 * (0.8 + look.leg * 0.2));
      foot.position.set(legX, 0.05, 0.05);
      rig.add(foot);
      parts.feet.push(foot);
    }
    // corona (Presidente / Zar)
    const crown = new THREE.Group();
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.1, 16, 1, true), goldMat);
    crown.add(band);
    for (let k = 0; k < 5; k++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 6), goldMat);
      const a = (k / 5) * Math.PI * 2;
      sp.position.set(Math.cos(a) * 0.16, 0.1, Math.sin(a) * 0.16);
      crown.add(sp);
    }
    crown.position.set(0, baseY + it.tip * s + 0.05, 0);
    crown.visible = false;
    body.add(crown);
    parts.crown = crown;
    // cartas en las manos (se ve cuántas le quedan)
    const fan = new THREE.Group();
    fan.position.set(0, baseY - 0.42 * s, 0.32 * s);
    body.add(fan);
    parts.fan = fan;
    parts.fanCount = -1;
    rig.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    // mientras espera su turno en el bol es un nacho normal: sin cara ni patas
    parts.extras = [...parts.eyes, mouthG, ...parts.legs, ...parts.feet];
    parts.extras.forEach(o => { o.visible = false; });
    return { rig, parts };
  };

  const setFan = (c, count, kind) => {
    const n = Math.min(6, count);
    if (c.parts.fanCount === n && c.parts.fanKind === kind) return;
    c.parts.fanCount = n;
    c.parts.fanKind = kind;
    const fan = c.parts.fan;
    while (fan.children.length) fan.remove(fan.children[0]);
    if (!backMats[kind]) backMats[kind] = new THREE.MeshStandardMaterial({ map: tex(`back-${kind}`, () => cardBackCanvas(kind)), roughness: 0.6, side: THREE.DoubleSide, alphaTest: 0.5 });
    const mat = backMats[kind];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(smallBack, mat);
      const a = (i - (n - 1) / 2) * 0.22;
      m.position.set(Math.sin(a) * 0.25, Math.cos(a) * 0.12, -i * 0.004);
      m.rotation.z = -a;
      m.castShadow = true;
      fan.add(m);
    }
  };

  const seatPos = (i, n, you) => {
    const R = n <= 4 ? 2.9 : n <= 6 ? 3.3 : 3.7;
    const a = Math.PI / 2 + (2 * Math.PI * (i - you)) / n;
    return V(G.x + Math.cos(a) * R, 0, G.z + Math.sin(a) * R);
  };

  const bowlEdge = (towards) => {
    const c = V(bowl.p[0], 0, bowl.p[1]);
    const d = towards.clone().sub(c); d.y = 0;
    if (d.lengthSq() < 1e-4) d.set(0, 0, 1);
    d.normalize();
    return c.addScaledVector(d, BOWL.OUT_R + 0.9);
  };

  // dónde se moja cada salsa (coordenadas locales del bol); n separa a los que repiten
  const sauceSpot = (kind, n = 0) => {
    const zn = ZONES.find(z => z.kind === kind);
    const base = zn ? [zn.x, zn.z] : [-0.7, -1.45];
    for (let k = 0; k < 14; k++) {
      const a = n * 2.4 + k * 0.9, r = (n ? 0.35 : 0) + k * 0.07;
      const x = base[0] + Math.cos(a) * r, z = base[1] + Math.sin(a) * r;
      if (dipAt(x, z) === kind && Math.hypot(x, z) < BOWL.DIP_R - 0.45) return [x, z];
    }
    return base;
  };

  const spawn = (key, it, seatIndex, isYou) => {
    helpers.takeItem(it); // fuera de la física de objetos
    const wp = new THREE.Vector3(); it.mesh.getWorldPosition(wp);
    const look = lookFor(it, isYou);
    const { rig, parts } = buildRig(it, look);
    const dip = SAUCES[seatIndex % SAUCES.length];
    const c = { key, it, rig, parts, phase: 'emerge', t: 0, seatIndex, target: V(), from: wp.clone(), dip, dipSpot: sauceSpot(dip, Math.floor(seatIndex / SAUCES.length)), blink: 1 + Math.random() * 3, tickle: 0, look: 0, mw: 0, mh: 0, lean: 0 };
    scene.add(rig);
    rig.position.copy(wp).add(V(0, -parts.baseY, 0));
    parts.body.add(it.mesh);
    it.mesh.position.set(0, parts.baseY, 0);
    it.mesh.rotation.set(-Math.PI, 0, 0);
    // forma original del nacho (las esquinas de abajo se doblan como manitas)
    c.basePos = Float32Array.from(it.mesh.geometry.attributes.position.array);
    // mira hacia fuera del bol (ahí estará la cámara del primer plano)
    rig.rotation.y = Math.atan2(wp.x - bowl.p[0], wp.z - bowl.p[1]);
    chars.set(key, c);
    return c;
  };

  const despawn = (c) => {
    // de vuelta al bol: el nacho vuelve a ser un objeto y cae a su sitio
    const wp = new THREE.Vector3(); c.it.mesh.getWorldPosition(wp);
    // vuelve a ser un nacho normal (esquinas rectas)
    const pa = c.it.mesh.geometry.attributes.position;
    pa.array.set(c.basePos); pa.needsUpdate = true;
    helpers.setBurnt?.(c.it, null); // vuelve a llevar grabado el nombre del juego
    if (c.stack) { scene.remove(c.stack); c.stack = null; }
    scene.attach(c.it.mesh);
    c.it.mesh.scale.setScalar(c.it.size); // sin el estirón de su físico de personaje
    scene.remove(c.rig);
    c.parts.mouth.geometry.dispose();
    chars.delete(c.key);
    helpers.releaseItem(c.it);
  };

  const faceTo = (c, p, k = 0.15) => {
    const d = p.clone().sub(c.rig.position);
    if (d.lengthSq() < 1e-4) return;
    let a = Math.atan2(d.x, d.z);
    let cur = c.rig.rotation.y;
    while (a - cur > Math.PI) a -= Math.PI * 2;
    while (a - cur < -Math.PI) a += Math.PI * 2;
    c.rig.rotation.y = lerp(cur, a, k);
  };

  // Manitas de dibujo animado: las esquinas de abajo del nacho se curvan hacia
  // arriba y siguen el gesto de los "brazos" (saludar, sujetar, fumar…)
  const bendCorners = (c) => {
    const pa = c.it.mesh.geometry.attributes.position;
    const arr = pa.array, base = c.basePos;
    // con el nacho de punta hacia arriba (rotación x = 0) las esquinas quedan abajo
    const up = Math.cos(c.it.mesh.rotation.x) > 0;
    // cuánto se dobla cada manita: nada en reposo; al sujetar cartas, saludar,
    // fumar o escarbar se curva hacia delante (hacia la cara del nacho)
    const holding = c.parts.fan.visible && c.parts.fanCount > 0;
    const curls = [0, 1].map((i) => {
      const arm = c.parts.arms[i];
      let k = clamp(-(arm.rotation.x + 0.5) * 0.9, 0, 1.6) + Math.max(0, Math.abs(arm.rotation.z) - 0.75) * 0.9;
      if (holding) k = Math.max(k, 0.9);
      c.curl = c.curl || [0, 0];
      c.curl[i] = lerp(c.curl[i], Math.min(1.7, k), 0.2);
      return c.curl[i];
    });
    if (curls[0] < 0.01 && curls[1] < 0.01 && c.flat) return; // forma de Dorito, sin tocar
    c.flat = curls[0] < 0.01 && curls[1] < 0.01;
    const py = up ? -0.12 : 0.12;
    for (let v = 0; v < arr.length; v += 3) {
      const x = base[v], y = base[v + 1], z = base[v + 2];
      const ay = up ? y : -y;
      if (Math.abs(x) < 0.38 || ay > 0.0) { arr[v] = x; arr[v + 1] = y; arr[v + 2] = z; continue; }
      const curl = curls[x > 0 ? 1 : 0];
      const d = (Math.abs(x) - 0.38) * 0.8 + Math.max(0, -ay - 0.1) * 0.9;
      const w = Math.pow(clamp(d / 0.55, 0, 1), 1.3);
      // gira la esquina sobre un eje horizontal: lo de abajo se dobla hacia delante
      const a = curl * w * (up ? 1 : -1);
      const vy = y - py, ca = Math.cos(a), sa = Math.sin(a);
      arr[v] = x * (1 - 0.12 * w * curl);
      arr[v + 1] = py + vy * ca - z * sa;
      arr[v + 2] = -vy * sa + z * ca;
    }
    pa.needsUpdate = true;
  };

  // la salsa elegida, en el mundo (el bol puede haberse movido o inclinado)
  const spotWorld = (c) => {
    const [x, z] = c.dipSpot;
    return bowlGroup.localToWorld(V(x, surfaceAt(Math.hypot(x, z)), z));
  };
  // altura de la punta de la cabeza sobre los pies
  const headH = (c) => (c.parts.baseY + c.it.tip * c.it.size) * c.parts.look.h * c.parts.look.scale;

  const stepChar = (c, dt, time, active) => {
    const { parts, rig } = c;
    const body = parts.body;
    c.t += dt;
    if (c.phase === 'emerge') {
      // se desentierra del queso ya formado: escarba con los brazos, se da la
      // vuelta y salpica
      const k = Math.min(1, c.t / T_EMERGE), e = easeOut(k);
      if (!c.shown) { c.shown = true; parts.extras.forEach(o => { o.visible = true; }); }
      rig.position.set(c.from.x + Math.sin(c.t * 22) * 0.06 * (1 - k), lerp(c.from.y - parts.baseY - 0.1, c.from.y - parts.baseY + 1.1, e), c.from.z);
      c.it.mesh.rotation.x = lerp(-Math.PI, 0, easeInOut(Math.min(1, k * 1.4)));
      body.rotation.z = Math.sin(c.t * 26) * 0.22 * (1 - k);
      parts.arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (1.0 + Math.sin(c.t * 24 + i * Math.PI) * 0.9); });
      c.splash = (c.splash || 0) - dt;
      if (c.splash <= 0 && k < 0.85) {
        c.splash = 0.12;
        const a = Math.random() * Math.PI * 2;
        helpers.spawnDrop(c.from.clone().add(V(0, 0.1, 0)), c.dip, 0.035 + Math.random() * 0.03, V(Math.cos(a) * 2.2, 2.5 + Math.random() * 1.5, Math.sin(a) * 2.2));
      }
      if (k >= 1) {
        body.rotation.z = 0;
        // ahora elige su salsa: salta hasta ella
        c.phase = 'hop'; c.t = 0;
        c.hFrom = rig.position.clone();
      }
    } else if (c.phase === 'hop') {
      // brinca por encima del bol hasta su salsa, mirándola
      const k = Math.min(1, c.t / T_HOP);
      const spot = spotWorld(c), H = headH(c);
      const to = spot.clone().add(V(0, H + 0.45, 0));
      rig.position.lerpVectors(c.hFrom, to, easeInOut(k));
      rig.position.y += Math.sin(k * Math.PI) * 0.7;
      faceTo(c, spot, 0.25);
      parts.arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (0.5 + Math.sin(k * Math.PI) * 1.2); });
      if (k >= 1) { c.phase = 'dunk'; c.t = 0; c.splashed = false; c.coated = false; }
    } else if (c.phase === 'dunk') {
      // se tira de cabeza a su salsa, patalea dentro y sale con el piquito mojado
      const k = Math.min(1, c.t / T_DUNK);
      const spot = spotWorld(c), H = headH(c);
      const top = spot.y + H + 0.45, deep = spot.y + H - 0.32, stand = spot.y + 0.04;
      let y = top;
      if (k < 0.28) y = top;
      else if (k < 0.42) y = lerp(top, deep, easeIn(seg(k, 0.28, 0.42)));
      else if (k < 0.62) y = deep + Math.sin(c.t * 26) * 0.03;
      else if (k < 0.78) y = lerp(deep, top, easeOut(seg(k, 0.62, 0.78)));
      else y = lerp(top, stand, easeInOut(seg(k, 0.78, 1)));
      rig.position.set(spot.x, y, spot.z);
      rig.rotation.x = k < 0.78 ? easeInOut(seg(k, 0, 0.28)) * Math.PI : Math.PI * (1 - easeInOut(seg(k, 0.78, 1)));
      const kicking = k > 0.4 && k < 0.66;
      rig.rotation.z = kicking ? Math.sin(c.t * 30) * 0.1 : 0;
      parts.feet.forEach((f, i) => { f.position.z = 0.05 + (kicking ? Math.sin(c.t * 34 + i * Math.PI) * 0.14 : 0); });
      parts.arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (kicking ? 1.4 + Math.sin(c.t * 28 + i) * 0.5 : 0.7); });
      if (!c.splashed && k > 0.4) {
        c.splashed = true;
        for (let i = 0; i < 8; i++) {
          const a = Math.random() * Math.PI * 2;
          helpers.spawnDrop(spot.clone().add(V(0, 0.15, 0)), c.dip, 0.04 + Math.random() * 0.035, V(Math.cos(a) * 2.4, 2.6 + Math.random() * 1.6, Math.sin(a) * 2.4));
        }
      }
      if (!c.coated && k > 0.6) { c.coated = true; helpers.coatHead(c.it, c.dip); }
      if (c.coated && k < 0.86) {
        // gotea al sacar la cabeza
        c.splash = (c.splash || 0) - dt;
        if (c.splash <= 0) { c.splash = 0.07; helpers.spawnDrop(c.it.mesh.getWorldPosition(V()).add(V(0, -0.3, 0)), c.dip, 0.03 + Math.random() * 0.025, V((Math.random() - 0.5) * 0.6, -0.5, (Math.random() - 0.5) * 0.6)); }
      }
      if (k >= 1) { rig.rotation.x = 0; rig.rotation.z = 0; c.phase = 'shake'; c.t = 0; c.shook = false; }
    } else if (c.phase === 'shake') {
      // se sacude la salsa
      const k = Math.min(1, c.t / T_SHAKE);
      body.rotation.z = Math.sin(c.t * 50) * 0.35 * (1 - k);
      body.rotation.x = Math.sin(c.t * 37) * 0.1 * (1 - k);
      if (!c.shook && c.t > 0.08) {
        c.shook = true;
        const wp = new THREE.Vector3(); c.it.mesh.getWorldPosition(wp);
        for (let i = 0; i < 7; i++) {
          const a = Math.random() * Math.PI * 2;
          helpers.spawnDrop(wp.clone().add(V(0, 0.5 * c.it.size, 0)), c.dip, 0.04 + Math.random() * 0.03, V(Math.cos(a) * 3, 2 + Math.random() * 2, Math.sin(a) * 3));
        }
      }
      if (k >= 1) {
        body.rotation.set(0, 0, 0);
        c.phase = 'jump'; c.t = 0;
        c.jFrom = rig.position.clone();
        c.jTo = bowlEdge(c.target);
      }
    } else if (c.phase === 'jump' || c.phase === 'dive') {
      const dur = c.phase === 'jump' ? 0.8 : 0.75;
      const k = Math.min(1, c.t / dur);
      rig.position.lerpVectors(c.jFrom, c.jTo, k);
      rig.position.y += Math.sin(k * Math.PI) * 2.2;
      body.rotation.x = c.phase === 'jump' ? Math.sin(k * Math.PI) * -0.5 : lerp(0, Math.PI, k);
      faceTo(c, c.jTo, 0.2);
      parts.arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (0.6 + Math.sin(k * Math.PI) * 1.6); });
      if (k >= 1) {
        if (c.phase === 'dive') { despawn(c); return; }
        body.rotation.set(0, 0, 0);
        c.phase = 'run'; c.t = 0;
      }
    } else if (c.phase === 'run' || c.phase === 'home') {
      const goal = c.phase === 'home' ? c.homeEdge : c.target;
      const d = goal.clone().sub(rig.position); d.y = 0;
      const dist = d.length();
      faceTo(c, goal, 0.25);
      if (dist < 0.06) {
        if (c.phase === 'home') {
          // salta de cabeza al bol, a su sitio
          c.phase = 'dive'; c.t = 0;
          c.jFrom = rig.position.clone();
          const slot = c.it.slot || [0, 0];
          c.jTo = bowlGroup.localToWorld(V(slot[0], surfaceAt(Math.hypot(slot[0], slot[1])) + 0.3, slot[1])).add(V(0, -parts.baseY, 0));
        } else { c.phase = 'idle'; c.t = 0; }
      } else {
        rig.position.addScaledVector(d.normalize(), Math.min(dist, RUN_SPEED * (parts.look.speed || 1) * dt));
        rig.position.y = 0;
      }
      // caminar como en South Park: balanceo y saltitos
      const w = time * 16;
      body.rotation.z = Math.sin(w) * 0.16;
      body.position.y = Math.abs(Math.sin(w)) * 0.12;
      parts.feet.forEach((f, i) => { f.position.z = 0.05 + Math.sin(w + i * Math.PI) * 0.12; f.position.y = 0.05 + Math.max(0, Math.sin(w + i * Math.PI)) * 0.06; });
      parts.arms.forEach((a, i) => { a.rotation.x = Math.sin(w + i * Math.PI) * 0.7; });
    } else if (c.phase === 'idle') {
      // respira, mira al que juega
      body.position.y = Math.sin(time * 2.2 + c.seatIndex) * 0.02 + (active ? Math.abs(Math.sin(time * 6)) * 0.08 : 0);
      body.rotation.z = damp(body.rotation.z, c.sway || 0, 5, dt);
      body.rotation.x = damp(body.rotation.x, c.lean || 0, 4.5, dt); // se inclina (morder, calada…) sin tirones
      faceTo(c, c.lookAt || G, 1 - Math.exp(-dt * (c.smoking || c.eating ? 2.5 : 3.5)));
      parts.feet.forEach((f) => { f.position.z = damp(f.position.z, 0.05, 10, dt); f.position.y = 0.05; });
      if (!c.smoking && !c.eating && !(c.isYou && handGroup.visible)) {
        parts.arms.forEach((a, i) => { a.rotation.x = damp(a.rotation.x, -0.5, 5, dt); a.rotation.z = damp(a.rotation.z, (i ? 1 : -1) * 0.35, 6, dt); });
      }
      if (c.target.distanceTo(V(rig.position.x, 0, rig.position.z)) > 0.1) { c.phase = 'run'; c.t = 0; }
    }
    // cosquillas
    if (c.tickle > 0) {
      c.tickle -= dt;
      body.rotation.z = Math.sin(time * 40) * 0.25;
      body.position.y = Math.abs(Math.sin(time * 18)) * 0.25;
      parts.arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (1.2 + Math.sin(time * 30) * 0.5); });
    }
    // parpadeo
    c.blink -= dt;
    const blinkK = c.blink < 0.12 ? 0.15 : 1;
    if (c.blink < 0) c.blink = 2 + Math.random() * 3.5;
    // cuanto más fumado: ojo más grande, blanco enrojecido, pupila dilatada y el
    // brillito cada vez más pequeño
    const h = Math.min(1, (c.high || 0) / 1.5);
    const open = 1 + 0.35 * h;
    parts.eyes.forEach(e => { e.scale.set(open, blinkK * open * (1 + 0.06 * h), 1); });
    const sz = c.it.size;
    parts.pupils.forEach(p => { p.scale.setScalar(0.04 * sz * (1 + 0.95 * h)); });
    parts.glints.forEach(g => { g.scale.setScalar(0.016 * sz * (1 - 0.55 * h)); });
    parts.scleraMat.color.copy(SCLERA_WHITE).lerp(SCLERA_RED, h);
    stepMouth(c, dt, time);
    bendCorners(c);
  };

  // --- Boca ----------------------------------------------------------------------
  // reposo: sonrisa de queso. Abierta: morder (se abre, ¡ñam!, mastica), fumar
  // (morritos alrededor de la boquilla), echar el humo (una "o"), reír, asustarse
  const chomp = (c, onBite) => { c.chomp = { t: 0, bit: false, onBite }; };
  const stepMouth = (c, dt, time) => {
    const p = c.parts;
    let tw = 0, th = 0, chew = 0;
    if (c.phase === 'jump' || c.phase === 'hop') { tw = 0.45; th = 0.55; } // ¡uuh!
    if (c.phase === 'dunk') { const k = c.t / T_DUNK; if (k < 0.3 || k > 0.75) { tw = 0.5; th = 0.6; } }
    if (c.smoking === 'drag' && (c.mouthK || 0) > 0.75) { tw = 0.28; th = 0.26 + Math.sin(time * 7) * 0.025; } // chupando de la boquilla
    if (c.smoking === 'exhale' && c.exhaleK !== undefined && c.exhaleK < 1.3) { tw = 0.42; th = 0.4 * (1 - c.exhaleK / 1.5); }
    if (c.tickle > 0) { tw = 0.85; th = 0.45 + Math.abs(Math.sin(time * 22)) * 0.3; }
    if (c.chomp) {
      const m = c.chomp;
      m.t += dt;
      const o = m.t < 0.26 ? easeOut(m.t / 0.26) : m.t < 0.34 ? 1 : Math.max(0, 1 - (m.t - 0.34) / 0.07);
      tw = Math.max(tw, 0.75 * o); th = Math.max(th, 0.95 * o);
      if (!m.bit && m.t >= 0.4) { m.bit = true; m.onBite?.(); }
      if (m.t > 0.42 && m.t < 1.35) chew = 0.5 + 0.5 * Math.sin((m.t - 0.42) * 21);
      if (m.t > 1.4) c.chomp = null;
    }
    const fast = c.chomp && c.chomp.t > 0.3 && c.chomp.t < 0.42 ? 60 : 16; // el mordisco cierra de golpe
    c.mw = damp(c.mw || 0, tw, fast, dt);
    c.mh = damp(c.mh || 0, th, fast, dt);
    const s = c.it.size;
    p.mouthOpen.visible = c.mh > 0.05;
    p.mouthOpen.scale.set(0.15 * s * Math.max(0.25, c.mw), 0.12 * s * Math.max(0.05, c.mh), 1);
    p.mouth.visible = c.mh < 0.16;
    // masticando: la sonrisa se aplasta y se estira
    p.mouth.scale.set(1 + chew * 0.12, 1 - chew * 0.75, 1);
    p.mouthG.position.y = p.baseY - 0.25 * s - chew * 0.012;
  };

  // --- Cartas en la mesa ----------------------------------------------------------
  const clearPile = () => {
    while (pileGroup.children.length) {
      const m = pileGroup.children[0];
      pileGroup.remove(m);
      if (m.material && !Object.values(backMats).includes(m.material)) m.material.dispose();
    }
  };

  const updateCulo = (st, dt) => {
    const pile = st.pile;
    const key = pile ? `${pile.key}` : null;
    if (key !== pileKey) {
      // cada jugada cae encima de la anterior (montón real); al cerrarse la
      // baza (pila vacía) se barre todo el montón
      if (!pile) pileGroup.children.forEach((m) => { m.userData.sweep = m.userData.sweep || 0.0001; });
      pileKey = key;
      if (pile) {
        const layer = pileGroup.children.filter(m => !m.userData.sweep).length;
        const from = (() => {
          const c = [...chars.values()].find(x => x.seatIndex === pile.seat);
          if (c?.isYou && handGroup.visible) return handGroup.getWorldPosition(V()); // desde tus manitas
          return c ? c.rig.position.clone().add(V(0, 1, 0)) : G.clone().add(V(0, 2, 3));
        })();
        pile.cards.forEach((id, i) => {
          const mat = new THREE.MeshStandardMaterial({ map: tex(`culo-${id}`, () => culoCardCanvas(id, st.cards?.[id])), roughness: 0.55, side: THREE.DoubleSide, alphaTest: 0.5 });
          const m = new THREE.Mesh(cardGeo, mat);
          m.castShadow = true; m.receiveShadow = true;
          const n = pile.cards.length;
          const jx = (Math.random() - 0.5) * 0.35, jz = (Math.random() - 0.5) * 0.3;
          const rotY = (Math.random() - 0.5) * 0.7;
          const to = G.clone().add(V((i - (n - 1) / 2) * 0.5 + jx, 0.012 + (layer + i) * 0.006, 0.1 + jz));
          // la que has lanzado tú sigue su vuelo (la misma carta, sin saltos)
          const gi = ghosts.findIndex(g => g.id === id);
          let u;
          if (gi >= 0) { u = fromGhost(ghosts[gi]); dropGhost(gi); } else u = { from: from.clone(), fromQ: flatQ(rotY + 2), fromS: 0.6, t: 0, dur: 0.5, arc: 0.8 };
          m.userData = { ...u, to, toQ: flatQ(rotY) };
          m.position.copy(u.from); m.quaternion.copy(u.fromQ); m.scale.setScalar(u.fromS);
          pileGroup.add(m);
        });
      }
    }
    for (const m of [...pileGroup.children]) {
      const u = m.userData;
      if (u.sweep) {
        // el montón se barre hacia el fondo y desaparece
        u.sweep += dt;
        if (u.sweep > 0.6) {
          m.position.z -= dt * 6;
          m.position.y += dt * 0.4;
        }
        if (u.sweep > 1.4) { pileGroup.remove(m); m.material.dispose(); }
        continue;
      }
      flyCard(m, dt);
    }
  };

  // --- Cartas en vuelo (las lanzadas por ti y las jugadas por los demás) ---------------
  const flatQ = (yaw) => new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, yaw));
  const flyCard = (m, dt) => {
    const u = m.userData;
    if (!u.to || u.t >= 1) return;
    u.t = Math.min(1, u.t + dt / u.dur);
    const e = easeOut(u.t);
    m.position.lerpVectors(u.from, u.to, e);
    m.position.y += Math.sin(e * Math.PI) * u.arc;
    m.quaternion.slerpQuaternions(u.fromQ, u.toQ, e);
    m.scale.setScalar(lerp(u.fromS, 1, e));
  };
  // al soltar una carta arrastrada (o pulsar el botón) sale volando de tu mano
  // tal cual estaba; cuando el servidor la pone en la mesa, esa misma carta
  // continúa el vuelo hasta su sitio
  const ghosts = [];
  let throwCamUntil = 0;
  const throwCards = (ids, kind) => {
    const isCah = kind === 'cah';
    const n = ids.length;
    ids.forEach((id, j) => {
      const hc = handCards.find(x => x.id === id);
      if (!hc || !handGroup.visible || !hc.mesh.visible) return;
      hc.mesh.updateWorldMatrix(true, false);
      const m = new THREE.Mesh(isCah ? cahGeo : cardGeo, hc.mesh.material.clone());
      const sc = V();
      hc.mesh.matrixWorld.decompose(m.position, m.quaternion, sc);
      const fromS = sc.x * (isCah ? 0.5 : 0.543);
      m.scale.setScalar(fromS);
      m.castShadow = true;
      scene.add(m);
      hc.mesh.visible = false;
      const to = isCah ? G.clone().add(V((j - (n - 1) / 2) * 0.6, 0.05, 0.7)) : G.clone().add(V((j - (n - 1) / 2) * 0.5, 0.03 + pileGroup.children.length * 0.006, 0.1));
      m.userData = { from: m.position.clone(), fromQ: m.quaternion.clone(), fromS, to, toQ: flatQ((Math.random() - 0.5) * 0.6), t: 0, dur: 0.6, arc: 0.9 };
      ghosts.push({ id, m, life: 0 });
    });
    const me = chars.get('me');
    if (me) me.throwT = 0.45;
    throwCamUntil = lastTime + 2.2; // la cámara gira para verla caer
  };
  const fromGhost = (g) => {
    const u = g.m.userData;
    if (u.t < 1) return { from: u.from, fromQ: u.fromQ, fromS: u.fromS, t: u.t, dur: u.dur, arc: u.arc };
    // ya había caído: un saltito hasta su sitio exacto
    return { from: g.m.position.clone(), fromQ: g.m.quaternion.clone(), fromS: g.m.scale.x, t: 0, dur: 0.3, arc: 0.12 };
  };
  const dropGhost = (i) => { const g = ghosts[i]; scene.remove(g.m); g.m.material.dispose(); ghosts.splice(i, 1); };
  const stepGhosts = (dt) => {
    for (let i = ghosts.length - 1; i >= 0; i--) {
      const g = ghosts[i];
      flyCard(g.m, dt);
      g.life += dt;
      // el servidor no la aceptó: se desvanece
      if (g.life > 4.5) { g.m.scale.multiplyScalar(Math.max(0, 1 - dt * 6)); if (g.m.scale.x < 0.03) dropGhost(i); }
    }
  };

  const updateCah = (st, dt) => {
    const c = st.cah;
    if (!c) return;
    const key = `${c.black?.id}|${c.phase}|${c.answers?.length || 0}|${c.submitted?.length || 0}|${c.winner ?? ''}`;
    if (key !== cahKey) {
      cahKey = key;
      clearPile();
      answerMeshes.length = 0;
      if (c.black) {
        const bm = new THREE.Mesh(cahGeo, new THREE.MeshStandardMaterial({ map: tex(`cahb-${c.black.id}`, () => cahCardCanvas(c.black.text, 'black')), roughness: 0.4, side: THREE.DoubleSide, alphaTest: 0.5 }));
        bm.position.copy(G).add(V(0, 0.75, -0.9));
        bm.rotation.x = -0.35;
        bm.castShadow = true;
        pileGroup.add(bm);
      }
      const revealed = c.answers?.length > 0;
      const list = revealed ? c.answers : (c.submitted || []).map(() => null);
      const n = list.length;
      const prevCount = c.phase === cahPrev.phase && c.black?.id === cahPrev.black ? cahPrev.count : 0;
      cahPrev = { phase: c.phase, black: c.black?.id, count: n };
      list.forEach((a, k) => {
        // la tuya la ves boca arriba; las demás, boca abajo hasta que el Zar las destapa
        const seatIdx = revealed ? null : c.submitted[k];
        const mine = !revealed && seatIdx === c.you && c.mine?.length;
        const map = a ? tex(`caha-${a.texts.join('|')}`, () => cahCardCanvas(a.texts.join(' / '), 'white'))
          : mine ? tex(`caha-${c.mine.join('|')}`, () => cahCardCanvas(c.mine.join(' / '), 'white'))
            : tex('back-cah', () => cardBackCanvas('cah'));
        const m = new THREE.Mesh(cahGeo, new THREE.MeshStandardMaterial({ map, roughness: 0.5, side: THREE.DoubleSide, alphaTest: 0.5, emissive: '#ffb347', emissiveIntensity: 0 }));
        const x = (k - (n - 1) / 2) * 1.12;
        m.position.copy(G).add(V(x, 0.03, 0.7));
        m.rotation.set(-Math.PI / 2, 0, 0);
        m.castShadow = true; m.receiveShadow = true;
        m.userData = { answerIndex: a ? a.index : null, base: m.position.clone() };
        if (a && c.winner === a.index) { m.position.y += 0.5; m.rotation.x = -1.1; m.material.emissiveIntensity = 0.35; }
        if (!revealed && k >= prevCount) {
          // recién jugada: vuela desde quien la juega; la tuya continúa el vuelo
          // de la carta que lanzaste
          const ch = [...chars.values()].find(x => x.seatIndex === seatIdx + (c.seatShift || 0));
          let u;
          if (mine && ghosts.length) { u = fromGhost(ghosts[0]); while (ghosts.length) dropGhost(0); }
          else {
            const from = ch?.isYou && handGroup.visible ? handGroup.getWorldPosition(V()) : ch ? ch.rig.position.clone().add(V(0, 1, 0)) : m.position.clone().add(V(0, 2, 2));
            u = { from, fromQ: flatQ(2.5), fromS: 0.6, t: 0, dur: 0.5, arc: 0.7 };
          }
          Object.assign(m.userData, u, { to: m.userData.base.clone(), toQ: flatQ(0) });
          m.position.copy(u.from); m.quaternion.copy(u.fromQ); m.scale.setScalar(u.fromS);
        }
        pileGroup.add(m);
        answerMeshes.push(m);
      });
    }
    answerMeshes.forEach((m) => flyCard(m, dt));
    // las cartas tocables "respiran" para el Zar
    if (c.phase === 'judging' && c.canChoose) {
      answerMeshes.forEach((m, k) => { m.position.y = m.userData.base.y + 0.05 + Math.abs(Math.sin(Date.now() / 300 + k)) * 0.06; });
    }
  };

  // --- Cámara de juego ------------------------------------------------------------
  // primera persona por encima del hombro de tu Dorito: ves sus manitas con
  // tus cartas y, delante, el corro
  let ringR = 3.3;
  const gamePose = (narrow) => {
    const back = narrow ? 3.6 : 2.5, up = narrow ? 4.6 : 3.4;
    return { eye: V(G.x, up, G.z + ringR + back), look: V(G.x, 0.35, G.z - 0.4), fov: narrow ? 62 : 52 };
  };

  // --- Nombre y rol grabados a fuego en los Doritos --------------------------------
  const ROLE_TXT = { presi: 'PRESI', vice: 'VICEPRESI', viceculo: 'VICECULO', culo: 'CULO' };
  const burnTex = (text, w = 512, h = 160) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    let size = 96;
    g.font = `900 ${size}px "Archivo", "Arial Black", sans-serif`;
    while (g.measureText(text).width > w - 30 && size > 30) { size -= 4; g.font = `900 ${size}px "Archivo", "Arial Black", sans-serif`; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(80,30,0,0.85)'; g.shadowBlur = 18; g.fillStyle = 'rgba(90,35,5,0.6)'; g.fillText(text, w / 2, h / 2);
    g.shadowColor = 'rgba(255,120,20,0.7)'; g.shadowBlur = 5; g.fillStyle = 'rgba(255,140,40,0.55)'; g.fillText(text, w / 2, h / 2 + 2);
    g.shadowBlur = 2; g.shadowColor = '#140600'; g.fillStyle = '#2a1206'; g.fillText(text, w / 2, h / 2);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    return t;
  };
  const decal = (text, w, h) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({
    map: burnTex(text), transparent: true, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4,
  }));
  const setLabels = (c, s) => {
    const name = s.human ? s.name : '';
    const role = ROLE_TXT[s.role] || '';
    const key = `${name}|${role}`;
    if (c.labelKey === key) return;
    c.labelKey = key;
    (c.decals || []).forEach((d) => { c.parts.body.remove(d); d.material.map.dispose(); d.material.dispose(); d.geometry.dispose(); });
    c.decals = [];
    const sz = c.it.size, by = c.parts.baseY;
    if (role) {
      // el rol, arriba en el centro (por delante y por detrás)
      for (const side of [1, -1]) {
        const d = decal(role, 0.62 * sz, 0.2 * sz);
        d.position.set(0, by + 0.5 * sz, 0.115 * sz * side);
        if (side < 0) d.rotation.y = Math.PI;
        c.parts.body.add(d); c.decals.push(d);
      }
    }
    if (name) {
      // el nick en el culete (por detrás)
      const d = decal(name.toUpperCase(), 0.95 * sz, 0.3 * sz);
      d.position.set(0, by - 0.1 * sz, -0.115 * sz);
      d.rotation.y = Math.PI;
      c.parts.body.add(d); c.decals.push(d);
    }
  };

  // --- Tu mano en 3D (sujeta por las manitas de tu Dorito) --------------------------
  const handGroup = new THREE.Group();
  handGroup.rotation.order = 'YXZ';
  let handKey = '';
  let handCards = []; // { id, mesh, lift, drag }
  const handCardGeo = { culo: new THREE.PlaneGeometry(0.5, 0.75), cah: new THREE.PlaneGeometry(0.5, 0.69) };
  const cardMat = (kind, id, st) => new THREE.MeshStandardMaterial({
    map: kind === 'cah' ? tex(`cahw-${id}`, () => cahCardCanvas(st.cards?.[id]?.text || '…', 'white')) : tex(`culo-${id}`, () => culoCardCanvas(id, st.cards?.[id])),
    roughness: 0.5, side: THREE.DoubleSide, alphaTest: 0.5,
  });
  const updateHand = (st, me, dt, shown) => {
    const h = st.hand;
    if (!me || !h || !h.ids?.length || me.phase !== 'idle' || me.smoking || me.eating) { handGroup.visible = false; return; }
    if (handGroup.parent !== me.parts.body) me.parts.body.add(handGroup);
    handGroup.visible = true;
    const ids = h.ids.slice(0, shown ?? h.ids.length);
    const key = `${h.kind}|${ids.join(',')}|${Object.keys(st.cards || {}).length > 0}`;
    if (key !== handKey) {
      handKey = key;
      handCards.forEach(c => { handGroup.remove(c.mesh); c.mesh.material.dispose(); });
      const old = new Map(handCards.map(c => [c.id, c]));
      handCards = ids.map((id, i) => {
        const mesh = new THREE.Mesh(handCardGeo[h.kind] || handCardGeo.culo, cardMat(h.kind, id, st));
        mesh.castShadow = true;
        mesh.userData.handCard = id;
        // las que ya estaban siguen donde estaban (el abanico se recoloca suave)
        const prev = old.get(id);
        if (prev) { mesh.position.copy(prev.mesh.position); mesh.rotation.copy(prev.mesh.rotation); mesh.scale.copy(prev.mesh.scale); }
        else mesh.position.set(0, -0.6, i * 0.004);
        handGroup.add(mesh);
        return { id, mesh, lift: prev?.lift || 0, dragLocal: prev?.dragLocal || null };
      });
    }
    const s = me.it.size;
    handGroup.position.set(0.08, me.parts.baseY + me.it.tip * s + 0.2, 0.42);
    handGroup.rotation.set(-0.62, Math.PI, 0);
    const n = handCards.length;
    const spread = Math.min(0.16, 1.5 / Math.max(1, n));
    const R = 1.6;
    handCards.forEach((c, i) => {
      const sel = h.selected?.includes(c.id);
      c.lift = lerp(c.lift, sel ? 0.16 : 0, Math.min(1, dt * 12));
      const a = (i - (n - 1) / 2) * spread;
      const rest = V(Math.sin(a) * R, Math.cos(a) * R - R + c.lift, i * 0.004);
      if (c.dragLocal) {
        // arrastrada: va pegada al puntero (por delante del abanico), se endereza
        // y, cuanto más la subes hacia la mesa, más se inclina para lanzarla
        const to = c.dragLocal.clone(); to.z = Math.max(to.z, 0.1);
        if (!c.dragging) { c.dragging = true; }
        c.mesh.position.lerp(to, 1 - Math.exp(-dt * 28));
        const up = clamp((c.mesh.position.y - rest.y) * 0.9, 0, 1);
        c.mesh.rotation.set(-up * 0.75, 0, damp(c.mesh.rotation.z, 0, 12, dt));
        c.mesh.scale.setScalar(damp(c.mesh.scale.x, 1.12, 14, dt));
      } else {
        // vuelve a su sitio del abanico con suavidad (no de golpe)
        c.dragging = false;
        c.mesh.position.lerp(rest, 1 - Math.exp(-dt * 14));
        c.mesh.rotation.set(damp(c.mesh.rotation.x, 0, 12, dt), 0, damp(c.mesh.rotation.z, -a, 12, dt));
        c.mesh.scale.setScalar(damp(c.mesh.scale.x, 1, 12, dt));
      }
    });
    // las manitas sujetan el abanico
    me.parts.arms.forEach((a, i) => { a.rotation.x = lerp(a.rotation.x, -2.1, 0.15); a.rotation.z = (i ? 1 : -1) * 0.35; });
  };

  // --- Reparto: la caja real, el mazo cae y se reparten las cartas -------------------
  let lastDealKey = null;
  let dealing = null;
  const dealt = new Map(); // key del personaje → cartas que ya le han llegado
  const deckMat = {};
  const startDeal = (st, seatsList, time) => {
    const box = helpers.box(st.gameType);
    const idle = [...chars.values()].filter(c => c.phase === 'idle');
    const carrier = idle.find(c => !c.isYou) || idle[0];
    const spot = V(G.x - 3.0, 0, G.z - 2.4);
    const boxPos = V(box.p[0], 0, box.p[1]);
    dealing = { phase: boxPos.distanceTo(spot) < 1.2 || !carrier ? 'open' : 'go', t: 0, carrier, box, spot, type: st.gameType, queue: [], flyers: [], start: time };
    dealt.clear();
    // cola de reparto: una carta a cada uno, en ronda, hasta su número
    const want = seatsList.map(s => ({ key: s.key, n: s.isYou ? (st.hand?.ids?.length || s.count || 0) : s.count || 0 }));
    let left = true;
    for (let r = 0; left && r < 20; r++) {
      left = false;
      for (const w of want) if (w.n > r) { dealing.queue.push(w.key); left = true; }
    }
  };
  const stepDeal = (dt, time) => {
    const d = dealing;
    if (!d) return;
    d.t += dt;
    const box = d.box;
    if (d.phase === 'go') {
      // el Dorito va a por la caja
      const bp = V(box.p[0], 0, box.p[1]);
      const dir = d.spot.clone().sub(bp).setY(0).normalize();
      d.carrier.override = bp.clone().addScaledVector(dir, -(box.r + 0.45));
      if (d.carrier.phase === 'idle' && d.carrier.rig.position.distanceTo(d.carrier.override) < 0.25) { d.phase = 'drag'; d.t = 0; }
      if (d.t > 9) { d.phase = 'open'; d.t = 0; }
    } else if (d.phase === 'drag') {
      // y la arrastra hasta el corro
      const dir = d.spot.clone().sub(V(box.p[0], 0, box.p[1])).setY(0);
      const dist = dir.length();
      dir.normalize();
      d.carrier.override = d.spot.clone().addScaledVector(dir, -(box.r + 0.45));
      const c = d.carrier.rig.position;
      helpers.placeBody(box, c.x + dir.x * (box.r + 0.45), c.z + dir.z * (box.r + 0.45));
      if (dist < 0.3 || d.t > 8) { d.phase = 'open'; d.t = 0; }
    } else if (d.phase === 'open') {
      if (d.carrier) d.carrier.override = null;
      if (!d.deck) {
        // saca el mazo: salta de la caja y cae en el centro de la mesa
        const kind = d.type === 'cah' ? 'cah' : 'culo';
        // tapa del mazo: el reverso sobre canto de papel (sin esquinas transparentes)
        if (!deckMat[kind]) deckMat[kind] = new THREE.MeshStandardMaterial({
          map: tex(`deck-${kind}`, () => {
            const b = cardBackCanvas(kind);
            const d = document.createElement('canvas'); d.width = b.width; d.height = b.height;
            const g = d.getContext('2d'); g.fillStyle = kind === 'cah' ? '#e9e5dc' : '#efe6d4'; g.fillRect(0, 0, d.width, d.height); g.drawImage(b, 0, 0);
            return d;
          }),
          roughness: 0.6,
        });
        const side = new THREE.MeshStandardMaterial({ color: kind === 'cah' ? '#e9e5dc' : '#efe6d4', roughness: 0.8 });
        d.deck = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.3, 0.92), [side, side, deckMat[kind], side, side, side]);
        d.deck.castShadow = true;
        scene.add(d.deck);
        d.deck.position.set(box.p[0], (box.dims?.[1] || 0.4) + 0.25, box.p[1]);
        const to = V(G.x, 0.15, G.z - 1.3);
        const T = 0.75;
        d.deckV = V((to.x - d.deck.position.x) / T, 4.2, (to.z - d.deck.position.z) / T);
        d.deckTo = to;
        d.bounced = false;
      }
      const m = d.deck;
      if (!d.landed) {
        d.deckV.y -= 14 * dt;
        m.position.addScaledVector(d.deckV, dt);
        m.rotation.y += dt * 4;
        if (m.position.y <= 0.15 && d.deckV.y < 0) {
          m.position.y = 0.15;
          if (!d.bounced) { d.bounced = true; d.deckV.y *= -0.3; d.deckV.x *= 0.3; d.deckV.z *= 0.3; } else { d.landed = true; d.t = 0; }
        }
      } else if (d.t > 0.35) { d.phase = 'deal'; d.t = 0; d.next = 0; }
    } else if (d.phase === 'deal') {
      d.next -= dt;
      while (d.next <= 0 && d.queue.length) {
        d.next += 0.055;
        const key = d.queue.shift();
        const c = chars.get(key);
        if (!c) continue;
        const m = new THREE.Mesh(smallBack, backMats[d.type === 'cah' ? 'cah' : 'culo'] || new THREE.MeshStandardMaterial({ color: '#a5281b' }));
        m.castShadow = true;
        m.position.copy(d.deck.position).add(V(0, 0.18, 0));
        scene.add(m);
        d.flyers.push({ m, key, t: 0, from: m.position.clone() });
      }
      const remaining = d.queue.length + d.flyers.length;
      d.deck.scale.y = Math.max(0.15, d.queue.length / 40 + 0.15);
      if (!remaining) { d.phase = 'done'; d.t = 0; }
    } else if (d.phase === 'done') {
      if (d.type !== 'cah' && d.deck) { d.deck.scale.multiplyScalar(Math.max(0, 1 - dt * 4)); if (d.deck.scale.x < 0.05) { scene.remove(d.deck); d.deck.geometry.dispose(); d.deck = null; } }
      if (!d.deck || d.type === 'cah') { if (d.deck && d.type === 'cah') d.keepDeck = d.deck; dealing = null; }
    }
    // cartas volando hacia cada Dorito
    for (let i = d.flyers.length - 1; i >= 0; i--) {
      const f = d.flyers[i];
      const c = chars.get(f.key);
      f.t += dt / 0.42;
      const to = c ? c.rig.position.clone().add(V(0, c.parts.baseY, 0)) : f.from;
      const e = easeOut(Math.min(1, f.t));
      f.m.position.lerpVectors(f.from, to, e);
      f.m.position.y += Math.sin(e * Math.PI) * 0.9;
      f.m.rotation.set(-Math.PI / 2 + e * 1.2, e * 6, 0);
      if (f.t >= 1) { scene.remove(f.m); d.flyers.splice(i, 1); dealt.set(f.key, (dealt.get(f.key) || 0) + 1); }
    }
  };

  // --- Caladas al porro ------------------------------------------------------------
  let lastRound = null;
  // antes de irse a fumar o a comer, deja sus cartas boca abajo en la mesa
  const leaveCards = (c) => {
    if (c.stack || !c.parts.fanCount || !c.seatBase) return;
    const st = new THREE.Group();
    const mat = Object.values(backMats)[0];
    if (!mat) return;
    for (let i = 0; i < Math.min(4, c.parts.fanCount); i++) {
      const m = new THREE.Mesh(smallBack, mat);
      m.rotation.set(-Math.PI / 2, 0, (Math.random() - 0.5) * 0.5);
      m.position.set((Math.random() - 0.5) * 0.06, 0.01 + i * 0.004, (Math.random() - 0.5) * 0.06);
      m.castShadow = true;
      st.add(m);
    }
    const toG = G.clone().sub(c.seatBase).setY(0).normalize();
    // las baja desde las manitas hasta la mesa (no aparecen de golpe)
    const to = c.seatBase.clone().addScaledVector(toG, 0.55);
    st.userData = { from: c.parts.fan.getWorldPosition(V()), to, t: 0 };
    st.position.copy(st.userData.from);
    scene.add(st);
    c.stack = st;
    c.parts.fan.visible = false;
  };
  const stackAnims = []; // montoncitos que vuelven a las manitas
  const pickCards = (c) => {
    if (!c.stack || c.smoking || c.eating || c.phase !== 'idle' || !c.seatBase) return;
    if (c.rig.position.distanceTo(c.seatBase) > 0.4) return;
    stackAnims.push({ st: c.stack, c, from: c.stack.position.clone(), t: 0 });
    c.stack = null;
  };
  const stepStacks = (dt) => {
    for (const c of chars.values()) {
      const u = c.stack?.userData;
      if (!u || u.t >= 1) continue;
      u.t = Math.min(1, u.t + dt / 0.45);
      const e = easeInOut(u.t);
      c.stack.position.lerpVectors(u.from, u.to, e);
      c.stack.position.y += Math.sin(e * Math.PI) * 0.3;
    }
    for (let i = stackAnims.length - 1; i >= 0; i--) {
      const a = stackAnims[i];
      a.t = Math.min(1, a.t + dt / 0.35);
      const e = easeInOut(a.t);
      a.st.position.lerpVectors(a.from, a.c.parts.fan.getWorldPosition(V()), e);
      if (a.t >= 1) { scene.remove(a.st); if (chars.has(a.c.key) && !a.c.stack) a.c.parts.fan.visible = true; stackAnims.splice(i, 1); }
    }
  };
  // si se le interrumpe comiendo, suelta la croqueta
  const abortEating = (c) => {
    const it = c.eating?.it;
    if (it && it.state === 'char' && !it.eaten) helpers.dropItem(it);
    c.eating = null; c.lean = 0; c.focus = null; c.chomp = null;
  };
  const goSmoke = (c, time) => {
    if (!c || c.phase !== 'idle' || c.smoking || c.eating || !helpers.jointLeft()) return;
    leaveCards(c);
    const a = helpers.ashtrayPos();
    const dir = c.rig.position.clone().sub(a).setY(0);
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
    dir.normalize();
    c.override = a.clone().addScaledVector(dir, 1.45);
    c.smoking = 'go';
    c.smokeT = time;
  };
  const bodyQuat = (c) => c.parts.body.getWorldQuaternion(new THREE.Quaternion());
  const mouthWorld = (c, z = 0.03) => c.parts.mouthG.localToWorld(V(0, 0, z));
  // el porro en la mano (sujeto cerca de la boquilla, apuntando hacia fuera) o
  // en la boca (boquilla entre los labios, perpendicular a la cara)
  const jointHandPose = (c) => {
    const s = c.it.size, by = c.parts.baseY;
    const k = easeInOut(clamp(c.mouthK || 0, 0, 1));
    const hand = V(0.4 * s, by - 0.3 * s, 0.3 * s);
    const mouthP = V(0, by - 0.25 * s, 0.13 * s);
    const pt = c.parts.body.localToWorld(hand.lerp(mouthP, k));
    const dir = V(0.6, -0.15, 1).lerp(V(0, 0.06, 1), k).normalize().applyQuaternion(bodyQuat(c));
    return { pos: pt.addScaledVector(dir, 0.6), quat: new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), dir) };
  };
  // mezcla con el cenicero al cogerlo y al dejarlo: nada de teletransportes
  const jointPose = (c) => () => {
    const p = jointHandPose(c);
    if (c.grab) {
      const e = easeInOut(clamp(c.grab.t, 0, 1));
      p.pos = c.grab.pos.clone().lerp(p.pos, e); p.pos.y += Math.sin(e * Math.PI) * 0.25;
      p.quat = c.grab.quat.clone().slerp(p.quat, e);
    }
    if (c.drop) {
      const e = easeInOut(clamp(c.drop.t, 0, 1));
      p.pos.lerp(c.drop.rest.pos, e); p.pos.y += Math.sin(e * Math.PI) * 0.2;
      p.quat.slerp(c.drop.rest.quat, e);
    }
    return p;
  };
  const stepSmoking = (c, time, dt) => {
    if (!c.smoking) return;
    const S = c.smoking;
    const k = time - c.smokeT;
    const arm = c.parts.arms[1], arm0 = c.parts.arms[0];
    const armTo = (x, z = 0.35, rate = 4) => { arm.rotation.x = damp(arm.rotation.x, x, rate, dt); arm.rotation.z = damp(arm.rotation.z, z, rate, dt); };
    if (S !== 'go') { arm0.rotation.x = damp(arm0.rotation.x, -0.5, 4, dt); arm0.rotation.z = damp(arm0.rotation.z, -0.35, 4, dt); }
    if (c.grab) { c.grab.t += dt / 0.65; if (c.grab.t >= 1) c.grab = null; }
    if (S === 'go') {
      if (c.phase === 'idle' && c.override && c.rig.position.distanceTo(c.override) < 0.3) {
        if (!helpers.jointLeft()) { c.smoking = null; c.override = null; return; }
        c.smoking = 'reach'; c.smokeT = time; c.mouthK = 0;
        c.drags = 1 + Math.floor(Math.random() * 3);
      }
      if (k > 12) { c.smoking = null; c.override = null; }
      return;
    }
    if (S === 'reach') {
      // se gira hacia el cenicero, se agacha un poco y alarga la manita
      c.focus = helpers.jointPos();
      c.lean = 0.22;
      armTo(-1.5, 0.6);
      if (k > 0.8) {
        const w = helpers.jointWorld();
        c.grab = { t: 0, pos: w.pos, quat: w.quat };
        helpers.holdJoint(jointPose(c));
        c.smoking = 'hold'; c.smokeT = time; c.holdFor = 0.9 + Math.random() * 0.9;
      }
    } else if (S === 'hold') {
      // con el porro en la mano, de charla, mirando la partida
      c.focus = null;
      c.lean = 0;
      c.mouthK = Math.max(0, (c.mouthK || 0) - dt * 0.9);
      armTo(-0.95);
      if (k > c.holdFor && !c.grab) { c.smoking = 'drag'; c.smokeT = time; c.dragFor = 2.2 + Math.random() * 2.6; }
    } else if (S === 'drag') {
      // calada larga: se lo lleva despacio a los labios, morritos, y tira (la brasa se aviva)
      c.mouthK = Math.min(1, (c.mouthK || 0) + dt * 0.85);
      armTo(-1.9, 0.5, 3);
      c.lean = -0.1 * (c.mouthK || 0); // echa la cabeza un pelín atrás
      helpers.jointPuff(c.mouthK > 0.85);
      if (k > c.dragFor) {
        helpers.jointPuff(false);
        c.smoking = 'exhale'; c.smokeT = time; c.exhaleK = 0; c.puffs = 0;
        c.high = Math.min(3, (c.high || 0) + 0.35);
      }
    } else if (S === 'exhale') {
      // retira el porro y echa el humo por la "o" de la boca, en varias bocanadas
      c.exhaleK = k;
      c.mouthK = Math.max(0, (c.mouthK || 0) - dt * 0.8);
      armTo(-1.0);
      c.lean = 0.06;
      if (c.puffs < 3 && k > 0.35 + c.puffs * 0.28) {
        c.puffs += 1;
        const fwd = V(0, 0.25, 1).normalize().applyQuaternion(bodyQuat(c));
        helpers.puff(mouthWorld(c).addScaledVector(fwd, 0.2 + c.puffs * 0.12));
      }
      if (k > 1.7 + (c.drags % 2) * 0.4) {
        c.exhaleK = undefined;
        c.drags -= 1;
        if (c.drags > 0) { c.smoking = 'hold'; c.smokeT = time; c.holdFor = 0.8 + Math.random() * 2; }
        else { c.smoking = 'leave'; c.smokeT = time; c.drop = null; }
      }
    } else if (S === 'leave') {
      // lo deja en el cenicero, con la boquilla hacia fuera
      if (!c.drop) c.drop = { t: 0, rest: helpers.jointRestPose(jointHandPose(c).pos) };
      c.focus = helpers.ashtrayPos();
      c.lean = 0.2;
      c.mouthK = Math.max(0, (c.mouthK || 0) - dt * 1.5);
      armTo(-1.5, 0.6);
      c.drop.t += dt / 0.75;
      if (c.drop.t >= 1) {
        helpers.releaseJoint();
        c.smoking = null; c.override = null; c.mouthK = 0; c.drop = null; c.focus = null;
        c.lean = 0;
        // fumado, más hambre de croquetas
        if (Math.random() < 0.35 + 0.25 * Math.min(2, c.high || 0)) goEat(c, time);
      }
    }
  };

  // --- Hambre: bocados a las croquetas ------------------------------------------------
  const goEat = (c, time) => {
    if (!c || c.eating || c.smoking) return;
    leaveCards(c);
    const n = helpers.nearestCroqueta(c.rig.position);
    if (!n) {
      // sin croquetas: al bol, a por nachos y a sorber salsa
      c.override = bowlEdge(c.rig.position);
      c.eating = { bowl: true, phase: 'go', t: time, bites: 2 + Math.floor(Math.random() * (1 + Math.min(2, c.high || 0))) };
      return;
    }
    const dir = c.rig.position.clone().sub(n.pos).setY(0);
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
    dir.normalize();
    c.override = V(n.pos.x, 0, n.pos.z).addScaledVector(dir, 1.25);
    c.eating = { it: n.it, phase: 'go', t: time, bites: 1 + Math.floor(Math.random() * (1 + Math.min(2, c.high || 0))) };
  };
  // la croqueta en las manitas (k = 0, atravesada) o en la boca (k = 1, con la
  // punta que se muerde, +x, entre los dientes)
  const croqPose = (c, k) => {
    const it = c.eating.it, s = c.it.size, by = c.parts.baseY;
    const q = bodyQuat(c);
    const hands = c.parts.body.localToWorld(V(0, by - 0.4 * s, 0.4 * s + 0.45));
    const half = (it.len / 2 + it.r) * it.mesh.scale.x;
    const e = easeInOut(clamp(k, 0, 1));
    const dirMouth = V(0, 0.22, -1).normalize().applyQuaternion(q);
    const dir = V(1, 0, 0).applyQuaternion(q).lerp(dirMouth, e).normalize();
    const atMouth = mouthWorld(c, 0.02).addScaledVector(dirMouth, -half);
    return { pos: hands.lerp(atMouth, e), quat: new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), dir) };
  };
  const placeCroq = (it, p) => { it.mesh.position.copy(p.pos); it.mesh.quaternion.copy(p.quat); };
  const stopEating = (c) => { c.eating = null; c.override = null; c.lean = 0; c.focus = null; };
  const stepEating = (c, time, dt) => {
    const e = c.eating;
    if (!e) return;
    if (e.phase === 'go') {
      if (c.phase === 'idle' && c.override && c.rig.position.distanceTo(c.override) < 0.3) { e.phase = e.bowl ? 'lean' : 'reach'; e.t = time; }
      if (time - e.t > 12 || (e.it && (e.it.eaten || (e.it.state !== 'plate' && e.it.state !== 'table')))) stopEating(c);
      return;
    }
    const k = time - e.t;
    const arms = c.parts.arms;
    const armsTo = (x, z = 0.35, rate = 4) => arms.forEach((a, i) => { a.rotation.x = damp(a.rotation.x, x, rate, dt); a.rotation.z = damp(a.rotation.z, (i ? 1 : -1) * z, rate, dt); });
    if (e.bowl) {
      // al bol: se asoma, abre la boca y ¡crunch! (o sorbe salsa), mastica
      c.focus = V(bowl.p[0], 0.8, bowl.p[1]);
      armsTo(-1.2, 0.5);
      if (e.phase === 'lean') {
        c.lean = 0.62;
        if (k > 0.55) { e.phase = 'chew'; e.t = time; chomp(c, () => helpers.biteBowl(c.rig.position.clone().lerp(V(bowl.p[0], 0.8, bowl.p[1]), 0.45))); }
      } else if (e.phase === 'chew') {
        c.lean = c.chomp && c.chomp.t < 0.45 ? 0.62 : 0.15; // se incorpora para masticar
        if (!c.chomp) {
          e.bites -= 1;
          if (e.bites > 0) { e.phase = 'lean'; e.t = time; } else stopEating(c);
        }
      }
      return;
    }
    const it = e.it;
    if (e.phase === 'reach') {
      // se agacha hacia el plato y la coge con las dos manitas
      if (it.eaten || (it.state !== 'plate' && it.state !== 'table')) { stopEating(c); return; }
      c.focus = it.mesh.getWorldPosition(V());
      c.lean = 0.4;
      armsTo(-1.6, 0.5);
      if (k > 0.6) {
        const w = it.mesh.getWorldPosition(V()), q = it.mesh.getWorldQuaternion(new THREE.Quaternion());
        helpers.takeItem(it);
        e.grab = { pos: w, quat: q, t: 0 };
        e.home = w.clone();
        e.phase = 'lift'; e.t = time; e.k = 0;
      }
      return;
    }
    if (it.eaten || !it.mesh.visible) {
      // se la ha acabado: mastica el último bocado y vuelve
      if (!c.chomp) stopEating(c);
      armsTo(-0.5);
      return;
    }
    armsTo(-1.8, 0.4); // las manitas (esquinas) curvadas sujetándola
    if (e.phase === 'lift') {
      e.grab.t += dt / 0.55;
      c.lean = damp(c.lean, 0, 4, dt);
      const g = easeInOut(clamp(e.grab.t, 0, 1));
      const p = croqPose(c, 0);
      p.pos = e.grab.pos.clone().lerp(p.pos, g); p.pos.y += Math.sin(g * Math.PI) * 0.3;
      p.quat = e.grab.quat.clone().slerp(p.quat, g);
      placeCroq(it, p);
      c.focus = null;
      if (e.grab.t >= 1) { e.phase = 'bring'; e.t = time; }
      return;
    }
    if (e.phase === 'bring') {
      // se la acerca a la boca (que se va abriendo)
      e.k = Math.min(1, e.k + dt / 0.6);
      if (e.k > 0.55 && !c.chomp) chomp(c, () => { helpers.bite(it); e.bites -= 1; });
      if (e.k >= 1) { e.phase = 'chew'; e.t = time; }
    } else if (e.phase === 'chew') {
      // muerde y la aparta un poco mientras mastica
      const bit = !c.chomp || c.chomp.bit;
      e.k = damp(e.k, bit ? 0.45 : 1, 5, dt);
      if (!c.chomp) {
        if (e.bites > 0) { e.phase = 'bring'; e.t = time; }
        else { e.phase = 'putback'; e.t = time; e.from = croqPose(c, e.k); }
      }
    } else if (e.phase === 'putback') {
      // la deja otra vez en su sitio
      const g = easeInOut(clamp(k / 0.6, 0, 1));
      c.lean = 0.35 * Math.sin(g * Math.PI);
      const p = { pos: e.from.pos.clone().lerp(e.home.clone().add(V(0, 0.05, 0)), g), quat: e.from.quat.clone() };
      p.pos.y += Math.sin(g * Math.PI) * 0.25;
      placeCroq(it, p);
      if (g >= 1) { helpers.dropItem(it); stopEating(c); }
      return;
    }
    placeCroq(it, croqPose(c, e.k));
  };
  const shotPose = (key, narrow) => {
    switch (key) {
      case 'pile': return { eye: V(G.x + 0.8, 4.2, G.z + 3.4), look: V(G.x, 0.2, G.z), fov: 36 };
      case 'hand': return { eye: V(G.x, 3.2, G.z + 7.4), look: V(G.x, 0.6, G.z + 1.2), fov: 38 };
      case 'seats': return { eye: V(G.x, 10, G.z + 8), look: V(G.x, 0, G.z), fov: narrow ? 50 : 42 };
      case 'czar': return { eye: V(G.x, 4.6, G.z + 2.8), look: V(G.x, 0, G.z + 0.6), fov: 40 };
      default: return null;
    }
  };

  // --- Cámara de la salida del bol y del lanzamiento --------------------------------
  // un plano para cada uno (en el orden en que salen) y giros suaves de uno a
  // otro: la cámara se desliza siempre por el lado del corro, nunca corta
  let feat = null, featSince = 0, camSm = null, lastNarrow = false;
  const stepFeatured = (dt, time, st) => {
    const intro = mode === 'game' ? [...chars.values()].filter(c => c.t >= 0 && INTRO.has(c.phase)) : [];
    if (feat && (!chars.has(feat.key) || !INTRO.has(feat.phase))) feat = null;
    const byStart = intro.sort((a, b) => (a.startAt || 0) - (b.startAt || 0));
    if (!feat && byStart.length) { feat = byStart[0]; featSince = time; }
    else if (feat) {
      const next = byStart.find(c => (c.startAt || 0) > (feat.startAt || 0));
      const done = feat.phase === 'shake' || (feat.phase === 'dunk' && feat.t > T_DUNK * 0.8);
      if (next && done && time - featSince > 1.1) { feat = next; featSince = time; }
    }
    let target = null;
    if (feat) {
      // órbita alrededor del bol: la cámara gira (suave) hacia el lado de quien
      // sale, siempre desde fuera y por encima, mirando a su salsa
      const center = bowlGroup.localToWorld(V(0, BOWL.DIP_Y, 0));
      const focusP = feat.phase === 'emerge' ? feat.it.mesh.getWorldPosition(V()) : spotWorld(feat).add(V(0, 0.7, 0));
      const v = V(focusP.x - center.x, 0, focusP.z - center.z);
      if (v.lengthSq() < 0.09) v.set(0, 0, 1);
      v.normalize().multiplyScalar(0.7).add(V(0, 0, 0.75)).normalize(); // siempre por el lado del corro
      const aT = Math.atan2(v.x, v.z);
      if (!camSm || camSm.a === undefined) camSm = { a: aT, focus: focusP.clone(), eye: V(), look: V(), fov: 34 };
      else {
        let da = aT - camSm.a;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        camSm.a += da * (1 - Math.exp(-dt * 1.8));
        camSm.focus.lerp(focusP, 1 - Math.exp(-dt * 2.6));
        camSm.fov = damp(camSm.fov, 34, 2, dt);
      }
      const R = lastNarrow ? 9.5 : 7.2, Hh = lastNarrow ? 6.2 : 4.6;
      camSm.eye.set(center.x + Math.sin(camSm.a) * R, center.y + Hh, center.z + Math.cos(camSm.a) * R);
      camSm.look.copy(center).lerp(camSm.focus, 0.75);
      return;
    } else if (mode === 'game' && throwCamUntil > time) {
      // tu carta volando a la mesa: desde un lado y por encima (sin taparla tu mano)
      const k = lastNarrow ? 1.35 : 1;
      target = { eye: V(G.x + 3.4 * k, 5.0 * k, G.z + 2.2 * k), look: V(G.x, 0.1, G.z + (st.gameType === 'cah' ? 0.5 : 0.1)), fov: 40 };
    }
    if (target) {
      if (!camSm) camSm = { eye: target.eye.clone(), look: target.look.clone(), fov: target.fov };
      else if (camSm.a !== undefined) camSm.a = undefined; // de la órbita al plano del lanzamiento, deslizándose
      else {
        camSm.eye.lerp(target.eye, 1 - Math.exp(-dt * 2.4));
        camSm.look.lerp(target.look, 1 - Math.exp(-dt * 3.6));
        camSm.fov = damp(camSm.fov, target.fov, 2.4, dt);
      }
    } else camSm = null;
  };

  // --- Bucle ----------------------------------------------------------------------
  const update = (dt, time, st) => {
    if (!st) return;
    if (st.mode !== mode) {
      mode = st.mode;
      if (mode === 'game') {
        enteredAt = time;
        // el corro, delante del bol (donde quede el bol)
        G.set(clamp(bowl.p[0], -6, 6), 0, clamp(bowl.p[1] + 6.4, -4, 7.5));
      }
    }
    lastTime = time;
    const seats = mode === 'game' ? st.seats || [] : [];
    const n = seats.length;
    const you = Math.max(0, seats.findIndex(s => s.isYou));
    ringR = n <= 4 ? 2.9 : n <= 6 ? 3.3 : 3.7;
    // quién es quién: tú eres el nacho del juego; el resto, nachos del bol
    const wanted = new Set();
    const used = new Set([...chars.values()].map(c => c.it));
    seats.forEach((s, i) => {
      wanted.add(s.key);
      let c = chars.get(s.key);
      if (!c) {
        let it = s.isYou ? items.find(x => x.piece?.slug === st.mySlug) : null;
        // los bots son nachos normales: nunca uno con el nombre de un juego grabado
        if (!it || used.has(it)) it = items.find(x => x.kind === 'nacho' && !x.piece && !x.gen && !used.has(x) && x.state === 'stuck');
        if (!it) it = items.find(x => x.kind === 'nacho' && !x.piece && !x.gen && !used.has(x) && (x.state === 'stuck' || x.state === 'table'));
        if (!it) return;
        used.add(it);
        c = spawn(s.key, it, i, s.isYou);
        // salen de uno en uno, cada cual con su momento (y su primer plano): el
        // siguiente arranca justo cuando la cámara deja al anterior
        const start = Math.max(time, nextSlot);
        nextSlot = start + 1.5;
        c.t = -(start - time);
        c.startAt = start;
      }
      // tu Dorito lleva TU nombre mientras dura la partida, no el del juego
      if (s.isYou && c.it.piece && !c.burnt) { c.burnt = true; helpers.setBurnt?.(c.it, true); }
      c.seatIndex = i;
      const off = st.offsets?.[s.name];
      const base = seatPos(i, n, you);
      c.seatBase = base;
      c.target = c.override || (off && off.at > (st.roundAt || 0) ? V(G.x + off.x, 0, G.z + off.z) : base);
      c.name = s.name;
      c.isYou = s.isYou;
      c.human = !!s.human;
      c.parts.crown.visible = !!s.crown && !INTRO.has(c.phase);
      if (c.phase !== 'emerge') setLabels(c, s);
      // abanico: solo las cartas que ya le han llegado en el reparto
      // sin cartas hasta que se reparten (al salir del bol van con las manos vacías)
      const got = st.dealKey !== lastDealKey ? 0 : dealt.has(s.key) || dealing ? dealt.get(s.key) || 0 : Infinity;
      if (!s.isYou && c.phase !== 'emerge') setFan(c, Math.min(s.count || 0, got), st.gameType === 'cah' ? 'cah' : 'culo');
      else if (c.parts.fanCount !== 0) { c.parts.fanCount = 0; while (c.parts.fan.children.length) c.parts.fan.remove(c.parts.fan.children[0]); }
    });
    // reparto con la caja del juego cuando ya están todos en su sitio
    if (mode === 'game' && st.dealKey && st.dealKey !== lastDealKey && n) {
      const ready = seats.every(s => chars.get(s.key)?.phase === 'idle') || time - enteredAt > 25;
      if (ready && !dealing) { lastDealKey = st.dealKey; startDeal(st, seats, time); }
    }
    stepDeal(dt, time);
    // caladas: una o dos por ronda los que estén más cerca del cenicero
    if (mode === 'game' && st.dealKey && st.dealKey !== lastRound) {
      lastRound = st.dealKey;
      const a = helpers.ashtrayPos();
      [...chars.values()].filter(c => !c.isYou).sort((p, q) => p.rig.position.distanceTo(a) - q.rig.position.distanceTo(a)).slice(0, 1 + (Math.random() < 0.5 ? 1 : 0))
        .forEach((c) => { c.smokeAt = time + 8 + Math.random() * 16; });
    }
    // los que sobran vuelven al bol
    for (const c of chars.values()) {
      if (!wanted.has(c.key) && !c.shown) { despawn(c); continue; } // ni llegó a salir: se queda en el bol
      if (!wanted.has(c.key) && c.phase !== 'home' && c.phase !== 'dive') {
        if (c.smoking && c.smoking !== 'go' && c.smoking !== 'reach') helpers.releaseJoint();
        c.smoking = null; c.override = null; c.grab = null; c.drop = null; c.mouthK = 0;
        abortEating(c);
        c.rig.rotation.x = 0; c.rig.rotation.z = 0;
        c.phase = 'home'; c.t = 0;
        c.homeEdge = bowlEdge(c.rig.position);
      }
    }
    // turno y miradas
    const activeIdx = seats.findIndex(s => s.active);
    const activeChar = [...chars.values()].find(c => c.seatIndex === activeIdx && wanted.has(c.key));
    const meChar = chars.get('me');
    for (const c of [...chars.values()]) {
      if (c.t < 0) { c.t += dt; continue; }
      c.lookAt = c.focus || (activeChar && activeChar !== c ? activeChar.rig.position : G);
      const isActive = c === activeChar;
      // los bots libres también se escapan a fumar de vez en cuando
      if (!dealing && !isActive && !c.isYou && !c.human && c.phase === 'idle') {
        if ((c.smokeAt && time > c.smokeAt) || Math.random() < dt / 45) { c.smokeAt = null; goSmoke(c, time); }
      }
      // cuanto más fumado, más se marea (vaivén) y más hambre le entra
      c.high = Math.max(0, (c.high || 0) - dt * 0.006);
      c.sway = Math.sin(time * 1.1 + c.seatIndex * 1.7) * 0.07 * Math.min(2, c.high);
      if (!c.isYou && !c.human && !isActive && !dealing && c.phase === 'idle' && c.high > 0.5 && Math.random() < (dt / 40) * c.high) goEat(c, time);
      stepChar(c, dt, time, isActive);
      stepSmoking(c, time, dt);
      stepEating(c, time, dt);
      pickCards(c);
      if (c.throwT > 0) {
        // gesto de lanzar con la manita
        c.throwT -= dt;
        c.parts.arms[1].rotation.x = -2.4 + Math.sin((1 - c.throwT / 0.45) * Math.PI) * -1.2;
      }
    }
    stepStacks(dt);
    stepGhosts(dt);
    stepFeatured(dt, time, st);
    // tus cartas en las manitas de tu Dorito
    const myShown = st.dealKey !== lastDealKey ? 0 : dealt.has('me') || dealing ? dealt.get('me') || 0 : undefined;
    updateHand(st, meChar, dt, myShown);
    if (st.pile && st.pile.key !== lastThrowKey) {
      lastThrowKey = st.pile.key;
      if (meChar && st.pile.seat === you && !(meChar.throwT > 0)) meChar.throwT = 0.45;
    }
    if (activeChar && activeChar.phase === 'idle') {
      ring.visible = true;
      ring.position.x = activeChar.rig.position.x;
      ring.position.z = activeChar.rig.position.z;
      ring.material.opacity = 0.55 + Math.sin(time * 5) * 0.25;
    } else ring.visible = false;
    // cosquillas (eventos de la sala)
    for (const p of st.pokes || []) {
      if (p.t <= lastPokeT) continue;
      lastPokeT = p.t;
      const c = [...chars.values()].find(x => x.name === p.toName);
      if (c) { c.tickle = 0.9; helpers.onoma?.(c.rig.position, p.word || '¡JIJIJI!'); }
    }
    // cartas
    if (mode === 'game' && st.gameType === 'culo') updateCulo(st, dt);
    else if (mode === 'game' && st.gameType === 'cah') updateCah(st, dt);
    else if (pileGroup.children.length) { clearPile(); pileKey = null; cahKey = null; }
  };

  // ¿qué hay bajo el puntero? (personajes o respuestas)
  const pick = (raycaster) => {
    if (handGroup.visible) {
      const hh = raycaster.intersectObjects(handCards.map(c => c.mesh), false);
      if (hh.length) return { handCard: hh[0].object.userData.handCard };
    }
    const targets = [...answerMeshes, ...[...chars.values()].map(c => c.it.mesh)];
    const hits = raycaster.intersectObjects(targets, false);
    for (const h of hits) {
      const am = answerMeshes.find(m => m === h.object);
      if (am) return { answer: am.userData.answerIndex };
      const c = [...chars.values()].find(x => x.it.mesh === h.object || x.parts.eyes.includes(h.object));
      if (c) return { char: c };
    }
    return null;
  };

  const tickle = (name) => { const c = [...chars.values()].find(x => x.name === name); if (c) c.tickle = 0.9; };

  return {
    update, pick, tickle, G,
    smoke: () => goSmoke(chars.get('me'), lastTime),
    // el mantel arrastra a los Doritos que estén encima (luego vuelven andando a su sitio)
    pushAll: (move) => {
      for (const c of chars.values()) {
        if (c.phase === 'emerge' || c.phase === 'shake' || c.phase === 'jump' || c.phase === 'dive') continue;
        const d = move(c.rig.position.x, c.rig.position.z);
        if (!d) continue;
        c.rig.position.x += d[0]; c.rig.position.z += d[1];
        if (c.stack) { c.stack.position.x += d[0]; c.stack.position.z += d[1]; }
      }
    },
    // arrastrar una carta de tu mano: va pegada al puntero (ray: el rayo del ratón; null = soltar)
    dragCardTo: (id, ray) => {
      const c = handCards.find(x => x.id === id);
      if (!c) return;
      if (!ray) { c.dragLocal = null; c.grabOff = null; return; }
      const anchor = handGroup.getWorldPosition(V());
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(ray.direction.clone().negate(), anchor);
      const p = ray.intersectPlane(plane, V());
      if (!p) return;
      const local = handGroup.worldToLocal(p);
      if (!c.grabOff) c.grabOff = c.mesh.position.clone().sub(local); // sin salto al cogerla
      c.dragLocal = local.add(c.grabOff);
    },
    // lanzar tus cartas a la mesa (desde donde estén en tu mano)
    throwCards: (ids, kind) => throwCards(ids, kind),
    // primer plano del que está saliendo del bol, tu carta volando o el plano de la indicación
    camera: (narrow, shot) => {
      lastNarrow = narrow;
      if (mode !== 'game') return null;
      if (camSm) return { eye: camSm.eye.clone(), look: camSm.look.clone(), fov: camSm.fov };
      return shot ? shotPose(shot, narrow) : null;
    },
    // vista de juego (detrás de tu Dorito, mirando al corro) en coordenadas de órbita
    gameOrbit: (narrow) => {
      const p = gamePose(narrow);
      const d = p.eye.clone().sub(p.look);
      return { target: p.look, yaw: Math.atan2(d.x, d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)), dist: d.length(), fov: p.fov };
    },
    shotPose,
    chars,
    _dbg: { goEat: (k) => goEat(chars.get(k), lastTime), goSmoke: (k) => goSmoke(chars.get(k), lastTime) }, // TEMP-DEBUG
    active: () => mode === 'game',
    since: () => enteredAt,
  };
}
