# TEXRA Product Requirements Document

## 1. Product definition
TEXRA is an independent messaging product targeting feature and UX parity with mainstream cloud messengers, using Telegram as a product-experience benchmark only. It is **not** a Telegram brand, source-code, asset, or UI-identity clone.

Brand boundary:
- Product name: TEXRA / تکسرا.
- Original logo, palette, typography, icon set, microcopy, illustrations, and sound/notification identity.
- Do not use Telegram names, logos, icons, screenshots, proprietary assets, copied text, or proprietary source code.
- Familiar interaction patterns may be independently implemented.
- No Telegram client source is currently used. Any future third-party/open-source dependency requires license review, notices, and compliance before adoption.

## 2. Product vision
A fast, dependable, Persian-first (RTL) messaging application with private chats, groups, channels, essential rich media, presence, privacy controls, notifications, and a coherent multi-device experience.

## 3. Release scope
### Version 1 — Core messaging
Included:
- Existing email magic-link account flow and TEXRA profiles.
- Private one-to-one conversations and reliable text messaging.
- Message history, reply, edit, delete-self/everyone, reactions, pin and saved messages.
- Groups and channels, invite/join flows, membership roles and essential moderation.
- Essential image, video, audio and voice-message sharing, after private-media authorization is secured.
- Search, unread/read state, realtime delivery, reconnect handling and basic notifications.
- Core profile, block/report, privacy and appearance settings.
- Android browser and desktop browser support.

Explicitly deferred from Version 1:
- Live voice and video calls.
- End-to-end encryption.
- Native apps, bots/platform APIs, stories, payments, large-scale public discovery and microservices.

Calls are planned only after the core messaging release has passed its acceptance gates. The architecture should preserve a clean future seam for signaling and call sessions, but MVP work must not include WebRTC, STUN/TURN, call permissions or call screens.

## 4. Audiences and roles
- Personal user: private conversations and profile.
- Group owner/admin/member: collaborative group communication.
- Channel owner/admin/subscriber: one-to-many publishing.
- TEXRA support/admin: operational moderation with audited, least-privilege access.

## 5. UX principles
- Conversation list is the primary home screen, not an analytics dashboard.
- One-tap access to search, compose, archived/saved conversations, groups and channels.
- Chat screen prioritizes readable message flow, composer, attachments, replies and media.
- Contextual actions appear on message long-press/right-click and overflow menus.
- Preserve familiar messaging flows while using original TEXRA visual language.
- Responsive mobile-first layouts; keyboard and desktop support.
- Clear loading, empty, offline, error, retry and success states.
- RTL-first Persian with correct mixed Persian/Latin text, timestamps and numerals.

## 6. Functional requirements
### Identity and accounts
- Current baseline: Supabase email magic-link sign-in.
- Profile: display name, username, avatar, bio, optional profile music and background.
- Session management, logout from current/all sessions where supported.
- Account recovery and username availability.
- Phone OTP is not part of current baseline; only add after provider, abuse controls and cost are approved.

### Private conversations
- Start/open private conversation, search users, mute/block, archive and delete locally.
- Text, emoji, attachments, image, video, audio and voice messages.
- Reply, forward, edit own message, delete for self/everyone subject to policy, react, pin, copy and save.
- Delivery/read indicators, unread counts, typing and online/last-seen privacy.

### Groups
- Create public/private groups, invite by link, join/leave.
- Owner/admin/member roles, permission matrix, member management.
- Group title, description, avatar, pinned messages, topics, polls and media.
- Admin actions and audit trail for sensitive moderation.

### Channels
- Public/private channels, username/discovery, invitation links, subscribe/unsubscribe.
- Owner/admin publishing permissions, posts, media, reactions and view counters.
- Optional comments/discussion group only after the linked-chat model is specified.

### Realtime and notifications
- Realtime message delivery, read state, typing and presence.
- In-app notification preferences per private chat/group/channel.
- Web Push notifications require service worker, subscription storage and trusted server-side sender.
- Respect mute, block, privacy, permission and quiet-hour preferences.

### Privacy and security
- Profile visibility, online/last-seen visibility and read receipts.
- Block list and report flow.
- RLS on exposed data; server-side authorization for privileged operations.
- Private media must use private storage and short-lived signed URLs.
- No service-role or secret key in browser code.
- End-to-end encryption is a separately designed future capability, not implied by TLS or Supabase security.

### Themes and accessibility
- TEXRA light/dark themes, system preference, font sizing and reduced motion.
- Original design tokens, icons and microcopy.
- Keyboard navigation, focus visibility, accessible labels and adequate contrast.

### Calls — deferred
- No live voice/video calling in Version 1.
- Existing call history is not evidence of working calls.
- Post-MVP calls require WebRTC, signaling, ICE/STUN/TURN planning, permission UX and network testing.

### Administration
- Separate, server-authorized admin role; never rely on a hidden client-side button.
- User reports, moderation actions, group/channel abuse controls, audit log and basic service health.
- Every privileged action records actor, target, action, reason and timestamp.

## 7. Non-functional requirements
- Preserve current users and data and existing working flows.
- No destructive schema migration without backup, data mapping, rollback and explicit verification.
- RLS and authorization tests for both allowed and denied access.
- Pagination for conversation/message history; avoid unbounded queries.
- Idempotent retries for message/notification operations where applicable.
- Realtime reconnection and offline/retry behavior.
- Performance budgets and real-device testing on Android browsers.
- Observability without logging message bodies, secrets or private media URLs.

## 8. Current baseline (verified)
- Static browser client: index.html, app.js, style.css, glass.css.
- Supabase JS v2, Auth, PostgreSQL, Storage and Realtime.
- Tables include profiles, texra_profiles, conversations, conversation_members, messages, message_user_state, reactions, saved messages, polls/votes, topics, blocks and call history.
- Existing RPCs cover conversation creation/deletion, message edit/delete/pin, joining by invite/public channel, management, read state, user search and unread counts.
- RLS is enabled on the inspected public tables.
- Current auth flow is email magic link.
- Storage bucket texra-media is public and must be remediated before private chat media is considered secure.

## 9. Version 1 acceptance criteria
Version 1 is complete only when:
1. Existing accounts and data continue to work.
2. Private text conversations pass send/receive/reply/edit/delete/react/read tests.
3. Group and channel create/join/manage flows pass role and permission tests.
4. Media upload/download enforces authorization and type/size limits.
5. Search, unread counts, realtime updates and reconnection work on mobile.
6. Privacy settings are enforced server-side, not merely reflected in UI.
7. No critical/high security finding remains unresolved for shipped paths.
8. Main user journeys pass Android mobile and desktop browser smoke tests.
9. No live voice/video call dependency is required to complete or release Version 1.

## 10. Deferred scope
Live voice/video calls, end-to-end encryption, phone OTP, native apps, bots/platform APIs, stories, payments, public large-scale discovery and microservices require separate design and approval.
