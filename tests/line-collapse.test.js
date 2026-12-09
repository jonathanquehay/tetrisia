import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  COLLAPSE_MS,
  TETRIS_COLLAPSE_MS,
  MAX_DELTA_MS,
  createLineCollapse,
} from '../js/line-collapse.js';

const EPS = 1e-9;

function assertClose(actual, expected, message) {
  assert.ok(
    Math.abs(actual - expected) <= EPS,
    `${message ?? 'valor'}: esperado ${expected}, recibido ${actual}`,
  );
}

test('un colapso sin filas es un no-op', () => {
  const collapse = createLineCollapse();

  assert.equal(collapse.start([]), false);
  assert.equal(collapse.start(null), false);
  assert.equal(collapse.start([-1, 20, 2.5]), false);
  assert.equal(collapse.start(), false);
  assert.equal(collapse.isActive(), false);
  assert.equal(collapse.shiftFor(0), 0);
  assert.equal(collapse.shiftFor(19), 0);
});

test('una fila limpiada desplaza 1 a las de arriba y 0 a las de abajo', () => {
  const collapse = createLineCollapse();

  assert.equal(collapse.start([10]), true);
  assert.equal(collapse.isActive(), true);
  assertClose(collapse.shiftFor(10), 1, 'fila que cae al hueco');
  assertClose(collapse.shiftFor(5), 1, 'fila superior');
  assertClose(collapse.shiftFor(11), 0, 'fila inferior');
  assertClose(collapse.shiftFor(19), 0, 'fila del fondo');
});

test('la fila inferior nunca se mueve y la pila superior baja una posición', () => {
  const collapse = createLineCollapse();

  collapse.start([19]);

  assertClose(collapse.shiftFor(19), 1, 'fila que ocupa el fondo');
  assertClose(collapse.shiftFor(18), 1, 'fila contigua');
  assertClose(collapse.shiftFor(1), 1, 'fila superior');
  // La fila final 0 queda vacía: todo lo que sobrevivió bajó una posición.
  assertClose(collapse.shiftFor(0), 0, 'hueco que deja el colapso');
});

test('dos filas contiguas desplazan 2 a toda la pila superior', () => {
  const collapse = createLineCollapse();

  collapse.start([18, 19]);

  assertClose(collapse.shiftFor(19), 2);
  assertClose(collapse.shiftFor(18), 2);
  assertClose(collapse.shiftFor(17), 2);
  assertClose(collapse.shiftFor(2), 2);
});

test('las filas entre dos limpiezas separadas bajan 1 y las de arriba 2', () => {
  const collapse = createLineCollapse();

  collapse.start([8, 12]);

  assertClose(collapse.shiftFor(9), 2, 'por encima de ambas');
  assertClose(collapse.shiftFor(10), 1, 'entre ambas');
  assertClose(collapse.shiftFor(12), 1, 'justo encima de la segunda');
  assertClose(collapse.shiftFor(13), 0, 'debajo de ambas');
  assertClose(collapse.shiftFor(15), 0, 'fondo');
});

test('shiftFor está acotado y devuelve 0 fuera de rango o inactivo', () => {
  const collapse = createLineCollapse();

  collapse.start([19]);
  assert.equal(collapse.shiftFor(-1), 0);
  assert.equal(collapse.shiftFor(20), 0);
  assert.equal(collapse.shiftFor(Number.NaN), 0);
  assert.equal(collapse.shiftFor(undefined), 0);

  collapse.update(MAX_DELTA_MS);
  collapse.update(MAX_DELTA_MS);
  collapse.update(MAX_DELTA_MS);
  assert.equal(collapse.shiftFor(19), 0);
  assert.equal(collapse.isActive(), false);
});

test('el progreso es monótono y acaba con todas las filas en su sitio', () => {
  const collapse = createLineCollapse();

  collapse.start([19]);
  let previous = collapse.shiftFor(19);

  for (let i = 0; i < 9; i += 1) {
    collapse.update(20);
    const current = collapse.shiftFor(19);
    assert.ok(current <= previous + EPS, 'el desplazamiento no debe crecer');
    previous = current;
  }

  assert.equal(collapse.isActive(), false);
  assertClose(collapse.shiftFor(19), 0);
  assert.equal(collapse.getState().progress, 1);
});

test('la duración es 140 ms salvo en un Tetris, que dura 180 ms', () => {
  for (const rows of [[19], [18, 19], [17, 18, 19]]) {
    const collapse = createLineCollapse();
    collapse.start(rows);
    assert.equal(collapse.getState().duration, COLLAPSE_MS);
  }

  const tetris = createLineCollapse();
  tetris.start([16, 17, 18, 19]);
  assert.equal(tetris.getState().duration, TETRIS_COLLAPSE_MS);
  assert.equal(tetris.getState().peakDrop, 4);
});

test('dt se acota a 50 ms por frame', () => {
  const collapse = createLineCollapse();

  collapse.start([19]);
  collapse.update(1000);

  assert.equal(collapse.getState().elapsed, MAX_DELTA_MS);
  assert.equal(collapse.isActive(), true);

  collapse.update(1000);
  collapse.update(1000);
  assert.equal(collapse.isActive(), false);
});

test('con movimiento reducido el colapso es instantáneo', () => {
  const collapse = createLineCollapse();

  collapse.start([19]);
  const stillActive = collapse.update(0, { reducedMotion: true });

  assert.equal(stillActive, false);
  assert.equal(collapse.isActive(), false);
  assert.equal(collapse.shiftFor(19), 0);
  assert.equal(collapse.getState().progress, 1);
});

test('reset cancela el colapso a mitad', () => {
  const collapse = createLineCollapse();

  collapse.start([19]);
  collapse.update(70);
  collapse.reset();

  assert.equal(collapse.isActive(), false);
  assert.equal(collapse.shiftFor(19), 0);
  const state = collapse.getState();
  assert.deepEqual(state.rows, []);
  assert.equal(state.progress, 0);
});

test('un segundo start sustituye al primero', () => {
  const collapse = createLineCollapse();

  collapse.start([19]);
  collapse.update(70);
  collapse.start([18]);

  assert.equal(collapse.getState().duration, COLLAPSE_MS);
  assertClose(collapse.shiftFor(18), 1, 'la nueva fila desplaza a la de encima');
  assertClose(collapse.shiftFor(19), 0, 'el fondo ya no se mueve');
  assert.equal(collapse.getState().elapsed, 0);
});

test('start([]) no altera una animación en curso', () => {
  const collapse = createLineCollapse();

  collapse.start([19]);
  collapse.update(70);
  const before = collapse.getState();

  assert.equal(collapse.start([]), false);
  assert.equal(collapse.isActive(), true);
  assert.equal(collapse.getState().elapsed, before.elapsed);
});

test('filtra filas no válidas y duplicadas', () => {
  const collapse = createLineCollapse();

  assert.equal(collapse.start([-1, 20, 2.5, 3, 3]), true);
  assert.deepEqual(collapse.getState().rows, [3]);
  assertClose(collapse.shiftFor(3), 1);
});

test('getState expone el estado de la animación', () => {
  const collapse = createLineCollapse({ height: 20 });

  assert.deepEqual(collapse.getState(), {
    active: false,
    progress: 0,
    rows: [],
    duration: 0,
    elapsed: 0,
    peakDrop: 0,
  });

  collapse.start([18, 19]);
  collapse.update(70);

  const state = collapse.getState();
  assert.equal(state.active, true);
  assert.equal(state.rows.length, 2);
  assert.equal(state.duration, COLLAPSE_MS);
  assert.ok(state.progress > 0 && state.progress < 1);
  assert.equal(state.peakDrop, 2);
});

test('las filas nunca se dibujan por debajo de su posición final', () => {
  const collapse = createLineCollapse();

  collapse.start([16, 17, 18, 19]);

  for (let i = 0; i < 12; i += 1) {
    for (let row = 0; row < 20; row += 1) {
      const shift = collapse.shiftFor(row);
      assert.ok(shift >= 0, 'el desplazamiento no puede ser negativo');
      assert.ok(row - shift >= 0, 'ninguna fila se dibuja por encima del tablero');
      assert.ok(shift <= 4, 'el desplazamiento máximo es de 4 filas');
    }
    collapse.update(20);
  }
});
