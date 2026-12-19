# `@breefer/web`

React + TypeScript + Vite workflow editor and operator console for Breefer Beacon.

## Architecture

- Zero hard-coded UI copy: all strings resolve through `IntlMessageFormat` backed by `/locales/en.json` and `/locales/ar.json`.
- Fully designed Light and Dark themes via CSS custom properties in `src/styles/tokens.css`.
- Logical CSS properties ensure full RTL mirroring when switching to Arabic (`ar`).
- Schema-driven node inspector (`SchemaForm.tsx`) renders configuration fields automatically from node metadata.
