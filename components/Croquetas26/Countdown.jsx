'use client';

import { useEffect, useState } from 'react';

const pad = (n) => String(n).padStart(2, '0');

export default function Countdown({ target }) {
  const [now, setNow] = useState(null);

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Sin hora en el render del servidor (evita desajustes de hidratación)
  if (now === null) return <span className="c26-countdown" aria-hidden="true">&nbsp;</span>;

  const diff = new Date(target).getTime() - now;
  if (diff <= 0) {
    return <span className="c26-countdown is-done">¡Feliz {new Date(target).getFullYear()}!</span>;
  }
  const s = Math.floor(diff / 1000);
  const days = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;

  return (
    <span className="c26-countdown" role="timer" aria-live="off">
      <span className="c26-countdown__label">Faltan</span>{' '}
      {days > 0 && <>{days}d </>}
      {pad(h)}:{pad(m)}:{pad(sec)}
    </span>
  );
}
