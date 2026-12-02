export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t) => t * t * t;
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export const tween = (duration, onUpdate, ease = (t) => t) => {
  let raf = 0;
  let cancelled = false;
  const promise = new Promise((resolve) => {
    const start = performance.now();
    const step = (now) => {
      if (cancelled) return resolve(false);
      const t = Math.min(1, (now - start) / duration);
      onUpdate(ease(t), t);
      if (t < 1) raf = requestAnimationFrame(step);
      else resolve(true);
    };
    raf = requestAnimationFrame(step);
  });
  promise.cancel = () => { cancelled = true; cancelAnimationFrame(raf); };
  return promise;
};
