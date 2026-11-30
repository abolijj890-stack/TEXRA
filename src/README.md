# TEXRA source scaffold

This directory is an **incremental extraction scaffold**. It is intentionally not imported by index.html yet.

The production application remains the existing app.js entry point. New modules receive the existing Supabase client as a dependency; they do not create a second client or change runtime behavior.

## Layout
- services/auth.service.js — authentication/session operations.
- services/conversations.service.js — conversation and membership RPC operations.
- services/messages.service.js — message CRUD and message-related RPC operations.
- services/profiles.service.js — TEXRA profile access.

## Integration rule
Migrate one existing app.js feature at a time. Add tests and verify parity before switching the UI to a service. Do not remove old code until the new path is verified.

Media service extraction is deliberately deferred until private-chat storage is separated from public profile media.
