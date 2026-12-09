import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEffects } from '../js/effects.js';

function createStubCanvas() {
  const gradient = { addColorStop() {} };
  const stats = { fillRect: 0, stroke: 0, drawImage: 0, roundRect: 0, fillText: 0, fonts: [] };
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    shadowColor: '#000',
    shadowBlur: 0,
    setTransform() {},
    clearRect() {},
    save() {},
    restore() {},
    beginPath() {},
    roundRect() {
      stats.roundRect += 1;
    },
    moveTo() {},
    lineTo() {},
    arcTo() {},
    closePath() {},
    translate() {},
    rotate() {},
    stroke() {
      stats.stroke += 1;
    },
    fillRect() {
      stats.fillRect += 1;
    },
    fillText() {
      stats.fillText += 1;
      stats.fonts.push(this.font ?? '');
    },
    drawImage() {
      stats.drawImage += 1;
    },
    createLinearGradient() {
      return gradient;
    },
    createRadialGradient() {
      return gradient;
    },
  };
  return {
    width: 0,
    height: 0,
    stats,
    getContext() {
      return ctx;
    },
  };
}

function createFakeGame() {
  return {
    status: 'playing',
    active: { type: 'T', x: 3, y: 5, rotation: 0 },
    ghostY: 10,
    getGhostY() {
      return this.ghostY;
    },
  };
}

const CELLS = [
  { x: 4, y: 5 },
  { x: 3, y: 6 },
  { x: 4, y: 6 },
  { x: 5, y: 6 },
];

test('el bloqueo emite partículas y no modifica el juego', () => {
  const canvas = createStubCanvas();
  const effects = createEffects(canvas, { maxParticles: 120 });
  const game = createFakeGame();
  const snapshot = JSON.stringify(game);

  effects.syncGhost(game);
  effects.handle('lock', { type: 'T', cells: CELLS });
  effects.update(16);
  effects.draw();

  const count = effects.getParticleCount();
  assert.ok(count > 0 && count <= 16, `partículas de bloqueo: ${count}`);
  assert.equal(JSON.stringify(game), snapshot);
  assert.deepEqual(effects.getQuality().width, 300);
});

test('el hard drop sin distancia no genera partículas', () => {
  const effects = createEffects(createStubCanvas(), { maxParticles: 80 });
  const game = createFakeGame();

  effects.syncGhost(game);
  effects.handle('harddrop', { type: 'T', cells: CELLS, distance: 0 });
  effects.update(16);

  assert.equal(effects.getParticleCount(), 0);
});

test('la disolución respeta el pool y reset la vacía', () => {
  const effects = createEffects(createStubCanvas(), { maxParticles: 100 });
  const rows = [16, 17, 18, 19];
  const colors = rows.map(() => Array(10).fill('I'));

  for (let i = 0; i < 8; i += 1) {
    effects.handle('lines', { rows, colors, count: 4 });
    effects.update(16);
  }
  effects.draw();

  assert.ok(effects.getParticleCount() <= 100);
  assert.equal(effects.getQuality().maxParticles, 100);

  effects.reset();
  assert.equal(effects.getParticleCount(), 0);
});

test('el temblor de líneas escala y restaura el transform', () => {
  const container = { style: { transform: '' } };
  const effects = createEffects(createStubCanvas(), { container });
  const readX = () => {
    const match = /translate3d\((-?[\d.]+)px/.exec(container.style.transform);
    return match ? Math.abs(Number(match[1])) : 0;
  };

  effects.handle('lines', { rows: [19], colors: [Array(10).fill('I')], count: 1 });
  effects.update(33);
  const single = readX();
  for (let i = 0; i < 40; i += 1) effects.update(50);
  assert.equal(container.style.transform, '');

  effects.handle('lines', {
    rows: [16, 17, 18, 19],
    colors: Array.from({ length: 4 }, () => Array(10).fill('I')),
    count: 4,
  });
  effects.update(33);
  const tetris = readX();

  assert.ok(single >= 4, `temblor de una línea: ${single}`);
  assert.ok(tetris >= 11, `temblor de Tetris: ${tetris}`);
  assert.ok(tetris > single * 2, `el Tetris debe sacudir más: ${tetris} vs ${single}`);

  for (let i = 0; i < 40; i += 1) effects.update(50);
  assert.equal(container.style.transform, '');
});

test('el temblor se amplifica con puntero grueso', () => {
  const original = globalThis.matchMedia;
  globalThis.matchMedia = (query) => ({
    matches: query.includes('pointer: coarse'),
    addEventListener() {},
    removeEventListener() {},
  });
  try {
    const container = { style: { transform: '' } };
    const effects = createEffects(createStubCanvas(), { container });
    effects.handle('lines', { rows: [19], colors: [Array(10).fill('I')], count: 1 });
    effects.update(33);
    const match = /translate3d\((-?[\d.]+)px/.exec(container.style.transform);
    const mobile = match ? Math.abs(Number(match[1])) : 0;
    assert.ok(mobile >= 8, `temblor móvil de una línea: ${mobile}`);
  } finally {
    globalThis.matchMedia = original;
  }
});

test('reduced motion desactiva partículas y estela', () => {
  const original = globalThis.matchMedia;
  globalThis.matchMedia = () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  });

  try {
    const effects = createEffects(createStubCanvas());
    effects.handle('lock', { type: 'I', cells: CELLS });
    effects.handle('harddrop', { type: 'I', cells: CELLS, distance: 8 });
    effects.update(16);
    effects.draw();

    assert.equal(effects.getParticleCount(), 0);
    assert.equal(effects.getQuality().reduced, true);
  } finally {
    if (original === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = original;
  }
});

test('el halo de la fantasma cubre las cuatro celdas en un solo trazo', () => {
  const canvas = createStubCanvas();
  const effects = createEffects(canvas);
  effects.syncGhost(createFakeGame());
  effects.draw();

  // 4 celdas x 2 pasadas del halo: si el path se resetea por celda, baja.
  assert.equal(canvas.stats.roundRect, 8);
});

test('cada evento respeta su presupuesto de emisión', () => {
  const effects = createEffects(createStubCanvas(), { maxParticles: 500 });
  const rows = [16, 17, 18, 19];
  const colors = rows.map(() => Array(10).fill('I'));

  effects.handle('lines', { rows, colors, count: 4 });
  const afterLines = effects.getParticleCount();
  assert.ok(afterLines <= 160, `disolución: ${afterLines}`);

  effects.handle('lock', { type: 'T', cells: CELLS });
  const afterLock = effects.getParticleCount();
  assert.ok(afterLock - afterLines <= 32, `bloqueo: ${afterLock - afterLines}`);
});

test('el bloqueo emite polvo desde el borde y chispas dentro del presupuesto', () => {
  const effects = createEffects(createStubCanvas(), { maxParticles: 200 });
  effects.handle('lock', { type: 'T', cells: CELLS });

  const count = effects.getParticleCount();
  assert.ok(count >= 8 && count <= 32, `partículas de bloqueo: ${count}`);
});

test('el pool recicla, se vacía y se reconstruye tras reset', () => {
  const effects = createEffects(createStubCanvas(), { maxParticles: 80 });
  const rows = [16, 17, 18, 19];
  const colors = rows.map(() => Array(10).fill('T'));

  for (let i = 0; i < 10; i += 1) {
    effects.handle('lines', { rows, colors, count: 4 });
    effects.update(16);
  }
  assert.ok(effects.getParticleCount() <= 80);

  effects.reset();
  assert.equal(effects.getParticleCount(), 0);

  effects.handle('lock', { type: 'I', cells: CELLS });
  assert.ok(effects.getParticleCount() > 0);
});

test('las partículas mueren y liberan su hueco del pool', () => {
  const effects = createEffects(createStubCanvas(), { maxParticles: 80 });
  effects.handle('lock', { type: 'I', cells: CELLS });
  assert.ok(effects.getParticleCount() > 0);

  for (let i = 0; i < 60; i += 1) effects.update(16);
  assert.equal(effects.getParticleCount(), 0);

  effects.handle('lock', { type: 'I', cells: CELLS });
  assert.ok(effects.getParticleCount() > 0);
});

test('con movimiento reducido el destello de líneas sigue dibujándose', () => {
  const original = globalThis.matchMedia;
  globalThis.matchMedia = () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  });

  try {
    const canvas = createStubCanvas();
    const effects = createEffects(canvas);
    effects.handle('lines', { rows: [18, 19], colors: [Array(10).fill('I'), Array(10).fill('T')], count: 2 });
    effects.update(16);
    effects.draw();

    assert.equal(effects.getParticleCount(), 0);
    assert.ok(canvas.stats.fillRect >= 2, `rectángulos de destello: ${canvas.stats.fillRect}`);
  } finally {
    if (original === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = original;
  }
});

test('las líneas crean el texto flotante y el combo lo acompaña', () => {
  const canvas = createStubCanvas();
  const effects = createEffects(canvas);

  effects.handle('linesCleared', { rows: [16, 17, 18, 19], count: 4, combo: 2 });
  assert.equal(effects.getFloatingTextCount(), 3);
  assert.equal(effects.getQuality().activeTexts, 3);
  assert.equal(effects.getQuality().maxTexts, 8);

  effects.update(16);
  effects.draw();
  assert.ok(canvas.stats.fillText >= 3);

  const sizes = canvas.stats.fonts.map((font) => Number((font.match(/(\d+)px/) ?? [])[1] ?? 0));
  assert.ok(Math.max(...sizes) >= 60, `la x4 debe ser grande: ${sizes.join(', ')}`);
  assert.ok(sizes.some((size) => size >= 30), `el combo debe ser grande: ${sizes.join(', ')}`);

  for (let i = 0; i < 16; i += 1) effects.update(50);
  assert.equal(effects.getFloatingTextCount(), 0);
});

test('reset limpia los textos flotantes', () => {
  const effects = createEffects(createStubCanvas());
  effects.handle('linesCleared', { rows: [19], count: 1, combo: 1 });
  assert.equal(effects.getFloatingTextCount(), 1);

  effects.reset();
  assert.equal(effects.getFloatingTextCount(), 0);

  effects.handle('linesCleared', { rows: [19], count: 1, combo: 1 });
  assert.equal(effects.getFloatingTextCount(), 1);
});

test('el pool de textos está acotado a ocho', () => {
  const effects = createEffects(createStubCanvas());

  for (let i = 0; i < 12; i += 1) {
    effects.handle('linesCleared', { rows: [19], count: 4, combo: 3 });
  }

  assert.ok(effects.getFloatingTextCount() <= 8);
  assert.ok(effects.getFloatingTextCount() > 0);
});

test('la misión completada emite partículas de celebración', () => {
  const effects = createEffects(createStubCanvas(), { maxParticles: 200 });
  effects.handle('mission', {});
  assert.ok(effects.getParticleCount() > 0);
  assert.ok(effects.getParticleCount() <= 90);

  effects.handle('gameover', {});
  assert.equal(effects.getParticleCount(), 0);
  assert.equal(effects.getFloatingTextCount(), 0);
});
