import { BPM as PULSE_BPM, nextStepDelaySeconds, stepSeconds } from './pulse.js?v=022';

const STORAGE_KEY = 'tetris:muted';
const MASTER_LEVEL = 0.9;
const SFX_LEVEL = 0.55;
const MUSIC_LEVEL = 0.28;
const MAX_VOICES = 16;
const MAX_PER_CUE = 3;
const MAX_PER_WINDOW = 4;
const WINDOW_MS = 16;
const MAX_MUSIC_STEPS = 32;

const MUSIC_STATES = new Set(['idle', 'playing', 'danger', 'gameover']);

export const CUE_DURATIONS = Object.freeze({
  move: 0.04,
  rotate: 0.06,
  hold: 0.09,
  lock: 0.09,
  harddrop: 0.14,
  line: 0.2,
  tetris: 0.31,
  levelup: 0.26,
  mission: 0.4,
  gameover: 0.66,
  restart: 0.08,
});

const CUE_PRIORITY = {
  move: 1,
  rotate: 2,
  hold: 3,
  restart: 3,
  lock: 4,
  harddrop: 5,
  line: 6,
  levelup: 9,
  mission: 8,
  eraUnlock: 9,
  tetris: 10,
  gameover: 11,
};

// Intervalo mínimo entre disparos para que DAS/ARR no ametrallen.
const REPEAT_MS = {
  move: 55,
  rotate: 45,
  lock: 40,
  line: 120,
  tetris: 120,
};

// Move/rotate se cuantizan al ritmo: la jugada ocurre al instante, el sonido
// cae en la siguiente semicorchea (con una gracia pequeña para no sentir retraso).
const QUANTIZED_CUES = new Set(['move', 'rotate']);
const QUANTIZE_GRACE_SECONDS = 0.03;

export const BPM = PULSE_BPM;
export const STEP_SECONDS = stepSeconds(BPM);
const STEPS_PER_BAR = 16;
const BARS = 8;
const MUSIC_STEPS = STEPS_PER_BAR * BARS;

// Progresión original en La menor: Am - F - C - G - Am - F - G - E.
const CHORDS = [
  [220, 261.63, 329.63, 440],
  [174.61, 220, 261.63, 349.23],
  [261.63, 329.63, 392, 523.25],
  [196, 246.94, 293.66, 392],
  [220, 261.63, 329.63, 440],
  [174.61, 220, 261.63, 349.23],
  [196, 246.94, 293.66, 392],
  [164.81, 196, 246.94, 329.63],
];
const BASS = [110, 87.31, 130.81, 98, 110, 87.31, 98, 82.41];

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function safeCall(fn, fallback = undefined) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

function defaultNow() {
  const perf = globalThis.performance;
  return perf && typeof perf.now === 'function' ? perf.now() : Date.now();
}

function defaultContextFactory() {
  const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctor) return null;
  return (
    safeCall(() => new Ctor({ latencyHint: 'interactive' }), null)
    ?? safeCall(() => new Ctor(), null)
  );
}

function defaultStorage() {
  return safeCall(() => globalThis.localStorage ?? null, null);
}

function readMuted(storage) {
  if (!storage || typeof storage.getItem !== 'function') return false;
  return safeCall(() => storage.getItem(STORAGE_KEY) === '1', false);
}

function writeMuted(storage, muted) {
  if (!storage || typeof storage.setItem !== 'function') return;
  safeCall(() => storage.setItem(STORAGE_KEY, muted ? '1' : '0'));
}

export function createAudio({
  contextFactory = defaultContextFactory,
  storage = defaultStorage(),
  scheduler = globalThis.setTimeout ? globalThis.setTimeout.bind(globalThis) : null,
  clearScheduler = globalThis.clearTimeout ? globalThis.clearTimeout.bind(globalThis) : null,
  now = defaultNow,
  random = Math.random,
  document: documentRef = globalThis.document ?? null,
} = {}) {
  let ctx = null;
  let master = null;
  let compressor = null;
  let sfxBus = null;
  let musicBus = null;
  let noiseBuffer = null;
  let unlocked = false;
  let muted = readMuted(storage);
  let windowStart = -Infinity;
  let windowCount = 0;
  let era = 'arcade';

  const voices = [];
  const lastPlay = new Map();
  const music = {
    state: 'idle',
    timer: null,
    gainTimer: null,
    step: 0,
    nextTime: 0,
    suspended: false,
    nodes: [],
  };

  function ensureGraph() {
    if (ctx) return ctx;
    const created = safeCall(() => contextFactory(), null);
    if (!created) return null;
    ctx = created;

    master = ctx.createGain();
    compressor = ctx.createDynamicsCompressor();
    sfxBus = ctx.createGain();
    musicBus = ctx.createGain();

    sfxBus.gain.value = SFX_LEVEL;
    musicBus.gain.value = MUSIC_LEVEL;
    master.gain.value = muted ? 0 : MASTER_LEVEL;
    compressor.threshold.value = -18;
    compressor.knee.value = 24;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.25;

    sfxBus.connect(master);
    musicBus.connect(master);
    master.connect(compressor);
    compressor.connect(ctx.destination);

    noiseBuffer = createNoiseBuffer();
    return ctx;
  }

  function createNoiseBuffer() {
    const rate = Number(ctx.sampleRate) || 44100;
    const length = Math.max(1, Math.floor(rate * 0.3));
    const buffer = safeCall(() => ctx.createBuffer(1, length, rate), null);
    if (!buffer) return null;
    const data = safeCall(() => buffer.getChannelData(0), null);
    if (!data) return null;
    for (let i = 0; i < data.length; i += 1) data[i] = random() * 2 - 1;
    return buffer;
  }

  function ramp(param, value, seconds) {
    if (!param || !ctx) return;
    const t = ctx.currentTime;
    safeCall(() => param.cancelScheduledValues(t));
    safeCall(() => param.setValueAtTime(param.value, t));
    safeCall(() => param.linearRampToValueAtTime(value, t + seconds));
  }

  function startTone({
    freq,
    toFreq = null,
    type = 'triangle',
    duration,
    gain = 0.12,
    filter = 1800,
    when = 0,
    at = null,
    bus = null,
  }) {
    const start = at === null ? ctx.currentTime + when : at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (toFreq && toFreq !== freq) {
      safeCall(() => osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, toFreq),
        start + duration,
      ));
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gain, start + Math.min(0.004, duration * 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    const nodes = [osc, env];
    let tail = osc;
    if (filter && typeof ctx.createBiquadFilter === 'function') {
      const biquad = ctx.createBiquadFilter();
      biquad.type = 'lowpass';
      biquad.frequency.setValueAtTime(filter, start);
      biquad.Q.value = 0.7;
      tail.connect(biquad);
      tail = biquad;
      nodes.push(biquad);
    }

    tail.connect(env);
    env.connect(bus ?? sfxBus);
    osc.start(start);
    osc.stop(start + duration + 0.02);
    return { nodes, end: start + duration };
  }

  function startNoise({
    duration,
    gain = 0.08,
    filter = 2000,
    mode = 'highpass',
    when = 0,
    at = null,
    bus = null,
  }) {
    if (!noiseBuffer) return null;
    const start = at === null ? ctx.currentTime + when : at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const biquad = ctx.createBiquadFilter();
    biquad.type = mode;
    biquad.frequency.setValueAtTime(filter, start);

    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(biquad);
    biquad.connect(env);
    env.connect(bus ?? sfxBus);
    src.start(start);
    src.stop(start + duration + 0.02);
    return { nodes: [src, biquad, env], end: start + duration };
  }

  function arpeggio(freqs, step, gain, type = 'triangle') {
    return freqs.map((freq, index) => startTone({
      freq,
      type,
      duration: step * 1.5,
      gain,
      filter: type === 'square' ? 3000 : 2600,
      when: index * step,
    })).filter(Boolean);
  }

  const CUES = {
    move(payload = {}) {
      return [startTone({ freq: 300, toFreq: 280, type: 'square', duration: 0.04, gain: 0.07, filter: 1400, at: payload.__at ?? null })];
    },
    rotate(payload = {}) {
      return [startTone({ freq: 380, toFreq: 620, type: 'triangle', duration: 0.06, gain: 0.12, filter: 2400, at: payload.__at ?? null })];
    },
    hold() {
      return [
        startTone({ freq: 360, type: 'square', duration: 0.05, gain: 0.09, filter: 1600 }),
        startTone({ freq: 540, type: 'triangle', duration: 0.05, gain: 0.1, filter: 2200, when: 0.04 }),
      ];
    },
    lock() {
      return [
        startTone({ freq: 150, toFreq: 70, type: 'sine', duration: 0.09, gain: 0.2, filter: 700 }),
        startNoise({ duration: 0.05, gain: 0.08, filter: 900, mode: 'lowpass' }),
      ];
    },
    harddrop() {
      return [
        startTone({ freq: 540, toFreq: 110, type: 'sawtooth', duration: 0.14, gain: 0.1, filter: 1200 }),
        startNoise({ duration: 0.1, gain: 0.07, filter: 1800 }),
      ];
    },
    eraUnlock(payload = {}) {
      const retro = (payload.era || era) === 'retro';
      const freqs = retro ? [330, 440, 660, 880] : [440, 660, 880, 1320];
      return [
        ...arpeggio(freqs, 0.055, 0.11, retro ? 'square' : 'sawtooth'),
        startNoise({ duration: 0.12, gain: 0.06, filter: 2600, mode: 'bandpass' }),
      ];
    },
    line(payload = {}) {
      const count = clamp(Math.floor(Number(payload.count) || 1), 1, 3);
      const notes = [659.25, 783.99, 987.77, 1318.51].slice(0, count + 1);
      return arpeggio(notes, 0.045, 0.11);
    },
    tetris() {
      return arpeggio([523.25, 659.25, 783.99, 1046.5, 1318.51], 0.055, 0.12, 'square');
    },
    levelup() {
      return arpeggio([440, 554.37, 659.25, 880], 0.055, 0.1);
    },
    mission() {
      return [
        ...arpeggio([523.25, 659.25, 783.99, 1046.5, 1567.98], 0.06, 0.11),
        startTone({ freq: 1046.5, type: 'triangle', duration: 0.24, gain: 0.08, filter: 3200, when: 0.3 }),
      ];
    },
    gameover() {
      return [
        ...arpeggio([392, 329.63, 261.63, 196], 0.14, 0.14),
        startNoise({ duration: 0.24, gain: 0.05, filter: 600, mode: 'lowpass', when: 0.4 }),
      ];
    },
    restart() {
      return [startTone({ freq: 300, toFreq: 520, type: 'triangle', duration: 0.08, gain: 0.11, filter: 2200 })];
    },
  };

  function normalizeCue(name, payload) {
    if (name === 'lines') return payload && payload.count === 4 ? 'tetris' : 'line';
    if (name === 'eraUnlock') return 'eraUnlock';
    return name;
  }

  function stopVoice(voice, delay = 0) {
    const index = voices.indexOf(voice);
    if (index >= 0) voices.splice(index, 1);
    const stopAt = ctx ? ctx.currentTime + delay : 0;
    for (const node of voice.nodes) safeCall(() => node.stop?.(stopAt));
    const release = () => {
      for (const node of voice.nodes) safeCall(() => node.disconnect?.());
    };
    if (delay > 0 && scheduler) scheduleCleanup(release, Math.ceil(delay * 1000) + 20);
    else release();
  }

  function stopAllVoices(delay = 0) {
    for (const voice of [...voices]) stopVoice(voice, delay);
  }

  function allowVoice(cue, priority) {
    const same = voices.filter((voice) => voice.cue === cue);
    if (same.length >= MAX_PER_CUE) stopVoice(same[0]);

    if (voices.length >= MAX_VOICES) {
      let lowest = 0;
      for (let i = 1; i < voices.length; i += 1) {
        if (voices[i].priority < voices[lowest].priority) lowest = i;
      }
      if (voices[lowest].priority >= priority) return false;
      stopVoice(voices[lowest]);
    }
    return true;
  }

  function pruneVoices() {
    if (!ctx) return;
    const limit = ctx.currentTime - 0.05;
    for (let i = voices.length - 1; i >= 0; i -= 1) {
      if (voices[i].end < limit) {
        const [voice] = voices.splice(i, 1);
        for (const node of voice.nodes) safeCall(() => node.disconnect?.());
      }
    }
  }

  function play(name, payload = {}) {
    if (!unlocked || muted) return false;
    const cue = normalizeCue(name, payload);
    if (!CUES[cue]) return false;
    if (!ensureGraph() || ctx.state === 'closed') return false;

    const stamp = now();
    const repeat = REPEAT_MS[cue];
    if (repeat) {
      const last = lastPlay.get(cue) ?? -Infinity;
      if (stamp - last < repeat) return false;
      // lastPlay se confirma tras pasar el resto de guardas.
    }

    if (stamp - windowStart >= WINDOW_MS) {
      windowStart = stamp;
      windowCount = 0;
    }
    if (windowCount >= MAX_PER_WINDOW) return false;

    if (cue === 'restart') {
      for (const voice of [...voices]) {
        if (voice.cue === 'gameover') stopVoice(voice);
      }
    }

    const priority = CUE_PRIORITY[cue] ?? 1;
    if (!allowVoice(cue, priority)) return false;

    // Cuantización rítmica: move/rotate caen en la siguiente semicorchea.
    // La jugada ya ocurrió; solo se retrasa el sonido. Si ya hay un disparo
    // para el mismo step, se colapsa (DAS/ARR no ametralla).
    let quantizedAt = null;
    let quantizeKey = null;
    if (QUANTIZED_CUES.has(cue) && ctx) {
      const delay = nextStepDelaySeconds(ctx.currentTime, BPM, QUANTIZE_GRACE_SECONDS);
      quantizedAt = ctx.currentTime + delay;
      quantizeKey = Math.round(quantizedAt / STEP_SECONDS);
      const prevKey = lastPlay.get('__qstep__' + cue);
      if (prevKey === quantizeKey) return false;
    }

    let parts = [];
    try {
      parts = (CUES[cue]({ ...payload, __at: quantizedAt }) ?? []).filter(Boolean);
    } catch {
      return false;
    }
    if (parts.length === 0) return false;

    if (quantizeKey !== null) lastPlay.set('__qstep__' + cue, quantizeKey);

    if (repeat) lastPlay.set(cue, stamp);
    windowCount += 1;
    pruneVoices();
    const end = Math.max(...parts.map((part) => part.end));
    voices.push({
      cue,
      priority,
      nodes: parts.flatMap((part) => part.nodes),
      end,
    });
    return true;
  }

  function addMusicPart(part) {
    if (part) music.nodes.push(part);
  }

  function pruneMusicNodes() {
    if (!ctx) return;
    const limit = ctx.currentTime - 0.25;
    for (let i = music.nodes.length - 1; i >= 0; i -= 1) {
      if (music.nodes[i].end < limit) {
        const [part] = music.nodes.splice(i, 1);
        for (const node of part.nodes) safeCall(() => node.disconnect?.());
      }
    }
  }

  function stopMusicVoices(delay = 0) {
    const stopAt = ctx ? ctx.currentTime + delay : 0;
    const parts = music.nodes.splice(0, music.nodes.length);
    for (const part of parts) {
      for (const node of part.nodes) safeCall(() => node.stop?.(stopAt));
    }
    const release = () => {
      for (const part of parts) {
        for (const node of part.nodes) safeCall(() => node.disconnect?.());
      }
    };
    if (delay > 0 && scheduler) scheduleCleanup(release, Math.ceil(delay * 1000) + 20);
    else release();
  }

  function clearMusicTimer() {
    if (music.timer !== null && clearScheduler) {
      safeCall(() => clearScheduler(music.timer));
    }
    music.timer = null;
    if (music.gainTimer !== null && clearScheduler) {
      safeCall(() => clearScheduler(music.gainTimer));
    }
    music.gainTimer = null;
  }

  function restoreMusicGain() {
    if (!ctx || !musicBus) return;
    const t = ctx.currentTime;
    safeCall(() => musicBus.gain.cancelScheduledValues(t));
    safeCall(() => musicBus.gain.setValueAtTime(MUSIC_LEVEL, t));
  }

  function stopMusic(fade = 0) {
    clearMusicTimer();
    if (!ctx || !musicBus) {
      stopMusicVoices();
      return;
    }
    if (fade > 0 && scheduler) {
      const t = ctx.currentTime;
      safeCall(() => musicBus.gain.cancelScheduledValues(t));
      safeCall(() => musicBus.gain.setValueAtTime(MUSIC_LEVEL, t));
      safeCall(() => musicBus.gain.linearRampToValueAtTime(0.0001, t + fade));
      music.gainTimer = scheduler(() => {
        music.gainTimer = null;
        stopMusicVoices();
        restoreMusicGain();
      }, Math.ceil(fade * 1000) + 20);
      return;
    }
    stopMusicVoices();
    restoreMusicGain();
  }

  function scheduleMusicStep(stepIndex, startAt) {
    const bar = Math.floor(stepIndex / STEPS_PER_BAR) % BARS;
    const sub = stepIndex % STEPS_PER_BAR;
    const chord = CHORDS[bar];
    const root = BASS[bar];

    if (sub === 0 || sub === 8) {
      addMusicPart(startTone({
        freq: root,
        type: 'triangle',
        duration: sub === 0 ? 0.42 : 0.3,
        gain: sub === 0 ? 0.16 : 0.12,
        filter: 700,
        at: startAt,
        bus: musicBus,
      }));
    }

    if (sub % 2 === 0) {
      const note = chord[(sub / 2) % chord.length];
      addMusicPart(startTone({
        freq: music.state === 'danger' ? note * 2 : note,
        type: 'square',
        duration: STEP_SECONDS * 1.2,
        gain: 0.045,
        filter: 2800,
        at: startAt,
        bus: musicBus,
      }));
    }

    if (sub === 2 || sub === 6 || sub === 10 || sub === 14) {
      addMusicPart(startNoise({
        duration: 0.03,
        gain: 0.035,
        filter: 6000,
        mode: 'highpass',
        at: startAt,
        bus: musicBus,
      }));
    }

    if (music.state === 'danger' && sub % 4 === 1) {
      addMusicPart(startNoise({
        duration: 0.02,
        gain: 0.025,
        filter: 7000,
        mode: 'highpass',
        at: startAt,
        bus: musicBus,
      }));
    }
  }

  function tickMusic() {
    music.timer = null;
    if (!ctx || muted || music.suspended) return;
    if (music.state !== 'playing' && music.state !== 'danger') return;
    if (music.nextTime < ctx.currentTime - STEP_SECONDS) {
      music.nextTime = ctx.currentTime + 0.06;
    }

    const horizon = ctx.currentTime + 0.1;
    let guard = 0;
    while (music.nextTime < horizon && guard < MAX_MUSIC_STEPS) {
      scheduleMusicStep(music.step, music.nextTime);
      music.nextTime += STEP_SECONDS;
      music.step = (music.step + 1) % MUSIC_STEPS;
      guard += 1;
    }
    pruneMusicNodes();

    if (scheduler) music.timer = scheduler(tickMusic, 25);
  }

  function startMusic() {
    if (!ctx || muted || music.suspended) return;
    if (music.state !== 'playing' && music.state !== 'danger') return;
    if (!scheduler || music.timer !== null) return;

    restoreMusicGain();
    music.nextTime = Math.max(music.nextTime, ctx.currentTime + 0.06);
    music.timer = scheduler(tickMusic, 25);
  }

  function setEra(nextEra) {
    if (typeof nextEra === 'string' && nextEra) era = nextEra;
    return era;
  }
  function getEra() { return era; }

  function setMusicState(state) {
    if (!MUSIC_STATES.has(state) || music.state === state) return music.state;
    const wasActive = music.state === 'playing' || music.state === 'danger';
    music.state = state;

    if (state === 'gameover') {
      stopMusic(0.2);
      return state;
    }
    if (state === 'idle') {
      stopMusic(0);
      music.step = 0;
      music.nextTime = 0;
      return state;
    }

    if (!wasActive) {
      music.step = 0;
      music.nextTime = 0;
    }
    if (music.gainTimer !== null && clearScheduler) {
      safeCall(() => clearScheduler(music.gainTimer));
      music.gainTimer = null;
    }
    restoreMusicGain();
    startMusic();
    return state;
  }

  let destroyed = false;
  let reportOnce = false;
  let duckTimer = null;
  const cleanupTimers = new Set();

  function reportError(error) {
    if (reportOnce) return;
    reportOnce = true;
    if (typeof console !== 'undefined' && typeof console.warn === 'function') {
      console.warn('Audio deshabilitado:', error instanceof Error ? error.message : error);
    }
  }

  function scheduleCleanup(callback, delay) {
    if (!scheduler) {
      callback();
      return;
    }
    const id = scheduler(() => {
      cleanupTimers.delete(id);
      callback();
    }, delay);
    cleanupTimers.add(id);
  }

  function unlock() {
    if (destroyed) return false;
    const graph = ensureGraph();
    if (!graph) return false;

    try {
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        const resumed = safeCall(() => ctx.resume?.(), null);
        if (resumed && typeof resumed.catch === 'function') {
          resumed.catch((error) => {
            unlocked = false;
            reportError(error);
          });
        }
      }
      unlocked = true;
      if (!muted && (music.state === 'playing' || music.state === 'danger')) startMusic();
      return true;
    } catch (error) {
      reportError(error);
      return false;
    }
  }

  function duckMusic() {
    if (!ctx || !musicBus || !scheduler || muted) return;
    const t = ctx.currentTime;
    const ducked = MUSIC_LEVEL * 0.63;
    safeCall(() => musicBus.gain.cancelScheduledValues(t));
    safeCall(() => musicBus.gain.setValueAtTime(musicBus.gain.value, t));
    safeCall(() => musicBus.gain.linearRampToValueAtTime(ducked, t + 0.05));

    if (duckTimer !== null && clearScheduler) {
      safeCall(() => clearScheduler(duckTimer));
      duckTimer = null;
    }
    duckTimer = scheduler(() => {
      duckTimer = null;
      if (!ctx || !musicBus || muted) return;
      const back = ctx.currentTime;
      safeCall(() => musicBus.gain.cancelScheduledValues(back));
      safeCall(() => musicBus.gain.setValueAtTime(ducked, back));
      safeCall(() => musicBus.gain.linearRampToValueAtTime(MUSIC_LEVEL, back + 0.3));
    }, 350);
  }

  function handle(name, payload = {}) {
    if (destroyed) return false;

    if (name === 'reset') {
      const played = play('restart');
      if (music.state === 'gameover') setMusicState('playing');
      return played;
    }

    if (name === 'lock' && Number(payload && payload.cleared) > 0) return false;

    const cue = name === 'lines'
      ? (Number(payload && payload.count) === 4 ? 'tetris' : 'line')
      : name;

    if (cue === 'tetris') duckMusic();
    return play(cue, payload);
  }

  function setMuted(nextMuted) {
    const next = Boolean(nextMuted);
    if (next === muted) return muted;
    muted = next;
    writeMuted(storage, muted);

    if (ctx && master) ramp(master.gain, muted ? 0 : MASTER_LEVEL, 0.03);

    if (muted) {
      clearMusicTimer();
      stopMusicVoices();
      stopAllVoices(0.03);
    } else if (unlocked && (music.state === 'playing' || music.state === 'danger')) {
      clearMusicTimer();
      restoreMusicGain();
      startMusic();
    }
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function isMuted() {
    return muted;
  }

  function handleVisibilityChange() {
    if (!documentRef || typeof documentRef.visibilityState !== 'string') return;
    const hidden = documentRef.visibilityState === 'hidden';

    if (hidden) {
      music.suspended = true;
      clearMusicTimer();
      stopMusicVoices();
      return;
    }

    music.suspended = false;
    if (ctx && ctx.state === 'suspended') {
      safeCall(() => ctx.resume?.(), null);
    }
    if (unlocked && !muted && (music.state === 'playing' || music.state === 'danger')) {
      music.nextTime = 0;
      startMusic();
    }
  }

  function getState() {
    return {
      unlocked,
      muted,
      contextState: ctx ? ctx.state : 'none',
      voices: voices.length,
      musicState: music.state,
      musicGain: musicBus ? musicBus.gain.value : MUSIC_LEVEL,
      bpm: BPM,
      musicStep: music.step,
      musicStepSeconds: STEP_SECONDS,
    };
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;

    if (documentRef && typeof documentRef.removeEventListener === 'function') {
      safeCall(() => documentRef.removeEventListener('visibilitychange', handleVisibilityChange));
    }

    clearMusicTimer();
    if (duckTimer !== null && clearScheduler) safeCall(() => clearScheduler(duckTimer));
    duckTimer = null;
    for (const id of cleanupTimers) {
      if (clearScheduler) safeCall(() => clearScheduler(id));
    }
    cleanupTimers.clear();

    stopAllVoices();
    stopMusicVoices();

    if (ctx && typeof ctx.close === 'function') {
      const closing = safeCall(() => ctx.close(), null);
      if (closing && typeof closing.catch === 'function') safeCall(() => closing.catch(() => {}));
    }

    ctx = null;
    master = null;
    compressor = null;
    sfxBus = null;
    musicBus = null;
    noiseBuffer = null;
    unlocked = false;
  }

  if (documentRef && typeof documentRef.addEventListener === 'function') {
    safeCall(() => documentRef.addEventListener('visibilitychange', handleVisibilityChange));
  }

  return {
    unlock,
    handle,
    play,
    setMuted,
    toggleMute,
    isMuted,
    setMusicState,
    setEra,
    getEra,
    getState,
    destroy,
  };
}
