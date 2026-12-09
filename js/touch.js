import { ARR_MS, DAS_MS } from './input.js?v=020';

export const TAP_SLOP_PX = 10;
export const SWIPE_STEP_PX = 24;
export const VERTICAL_STEP_PX = 26;
export const FLICK_MIN_DY = 80;
export const FLICK_MIN_SPEED = 1.1;
const MAX_REPEAT_PER_FRAME = 12;

function releaseCapture(element, pointerId) {
  if (!element || pointerId === undefined) return;
  if (typeof element.releasePointerCapture === 'function') {
    try {
      element.releasePointerCapture(pointerId);
    } catch {
      // El navegador ya liberó la captura.
    }
  }
}

export function createTouchControls(game, {
  pad = null,
  board = null,
  buttons = [],
  document: doc = globalThis.document ?? null,
  window: win = globalThis.window ?? null,
} = {}) {
  const buttonMap = new Map();
  const cleanups = [];

  for (const element of buttons ?? []) {
    const action = element?.dataset?.action;
    if (action && !buttonMap.has(action)) buttonMap.set(action, element);
  }

  const pointers = new Map();
  const held = { left: false, right: false };
  let direction = 0;
  let dasTimer = 0;
  let arrTimer = 0;
  let softDropHeld = false;
  let softDropDas = 0;
  let softDropArr = 0;

  const gesture = {
    pointerId: null,
    startX: 0,
    startY: 0,
    startedAt: 0,
    appliedSteps: 0,
    verticalSteps: 0,
    moved: false,
    hardDropped: false,
  };

  function listen(target, type, handler, options) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(type, handler, options);
    cleanups.push(() => target.removeEventListener(type, handler, options));
  }

  function isDisabled(action) {
    if (!game || game.status !== 'playing') return true;
    if (action === 'hold' && game.canHold === false) return true;
    return false;
  }

  function setPressed(action, pressed) {
    const element = buttonMap.get(action);
    if (!element || !element.classList) return;
    if (pressed) element.classList.add('is-pressed');
    else element.classList.remove('is-pressed');
  }

  function pressDirection(dir) {
    if (dir === -1) held.left = true;
    else held.right = true;
    direction = dir;
    dasTimer = 0;
    arrTimer = 0;
    game.move(dir);
  }

  function releaseDirection(dir) {
    if (dir === -1) held.left = false;
    else held.right = false;
    if (direction !== dir) return;
    direction = held.left ? -1 : held.right ? 1 : 0;
    dasTimer = 0;
    arrTimer = 0;
  }

  function pressSoftDrop() {
    if (softDropHeld) return;
    softDropHeld = true;
    softDropDas = 0;
    softDropArr = 0;
    if (typeof game.softDropStep === 'function') game.softDropStep();
  }

  function releaseSoftDrop() {
    softDropHeld = false;
    softDropDas = 0;
    softDropArr = 0;
  }

  function pressAction(action) {
    if (isDisabled(action)) return;
    switch (action) {
      case 'left':
        pressDirection(-1);
        break;
      case 'right':
        pressDirection(1);
        break;
      case 'softdrop':
        pressSoftDrop();
        break;
      case 'rotate-cw':
        game.rotate(1);
        break;
      case 'rotate-ccw':
        game.rotate(-1);
        break;
      case 'harddrop':
        game.hardDrop();
        break;
      case 'hold':
        game.hold();
        break;
      default:
        break;
    }
  }

  function activateOnce(action) {
    if (isDisabled(action)) return;
    switch (action) {
      case 'left':
        game.move(-1);
        break;
      case 'right':
        game.move(1);
        break;
      case 'softdrop':
        if (typeof game.softDropStep === 'function') game.softDropStep();
        break;
      case 'rotate-cw':
        game.rotate(1);
        break;
      case 'rotate-ccw':
        game.rotate(-1);
        break;
      case 'harddrop':
        game.hardDrop();
        break;
      case 'hold':
        game.hold();
        break;
      default:
        break;
    }
  }

  function releaseAction(action, pointerId) {
    if (!pointers.has(action)) return;
    if (pointerId !== undefined && pointers.get(action) !== pointerId) return;
    pointers.delete(action);
    setPressed(action, false);
    if (action === 'left') releaseDirection(-1);
    else if (action === 'right') releaseDirection(1);
    else if (action === 'softdrop') releaseSoftDrop();
  }

  function handlePointerDown(action, event) {
    if (event.button !== undefined && event.button !== 0) return;
    if (pointers.has(action) || isDisabled(action)) return;
    if (event.cancelable) event.preventDefault();

    pointers.set(action, event.pointerId);
    const element = buttonMap.get(action);
    if (element && event.pointerId !== undefined) {
      try {
        element.setPointerCapture?.(event.pointerId);
      } catch {
        // Captura no disponible.
      }
    }
    setPressed(action, true);
    pressAction(action);
  }

  function handlePointerRelease(action, event) {
    const pointerId = pointers.get(action);
    if (pointerId === undefined) return;
    if (event.pointerId !== undefined && event.pointerId !== pointerId) return;
    releaseAction(action, pointerId);
    releaseCapture(buttonMap.get(action), pointerId);
  }

  function resetGesture() {
    gesture.pointerId = null;
    gesture.appliedSteps = 0;
    gesture.verticalSteps = 0;
    gesture.moved = false;
    gesture.hardDropped = false;
  }

  function handleBoardDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    if (gesture.pointerId !== null || isDisabled('board')) return;
    if (event.cancelable) event.preventDefault();

    gesture.pointerId = event.pointerId;
    gesture.startX = event.clientX ?? 0;
    gesture.startY = event.clientY ?? 0;
    gesture.startedAt = event.timeStamp ?? 0;
    gesture.appliedSteps = 0;
    gesture.verticalSteps = 0;
    gesture.moved = false;
    gesture.hardDropped = false;
    try {
      board.setPointerCapture?.(event.pointerId);
    } catch {
      // Captura no disponible.
    }
  }

  function handleBoardMove(event) {
    if (gesture.pointerId === null || event.pointerId !== gesture.pointerId) return;
    if (isDisabled('board') || gesture.hardDropped) return;

    const x = event.clientX ?? 0;
    const y = event.clientY ?? 0;
    const dx = x - gesture.startX;
    const dy = y - gesture.startY;
    const now = event.timeStamp ?? gesture.startedAt;

    // Flick rápido hacia abajo = caída rápida. Un arrastre lento nunca llega
    // a la velocidad mínima y solo baja la pieza paso a paso.
    if (dy > 0 && dy >= FLICK_MIN_DY && dy > Math.abs(dx)) {
      const elapsed = now - gesture.startedAt;
      const speed = elapsed > 0 ? dy / elapsed : Infinity;
      if (speed >= FLICK_MIN_SPEED) {
        gesture.hardDropped = true;
        gesture.moved = true;
        game.hardDrop();
        return;
      }
    }

    // Descenso controlado: una celda por cada tramo recorrido hacia abajo.
    const verticalSteps = Math.trunc(dy / VERTICAL_STEP_PX);
    if (verticalSteps > gesture.verticalSteps) {
      let delta = verticalSteps - gesture.verticalSteps;
      let guard = 0;
      while (delta > 0 && guard < MAX_REPEAT_PER_FRAME) {
        if (typeof game.softDropStep === 'function') game.softDropStep();
        delta -= 1;
        guard += 1;
      }
      gesture.verticalSteps = verticalSteps;
    }

    const steps = Math.trunc(dx / SWIPE_STEP_PX);
    if (steps !== gesture.appliedSteps) {
      let delta = steps - gesture.appliedSteps;
      const sign = delta > 0 ? 1 : -1;
      delta = Math.abs(delta);
      let guard = 0;
      while (delta > 0 && guard < MAX_REPEAT_PER_FRAME) {
        game.move(sign);
        delta -= 1;
        guard += 1;
      }
      gesture.appliedSteps = steps;
    }

    if (Math.abs(dx) >= TAP_SLOP_PX || Math.abs(dy) >= TAP_SLOP_PX) {
      gesture.moved = true;
    }
  }

  function handleBoardUp(event) {
    if (gesture.pointerId === null || event.pointerId !== gesture.pointerId) return;
    const pointerId = gesture.pointerId;
    const wasTap = !gesture.moved && !gesture.hardDropped;
    resetGesture();
    releaseCapture(board, pointerId);
    if (wasTap && !isDisabled('board')) game.rotate(1);
  }

  function handleBoardCancel(event) {
    if (gesture.pointerId === null) return;
    if (event.pointerId !== undefined && event.pointerId !== gesture.pointerId) return;
    const pointerId = gesture.pointerId;
    resetGesture();
    releaseCapture(board, pointerId);
  }

  function blockContextMenu(event) {
    if (event.cancelable) event.preventDefault();
  }

  for (const [action, element] of buttonMap) {
    listen(element, 'pointerdown', (event) => handlePointerDown(action, event));
    listen(element, 'pointerup', (event) => handlePointerRelease(action, event));
    listen(element, 'pointercancel', (event) => handlePointerRelease(action, event));
    listen(element, 'lostpointercapture', (event) => handlePointerRelease(action, event));
    listen(element, 'click', (event) => {
      if (event.detail === 0) activateOnce(action);
    });
    listen(element, 'contextmenu', blockContextMenu);
    listen(element, 'dragstart', blockContextMenu);
  }

  listen(pad, 'contextmenu', blockContextMenu);
  listen(pad, 'dragstart', blockContextMenu);
  listen(pad, 'selectstart', blockContextMenu);

  if (board) {
    listen(board, 'pointerdown', handleBoardDown);
    listen(board, 'pointermove', handleBoardMove);
    listen(board, 'pointerup', handleBoardUp);
    listen(board, 'pointercancel', handleBoardCancel);
    listen(board, 'lostpointercapture', handleBoardCancel);
    listen(board, 'contextmenu', blockContextMenu);
    listen(board, 'dragstart', blockContextMenu);
    listen(board, 'selectstart', blockContextMenu);
  }

  function releaseAll() {
    for (const action of [...pointers.keys()]) releaseAction(action);
    held.left = false;
    held.right = false;
    direction = 0;
    dasTimer = 0;
    arrTimer = 0;
    releaseSoftDrop();
    resetGesture();
  }

  function onWindowBlur() {
    releaseAll();
  }

  function onVisibilityChange() {
    if (doc && doc.visibilityState === 'hidden') releaseAll();
  }

  listen(win, 'blur', onWindowBlur);
  listen(win, 'orientationchange', onWindowBlur);
  listen(doc, 'visibilitychange', onVisibilityChange);

  function update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;

    if (direction !== 0) {
      dasTimer += dt;
      if (dasTimer >= DAS_MS) {
        arrTimer += dt;
        let guard = 0;
        while (arrTimer >= ARR_MS && guard < MAX_REPEAT_PER_FRAME) {
          arrTimer -= ARR_MS;
          game.move(direction);
          guard += 1;
        }
      }
    }

    if (softDropHeld) {
      softDropDas += dt;
      if (softDropDas >= DAS_MS) {
        softDropArr += dt;
        let guard = 0;
        while (softDropArr >= ARR_MS && guard < MAX_REPEAT_PER_FRAME) {
          softDropArr -= ARR_MS;
          if (typeof game.softDropStep === 'function') game.softDropStep();
          guard += 1;
        }
      }
    }
  }

  function sync() {
    if (!game) return;
    const statusDisabled = game.status !== 'playing';
    for (const [action, element] of buttonMap) {
      const disabled = statusDisabled || (action === 'hold' && game.canHold === false);
      if (typeof element.setAttribute === 'function') {
        if (disabled) element.setAttribute('aria-disabled', 'true');
        else element.removeAttribute('aria-disabled');
      }
      if (element.classList) {
        if (disabled) element.classList.add('is-disabled');
        else element.classList.remove('is-disabled');
      }
    }
  }

  function getState() {
    return {
      direction,
      left: held.left,
      right: held.right,
      softDrop: softDropHeld,
      pressed: [...pointers.keys()],
      gesture: gesture.pointerId !== null,
    };
  }

  sync();

  return {
    update,
    sync,
    releaseAll,
    getState,
    destroy() {
      releaseAll();
      while (cleanups.length > 0) cleanups.pop()();
    },
  };
}
