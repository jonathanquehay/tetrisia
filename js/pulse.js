export const BPM = 112;
export const STEPS_PER_BEAT = 4; // 16th-note grid

export function stepSeconds(bpm = BPM) {
  const safeBpm = Number.isFinite(bpm) && bpm > 0 ? bpm : BPM;
  return 60 / safeBpm / STEPS_PER_BEAT;
}

export function beatSeconds(bpm = BPM) {
  const safeBpm = Number.isFinite(bpm) && bpm > 0 ? bpm : BPM;
  return 60 / safeBpm;
}

export function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

// Quick attack, smooth decay over one beat.
export function pulseValue(phase) {
  const p = clamp01(phase);
  return (1 - p) * (1 - p);
}

export function nextStepDelaySeconds(currentTimeSeconds, bpm = BPM, graceSeconds = 0.03) {
  const now = Number.isFinite(currentTimeSeconds) ? currentTimeSeconds : 0;
  const safeBpm = Number.isFinite(bpm) && bpm > 0 ? bpm : NaN;
  if (!Number.isFinite(safeBpm)) return 0;
  const step = 60 / safeBpm / STEPS_PER_BEAT;
  if (!(step > 0)) return 0;
  const index = Math.floor(now / step);
  const next = (index + 1) * step;
  const delay = next - now;
  // Si el siguiente hueco está muy cerca, dispara ya para evitar retraso perceptible.
  if (delay <= graceSeconds) return 0;
  return delay;
}

export function createPulse({ bpm = BPM } = {}) {
  let safeBpm = Number.isFinite(bpm) && bpm > 0 ? bpm : BPM;
  let elapsedMs = 0;
  let beatCount = 0;
  let stepCount = 0;

  function durations() {
    const beatMs = 60000 / safeBpm;
    const stepMs = beatMs / STEPS_PER_BEAT;
    return { beatMs, stepMs };
  }

  function reset() {
    elapsedMs = 0;
    beatCount = 0;
    stepCount = 0;
  }

  function update(dt) {
    const delta = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const before = elapsedMs;
    elapsedMs += delta;
    const { beatMs, stepMs } = durations();
    const prevBeat = Math.floor(before / beatMs);
    const nextBeat = Math.floor(elapsedMs / beatMs);
    const prevStep = Math.floor(before / stepMs);
    const nextStep = Math.floor(elapsedMs / stepMs);
    const beatCrossed = nextBeat > prevBeat;
    const stepCrossed = nextStep > prevStep;
    beatCount = nextBeat;
    stepCount = nextStep;
    return {
      beatCrossed,
      stepCrossed,
      beat: beatCount,
      step: stepCount,
      phase: getBeatPhase(),
      stepPhase: getStepPhase(),
      value: getValue(),
    };
  }

  function getBpm() {
    return safeBpm;
  }

  function getElapsedMs() {
    return elapsedMs;
  }

  function getBeat() {
    return beatCount;
  }

  function getStep() {
    return stepCount;
  }

  function getBeatPhase() {
    const { beatMs } = durations();
    if (!(beatMs > 0)) return 0;
    return clamp01((elapsedMs % beatMs) / beatMs);
  }

  function getStepPhase() {
    const { stepMs } = durations();
    if (!(stepMs > 0)) return 0;
    return clamp01((elapsedMs % stepMs) / stepMs);
  }

  function getValue() {
    return pulseValue(getBeatPhase());
  }

  function getState() {
    return {
      bpm: safeBpm,
      elapsedMs,
      beat: beatCount,
      step: stepCount,
      beatPhase: getBeatPhase(),
      stepPhase: getStepPhase(),
      value: getValue(),
    };
  }

  return {
    update,
    reset,
    getBpm,
    getElapsedMs,
    getBeat,
    getStep,
    getBeatPhase,
    getStepPhase,
    getValue,
    getState,
  };
}
