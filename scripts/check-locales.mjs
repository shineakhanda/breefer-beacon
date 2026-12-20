import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const localesDir = resolve(root, 'locales');
const errors = [];
const warnings = [];

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    errors.push(`${path}: invalid JSON (${err instanceof Error ? err.message : String(err)})`);
    return null;
  }
}

function placeholders(value) {
  const names = new Set();
  let depth = 0;
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (char === "'" && value[i + 1] === '{') {
      i += 1;
      continue;
    }
    if (char === '{') {
      if (depth === 0) {
        const match = /^\{\s*([a-zA-Z_][\w]*)/.exec(value.slice(i));
        if (match) names.add(match[1]);
      }
      depth += 1;
    } else if (char === '}') {
      depth = Math.max(0, depth - 1);
    }
  }
  return [...names].sort();
}

const manifestPath = resolve(localesDir, 'languages.json');
const manifest = readJson(manifestPath);
if (manifest) {
  if (typeof manifest.sourceLocale !== 'string' || !manifest.sourceLocale) {
    errors.push('locales/languages.json: sourceLocale is required');
  }
  if (!Array.isArray(manifest.languages) || manifest.languages.length === 0) {
    errors.push('locales/languages.json: languages must be a non-empty array');
  }
}

const languages = Array.isArray(manifest?.languages) ? manifest.languages : [];
const sourceLocale = manifest?.sourceLocale ?? 'en';
const sourcePath = resolve(localesDir, `${sourceLocale}.json`);
const source = existsSync(sourcePath) ? readJson(sourcePath) : null;
if (!source) errors.push(`Missing source locale file: locales/${sourceLocale}.json`);

if (source && manifest) {
  if (!languages.some((language) => language.code === sourceLocale)) {
    errors.push(
      `locales/languages.json: sourceLocale "${sourceLocale}" is not listed in languages`,
    );
  }
  const seen = new Set();
  for (const language of languages) {
    if (!language || typeof language !== 'object') {
      errors.push('locales/languages.json: every entry must be an object');
      continue;
    }
    const { code, label, dir } = language;
    if (typeof code !== 'string' || !/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/.test(code)) {
      errors.push(`locales/languages.json: invalid locale code "${String(code)}"`);
      continue;
    }
    if (seen.has(code)) errors.push(`locales/languages.json: duplicate locale code "${code}"`);
    seen.add(code);
    if (typeof label !== 'string' || !label.trim()) {
      errors.push(`locales/languages.json: locale "${code}" needs a label`);
    }
    if (dir !== 'ltr' && dir !== 'rtl') {
      errors.push(`locales/languages.json: locale "${code}" must use dir "ltr" or "rtl"`);
    }
    const filePath = resolve(localesDir, `${code}.json`);
    if (!existsSync(filePath)) {
      errors.push(`Missing translation file for "${code}": locales/${code}.json`);
      continue;
    }
    const messages = readJson(filePath);
    if (!messages) continue;
    let missing = 0;
    for (const [key, sourceValue] of Object.entries(source)) {
      const value = messages[key];
      if (value === undefined) {
        missing += 1;
        continue;
      }
      if (typeof value !== 'string' || !value.trim()) {
        errors.push(`locales/${code}.json: "${key}" must be a non-empty string`);
        continue;
      }
      if (typeof sourceValue === 'string') {
        const expected = placeholders(sourceValue).join(',');
        const actual = placeholders(value).join(',');
        if (expected !== actual) {
          errors.push(
            `locales/${code}.json: "${key}" placeholders [${actual}] do not match source [${expected}]`,
          );
        }
      }
    }
    for (const key of Object.keys(messages)) {
      if (!(key in source)) {
        errors.push(
          `locales/${code}.json: unknown key "${key}" (not in locales/${sourceLocale}.json)`,
        );
      }
    }
    if (missing > 0) {
      warnings.push(`${code}: ${missing} untranslated key(s) — UI falls back to ${sourceLocale}`);
    }
    if (code === sourceLocale) {
      for (const [key, value] of Object.entries(source)) {
        if (typeof value !== 'string' || !value.trim()) {
          errors.push(`locales/${sourceLocale}.json: "${key}" must be a non-empty string`);
        }
      }
    }
  }
}

for (const warning of warnings) console.warn(`WARN  ${warning}`);
if (errors.length > 0) {
  for (const error of errors) console.error(`ERROR ${error}`);
  console.error(`\ni18n check failed with ${errors.length} error(s).`);
  process.exit(1);
}
console.log(
  `i18n check passed: ${languages.length} locale(s), ${Object.keys(source ?? {}).length} source keys.`,
);
