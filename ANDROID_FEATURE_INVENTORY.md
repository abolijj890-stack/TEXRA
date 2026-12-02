# TEXRA Native Android Feature Inventory

This inventory is derived from the current web client source and live Supabase schema. A feature is complete only after implementation and testing on an Android build against the existing project.

## A. Account and session
- [x] Kotlin/Compose login screen with existing-account-only email OTP request
- [ ] Verify magic-link deep-link flow on a physical Android device
- [x] Persistent session configuration, automatic refresh, sign-out
- [ ] Auth state and expired-session edge cases

## B. Main shell and navigation
- [x] Native Compose home shell
- [x] Bottom navigation: chats, contacts, settings, profile
- [x] Load current user's conversation memberships from Supabase
- [x] Resolve personal-chat names from the other member's TEXRA profile
- [ ] Search public channels and start new conversations
- [ ] Offline/retry and richer loading states
- [ ] Open conversation and message timeline

## C. Conversations
- [ ] Groups and channels management
- [ ] Conversation list avatars from remote image URLs
- [ ] Conversation previews, timestamps, unread counts
- [ ] Conversation info and management actions
- [ ] Chat wallpaper selection

## D. Messaging
- [ ] Message timeline and chronological ordering
- [ ] Realtime updates and reconnect/resync
- [ ] Instant read receipts: mark only after incoming messages are displayed while app foregrounded; reflect the other member's last_read_at live without reloading messages
- [ ] Send text and resize composer
- [ ] Reply, edit, delete, forward, copy
- [ ] Pin, save, react, message context actions
- [ ] Attach image, file, and location
- [ ] Voice recording and playback

## E. Profiles and contacts
- [ ] Own and other-user profiles
- [ ] Avatar upload and photo viewer
- [ ] Edit profile fields
- [ ] Add/remove saved contact using texra_contacts
- [ ] Contacts screen and search
- [ ] Profile music and media sections

## F. Privacy and presence
- [ ] Online presence and last-seen
- [ ] Block/unblock users
- [ ] Privacy settings

## G. Reports and moderation
- [ ] User/group/channel reporting
- [ ] Owner admin overview and moderation screens
- [ ] All owner-only operations remain server-authorized; no service-role key in app

## H. Appearance and utilities
- [ ] Dark, light, and system theme
- [ ] Motion preference and wallpaper themes
- [x] RTL Persian native shell
- [ ] Import selected user-provided launcher/splash emblem asset

## Migration principles
- Existing production web client remains unchanged.
- Android uses the same Supabase backend and user identities.
- Preserve database RLS and server authorization; never embed service-role credentials.
- No fake buttons or placeholder flows marked as complete.
- Every checklist item must have an implementation and Android test before being marked complete.

## Current migration status
- [x] Dedicated branch texra-android-native
- [x] Gradle / Kotlin / Jetpack Compose project skeleton
- [x] GitHub Actions APK build workflow
- [ ] First successful CI APK build
- [ ] Full auth callback verification
