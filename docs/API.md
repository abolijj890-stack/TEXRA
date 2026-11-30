# TEXRA API and Service Contracts

## Version 1 scope
The initial release covers core messaging only: identity/profile, private conversations, groups, channels, message operations, essential media, search, read/unread state, realtime delivery, privacy and basic notifications. Live voice/video calls are post-MVP; do not add call signaling, WebRTC or STUN/TURN to the initial release.

## Contract rules
- Browser code uses the existing Supabase client through service modules.
- Use Data API for ordinary RLS-protected reads/writes; use RPC for atomic multi-row operations and permission-sensitive actions.
- Never call privileged operations based only on UI visibility.
- Validate inputs client-side for UX and server-side for security.
- Paginate message history; do not fetch unbounded conversations.
- Return normalized errors to UI; do not expose database internals or secrets.

## Existing RPC surface (verified signatures)
| Operation | RPC | Arguments |
|---|---|---|
| Create conversation | texra_create_conversation_v2 | p_member_ids, p_title, p_type, p_description, p_avatar_url, p_is_public, p_username |
| Delete conversation | texra_delete_conversation | p_conversation_id, p_for_everyone |
| Delete message | texra_delete_message | p_message_id, p_for_everyone |
| Edit message | texra_edit_message | p_message_id, p_new_body |
| Pin/unpin message | texra_pin_message | p_message_id, p_for_everyone, p_pinned |
| Join invite | texra_join_by_invite | p_code |
| Join public channel | texra_join_public_channel | p_conversation_id |
| Manage group/channel | texra_manage_conversation | p_conversation_id, p_action, p_target_user_id, p_value |
| Mark read | texra_mark_conversation_read | p_conversation_id |
| Search users | texra_search_users | p_query |
| Unread counts | texra_unread_counts | no arguments |

## Target service interface
The following is a design contract, not a claim that all methods exist or are connected today.

### authService
- getSession()
- signInWithEmail(email)
- signOut()
- onAuthStateChange(callback)

### profilesService
- getProfile(userId)
- updateOwnProfile(patch)
- searchUsers(query)

### conversationsService
- listMyConversations({cursor, limit})
- createPrivateConversation(memberIds)
- createGroup({title, description, memberIds})
- createChannel({title, description, visibility, username})
- joinByInvite(code)
- joinPublicChannel(conversationId)
- manageConversation({conversationId, action, targetUserId, value})
- markRead(conversationId)

### messagesService
- listMessages({conversationId, before, limit})
- sendText({conversationId, body, replyTo})
- sendMedia({conversationId, file, caption})
- editMessage({messageId, body})
- deleteMessage({messageId, forEveryone})
- forwardMessage({messageId, destinationConversationId})
- setReaction({messageId, reaction})
- pinMessage({messageId, forEveryone, pinned})
- saveMessage(messageId)

### realtimeService
- subscribeToConversation(conversationId, handlers)
- joinPresence(conversationId, userPresence)
- broadcastTyping(conversationId, isTyping)
- reconcileAfterReconnect(conversationId)

### mediaService
- uploadPrivateMedia({conversationId, file})
- createSignedMediaUrl(objectPath)
- deleteOwnUpload(objectPath)

### notificationsService (planned)
- registerPushSubscription(subscription)
- updatePreferences(preferences)
- revokePushSubscription(subscriptionId)

### privacyService (planned)
- getPrivacySettings()
- updatePrivacySettings(patch)

### moderationService (planned)
- reportContent(report)
- performAdminAction(action) — trusted server-side authorization required.

## Realtime event model
- Database changes: messages, conversation membership and reactions, filtered by authorized conversation.
- Ephemeral events: typing and presence via Realtime Presence/Broadcast.
- Clients must refresh authoritative state after reconnect; event delivery alone is not durable history.

## HTTP/Edge Function endpoints (planned only)
- push-dispatch: validate event, preferences, mute state and recipient eligibility before sending.
- media-sign-url: verify authenticated membership and object ownership before issuing short-lived signed URL.
- moderation-action: verify trusted admin role, record audit event, perform allowed action.
No endpoint is deployed by this document.

## Error categories
AUTH_REQUIRED, FORBIDDEN, NOT_FOUND, VALIDATION_ERROR, RATE_LIMITED, CONFLICT, NETWORK_ERROR, STORAGE_ERROR, INTERNAL_ERROR.
