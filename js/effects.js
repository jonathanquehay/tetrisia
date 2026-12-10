import { COLORS, SHAPES } from './pieces.js?v=022';
import { createSpringShake } from './spring-shake.js?v=022';

const FALLBACK_COLOR = '#8a97a8';
const DEFAULT_MAX_PARTICLES = 520;
const MAX_FLASHES = 8;
const MAX_TRAILS = 6;
const MAX_TEXTS = 8;
const TEXT_LIFE = 800;
const MAX_DELTA_MS = 50;
const SPRITE_SIZE = 32;
const FADE_IN = 0.08;

// Presupuesto de emisión por evento: nunca se sobrepasa el pool con un solo golpe.
const SPAWN_BUDGET = {
  lock: 40,
  lines: 160,
  harddrop: 16,
  mission: 90,
  beat: 8,
};

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function parseColor(color) {
  if (typeof color !== 'string') return [255, 255, 255];
  const hex = color.replace('#', '');
  if (hex.length === 3) {
    return [
      parseInt(hex[0] + hex[0], 16),
      parseInt(hex[1] + hex[1], 16),
      parseInt(hex[2] + hex[2], 16),
    ];
  }
  if (hex.length !== 6) return [255, 255, 255];
  const value = Number.parseInt(hex, 16);
  if (!Number.isFinite(value)) return [255, 255, 255];
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgba(color, alpha) {
  const [r, g, b] = parseColor(color);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getPixelRatio() {
  const ratio = globalThis.devicePixelRatio;
  return clamp(Number.isFinite(ratio) ? ratio : 1, 1, 2);
}

function prepareCanvas(canvas, width, height) {
  const ratio = getPixelRatio();
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context is not available');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx, ratio };
}

// Añade un subpath sin resetear el path actual (varias celdas en un solo trazo).
function addRoundedRect(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function createParticle(index) {
  return {
    index,
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    gravity: 0,
    drag: 0,
    life: 0,
    maxLife: 1,
    size: 3,
    opacity: 1,
    color: FALLBACK_COLOR,
    kind: 'dust',
    dirX: 0,
    dirY: 1,
    sprite: null,
  };
}

function createFlash() {
  return { active: false, rows: [], colors: [], life: 0, maxLife: 1 };
}

function createTrail() {
  return {
    active: false,
    xs: [],
    fromRow: 0,
    toRow: 0,
    life: 0,
    maxLife: 1,
    gradient: null,
  };
}

function createText() {
  return {
    active: false,
    text: '',
    x: 0,
    startY: 0,
    life: 0,
    maxLife: 1,
    color: '#ffffff',
    size: 30,
    scale: 1,
    rise: 60,
    glow: false,
  };
}

const LINE_TEXT_STYLES = {
  1: { label: 'x1', color: '#e6ebf2', size: 52, scale: 1, glow: false },
  2: { label: 'x2', color: '#dfc27a', size: 60, scale: 1.06, glow: false },
  3: { label: 'x3', color: '#deaa7a', size: 68, scale: 1.12, glow: true },
  4: { label: 'x4', suffix: 'TETRIS!', color: '#cf8b8b', size: 78, scale: 1.18, glow: true },
};

export function createEffects(canvas, {
  width = 300,
  height = 600,
  columns = 10,
  rows = 20,
  cellSize = 30,
  container = null,
  maxParticles = DEFAULT_MAX_PARTICLES,
} = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new Error('A valid canvas is required');
  }

  let theme = null;
  const safeMax = clamp(Math.floor(Number(maxParticles) || DEFAULT_MAX_PARTICLES), 80, 1200);
  const { ctx } = prepareCanvas(canvas, width, height);
  let ratio = getPixelRatio();

  const particles = Array.from({ length: safeMax }, (_, index) => createParticle(index));
  const freeStack = new Int32Array(safeMax);
  const flashes = Array.from({ length: MAX_FLASHES }, createFlash);
  const trails = Array.from({ length: MAX_TRAILS }, createTrail);
  const texts = Array.from({ length: MAX_TEXTS }, createText);
  const ghost = { active: false, color: FALLBACK_COLOR, cells: [] };
  const spriteCache = new Map();

  let freeCount = 0;
  let recycleCursor = 0;
  let flashCursor = 0;
  let trailCursor = 0;
  let textCursor = 0;
  let spawnBudget = 0;
  let elapsed = 0;
  let pulseValue = 0;
  let lastTransform = '';

  let reduced = typeof globalThis.matchMedia === 'function'
    && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // En móvil/tablet el tablero se mira más lejos y el temblor se percibe menos:
  // se amplifica el desplazamiento (más horizontal que vertical para no invadir
  // el panel ni el pad) y se alarga un poco cada sacudida.
  const coarsePointer = typeof globalThis.matchMedia === 'function'
    && globalThis.matchMedia('(pointer: coarse)').matches;
  const shakeX = coarsePointer ? 1.8 : 1;
  const shakeY = coarsePointer ? 1.35 : 1;

  // Resorte amortiguado: el desplazamiento nace de un impulso y no de una
  // envolvente fija. El transform es exclusivo de este efecto.
  const springShake = createSpringShake({
    scaleX: shakeX,
    scaleY: shakeY,
    maxX: coarsePointer ? 64 : 44,
    maxY: coarsePointer ? 40 : 30,
    maxTiltDeg: coarsePointer ? 5 : 3.5,
  });
  const tiltScale = coarsePointer ? 1.35 : 1;
  const IMPACT_WINDOW_MS = 40;
  let lastImpactAt = -Infinity;
  let lastImpactAmplitude = 0;
  // Alterna el sentido del giro lateral para que dos limpiezas seguidas no se
  // sumen siempre hacia el mismo lado.
  let tiltSign = 1;

  function resetFreeList() {
    freeCount = particles.length;
    for (let i = 0; i < freeCount; i += 1) freeStack[i] = i;
  }

  resetFreeList();

  function acquireParticle() {
    if (freeCount > 0) {
      freeCount -= 1;
      return particles[freeStack[freeCount]];
    }
    // Pool lleno: sobrescribe la partícula más antigua.
    const particle = particles[recycleCursor];
    recycleCursor = (recycleCursor + 1) % particles.length;
    return particle;
  }

  function releaseParticle(particle) {
    if (!particle.active) return;
    particle.active = false;
    if (freeCount < freeStack.length) {
      freeStack[freeCount] = particle.index;
      freeCount += 1;
    }
  }

  function createSprite(color, hot) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return null;
    }
    const key = hot ? `${color}|hot` : color;
    const cached = spriteCache.get(key);
    if (cached !== undefined) return cached;

    const surface = document.createElement('canvas');
    surface.width = SPRITE_SIZE;
    surface.height = SPRITE_SIZE;
    const spriteCtx = surface.getContext('2d');
    if (!spriteCtx) {
      spriteCache.set(key, null);
      return null;
    }

    const [r, g, b] = parseColor(color);
    const half = SPRITE_SIZE / 2;
    const gradient = spriteCtx.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, hot ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.82)');
    gradient.addColorStop(
      hot ? 0.3 : 0.36,
      `rgba(${r}, ${g}, ${b}, ${hot ? 0.9 : 0.85})`,
    );
    gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    spriteCtx.fillStyle = gradient;
    spriteCtx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);

    spriteCache.set(key, surface);
    return surface;
  }

  function setReducedMotion(event) {
    reduced = Boolean(event.matches);
    if (reduced) {
      stopShake();
      for (const trail of trails) trail.active = false;
      for (const particle of particles) releaseParticle(particle);
    }
  }

  let motionQuery = null;
  if (typeof globalThis.matchMedia === 'function') {
    motionQuery = globalThis.matchMedia('(prefers-reduced-motion: reduce)');
    reduced = motionQuery.matches;
    if (typeof motionQuery.addEventListener === 'function') {
      motionQuery.addEventListener('change', setReducedMotion);
    } else if (typeof motionQuery.addListener === 'function') {
      motionQuery.addListener(setReducedMotion);
    }
  }

  function spawnParticle({
    x,
    y,
    vx = 0,
    vy = 0,
    gravity = 0,
    drag = 0,
    life = 400,
    size = 3,
    opacity = 1,
    color = FALLBACK_COLOR,
    kind = 'dust',
  }) {
    if (spawnBudget <= 0) return null;
    spawnBudget -= 1;

    const particle = acquireParticle();
    particle.active = true;
    particle.x = x;
    particle.y = y;
    particle.vx = vx;
    particle.vy = vy;
    particle.gravity = gravity;
    particle.drag = drag;
    particle.life = life;
    particle.maxLife = life;
    particle.size = size;
    particle.opacity = opacity;
    particle.color = color;
    particle.kind = kind;

    let dirX = vx;
    let dirY = vy;
    if (Math.abs(dirX) < 1e-3 && Math.abs(dirY) < 1e-3) dirY = 1;
    const length = Math.sqrt(dirX * dirX + dirY * dirY) || 1;
    particle.dirX = dirX / length;
    particle.dirY = dirY / length;
    particle.sprite = createSprite(color, kind === 'spark');
    return particle;
  }

  function addFlash(rowList, colorRows, life) {
    const flash = flashes[flashCursor];
    flashCursor = (flashCursor + 1) % flashes.length;
    flash.active = true;
    flash.rows = Array.isArray(rowList) ? [...rowList] : [];
    flash.colors = Array.isArray(colorRows) ? colorRows : [];
    flash.life = life;
    flash.maxLife = life;
  }

  function addTrail(xs, fromRow, toRow, color) {
    const trail = trails[trailCursor];
    trailCursor = (trailCursor + 1) % trails.length;
    trail.active = true;
    trail.xs = [...xs];
    trail.fromRow = fromRow;
    trail.toRow = toRow;
    trail.life = 210;
    trail.maxLife = 210;
    const y0 = fromRow * cellSize;
    const y1 = (toRow + 1) * cellSize;
    const gradient = ctx.createLinearGradient(0, y0, 0, y1);
    gradient.addColorStop(0, rgba(color, 0));
    gradient.addColorStop(0.55, rgba(color, 0.22));
    gradient.addColorStop(1, rgba(color, 0.7));
    trail.gradient = gradient;
  }

  function stopShake() {
    springShake.stop();
    lastImpactAt = -Infinity;
    lastImpactAmplitude = 0;
    lastTransform = '';
    if (container && container.style) container.style.transform = '';
  }

  function triggerShake(amplitude, { dirX = 0, dirY = 1 } = {}) {
    if (reduced || !container) return false;
    const amp = Number(amplitude);
    if (!Number.isFinite(amp) || amp <= 0) return false;

    // Misma jugada (hard drop + limpieza, Tetris + hard drop): gana el impacto
    // más fuerte en vez de sumar dos sacudidas completas.
    if (elapsed - lastImpactAt < IMPACT_WINDOW_MS) {
      if (amp <= lastImpactAmplitude) return false;
      springShake.stop();
    }

    lastImpactAt = elapsed;
    lastImpactAmplitude = amp;
    springShake.impulse(amp, { dirX, dirY });
    return true;
  }

  // Comparte la salida de transform con la traslación: nunca se escribe aparte.
  function triggerTilt(amplitudeDeg, { dirX = 0, dirY = 1 } = {}) {
    if (reduced || !container) return false;
    const amp = Number(amplitudeDeg);
    if (!Number.isFinite(amp) || amp <= 0) return false;
    springShake.tiltImpulse(amp * tiltScale, { dirX, dirY });
    return true;
  }

  function lockBurst({ type, cells }) {
    if (reduced || !Array.isArray(cells) || cells.length === 0) return;
    const color = COLORS[type] ?? FALLBACK_COLOR;

    let minX = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const cell of cells) {
      if (cell.x < minX) minX = cell.x;
      if (cell.x > maxX) maxX = cell.x;
      if (cell.y > maxY) maxY = cell.y;
    }

    for (const cell of cells) {
      const centerX = (cell.x + 0.5) * cellSize;
      const centerY = (cell.y + 0.5) * cellSize;
      // Normal del borde de aterrizaje: el polvo sale de la cara que toca el tablero.
      const nx = cell.x === minX ? -1 : cell.x === maxX ? 1 : 0;
      const ny = cell.y === maxY ? 1 : 0;

      for (let i = 0; i < 3; i += 1) {
        let dirX = nx;
        let dirY = ny;
        if (dirX === 0 && dirY === 0) {
          const angle = randomBetween(0, Math.PI * 2);
          dirX = Math.cos(angle);
          dirY = Math.sin(angle);
        }
        const speed = randomBetween(26, 78);
        spawnParticle({
          x: centerX + dirX * cellSize * 0.32 + randomBetween(-4, 4),
          y: centerY + dirY * cellSize * 0.32 + randomBetween(-4, 4),
          vx: dirX * speed + randomBetween(-14, 14),
          vy: dirY * speed - randomBetween(8, 44),
          gravity: 780,
          drag: 0.7,
          life: randomBetween(260, 520),
          size: randomBetween(2.2, 4.6),
          opacity: 0.9,
          color,
          kind: Math.random() < 0.2 ? 'spark' : 'dust',
        });
      }
    }

    const top = cells.reduce((best, cell) => (cell.y < best.y ? cell : best), cells[0]);
    spawnParticle({
      x: (top.x + 0.5) * cellSize,
      y: (top.y + 0.5) * cellSize,
      vx: randomBetween(-18, 18),
      vy: randomBetween(-120, -70),
      gravity: 640,
      drag: 0.5,
      life: 340,
      size: 3.4,
      opacity: 0.85,
      color,
      kind: 'spark',
    });
  }

  function dissolveLines({ rows: clearedRows, colors, count, combo }) {
    const rowList = Array.isArray(clearedRows) ? clearedRows : [];
    const lineCount = Number.isFinite(count) ? count : rowList.length;
    addFlash(rowList, colors, reduced ? 160 : 260);

    if (!reduced) {
      const colorRows = Array.isArray(colors) ? colors : [];
      for (let r = 0; r < rowList.length; r += 1) {
        const rowColors = Array.isArray(colorRows[r]) ? colorRows[r] : [];
        for (let x = 0; x < rowColors.length; x += 1) {
          const type = rowColors[x];
          if (!type) continue;
          const color = COLORS[type] ?? FALLBACK_COLOR;
          const centerX = (x + 0.5) * cellSize;
          const centerY = (rowList[r] + 0.5) * cellSize;
          for (let i = 0; i < 4; i += 1) {
            const spark = Math.random() < 0.18;
            spawnParticle({
              x: centerX + randomBetween(-cellSize * 0.35, cellSize * 0.35),
              y: centerY + randomBetween(-cellSize * 0.3, cellSize * 0.3),
              vx: randomBetween(-170, 170),
              vy: randomBetween(-300, -80),
              gravity: 940,
              drag: 0.35,
              life: randomBetween(380, 700),
              size: spark ? randomBetween(2.6, 4.4) : randomBetween(3, 6),
              opacity: 0.95,
              color,
              kind: spark ? 'spark' : 'dust',
            });
          }
        }
      }
    }

    if (!reduced) {
      // El combo amplifica el golpe: cada limpieza encadenada pega más.
      const comboBoost = 1 + Math.min(Math.max((Number(combo) || 1) - 1, 0), 5) * 0.09;
      const amplitude = (lineCount >= 4 ? 30 : 12 + (lineCount - 1) * 4) * comboBoost;
      // La sacudida de líneas conserva el carácter lateral dominante de antes,
      // con una componente vertical corta.
      if (triggerShake(amplitude, { dirX: 1, dirY: 0.25 })) {
        tiltSign = -tiltSign;
        const tilt = (lineCount >= 4 ? 3 : 1 + (lineCount - 1) * 0.5) * comboBoost;
        triggerTilt(Math.min(3.2, tilt), { dirX: tiltSign, dirY: 0.15 });
      }
    }
  }

  function findFreeTextY(y) {
    let candidate = y;
    for (let guard = 0; guard < 5; guard += 1) {
      let clash = false;
      for (const text of texts) {
        if (text.active && Math.abs(text.startY - candidate) < 46) {
          clash = true;
          break;
        }
      }
      if (!clash) break;
      candidate -= 56;
    }
    return clamp(candidate, cellSize, height - cellSize);
  }

  function spawnText({ text, y, color, size, scale, glow = false, rise = 84 }) {
    const entry = texts[textCursor];
    textCursor = (textCursor + 1) % texts.length;
    entry.active = true;
    entry.text = text;
    entry.x = width / 2;
    entry.startY = y;
    entry.life = TEXT_LIFE;
    entry.maxLife = TEXT_LIFE;
    entry.color = color;
    entry.size = size;
    entry.scale = scale;
    entry.rise = rise;
    entry.glow = glow;
    return entry;
  }

  function floatingLines({ rows: clearedRows, count, combo }) {
    const lineCount = clamp(Math.floor(Number(count) || 0), 0, 4);
    if (lineCount <= 0) return;

    const rowList = Array.isArray(clearedRows)
      ? clearedRows.filter((row) => Number.isFinite(row))
      : [];
    const centerRow = rowList.length > 0
      ? rowList.reduce((total, row) => total + row, 0) / rowList.length
      : rows / 2;
    const style = LINE_TEXT_STYLES[lineCount] ?? LINE_TEXT_STYLES[1];
    const mainY = findFreeTextY((centerRow + 0.5) * cellSize);

    spawnText({
      text: style.label,
      y: mainY,
      color: style.color,
      size: style.size,
      scale: style.scale,
      glow: style.glow,
    });

    // El Tetris se dibuja en dos piezas para que la "x4" pueda ser enorme sin
    // salirse del ancho del tablero.
    if (style.suffix) {
      spawnText({
        text: style.suffix,
        y: findFreeTextY(mainY - 56),
        color: style.color,
        size: 40,
        scale: 1,
        glow: true,
      });
    }

    const comboCount = Math.max(0, Math.floor(Number(combo) || 0));
    if (comboCount >= 2) {
      spawnText({
        text: `COMBO x${comboCount}`,
        y: findFreeTextY(mainY - (style.suffix ? 112 : 44)),
        color: '#a6d6e0',
        size: 34,
        scale: 1.02,
        glow: true,
        rise: 64,
      });
    }
  }

  function missionBurst() {
    if (reduced) return;
    triggerTilt(1.2, { dirX: 1, dirY: 0.6 });
    const palette = ['#a6d6e0', '#a99ad6', '#dfc27a', '#e6ebf2'];
    const originX = width / 2;
    const originY = height * 0.45;

    for (let i = 0; i < 52; i += 1) {
      const angle = randomBetween(-Math.PI * 0.92, -Math.PI * 0.08);
      const speed = randomBetween(120, 380);
      spawnParticle({
        x: originX + randomBetween(-width * 0.22, width * 0.22),
        y: originY + randomBetween(-18, 18),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: 520,
        drag: 0.4,
        life: randomBetween(520, 1000),
        size: randomBetween(2.5, 6),
        opacity: 0.95,
        color: palette[i % palette.length],
        kind: Math.random() < 0.55 ? 'spark' : 'dust',
      });
    }
  }

  function hardDropTrail({ type, cells, distance }) {
    if (reduced || !Array.isArray(cells) || cells.length === 0) return;
    if (!Number.isFinite(distance) || distance <= 0) return;

    const color = COLORS[type] ?? FALLBACK_COLOR;
    let minY = Infinity;
    let maxY = -Infinity;
    const xs = [];

    for (const cell of cells) {
      if (!xs.includes(cell.x)) xs.push(cell.x);
      minY = Math.min(minY, cell.y);
      maxY = Math.max(maxY, cell.y);
    }

    addTrail(xs, minY, maxY + distance, color);
    // El impulso sigue la columna media: la sacudida “empuja” donde cayó.
    const meanX = xs.reduce((total, column) => total + column, 0) / xs.length;
    const dirX = clamp((2 * (meanX + 0.5)) / columns - 1, -0.45, 0.45);
    triggerShake(Math.min(18, 5 + distance * 0.4), { dirX, dirY: 1 });
    triggerTilt(Math.min(2, 0.8 + distance * 0.07), { dirX: -dirX * 0.4, dirY: 1 });

    const streaks = Math.min(12, 4 + Math.floor(distance / 4));
    for (let i = 0; i < streaks; i += 1) {
      const column = xs[Math.floor(Math.random() * xs.length)];
      spawnParticle({
        x: (column + 0.5) * cellSize + randomBetween(-cellSize * 0.25, cellSize * 0.25),
        y: randomBetween(minY * cellSize, (maxY + distance + 1) * cellSize),
        vx: randomBetween(-24, 24),
        vy: randomBetween(80, 240),
        gravity: 0,
        drag: 1.4,
        life: randomBetween(120, 220),
        size: randomBetween(2.6, 5),
        opacity: 0.7,
        color,
        kind: 'spark',
      });
    }
  }

  function syncGhost(game) {
    ghost.active = false;
    if (!game || game.status !== 'playing' || !game.active) return;

    const ghostY = game.getGhostY();
    if (ghostY === null) return;
    const offset = ghostY - game.active.y;
    if (offset <= 0) return;

    const rotation = ((game.active.rotation % 4) + 4) % 4;
    const shape = SHAPES[game.active.type]?.[rotation];
    if (!shape) return;

    // Sin getCells(): reutiliza los objetos del buffer de la fantasma.
    let count = 0;
    for (const [dx, dy] of shape) {
      const target = ghost.cells[count] ?? { x: 0, y: 0 };
      target.x = game.active.x + dx;
      target.y = game.active.y + dy + offset;
      ghost.cells[count] = target;
      count += 1;
    }
    ghost.cells.length = count;
    ghost.color = COLORS[game.active.type] ?? FALLBACK_COLOR;
    ghost.active = true;
  }

  function updateParticles(dt) {
    const dtSeconds = dt / 1000;
    for (const particle of particles) {
      if (!particle.active) continue;
      particle.life -= dt;
      if (particle.life <= 0) {
        releaseParticle(particle);
        continue;
      }
      particle.vy += particle.gravity * dtSeconds;
      const damping = Math.max(0, 1 - particle.drag * dtSeconds);
      particle.vx *= damping;
      particle.vy *= damping;
      particle.x += particle.vx * dtSeconds;
      particle.y += particle.vy * dtSeconds;
    }
  }

  function updateFlashes(dt) {
    for (const flash of flashes) {
      if (!flash.active) continue;
      flash.life -= dt;
      if (flash.life <= 0) flash.active = false;
    }
  }

  function updateTrails(dt) {
    for (const trail of trails) {
      if (!trail.active) continue;
      trail.life -= dt;
      if (trail.life <= 0) trail.active = false;
    }
  }

  function updateTexts(dt) {
    for (const text of texts) {
      if (!text.active) continue;
      text.life -= dt;
      if (text.life <= 0) text.active = false;
    }
  }

  function updateShake(dt) {
    if (!container) return;
    const delta = Number.isFinite(dt) && dt > 0 ? Math.min(dt, MAX_DELTA_MS) : 0;
    springShake.update(delta);
    if (!springShake.isActive()) {
      if (lastTransform !== '') stopShake();
      return;
    }
    const next = springShake.getRenderTransform();
    if (next === lastTransform) return;
    lastTransform = next;
    container.style.transform = next;
  }

  function update(dt, options = {}) {
    const delta = Number.isFinite(dt) && dt > 0 ? Math.min(dt, MAX_DELTA_MS) : 0;
    elapsed = (elapsed + delta) % 1000000;
    const nextPulse = Number(options.pulse);
    pulseValue = Number.isFinite(nextPulse) ? clamp(nextPulse, 0, 1) : pulseValue;
    updateShake(delta);
    updateFlashes(delta);
    updateTrails(delta);
    updateTexts(delta);
    updateParticles(delta);
  }

  function traceGhostCells(inset) {
    ctx.beginPath();
    for (const cell of ghost.cells) {
      addRoundedRect(
        ctx,
        cell.x * cellSize + inset,
        cell.y * cellSize + inset,
        cellSize - inset * 2,
        cellSize - inset * 2,
        Math.max(2, cellSize * 0.15),
      );
    }
  }

  function drawGhost() {
    if (!ghost.active) return;
    // Pulso global (BPM) cuando existe; fallback al seno local.
    const beatPulse = reduced ? 0 : pulseValue;
    const pulse = reduced
      ? 0.3
      : (beatPulse > 0.001 ? 0.32 + beatPulse * 0.28 : 0.36 + 0.14 * Math.sin(elapsed / 250));
    const inset = 0.5;
    ctx.save();
    ctx.strokeStyle = ghost.color;
    ctx.lineJoin = 'round';
    // Halo exterior en dos pasadas (sin shadowBlur): no duplica el contorno de render.js.
    ctx.globalAlpha = pulse * 0.3;
    ctx.lineWidth = 7;
    traceGhostCells(inset);
    ctx.stroke();
    ctx.globalAlpha = pulse * 0.7;
    ctx.lineWidth = 2;
    traceGhostCells(inset);
    ctx.stroke();
    ctx.restore();
  }

  function drawTrails() {
    for (const trail of trails) {
      if (!trail.active || !trail.gradient) continue;
      const alpha = trail.life / trail.maxLife;
      const y = trail.fromRow * cellSize;
      const height = (trail.toRow - trail.fromRow + 1) * cellSize;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = trail.gradient;
      for (const column of trail.xs) {
        ctx.fillRect(
          column * cellSize + cellSize * 0.18,
          y,
          cellSize * 0.64,
          height,
        );
      }
      ctx.restore();
    }
  }

  function drawFlashes() {
    for (const flash of flashes) {
      if (!flash.active) continue;
      const progress = Math.max(0, flash.life / flash.maxLife);
      const alpha = 0.9 * progress;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < flash.rows.length; i += 1) {
        const row = flash.rows[i];
        const rowTypes = flash.colors[i];
        let tint = '#b9d4e2';
        if (Array.isArray(rowTypes)) {
          for (let c = 0; c < rowTypes.length; c += 1) {
            if (rowTypes[c] && COLORS[rowTypes[c]]) {
              tint = COLORS[rowTypes[c]];
              break;
            }
          }
        }
        const y = row * cellSize;
        ctx.globalAlpha = alpha * 0.75;
        ctx.fillStyle = tint;
        ctx.fillRect(0, y, width, cellSize);
        ctx.globalAlpha = alpha * 0.5;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, y + cellSize * 0.3, width, cellSize * 0.4);
      }
      ctx.restore();
    }
  }

  function drawTexts() {
    // En tests y entornos sin canvas de texto completo, no hay nada que pintar.
    if (typeof ctx.fillText !== 'function') return;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const text of texts) {
      if (!text.active) continue;
      const remaining = clamp(text.life / text.maxLife, 0, 1);
      const progress = 1 - remaining;
      const fadeIn = Math.min(1, progress / 0.12);
      const fadeOut = progress > 0.55 ? Math.max(0, (1 - progress) / 0.45) : 1;
      const alpha = Math.min(fadeIn, fadeOut);
      if (alpha <= 0.01) continue;

      const eased = reduced ? 0 : 1 - Math.pow(1 - progress, 3);
      const y = text.startY - text.rise * eased;
      const grow = reduced ? 1 : 0.86 + 0.24 * Math.min(1, progress / 0.4);
      let size = Math.max(1, Math.round(text.size * text.scale * grow));

      ctx.globalAlpha = alpha;
      ctx.fillStyle = text.color;
      ctx.font = `800 ${size}px "Segoe UI", system-ui, sans-serif`;

      // Los textos grandes se reducen solo lo justo para no cortarse en el
      // ancho del tablero (sobre todo "TETRIS!" en pantallas estrechas).
      if (typeof ctx.measureText === 'function') {
        const maxTextWidth = Math.max(40, width - 24);
        const measured = ctx.measureText(text.text).width;
        if (measured > maxTextWidth) {
          size = Math.max(1, Math.floor(size * (maxTextWidth / measured)));
          ctx.font = `800 ${size}px "Segoe UI", system-ui, sans-serif`;
        }
      }

      ctx.shadowColor = text.glow ? text.color : 'rgba(5, 7, 13, 0.85)';
      ctx.shadowBlur = text.glow ? 20 : 8;
      ctx.fillText(text.text, text.x, y);
    }
    ctx.restore();
  }

  function drawParticlePass(kind) {
    ctx.save();
    ctx.globalCompositeOperation = kind === 'spark' ? 'lighter' : 'source-over';
    for (const particle of particles) {
      if (!particle.active || particle.kind !== kind) continue;
      const remaining = clamp(particle.life / particle.maxLife, 0, 1);
      const progress = 1 - remaining;
      const ramp = Math.min(1, progress / FADE_IN);
      const fade = (1 - progress) * Math.sqrt(1 - progress);
      const alpha = particle.opacity * ramp * fade;
      if (alpha <= 0.01) continue;

      const size = particle.size * (1 - 0.3 * progress);
      ctx.globalAlpha = alpha;

      if (kind === 'spark') {
        if (particle.sprite && typeof ctx.drawImage === 'function') {
          const length = size * 3.2;
          const thickness = Math.max(1.4, size * 0.85);
          ctx.save();
          ctx.translate(particle.x, particle.y);
          ctx.rotate(Math.atan2(particle.dirY, particle.dirX));
          ctx.drawImage(particle.sprite, -length / 2, -thickness / 2, length, thickness);
          ctx.restore();
          continue;
        }
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = Math.max(1, size * 0.6);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(particle.x - particle.dirX * size * 1.6, particle.y - particle.dirY * size * 1.6);
        ctx.lineTo(particle.x + particle.dirX * size * 1.6, particle.y + particle.dirY * size * 1.6);
        ctx.stroke();
        continue;
      }

      if (particle.sprite && typeof ctx.drawImage === 'function') {
        const side = size * 2.6;
        ctx.drawImage(particle.sprite, particle.x - side / 2, particle.y - side / 2, side, side);
        continue;
      }

      ctx.fillStyle = particle.color;
      ctx.fillRect(
        particle.x - size / 2,
        particle.y - size / 2,
        size,
        size,
      );
    }
    ctx.restore();
  }

  function drawParticles() {
    drawParticlePass('dust');
    drawParticlePass('spark');
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    drawGhost();
    drawTrails();
    drawFlashes();
    drawParticles();
    drawTexts();
  }

  function clearTransient() {
    for (const particle of particles) releaseParticle(particle);
    for (const flash of flashes) flash.active = false;
    for (const trail of trails) trail.active = false;
    for (const text of texts) text.active = false;
  }

  function setTheme(next) { theme = next || null; return theme; }
  function getTheme() { return theme; }

function reset() {
    clearTransient();
    stopShake();
    ghost.active = false;
    ghost.cells.length = 0;
    elapsed = 0;
    pulseValue = 0;
    spawnBudget = 0;
    recycleCursor = 0;
    flashCursor = 0;
    trailCursor = 0;
    textCursor = 0;
    resetFreeList();
  }

  function beatBurst(payload = {}) {
    if (reduced) return;
    // Pulso ambiental muy sutil: base para capas visuales sincronizadas al BPM.
    const strength = clamp(Number(payload.strength) || 0.5, 0, 1);
    const count = Math.max(2, Math.round(4 * strength));
    const color = '#7ec4d4';
    for (let i = 0; i < count; i += 1) {
      spawnParticle({
        x: randomBetween(width * 0.15, width * 0.85),
        y: randomBetween(height * 0.1, height * 0.35),
        vx: randomBetween(-10, 10),
        vy: randomBetween(8, 28),
        gravity: 0,
        drag: 0.8,
        life: randomBetween(260, 420),
        size: randomBetween(1.5, 2.6),
        opacity: 0.18 + strength * 0.12,
        color,
        kind: 'spark',
      });
    }
  }

  function handle(name, payload) {
    spawnBudget = SPAWN_BUDGET[name] ?? 0;
    switch (name) {
      case 'lock':
        lockBurst(payload ?? {});
        break;
      case 'lines':
        dissolveLines(payload ?? {});
        break;
      case 'linesCleared':
        floatingLines(payload ?? {});
        break;
      case 'mission':
        missionBurst();
        break;
      case 'eraUnlock':
        missionBurst();
        triggerShake(16, { dirX: 0.2, dirY: 0.2 });
        triggerTilt(1.3, { dirX: 0.1, dirY: 0.2 });
        break;
      case 'harddrop':
        hardDropTrail(payload ?? {});
        break;
      case 'beat':
        beatBurst(payload ?? {});
        break;
      case 'gameover':
      case 'reset':
        reset();
        break;
      default:
        break;
    }
    spawnBudget = 0;
  }

  function getParticleCount() {
    let count = 0;
    for (const particle of particles) {
      if (particle.active) count += 1;
    }
    return count;
  }

  function getFloatingTextCount() {
    let count = 0;
    for (const text of texts) {
      if (text.active) count += 1;
    }
    return count;
  }

  function resize(cssWidth, cssHeight) {
    if (!(cssWidth > 0) || !(cssHeight > 0)) return;
    const nextRatio = getPixelRatio();
    const pixelWidth = Math.max(1, Math.round(cssWidth * nextRatio));
    const pixelHeight = Math.max(1, Math.round(cssHeight * nextRatio));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    ratio = nextRatio;
    ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  }

  function getQuality() {
    return {
      reduced,
      dpr: ratio,
      maxParticles: particles.length,
      activeParticles: getParticleCount(),
      maxTexts: texts.length,
      activeTexts: getFloatingTextCount(),
      sprites: spriteCache.size,
      pulse: pulseValue,
      width,
      height,
      columns,
      rows,
      cellSize,
    };
  }

  return {
    handle,
    setTheme,
    getTheme,
    syncGhost,
    resize,
    update,
    draw,
    reset,
    getParticleCount,
    getFloatingTextCount,
    getQuality,
    destroy() {
      if (!motionQuery) return;
      if (typeof motionQuery.removeEventListener === 'function') {
        motionQuery.removeEventListener('change', setReducedMotion);
      } else if (typeof motionQuery.removeListener === 'function') {
        motionQuery.removeListener(setReducedMotion);
      }
    },
  };
}
