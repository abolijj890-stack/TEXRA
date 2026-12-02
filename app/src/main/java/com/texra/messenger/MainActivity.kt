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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.selection.SelectionContainer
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
        TexraCrashReporter.install(this)
        val previousCrash = TexraCrashReporter.read(this)
        if (previousCrash != null) {
            setContent {
                TexraCrashScreen(previousCrash) {
                    TexraCrashReporter.clear(this)
                    recreate()
                }
            }
            return
        }
        try {
            TexraSupabase.client.handleDeeplinks(intent)
            setContent { TexraNativeApp() }
        } catch (error: Throwable) {
            TexraCrashReporter.save(this, Thread.currentThread(), error)
            setContent {
                TexraCrashScreen(TexraCrashReporter.read(this) ?: error.stackTraceToString()) {
                    TexraCrashReporter.clear(this)
                    recreate()
                }
            }
        }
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

    LaunchedEffect(Unit) { auth.awaitInitialization() }

    MaterialTheme {
        val user = auth.currentUserOrNull()
        if (user != null) {
            TexraHomeScreen(
                userEmail = user.email ?: "حساب TEXRA",
                onSignOut = {
                    scope.launch {
                        auth.signOut()
                        sent = false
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
                        Text("ورود به حساب کاربری", color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(8.dp))
                        Text(
                            "ایمیل حساب فعلی TEXRA را وارد کن تا لینک ورود برایت ارسال شود.",
                            color = Color(0xFFB7C7E2),
                            textAlign = TextAlign.Center,
                            fontSize = 13.sp
                        )
                        Spacer(Modifier.height(20.dp))
                        OutlinedTextField(
                            value = email,
                            onValueChange = { email = it; message = ""; sent = false },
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
                                            sent = true
                                            message = "لینک ورود ارسال شد. ایمیلت را باز کن و روی لینک بزن تا به TEXRA برگردی."
                                        } catch (e: Exception) {
                                            message = e.message ?: "ارسال لینک ورود ناموفق بود."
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
                        if (message.isNotBlank()) {
                            Spacer(Modifier.height(16.dp))
                            Text(message, color = if (sent) Color(0xFF83E6B0) else Color(0xFFFFB4AB), textAlign = TextAlign.Center, fontSize = 13.sp)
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


@Composable
private fun TexraCrashScreen(report: String, onRetry: () -> Unit) {
    Surface(modifier = Modifier.fillMaxSize(), color = Color(0xFF080E1B)) {
        Column(
            modifier = Modifier.fillMaxSize().padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text("TEXRA — گزارش خطای اجرا", color = Color(0xFF55C8FF), fontSize = 22.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(12.dp))
            Text(
                "برنامه در اجرای قبلی با خطا بسته شده. این گزارش کمک می‌کند علت دقیق را پیدا و اصلاح کنم. لطفاً از متن پایین اسکرین‌شات بگیر و همین‌جا بفرست.",
                color = Color.White,
                textAlign = TextAlign.Center,
                fontSize = 14.sp
            )
            Spacer(Modifier.height(16.dp))
            Surface(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                color = Color(0xFF111D30),
                shape = RoundedCornerShape(12.dp)
            ) {
                SelectionContainer {
                    Text(
                        report,
                        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(12.dp),
                        color = Color(0xFFD5E3F7),
                        fontSize = 11.sp
                    )
                }
            }
            Spacer(Modifier.height(14.dp))
            Button(
                onClick = onRetry,
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF55C8FF), contentColor = Color(0xFF080E1B))
            ) {
                Text("تلاش دوباره برای اجرای TEXRA", fontWeight = FontWeight.Bold)
            }
        }
    }
}
