# TEXRA Product Requirements (MVP)

## Product vision
TEXRA is an independent, Persian-first messaging product with a responsive web client and a gradual path to mobile and desktop clients. It may use familiar messaging interaction patterns, but its brand, interface assets, code, and product language remain original.

## Current baseline
This document describes the existing product, not a greenfield rewrite:
- Static web client: HTML, CSS, browser JavaScript.
- Supabase Auth, PostgreSQL, Storage, and Realtime.
- Existing personal conversations, groups, channels, profiles, messages, saved messages, reactions, polls, topics, and block list.

## MVP audiences
- Individuals using private conversations.
- Group owners, admins, and members.
- Channel owners, admins, and subscribers.

## MVP capabilities
1. Account access through the currently implemented email magic-link flow.
2. Profile identity: display name, username, avatar, bio, and profile details.
3. Private conversations and text messages.
4. Message operations: reply, forward, edit own message, delete for self/everyone, reactions, pinning, and saved messages.
5. Groups and channels with roles, public/private visibility, and invitation flows.
6. Search, unread counts, read state, and Realtime updates.
7. Media upload and playback, subject to the storage privacy and MIME-type remediation described in SECURITY_AUDIT.md.
8. Settings, session logout, and privacy controls.

## Explicitly deferred
- Phone-number OTP until an SMS provider and abuse controls are selected.
- Voice/video calls until a WebRTC signaling and media architecture exists.
- End-to-end encryption until key lifecycle, recovery, multi-device, and cryptographic review are designed.
- Native iOS/Android and desktop clients until the web product contracts stabilize.
- Kubernetes and microservices; the current scale and deployment model do not justify them.

## Product quality requirements
- Preserve existing user data and working features.
- Keep authorization in PostgreSQL/RLS and trusted server-side functions, not UI-only checks.
- Provide clear loading, empty, error, and success states.
- Use accessible keyboard behavior and responsive layouts.
- Add tests for each extracted service before replacing existing app.js flows.
