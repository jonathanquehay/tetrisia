import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GESTURE_EVENTS,
  createViewportLock,
} from '../js/viewport-lock.js';

function createTarget(extra = {}) {
  const listeners = new Map();
  return {
    ...extra,
    listeners,
    addEventListener(type, handler) {
      const set = listeners.get(type) ?? new Set();
      set.add(handler);
      listeners.set(type, set);
    },
    removeEventListener(type, handler) {
      listeners.get(type)?.delete(handler);
    },
    dispatch(type, event = {}) {
      const set = listeners.get(type);
      if (!set) return 0;
      for (const handler of [...set]) handler(event);
      return set.size;
    },
    listenerCount(type) {
      return listeners.get(type)?.size ?? 0;
    },
    totalListeners() {
      let total = 0;
      for (const set of listeners.values()) total += set.size;
      return total;
    },
  };
}

function createEvent(extra = {}) {
  return {
    cancelable: true,
    prevented: false,
    preventDefault() {
      this.prevented = true;
    },
    ...extra,
  };
}

function setup({ coarse = true, width = 390, height = 844, scale = 1 } = {}) {
  const style = new Map();
  const doc = createTarget({
    documentElement: {
      style: {
        setProperty(name, value) {
          style.set(name, value);
        },
      },
    },
  });
  const viewport = { width, height, scale };
  const win = createTarget({
    innerWidth: width,
    innerHeight: height,
    visualViewport: viewport,
    matchMedia: () => ({ matches: coarse }),
  });
  const surface = createTarget();
  return { doc, win, viewport, style, surface };
}

test('en táctil fija --app-height con la altura visible', () => {
  const { doc, win, style, surface } = setup();
  createViewportLock({ document: doc, window: win, surface });

  assert.equal(style.get('--app-height'), '844px');
});

test('ignora el cambio de altura de la barra de direcciones', () => {
  const { doc, win, viewport, style, surface } = setup();
  createViewportLock({ document: doc, window: win, surface });

  viewport.height = 916;
  win.dispatch('resize');

  assert.equal(style.get('--app-height'), '844px');
});

test('recalcula la altura al girar el dispositivo', () => {
  const { doc, win, viewport, style, surface } = setup();
  createViewportLock({ document: doc, window: win, surface });

  viewport.width = 844;
  viewport.height = 390;
  win.dispatch('resize');

  assert.equal(style.get('--app-height'), '390px');
});

test('recalcula si el navegador aplica zoom (cambia la escala)', () => {
  const { doc, win, viewport, style, surface } = setup();
  createViewportLock({ document: doc, window: win, surface });

  viewport.scale = 2;
  viewport.width = 195;
  viewport.height = 422;
  win.dispatch('resize');

  assert.equal(style.get('--app-height'), '422px');
});

test('en escritorio no fija altura y deja mandar al CSS', () => {
  const { doc, win, style, surface } = setup({ coarse: false });
  createViewportLock({ document: doc, window: win, surface });

  win.dispatch('resize');

  assert.equal(style.has('--app-height'), false);
});

test('cancela los eventos gesture de Safari', () => {
  const { doc, win, surface } = setup();
  createViewportLock({ document: doc, window: win, surface });

  for (const type of GESTURE_EVENTS) {
    const event = createEvent();
    doc.dispatch(type, event);
    assert.equal(event.prevented, true, `${type} debe cancelarse`);
  }
});

test('cancela touchmove con dos dedos pero no con uno', () => {
  const { doc, win, surface } = setup();
  createViewportLock({ document: doc, window: win, surface });

  const single = createEvent({ touches: [{}] });
  doc.dispatch('touchmove', single);
  assert.equal(single.prevented, false);

  const pinch = createEvent({ touches: [{}, {}] });
  doc.dispatch('touchmove', pinch);
  assert.equal(pinch.prevented, true);
});

test('cancela el menú contextual del tablero sin tocar el del resto de la página', () => {
  const { doc, win, surface } = setup();
  createViewportLock({ document: doc, window: win, surface });

  const onBoard = createEvent();
  surface.dispatch('contextmenu', onBoard);
  assert.equal(onBoard.prevented, true);
  assert.equal(doc.listenerCount('contextmenu'), 0);

  const doubleTapBoard = createEvent();
  surface.dispatch('dblclick', doubleTapBoard);
  assert.equal(doubleTapBoard.prevented, true);

  const doubleTapPage = createEvent();
  doc.dispatch('dblclick', doubleTapPage);
  assert.equal(doubleTapPage.prevented, true);
});

test('destroy retira todos los listeners', () => {
  const { doc, win, surface } = setup();
  const lock = createViewportLock({ document: doc, window: win, surface });

  assert.ok(doc.totalListeners() > 0);
  lock.destroy();

  assert.equal(doc.totalListeners(), 0);
  assert.equal(win.totalListeners(), 0);
  assert.equal(surface.totalListeners(), 0);

  // Sin listeners, un resize ya no escribe la variable.
  assert.equal(lock.getLockedHeight(), 844);
});
