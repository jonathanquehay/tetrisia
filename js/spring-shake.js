// Sacudida elástica: un resorte amortiguado (m·x'' + c·x' + k·x = 0) que
// responde a impulsos con rebote real y vuelve exactamente a cero. Es lógica
// pura: no conoce el DOM, el juego ni el canvas; solo devuelve un desplazamiento
// en píxeles que el render aplica como transform.
export const SPRING_SHAKE = {
  MASS: 1,
  // Más blando y menos amortiguado que la primera propuesta: el golpe llega más
  // lejos y el rebote se ve antes de asentarse.
  STIFFNESS: 1400,
  DAMPING: 14,
  POWER: 1.9,
  MAX_VELOCITY: 3200,
  MAX_DELTA_MS: 50,
  SUBSTEP_MS: 4,
  EPSILON_PX: 0.01,
  EPSILON_VELOCITY: 0.05,
  // Inclinación 3D: resorte angular más lento que la traslación para que se lea
  // como peso, no como vibración.
  TILT_MASS: 1,
  TILT_STIFFNESS: 700,
  TILT_DAMPING: 10,
  TILT_POWER: 1.5,
  MAX_TILT_DEG: 3.5,
  MAX_TILT_DEG_COARSE: 5,
  TILT_MAX_VELOCITY: 220,
  PERSPECTIVE_PX: 650,
  EPSILON_DEG: 0.005,
};

export const OMEGA0 = Math.sqrt(SPRING_SHAKE.STIFFNESS / SPRING_SHAKE.MASS);
export const ZETA = SPRING_SHAKE.DAMPING / (2 * Math.sqrt(SPRING_SHAKE.STIFFNESS * SPRING_SHAKE.MASS));
export const OMEGA_D = OMEGA0 * Math.sqrt(1 - ZETA * ZETA);
export const FREQ_HZ = OMEGA_D / (2 * Math.PI);

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function safe(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function createSpringShake({
  mass = SPRING_SHAKE.MASS,
  stiffness = SPRING_SHAKE.STIFFNESS,
  damping = SPRING_SHAKE.DAMPING,
  power = SPRING_SHAKE.POWER,
  maxX = 22,
  maxY = 16,
  scaleX = 1,
  scaleY = 1,
  maxVelocity = SPRING_SHAKE.MAX_VELOCITY,
  substepMs = SPRING_SHAKE.SUBSTEP_MS,
  epsilonPx = SPRING_SHAKE.EPSILON_PX,
  epsilonVelocity = SPRING_SHAKE.EPSILON_VELOCITY,
  tiltMass = SPRING_SHAKE.TILT_MASS,
  tiltStiffness = SPRING_SHAKE.TILT_STIFFNESS,
  tiltDamping = SPRING_SHAKE.TILT_DAMPING,
  tiltPower = SPRING_SHAKE.TILT_POWER,
  maxTiltDeg = SPRING_SHAKE.MAX_TILT_DEG,
  tiltMaxVelocity = SPRING_SHAKE.TILT_MAX_VELOCITY,
  perspective = SPRING_SHAKE.PERSPECTIVE_PX,
} = {}) {
  const m = Math.max(1e-6, safe(mass, SPRING_SHAKE.MASS));
  const k = Math.max(0, safe(stiffness, SPRING_SHAKE.STIFFNESS));
  const c = Math.max(0, safe(damping, SPRING_SHAKE.DAMPING));
  const strength = Math.max(0, safe(power, SPRING_SHAKE.POWER));
  const limitX = Math.max(0.001, safe(maxX, 22)) / Math.max(0.001, safe(scaleX, 1));
  const limitY = Math.max(0.001, safe(maxY, 16)) / Math.max(0.001, safe(scaleY, 1));
  const sx = Math.max(0.001, safe(scaleX, 1));
  const sy = Math.max(0.001, safe(scaleY, 1));
  const vMax = Math.max(1, safe(maxVelocity, SPRING_SHAKE.MAX_VELOCITY));
  const hMax = clamp(safe(substepMs, SPRING_SHAKE.SUBSTEP_MS), 0.5, 16);
  const epsPx = Math.max(1e-6, safe(epsilonPx, SPRING_SHAKE.EPSILON_PX));
  const epsV = Math.max(1e-6, safe(epsilonVelocity, SPRING_SHAKE.EPSILON_VELOCITY));
  const omega = Math.sqrt(k / m);
  const omegaD = omega * Math.sqrt(Math.max(0, 1 - (c / (2 * Math.sqrt(k * m || 1))) ** 2));
  const kickScale = (Number.isFinite(omegaD) && omegaD > 0 ? omegaD : 1) * strength;

  const tm = Math.max(1e-6, safe(tiltMass, SPRING_SHAKE.TILT_MASS));
  const tk = Math.max(0, safe(tiltStiffness, SPRING_SHAKE.TILT_STIFFNESS));
  const tc = Math.max(0, safe(tiltDamping, SPRING_SHAKE.TILT_DAMPING));
  const tStrength = Math.max(0, safe(tiltPower, SPRING_SHAKE.TILT_POWER));
  const tiltLimit = Math.max(0.01, safe(maxTiltDeg, SPRING_SHAKE.MAX_TILT_DEG));
  const tiltVMax = Math.max(1, safe(tiltMaxVelocity, SPRING_SHAKE.TILT_MAX_VELOCITY));
  const fov = Math.max(100, safe(perspective, SPRING_SHAKE.PERSPECTIVE_PX));
  const tiltOmega = Math.sqrt(tk / tm);
  const tiltOmegaD = tiltOmega * Math.sqrt(Math.max(0, 1 - (tc / (2 * Math.sqrt(tk * tm || 1))) ** 2));
  const tiltKickScale = (Number.isFinite(tiltOmegaD) && tiltOmegaD > 0 ? tiltOmegaD : 1) * tStrength;
  const epsDeg = Math.max(1e-6, SPRING_SHAKE.EPSILON_DEG);

  const state = { x: 0, y: 0, vx: 0, vy: 0, rx: 0, ry: 0, vrx: 0, vry: 0 };
  let active = false;

  function accel(position, velocity) {
    return (-k * position - c * velocity) / m;
  }

  function tiltAccel(position, velocity) {
    return (-tk * position - tc * velocity) / tm;
  }

  // Runge-Kutta 4 por eje: estable con k alto incluso a 4 ms por substep.
  function rk4(position, velocity, h, acceleration = accel) {
    const k1p = velocity;
    const k1v = acceleration(position, velocity);
    const k2p = velocity + (k1v * h) / 2;
    const k2v = acceleration(position + (k1p * h) / 2, velocity + (k1v * h) / 2);
    const k3p = velocity + (k2v * h) / 2;
    const k3v = acceleration(position + (k2p * h) / 2, velocity + (k2v * h) / 2);
    const k4p = velocity + k3v * h;
    const k4v = acceleration(position + k3p * h, velocity + k3v * h);
    return [
      position + ((k1p + 2 * k2p + 2 * k3p + k4p) * h) / 6,
      velocity + ((k1v + 2 * k2v + 2 * k3v + k4v) * h) / 6,
    ];
  }

  function stop() {
    active = false;
    state.x = 0;
    state.y = 0;
    state.vx = 0;
    state.vy = 0;
    state.rx = 0;
    state.ry = 0;
    state.vrx = 0;
    state.vry = 0;
  }

  function impulse(amplitudePx, { dirX = 0, dirY = 1 } = {}) {
    const amplitude = clamp(safe(amplitudePx, 0), 0, 1000);
    if (amplitude <= 0) return false;

    let dx = safe(dirX, 0);
    let dy = safe(dirY, 0);
    if (dx === 0 && dy === 0) dy = 1;
    const length = Math.hypot(dx, dy) || 1;
    dx /= length;
    dy /= length;

    const kick = amplitude * kickScale;
    state.vx = clamp(state.vx + kick * dx, -vMax, vMax);
    state.vy = clamp(state.vy + kick * dy, -vMax, vMax);
    active = true;
    return true;
  }

  function tiltImpulse(amplitudeDeg, { dirX = 0, dirY = 1 } = {}) {
    const amplitude = clamp(safe(amplitudeDeg, 0), 0, 90);
    if (amplitude <= 0) return false;

    let dx = safe(dirX, 0);
    let dy = safe(dirY, 0);
    if (dx === 0 && dy === 0) dy = 1;
    const length = Math.hypot(dx, dy) || 1;
    dx /= length;
    dy /= length;

    // dirX gira en Y (lateral); dirY gira en X (retroceso).
    const kick = amplitude * tiltKickScale;
    state.vry = clamp(state.vry + kick * dx, -tiltVMax, tiltVMax);
    state.vrx = clamp(state.vrx + kick * dy, -tiltVMax, tiltVMax);
    active = true;
    return true;
  }

  function update(dtMs) {
    if (!active) return false;

    const delta = Number.isFinite(dtMs) && dtMs > 0
      ? Math.min(dtMs, SPRING_SHAKE.MAX_DELTA_MS)
      : 0;

    let remaining = delta;
    while (remaining > 1e-9) {
      const stepMs = Math.min(hMax, remaining);
      const h = stepMs / 1000;
      [state.x, state.vx] = rk4(state.x, state.vx, h);
      [state.y, state.vy] = rk4(state.y, state.vy, h);
      [state.rx, state.vrx] = rk4(state.rx, state.vrx, h, tiltAccel);
      [state.ry, state.vry] = rk4(state.ry, state.vry, h, tiltAccel);
      remaining -= stepMs;
    }

    state.x = clamp(state.x, -limitX, limitX);
    state.y = clamp(state.y, -limitY, limitY);
    state.vx = clamp(state.vx, -vMax, vMax);
    state.vy = clamp(state.vy, -vMax, vMax);
    state.rx = clamp(state.rx, -tiltLimit, tiltLimit);
    state.ry = clamp(state.ry, -tiltLimit, tiltLimit);
    state.vrx = clamp(state.vrx, -tiltVMax, tiltVMax);
    state.vry = clamp(state.vry, -tiltVMax, tiltVMax);

    const settled = Math.abs(state.x) < epsPx
      && Math.abs(state.y) < epsPx
      && Math.abs(state.vx) < epsV
      && Math.abs(state.vy) < epsV
      && Math.abs(state.rx) < epsDeg
      && Math.abs(state.ry) < epsDeg
      && Math.abs(state.vrx) < epsV
      && Math.abs(state.vry) < epsV;
    if (settled) stop();
    return active;
  }

  function getRenderOffset() {
    return {
      x: clamp(state.x * sx, -limitX * sx, limitX * sx),
      y: clamp(state.y * sy, -limitY * sy, limitY * sy),
    };
  }

  function round3(value) {
    return Math.abs(value) < 0.0005 ? 0 : Number(value.toFixed(3));
  }

  function getTilt() {
    return {
      pitch: clamp(state.rx, -tiltLimit, tiltLimit),
      yaw: clamp(state.ry, -tiltLimit, tiltLimit),
      vPitch: state.vrx,
      vYaw: state.vry,
    };
  }

  // Única salida visual: traslación + inclinación en un solo transform. El orden
  // perspective → translate → rotate fija el centro de rotación percibido.
  function getRenderTransform() {
    const offset = getRenderOffset();
    const tilt = getTilt();
    return `perspective(${round3(fov)}px) translate3d(${round3(offset.x)}px, ${round3(offset.y)}px, 0) rotateX(${round3(tilt.pitch)}deg) rotateY(${round3(tilt.yaw)}deg)`;
  }

  function getState() {
    const offset = getRenderOffset();
    const tilt = getTilt();
    return {
      active,
      x: state.x,
      y: state.y,
      vx: state.vx,
      vy: state.vy,
      rx: tilt.pitch,
      ry: tilt.yaw,
      vrx: tilt.vPitch,
      vry: tilt.vYaw,
      renderX: offset.x,
      renderY: offset.y,
      mass: m,
      stiffness: k,
      damping: c,
      zeta: c / (2 * Math.sqrt(k * m || 1)),
      omega0: omega,
      omegaD,
      freqHz: omegaD / (2 * Math.PI),
      tiltMass: tm,
      tiltStiffness: tk,
      tiltDamping: tc,
      tiltLimit,
      tiltOmega,
      tiltOmegaD,
      tiltFreqHz: tiltOmegaD / (2 * Math.PI),
    };
  }

  return {
    impulse,
    tiltImpulse,
    update,
    stop,
    isActive: () => active,
    getRenderOffset,
    getTilt,
    getRenderTransform,
    getState,
  };
}
