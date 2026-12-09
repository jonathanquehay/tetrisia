// Bloquea el zoom y la escala que aplica el navegador por su cuenta y fija la
// altura visible para que el tablero no se re-dimensione cuando Safari oculta
// su barra de direcciones.
//
// En iOS Safari `user-scalable=no` se ignora desde iOS 10, así que la vía fiable
// es cancelar los eventos `gesture*` y el `touchmove` con más de un dedo.

export const GESTURE_EVENTS = ['gesturestart', 'gesturechange', 'gestureend'];
export const WIDTH_TOLERANCE_PX = 1;
export const SCALE_TOLERANCE = 0.01;

function readViewport(win) {
  const viewport = win?.visualViewport;
  const width = Number(viewport?.width ?? win?.innerWidth ?? 0);
  const height = Number(viewport?.height ?? win?.innerHeight ?? 0);
  const scale = Number(viewport?.scale ?? 1);
  return {
    width: Number.isFinite(width) ? width : 0,
    height: Number.isFinite(height) ? height : 0,
    scale: Number.isFinite(scale) ? scale : 1,
  };
}

/**
 * @param {object} [options]
 * @param {Document|null} [options.document]
 * @param {Window|null} [options.window]
 * @param {Element|null} [options.surface] Elemento que no debe abrir el menú
 *   contextual ni seleccionar texto con doble clic (normalmente el tablero).
 * @returns {{ applyHeight: () => void, relock: () => void, getLockedHeight: () => number, destroy: () => void }}
 */
export function createViewportLock({
  document: doc = globalThis.document ?? null,
  window: win = globalThis.window ?? null,
  surface = null,
} = {}) {
  if (!doc) {
    return {
      applyHeight() {},
      relock() {},
      getLockedHeight: () => 0,
      destroy() {},
    };
  }

  const cleanups = [];
  const listen = (target, type, handler, options) => {
    if (typeof target?.addEventListener !== 'function') return;
    target.addEventListener(type, handler, options);
    cleanups.push(() => target.removeEventListener(type, handler, options));
  };

  const root = doc.documentElement ?? null;
  const coarse = Boolean(win?.matchMedia?.('(pointer: coarse)')?.matches);
  let locked = readViewport(win);
  let lockedHeight = 0;

  // Solo fija la altura en táctil: en escritorio la ventana debe poder
  // redimensionarse libremente y el CSS sigue usando 100dvh.
  function applyHeight() {
    if (!coarse || !(locked.height > 0)) return;
    lockedHeight = Math.round(locked.height);
    root?.style?.setProperty?.('--app-height', `${lockedHeight}px`);
  }

  function relock() {
    locked = readViewport(win);
    applyHeight();
  }

  function handleResize() {
    if (!coarse) return;
    const next = readViewport(win);
    // La barra de direcciones de Safari solo cambia la altura: ignorarla evita
    // que el tablero crezca a los pocos segundos. Un giro, un cambio de ancho o
    // un zoom del navegador sí deben recalcular.
    const widthChanged = Math.abs(next.width - locked.width) > WIDTH_TOLERANCE_PX;
    const scaleChanged = Math.abs(next.scale - locked.scale) > SCALE_TOLERANCE;
    if (!widthChanged && !scaleChanged) return;
    locked = next;
    applyHeight();
  }

  function block(event) {
    if (event?.cancelable === false) return;
    event?.preventDefault?.();
  }

  function blockMultiTouch(event) {
    if ((event?.touches?.length ?? 0) > 1) block(event);
  }

  for (const type of GESTURE_EVENTS) {
    listen(doc, type, block, { passive: false });
  }
  listen(doc, 'touchmove', blockMultiTouch, { passive: false });
  listen(doc, 'dblclick', block);
  listen(win, 'resize', handleResize);
  listen(win?.visualViewport, 'resize', handleResize);
  listen(win, 'orientationchange', relock);
  if (surface) listen(surface, 'contextmenu', block);
  if (surface) listen(surface, 'dblclick', block);

  applyHeight();

  return {
    applyHeight,
    relock,
    getLockedHeight: () => lockedHeight,
    destroy() {
      while (cleanups.length > 0) cleanups.pop()();
    },
  };
}
