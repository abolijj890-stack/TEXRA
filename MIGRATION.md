# TEXRA React migration

This branch is an isolated migration workspace. The production entry point (`index.html`), legacy `app.js`, stylesheets, Supabase configuration, and current email authentication are intentionally preserved.

## Stack
- React 19
- Vite 6
- Tailwind CSS 4

## Preview
- `npm install`
- `npm run dev`
- Open the local Vite URL at `/TEXRA/react.html` (the React entry is separate from the legacy `index.html`).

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

## Magic Link callback
The React login sends the confirmation link back to the existing TEXRA root URL (`/TEXRA/`), which is already used by the production login flow. The legacy app and React workspace share the existing `texra-auth-v1` Supabase storage key, so the existing app can consume the authenticated session after the link is opened. Do not change the production redirect allow-list or switch the production entry point until the end-to-end email flow has been tested.

## Manual acceptance checklist
- [ ] Open the React entry on a narrow Android viewport.
- [ ] Confirm invalid/empty email keeps the send button disabled.
- [ ] Send a Magic Link after the Supabase email rate limit has cleared.
- [ ] Confirm the email arrives and opens the existing TEXRA root URL.
- [ ] Confirm the existing app opens the authenticated dashboard without returning to the login form.
- [ ] Confirm refresh keeps the session.
