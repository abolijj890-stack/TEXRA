# TEXRA Roadmap

Priority: Balanced. Preserve the current production app and data. Work on the isolated architecture/mvp-scaffold branch until reviewed and tested.

## Phase 0 — Contract and safety baseline
- [x] Inventory current client, schema, migrations and RPC signatures.
- [x] Record product and architecture decisions.
- [ ] Review every SECURITY DEFINER function: auth.uid checks, search_path, grants and authorization.
- [ ] Verify RLS positive and negative cases for each exposed table.
- [ ] Define backup and rollback procedure.
Exit: documented contracts and no unreviewed privileged function used by new code.

## Phase 1 — Modular foundation
- [ ] Verify service scaffolds against exact schema and RPC contracts.
- [ ] Add unit/contract tests with mocked Supabase client.
- [ ] Add shared error mapping, validation and pagination helpers.
- [ ] Integrate one service at a time behind existing UI.
Exit: existing login, conversation list and message flows work with no regression.

## Phase 2 — Core messaging parity
- [ ] Complete private chat message operations and history pagination.
- [ ] Verify reply, forward, edit, delete-self/everyone, pin, save and reactions.
- [ ] Verify read receipts and unread counts across multiple clients.
- [ ] Add robust offline/reconnect and duplicate-send handling.
Exit: end-to-end tests for private chat pass on Android and desktop.

## Phase 3 — Groups and channels parity
- [ ] Validate creation, invite links, join/leave and role transitions.
- [ ] Add granular admin permissions and moderation audit.
- [ ] Verify public/private channel access and subscriber flows.
- [ ] Complete topics and polls UX and authorization.
Exit: owner/admin/member/subscriber permissions pass negative tests.

## Phase 4 — Media and notifications
- [ ] Move private attachments to private storage and issue signed URLs.
- [ ] Align MIME, file-size and extension allowlists.
- [ ] Add image/video/audio/voice upload, preview and playback.
- [ ] Implement Web Push subscription lifecycle and server-side dispatch.
Exit: private media cannot be fetched by non-members; notifications respect preferences.

## Phase 5 — Presence, privacy and settings
- [ ] Implement online presence and typing via ephemeral Realtime.
- [ ] Add last-seen/read-receipt/call privacy settings with server enforcement.
- [ ] Add theme, language, font and accessibility preferences.
Exit: privacy behavior is tested from a second unauthorized account.

## Phase 6 — Administration and hardening
- [ ] Add report queue, role-based moderation and immutable audit trail.
- [ ] Rate limits, abuse controls, account/session management.
- [ ] Security/performance advisor review and load testing.
Exit: no critical/high issue on shipped user journeys; admin actions are auditable.

## Phase 7 — Advanced capabilities (separate design approval)
- WebRTC voice/video calls with signaling and TURN infrastructure.
- End-to-end encryption with reviewed key lifecycle and multi-device recovery.
- Native clients, bots/platform API, large-scale discovery and other advanced features.

## Release gates
- Never merge scaffold-only modules into main.
- Each phase requires tests, mobile/desktop smoke test, security review and rollback plan.
- No claim of Telegram-equivalent feature parity until acceptance criteria are met.
