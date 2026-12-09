import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_LAG_ROWS,
  easeOutQuad,
  createFallMotion,
} from '../js/fall-motion.js';

function makeGame({ y = 0, type = 'T', status = 'playing' } = {}) {
  return { status, active: { type, x: 3, y, rotation: 0 } };
}

test('easeOutQuad arranca rápido, frena al final y respeta los límites', () => {
  assert.equal(easeOutQuad(0), 0);
  assert.equal(easeOutQuad(1), 1);
  assert.equal(easeOutQuad(0.5), 0.75);
  assert.ok(easeOutQuad(0.25) > 0.25);
  assert.equal(easeOutQuad(-1), 0);
  assert.equal(easeOutQuad(2), 1);
  assert.equal(easeOutQuad(NaN), 0);
});

test('arranca en su sitio y expone el estado', () => {
  const motion = createFallMotion();
  const game = makeGame({ y: 4 });
  assert.equal(motion.update(game, 0), 0);
  const state = motion.getState();
  assert.equal(state.offset, 0);
  assert.equal(state.visualY, 4);
  assert.equal(state.targetY, 4);
  assert.equal(state.duration, 60);
});

test('un paso de una fila se desliza y termina en 60 ms', () => {
  const motion = createFallMotion();
  const game = makeGame({ y: 0 });
  motion.update(game, 0);

  game.active.y = 1;
  assert.equal(motion.update(game, 0), 1, 'acaba de caer: se dibuja una fila arriba');

  const first = motion.update(game, 20);
  const second = motion.update(game, 20);
  assert.ok(first > 0 && first < 1);
  assert.ok(second < first, 'el retraso se reduce frame a frame');

  assert.equal(motion.update(game, 20), 0, 'a los 60 ms ya está en la fila real');
  assert.equal(motion.getState().visualY, 1);
});

test('nunca dibuja la pieza por debajo de su fila real', () => {
  const motion = createFallMotion();
  const game = makeGame({ y: 0 });
  motion.update(game, 0);
  for (let row = 1; row <= 6; row += 1) {
    game.active.y = row;
    for (const dt of [0, 8, 16, 16, 16]) {
      const offset = motion.update(game, dt);
      assert.ok(offset >= 0 && offset <= MAX_LAG_ROWS, `offset fuera de rango: ${offset}`);
      assert.ok(motion.getState().visualY <= row + 1e-9);
    }
  }
});

test('pasos encadenados cada 50 ms no acumulan retraso', () => {
  const motion = createFallMotion();
  const game = makeGame({ y: 0 });
  motion.update(game, 0);

  for (let row = 1; row <= 20; row += 1) {
    game.active.y = row;
    const offset = motion.update(game, 50);
    assert.ok(offset >= 0 && offset <= MAX_LAG_ROWS);
  }

  assert.equal(motion.getState().targetY, 20);
  motion.update(game, 16);
  assert.equal(motion.getOffset(), 0, 'al dejar de caer se asienta');
});

test('una pieza nueva se dibuja en su sitio', () => {
  const motion = createFallMotion();
  const game = makeGame({ y: 0 });
  motion.update(game, 0);
  game.active.y = 1;
  assert.equal(motion.update(game, 0), 1);

  game.active = { type: 'O', x: 4, y: 0, rotation: 0 };
  assert.equal(motion.update(game, 16), 0);
  assert.equal(motion.getState().visualY, 0);
});

test('rotar corta la interpolación vertical', () => {
  const motion = createFallMotion();
  const game = makeGame({ y: 0 });
  motion.update(game, 0);
  game.active.y = 1;
  assert.equal(motion.update(game, 0), 1);

  // rotate() reemplaza la pieza por un objeto nuevo con la misma fila.
  game.active = { type: 'T', x: 3, y: 1, rotation: 1 };
  assert.equal(motion.update(game, 16), 0);
});

test('un hard drop no se desliza', () => {
  const motion = createFallMotion();
  const game = makeGame({ y: 0 });
  motion.update(game, 0);
  game.active.y = 12;
  assert.equal(motion.update(game, 16), 0);
  assert.equal(motion.getState().visualY, 12);
});

test('un arrastre de dos filas se recorta a una fila de retraso', () => {
  const motion = createFallMotion();
  const game = makeGame({ y: 0 });
  motion.update(game, 0);
  game.active.y = 2;
  const offset = motion.update(game, 16);
  assert.ok(offset > 0 && offset <= MAX_LAG_ROWS);
  motion.update(game, 60);
  assert.equal(motion.getOffset(), 0);
  assert.equal(motion.getState().visualY, 2);
});

test('subir de fila (wall kick) no se interpola', () => {
  const motion = createFallMotion();
  const game = makeGame({ y: 5 });
  motion.update(game, 0);
  game.active.y = 4;
  assert.equal(motion.update(game, 16), 0);
  assert.equal(motion.getState().visualY, 4);
});

test('fuera de partida no hay retraso', () => {
  const motion = createFallMotion();
  const game = makeGame({ y: 0 });
  motion.update(game, 0);
  game.active.y = 1;
  motion.update(game, 0);

  game.status = 'gameover';
  assert.equal(motion.update(game, 16), 0);
  assert.equal(motion.getState().visualY, 0);

  assert.equal(motion.update(null, 16), 0);
});

test('un dt inválido no altera lo que se está dibujando', () => {
  const motion = createFallMotion();
  const game = makeGame({ y: 0 });
  motion.update(game, 0);
  game.active.y = 1;
  const offset = motion.update(game, 0);
  assert.equal(motion.update(game, NaN), offset);
  assert.equal(motion.update(game, -10), offset);
  assert.equal(motion.update(game, Infinity), offset);
});

test('el dt se limita para no saltarse el deslizamiento', () => {
  const motion = createFallMotion();
  const game = makeGame({ y: 0 });
  motion.update(game, 0);
  game.active.y = 1;
  motion.update(game, 0);

  // Un frame enorme cuenta como 50 ms: aún queda deslizamiento.
  assert.ok(motion.update(game, 1000) > 0);
  assert.equal(motion.update(game, 16), 0);
});

test('con movimiento reducido la pieza salta a su fila', () => {
  const motion = createFallMotion();
  const game = makeGame({ y: 0 });
  motion.update(game, 16, { reducedMotion: true });
  game.active.y = 1;
  assert.equal(motion.update(game, 16, { reducedMotion: true }), 0);
  assert.equal(motion.getState().visualY, 1);
});

test('glideMs configurable y reset', () => {
  const instant = createFallMotion({ glideMs: 0 });
  const game = makeGame({ y: 0 });
  instant.update(game, 0);
  game.active.y = 1;
  assert.equal(instant.update(game, 16), 0);

  const motion = createFallMotion({ glideMs: 120 });
  motion.update(game, 0);
  game.active.y = 2;
  motion.update(game, 0);
  // dt se recorta a 50 ms, así que hacen falta tres frames para 120 ms.
  assert.ok(motion.update(game, 50) > 0, 'con 120 ms todavía se está moviendo');
  assert.ok(motion.update(game, 50) > 0);
  assert.equal(motion.update(game, 50), 0);

  motion.reset();
  assert.equal(motion.getOffset(), 0);
  assert.equal(motion.getState().visualY, 0);
});
