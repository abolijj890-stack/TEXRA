# TEXRA Native Android Feature Inventory

This inventory is derived from the current web client source (`index.html` and `app.js`). It is the acceptance checklist for the Kotlin/Compose migration. A feature is not complete until implemented and exercised on an Android build against the existing Supabase project.

## A. Account and session
- [ ] Email magic-link sign-in (same Supabase Auth project)
- [ ] Persistent session, token refresh, auth-state changes
- [ ] Sign out and return to login
- [ ] Handle auth callback/deep link safely

## B. Main shell and navigation
- [ ] Dashboard / conversation list
- [ ] Bottom navigation: chats, contacts, settings, profile
- [ ] Sidebar / dashboard menu and back navigation
- [ ] Search field and conversation filter tabs (all, unread, groups, channels)
- [ ] Loading, empty, offline, and error states

## C. Conversations
- [ ] Private chats
- [ ] Groups and channels
- [ ] Conversation list avatars, names, previews, timestamps, unread state
- [ ] Start a new conversation
- [ ] Search public channels by username and join through existing RPC
- [ ] Conversation info and management actions
- [ ] Chat wallpaper selection

## D. Messaging
- [ ] Message timeline and chronological ordering
- [ ] Realtime updates and reconnect/resync
- [ ] Instant read receipts: when the recipient actually opens/views incoming messages, update `conversation_members.last_read_at` immediately; sender sees the double-check live through Realtime without polling, manual refresh, or reopening the chat. Do not mark messages read merely because the recipient is online or has the app open elsewhere.
- [ ] Send text and resize composer
- [ ] Reply, edit, delete (self / both where authorized), forward, copy
- [ ] Pin, save, react, message context actions
- [ ] Attach image, file, and location
- [ ] Upload progress and cancellation
- [ ] Voice recording: record, pause/resume, cancel, send, lock controls
- [ ] Emoji picker and message dialogs
- [ ] Blocked-chat composer notice and prevent sending while blocked

## E. Profiles and contacts
- [ ] Own and other-user profiles
- [ ] Avatar upload, full-screen photo viewer
- [ ] Edit name, username, bio, birth date, avatar/background
- [ ] Verified badge and owner label rules
- [ ] Add/remove saved contact using cloud table `texra_contacts`
- [ ] Contacts screen, search, contact details
- [ ] Message, mute, call entry points as currently supported
- [ ] Profile music upload/player and linked profile channel
- [ ] Profile media categories: media, posts, files, links, audio, GIFs
- [ ] Shared groups, notification settings

## F. Privacy and presence
- [ ] Online presence and realtime presence channel
- [ ] Last-seen display and own last-seen visibility setting
- [ ] Block/unblock users
- [ ] Preserve chat history when blocking
- [ ] Device/session and privacy settings screens (verify current web behavior before porting)

## G. Reports and moderation
- [ ] Report user
- [ ] Report group/channel
- [ ] Report reasons and details submission
- [ ] Owner admin overview
- [ ] Owner admin user search/list and account moderation
- [ ] Owner admin conversation controls
- [ ] Owner admin reports filters, target inspection, history
- [ ] Owner admin settings
- [ ] All owner-only operations remain server-authorized; no service-role key in app

## H. Appearance and utilities
- [ ] Dark, light, and system theme
- [ ] Motion preference
- [ ] Wallpaper themes
- [ ] Utility panels and support entry point
- [ ] RTL Persian layout and Persian-friendly typography
- [ ] Preserve current TEXRA visual language and selected logo artwork

## Migration principles
- Existing production web client remains unchanged.
- Android uses the same Supabase backend and user identities.
- Preserve database RLS and server authorization; never embed service-role credentials.
- No fake buttons or placeholder flows marked as complete.
- Every checklist item must have an implementation and Android test before being marked complete.

## Current migration status
- [x] Dedicated branch `texra-android-native`
- [x] Gradle / Kotlin / Jetpack Compose project skeleton
- [x] GitHub Actions APK build workflow added
- [x] Branding decision recorded: user-selected blue-neon space emblem for launcher and splash
- [ ] First successful CI APK build
- [ ] Native authentication
- [ ] Native conversation shell and data layer
- [ ] Remaining feature migration and Android testing


## Native read-receipt implementation note

The current native Android scaffold contains authentication only; it does not yet contain a conversation list, message timeline, or chat screen. Therefore the read-receipt behavior cannot honestly be marked implemented or tested in the APK yet. When the native chat screen is added, it must call `texra_mark_conversation_read` only after incoming messages are displayed while the app is foregrounded, subscribe to `conversation_members` UPDATE events for the active conversation, filter the other participant's `user_id`, and update outgoing message tick state directly from `last_read_at` without reloading the full message list. The web client already implements this live-update path on `main`.
