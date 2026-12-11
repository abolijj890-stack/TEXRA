package com.texra.messenger

import android.content.Context
import androidx.room3.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import de.connect2x.sqlitenity.encrypted.driver.EncryptedSQLiteDriver
import de.connect2x.sqlitenity.encrypted.driver.EncryptionKey
import de.connect2x.trixnity.client.store.repository.room.TrixnityRoomDatabase
import java.io.File
import java.security.SecureRandom
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class TexraMatrixRoomDatabaseTest {
    @Test
    fun encryptedDatabaseReopensWithSameKeyAndRejectsWrongKey() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val databaseName = "texra-matrix-encryption-test.db"
        val databaseFile = File(context.noBackupFilesDir, databaseName)

        deleteDatabaseFiles(databaseFile)

        val firstOpen = createTexraMatrixRoomDatabaseBuilder(context, databaseName).build()
        try {
            // A DAO query forces Room to open the encrypted database and create its schema.
            firstOpen.account().get(1L)
        } finally {
            firstOpen.close()
        }

        val secondOpen = createTexraMatrixRoomDatabaseBuilder(context, databaseName).build()
        try {
            // Reopening with the persisted Keystore-wrapped key must succeed.
            secondOpen.account().get(1L)
        } finally {
            secondOpen.close()
        }

        val wrongRawKey = ByteArray(32).also(SecureRandom()::nextBytes)
        val wrongKeyDatabase = Room.databaseBuilder<TrixnityRoomDatabase>(
            context = context,
            name = databaseFile.absolutePath
        ).setDriver(EncryptedSQLiteDriver(EncryptionKey(wrongRawKey))).build()

        var rejectedWrongKey = false
        try {
            wrongKeyDatabase.account().get(1L)
        } catch (_: Exception) {
            rejectedWrongKey = true
        } finally {
            wrongKeyDatabase.close()
            wrongRawKey.fill(0)
        }

        assertTrue(
            "An encrypted Matrix database must not open with an unrelated key",
            rejectedWrongKey
        )
        deleteDatabaseFiles(databaseFile)
    }

    private fun deleteDatabaseFiles(databaseFile: File) {
        databaseFile.delete()
        File(databaseFile.path + "-wal").delete()
        File(databaseFile.path + "-shm").delete()
    }
}
