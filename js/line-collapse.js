// Colapso visual de las filas al limpiar: la cuadrícula ya está limpia, así que
// las filas supervivientes se dibujan en su posición antigua y caen a la nueva.
// La simulación no cambia (limpieza, puntuación, spawn y eventos siguen
// intactos): esto solo calcula cuántas filas se dibuja cada fila por encima.
import { easeOutQuad } from './fall-motion.js?v=018';

export const COLLAPSE_MS = 140;
export const TETRIS_COLLAPSE_MS = 180;
export const MAX_DELTA_MS = 50;

export function createLineCollapse({ height = 20 } = {}) {
  const rowCount = Math.max(1, Math.min(200, Math.floor(Number(height) || 20)));
  // drops[f] = filas que la fila final f se dibuja por encima (0–4).
  const drops = new Uint8Array(rowCount);

  let clearedRows = [];
  let duration = 0;
  let elapsed = 0;
  let progress = 0;
  let active = false;
  let peakDrop = 0;

  function reset() {
    drops.fill(0);
    clearedRows = [];
    duration = 0;
    elapsed = 0;
    progress = 0;
    active = false;
    peakDrop = 0;
  }

  function start(rows) {
    if (!Array.isArray(rows) || rows.length === 0) return false;

    const list = [...new Set(rows.filter((row) => (
      Number.isInteger(row) && row >= 0 && row < rowCount
    )))].sort((a, b) => a - b);
    if (list.length === 0) return false;

    // Cada fila superviviente se coloca en su fila final: una posición más por
    // cada línea eliminada que tenía por debajo. Se hace una vez, no por frame.
    drops.fill(0);
    peakDrop = 0;
    for (let origin = 0; origin < rowCount; origin += 1) {
      if (list.includes(origin)) continue;
      let below = 0;
      for (const row of list) {
        if (row > origin) below += 1;
      }
      const final = origin + below;
      if (final < rowCount) {
        drops[final] = below;
        if (below > peakDrop) peakDrop = below;
      }
    }

    clearedRows = list;
    duration = list.length >= 4 ? TETRIS_COLLAPSE_MS : COLLAPSE_MS;
    elapsed = 0;
    progress = 0;
    active = true;
    return true;
  }

  function update(dt, { reducedMotion = false } = {}) {
    if (!active) return false;

    // Movimiento reducido: la pila se dibuja directamente en su sitio.
    if (reducedMotion || duration <= 0) {
      active = false;
      elapsed = duration;
      progress = 1;
      return false;
    }

    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, MAX_DELTA_MS) : 0;
    elapsed = Math.min(duration, elapsed + step);
    progress = elapsed / duration;
    if (elapsed >= duration) {
      active = false;
      progress = 1;
    }
    return active;
  }

  function shiftFor(row) {
    if (!active) return 0;
    const index = Math.floor(Number(row));
    if (!Number.isInteger(index) || index < 0 || index >= rowCount) return 0;
    if (drops[index] === 0) return 0;
    return drops[index] * (1 - easeOutQuad(progress));
  }

  function getState() {
    return { active, progress, rows: clearedRows.slice(), duration, elapsed, peakDrop };
  }

  reset();

  return {
    start,
    update,
    shiftFor,
    isActive: () => active,
    getState,
    reset,
  };
}
