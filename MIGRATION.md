# TEXRA React migration

This branch is an isolated migration workspace. The production entry point (`index.html`), legacy `app.js`, stylesheets, Supabase configuration, and current email authentication are intentionally preserved.

## Stack
- React 19
- Vite 6
- Tailwind CSS 4

## Preview
- `npm install`
- `npm run dev`
- Open the local Vite URL and add `react.html` if needed.

## Build
- `npm run build`

The React workspace currently uses `react.html` as a separate entry so it cannot replace or break the existing GitHub Pages app during the initial migration.

## Migration sequence
1. Establish and verify the build pipeline.
2. Port shared UI primitives and design tokens.
3. Port authentication only after deciding the final login method.
4. Port chats, contacts, profiles, settings, and messaging in small tested slices.
5. Run regression checks before switching the production entry point.

Do not remove the legacy files until feature parity and authentication have been verified.