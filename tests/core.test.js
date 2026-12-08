import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Board } from '../js/board.js';
import { Game, getGravityInterval } from '../js/game.js';
import { createBag, createPiece, getCells } from '../js/pieces.js';

function newGame() {
  return new Game({ random: () => 0.5 });
}

function assertCellsInside(game) {
  for (const cell of getCells(game.active)) {
    assert.ok(cell.x >= 0 && cell.x < game.width, `cell x out of bounds: ${cell.x}`);
    assert.ok(cell.y >= 0 && cell.y < game.height, `cell y out of bounds: ${cell.y}`);
  }
}

test('la pieza no atraviesa paredes ni el suelo', () => {
  const game = newGame();
  game.active = createPiece('T');
  game.active.x = 0;
  game.active.y = 5;

  for (let i = 0; i < 10; i += 1) game.move(-1);
  assert.equal(game.active.x, 0);
  assertCellsInside(game);

  game.active.x = 7;
  for (let i = 0; i < 10; i += 1) game.move(1);
  assert.equal(game.active.x, 7);
  assertCellsInside(game);

  game.active.x = 3;
  game.active.y = 18;
  const yBefore = game.active.y;
  game.update(16);
  assert.equal(game.active.y, yBefore);
  assertCellsInside(game);
  assert.equal(game.canMoveDown(), false);
});

test('la rotación junto a la pared aplica wall kick', () => {
  const game = newGame();

  const left = createPiece('T');
  left.rotation = 1;
  left.x = -1;
  left.y = 10;
  game.active = left;
  assert.equal(game.board.canPlace(getCells(left)), true);

  assert.equal(game.rotate(-1), true);
  assert.equal(game.active.rotation, 0);
  assert.equal(game.active.x, 0);
  assertCellsInside(game);

  const right = createPiece('T');
  right.rotation = 3;
  right.x = 8;
  right.y = 10;
  game.active = right;
  assert.equal(game.board.canPlace(getCells(right)), true);

  assert.equal(game.rotate(1), true);
  assert.equal(game.active.rotation, 0);
  assert.equal(game.active.x, 7);
  assertCellsInside(game);

  const o = createPiece('O');
  game.active = o;
  const before = { ...o };
  assert.equal(game.rotate(1), false);
  assert.deepEqual(game.active, before);
});

test('el hard drop cae al punto exacto', () => {
  const game = newGame();
  game.active = createPiece('T');

  assert.equal(game.hardDrop(), 18);
  assert.equal(game.score, 36);
  assert.equal(game.board.getCell(4, 18), 'T');
  assert.equal(game.board.getCell(3, 19), 'T');
  assert.equal(game.board.getCell(4, 19), 'T');
  assert.equal(game.board.getCell(5, 19), 'T');
  assert.equal(game.board.getCell(3, 20), null);

  const blocked = newGame();
  for (let x = 3; x <= 5; x += 1) blocked.board.grid[15][x] = 'X';
  blocked.active = createPiece('T');

  assert.equal(blocked.hardDrop(), 13);
  assert.equal(blocked.score, 26);
  assert.equal(blocked.board.getCell(4, 13), 'T');
  assert.equal(blocked.board.getCell(3, 14), 'T');
  assert.equal(blocked.board.getCell(4, 14), 'T');
  assert.equal(blocked.board.getCell(5, 14), 'T');

  const bottom = newGame();
  bottom.active = createPiece('T');
  bottom.active.y = 18;
  assert.equal(bottom.hardDrop(), 0);
  assert.equal(bottom.score, 0);
  assert.equal(bottom.board.getCell(4, 18), 'T');
});

test('la gravedad usa delta time y cambia con el nivel', () => {
  assert.equal(getGravityInterval(1), 1000);
  assert.equal(getGravityInterval(2), 800);
  assert.equal(getGravityInterval(3), 640);
  assert.equal(getGravityInterval(100), 50);

  const game = newGame();
  game.active = createPiece('T');
  game.active.y = 5;
  const startY = game.active.y;

  game.update(999);
  assert.equal(game.active.y, startY);
  game.update(1);
  assert.equal(game.active.y, startY + 1);

  const at100 = newGame();
  at100.active = createPiece('T');
  at100.active.y = 5;
  for (let i = 0; i < 10; i += 1) at100.update(100);

  const at50 = newGame();
  at50.active = createPiece('T');
  at50.active.y = 5;
  for (let i = 0; i < 20; i += 1) at50.update(50);

  assert.equal(at100.active.y, 6);
  assert.equal(at50.active.y, 6);
});

test('soft drop suma un punto por fila', () => {
  const game = newGame();
  game.active = createPiece('T');
  game.active.y = 5;

  game.update(50, { softDrop: true });
  assert.equal(game.active.y, 6);
  assert.equal(game.score, 1);
});

test('lock delay bloquea a los 500 ms', () => {
  const game = newGame();
  const piece = createPiece('T');
  piece.y = 18;
  game.active = piece;

  game.update(499);
  assert.equal(game.active, piece);
  assert.equal(game.board.getCell(4, 18), null);

  game.update(1);
  assert.notEqual(game.active, piece);
  assert.equal(game.board.getCell(4, 18), 'T');
});

test('clearLines elimina filas y desplaza las superiores', () => {
  const board = new Board();
  for (let x = 0; x < 10; x += 1) board.grid[19][x] = 'I';
  board.grid[18][0] = 'T';

  assert.equal(board.clearLines(), 1);
  assert.equal(board.grid[19][0], 'T');
  assert.equal(board.grid[0][1], null);
});

test('7-bag no repite piezas dentro de una bolsa', () => {
  const bag = createBag(() => 0.5);
  assert.equal(bag.length, 7);
  assert.equal(new Set(bag).size, 7);
  for (const type of ['I', 'O', 'T', 'S', 'Z', 'J', 'L']) {
    assert.ok(bag.includes(type));
  }
});

test('hold intercambia una vez por pieza', () => {
  const game = newGame();
  const firstType = game.active.type;
  const nextType = game.queue[0];

  assert.equal(game.hold(), true);
  assert.equal(game.holdType, firstType);
  assert.equal(game.active.type, nextType);
  assert.equal(game.hold(), false);
});

test('game over si la siguiente pieza no cabe en el spawn', () => {
  const game = newGame();
  for (let x = 0; x < 10; x += 1) {
    game.board.grid[0][x] = 'X';
    game.board.grid[1][x] = 'X';
  }

  game.spawnNext();
  assert.equal(game.status, 'gameover');
  assert.equal(game.active, null);
});

test('startLoop programa y cancela requestAnimationFrame', () => {
  const game = newGame();
  let requested = 0;
  let cancelled = null;
  let callback = null;

  game.startLoop({
    requestFrame: (fn) => {
      callback = fn;
      requested += 1;
      return 42;
    },
    cancelFrame: (id) => {
      cancelled = id;
    },
    isHidden: () => false,
  });

  assert.equal(requested, 1);
  assert.equal(typeof callback, 'function');
  game.stopLoop();
  assert.equal(cancelled, 42);
  assert.equal(game.frameId, null);
});

test('startLoop renderiza el game over producido fuera del bucle', () => {
  const game = newGame();
  const frames = [];
  const callbacks = [];

  game.startLoop({
    requestFrame: (fn) => {
      callbacks.push(fn);
      return callbacks.length;
    },
    cancelFrame: () => {},
    isHidden: () => false,
    onFrame: (dt) => frames.push(dt),
  });

  callbacks[0](0);
  assert.equal(frames.length, 1);
  assert.equal(callbacks.length, 2);

  game.endGame();
  callbacks[1](16);

  assert.equal(frames.length, 2);
  assert.equal(callbacks.length, 2);
  assert.equal(game.frameId, null);
});

test('el hard drop emite harddrop y lock sin cambiar la lógica', () => {
  const game = newGame();
  const events = [];
  game.on('harddrop', (payload) => events.push({ name: 'harddrop', payload }));
  game.on('lock', (payload) => events.push({ name: 'lock', payload }));

  game.active = createPiece('T');
  const distance = game.hardDrop();

  assert.equal(events.length, 2);
  assert.equal(events[0].name, 'harddrop');
  assert.equal(events[0].payload.distance, distance);
  assert.equal(events[0].payload.type, 'T');
  assert.equal(events[0].payload.cells.length, 4);
  assert.equal(events[1].name, 'lock');
  assert.equal(events[1].payload.type, 'T');
  assert.equal(events[1].payload.cells.length, 4);
  assert.equal(game.score, distance * 2);
  assert.equal(game.board.getCell(4, 18), 'T');
});

test('la limpieza emite filas y colores antes de compactar', () => {
  const game = newGame();
  for (let x = 0; x < 10; x += 1) game.board.grid[19][x] = 'I';
  for (const x of [3, 4, 5]) game.board.grid[19][x] = null;

  const events = [];
  game.on('lines', (payload) => events.push(payload));

  game.active = createPiece('T');
  game.active.x = 3;
  game.active.y = 18;
  game.lockPiece();

  assert.equal(events.length, 1);
  assert.deepEqual(events[0].rows, [19]);
  assert.equal(events[0].count, 1);
  assert.equal(events[0].colors[0][0], 'I');
  assert.equal(events[0].colors[0][3], 'T');
  assert.equal(game.lines, 1);
  assert.equal(game.score, 100);
});

test('gameover y reset emiten un único evento cada uno', () => {
  const game = newGame();
  const names = [];
  game.on('gameover', () => names.push('gameover'));
  game.on('reset', () => names.push('reset'));

  game.endGame();
  game.endGame();
  assert.deepEqual(names, ['gameover']);

  game.restart();
  assert.deepEqual(names, ['gameover', 'reset']);
});

test('getFullRows devuelve las filas completas', () => {
  const board = new Board();
  for (let x = 0; x < 10; x += 1) {
    board.grid[18][x] = 'I';
    board.grid[19][x] = 'T';
  }
  board.grid[18][4] = null;

  assert.deepEqual(board.getFullRows(), [19]);
});

test('move, rotate y hold emiten solo cuando la acción tiene éxito', () => {
  const game = newGame();
  game.active = createPiece('T');
  game.active.x = 0;
  game.active.y = 5;

  const events = [];
  game.on('move', (payload) => events.push(['move', payload]));
  game.on('rotate', (payload) => events.push(['rotate', payload]));
  game.on('hold', (payload) => events.push(['hold', payload]));

  assert.equal(game.move(-1), false);
  assert.equal(events.length, 0);

  assert.equal(game.move(1), true);
  assert.deepEqual(events[0], ['move', { direction: 'right', x: 1 }]);

  assert.equal(game.rotate(1), true);
  assert.deepEqual(events[1], ['rotate', { direction: 'cw', rotation: 1 }]);

  game.active = createPiece('O');
  assert.equal(game.rotate(1), false);
  assert.equal(events.length, 2);

  assert.equal(game.hold(), true);
  assert.equal(events[2][0], 'hold');
  assert.equal(events[2][1].type, game.active.type);
});

test('lock informa líneas y el nivel no sube solo por líneas', () => {
  const game = newGame();
  for (let x = 0; x < 10; x += 1) game.board.grid[19][x] = 'I';
  for (const x of [3, 4, 5]) game.board.grid[19][x] = null;
  game.lines = 9;

  const events = [];
  game.on('lock', (payload) => events.push(['lock', payload]));
  game.on('lines', (payload) => events.push(['lines', payload]));
  game.on('linesCleared', (payload) => events.push(['linesCleared', payload]));
  game.on('levelup', (payload) => events.push(['levelup', payload]));

  game.active = createPiece('T');
  game.active.x = 3;
  game.active.y = 18;
  game.lockPiece();

  assert.equal(events[0][0], 'lock');
  assert.equal(events[0][1].cleared, 1);
  assert.equal(events[0][1].combo, 1);
  assert.equal(events[1][0], 'lines');
  assert.equal(events[2][0], 'linesCleared');
  assert.equal(events[2][1].count, 1);
  assert.equal(events[2][1].combo, 1);
  assert.equal(events[2][1].totalLines, 10);
  assert.equal(events.length, 3);
  assert.equal(game.level, 1);
  assert.equal(game.combo, 1);
});

test('el combo sube con limpiezas consecutivas y se reinicia sin limpiar', () => {
  const game = newGame();
  const combos = [];
  game.on('linesCleared', (payload) => combos.push(payload.combo));

  function lockSingleClear() {
    for (let x = 0; x < 10; x += 1) game.board.grid[19][x] = 'I';
    for (const x of [3, 4, 5]) game.board.grid[19][x] = null;
    game.active = createPiece('T');
    game.active.x = 3;
    game.active.y = 18;
    game.lockPiece();
  }

  lockSingleClear();
  assert.equal(game.combo, 1);
  lockSingleClear();
  assert.equal(game.combo, 2);

  game.active = createPiece('O');
  game.active.x = 0;
  game.active.y = 0;
  game.lockPiece();
  assert.equal(game.combo, 0);

  lockSingleClear();
  assert.deepEqual(combos, [1, 2, 1]);
});

test('update emite tick mientras la partida está en juego', () => {
  const game = newGame();
  const ticks = [];
  game.on('tick', (payload) => ticks.push(payload));

  game.update(16);
  assert.equal(ticks.length, 1);
  assert.equal(ticks[0].dt, 16);
  assert.equal(ticks[0].elapsed, 16);
  assert.equal(ticks[0].level, 1);

  game.endGame();
  game.update(16);
  assert.equal(ticks.length, 1);
});

test('setLevel emite levelup una sola vez por cambio', () => {
  const game = newGame();
  const levels = [];
  game.on('levelup', (payload) => levels.push(payload));

  assert.equal(game.setLevel(3), true);
  assert.equal(game.level, 3);
  assert.deepEqual(levels, [{ level: 3 }]);

  assert.equal(game.setLevel(3), false);
  assert.equal(levels.length, 1);
});


