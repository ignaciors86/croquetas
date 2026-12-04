'use client';

// Home de Nachitos: una mesa de madera en 3D (three.js) con un bol de barro
// lleno de dips y nachos clavados, y un plato con tres croquetas.
//
//  - Los nachos se arrastran en el plano que ves: arriba los sacas, abajo los
//    hundes (cogen más o menos salsa), de lado los arrastras por el dip.
//    La salsa se queda pegada (con hebras de queso y grumos que gotean).
//  - Se pueden lanzar: se clavan en el bol, caen en el plato o en la mesa,
//    y manchan la madera con lo que lleven encima.
//  - El bol y el plato se cogen del borde: se arrastran, giran (par de fuerzas),
//    el bol se levanta del lado por el que lo coges y chocan entre sí.
//  - Cámara de cinemática (planos lentos y cortes) que puedes girar y acercar;
//    al rato de soltarla vuelve a sus planos.

import { useEffect, useRef, useState } from 'react';
import { getNachoGeometry } from './engine/nacho';
import { useCroquetaTransition, HOME_BACKGROUND } from './TransitionLayer';
import { prefersReducedMotion } from './motion';
import * as TX from './table3d/textures';
import {
  BOWL, PLATE, CROQ, surfaceAt, bowlGeometry, BOWL_BANDS, plateGeometry, PLATE_RIM_V,
  domeGeometry, tableGeometry, nachoGeometry, croquetaGeometry, patchSauce,
} from './table3d/meshes';
import { createGameLayer } from './table3d/game';
import { CURSORS } from './table3d/cursors';
import { createCloth } from './table3d/cloth';
import { createToppings } from './table3d/toppings';
import NachoBowl from './NachoBowl';
import LeftoversPlate from './LeftoversPlate';

const TABLE = 26; // lado de la mesa (unidades)
const G = 34; // gravedad (escala de la escena: caer es inmediato, sin flotar)
const PIECE_SLOTS = [[-0.75, -0.8], [0.85, -0.6], [-1.55, 0.75], [1.5, 0.95]];
const NACHO_SEG = { segments: 40, rings: 6 };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (t) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const wrapNear = (a, ref) => { while (a - ref > Math.PI) a -= Math.PI * 2; while (a - ref < -Math.PI) a += Math.PI * 2; return a; };

// Planos de la cinemática (relativos al foco entre el bol y el plato)
const SHOTS = [
  { a: { yaw: 0.1, pitch: 0.66, dist: 19, fov: 30 }, b: { yaw: 0.42, pitch: 0.56, dist: 15.5, fov: 30 }, dur: 11, cut: false },
  { a: { yaw: 2.55, pitch: 0.17, dist: 11, fov: 26 }, b: { yaw: 2.15, pitch: 0.23, dist: 9.5, fov: 26 }, dur: 8, cut: true },
  { a: { yaw: -1.2, pitch: 1.2, dist: 17, fov: 28 }, b: { yaw: -0.75, pitch: 1.04, dist: 15, fov: 28 }, dur: 9, cut: true },
  { a: { yaw: 0.95, pitch: 0.34, dist: 13, fov: 24, off: [1.4, 0, 0.7] }, b: { yaw: 1.45, pitch: 0.4, dist: 11, fov: 24, off: [2.2, 0, 1.1] }, dur: 9, cut: false },
  { a: { yaw: -2.6, pitch: 0.42, dist: 12, fov: 26, off: [-0.6, 0, 0] }, b: { yaw: -2.25, pitch: 0.5, dist: 13.5, fov: 28 }, dur: 9, cut: true },
];

// bridge: ref compartido con Mesa.jsx → { state, shot, onPickGame, onPickAnswer, onPoke, onMoveMe, onOnoma }
export default function NachoTable({ pieces, archive, bridge }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const labelRefs = useRef({});
  const transition = useCroquetaTransition();
  const transitionRef = useRef(transition);
  transitionRef.current = transition;
  const [failed, setFailed] = useState(false);
  const [cine, setCine] = useState(true);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    import('three').then((THREE) => {
      if (disposed) return;
      try {
        cleanup = setup(THREE);
      } catch (e) {
        console.error('[NachoTable] WebGL no disponible, uso el bol 2D', e);
        setFailed(true);
      }
    }).catch(() => setFailed(true));
    return () => { disposed = true; cleanup(); };

    function setup(THREE) {
      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      const reduced = prefersReducedMotion();
      const mobile = window.innerWidth < 640 || matchMedia('(pointer: coarse)').matches;
      const rnd = TX.rng(12345);

      // --- Render -------------------------------------------------------------
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      const maxAniso = renderer.capabilities.getMaxAnisotropy();

      const scene = new THREE.Scene();
      const FOG = new THREE.Color('#150b05');
      scene.background = FOG;
      scene.fog = new THREE.Fog(FOG, 20, 46);
      const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 140);

      scene.add(new THREE.HemisphereLight('#ffe0bd', '#2b160a', 0.75));
      const key = new THREE.DirectionalLight('#ffd6a4', 2.9);
      key.position.set(-7, 14, 6);
      key.castShadow = true;
      key.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
      Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40 });
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.03;
      key.shadow.radius = 4;
      scene.add(key);
      const rim = new THREE.DirectionalLight('#a9c0ff', 0.6);
      rim.position.set(9, 6, -11);
      scene.add(rim);
      // charco de luz cálida sobre la mesa (lámpara)
      const lamp = new THREE.PointLight('#ffad5e', 40, 26, 1.8);
      lamp.position.set(1.5, 8, 2);
      scene.add(lamp);

      const canvasTex = (c, { srgb = true, repeat = false } = {}) => {
        const t = new THREE.CanvasTexture(c);
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = maxAniso;
        t.flipY = false;
        if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
        return t;
      };

      // --- Mesa -----------------------------------------------------------------
      const woodCanvas = TX.makeWoodCanvas(mobile ? 1024 : 2048);
      const woodTex = canvasTex(woodCanvas);
      // la mesa: tablero a cierta altura del suelo (de él se pueden caer las cosas)
      const TBL = { x0: -8.5, x1: 8.5, z0: -5, z1: 11 };
      TBL.inside = (x, z, m = 0) => x > TBL.x0 + m && x < TBL.x1 - m && z > TBL.z0 + m && z < TBL.z1 - m;
      const TW = TBL.x1 - TBL.x0, TD = TBL.z1 - TBL.z0, TCX = (TBL.x0 + TBL.x1) / 2, TCZ = (TBL.z0 + TBL.z1) / 2;
      const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.58, metalness: 0 });
      const table = new THREE.Mesh(tableGeometry(THREE, 1), woodMat);
      table.scale.set(TW, 1, TD);
      table.position.set(TCX, 0, TCZ);
      table.receiveShadow = true;
      scene.add(table);
      const sideWood = new THREE.MeshStandardMaterial({ color: '#6b3f22', roughness: 0.6 });
      const slab = new THREE.Mesh(new THREE.BoxGeometry(TW, 0.7, TD), sideWood);
      slab.position.set(TCX, -0.351, TCZ);
      slab.castShadow = true; slab.receiveShadow = true;
      scene.add(slab);
      const FLOOR = -7;
      for (const [lx, lz] of [[TBL.x0 + 0.9, TBL.z0 + 0.9], [TBL.x1 - 0.9, TBL.z0 + 0.9], [TBL.x0 + 0.9, TBL.z1 - 0.9], [TBL.x1 - 0.9, TBL.z1 - 0.9]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.75, -FLOOR - 0.7, 0.75), sideWood);
        leg.position.set(lx, (FLOOR - 0.7) / 2, lz);
        leg.castShadow = true;
        scene.add(leg);
      }
      // --- Mantel de cuadros (se coge por el borde y se puede arrancar) ----------------
      const CLOTH = 15;
      const clothCanvas = document.createElement('canvas');
      clothCanvas.width = clothCanvas.height = mobile ? 768 : 1024;
      {
        const g = clothCanvas.getContext('2d'), S = clothCanvas.width, n = 18, s = S / n;
        g.fillStyle = '#f4efe6'; g.fillRect(0, 0, S, S);
        g.fillStyle = 'rgba(196,30,36,0.62)';
        for (let i = 0; i < n; i++) { g.fillRect(i * s, 0, s / 2, S); g.fillRect(0, i * s, S, s / 2); }
        const r = TX.rng(77);
        for (let i = 0; i < 9000; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(80,20,10,0.06)'; g.fillRect(r() * S, r() * S, 2, 1); } // trama
        g.strokeStyle = 'rgba(150,20,25,0.9)'; g.lineWidth = S * 0.012; g.strokeRect(S * 0.006, S * 0.006, S * 0.988, S * 0.988); // dobladillo
      }
      const clothTex = new THREE.CanvasTexture(clothCanvas);
      clothTex.colorSpace = THREE.SRGBColorSpace; clothTex.flipY = false; clothTex.generateMipmaps = false; clothTex.minFilter = THREE.LinearFilter;
      // tela física que cubre todo el tablero y cuelga por los bordes
      const clothSim = createCloth(THREE, { table: TBL, floorY: FLOOR, texture: clothTex });
      const clothMesh = clothSim.mesh;
      scene.add(clothMesh);
      const cloth = { burnT: 0, lastBurn: null, ppu: 0 };
      cloth.ppu = clothCanvas.width / Math.max(...clothSim.size); // px de textura por unidad
      const onCloth = (x, z) => !!clothSim.uvAt(x, z);
      let clothDirty = false, lastClothUp = 0;
      const clothPx = (x, z) => { const uvp = clothSim.uvAt(x, z); return uvp ? [uvp[0] * clothCanvas.width, uvp[1] * clothCanvas.height] : null; };
      const clothNearEdge = (rc) => !!rc.intersectObject(clothMesh, false)[0];
      const burnCloth = (x, z) => {
        const S = clothCanvas.width, k = cloth.ppu;
        const pp = clothPx(x, z);
        if (!pp) return;
        const [px, py] = pp;
        void S;
        const g = clothCanvas.getContext('2d');
        const gr = g.createRadialGradient(px, py, 0, px, py, 0.32 * k);
        gr.addColorStop(0, 'rgba(10,5,2,1)'); gr.addColorStop(0.35, 'rgba(25,12,5,0.95)'); gr.addColorStop(0.6, 'rgba(70,35,15,0.6)'); gr.addColorStop(1, 'rgba(120,70,30,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(px, py, 0.32 * k, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#5a3a22'; g.beginPath(); g.arc(px, py, 0.06 * k, 0, Math.PI * 2); g.fill(); // el agujerito (se ve la madera)
        clothDirty = true;
      };

      // Manchas en una capa aparte (pequeña, transparente y sin mipmaps): subirla
      // es barato; la madera grande no se vuelve a tocar nunca
      const stainCanvas = document.createElement('canvas');
      stainCanvas.width = stainCanvas.height = mobile ? 512 : 1024;
      const stainTex = new THREE.CanvasTexture(stainCanvas);
      stainTex.colorSpace = THREE.SRGBColorSpace;
      stainTex.flipY = false;
      stainTex.generateMipmaps = false;
      stainTex.minFilter = THREE.LinearFilter;
      const stainMesh = new THREE.Mesh(tableGeometry(THREE, TABLE), new THREE.MeshStandardMaterial({
        map: stainTex, transparent: true, roughness: 0.28, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      }));
      stainMesh.position.y = 0.004;
      stainMesh.receiveShadow = true;
      scene.add(stainMesh);
      // el suelo (baldosas de barro oscuras)
      const floorTex = (() => {
        const c = document.createElement('canvas'); c.width = c.height = 256;
        const g = c.getContext('2d');
        g.fillStyle = '#4a2a1a'; g.fillRect(0, 0, 256, 256);
        g.strokeStyle = '#26140b'; g.lineWidth = 6;
        for (let i = 0; i <= 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30);
        return t;
      })();
      const floor = new THREE.Mesh(tableGeometry(THREE, 140), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9 }));
      floor.position.y = FLOOR;
      floor.receiveShadow = true;
      scene.add(floor);

      // --- Bol ------------------------------------------------------------------
      const bowlGroup = new THREE.Group();
      scene.add(bowlGroup);
      const bowlMesh = new THREE.Mesh(bowlGeometry(THREE), new THREE.MeshStandardMaterial({
        map: canvasTex(TX.makeBowlCanvas(1024, 512, BOWL_BANDS)), roughness: 0.32, metalness: 0, side: THREE.DoubleSide,
      }));
      bowlMesh.castShadow = true;
      bowlMesh.receiveShadow = true;
      bowlGroup.add(bowlMesh);
      const dipsCanvas = TX.makeDipsCanvas(mobile ? 768 : 1024, BOWL.DIP_R);
      const dipsTex = canvasTex(dipsCanvas);
      dipsTex.generateMipmaps = false; // se resube al mojar: sin regenerar mipmaps
      dipsTex.minFilter = THREE.LinearFilter;
      const dipsMesh = new THREE.Mesh(domeGeometry(THREE), new THREE.MeshStandardMaterial({ map: dipsTex, roughness: 0.38, metalness: 0 }));
      dipsMesh.receiveShadow = true;
      bowlGroup.add(dipsMesh);

      // --- Plato ----------------------------------------------------------------
      const plateGroup = new THREE.Group();
      scene.add(plateGroup);
      const plateMesh = new THREE.Mesh(plateGeometry(THREE), new THREE.MeshStandardMaterial({
        map: canvasTex(TX.makePlateCanvas(512, 256, PLATE_RIM_V)), roughness: 0.22, metalness: 0, side: THREE.DoubleSide,
      }));
      plateMesh.castShadow = true;
      plateMesh.receiveShadow = true;
      plateGroup.add(plateMesh);

      // --- Cuerpos sobre la mesa (dinámica plana) ----------------------------------
      // foot/rimH: para calcular cuánto se eleva al inclinarse (apoya en el pie y luego en el borde)
      const mkBody = (group, m, r, x, z, kind, { tilts = false, foot = 0, rimH = 0 } = {}) => ({
        group, kind, m, r, I: m * r * r * 0.5, p: [x, z], v: [0, 0], pv: [0, 0], yaw: 0, w: 0, tilt: 0, tiltV: 0, axis: [1, 0], tilts, foot, rimH,
      });
      const bowl = mkBody(bowlGroup, 6, BOWL.OUT_R, 0, 0, 'bowl', { tilts: true, foot: BOWL.FOOT_R, rimH: BOWL.RIM_Y + 0.05 });
      const plate = mkBody(plateGroup, 2.4, PLATE.R, 5.7, 2.9, 'plate', { tilts: true, foot: 1.4, rimH: 0.34 });
      plate.yaw = 0.4;
      const bodies = [bowl, plate];
      const applyBody = (b) => {
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.yaw);
        if (b.tilt > 1e-4) {
          const ax = new THREE.Vector3(-b.axis[1], 0, b.axis[0]).normalize();
          q.premultiply(new THREE.Quaternion().setFromAxisAngle(ax, b.tilt));
        }
        // el porro apoyado en el cenicero: la boquilla, más alta, sobre el borde
        if (b.kind === 'joint' && (b.baseY || 0) > 0.2) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.14));
        b.group.quaternion.copy(q);
        const lift = Math.max(0, b.foot * Math.sin(b.tilt), b.r * Math.sin(b.tilt) - b.rimH * Math.cos(b.tilt));
        b.group.position.set(b.p[0], (b.baseY || 0) + lift + (b.fall || 0), b.p[1]);
        b.group.updateMatrixWorld(true);
      };

      // --- Cenicero de cristal con porro, y las cajas de los juegos -----------------
      const ashGroup = new THREE.Group();
      scene.add(ashGroup);
      // cristal: sin escribir profundidad (si no, parpadea contra la ceniza del fondo)
      const glass = new THREE.MeshPhysicalMaterial({ color: '#d6edf2', transparent: true, opacity: 0.38, roughness: 0.08, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.1, side: THREE.FrontSide, depthWrite: false });
      const ashMesh = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.95, 0], [1.06, 0.05], [1.1, 0.28], [1.02, 0.33], [0.86, 0.31], [0.76, 0.13], [0, 0.13]].map(([r, y]) => new THREE.Vector2(r, y)), 40), glass);
      ashMesh.castShadow = true;
      ashGroup.add(ashMesh);
      const ash = new THREE.Mesh(new THREE.CircleGeometry(0.62, 24), new THREE.MeshStandardMaterial({ color: '#5f5953', roughness: 1 }));
      ash.rotation.x = -Math.PI / 2; ash.position.y = 0.16;
      ash.renderOrder = -1;
      ashGroup.add(ash);
      const ashtray = mkBody(ashGroup, 1.4, 1.12, 5.4, 7.6, 'ashtray');
      bodies.push(ashtray);
      const jointGroup = new THREE.Group();
      scene.add(jointGroup);
      // papel marrón de bambú (sin blanquear, con fibras) y filtro ancho de carbón activo
      const bambooTex = (() => {
        const c = document.createElement('canvas'); c.width = 256; c.height = 64;
        const g = c.getContext('2d');
        g.fillStyle = '#9a7650'; g.fillRect(0, 0, 256, 64);
        const r = TX.rng(31);
        for (let i = 0; i < 260; i++) {
          g.strokeStyle = r() > 0.5 ? `rgba(70,45,22,${0.15 + r() * 0.25})` : `rgba(200,170,125,${0.12 + r() * 0.2})`;
          g.lineWidth = 0.5 + r();
          const x = r() * 256, y = r() * 64;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6 + r() * 18, y + (r() - 0.5) * 3); g.stroke();
        }
        g.fillStyle = 'rgba(60,38,18,0.35)'; g.fillRect(0, 30, 256, 2); // pestaña engomada
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
        return t;
      })();
      const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.95, 18, 1, true), new THREE.MeshStandardMaterial({ map: bambooTex, roughness: 0.9, side: THREE.DoubleSide }));
      paper.rotation.z = Math.PI / 2;
      // filtro de carbón activo: tubo ancho blanco con tapa cerámica perforada
      const filterTip = new THREE.Group();
      const fTube = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.26, 18), new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.7 }));
      fTube.rotation.z = Math.PI / 2;
      const capTex = (() => {
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const g = c.getContext('2d');
        g.fillStyle = '#e9e4da'; g.beginPath(); g.arc(32, 32, 32, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#2b2622';
        for (let ring = 0; ring < 3; ring++) for (let k = 0; k < [1, 6, 12][ring]; k++) { const a = (k / [1, 6, 12][ring]) * Math.PI * 2; const rr = [0, 11, 22][ring]; g.beginPath(); g.arc(32 + Math.cos(a) * rr, 32 + Math.sin(a) * rr, 2.6, 0, Math.PI * 2); g.fill(); }
        return new THREE.CanvasTexture(c);
      })();
      const cap = new THREE.Mesh(new THREE.CircleGeometry(0.071, 18), new THREE.MeshStandardMaterial({ map: capTex, roughness: 0.6 }));
      cap.rotation.y = -Math.PI / 2; cap.position.x = -0.131;
      filterTip.add(fTube, cap);
      filterTip.position.x = -0.6;
      const emberMat = new THREE.MeshStandardMaterial({ color: '#2a1408', emissive: '#ff4a12', emissiveIntensity: 1.6, roughness: 1 });
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), emberMat);
      ember.position.x = 0.48; ember.scale.set(0.6, 1, 1);
      const emberLight = new THREE.PointLight('#ff6a2a', 1.2, 2.5, 2);
      emberLight.position.x = 0.55;
      [paper, filterTip, ember].forEach(m => { m.castShadow = true; jointGroup.add(m); });
      fTube.castShadow = true;
      jointGroup.add(emberLight);
      const joint = mkBody(jointGroup, 0.12, 0.5, 5.5, 7.6, 'joint');
      bodies.push(joint);
      // humo: sprites reciclados
      const smokeTex = (() => {
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const g = c.getContext('2d');
        const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(235,235,235,0.55)'); gr.addColorStop(1, 'rgba(235,235,235,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(c);
      })();
      const smoke = Array.from({ length: 22 }, () => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 }));
        s.visible = false;
        scene.add(s);
        return { s, life: 0, v: V0() };
      });
      function V0() { return new THREE.Vector3(); }
      let smokeT = 0, smokeIdx = 0, puffT = 0;
      const emitSmoke = (w, burst = false) => {
        const p = smoke[smokeIdx++ % smoke.length];
        p.s.position.copy(w);
        p.life = burst ? 2.6 : 2.2;
        p.max = p.life;
        p.v.set((Math.random() - 0.5) * 0.15, burst ? 0.5 : 0.35, (Math.random() - 0.5) * 0.15);
        p.s.visible = true;
        p.burst = burst;
      };
      const puff = (from) => {
        puffT = 1.4;
        const w = from || ember.getWorldPosition(new THREE.Vector3());
        for (let i = 0; i < 5; i++) setTimeout(() => emitSmoke(w.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.1 * i, 0)), true), i * 120);
      };
      const stepSmoke = (dt) => {
        smokeT -= dt;
        puffT = Math.max(0, puffT - dt);
        const glow = (1.2 + Math.sin(performance.now() / 160) * 0.25 + puffT * 2.2 + (jointPuffing ? 2.5 : 0)) * (ember.visible ? 1 : 0);
        emberMat.emissiveIntensity = glow;
        emberLight.intensity = 0.6 + glow * 0.4;
        if (smokeT <= 0 && ember.visible) { smokeT = puffT > 0 ? 0.1 : 0.28; emitSmoke(ember.getWorldPosition(new THREE.Vector3())); }
        for (const p of smoke) {
          if (!p.s.visible) continue;
          p.life -= dt;
          if (p.life <= 0) { p.s.visible = false; continue; }
          const k = 1 - p.life / p.max;
          p.s.position.addScaledVector(p.v, dt);
          p.v.x += Math.sin(performance.now() / 700 + p.s.position.y * 3) * 0.04 * dt;
          const sc = (p.burst ? 0.35 : 0.18) + k * (p.burst ? 1.2 : 0.7);
          p.s.scale.set(sc, sc, sc);
          p.s.material.opacity = Math.sin(k * Math.PI) * (p.burst ? 0.55 : 0.35);
        }
      };

      // --- El porro se consume, se sujeta y se deja con la boquilla por fuera ------------
      let jointLen = 1, jointHolder = null, jointPuffing = false, jointOutT = 0;
      const setJointLen = (l) => {
        paper.scale.y = l;
        paper.position.x = -0.47 + 0.475 * l;
        ember.position.x = -0.47 + 0.95 * l + 0.01;
        emberLight.position.x = ember.position.x + 0.05;
      };
      // apoyado en el cenicero: la boquilla sale por el borde hacia fuera
      const restJoint = () => {
        const out = new THREE.Vector3(joint.p[0] - ashtray.p[0], 0, joint.p[1] - ashtray.p[1]);
        if (out.lengthSq() < 1e-3) out.set(1, 0, 0);
        out.normalize();
        joint.p[0] = ashtray.p[0] + out.x * 0.55;
        joint.p[1] = ashtray.p[1] + out.z * 0.55;
        joint.yaw = Math.atan2(out.z, -out.x);
        joint.v = [0, 0]; joint.w = 0;
      };
      restJoint();
      const stepJoint = (dt) => {
        if (jointLen > 0.32) {
          jointLen -= dt * (jointPuffing ? 0.03 : 0.0025); // se consume solo, y más rápido al fumar
          setJointLen(jointLen);
        } else {
          ember.visible = false; emberLight.intensity = 0;
          jointOutT += dt;
          if (jointOutT > 25) { jointOutT = 0; jointLen = 1; ember.visible = true; setJointLen(1); }
        }
        // el porro encendido olvidado sobre el mantel lo quema (cerco negro y agujerito)
        if (!jointHolder && ember.visible && (joint.baseY || 0) < 0.2) {
          const e = ember.getWorldPosition(new THREE.Vector3());
          if (onCloth(e.x, e.z)) {
            cloth.burnT += dt;
            if (cloth.burnT > 1.4 && (!cloth.lastBurn || Math.hypot(e.x - cloth.lastBurn[0], e.z - cloth.lastBurn[1]) > 0.35)) {
              burnCloth(e.x, e.z);
              cloth.lastBurn = [e.x, e.z];
              puffT = 1.2; // arde un poquito
              cloth.burnT = 0;
            }
          }
        } else cloth.burnT = 0;
        if (jointHolder) {
          const p = jointHolder();
          jointGroup.position.copy(p.pos);
          jointGroup.quaternion.copy(p.quat);
          joint.p[0] = p.pos.x; joint.p[1] = p.pos.z;
        }
      };

      // cajas de los juegos (están en la mesa desde el principio)
      const boxTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t; };
      const mkBox = (dims, faces, x, z, yaw) => {
        const [w, h, d] = dims;
        const group = new THREE.Group();
        const side = new THREE.MeshStandardMaterial({ map: faces.side, roughness: 0.55 });
        const top = new THREE.MeshStandardMaterial({ map: faces.top, roughness: 0.45 });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, top, side, side, side]);
        mesh.position.y = h / 2;
        mesh.castShadow = true; mesh.receiveShadow = true;
        group.add(mesh);
        scene.add(group);
        const b = mkBody(group, 0.8, Math.hypot(w, d) * 0.45, x, z, 'box');
        b.yaw = yaw;
        b.mesh = mesh;
        b.dims = dims;
        bodies.push(b);
        return b;
      };
      const culoBox = mkBox([1.15, 0.36, 1.7], {
        top: boxTex(256, 380, (g, w, h) => {
          g.fillStyle = '#9e1b16'; g.fillRect(0, 0, w, h);
          g.strokeStyle = '#e8c35a'; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28);
          g.fillStyle = '#f4e7c4'; g.textAlign = 'center';
          g.font = '900 34px Georgia, serif'; g.fillText('NAIPES', w / 2, 110);
          g.font = '700 20px Georgia, serif'; g.fillText('BARAJA ESPAÑOLA', w / 2, 145);
          g.font = '900 120px Georgia, serif'; g.fillStyle = '#e8c35a'; g.fillText('♣', w / 2, 290);
          g.font = '700 16px "IBM Plex Mono", monospace'; g.fillStyle = '#f4e7c4'; g.fillText('40 CARTAS · EL CULO', w / 2, 340);
        }),
        side: boxTex(128, 64, (g, w, h) => { g.fillStyle = '#7d1310'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8c35a'; g.fillRect(0, h / 2 - 3, w, 6); }),
      }, -6.2, 2.2, 0.35);
      const cahBox = mkBox([1.9, 0.7, 1.9], {
        top: boxTex(400, 400, (g, w, h) => {
          g.fillStyle = '#0f0f0f'; g.fillRect(0, 0, w, h);
          g.fillStyle = '#ffffff'; g.font = '900 46px "Archivo", Helvetica, sans-serif'; g.textAlign = 'left';
          ['Cartas', 'contra la', 'Humanidad'].forEach((l, i) => g.fillText(l, 34, 110 + i * 54));
          g.font = '600 18px "Archivo", Helvetica, sans-serif'; g.globalAlpha = 0.7;
          g.fillText('Edición Nachitos 2026', 34, 300);
          g.fillText('Un juego para gente horrible.', 34, 330);
        }),
        side: boxTex(128, 64, (g, w, h) => { g.fillStyle = '#121212'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '800 14px sans-serif'; g.fillText('CCH', 10, 38); }),
      }, -6.6, 5.4, -0.2);
      bodies.forEach(applyBody);

      // --- Materiales de los objetos ---------------------------------------------
      const seasonTex = canvasTex(TX.makeSeasoningCanvas(512), { repeat: true });
      const grainTex = canvasTex(TX.makeGrainCanvas(256, 9, 4000), { srgb: false, repeat: true });
      const crumbTex = canvasTex(TX.makeCrumbCanvas(512), { repeat: true });
      const crumbBump = canvasTex(TX.makeGrainCanvas(256, 21, 7000), { srgb: false, repeat: true });
      // la cápsula estira la uv a lo largo: se compensa repitiendo más alrededor
      crumbBump.repeat.set(1.5, 1.5);
      const dipMats = {};
      for (const [k, d] of Object.entries(TX.DIPS)) dipMats[k] = new THREE.MeshStandardMaterial({ color: d.base, roughness: 0.3, metalness: 0 });
      const moundGeo = new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      const dropGeo = new THREE.SphereGeometry(1, 10, 8);

      // --- Objetos: nachos y croquetas ---------------------------------------------
      const items = [];
      const fillers = mobile ? 13 : 20;
      const slots = [];
      pieces.forEach((p, i) => { const s = PIECE_SLOTS[i % PIECE_SLOTS.length]; slots.push([s[0] + (rnd() - 0.5) * 0.2, s[1] + (rnd() - 0.5) * 0.2]); });
      for (let i = 0; i < fillers; i++) {
        let best = null;
        for (let t = 0; t < 30; t++) {
          const a = (i / fillers) * Math.PI * 2 + 0.35 + (rnd() - 0.5) * 0.5;
          // dos coronas y algunos en el centro: el bol bien lleno
          const r = i % 5 === 4 ? 0.5 + rnd() * 0.7 : i % 2 ? 1.35 + rnd() * 0.35 : 2.05 + rnd() * 0.3;
          const c = [Math.cos(a) * r, Math.sin(a) * r];
          const d = Math.min(9, ...slots.map(s => Math.hypot(s[0] - c[0], s[1] - c[1])));
          if (!best || d > best.d) best = { c, d };
          if (d > 0.95) break;
        }
        slots.push(best.c);
      }
      const makeNacho = (seed, size, piece, slot) => {
        const g = getNachoGeometry(seed, { ...NACHO_SEG, specks: 0 });
        // los de los juegos llevan su nombre grabado a fuego (y sin queso por encima)
        const map = piece ? canvasTex(TX.makeBurntCanvas(512, piece.title), { repeat: true }) : seasonTex;
        const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map, bumpMap: grainTex, bumpScale: 1.2, roughness: 0.6, metalness: 0, side: THREE.DoubleSide });
        const sauce = patchSauce(THREE, mat, { axis: [0, 1, 0], side: [1, 0, 0], drizzle: !piece, seed: seed % 17, mirrorBack: !!piece });
        const mesh = new THREE.Mesh(nachoGeometry(THREE, g, NACHO_SEG), mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.rotation.order = 'YXZ';
        mesh.scale.setScalar(size);
        const tip = Math.max(...g.verts.map(v => v[1]));
        const left = g.verts.reduce((a, v) => (v[0] < a[0] ? v : a));
        const right = g.verts.reduce((a, v) => (v[0] > a[0] ? v : a));
        const it = { kind: 'nacho', mesh, mat, sauce, size, tip, piece, slot, rad: 0.6 * size, seedm: rnd() * 10 };
        it.corners = [[0, tip, 0], left, right];
        mesh.userData.item = it;
        return it;
      };
      pieces.forEach((p, i) => items.push(makeNacho(p.seed, p.kind === 'game' ? 1.05 : 0.9, p, slots[i])));
      for (let i = 0; i < fillers; i++) items.push(makeNacho(101 + i * 5, 0.74 + rnd() * 0.12, null, slots[pieces.length + i]));
      const CROQ_SLOTS = [[-0.75, -0.35, 0.3], [0.7, -0.5, -0.25], [0, 0.75, 1.5]];
      if (archive) {
        for (let i = 0; i < 3; i++) {
          const mat = new THREE.MeshStandardMaterial({ map: crumbTex, bumpMap: crumbBump, bumpScale: 2.5, roughness: 0.88, metalness: 0 });
          const sauce = patchSauce(THREE, mat, { axis: [1, 0, 0], side: [0, 0, 1], seed: i * 3 });
          const mesh = new THREE.Mesh(croquetaGeometry(THREE, archive.seed + i), mat);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.rotation.order = 'YXZ';
          const it = { kind: 'croqueta', mesh, mat, sauce, size: 1, archive: true, plateSlot: CROQ_SLOTS[i], rad: 0.62, seedm: rnd() * 10 };
          it.corners = [[CROQ.LEN / 2 + CROQ.R, 0, 0], [-(CROQ.LEN / 2 + CROQ.R), 0, 0], [0, -CROQ.R, 0]];
          it.len = CROQ.LEN; it.r = CROQ.R;
          mesh.userData.item = it;
          items.push(it);
        }
      }
      items.forEach((it) => {
        it.v = new THREE.Vector3();
        it.av = [0, 0, 0];
        it.wob = { x: 0, z: 0, vx: 0, vz: 0 };
        it.coat = null;
        it.settle = 1;
        it.tv = [0, 0];
        it.globs = [];
        scene.add(it.mesh);
      });
      const nachos = items.filter(i => i.kind === 'nacho');
      const croquetas = items.filter(i => i.kind === 'croqueta');

      // --- Utilidades de coordenadas ----------------------------------------------
      const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
      const toBowl = (w) => bowlGroup.worldToLocal(w.clone());
      const toPlate = (w) => plateGroup.worldToLocal(w.clone());
      const lowestLocal = (it) => (it.kind === 'nacho' ? V(0, it.tip, 0) : V(it.len / 2 + it.r * 0.85, 0, 0));
      const lowestWorld = (it) => it.mesh.localToWorld(lowestLocal(it));
      // ¿Qué hay debajo de un punto del mundo? { where: 'dip'|'rim'|'plate'|'table', depth (bajo la superficie), localDip }
      const surfaceUnder = (w) => {
        const lb = toBowl(w);
        const rb = Math.hypot(lb.x, lb.z);
        if (rb < BOWL.DIP_R) return { where: 'dip', depth: surfaceAt(rb) - lb.y, local: lb, r: rb };
        if (rb < BOWL.OUT_R + 0.1) return { where: 'rim', depth: BOWL.RIM_Y - lb.y, local: lb, r: rb };
        const lp = toPlate(w);
        if (Math.hypot(lp.x, lp.z) < PLATE.R) return { where: 'plate', depth: PLATE.TOP - lp.y, local: lp };
        return { where: 'table', depth: -w.y };
      };

      // --- Salsa en los objetos -----------------------------------------------------
      const setCoat = (it, kind, level, axis) => {
        const d = TX.DIPS[kind];
        it.coat = { kind, level, amount: Math.max(it.coat?.amount || 0, 4) };
        it.sauce.uCoatOn.value = 1;
        it.sauce.uCoatColor.value.set(d.base);
        it.sauce.uCoatLevel.value = level;
        if (axis) it.sauce.uCoatAxis.value.set(...axis);
      };

      // --- Texturas que cambian (con límite de subidas) --------------------------------
      let woodDirty = false, dipsDirty = false, lastWoodUp = 0, lastDipsUp = 0;
      const stain = (x, z, rad, kind, opts) => {
        if (Math.abs(x) > TABLE / 2 || Math.abs(z) > TABLE / 2) return;
        // sobre el mantel, la mancha es del mantel (y viaja con él)
        if (!TBL.inside(x, z)) return;
        const cp = clothPx(x, z);
        if (cp) {
          // en coordenadas de la tela: la mancha se mueve y se dobla con el mantel
          const S = clothCanvas.width, size = S / cloth.ppu;
          TX.stainWood(clothCanvas, size, (cp[0] / S - 0.5) * size, (cp[1] / S - 0.5) * size, rad, TX.DIPS[kind]?.base || '#f1dc9e', opts);
          clothDirty = true; return;
        }
        TX.stainWood(stainCanvas, TABLE, x, z, rad, TX.DIPS[kind]?.base || '#f1dc9e', opts);
        woodDirty = true;
      };
      const dent = (lx, lz, rad, kind, strength) => {
        TX.dentDips(dipsCanvas, BOWL.DIP_R, lx, lz, rad, kind, strength);
        dipsDirty = true;
      };

      // --- Montículos de dip alrededor de lo clavado --------------------------------
      const setMound = (it, show) => {
        if (!show) { if (it.mound) it.mound.visible = false; return; }
        if (!it.mound) {
          it.mound = new THREE.Mesh(moundGeo, dipMats.queso);
          it.mound.receiveShadow = true;
          bowlGroup.add(it.mound);
        }
        it.mound.material = dipMats[it.dip] || dipMats.queso;
        it.mound.visible = true;
        it.mound.position.copy(it.I);
      };

      // --- Clavar en el bol ------------------------------------------------------------
      const freeSpot = (it, x, z) => {
        for (let k = 0; k < 6; k++) {
          let moved = false;
          for (const o of items) {
            if (o === it || o.state !== 'stuck') continue;
            const dx = x - o.I.x, dz = z - o.I.z, d = Math.hypot(dx, dz);
            const min = (o.kind === 'croqueta' || it.kind === 'croqueta' ? 0.55 : 0.42) * (it.size + o.size);
            if (d < min) { const a = d > 1e-3 ? Math.atan2(dz, dx) : rnd() * 6.28; x = o.I.x + Math.cos(a) * min; z = o.I.z + Math.sin(a) * min; moved = true; }
          }
          const r = Math.hypot(x, z), maxR = BOWL.DIP_R - 0.5;
          if (r > maxR) { x *= maxR / r; z *= maxR / r; }
          if (!moved) break;
        }
        return [x, z];
      };
      const readAngles = (it) => ({ h: it.mesh.rotation.y, t: it.mesh.rotation.x, s: it.mesh.rotation.z });
      // keep: mantener la orientación y profundidad actuales (se suelta dentro del dip)
      const stick = (it, x, z, { speed = 0, animate = true, keep = null } = {}) => {
        bowlGroup.attach(it.mesh);
        if (!keep) [x, z] = freeSpot(it, x, z);
        it.state = 'stuck';
        it.I = V(x, surfaceAt(Math.hypot(x, z)), z);
        it.dip = TX.dipAt(x, z);
        const cur = readAngles(it);
        if (it.kind === 'nacho') {
          if (keep) { it.th = cur.h; it.tt = cur.t; it.ts = cur.s; it.td = keep.depth; }
          else {
            const r = Math.hypot(x, z);
            it.th = r > 0.9 ? Math.atan2(-Math.cos(Math.atan2(z, x)), -Math.sin(Math.atan2(z, x))) + (rnd() - 0.5) * 0.5 : rnd() * 6.28;
            it.tt = -Math.PI - (0.12 + rnd() * 0.25) * (r > 0.9 ? 1 : 0.4);
            it.ts = (rnd() - 0.5) * 0.4;
            // los de los juegos, apenas clavados (destacan); el resto, hundidos
            it.td = it.piece ? 0.2 + rnd() * 0.05 : clamp(0.5 + speed * 0.012, 0.5, 0.66);
          }
        } else {
          it.th = keep ? cur.h : rnd() * 6.28;
          it.tt = (rnd() - 0.5) * 0.15;
          it.ts = (rnd() - 0.5) * 0.15;
          it.td = keep ? keep.depth : it.r * (0.4 + Math.min(0.25, speed * 0.02));
        }
        it.from = { h: wrapNear(cur.h, it.th), t: wrapNear(cur.t, it.tt), s: wrapNear(cur.s, it.ts) };
        it.fromP = it.mesh.position.clone();
        it.settle = animate ? 0 : 1;
        it.settleDur = keep ? 0.12 : 0.26;
        it.v.set(0, 0, 0);
        it.av = [0, 0, 0];
        setMound(it, true);
        updateStuck(it);
        if (animate && speed > 3) jolt(it.I, speed * 0.02);
      };
      const updateStuck = (it) => {
        const s = Math.min(1, it.settle), e = easeOutCubic(s), eb = easeOutBack(s);
        const m = it.mesh;
        m.rotation.set(lerp(it.from.t, it.tt, e) + it.wob.x, lerp(it.from.h, it.th, e), lerp(it.from.s, it.ts, e) + it.wob.z);
        const depth = it.td * Math.min(1.1, eb);
        let c;
        if (it.kind === 'nacho') {
          const up = V(0, -1, 0).applyEuler(m.rotation);
          c = it.I.clone().addScaledVector(up, (it.tip - depth) * it.size);
        } else {
          c = it.I.clone().add(V(0, it.r - depth, 0));
        }
        if (s < 1) m.position.lerpVectors(it.fromP, c, e); else m.position.copy(c);
        if (it.mound) {
          const k = Math.max(0.01, eb);
          const w = it.kind === 'nacho' ? 0.34 * it.size : 0.75;
          it.mound.scale.set(w * k, 0.13 * k, (it.kind === 'nacho' ? w : 0.5) * k);
          it.mound.rotation.y = it.kind === 'nacho' ? 0 : -m.rotation.y;
        }
      };
      // golpe en el bol: los clavados se tambalean
      const jolt = (from, k) => {
        for (const o of items) {
          if (o.state !== 'stuck') continue;
          const d = from ? Math.max(0.6, o.I.distanceTo(from)) : 1;
          o.wob.vx += (rnd() - 0.5) * k * 6 / d;
          o.wob.vz += (rnd() - 0.5) * k * 6 / d;
        }
      };

      // --- Plato y mesa -------------------------------------------------------------
      const placeOnPlate = (it, lx, lz, yaw) => {
        plateGroup.attach(it.mesh);
        it.state = 'plate';
        const m = it.mesh;
        if (it.kind === 'croqueta') { m.rotation.set(0, yaw, 0); m.position.set(lx, PLATE.TOP + it.r * 0.9, lz); }
        else { m.rotation.set(-Math.PI / 2 + (rnd() - 0.5) * 0.1, yaw, rnd() * 6.28); m.position.set(lx, PLATE.TOP + 0.12 * it.size, lz); }
      };
      const plateSpot = (it, lx, lz) => {
        for (let k = 0; k < 6; k++) {
          for (const o of items) {
            if (o === it || o.state !== 'plate') continue;
            const dx = lx - o.mesh.position.x, dz = lz - o.mesh.position.z, d = Math.hypot(dx, dz);
            if (d < 0.95) { const a = d > 1e-3 ? Math.atan2(dz, dx) : rnd() * 6.28; lx = o.mesh.position.x + Math.cos(a) * 0.95; lz = o.mesh.position.z + Math.sin(a) * 0.95; }
          }
          const r = Math.hypot(lx, lz), maxR = PLATE.R - 0.75;
          if (r > maxR) { lx *= maxR / r; lz *= maxR / r; }
        }
        return [lx, lz];
      };
      const placeOnTable = (it, vx = 0, vz = 0) => {
        scene.attach(it.mesh);
        it.state = 'table';
        it.tv = [vx, vz];
        const m = it.mesh;
        it.flatFrom = { x: m.rotation.x, z: m.rotation.z, y: m.position.y, t: 0 };
        it.flatTo = it.kind === 'nacho' ? { x: -Math.PI / 2 + (rnd() - 0.5) * 0.08, z: m.rotation.z, y: 0.1 * it.size } : { x: 0, z: 0, y: it.r * 0.9 };
        it.flatTo.x = wrapNear(it.flatTo.x, m.rotation.x);
        if (it.coat && it.coat.amount > 0) {
          stain(m.position.x, m.position.z, it.kind === 'nacho' ? 0.32 * it.size : 0.42, it.coat.kind, { smear: Math.hypot(vx, vz) > 0.5 ? [vx / Math.hypot(vx, vz), vz / Math.hypot(vx, vz), Math.min(1.4, Math.hypot(vx, vz) * 0.15)] : null });
          it.coat.amount -= 2;
        }
      };
      const launch = (it, w, wait) => {
        scene.attach(it.mesh);
        it.state = 'fly';
        it.mesh.position.copy(w);
        it.v.set(0, 0, 0);
        if (it.kind === 'nacho') it.mesh.rotation.set(-Math.PI + 0.25, rnd() * 6.28, (rnd() - 0.5) * 0.4);
        else it.mesh.rotation.set(0, rnd() * 6.28, 0);
        it.av = [(rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6];
        it.wait = wait;
        it.mesh.visible = !(wait > 0);
        setMound(it, false);
      };

      // --- Situación inicial ----------------------------------------------------------
      const ret = window.__nachoReturn;
      window.__nachoReturn = null;
      const fresh = ret && Date.now() - ret.at < 6000;
      const returning = fresh ? (ret.slug === archive?.slug ? croquetas[0] : nachos.find(n => n.piece?.slug === ret.slug)) : null;
      const intro = !reduced && !returning;
      nachos.forEach((it, i) => {
        if (intro) launch(it, V(it.slot[0], 9 + rnd(), it.slot[1]), 0.5 + i * 0.08);
        else if (it === returning) launch(it, V(it.slot[0], 12, it.slot[1]), 0.45);
        else { it.mesh.position.set(it.slot[0], 4, it.slot[1]); it.mesh.rotation.set(-Math.PI + 0.2, 0, 0); stick(it, it.slot[0], it.slot[1], { animate: false }); }
      });
      croquetas.forEach((it, i) => {
        const [sx, sz, yaw] = it.plateSlot;
        const w = plateGroup.localToWorld(V(sx, 0, sz));
        if (intro) launch(it, V(w.x, 8, w.z), 0.9 + nachos.length * 0.08 + i * 0.25);
        else if (it === returning) launch(it, V(w.x, 11, w.z), 0.45);
        else placeOnPlate(it, sx, sz, yaw);
      });

      // --- Gotas y grumos ---------------------------------------------------------------
      const drops = [];
      const spawnDrop = (w, kind, size, v = V(0, -0.5, 0)) => {
        if (drops.length > 40) return;
        const mesh = new THREE.Mesh(dropGeo, dipMats[kind] || dipMats.queso);
        mesh.castShadow = true;
        mesh.position.copy(w);
        mesh.scale.setScalar(size);
        scene.add(mesh);
        drops.push({ mesh, kind, v: v.clone(), size });
      };
      // grumo colgando de la punta un rato (se estira y cae)
      const addGlob = (it, kind, size) => {
        const mesh = new THREE.Mesh(dropGeo, dipMats[kind] || dipMats.queso);
        mesh.castShadow = true;
        scene.add(mesh);
        it.globs.push({ mesh, kind, size, t: 0, life: 0.5 + rnd() * 0.9 });
      };
      const stepGlobs = (it, dt) => {
        if (!it.globs.length) return;
        const tipW = lowestWorld(it);
        it.globs = it.globs.filter((g) => {
          g.t += dt;
          const k = g.t / g.life;
          if (k >= 1) {
            scene.remove(g.mesh);
            spawnDrop(tipW.clone().add(V(0, -g.size * 1.6, 0)), g.kind, g.size * 0.9, V(it.v.x * 0.5, -1, it.v.z * 0.5));
            return false;
          }
          // cuelga y se estira hacia abajo
          g.mesh.position.copy(tipW).add(V(0, -g.size * (0.6 + k * 1.4), 0));
          g.mesh.scale.set(g.size * (1 - k * 0.25), g.size * (1 + k * 1.3), g.size * (1 - k * 0.25));
          return true;
        });
      };
      const stepDrops = (dt) => {
        for (let i = drops.length - 1; i >= 0; i--) {
          const d = drops[i];
          d.v.y -= G * dt;
          d.mesh.position.addScaledVector(d.v, dt);
          const p = d.mesh.position;
          const su = surfaceUnder(p);
          let gone = false;
          if (su.where === 'dip' && su.depth > 0) { dent(su.local.x, su.local.z, 0.08, d.kind, 0.35); gone = true; }
          else if (su.where === 'plate' && su.depth > 0) gone = true;
          else if (su.where === 'rim' && su.depth > 0) gone = true;
          else if (p.y <= 0.02 && TBL.inside(p.x, p.z)) { stain(p.x, p.z, d.size * 1.4, d.kind, { drop: true }); gone = true; }
          if (gone || p.y < FLOOR + 0.02) { scene.remove(d.mesh); drops.splice(i, 1); }
        }
      };

      // --- Hebras de queso -------------------------------------------------------------
      const strandMat = dipMats.queso;
      const strands = []; // { it, anchor (local bol), meshes[] }
      const startStrands = (it, anchorLocal) => {
        const s = { it, anchor: anchorLocal.clone(), meshes: [], offs: [] };
        const n = 2 + Math.floor(rnd() * 2);
        for (let i = 0; i < n; i++) {
          s.offs.push([(rnd() - 0.5) * 0.3 * it.size, (rnd() - 0.5) * 0.3, 0.6 + rnd() * 0.6]);
          const mesh = new THREE.Mesh(new THREE.BufferGeometry(), strandMat);
          mesh.castShadow = true;
          scene.add(mesh);
          s.meshes.push(mesh);
        }
        strands.push(s);
      };
      const stepStrands = () => {
        for (let i = strands.length - 1; i >= 0; i--) {
          const s = strands[i];
          const tipW = lowestWorld(s.it);
          const aW = bowlGroup.localToWorld(s.anchor.clone());
          const d = tipW.distanceTo(aW);
          const maxD = 2.4;
          const gone = d > maxD || s.it.state === 'stuck' || s.it.state === 'table';
          s.meshes.forEach((mesh, k) => {
            mesh.geometry.dispose();
            if (gone) return;
            const [ox, oz, thick] = s.offs[k];
            const a = aW.clone().add(V(ox * 0.6, 0, oz * 0.6));
            const b = tipW.clone().add(V(ox * 0.3, -0.04, oz * 0.3));
            const mid = a.clone().lerp(b, 0.5).add(V(0, -0.15 * Math.sqrt(d) * thick, 0));
            const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
            const r = (0.05 * (1 - d / maxD) + 0.007) * thick;
            mesh.geometry = new THREE.TubeGeometry(curve, 14, r, 6, false);
          });
          if (gone) {
            if (d > maxD) { spawnDrop(tipW.clone().add(V(0, -0.06, 0)), 'queso', 0.05); spawnDrop(aW.clone().lerp(tipW, 0.3), 'queso', 0.04, V(0, 0, 0)); }
            s.meshes.forEach((m) => { scene.remove(m); m.geometry.dispose(); });
            strands.splice(i, 1);
          }
        }
      };

      // --- Juego en la mesa -------------------------------------------------------------
      const layer = createGameLayer({
        THREE, scene, items, bowl, bowlGroup, maxAniso,
        helpers: {
          takeItem: (it) => {
            setMound(it, false);
            if (it.state === 'stuck' && it.I) dent(it.I.x, it.I.z, 0.3 * it.size, it.dip, 1);
            scene.attach(it.mesh);
            it.state = 'char';
            it.mesh.visible = true;
            it.wait = 0;
          },
          releaseItem: (it) => {
            it.state = 'fly';
            it.v.set(0, -1, 0);
            it.av = [0, 0, 0];
            it.mesh.rotation.set(-Math.PI + 0.2, it.mesh.rotation.y, 0);
          },
          coatHead: (it, dip) => setCoat(it, dip || 'queso', it.tip - 0.55),
          ashtrayPos: () => V(ashtray.p[0], 0, ashtray.p[1]),
          jointPos: () => jointGroup.getWorldPosition(V()),
          jointWorld: () => ({ pos: jointGroup.position.clone(), quat: jointGroup.quaternion.clone() }),
          // dónde quedará el porro al dejarlo en el cenicero (boquilla hacia quien lo deja)
          jointRestPose: (from) => {
            const out = V(from.x - ashtray.p[0], 0, from.z - ashtray.p[1]);
            if (out.lengthSq() < 1e-3) out.set(1, 0, 0);
            out.normalize();
            const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.atan2(out.z, -out.x))
              .multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -0.14));
            return { pos: V(ashtray.p[0] + out.x * 0.55, ashGroup.position.y + 0.34, ashtray.p[1] + out.z * 0.55), quat: q };
          },
          // soltar algo que tenía un Dorito en las manos (la croqueta): cae a su sitio
          dropItem: (it) => { it.state = 'fly'; it.v.set(0, -0.3, 0); it.av = [0, 0, 0]; it.wait = 0; },
          // el nacho del juego, mientras juega como tu Dorito, pierde el nombre del
          // juego (lleva el tuyo grabado en el culete, como los demás jugadores)
          setBurnt: (it, plain) => {
            if (!it.piece) return;
            if (!it.gameMap) it.gameMap = it.mat.map;
            it.mat.map = plain ? seasonTex : it.gameMap;
            it.mat.needsUpdate = true;
          },
          jointLeft: () => jointLen > 0.34 && !jointHolder,
          holdJoint: (getPose) => { jointHolder = getPose; },
          releaseJoint: () => { jointHolder = null; jointPuffing = false; restJoint(); },
          jointPuff: (on) => { jointPuffing = on; },
          nearestCroqueta: (p) => nearestCroqueta(p),
          bite: (it) => bite(it),
          // sin croquetas: muerden los nachos que quedan en el bol o sorben salsa
          biteBowl: (p) => {
            let best = null;
            for (const o of items) {
              if (o.state !== 'stuck' || o.kind !== 'nacho' || o.piece) continue;
              const d = o.mesh.getWorldPosition(V()).distanceTo(p);
              if (!best || d < best.d) best = { o, d };
            }
            const [sx, sy] = screenOf(p.clone().add(V(0, 1.2, 0)));
            if (best && best.d < 2.6 && rnd() < 0.65) {
              if ((best.o.gen || 0) < 2) breakNacho(best.o); else crumble(best.o);
              bridge?.current?.onOnoma?.(sx, sy, '¡CRUNCH!');
            } else {
              const l = toBowl(p);
              const r = Math.hypot(l.x, l.z) || 1, rr = Math.min(r, BOWL.DIP_R - 0.45);
              const x = (l.x / r) * rr, z = (l.z / r) * rr;
              dent(x, z, 0.38, TX.dipAt(x, z), 1);
              bridge?.current?.onOnoma?.(sx, sy, '¡SLURP!');
            }
          },
          puff: (w) => puff(w),
          box: (type) => (type === 'cah' ? cahBox : culoBox),
          placeBody: (b, x, z, yaw) => { b.p[0] = x; b.p[1] = z; b.v = [0, 0]; b.w = 0; if (yaw !== undefined) b.yaw = yaw; },
          spawnDrop: (w, kind, size, v) => spawnDrop(w, kind, size, v),
          onoma: (w, text) => {
            const [x, y] = screenOf(w.clone().add(V(0, 2, 0)));
            bridge?.current?.onOnoma?.(x, y, text);
          },
        },
      });
      // Mesa hace volar tus cartas desde la mano (al soltar el arrastre o pulsar el botón)
      if (bridge?.current) bridge.current.throwCards = (ids, kind) => layer.throwCards(ids, kind);
      window.__dbgMesa = { bridge, layer, items }; // TEMP-DEBUG
      const narrowView = () => camera.aspect < 0.9;
      // planos de las indicaciones en la home
      const homeShot = (key) => {
        const c = V(bowl.p[0], 1.8, bowl.p[1]);
        if (key === 'bowl-dip') return { eye: c.clone().add(V(1.4, 3.6 * framing(), 4.4 * framing())), look: c.clone(), fov: 34 };
        if (key === 'bowl-rim') return { eye: c.clone().add(V(-6.5 * framing(), 1.6, 3.8 * framing())), look: c.clone().add(V(0, -0.6, 0)), fov: 32 };
        if (key === 'plate') {
          const p = V(plate.p[0], 0.4, plate.p[1]);
          return { eye: p.clone().add(V(-1.6, 3.6 * framing(), 4.6 * framing())), look: p, fov: 32 };
        }
        if (key === 'game-nachos') {
          const games = nachos.filter(n => n.piece?.kind === 'game' && n.state === 'stuck');
          if (!games.length) return null;
          const p = V();
          games.forEach((g) => { const w = new THREE.Vector3(); g.mesh.getWorldPosition(w); p.add(w); });
          p.divideScalar(games.length);
          const dir = V(p.x - bowl.p[0], 0, p.z - bowl.p[1]);
          if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
          dir.normalize();
          return { eye: p.clone().addScaledVector(dir, 4.2 * framing()).add(V(0, 2.2, 0)), look: p.clone().add(V(0, 0.2, 0)), fov: 30 };
        }
        return null;
      };
      let ovr = 0;
      let lastPose = null;

      // --- Cámara -------------------------------------------------------------------
      const cam = { yaw: SHOTS[0].a.yaw, pitch: SHOTS[0].a.pitch, dist: SHOTS[0].a.dist, fov: SHOTS[0].a.fov, off: [0, 0, 0] };
      const camState = { shot: 0, t: 0, blendFrom: null, blendT: 1, userUntil: 0, cine: true };
      const focus = V();
      const framing = () => (camera.aspect < 0.8 ? 1.75 : camera.aspect < 1.2 ? 1.3 : 1);
      const shotAt = (s, k) => {
        const e = easeInOut(k);
        const A = s.a, B = s.b;
        return {
          yaw: lerp(A.yaw, B.yaw, e), pitch: lerp(A.pitch, B.pitch, e), dist: lerp(A.dist, B.dist, e) * framing(), fov: lerp(A.fov, B.fov, e),
          off: [lerp(A.off?.[0] || 0, B.off?.[0] || 0, e), 0, lerp(A.off?.[2] || 0, B.off?.[2] || 0, e)],
        };
      };
      const userCam = () => {
        camState.userUntil = performance.now() + 8000;
        camState.cine = false;
        camReset = null;
      };
      let camReset = null;
      let lastCamKey = null;
      const stepCamera = (dt, time) => {
        // en partida la cámara es libre; solo vuelve detrás de tu Dorito al
        // entrar y cuando te toca (camKey cambia)
        const inGame = layer.active();
        const orbit = inGame ? layer.gameOrbit(narrowView()) : null;
        const camKey = inGame ? bridge?.current?.state?.camKey || 'game' : null;
        if (camKey && camKey !== lastCamKey) camReset = { from: { ...cam, off: [...cam.off] }, to: orbit, t: 0 };
        lastCamKey = camKey;
        focus.lerp(inGame ? orbit.target : V(bowl.p[0] * 0.72 + plate.p[0] * 0.28, 1.4, bowl.p[1] * 0.72 + plate.p[1] * 0.28), Math.min(1, dt * 2));
        if (camReset) {
          camReset.t = Math.min(1, camReset.t + dt / 1.4);
          const e = easeInOut(camReset.t), f = camReset.from, o = camReset.to;
          cam.yaw = lerp(f.yaw, wrapNear(o.yaw, f.yaw), e);
          cam.pitch = lerp(f.pitch, o.pitch, e);
          cam.dist = lerp(f.dist, o.dist, e);
          cam.fov = lerp(f.fov, o.fov, e);
          cam.off = [lerp(f.off[0], 0, e), 0, lerp(f.off[2], 0, e)];
          if (camReset.t >= 1) camReset = null;
        }
        const now = performance.now();
        const userActive = now < camState.userUntil || grabbed || layer.active();
        if (!reduced && !userActive) {
          if (!camState.cine) {
            camState.cine = true;
            camState.shot = (camState.shot + 1) % SHOTS.length; camState.t = 0;
            camState.blendFrom = { ...cam, off: [...cam.off] }; camState.blendT = 0;
          }
          const s = SHOTS[camState.shot];
          camState.t += dt;
          if (camState.t >= s.dur) {
            camState.shot = (camState.shot + 1) % SHOTS.length;
            camState.t = 0;
            const next = SHOTS[camState.shot];
            if (!next.cut) { camState.blendFrom = { ...cam, off: [...cam.off] }; camState.blendT = 0; } else camState.blendT = 1;
          }
          const target = shotAt(SHOTS[camState.shot], camState.t / SHOTS[camState.shot].dur);
          if (camState.blendT < 1) {
            camState.blendT = Math.min(1, camState.blendT + dt / 2.6);
            const e = easeInOut(camState.blendT), f = camState.blendFrom;
            cam.yaw = lerp(f.yaw, wrapNear(target.yaw, f.yaw), e); cam.pitch = lerp(f.pitch, target.pitch, e);
            cam.dist = lerp(f.dist, target.dist, e); cam.fov = lerp(f.fov, target.fov, e);
            cam.off = [lerp(f.off[0], target.off[0], e), 0, lerp(f.off[2], target.off[2], e)];
          } else Object.assign(cam, target);
        } else if (reduced && !userActive) {
          Object.assign(cam, { yaw: 0.3, pitch: 0.62, dist: 16 * framing(), fov: 30, off: [0, 0, 0] });
        }
        // cámara en mano (muy sutil)
        const hy = reduced ? 0 : 0.006 * Math.sin(time * 0.53) + 0.003 * Math.sin(time * 1.7);
        const hp = reduced ? 0 : 0.004 * Math.sin(time * 0.71);
        const yaw = cam.yaw + hy, pitch = clamp(cam.pitch + hp, 0.1, 1.45);
        const t = focus.clone().add(V(...cam.off));
        const eye = V(t.x + cam.dist * Math.cos(pitch) * Math.sin(yaw), t.y + cam.dist * Math.sin(pitch), t.z + cam.dist * Math.cos(pitch) * Math.cos(yaw));
        let fov = cam.fov;
        // plano impuesto: juego (detrás de tu Dorito, mirando al corro) o indicación
        const shot = bridge?.current?.shot || null;
        const pose = layer.camera(narrowView(), shot) || (shot ? homeShot(shot) : null);
        if (pose) lastPose = pose;
        ovr += ((pose ? 1 : 0) - ovr) * Math.min(1, dt * 1.5);
        if (ovr > 0.001 && lastPose) {
          const e = easeInOut(clamp(ovr, 0, 1));
          const hand = V(Math.sin(time * 0.6) * 0.05, Math.sin(time * 0.8) * 0.03, 0);
          eye.lerp(lastPose.eye.clone().add(hand), e);
          t.lerp(lastPose.look, e);
          fov = lerp(fov, lastPose.fov, e);
        }
        camera.position.copy(eye);
        if (camera.position.y < 0.6) camera.position.y = 0.6;
        camera.lookAt(t);
        if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
        const wantCine = !pose && camState.cine;
        if (wantCine !== cineShown) { cineShown = wantCine; setCine(wantCine); }
      };
      let cineShown = true;

      // --- Física ------------------------------------------------------------------
      let grabbed = null;
      const stepBodies = (dt) => {
        for (const b of bodies) {
          if (b === joint && jointHolder) continue; // lo tiene un Dorito en la mano
          b.pv = [...b.v];
          const g = grabbed?.kind === 'body' && grabbed.b === b ? grabbed : null;
          if (g && g.target) {
            const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
            const rx = g.local[0] * c + g.local[1] * s, rz = -g.local[0] * s + g.local[1] * c;
            const Fx = (g.target[0] - (b.p[0] + rx)) * 70, Fz = (g.target[1] - (b.p[1] + rz)) * 70;
            b.v[0] += (Fx / b.m) * dt; b.v[1] += (Fz / b.m) * dt;
            b.w += ((Fx * rz - Fz * rx) / b.I) * dt;
            const rl = Math.hypot(rx, rz) || 1;
            b.axis = [rx / rl, rz / rl];
          }
          const damp = Math.exp(-dt * (g ? 7 : 5));
          b.v[0] *= damp; b.v[1] *= damp; b.w *= Math.exp(-dt * 6);
          b.p[0] += b.v[0] * dt; b.p[1] += b.v[1] * dt; b.yaw += b.w * dt;
          if (b.tilts) {
            // al cogerlo se levanta del lado por el que tiras; si lo mueves fuerte
            // o lo levantas mucho (rueda), vuelca. El bol volcado se queda de lado
            const sp = Math.hypot(b.v[0], b.v[1]);
            let target;
            if (b.kind === 'bowl') target = g ? clamp(0.2 + sp * 0.07 + (g.lift || 0), 0.2, 1.05) : (b.tilt > 0.62 ? 0.84 : 0);
            else target = g ? clamp(sp * 0.06 + (g.lift || 0), 0, 0.7) : 0;
            b.tiltV += ((target - b.tilt) * 90 - b.tiltV * 9) * dt;
            b.tilt += b.tiltV * dt;
            if (b.tilt < 0) {
              if (b.tiltV < -0.5) jolt(null, Math.min(1.5, -b.tiltV * 0.5));
              b.tilt = 0; b.tiltV = -b.tiltV * 0.25;
            }
            if (b.kind === 'bowl' && b.tilt > 0.5) spillBowl(b, dt);
            if (b.kind === 'bowl' && b.tilt < 0.3) b.spilled = false;
            if (b.kind === 'plate' && b.tilt > 0.35) spillPlate(b);
          }
          // fuera del tablero: se cae al suelo (dando vueltas)
          const over = TBL.inside(b.p[0], b.p[1]);
          if (!over && !g && !(b === joint && jointHolder)) {
            b.vy = (b.vy || 0) - G * dt;
            b.fall = Math.max(FLOOR - 0.0, (b.fall || 0) + b.vy * dt);
            if (b.fall > FLOOR + 0.01) { b.yaw += b.w * dt * 2; if (b.tilts) b.tiltV += 3 * dt; }
            else { if ((b.vy || 0) < -6) jolt(null, 1); b.vy = 0; b.v[0] *= 0.6; b.v[1] *= 0.6; }
          } else if (over && b.fall) {
            // de vuelta encima de la mesa (arrastrado o lanzado)
            b.fall = 0; b.vy = 0;
          }
          const r = Math.hypot(b.p[0], b.p[1]);
          if (r > 40) { b.p[0] *= 40 / r; b.p[1] *= 40 / r; b.v[0] = b.v[1] = 0; }
        }
        // el porro descansa sobre el cenicero (y viaja con él)
        {
          const dx = joint.p[0] - ashtray.p[0], dz = joint.p[1] - ashtray.p[1];
          const near = Math.hypot(dx, dz) < 0.95;
          if (near && grabbed?.b !== joint) { joint.p[0] += ashtray.p[0] - (ashtray.lastP?.[0] ?? ashtray.p[0]); joint.p[1] += ashtray.p[1] - (ashtray.lastP?.[1] ?? ashtray.p[1]); }
          joint.baseY = near ? 0.34 : 0.075;
          ashtray.lastP = [...ashtray.p];
        }
        // choques entre cuerpos y objetos sueltos sobre la mesa
        const list = [
          ...bodies.map(b => ({ b, m: grabbed?.b === b ? b.m * 2 : b.m, r: b.r, p: b.p, v: b.v })),
          ...items.filter(i => i.state === 'table').map(i => ({ it: i, m: 0.15, r: i.rad, p: [i.mesh.position.x, i.mesh.position.z], v: i.tv })),
        ];
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            const A = list[i], B = list[j];
            if (Math.abs((A.b?.fall || 0) - (B.b?.fall || 0)) > 1) continue; // uno en la mesa y otro en el suelo
            if ((A.b === joint && B.b === ashtray) || (A.b === ashtray && B.b === joint)) continue;
            if (jointHolder && (A.b === joint || B.b === joint)) continue;
            const dx = B.p[0] - A.p[0], dz = B.p[1] - A.p[1], d = Math.hypot(dx, dz), min = A.r + B.r;
            if (d >= min || d < 1e-5) continue;
            const nx = dx / d, nz = dz / d, over = min - d;
            const ia = 1 / A.m, ib = 1 / B.m, wa = ia / (ia + ib), wb = ib / (ia + ib);
            A.p[0] -= nx * over * wa; A.p[1] -= nz * over * wa;
            B.p[0] += nx * over * wb; B.p[1] += nz * over * wb;
            const vn = (B.v[0] - A.v[0]) * nx + (B.v[1] - A.v[1]) * nz;
            if (vn < 0) {
              const jn = -(1.2) * vn / (ia + ib);
              A.v[0] -= jn * ia * nx; A.v[1] -= jn * ia * nz;
              B.v[0] += jn * ib * nx; B.v[1] += jn * ib * nz;
              if (A.b === bowl || B.b === bowl) jolt(null, Math.min(1, -vn * 0.15));
            }
          }
        }
        for (const e of list) if (e.it) { e.it.mesh.position.x = e.p[0]; e.it.mesh.position.z = e.p[1]; }
        bodies.forEach((b) => { if (!(b === joint && jointHolder)) applyBody(b); });
        // los clavados notan la aceleración del bol (inercia)
        const ax = (bowl.v[0] - bowl.pv[0]) / dt, az = (bowl.v[1] - bowl.pv[1]) / dt;
        const c = Math.cos(-bowl.yaw), s = Math.sin(-bowl.yaw);
        const lx = ax * c + az * s, lz = -ax * s + az * c;
        for (const it of items) {
          if (it.state !== 'stuck') continue;
          it.wob.vx += (lz * 0.004 - it.wob.x * 80 - it.wob.vx * 5) * dt;
          it.wob.vz += (-lx * 0.004 - it.wob.z * 80 - it.wob.vz * 5) * dt;
          it.wob.x = clamp(it.wob.x + it.wob.vx * dt, -0.5, 0.5);
          it.wob.z = clamp(it.wob.z + it.wob.vz * dt, -0.5, 0.5);
        }
      };

      // bol volcado: lo clavado sale despedido hacia el lado que cae y la salsa
      // mancha la mesa
      const spillBowl = (b, dt) => {
        const lowX = -b.axis[0], lowZ = -b.axis[1];
        if (!b.spilled && b.tilt > 0.6) {
          b.spilled = true;
          ['queso', 'guac', 'salsa', 'frijol', 'crema'].forEach((k, i) => {
            const a = (i - 2) * 0.35;
            const dx = lowX * Math.cos(a) - lowZ * Math.sin(a), dz = lowX * Math.sin(a) + lowZ * Math.cos(a);
            stain(b.p[0] + dx * (BOWL.OUT_R + 0.4 + rnd()), b.p[1] + dz * (BOWL.OUT_R + 0.4 + rnd()), 0.5 + rnd() * 0.6, k, { smear: [dx, dz, 1.2] });
          });
        }
        for (const o of items) {
          if (o.state !== 'stuck' || rnd() > dt * 4 * b.tilt) continue;
          scene.attach(o.mesh);
          setMound(o, false);
          if (!o.coat) setCoat(o, o.dip || 'queso', o.kind === 'nacho' ? o.tip - 0.5 : o.r - 0.2, o.kind === 'nacho' ? null : [0, -1, 0]);
          o.state = 'fly';
          o.v.set(lowX * (2 + rnd() * 2.5), 1 + rnd() * 2, lowZ * (2 + rnd() * 2.5));
          o.av = [(rnd() - 0.5) * 4, (rnd() - 0.5) * 3, (rnd() - 0.5) * 4];
        }
      };
      // El mantel: despacio arrastra lo que tiene encima (rozamiento); a lo bestia,
      // la inercia lo deja casi todo en su sitio (y el bol puede tambalearse o volcar)
      // El mantel es tela: lo que hay encima se mueve con ella por rozamiento
      // (despacio arrastra; a lo bestia se escurre por debajo) y sube con los pliegues
      const gripFor = (d, dt) => { const sp = d / Math.max(dt, 1e-3); return sp < 4 ? 0.92 : clamp(1 - (sp - 4) / 6, 0, 1) * 0.55; };
      const stepCloth = (dt) => {
        const weights = [];
        for (const b of bodies) if (!b.fall && !(b === joint && jointHolder) && grabbed?.b !== b) weights.push({ x: b.p[0], z: b.p[1], r: b.r * 0.6 });
        clothSim.step(dt, weights);
        for (const b of bodies) {
          if (b.fall || grabbed?.b === b || (b === joint && (jointHolder || (b.baseY || 0) > 0.2))) continue; // el porro en el cenicero va con el cenicero
          const s = clothSim.sample(b.p[0], b.p[1]);
          if (!s) { if (b.kind !== 'joint') b.baseY = 0; continue; }
          const d = Math.hypot(s.dx, s.dz), grip = gripFor(d, dt);
          b.p[0] += s.dx * grip; b.p[1] += s.dz * grip;
          if (b.kind !== 'joint') b.baseY = Math.max(0, s.y); // los pliegues lo levantan
          if (d / Math.max(dt, 1e-3) > 7 && b.tilts) { b.tiltV += 0.6 * (b.kind === 'bowl' ? 1 : 0.6); b.axis = [s.dx / (d || 1), s.dz / (d || 1)]; jolt(null, 0.5); }
        }
        for (const it of items) {
          if (it.state !== 'table') continue;
          const pp = it.mesh.position;
          const s = clothSim.sample(pp.x, pp.z);
          if (!s) continue;
          const grip = gripFor(Math.hypot(s.dx, s.dz), dt);
          pp.x += s.dx * grip; pp.z += s.dz * grip;
        }
        layer.pushAll?.((x, z) => { const s = clothSim.sample(x, z); if (!s) return null; const g = gripFor(Math.hypot(s.dx, s.dz), dt) * 0.85; return [s.dx * g, s.dz * g]; });
      };

      const spillPlate = (b) => {
        for (const o of items) {
          if (o.state !== 'plate') continue;
          scene.attach(o.mesh);
          o.state = 'fly';
          o.v.set(-b.axis[0] * (1.5 + rnd() * 2), 0.8, -b.axis[1] * (1.5 + rnd() * 2));
          o.av = [(rnd() - 0.5) * 3, 0, (rnd() - 0.5) * 3];
        }
      };

      // --- Migas -----------------------------------------------------------------------
      const CRUMBS = 600;
      const crumbMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.045), new THREE.MeshStandardMaterial({ color: '#e9a144', roughness: 0.7 }), CRUMBS);
      crumbMesh.castShadow = true;
      crumbMesh.count = 0;
      scene.add(crumbMesh);
      const crumbs = [];
      let crumbIdx = 0, crumbsMoving = false;
      const crumbM = new THREE.Matrix4(), crumbQ = new THREE.Quaternion(), crumbE = new THREE.Euler(), crumbS = new THREE.Vector3();
      const spawnCrumbs = (w, n) => {
        for (let i = 0; i < n; i++) {
          const k = crumbIdx++ % CRUMBS;
          const a = rnd() * Math.PI * 2, sp = 1 + rnd() * 2.5;
          crumbs[k] = { p: w.clone(), v: V(Math.cos(a) * sp, 1.5 + rnd() * 2.5, Math.sin(a) * sp), r: [rnd() * 6, rnd() * 6, rnd() * 6], s: 0.5 + rnd() * 1.1, rest: false };
        }
        crumbMesh.count = Math.min(CRUMBS, crumbIdx);
        crumbsMoving = true;
      };
      const stepCrumbs = (dt) => {
        if (!crumbsMoving) return;
        let moving = false;
        for (let k = 0; k < crumbMesh.count; k++) {
          const c = crumbs[k];
          if (!c) continue;
          if (!c.rest) {
            moving = true;
            c.v.y -= G * dt;
            c.p.addScaledVector(c.v, dt);
            c.r[0] += dt * 8; c.r[1] += dt * 6;
            const su = surfaceUnder(c.p);
            const floorY = su.where === 'dip' ? null : su.where === 'plate' || su.where === 'rim' ? null : TBL.inside(c.p.x, c.p.z) ? 0.02 : FLOOR + 0.02;
            if ((su.where === 'dip' || su.where === 'plate') && su.depth > 0) { c.rest = true; }
            else if (floorY !== null && c.p.y <= floorY) {
              c.p.y = floorY;
              if (Math.abs(c.v.y) > 1.5) { c.v.y *= -0.3; c.v.x *= 0.5; c.v.z *= 0.5; } else c.rest = true;
            }
          }
          crumbE.set(c.r[0], c.r[1], c.r[2]);
          crumbQ.setFromEuler(crumbE);
          crumbS.setScalar(c.s);
          crumbM.compose(c.p, crumbQ, crumbS);
          crumbMesh.setMatrixAt(k, crumbM);
        }
        crumbMesh.instanceMatrix.needsUpdate = true;
        crumbsMoving = moving;
      };

      // --- Partir un nacho en 2-3 trozos ---------------------------------------------
      const breakNacho = (it) => {
        const g0 = it.mesh.geometry;
        const pos = g0.attributes.position;
        const idx = g0.index.array;
        const n = rnd() < 0.5 ? 2 : 3;
        const off = rnd() * Math.PI * 2;
        // centro y tamaño de lo que queda (en los trozos, solo cuentan sus triángulos)
        const usedV = [...new Set(idx)];
        const bc = { x: 0, y: 0 };
        usedV.forEach((v) => { bc.x += pos.getX(v); bc.y += pos.getY(v); });
        bc.x /= usedV.length; bc.y /= usedV.length;
        const sr = Math.min(0.5, Math.sqrt(usedV.reduce((m, v) => Math.max(m, (pos.getX(v) - bc.x) ** 2 + (pos.getY(v) - bc.y) ** 2), 0)) * 0.45);
        const seeds = Array.from({ length: n }, (_, k) => { const a = off + (k / n) * Math.PI * 2; return [bc.x + Math.cos(a) * sr, bc.y + Math.sin(a) * sr]; });
        const regionOf = (x, y) => {
          let best = 0, bd = Infinity;
          seeds.forEach((s, k) => { const d = (x - s[0]) ** 2 + (y - s[1]) ** 2 + Math.sin(x * 17 + y * 11) * 0.03; if (d < bd) { bd = d; best = k; } });
          return best;
        };
        const parts = seeds.map(() => []);
        for (let f = 0; f < idx.length; f += 3) {
          const a = idx[f], b = idx[f + 1], c = idx[f + 2];
          parts[regionOf((pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3, (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3)].push(a, b, c);
        }
        const wp = it.mesh.getWorldPosition(new THREE.Vector3());
        const wq = it.mesh.getWorldQuaternion(new THREE.Quaternion());
        if (it.state === 'stuck' && it.I) dent(it.I.x, it.I.z, 0.25 * it.size, it.dip, 0.8);
        setMound(it, false);
        it.mesh.parent?.remove(it.mesh);
        items.splice(items.indexOf(it), 1);
        parts.forEach((tri) => {
          if (tri.length < 12) return;
          const geo = g0.clone();
          geo.setIndex(tri);
          // centro de la parte (para que gire sobre sí misma)
          const used = [...new Set(tri)];
          const c = V();
          used.forEach(v => c.add(V(pos.getX(v), pos.getY(v), pos.getZ(v))));
          c.divideScalar(used.length);
          geo.translate(-c.x, -c.y, -c.z);
          geo.computeBoundingSphere();
          const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: it.mat.map, bumpMap: grainTex, bumpScale: 1.2, roughness: 0.6, side: THREE.DoubleSide });
          const sauce = patchSauce(THREE, mat, { axis: [0, 1, 0], side: [1, 0, 0], drizzle: !it.piece, seed: rnd() * 17 });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.castShadow = true; mesh.receiveShadow = true;
          mesh.rotation.order = 'YXZ';
          mesh.scale.setScalar(it.size);
          mesh.quaternion.copy(wq);
          mesh.position.copy(wp).add(c.clone().multiplyScalar(it.size).applyQuaternion(wq));
          scene.add(mesh);
          let tip = -Infinity, left = null, right = null;
          used.forEach((v) => {
            const p = [pos.getX(v) - c.x, pos.getY(v) - c.y, pos.getZ(v) - c.z];
            if (p[1] > tip) tip = p[1];
            if (!left || p[0] < left[0]) left = p;
            if (!right || p[0] > right[0]) right = p;
          });
          const gen = (it.gen || 0) + 1;
          const fr = { kind: 'nacho', fragment: true, gen, mesh, mat, sauce, size: it.size, tip, slot: it.slot, rad: (0.32 / gen) * it.size + 0.08, seedm: rnd() * 10, corners: [[0, tip, 0], left, right] };
          mesh.userData.item = fr;
          Object.assign(fr, { v: new THREE.Vector3(), av: [0, 0, 0], wob: { x: 0, z: 0, vx: 0, vz: 0 }, coat: null, settle: 1, tv: [0, 0], globs: [], state: 'fly', wait: 0 });
          if (it.coat) setCoat(fr, it.coat.kind, it.coat.level - c.y);
          const dir = mesh.position.clone().sub(wp); dir.y = 0;
          if (dir.lengthSq() < 1e-4) dir.set(rnd() - 0.5, 0, rnd() - 0.5);
          dir.normalize();
          fr.v.set(dir.x * 1.6, 2.4, dir.z * 1.6);
          fr.av = [(rnd() - 0.5) * 5, (rnd() - 0.5) * 4, (rnd() - 0.5) * 6];
          items.push(fr);
        });
        spawnCrumbs(wp, 18);
        g0.dispose();
        if (!it.piece) it.mat.dispose();
      };
      // morder una croqueta: se acorta por un extremo; a los 3 bocados, desaparece
      // (y al rato aparece otra en el plato)
      const bite = (it) => {
        if (it.kind !== 'croqueta' || it.eaten) return;
        it.bites = (it.bites || 0) + 1;
        const m = it.mesh;
        const f = 0.7;
        const half = (it.len / 2 + it.r) * m.scale.x;
        m.scale.x *= f;
        m.position.addScaledVector(V(1, 0, 0).applyEuler(m.rotation), -half * (1 - f));
        const w = m.getWorldPosition(V());
        spawnCrumbs(w.clone().add(V(0, 0.2, 0)), 12);
        const [sx, sy] = screenOf(w.clone().add(V(0, 0.9, 0)));
        bridge?.current?.onOnoma?.(sx, sy, '¡ÑAM!');
        if (it.bites >= 3) {
          it.eaten = true;
          it.state = 'eaten';
          m.visible = false;
          setTimeout(() => {
            if (!m.parent) return;
            it.bites = 0; it.eaten = false; m.scale.set(1, 1, 1); m.visible = true;
            const [sx2, sz2, yaw] = it.plateSlot;
            placeOnPlate(it, ...plateSpot(it, sx2, sz2), yaw);
          }, 20000);
        }
      };
      const nearestCroqueta = (p) => {
        let best = null;
        for (const c of croquetas) {
          if (c.eaten || !c.mesh.visible || (c.state !== 'plate' && c.state !== 'table')) continue;
          const w = c.mesh.getWorldPosition(V());
          const d = w.distanceTo(p);
          if (!best || d < best.d) best = { d, it: c, pos: w };
        }
        return best;
      };

      // desmigar un trocito: desaparece en migas
      const crumble = (it) => {
        const wp = it.mesh.getWorldPosition(new THREE.Vector3());
        setMound(it, false);
        it.mesh.parent?.remove(it.mesh);
        items.splice(items.indexOf(it), 1);
        it.globs.forEach(g => scene.remove(g.mesh));
        spawnCrumbs(wp, 34);
        it.mesh.geometry.dispose();
        it.mat.dispose();
      };

      const landOrBounce = (it) => {
        const m = it.mesh;
        const low = it.kind === 'nacho' ? lowestWorld(it) : m.position.clone().add(V(0, -it.r, 0));
        const lb = toBowl(m.position);
        const rb = Math.hypot(lb.x, lb.z);
        // pared del bol
        if (lb.y < BOWL.RIM_Y + 0.2 && rb < BOWL.OUT_R + it.rad * 0.6 && rb > BOWL.DIP_R - 0.35) {
          const inside = rb < BOWL.RIM_R;
          const tr = inside ? BOWL.DIP_R - 0.4 : BOWL.OUT_R + it.rad * 0.6;
          const k = tr / (rb || 1);
          const nl = V(lb.x * k, lb.y, lb.z * k);
          m.position.copy(bowlGroup.localToWorld(nl));
          const n = V(bowl.p[0] - m.position.x, 0, bowl.p[1] - m.position.z).normalize().multiplyScalar(inside ? 1 : -1);
          const vn = it.v.dot(n);
          if (vn < 0) it.v.addScaledVector(n, -vn * 1.4);
          return;
        }
        const ll = toBowl(low);
        const rl = Math.hypot(ll.x, ll.z);
        if (rl < BOWL.DIP_R - 0.3 && ll.y <= surfaceAt(rl) + 0.02) { stick(it, ll.x, ll.z, { speed: it.v.length() }); return; }
        const lp = toPlate(m.position);
        if (Math.hypot(lp.x, lp.z) < PLATE.R - 0.3 && lp.y - (it.kind === 'nacho' ? 0.2 : it.r) <= PLATE.TOP) {
          const [x, z] = plateSpot(it, lp.x, lp.z);
          placeOnPlate(it, x, z, rnd() * 6.28);
          return;
        }
        // en la mesa o, si cae por fuera, en el suelo
        const onTbl = TBL.inside(m.position.x, m.position.z);
        const minY = (it.kind === 'nacho' ? 0.35 * it.size : it.r) + (onTbl ? 0 : FLOOR);
        if (m.position.y <= minY && (onTbl || m.position.y < FLOOR + 2)) {
          m.position.y = minY;
          if (it.v.y < -5) { it.v.y = -it.v.y * 0.22; it.v.x *= 0.7; it.v.z *= 0.7; return; }
          placeOnTable(it, it.v.x * 0.8, it.v.z * 0.8);
          if (!onTbl) { it.floor = true; it.flatTo.y += FLOOR; }
        }
      };

      const stepItems = (dt) => {
        for (const it of items) {
          const m = it.mesh;
          if (it.state === 'stuck') {
            if (it.settle < 1) it.settle += dt / it.settleDur;
            updateStuck(it);
          } else if (it.state === 'fly') {
            if (it.wait > 0) { it.wait -= dt; it.flyT = 0; if (it.wait <= 0) m.visible = true; continue; }
            // nada vuela para siempre (rebotes atascados en un borde, etc.)
            it.flyT = (it.flyT || 0) + dt;
            if (it.flyT > 6) {
              it.flyT = 0;
              const on = TBL.inside(m.position.x, m.position.z);
              m.position.y = on ? Math.max(m.position.y, 0.4) : FLOOR + 0.4;
              placeOnTable(it, 0, 0);
              if (!on) { it.floor = true; it.flatTo.y += FLOOR; }
              continue;
            }
            it.v.y -= G * dt;
            m.position.addScaledVector(it.v, dt);
            m.rotation.y += it.av[0] * dt; m.rotation.x += it.av[1] * dt; m.rotation.z += it.av[2] * dt;
            const r = Math.hypot(m.position.x, m.position.z);
            if (r > 40) { m.position.x *= 40 / r; m.position.z *= 40 / r; it.v.x *= -0.4; it.v.z *= -0.4; }
            // chocar con el canto de la mesa al caer por fuera
            if (m.position.y < -0.05 && TBL.inside(m.position.x, m.position.z)) {
              const dl = m.position.x - TBL.x0, dr = TBL.x1 - m.position.x, dn = m.position.z - TBL.z0, df = TBL.z1 - m.position.z, mn = Math.min(dl, dr, dn, df);
              if (mn === dl) { m.position.x = TBL.x0 - 0.05; it.v.x = -Math.abs(it.v.x) * 0.3; } else if (mn === dr) { m.position.x = TBL.x1 + 0.05; it.v.x = Math.abs(it.v.x) * 0.3; }
              else if (mn === dn) { m.position.z = TBL.z0 - 0.05; it.v.z = -Math.abs(it.v.z) * 0.3; } else { m.position.z = TBL.z1 + 0.05; it.v.z = Math.abs(it.v.z) * 0.3; }
            }
            landOrBounce(it);
          } else if (it.state === 'table') {
            // resbala fuera del borde: a caer
            if (!it.floor && !TBL.inside(m.position.x, m.position.z)) { it.state = 'fly'; it.v.set(it.tv[0], 0, it.tv[1]); it.flyT = 0; continue; }
            const sp = Math.hypot(it.tv[0], it.tv[1]);
            m.position.x += it.tv[0] * dt; m.position.z += it.tv[1] * dt;
            const f = Math.exp(-dt * 4.5);
            it.tv[0] *= f; it.tv[1] *= f;
            if (it.flatFrom && it.flatFrom.t < 1) {
              it.flatFrom.t = Math.min(1, it.flatFrom.t + dt / 0.18);
              const e = easeOutCubic(it.flatFrom.t);
              m.rotation.x = lerp(it.flatFrom.x, it.flatTo.x, e);
              m.rotation.z = lerp(it.flatFrom.z, it.flatTo.z, e);
              m.position.y = lerp(it.flatFrom.y, it.flatTo.y, e);
            }
            if (it.kind === 'croqueta' && sp > 0.05) m.rotation.z -= sp * dt / it.r * 0.6; // rueda
            // estela de salsa mientras resbala
            if (it.coat && it.coat.amount > 0 && sp > 0.8) {
              it.smearT = (it.smearT || 0) + dt;
              if (it.smearT > 0.05) {
                it.smearT = 0;
                stain(m.position.x, m.position.z, 0.12 * it.size, it.coat.kind, { drop: true });
                it.coat.amount -= 0.15;
              }
            }
          }
          // goteo de lo que lleva encima (en el aire o en la mano)
          if ((it.state === 'held' || it.state === 'fly') && it.coat && it.coat.amount > 0 && !(it.wait > 0)) {
            it.dripT = (it.dripT || 0) - dt;
            if (it.dripT <= 0) {
              it.dripT = 0.6 + rnd() * 1.4;
              if (it.globs.length < 2) { addGlob(it, it.coat.kind, 0.035 + rnd() * 0.03); it.coat.amount -= 1; }
            }
          }
          stepGlobs(it, dt);
        }
      };

      // --- Mano: coger, arrastrar, hundir, sacar ----------------------------------------
      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      let rect = canvas.getBoundingClientRect();
      const setRay = (cx, cy) => {
        ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        return raycaster.ray;
      };
      const screenOf = (w) => {
        const p = w.clone().project(camera);
        return [(p.x * 0.5 + 0.5) * rect.width, (-p.y * 0.5 + 0.5) * rect.height, p.z];
      };
      ashMesh.userData.body = ashtray;
      [paper, fTube, cap, ember].forEach(m => { m.userData.body = joint; });
      culoBox.mesh.userData.body = culoBox;
      cahBox.mesh.userData.body = cahBox;
      const bodyMeshes = [paper, fTube, cap, ember, ashMesh, culoBox.mesh, cahBox.mesh];
      const pickables = () => [...items.filter(i => i.mesh.visible && i.state !== 'char').map(i => i.mesh), ...bodyMeshes, plateMesh, bowlMesh];
      const pick = (cx, cy) => {
        const ray = setRay(cx, cy);
        void ray;
        const hits = raycaster.intersectObjects(pickables(), false);
        for (const h of hits) {
          const it = h.object.userData.item;
          if (it) return { item: it, point: h.point };
          if (h.object.userData.body) return { body: h.object.userData.body, point: h.point };
          if (h.object === plateMesh) return { body: plate, point: h.point };
          if (h.object === bowlMesh) return { body: bowl, point: h.point };
        }
        // los nachos de canto son finos: búsqueda por cercanía en pantalla
        let best = null;
        for (const it of items) {
          if (!it.mesh.visible || it.state === 'char') continue;
          const wp = new THREE.Vector3(); it.mesh.getWorldPosition(wp);
          const [sx, sy] = screenOf(wp);
          const d = Math.hypot(sx - (cx - rect.left), sy - (cy - rect.top));
          if (d < 26 && (!best || d < best.d)) best = { d, item: it, point: wp };
        }
        return best ? { item: best.item, point: best.point } : null;
      };

      // Plano vertical (frente a la cámara) que pasa por el objeto: arriba/abajo
      // en pantalla = arriba/abajo de verdad, de lado = de lado
      const holdPlane = (w) => {
        const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0;
        if (f.lengthSq() < 1e-4) f.set(0, 0, -1);
        f.normalize();
        return new THREE.Plane().setFromNormalAndCoplanarPoint(f.negate(), w);
      };

      // --- Puntero: guante blanco de dibujos animados ----------------------------------
      // Sigue al ratón por la escena, cambia de gesto (abierto, señalar, puño) y
      // permite meter el dedo en los dips (deja surco y se mancha la yema).
      const gloveOn = false; // el guante 3D queda desactivado: cursores 2D de dibujos (table3d/cursors.js)
      const glove = new THREE.Group();
      glove.rotation.order = 'YXZ';
      glove.visible = false;
      scene.add(glove);
      const gloveMat = new THREE.MeshStandardMaterial({ color: '#f8f6f1', roughness: 0.5, side: THREE.DoubleSide });
      const tipMat = new THREE.MeshStandardMaterial({ color: '#f8f6f1', roughness: 0.35 });
      const seamMat = new THREE.MeshStandardMaterial({ color: '#2c2723', roughness: 0.6 });
      const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), gloveMat);
      palm.scale.set(0.3, 0.13, 0.31);
      glove.add(palm);
      for (const x of [-0.09, 0, 0.09]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.012, 0.17), seamMat); l.position.set(x, 0.125, -0.05); glove.add(l); }
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.2, 24, 1, true), gloveMat);
      cuff.rotation.x = -Math.PI / 2; cuff.position.z = -0.36;
      const roll = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.055, 10, 26), gloveMat);
      roll.position.z = -0.47;
      glove.add(cuff, roll);
      const mkFinger = (x, len, tipM = gloveMat) => {
        const g = new THREE.Group(); g.position.set(x, 0, 0.24);
        const s1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, len * 0.45, 6, 12), gloveMat);
        s1.rotation.x = Math.PI / 2; s1.position.z = len * 0.28;
        const j = new THREE.Group(); j.position.z = len * 0.56;
        const s2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, len * 0.38, 6, 12), tipM);
        s2.rotation.x = Math.PI / 2; s2.position.z = len * 0.24;
        j.add(s2); g.add(s1, j); glove.add(g);
        return { g, j, len, cur: 0.3 };
      };
      const fingers = [mkFinger(-0.11, 0.26, tipMat), mkFinger(0.02, 0.27), mkFinger(0.14, 0.24)];
      const thumb = mkFinger(0, 0.2);
      thumb.g.position.set(-0.27, -0.02, 0.02);
      thumb.g.rotation.y = -0.9;
      glove.traverse(o => { if (o.isMesh) o.castShadow = true; });
      glove.scale.setScalar(1.3);
      const POSES = { open: [0.15, 0.2, 0.25, 0.1], point: [0, 1.6, 1.7, 1.1], ready: [0.7, 0.8, 0.9, 0.5], fist: [1.7, 1.75, 1.8, 1.3] };
      let gloveTarget = V(0, 1, 0), poseName = 'open';
      const tipOffset = () => fingers[0].j.localToWorld(V(0, 0, fingers[0].len * 0.5)).sub(glove.position);
      const stepGlove = (dt, time) => {
        if (!gloveOn || !lastPointer) { glove.visible = false; return; }
        glove.visible = true;
        canvas.style.cursor = 'none';
        const cx = rect.left + lastPointer[0], cy = rect.top + lastPointer[1];
        const ray = setRay(cx, cy);
        const g = grabbed;
        let hot = null; // punto caliente: donde queda la yema del índice
        let down = false; // dedo hacia abajo (meterlo en la salsa)
        poseName = 'open';
        if (g?.kind === 'finger' && g.point) {
          poseName = 'point'; down = true;
          hot = g.point.clone().add(V(0, -0.1, 0));
        } else if (g?.kind === 'item' && g.out) {
          poseName = 'fist';
          hot = g.it.mesh.getWorldPosition(V()).add(V(0, 0.3, 0));
        } else if (g?.kind === 'body' || g?.kind === 'char' || g?.kind === 'cloth') {
          poseName = 'fist';
          const hit = ray.intersectPlane(new THREE.Plane(V(0, 1, 0), -(g.planeY ?? 0.3)), V());
          if (hit) hot = hit.add(V(0, 0.2, 0));
        } else {
          const h = raycaster.intersectObjects([...pickables(), dipsMesh, table], false)[0];
          if (h) {
            const onThing = h.object !== table;
            poseName = h.object === dipsMesh ? 'point' : onThing ? 'ready' : 'point';
            down = h.object === dipsMesh;
            hot = h.point.clone().add(V(0, down ? 0.12 : 0.1, 0));
          }
        }
        // orientación tipo cursor: el dorso mira a la cámara y el índice apunta hacia
        // arriba en pantalla (o hacia abajo, a la salsa)
        const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
        const camUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
        const zDir = down ? V(0, -1, 0).addScaledVector(fwd, 0.45).normalize() : camUp.clone().multiplyScalar(0.9).addScaledVector(fwd, 0.35).normalize();
        const yDir = fwd.clone().negate();
        const xDir = new THREE.Vector3().crossVectors(yDir, zDir).normalize();
        yDir.crossVectors(zDir, xDir).normalize();
        const qT = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xDir, yDir, zDir));
        qT.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -0.35 + Math.sin(time * 1.7) * 0.05));
        glove.quaternion.slerp(qT, Math.min(1, dt * 14));
        if (hot) gloveTarget.copy(hot.sub(tipOffset()));
        glove.position.lerp(gloveTarget, Math.min(1, dt * 24));
        const P = POSES[poseName];
        [...fingers, thumb].forEach((fi, i) => {
          fi.cur = lerp(fi.cur, P[i], Math.min(1, dt * 14));
          fi.g.rotation.x = fi.cur * 0.85;
          fi.j.rotation.x = fi.cur;
        });
      };
      // el dedo dentro del dip: surco, empujones y salsa en la yema
      const fingerAt = (g, cx, cy) => {
        setRay(cx, cy);
        const h = raycaster.intersectObject(dipsMesh, false)[0];
        if (!h) return;
        g.point = h.point.clone();
        const l = toBowl(h.point);
        const kind = TX.dipAt(l.x, l.z);
        const now = performance.now();
        if (!g.lastDent || now - g.lastDent > 45) {
          g.lastDent = now;
          dent(l.x, l.z, 0.12, kind, 0.55);
          tipMat.color.lerp(new THREE.Color(TX.DIPS[kind].base), 0.25);
          tipMat.roughness = 0.2;
        }
        for (const o of items) {
          if (o.state !== 'stuck') continue;
          const dx = o.I.x - l.x, dz = o.I.z - l.z, d = Math.hypot(dx, dz), min = 0.3 * o.size + 0.12;
          if (d < min && d > 1e-4) {
            o.I.x += (dx / d) * (min - d) * 0.6; o.I.z += (dz / d) * (min - d) * 0.6;
            o.I.y = surfaceAt(Math.hypot(o.I.x, o.I.z));
            o.wob.vx += (dz / d) * 2; o.wob.vz -= (dx / d) * 2;
            if (o.mound) o.mound.position.copy(o.I);
          }
        }
      };

      const pointers = new Map();
      let pinch = null;

      const onDown = (e) => {
        rect = canvas.getBoundingClientRect();
        pointers.set(e.pointerId, [e.clientX, e.clientY]);
        lastPointer = [e.clientX - rect.left, e.clientY - rect.top];
        if (pointers.size === 2 && !grabbed?.out) {
          grabbed = null;
          const [a, b] = [...pointers.values()];
          pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), dist: cam.dist };
          return;
        }
        if (pointers.size > 1) return;
        canvas.setPointerCapture?.(e.pointerId);
        bridge?.current?.onUserGesture?.();
        // botón derecho: desplazar la mesa (el izquierdo la gira); sobre una carta tuya, ampliarla
        if (e.button === 2) {
          if (layer.active()) {
            setRay(e.clientX, e.clientY);
            const gh = layer.pick(raycaster);
            if (gh?.handCard) { bridge?.current?.onZoomCard?.(gh.handCard); return; }
          }
          grabbed = { kind: 'pan', last: [e.clientX, e.clientY] };
          userCam();
          return;
        }
        // en partida: personajes y cartas de la mesa primero
        if (layer.active()) {
          setRay(e.clientX, e.clientY);
          const gh = layer.pick(raycaster);
          if (gh?.handCard) { grabbed = { kind: 'card', id: gh.handCard, down: [e.clientX, e.clientY], moved: false, k: 0 }; return; }
          if (gh?.answer !== undefined && gh?.answer !== null) { bridge?.current?.onPickAnswer?.(gh.answer); return; }
          if (gh?.char) {
            grabbed = { kind: 'char', c: gh.char, down: [e.clientX, e.clientY], moved: false };
            return;
          }
        }
        const hit = pick(e.clientX, e.clientY);
        if (hit?.item) {
          const it = hit.item;
          const wp = new THREE.Vector3(); it.mesh.getWorldPosition(wp);
          const plane = holdPlane(wp);
          const ray = setRay(e.clientX, e.clientY);
          const ph = ray.intersectPlane(plane, new THREE.Vector3()) || wp.clone();
          grabbed = { kind: 'item', it, plane, off: wp.clone().sub(ph), down: [e.clientX, e.clientY], out: false, last: wp.clone(), lastT: performance.now(), vel: V(), wasIn: false };
        } else if (hit?.body) {
          const b = hit.body;
          const local = [hit.point.x - b.p[0], hit.point.z - b.p[1]];
          const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
          grabbed = { kind: 'body', b, planeY: hit.point.y, local: [local[0] * c - local[1] * s, local[0] * s + local[1] * c], target: null, down: [e.clientX, e.clientY] };
          userCam();
        } else if (raycaster.intersectObject(dipsMesh, false).length) {
          // meter el dedo en la salsa
          grabbed = { kind: 'finger' };
          fingerAt(grabbed, e.clientX, e.clientY);
        } else if (!e.shiftKey && (() => {
          // el mantel se agarra por cualquier punto (Mayús + arrastrar = girar la cámara)
          const h = raycaster.intersectObject(clothMesh, false)[0];
          if (!h) return false;
          clothSim.grab(h.point);
          grabbed = { kind: 'cloth', planeY: Math.max(0.6, h.point.y + 0.6), lift: 0.6 };
          clothSim.drag(V(h.point.x, h.point.y + 0.6, h.point.z));
          return true;
        })()) {
          userCam();
        } else {
          grabbed = { kind: 'orbit', last: [e.clientX, e.clientY] };
          userCam();
        }
      };

      let lastPointer = null;
      const onMove = (e) => {
        rect = canvas.getBoundingClientRect();
        if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY]);
        if (e.pointerType === 'mouse' || grabbed) lastPointer = [e.clientX - rect.left, e.clientY - rect.top];
        if (pinch && pointers.size >= 2) {
          const [a, b] = [...pointers.values()];
          const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          cam.dist = clamp(pinch.dist * pinch.d / Math.max(20, d), 6, 34);
          userCam();
          return;
        }
        if (!grabbed) {
          const h = pick(e.clientX, e.clientY);
          // cursor según lo que hay debajo: coger, meter el dedo, tirar del mantel o señalar
          let cur = h ? CURSORS.open : null;
          if (!cur && raycaster.intersectObject(dipsMesh, false).length) cur = CURSORS.dip;
          if (!cur && clothNearEdge(raycaster)) cur = CURSORS.pull;
          if (!cur && layer.active()) { const gh = layer.pick(raycaster); if (gh?.handCard || gh?.char) cur = CURSORS.open; else if (gh?.answer !== undefined && gh?.answer !== null) cur = CURSORS.point; }
          canvas.style.cursor = cur || CURSORS.point;
          const hv = h?.item?.piece ? h.item.piece.slug : h?.item?.archive ? 'archive' : null;
          setHover(hv);
          return;
        }
        const g = grabbed;
        if (g.kind === 'char') {
          // tu Dorito se arrastra por la mesa (los demás lo ven moverse)
          if (!g.c.isYou) return;
          if (!g.moved && Math.hypot(e.clientX - g.down[0], e.clientY - g.down[1]) < 6) return;
          g.moved = true;
          const ray = setRay(e.clientX, e.clientY);
          const pt = ray.intersectPlane(new THREE.Plane(V(0, 1, 0), 0), new THREE.Vector3());
          if (pt) {
            const off = { x: clamp(pt.x - layer.G.x, -8, 8), z: clamp(pt.z - layer.G.z, -8, 8) };
            bridge?.current?.onMoveMe?.(off);
          }
          canvas.style.cursor = CURSORS.fist;
          return;
        }
        if (g.kind === 'finger') { fingerAt(g, e.clientX, e.clientY); return; }
        if (g.kind === 'cloth') {
          // se tira del punto agarrado (un poco levantado); la tela hace el resto
          const pt = setRay(e.clientX, e.clientY).intersectPlane(new THREE.Plane(V(0, 1, 0), -g.planeY), new THREE.Vector3());
          if (pt) clothSim.drag(pt);
          canvas.style.cursor = CURSORS.pull;
          return;
        }
        if (g.kind === 'card') {
          // arrastrar la carta hacia arriba = lanzarla a la mesa
          // la carta sigue al ratón (puede salir del todo de la mano)
          const dy = g.down[1] - e.clientY, dx = e.clientX - g.down[0];
          if (Math.abs(dy) > 6 || Math.abs(dx) > 6) g.moved = true;
          g.k = dy;
          if (g.moved) layer.dragCardTo(g.id, setRay(e.clientX, e.clientY));
          canvas.style.cursor = CURSORS.fist;
          return;
        }
        if (g.kind === 'pan') {
          const dx = e.clientX - g.last[0], dy = e.clientY - g.last[1];
          g.last = [e.clientX, e.clientY];
          const k = cam.dist * 0.0018;
          const rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw); // derecha de la cámara
          const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw); // hacia delante (en la mesa)
          const ox = clamp(cam.off[0] - rx * dx * k + fx * dy * k, -11, 11);
          const oz = clamp(cam.off[2] - rz * dx * k + fz * dy * k, -11, 11);
          cam.off = [ox, 0, oz];
          userCam();
          canvas.style.cursor = CURSORS.pull;
          return;
        }
        if (g.kind === 'orbit') {
          cam.yaw -= (e.clientX - g.last[0]) * 0.006;
          cam.pitch = clamp(cam.pitch + (e.clientY - g.last[1]) * 0.004, 0.12, 1.42);
          g.last = [e.clientX, e.clientY];
          userCam();
          return;
        }
        if (g.kind === 'body') {
          const ray = setRay(e.clientX, e.clientY);
          const pt = ray.intersectPlane(new THREE.Plane(V(0, 1, 0), -g.planeY), new THREE.Vector3());
          if (pt) g.target = [pt.x, pt.z];
          canvas.style.cursor = CURSORS.fist;
          userCam();
          return;
        }
        // objeto en la mano
        const it = g.it;
        if (g.out && (e.buttons & 2)) {
          // con el botón derecho (sin soltar el izquierdo) se gira en el aire
          const [lx, ly] = g.rotLast || [e.clientX, e.clientY];
          g.rotLast = [e.clientX, e.clientY];
          it.mesh.rotation.y += (e.clientX - lx) * 0.012;
          g.tilt = clamp((g.tilt || 0) + (e.clientY - ly) * 0.012, -2.8, 2.8);
          return;
        }
        g.rotLast = null;
        if (!g.out) {
          if (Math.hypot(e.clientX - g.down[0], e.clientY - g.down[1]) < 6) return;
          g.out = true;
          userCam();
          const wasStuck = it.state === 'stuck';
          scene.attach(it.mesh);
          if (wasStuck) {
            // aún dentro del dip: la profundidad actual es la que manda.
            // Lo que estaba hundido sale con salsa
            g.wasIn = true;
            g.anchor = it.I.clone();
            g.dip = it.dip;
            setMound(it, false);
            if (it.kind === 'nacho') setCoat(it, it.dip, it.tip - it.td * 1.05);
            else setCoat(it, it.dip, it.r - it.td * 1.1, [0, -1, 0]);
          }
          it.state = 'held';
          it.wait = 0;
          it.floor = false;
        }
        g.client = [e.clientX, e.clientY];
        aimHeld(g);
        canvas.style.cursor = CURSORS.fist;
      };
      // punto al que va lo que tienes en la mano (se acerca en cada fotograma)
      const aimHeld = (g) => {
        if (!g.client) return;
        const ray = setRay(g.client[0], g.client[1]);
        let ph = ray.intersectPlane(g.plane, new THREE.Vector3());
        // por encima de cierta altura se lleva "en volandas" por un plano
        // horizontal: así llega a cualquier punto de la mesa (la rueda lo sube/baja)
        const carry = clamp(3.4 + (g.lift || 0), 0.6, 9);
        if (!ph || ph.y + g.off.y > carry) {
          const hp = ray.intersectPlane(new THREE.Plane(V(0, 1, 0), -(carry - g.off.y)), new THREE.Vector3());
          if (hp && hp.distanceTo(camera.position) < 60) ph = hp;
        }
        if (ph) g.target = ph.add(g.off);
      };

      // Mueve lo que tienes en la mano con resistencia del dip, paredes del bol,
      // fondo y mesa; recoge salsa, deja surco y al salir arrastra hebras/grumos
      const moveHeld = (g, target) => {
        const it = g.it, m = it.mesh;
        const now = performance.now();
        const dt = Math.max(0.008, (now - g.lastT) / 1000);
        const prev = m.position.clone();
        // ¿dentro de la salsa? (lo que está por debajo es lo que manda)
        const lowOff = m.position.clone().sub(lowestWorld(it));
        const lowT = target.clone().sub(lowOff);
        const su = surfaceUnder(lowT);
        // límites: fondo del bol, paredes, plato y mesa
        if (su.where === 'dip') {
          const minLocalY = BOWL.INNER_BOTTOM + 0.15 + (BOWL.DIP_R - su.r) * 0.0;
          if (su.local.y < minLocalY) target.y += minLocalY - su.local.y;
        } else if (su.where === 'rim' && su.depth > 0) {
          // contra la pared: no se atraviesa el barro
          const lb = toBowl(target);
          const rb = Math.hypot(lb.x, lb.z) || 1;
          const pr = toBowl(prev);
          const inside = Math.hypot(pr.x, pr.z) < BOWL.RIM_R;
          const k = (inside ? BOWL.DIP_R - 0.05 : BOWL.OUT_R + 0.2) / rb;
          target.copy(bowlGroup.localToWorld(V(lb.x * k, lb.y, lb.z * k)));
        } else if (su.where === 'plate' && su.depth > 0) target.y += su.depth;
        else if (su.where === 'table' && lowT.y < 0.03) target.y += 0.03 - lowT.y;
        // las esquinas tampoco atraviesan la pared: se apoya en el borde, gira
        // sobre él y sube por encima; si lo fuerzas mucho, se te escapa
        {
          const cIn = Math.hypot(...(() => { const l = toBowl(target); return [l.x, l.z]; })()) < BOWL.RIM_R;
          let pen = 0;
          for (const c of it.corners) {
            const cw = m.localToWorld(V(...c)).sub(m.position).add(target);
            const lb = toBowl(cw);
            if (lb.y > BOWL.RIM_Y + 0.05) continue;
            const r = Math.hypot(lb.x, lb.z);
            // por fuera la pared es un cono (del pie al labio)
            const wallR = BOWL.FOOT_R + (BOWL.OUT_R - BOWL.FOOT_R) * clamp(lb.y / BOWL.RIM_Y, 0, 1);
            const p = cIn ? r - (BOWL.RIM_R - 0.06) : (wallR + 0.04) - r;
            if (p > pen && p < 1.6) pen = p;
          }
          if (pen > 0) {
            const dir = V(target.x - bowl.p[0], 0, target.z - bowl.p[1]).normalize().multiplyScalar(cIn ? -1 : 1);
            target.addScaledVector(dir, pen * 0.7);
            target.y += pen * 0.9;
            g.lean = clamp((g.lean || 0) + pen * 0.6, 0, 0.9);
            if (pen > 0.95) {
              // se suelta
              grabbed = null;
              it.state = 'fly';
              it.v.set(dir.x * 1.5, 1, dir.z * 1.5);
              it.av = [(rnd() - 0.5) * 2, 2, (rnd() - 0.5) * 2];
              return;
            }
          } else if (g.lean) g.lean *= 0.9;
        }
        // viscosidad
        const visc = su.where === 'dip' && su.depth > 0 ? 0.3 : 0.75;
        m.position.lerp(target, visc);
        // orientación: cuelga y se balancea con el gesto
        const vx = (m.position.x - prev.x) / dt, vz = (m.position.z - prev.z) / dt;
        if (it.kind === 'nacho') {
          m.rotation.x = lerp(m.rotation.x, wrapNear(-Math.PI + 0.28 + (g.lean || 0) + (g.tilt || 0), m.rotation.x), 0.08);
          m.rotation.z = lerp(m.rotation.z, clamp(-(vx * Math.cos(cam.yaw) - vz * Math.sin(cam.yaw)) * 0.05, -0.7, 0.7), 0.1);
        } else {
          m.rotation.z = lerp(m.rotation.z, wrapNear(-1.15 + (g.tilt || 0), m.rotation.z), 0.06);
          m.rotation.x = lerp(m.rotation.x, clamp((vx + vz) * 0.03, -0.5, 0.5), 0.1);
        }
        g.vel.lerp(m.position.clone().sub(g.last).divideScalar(dt), 0.4);
        g.last.copy(m.position);
        g.lastT = now;
        // salsa
        const low = lowestWorld(it);
        const s2 = surfaceUnder(low);
        const inDip = s2.where === 'dip' && s2.depth > 0.01;
        if (inDip) {
          const kind = TX.dipAt(s2.local.x, s2.local.z);
          const len = it.kind === 'nacho' ? it.tip : it.len / 2 + it.r;
          const level = len - s2.depth / it.size;
          if (!it.coat || it.coat.kind !== kind || level < it.coat.level) setCoat(it, kind, Math.min(level, it.coat && it.coat.kind === kind ? it.coat.level : level), it.kind === 'nacho' ? null : [1, 0, 0]);
          it.coat.amount = Math.min(6, Math.max(it.coat.amount, 2 + s2.depth * 8));
          g.dip = kind;
          g.anchor = V(s2.local.x, surfaceAt(s2.r), s2.local.z);
          // empuja a los nachos clavados con los que tropieza
          for (const o of items) {
            if (o === it || o.state !== 'stuck') continue;
            const dx = o.I.x - s2.local.x, dz = o.I.z - s2.local.z;
            const d = Math.hypot(dx, dz), min = 0.38 * (o.size + it.size * 0.7);
            if (d < min && d > 1e-4) {
              const k = (min - d) * 0.6;
              o.I.x += (dx / d) * k; o.I.z += (dz / d) * k;
              const r = Math.hypot(o.I.x, o.I.z), maxR = BOWL.DIP_R - 0.5;
              if (r > maxR) { o.I.x *= maxR / r; o.I.z *= maxR / r; }
              o.I.y = surfaceAt(Math.hypot(o.I.x, o.I.z));
              o.wob.vx += (dz / d) * 2.5; o.wob.vz -= (dx / d) * 2.5;
              if (o.mound) o.mound.position.copy(o.I);
            }
          }
          // surco al arrastrar por la salsa
          g.trailT = (g.trailT || 0) + dt;
          if (g.trailT > 0.05 && prev.distanceTo(m.position) > 0.02) { g.trailT = 0; dent(s2.local.x, s2.local.z, 0.13 * it.size, kind, 0.45); }
        }
        if (g.wasIn && !inDip && g.anchor) {
          // ¡fuera! hueco, hebras de queso y grumos pegados
          dent(g.anchor.x, g.anchor.z, 0.26 * it.size, g.dip, 1);
          if (g.dip === 'queso' || g.dip === 'crema') startStrands(it, g.anchor);
          // y se le pegan trocitos de lo que había alrededor (jalapeño, tomate, maíz…)
          tops.stickNear(it, g.anchor, 0.5, 1 + Math.floor(rnd() * 3));
          const n = 1 + (it.coat ? Math.min(2, Math.floor(it.coat.amount / 2.5)) : 0);
          for (let i = 0; i < n; i++) addGlob(it, g.dip, 0.04 + rnd() * 0.035);
        }
        g.wasIn = inDip;
      };

      const onUp = (e) => {
        pointers.delete(e.pointerId);
        if (pinch) { if (pointers.size < 2) pinch = null; return; }
        if (e.pointerType !== 'mouse') {
          clearTimeout(pointerTimer);
          pointerTimer = setTimeout(() => { lastPointer = null; }, 1800);
        }
        const g = grabbed;
        grabbed = null;
        if (!g) return;
        canvas.style.cursor = CURSORS.point;
        if (g.kind === 'cloth') { clothSim.release(); return; }
        if (g.kind === 'body' && Math.hypot(e.clientX - g.down[0], e.clientY - g.down[1]) < 6) {
          // clic en el cenicero o el porro: en partida tu Dorito va a darle una calada
          if (g.b === ashtray || g.b === joint) { if (layer.active()) layer.smoke(); else puff(); }
          // clic en una caja: se juega a ese juego (o se cambia a él)
          if (g.b === culoBox || g.b === cahBox) bridge?.current?.onPickBox?.(g.b === cahBox ? 'cah' : 'culo');
          return;
        }
        if (g.kind === 'card') {
          // soltada arriba: se lanza (Mesa decide si vale y la hace volar desde donde esté)
          if (g.moved && g.k > 70) bridge?.current?.onPlayCards?.(g.id);
          layer.dragCardTo(g.id, null);
          if (!g.moved) bridge?.current?.onToggleCard?.(g.id);
          return;
        }
        if (g.kind === 'char') {
          // toque sin arrastrar: cosquillas
          if (!g.moved) {
            if (g.c.isYou) layer.tickle(g.c.name);
            else bridge?.current?.onPoke?.(g.c.name);
          }
          return;
        }
        if (g.kind !== 'item') return;
        const it = g.it;
        if (!g.out) {
          if (it.piece && bridge?.current?.onPickGame && it.piece.kind === 'game') bridge.current.onPickGame(it.piece);
          else if (it.piece) transitionRef.current.enter(infoFor(it), it.piece.href || `/${it.piece.slug}`);
          else if (it.archive) bite(it); // las croquetas se comen (al archivo se va por su etiqueta)
          else if (it.kind === 'nacho') {
            // cada clic lo parte más; los trocitos ya pequeños se desmigan del todo
            if ((it.gen || 0) < 3 && it.mesh.geometry.index.count > 60) breakNacho(it);
            else crumble(it);
          }
          else { it.wob.vx += 3; it.wob.vz -= 2; }
          return;
        }
        // soltado dentro de la salsa: se queda clavado tal cual
        const low = lowestWorld(it);
        const su = surfaceUnder(low);
        if (su.where === 'dip' && su.depth > 0.05) {
          stick(it, su.local.x, su.local.z, { keep: { depth: su.depth / it.size } });
          return;
        }
        // lanzado
        const sp = Math.hypot(g.vel.x, g.vel.z);
        const k = sp > 12 ? 12 / sp : 1;
        it.state = 'fly';
        it.v.set(g.vel.x * k, clamp(g.vel.y, -4, 8) + sp * k * 0.08, g.vel.z * k);
        it.av = [(rnd() - 0.5) * 2, (rnd() - 0.5) * 1.5, (rnd() - 0.5) * 2.5];
      };

      const onWheel = (e) => {
        rect = canvas.getBoundingClientRect();
        e.preventDefault();
        if (grabbed?.kind === 'item' && grabbed.out) {
          // con un nacho/croqueta en la mano: la rueda lo aleja o lo acerca (y en
          // volandas, lo sube o lo baja); con Mayús, lo gira
          if (e.shiftKey) { grabbed.it.mesh.rotation.y += e.deltaY * 0.004; return; }
          const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0;
          if (f.lengthSq() > 1e-4) grabbed.plane.translate(f.normalize().multiplyScalar(-e.deltaY * 0.01));
          grabbed.lift = clamp((grabbed.lift || 0) - e.deltaY * 0.006, -2.8, 5.6);
          aimHeld(grabbed);
          return;
        }
        if (grabbed?.kind === 'body') {
          // con el bol o el plato cogido, la rueda lo levanta más (y puede volcar)
          grabbed.lift = clamp((grabbed.lift || 0) - e.deltaY * 0.0015, 0, 0.9);
          return;
        }
        if (grabbed?.kind === 'item' && grabbed.out) {
          // con algo en la mano: la rueda lo acerca o lo aleja
          grabbed.plane.constant += e.deltaY * 0.004;
          aimHeld(grabbed);
          return;
        }
        const h = pick(e.clientX, e.clientY);
        if (h?.item && (h.item.archive || (h.item.piece && h.item.piece.kind !== 'game'))) {
          const it = h.item;
          if (wheel.it !== it) wheel = { it, acc: 0, timer: 0 };
          wheel.acc = Math.min(1, wheel.acc + Math.abs(e.deltaY) / 600);
          const info = infoFor(it);
          transitionRef.current.preview(info, wheel.acc);
          clearTimeout(wheel.timer);
          if (wheel.acc >= 1) { wheel.acc = 0; transitionRef.current.enter(info, info.href); return; }
          wheel.timer = setTimeout(() => { wheel.acc = 0; transitionRef.current.cancel(); }, 240);
          return;
        }
        cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.0012), 6, 34);
        userCam();
      };
      let wheel = { it: null, acc: 0, timer: 0 };
      let pointerTimer = 0;
      const onLeave = () => { lastPointer = null; };

      const infoFor = (it) => {
        const isCroq = it.kind === 'croqueta';
        return {
          key: isCroq ? 'archive' : it.piece.slug,
          href: isCroq ? archive.href || '/croquetas-25' : it.piece.href || `/${it.piece.slug}`,
          seed: isCroq ? archive.seed : it.piece.seed,
          shape: isCroq ? 'croqueta' : 'nacho',
          accent: isCroq ? archive.accent : it.piece.accent,
          background: isCroq ? archive.background || '#000' : HOME_BACKGROUND,
          getRect: () => {
            const r = canvas.getBoundingClientRect();
            const wp = new THREE.Vector3(); it.mesh.getWorldPosition(wp);
            const [sx, sy] = screenOf(wp);
            const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
            const [ex] = screenOf(wp.clone().addScaledVector(right, 1.2 * it.size));
            const rad = Math.abs(ex - sx);
            return { left: r.left + sx - rad, top: r.top + sy - rad, width: rad * 2, height: rad * 2 };
          },
          getOrientation: () => ({ yaw: 0, pitch: -0.42, roll: it.mesh.rotation.z }),
        };
      };

      // --- Etiquetas (aparecen al acercarte) ---------------------------------------------
      const NEAR = 40, FAR = 170;
      const placeLabels = () => {
        const placed = [];
        const list = [];
        const consider = (it, key) => {
          const el = labelRefs.current[key];
          if (!el) return;
          const wp = new THREE.Vector3(); it.mesh.getWorldPosition(wp);
          const [nx, ny, nz] = screenOf(wp);
          let vis = 0;
          if (it.mesh.visible && nz < 1) {
            if (grabbed?.it === it) vis = 1;
            else if (lastPointer) {
              const d = Math.max(0, Math.hypot(lastPointer[0] - nx, lastPointer[1] - ny) - 30);
              vis = clamp(1 - (d - NEAR) / (FAR - NEAR), 0, 1);
            }
          }
          list.push({ it, el, key, vis, wp });
        };
        // una sola etiqueta para las croquetas: la de la más cercana al puntero
        if (croquetas.length) {
          let best = null;
          for (const c of croquetas) {
            const wp = new THREE.Vector3(); c.mesh.getWorldPosition(wp);
            const [sx, sy] = screenOf(wp);
            const d = lastPointer ? Math.hypot(lastPointer[0] - sx, lastPointer[1] - sy) : 0;
            if (!best || d < best.d) best = { c, d };
          }
          consider(best.c, 'archive');
        }
        for (const L of list) {
          if (L.el._vis !== L.vis) {
            L.el._vis = L.vis;
            L.el.style.opacity = L.vis.toFixed(3);
            L.el.style.pointerEvents = L.vis > 0.4 ? 'auto' : 'none';
            L.el.style.setProperty('--near', L.vis.toFixed(3));
          }
        }
        const shown = list.filter(L => L.vis > 0).map((L) => {
          const [sx, sy] = screenOf(L.wp.clone().add(V(0, 1.15 * L.it.size, 0)));
          if (!L.el._size) L.el._size = [L.el.offsetWidth, L.el.offsetHeight];
          return { ...L, x: sx, y: sy, w: L.el._size[0], h: L.el._size[1] };
        }).sort((a, b) => b.y - a.y);
        for (const it of shown) {
          let y = it.y;
          for (let k = 0; k < 8; k++) {
            const clash = placed.find(p => Math.abs(p.x - it.x) < (p.w + it.w) / 2 + 4 && Math.abs(p.y - y) < (p.h + it.h) / 2 + 4);
            if (!clash) break;
            y = clash.y - (clash.h + it.h) / 2 - 6;
          }
          placed.push({ x: it.x, y, w: it.w, h: it.h });
          it.el.style.transform = `translate(${it.x}px, ${y}px) translate(-50%, -100%)`;
        }
      };

      // --- Bucle --------------------------------------------------------------------
      const resize = () => {
        const w = wrap.clientWidth, h = wrap.clientHeight;
        renderer.setSize(w, h, false);
        camera.aspect = w / Math.max(1, h);
        camera.updateProjectionMatrix();
        rect = canvas.getBoundingClientRect();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(wrap);

      let raf = 0;
      let last = performance.now();
      const t0 = last;
      // --- Ingredientes sueltos del bol (3D, con física) ------------------------------
      const tops = createToppings(THREE, { scene, bowlGroup, mobile, maxAniso });
      Object.assign(window.__dbgMesa, { tops, bowl }); // TEMP-DEBUG
      // dónde se posa lo que cae: plato, mantel/mesa o suelo
      const landAt = (x, y, z) => {
        const lp = toPlate(V(x, y, z));
        if (Math.hypot(lp.x, lp.z) < PLATE.R - 0.15 && lp.y > -0.3) return plateGroup.localToWorld(V(lp.x, PLATE.TOP, lp.z)).y;
        if (TBL.inside(x, z) && y > -0.3) { const s = clothSim.sample(x, z); return (s ? Math.max(0, s.y) : 0) + 0.022; }
        return FLOOR;
      };
      const stepToppings = (dt) => {
        const obstacles = [];
        for (const it of items) if (it.state === 'stuck' && it.I) obstacles.push({ x: it.I.x, z: it.I.z, r: (it.kind === 'nacho' ? 0.2 : 0.42) * it.size });
        const pushers = [];
        const g = grabbed;
        if (g?.kind === 'item' && g.out) {
          // el nacho que arrastras por la salsa los aparta (y se los lleva por delante)
          const low = lowestWorld(g.it), su = surfaceUnder(low);
          if (su.where === 'dip' && su.depth > -0.08) {
            const lv = toBowl(low.clone().add(g.vel.clone().multiplyScalar(0.1))).sub(su.local).multiplyScalar(10);
            pushers.push({ x: su.local.x, z: su.local.z, r: 0.24 * g.it.size, vx: lv.x, vz: lv.z });
          }
        }
        if (g?.kind === 'finger' && g.point) { const l = toBowl(g.point); pushers.push({ x: l.x, z: l.z, r: 0.16 }); }
        // los Doritos que salen del bol y se tiran de cabeza a su salsa
        for (const c of layer.chars.values()) {
          if (!(c.t >= 0) || !['emerge', 'hop', 'dunk', 'shake'].includes(c.phase)) continue;
          const l = toBowl(c.it.mesh.getWorldPosition(V())), r = Math.hypot(l.x, l.z);
          if (r < BOWL.DIP_R && l.y < surfaceAt(r) + 1.0) pushers.push({ x: l.x, z: l.z, r: 0.42, splash: c.phase === 'dunk' });
        }
        tops.update({
          dt, G, bowlV: bowl.v, obstacles, pushers, land: landAt,
          clothMove: (x, z) => { if (!TBL.inside(x, z)) return null; const s = clothSim.sample(x, z); return s ? [s.dx * 0.9, s.dz * 0.9] : null; },
          heldIt: g?.kind === 'item' ? g.it : null, heldVel: g?.kind === 'item' ? g.vel : null,
        });
      };

      const frame = (now) => {
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.033, (now - last) / 1000);
        last = now;
        for (let s = 0; s < 2; s++) {
          stepBodies(dt / 2);
          stepItems(dt / 2);
          stepDrops(dt / 2);
        }
        if (grabbed?.kind === 'item' && grabbed.out && grabbed.target) moveHeld(grabbed, grabbed.target.clone());
        stepStrands();
        stepCrumbs(dt);
        stepSmoke(dt);
        stepJoint(dt);
        stepCloth(dt);
        stepToppings(dt);
        if (clothDirty && now - lastClothUp > 250) { clothTex.needsUpdate = true; clothDirty = false; lastClothUp = now; }
        stepGlove(dt, (now - t0) / 1000);
        layer.update(dt, (now - t0) / 1000, bridge?.current?.state);
        stepCamera(dt, (now - t0) / 1000);
        scene.fog.near = cam.dist + 3;
        scene.fog.far = cam.dist + 32;
        if (woodDirty && now - lastWoodUp > 250) { stainTex.needsUpdate = true; woodDirty = false; lastWoodUp = now; }
        if (dipsDirty && now - lastDipsUp > 120) { dipsTex.needsUpdate = true; dipsDirty = false; lastDipsUp = now; }
        renderer.render(scene, camera);
        placeLabels();
      };
      raf = requestAnimationFrame(frame);

      canvas.addEventListener('pointerdown', onDown);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      canvas.addEventListener('wheel', onWheel, { passive: false });
      // teclas mientras sujetas algo: Q/E lo giran, R le da la vuelta
      const onKey = (e) => {
        const g = grabbed;
        if (!g || e.repeat && !/^[qe]$/i.test(e.key)) return;
        const k = e.key.toLowerCase();
        if (g.kind === 'item' && g.out) {
          if (k === 'q' || k === 'e') { g.it.mesh.rotation.y += k === 'q' ? 0.25 : -0.25; e.preventDefault(); }
          if (k === 'r') { g.tilt = ((g.tilt || 0) + Math.PI / 2 + Math.PI) % (Math.PI * 2) - Math.PI; e.preventDefault(); }
        } else if (g.kind === 'body' && (k === 'q' || k === 'e')) {
          // gira sobre el punto por donde lo tienes cogido
          g.b.yaw += k === 'q' ? 0.2 : -0.2; g.b.w = 0;
          e.preventDefault();
        }
      };
      window.addEventListener('keydown', onKey);
      document.documentElement.addEventListener('mouseleave', onLeave);
      const noMenu = (e) => e.preventDefault();
      canvas.addEventListener('contextmenu', noMenu);

      return () => {
        canvas.removeEventListener('contextmenu', noMenu);
        cancelAnimationFrame(raf);
        ro.disconnect();
        clearTimeout(wheel.timer);
        clearTimeout(pointerTimer);
        canvas.removeEventListener('pointerdown', onDown);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        canvas.removeEventListener('wheel', onWheel);
        window.removeEventListener('keydown', onKey);
        document.documentElement.removeEventListener('mouseleave', onLeave);
        scene.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
          mats.forEach((m) => { m.map?.dispose(); m.bumpMap?.dispose(); m.dispose(); });
        });
        renderer.dispose();
      };
    }
  }, [pieces, archive]);

  if (failed) {
    return (
      <>
        <NachoBowl pieces={pieces} />
        {archive && <LeftoversPlate archive={archive} />}
      </>
    );
  }

  return (
    <div ref={wrapRef} className={`ntable ${cine ? 'is-cine' : ''}`}>
      <canvas ref={canvasRef} className="ntable__canvas" aria-label="Mesa con un bol de nachos y un plato de croquetas: arrastra un nacho para mojarlo en las salsas o lanzarlo; coge el bol o el plato por el borde para moverlos; arrastra la mesa para girar la cámara" />
      <div className="ntable__bars" aria-hidden="true"><span /><span /></div>
      {/* accesible con teclado: los nachos de juego llevan el nombre grabado */}
      <nav className="ntable__a11y">
        {pieces.map(p => (
          <a key={p.slug} href={p.kind === 'game' ? '#' : p.href || `/${p.slug}`} onClick={(e) => { e.preventDefault(); if (p.kind === 'game' && bridge?.current?.onPickGame) { bridge.current.onPickGame(p); return; } transition.enter({ key: p.slug, seed: p.seed, shape: 'nacho', accent: p.accent, background: HOME_BACKGROUND }, p.href || `/${p.slug}`); }}>{p.title}</a>
        ))}
      </nav>
      {archive && (
        <a
          href={archive.href || '/croquetas-25'}
          ref={(el) => { labelRefs.current.archive = el; }}
          className={`bowl__label is-archive ${hover === 'archive' ? 'is-hover' : ''}`}
          onClick={(e) => {
            e.preventDefault();
            transition.enter({ key: 'archive', seed: archive.seed, shape: 'croqueta', accent: archive.accent, background: archive.background || '#000' }, archive.href || '/croquetas-25');
          }}
        >
          <span className="bowl__label-title">{archive.title}</span>
          <span className="bowl__label-sub">{archive.subtitle || 'Archivo 2025'}</span>
        </a>
      )}
    </div>
  );
}
