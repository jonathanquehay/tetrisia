import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  SPRING_SHAKE,
  OMEGA0,
  OMEGA_D,
  ZETA,
  FREQ_HZ,
  createSpringShake,
} from '../js/spring-shake.js';
import { createEffects } from '../js/effects.js';

const CELLS = [
  { x: 4, y: 5 },
  { x: 3, y: 6 },
  { x: 4, y: 6 },
  { x: 5, y: 6 },
];

function createStubCanvas() {
  const gradient = { addColorStop() {} };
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
    roundRect() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    closePath() {},
    translate() {},
    rotate() {},
    stroke() {},
    fillRect() {},
    fillText() {},
    drawImage() {},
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

function sample(shake, frames, dt = 2) {
  const xs = [];
  for (let i = 0; i < frames; i += 1) {
    shake.update(dt);
    xs.push(shake.getState().x);
  }
  return xs;
}

test('los parámetros por defecto forman un resorte subamortiguado', () => {
  assert.ok(OMEGA0 > 0);
  assert.ok(ZETA > 0 && ZETA < 1, `zeta: ${ZETA}`);
  assert.ok(OMEGA_D > 0 && OMEGA_D < OMEGA0);
  assert.ok(FREQ_HZ > 5 && FREQ_HZ < 8, `frecuencia: ${FREQ_HZ}`);
  assert.ok(Math.abs(FREQ_HZ - OMEGA_D / (2 * Math.PI)) < 1e-9);
  assert.equal(SPRING_SHAKE.MASS, 1);
});

test('el pico visible está al nivel de la amplitud pedida', () => {
  const shake = createSpringShake();
  shake.impulse(12, { dirX: 1, dirY: 0 });

  let peak = 0;
  for (let i = 0; i < 200; i += 1) {
    shake.update(1);
    peak = Math.max(peak, shake.getState().x);
  }

  assert.ok(peak >= 10, `pico demasiado pequeño: ${peak}`);
  assert.ok(peak <= 30, `pico fuera del clamp: ${peak}`);
});

test('sin impulso no hay movimiento ni transform', () => {
  const shake = createSpringShake();

  assert.equal(shake.isActive(), false);
  assert.equal(shake.update(16), false);
  assert.deepEqual(shake.getRenderOffset(), { x: 0, y: 0 });
  assert.equal(shake.getState().x, 0);
  assert.equal(shake.getState().vx, 0);
});

test('un impulso arranca el movimiento en la dirección pedida', () => {
  const shake = createSpringShake();

  assert.equal(shake.impulse(10, { dirX: 1, dirY: 0 }), true);
  assert.equal(shake.isActive(), true);
  shake.update(16);

  const state = shake.getState();
  assert.ok(state.x > 0, `x: ${state.x}`);
  assert.ok(Math.abs(state.y) < 1e-9);
  assert.ok(state.renderX > 0);
});

test('el movimiento rebota: cruza cero y vuelve con menos amplitud', () => {
  const shake = createSpringShake();
  shake.impulse(12, { dirX: 1, dirY: 0 });
  const xs = sample(shake, 400);

  const firstPeak = Math.max(...xs.slice(0, 40));
  const firstCross = xs.findIndex((value, index) => index > 5 && value < 0);
  assert.ok(firstCross > 0, 'debe cruzar cero');
  const reboundPeak = Math.max(...xs.slice(firstCross, firstCross + 120));

  assert.ok(reboundPeak > 0.001, `debe rebotar: ${reboundPeak}`);
  assert.ok(reboundPeak < firstPeak, `rebote menor: ${reboundPeak} < ${firstPeak}`);
});

test('cada rebote pierde energía y acaba en reposo exacto', () => {
  const shake = createSpringShake();
  shake.impulse(20, { dirX: 1, dirY: 1 });

  const xs = sample(shake, 1200);
  const positivePeaks = [];
  for (let i = 1; i < xs.length - 1; i += 1) {
    if (xs[i] > xs[i - 1] && xs[i] >= xs[i + 1] && xs[i] > 0.001) positivePeaks.push(xs[i]);
  }

  assert.ok(positivePeaks.length >= 1);
  for (let i = 1; i < positivePeaks.length; i += 1) {
    assert.ok(positivePeaks[i] < positivePeaks[i - 1], 'los picos decrecen');
  }
  assert.equal(shake.isActive(), false);
  assert.deepEqual(shake.getRenderOffset(), { x: 0, y: 0 });
  const state = shake.getState();
  assert.equal(state.x, 0);
  assert.equal(state.y, 0);
  assert.equal(state.vx, 0);
  assert.equal(state.vy, 0);
});

test('dt se acota a 50 ms y los dt inválidos no avanzan', () => {
  const a = createSpringShake();
  const b = createSpringShake();
  a.impulse(15, { dirX: 1 });
  b.impulse(15, { dirX: 1 });

  a.update(1000);
  b.update(50);
  assert.ok(Math.abs(a.getState().x - b.getState().x) < 1e-9);
  assert.ok(Math.abs(a.getState().vx - b.getState().vx) < 1e-9);

  const before = b.getState();
  for (const dt of [0, -10, Number.NaN, undefined]) b.update(dt);
  const after = b.getState();
  assert.equal(after.x, before.x);
  assert.equal(after.vx, before.vx);
});

test('amplitudes enormes o inválidas quedan acotadas', () => {
  const shake = createSpringShake();

  assert.equal(shake.impulse(Number.NaN), false);
  assert.equal(shake.impulse(-5), false);
  shake.impulse(1e9, { dirX: 1, dirY: 1 });
  for (let i = 0; i < 400; i += 1) {
    shake.update(16);
    const state = shake.getState();
    for (const key of ['x', 'y', 'vx', 'vy', 'renderX', 'renderY']) {
      assert.ok(Number.isFinite(state[key]), `${key} finito`);
    }
    assert.ok(Math.abs(state.renderX) <= 22 + 1e-9);
    assert.ok(Math.abs(state.renderY) <= 16 + 1e-9);
  }
});

test('la escala móvil amplía la salida pero respeta su clamp', () => {
  const shake = createSpringShake({ scaleX: 1.8, scaleY: 1.35, maxX: 28, maxY: 22 });

  shake.impulse(1000, { dirX: 1, dirY: 0 });
  shake.update(16);

  const state = shake.getState();
  assert.ok(Math.abs(state.renderX) <= 28 + 1e-9);
  assert.ok(Math.abs(state.renderX) > 22, `debe superar el límite de escritorio: ${state.renderX}`);
});

test('un impulso nulo usa la vertical por defecto', () => {
  const shake = createSpringShake();
  shake.impulse(10, { dirX: 0, dirY: 0 });
  shake.update(16);
  assert.ok(shake.getState().y > 0);
  assert.ok(Math.abs(shake.getState().x) < 1e-9);
});

test('stop vuelve a cero y detiene la animación', () => {
  const shake = createSpringShake();
  shake.impulse(20, { dirX: 1, dirY: 1 });
  shake.update(30);
  shake.stop();

  assert.equal(shake.isActive(), false);
  assert.deepEqual(shake.getRenderOffset(), { x: 0, y: 0 });
  assert.equal(shake.update(16), false);
});

test('el hard drop sin distancia no sacude y con distancia sí', () => {
  const container = { style: { transform: '' } };
  const effects = createEffects(createStubCanvas(), { container });

  effects.handle('harddrop', { type: 'T', cells: CELLS, distance: 0 });
  effects.update(16);
  assert.equal(container.style.transform, '');

  effects.handle('harddrop', { type: 'T', cells: CELLS, distance: 6 });
  effects.update(16);
  assert.match(container.style.transform, /translate3d\(/);
});

test('la sacudida no muta el juego y el Tetris pega más que una línea', () => {
  const container = { style: { transform: '' } };
  const effects = createEffects(createStubCanvas(), { container });
  const game = createFakeGame();
  const snapshot = JSON.stringify(game);
  const read = () => {
    const match = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(container.style.transform);
    return match ? Math.hypot(Number(match[1]), Number(match[2])) : 0;
  };

  effects.handle('lines', { rows: [19], colors: [Array(10).fill('I')], count: 1 });
  effects.update(33);
  const single = read();
  effects.reset();

  effects.handle('lines', {
    rows: [16, 17, 18, 19],
    colors: Array.from({ length: 4 }, () => Array(10).fill('I')),
    count: 4,
  });
  effects.update(33);
  const tetris = read();

  assert.ok(single > 0);
  assert.ok(tetris > single * 2, `Tetris ${tetris} vs simple ${single}`);
  assert.equal(JSON.stringify(game), snapshot);
});

test('game over y reset cancelan la sacudida en curso', () => {
  const container = { style: { transform: '' } };
  const effects = createEffects(createStubCanvas(), { container });

  effects.handle('lines', { rows: [19], colors: [Array(10).fill('I')], count: 4 });
  effects.update(16);
  assert.notEqual(container.style.transform, '');

  effects.handle('gameover', {});
  assert.equal(container.style.transform, '');

  effects.handle('lines', { rows: [19], colors: [Array(10).fill('I')], count: 4 });
  effects.update(16);
  effects.reset();
  assert.equal(container.style.transform, '');
});

test('con movimiento reducido no se escribe ningún transform', () => {
  const original = globalThis.matchMedia;
  globalThis.matchMedia = (query) => ({
    matches: query.includes('prefers-reduced-motion'),
    addEventListener() {},
    removeEventListener() {},
  });

  try {
    const container = { style: { transform: '' } };
    const effects = createEffects(createStubCanvas(), { container });
    effects.handle('lines', { rows: [19], colors: [Array(10).fill('I')], count: 4 });
    effects.update(16);

    assert.equal(container.style.transform, '');
    assert.equal(effects.getQuality().reduced, true);
  } finally {
    if (original === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = original;
  }
});

test('tras el reposo el transform vuelve a cadena vacía', () => {
  const container = { style: { transform: '' } };
  const effects = createEffects(createStubCanvas(), { container });

  effects.handle('lines', { rows: [19], colors: [Array(10).fill('I')], count: 4 });
  for (let i = 0; i < 80; i += 1) effects.update(50);

  assert.equal(container.style.transform, '');
});

test('sin impulso angular no hay inclinación', () => {
  const shake = createSpringShake();

  assert.deepEqual(shake.getTilt(), { pitch: 0, yaw: 0, vPitch: 0, vYaw: 0 });
  const transform = shake.getRenderTransform();
  assert.ok(transform.startsWith(`perspective(${SPRING_SHAKE.PERSPECTIVE_PX}px) translate3d(`));
  assert.ok(transform.includes('rotateX(0deg) rotateY(0deg)'));
});

test('dirY inclina en X (retroceso) y dirX en Y (lateral)', () => {
  const pitch = createSpringShake();
  pitch.tiltImpulse(1, { dirX: 0, dirY: 1 });
  pitch.update(16);
  assert.ok(pitch.getState().rx > 0);
  assert.ok(Math.abs(pitch.getState().ry) < 1e-9);

  const yaw = createSpringShake();
  yaw.tiltImpulse(1, { dirX: 1, dirY: 0 });
  yaw.update(16);
  assert.ok(yaw.getState().ry > 0);
  assert.ok(Math.abs(yaw.getState().rx) < 1e-9);
});

test('la inclinación rebota y termina exacta en cero', () => {
  const shake = createSpringShake();
  shake.tiltImpulse(1, { dirX: 1, dirY: 1 });

  let peak = 0;
  let crossed = false;
  let last = 0;
  for (let i = 0; i < 2000; i += 1) {
    shake.update(1);
    const yaw = shake.getState().ry;
    peak = Math.max(peak, Math.abs(yaw));
    if (last > 0 && yaw < 0) crossed = true;
    last = yaw;
    if (!shake.isActive()) break;
  }

  assert.ok(peak > 0.1, `pico: ${peak}`);
  assert.equal(crossed, true, 'debe cruzar cero');
  assert.equal(shake.isActive(), false);
  assert.equal(shake.getState().rx, 0);
  assert.equal(shake.getState().ry, 0);
});

test('el ángulo se acota a 1,5° (2° en puntero grueso)', () => {
  for (const [options, limit] of [[{}, 3.5], [{ maxTiltDeg: 5 }, 5]]) {
    const shake = createSpringShake(options);
    shake.tiltImpulse(90, { dirX: 1, dirY: 1 });
    for (let i = 0; i < 400; i += 1) {
      shake.update(16);
      const state = shake.getState();
      assert.ok(Math.abs(state.rx) <= limit + 1e-9, `rx ${state.rx}`);
      assert.ok(Math.abs(state.ry) <= limit + 1e-9, `ry ${state.ry}`);
    }
  }
});

test('la velocidad angular está acotada', () => {
  const shake = createSpringShake({ tiltMaxVelocity: 5 });
  shake.tiltImpulse(90, { dirX: 1, dirY: 1 });

  for (let i = 0; i < 100; i += 1) {
    shake.update(1);
    const state = shake.getState();
    assert.ok(Math.abs(state.vrx) <= 5 + 1e-9);
    assert.ok(Math.abs(state.vry) <= 5 + 1e-9);
  }
});

test('amplitudes angulares inválidas se ignoran', () => {
  const shake = createSpringShake();

  assert.equal(shake.tiltImpulse(0), false);
  assert.equal(shake.tiltImpulse(-1), false);
  assert.equal(shake.tiltImpulse(Number.NaN), false);
  assert.equal(shake.tiltImpulse(Infinity), false);
  assert.equal(shake.getState().active, false);
});

test('el dt de la inclinación también se acota a 50 ms', () => {
  const a = createSpringShake();
  const b = createSpringShake();
  a.tiltImpulse(1, { dirX: 1 });
  b.tiltImpulse(1, { dirX: 1 });

  a.update(1000);
  b.update(50);
  assert.ok(Math.abs(a.getState().ry - b.getState().ry) < 1e-9);
});

test('getRenderTransform compone perspective, traslación y rotaciones en orden', () => {
  const shake = createSpringShake();
  shake.impulse(10, { dirX: 1 });
  shake.tiltImpulse(1, { dirX: 1, dirY: 1 });
  shake.update(16);

  const transform = shake.getRenderTransform();
  assert.ok(transform.startsWith(`perspective(${SPRING_SHAKE.PERSPECTIVE_PX}px) translate3d(`));
  assert.ok(transform.indexOf('rotateX(') < transform.indexOf('rotateY('));
  assert.match(transform, /rotateX\(-?[\d.]+deg\) rotateY\(-?[\d.]+deg\)$/);
  assert.ok(!transform.includes('scale'), 'sin scale');
  assert.ok(!transform.includes('skew'), 'sin skew');
});

test('stop limpia también la inclinación', () => {
  const shake = createSpringShake();
  shake.tiltImpulse(1, { dirX: 1, dirY: 1 });
  shake.update(30);
  shake.stop();

  assert.equal(shake.getState().rx, 0);
  assert.equal(shake.getState().ry, 0);
  assert.equal(shake.getState().vrx, 0);
  assert.equal(shake.getState().vry, 0);
});

test('la misión inclina el tablero de forma leve', () => {
  const container = { style: { transform: '' } };
  const effects = createEffects(createStubCanvas(), { container });

  effects.handle('mission', {});
  effects.update(16);

  const transform = container.style.transform;
  const pitch = /rotateX\((-?[\d.]+)deg\)/.exec(transform);
  const yaw = /rotateY\((-?[\d.]+)deg\)/.exec(transform);
  assert.ok(pitch && Math.abs(Number(pitch[1])) > 0, `pitch: ${transform}`);
  assert.ok(yaw && Math.abs(Number(yaw[1])) > 0, `yaw: ${transform}`);
});

test('el hard drop sin distancia no inclina y con distancia sí', () => {
  const container = { style: { transform: '' } };
  const effects = createEffects(createStubCanvas(), { container });

  effects.handle('harddrop', { type: 'T', cells: CELLS, distance: 0 });
  effects.update(16);
  assert.equal(container.style.transform, '');

  effects.handle('harddrop', { type: 'T', cells: CELLS, distance: 6 });
  effects.update(16);
  const pitch = /rotateX\((-?[\d.]+)deg\)/.exec(container.style.transform);
  assert.ok(pitch && Math.abs(Number(pitch[1])) > 0);
});

test('un Tetris inclina más que una línea y el sentido lateral alterna', () => {
  const container = { style: { transform: '' } };
  const effects = createEffects(createStubCanvas(), { container });
  const readYaw = () => {
    const match = /rotateY\((-?[\d.]+)deg\)/.exec(container.style.transform);
    return match ? Number(match[1]) : 0;
  };

  effects.handle('lines', { rows: [19], colors: [Array(10).fill('I')], count: 1 });
  effects.update(16);
  const singleYaw = readYaw();
  // Deja que la primera inclinación se asiente antes de medir la segunda.
  for (let i = 0; i < 60; i += 1) effects.update(50);

  effects.handle('lines', {
    rows: [16, 17, 18, 19],
    colors: Array.from({ length: 4 }, () => Array(10).fill('I')),
    count: 4,
  });
  effects.update(16);
  const tetrisYaw = readYaw();

  assert.ok(Math.abs(tetrisYaw) > Math.abs(singleYaw) * 2, `${tetrisYaw} vs ${singleYaw}`);
  assert.ok(singleYaw * tetrisYaw < 0, 'el sentido lateral alterna');
});

test('game over limpia la inclinación en curso', () => {
  const container = { style: { transform: '' } };
  const effects = createEffects(createStubCanvas(), { container });

  effects.handle('lines', { rows: [19], colors: [Array(10).fill('I')], count: 4 });
  effects.update(16);
  assert.notEqual(container.style.transform, '');

  effects.handle('gameover', {});
  assert.equal(container.style.transform, '');
});

test('con movimiento reducido la inclinación no se escribe', () => {
  const original = globalThis.matchMedia;
  globalThis.matchMedia = (query) => ({
    matches: query.includes('prefers-reduced-motion'),
    addEventListener() {},
    removeEventListener() {},
  });

  try {
    const container = { style: { transform: '' } };
    const effects = createEffects(createStubCanvas(), { container });
    effects.handle('mission', {});
    effects.handle('lines', { rows: [19], colors: [Array(10).fill('I')], count: 4 });
    effects.update(16);
    assert.equal(container.style.transform, '');
  } finally {
    if (original === undefined) delete globalThis.matchMedia;
    else globalThis.matchMedia = original;
  }
});
