import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FIXED_MISSIONS,
  MISSION_TYPES,
  createMissionTracker,
  missionForLevel,
  randomMission,
} from '../js/missions.js';

test('la lista fija empieza en limpiar cinco líneas sencillas', () => {
  const tracker = createMissionTracker({ random: () => 0 });
  const state = tracker.getProgress();

  assert.equal(FIXED_MISSIONS.length, 5);
  assert.equal(state.level, 1);
  assert.equal(state.mission.type, 'singles');
  assert.equal(state.target, 5);
  assert.equal(state.progress, 0);
  assert.equal(state.finished, false);
  assert.match(state.mission.text, /5 líneas sencillas/);
});

test('la primera misión solo cuenta limpiezas de una línea', () => {
  const tracker = createMissionTracker({ random: () => 0 });

  assert.equal(tracker.handle('linesCleared', { count: 2, combo: 1 }).progress, 0);
  assert.equal(tracker.handle('linesCleared', { count: 4, combo: 2 }).progress, 0);
  assert.equal(tracker.handle('linesCleared', { count: 3, combo: 3 }).progress, 0);
  assert.equal(tracker.handle('linesCleared', { count: 1, combo: 4 }).progress, 1);
  assert.equal(tracker.handle('linesCleared', { count: 1, combo: 5 }).progress, 2);
});

test('una misión se completa solo al llegar al objetivo', () => {
  const tracker = createMissionTracker({ random: () => 0 });

  for (let i = 1; i <= 4; i += 1) {
    const result = tracker.handle('linesCleared', { count: 1, combo: 1, score: i * 100 });
    assert.equal(result.completed, false);
    assert.equal(result.progress, i);
  }

  const result = tracker.handle('linesCleared', { count: 1, combo: 1, score: 500 });
  assert.equal(result.completed, true);
  assert.equal(result.progress, 5);
  assert.equal(result.ratio, 1);
  assert.equal(result.finished, true);

  const repeated = tracker.handle('linesCleared', { count: 4, combo: 2, score: 900 });
  assert.equal(repeated.completed, false);
  assert.equal(repeated.progress, 5);
});

test('el excedente se descarta y la siguiente misión empieza en cero', () => {
  const tracker = createMissionTracker({ random: () => 0 });

  for (let i = 1; i <= 4; i += 1) {
    const result = tracker.handle('linesCleared', { count: 1, combo: i, score: i * 100 });
    assert.equal(result.progress, i);
    assert.equal(result.completed, false);
  }

  const second = tracker.handle('linesCleared', { count: 1, combo: 5, score: 500 });
  assert.equal(second.completed, true);
  assert.equal(second.progress, 5);

  // Un evento extra tras completar no debe desbordar el objetivo.
  const overflow = tracker.handle('linesCleared', { count: 4, combo: 6, score: 900 });
  assert.equal(overflow.completed, false);
  assert.equal(overflow.progress, 5);

  const next = tracker.start(2);
  assert.equal(next.mission.type, 'doubles');
  assert.equal(next.progress, 0);
  assert.equal(next.finished, false);
});

test('los dobles se cuentan por cantidad exacta de líneas', () => {
  const tracker = createMissionTracker({ random: () => 0 });
  tracker.start(2);

  assert.equal(tracker.handle('linesCleared', { count: 1, combo: 1 }).progress, 0);
  assert.equal(tracker.handle('linesCleared', { count: 3, combo: 2 }).progress, 0);
  assert.equal(tracker.handle('linesCleared', { count: 2, combo: 3 }).progress, 1);

  const result = tracker.handle('linesCleared', { count: 2, combo: 4 });
  assert.equal(result.completed, true);
  assert.equal(result.progress, 2);
});

test('la misión de puntos usa la puntuación total', () => {
  const tracker = createMissionTracker({ random: () => 0 });
  tracker.start(3);

  assert.equal(tracker.handle('linesCleared', { count: 1, score: 1999 }).progress, 1999);
  const result = tracker.handle('linesCleared', { count: 1, score: 2000 });
  assert.equal(result.completed, true);
  assert.equal(result.progress, 2000);
});

test('el combo sube, se reinicia sin líneas y completa en x3', () => {
  const tracker = createMissionTracker({ random: () => 0 });
  tracker.start(4);

  assert.equal(tracker.handle('lock', { combo: 1 }).progress, 1);
  assert.equal(tracker.handle('lock', { combo: 2 }).progress, 2);
  assert.equal(tracker.handle('lock', { combo: 0 }).progress, 0);

  const result = tracker.handle('linesCleared', { count: 1, combo: 3 });
  assert.equal(result.completed, true);
  assert.equal(result.progress, 3);
});

test('un Tetris cuenta como un Tetris, no como cuatro misiones', () => {
  const tracker = createMissionTracker({ random: () => 0 });
  tracker.start(5);

  assert.equal(tracker.handle('linesCleared', { count: 1, combo: 1 }).progress, 0);

  const result = tracker.handle('linesCleared', { count: 4, combo: 2 });
  assert.equal(result.completed, true);
  assert.equal(result.progress, 1);
});

test('la misión de supervivencia avanza con los ticks', () => {
  const tracker = createMissionTracker({
    levels: [{ type: 'survive', target: 2, text: 'Sobrevive 2 segundos' }],
  });

  assert.equal(tracker.handle('tick', { dt: 1000 }).progress, 1);
  assert.equal(tracker.handle('tick', { dt: 999 }).completed, false);
  const result = tracker.handle('tick', { dt: 1 });
  assert.equal(result.completed, true);
  assert.equal(result.progress, 2);
});

test('la misión sin rotar reinicia el progreso al pasarse del límite', () => {
  const tracker = createMissionTracker({
    levels: [{ type: 'noRotate', target: 3, limit: 2 }],
  });

  tracker.handle('rotate', {});
  tracker.handle('rotate', {});
  assert.equal(tracker.handle('linesCleared', { count: 1 }).progress, 1);

  const reset = tracker.handle('rotate', {});
  assert.equal(reset.progress, 0);
  assert.equal(reset.rotations, 0);

  assert.equal(tracker.handle('linesCleared', { count: 2 }).progress, 2);
  const result = tracker.handle('linesCleared', { count: 1 });
  assert.equal(result.completed, true);
  assert.equal(result.progress, 3);
});

test('reset vuelve al nivel uno y a la primera misión', () => {
  const tracker = createMissionTracker({ random: () => 0 });
  tracker.handle('linesCleared', { count: 2 });
  tracker.start(4);
  tracker.handle('linesCleared', { count: 1, combo: 2 });

  const state = tracker.reset();
  assert.equal(state.level, 1);
  assert.equal(state.mission.type, 'singles');
  assert.equal(state.progress, 0);
  assert.equal(state.finished, false);
});

test('las misiones aleatorias crecen con el nivel', () => {
  assert.equal(randomMission(6, () => 0).type, 'lines');
  assert.equal(randomMission(6, () => 0).target, 6);
  assert.ok(randomMission(20, () => 0).target > 6);
  assert.equal(missionForLevel(2, () => 0).type, 'doubles');
});

test('todos los tipos aleatorios tienen un objetivo positivo', () => {
  for (let i = 0; i < MISSION_TYPES.length; i += 1) {
    const roll = (i + 0.5) / MISSION_TYPES.length;
    const mission = randomMission(9, () => roll);
    assert.equal(mission.type, MISSION_TYPES[i]);
    assert.ok(mission.target >= 1);
    if (mission.type === 'noRotate') assert.ok(mission.limit >= 1);
  }
});
