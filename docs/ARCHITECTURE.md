# TEXRA Architecture — Existing System Evolution

## Decision
Architecture: **Existing**. Priority: **Balanced**.
Do not replace the current stack or rewrite the production client. Extract modules gradually and preserve the current public entry point until parity is verified.

## Current architecture
- Browser client: index.html + style.css + glass.css + app.js.
- Supabase JS v2 loaded from jsDelivr.
- Supabase Auth for email magic links.
- PostgreSQL for profiles, conversations, memberships, messages, read state, reactions, polls, saved messages, topics, call history, and blocks.
- Supabase Realtime publication includes conversations, conversation_members, messages, and texra_message_reactions.
- Supabase Storage bucket: texra-media.

## Logical modules
- Auth: session lifecycle and email-link sign-in.
- Profiles: public profile read and owner profile update.
- Conversations: list, create, membership, roles, invite, read state, and delete.
- Messages: read/send/edit/delete/reply/forward/react/pin/save.
- Media: upload and retrieval; implementation is gated on resolving public-bucket privacy and MIME-type mismatch.
- Realtime: authenticated subscriptions and targeted refreshes.
- UI: existing DOM screens and presentation, migrated only after service parity.

## Data ownership
- Supabase Auth owns identity and sessions.
- texra_profiles owns TEXRA public profile fields.
- conversations and conversation_members own chat identity and membership/roles.
- messages owns message content and media metadata.
- message_user_state owns per-user hidden/pinned state.
- Dedicated texra_* tables own reactions, saved messages, polls, topics, call history, and blocks.

## Runtime integration strategy
1. Keep app.js as the production entry point.
2. Introduce service modules that receive the existing Supabase client (dependency injection).
3. Add tests and verify behavior against the existing schema.
4. Migrate one existing app.js feature at a time behind the existing UI.
5. Remove old inline logic only after the new path is verified.
6. Do not deploy scaffold-only modules to production until they are integrated and tested.

## API boundary
The first iteration uses the existing Supabase Data API and RPC functions. No new HTTP backend is introduced in this phase. RPC names and table contracts are treated as compatibility-sensitive interfaces.

## Deployment
The current client is static-hosted. Keep the current GitHub Pages deployment path. No build system or package manager is introduced by this scaffold.

## Security requirements
- Never put service_role or secret keys in browser code.
- Keep RLS enabled on exposed tables and test both allowed and denied access.
- Review every SECURITY DEFINER function, its authorization checks, EXECUTE grants, and search_path.
- Keep private conversation media private; public URLs are not suitable for private attachments.
- Enable leaked-password protection when the authentication policy is finalized.
- Avoid destructive migrations and never modify production data as part of scaffolding.
