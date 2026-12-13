# TEXRA Matrix Homeserver Deployment Plan

Status: preparation only. This document does not deploy a server or change the live TEXRA website, Supabase project, or existing chat service.

## Target architecture

- Client: TEXRA's own Android UI and Trixnity SDK.
- Homeserver: self-hosted Matrix Synapse on a dedicated VPS.
- Database: PostgreSQL for Synapse; do not use SQLite for a production homeserver.
- Public endpoint: a dedicated hostname such as matrix.example.com, served only over HTTPS. This hostname is an example, not a configured domain.
- Identity and product data: existing Supabase Auth and TEXRA profile/admin data remain authoritative.
- Provisioning: a server-side service validates the user's Supabase access token and creates or retrieves that user's Matrix account. The Android app must never receive Synapse admin credentials.

## Before deployment

The owner must choose and obtain:
1. A domain name and DNS provider with control of its records.
2. A VPS provider and region. Start with a private test environment; choose production capacity only after measuring actual usage.
3. A supported Linux distribution and maintained Docker Engine plus Compose installation.
4. Persistent encrypted storage and a tested backup destination.

Do not put real passwords, access tokens, signing keys, or environment files in this repository.

## Initial private test-server policy

- Disable public registration.
- Disable federation unless there is a specific, reviewed need for it.
- Expose Synapse only through a reverse proxy with valid TLS.
- Restrict administrative endpoints and credentials to server-side processes.
- Use separate test accounts and a non-production Supabase environment where possible.
- Apply firewall rules so only required web ports are public; keep PostgreSQL private to the server's internal network.
- Set upload size limits and rate limits appropriate for a small test.
- Keep server time synchronized and monitor disk space, service health, and certificate expiry.

These controls are a starting point, not a substitute for reviewing current Synapse security and deployment documentation before going live.

## Required services

1. Synapse — Matrix homeserver.
2. PostgreSQL — persistent Synapse database, reachable only on a private container network.
3. HTTPS reverse proxy — terminates TLS and forwards Matrix client API traffic to Synapse.
4. TEXRA provisioning API — validates Supabase JWTs, maps the verified Supabase user UUID to one stable Matrix user ID, and performs admin operations server-side.
5. Backups and monitoring — encrypted backups, restore drills, health checks, and log review.

Do not expose PostgreSQL to the public internet. Do not put Synapse admin credentials, Supabase service-role keys, or signing secrets in Android resources, BuildConfig, GitHub Actions artifacts, or client-side JavaScript.

## Identity provisioning contract

The future provisioning endpoint should:
1. Accept the Supabase access token over HTTPS.
2. Verify the token with Supabase; derive the user UUID from verified claims, never from a request-body user ID.
3. Enforce authorization, rate limits, and audit logging.
4. Return the existing Matrix account mapping if one already exists; otherwise create exactly one account and persist the mapping.
5. Return only that user's Matrix login/session material over the authenticated TLS connection.
6. Support account disablement, token/session revocation, and deletion policy.

Never reuse the Supabase password as a Matrix password. Never ship a Synapse admin token or Supabase service-role key to the app.

## Website and data compatibility gate

The current TEXRA website uses Supabase-backed conversations. It will not automatically see messages stored in Matrix.

Before enabling Matrix for real users, choose and test one of these approaches:
- Build a Matrix-capable web client for the TEXRA website; or
- Design and operate a carefully scoped bridge/migration with explicit consistency, authorization, deletion, and encryption behavior.

Until that decision is implemented and tested, keep the current Supabase chat active and do not silently switch Android or web clients to separate message histories.

## Go-live checklist

- [ ] Domain and DNS selected; TLS verified.
- [ ] Synapse deployed with PostgreSQL on a private network.
- [ ] Public registration disabled; federation policy explicitly chosen.
- [ ] Firewall, rate limits, upload limits, and admin access reviewed.
- [ ] Encrypted backups created and a restore test completed.
- [ ] Provisioning API validates Supabase JWTs and is idempotent.
- [ ] No server secrets appear in the repository, APK, or browser client.
- [ ] Test accounts can log in, sync, exchange messages, and recover sessions.
- [ ] End-to-end encryption, device verification/recovery, media, offline sync, and revocation tested.
- [ ] Website compatibility/bridge decision implemented and tested.
- [ ] Rollback plan verified; existing Supabase chat remains available until sign-off.

## Current state

The Android branch contains Trixnity integration groundwork and an encrypted local Matrix database test. There is currently no deployed TEXRA Synapse homeserver, no production account-provisioning endpoint, and no Matrix cutover. This plan is documentation only.
