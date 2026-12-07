const GAME_KEYS = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowDown',
  'ArrowUp',
  'Space',
]);

export const DAS_MS = 150;
export const ARR_MS = 40;

export function createInput(game, { onRestart, onMute, target = globalThis.window } = {}) {
  if (!target || typeof target.addEventListener !== 'function') {
    throw new Error('A valid event target is required');
  }

  const state = {
    left: false,
    right: false,
    direction: 0,
    softDrop: false,
    dasTimer: 0,
    arrTimer: 0,
  };

  function clearDirection() {
    state.left = false;
    state.right = false;
    state.direction = 0;
    state.dasTimer = 0;
    state.arrTimer = 0;
  }

  function setSoftDrop(active) {
    if (state.softDrop === active) return;
    state.softDrop = active;
    game.setSoftDrop(active);
  }

  function handleKeyDown(event) {
    const { code } = event;
    if (GAME_KEYS.has(code)) event.preventDefault();

    if (code === 'KeyM') {
      if (event.repeat) return;
      const source = event.target;
      const tag = source && source.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (source && source.isContentEditable)) return;
      if (typeof onMute === 'function') onMute();
      return;
    }

    if (code === 'ArrowLeft' || code === 'ArrowRight') {
      if (event.repeat) return;
      const direction = code === 'ArrowLeft' ? -1 : 1;
      if (direction === -1) state.left = true;
      else state.right = true;
      state.direction = direction;
      state.dasTimer = 0;
      state.arrTimer = 0;
      game.move(direction);
      return;
    }

    if (code === 'ArrowDown') {
      setSoftDrop(true);
      return;
    }

    if (event.repeat) return;

    switch (code) {
      case 'ArrowUp':
      case 'KeyX':
        game.rotate(1);
        break;
      case 'KeyZ':
      case 'ControlLeft':
      case 'ControlRight':
        game.rotate(-1);
        break;
      case 'Space':
        game.hardDrop();
        break;
      case 'KeyC':
      case 'ShiftLeft':
      case 'ShiftRight':
        game.hold();
        break;
      case 'KeyR':
        if (game.status === 'gameover') {
          clearDirection();
          setSoftDrop(false);
          game.restart();
          if (typeof onRestart === 'function') onRestart();
        }
        break;
      default:
        break;
    }
  }

  function handleKeyUp(event) {
    const { code } = event;

    if (code === 'ArrowDown') {
      setSoftDrop(false);
      return;
    }

    if (code === 'ArrowLeft' || code === 'ArrowRight') {
      const direction = code === 'ArrowLeft' ? -1 : 1;
      if (direction === -1) state.left = false;
      else state.right = false;

      if (state.direction === direction) {
        state.direction = state.left ? -1 : state.right ? 1 : 0;
        state.dasTimer = 0;
        state.arrTimer = 0;
      }
    }
  }

  function releaseAll() {
    clearDirection();
    setSoftDrop(false);
  }

  function handleBlur() {
    releaseAll();
  }

  function update(dt) {
    if (!Number.isFinite(dt) || dt <= 0 || state.direction === 0) return;

    state.dasTimer += dt;
    if (state.dasTimer < DAS_MS) return;

    state.arrTimer += dt;
    let guard = 0;
    while (state.arrTimer >= ARR_MS && guard < 12) {
      state.arrTimer -= ARR_MS;
      game.move(state.direction);
      guard += 1;
    }
  }

  target.addEventListener('keydown', handleKeyDown);
  target.addEventListener('keyup', handleKeyUp);
  target.addEventListener('blur', handleBlur);

  return {
    state,
    update,
    releaseAll,
    destroy() {
      releaseAll();
      target.removeEventListener('keydown', handleKeyDown);
      target.removeEventListener('keyup', handleKeyUp);
      target.removeEventListener('blur', handleBlur);
    },
  };
}
