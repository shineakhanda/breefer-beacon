import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const tokensCss = readFileSync(resolve(root, 'packages/web/src/styles/tokens.css'), 'utf8');
const uiSettingsTs = readFileSync(resolve(root, 'packages/web/src/ui-settings.ts'), 'utf8');

const errors = [];
let checked = 0;

function extractHexVars(block = '') {
  const vars = {};
  let match;
  const pattern = /--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g;
  while ((match = pattern.exec(block)) !== null) {
    vars[match[1]] = match[2].toLowerCase();
  }
  return vars;
}

function blockContaining(source, needle, occurrence = 0) {
  let from = 0;
  let index = -1;
  for (let i = 0; i <= occurrence; i += 1) {
    index = source.indexOf(needle, from);
    if (index < 0) return '';
    from = index + needle.length;
  }
  const open = source.lastIndexOf('{', index);
  const close = source.indexOf('}', index);
  return open >= 0 && close >= 0 ? source.slice(open + 1, close) : '';
}

const darkBase = blockContaining(tokensCss, '--bg-app', 0);
const lightBase = blockContaining(tokensCss, '--bg-app', 1);
const sharedBase = blockContaining(tokensCss, '--font-sans', 0);
const darkCategories = blockContaining(tokensCss, '--category-triggers', 1);

if (!darkBase || !lightBase || !sharedBase || !darkCategories) {
  console.error('PALETTE ERROR: could not locate theme blocks in tokens.css');
  process.exit(1);
}

const themes = {
  dark: { ...extractHexVars(darkBase), ...extractHexVars(darkCategories) },
  light: { ...extractHexVars(lightBase), ...extractHexVars(sharedBase) },
};

function toRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function luminance(hex) {
  const channels = toRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function mix(a, b, weightTo) {
  const rgbA = toRgb(a);
  const rgbB = toRgb(b);
  const hex = (from, to) =>
    Math.round(from * (1 - weightTo) + to * weightTo)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(rgbA[0], rgbB[0])}${hex(rgbA[1], rgbB[1])}${hex(rgbA[2], rgbB[2])}`;
}

function oklchHue(hex) {
  const [r, g, b] = toRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const b2 = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  const hue = (Math.atan2(b2, a) * 180) / Math.PI;
  return hue < 0 ? hue + 360 : hue;
}

function hueDistance(a, b) {
  const diff = Math.abs(oklchHue(a) - oklchHue(b));
  return Math.min(diff, 360 - diff);
}

function requirePair(theme, label, fgToken, bgToken, minRatio) {
  checked += 1;
  const fg = themes[theme][fgToken];
  const bg = themes[theme][bgToken];
  if (!fg || !bg) {
    errors.push(`${theme}: missing tokens "${fgToken}" or "${bgToken}" (${label})`);
    return;
  }
  const ratio = contrast(fg, bg);
  if (ratio < minRatio) {
    errors.push(`${theme} ${label}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, needs ${minRatio}:1`);
  }
}

for (const theme of ['dark', 'light']) {
  for (const surface of ['bg-app', 'bg-surface', 'bg-elevated', 'bg-subtle']) {
    requirePair(theme, `primary text on ${surface}`, 'text-primary', surface, 4.5);
    requirePair(theme, `secondary text on ${surface}`, 'text-secondary', surface, 4.5);
    requirePair(theme, `muted text on ${surface}`, 'text-muted', surface, 4.5);
    requirePair(theme, `accent on ${surface}`, 'accent', surface, 4.5);
  }
  requirePair(theme, 'primary text on canvas', 'text-primary', 'bg-canvas', 4.5);
  requirePair(theme, 'muted text on canvas', 'text-muted', 'bg-canvas', 4.5);
  requirePair(theme, 'accent on accent-subtle', 'accent', 'accent-subtle', 4.5);
  requirePair(theme, 'primary text on accent-subtle', 'text-primary', 'accent-subtle', 4.5);
  requirePair(theme, 'secondary text on accent-subtle', 'text-secondary', 'accent-subtle', 4.5);
  requirePair(theme, 'accent-contrast on accent', 'accent-contrast', 'accent', 4.5);
  requirePair(theme, 'accent-contrast on accent-hover', 'accent-contrast', 'accent-hover', 4.5);
  requirePair(theme, 'control border on surface', 'border-control', 'bg-surface', 3);
  requirePair(theme, 'control border on app', 'border-control', 'bg-app', 3);
  requirePair(theme, 'control border on canvas', 'border-control', 'bg-canvas', 3);
  requirePair(theme, 'edge color on canvas', 'edge-color', 'bg-canvas', 3);

  for (const status of ['success', 'danger', 'warning', 'info']) {
    requirePair(
      theme,
      `${status} on status background`,
      `status-${status}`,
      `status-${status}-bg`,
      4.5,
    );
    requirePair(theme, `${status} on surface`, `status-${status}`, 'bg-surface', 4.5);
    checked += 1;
    const separation = hueDistance(themes[theme].accent, themes[theme][`status-${status}`]);
    if (separation < 15) {
      errors.push(
        `${theme}: status-${status} hue is only ${separation.toFixed(1)}° from accent (needs 15°+)`,
      );
    }
  }

  const categories = Object.keys(themes[theme]).filter((token) => token.startsWith('category-'));
  for (const category of categories) {
    const color = themes[theme][category];
    const surface = themes[theme]['bg-surface'];
    checked += 1;
    const onSurface = contrast(color, surface);
    if (onSurface < 4.5) {
      errors.push(
        `${theme} ${category}: ${color} on ${surface} is ${onSurface.toFixed(2)}:1, needs 4.5:1`,
      );
    }
    checked += 1;
    const badgeBg = mix(surface, color, 0.12);
    const onBadge = contrast(color, badgeBg);
    if (onBadge < 4.5) {
      errors.push(
        `${theme} ${category}: ${color} on 12% tint ${badgeBg} is ${onBadge.toFixed(2)}:1, needs 4.5:1`,
      );
    }
  }
}

const presetsSource = uiSettingsTs.slice(
  uiSettingsTs.indexOf('export const ACCENT_PRESETS'),
  uiSettingsTs.indexOf('export const DEFAULT_UI_SETTINGS'),
);
const presetPattern =
  /(\w+):\s*\{\s*labelKey:\s*'[^']+',\s*swatch:\s*'(#[0-9a-fA-F]{6})',\s*light:\s*\{([^}]+)\},\s*dark:\s*\{([^}]+)\},\s*\}/g;
let presetCount = 0;
let presetMatch;
while ((presetMatch = presetPattern.exec(presetsSource)) !== null) {
  presetCount += 1;
  const [, name, , lightBlock, darkBlock] = presetMatch;
  for (const [theme, block] of [
    ['light', lightBlock],
    ['dark', darkBlock],
  ]) {
    const colors = Object.fromEntries(
      [...block.matchAll(/(\w+):\s*'(#[0-9a-fA-F]{6})'/g)].map((match) => [
        match[1],
        match[2].toLowerCase(),
      ]),
    );
    const base = themes[theme];
    const pairs = [
      ['accent', 'bg-surface', 'accent on surface', 4.5],
      ['accent', 'bg-app', 'accent on app', 4.5],
      ['accent', 'accent-subtle', 'accent on subtle', 4.5],
      ['hover', 'bg-app', 'hover on app', 3],
      ['contrast', 'accent', 'contrast on accent', 4.5],
      ['contrast', 'hover', 'contrast on hover', 4.5],
    ];
    for (const [fgKey, bgKey, label, minRatio] of pairs) {
      checked += 1;
      const fg = colors[fgKey];
      const bg = bgKey in colors ? colors[bgKey] : base[bgKey];
      if (!fg || !bg) {
        errors.push(`${theme} preset "${name}": missing ${fgKey} or ${bgKey} (${label})`);
        continue;
      }
      const ratio = contrast(fg, bg);
      if (ratio < minRatio) {
        errors.push(
          `${theme} preset "${name}" ${label}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, needs ${minRatio}:1`,
        );
      }
    }
    checked += 1;
    if (contrast(base['text-primary'], colors.subtle ?? base['accent-subtle']) < 4.5) {
      errors.push(`${theme} preset "${name}": primary text does not pass on subtle background`);
    }
  }
}

if (presetCount === 0) {
  errors.push('no accent presets parsed from ui-settings.ts');
}

if (errors.length > 0) {
  for (const error of errors) console.error(`PALETTE ERROR: ${error}`);
  console.error(`\nPalette check failed with ${errors.length} error(s).`);
  process.exit(1);
}

console.log(
  `Palette check passed: ${checked} contrast checks across dark/light themes and ${presetCount} accent presets.`,
);
