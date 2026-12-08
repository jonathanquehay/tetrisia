// Misiones data-driven. El módulo no conoce el DOM ni el motor: recibe eventos
// del juego (líneas, puntos, combo, tiempo y rotaciones) y devuelve el progreso.

export const MISSION_TYPES = Object.freeze([
  'lines',
  'singles',
  'doubles',
  'triples',
  'tetris',
  'score',
  'combo',
  'survive',
  'noRotate',
]);

const TYPE_SET = new Set(MISSION_TYPES);
const numberFormat = new Intl.NumberFormat('es-ES');

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function toPositiveInt(value, fallback = 1) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function formatNumber(value) {
  try {
    return numberFormat.format(value);
  } catch {
    return String(value);
  }
}

function describe(type, target, limit) {
  switch (type) {
    case 'lines':
      return `Limpia ${target} líneas`;
    case 'singles':
      return `Limpia ${target} líneas sencillas`;
    case 'doubles':
      return `Haz ${target} ${target === 1 ? 'doble' : 'dobles'}`;
    case 'triples':
      return `Haz ${target} ${target === 1 ? 'triple' : 'triples'}`;
    case 'tetris':
      return `Haz ${target} Tetris`;
    case 'score':
      return `Alcanza ${formatNumber(target)} puntos`;
    case 'combo':
      return `Logra un combo x${target}`;
    case 'survive':
      return `Sobrevive ${target} segundos`;
    case 'noRotate':
      return `Limpia ${target} líneas sin rotar más de ${limit} veces`;
    default:
      return 'Cumple la misión';
  }
}

function normalizeMission(mission, level) {
  const type = mission && mission.type;
  if (!TYPE_SET.has(type)) {
    throw new Error(`Tipo de misión desconocido: ${String(type)}`);
  }

  const target = toPositiveInt(mission.target);
  const limit = type === 'noRotate'
    ? toPositiveInt(mission.limit, Math.max(2, target + 2))
    : null;

  return Object.freeze({
    id: `${type}-${level}`,
    type,
    target,
    limit,
    text: typeof mission.text === 'string' && mission.text.trim()
      ? mission.text
      : describe(type, target, limit),
  });
}

// Lista fija de los primeros niveles. A partir de aquí las misiones son
// aleatorias con dificultad creciente.
export const FIXED_MISSIONS = Object.freeze([
  Object.freeze({ type: 'singles', target: 5, text: 'Limpia 5 líneas sencillas' }),
  Object.freeze({ type: 'doubles', target: 2, text: 'Haz 2 dobles' }),
  Object.freeze({ type: 'score', target: 2000, text: 'Alcanza 2.000 puntos' }),
  Object.freeze({ type: 'combo', target: 3, text: 'Logra un combo x3' }),
  Object.freeze({ type: 'tetris', target: 1, text: 'Haz 1 Tetris' }),
]);

export function randomMission(level, random = Math.random) {
  const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
  const step = Math.max(0, safeLevel - FIXED_MISSIONS.length - 1);
  const roll = clamp(Number(random()) || 0, 0, 0.999999);
  const type = MISSION_TYPES[Math.floor(roll * MISSION_TYPES.length)];

  switch (type) {
    case 'lines':
      return { type, target: 6 + Math.floor(step / 2) * 2 };
    case 'singles':
      return { type, target: 4 + Math.floor(step / 2) };
    case 'doubles':
      return { type, target: 2 + Math.floor(step / 3) };
    case 'triples':
      return { type, target: 1 + Math.floor(step / 4) };
    case 'tetris':
      return { type, target: 1 + Math.floor(step / 5) };
    case 'score':
      return { type, target: 2500 + step * 500 };
    case 'combo':
      return { type, target: 3 + Math.floor(step / 3) };
    case 'survive':
      return { type, target: 25 + step * 5 };
    case 'noRotate':
      return {
        type,
        target: 5 + Math.floor(step / 2) * 2,
        limit: 6 + Math.floor(step / 4),
      };
    default:
      return { type: 'lines', target: 6 + Math.floor(step / 2) * 2 };
  }
}

export function missionForLevel(level, random = Math.random) {
  const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
  if (safeLevel <= FIXED_MISSIONS.length) {
    return normalizeMission(FIXED_MISSIONS[safeLevel - 1], safeLevel);
  }
  return normalizeMission(randomMission(safeLevel, random), safeLevel);
}

export function createMissionTracker({
  random = Math.random,
  levels = FIXED_MISSIONS,
} = {}) {
  const table = Array.isArray(levels) && levels.length > 0 ? levels : FIXED_MISSIONS;
  const state = {
    level: 1,
    mission: null,
    progress: 0,
    progressMs: 0,
    rotations: 0,
    finished: false,
  };

  function resolve(level) {
    const candidate = level <= table.length
      ? table[level - 1]
      : randomMission(level, random);
    return normalizeMission(candidate, level);
  }

  function getProgress() {
    const target = state.mission ? state.mission.target : 1;
    const progress = state.finished
      ? target
      : clamp(state.progress, 0, target);
    return {
      level: state.level,
      mission: state.mission,
      progress,
      target,
      ratio: target > 0 ? progress / target : 0,
      finished: state.finished,
      rotations: state.rotations,
      limit: state.mission ? state.mission.limit : null,
    };
  }

  function start(level = 1) {
    const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
    state.level = safeLevel;
    state.mission = resolve(safeLevel);
    state.progress = 0;
    state.progressMs = 0;
    state.rotations = 0;
    state.finished = false;
    return getProgress();
  }

  function reset(level = 1) {
    return start(level);
  }

  function updateFromLines(payload) {
    const mission = state.mission;
    if (!mission) return;
    const count = clamp(Math.floor(Number(payload && payload.count) || 0), 0, 4);
    if (count <= 0) return;

    switch (mission.type) {
      case 'lines':
      case 'noRotate':
        state.progress += count;
        break;
      case 'singles':
        // Solo las limpiezas de una línea cuentan para esta misión.
        if (count === 1) state.progress += 1;
        break;
      case 'doubles':
        if (count === 2) state.progress += 1;
        break;
      case 'triples':
        if (count === 3) state.progress += 1;
        break;
      case 'tetris':
        if (count === 4) state.progress += 1;
        break;
      case 'combo': {
        const combo = Math.max(0, Math.floor(Number(payload.combo) || 0));
        state.progress = Math.max(state.progress, combo);
        break;
      }
      case 'score': {
        const score = Math.max(0, Math.floor(Number(payload.score) || 0));
        state.progress = Math.max(state.progress, score);
        break;
      }
      default:
        break;
    }
  }

  function updateFromLock(payload) {
    const mission = state.mission;
    if (!mission) return;

    if (mission.type === 'combo') {
      const combo = Math.max(0, Math.floor(Number(payload && payload.combo) || 0));
      if (combo <= 0) {
        state.progress = 0;
      } else {
        state.progress = Math.max(state.progress, combo);
      }
    }

    if (mission.type === 'score' && payload && Number.isFinite(Number(payload.score))) {
      state.progress = Math.max(state.progress, Math.floor(Number(payload.score)));
    }
  }

  function handle(event, payload = {}) {
    const completedNow = false;

    if (!state.mission || state.finished) {
      return { ...getProgress(), completed: completedNow };
    }

    switch (event) {
      case 'linesCleared':
        updateFromLines(payload);
        break;
      case 'lock':
        updateFromLock(payload);
        break;
      case 'tick': {
        if (state.mission.type === 'survive') {
          const dt = Math.max(0, Number(payload.dt) || 0);
          state.progressMs += dt;
          state.progress = Math.floor(state.progressMs / 1000);
        }
        break;
      }
      case 'rotate': {
        if (state.mission.type === 'noRotate') {
          state.rotations += 1;
          if (state.rotations > state.mission.limit) {
            state.progress = 0;
            state.rotations = 0;
          }
        }
        break;
      }
      default:
        break;
    }

    state.progress = clamp(state.progress, 0, state.mission.target);
    const reached = state.mission.target > 0 && state.progress >= state.mission.target;
    if (reached) {
      state.progress = state.mission.target;
      state.finished = true;
    }

    return { ...getProgress(), completed: reached };
  }

  start(1);

  return {
    start,
    reset,
    handle,
    getProgress,
  };
}
