package com.texra.messenger

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.handleDeeplinks
import io.github.jan.supabase.auth.providers.builtin.OTP
import io.github.jan.supabase.auth.status.SessionStatus
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        TexraSupabase.client.handleDeeplinks(intent)
        setContent { TexraNativeApp() }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        TexraSupabase.client.handleDeeplinks(intent)
    }
}

@Composable
private fun TexraNativeApp() {
    val navy = Color(0xFF080E1B)
    val blue = Color(0xFF55C8FF)
    val auth = TexraSupabase.client.auth
    val sessionStatus by auth.sessionStatus.collectAsState()
    val scope = rememberCoroutineScope()
    var email by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    var sent by remember { mutableStateOf(false) }
    var sentEmail by remember { mutableStateOf("") }

    LaunchedEffect(Unit) { auth.awaitInitialization() }

    MaterialTheme {
        // Drive the screen directly from Supabase observable session state.
        // This surfaces sessions imported from a magic-link intent while the activity is alive.
        val authenticatedSession = sessionStatus as? SessionStatus.Authenticated
        val user = authenticatedSession?.session?.user
        if (user != null) {
            TexraHomeScreen(
                userEmail = user.email ?: "حساب TEXRA",
                onSignOut = {
                    scope.launch {
                        auth.signOut()
                        sent = false
                        sentEmail = ""
                        message = "از حساب خارج شدی."
                    }
                }
            )
        } else {
            Surface(modifier = Modifier.fillMaxSize(), color = navy) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(Brush.verticalGradient(listOf(Color(0xFF142746), navy, Color(0xFF080E1B)))),
                    contentAlignment = Alignment.Center
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 28.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Text("T", color = blue, fontSize = 76.sp, fontWeight = FontWeight.Black)
                        Text("TEXRA", color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.Bold)
                        Text("THE FUTURE OF CONNECTION", color = Color(0xFF9FB5D5), fontSize = 10.sp, letterSpacing = 2.sp)
                        Spacer(Modifier.height(34.dp))
                        Text(if (sent) "تأیید ایمیل" else "ورود به حساب کاربری", color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(8.dp))
                        Text(
                            if (sent) "لینک ورود به $sentEmail ارسال شد. ایمیلت را باز کن و روی لینک ورود بزن؛ بعد از تأیید، خودکار به TEXRA برمی‌گردی."
                            else "ایمیل حساب TEXRA را وارد کن تا لینک ورود برایت ارسال شود.",
                            color = Color(0xFFB7C7E2),
                            textAlign = TextAlign.Center,
                            fontSize = 13.sp
                        )
                        Spacer(Modifier.height(20.dp))
                        if (!sent) {
                            OutlinedTextField(
                                value = email,
                                onValueChange = { email = it; message = "" },
                                modifier = Modifier.fillMaxWidth(),
                                singleLine = true,
                                label = { Text("آدرس ایمیل", color = Color(0xFFB7C7E2)) },
                                placeholder = { Text("name@example.com") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                                shape = RoundedCornerShape(16.dp)
                            )
                            Spacer(Modifier.height(14.dp))
                            Button(
                                onClick = {
                                    val cleanEmail = email.trim().lowercase()
                                    if (!android.util.Patterns.EMAIL_ADDRESS.matcher(cleanEmail).matches()) {
                                        message = "لطفاً یک ایمیل معتبر وارد کن."
                                    } else {
                                        scope.launch {
                                            busy = true
                                            message = "در حال ارسال لینک ورود..."
                                            try {
                                                auth.signInWith(OTP, redirectUrl = "texra://auth-callback") {
                                                    this.email = cleanEmail
                                                    createUser = false
                                                }
                                                sentEmail = cleanEmail
                                                sent = true
                                                message = "لینک ورود ارسال شد. صندوق ورودی و پوشه هرزنامه را بررسی کن."
                                            } catch (e: Exception) {
                                                message = e.message ?: "ارسال کد ورود ناموفق بود."
                                            } finally {
                                                busy = false
                                            }
                                        }
                                    }
                                },
                                enabled = !busy,
                                modifier = Modifier.fillMaxWidth().height(52.dp),
                                shape = RoundedCornerShape(16.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = blue, contentColor = navy)
                            ) {
                                if (busy) CircularProgressIndicator(color = navy, strokeWidth = 2.dp)
                                else Text("ارسال لینک ورود", fontWeight = FontWeight.Bold)
                            }
                        } else {
                            Text(
                                "منتظر تأیید ایمیل هستیم…",
                                color = blue,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                textAlign = TextAlign.Center
                            )
                            Spacer(Modifier.height(12.dp))
                            Text(
                                "لینک ارسال‌شده را با همین دستگاه باز کن. اگر ایمیل را روی دستگاه دیگری باز کردی، لینک باید در همین اپ TEXRA باز شود.",
                                color = Color(0xFFB7C7E2),
                                textAlign = TextAlign.Center,
                                fontSize = 13.sp
                            )
                            Spacer(Modifier.height(14.dp))
                            Button(
                                onClick = {
                                    scope.launch {
                                        busy = true
                                        message = "در حال ارسال دوباره لینک..."
                                        try {
                                            auth.signInWith(OTP, redirectUrl = "texra://auth-callback") {
                                                email = sentEmail
                                                createUser = false
                                            }
                                            message = "لینک ورود دوباره ارسال شد."
                                        } catch (e: Exception) {
                                            message = e.message ?: "ارسال دوباره لینک ناموفق بود."
                                        } finally {
                                            busy = false
                                        }
                                    }
                                },
                                enabled = !busy,
                                modifier = Modifier.fillMaxWidth().height(48.dp),
                                shape = RoundedCornerShape(16.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = blue, contentColor = navy)
                            ) {
                                if (busy) CircularProgressIndicator(color = navy, strokeWidth = 2.dp)
                                else Text("ارسال دوباره لینک", fontWeight = FontWeight.Bold)
                            }
                            Button(
                                onClick = { sent = false; message = "" },
                                enabled = !busy,
                                modifier = Modifier.fillMaxWidth(),
                                colors = ButtonDefaults.textButtonColors(contentColor = Color(0xFFB7C7E2))
                            ) { Text("تغییر ایمیل") }
                        }
                        if (message.isNotBlank()) {
                            Spacer(Modifier.height(16.dp))
                            Text(message, color = if (message.contains("موفق") || sent && message.contains("ارسال شد")) Color(0xFF83E6B0) else Color(0xFFFFB4AB), textAlign = TextAlign.Center, fontSize = 13.sp)
                        }
                        if (sessionStatus is SessionStatus.Initializing) {
                            Spacer(Modifier.height(12.dp))
                            CircularProgressIndicator(color = blue)
                        }
                    }
                }
            }
        }
    }
}
