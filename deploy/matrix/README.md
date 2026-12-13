# TEXRA Matrix server — deployment preparation

**Status: template only. No server has been deployed and no live TEXRA service is changed.**

This folder is a starting point for a future Synapse + PostgreSQL deployment. It is not ready to run as-is and must not be exposed publicly.

## Important decisions before first startup

1. Have a parent/guardian manage any cloud account signup, identity checks, and payment details.
2. Obtain the permanent domain and choose the final Matrix `server_name` (for example, `matrix.your-domain.example`). Matrix user IDs include this value; changing it later is a migration, not a simple setting change.
3. Choose and pin a reviewed Synapse image version instead of relying on `latest` for production.
4. Generate Synapse's initial configuration only after the final server name is chosen.
5. Configure Synapse to use the PostgreSQL service below. Do not leave the generated SQLite database settings in place.
6. Review current Synapse documentation and security guidance before any public deployment.

## What this template does

- Runs PostgreSQL on a private Docker network with persistent storage.
- Runs Synapse on the same private network.
- Binds the Synapse client port to `127.0.0.1:8008` only. It is not directly reachable from the public internet.
- Does not publish PostgreSQL ports.
- Does not create users, enable public registration, enable federation, configure TLS, or connect the Android app.

## Prepare on the future server

1. Install a maintained Docker Engine and Docker Compose plugin.
2. Copy this folder to the server.
3. Create a private `.env` from `.env.example` and replace the placeholder with a long random database password. Never commit or share the real file.
4. Generate Synapse's initial config using the final server name and the official Synapse container instructions.
5. Edit `data/homeserver.yaml` to use PostgreSQL with host `postgres`, database/user `synapse`, and the password from the private `.env` file.
6. Explicitly keep public registration disabled and federation disabled for the initial TEXRA test.
7. Review listener settings so the client API listens on port 8008 inside the container.
8. Only after reviewing the config, start with `docker compose up -d` and inspect logs.

The initial config-generation command and PostgreSQL settings must follow the current official Synapse container documentation; do not copy credentials into this repository.

## Before connecting TEXRA

A public Matrix endpoint requires a domain, valid HTTPS reverse proxy, firewall review, backups, monitoring, and the server-side Supabase-JWT provisioning service described in [the deployment plan](../../docs/matrix/DEPLOYMENT_PLAN.md). The Android app must never contain a Synapse admin token or Supabase service-role key.

The current TEXRA website and Supabase chat remain unchanged. Do not switch real accounts or delete existing chat data until Android and web compatibility, account provisioning, encryption, media, recovery, and rollback have all been tested.

## Cleanup

The `.env` file and `data/` directory contain secrets or server state. Keep them out of Git. Back up PostgreSQL securely and test restoration before using real accounts.
