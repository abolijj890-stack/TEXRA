package com.texra.messenger

import android.content.Context
import android.util.AtomicFile
import android.util.Base64
import de.connect2x.sqlitenity.encrypted.driver.EncryptedSQLiteDriver
import de.connect2x.sqlitenity.encrypted.driver.EncryptionKey
import java.io.File
import java.io.FileNotFoundException
import java.io.FileOutputStream
import java.security.SecureRandom

/**
 * Creates the encryption key used by Trixnity's SQLitenity-backed Room database.
 *
 * The 32-byte database key is wrapped by the non-exportable Android Keystore
 * key in [TexraSecureStorage]. Only the wrapped value is written to app storage.
 * The wrapped value and database are kept under noBackupFilesDir so Android
 * backup/restore cannot separate the encrypted database from its Keystore key.
 */
object TexraMatrixDatabaseKeyStore {
    private const val KEY_FILE_NAME = "texra-matrix-db-key-v1.enc"
    private const val DATABASE_KEY_BYTES = 32

    @Synchronized
    fun createEncryptedDriver(context: Context): EncryptedSQLiteDriver {
        val databaseKey = loadOrCreateKey(context.applicationContext)
        return EncryptedSQLiteDriver(databaseKey)
    }

    @Synchronized
    private fun loadOrCreateKey(context: Context): EncryptionKey {
        val keyFile = File(context.noBackupFilesDir, KEY_FILE_NAME)
        val atomicFile = AtomicFile(keyFile)

        val wrappedKey = try {
            atomicFile.openRead().bufferedReader(Charsets.UTF_8).use { it.readText() }
        } catch (_: FileNotFoundException) {
            createAndPersistWrappedKey(atomicFile)
        }

        val rawKey = Base64.decode(
            TexraSecureStorage.decrypt(wrappedKey),
            Base64.NO_WRAP
        )

        try {
            require(rawKey.size == DATABASE_KEY_BYTES) {
                "Invalid TEXRA Matrix database key size"
            }
            // SQLitenity converts this 32-byte value to its raw SQLCipher key form.
            return EncryptionKey(rawKey)
        } finally {
            rawKey.fill(0)
        }
    }

    private fun createAndPersistWrappedKey(atomicFile: AtomicFile): String {
        val rawKey = ByteArray(DATABASE_KEY_BYTES)
        SecureRandom().nextBytes(rawKey)

        try {
            val encodedRawKey = Base64.encodeToString(rawKey, Base64.NO_WRAP)
            val wrappedKey = TexraSecureStorage.encrypt(encodedRawKey)
            val output: FileOutputStream = atomicFile.startWrite()

            try {
                output.write(wrappedKey.toByteArray(Charsets.UTF_8))
                output.flush()
                atomicFile.finishWrite(output)
            } catch (error: Throwable) {
                atomicFile.failWrite(output)
                throw error
            }

            return wrappedKey
        } finally {
            rawKey.fill(0)
        }
    }
}

/** Build the encrypted SQLite driver to pass into Trixnity's Room builder. */
fun createTexraEncryptedMatrixDriver(context: Context): EncryptedSQLiteDriver =
    TexraMatrixDatabaseKeyStore.createEncryptedDriver(context)
