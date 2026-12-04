'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getShape } from './engine/shapes';
import { makeRotation, unitForRect, rgba, CAMERA_DISTANCE } from './engine/render';
import {
  prefersReducedMotion, tween, lerp, clamp01, easeOutCubic, easeInCubic, easeInOutCubic,
} from './motion';

const TransitionContext = createContext(null);

export const useCroquetaTransition = () => {
  const ctx = useContext(TransitionContext);
  if (!ctx) throw new Error('useCroquetaTransition debe usarse dentro de <TransitionLayer>');
  return ctx;
};

export const HOME_BACKGROUND = '#16181b';
const MAX_DPR = 2;
const D = CAMERA_DISTANCE;

/**
 * Capa de transición persistente (vive en el layout, así que sobrevive a la
 * navegación). Dibuja la croqueta en un canvas a pantalla completa:
 *
 *  preview(info, p)  -> sigue el gesto de rueda/pellizco (p: 0..1)
 *  cancel()          -> vuelve a su sitio
 *  enter(info, href) -> la cámara entra en la croqueta y navega a href
 *  exit(info, href)  -> la cámara sale de la croqueta y navega a href
 *
 * info: { key, seed, accent, background, getRect(), getOrientation() }
 *
 * No depende de la View Transitions API (no existe en iOS < 18 ni en
 * Firefox antiguo), así que se ve igual en todos los navegadores.
 */
export default function TransitionLayer({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const canvasRef = useRef(null);
  const [activeKey, setActiveKey] = useState(null);
  const [blocking, setBlocking] = useState(false);
  const s = useRef({
    mode: 'idle', // idle | preview | enter | exit
    info: null,
    p: 0, // progreso de la vista previa
    c: 0, // progreso de la entrada (dentro de la croqueta)
    x: 0, // progreso de la salida
    post: 0, // tras navegar: desvanecer
    fade: 1,
    raf: 0,
    anim: null,
    targetPath: null,
    waitTimer: 0,
    rect: null,
  });

  const stopAnim = () => {
    s.current.anim?.cancel?.();
    s.current.anim = null;
  };

  const draw = useCallback(() => {
    const st = s.current;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const W = Math.round(vw * dpr);
    const H = Math.round(vh * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (st.mode === 'idle' || !st.info) return;

    const { info } = st;
    const bg = info.background || HOME_BACKGROUND;
    const reduced = prefersReducedMotion();
    const { geometry, draw: drawShape } = getShape(info.shape || 'nacho', info.seed);
    const o = info.getOrientation?.() || { yaw: 0.6, pitch: -0.4, roll: 0.06 };
    const rotation = makeRotation(o.yaw, o.pitch, o.roll);

    let veil = 0;
    let cx = W / 2;
    let cy = H / 2;
    let unit = unitForRect(W, H) * 0.9;
    let dist = D;
    let lineAlpha = 1;

    if (st.mode === 'preview' || st.mode === 'enter') {
      const r = (st.mode === 'preview' ? info.getRect?.() : null) || st.rect;
      if (r) st.rect = r;
      const e = easeOutCubic(st.p);
      const rx = (r ? r.left + r.width / 2 : vw / 2) * dpr;
      const ry = (r ? r.top + r.height / 2 - 8 : vh / 2) * dpr;
      const ru = r ? unitForRect(r.width * dpr, r.height * dpr) * 0.86 : unit;
      cx = lerp(rx, W / 2, e);
      cy = lerp(ry, H / 2, e);
      unit = lerp(ru, unitForRect(W, H) * 0.9, e);
      dist = lerp(D, D * 0.6, e);
      veil = 0.9 * e;
      if (st.mode === 'enter') {
        const c = easeInCubic(st.c);
        dist = lerp(D * 0.6, 0.3, c);
        veil = lerp(0.9 * e, 1, st.c);
        dist = lerp(dist, 0.02, st.post);
        lineAlpha = 1 - st.post;
      }
    } else if (st.mode === 'exit') {
      const x = easeInOutCubic(st.x);
      veil = clamp01(st.x / 0.22);
      dist = lerp(0.3, D * 1.6, x);
      lineAlpha = st.x > 0.8 ? 1 - (st.x - 0.8) / 0.2 * 0.6 : 1;
      lineAlpha *= 1 - st.post;
    }

    ctx.globalAlpha = st.fade;
    if (veil > 0) {
      ctx.fillStyle = rgba(bg, veil);
      ctx.fillRect(0, 0, W, H);
    }
    if (!reduced && lineAlpha > 0.01) {
      drawShape(ctx, geometry, {
        cx, cy, unit, rotation, dist,
        color: info.accent,
        alpha: lineAlpha,
        scale: dpr,
      });
    }
    ctx.globalAlpha = 1;
  }, []);

  const loop = useCallback(() => {
    const st = s.current;
    if (st.raf) return;
    const step = () => {
      st.raf = 0;
      draw();
      if (st.mode !== 'idle') st.raf = requestAnimationFrame(step);
    };
    st.raf = requestAnimationFrame(step);
  }, [draw]);

  const reset = useCallback(() => {
    const st = s.current;
    stopAnim();
    clearTimeout(st.waitTimer);
    Object.assign(st, { mode: 'idle', info: null, p: 0, c: 0, x: 0, post: 0, fade: 1, targetPath: null, rect: null });
    setActiveKey(null);
    setBlocking(false);
    draw();
  }, [draw]);

  // Tras navegar: esperar a que la ruta nueva esté pintada y desvanecer
  const reveal = useCallback(() => {
    const st = s.current;
    clearTimeout(st.waitTimer);
    st.targetPath = null;
    stopAnim();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      st.anim = tween(prefersReducedMotion() ? 200 : 900, (t) => {
        st.post = t;
        st.fade = 1 - t;
      }, easeOutCubic);
      st.anim.then((done) => { if (done) reset(); });
    }));
  }, [reset]);

  const navigate = useCallback((href) => {
    const st = s.current;
    const path = href.split(/[?#]/)[0];
    if (path === pathname) {
      reveal();
      return;
    }
    st.targetPath = path;
    st.waitTimer = setTimeout(reveal, 5000); // por si acaso
    router.push(href, { scroll: true });
  }, [pathname, reveal, router]);

  useEffect(() => {
    const st = s.current;
    if (st.targetPath && pathname === st.targetPath) reveal();
  }, [pathname, reveal]);

  const preview = useCallback((info, p) => {
    const st = s.current;
    if (st.mode === 'enter' || st.mode === 'exit') return;
    if (prefersReducedMotion()) return; // sin vista previa animada
    if (st.mode === 'idle') {
      stopAnim();
      st.mode = 'preview';
      router.prefetch?.(info.href || '/');
    }
    if (st.info?.key !== info.key) setActiveKey(info.key);
    st.info = info;
    st.p = clamp01(p);
    loop();
  }, [loop, router]);

  const cancel = useCallback(() => {
    const st = s.current;
    if (st.mode !== 'preview') return;
    stopAnim();
    const from = st.p;
    st.anim = tween(260 + from * 200, (t) => { st.p = from * (1 - t); }, easeOutCubic);
    st.anim.then((done) => { if (done && st.mode === 'preview') reset(); });
  }, [reset]);

  const enter = useCallback(async (info, href) => {
    const st = s.current;
    if (st.mode === 'enter' || st.mode === 'exit') return;
    stopAnim();
    st.rect = info.getRect?.() || st.rect;
    st.info = info;
    st.mode = 'enter';
    setActiveKey(info.key);
    setBlocking(true);
    router.prefetch?.(href);
    loop();
    const reduced = prefersReducedMotion();
    const from = st.p;
    if (from < 1) {
      st.anim = tween(reduced ? 150 : 520 * (1 - from) + 160, (t) => { st.p = lerp(from, 1, t); }, easeInOutCubic);
      if (!(await st.anim)) return;
    }
    st.anim = tween(reduced ? 120 : 1000, (t) => { st.c = t; });
    if (!(await st.anim)) return;
    navigate(href);
  }, [loop, navigate, router]);

  const exit = useCallback(async (info, href) => {
    const st = s.current;
    if (st.mode === 'enter' || st.mode === 'exit') return;
    stopAnim();
    // Al volver a la home, el nacho de esta sección cae de nuevo en el bol
    if (href === '/' && typeof window !== 'undefined') {
      const slug = (window.location.pathname.split('/')[1] || '').trim();
      if (slug) window.__nachoReturn = { slug, at: Date.now() };
    }
    st.info = info;
    st.mode = 'exit';
    setActiveKey(info.key);
    setBlocking(true);
    router.prefetch?.(href);
    loop();
    st.anim = tween(prefersReducedMotion() ? 200 : 1250, (t) => { st.x = t; });
    if (!(await st.anim)) return;
    navigate(href);
  }, [loop, navigate, router]);

  useEffect(() => () => {
    cancelAnimationFrame(s.current.raf);
    stopAnim();
    clearTimeout(s.current.waitTimer);
  }, []);

  const value = useMemo(
    () => ({ preview, cancel, enter, exit, activeKey }),
    [preview, cancel, enter, exit, activeKey]
  );

  return (
    <TransitionContext.Provider value={value}>
      {children}
      <canvas
        ref={canvasRef}
        className="c26-transition"
        style={{ pointerEvents: blocking ? 'auto' : 'none' }}
        aria-hidden="true"
      />
    </TransitionContext.Provider>
  );
}
