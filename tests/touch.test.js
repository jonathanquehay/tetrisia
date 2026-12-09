import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARR_MS, DAS_MS } from '../js/input.js';
import {
  SWIPE_STEP_PX,
  VERTICAL_STEP_PX,
  FLICK_MIN_DY,
  createTouchControls,
} from '../js/touch.js';

function createElement(action) {
  const element = new EventTarget();
  const classes = new Set();
  const attributes = new Map();

  element.dataset = { action };
  element.classList = {
    add: (name) => classes.add(name),
    remove: (name) => classes.delete(name),
    contains: (name) => classes.has(name),
  };
  element.setAttribute = (name, value) => attributes.set(name, String(value));
  element.removeAttribute = (name) => attributes.delete(name);
  element.getAttribute = (name) => (attributes.has(name) ? attributes.get(name) : null);
  element.setPointerCapture = () => {};
  element.releasePointerCapture = () => {};

  return element;
}

function createFakeGame(overrides = {}) {
  const calls = [];
  return {
    status: 'playing',
    canHold: true,
    calls,
    move(dx) {
      calls.push(['move', dx]);
    },
    rotate(direction) {
      calls.push(['rotate', direction]);
    },
    hardDrop() {
      calls.push(['hardDrop']);
    },
    hold() {
      calls.push(['hold']);
    },
    softDropStep() {
      calls.push(['softDropStep']);
    },
    ...overrides,
  };
}

function makePointerEvent(type, {
  pointerId = 1,
  button = 0,
  clientX = 0,
  clientY = 0,
  cancelable = true,
  timeStamp,
} = {}) {
  const event = new Event(type, { cancelable });
  Object.defineProperties(event, {
    pointerId: { value: pointerId },
    button: { value: button },
    clientX: { value: clientX },
    clientY: { value: clientY },
  });
  if (timeStamp !== undefined) {
    Object.defineProperty(event, 'timeStamp', { value: timeStamp });
  }
  return event;
}

function setup({ gameOptions = {}, actions = ['left', 'right', 'softdrop', 'rotate-cw', 'rotate-ccw', 'harddrop', 'hold'] } = {}) {
  const game = createFakeGame(gameOptions);
  const pad = createElement(undefined);
  const board = createElement(undefined);
  const buttons = actions.map((action) => createElement(action));
  const byAction = new Map(buttons.map((button) => [button.dataset.action, button]));

  const touch = createTouchControls(game, { pad, board, buttons });
  return { game, pad, board, buttons, byAction, touch };
}

function press(button, options) {
  button.dispatchEvent(makePointerEvent('pointerdown', options));
}

function release(button, options) {
  button.dispatchEvent(makePointerEvent('pointerup', options));
}

test('el botón izquierdo mueve y el DAS/ARR repite al mantener', () => {
  const { game, byAction, touch } = setup();
  const left = byAction.get('left');

  press(left);
  assert.deepEqual(game.calls, [['move', -1]]);

  touch.update(DAS_MS - 1);
  assert.equal(game.calls.length, 1);

  touch.update(1);
  assert.equal(game.calls.length, 1);

  touch.update(ARR_MS);
  assert.deepEqual(game.calls, [['move', -1], ['move', -1]]);

  release(left);
  touch.update(ARR_MS * 4);
  assert.equal(game.calls.length, 2);
});

test('los botones de dirección respetan el puntero que los activó', () => {
  const { game, byAction } = setup();
  const left = byAction.get('left');

  press(left, { pointerId: 7 });
  release(left, { pointerId: 8 });
  assert.equal(game.calls.length, 1);

  release(left, { pointerId: 7 });
  assert.equal(byAction.get('left').classList.contains('is-pressed'), false);
});

test('el soft drop táctil repite con retardo inicial y velocidad fija', () => {
  const { game, byAction, touch } = setup();
  const down = byAction.get('softdrop');

  press(down);
  assert.deepEqual(game.calls, [['softDropStep']]);

  touch.update(DAS_MS - 1);
  assert.equal(game.calls.length, 1);

  touch.update(1);
  assert.equal(game.calls.length, 1);

  touch.update(ARR_MS);
  assert.deepEqual(game.calls, [['softDropStep'], ['softDropStep']]);

  release(down);
  touch.update(ARR_MS * 4);
  assert.equal(game.calls.length, 2);
});

test('rotar, caída rápida y hold son acciones puntuales sin repetición', () => {
  const { game, byAction, touch } = setup();

  press(byAction.get('rotate-cw'));
  press(byAction.get('rotate-ccw'));
  press(byAction.get('harddrop'));
  press(byAction.get('hold'));
  touch.update(DAS_MS + ARR_MS * 2);

  assert.deepEqual(game.calls, [['rotate', 1], ['rotate', -1], ['hardDrop'], ['hold']]);
});

test('el hold se desactiva cuando la pieza ya se guardó', () => {
  const { game, byAction } = setup({ gameOptions: { canHold: false } });

  press(byAction.get('hold'));
  assert.deepEqual(game.calls, []);
});

test('un toque sobre el tablero rota la pieza', () => {
  const { game, board } = setup();

  board.dispatchEvent(makePointerEvent('pointerdown', { clientX: 100, clientY: 100 }));
  board.dispatchEvent(makePointerEvent('pointerup', { clientX: 102, clientY: 101 }));

  assert.deepEqual(game.calls, [['rotate', 1]]);
});

test('deslizar en horizontal mueve una celda por paso', () => {
  const { game, board } = setup();
  const startX = 100;
  const startY = 100;

  board.dispatchEvent(makePointerEvent('pointerdown', { clientX: startX, clientY: startY }));
  board.dispatchEvent(makePointerEvent('pointermove', { clientX: startX + SWIPE_STEP_PX, clientY: startY }));
  board.dispatchEvent(makePointerEvent('pointermove', { clientX: startX + SWIPE_STEP_PX * 3, clientY: startY }));
  board.dispatchEvent(makePointerEvent('pointermove', { clientX: startX, clientY: startY }));
  board.dispatchEvent(makePointerEvent('pointerup', { clientX: startX, clientY: startY }));

  assert.deepEqual(game.calls, [
    ['move', 1],
    ['move', 1],
    ['move', 1],
    ['move', -1],
    ['move', -1],
    ['move', -1],
  ]);
});

test('deslizar hacia abajo lento baja la pieza paso a paso sin caída rápida', () => {
  const { game, board } = setup();

  board.dispatchEvent(makePointerEvent('pointerdown', { clientX: 100, clientY: 100, timeStamp: 1000 }));
  board.dispatchEvent(makePointerEvent('pointermove', {
    clientX: 101,
    clientY: 100 + VERTICAL_STEP_PX,
    timeStamp: 1400,
  }));
  board.dispatchEvent(makePointerEvent('pointermove', {
    clientX: 101,
    clientY: 100 + VERTICAL_STEP_PX * 3,
    timeStamp: 1800,
  }));
  board.dispatchEvent(makePointerEvent('pointerup', { clientX: 101, clientY: 400, timeStamp: 2000 }));

  assert.deepEqual(game.calls, [
    ['softDropStep'],
    ['softDropStep'],
    ['softDropStep'],
  ]);
});

test('un flick rápido hacia abajo hace caída rápida y anula el resto del gesto', () => {
  const { game, board } = setup();

  board.dispatchEvent(makePointerEvent('pointerdown', { clientX: 100, clientY: 100, timeStamp: 1000 }));
  board.dispatchEvent(makePointerEvent('pointermove', {
    clientX: 104,
    clientY: 100 + FLICK_MIN_DY + 10,
    timeStamp: 1060,
  }));
  board.dispatchEvent(makePointerEvent('pointermove', { clientX: 200, clientY: 300, timeStamp: 1200 }));
  board.dispatchEvent(makePointerEvent('pointerup', { clientX: 200, clientY: 300, timeStamp: 1300 }));

  assert.deepEqual(game.calls, [['hardDrop']]);
});

test('un desliz hacia abajo largo pero lento no hace caída rápida', () => {
  const { game, board } = setup();

  board.dispatchEvent(makePointerEvent('pointerdown', { clientX: 100, clientY: 100, timeStamp: 1000 }));
  board.dispatchEvent(makePointerEvent('pointermove', {
    clientX: 100,
    clientY: 100 + FLICK_MIN_DY + 40,
    timeStamp: 1800,
  }));

  assert.equal(game.calls.includes('hardDrop'), false);
  assert.equal(game.calls.filter(([name]) => name === 'softDropStep').length, 4);
});

test('con la partida terminada los controles táctiles no actúan', () => {
  const { game, board, byAction } = setup({ gameOptions: { status: 'gameover' } });

  press(byAction.get('harddrop'));
  press(byAction.get('left'));
  board.dispatchEvent(makePointerEvent('pointerdown', { clientX: 100, clientY: 100 }));
  board.dispatchEvent(makePointerEvent('pointerup', { clientX: 100, clientY: 100 }));

  assert.deepEqual(game.calls, []);
});

test('releaseAll detiene cualquier repetición activa', () => {
  const { game, byAction, touch } = setup();

  press(byAction.get('right'));
  press(byAction.get('softdrop'));
  touch.releaseAll();
  touch.update(DAS_MS + ARR_MS * 4);

  assert.deepEqual(game.calls, [['move', 1], ['softDropStep']]);
  assert.equal(byAction.get('right').classList.contains('is-pressed'), false);
  assert.equal(byAction.get('softdrop').classList.contains('is-pressed'), false);
});

test('los botones se marcan como deshabilitados según el estado', () => {
  const { game, byAction, touch } = setup({ gameOptions: { status: 'gameover' } });

  assert.equal(byAction.get('left').getAttribute('aria-disabled'), 'true');

  game.status = 'playing';
  game.canHold = false;
  touch.sync();

  assert.equal(byAction.get('left').getAttribute('aria-disabled'), null);
  assert.equal(byAction.get('hold').getAttribute('aria-disabled'), 'true');
});

test('el menú contextual del área de juego se cancela', () => {
  const { pad, board } = setup();

  for (const target of [pad, board]) {
    const event = new Event('contextmenu', { cancelable: true });
    target.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
  }
});

test('destroy quita los listeners y libera los controles', () => {
  const { game, byAction, touch } = setup();
  const left = byAction.get('left');

  press(left);
  touch.destroy();
  touch.update(DAS_MS + ARR_MS * 4);

  assert.deepEqual(game.calls, [['move', -1]]);
  assert.equal(left.classList.contains('is-pressed'), false);
});
