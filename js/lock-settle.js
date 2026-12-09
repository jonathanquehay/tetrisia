// Asentamiento elástico al bloquear: la cuadrícula ya contiene la pieza, así que
// durante SETTLE_MS se ocultan esas celdas del bucle normal y se dibujan por
// encima con un rebote amortiguado hasta su posición exacta. La simulación no
// cambia: esto solo calcula un desplazamiento en filas para el render.
export const SETTLE_MS = 220;
export const MAX_LIFT_ROWS = 0.18;
export const MAX_DELTA_MS = 50;

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

// Caída con rebote: arranca en MAX, cruza cero y hace un rebote menor antes de
// morir en 0. La amortiguación (1 - p)^2 apaga la vibración enseguida.
export function elasticOffset(progress) {
  const p = clamp(progress, 0, 1);
  const decay = (1 - p) * (1 - p);
  return clamp(MAX_LIFT_ROWS * decay * Math.cos(3 * Math.PI * p), 0, MAX_LIFT_ROWS);
}

export function createLockSettle({ columns = 10, rows = 20 } = {}) {
  const colCount = Math.max(1, Math.min(100, Math.floor(Number(columns) || 10)));
  const rowCount = Math.max(1, Math.min(200, Math.floor(Number(rows) || 20)));

  const cells = [];
  let mask = new Set();
  let active = false;
  let elapsed = 0;
  let progress = 0;

  function finish() {
    active = false;
    elapsed = SETTLE_MS;
    progress = 1;
    for (const cell of cells) cell.offset = 0;
  }

  function reset() {
    active = false;
    elapsed = 0;
    progress = 0;
    cells.length = 0;
    mask = new Set();
  }

  function start(payload = {}) {
    const list = payload && Array.isArray(payload.cells) ? payload.cells : null;
    if (!list) return false;

    const type = payload.type ?? null;
    const nextMask = new Set();
    const nextCells = [];

    for (const cell of list) {
      if (!cell) continue;
      const x = Math.floor(Number(cell.x));
      const y = Math.floor(Number(cell.y));
      if (!Number.isInteger(x) || !Number.isInteger(y)) continue;
      if (x < 0 || x >= colCount || y < 0 || y >= rowCount) continue;
      const key = y * colCount + x;
      if (nextMask.has(key)) continue;
      nextMask.add(key);
      nextCells.push({ x, y, type, offset: 0 });
    }

    if (nextCells.length === 0) return false;

    cells.length = 0;
    cells.push(...nextCells);
    mask = nextMask;
    active = true;
    elapsed = 0;
    progress = 0;
    // En el primer frame la pieza se dibuja alta: el golpe se ve de inmediato.
    const initial = elasticOffset(0);
    for (const cell of cells) cell.offset = Math.min(initial, cell.y);
    return true;
  }

  function update(dt, { reducedMotion = false } = {}) {
    if (!active) return false;

    if (reducedMotion) {
      finish();
      return false;
    }

    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, MAX_DELTA_MS) : 0;
    elapsed = Math.min(SETTLE_MS, elapsed + step);
    progress = SETTLE_MS > 0 ? elapsed / SETTLE_MS : 1;
    const value = elasticOffset(progress);
    for (const cell of cells) {
      // Nunca por encima del tablero: la fila 0 no se puede levantar.
      cell.offset = Math.min(value, cell.y);
    }

    if (elapsed >= SETTLE_MS) finish();
    return active;
  }

  function hides(x, y) {
    if (!active) return false;
    const col = Math.floor(Number(x));
    const row = Math.floor(Number(y));
    if (!Number.isInteger(col) || !Number.isInteger(row)) return false;
    return mask.has(row * colCount + col);
  }

  function getCells() {
    return cells.map((cell) => ({ x: cell.x, y: cell.y, type: cell.type, offset: cell.offset }));
  }

  function getState() {
    return { active, progress, elapsed, duration: SETTLE_MS, count: cells.length };
  }

  reset();

  return {
    start,
    update,
    hides,
    isActive: () => active,
    getCells,
    getState,
    reset,
  };
}
