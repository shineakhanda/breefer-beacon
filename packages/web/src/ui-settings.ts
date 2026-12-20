export type AccentPreset = 'beacon' | 'teal' | 'violet' | 'rose' | 'ocean' | 'lime';
export type CanvasPattern = 'dots' | 'grid' | 'blueprint' | 'plain';
export type NodeShape = 'rounded' | 'soft' | 'sharp';
export type Density = 'cozy' | 'compact';
export type FontScale = 'sm' | 'md' | 'lg';

export interface UiSettings {
  accent: AccentPreset;
  customAccent: string | null;
  canvas: CanvasPattern;
  nodeShape: NodeShape;
  density: Density;
  fontScale: FontScale;
  motion: boolean;
}

export interface AccentColors {
  accent: string;
  hover: string;
  subtle: string;
  contrast: string;
}

export interface AccentPresetDefinition {
  labelKey: string;
  swatch: string;
  light: AccentColors;
  dark: AccentColors;
}

export const ACCENT_PRESETS: Record<AccentPreset, AccentPresetDefinition> = {
  beacon: {
    labelKey: 'accent.beacon',
    swatch: '#f59e0b',
    light: { accent: '#d97706', hover: '#b45309', subtle: '#fef3c7', contrast: '#ffffff' },
    dark: { accent: '#f59e0b', hover: '#fbbf24', subtle: '#3a2a0b', contrast: '#1a1303' },
  },
  teal: {
    labelKey: 'accent.teal',
    swatch: '#14b8a6',
    light: { accent: '#0f766e', hover: '#115e59', subtle: '#d5f5ef', contrast: '#f2fffd' },
    dark: { accent: '#2dd4bf', hover: '#5eead4', subtle: '#04302b', contrast: '#04211d' },
  },
  violet: {
    labelKey: 'accent.violet',
    swatch: '#8b5cf6',
    light: { accent: '#6d28d9', hover: '#5b21b6', subtle: '#ece7fd', contrast: '#faf7ff' },
    dark: { accent: '#a78bfa', hover: '#c4b5fd', subtle: '#2a1b52', contrast: '#191238' },
  },
  rose: {
    labelKey: 'accent.rose',
    swatch: '#f43f5e',
    light: { accent: '#be123c', hover: '#9f1239', subtle: '#ffe3e8', contrast: '#fff7f9' },
    dark: { accent: '#fb7185', hover: '#fda4af', subtle: '#4a1220', contrast: '#20070d' },
  },
  ocean: {
    labelKey: 'accent.ocean',
    swatch: '#3b82f6',
    light: { accent: '#1d4ed8', hover: '#1e40af', subtle: '#dbeafe', contrast: '#f5f9ff' },
    dark: { accent: '#60a5fa', hover: '#93c5fd', subtle: '#14284f', contrast: '#081226' },
  },
  lime: {
    labelKey: 'accent.lime',
    swatch: '#84cc16',
    light: { accent: '#4d7c0f', hover: '#3f6212', subtle: '#eaf7c8', contrast: '#fafff2' },
    dark: { accent: '#a3e635', hover: '#bef264', subtle: '#22330a', contrast: '#101a04' },
  },
};

export const DEFAULT_UI_SETTINGS: UiSettings = {
  accent: 'beacon',
  customAccent: null,
  canvas: 'dots',
  nodeShape: 'soft',
  density: 'compact',
  fontScale: 'md',
  motion: true,
};

export const UI_SETTINGS_STORAGE_KEY = 'breefer.ui';

const ACCENT_IDS = Object.keys(ACCENT_PRESETS) as AccentPreset[];
const CANVAS_IDS: CanvasPattern[] = ['dots', 'grid', 'blueprint', 'plain'];
const SHAPE_IDS: NodeShape[] = ['rounded', 'soft', 'sharp'];
const DENSITY_IDS: Density[] = ['cozy', 'compact'];
const FONT_IDS: FontScale[] = ['sm', 'md', 'lg'];

export function loadUiSettings(): UiSettings {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage?.getItem !== 'function') {
      return { ...DEFAULT_UI_SETTINGS };
    }
    const raw = window.localStorage.getItem(UI_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_UI_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UiSettings>;
    return {
      accent: ACCENT_IDS.includes(parsed.accent as AccentPreset)
        ? (parsed.accent as AccentPreset)
        : DEFAULT_UI_SETTINGS.accent,
      customAccent:
        typeof parsed.customAccent === 'string' && parseHexColor(parsed.customAccent)
          ? parsed.customAccent
          : null,
      canvas: CANVAS_IDS.includes(parsed.canvas as CanvasPattern)
        ? (parsed.canvas as CanvasPattern)
        : DEFAULT_UI_SETTINGS.canvas,
      nodeShape: SHAPE_IDS.includes(parsed.nodeShape as NodeShape)
        ? (parsed.nodeShape as NodeShape)
        : DEFAULT_UI_SETTINGS.nodeShape,
      density: DENSITY_IDS.includes(parsed.density as Density)
        ? (parsed.density as Density)
        : DEFAULT_UI_SETTINGS.density,
      fontScale: FONT_IDS.includes(parsed.fontScale as FontScale)
        ? (parsed.fontScale as FontScale)
        : DEFAULT_UI_SETTINGS.fontScale,
      motion: typeof parsed.motion === 'boolean' ? parsed.motion : DEFAULT_UI_SETTINGS.motion,
    };
  } catch {
    return { ...DEFAULT_UI_SETTINGS };
  }
}

export function saveUiSettings(settings: UiSettings): void {
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage?.setItem === 'function') {
      window.localStorage.setItem(UI_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    }
  } catch {
    // ignore storage failures
  }
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function parseHexColor(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = match[1];
  if (!value) return null;
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }: Rgb): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

function mixHexColor(from: string, to: string, weightTo: number): string {
  const a = parseHexColor(from);
  const b = parseHexColor(to);
  if (!a || !b) return from;
  return rgbToHex({
    r: a.r * (1 - weightTo) + b.r * weightTo,
    g: a.g * (1 - weightTo) + b.g * weightTo,
    b: a.b * (1 - weightTo) + b.b * weightTo,
  });
}

function relativeBrightness(hex: string): number {
  const rgb = parseHexColor(hex);
  if (!rgb) return 0;
  return (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
}

export function deriveCustomAccentColors(hex: string, theme: 'light' | 'dark'): AccentColors {
  const base = parseHexColor(hex) ? hex : '#f59e0b';
  if (theme === 'dark') {
    const accent = mixHexColor(base, '#ffffff', 0.22);
    const hover = mixHexColor(base, '#ffffff', 0.42);
    const subtle = mixHexColor(base, '#0b0f14', 0.78);
    const contrast = relativeBrightness(accent) > 0.55 ? '#141210' : '#ffffff';
    return { accent, hover, subtle, contrast };
  }
  const accent = mixHexColor(base, '#000000', 0.12);
  const hover = mixHexColor(base, '#000000', 0.28);
  const subtle = mixHexColor(base, '#ffffff', 0.86);
  const contrast = relativeBrightness(accent) > 0.58 ? '#141210' : '#ffffff';
  return { accent, hover, subtle, contrast };
}

export function applyUiSettings(settings: UiSettings, theme: 'light' | 'dark'): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const preset = ACCENT_PRESETS[settings.accent];
  const colors = settings.customAccent
    ? deriveCustomAccentColors(settings.customAccent, theme)
    : theme === 'dark'
      ? preset.dark
      : preset.light;

  root.setAttribute('data-theme', theme);
  root.setAttribute('data-canvas', settings.canvas);
  root.setAttribute('data-node-shape', settings.nodeShape);
  root.setAttribute('data-density', settings.density);
  root.setAttribute('data-motion', settings.motion ? 'full' : 'reduced');

  root.style.setProperty('--accent', colors.accent);
  root.style.setProperty('--accent-hover', colors.hover);
  root.style.setProperty('--accent-subtle', colors.subtle);
  root.style.setProperty('--accent-contrast', colors.contrast);
  root.style.fontSize =
    settings.fontScale === 'sm' ? '14px' : settings.fontScale === 'lg' ? '18px' : '16px';
}
