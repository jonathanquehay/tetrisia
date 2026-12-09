import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAudio } from '../js/audio.js';

function createParam(initial = 0) {
  return {
    value: initial,
    calls: [],
    setValueAtTime(value, time) {
      this.calls.push(['set', value, time]);
      this.value = value;
      return this;
    },
    linearRampToValueAtTime(value, time) {
      this.calls.push(['linear', value, time]);
      this.value = value;
      return this;
    },
    exponentialRampToValueAtTime(value, time) {
      this.calls.push(['exponential', value, time]);
      this.value = value;
      return this;
    },
    cancelScheduledValues(time) {
      this.calls.push(['cancel', time]);
      return this;
    },
  };
}

function createFakeContext() {
  const stats = {
    gains: [],
    oscillators: [],
    biquads: [],
    sources: [],
    buffers: [],
    starts: 0,
    stops: 0,
    resumes: 0,
    closes: 0,
    disconnects: 0,
  };

  const ctx = {
    state: 'running',
    currentTime: 0,
    sampleRate: 48000,
    destination: {},
    stats,
    createGain() {
      const gain = {
        gain: createParam(1),
        connect() {},
        disconnect() {
          stats.disconnects += 1;
        },
      };
      stats.gains.push(gain);
      return gain;
    },
    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: createParam(440),
        connect() {},
        disconnect() {
          stats.disconnects += 1;
        },
        startTime: null,
        start(time) {
          this.startTime = time;
          stats.starts += 1;
        },
        stop() {
          stats.stops += 1;
        },
      };
      stats.oscillators.push(osc);
      return osc;
    },
    createBiquadFilter() {
      const filter = {
        type: 'lowpass',
        frequency: createParam(350),
        Q: createParam(1),
        connect() {},
        disconnect() {
          stats.disconnects += 1;
        },
      };
      stats.biquads.push(filter);
      return filter;
    },
    createBufferSource() {
      const source = {
        buffer: null,
        connect() {},
        disconnect() {
          stats.disconnects += 1;
        },
        start() {
          stats.starts += 1;
        },
        stop() {
          stats.stops += 1;
        },
      };
      stats.sources.push(source);
      return source;
    },
    createBuffer(channels, length) {
      const buffer = {
        length,
        getChannelData() {
          return new Float32Array(length);
        },
      };
      stats.buffers.push(buffer);
      return buffer;
    },
    createDynamicsCompressor() {
      return {
        threshold: createParam(-24),
        knee: createParam(30),
        ratio: createParam(12),
        attack: createParam(0.003),
        release: createParam(0.25),
        connect() {},
        disconnect() {},
      };
    },
    resume() {
      stats.resumes += 1;
      ctx.state = 'running';
      return Promise.resolve();
    },
    close() {
      stats.closes += 1;
      ctx.state = 'closed';
      return Promise.resolve();
    },
  };

  return ctx;
}

function createScheduler() {
  let nextId = 1;
  const timers = new Map();
  return {
    set(callback, delay) {
      const id = nextId;
      nextId += 1;
      timers.set(id, { callback, delay });
      return id;
    },
    clear(id) {
      timers.delete(id);
    },
    get size() {
      return timers.size;
    },
    runOne() {
      const entry = timers.entries().next();
      if (entry.done) return false;
      const [id, timer] = entry.value;
      timers.delete(id);
      timer.callback();
      return true;
    },
    runAll(limit = 20) {
      let count = 0;
      while (count < limit && this.runOne()) count += 1;
      return count;
    },
  };
}

function createDocumentStub(state = 'visible') {
  const listeners = new Map();
  return {
    visibilityState: state,
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
    },
    removeEventListener(type, handler) {
      listeners.get(type)?.delete(handler);
    },
    dispatch(type) {
      for (const handler of [...(listeners.get(type) ?? [])]) handler();
    },
    get listenerCount() {
      let count = 0;
      for (const set of listeners.values()) count += set.size;
      return count;
    },
  };
}

function setup({ muted = false, contextState = 'running', withDocument = false } = {}) {
  const store = new Map();
  if (muted) store.set('tetris:muted', '1');

  const storage = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
  };

  const clock = { ms: 0 };
  const ctx = createFakeContext();
  ctx.state = contextState;
  const scheduler = createScheduler();
  const doc = withDocument ? createDocumentStub() : null;
  let created = 0;

  const audio = createAudio({
    contextFactory: () => {
      created += 1;
      return ctx;
    },
    storage,
    scheduler: scheduler.set,
    clearScheduler: scheduler.clear,
    now: () => clock.ms,
    random: () => 0.5,
    document: doc,
  });

  function advance(ms) {
    clock.ms += ms;
    ctx.currentTime = clock.ms / 1000;
  }

  function advanceClock(ms) {
    clock.ms += ms;
  }

  return {
    audio,
    ctx,
    store,
    clock,
    scheduler,
    document: doc,
    advance,
    advanceClock,
    created: () => created,
  };
}

test('no se crea contexto ni suena nada antes de unlock', () => {
  const { audio, scheduler, created } = setup();

  assert.equal(audio.play('move'), false);
  assert.equal(created(), 0);
  assert.equal(scheduler.size, 0);

  assert.equal(audio.unlock(), true);
  assert.equal(created(), 1);
  assert.equal(audio.play('move'), true);
});

test('la misión completada tiene su propio cue y respeta el mute', () => {
  const { audio, ctx } = setup();

  assert.equal(audio.play('mission'), false);
  audio.unlock();

  const before = ctx.stats.oscillators.length;
  assert.equal(audio.play('mission'), true);
  assert.ok(ctx.stats.oscillators.length > before);

  audio.setMuted(true);
  assert.equal(audio.play('mission'), false);
});

test('unlock es idempotente y reanuda un contexto suspendido', async () => {
  const { audio, ctx } = setup({ contextState: 'suspended' });

  assert.equal(audio.unlock(), true);
  assert.equal(audio.unlock(), true);
  await Promise.resolve();

  assert.equal(ctx.stats.resumes, 1);
  assert.equal(ctx.state, 'running');
});

test('el mute aplica rampa, corta voces y persiste', () => {
  const { audio, ctx, store } = setup();
  audio.unlock();
  const master = ctx.stats.gains.find((gain) => gain.gain.value === 0.9);
  assert.ok(master);

  assert.equal(audio.play('move'), true);
  assert.ok(audio.getState().voices > 0);

  assert.equal(audio.setMuted(true), true);
  assert.equal(audio.isMuted(), true);
  assert.equal(store.get('tetris:muted'), '1');
  assert.equal(master.gain.value, 0);
  assert.equal(audio.getState().voices, 0);
  assert.equal(audio.play('move'), false);

  assert.equal(audio.toggleMute(), false);
  assert.equal(store.get('tetris:muted'), '0');
  assert.equal(master.gain.value, 0.9);
});

test('el mute persistido se respeta al crear el audio', () => {
  const { audio, store } = setup({ muted: true });

  assert.equal(audio.isMuted(), true);
  assert.equal(audio.unlock(), true);
  assert.equal(audio.play('lock'), false);

  audio.toggleMute();
  assert.equal(audio.isMuted(), false);
  assert.equal(store.get('tetris:muted'), '0');
});

test('un storage que lanza no rompe el audio', () => {
  const broken = {
    getItem() {
      throw new Error('bloqueado');
    },
    setItem() {
      throw new Error('bloqueado');
    },
  };
  const audio = createAudio({ contextFactory: () => null, storage: broken });

  assert.equal(audio.isMuted(), false);
  assert.equal(audio.toggleMute(), true);
  assert.equal(audio.toggleMute(), false);
  assert.equal(audio.unlock(), false);
});

test('move respeta el intervalo mínimo y la ventana por frame', () => {
  const { audio, advance } = setup();
  audio.unlock();

  assert.equal(audio.play('move'), true);
  advance(30);
  assert.equal(audio.play('move'), false);
  advance(140); // cruza la siguiente semicorchea (BPM 112 => 133.9ms)
  assert.equal(audio.play('move'), true);

  advance(200);
  const results = ['move', 'rotate', 'hold', 'lock', 'harddrop']
    .map((cue) => audio.play(cue));
  assert.deepEqual(results, [true, true, true, true, false]);
});

test('el límite global es 16 voces y descarta la prioridad más baja', () => {
  const { audio, advanceClock } = setup();
  audio.unlock();

  for (let i = 0; i < 3; i += 1) {
    for (const cue of ['hold', 'harddrop', 'levelup', 'gameover', 'lock']) {
      advanceClock(50);
      audio.play(cue);
    }
  }
  assert.equal(audio.getState().voices, 15);

  advanceClock(50);
  assert.equal(audio.play('line', { count: 1 }), true);
  assert.equal(audio.getState().voices, 16);

  advanceClock(50);
  assert.equal(audio.play('move'), false);
  assert.equal(audio.getState().voices, 16);

  advanceClock(50);
  assert.equal(audio.play('tetris'), true);
  assert.equal(audio.getState().voices, 16);
});

test('cada cue se limita a tres voces simultáneas', () => {
  const { audio, advanceClock } = setup();
  audio.unlock();

  // harddrop no se cuantiza; usamos un cue con solapamiento real.
  for (let i = 0; i < 6; i += 1) {
    advanceClock(50);
    assert.equal(audio.play('harddrop'), true);
  }
  assert.equal(audio.getState().voices, 3);
});

test('una limpieza suprime el cue de lock y elige line o tetris', () => {
  const { audio, ctx, advance } = setup();
  audio.unlock();

  assert.equal(audio.handle('lock', { cleared: 2 }), false);
  assert.equal(audio.handle('lock', { cleared: 0 }), true);

  advance(200);
  const before = ctx.stats.oscillators.length;
  assert.equal(audio.handle('lines', { count: 1 }), true);
  assert.equal(ctx.stats.oscillators.length - before, 2);

  advance(200);
  const beforeTetris = ctx.stats.oscillators.length;
  assert.equal(audio.handle('lines', { count: 4 }), true);
  assert.equal(ctx.stats.oscillators.length - beforeTetris, 5);
});

test('la música no se programa con mute y entra al desilenciar', () => {
  const { audio, scheduler } = setup({ muted: true });
  audio.unlock();
  audio.setMusicState('playing');

  assert.equal(scheduler.size, 0);

  audio.setMuted(false);
  assert.equal(scheduler.size, 1);

  audio.setMuted(true);
  assert.equal(scheduler.size, 0);
});

test('la música suena al desbloquear y programa notas con lookahead', () => {
  const { audio, ctx, scheduler } = setup();
  audio.setMusicState('playing');
  assert.equal(scheduler.size, 0);

  audio.unlock();
  assert.equal(scheduler.size, 1);

  const before = ctx.stats.oscillators.length;
  assert.equal(scheduler.runOne(), true);
  assert.ok(ctx.stats.oscillators.length > before);
  assert.equal(scheduler.size, 1);
});

test('game over detiene la música y el reinicio la vuelve a arrancar', () => {
  const { audio, scheduler } = setup();
  audio.unlock();
  audio.setMusicState('playing');
  scheduler.runOne();

  audio.setMusicState('gameover');
  assert.equal(audio.getState().musicState, 'gameover');
  assert.equal(scheduler.size, 1, 'fade pendiente');

  audio.setMusicState('playing');
  assert.equal(audio.getState().musicState, 'playing');
  assert.equal(scheduler.size, 1, 'planificador activo, sin fade viejo');

  scheduler.runOne();
  assert.ok(audio.getState().musicGain > 0);
});

test('visibilitychange pausa y reanuda sin programar notas atrasadas', () => {
  const { audio, scheduler, document: doc, ctx } = setup({ withDocument: true });
  audio.unlock();
  audio.setMusicState('playing');
  assert.equal(scheduler.size, 1);

  const spaced = ctx.stats.oscillators.length;
  doc.visibilityState = 'hidden';
  doc.dispatch('visibilitychange');
  assert.equal(scheduler.size, 0);
  assert.equal(ctx.stats.oscillators.length, spaced);

  doc.visibilityState = 'visible';
  doc.dispatch('visibilitychange');
  assert.equal(scheduler.size, 1);
  assert.equal(ctx.stats.oscillators.length, spaced);

  scheduler.runOne();
  assert.ok(ctx.stats.oscillators.length > spaced);
});

test('destroy cancela el planificador, cierra el contexto y libera listeners', () => {
  const { audio, scheduler, ctx, document: doc } = setup({ withDocument: true });
  audio.unlock();
  audio.setMusicState('playing');
  assert.equal(scheduler.size, 1);
  assert.equal(doc.listenerCount, 1);

  audio.destroy();

  assert.equal(scheduler.size, 0);
  assert.equal(ctx.stats.closes, 1);
  assert.equal(doc.listenerCount, 0);
  assert.equal(audio.getState().unlocked, false);
  assert.equal(audio.play('move'), false);
});




test('move y rotate se cuantizan a la siguiente semicorchea y colapsan por step', () => {
  const { audio, ctx, advanceClock } = setup();
  audio.unlock();
  ctx.currentTime = 0.01; // justo despues de un step
  advanceClock(10);

  assert.equal(audio.play('move'), true);
  const first = ctx.stats.oscillators.at(-1);
  // step ~0.1339s (BPM 112), next step at 0.1339..., delay 0.1239s => start en ~0.1339
  assert.ok(first.startTime >= 0.13 && first.startTime <= 0.14);

  // mismo step: se colapsa (aunque pase el repeat minimo)
  ctx.currentTime = 0.02;
  advanceClock(80);
  const before = ctx.stats.oscillators.length;
  assert.equal(audio.play('move'), false);
  assert.equal(ctx.stats.oscillators.length, before);

  // siguiente step: vuelve a sonar
  ctx.currentTime = 0.14;
  advanceClock(140);
  assert.equal(audio.play('move'), true);
});

test('harddrop no se cuantiza', () => {
  const { audio, ctx } = setup();
  audio.unlock();
  ctx.currentTime = 0.01;
  assert.equal(audio.play('harddrop'), true);
  const first = ctx.stats.oscillators[0];
  assert.ok(first.startTime < 0.03);
});

test('getState expone bpm y step de musica', () => {
  const { audio } = setup();
  const state = audio.getState();
  assert.equal(state.bpm, 112);
  assert.equal(state.musicStep, 0);
  assert.ok(state.musicStepSeconds > 0.13 && state.musicStepSeconds < 0.14);
});
