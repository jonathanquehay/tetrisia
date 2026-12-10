export const ERA_ARCADE = 'arcade';
export const ERA_NEON = 'neon';
export const ERA_RETRO = 'retro';

export const ARCADE_TO_NEON_SCORE = 70000;
export const NEON_TO_RETRO_SCORE = 90000;
export const RETRO_CYCLE_SCORE = 90000;

export const ERA_ORDER = Object.freeze([ERA_ARCADE, ERA_NEON, ERA_RETRO]);

export const ERA_LABELS = Object.freeze({
  [ERA_ARCADE]: 'Arcade Original',
  [ERA_NEON]: 'Neon Overdrive',
  [ERA_RETRO]: '8-Bit Retro',
});

export const ERA_THEMES = Object.freeze({
  [ERA_ARCADE]: Object.freeze({
    id: ERA_ARCADE,
    name: ERA_LABELS[ERA_ARCADE],
    colors: Object.freeze({
      I: '#5fbcc4',
      O: '#d3b264',
      T: '#9a80c6',
      S: '#6fbf8b',
      Z: '#cc7878',
      J: '#7191cc',
      L: '#d39a63',
    }),
    ui: Object.freeze({
      accent: '#7ec4d4',
      panelTint: '126 196 212',
      boardGlow: 'rgba(126, 196, 212, 0.12)',
    }),
    render: Object.freeze({
      style: 'classic',
      backgroundTop: '#131b28',
      backgroundBottom: '#0b1119',
      grid: 'rgba(148, 163, 184, 0.055)',
      ghost: 'soft',
      squareBlocks: false,
      gridStep: 1,
    }),
    effects: Object.freeze({
      particleShape: 'circle',
      lineFlash: 'rgba(255,255,255,0.9)',
    }),
  }),
  [ERA_NEON]: Object.freeze({
    id: ERA_NEON,
    name: ERA_LABELS[ERA_NEON],
    colors: Object.freeze({
      I: '#00E5FF',
      O: '#FFE45E',
      T: '#A855F7',
      S: '#39FF88',
      Z: '#FF3CAC',
      J: '#4D7CFE',
      L: '#FF8A3D',
    }),
    ui: Object.freeze({
      accent: '#00E5FF',
      panelTint: '0 229 255',
      boardGlow: 'rgba(0, 229, 255, 0.28)',
    }),
    render: Object.freeze({
      style: 'neon',
      backgroundTop: '#0B1024',
      backgroundBottom: '#050816',
      grid: 'rgba(24, 51, 74, 0.95)',
      gridGlow: 'rgba(0, 229, 255, 0.16)',
      ghost: 'neon',
      squareBlocks: false,
      gridStep: 1,
    }),
    effects: Object.freeze({
      particleShape: 'circle',
      lineFlash: 'rgba(0,229,255,0.95)',
    }),
  }),
  [ERA_RETRO]: Object.freeze({
    id: ERA_RETRO,
    name: ERA_LABELS[ERA_RETRO],
    colors: Object.freeze({
      I: '#42D9F5',
      O: '#FDE047',
      T: '#D946EF',
      S: '#4ADE80',
      Z: '#FB7185',
      J: '#2855A6',
      L: '#FB923C',
    }),
    ui: Object.freeze({
      accent: '#FDE047',
      panelTint: '253 224 71',
      boardGlow: 'rgba(253, 224, 71, 0.18)',
    }),
    render: Object.freeze({
      style: 'retro',
      backgroundTop: '#19192A',
      backgroundBottom: '#101018',
      grid: 'rgba(248, 250, 252, 0.08)',
      gridGlow: 'rgba(66, 217, 245, 0.08)',
      ghost: 'pixel',
      squareBlocks: true,
      gridStep: 1,
    }),
    effects: Object.freeze({
      particleShape: 'square',
      lineFlash: 'rgba(248,250,252,0.95)',
    }),
  }),
});

export function getEraTheme(era) {
  return ERA_THEMES[era] ?? ERA_THEMES[ERA_ARCADE];
}

export function getThresholdForEra(era) {
  switch (era) {
    case ERA_ARCADE:
      return ARCADE_TO_NEON_SCORE;
    case ERA_NEON:
      return NEON_TO_RETRO_SCORE;
    case ERA_RETRO:
      return RETRO_CYCLE_SCORE;
    default:
      return Infinity;
  }
}

export function getNextEra(era) {
  if (era === ERA_ARCADE) return ERA_NEON;
  if (era === ERA_NEON) return ERA_RETRO;
  return ERA_RETRO;
}

export function createEraManager({ initialEra = ERA_ARCADE } = {}) {
  let era = ERA_THEMES[initialEra] ? initialEra : ERA_ARCADE;
  let inTransition = false;

  return {
    getEra() {
      return era;
    },
    getTheme() {
      return getEraTheme(era);
    },
    isTransitioning() {
      return inTransition;
    },
    beginTransition() {
      if (inTransition) return false;
      inTransition = true;
      return true;
    },
    endTransition() {
      inTransition = false;
    },
    setEra(nextEra) {
      if (ERA_THEMES[nextEra]) era = nextEra;
      return era;
    },
    reset() {
      era = ERA_ARCADE;
      inTransition = false;
      return era;
    },
    evaluateScore(score) {
      if (inTransition) return null;
      const value = Number(score) || 0;
      const threshold = getThresholdForEra(era);
      if (value < threshold) return null;
      if (era === ERA_ARCADE) {
        return { from: era, to: ERA_NEON, threshold, action: 'unlock' };
      }
      if (era === ERA_NEON) {
        return { from: era, to: ERA_RETRO, threshold, action: 'unlock' };
      }
      if (era === ERA_RETRO) {
        return { from: era, to: ERA_RETRO, threshold, action: 'cycle' };
      }
      return null;
    },
  };
}
