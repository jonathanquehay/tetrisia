import { Game } from './game.js?v=023';
import { createEffects } from './effects.js?v=023';
import { createInput } from './input.js?v=023';
import { createAudio } from './audio.js?v=023';
import { createTouchControls } from './touch.js?v=023';
import { createBoardRenderer, createPreviewRenderer } from './render.js?v=023';
import { createMissionTracker } from './missions.js?v=023';
import { createViewportLock } from './viewport-lock.js?v=023';
import { createPulse } from './pulse.js?v=023';
import { createFallMotion } from './fall-motion.js?v=023';
import { createLineCollapse } from './line-collapse.js?v=023';
import { createLockSettle } from './lock-settle.js?v=023';
import { createEraManager, ERA_ARCADE, ERA_NEON, ERA_RETRO, getEraTheme } from './eras.js?v=023';

const game = new Game();
const playfield = document.querySelector('.playfield');
const boardArea = document.querySelector('.board-area');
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

const MAX_BOARD_WIDTH = Math.round(boardRenderer.width * 1.5);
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
  const run = () => { canvasSyncPending = false; syncCanvasSize(); };
  if (typeof globalThis.requestAnimationFrame === 'function') globalThis.requestAnimationFrame(run); else run();
}
window.addEventListener('resize', requestCanvasSync);
window.addEventListener('orientationchange', requestCanvasSync);
window.addEventListener('load', requestCanvasSync);
globalThis.visualViewport?.addEventListener('resize', requestCanvasSync);
syncCanvasSize();

const audio = createAudio();
const missions = createMissionTracker();
const eraManager = createEraManager();
const pulse = createPulse();
const fallMotion = createFallMotion();
const lineCollapse = createLineCollapse({ height: game.height });
const lockSettle = createLockSettle({ columns: boardRenderer.columns, rows: boardRenderer.rows });
const reducedMotionQuery = typeof globalThis.matchMedia === 'function' ? globalThis.matchMedia('(prefers-reduced-motion: reduce)') : null;
let missionState = missions.getProgress();
let missionToastTimer = null;
let missionEventLock = false;
let transitionActive = false;

const nextRenderer = createPreviewRenderer(document.getElementById('next'), { cellSize: 22, columns: 4, rows: 4 });
const holdRenderer = createPreviewRenderer(document.getElementById('hold'), { cellSize: 22, columns: 4, rows: 4 });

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
  eraToast: document.getElementById('era-toast'),
};

const numberFormat = new Intl.NumberFormat('es-ES');
let hudSignature = '';

function currentTheme() { return getEraTheme(eraManager.getEra()); }

function applyEraTheme() {
  const era = eraManager.getEra();
  const theme = currentTheme();
  if (document.body) document.body.dataset.era = era;
  boardRenderer.setTheme(theme);
  nextRenderer.setTheme(theme);
  holdRenderer.setTheme(theme);
  effects.setTheme(theme);
  audio.setEra(era);
}

applyEraTheme();

function hideMissionToast() {
  if (missionToastTimer !== null) { clearTimeout(missionToastTimer); missionToastTimer = null; }
  if (!ui.missionToast) return;
  ui.missionToast.classList.remove('is-visible');
  ui.missionToast.hidden = true;
}
function showMissionToast(text = 'Misión cumplida', ms = 1600) {
  if (!ui.missionToast) return;
  ui.missionToast.textContent = text;
  if (missionToastTimer !== null) clearTimeout(missionToastTimer);
  ui.missionToast.hidden = false;
  ui.missionToast.classList.remove('is-visible');
  void ui.missionToast.offsetWidth;
  ui.missionToast.classList.add('is-visible');
  missionToastTimer = setTimeout(() => { missionToastTimer = null; hideMissionToast(); }, ms);
}

function showEraToast(title, subtitle, ms = 1600) {
  if (!ui.eraToast) { showMissionToast(`${title} — ${subtitle}`, ms); return; }
  ui.eraToast.innerHTML = `<strong>${title}</strong><span>${subtitle}</span>`;
  ui.eraToast.hidden = false;
  ui.eraToast.classList.remove('is-visible');
  void ui.eraToast.offsetWidth;
  ui.eraToast.classList.add('is-visible');
  setTimeout(() => { ui.eraToast?.classList.remove('is-visible'); if (ui.eraToast) ui.eraToast.hidden = true; }, ms);
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

function boardIsDangerous() {
  let top = game.height;
  for (let y = 0; y < game.height; y += 1) { if (game.board.grid[y].some((cell) => cell !== null)) { top = y; break; } }
  const occupied = game.height - top;
  return occupied >= Math.ceil(game.height * 0.7);
}
function syncMusicState() { if (game.status === 'gameover') { audio.setMusicState('gameover'); return; } audio.setMusicState(boardIsDangerous() ? 'danger' : 'playing'); }

for (const name of ['lock', 'lines', 'linesCleared', 'harddrop', 'gameover', 'reset']) {
  game.on(name, (payload) => effects.handle(name, payload));
}
for (const name of ['move', 'rotate', 'hold', 'lock', 'lines', 'harddrop', 'levelup', 'gameover', 'reset']) {
  game.on(name, (payload) => audio.handle(name, payload));
}
game.on('lock', (payload) => {
  if (!payload || !payload.cleared) syncMusicState();
  if (payload && payload.cleared === 0) { lockSettle.start({ cells: payload.cells, type: payload.type }); boardRenderer.addGlow(payload.cells, payload.type); }
});
game.on('lines', syncMusicState);
game.on('lines', (payload) => lineCollapse.start(payload && payload.rows));
game.on('lines', () => lockSettle.reset());
game.on('gameover', () => audio.setMusicState('gameover'));
game.on('reset', syncMusicState);
audio.setMusicState('playing');

function clearTransientRoundState() {
  if (input) input.releaseAll();
  if (touch) touch.releaseAll();
  effects.reset();
  pulse.reset();
  fallMotion.reset();
  lineCollapse.reset();
  lockSettle.reset();
  boardRenderer.resetGlow();
  hideMissionToast();
}

function resetRoundProgress({ keepEra = true } = {}) {
  missionEventLock = false;
  game.startEraRound({ resetHold: true, emit: false });
  missions.reset(1);
  missionState = missions.getProgress();
  clearTransientRoundState();
  if (!keepEra) { eraManager.reset(); applyEraTheme(); }
  hudSignature = '';
  syncHud();
  syncMusicState();
}

async function runEraTransition(action) {
  if (transitionActive) return;
  const decision = action;
  if (!decision) return;
  if (!eraManager.beginTransition()) return;
  transitionActive = true;
  const reduce = reducedMotionQuery ? reducedMotionQuery.matches : false;

  game.beginTransition();
  if (input) input.releaseAll();
  if (touch) touch.releaseAll();
  showMissionToast(decision.action === 'unlock' ? 'Cambio de era...' : 'Nuevo ciclo...', 700);

  // Fase eléctrica/pixelada breve
  effects.handle('eraUnlock', { era: decision.to, action: decision.action });
  audio.handle('eraUnlock', { era: decision.to, action: decision.action });
  await sleep(reduce ? 120 : 420);

  // Limpieza / reinicio
  resetRoundProgress({ keepEra: true });

  // Aplicar tema si desbloqueo
  if (decision.action === 'unlock') {
    eraManager.setEra(decision.to);
    applyEraTheme();
  }

  // Mensaje
  if (decision.action === 'unlock') {
    if (decision.to === ERA_NEON) showEraToast('NEON OVERDRIVE', 'NEW ERA UNLOCKED', reduce ? 900 : 1500);
    if (decision.to === ERA_RETRO) showEraToast('8-BIT RETRO MODE', 'NEW ERA UNLOCKED', reduce ? 900 : 1500);
  }

  await sleep(reduce ? 120 : 520);
  game.endTransition();
  eraManager.endTransition();
  transitionActive = false;
  syncHud();
}

function maybeTriggerEraUnlock() {
  if (transitionActive || game.status !== 'playing') return;
  const decision = eraManager.evaluateScore(game.score);
  if (!decision) return;
  void runEraTransition(decision);
}

function handleMissionEvent(name, payload) {
  if (name === 'tick') missionEventLock = false;
  if (missionEventLock || transitionActive) return;
  const result = missions.handle(name, payload);
  missionState = missions.getProgress();
  if (!result.completed) return;
  missionEventLock = true;
  const nextLevel = game.level + 1;
  showMissionToast('Misión cumplida');
  audio.play('mission');
  effects.handle('mission', {});
  game.setLevel(nextLevel);
  missions.start(nextLevel);
  missionState = missions.getProgress();
  hudSignature = '';
}

for (const name of ['linesCleared', 'lock', 'tick', 'rotate']) game.on(name, (payload) => handleMissionEvent(name, payload));
game.on('reset', () => { eraManager.reset(); applyEraTheme(); missionEventLock = false; missions.reset(1); missionState = missions.getProgress(); hideMissionToast(); hudSignature = ''; });
game.on('gameover', hideMissionToast);

// Detectar umbrales por score después de eventos que cambian score.
for (const name of ['linesCleared', 'harddrop', 'lock', 'tick']) game.on(name, () => maybeTriggerEraUnlock());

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
function unlockAudio() { if (audioUnlocked) return; audioUnlocked = audio.unlock(); if (audioUnlocked) { window.removeEventListener('pointerdown', unlockAudio); window.removeEventListener('keydown', unlockAudio); } }
function toggleSound() { unlockAudio(); audio.toggleMute(); syncSoundButton(); }
soundToggle.addEventListener('click', toggleSound);
window.addEventListener('pointerdown', unlockAudio, { passive: true });
window.addEventListener('keydown', unlockAudio);
window.addEventListener('pagehide', () => audio.destroy(), { once: true });
syncSoundButton();

const TINT_COUNT = 6;
function syncLevelTint() {
  if (!document.body) return;
  const era = eraManager.getEra();
  if (era !== ERA_ARCADE) { document.body.dataset.tint = 'off'; return; }
  const tint = (game.level - 1) % TINT_COUNT;
  document.body.dataset.tint = String(tint);
}

function syncHud() {
  const nextType = game.queue[0] ?? null;
  const signature = [eraManager.getEra(), game.score, game.level, game.lines, nextType ?? '-', game.holdType ?? '-', game.canHold, game.status, missionState.mission?.id ?? '-', missionState.progress, missionState.target].join('|');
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
  if (!reducedMotion && pulseState.beatCrossed && game.status === 'playing') effects.handle('beat', { strength: 0.45, beat: pulseState.beat });
  const offsetY = fallMotion.update(game, dt, { reducedMotion });
  lineCollapse.update(dt, { reducedMotion });
  lockSettle.update(dt, { reducedMotion });
  boardRenderer.draw(game, { pulse: pulseValue, reducedMotion, offsetY, collapse: lineCollapse, settle: lockSettle, dt, theme: currentTheme() });
  effects.syncGhost(game);
  effects.update(dt, { pulse: pulseValue });
  effects.draw();
  syncHud();
}

function restartGame() { if (game.status !== 'gameover') return; game.restart(); afterRestart(); }
function afterRestart() {
  eraManager.reset();
  applyEraTheme();
  if (input) input.releaseAll();
  if (touch) touch.releaseAll();
  effects.reset(); pulse.reset(); fallMotion.reset(); lineCollapse.reset(); lockSettle.reset(); boardRenderer.resetGlow();
  missionEventLock = false; missions.reset(1); missionState = missions.getProgress(); hideMissionToast(); hudSignature = '';
  if (game.frameId === null) game.startLoop({ onFrame: renderFrame });
}

input = createInput(game, { onMute: toggleSound, onRestart: afterRestart });
touch = createTouchControls(game, { pad: document.getElementById('touch-controls'), board: playfield, buttons: document.querySelectorAll('#touch-controls [data-action]') });

globalThis.__tetris = { game, effects, audio, boardRenderer, missions, pulse, fallMotion, lineCollapse, lockSettle, touch, viewportLock, syncCanvasSize, eraManager, getEra: () => eraManager.getEra() };

game.on('gameover', () => { if (input) input.releaseAll(); if (touch) touch.releaseAll(); lineCollapse.reset(); lockSettle.reset(); boardRenderer.resetGlow(); });
document.getElementById('restart-button')?.addEventListener('click', restartGame);

game.startLoop({ onFrame: renderFrame });
