// Selector de figura 3D: 'nacho' (Nachitos de Hierro y Cromo, 2026) o
// 'croqueta' (el archivo de las Croquetas 25).
import { getCroquetaGeometry } from './geometry';
import { drawCroqueta } from './render';
import { getNachoGeometry, drawNacho } from './nacho';

export function getShape(shape = 'nacho', seed = 1) {
  if (shape === 'croqueta') {
    const geometry = getCroquetaGeometry(seed);
    return {
      geometry,
      draw: drawCroqueta,
      label: `L ${geometry.lengthMm} mm · Ø ${geometry.diameterMm} mm`,
      initial: { pitch: -0.32, roll: 0.08 },
    };
  }
  const geometry = getNachoGeometry(seed);
  return {
    geometry,
    draw: drawNacho,
    label: `${geometry.type.name.toUpperCase()} · ${geometry.widthMm} mm`,
    initial: { pitch: -0.42, roll: 0.05 },
  };
}
