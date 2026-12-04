// Cursores 2D de dibujos animados (guante blanco con contorno), uno por situación.
// SVG en data-URI con su punto caliente; si el navegador no los admite, el de reserva.

const S = 'stroke="#161210" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"';
const W = 'fill="#fffdf8"';
const cuff = (y = 25) => `<rect x="9.5" y="${y}" width="13" height="5.5" rx="2" ${W} ${S}/><path d="M12 ${y + 1.6}v2.4M16 ${y + 1.6}v2.4M20 ${y + 1.6}v2.4" ${S}/>`;

const svgs = {
  // señalando (normal)
  point: `<rect x="13" y="2" width="6" height="15" rx="3" ${W} ${S}/><rect x="8.5" y="12" width="15" height="14" rx="6" ${W} ${S}/><ellipse cx="8" cy="18" rx="3" ry="4.2" ${W} ${S}/><path d="M13 16.5h10M13 20h10" ${S} opacity=".55"/>${cuff()}`,
  // mano abierta (se puede coger)
  open: `<rect x="5" y="6" width="5" height="12" rx="2.5" ${W} ${S} transform="rotate(-14 7 12)"/><rect x="10.5" y="3" width="5" height="13" rx="2.5" ${W} ${S}/><rect x="16" y="3.5" width="5" height="13" rx="2.5" ${W} ${S}/><rect x="21.5" y="7" width="5" height="11" rx="2.5" ${W} ${S} transform="rotate(14 24 12)"/><rect x="7" y="12.5" width="18" height="13.5" rx="6.5" ${W} ${S}/>${cuff()}`,
  // puño (cogiendo)
  fist: `<rect x="7" y="9" width="18" height="16" rx="7" ${W} ${S}/><path d="M11 11.5v4M15 10.5v4.5M19 10.5v4.5M23 11.5v4" ${S}/><ellipse cx="8" cy="18" rx="3" ry="3.6" ${W} ${S}/>${cuff()}`,
  // dedo a la salsa (con goterón)
  dip: `<g transform="rotate(180 16 15)"><rect x="13" y="2" width="6" height="15" rx="3" ${W} ${S}/><rect x="8.5" y="12" width="15" height="14" rx="6" ${W} ${S}/><ellipse cx="24" cy="18" rx="3" ry="4.2" ${W} ${S}/>${cuff()}</g><path d="M16 26.5c-1.6 2-2.2 3.1-1.4 4.2.7.9 2.1.9 2.8 0 .8-1.1.2-2.2-1.4-4.2z" fill="#f2c94c" ${S} stroke-width="1.2"/>`,
  // tirar (mantel, cuerpos)
  pull: `<path d="M2 12h5M1 16h6M2 20h5" ${S}/><rect x="9" y="9" width="17" height="16" rx="7" ${W} ${S}/><path d="M13 11.5v4M17 10.5v4.5M21 10.5v4.5" ${S}/>${cuff()}`,
};

const toUrl = (body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${body}</svg>`)}")`;

export const CURSORS = {
  point: `${toUrl(svgs.point)} 16 2, pointer`,
  open: `${toUrl(svgs.open)} 16 14, grab`,
  fist: `${toUrl(svgs.fist)} 16 15, grabbing`,
  dip: `${toUrl(svgs.dip)} 16 30, pointer`,
  pull: `${toUrl(svgs.pull)} 16 16, grabbing`,
};
