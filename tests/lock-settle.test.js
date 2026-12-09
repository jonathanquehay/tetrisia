import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  SETTLE_MS,
  MAX_LIFT_ROWS,
  MAX_DELTA_MS,
  elasticOffset,
  createLockSettle,
} from '../js/lock-settle.js';

const EPS = 1e-9;
const CELLS = [
  { x: 4, y: 18 },
  { x: 5, y: 18 },
  { x: 4, y: 19 },
  { x: 5, y: 19 },
];

function assertClose(actual, expected, message) {
  assert.ok(
    Math.abs(actual - expected) <= EPS,
    `${message ?? 'valor'}: esperado ${expected}, recibido ${actual}`,
  );
}

test('start con celdas válidas activa la animación y oculta exactamente esas celdas', () => {
  const settle = createLockSettle();

  assert.equal(settle.start({ cells: CELLS, type: 'O' }), true);
  assert.equal(settle.isActive(), true);

  for (const { x, y } of CELLS) {
    assert.equal(settle.hides(x, y), true, `oculta ${x},${y}`);
    assert.equal(settle.hides(x + 2, y), false, `no oculta ${x + 2},${y}`);
  }
});

test('start sin celdas, con null o con celdas fuera del tablero es un no-op', () => {
  const settle = createLockSettle();

  assert.equal(settle.start(), false);
  assert.equal(settle.start({}), false);
  assert.equal(settle.start({ cells: null }), false);
  assert.equal(settle.start({ cells: [] }), false);
  assert.equal(settle.start({ cells: [{ x: -1, y: 5 }, { x: 20, y: 5 }, { x: 2, y: 20 }] }), false);
  assert.equal(settle.isActive(), false);
});

test('el desplazamiento arranca en MAX_LIFT_ROWS y termina en 0 exacto', () => {
  const settle = createLockSettle();

  settle.start({ cells: CELLS });
  assertClose(settle.getCells()[0].offset, MAX_LIFT_ROWS, 'inicio');

  for (let i = 0; i < 10; i += 1) settle.update(30);

  assert.equal(settle.isActive(), false);
  for (const cell of settle.getCells()) assert.equal(cell.offset, 0);
});

test('el desplazamiento nunca es negativo ni mayor que MAX_LIFT_ROWS', () => {
  for (let p = 0; p <= 1; p += 0.01) {
    const offset = elasticOffset(p);
    assert.ok(offset >= 0, `negativo en ${p}`);
    assert.ok(offset <= MAX_LIFT_ROWS + EPS, `demasiado alto en ${p}`);
  }
});

test('la curva rebota: vuelve a subir después de cruzar cero', () => {
  let last = elasticOffset(0);
  let crossed = false;
  let rebounded = false;

  for (let p = 0.01; p <= 1; p += 0.01) {
    const value = elasticOffset(p);
    if (!crossed && value < last && value < 1e-6) crossed = true;
    else if (crossed && value > last + EPS) rebounded = true;
    last = value;
  }

  assert.equal(crossed, true, 'debe tocar cero');
  assert.equal(rebounded, true, 'debe rebotar');
  assertClose(elasticOffset(1), 0, 'final');
});

test('la duración es 220 ms', () => {
  const settle = createLockSettle();
  settle.start({ cells: CELLS });
  assert.equal(settle.getState().duration, SETTLE_MS);
});

test('dt mayor de 50 ms se acota por frame', () => {
  const settle = createLockSettle();

  settle.start({ cells: CELLS });
  settle.update(1000);

  assert.equal(settle.getState().elapsed, MAX_DELTA_MS);
  assert.equal(settle.isActive(), true);
});

test('movimiento reducido desactiva la animación desde el primer frame', () => {
  const settle = createLockSettle();

  settle.start({ cells: CELLS });
  settle.update(0, { reducedMotion: true });

  assert.equal(settle.isActive(), false);
  for (const { x, y } of CELLS) assert.equal(settle.hides(x, y), false);
  for (const cell of settle.getCells()) assert.equal(cell.offset, 0);
});

test('reset a mitad deja hides en falso y getCells vacío', () => {
  const settle = createLockSettle();

  settle.start({ cells: CELLS });
  settle.update(80);
  settle.reset();

  assert.equal(settle.isActive(), false);
  assert.equal(settle.hides(4, 18), false);
  assert.deepEqual(settle.getCells(), []);
  assert.equal(settle.getState().progress, 0);
});

test('un segundo start sustituye al primero', () => {
  const settle = createLockSettle();

  settle.start({ cells: CELLS });
  settle.update(80);
  const next = [{ x: 0, y: 19 }, { x: 1, y: 19 }];
  settle.start({ cells: next, type: 'I' });

  assert.equal(settle.hides(4, 18), false, 'las viejas dejan de ocultarse');
  assert.equal(settle.hides(0, 19), true);
  assert.equal(settle.getState().elapsed, 0);
  assert.equal(settle.getState().count, 2);
});

test('hides devuelve false al terminar', () => {
  const settle = createLockSettle();

  settle.start({ cells: CELLS });
  for (let i = 0; i < 10; i += 1) settle.update(30);

  for (const { x, y } of CELLS) assert.equal(settle.hides(x, y), false);
});

test('getCells copia el tipo y expone el offset por celda', () => {
  const settle = createLockSettle();

  settle.start({ cells: CELLS, type: 'T' });
  settle.update(40);

  const copy = settle.getCells();
  assert.equal(copy.length, CELLS.length);
  for (const cell of copy) {
    assert.equal(cell.type, 'T');
    assert.ok(Number.isFinite(cell.offset));
  }

  copy[0].type = 'X';
  assert.equal(settle.getCells()[0].type, 'T', 'no expone el estado interno');
});

test('getState expone el estado de la animación', () => {
  const settle = createLockSettle();

  assert.deepEqual(settle.getState(), {
    active: false,
    progress: 0,
    elapsed: 0,
    duration: SETTLE_MS,
    count: 0,
  });

  settle.start({ cells: CELLS });
  settle.update(40);
  const state = settle.getState();

  assert.equal(state.active, true);
  assert.equal(state.count, 4);
  assert.ok(state.progress > 0 && state.progress < 1);
});

test('la fila 0 no se levanta por encima del tablero', () => {
  const settle = createLockSettle();

  settle.start({ cells: [{ x: 3, y: 0 }, { x: 3, y: 1 }] });

  for (const cell of settle.getCells()) {
    assert.ok(cell.y - cell.offset >= 0, 'nunca por encima del tablero');
  }
});

test('filtra duplicados y celdas no enteras', () => {
  const settle = createLockSettle();

  assert.equal(settle.start({
    cells: [{ x: 2, y: 5 }, { x: 2, y: 5 }, { x: 2.7, y: 5.2 }, null, { x: 'a', y: 5 }],
  }), true);
  assert.equal(settle.getState().count, 1);
});
