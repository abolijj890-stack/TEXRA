package com.texra.messenger

import android.content.Context
import androidx.room3.Room
import androidx.room3.RoomDatabase
import de.connect2x.trixnity.client.RepositoriesModule
import de.connect2x.trixnity.client.store.repository.room.TrixnityRoomDatabase
import de.connect2x.trixnity.client.store.repository.room.room
import java.io.File

/**
 * Creates the persistent Trixnity Room builder with SQLitenity encryption.
 *
 * Keep the database beside its Keystore-wrapped key in noBackupFilesDir:
 * Android must not restore the encrypted database without its Keystore key.
 * Pass the returned builder to RepositoriesModule.room(...) when creating
 * the MatrixClient. Do not create a Matrix session until runtime open/reopen
 * and key-loss behavior have been tested on a dedicated test installation.
 */
fun createTexraMatrixRoomDatabaseBuilder(
    context: Context,
    databaseName: String = "texra-matrix.db"
): RoomDatabase.Builder<TrixnityRoomDatabase> {
    require(databaseName.isNotBlank() && File(databaseName).name == databaseName) {
        "Database name must be a simple file name"
    }
    val appContext = context.applicationContext
    val databaseFile = File(appContext.noBackupFilesDir, databaseName)

    return Room.databaseBuilder<TrixnityRoomDatabase>(
        context = appContext,
        name = databaseFile.absolutePath
    ).setDriver(createTexraEncryptedMatrixDriver(appContext))
}

/** Build Trixnity's repository module using TEXRA's encrypted on-disk Room database. */
fun createTexraEncryptedMatrixRepositoriesModule(context: Context) =
    RepositoriesModule.Companion.room(createTexraMatrixRoomDatabaseBuilder(context))
