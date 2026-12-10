import { Board } from './board.js?v=023';
import { createBag, createPiece, getCells, getKicks } from './pieces.js?v=023';

export const GRAVITY_BASE_MS = 1000;
export const GRAVITY_FACTOR = 0.8;
export const MIN_GRAVITY_MS = 50;
export const SOFT_DROP_MS = 50;
export const LOCK_DELAY_MS = 500;
export const MAX_LOCK_RESETS = 15;
export const MAX_FRAME_DELTA_MS = 50;

const LINE_SCORES = [0, 100, 300, 500, 800];

function defaultIsHidden() {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

export function getGravityInterval(level) {
  const safeLevel = Math.max(1, Math.floor(level));
  return Math.max(
    MIN_GRAVITY_MS,
    Math.round(GRAVITY_BASE_MS * Math.pow(GRAVITY_FACTOR, safeLevel - 1)),
  );
}

export class Game {
  constructor({ width = 10, height = 20, random = Math.random } = {}) {
    this.width = width;
    this.height = height;
    this.random = random;
    this.board = new Board(width, height);
    this.frameId = null;
    this.lastTime = null;
    this._requestFrame = null;
    this._cancelFrame = null;
    this._isHidden = defaultIsHidden;
    this._listeners = new Map();
    this.transitioning = false;
    this.reset();
  }

  on(event, handler) {
    if (typeof handler !== 'function') return () => {};
    if (!this._listeners.has(event)) this._listeners.set(event, new Set());
    this._listeners.get(event).add(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    const handlers = this._listeners.get(event);
    if (!handlers) return;
    handlers.delete(handler);
    if (handlers.size === 0) this._listeners.delete(event);
  }

  emit(event, payload) {
    const handlers = this._listeners.get(event);
    if (!handlers || handlers.size === 0) return;
    for (const handler of [...handlers]) {
      try {
        handler(payload);
      } catch (error) {
        console.error(`Error en el oyente "${event}"`, error);
      }
    }
  }

  reset() {
    this.board.reset();
    this.bag = [];
    this.queue = [];
    this.fillQueue(2);
    this.active = null;
    this.holdType = null;
    this.canHold = true;
    this.score = 0;
    this.level = 1;
    this.lines = 0;
    this.combo = 0;
    this.elapsed = 0;
    this.status = 'playing';
    this.transitioning = false;
    this.gravityAccumulator = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.softDrop = false;
    this.spawnNext();
    this.emit('reset', { level: this.level, score: this.score, lines: this.lines });
    return this;
  }

  // Reinicia la ronda por umbral de era: conserva la sesion pero deja score/lineas/
  // nivel/combo/mision en cero y el tablero vacio.
  startEraRound({ resetHold = true, emit = true } = {}) {
    this.board.reset();
    this.bag = [];
    this.queue = [];
    this.fillQueue(2);
    this.active = null;
    if (resetHold) {
      this.holdType = null;
      this.canHold = true;
    }
    this.score = 0;
    this.level = 1;
    this.lines = 0;
    this.combo = 0;
    this.gravityAccumulator = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.softDrop = false;
    if (!this.transitioning) this.status = 'playing';
    this.spawnNext();
    if (emit) this.emit('eraRoundReset', { level: this.level, score: this.score, lines: this.lines });
    return this;
  }

  beginTransition() {
    if (this.status !== 'playing' || this.transitioning) return false;
    this.transitioning = true;
    this.status = 'transition';
    this.softDrop = false;
    this.emit('transitionstart', {});
    return true;
  }

  endTransition() {
    if (!this.transitioning && this.status !== 'transition') return false;
    this.transitioning = false;
    if (this.status === 'transition') this.status = 'playing';
    this.emit('transitionend', {});
    return true;
  }

  start() {
    return this.reset();
  }

  restart() {
    return this.reset();
  }

  nextFromBag() {
    if (this.bag.length === 0) {
      this.bag = createBag(this.random);
    }
    return this.bag.pop();
  }

  fillQueue(minimum = 2) {
    while (this.queue.length < minimum) {
      this.queue.push(this.nextFromBag());
    }
  }

  spawnNext() {
    this.fillQueue(2);
    const type = this.queue.shift();
    this.fillQueue(2);
    this.active = createPiece(type);
    this.canHold = true;
    this.gravityAccumulator = 0;
    this.lockTimer = 0;
    this.lockResets = 0;

    if (!this.board.canPlace(getCells(this.active))) {
      this.endGame();
      return null;
    }
    return this.active;
  }

  endGame() {
    if (this.status === 'gameover') return;
    this.status = 'gameover';
    this.active = null;
    this.softDrop = false;
    this.emit('gameover', {
      score: this.score,
      level: this.level,
      lines: this.lines,
    });
  }

  isPlayable() {
    return this.status === 'playing' && this.active !== null && !this.transitioning;
  }

  canPlaceActive() {
    return this.isPlayable() && this.board.canPlace(getCells(this.active));
  }

  canMoveDown() {
    if (!this.isPlayable()) return false;
    const down = getCells(this.active).map((cell) => ({ x: cell.x, y: cell.y + 1 }));
    return this.board.canPlace(down);
  }

  isGrounded() {
    return this.isPlayable() && !this.canMoveDown();
  }

  onSuccessfulMove() {
    if (!this.isGrounded()) {
      this.lockTimer = 0;
      return;
    }
    if (this.lockResets < MAX_LOCK_RESETS) {
      this.lockTimer = 0;
      this.lockResets += 1;
    }
  }

  move(dx) {
    if (!this.isPlayable() || !Number.isFinite(dx) || dx === 0) return false;
    const nextCells = getCells(this.active).map((cell) => ({ x: cell.x + dx, y: cell.y }));
    if (!this.board.canPlace(nextCells)) return false;
    this.active.x += dx;
    this.onSuccessfulMove();
    this.emit('move', { direction: dx > 0 ? 'right' : 'left', x: this.active.x });
    return true;
  }

  rotate(direction = 1) {
    if (!this.isPlayable() || this.active.type === 'O') return false;
    const from = this.active.rotation;
    const to = (from + (direction < 0 ? 3 : 1)) % 4;
    const kicks = getKicks(this.active.type, from, to);

    for (const [dx, dy] of kicks) {
      const candidate = {
        ...this.active,
        rotation: to,
        x: this.active.x + dx,
        y: this.active.y + dy,
      };
      if (this.board.canPlace(getCells(candidate))) {
        this.active = candidate;
        this.onSuccessfulMove();
        this.emit('rotate', {
          direction: direction < 0 ? 'ccw' : 'cw',
          rotation: this.active.rotation,
        });
        return true;
      }
    }
    return false;
  }

  tryMoveDown() {
    if (!this.isPlayable()) return false;
    const down = getCells(this.active).map((cell) => ({ x: cell.x, y: cell.y + 1 }));
    if (!this.board.canPlace(down)) return false;
    this.active.y += 1;
    this.lockTimer = 0;
    return true;
  }

  softDropStep() {
    if (!this.isPlayable()) return false;
    if (!this.tryMoveDown()) return false;
    this.score += 1;
    return true;
  }

  hardDrop() {
    if (!this.isPlayable()) return 0;
    const type = this.active.type;
    const startCells = getCells(this.active);
    const distance = this.board.getDropDistance(startCells);
    this.active.y += distance;
    this.score += distance * 2;
    if (distance > 0) {
      this.emit('harddrop', {
        type,
        distance,
        cells: startCells.map((cell) => ({ x: cell.x, y: cell.y })),
      });
    }
    this.lockPiece();
    return distance;
  }

  hold() {
    if (!this.isPlayable() || !this.canHold) return false;

    const currentType = this.active.type;
    if (this.holdType === null) {
      this.holdType = currentType;
      this.fillQueue(2);
      this.active = createPiece(this.queue.shift());
      this.fillQueue(2);
    } else {
      const swapType = this.holdType;
      this.holdType = currentType;
      this.active = createPiece(swapType);
    }

    this.canHold = false;
    this.gravityAccumulator = 0;
    this.lockTimer = 0;
    this.lockResets = 0;

    if (!this.board.canPlace(getCells(this.active))) {
      this.endGame();
      return false;
    }
    this.emit('hold', { type: this.active.type });
    return true;
  }

  lockPiece() {
    if (!this.isPlayable()) return;
    const cells = getCells(this.active);
    const type = this.active.type;
    this.board.lock(cells, type);
    const fullRows = this.board.getFullRows();
    const clearedColors = fullRows.map((row) => this.board.grid[row].slice());
    const cleared = fullRows.length;
    // Combo de limpiezas consecutivas: sube con cada bloqueo que limpia y
    // vuelve a cero en cuanto una pieza se bloquea sin limpiar.
    this.combo = cleared > 0 ? this.combo + 1 : 0;

    this.emit('lock', {
      type,
      cells: cells.map((cell) => ({ x: cell.x, y: cell.y })),
      cleared,
      combo: this.combo,
      score: this.score,
    });

    if (cleared > 0) {
      this.board.clearLines();
      this.score += (LINE_SCORES[cleared] ?? 0) * this.level;
      this.lines += cleared;

      const linePayload = {
        rows: fullRows,
        colors: clearedColors,
        count: cleared,
        combo: this.combo,
        totalLines: this.lines,
        score: this.score,
        level: this.level,
      };

      // `lines` sigue alimentando los efectos existentes; `linesCleared` es el
      // evento de dominio que consumen audio y misiones.
      this.emit('lines', linePayload);
      this.emit('linesCleared', linePayload);
    }

    this.active = null;
    this.spawnNext();
  }

  setLevel(level) {
    const next = Math.max(1, Math.floor(Number(level) || 1));
    if (next === this.level) return false;
    this.level = next;
    this.gravityAccumulator = 0;
    this.emit('levelup', { level: this.level });
    return true;
  }

  update(dt, { softDrop = this.softDrop } = {}) {
    if (!this.isPlayable() || !Number.isFinite(dt) || dt <= 0) return;
    this.softDrop = Boolean(softDrop);

    const groundedAtStart = this.isGrounded();
    const gravityInterval = getGravityInterval(this.level);
    const fallInterval = this.softDrop
      ? Math.min(gravityInterval, SOFT_DROP_MS)
      : gravityInterval;

    this.gravityAccumulator += dt;
    let guard = 0;
    while (this.gravityAccumulator >= fallInterval && guard < this.height) {
      this.gravityAccumulator -= fallInterval;
      if (!this.tryMoveDown()) {
        this.gravityAccumulator = 0;
        break;
      }
      if (this.softDrop) this.score += 1;
      guard += 1;
    }

    if (this.isGrounded()) {
      if (groundedAtStart) this.lockTimer += dt;
      if (this.lockTimer >= LOCK_DELAY_MS) {
        this.lockPiece();
      }
    } else {
      this.lockTimer = 0;
    }

    if (this.status === 'playing') {
      this.elapsed += dt;
      this.emit('tick', { dt, elapsed: this.elapsed, level: this.level });
    }
  }

  setSoftDrop(active) {
    this.softDrop = Boolean(active);
  }

  getGhostY() {
    if (!this.active) return null;
    return this.active.y + this.board.getDropDistance(getCells(this.active));
  }

  startLoop({
    requestFrame = globalThis.requestAnimationFrame,
    cancelFrame = globalThis.cancelAnimationFrame,
    isHidden = defaultIsHidden,
    onFrame = null,
  } = {}) {
    if (this.frameId !== null) return;
    if (typeof requestFrame !== 'function') {
      throw new Error('requestAnimationFrame is not available');
    }

    this._requestFrame = requestFrame.bind(globalThis);
    this._cancelFrame = typeof cancelFrame === 'function' ? cancelFrame.bind(globalThis) : null;
    this._isHidden = typeof isHidden === 'function' ? isHidden : defaultIsHidden;
    this.lastTime = null;

    const emitFrame = (dt) => {
      if (typeof onFrame === 'function') onFrame(dt, this);
    };

    const tick = (time) => {
      if (this.status === 'gameover') {
        emitFrame(0);
        this.frameId = null;
        return;
      }

      if (this.lastTime === null) {
        this.lastTime = time;
        emitFrame(0);
        this.frameId = this._requestFrame(tick);
        return;
      }

      let dt = time - this.lastTime;
      this.lastTime = time;

      if (this._isHidden()) {
        dt = 0;
      } else {
        if (dt < 0) dt = 0;
        if (dt > MAX_FRAME_DELTA_MS) dt = MAX_FRAME_DELTA_MS;
        this.update(dt);
      }

      emitFrame(dt);

      if (this.status === 'gameover') {
        this.frameId = null;
        return;
      }
      this.frameId = this._requestFrame(tick);
    };

    this.frameId = this._requestFrame(tick);
  }

  stopLoop() {
    if (this.frameId !== null && this._cancelFrame) {
      this._cancelFrame(this.frameId);
    }
    this.frameId = null;
    this.lastTime = null;
  }
}
