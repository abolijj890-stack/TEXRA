package com.texra.messenger

import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.FlowType
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.realtime.Realtime
import io.github.jan.supabase.storage.Storage

/**
 * Public client configuration only. Never put a Supabase service-role/secret key in an Android app.
 */
object TexraSupabase {
    const val URL = "https://tmyjubzteykpthtrroef.supabase.co"
    const val PUBLISHABLE_KEY = "sb_publishable_7Q27_Dpb7msTgltOYh7BKQ_yQJyzKHB"

    val client = createSupabaseClient(
        supabaseUrl = URL,
        supabaseKey = PUBLISHABLE_KEY
    ) {
        install(Auth) {
            flowType = FlowType.IMPLICIT
            scheme = "texra"
            host = "auth-callback"
            alwaysAutoRefresh = true
            autoLoadFromStorage = true
            autoSaveToStorage = true
        }
        install(Postgrest)
        install(Realtime)
        install(Storage)
    }
}
