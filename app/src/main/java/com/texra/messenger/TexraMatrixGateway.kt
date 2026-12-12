package com.texra.messenger

import kotlinx.coroutines.flow.StateFlow

/**
 * Boundary between TEXRA's Compose UI and the Matrix transport.
 *
 * The current Supabase chat implementation remains authoritative until a
 * deliberate migration/bridge is deployed. No Matrix client is created by
 * this contract, and no credentials are stored here.
 */
sealed interface TexraMatrixConnectionState {
    data object NotConfigured : TexraMatrixConnectionState
    data object Connecting : TexraMatrixConnectionState
    data class Connected(val matrixUserId: String) : TexraMatrixConnectionState
    data object Syncing : TexraMatrixConnectionState
    data class Failed(val reason: SafeFailure) : TexraMatrixConnectionState
}

/** A deliberately small, non-sensitive failure category suitable for UI. */
enum class SafeFailure {
    INVALID_SERVER,
    INVALID_SESSION,
    NETWORK_UNAVAILABLE,
    SERVER_REJECTED,
    STORAGE_UNAVAILABLE,
    UNKNOWN
}

/**
 * Credentials must be issued by TEXRA's trusted provisioning service after
 * validating the current Supabase JWT. Never construct these from a user ID
 * or password supplied by the Android client.
 */
data class TexraMatrixSessionCredentials internal constructor(
    val homeserverUrl: String,
    val matrixUserId: String,
    val accessToken: String
)

/**
 * Transport contract for a future Trixnity-backed implementation.
 *
 * Implementations must persist Trixnity repositories using TEXRA's encrypted
 * Room database, avoid logging access tokens, and close the client on logout.
 */
interface TexraMatrixGateway {
    val connectionState: StateFlow<TexraMatrixConnectionState>

    suspend fun connect(credentials: TexraMatrixSessionCredentials)

    suspend fun disconnect()
}

/**
 * Validate a homeserver URL before passing it to a Matrix SDK.
 * Production endpoints must use HTTPS. HTTP is allowed only for local
 * development hosts and is not enabled as a production fallback.
 */
internal fun validateTexraHomeserverUrl(rawUrl: String): String? {
    val value = rawUrl.trim()
    val uri = runCatching { java.net.URI(value) }.getOrNull() ?: return null
    val scheme = uri.scheme?.lowercase() ?: return null
    val host = uri.host?.lowercase() ?: return null
    if (uri.userInfo != null || uri.query != null || uri.fragment != null) return null

    val isLocalDevelopmentHost =
        host == "localhost" || host == "127.0.0.1" || host == "::1"

    if (scheme != "https" && !(scheme == "http" && isLocalDevelopmentHost)) {
        return null
    }
    if (scheme == "https" && host.isBlank()) return null
    return uri.toASCIIString().trimEnd('/')
}
