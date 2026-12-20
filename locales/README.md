# Localization & Crowdin Guide

Breefer Beacon uses ICU MessageFormat JSON files in `locales/`, synchronized through Crowdin. English (`locales/en.json`) is the source of truth; Arabic (`locales/ar.json`) ships built in, and additional Crowdin locales can be added without UI code changes.

## Architecture

| File                            | Purpose                                                                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `locales/en.json`               | Source strings (ICU MessageFormat key/value pairs)                                                                         |
| `locales/<locale>.json`         | Translations exported by Crowdin; filenames match the Crowdin locale code (for example `ar.json`, `fr.json`, `pt-BR.json`) |
| `locales/languages.json`        | Runtime manifest: source locale, locale code list, native labels, and text direction (`ltr`/`rtl`)                         |
| `crowdin.yml`                   | Crowdin CLI / GitHub Action configuration                                                                                  |
| `.github/workflows/crowdin.yml` | Automated upload + approved-translation PR workflow                                                                        |

At runtime:

- `en` and `ar` are bundled eagerly for instant switching.
- Every other `locales/*.json` file is emitted by a Vite plugin to `/locales/<locale>.json` (and served from the root `locales/` folder by the dev server), then fetched on demand the first time that language is selected and cached in memory. The file is not shipped in the JS bundle.
- The language selector is built from `locales/languages.json`; there is no hard-coded language list in the UI.
- `dir="rtl"` is applied automatically for locales marked `"dir": "rtl"` in the manifest.
- Missing keys in a translation fall back to English and log a development-only warning; partial translations are safe.

## Crowdin Setup

1. Create a Crowdin project with **English** as the source language and add the target languages you want to publish.
2. Add two repository secrets under **Settings → Secrets and variables → Actions**:
   - `CROWDIN_PROJECT_ID` — numeric project ID from Crowdin (Tools → API).
   - `CROWDIN_PERSONAL_TOKEN` — personal access token with Projects (read), Translation status (read), Source files & strings (read/write), and Translations (read/write) scopes.
3. In **Settings → Actions → General**, allow GitHub Actions to create pull requests (required for translation PRs).
4. The workflow uses the default `GITHUB_TOKEN` with explicit `contents: write` and `pull-requests: write` permissions; no extra GitHub PAT is needed.

If the secrets are missing, the job finishes with a visible `::warning::` annotation instead of failing every scheduled run. Configure the secrets to enable syncing.

## What the Sync Workflow Does

Triggered on pushes to `main` that touch `locales/en.json`, `locales/languages.json`, `crowdin.yml`, or the workflow itself, weekly on Mondays at 06:00 UTC, and on manual dispatch:

1. Checks out the repository with full history.
2. Uploads `locales/en.json` as the source file.
3. Downloads **only approved** translations as `locales/<locale>.json` (skipping untranslated strings, so fallback applies).
4. Pushes to the `l10n_main` branch and opens/updates a pull request targeting `main` titled `chore(i18n): sync approved Crowdin translations`.

Sync runs are serialized with a `crowdin-sync` concurrency group, and sync commits include `[ci skip]` to avoid unnecessary CI runs on the translation branch. Review the PR, run `pnpm i18n:check`, and merge to publish.

`crowdin.yml` maps `/locales/en.json` to `/locales/%locale%.json`. `%locale%` is used instead of `%two_letters_code%` so regional locales such as `pt-BR` and `zh-CN` do not collide. `update_option: update_as_unapproved` preserves existing translations when English source strings are edited.

> Existing translations in the repository (for example `locales/ar.json`) are not uploaded automatically (`upload_translations: false`). If you are seeding a new Crowdin project from files already in Git, import them once from the Crowdin UI or run `crowdin upload translations` manually, then approve them in Crowdin.

## Adding a New Language

1. Add the target language in Crowdin and confirm the locale code Crowdin uses (for example `fr`, `de`, `ja`, `pt-BR`, `zh-CN`).
2. Translate and approve strings in Crowdin, then run the **Crowdin Sync** workflow (or wait for the schedule/push trigger).
3. Ensure `locales/<locale>.json` exists locally. Its filename code must match the Crowdin locale code.
4. Add an entry to `locales/languages.json`:

   ```json
   {
     "code": "fr",
     "label": "Français",
     "dir": "ltr"
   }
   ```

   For right-to-left languages use `"dir": "rtl"` (for example Arabic, Hebrew, Persian, Urdu). The UI applies RTL automatically.

5. Run `pnpm i18n:check` to validate the manifest, file presence, unknown keys, and ICU placeholder parity.
6. Build and verify the new option appears in the language selector and formats dates/numbers correctly (`Intl` uses the locale code).

No React changes are required: the manifest entry appears in the top-bar selector, and the Vite locale-assets plugin emits `locales/<locale>.json` into the built UI automatically so the runtime loader can fetch it.

## Translator Rules (Crowdin Editor)

- Translate values only; never rename JSON keys.
- Preserve ICU syntax and placeholders exactly. Variable names inside `{...}` are code and must not be translated:
  - `{count, plural, one {# node} other {# nodes}}`
  - `{id}`, `{reason}`, `{version}`, `{done}`, `{total}`
- Keep Arabic plural categories valid (`zero`, `one`, `two`, `few`, `many`, `other`); other locales use the categories ICU expects for that language.
- Do not translate product names (`Breefer Beacon`), node type IDs (`breefer.httpRequest`), or technical tokens (`JSON`, `REST`, `MCP`) unless they are part of ordinary prose.
- Match the tone: direct, concise, operator-facing; avoid marketing language.

## Developer Rules

- Add every new UI string to `locales/en.json` first, then add the same key to `locales/ar.json` (or let Crowdin translate it later — missing Arabic keys fall back to English).
- Never concatenate sentence fragments in components; use one key per message or ICU placeholders/plurals.
- Use `t('key', { name: value })` from `useI18n()`. Use `formatDate`, `formatNumber`, and `formatCurrency` for locale-aware formatting.
- Use CSS logical properties (`margin-inline`, `padding-inline-start`, `inset-inline-start`) and avoid hard-coded left/right so RTL works.
- Run `pnpm i18n:check` locally (also enforced in CI after lint) and `pnpm format:check`.
- Do not edit generated `locales/<locale>.json` files directly if the language is managed by Crowdin; make changes in Crowdin so the next sync does not overwrite them.

### `pnpm i18n:check`

`scripts/check-locales.mjs` validates:

- `locales/languages.json` shape (source locale, unique locale codes, valid `dir`, label present)
- Every manifest language has a matching `locales/<code>.json` file
- Every locale file is valid JSON with non-empty string values
- Unknown keys not present in the English source
- ICU placeholders at the top level match the English source for every translated key
- Reports (as a warning, not a failure) languages that are partially translated

## Manual CLI Sync (Optional)

If you use the Crowdin CLI locally, export `CROWDIN_PROJECT_ID` and `CROWDIN_PERSONAL_TOKEN` and run from the repository root:

```bash
crowdin upload sources
crowdin download translations
```

The same `crowdin.yml` is used by the CLI and the GitHub Action.

## Troubleshooting

| Symptom                                             | Fix                                                                                                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Workflow run says “Crowdin sync skipped”            | Add `CROWDIN_PROJECT_ID` and `CROWDIN_PERSONAL_TOKEN` repository secrets                                                                    |
| Action cannot push or open a PR                     | Confirm workflow permissions `contents: write` and `pull-requests: write`, and that Actions may create pull requests in repository settings |
| Translation file has a different name than expected | `crowdin.yml` uses `%locale%`; use the exact Crowdin locale code as the filename and manifest `code`                                        |
| New language does not appear in the selector        | Add it to `locales/languages.json` and confirm `locales/<code>.json` exists                                                                 |
| Language loads as English after selection           | Confirm `locales/<code>.json` is served at `/locales/<code>.json` (Vite dev plugin or built `dist/locales/`) and contains translated keys   |
| Strings show in English for a new language          | Translation is missing or unapproved; Crowdin skips untranslated/unapproved strings and the UI falls back to English                        |
| RTL layout is not applied                           | Set `"dir": "rtl"` on the manifest entry (the locale code alone does not imply direction)                                                   |
| Placeholders are flagged by `pnpm i18n:check`       | Restore the same top-level `{variable}` names as the English string; translate only surrounding text                                        |
