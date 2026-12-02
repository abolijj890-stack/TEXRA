package com.texra.messenger

import android.media.MediaPlayer
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.TextButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.ui.platform.LocalContext
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage

@Composable
fun TexraProfileScreen(
    profile: TexraProfileDto,
    isContact: Boolean,
    isOwnProfile: Boolean = false,
    isBlocked: Boolean = false,
    onToggleBlock: () -> Unit = {},
    onReport: (String) -> Unit = {},
    onProfileUpdated: (TexraProfileDto) -> Unit = {},
    onToggleContact: () -> Unit,
    onBack: () -> Unit,
    onMessage: () -> Unit
) {
    val navy = Color(0xFF080E1B)
    val panel = Color(0xFF111D30)
    val blue = Color(0xFF55C8FF)
    var player by remember(profile.musicUrl) { mutableStateOf<MediaPlayer?>(null) }
    var playing by remember(profile.musicUrl) { mutableStateOf(false) }
    var musicError by remember(profile.musicUrl) { mutableStateOf(false) }
    var showReportDialog by remember { mutableStateOf(false) }
    var editing by remember(profile.userId) { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var saveError by remember { mutableStateOf<String?>(null) }
    var editDisplay by remember(profile.userId) { mutableStateOf(profile.displayName.orEmpty()) }
    var editFirst by remember(profile.userId) { mutableStateOf(profile.firstName.orEmpty()) }
    var editLast by remember(profile.userId) { mutableStateOf(profile.lastName.orEmpty()) }
    var editBirth by remember(profile.userId) { mutableStateOf(profile.birthDate.orEmpty()) }
    var editUsername by remember(profile.userId) { mutableStateOf(profile.username.orEmpty()) }
    var editBio by remember(profile.userId) { mutableStateOf(profile.bio.orEmpty()) }
    var editAvatar by remember(profile.userId) { mutableStateOf(profile.avatarUrl.orEmpty()) }
    var editBackground by remember(profile.userId) { mutableStateOf(profile.avatarBackgroundUrl.orEmpty()) }
    var editMusicUrl by remember(profile.userId) { mutableStateOf(profile.musicUrl.orEmpty()) }
    var editMusicName by remember(profile.userId) { mutableStateOf(profile.musicName.orEmpty()) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var uploadingMedia by remember(profile.userId) { mutableStateOf<String?>(null) }

    fun uploadProfileAsset(uri: Uri?, field: String) {
        if (uri == null) return
        scope.launch {
            uploadingMedia = field
            saveError = null
            try {
                val mime = context.contentResolver.getType(uri)?.lowercase()
                    ?: error("نوع فایل قابل تشخیص نیست.")
                val isImage = mime in setOf("image/jpeg", "image/png", "image/webp", "image/gif")
                val isAudio = mime in setOf("audio/mpeg", "audio/mp4", "audio/aac", "audio/ogg", "audio/wav", "audio/x-wav", "audio/webm")
                require(if (field == "music") isAudio else isImage) {
                    if (field == "music") "برای موسیقی یک فایل صوتی مجاز انتخاب کن." else "برای تصویر، فایل JPG، PNG، WEBP یا GIF انتخاب کن."
                }
                val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    ?: error("خواندن فایل انتخاب‌شده ممکن نشد.")
                require(bytes.size <= 15 * 1024 * 1024) { "حجم فایل نباید بیشتر از ۱۵ مگابایت باشد." }
                val extension = when (mime) {
                    "image/jpeg" -> "jpg"
                    "image/png" -> "png"
                    "image/webp" -> "webp"
                    "image/gif" -> "gif"
                    "audio/mpeg" -> "mp3"
                    "audio/mp4" -> "m4a"
                    "audio/aac" -> "aac"
                    "audio/ogg" -> "ogg"
                    "audio/wav", "audio/x-wav" -> "wav"
                    "audio/webm" -> "webm"
                    else -> error("فرمت فایل پشتیبانی نمی‌شود.")
                }
                val url = ConversationRepository.uploadProfileMedia(profile.userId, bytes, extension)
                when (field) {
                    "avatar" -> editAvatar = url
                    "background" -> editBackground = url
                    "music" -> editMusicUrl = url
                }
            } catch (e: Exception) {
                saveError = e.message ?: "آپلود فایل انجام نشد."
            } finally {
                uploadingMedia = null
            }
        }
    }

    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) {
        uploadProfileAsset(it, "avatar")
    }
    val backgroundPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) {
        uploadProfileAsset(it, "background")
    }
    val musicPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) {
        uploadProfileAsset(it, "music")
    }

    DisposableEffect(player) {
        onDispose {
            player?.release()
            player = null
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().background(navy)
    ) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "بازگشت", tint = Color.White)
            }
            Text("اطلاعات پروفایل", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 18.sp)
        }

        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Box(
                Modifier.fillMaxWidth().height(150.dp).background(Color(0xFF152A43), RoundedCornerShape(22.dp)),
                contentAlignment = Alignment.Center
            ) {
                if (!profile.avatarBackgroundUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = profile.avatarBackgroundUrl,
                        contentDescription = "پس‌زمینه پروفایل",
                        modifier = Modifier.fillMaxSize(),
                        contentScale = ContentScale.Crop
                    )
                } else {
                    Text("TEXRA", color = Color(0xFF294766), fontSize = 30.sp, fontWeight = FontWeight.Black)
                }
                Box(
                    Modifier.size(112.dp).background(Color(0xFF1C3B5C), CircleShape).padding(3.dp),
                    contentAlignment = Alignment.Center
                ) {
                    if (!profile.avatarUrl.isNullOrBlank()) {
                        AsyncImage(
                            model = profile.avatarUrl,
                            contentDescription = "تصویر پروفایل",
                            modifier = Modifier.fillMaxSize().background(Color(0xFF1C3B5C), CircleShape),
                            contentScale = ContentScale.Crop
                        )
                    } else {
                        Text((profile.displayName ?: profile.username ?: "T").take(1), color = blue, fontSize = 40.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
            Text(profile.displayName?.takeIf { it.isNotBlank() } ?: "کاربر TEXRA", color = Color.White, fontSize = 23.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(5.dp))
            Text("@${profile.username ?: "بدون شناسه"}", color = Color(0xFF9FB5D5), fontSize = 14.sp)

            Spacer(Modifier.height(18.dp))
            if (isOwnProfile && editing) {
                Surface(color = panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                        Text("ویرایش پروفایل", color = blue, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                        OutlinedTextField(editDisplay, { editDisplay = it }, modifier = Modifier.fillMaxWidth(), label = { Text("نام نمایشی") }, singleLine = true)
                        OutlinedTextField(editFirst, { editFirst = it }, modifier = Modifier.fillMaxWidth(), label = { Text("نام") }, singleLine = true)
                        OutlinedTextField(editLast, { editLast = it }, modifier = Modifier.fillMaxWidth(), label = { Text("نام خانوادگی") }, singleLine = true)
                        OutlinedTextField(editBirth, { editBirth = it }, modifier = Modifier.fillMaxWidth(), label = { Text("تاریخ تولد (YYYY-MM-DD)") }, singleLine = true)
                        OutlinedTextField(editUsername, { editUsername = it }, modifier = Modifier.fillMaxWidth(), label = { Text("شناسه کاربری") }, singleLine = true, readOnly = profile.username.equals("Abolfazl", ignoreCase = true))
                        OutlinedTextField(editBio, { editBio = it }, modifier = Modifier.fillMaxWidth(), label = { Text("بیوگرافی") }, minLines = 2)
                        OutlinedTextField(editAvatar, { editAvatar = it }, modifier = Modifier.fillMaxWidth(), label = { Text("آدرس تصویر پروفایل") }, singleLine = true)
                        Button(onClick = { avatarPicker.launch(arrayOf("image/jpeg", "image/png", "image/webp", "image/gif")) }, enabled = uploadingMedia == null, modifier = Modifier.fillMaxWidth()) { Text(if (uploadingMedia == "avatar") "در حال آپلود تصویر..." else "انتخاب تصویر از گوشی") }
                        OutlinedTextField(editBackground, { editBackground = it }, modifier = Modifier.fillMaxWidth(), label = { Text("آدرس پس‌زمینه پروفایل") }, singleLine = true)
                        Button(onClick = { backgroundPicker.launch(arrayOf("image/jpeg", "image/png", "image/webp", "image/gif")) }, enabled = uploadingMedia == null, modifier = Modifier.fillMaxWidth()) { Text(if (uploadingMedia == "background") "در حال آپلود پس‌زمینه..." else "انتخاب پس‌زمینه از گوشی") }
                        OutlinedTextField(editMusicUrl, { editMusicUrl = it }, modifier = Modifier.fillMaxWidth(), label = { Text("آدرس فایل موسیقی") }, singleLine = true)
                        Button(onClick = { musicPicker.launch(arrayOf("audio/mpeg", "audio/mp4", "audio/aac", "audio/ogg", "audio/wav", "audio/webm")) }, enabled = uploadingMedia == null, modifier = Modifier.fillMaxWidth()) { Text(if (uploadingMedia == "music") "در حال آپلود موسیقی..." else "انتخاب موسیقی از گوشی") }
                        OutlinedTextField(editMusicName, { editMusicName = it }, modifier = Modifier.fillMaxWidth(), label = { Text("نام موسیقی") }, singleLine = true)
                        if (saveError != null) Text(saveError!!, color = Color(0xFFFFB4AB), fontSize = 12.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { editing = false; saveError = null }, enabled = !saving, modifier = Modifier.weight(1f), colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF34445A))) { Text("انصراف") }
                            Button(onClick = {
                                val cleanUsername = editUsername.trim().removePrefix("@")
                                if (editDisplay.trim().length < 2) { saveError = "نام نمایشی باید حداقل ۲ حرف باشد."; return@Button }
                                if (!Regex("^[A-Za-z0-9_]{3,24}$").matches(cleanUsername)) { saveError = "شناسه باید ۳ تا ۲۴ حرف انگلیسی، عدد یا زیرخط باشد."; return@Button }
                                if (editBirth.isNotBlank() && !Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(editBirth.trim())) { saveError = "تاریخ تولد را با قالب YYYY-MM-DD وارد کن."; return@Button }
                                scope.launch {
                                    saving = true
                                    saveError = null
                                    try {
                                        val updated = ConversationRepository.updateProfile(profile.userId, TexraProfileEditDto(
                                            displayName = editDisplay.trim(), firstName = editFirst.trim(), lastName = editLast.trim(),
                                            birthDate = editBirth.trim().ifBlank { null }, username = cleanUsername, bio = editBio.trim(),
                                            avatarUrl = editAvatar.trim().ifBlank { null }, avatarBackgroundUrl = editBackground.trim().ifBlank { null },
                                            musicUrl = editMusicUrl.trim().ifBlank { null }, musicName = editMusicName.trim().ifBlank { null }
                                        ))
                                        onProfileUpdated(updated)
                                        editing = false
                                    } catch (e: Exception) { saveError = e.message ?: "ذخیره پروفایل ناموفق بود." }
                                    finally { saving = false }
                                }
                            }, enabled = !saving, modifier = Modifier.weight(1f), colors = ButtonDefaults.buttonColors(containerColor = blue, contentColor = navy)) { Text(if (saving) "در حال ذخیره..." else "ذخیره تغییرات") }
                        }
                    }
                }
            } else if (isOwnProfile) {
                Button(onClick = { editing = true }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = blue, contentColor = navy)) { Text("ویرایش پروفایل", fontWeight = FontWeight.Bold) }
            }
            if (!editing) Surface(color = panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    ProfileInfoRow("نام", listOfNotNull(profile.firstName, profile.lastName).joinToString(" ").ifBlank { "ثبت نشده" })
                    ProfileInfoRow("تاریخ تولد", profile.birthDate ?: "ثبت نشده")
                    ProfileInfoRow("شناسه کاربری", "@${profile.username ?: "ثبت نشده"}")
                    ProfileInfoRow("بیوگرافی", profile.bio?.takeIf { it.isNotBlank() } ?: "بیو ندارد")
                }
            }

            if (!profile.musicUrl.isNullOrBlank()) {
                Spacer(Modifier.height(12.dp))
                Surface(color = panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                    Row(
                        Modifier.padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        IconButton(
                            onClick = {
                                try {
                                    if (playing) {
                                        player?.pause()
                                        playing = false
                                    } else if (player != null) {
                                        player?.start()
                                        playing = true
                                    } else {
                                        val mp = MediaPlayer()
                                        player = mp
                                        mp.setDataSource(profile.musicUrl)
                                        mp.setOnPreparedListener { it.start(); playing = true }
                                        mp.setOnCompletionListener { playing = false }
                                        mp.setOnErrorListener { _, _, _ -> playing = false; musicError = true; true }
                                        mp.prepareAsync()
                                    }
                                } catch (_: Exception) {
                                    musicError = true
                                    playing = false
                                }
                            }
                        ) {
                            Icon(if (playing) Icons.Default.Pause else Icons.Default.PlayArrow, contentDescription = "پخش موسیقی", tint = blue)
                        }
                        Column(Modifier.weight(1f)) {
                            Text("موسیقی پروفایل", color = blue, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                            Text(profile.musicName?.takeIf { it.isNotBlank() } ?: "موسیقی انتخاب‌شده", color = Color.White)
                            if (musicError) Text("پخش موسیقی ممکن نشد.", color = Color(0xFFFFB4AB), fontSize = 11.sp)
                        }
                    }
                }
            }

            if (!profile.channelId.isNullOrBlank()) {
                Spacer(Modifier.height(12.dp))
                Surface(color = panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                        Text("کانال متصل", color = blue, fontWeight = FontWeight.Bold)
                        Text(profile.channelName ?: "کانال TEXRA", color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                        if (profile.channelMembers != null) Text("${profile.channelMembers} مشترک", color = Color(0xFF9FB5D5), fontSize = 12.sp)
                        if (!profile.channelLastPost.isNullOrBlank()) Text("آخرین فعالیت: ${profile.channelLastPost}", color = Color(0xFF9FB5D5), fontSize = 12.sp)
                    }
                }
            }

            Spacer(Modifier.height(18.dp))
            if (!isOwnProfile) Button(
                onClick = onToggleContact,
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isContact) Color(0xFF3A2630) else Color(0xFF203B5E),
                    contentColor = Color.White
                )
            ) {
                Text(if (isContact) "حذف از مخاطبین" else "افزودن به مخاطبین", fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.height(10.dp))
            if (!isOwnProfile) {
                Spacer(Modifier.height(8.dp))
                Button(
                    onClick = onToggleBlock,
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF3A2630), contentColor = Color.White)
                ) { Text(if (isBlocked) "رفع مسدودی کاربر" else "مسدود کردن کاربر", fontWeight = FontWeight.Bold) }
                Spacer(Modifier.height(8.dp))
                Button(
                    onClick = { showReportDialog = true },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF26364A), contentColor = Color(0xFFFFC2B8))
                ) { Text("گزارش کاربر", fontWeight = FontWeight.Bold) }
            }
            if (!isOwnProfile) Button(
                onClick = onMessage,
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(containerColor = blue, contentColor = navy)
            ) {
                Icon(Icons.Default.Chat, contentDescription = null)
                Spacer(Modifier.size(8.dp))
                Text("ارسال پیام", fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.height(28.dp))
            if (showReportDialog) {
                AlertDialog(
                    onDismissRequest = { showReportDialog = false },
                    title = { Text("گزارش کاربر") },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            listOf("به این کاربر علاقه ندارم", "کودک‌آزاری", "خشونت", "کالاها و خدمات غیر مجاز", "محتوای بزرگسالان غیر مجاز", "داده‌های شخصی", "کلاهبرداری یا تقلب", "حق تکثیر", "هرزنامه", "دیگر").forEach { reason ->
                                TextButton(onClick = { showReportDialog = false; onReport(reason) }) {
                                    Text(reason, modifier = Modifier.fillMaxWidth(), color = Color.White)
                                }
                            }
                        }
                    },
                    confirmButton = { TextButton(onClick = { showReportDialog = false }) { Text("بستن") } },
                    containerColor = panel,
                    titleContentColor = Color.White,
                    textContentColor = Color.White
                )
            }
        }
    }
}

@Composable
private fun ProfileInfoRow(label: String, value: String) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, color = Color(0xFF9FB5D5), fontSize = 12.sp)
        Text(value, color = Color.White, fontSize = 14.sp)
    }
}
