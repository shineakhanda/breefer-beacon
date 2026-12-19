# Localization & Crowdin Guide

Breefer Beacon uses ICU MessageFormat JSON files in `locales/` synchronized through Crowdin.

## How to Translate Without Touching Code

1. Join the Breefer Beacon project on Crowdin.
2. Select your target language (for example `ar`, `de`, `es`, `fr`, `ja`).
3. Translate strings in `en.json` directly inside the Crowdin web editor.
4. Keep ICU placeholders intact:
   - `{count, plural, one {# node} other {# nodes}}`
   - `{id}`, `{reason}`, `{version}` — never translate variable names inside `{...}`.
5. Approved translations are automatically synced back to `locales/<lang>.json` via `.github/workflows/crowdin.yml`.

## Rules for Developers

- Never concatenate sentences in TypeScript/React code.
- Add all new UI strings to `locales/en.json` first.
- Missing keys fall back to English and emit a console warning in development mode.
- Right-to-left languages (`ar`, `he`, `fa`, `ur`) automatically set `dir="rtl"` on the document root.
