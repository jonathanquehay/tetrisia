import { Game } from './game.js?v=022';
import { createEffects } from './effects.js?v=022';
import { createInput } from './input.js?v=022';
import { createAudio } from './audio.js?v=022';
import { createTouchControls } from './touch.js?v=022';
import { createBoardRenderer, createPreviewRenderer } from './render.js?v=022';
import { createMissionTracker } from './missions.js?v=022';
import { createViewportLock } from './viewport-lock.js?v=022';
import { createPulse } from './pulse.js?v=022';
import { createFallMotion } from './fall-motion.js?v=022';
import { createLineCollapse } from './line-collapse.js?v=022';
import { createLockSettle } from './lock-settle.js?v=022';

const game = new Game();

const playfield = document.querySelector('.playfield');
const boardArea = document.querySelector('.board-area');

// Antes de medir el tablero: fija la altura táctil y bloquea el zoom del
// navegador (pinch, doble toque, menú contextual por pulsación larga).
const viewportLock = createViewportLock({ surface: playfield });

const boardRenderer = createBoardRenderer(document.getElementById('board'), { cellSize: 30 });
const effects = createEffects(document.getElementById('effects'), {
  width: boardRenderer.width,
  height: boardRenderer.height,
  columns: boardRenderer.columns,
  rows: boardRenderer.rows,
  cellSize: boardRenderer.cellSize,
  container: document.querySelector('.board-render-layer'),
});

// El tablero es el protagonista: puede crecer hasta 1,5 × el tamaño lógico de
// 300 px (450 px) y, en móvil, lo limita la altura disponible. La prioridad es
// ocupar todo el espacio libre entre el HUD de una fila y el pad de 4 botones.
const MAX_BOARD_WIDTH = Math.round(boardRenderer.width * 1.5);

// Ajusta el tablero al espacio disponible sin romper la proporción 1:2 (letterboxing)
// y sincroniza el backing store de los canvas con el tamaño CSS y el DPR.
function syncCanvasSize() {
  if (!boardArea || !playfield) return;
  const rect = boardArea.getBoundingClientRect();
  if (!(rect.width > 0) || !(rect.height > 0)) return;

  const width = Math.floor(Math.min(rect.width, MAX_BOARD_WIDTH, rect.height / 2));
  const height = Math.round(width * 2);
  if (width <= 0 || height <= 0) return;

  playfield.style.width = `${width}px`;
  playfield.style.height = `${height}px`;
  boardRenderer.resize(width, height);
  boardRenderer.resetGlow();
  effects.resize(width, height);
}

let canvasSyncPending = false;
function requestCanvasSync() {
  if (canvasSyncPending) return;
  canvasSyncPending = true;
  const run = () => {
    canvasSyncPending = false;
    syncCanvasSize();
  };
  if (typeof globalThis.requestAnimationFrame === 'function') {
    globalThis.requestAnimationFrame(run);
  } else {
    run();
  }
}

window.addEventListener('resize', requestCanvasSync);
window.addEventListener('orientationchange', requestCanvasSync);
window.addEventListener('load', requestCanvasSync);
globalThis.visualViewport?.addEventListener('resize', requestCanvasSync);
syncCanvasSize();

const audio = createAudio();
const missions = createMissionTracker();
const pulse = createPulse();
// Descenso fluido: interpola solo el dibujo de la pieza activa.
const fallMotion = createFallMotion();
// Colapso de filas: interpola solo el dibujo de la pila tras limpiar líneas.
const lineCollapse = createLineCollapse({ height: game.height });
// Asentamiento elástico: interpola solo el dibujo de la pieza recién bloqueada.
const lockSettle = createLockSettle({ columns: boardRenderer.columns, rows: boardRenderer.rows });
const reducedMotionQuery = typeof globalThis.matchMedia === 'function'
  ? globalThis.matchMedia('(prefers-reduced-motion: reduce)')
  : null;
let missionState = missions.getProgress();
let missionToastTimer = null;

for (const name of ['lock', 'lines', 'linesCleared', 'harddrop', 'gameover', 'reset']) {
  game.on(name, (payload) => effects.handle(name, payload));
}

for (const name of ['move', 'rotate', 'hold', 'lock', 'lines', 'harddrop', 'levelup', 'gameover', 'reset']) {
  game.on(name, (payload) => audio.handle(name, payload));
}

function boardIsDangerous() {
  let top = game.height;
  for (let y = 0; y < game.height; y += 1) {
    if (game.board.grid[y].some((cell) => cell !== null)) {
      top = y;
      break;
    }
  }
  const occupied = game.height - top;
  return occupied >= Math.ceil(game.height * 0.7);
}

function syncMusicState() {
  if (game.status === 'gameover') {
    audio.setMusicState('gameover');
    return;
  }
  audio.setMusicState(boardIsDangerous() ? 'danger' : 'playing');
}

game.on('lock', (payload) => {
  if (!payload || !payload.cleared) syncMusicState();
  // Con limpieza manda el colapso de filas; sin limpieza, la pieza se asienta.
  if (payload && payload.cleared === 0) {
    lockSettle.start({ cells: payload.cells, type: payload.type });
    boardRenderer.addGlow(payload.cells, payload.type);
  }
});
game.on('lines', syncMusicState);
game.on('lines', (payload) => lineCollapse.start(payload && payload.rows));
game.on('lines', () => lockSettle.reset());
game.on('gameover', () => audio.setMusicState('gameover'));
game.on('reset', syncMusicState);

audio.setMusicState('playing');

// Handle de depuración para verificación manual y pruebas de navegador.
globalThis.__tetris = { game, effects, audio, boardRenderer, missions, pulse, viewportLock };
const nextRenderer = createPreviewRenderer(document.getElementById('next'), {
  cellSize: 22,
  columns: 4,
  rows: 4,
});
const holdRenderer = createPreviewRenderer(document.getElementById('hold'), {
  cellSize: 22,
  columns: 4,
  rows: 4,
});

const ui = {
  score: document.querySelector('[data-score]'),
  level: document.querySelector('[data-level]'),
  lines: document.querySelector('[data-lines]'),
  overlay: document.getElementById('overlay'),
  finalScore: document.getElementById('final-score'),
  nextCard: document.getElementById('next-card'),
  holdCard: document.getElementById('hold-card'),
  missionCard: document.getElementById('mission-card'),
  missionLevel: document.querySelector('[data-mission-level]'),
  missionText: document.querySelector('[data-mission-text]'),
  missionCount: document.querySelector('[data-mission-count]'),
  missionFill: document.querySelector('[data-mission-fill]'),
  missionBar: document.querySelector('[data-mission-bar]'),
  missionToast: document.getElementById('mission-toast'),
};

const numberFormat = new Intl.NumberFormat('es-ES');
let hudSignature = '';

function hideMissionToast() {
  if (missionToastTimer !== null) {
    clearTimeout(missionToastTimer);
    missionToastTimer = null;
  }
  if (!ui.missionToast) return;
  ui.missionToast.classList.remove('is-visible');
  ui.missionToast.hidden = true;
}

function showMissionToast() {
  if (!ui.missionToast) return;
  if (missionToastTimer !== null) clearTimeout(missionToastTimer);
  ui.missionToast.hidden = false;
  ui.missionToast.classList.remove('is-visible');
  // Reinicia la transición aunque el mensaje anterior siga visible.
  void ui.missionToast.offsetWidth;
  ui.missionToast.classList.add('is-visible');
  missionToastTimer = setTimeout(() => {
    missionToastTimer = null;
    hideMissionToast();
  }, 1600);
}

// Una misma jugada puede emitir varios eventos (lock y linesCleared). Al
// completar una misión se bloquean los eventos restantes de esa jugada para
// que el excedente no cuente en la misión siguiente; el tick del frame lo
// vuelve a habilitar.
let missionEventLock = false;

function handleMissionEvent(name, payload) {
  if (name === 'tick') missionEventLock = false;
  if (missionEventLock) return;

  const result = missions.handle(name, payload);
  missionState = missions.getProgress();
  if (!result.completed) return;

  missionEventLock = true;
  const nextLevel = game.level + 1;
  showMissionToast();
  audio.play('mission');
  effects.handle('mission', {});
  game.setLevel(nextLevel);
  missions.start(nextLevel);
  missionState = missions.getProgress();
  hudSignature = '';
}

for (const name of ['linesCleared', 'lock', 'tick', 'rotate']) {
  game.on(name, (payload) => handleMissionEvent(name, payload));
}

game.on('reset', () => {
  missionEventLock = false;
  missions.reset(1);
  missionState = missions.getProgress();
  hideMissionToast();
  hudSignature = '';
});
game.on('gameover', hideMissionToast);

function syncMissionHud() {
  if (!missionState.mission) return;
  const { mission, progress, target, ratio } = missionState;
  if (ui.missionLevel) ui.missionLevel.textContent = `Nivel ${game.level}`;
  if (ui.missionText) ui.missionText.textContent = mission.text;
  if (ui.missionCount) ui.missionCount.textContent = `${progress}/${target}`;
  if (ui.missionFill) ui.missionFill.style.width = `${Math.round(ratio * 100)}%`;
  if (ui.missionBar) {
    ui.missionBar.setAttribute('aria-valuemax', String(target));
    ui.missionBar.setAttribute('aria-valuenow', String(progress));
    ui.missionBar.setAttribute('aria-valuetext', `${progress} de ${target}`);
  }
}

const soundToggle = document.getElementById('sound-toggle');

function syncSoundButton() {
  const muted = audio.isMuted();
  soundToggle.setAttribute('aria-pressed', String(muted));
  soundToggle.setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar sonido');
}

let audioUnlocked = false;

function unlockAudio() {
  if (audioUnlocked) return;
  audioUnlocked = audio.unlock();
  if (audioUnlocked) {
    window.removeEventListener('pointerdown', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
  }
}

function toggleSound() {
  unlockAudio();
  audio.toggleMute();
  syncSoundButton();
}

soundToggle.addEventListener('click', toggleSound);
window.addEventListener('pointerdown', unlockAudio, { passive: true });
window.addEventListener('keydown', unlockAudio);
window.addEventListener('pagehide', () => audio.destroy(), { once: true });
syncSoundButton();

const TINT_COUNT = 6;

function syncLevelTint() {
  if (!document.body) return;
  const tint = (game.level - 1) % TINT_COUNT;
  const value = String(tint);
  if (document.body.dataset.tint !== value) document.body.dataset.tint = value;
}

function syncHud() {
  const nextType = game.queue[0] ?? null;
  const signature = [
    game.score,
    game.level,
    game.lines,
    nextType ?? '-',
    game.holdType ?? '-',
    game.canHold,
    game.status,
    missionState.mission?.id ?? '-',
    missionState.progress,
    missionState.target,
  ].join('|');

  if (signature === hudSignature) return;
  hudSignature = signature;

  syncLevelTint();
  ui.score.textContent = numberFormat.format(game.score);
  ui.level.textContent = String(game.level);
  ui.lines.textContent = numberFormat.format(game.lines);
  syncMissionHud();

  nextRenderer.draw(nextType);
  holdRenderer.draw(game.holdType);

  ui.nextCard.classList.toggle('is-locked', game.status === 'gameover');
  ui.holdCard.classList.toggle('is-locked', !game.canHold || game.status === 'gameover');

  ui.finalScore.textContent = numberFormat.format(game.score);
  ui.overlay.hidden = game.status !== 'gameover';
  if (touch) touch.sync();
}

let input = null;
let touch = null;

function renderFrame(dt) {
  if (input) input.update(dt);
  if (touch) touch.update(dt);

  const pulseState = pulse.update(dt);
  const reducedMotion = reducedMotionQuery ? reducedMotionQuery.matches : false;
  const pulseValue = reducedMotion ? 0 : pulseState.value;
  if (!reducedMotion && pulseState.beatCrossed && game.status === 'playing') {
    // Pulso ambiental discreto al beat (base para capas visuales/musicales).
    effects.handle('beat', { strength: 0.45, beat: pulseState.beat });
  }

  // El descenso se dibuja hasta una fila por encima y se desliza en 60 ms; la
  // simulación ya movió la pieza, solo cambia el píxel.
  const offsetY = fallMotion.update(game, dt, { reducedMotion });
  lineCollapse.update(dt, { reducedMotion });
  lockSettle.update(dt, { reducedMotion });

  boardRenderer.draw(game, {
    pulse: pulseValue,
    reducedMotion,
    offsetY,
    collapse: lineCollapse,
    settle: lockSettle,
    dt,
  });
  effects.syncGhost(game);
  effects.update(dt, { pulse: pulseValue });
  effects.draw();
  syncHud();
}

function restartGame() {
  if (game.status !== 'gameover') return;
  game.restart();
  afterRestart();
}

function afterRestart() {
  if (input) input.releaseAll();
  if (touch) touch.releaseAll();
  effects.reset();
  pulse.reset();
  fallMotion.reset();
  lineCollapse.reset();
  lockSettle.reset();
  boardRenderer.resetGlow();
  if (game.frameId === null) game.startLoop({ onFrame: renderFrame });
}

input = createInput(game, {
  onMute: toggleSound,
  onRestart: afterRestart,
});

touch = createTouchControls(game, {
  pad: document.getElementById('touch-controls'),
  board: playfield,
  buttons: document.querySelectorAll('#touch-controls [data-action]'),
});

if (globalThis.__tetris) {
  globalThis.__tetris.touch = touch;
  globalThis.__tetris.syncCanvasSize = syncCanvasSize;
  globalThis.__tetris.pulse = pulse;
  globalThis.__tetris.fallMotion = fallMotion;
  globalThis.__tetris.lineCollapse = lineCollapse;
  globalThis.__tetris.lockSettle = lockSettle;
}

game.on('gameover', () => {
  if (input) input.releaseAll();
  if (touch) touch.releaseAll();
  lineCollapse.reset();
  lockSettle.reset();
  boardRenderer.resetGlow();
});

document.getElementById('restart-button')?.addEventListener('click', restartGame);

game.startLoop({ onFrame: renderFrame });
