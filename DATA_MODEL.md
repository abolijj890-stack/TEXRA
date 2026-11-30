# TEXRA Data Model

This document separates **existing verified entities** from **proposed additions**. It is not a migration script.

## Existing core entities
| Entity | Purpose | Key fields / relationships |
|---|---|---|
| auth.users | Authentication identity | id, email and Supabase-managed auth state |
| profiles | Legacy/public profile compatibility | id -> auth.users.id, username, display_name, bio, avatar_url |
| texra_profiles | TEXRA profile | user_id -> auth.users.id, username, display_name, bio, avatar_url, music_url/name, language, notification_settings |
| conversations | Private/group/channel container | id, conversation_type, created_by, title, description, username, is_public, invite_code, avatar_url |
| conversation_members | Membership and roles | conversation_id + user_id, role(owner/admin/member), last_read_at |
| messages | Message records | id, conversation_id, sender_id, body, reply_to, forwarded_from, edit/pin/delete timestamps, media metadata |
| message_user_state | Per-user message state | message_id + user_id, hidden_at, pinned_at |
| texra_message_reactions | Reactions | message_id + user_id + reaction |
| texra_saved_messages | Saved messages | user_id, message_id, conversation_id, body, saved_at |
| texra_polls | Poll definitions | conversation_id, created_by, question, options, anonymous/multiple_choice |
| texra_poll_votes | Poll votes | poll_id + user_id + option_index |
| texra_conversation_topics | Group topics | conversation_id, title, icon, created_by |
| texra_user_blocks | User blocks | blocker_id + blocked_id |
| texra_call_history | Call records | user_id, peer_user_id, type, direction, status, created_at |

## Existing database RPC contracts
- texra_create_conversation(p_member_ids uuid[], p_title text, p_type text) -> uuid
- texra_create_conversation_v2(p_member_ids uuid[], p_title text, p_type text, p_description text, p_avatar_url text, p_is_public boolean, p_username text) -> uuid
- texra_delete_conversation(p_conversation_id uuid, p_for_everyone boolean) -> void
- texra_delete_message(p_message_id uuid, p_for_everyone boolean) -> void
- texra_edit_message(p_message_id uuid, p_new_body text) -> void
- texra_pin_message(p_message_id uuid, p_for_everyone boolean, p_pinned boolean) -> void
- texra_join_by_invite(p_code text) -> uuid
- texra_join_public_channel(p_conversation_id uuid) -> void
- texra_manage_conversation(p_conversation_id uuid, p_action text, p_target_user_id uuid, p_value text) -> text
- texra_mark_conversation_read(p_conversation_id uuid) -> void
- texra_search_users(p_query text) -> TABLE(user_id uuid, username text, display_name text)
- texra_unread_counts() -> TABLE(conversation_id uuid, unread_count bigint)

These signatures were read from the connected database. Function behavior, grants and authorization still require individual review before use in new paths.

## Proposed additions (not yet created)
### texra_privacy_settings
- user_id (PK/FK auth.users)
- last_seen_visibility, profile_photo_visibility, bio_visibility, read_receipts_enabled, calls_visibility
- updated_at
Purpose: persist user privacy preferences. Every field must be enforced by query/RPC, not only hidden in UI.

### texra_push_subscriptions
- id, user_id, endpoint, p256dh, auth_secret_encrypted, device_label, created_at, last_seen_at, revoked_at
Purpose: Web Push endpoint registry. Secrets must be protected; restrict all reads to owner and server-side sender.

### texra_notification_preferences
- user_id, scope_type, scope_id nullable, muted_until, sound_enabled, push_enabled, preview_enabled
Purpose: global and per-conversation notification preferences.

### texra_message_receipts (optional design)
- message_id, user_id, delivered_at, read_at
Purpose: detailed per-recipient delivery/read state where last_read_at is insufficient. Decide retention and scale before adopting.

### texra_reports
- id, reporter_id, target_type, target_id, reason, details, status, created_at
Purpose: abuse reporting workflow with private access.

### texra_admin_audit
- id, actor_id, action, target_type, target_id, reason, metadata_redacted, created_at
Purpose: immutable operational audit trail; insert through trusted server-side operations only.

### Presence/typing
Prefer ephemeral Supabase Realtime Presence/Broadcast channels scoped to authorized conversations. Do not create a persistent row per typing event. If durable last-seen is required, store a privacy-filtered coarse timestamp with throttling.

## Relationship and integrity rules
- Every conversation action requires current membership or an explicit public-channel join path.
- Group/channel role checks must be enforced in database functions/RLS.
- reply_to and forwarded_from must not leak inaccessible messages.
- User-specific deletion/pinning remains in message_user_state; global deletion uses a server-authorized message operation.
- Public profile fields and private account settings must have separate access policies.
- Proposed tables require RLS, grants, indexes and positive/negative policy tests before deployment.

## Migration policy
Additive-first. No table/column drop or data rewrite without backup, data mapping, rollback and explicit verification.
