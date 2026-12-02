package com.texra.messenger

import android.content.Context
import android.os.Process

object TexraCrashReporter {
    private const val FILE_NAME = "texra-startup-crash.txt"

    fun install(context: Context) {
        val appContext = context.applicationContext
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            save(appContext, thread, error)
            if (previous != null) {
                previous.uncaughtException(thread, error)
            } else {
                Process.killProcess(Process.myPid())
                kotlin.system.exitProcess(10)
            }
        }
    }

    fun save(context: Context, thread: Thread, error: Throwable) {
        runCatching {
            context.openFileOutput(FILE_NAME, Context.MODE_PRIVATE).bufferedWriter().use { writer ->
                writer.write("TEXRA STARTUP CRASH REPORT\n")
                writer.write("Thread: ${thread.name}\n")
                writer.write("Android: ${android.os.Build.VERSION.RELEASE} (SDK ${android.os.Build.VERSION.SDK_INT})\n")
                writer.write("Device: ${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}\n\n")
                writer.write(error.stackTraceToString())
            }
        }
    }

    fun read(context: Context): String? =
        runCatching { context.openFileInput(FILE_NAME).bufferedReader().use { it.readText() } }.getOrNull()

    fun clear(context: Context) {
        runCatching { context.deleteFile(FILE_NAME) }
    }
}
