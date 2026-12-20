# Design System & UI Craft Guide

Breefer Beacon's interface is a compact, self-hosted developer tool with a deliberate “Harbor Watch” identity: deep tidepool-ink surfaces, an antique lamp-brass accent, a mist-paper light theme, and low-chroma field-atlas category pigments. It pairs self-hosted Inter and JetBrains Mono with subtle 1px borders, flat surfaces, and a strict 4px spacing rhythm. This guide documents how screens are composed so new features feel like they were designed by the same hand.

## Harbor Watch Palette

The palette is grounded in the product's subject — a beacon and signal room watching workflows through fog — rather than the default charcoal-and-neon dashboard kit.

| Role            | Dark      | Light     | Use                                                            |
| --------------- | --------- | --------- | -------------------------------------------------------------- |
| Tidepool ink    | `#101917` | —         | App background; green-tinted depth instead of neutral charcoal |
| Harbor surface  | `#16211f` | —         | Cards, top bar, side panels                                    |
| Lighthouse bone | `#eae6da` | —         | Primary text on dark surfaces                                  |
| Lamp brass      | `#cfae72` | —         | Primary accent: actions, focus, active states                  |
| Mist paper      | —         | `#eef0e9` | Light app background with a sage-paper undertone               |
| Chart surface   | —         | `#fafbf6` | Light cards and fields                                         |
| Deep hill ink   | —         | `#17201c` | Light primary text                                             |
| Patrol brass    | —         | `#7d5d26` | Light accent; high-contrast on paper surfaces                  |

Ten category tokens (triggers, HTTP, LLM, logic, data, utility, custom, files, database, messaging) use muted field-atlas pigments spaced around the hue wheel, so node cards remain distinguishable without glowing. Status colors are restrained: sea-glass sage for success, muted crimson for danger, rust ochre for warning, and harbor blue for info; each stays at least 15° from the default brass accent hue. Surface, border, status, and category values live in `packages/web/src/styles/tokens.css`.

### Palette Rules

- **Semantic roles only**: components consume `--bg-*`, `--text-*`, `--border-*`, `--accent-*`, `--status-*`, and `--category-*`; no component-local hex values.
- **No neon**: keep chroma restrained and prefer tonal surface steps plus hairlines over glow, gradients, or saturated borders.
- **Control boundaries are separate**: `--border-control` meets 3:1 against surfaces for inputs, buttons, canvas nodes, modals, and the search trigger; `--border-strong` is for structural emphasis and decorative hover borders.
- **Status never travels alone**: color is always paired with a label or icon, and warning/danger/info/success hues remain distinct from the accent.
- **Measured, not eyeballed**: `pnpm palette:check` enforces 202 contrast checks across both themes and all six accent presets, including text roles (4.5:1), status and category colors, control boundaries (3:1), and accent/status hue separation (15°+).
- **Custom accents derive readable text**: `deriveCustomAccentColors` mixes against the current theme base and chooses dark or light ink from measured sRGB luminance, so a custom accent stays legible on filled buttons.

## Design Principles

1. **Calm density over decoration** — show the useful information first, keep chrome quiet, and use spacing, type weight, and alignment for hierarchy. No gradients, neon, glassmorphism, or oversized cards.
2. **Real data, honest empty states** — every metric, chart, readiness check, and status chip comes from a live API response. Empty states explain what happened and offer the next action.
3. **Motion explains, never performs** — transitions are short and property-specific; motion is never the only feedback channel. Reduced-motion is respected at both the OS and in-app level.
4. **Keyboard parity** — every primary action is reachable by keyboard, with visible focus rings, a `Ctrl/Cmd+K` command palette, and shortcuts documented in the UI and guides.
5. **No external runtime dependencies** — fonts are bundled, icons are inline SVG, and the bundle budget blocks CDN/telemetry references.

## Tokens

Source of truth: `packages/web/src/styles/tokens.css`.

| Area       | Tokens                                                                                                                                                                                                          |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces   | `--bg-app`, `--bg-sidebar`, `--bg-surface`, `--bg-elevated`, `--bg-subtle`, `--bg-canvas`, `--canvas-dot` (tidepool ink → harbor surface)                                                                       |
| Structure  | `--border-subtle`, `--border-strong`, `--border-control` (3:1 control boundary), `--overlay-backdrop`, `--radius-sm` 5px, `--radius-md` 7px, `--radius-lg` 10px, `--radius-xl` 12px                             |
| Text       | `--text-primary`, `--text-secondary`, `--text-muted` (measured 4.5:1+ in both themes)                                                                                                                           |
| Accent     | `--accent`, `--accent-hover`, `--accent-subtle`, `--accent-contrast` (brass default, overridable in Appearance)                                                                                                 |
| Status     | `--status-success`, `--status-danger`, `--status-warning`, `--status-info` plus matching `*-bg` surfaces                                                                                                        |
| Categories | `--category-triggers`, `--category-http`, `--category-llm`, `--category-logic`, `--category-data`, `--category-utility`, `--category-custom`, `--category-files`, `--category-database`, `--category-messaging` |
| Typography | Inter 400/500/600 for UI; JetBrains Mono 400 for IDs, JSON, code, and numeric metadata                                                                                                                          |
| Spacing    | `--space-1` 4px through `--space-6` 24px — always a multiple of 4px                                                                                                                                             |
| Elevation  | `--shadow-sm`, `--shadow-md`, `--shadow-lg` are reserved for floating overlays (modals, tooltips) and tinted toward the theme ink                                                                               |
| Motion     | 120ms for hover/focus color shifts, 150ms `ease-out` for press scale, 300ms `cubic-bezier(0.2, 0, 0, 1)` for bar growth                                                                                         |

Themes: `[data-theme='dark']` (default) and `[data-theme='light']`. Theme switches add `.theme-transition-off` for two animation frames so colors cross instantly instead of smearing through every transition.

## Layout & Shell

- **Sidebar (224px)**: brand mark, grouped navigation (`Workspace`, `AI & Models`, `Platform`), live count badges for workflows and node catalog, active-row accent rail, API status + real version from `/api/health`.
- **Top bar (48px)**: current screen title + one-line context, API status pill, search trigger (`Ctrl K`), language selector (driven by `locales/languages.json`), theme toggle, Appearance button.
- **Page container**: max-width 1280px, padding 20px/24px, 16px vertical rhythm; heading, description, and actions use the `PageHeader` primitive.
- **Breakpoints**: 1280px (narrow editor/sidebar), 1080px (single-column overview/analytics), 900px (mobile slide-over sidebar), 620px (compact content), 420px (single-column KPI stack).
- **Coarse pointers**: controls grow to a 32px minimum touch target; navigation rows reach 36px.
- **Density**: compact mode tightens padding and control heights without changing type scale or hit areas on touch.

## Components

Reusable primitives live in `packages/web/src/components/ui/`:

- **Buttons** — `.btn` (28px), `.btn-sm` (24px), `.btn-lg` (32px); variants `.btn-primary`, `.btn-danger`, `.btn-ghost`; `IconButton` for icon-only actions. Pressed enabled buttons scale to `0.96`; disabled buttons never scale.
- **Fields** — `.input`, `.select`, `.textarea` with visible focus ring and 3:1 `--border-control` boundary. Pair with `.field-group`, `.field-label`, `.field-help`.
- **Cards** — `.card` with `.card-header`, `.card-title`, `.card-subtitle`; flat surfaces separated by subtle borders.
- **Stat cards** — label + icon tile, tabular value, and hint. Used in primary KPI grids; compact secondary metrics use `.signal-card`.
- **Badges & chips** — semantic status badges (completed, failed, running, pending, allowed, denied) and neutral chips for categories/versions. Status is always stated in text.
- **Empty states** — icon tile, plain-language title, explanation, optional action; never just “No data”.
- **Skeletons** — `Skeleton` and `SkeletonRows` preserve layout while data loads; pulse is disabled under reduced motion.
- **Loading** — spinner + label only for small inline waits; structural screens use skeletons.

## Screen Patterns

### Overview (command center)

1. **Primary KPIs** — four cards: workflows, executions, sampled tokens, sampled cost.
2. **Workspace signals** — compact cards for credentials, custom nodes, and total available nodes.
3. **Main column** — recent executions (each row navigates to Run History), spend by workflow, model mix.
4. **Right rail** — system health (API, version, uptime, scheduler, database, memory meter), workspace readiness checklist with live progress, provider model-access bars.

Readiness evaluates four live conditions — providers/models available, policy loaded, credentials stored, templates available — and links each row to its screen.

### Command palette

- Opens with `Ctrl/Cmd+K` or the top-bar search trigger.
- Groups results into **Actions**, **Go to**, and **Add node**; filtering matches labels, descriptions, categories, IDs, and keywords.
- Arrow keys / `Home` / `End` move the active option, `Enter` runs it, `Esc` closes, and the active row is announced through `role="combobox"` + `role="listbox"`/`option`.
- Footer shows result count and key hints; on narrow screens hints collapse to preserve space.

### Node Library

Split-pane catalog: search + category chips + node list on the left, schema details on the right. Shortcuts: `/` focuses search, `↑/↓` browse filtered nodes, `Enter` inserts, `Esc` clears. Copy actions show a temporary confirmation label.

### Template gallery

Skeleton cards during load, empty state when the API returns none, then cards with category, description, tags, ordered step preview, node count, and a one-click use action.

## Interaction Rules

- **Hover styles** for polished components live under `@media (hover: hover)` so touch devices do not latch hover states.
- **Focus** always uses the visible `:focus-visible` accent ring; the command palette input uses a container focus line instead of doubling rings.
- **Overlays** (`modal-backdrop`, `run-inspector`, library lists, scroll sections) set `overscroll-behavior: contain`.
- **Reduced motion** respects both `prefers-reduced-motion: reduce` and the in-app reduced-motion setting: animations collapse, press scale is removed, bar transitions are disabled, and skeleton shimmer becomes a static surface.
- **RTL** uses CSS logical properties throughout; reading-direction icons mirror only where meaning follows reading direction.
- **Tooltips** use native `title` for simple hints or the `[data-tooltip]` pattern for styled hints; interactive controls always carry `aria-label` when icon-only.

## Adding a New Screen

1. Add the route to `packages/web/src/navigation.ts` with an icon and title/subtitle keys.
2. Lazy-load the screen in `App.tsx` so the entry bundle stays inside `pnpm budget`.
3. Compose with `PageHeader`, cards, skeletons, and `EmptyState`; use tokens only — no hard-coded colors/px outside the 4px scale.
4. Add all copy to `locales/en.json` and `locales/ar.json`; run `pnpm i18n:check`.
5. Use semantic color tokens only; run `pnpm palette:check` after any palette or accent change.
6. Include loading, error, empty, and success states; verify keyboard flow and RTL.
7. Update `docs/guides/ui-customization.md` and the changelog.

## Related Files

- `packages/web/src/styles/tokens.css` — Harbor Watch theme, typography, spacing, category tokens
- `packages/web/src/ui-settings.ts` — accent presets, custom accent derivation, theme application
- `scripts/check-palette-contrast.mjs` — automated contrast and hue-separation gate
- `packages/web/src/styles/global.css` — shell, components, screen layouts, responsive rules
- `packages/web/src/components/ui/Primitives.tsx` — `PageHeader`, `StatCard`, `EmptyState`, `LoadingState`, `Skeleton`, `IconButton`
- `packages/web/src/components/ui/Icon.tsx` — inline stroke icon set
- `packages/web/src/components/NodeIcon.tsx` — node-specific icons
- `scripts/check-bundle-budget.mjs` — performance and self-hosted-asset gate
