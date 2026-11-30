# TEXRA source scaffold

This directory is an **incremental extraction scaffold**. It is intentionally not imported by index.html yet.

The production application remains the existing app.js entry point. New modules receive the existing Supabase client as a dependency; they do not create a second client or change runtime behavior.

## Version 1 scope
Core messaging only: accounts/profiles, private chats, groups, channels, message operations, essential media, search, read/unread state, realtime reliability, privacy and basic notifications. Live voice/video calls are deferred until after the core release.

## Layout
- services/auth.service.js — authentication/session operations.
- services/conversations.service.js — conversation and membership RPC operations.
- services/messages.service.js — message CRUD and message-related RPC operations.
- services/profiles.service.js — TEXRA profile access.
- shared/validation.js — reusable input validation.
- shared/errors.js — UI-safe error categories.
- ../tests/unit — dependency-free unit tests using Node's built-in test runner.

## Integration rule
Migrate one existing app.js feature at a time. Add tests and verify parity before switching the UI to a service. Do not remove old code until the new path is verified.

Media service extraction is deliberately deferred until private-chat storage is separated from public profile media. Do not connect the scaffold to production UI until the actual schema/RPC behavior and authorization contracts have been tested.
