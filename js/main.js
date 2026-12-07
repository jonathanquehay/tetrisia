import { Game } from './game.js';
import { createEffects } from './effects.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createTouchControls } from './touch.js';
import { createBoardRenderer, createPreviewRenderer } from './render.js';

const game = new Game();

const playfield = document.querySelector('.playfield');
const boardArea = document.querySelector('.board-area');

const boardRenderer = createBoardRenderer(document.getElementById('board'), { cellSize: 30 });
const effects = createEffects(document.getElementById('effects'), {
  width: boardRenderer.width,
  height: boardRenderer.height,
  columns: boardRenderer.columns,
  rows: boardRenderer.rows,
  cellSize: boardRenderer.cellSize,
  container: playfield,
});

const MAX_BOARD_WIDTH = boardRenderer.width;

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

for (const name of ['lock', 'lines', 'harddrop', 'gameover', 'reset']) {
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
});
game.on('lines', syncMusicState);
game.on('gameover', () => audio.setMusicState('gameover'));
game.on('reset', syncMusicState);

audio.setMusicState('playing');

// Handle de depuración para verificación manual y pruebas de navegador.
globalThis.__tetris = { game, effects, audio, boardRenderer };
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
};

const numberFormat = new Intl.NumberFormat('es-ES');
let hudSignature = '';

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
  ].join('|');

  if (signature === hudSignature) return;
  hudSignature = signature;

  ui.score.textContent = numberFormat.format(game.score);
  ui.level.textContent = String(game.level);
  ui.lines.textContent = numberFormat.format(game.lines);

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
  boardRenderer.draw(game);
  effects.syncGhost(game);
  effects.update(dt);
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
}

game.on('gameover', () => {
  if (input) input.releaseAll();
  if (touch) touch.releaseAll();
});

document.getElementById('restart-button')?.addEventListener('click', restartGame);

game.startLoop({ onFrame: renderFrame });
