package com.texra.messenger

import android.content.Context
import de.connect2x.trixnity.client.CryptoDriverModule
import de.connect2x.trixnity.client.MatrixClient
import de.connect2x.trixnity.client.MediaStoreModule
import de.connect2x.trixnity.client.RepositoriesModule
import de.connect2x.trixnity.client.create
import de.connect2x.trixnity.client.cryptodriver.vodozemac.vodozemac
import de.connect2x.trixnity.client.media.inMemory
import de.connect2x.trixnity.clientserverapi.client.MatrixClientAuthProviderData
import de.connect2x.trixnity.clientserverapi.client.classic
import io.ktor.http.Url
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Real Matrix transport for the native TEXRA app.
 *
 * It deliberately does not perform registration or obtain credentials.
 * A trusted TEXRA provisioning endpoint must issue the session credentials
 * after validating the signed-in Supabase session.
 */
class TrixnityTexraMatrixGateway(
    context: Context,
) : TexraMatrixGateway {
    private val appContext = context.applicationContext
    private val mutex = Mutex()
    private val mutableConnectionState =
        MutableStateFlow<TexraMatrixConnectionState>(TexraMatrixConnectionState.NotConfigured)

    private var matrixClient: MatrixClient? = null

    override val connectionState: StateFlow<TexraMatrixConnectionState> =
        mutableConnectionState

    override suspend fun connect(credentials: TexraMatrixSessionCredentials) {
        mutex.withLock {
            val homeserver = validateTexraHomeserverUrl(credentials.homeserverUrl)
            if (homeserver == null) {
                mutableConnectionState.value =
                    TexraMatrixConnectionState.Failed(SafeFailure.INVALID_SERVER)
                return
            }
            if (credentials.matrixUserId.isBlank() || credentials.accessToken.isBlank()) {
                mutableConnectionState.value =
                    TexraMatrixConnectionState.Failed(SafeFailure.INVALID_SESSION)
                return
            }

            closeCurrentClient()
            mutableConnectionState.value = TexraMatrixConnectionState.Connecting

            try {
                val repositories: RepositoriesModule =
                    createTexraEncryptedMatrixRepositoriesModule(appContext)

                val createdClient = MatrixClient.create(
                    repositoriesModule = repositories,
                    // Media stays in memory until a separately encrypted media cache is designed.
                    mediaStoreModule = MediaStoreModule.inMemory(),
                    cryptoDriverModule = CryptoDriverModule.vodozemac(),
                    authProviderData = MatrixClientAuthProviderData.classic(
                        baseUrl = Url(homeserver),
                        accessToken = credentials.accessToken,
                    ),
                ).getOrThrow()

                val actualUserId = createdClient.userId.toString()
                if (actualUserId != credentials.matrixUserId) {
                    createdClient.closeSuspending()
                    mutableConnectionState.value =
                        TexraMatrixConnectionState.Failed(SafeFailure.INVALID_SESSION)
                    return
                }

                matrixClient = createdClient
                mutableConnectionState.value =
                    TexraMatrixConnectionState.Connected(actualUserId)

                createdClient.startSync()
                mutableConnectionState.value = TexraMatrixConnectionState.Syncing
            } catch (cancelled: CancellationException) {
                closeCurrentClient()
                mutableConnectionState.value = TexraMatrixConnectionState.NotConfigured
                throw cancelled
            } catch (failure: Throwable) {
                closeCurrentClient()
                mutableConnectionState.value =
                    TexraMatrixConnectionState.Failed(classifyFailure(failure))
            }
        }
    }

    override suspend fun disconnect() {
        mutex.withLock {
            closeCurrentClient()
            mutableConnectionState.value = TexraMatrixConnectionState.NotConfigured
        }
    }

    private suspend fun closeCurrentClient() {
        val oldClient = matrixClient
        matrixClient = null
        if (oldClient != null) {
            runCatching { oldClient.closeSuspending() }
        }
    }

    private fun classifyFailure(failure: Throwable): SafeFailure =
        when (failure) {
            is IOException -> SafeFailure.NETWORK_UNAVAILABLE
            else -> {
                val typeName = failure::class.simpleName.orEmpty()
                if (typeName.contains("MatrixServer", ignoreCase = true)) {
                    SafeFailure.SERVER_REJECTED
                } else {
                    SafeFailure.UNKNOWN
                }
            }
        }
}
