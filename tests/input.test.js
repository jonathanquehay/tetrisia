import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARR_MS, DAS_MS, createInput } from '../js/input.js';

function makeKeyEvent(type, code, { repeat = false, cancelable = true } = {}) {
  const event = new Event(type, { cancelable });
  Object.defineProperties(event, {
    code: { value: code },
    repeat: { value: repeat },
  });
  return event;
}

function createFakeGame() {
  const calls = [];
  return {
    status: 'playing',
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
    setSoftDrop(active) {
      calls.push(['setSoftDrop', active]);
    },
    restart() {
      calls.push(['restart']);
    },
  };
}

function setup(options = {}) {
  const game = createFakeGame();
  const target = new EventTarget();
  const input = createInput(game, { target, ...options });
  return { game, target, input };
}

test('las flechas mueven y el DAS repite tras el retardo', () => {
  const { game, target, input } = setup();

  target.dispatchEvent(makeKeyEvent('keydown', 'ArrowLeft'));
  assert.deepEqual(game.calls, [['move', -1]]);

  input.update(DAS_MS - 1);
  assert.equal(game.calls.length, 1);

  input.update(1);
  assert.equal(game.calls.length, 1);

  input.update(ARR_MS);
  assert.deepEqual(game.calls, [['move', -1], ['move', -1]]);

  target.dispatchEvent(makeKeyEvent('keyup', 'ArrowLeft'));
  input.update(1000);
  assert.equal(game.calls.length, 2);
});

test('el soft drop se activa al pulsar y se corta al soltar', () => {
  const { game, target } = setup();

  target.dispatchEvent(makeKeyEvent('keydown', 'ArrowDown'));
  target.dispatchEvent(makeKeyEvent('keydown', 'ArrowDown', { repeat: true }));
  assert.deepEqual(game.calls, [['setSoftDrop', true]]);

  target.dispatchEvent(makeKeyEvent('keyup', 'ArrowDown'));
  assert.deepEqual(game.calls, [['setSoftDrop', true], ['setSoftDrop', false]]);
});

test('las teclas de acción se traducen correctamente', () => {
  const { game, target } = setup();
  const expected = [
    ['KeyX', ['rotate', 1]],
    ['ArrowUp', ['rotate', 1]],
    ['KeyZ', ['rotate', -1]],
    ['ControlLeft', ['rotate', -1]],
    ['ControlRight', ['rotate', -1]],
    ['Space', ['hardDrop']],
    ['KeyC', ['hold']],
    ['ShiftLeft', ['hold']],
    ['ShiftRight', ['hold']],
  ];

  for (const [code] of expected) {
    target.dispatchEvent(makeKeyEvent('keydown', code));
  }

  assert.deepEqual(game.calls, expected.map(([, call]) => call));
});

test('las teclas de juego evitan el scroll de la página', () => {
  const { target } = setup();

  for (const code of ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space']) {
    const event = makeKeyEvent('keydown', code);
    target.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true, `${code} debería llamar preventDefault`);
  }

  const other = makeKeyEvent('keydown', 'KeyX');
  target.dispatchEvent(other);
  assert.equal(other.defaultPrevented, false);
});

test('el blur corta el soft drop y el movimiento mantenido', () => {
  const { game, target, input } = setup();

  target.dispatchEvent(makeKeyEvent('keydown', 'ArrowDown'));
  target.dispatchEvent(makeKeyEvent('keydown', 'ArrowLeft'));
  target.dispatchEvent(makeKeyEvent('blur'));

  assert.deepEqual(game.calls, [
    ['setSoftDrop', true],
    ['move', -1],
    ['setSoftDrop', false],
  ]);

  input.update(1000);
  assert.equal(game.calls.length, 3);
});

test('R solo reinicia después de game over', () => {
  let restarts = 0;
  const { game, target } = setup({ onRestart: () => { restarts += 1; } });

  target.dispatchEvent(makeKeyEvent('keydown', 'KeyR'));
  assert.equal(restarts, 0);

  game.status = 'gameover';
  target.dispatchEvent(makeKeyEvent('keydown', 'KeyR'));
  assert.equal(restarts, 1);
  assert.ok(game.calls.some(([name]) => name === 'restart'));
});
