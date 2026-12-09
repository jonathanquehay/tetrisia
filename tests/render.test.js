import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createBoardRenderer, createPreviewRenderer } from '../js/render.js';

function createStubCanvas() {
  const stats = {
    fill: 0,
    stroke: 0,
    fillRect: 0,
    lighterFills: 0,
    linearGradients: 0,
    radialGradients: 0,
    clips: 0,
    drawImage: 0,
  };
  const gradient = { addColorStop() {} };
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    setTransform() {},
    clearRect() {},
    save() {},
    restore() {},
    beginPath() {},
    roundRect() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    closePath() {},
    translate() {},
    rotate() {},
    clip() {
      stats.clips += 1;
    },
    fill() {
      stats.fill += 1;
      if (this.globalCompositeOperation === 'lighter') stats.lighterFills += 1;
    },
    stroke() {
      stats.stroke += 1;
    },
    fillRect() {
      stats.fillRect += 1;
    },
    drawImage() {
      stats.drawImage += 1;
    },
    createLinearGradient() {
      stats.linearGradients += 1;
      return gradient;
    },
    createRadialGradient() {
      stats.radialGradients += 1;
      return gradient;
    },
  };
  return {
    width: 0,
    height: 0,
    stats,
    ctx,
    getContext() {
      return ctx;
    },
  };
}

function createFakeGame() {
  const grid = Array.from({ length: 20 }, () => Array(10).fill(null));
  grid[19][0] = 'I';
  grid[19][1] = 'I';
  grid[18][4] = 'T';
  return {
    board: { grid },
    active: { type: 'T', x: 3, y: 5, rotation: 0 },
    status: 'playing',
    getGhostY() {
      return 10;
    },
  };
}

test('el tablero se dibuja sin document por el camino directo', () => {
  const canvas = createStubCanvas();
  const renderer = createBoardRenderer(canvas);

  renderer.draw(createFakeGame(), { pulse: 0.4, dt: 16 });

  assert.ok(canvas.stats.fill > 0);
  assert.ok(canvas.stats.stroke > 0);
  assert.ok(canvas.stats.linearGradients > 0);
  assert.ok(canvas.stats.radialGradients > 0);
  assert.ok(canvas.stats.clips > 0, 'el brillo especular se recorta a la celda');
  assert.equal(canvas.stats.drawImage, 0, 'sin document no hay sprites');
});

test('las previews usan la misma iluminación', () => {
  const canvas = createStubCanvas();
  const preview = createPreviewRenderer(canvas);

  preview.draw('L');

  assert.ok(canvas.stats.fill > 0);
  assert.ok(canvas.stats.linearGradients > 0);
  assert.ok(canvas.stats.radialGradients > 0);
});

test('addGlow guarda celdas y getGlowCount lo refleja', () => {
  const canvas = createStubCanvas();
  const renderer = createBoardRenderer(canvas);

  assert.equal(renderer.getGlowCount(), 0);
  assert.equal(renderer.addGlow([{ x: 1, y: 18 }], 'T'), true);
  assert.equal(renderer.addGlow(null, 'T'), false);
  assert.equal(renderer.addGlow([], 'T'), false);
  assert.equal(renderer.getGlowCount(), 1);
});

test('el glow se apaga tras 300 ms de dt acumulado', () => {
  const canvas = createStubCanvas();
  const renderer = createBoardRenderer(canvas);
  const game = createFakeGame();

  renderer.addGlow([{ x: 1, y: 18 }], 'T');
  for (let i = 0; i < 18; i += 1) renderer.draw(game, { dt: 16 });
  assert.equal(renderer.getGlowCount(), 1);

  for (let i = 0; i < 3; i += 1) renderer.draw(game, { dt: 16 });
  assert.equal(renderer.getGlowCount(), 0);
});

test('la lista de glow se recorta a ocho entradas', () => {
  const canvas = createStubCanvas();
  const renderer = createBoardRenderer(canvas);

  for (let i = 0; i < 20; i += 1) renderer.addGlow([{ x: i % 10, y: 19 }], 'I');
  assert.equal(renderer.getGlowCount(), 8);
});

test('un dt inválido no apaga el glow', () => {
  const canvas = createStubCanvas();
  const renderer = createBoardRenderer(canvas);
  const game = createFakeGame();

  renderer.addGlow([{ x: 1, y: 18 }], 'T');
  for (const dt of [0, -10, Number.NaN, undefined]) renderer.draw(game, { dt });
  assert.equal(renderer.getGlowCount(), 1);

  // El dt se acota a 50 ms por frame, así que 300 ms se consumen en 6 frames.
  for (let i = 0; i < 6; i += 1) renderer.draw(game, { dt: 50 });
  assert.equal(renderer.getGlowCount(), 0);
});

test('resetGlow y resize vacían el glow', () => {
  const canvas = createStubCanvas();
  const renderer = createBoardRenderer(canvas);

  renderer.addGlow([{ x: 1, y: 18 }], 'T');
  renderer.resetGlow();
  assert.equal(renderer.getGlowCount(), 0);

  renderer.addGlow([{ x: 1, y: 18 }], 'T');
  renderer.resize(378, 756);
  assert.equal(renderer.getGlowCount(), 0);
});

test('con movimiento reducido no se dibuja el glow aditivo', () => {
  const canvas = createStubCanvas();
  const renderer = createBoardRenderer(canvas);
  const game = createFakeGame();

  renderer.addGlow([{ x: 1, y: 18 }], 'T');
  canvas.ctx.globalCompositeOperation = 'source-over';
  renderer.draw(game, { reducedMotion: true, dt: 16 });
  assert.equal(canvas.stats.lighterFills, 0);

  const lit = createStubCanvas();
  const renderer2 = createBoardRenderer(lit);
  renderer2.addGlow([{ x: 1, y: 18 }], 'T');
  lit.ctx.globalCompositeOperation = 'source-over';
  renderer2.draw(game, { reducedMotion: false, dt: 16 });
  assert.ok(lit.stats.lighterFills > 0);
});
