'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export default function SharePanel({ gameId, onClose }) {
  const [url, setUrl] = useState('');
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const link = `${window.location.origin}/el-culo/${gameId}`;
    setUrl(link);
    QRCode.toDataURL(link, {
      margin: 1,
      width: 480,
      errorCorrectionLevel: 'M',
      color: { dark: '#05070d', light: '#ffffff' },
    }).then(setQr).catch(() => setQr(''));
  }, [gameId]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Fallback para navegadores/contextos sin Clipboard API (http, iOS antiguo)
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const share = async () => {
    try { await navigator.share({ title: 'El Culo · Croquetas 26', text: 'Siéntate a jugar al Culo', url }); } catch {}
  };

  return (
    <div className="culo-share" role="dialog" aria-label="Invitar a la partida">
      <p className="culo-share__title">Invita a alguien a la mesa</p>
      <div className="culo-share__qr">
        {qr ? <img src={qr} alt={`Código QR para unirse: ${url}`} /> : <span>Generando QR…</span>}
      </div>
      <p className="culo-share__hint">Escanéalo con el móvil o comparte el enlace. Ocupa el sitio de un bot.</p>
      <div className="culo-share__link">
        <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Enlace de la partida" />
        <button type="button" className="c26-pill" onClick={copy}>{copied ? '¡Copiado!' : 'Copiar'}</button>
      </div>
      <div className="culo-share__actions">
        {typeof navigator !== 'undefined' && navigator.share && (
          <button type="button" className="c26-pill" onClick={share}>Compartir…</button>
        )}
        {onClose && <button type="button" className="c26-pill" onClick={onClose}>Cerrar</button>}
      </div>
    </div>
  );
}
