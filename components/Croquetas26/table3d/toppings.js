// Ingredientes sueltos del bol en 3D: rodajas de jalapeño, aceitunas, tomate y
// cebolla picados, cilantro, tiras de cheddar y maíz. Flotan en las salsas
// (viscosas), se empujan entre sí, los apartan los nachos clavados, el que
// arrastras y tu dedo; se mueven con el bol (y chapotean si lo sacudes),
// resbalan si lo inclinas y salen volando si lo vuelcas. Al sacar un nacho de
// la salsa se le quedan pegados algunos, que se caen si lo sacudes.
//
// Estados de cada pieza: 'bowl' (coordenadas locales del bol), 'fly' y 'rest'
// (mundo) y 'stuck' (pegada a un nacho, en coordenadas locales del nacho).

import { BOWL, surfaceAt } from './meshes';

const rngOf = (seed) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

export function createToppings(THREE, { scene, bowlGroup, mobile, maxAniso }) {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const rnd = rngOf(4321);
  const tex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    return t;
  };
  // rodaja de jalapeño (cara): piel, carne, semillas y venas
  const jalFace = tex(128, 128, (g) => {
    g.fillStyle = '#2f6a1c'; g.beginPath(); g.arc(64, 64, 63, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#9fc25a'; g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#c9dc8c'; g.beginPath(); g.arc(64, 64, 30, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#e8efc4'; g.lineWidth = 3;
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50); g.stroke(); }
    g.fillStyle = '#f6f1d2';
    for (let i = 0; i < 9; i++) { const a = i * 0.7, r = 14 + (i % 3) * 5; g.beginPath(); g.ellipse(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 5, 3.4, a, 0, Math.PI * 2); g.fill(); }
  });
  // hoja de cilantro (con transparencia)
  const leaf = tex(64, 64, (g) => {
    g.fillStyle = '#2f7a2a';
    for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i - 1) * 0.9; g.beginPath(); g.ellipse(32 + Math.cos(a) * 12, 34 + Math.sin(a) * 12, 13, 10, a, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = '#7fbf5a'; g.lineWidth = 2; g.beginPath(); g.moveTo(32, 60); g.lineTo(32, 26); g.stroke();
  });

  const wet = (color, rough = 0.32, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });
  // tipos: geometría, material, cuántos, radio de choque, altura (cuánto asoma)
  const K = mobile ? 0.55 : 1;
  const KINDS = [
    { id: 'jalapeno', geo: new THREE.CylinderGeometry(0.15, 0.15, 0.04, 16), mat: [wet('#2f6a1c', 0.3), new THREE.MeshStandardMaterial({ map: jalFace, roughness: 0.28 }), new THREE.MeshStandardMaterial({ map: jalFace, roughness: 0.28 })], n: 28, r: 0.15, h: 0.02, flat: true },
    { id: 'olive', geo: new THREE.TorusGeometry(0.075, 0.034, 8, 16).rotateX(Math.PI / 2), mat: wet('#1c1714', 0.18), n: 22, r: 0.1, h: 0.03 },
    { id: 'tomato', geo: new THREE.BoxGeometry(0.1, 0.08, 0.1), mat: wet('#c9321e', 0.25), n: 80, r: 0.07, h: 0.035, jitter: 0.35 },
    { id: 'onion', geo: new THREE.BoxGeometry(0.085, 0.035, 0.07), mat: wet('#f1ede0', 0.3, { transparent: true, opacity: 0.88 }), n: 46, r: 0.06, h: 0.02, jitter: 0.3 },
    { id: 'cilantro', geo: new THREE.PlaneGeometry(0.2, 0.2).rotateX(-Math.PI / 2), mat: new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5 }), n: 44, r: 0.08, h: 0.01, flat: true },
    { id: 'cheddar', geo: new THREE.BoxGeometry(0.28, 0.026, 0.035), mat: wet('#ee9a2e', 0.4), n: 64, r: 0.09, h: 0.015, jitter: 0.3 },
    { id: 'corn', geo: new THREE.SphereGeometry(0.045, 8, 6).scale(1, 0.75, 0.85), mat: wet('#f3c93a', 0.3), n: 34, r: 0.045, h: 0.03 },
  ];
  const pieces = [];
  const meshes = [];
  // reparto inicial: mezclado por todo el bol (algo más en el centro)
  KINDS.forEach((k, ki) => {
    const n = Math.round(k.n * K);
    const im = new THREE.InstancedMesh(k.geo, k.mat, n);
    im.castShadow = true; im.receiveShadow = true;
    im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(im);
    meshes.push(im);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (BOWL.DIP_R - 0.35);
      const s = 1 + (rnd() - 0.5) * (k.jitter || 0.2);
      pieces.push({
        k, ki, i, s,
        state: 'bowl',
        p: V(Math.cos(a) * r, 0, Math.sin(a) * r), v: V(),
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(k.flat ? (rnd() - 0.5) * 0.3 : rnd() * 6, rnd() * 6, k.flat ? (rnd() - 0.5) * 0.3 : rnd() * 6)),
        w: V(), // giro (rad/s) cuando vuela
        sink: 0.3 + rnd() * 0.5, // cuánto se hunde en la salsa (0..1 de su altura)
      });
    }
  });
  pieces.forEach((pc) => { pc.p.y = surfaceAt(Math.hypot(pc.p.x, pc.p.z)) + pc.k.h * (1 - pc.sink); });

  const M = new THREE.Matrix4(), SC = V(), tmpQ = new THREE.Quaternion(), WQ = new THREE.Quaternion();
  const grid = new Map();
  const cell = 0.3;
  const key = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
  let lastBowlV = null;

  // ctx: { dt, G, bowlV:[vx,vz], bowlTilt, obstacles:[{x,z,r}], pushers:[{x,z,r,vx,vz,splash}],
  //        land(x, y, z) → altura del suelo bajo el punto (mesa/mantel/plato/suelo),
  //        clothMove(x, z) → [dx, dz] | null }
  const update = (ctx) => {
    const { dt, G } = ctx;
    if (dt <= 0) return;
    bowlGroup.updateMatrixWorld();
    const inv = bowlGroup.matrixWorld.clone().invert();
    // gravedad y sacudidas del bol, vistas desde dentro del bol
    const gl = V(0, -1, 0).transformDirection(inv);
    const slope = Math.hypot(gl.x, gl.z); // 0 con el bol recto
    const bv = ctx.bowlV || [0, 0];
    const acc = lastBowlV ? V((bv[0] - lastBowlV[0]) / dt, 0, (bv[1] - lastBowlV[1]) / dt) : V();
    lastBowlV = [bv[0], bv[1]];
    const accL = acc.transformDirection(inv).multiplyScalar(acc.length());
    // rejilla para choques entre piezas
    grid.clear();
    for (const pc of pieces) {
      if (pc.state !== 'bowl') continue;
      const kk = key(pc.p.x, pc.p.z);
      let arr = grid.get(kk); if (!arr) grid.set(kk, (arr = [])); arr.push(pc);
    }
    for (const pc of pieces) {
      if (pc.state === 'bowl') {
        // la salsa es espesa: solo resbala si el bol se inclina de verdad
        if (slope > 0.16) { pc.v.x += gl.x * G * 0.55 * dt; pc.v.z += gl.z * G * 0.55 * dt; }
        // al sacudir el bol, chapotea (inercia)
        if (accL.lengthSq() > 4) { pc.v.x -= accL.x * 0.35 * dt; pc.v.z -= accL.z * 0.35 * dt; }
        // empujones: nachos clavados (fijos) y lo que se mueve (nacho en la mano, dedo, Doritos)
        for (const o of ctx.obstacles) {
          const dx = pc.p.x - o.x, dz = pc.p.z - o.z, d = Math.hypot(dx, dz), min = o.r + pc.k.r * pc.s;
          if (d < min && d > 1e-4) { pc.p.x += (dx / d) * (min - d); pc.p.z += (dz / d) * (min - d); }
        }
        let flew = false;
        for (const o of ctx.pushers) {
          const dx = pc.p.x - o.x, dz = pc.p.z - o.z, d = Math.hypot(dx, dz), min = o.r + pc.k.r * pc.s;
          if (d < min && d > 1e-4) {
            pc.p.x += (dx / d) * (min - d) * 0.8; pc.p.z += (dz / d) * (min - d) * 0.8;
            pc.v.x += (dx / d) * 1.2 + (o.vx || 0) * 0.5; pc.v.z += (dz / d) * 1.2 + (o.vz || 0) * 0.5;
            // un chapuzón (un Dorito que se tira de cabeza) los hace saltar
            if (o.splash && Math.random() < dt * 8) {
              pc.v.x += (dx / d) * 2; pc.v.z += (dz / d) * 2;
              toWorldFly(pc); pc.v.y = 3 + Math.random() * 3; flew = true; break;
            }
          }
        }
        if (flew) continue;
        // entre ellas
        const cx = Math.floor(pc.p.x / cell), cz = Math.floor(pc.p.z / cell);
        for (let ix = -1; ix <= 1; ix++) for (let iz = -1; iz <= 1; iz++) {
          const arr = grid.get(`${cx + ix},${cz + iz}`);
          if (!arr) continue;
          for (const o of arr) {
            if (o === pc || o.state !== 'bowl') continue;
            const dx = pc.p.x - o.p.x, dz = pc.p.z - o.p.z, d = Math.hypot(dx, dz), min = (pc.k.r * pc.s + o.k.r * o.s) * 0.8;
            if (d < min && d > 1e-5) {
              const push = (min - d) * 0.5;
              pc.p.x += (dx / d) * push; pc.p.z += (dz / d) * push;
              o.p.x -= (dx / d) * push; o.p.z -= (dz / d) * push;
              // se transmiten el movimiento
              const rvx = (pc.v.x - o.v.x) * 0.25, rvz = (pc.v.z - o.v.z) * 0.25;
              pc.v.x -= rvx; pc.v.z -= rvz; o.v.x += rvx; o.v.z += rvz;
            }
          }
        }
        // viscosidad de la salsa
        const visc = Math.exp(-dt * (slope > 0.16 ? 2.2 : 5.5));
        pc.v.x *= visc; pc.v.z *= visc;
        pc.p.x += pc.v.x * dt; pc.p.z += pc.v.z * dt;
        // al moverse, se gira un poco
        const sp = Math.hypot(pc.v.x, pc.v.z);
        if (sp > 0.05) { tmpQ.setFromAxisAngle(V(0, 1, 0), sp * dt * 2.5 * (pc.i % 2 ? 1 : -1)); pc.q.premultiply(tmpQ); }
        // borde: rebota... o, con el bol volcado y empujando hacia fuera, se sale
        const r2 = Math.hypot(pc.p.x, pc.p.z), maxR = BOWL.DIP_R - 0.1;
        if (r2 > maxR) {
          const nx = pc.p.x / r2, nz = pc.p.z / r2, vn = pc.v.x * nx + pc.v.z * nz;
          if (slope > 0.55 && vn > 0.6) { toWorldFly(pc); continue; }
          pc.p.x = nx * maxR; pc.p.z = nz * maxR;
          if (vn > 0) { pc.v.x -= vn * nx * 1.3; pc.v.z -= vn * nz * 1.3; }
        }
        pc.p.y = surfaceAt(Math.min(r2, maxR)) + pc.k.h * (1 - pc.sink) * pc.s;
      } else if (pc.state === 'fly') {
        pc.v.y -= G * dt;
        pc.p.addScaledVector(pc.v, dt);
        tmpQ.setFromEuler(new THREE.Euler(pc.w.x * dt, pc.w.y * dt, pc.w.z * dt)); pc.q.multiply(tmpQ);
        // ¿cae otra vez dentro del bol?
        const l = pc.p.clone().applyMatrix4(inv), rl = Math.hypot(l.x, l.z);
        if (rl < BOWL.DIP_R - 0.15 && l.y <= surfaceAt(rl) + 0.03 && pc.v.y < 0) { pc.state = 'bowl'; pc.p.copy(l); pc.v.set(pc.v.x * 0.2, 0, pc.v.z * 0.2); continue; }
        if (rl < BOWL.OUT_R + 0.1 && l.y < BOWL.RIM_Y + 0.05 && l.y > -0.2) {
          // choca con la pared del bol: rebota hacia fuera
          const nW = V(l.x, 0, l.z).normalize().transformDirection(bowlGroup.matrixWorld);
          pc.p.addScaledVector(nW, 0.06); const vn = pc.v.dot(nW); if (vn < 0) pc.v.addScaledVector(nW, -vn * 1.4);
        }
        const ground = ctx.land(pc.p.x, pc.p.y, pc.p.z);
        if (pc.p.y - pc.k.h <= ground) {
          pc.p.y = ground + pc.k.h * 0.6;
          if (pc.v.y < -4) { pc.v.y *= -0.25; pc.v.x *= 0.6; pc.v.z *= 0.6; pc.w.multiplyScalar(0.5); }
          else {
            pc.state = 'rest'; pc.v.set(0, 0, 0);
            // queda tumbado (lo plano, de plano)
            if (pc.k.flat) { const e = new THREE.Euler().setFromQuaternion(pc.q, 'YXZ'); pc.q.setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.2, e.y, (Math.random() - 0.5) * 0.2, 'YXZ')); }
          }
        }
      } else if (pc.state === 'rest') {
        // sobre la mesa: viaja con el mantel; si se queda sin apoyo, cae
        const mv = ctx.clothMove?.(pc.p.x, pc.p.z);
        if (mv) { pc.p.x += mv[0]; pc.p.z += mv[1]; }
        const ground = ctx.land(pc.p.x, pc.p.y, pc.p.z);
        if (pc.p.y - pc.k.h * 0.6 > ground + 0.05) { pc.state = 'fly'; pc.v.set(0, 0, 0); }
        else pc.p.y = ground + pc.k.h * 0.6;
      } else if (pc.state === 'stuck') {
        const it = pc.on;
        // el nacho vuelve a la salsa, se esconde o se come: la pieza se suelta
        if (!it || !it.mesh.visible || it.state === 'eaten' || it.state === 'char') { pc.on = null; pc.state = 'fly'; pc.v.set(0, 0, 0); pc.p.copy(pc.wp || pc.p); continue; }
        if (it.state === 'stuck') {
          const l = it.mesh.localToWorld(pc.off.clone()).applyMatrix4(inv);
          pc.state = 'bowl'; pc.on = null; pc.p.copy(l); pc.v.set(0, 0, 0); continue;
        }
        pc.life -= dt;
        // se cae con una sacudida fuerte o con el tiempo (gotea)
        const sv = ctx.heldVel && it === ctx.heldIt ? ctx.heldVel : null;
        if ((sv && sv.length() > 9) || pc.life <= 0) {
          pc.state = 'fly'; pc.on = null;
          pc.p.copy(pc.wp); pc.v.copy(sv ? sv.clone().multiplyScalar(0.7) : V());
          pc.w.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
        }
      }
    }
    // pintar
    for (const pc of pieces) {
      const im = meshes[pc.ki];
      SC.setScalar(pc.s);
      if (pc.state === 'bowl') {
        M.compose(pc.p, pc.q, SC).premultiply(bowlGroup.matrixWorld);
      } else if (pc.state === 'stuck') {
        pc.on.mesh.updateWorldMatrix(true, false);
        pc.wp = pc.on.mesh.localToWorld(pc.off.clone());
        pc.on.mesh.getWorldQuaternion(WQ);
        M.compose(pc.wp, WQ.multiply(pc.qOff), SC);
      } else {
        M.compose(pc.p, pc.q, SC);
      }
      im.setMatrixAt(pc.i, M);
    }
    meshes.forEach((im) => { im.instanceMatrix.needsUpdate = true; });
  };

  // de dentro del bol (local) al mundo, volando
  const toWorldFly = (pc) => {
    const w = pc.p.clone().applyMatrix4(bowlGroup.matrixWorld);
    const vw = V(pc.v.x, 0, pc.v.z).transformDirection(bowlGroup.matrixWorld).multiplyScalar(Math.hypot(pc.v.x, pc.v.z));
    bowlGroup.getWorldQuaternion(WQ);
    pc.q.premultiply(WQ);
    pc.state = 'fly';
    pc.p.copy(w);
    pc.v.set(vw.x, 1.5 + Math.random() * 1.5, vw.z);
    pc.w.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
  };

  // al sacar un nacho de la salsa, se le pegan algunos de los que había alrededor
  const stickNear = (it, local, radius = 0.45, max = 3) => {
    const near = pieces.filter(pc => pc.state === 'bowl' && Math.hypot(pc.p.x - local.x, pc.p.z - local.z) < radius)
      .sort((a, b) => Math.hypot(a.p.x - local.x, a.p.z - local.z) - Math.hypot(b.p.x - local.x, b.p.z - local.z))
      .slice(0, max);
    it.mesh.updateWorldMatrix(true, false);
    const tip = it.kind === 'nacho' ? V(0, it.tip * 0.75, 0) : V(it.len / 2 + it.r * 0.6, 0, 0);
    near.forEach((pc, n) => {
      // pegado cerca de la punta mojada, por una de las caras
      const off = tip.clone().add(V((Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.25 - n * 0.06, (n % 2 ? 1 : -1) * 0.07));
      pc.state = 'stuck'; pc.on = it; pc.off = off;
      pc.qOff = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 + (Math.random() - 0.5) * 0.5, 0, Math.random() * 6));
      pc.life = 2.5 + Math.random() * 7;
      pc.wp = it.mesh.localToWorld(off.clone());
    });
  };

  return { update, stickNear, pieces };
}
