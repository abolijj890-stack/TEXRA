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


## Website inventory — first structural pass (2026-12-11)

The production website was inspected read-only from `main`. No production files were changed.

### Top-level areas and screens found in the current HTML
- Authentication: email magic-link login.
- Main app shell: dashboard, chat list, search, unread/group/channel filters, stories, contacts, settings, and conversation view.
- Conversation tools: replies, message actions, attachments, voice recording controls, emoji/sticker/GIF surfaces, wallpaper, channel subscriber controls, and media viewer/gallery.
- Profiles: public profile, owner verification badge, profile editing, birth date, avatar/background, profile music, profile channel section, and profile media.
- Privacy and safety: last-seen visibility, read receipts, typing status, blocked-user list, reports, and unblock flow.
- Groups/channels: creation, channel profile, member/admin management, channel settings, invite/share, media, and leave/mute controls.
- Accounts: account manager and account switching.
- Owner console: overview, users, conversations, reports, verified users/channels, audit/history, and settings.
- Support center: ticket/report surfaces and support replies/status handling.

### Existing client behavior identified
- The current web client contains 177 named functions in `app.js`, including authentication/session restore, realtime presence and typing, conversation/message loading, pagination, read receipts, uploads, voice recording, story publishing/viewing, contacts, account switching, profile management, privacy settings, moderation, owner administration, and support tickets.
- The HTML currently exposes the above feature surfaces, but their complete data contracts, edge cases, and Android-specific behavior still need to be mapped before implementation.
- Existing Supabase project remains the backend source of truth. Native app must use the existing authenticated user session model and database policies; no service-role key may be embedded.

### Next audit tasks
1. Map each feature to the exact Supabase tables, RPCs, Storage buckets, and Edge Functions used by the web client.
2. Record platform-sensitive behavior (file picking, audio recording/playback, notifications, deep links, lifecycle/realtime recovery).
3. Convert the inventory into a native screen/feature checklist with implementation and test status.
4. Only then add the Android Gradle/Compose skeleton and implement one vertical slice at a time.


## Backend integration inventory — first code scan (2026-12-11)

The following names were found in the current web client source. This is a source-code inventory, not yet a complete schema or permission audit.

### Tables referenced by the client
`conversation_members`, `conversations`, `message_user_state`, `messages`, `texra_admin_reports`, `texra_admin_user_warnings`, `texra_admin_verified_channels`, `texra_admin_verified_users`, `texra_contacts`, `texra_message_reactions`, `texra_poll_votes`, `texra_polls`, `texra_profiles`, `texra_saved_messages`, `texra_stories`, `texra_story_views`, `texra_user_blocks`, `texra_user_presence`.

### RPC functions referenced by the client
`texra_create_conversation_v2`, `texra_delete_conversation`, `texra_delete_message`, `texra_edit_message`, `texra_get_chat_read_receipts_enabled`, `texra_get_own_privacy_settings`, `texra_join_by_invite`, `texra_join_public_channel`, `texra_join_public_group`, `texra_manage_conversation`, `texra_mark_conversation_read`, `texra_open_personal_conversation`, `texra_open_saved_conversation`, `texra_pin_message`, `texra_search_users`, `texra_unread_counts`.

### Storage and Edge Functions
- Storage buckets identified in the client and current project context: `texra-media`, `texra-private-media`, and `texra-voice`. The app must preserve which assets are public versus signed/private and must not store service-role credentials.
- Edge Functions invoked by the web client: `texra-owner-admin`, `texra-support-admin`, `texra-voice-play`.
- Story media and message attachments require private-object access/signing; public profile and group/channel imagery use the public media bucket; limited voice playback uses its dedicated controlled flow.

### Remaining backend audit
- Inspect exact columns, RPC argument/return shapes, Storage policies, and Edge Function request/response contracts before writing repositories or data models.
- Verify every native query is compatible with current RLS and authenticated-user behavior.
- Do not modify Supabase schema, policies, functions, or production website as part of this inventory pass.


## Architecture decision — Matrix messaging engine (2026-12-11)

The user approved Matrix as the messaging engine and a fully TEXRA-owned native interface. Matrix is not to dictate the app's visual design.

### Responsibilities
- Native UI: custom TEXRA design implemented in Kotlin + Jetpack Compose; do not ship the Element X UI as-is.
- Messaging transport/state: Matrix protocol, using a maintained Android-compatible Matrix SDK after a compatibility review (evaluate Matrix Rust SDK first).
- Matrix homeserver: Synapse (self-hosted or managed), to be provisioned and secured before production use.
- Supabase remains the source of truth for TEXRA account identity, profile data, owner/admin console, existing application settings, and other non-message product data.
- Do not embed Matrix server secrets or Supabase service-role credentials in the Android app.

### Migration and compatibility constraints
1. Do not alter the production website or its current Supabase messaging tables while building the native Matrix prototype.
2. Do not silently create unrelated Matrix identities or expose homeserver registration to the public. Define a secure account-linking/provisioning flow that maps each authenticated TEXRA user to one Matrix user.
3. Decide and document how messages will be shared between the existing Supabase-powered website and the Matrix-powered native app before enabling Matrix in production. Until a deliberate bridge or coordinated client migration exists, the two clients would otherwise have separate message histories and realtime conversations.
4. Keep TEXRA's branding, navigation, themes, chat bubbles, profile surfaces, owner badge, and product-specific controls independent of Matrix.
5. Prototype with test accounts and a non-production homeserver first. No production data migration, Supabase schema change, or website change without a separate explicit review.

### Next implementation sequence
1. Compare maintained Android Matrix SDK options and verify current Gradle/Kotlin/Android requirements.
2. Specify identity linking between Supabase Auth and Matrix accounts.
3. Define a safe test homeserver deployment and environment configuration.
4. Add a minimal native Compose shell with TEXRA theme tokens, then a Matrix login/sync/chat vertical slice using test accounts.
5. Test compatibility, offline/reconnect behavior, push notifications, attachments, and encryption before feature expansion.

### Current status
- Decision recorded; this is architecture documentation only.
- No Android source, production website, Supabase schema, or production Matrix server has been changed or deployed by this decision.


## Matrix Android SDK evaluation — first pass (2026-12-11)

Official Matrix ecosystem documentation lists both Trixnity and matrix-rust-sdk as Stable client SDKs.

### Trixnity
- Kotlin Multiplatform SDK; official documentation states JVM (including Android), JS, Wasm, and Native targets for most modules.
- Official Matrix SDK directory lists Trixnity as Stable, Kotlin, Apache-2.0.
- Documentation exposes a high-level client module and separate crypto modules, including Olm/ Megolm-related implementations (libolm and vodozemac wrappers).
- Strong first candidate for a native Kotlin + Jetpack Compose app because the app can remain Kotlin end-to-end.
- Official references: https://matrix.org/ecosystem/sdks/ and https://trixnity.connect2x.de/docs/

### Matrix Rust SDK / Element X Android
- Official Matrix SDK directory lists matrix-rust-sdk as Stable and Apache-2.0.
- Element X Android uses the Rust SDK through an FFI layer and Jetpack Compose; its README describes the FFI integration as experimental and subject to change.
- Element X documents Android minimum SDK 24 (Android 7.0+).
- Reuse of the SDK is distinct from copying Element X application code/UI. Element X repository is AGPL-3.0; review licenses carefully before copying any application source.
- Official references: https://matrix.org/ecosystem/sdks/ , https://github.com/matrix-org/matrix-rust-sdk , https://github.com/element-hq/element-x-android

### Provisional decision
- Prototype Trixnity first for the custom Kotlin/Compose TEXRA client.
- Do not lock the production SDK choice until the prototype verifies Android build compatibility, login/session persistence, sync, room timeline, media upload/download, E2EE device verification/recovery, and offline/reconnect behavior.
- Keep Matrix Rust SDK as a fallback candidate if Trixnity has a blocker in any required capability.
- This is an evaluation only: no SDK dependency or Android source code has been added yet.


## Android project — Matrix dependency wiring (2026-12-11)

- Existing native Android app module was inspected before editing. Its Supabase Auth, PostgREST, Realtime, Storage, Compose UI, login flow, deep-link callback, and current package/application IDs were preserved.
- Added Trixnity 5.12.0 dependencies to the existing app/build.gradle.kts: trixnity-client-jvm, trixnity-client-repository-room, and trixnity-client-cryptodriver-vodozemac-jvm.
- The existing TEXRA UI and Supabase authentication code were not replaced.
- Verification performed: fetched the updated Gradle file from the branch and confirmed all three dependency declarations are present.
- Not yet verified: Gradle dependency resolution, Android compilation, runtime Matrix login, or Matrix sync. A build environment/test homeserver is still required.
- No production Supabase tables, policies, Edge Functions, or website files were changed.


## Matrix SDK wiring correction and CI setup (2026-12-11)

- Checked the current official Trixnity documentation and corrected the earlier provisional dependency declarations to the documented module names.
- The Android app now imports the Trixnity 5.12.0 BOM and the client, Room repository, Okio media store, and Vodozemac crypto-driver modules.
- Added `.github/workflows/texra-android-ci.yml` to build the debug APK on pushes to this branch and upload the APK as a short-lived workflow artifact.
- The workflow file and Gradle declarations were fetched back from GitHub and verified. The GitHub workflow-run lookup returned no run for the checked commit, so compilation and dependency resolution are NOT yet confirmed.
- Official Trixnity docs state that the Room repository stores secrets and should be encrypted. Do not implement persistent Matrix login/session storage until a secure Android Keystore-backed database key and encrypted Room driver are in place.
- Next: verify CI build, then implement a test-only Matrix client lifecycle using a dedicated test homeserver/account. No production Matrix homeserver, user mapping, or Supabase migration has been configured.
- No production website or Supabase data/schema/policies/functions were changed.


## Android local encryption groundwork (2026-12-11)

- Added `TexraSecureStorage.kt` on `texra-android-native`.
- It creates a non-exportable AES-256 key in Android Keystore and provides AES/GCM/NoPadding string encryption/decryption. Each encryption uses a fresh randomized 96-bit IV; the stored Base64 payload is IV followed by authenticated ciphertext.
- The new file was fetched back from GitHub and verified after commit.
- This is a cryptographic primitive only. It is not yet wired to Trixnity's Room repository, Supabase sessions, preferences, or any production data.
- Do not claim the Matrix database is encrypted yet. Next implementation task is to verify the exact Trixnity Room repository customization/encryption extension points and build an encrypted database layer before persisting Matrix credentials or crypto state.
- Build status remains unverified until the branch CI workflow completes successfully. No production homeserver exists/configured, and no production website or Supabase resources were changed.

## Trixnity encrypted Room integration — source verification (2026-12-11)

- Inspected the exact upstream Trixnity tag matching the app's pinned version, `v5.12.0`.
- Confirmed the Room repository accepts a caller-supplied `RoomDatabase.Builder<TrixnityRoomDatabase>`; its factory passes that builder into the database lifecycle. This gives TEXRA a supported place to configure a custom SQLite driver before creating the Matrix client.
- Confirmed Trixnity's own Room repository tests configure the builder with `setDriver(EncryptedSQLiteDriver(EncryptionKey.None))` from `de.connect2x.sqlitenity:sqlitenity-encrypted-driver:0.0.8`. This verifies the encrypted-driver integration point against the same Trixnity version. The test's `EncryptionKey.None` is test configuration only and must never be copied into production.
- Trixnity 5.12.0 uses Room 3 (`androidx.room3`) and its SQLiteDriver API. The old Room 2 `SupportOpenHelperFactory` integration is not the correct extension point for this module.
- Not yet implemented: adding the encrypted-driver dependency to the TEXRA app, deriving/protecting a real database key with Android Keystore, creating the on-disk database builder, or wiring it into MatrixClient. The existing `TexraSecureStorage` AES/GCM primitive is not yet a database-key provider.
- Next: inspect SQLitenity 0.0.8's exact `EncryptionKey` and Android driver API, then implement a production key lifecycle and database factory. Do not persist Matrix credentials or crypto state until this is implemented and tested.
- No production homeserver, website, or Supabase resources were changed.

## Matrix Room encryption key groundwork (2026-12-11)

- Added the SQLitenity encrypted SQLite driver dependency at version 0.0.8 to the native app module.
- Added `TexraMatrixDatabaseKeyStore.kt`. It generates a random 32-byte database key, wraps it with the Android Keystore AES-GCM key through `TexraSecureStorage`, and stores only the wrapped value in `noBackupFilesDir` using `AtomicFile`.
- Added byte-array encrypt/decrypt methods to `TexraSecureStorage` so the raw database key does not need to be converted into an immutable plaintext String for storage.
- The key store exposes `createTexraEncryptedMatrixDriver(context)`, which constructs SQLitenity's `EncryptedSQLiteDriver` with the recovered raw key. The raw byte array is cleared after conversion to SQLitenity's `EncryptionKey` value.
- Verified against the exact Trixnity `v5.12.0` Room test source: it imports the same SQLitenity driver and key types and passes the driver through Room's `setDriver(...)` hook.
- Important: the Matrix Room database itself is NOT yet created or connected to this driver. When that is wired, its database file must also live in `noBackupFilesDir`; otherwise backup/restore could separate the database from its Keystore-protected key.
- Existing key material is never silently replaced if decryption fails. A missing key file creates a new key; an existing but unreadable/corrupt key fails closed.
- Not yet verified: Gradle resolution, Android compilation, encrypted database open/reopen, wrong-key rejection, or runtime Matrix sync. GitHub Actions has not reported a run for the checked commit yet.
- No production homeserver, website, or Supabase resources were changed.

## Android CI setup correction (2026-12-11)

- The first CI attempt after adding the encrypted Matrix key provider stopped before Gradle compilation, during Android SDK setup.
- Job logs identified the cause: `android-actions/setup-android@v3` attempted to install Google's removed `tools` SDK package, producing `Failed to find package 'tools'`.
- Updated the workflow to `android-actions/setup-android@v4`, whose current setup no longer requests that removed package by default.
- The next workflow run must still complete the Android SDK install and Gradle build before dependency resolution or Kotlin compilation can be considered verified.

## First successful Android CI build with encrypted Matrix driver (2026-12-11)

- After upgrading `android-actions/setup-android` to v4, the workflow completed successfully.
- GitHub Actions run: https://github.com/abolijj890-stack/TEXRA/actions/runs/48854075368
- Confirmed `:app:assembleDebug` completed with `BUILD SUCCESSFUL`; the workflow uploaded the `texra-android-debug` artifact.
- This verifies Gradle dependency resolution and Android compilation for the current branch, including Trixnity 5.12.0, SQLitenity encrypted driver 0.0.8, and the Keystore-backed key-store source.
- It does NOT verify runtime database creation/open/reopen, encryption behavior on a physical phone, Matrix login/sync, or homeserver connectivity. No Matrix homeserver is configured yet.
- The artifact is a debug/test build (the existing debug application ID suffix remains `.launchtest`), not a release APK for distribution.


## Encrypted Matrix Room database wiring and test (2026-12-11)

- Added `TexraMatrixRoomDatabase.kt`: the Trixnity Room database file is placed under Android `noBackupFilesDir`, beside the Keystore-wrapped database key, and receives SQLitenity's encrypted SQLite driver.
- Added `createTexraEncryptedMatrixRepositoriesModule(context)` as the repository-module factory to pass into Trixnity `MatrixClient.create(...)`.
- Confirmed the exact Trixnity 5.12.0 database API exposes `account(): AccountDao`, and the Room database builder supports the `setDriver(...)` extension point used by the factory.
- Added an Android instrumentation test that forces database creation, closes and reopens it with the same Keystore-protected key, and verifies that a separately generated wrong key cannot open the same database.
- Added Android test runner dependencies and configured GitHub Actions to run `:app:connectedDebugAndroidTest` on an Android emulator after building the debug APK.
- The test is committed but its latest workflow execution has not yet been confirmed. Do not treat encryption as runtime-verified until the emulator test passes.
- Test database uses a separate filename and is removed after the test. No production Matrix account, website, Supabase data, or user messages are involved.
- Matrix homeserver and account provisioning remain unconfigured. The repository factory is ready to be supplied to a future MatrixClient, but no persistent Matrix session is being created yet.


## Supabase-to-Matrix identity provisioning design (planning only)

The Android app must not create unrelated Matrix accounts or contain Synapse administrator credentials.

Proposed flow once a private homeserver exists:

1. The user signs in to TEXRA through the existing Supabase Auth flow.
2. The Android app calls a server-side provisioning endpoint with the Supabase access token.
3. The endpoint validates the JWT and derives the owner exclusively from the verified Supabase `auth.uid()`; it must not trust a client-supplied Supabase user ID.
4. The server maintains a one-to-one mapping from Supabase user UUID to a stable Matrix user ID. Repeated requests return the existing mapping rather than creating duplicate Matrix accounts.
5. Only the server holds the Synapse administrator credential and performs account provisioning through the homeserver admin API.
6. The endpoint returns only the Matrix connection details and the user's own Matrix authentication data needed by Trixnity. The app stores Matrix session/repository secrets only in the encrypted Room database protected by Android Keystore.
7. Provisioning must be rate-limited, auditable, and idempotent. Account deletion/deactivation and token revocation need an explicit lifecycle before production.

Security boundaries:
- Never ship Synapse admin tokens, service-role keys, or server secrets in the APK.
- Never accept a client-selected Matrix user ID as proof of ownership.
- Do not reuse the user's Supabase password as a Matrix password.
- Keep Supabase as the source of truth for TEXRA identity, profile, verification, and admin privileges.
- Matrix handles messaging only. Sharing message history with the existing website requires a separately designed Matrix web client or bridge/migration; the current Supabase website does not automatically sync Matrix messages.

Status: design only. No Supabase schema, Edge Function, homeserver, or production account has been created or modified. A homeserver URL and deployment plan are still needed before implementing provisioning.
