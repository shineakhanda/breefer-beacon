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
    swatch: '#c9a66b',
    light: { accent: '#7d5d26', hover: '#65491b', subtle: '#f0e6d2', contrast: '#fffaf0' },
    dark: { accent: '#cfae72', hover: '#e0c58c', subtle: '#332c1e', contrast: '#1b160b' },
  },
  teal: {
    labelKey: 'accent.teal',
    swatch: '#7ea8a1',
    light: { accent: '#356b63', hover: '#2a5750', subtle: '#dcebe6', contrast: '#f6fbf9' },
    dark: { accent: '#85b0a8', hover: '#a2c5be', subtle: '#19302c', contrast: '#0c1a18' },
  },
  violet: {
    labelKey: 'accent.violet',
    swatch: '#a394b2',
    light: { accent: '#65537b', hover: '#544368', subtle: '#e8e1ee', contrast: '#fbf8ff' },
    dark: { accent: '#ab9cb9', hover: '#c1b4cd', subtle: '#2a2433', contrast: '#17121c' },
  },
  rose: {
    labelKey: 'accent.rose',
    swatch: '#c58c7f',
    light: { accent: '#8a4d42', hover: '#733e35', subtle: '#f2e2dd', contrast: '#fff8f5' },
    dark: { accent: '#c99184', hover: '#dbaa9f', subtle: '#34211d', contrast: '#1c100d' },
  },
  ocean: {
    labelKey: 'accent.ocean',
    swatch: '#88a4b8',
    light: { accent: '#3f617b', hover: '#33516a', subtle: '#dde8ef', contrast: '#f7fbfd' },
    dark: { accent: '#8dabc0', hover: '#a8c0d1', subtle: '#1a2b34', contrast: '#0c151b' },
  },
  lime: {
    labelKey: 'accent.lime',
    swatch: '#8fa68a',
    light: { accent: '#4f6a49', hover: '#40573b', subtle: '#e1ebdd', contrast: '#f8fcf6' },
    dark: { accent: '#96af91', hover: '#afc4aa', subtle: '#1f2c1d', contrast: '#10160f' },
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

function srgbLuminance(hex: string): number {
  const rgb = parseHexColor(hex);
  if (!rgb) return 0;
  const channel = (value: number) => {
    const s = value / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

function readableTextOn(background: string): string {
  const bg = srgbLuminance(background);
  const darkInk = '#1b160b';
  const lightInk = '#fffaf0';
  const darkRatio = (bg + 0.05) / (srgbLuminance(darkInk) + 0.05);
  const lightRatio = (srgbLuminance(lightInk) + 0.05) / (bg + 0.05);
  return darkRatio >= lightRatio ? darkInk : lightInk;
}

export function deriveCustomAccentColors(hex: string, theme: 'light' | 'dark'): AccentColors {
  const base = parseHexColor(hex) ? hex : '#c9a66b';
  if (theme === 'dark') {
    const accent = mixHexColor(base, '#fffaf0', 0.22);
    const hover = mixHexColor(base, '#fffaf0', 0.42);
    const subtle = mixHexColor(base, '#0c1412', 0.78);
    const contrast = readableTextOn(accent);
    return { accent, hover, subtle, contrast };
  }
  const accent = mixHexColor(base, '#17201c', 0.12);
  const hover = mixHexColor(base, '#17201c', 0.28);
  const subtle = mixHexColor(base, '#fafbf6', 0.86);
  const contrast = readableTextOn(accent);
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
