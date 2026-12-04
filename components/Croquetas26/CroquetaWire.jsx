'use client';

import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import { getShape } from './engine/shapes';
import {
  drawDimension, drawAxes, makeRotation, unitForRect, CAMERA_DISTANCE,
} from './engine/render';
import { prefersReducedMotion } from './motion';

const MAX_DPR = 2;
const CLICK_SLOP = 6; // px antes de considerar que es un arrastre
const ROTATE_SPEED = 0.0105; // rad por px
const WHEEL_RANGE = 650; // px de rueda para llegar de 0 a 1
const PINCH_COMMIT = 0.45;

/**
 * Croqueta en esquema 3D, girable 360º.
 *
 * Gestos:
 *  - Arrastrar: girar (con inercia). En táctil, el canvas usa touch-action:
 *    pan-y, así que un gesto vertical sigue haciendo scroll de la página y uno
 *    horizontal gira la croqueta (y a partir de ahí también en vertical).
 *  - Rueda / pellizco de trackpad / pellizco con dos dedos: "zoom" hacia
 *    dentro (zoomDirection='in') o hacia fuera ('out').
 *    onZoomProgress(p) durante el gesto y onZoomEnd(p, commit) al acabar.
 */
const CroquetaWire = forwardRef(function CroquetaWire({
  seed = 1,
  shape = 'nacho',
  accent = '#00ffff',
  hud = true,
  label,
  interactive = true,
  autoRotate = true,
  revealDelay = 0,
  hidden = false,
  zoomDirection = 'in',
  onZoomProgress,
  onZoomEnd,
  suppressClickRef,
  initialYaw,
  className = '',
}, ref) {
  const canvasRef = useRef(null);
  const state = useRef({
    // Los nachos empiezan casi de cara (de canto se ven como una tira fina)
    yaw: initialYaw ?? (shape === 'croqueta' ? 0.6 + (seed % 7) * 0.4 : ((seed % 5) - 2) * 0.22),
    pitch: shape === 'croqueta' ? -0.32 : -0.42,
    roll: shape === 'croqueta' ? 0.08 : 0.05,
    velYaw: 0,
    velPitch: 0,
    lastInteraction: -Infinity,
    reveal: 0,
    revealStart: null,
    visible: true,
    dirty: true,
  });
  const callbacks = useRef({});
  callbacks.current = { onZoomProgress, onZoomEnd };

  useImperativeHandle(ref, () => ({
    getOrientation: () => {
      const s = state.current;
      return { yaw: s.yaw, pitch: s.pitch, roll: s.roll };
    },
    getRect: () => canvasRef.current?.getBoundingClientRect(),
    nudge: (dYaw, dPitch = 0) => {
      state.current.velYaw += dYaw;
      state.current.velPitch += dPitch;
      state.current.lastInteraction = performance.now();
      state.current.dirty = true;
    },
  }), []);

  // Bucle de render
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const figure = getShape(shape, seed);
    const { geometry, draw } = figure;
    const restPitch = figure.initial.pitch;
    const reduced = prefersReducedMotion();
    const s = state.current;
    let raf = 0;
    let width = 0, height = 0, dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      width = Math.max(1, Math.round(rect.width * dpr));
      height = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      s.dirty = true;
    };

    const frame = (now) => {
      raf = 0;
      if (s.revealStart === null) s.revealStart = now + revealDelay;
      const t = Math.max(0, (now - s.revealStart) / (reduced ? 1 : 1100));
      const newReveal = Math.min(1, 1 - Math.pow(1 - Math.min(1, t), 3));
      if (newReveal !== s.reveal) { s.reveal = newReveal; s.dirty = true; }

      // Inercia + giro automático
      if (Math.abs(s.velYaw) > 1e-4 || Math.abs(s.velPitch) > 1e-4) {
        s.yaw += s.velYaw;
        s.pitch += s.velPitch;
        s.velYaw *= 0.93;
        s.velPitch *= 0.93;
        s.dirty = true;
      } else if (autoRotate && !reduced && !s.dragging && now - s.lastInteraction > 1800) {
        if (shape === 'nacho') {
          // Nacho: gira en su plano y se balancea, siempre mostrando la cara
          const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
          s.yaw = wrap(s.yaw);
          s.pitch = wrap(s.pitch);
          s.roll += 0.0032;
          s.yaw += (Math.sin(now / 2600 + seed) * 0.55 - s.yaw) * 0.02;
          s.pitch += (restPitch + Math.cos(now / 3300 + seed) * 0.22 - s.pitch) * 0.02;
        } else {
          s.yaw += 0.0045;
          // Volver suavemente a una inclinación "de plano"
          s.pitch += (restPitch - s.pitch) * 0.01;
        }
        s.dirty = true;
      }

      if (s.dirty) {
        s.dirty = false;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, width, height);
        const rot = makeRotation(s.yaw, s.pitch, s.roll);
        const bob = reduced ? 0 : Math.sin(now / 900 + seed) * 3 * dpr;
        const unit = unitForRect(width, height) * (hud ? 0.86 : 1);
        const cy = height / 2 + bob - (hud ? 8 * dpr : 0);
        const box = draw(ctx, geometry, {
          cx: width / 2,
          cy,
          unit,
          rotation: rot,
          dist: CAMERA_DISTANCE,
          color: accent,
          reveal: s.reveal,
          scale: dpr,
        });
        if (hud && s.reveal > 0.8) {
          ctx.globalAlpha = (s.reveal - 0.8) / 0.2;
          drawDimension(ctx, box, label ?? figure.label, accent, dpr);
          drawAxes(ctx, rot, 24 * dpr, height - 24 * dpr, accent, dpr);
          ctx.globalAlpha = 1;
        }
        // El "bob" anima aunque no haya interacción
        if (!reduced) s.dirty = true;
      }
      schedule();
    };

    const schedule = () => {
      if (raf || !s.visible || document.hidden) return;
      raf = requestAnimationFrame(frame);
    };
    s.schedule = schedule;

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => {
      s.visible = entry.isIntersecting;
      if (s.visible) schedule();
    }, { rootMargin: '100px' });
    io.observe(canvas);
    const onVisibility = () => schedule();
    document.addEventListener('visibilitychange', onVisibility);
    schedule();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [seed, shape, accent, hud, label, autoRotate, revealDelay]);

  // Gestos
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !interactive) return;
    const s = state.current;
    const pointers = new Map();
    let drag = null; // { x, y, lastX, lastY, lastT, moved }
    let pinch = null; // { startDist, progress }
    let wheelAcc = 0;
    let wheelTimer = 0;
    let wheelLockUntil = 0;

    const touch = () => { s.lastInteraction = performance.now(); s.dirty = true; s.schedule?.(); };
    const suppressClick = () => {
      if (!suppressClickRef) return;
      suppressClickRef.current = true;
      setTimeout(() => { suppressClickRef.current = false; }, 60);
    };
    const pinchDistance = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y) || 1;
    };

    const onPointerDown = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (e.target === canvas) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      }
      if (pointers.size === 1) {
        drag = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, lastT: performance.now(), moved: false };
        s.dragging = true;
        s.velYaw = 0;
        s.velPitch = 0;
        // Segundo dedo puede caer fuera del canvas: escucharlo en window
        if (e.pointerType === 'touch') window.addEventListener('pointerdown', onWindowPointerDown, true);
      } else if (pointers.size === 2) {
        pinch = { startDist: pinchDistance(), progress: 0 };
        drag = null;
        s.dragging = false;
        suppressClick();
      }
      touch();
    };

    const onWindowPointerDown = (e) => {
      if (e.pointerType !== 'touch' || pointers.has(e.pointerId) || pointers.size !== 1) return;
      onPointerDown(e);
    };

    const onPointerMove = (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pinch && pointers.size >= 2) {
        const ratio = pinchDistance() / pinch.startDist;
        const progress = zoomDirection === 'in' ? (ratio - 1) / 1.1 : (1 - ratio) / 0.45;
        pinch.progress = Math.max(0, Math.min(1, progress));
        callbacks.current.onZoomProgress?.(pinch.progress);
        return;
      }
      if (!drag) return;
      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > CLICK_SLOP) {
        drag.moved = true;
      }
      if (drag.moved) {
        const now = performance.now();
        const dt = Math.max(1, now - drag.lastT);
        s.yaw += dx * ROTATE_SPEED;
        s.pitch += dy * ROTATE_SPEED;
        // velocidad por frame (~16ms) para la inercia
        s.velYaw = (dx * ROTATE_SPEED) * (16 / dt);
        s.velPitch = (dy * ROTATE_SPEED) * (16 / dt);
        drag.lastT = now;
      }
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      touch();
    };

    const endPointer = (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (pinch && pointers.size < 2) {
        const progress = pinch.progress;
        pinch = null;
        suppressClick();
        callbacks.current.onZoomEnd?.(progress, progress >= PINCH_COMMIT);
        // El dedo que queda no debe empezar a girar de golpe
        drag = null;
      }
      if (pointers.size === 0) {
        if (drag?.moved) suppressClick();
        // Si se soltó quieto, sin inercia
        if (drag && performance.now() - drag.lastT > 80) { s.velYaw = 0; s.velPitch = 0; }
        drag = null;
        s.dragging = false;
        window.removeEventListener('pointerdown', onWindowPointerDown, true);
      }
      touch();
    };

    const onWheel = (e) => {
      const now = performance.now();
      if (now < wheelLockUntil) { e.preventDefault(); return; }
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      // Pellizco de trackpad llega como wheel + ctrlKey, mucho más sensible
      const delta = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * unit;
      // Pellizco de trackpad (wheel + ctrlKey): respeta el sentido (abrir = entrar).
      // Rueda normal: cualquier sentido cuenta como "meterse" en la croqueta
      // (cada persona tiene la rueda/trackpad configurado al revés).
      const towards = e.ctrlKey
        ? (zoomDirection === 'in' ? -delta : delta) * 4
        : Math.abs(delta);
      if (towards <= 0 && wheelAcc <= 0) return;
      e.preventDefault();
      wheelAcc = Math.max(0, Math.min(1, wheelAcc + towards / WHEEL_RANGE));
      callbacks.current.onZoomProgress?.(wheelAcc);
      clearTimeout(wheelTimer);
      if (wheelAcc >= 1) {
        wheelLockUntil = now + 900;
        wheelAcc = 0;
        callbacks.current.onZoomEnd?.(1, true);
        return;
      }
      wheelTimer = setTimeout(() => {
        const p = wheelAcc;
        wheelAcc = 0;
        callbacks.current.onZoomEnd?.(p, false);
      }, 240);
      touch();
    };

    // Safari: sus gestos propietarios harían zoom de página
    const onGesture = (e) => e.preventDefault();

    const onKeyDown = (e) => {
      const step = 0.06;
      if (e.key === 'ArrowLeft') { s.velYaw -= step; touch(); e.preventDefault(); }
      if (e.key === 'ArrowRight') { s.velYaw += step; touch(); e.preventDefault(); }
      if (e.key === 'ArrowUp') { s.velPitch -= step; touch(); e.preventDefault(); }
      if (e.key === 'ArrowDown') { s.velPitch += step; touch(); e.preventDefault(); }
    };
    const focusTarget = canvas.closest('a, button, [tabindex]') || canvas;
    // La rueda se escucha en el contenedor: durante la vista previa el canvas
    // queda tapado por la capa de transición y no debe perder el gesto.
    const wheelTarget = canvas.parentElement || canvas;

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
    wheelTarget.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('gesturestart', onGesture);
    focusTarget.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimeout(wheelTimer);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endPointer);
      window.removeEventListener('pointercancel', endPointer);
      window.removeEventListener('pointerdown', onWindowPointerDown, true);
      wheelTarget.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('gesturestart', onGesture);
      focusTarget.removeEventListener('keydown', onKeyDown);
    };
  }, [interactive, zoomDirection, suppressClickRef]);

  return (
    <canvas
      ref={canvasRef}
      className={`c26-wire ${hidden ? 'is-hidden' : ''} ${className}`}
      draggable={false}
      aria-hidden="true"
    />
  );
});

export default CroquetaWire;
