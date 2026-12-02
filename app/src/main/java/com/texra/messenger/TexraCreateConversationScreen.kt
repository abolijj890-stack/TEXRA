package com.texra.messenger

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun TexraCreateConversationScreen(
    userId: String,
    onBack: () -> Unit,
    onCreated: (String, String, String, String?) -> Unit
) {
    val navy = Color(0xFF080E1B)
    val panel = Color(0xFF111D30)
    val blue = Color(0xFF55C8FF)
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var type by remember { mutableStateOf("group") }
    var title by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var isPublic by remember { mutableStateOf(false) }
    var username by remember { mutableStateOf("") }
    var query by remember { mutableStateOf("") }
    var results by remember { mutableStateOf<List<TexraProfileDto>>(emptyList()) }
    val selected = remember { mutableStateListOf<TexraProfileDto>() }
    var avatarUri by remember { mutableStateOf<Uri?>(null) }
    var avatarUrl by remember { mutableStateOf<String?>(null) }
    var uploading by remember { mutableStateOf(false) }
    var creating by remember { mutableStateOf(false) }
    var searching by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun uploadAvatar(uri: Uri?) {
        if (uri == null) return
        scope.launch {
            uploading = true
            error = null
            try {
                val mime = context.contentResolver.getType(uri)?.lowercase()
                    ?: throw IllegalStateException("نوع تصویر قابل تشخیص نیست.")
                require(mime in setOf("image/jpeg", "image/png", "image/webp", "image/gif")) {
                    "فقط تصویر JPG، PNG، WEBP یا GIF قابل انتخاب است."
                }
                val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    ?: error("خواندن تصویر ممکن نشد.")
                require(bytes.size <= 5 * 1024 * 1024) { "حجم تصویر باید حداکثر ۵ مگابایت باشد." }
                val ext = when (mime) {
                    "image/jpeg" -> "jpg"
                    "image/png" -> "png"
                    "image/webp" -> "webp"
                    else -> "gif"
                }
                avatarUrl = ConversationRepository.uploadConversationAvatar(userId, bytes, ext)
                avatarUri = uri
            } catch (e: Exception) {
                error = e.message ?: "آپلود تصویر ناموفق بود."
            } finally {
                uploading = false
            }
        }
    }

    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) {
        uploadAvatar(it)
    }

    LaunchedEffect(query) {
        val q = query.trim().removePrefix("@")
        if (q.length < 2) {
            results = emptyList()
            searching = false
            return@LaunchedEffect
        }
        delay(300)
        searching = true
        try {
            results = ConversationRepository.searchUsers(q).filter { profile ->
                profile.userId != userId && selected.none { it.userId == profile.userId }
            }
            error = null
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            error = e.message ?: "جستجوی کاربران ناموفق بود."
        } finally {
            searching = false
        }
    }

    Column(Modifier.fillMaxSize().background(navy)) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "بازگشت", tint = Color.White)
            }
            Text("ساخت گروه یا کانال", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 18.sp)
        }
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(
                        onClick = { type = "group"; isPublic = false },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(containerColor = if (type == "group") blue else panel, contentColor = if (type == "group") navy else Color.White)
                    ) { Text("👥 گروه") }
                    Button(
                        onClick = { type = "channel" },
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(containerColor = if (type == "channel") blue else panel, contentColor = if (type == "channel") navy else Color.White)
                    ) { Text("📢 کانال") }
                }
            }
            item {
                Surface(color = panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(if (type == "group") "اطلاعات گروه" else "اطلاعات کانال", color = blue, fontWeight = FontWeight.Bold)
                        Button(
                            onClick = { avatarPicker.launch(arrayOf("image/jpeg", "image/png", "image/webp", "image/gif")) },
                            enabled = !uploading,
                            modifier = Modifier.fillMaxWidth(),
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF203B5E))
                        ) { Text(if (uploading) "در حال آپلود تصویر..." else if (avatarUrl != null) "تصویر انتخاب شد ✓ · تغییر تصویر" else "انتخاب تصویر (اختیاری)") }
                        OutlinedTextField(title, { title = it.take(80) }, modifier = Modifier.fillMaxWidth(), label = { Text("نام") }, singleLine = true)
                        OutlinedTextField(description, { description = it.take(255) }, modifier = Modifier.fillMaxWidth(), label = { Text("توضیحات (اختیاری)") }, minLines = 2)
                        if (type == "channel") {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text("کانال عمومی", color = Color.White, fontWeight = FontWeight.SemiBold)
                                    Text(if (isPublic) "با شناسه قابل جستجو است" else "کانال خصوصی؛ بدون شناسه عمومی", color = Color(0xFF9FB5D5), fontSize = 11.sp)
                                }
                                Switch(checked = isPublic, onCheckedChange = { isPublic = it })
                            }
                            if (isPublic) {
                                OutlinedTextField(username, { username = it.lowercase().filter { ch -> ch in 'a'..'z' || ch in '0'..'9' || ch == '_' }.take(32) }, modifier = Modifier.fillMaxWidth(), label = { Text("شناسه عمومی کانال") }, prefix = { Text("@") }, singleLine = true)
                                Text("شناسه باید با حرف انگلیسی شروع شود و ۵ تا ۳۲ نویسه داشته باشد.", color = Color(0xFF9FB5D5), fontSize = 11.sp)
                            }
                        }
                    }
                }
            }
            item {
                Surface(color = panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(if (type == "group") "افزودن اعضا (اختیاری)" else "افزودن مشترکان اولیه (اختیاری)", color = blue, fontWeight = FontWeight.Bold)
                        OutlinedTextField(query, { query = it }, modifier = Modifier.fillMaxWidth(), label = { Text("جستجوی نام یا شناسه کاربری") }, singleLine = true)
                        if (searching) CircularProgressIndicator(color = blue, modifier = Modifier.align(Alignment.CenterHorizontally))
                        if (results.isNotEmpty()) {
                            results.forEach { profile ->
                                Row(
                                    Modifier.fillMaxWidth().clickable {
                                        if (selected.none { it.userId == profile.userId }) selected.add(profile)
                                        query = ""
                                        results = emptyList()
                                    }.padding(vertical = 7.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(Modifier.weight(1f)) {
                                        Text(profile.displayName ?: profile.username ?: "کاربر", color = Color.White)
                                        Text("@${profile.username ?: ""}", color = Color(0xFF9FB5D5), fontSize = 11.sp)
                                    }
                                    Text("افزودن +", color = blue, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                        if (selected.isNotEmpty()) {
                            Text("اعضای انتخاب‌شده", color = Color(0xFF9FB5D5), fontSize = 12.sp)
                            selected.toList().forEach { profile ->
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(profile.displayName ?: "@${profile.username}", color = Color.White, modifier = Modifier.weight(1f))
                                    Text("حذف", color = Color(0xFFFFB4AB), modifier = Modifier.clickable { selected.removeAll { it.userId == profile.userId } }.padding(8.dp))
                                }
                            }
                        }
                    }
                }
            }
            if (error != null) item { Text(error!!, color = Color(0xFFFFB4AB), fontSize = 12.sp) }
            item {
                Button(
                    onClick = {
                        val cleanTitle = title.trim()
                        val cleanUsername = username.trim()
                        if (cleanTitle.isBlank()) { error = "نام را وارد کن."; return@Button }
                        if (type == "channel" && isPublic && !Regex("^[a-z][a-z0-9_]{4,31}$").matches(cleanUsername)) {
                            error = "شناسه عمومی باید با حرف انگلیسی شروع شود و ۵ تا ۳۲ نویسه داشته باشد."
                            return@Button
                        }
                        scope.launch {
                            creating = true
                            error = null
                            try {
                                val id = ConversationRepository.createConversation(
                                    memberIds = selected.map { it.userId },
                                    title = cleanTitle,
                                    type = type,
                                    description = description.trim().ifBlank { null },
                                    avatarUrl = avatarUrl,
                                    isPublic = type == "channel" && isPublic,
                                    username = if (type == "channel" && isPublic) cleanUsername else null
                                )
                                onCreated(id, cleanTitle, type, avatarUrl)
                            } catch (e: Exception) {
                                error = e.message ?: "ساخت گفتگو ناموفق بود."
                            } finally {
                                creating = false
                            }
                        }
                    },
                    enabled = !creating && !uploading,
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = blue, contentColor = navy)
                ) {
                    if (creating) CircularProgressIndicator(color = navy, modifier = Modifier.height(18.dp))
                    else Text(if (type == "group") "ساخت گروه" else "ساخت کانال", fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}
