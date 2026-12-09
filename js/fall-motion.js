// Movimiento visual del descenso: la pieza se dibuja hasta una fila por encima
// de su posición real y se desliza hasta ella en GLIDE_MS. La simulación no
// cambia (colisión, lock delay, puntuación y eventos siguen intactos): esto solo
// calcula un offset en filas para el render.
export const GLIDE_MS = 60;
export const MAX_LAG_ROWS = 1;
export const SNAP_ROWS = 2.5;
export const MAX_DELTA_MS = 50;

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

// Frenado corto al llegar a la fila: se nota el apoyo sin alargar la caída.
export function easeOutQuad(t) {
  const p = clamp(t, 0, 1);
  return 1 - (1 - p) * (1 - p);
}

export function createFallMotion({ glideMs = GLIDE_MS } = {}) {
  const duration = clamp(Number(glideMs), 0, 400);

  let piece = null;
  let visualY = 0;
  let fromY = 0;
  let toY = 0;
  let elapsed = duration;
  let offset = 0;

  // `visualY` es la fila que se está dibujando. Siempre queda entre la posición
  // anterior (válida) y la actual (válida), así que la pieza nunca se pinta
  // dentro del stack.
  function place(y) {
    visualY = y;
    fromY = y;
    toY = y;
    elapsed = duration;
    offset = 0;
  }

  function reset() {
    piece = null;
    place(0);
  }

  function update(game, dt, { reducedMotion = false } = {}) {
    const active = game && game.status === 'playing' ? game.active : null;
    if (!active) {
      reset();
      return 0;
    }

    const target = Number.isFinite(active.y) ? active.y : 0;

    // Pieza nueva, retenida o rotada: la silueta cambia de golpe, se dibuja en
    // su sitio. También cubre el reinicio y el spawn tras bloquear.
    if (active !== piece) {
      piece = active;
      place(target);
      return 0;
    }

    // Subir (wall kick hacia arriba) tampoco se interpola.
    if (target < visualY) {
      place(target);
      return 0;
    }

    if (reducedMotion || duration <= 0) {
      place(target);
      return 0;
    }

    if (target > toY) {
      // Fila nueva: se arranca desde lo que ya se está dibujando, sin salto.
      fromY = visualY;
      toY = target;
      elapsed = 0;
      // Un hard drop no se desliza: se recorta a una fila y termina enseguida.
      if (toY - fromY > SNAP_ROWS) {
        place(target);
        return 0;
      }
    }

    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, MAX_DELTA_MS) : 0;
    elapsed = Math.min(duration, elapsed + step);
    visualY = fromY + (toY - fromY) * easeOutQuad(elapsed / duration);
    offset = clamp(toY - visualY, 0, MAX_LAG_ROWS);

    if (elapsed >= duration) {
      visualY = toY;
      offset = 0;
    }

    return offset;
  }

  return {
    update,
    reset,
    getOffset() {
      return offset;
    },
    getState() {
      return { offset, visualY, fromY, targetY: toY, elapsed, duration };
    },
  };
}
