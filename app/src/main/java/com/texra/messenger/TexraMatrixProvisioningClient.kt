package com.texra.messenger

import io.ktor.client.HttpClient
import io.ktor.client.engine.android.Android
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.statement.bodyAsText
import io.ktor.client.statement.status
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Requests a per-user Matrix session from TEXRA's trusted Supabase Edge Function.
 *
 * The function must validate the Supabase JWT and derive the user UUID from
 * that JWT. It must never accept a client-supplied Supabase user ID and must
 * keep the homeserver admin credential exclusively on the server.
 *
 * This client is intentionally not wired into the chat UI yet: no provisioning
 * function or Matrix homeserver has been deployed. Existing Supabase messaging
 * remains the active source of truth until the full migration is tested.
 */
class TexraMatrixProvisioningClient(
    private val supabaseUrl: String = TexraSupabase.URL,
    private val publishableKey: String = TexraSupabase.PUBLISHABLE_KEY,
) {
    suspend fun requestSession(supabaseAccessToken: String): TexraMatrixSessionCredentials {
        require(supabaseAccessToken.isNotBlank()) { "A signed-in Supabase session is required." }

        val client = HttpClient(Android)
        try {
            val response = client.get("${supabaseUrl.trimEnd('/')}/functions/v1/matrix-session") {
                header(HttpHeaders.Authorization, "Bearer $supabaseAccessToken")
                header("apikey", publishableKey)
                header(HttpHeaders.Accept, "application/json")
            }

            if (response.status != HttpStatusCode.OK) {
                throw when (response.status) {
                    HttpStatusCode.Unauthorized, HttpStatusCode.Forbidden ->
                        MatrixProvisioningException(SafeFailure.INVALID_SESSION)
                    HttpStatusCode.ServiceUnavailable, HttpStatusCode.BadGateway,
                    HttpStatusCode.GatewayTimeout ->
                        MatrixProvisioningException(SafeFailure.SERVER_REJECTED)
                    else -> MatrixProvisioningException(SafeFailure.UNKNOWN)
                }
            }

            val payload = runCatching {
                Json.parseToJsonElement(response.bodyAsText()).jsonObject
            }.getOrElse {
                throw MatrixProvisioningException(SafeFailure.UNKNOWN)
            }

            val homeserver = payload["homeserverUrl"]?.jsonPrimitive?.content
                ?: throw MatrixProvisioningException(SafeFailure.INVALID_SESSION)
            val matrixUserId = payload["matrixUserId"]?.jsonPrimitive?.content
                ?: throw MatrixProvisioningException(SafeFailure.INVALID_SESSION)
            val accessToken = payload["accessToken"]?.jsonPrimitive?.content
                ?: throw MatrixProvisioningException(SafeFailure.INVALID_SESSION)

            if (validateTexraHomeserverUrl(homeserver) == null ||
                matrixUserId.isBlank() || accessToken.isBlank()
            ) {
                throw MatrixProvisioningException(SafeFailure.INVALID_SESSION)
            }

            return TexraMatrixSessionCredentials(
                homeserverUrl = homeserver,
                matrixUserId = matrixUserId,
                accessToken = accessToken
            )
        } catch (failure: MatrixProvisioningException) {
            throw failure
        } catch (failure: Exception) {
            throw MatrixProvisioningException(SafeFailure.NETWORK_UNAVAILABLE)
        } finally {
            client.close()
        }
    }
}

class MatrixProvisioningException(
    val safeFailure: SafeFailure
) : Exception("Matrix session provisioning failed: $safeFailure")
