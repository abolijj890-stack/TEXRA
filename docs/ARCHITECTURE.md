# TEXRA Technical Architecture

## Decision
Architecture: **Existing**. Priority: **Balanced**. Evolve the current system without a rewrite.

## Current runtime
- Static web app: index.html + app.js + style.css + glass.css.
- Supabase JS v2 browser client.
- Supabase Auth (email magic link), PostgreSQL, Storage and Realtime.
- GitHub Pages deployment.
- No separate application server currently established.

## Target logical architecture
1. **Presentation** — responsive RTL screens and design system; no authorization decisions.
2. **Application/use cases** — orchestration for sign-in, conversation actions, message actions, membership and settings.
3. **Domain modules** — auth, profiles, conversations, messages, media, presence, notifications, privacy, moderation.
4. **Data adapters** — Supabase Data API, RPC, Realtime and Storage behind injectable services.
5. **Trusted operations** — narrowly scoped Edge Functions/server-side functions for push delivery, moderation, signed-media workflows and operations requiring secrets.
6. **Database security** — RLS, constraints, explicit grants, validated RPCs and audit records.

## Module boundaries
- auth.service: auth session lifecycle only.
- profiles.service: profile reads/updates and visibility rules.
- conversations.service: conversation CRUD, membership, roles and invite flows.
- messages.service: message history, send/edit/delete/reply/forward/pin/save/react.
- media.service: upload, validation, signed retrieval and cleanup.
- realtime.service: scoped channel subscriptions, presence and typing events.
- notifications.service: preferences, subscriptions and notification state.
- privacy.service: privacy preferences and enforcement.
- moderation.service: reports, restrictions and audited admin actions.

Each service receives the existing Supabase client via dependency injection. UI modules call application services, not raw database queries. Keep app.js as the production entry until a feature is migrated and verified.

## Data flow
- User action -> UI -> use-case/service -> Data API or RPC -> PostgreSQL/RLS.
- New message -> insert/RPC -> Realtime event -> subscribed clients refresh/update.
- Presence/typing -> ephemeral Realtime Presence/Broadcast; do not persist every keystroke.
- Push notification -> trusted server-side trigger/function -> Web Push provider; never expose service credentials in browser.
- Private media -> authenticated upload -> private bucket -> short-lived signed URL after membership check.

## Security boundaries
- Browser may contain only publishable/legacy anon key, never service_role or secret key.
- RLS must check both authenticated identity and row-level authorization.
- Review all SECURITY DEFINER functions for auth.uid checks, search_path, grants and privilege scope.
- Do not trust user-editable user_metadata for authorization.
- Admin authorization must be backed by trusted app metadata or server-controlled role records and checked server-side.
- Keep private media private; public URLs are inappropriate for private conversations.
- Rate-limit sensitive endpoints and add abuse controls.
- Treat signed URLs as temporary bearer credentials; use short expiry and avoid logging them.

## Compatibility and deployment
- Keep the current static deployment and public entry point.
- Introduce modules incrementally; avoid adding a bundler/package manager until justified.
- Version service contracts and preserve RPC/table compatibility.
- Database changes are additive first. Use migrations, backups and rollback plans.
- Scaffold-only code must not be imported into production before contract tests pass.

## Reliability
- Paginate history; use stable cursor ordering (created_at + id).
- Retry only safe/idempotent operations.
- Realtime is an acceleration channel, not the sole source of truth; reconcile from database after reconnect.
- Surface offline, retry and permission errors explicitly.
- Add structured operational logs without message contents or secrets.

## Known technical gaps
- Public texra-media bucket conflicts with private attachment expectations.
- MIME/size allowlist needs alignment with UI and storage policy.
- Presence, typing and push notification architecture need implementation/verification.
- Call history exists; WebRTC calling does not yet have a verified implementation.
- Existing SECURITY DEFINER functions need per-function review before expanding their use.
