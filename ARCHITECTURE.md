# TEXRA — Hybrid Architecture Plan

## Product direction

TEXRA is an independent messenger. It may study established open-source messenger clients for interaction patterns and engineering ideas, but it does not connect to Telegram's network or reuse Telegram's identity, API, or protocol as its backend.

## What we keep

The existing production app and Supabase project remain the source of truth while migration is in progress.

Existing frontend:
- Legacy production entry: `index.html`
- Legacy application logic: `app.js`
- Existing visual system: `style.css`, `glass.css`, `telegram-ui.css`
- Isolated React migration entry: `react.html`
- React workspace: `src/main.jsx`, `src/styles.css`

Existing database domains observed in the current Supabase project:
- Profiles: `texra_profiles`
- Conversations and membership: `conversations`, `conversation_members`
- Messages and per-user state: `messages`, `message_user_state`
- Reactions: `texra_message_reactions`
- Polls: `texra_polls`, `texra_poll_votes`
- Saved messages: `texra_saved_messages`
- Blocks: `texra_user_blocks`

These are existing structures, not a proposed replacement schema. Do not rename, drop, or recreate them during the UI migration.

## Architecture target

### Frontend
- React + Vite, retaining the current TEXRA visual identity and Persian RTL layout.
- Feature-oriented modules: auth, profile, contacts, conversations, messages, groups, channels, media, settings, and player.
- Shared UI primitives and design tokens rather than one giant component or one giant script.
- A small data-access layer that owns Supabase queries and realtime subscriptions. Components should not issue scattered database calls directly.

### Backend
- Supabase Auth remains the identity provider.
- PostgreSQL remains the source of truth for users, conversations, memberships, and messages.
- Supabase Realtime handles supported database change subscriptions.
- Supabase Storage handles user avatars and message media, with private/public access chosen per media type.
- Edge Functions or a dedicated service can be introduced for privileged workflows; never put a service-role key in browser code.

### Future capabilities
- Messaging: delivery/read state, edit/delete, replies, forwards, reactions, pins, saved messages.
- Conversation types: private chats, groups, and channels with explicit role/permission rules.
- Media: image, video, document, voice message, and audio uploads with size/type validation.
- Music: browser playback of user-selected local files; shared profile tracks require an uploaded file and storage policy.
- Calls: WebRTC with a deliberate signaling and TURN plan; this is a separate milestone, not a simple UI toggle.

## Open-source reuse policy

Projects such as Ajaxy/telegram-tt and evgeny-nadymov/telegram-react are useful technical references, but they are Telegram clients designed to communicate with Telegram infrastructure. They are not drop-in Supabase messenger backends. Their repositories declare GPL-3.0; copying or adapting code requires a license-compliance review. Initial TEXRA work should reuse concepts and independently implemented UI patterns, not transplant their protocol/client code.

## Migration rules

1. Keep the current production `index.html` and legacy files intact until feature parity is verified.
2. Keep React work isolated on `react-migration` and deploy previews under `/preview-login/`.
3. Migrate one feature slice at a time behind tests and manual Android checks.
4. Reuse existing tables where their semantics fit; propose additive migrations only after reviewing RLS and access requirements.
5. Never disable RLS to make a screen work. Every new table in an exposed schema must have RLS and least-privilege policies.
6. Do not expose Supabase service-role or secret keys in frontend code.
7. Do not switch production routing until authentication, refresh persistence, chat loading, and sending/receiving messages pass end-to-end tests.

## First implementation sequence

1. Stabilize the React entry and shared design tokens.
2. Extract Supabase client and typed data-access modules without changing the existing auth flow.
3. Port the profile and contact views.
4. Port conversation list and chat view, preserving existing database contracts.
5. Port message actions and realtime updates.
6. Add media and music flows.
7. Add groups/channels permissions and call infrastructure as separate milestones.
