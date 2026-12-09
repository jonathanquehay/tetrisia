import { COLORS, SHAPES, getCells } from './pieces.js?v=022';

const BACKGROUND_TOP = '#131b28';
const BACKGROUND_BOTTOM = '#0b1119';
const GRID_LINE = 'rgba(148, 163, 184, 0.055)';
const FALLBACK_COLOR = '#8a97a8';

function getPixelRatio() {
  const ratio = globalThis.devicePixelRatio;
  return Math.min(Math.max(Number.isFinite(ratio) ? ratio : 1, 1), 2);
}

function parseColor(color) {
  if (typeof color !== 'string') return [120, 120, 120];
  const rgb = color.match(/rgba?\(([^)]+)\)/i);
  if (rgb) {
    const parts = rgb[1].trim().split(/[\s,/]+/).map(Number);
    return [
      Number.isFinite(parts[0]) ? parts[0] : 120,
      Number.isFinite(parts[1]) ? parts[1] : 120,
      Number.isFinite(parts[2]) ? parts[2] : 120,
    ];
  }
  const hex = color.replace('#', '').trim();
  const normalized = hex.length === 3
    ? hex.split('').map((part) => part + part).join('')
    : hex.padEnd(6, '0').slice(0, 6);
  const value = [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16),
  ];
  return value.map((n) => (Number.isFinite(n) ? n : 120));
}

function mix(color, [tr, tg, tb], amount) {
  const [r, g, b] = parseColor(color);
  const t = Math.max(0, Math.min(1, Number(amount) || 0));
  const blend = (from, to) => Math.round(from + (to - from) * t);
  return `rgb(${blend(r, tr)} ${blend(g, tg)} ${blend(b, tb)})`;
}

function lighten(color, amount) {
  return mix(color, [255, 255, 255], amount);
}

function darken(color, amount) {
  return mix(color, [0, 0, 0], amount);
}

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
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

const SPRITE_SCALE = 2;
const MAX_SPRITES = 64;
const cellSprites = new Map();

// Una celda como bloque de plástico iluminado desde arriba-izquierda: cuerpo con
// volumen, bisel, brillo especular y sombra de contacto. Se pinta una vez por
// color y tamaño en un sprite; el bucle solo hace drawImage.
function paintCell(ctx, x, y, size, color) {
  const inset = Math.max(1, Math.round(size * 0.055));
  const px = x + inset;
  const py = y + inset;
  const inner = size - inset * 2;
  const radius = Math.max(2, size * 0.16);

  ctx.save();

  // Sombra de contacto: la celda se apoya sobre la de abajo.
  roundedRect(ctx, px, py + size * 0.045, inner, inner, radius);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.38)';
  ctx.fill();

  // Cuerpo con luz clave desde arriba-izquierda.
  roundedRect(ctx, px, py, inner, inner, radius);
  const body = ctx.createLinearGradient(px, py, px + inner, py + inner);
  body.addColorStop(0, lighten(color, 0.46));
  body.addColorStop(0.4, color);
  body.addColorStop(1, darken(color, 0.42));
  ctx.fillStyle = body;
  ctx.fill();

  // Bisel: canto iluminado arriba-izquierda, sombra abajo-derecha.
  roundedRect(ctx, px, py, inner, inner, radius);
  const bevel = ctx.createLinearGradient(px, py, px + inner, py + inner);
  bevel.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
  bevel.addColorStop(0.45, 'rgba(255, 255, 255, 0.05)');
  bevel.addColorStop(0.6, 'rgba(0, 0, 0, 0.12)');
  bevel.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
  ctx.strokeStyle = bevel;
  ctx.lineWidth = Math.max(1, size * 0.06);
  ctx.stroke();

  // Brillo especular y sombra interior, recortados a la forma.
  ctx.save();
  roundedRect(ctx, px, py, inner, inner, radius);
  if (typeof ctx.clip === 'function') ctx.clip();

  const glintX = px + inner * 0.28;
  const glintY = py + inner * 0.26;
  const glint = ctx.createRadialGradient(glintX, glintY, 0, glintX, glintY, inner * 0.5);
  glint.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
  glint.addColorStop(0.5, 'rgba(255, 255, 255, 0.08)');
  glint.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glint;
  ctx.fillRect(px, py, inner, inner);

  const baseShade = ctx.createLinearGradient(px, py + inner * 0.55, px, py + inner);
  baseShade.addColorStop(0, 'rgba(0, 0, 0, 0)');
  baseShade.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
  ctx.fillStyle = baseShade;
  ctx.fillRect(px, py + inner * 0.55, inner, inner * 0.45);
  ctx.restore();

  ctx.restore();
}

function getCellSprite(size, color) {
  const key = `${size}|${color}`;
  const cached = cellSprites.get(key);
  if (cached !== undefined) return cached;

  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    cellSprites.set(key, null);
    return null;
  }

  const surface = document.createElement('canvas');
  surface.width = Math.max(1, Math.ceil(size * SPRITE_SCALE));
  surface.height = Math.max(1, Math.ceil(size * SPRITE_SCALE));
  const spriteCtx = surface.getContext('2d');
  if (!spriteCtx) {
    cellSprites.set(key, null);
    return null;
  }
  spriteCtx.scale(SPRITE_SCALE, SPRITE_SCALE);
  paintCell(spriteCtx, 0, 0, size, color);

  if (cellSprites.size >= MAX_SPRITES) cellSprites.clear();
  cellSprites.set(key, surface);
  return surface;
}

function drawCell(ctx, x, y, size, color) {
  const sprite = getCellSprite(size, color);
  if (sprite && typeof ctx.drawImage === 'function') {
    ctx.drawImage(sprite, x, y, size, size);
    return;
  }
  paintCell(ctx, x, y, size, color);
}

function drawGhostCell(ctx, x, y, size, color) {
  const inset = Math.max(2, Math.round(size * 0.11));
  const inner = size - inset * 2;

  ctx.save();
  roundedRect(ctx, x + inset, y + inset, inner, inner, Math.max(2, size * 0.14));
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, size * 0.055);
  ctx.stroke();
  ctx.restore();
}

function prepareCanvas(canvas, width, height) {
  const ratio = getPixelRatio();
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}

// El backing store sigue al tamaño CSS para que el canvas se vea nítido en móvil.
function applyCanvasSize(canvas, ctx, cssWidth, cssHeight, width, height) {
  const ratio = getPixelRatio();
  const pixelWidth = Math.max(1, Math.round(cssWidth * ratio));
  const pixelHeight = Math.max(1, Math.round(cssHeight * ratio));
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  return ratio;
}

export function createBoardRenderer(canvas, { cellSize = 30, columns = 10, rows = 20 } = {}) {
  const width = columns * cellSize;
  const height = rows * cellSize;
  const ctx = prepareCanvas(canvas, width, height);

  const MAX_GLOWS = 8;
  const GLOW_MS = 300;
  const glows = [];

  function addGlow(cells, type) {
    if (!Array.isArray(cells) || cells.length === 0) return false;
    const entry = {
      cells: cells.map(({ x, y }) => ({ x, y })),
      type,
      life: GLOW_MS,
    };
    glows.push(entry);
    while (glows.length > MAX_GLOWS) glows.shift();
    return true;
  }

  function updateGlow(dt) {
    if (glows.length === 0) return;
    const delta = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 50) : 0;
    if (delta === 0) return;
    for (let i = glows.length - 1; i >= 0; i -= 1) {
      glows[i].life -= delta;
      if (glows[i].life <= 0) glows.splice(i, 1);
    }
  }

  function drawGlows() {
    if (glows.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const glow of glows) {
      ctx.globalAlpha = 0.45 * Math.max(0, glow.life / GLOW_MS);
      ctx.fillStyle = COLORS[glow.type] ?? FALLBACK_COLOR;
      for (const cell of glow.cells) {
        roundedRect(
          ctx,
          cell.x * cellSize + 2,
          cell.y * cellSize + 2,
          cellSize - 4,
          cellSize - 4,
          Math.max(2, cellSize * 0.16),
        );
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawActiveRim(cells, color, pulse, offsetY) {
    const alpha = 0.16 + pulse * 0.22;
    if (alpha <= 0.02) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = lighten(color, 0.25);
    ctx.lineWidth = Math.max(1, cellSize * 0.07);
    for (const cell of cells) {
      if (cell.y < 0) continue;
      roundedRect(
        ctx,
        cell.x * cellSize + 1.5,
        (cell.y - offsetY) * cellSize + 1.5,
        cellSize - 3,
        cellSize - 3,
        Math.max(2, cellSize * 0.16),
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  function resetGlow() {
    glows.length = 0;
  }

  function drawBackground(pulse = 0) {
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, BACKGROUND_TOP);
    gradient.addColorStop(1, BACKGROUND_BOTTOM);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    const glowAlpha = 0.06 + pulse * 0.045;
    const glow = ctx.createRadialGradient(
      width / 2,
      height * 0.12,
      0,
      width / 2,
      height * 0.12,
      height * 0.8,
    );
    glow.addColorStop(0, `rgba(126, 196, 212, ${glowAlpha.toFixed(4)})`);
    glow.addColorStop(1, 'rgba(126, 196, 212, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // Haz superior: la luz entra desde el borde alto del tablero.
    const beam = ctx.createLinearGradient(0, 0, 0, height * 0.55);
    beam.addColorStop(0, 'rgba(214, 238, 245, 0.055)');
    beam.addColorStop(0.5, 'rgba(126, 196, 212, 0.02)');
    beam.addColorStop(1, 'rgba(126, 196, 212, 0)');
    ctx.fillStyle = beam;
    ctx.fillRect(0, 0, width, height * 0.55);

    // Viñeta: oscurece las esquinas y deja el centro limpio.
    const vignette = ctx.createRadialGradient(
      width / 2,
      height * 0.45,
      Math.min(width, height) * 0.2,
      width / 2,
      height * 0.45,
      Math.max(width, height) * 0.72,
    );
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(0.7, 'rgba(0, 0, 0, 0.08)');
    vignette.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);

    // Latido sutil en el fondo: un velo bajo que respira con el BPM.
    if (pulse > 0.001) {
      ctx.save();
      ctx.globalAlpha = pulse * 0.08;
      ctx.fillStyle = 'rgba(126, 196, 212, 0.12)';
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    ctx.strokeStyle = GRID_LINE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let col = 1; col < columns; col += 1) {
      const x = col * cellSize + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let row = 1; row < rows; row += 1) {
      const y = row * cellSize + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  }

  function draw(game, options = {}) {
    const reduced = Boolean(options && options.reducedMotion);
    const pulse = reduced ? 0 : Math.max(0, Math.min(1, Number(options.pulse) || 0));
    // Filas que se dibuja la pieza activa por encima de su posición real (0–1).
    const offsetY = Math.max(0, Math.min(1, Number(options.offsetY) || 0));
    // Colapso al limpiar: la cuadrícula ya está limpia, así que cada fila se
    // dibuja por encima de su posición final mientras la pila cae a su sitio.
    const collapse = options ? options.collapse : null;
    const hasCollapse = collapse && typeof collapse.shiftFor === 'function';
    // Asentamiento al bloquear: esas celdas ya están en la cuadrícula, así que se
    // omiten del bucle normal y se dibujan aparte con su rebote.
    const settle = options ? options.settle : null;
    const hasSettle = settle && typeof settle.hides === 'function';

    updateGlow(options.dt);

    ctx.clearRect(0, 0, width, height);
    drawBackground(pulse);

    for (let y = 0; y < rows; y += 1) {
      const row = game.board.grid[y];
      const shift = hasCollapse
        ? Math.max(0, Math.min(rows, Number(collapse.shiftFor(y)) || 0))
        : 0;
      const drawY = (y - shift) * cellSize;
      for (let x = 0; x < columns; x += 1) {
        const type = row[x];
        if (type && !(hasSettle && settle.hides(x, y))) {
          drawCell(ctx, x * cellSize, drawY, cellSize, COLORS[type] ?? FALLBACK_COLOR);
        }
      }
    }

    if (!reduced) drawGlows();

    if (hasSettle && settle.isActive()) {
      for (const cell of settle.getCells()) {
        const color = COLORS[cell.type] ?? FALLBACK_COLOR;
        drawCell(ctx, cell.x * cellSize, (cell.y - cell.offset) * cellSize, cellSize, color);
      }
    }

    if (!game.active) return;

    const baseColor = COLORS[game.active.type] ?? FALLBACK_COLOR;
    // La pieza activa late sutilmente; las piezas bloqueadas quedan quietas.
    const color = pulse > 0.001 ? lighten(baseColor, pulse * 0.12) : baseColor;
    const cells = getCells(game.active);
    const ghostY = game.getGhostY();

    if (ghostY !== null) {
      const offset = ghostY - game.active.y;
      if (offset > 0) {
        for (const cell of cells) {
          drawGhostCell(ctx, cell.x * cellSize, (cell.y + offset) * cellSize, cellSize, color);
        }
      }
    }

    for (const cell of cells) {
      if (cell.y >= 0) {
        drawCell(ctx, cell.x * cellSize, (cell.y - offsetY) * cellSize, cellSize, color);
      }
    }

    if (!reduced) drawActiveRim(cells, baseColor, pulse, offsetY);
  }

  function resize(cssWidth, cssHeight) {
    if (!(cssWidth > 0) || !(cssHeight > 0)) return;
    resetGlow();
    applyCanvasSize(canvas, ctx, cssWidth, cssHeight, width, height);
  }

  return {
    draw,
    resize,
    addGlow,
    resetGlow,
    getGlowCount: () => glows.length,
    width,
    height,
    columns,
    rows,
    cellSize,
  };
}

export function createPreviewRenderer(canvas, { cellSize = 22, columns = 4, rows = 4 } = {}) {
  const width = columns * cellSize;
  const height = rows * cellSize;
  const ctx = prepareCanvas(canvas, width, height);

  function draw(type) {
    ctx.clearRect(0, 0, width, height);
    if (!type || !SHAPES[type]) return;

    const cells = SHAPES[type][0];
    const xs = cells.map(([x]) => x);
    const ys = cells.map(([, y]) => y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const pieceWidth = maxX - minX + 1;
    const pieceHeight = maxY - minY + 1;

    const offsetX = (columns - pieceWidth) / 2 - minX;
    const offsetY = (rows - pieceHeight) / 2 - minY;
    const color = COLORS[type] ?? FALLBACK_COLOR;

    for (const [x, y] of cells) {
      drawCell(ctx, (x + offsetX) * cellSize, (y + offsetY) * cellSize, cellSize, color);
    }
  }

  return { draw, width, height, columns, rows, cellSize };
}
