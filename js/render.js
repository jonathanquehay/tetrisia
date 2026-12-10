import { COLORS as DEFAULT_COLORS, SHAPES, getCells } from './pieces.js?v=023';

const FALLBACK_COLOR = '#8a97a8';
const DEFAULT_THEME = {
  id: 'arcade',
  colors: DEFAULT_COLORS,
  render: {
    style: 'classic',
    backgroundTop: '#131b28',
    backgroundBottom: '#0b1119',
    grid: 'rgba(148, 163, 184, 0.055)',
    gridGlow: 'rgba(126, 196, 212, 0.10)',
    ghost: 'soft',
    squareBlocks: false,
  },
};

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
const MAX_SPRITES = 96;
const cellSprites = new Map();

function paintCell(ctx, x, y, size, color, theme) {
  const style = (theme && theme.render && theme.render.style) || 'classic';
  const inset = Math.max(1, Math.round(size * 0.055));
  const px = x + inset;
  const py = y + inset;
  const inner = size - inset * 2;
  const radius = style === 'neon' ? Math.max(2, size * 0.12) : Math.max(2, size * 0.16);

  ctx.save();
  roundedRect(ctx, px, py + size * 0.045, inner, inner, radius);
  ctx.fillStyle = style === 'neon' ? 'rgba(0,0,0,0.5)' : 'rgba(2, 6, 23, 0.38)';
  ctx.fill();

  roundedRect(ctx, px, py, inner, inner, radius);
  const body = ctx.createLinearGradient(px, py, px + inner, py + inner);
  if (style === 'neon') {
    body.addColorStop(0, lighten(color, 0.55));
    body.addColorStop(0.35, color);
    body.addColorStop(1, darken(color, 0.35));
  } else {
    body.addColorStop(0, lighten(color, 0.46));
    body.addColorStop(0.4, color);
    body.addColorStop(1, darken(color, 0.42));
  }
  ctx.fillStyle = body;
  ctx.fill();

  if (style === 'neon') {
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.max(4, size * 0.22);
    ctx.strokeStyle = lighten(color, 0.35);
    ctx.lineWidth = Math.max(1, size * 0.06);
    ctx.stroke();
    ctx.restore();
  }

  roundedRect(ctx, px, py, inner, inner, radius);
  const bevel = ctx.createLinearGradient(px, py, px + inner, py + inner);
  bevel.addColorStop(0, style === 'neon' ? 'rgba(255,255,255,0.75)' : 'rgba(255, 255, 255, 0.55)');
  bevel.addColorStop(0.45, 'rgba(255, 255, 255, 0.06)');
  bevel.addColorStop(0.6, 'rgba(0, 0, 0, 0.12)');
  bevel.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
  ctx.strokeStyle = bevel;
  ctx.lineWidth = Math.max(1, size * 0.06);
  ctx.stroke();

  ctx.save();
  roundedRect(ctx, px, py, inner, inner, radius);
  if (typeof ctx.clip === 'function') ctx.clip();
  const glintX = px + inner * 0.28;
  const glintY = py + inner * 0.26;
  const glint = ctx.createRadialGradient(glintX, glintY, 0, glintX, glintY, inner * 0.55);
  glint.addColorStop(0, style === 'neon' ? 'rgba(255,255,255,0.62)' : 'rgba(255, 255, 255, 0.42)');
  glint.addColorStop(0.5, 'rgba(255, 255, 255, 0.08)');
  glint.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glint;
  ctx.fillRect(px, py, inner, inner);
  const baseShade = ctx.createLinearGradient(px, py + inner * 0.55, px, py + inner);
  baseShade.addColorStop(0, 'rgba(0, 0, 0, 0)');
  baseShade.addColorStop(1, style === 'neon' ? 'rgba(0,0,0,0.22)' : 'rgba(0, 0, 0, 0.32)');
  ctx.fillStyle = baseShade;
  ctx.fillRect(px, py + inner * 0.55, inner, inner * 0.45);
  ctx.restore();
  ctx.restore();
}

function drawPixelCell(ctx, x, y, size, color) {
  const inset = Math.max(1, Math.round(size * 0.08));
  const px = x + inset;
  const py = y + inset;
  const inner = size - inset * 2;
  const step = Math.max(2, Math.floor(inner / 4));
  ctx.save();
  ctx.fillStyle = darken(color, 0.22);
  ctx.fillRect(px, py, inner, inner);
  ctx.fillStyle = color;
  ctx.fillRect(px + 1, py + 1, Math.max(1, inner - 2), Math.max(1, inner - 2));
  ctx.fillStyle = lighten(color, 0.22);
  ctx.fillRect(px + 1, py + 1, Math.max(1, inner - step - 1), step);
  ctx.fillRect(px + 1, py + 1, step, Math.max(1, inner - step - 1));
  ctx.fillStyle = darken(color, 0.38);
  ctx.fillRect(px + 1, py + inner - step - 1, inner - 2, step);
  ctx.fillRect(px + inner - step - 1, py + 1, step, inner - 2);
  // pixel texture
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let yy = py + 1; yy < py + inner - 1; yy += step) {
    for (let xx = px + 1; xx < px + inner - 1; xx += step) {
      if (((xx + yy) / step) % 2 === 0) ctx.fillRect(xx, yy, 1, 1);
    }
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, inner - 1, inner - 1);
  ctx.restore();
}

function getCellSprite(size, color, style) {
  const key = `${style}|${size}|${color}`;
  const cached = cellSprites.get(key);
  if (cached !== undefined) return cached;
  if (style === 'retro') { cellSprites.set(key, null); return null; }
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    cellSprites.set(key, null);
    return null;
  }
  const surface = document.createElement('canvas');
  surface.width = Math.max(1, Math.ceil(size * SPRITE_SCALE));
  surface.height = Math.max(1, Math.ceil(size * SPRITE_SCALE));
  const spriteCtx = surface.getContext('2d');
  if (!spriteCtx) { cellSprites.set(key, null); return null; }
  spriteCtx.scale(SPRITE_SCALE, SPRITE_SCALE);
  paintCell(spriteCtx, 0, 0, size, color, { render: { style } });
  if (cellSprites.size >= MAX_SPRITES) cellSprites.clear();
  cellSprites.set(key, surface);
  return surface;
}

function drawCell(ctx, x, y, size, color, theme) {
  const style = (theme && theme.render && theme.render.style) || 'classic';
  if (style === 'retro') {
    drawPixelCell(ctx, x, y, size, color);
    return;
  }
  const sprite = getCellSprite(size, color, style);
  if (sprite && typeof ctx.drawImage === 'function') {
    ctx.drawImage(sprite, x, y, size, size);
    return;
  }
  paintCell(ctx, x, y, size, color, theme);
}

function drawGhostCell(ctx, x, y, size, color, theme) {
  const style = (theme && theme.render && theme.render.ghost) || 'soft';
  const inset = Math.max(2, Math.round(size * 0.11));
  const inner = size - inset * 2;
  ctx.save();
  if (style === 'neon') {
    roundedRect(ctx, x + inset, y + inset, inner, inner, Math.max(2, size * 0.1));
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, size * 0.07);
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.max(8, size * 0.28);
    ctx.stroke();
  } else if (style === 'pixel') {
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = color;
    ctx.fillRect(x + inset, y + inset, inner, inner);
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, Math.floor(size * 0.1));
    ctx.setLineDash([Math.max(2, Math.floor(size * 0.18)), Math.max(2, Math.floor(size * 0.12))]);
    ctx.strokeRect(x + inset + 1, y + inset + 1, Math.max(1, inner - 2), Math.max(1, inner - 2));
  } else {
    roundedRect(ctx, x + inset, y + inset, inner, inner, Math.max(2, size * 0.14));
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, size * 0.055);
    ctx.stroke();
  }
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
  let theme = DEFAULT_THEME;

  function setTheme(nextTheme) {
    if (nextTheme && nextTheme.colors && nextTheme.render) theme = nextTheme;
    return theme;
  }
  function getTheme() { return theme; }

  function addGlow(cells, type) {
    if (!Array.isArray(cells) || cells.length === 0) return false;
    const entry = { cells: cells.map(({ x, y }) => ({ x, y })), type, life: GLOW_MS };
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
  function resetGlow() { glows.length = 0; }

  function drawGlows(activeTheme) {
    if (glows.length === 0) return;
    const colors = (activeTheme && activeTheme.colors) || DEFAULT_COLORS;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const glow of glows) {
      ctx.globalAlpha = 0.45 * Math.max(0, glow.life / GLOW_MS);
      ctx.fillStyle = colors[glow.type] ?? FALLBACK_COLOR;
      for (const cell of glow.cells) {
        roundedRect(ctx, cell.x * cellSize + 2, cell.y * cellSize + 2, cellSize - 4, cellSize - 4, Math.max(2, cellSize * 0.16));
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawActiveRim(cells, color, pulse, offsetY, activeTheme) {
    const style = (activeTheme && activeTheme.render && activeTheme.render.style) || 'classic';
    const alpha = (style === 'neon' ? 0.28 : 0.16) + pulse * (style === 'neon' ? 0.35 : 0.22);
    if (alpha <= 0.02) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = lighten(color, style === 'neon' ? 0.45 : 0.25);
    ctx.lineWidth = Math.max(1, cellSize * (style === 'neon' ? 0.09 : 0.07));
    if (style === 'neon') { ctx.shadowColor = color; ctx.shadowBlur = cellSize * 0.35; }
    for (const cell of cells) {
      if (cell.y < 0) continue;
      if (style === 'retro') {
        ctx.strokeRect(cell.x * cellSize + 2, (cell.y - offsetY) * cellSize + 2, cellSize - 4, cellSize - 4);
      } else {
        roundedRect(ctx, cell.x * cellSize + 1.5, (cell.y - offsetY) * cellSize + 1.5, cellSize - 3, cellSize - 3, Math.max(2, cellSize * 0.16));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawBackground(pulse = 0, activeTheme) {
    const render = (activeTheme && activeTheme.render) || DEFAULT_THEME.render;
    const style = render.style || 'classic';
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, render.backgroundTop || DEFAULT_THEME.render.backgroundTop);
    gradient.addColorStop(1, render.backgroundBottom || DEFAULT_THEME.render.backgroundBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    const glowColor = style === 'neon' ? '0, 229, 255' : style === 'retro' ? '66, 217, 245' : '126, 196, 212';
    const glowAlpha = (style === 'neon' ? 0.1 : 0.06) + pulse * (style === 'neon' ? 0.08 : 0.045);
    const glow = ctx.createRadialGradient(width / 2, height * 0.12, 0, width / 2, height * 0.12, height * 0.8);
    glow.addColorStop(0, `rgba(${glowColor}, ${glowAlpha.toFixed(4)})`);
    glow.addColorStop(1, `rgba(${glowColor}, 0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    if (style !== 'retro') {
      const beam = ctx.createLinearGradient(0, 0, 0, height * 0.55);
      beam.addColorStop(0, style === 'neon' ? 'rgba(0,229,255,0.12)' : 'rgba(214, 238, 245, 0.055)');
      beam.addColorStop(0.5, style === 'neon' ? 'rgba(168,85,247,0.04)' : 'rgba(126, 196, 212, 0.02)');
      beam.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = beam;
      ctx.fillRect(0, 0, width, height * 0.55);
    }

    const vignette = ctx.createRadialGradient(width / 2, height * 0.45, Math.min(width, height) * 0.2, width / 2, height * 0.45, Math.max(width, height) * 0.72);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(0.7, style === 'neon' ? 'rgba(0,0,0,0.18)' : 'rgba(0, 0, 0, 0.08)');
    vignette.addColorStop(1, style === 'neon' ? 'rgba(0,0,0,0.45)' : 'rgba(0, 0, 0, 0.32)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);

    if (pulse > 0.001) {
      ctx.save();
      ctx.globalAlpha = pulse * (style === 'neon' ? 0.14 : 0.08);
      ctx.fillStyle = style === 'neon' ? 'rgba(0, 229, 255, 0.18)' : style === 'retro' ? 'rgba(253,224,71,0.08)' : 'rgba(126, 196, 212, 0.12)';
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    ctx.strokeStyle = render.grid || DEFAULT_THEME.render.grid;
    ctx.lineWidth = style === 'retro' ? 1 : 1;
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

    if (style === 'neon' || style === 'retro') {
      ctx.save();
      ctx.strokeStyle = style === 'neon' ? 'rgba(0,229,255,0.45)' : 'rgba(248,250,252,0.18)';
      ctx.lineWidth = style === 'neon' ? 2 : 2;
      ctx.strokeRect(1, 1, width - 2, height - 2);
      ctx.restore();
    }
  }

  function draw(game, options = {}) {
    const activeTheme = options.theme || theme || DEFAULT_THEME;
    const colors = activeTheme.colors || DEFAULT_COLORS;
    const reduced = Boolean(options && options.reducedMotion);
    const pulse = reduced ? 0 : Math.max(0, Math.min(1, Number(options.pulse) || 0));
    const offsetY = Math.max(0, Math.min(1, Number(options.offsetY) || 0));
    const collapse = options ? options.collapse : null;
    const hasCollapse = collapse && typeof collapse.shiftFor === 'function';
    const settle = options ? options.settle : null;
    const hasSettle = settle && typeof settle.hides === 'function';

    updateGlow(options.dt);
    ctx.clearRect(0, 0, width, height);
    drawBackground(pulse, activeTheme);

    for (let y = 0; y < rows; y += 1) {
      const row = game.board.grid[y];
      const shift = hasCollapse ? Math.max(0, Math.min(rows, Number(collapse.shiftFor(y)) || 0)) : 0;
      const drawY = (y - shift) * cellSize;
      for (let x = 0; x < columns; x += 1) {
        const type = row[x];
        if (type && !(hasSettle && settle.hides(x, y))) {
          drawCell(ctx, x * cellSize, drawY, cellSize, colors[type] ?? FALLBACK_COLOR, activeTheme);
        }
      }
    }

    if (!reduced) drawGlows(activeTheme);

    if (hasSettle && settle.isActive()) {
      for (const cell of settle.getCells()) {
        const color = colors[cell.type] ?? FALLBACK_COLOR;
        drawCell(ctx, cell.x * cellSize, (cell.y - cell.offset) * cellSize, cellSize, color, activeTheme);
      }
    }

    if (!game.active) return;
    const baseColor = colors[game.active.type] ?? FALLBACK_COLOR;
    const color = pulse > 0.001 ? lighten(baseColor, pulse * 0.12) : baseColor;
    const cells = getCells(game.active);
    const ghostY = game.getGhostY();

    if (ghostY !== null) {
      const offset = ghostY - game.active.y;
      if (offset > 0) {
        for (const cell of cells) {
          drawGhostCell(ctx, cell.x * cellSize, (cell.y + offset) * cellSize, cellSize, color, activeTheme);
        }
      }
    }

    for (const cell of cells) {
      if (cell.y >= 0) {
        drawCell(ctx, cell.x * cellSize, (cell.y - offsetY) * cellSize, cellSize, color, activeTheme);
      }
    }

    if (!reduced) drawActiveRim(cells, baseColor, pulse, offsetY, activeTheme);
  }

  function resize(cssWidth, cssHeight) {
    if (!(cssWidth > 0) || !(cssHeight > 0)) return;
    resetGlow();
    applyCanvasSize(canvas, ctx, cssWidth, cssHeight, width, height);
  }

  return { draw, resize, addGlow, resetGlow, getGlowCount: () => glows.length, setTheme, getTheme, width, height, columns, rows, cellSize };
}

export function createPreviewRenderer(canvas, { cellSize = 22, columns = 4, rows = 4 } = {}) {
  const width = columns * cellSize;
  const height = rows * cellSize;
  const ctx = prepareCanvas(canvas, width, height);
  let theme = DEFAULT_THEME;
  function setTheme(nextTheme) { if (nextTheme && nextTheme.colors) theme = nextTheme; return theme; }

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
    const colors = (theme && theme.colors) || DEFAULT_COLORS;
    const color = colors[type] ?? FALLBACK_COLOR;
    for (const [x, y] of cells) {
      drawCell(ctx, (x + offsetX) * cellSize, (y + offsetY) * cellSize, cellSize, color, theme);
    }
  }

  return { draw, width, height, columns, rows, cellSize, setTheme };
}
