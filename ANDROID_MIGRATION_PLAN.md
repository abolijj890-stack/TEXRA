# TEXRA Android Native Migration

## Goal
Build a native Android application that reproduces the existing TEXRA website's screens, behavior, and feature set as closely as possible, without replacing or breaking the current website.

## Source of truth
- Existing web client: `index.html`, `app.js`, `style.css`, `glass.css`, `telegram-ui.css`
- Existing backend: Supabase project already used by the web client.
- Keep the existing web app and its deployment untouched during native development.

## Confirmed existing areas to preserve
- Authentication and account session handling.
- Main navigation and conversation list.
- Private conversations, groups, and channels.
- Message rendering, realtime updates, replies, and message actions.
- File/media attachments and message composer.
- User profiles and profile actions.
- Contacts, including cloud-synced saved contacts.
- Search, conversation filters, and public channel discovery.
- Light, dark, and system theme preferences.
- Privacy/presence and last-seen display.
- Blocking and unblocking users.
- Reporting users, groups, and channels.
- Owner administration: overview, users, conversations, reports, audit/history, target inspection, moderation, and settings.
- Existing Supabase-backed data and authorization rules.

## Native implementation direction
- Kotlin + Jetpack Compose.
- Keep the current Supabase project and database as the backend.
- Reimplement screens and interactions natively; do not embed the website as a WebView as the final solution.
- Preserve existing authorization and RLS. Never place service-role credentials in the Android app.
- Keep native source code, Gradle configuration, and build workflow in this branch so future features and fixes remain editable.

## Migration rules
1. Do not delete or alter the production website as part of the Android migration.
2. Do not claim a feature is migrated until it is implemented and tested on Android.
3. Track every existing web feature against a native implementation and test.
4. Build and validate incrementally; do not ship a partial APK as a complete replacement.
5. Keep account identity and backend data compatible with the existing TEXRA service.

## Branding asset approved
- User supplied the official TEXRA MESSENGER logo artwork: a square, blue-neon space-themed emblem.
- Use this artwork as the visual source for the Android launcher icon and app splash screen.
- Preserve the supplied logo artwork; prepare Android-specific adaptive-icon crops and splash sizing from the same source without redesigning the mark.

## Initial status
- Migration branch created from `main`: `texra-android-native`.
- Initial inspection confirms the current repository client is a web app. No existing Gradle/Android project was found in the initial code search.
- Detailed screen-by-screen and behavior inventory is still in progress.
