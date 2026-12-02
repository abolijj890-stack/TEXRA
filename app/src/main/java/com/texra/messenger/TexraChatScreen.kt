package com.texra.messenger

import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Poll
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.TextButton
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.jan.supabase.realtime.PostgresAction
import io.github.jan.supabase.realtime.channel
import io.github.jan.supabase.realtime.postgresChangeFlow
import io.github.jan.supabase.realtime.realtime
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import coil.compose.AsyncImage
import kotlinx.coroutines.yield
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

@Composable
fun TexraChatScreen(
    conversation: ConversationItem,
    currentUserId: String,
    onBack: () -> Unit
) {
    val navy = Color(0xFF080E1B)
    val panel = Color(0xFF111D30)
    val blue = Color(0xFF55C8FF)
    val listState = rememberLazyListState()
    val refreshMutex = remember(conversation.id) { Mutex() }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var messages by remember(conversation.id) { mutableStateOf<List<ChatMessage>>(emptyList()) }
    var polls by remember(conversation.id) { mutableStateOf<List<TexraPollView>>(emptyList()) }
    var showPollDialog by remember(conversation.id) { mutableStateOf(false) }
    var pollQuestion by remember(conversation.id) { mutableStateOf("") }
    var pollOptionsText by remember(conversation.id) { mutableStateOf("") }
    var creatingPoll by remember { mutableStateOf(false) }
    var uploadingAttachment by remember { mutableStateOf(false) }
    var draft by remember(conversation.id) { mutableStateOf("") }
    var replyingTo by remember(conversation.id) { mutableStateOf<ChatMessage?>(null) }
    var selectedMessage by remember(conversation.id) { mutableStateOf<ChatMessage?>(null) }
    var pendingActionMessage by remember(conversation.id) { mutableStateOf<ChatMessage?>(null) }
    var showEditMessageDialog by remember { mutableStateOf(false) }
    var showDeleteMessageDialog by remember { mutableStateOf(false) }
    var editMessageText by remember { mutableStateOf("") }
    var loading by remember(conversation.id) { mutableStateOf(true) }
    var sending by remember { mutableStateOf(false) }
    var error by remember(conversation.id) { mutableStateOf<String?>(null) }
    var peerLastReadAt by remember(conversation.id) { mutableStateOf<String?>(null) }
    var messagesLoaded by remember(conversation.id) { mutableStateOf(false) }
    var showConversationInfo by remember(conversation.id) { mutableStateOf(false) }
    val lifecycleOwner = LocalLifecycleOwner.current
    val attachmentPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            scope.launch {
                uploadingAttachment = true
                error = null
                try {
                    val mime = context.contentResolver.getType(uri)
                    val name = runCatching {
                        context.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)
                            ?.use { cursor -> if (cursor.moveToFirst()) cursor.getString(0) else null }
                    }.getOrNull() ?: "attachment"
                    val knownSize = context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length } ?: -1L
                    require(knownSize <= 15L * 1024 * 1024 || knownSize < 0) { "حداکثر حجم فایل ۱۵ مگابایت است." }
                    val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                        ?: throw IllegalStateException("خواندن فایل انتخاب‌شده ممکن نشد.")
                    ChatRepository.sendAttachment(conversation.id, currentUserId, name, mime, bytes)
                    refreshMutex.withLock {
                        messages = ChatRepository.loadMessages(conversation.id, currentUserId)
                        polls = ChatRepository.loadPolls(conversation.id, currentUserId)
                    }
                } catch (e: Exception) {
                    error = e.message ?: "ارسال فایل ناموفق بود."
                } finally {
                    uploadingAttachment = false
                }
            }
        }
    }


    suspend fun refreshMessages() = refreshMutex.withLock {
        val latestMessages = ChatRepository.loadMessages(conversation.id, currentUserId)

        // Ignore transient empty responses after a populated conversation is visible.
        if (!(latestMessages.isEmpty() && messages.isNotEmpty())) {
            // Serialize refreshes so an older overlapping response cannot overwrite newer data.
            if (latestMessages != messages) messages = latestMessages
        }
        polls = ChatRepository.loadPolls(conversation.id, currentUserId)
        messagesLoaded = true
        error = null
    }

    LaunchedEffect(conversation.id, currentUserId) {
        loading = true
        try {
            refreshMessages()
            if (conversation.type == "personal" && conversation.peerUserId != null) {
                peerLastReadAt = ChatRepository.loadPeerLastReadAt(conversation.id, conversation.peerUserId)
            }
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            error = e.message ?: "بارگذاری گفتگو ناموفق بود."
        } finally {
            loading = false
        }
    }

    LaunchedEffect(conversation.id, messagesLoaded, lifecycleOwner) {
        if (messagesLoaded) {
            lifecycleOwner.lifecycle.currentStateFlow.collect { state ->
                if (state.isAtLeast(Lifecycle.State.RESUMED)) {
                    yield()
                    try { ChatRepository.markRead(conversation.id) } catch (_: Exception) { }
                }
            }
        }
    }

    LaunchedEffect(conversation.id, currentUserId) {
        val client = TexraSupabase.client
        val messageChannel = client.channel("native-messages-${conversation.id}")
        val messageChanges = messageChannel.postgresChangeFlow<PostgresAction.Insert>(schema = "public") {
            table = "messages"
            filter = "conversation_id=eq.${conversation.id}"
        }
        val memberChannel = client.channel("native-read-${conversation.id}")
        val memberChanges = memberChannel.postgresChangeFlow<PostgresAction.Update>(schema = "public") {
            table = "conversation_members"
            filter = "conversation_id=eq.${conversation.id}"
        }

        val messageJob = launch {
            messageChanges.collect {
                try {
                    refreshMessages()
                    if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
                        ChatRepository.markRead(conversation.id)
                    }
                } catch (_: Exception) { }
            }
        }
        val memberJob = launch {
            memberChanges.collect {
                val peerId = conversation.peerUserId ?: return@collect
                try {
                    peerLastReadAt = ChatRepository.loadPeerLastReadAt(conversation.id, peerId)
                } catch (_: Exception) { }
            }
        }

        messageChannel.subscribe()
        memberChannel.subscribe()
        try {
            awaitCancellation()
        } finally {
            messageJob.cancel()
            memberJob.cancel()
            client.realtime.removeChannel(messageChannel)
            client.realtime.removeChannel(memberChannel)
        }
    }

    LaunchedEffect(messages.lastOrNull()?.id) {
        // Scroll only when the newest message changes, not for unrelated state updates.
        if (messages.isNotEmpty()) listState.scrollToItem(messages.lastIndex)
    }

    if (showConversationInfo && conversation.type != "personal") {
        TexraConversationInfoScreen(
            conversation = conversation,
            currentUserId = currentUserId,
            onBack = { showConversationInfo = false }
        )
        return
    }

    Column(modifier = Modifier.fillMaxSize().background(navy).imePadding()) {
        Row(
            modifier = Modifier.fillMaxWidth().background(panel).padding(horizontal = 8.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "بازگشت", tint = Color.White)
            }
            Box(
                modifier = Modifier.size(40.dp).background(Color(0xFF1C3B5C), CircleShape),
                contentAlignment = Alignment.Center
            ) { Text(conversation.title.take(1), color = blue, fontWeight = FontWeight.Bold) }
            Column(Modifier.weight(1f).padding(start = 10.dp)) {
                Text(conversation.title, color = Color.White, fontWeight = FontWeight.Bold)
                Text(conversation.subtitle, color = Color(0xFF9FB5D5), fontSize = 11.sp)
            }
            if (conversation.type != "personal") {
                IconButton(onClick = { showConversationInfo = true }) {
                    Icon(Icons.Default.Info, contentDescription = "اطلاعات گروه یا کانال", tint = blue)
                }
            }
            IconButton(onClick = {
                scope.launch {
                    // Refresh in the background without replacing the chat with a spinner.
                    try { refreshMessages() } catch (e: Exception) { error = e.message }
                }
            }) { Icon(Icons.Default.Refresh, contentDescription = "بارگذاری دوباره", tint = blue) }
        }

        when {
            loading -> Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = blue)
            }
            error != null && messages.isEmpty() -> Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                Text(error ?: "خطا", color = Color(0xFFFFB4AB))
            }
            messages.isEmpty() && polls.isEmpty() -> Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                Text("هنوز پیامی در این گفتگو نیست. اولین پیام را بفرست!", color = Color(0xFF9FB5D5), fontSize = 13.sp)
            }
            else -> LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp),
                state = listState,
                verticalArrangement = Arrangement.spacedBy(9.dp)
            ) {
                items(polls, key = { "poll-${it.poll.id}" }) { pollView ->
                    Column(
                        Modifier.fillMaxWidth().background(Color(0xFF14243A), RoundedCornerShape(16.dp)).padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(7.dp)
                    ) {
                        Text("📊 ${pollView.poll.question}", color = Color.White, fontWeight = FontWeight.Bold)
                        pollView.poll.options.forEachIndexed { index, option ->
                            val selected = index in pollView.myVotes
                            Button(
                                onClick = {
                                    scope.launch {
                                        try {
                                            ChatRepository.togglePollVote(pollView.poll.id, currentUserId, index, pollView.poll.multipleChoice)
                                            refreshMessages()
                                        } catch (e: Exception) { error = e.message ?: "ثبت رأی ناموفق بود." }
                                    }
                                },
                                modifier = Modifier.fillMaxWidth(),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = if (selected) Color(0xFF1E6171) else panel,
                                    contentColor = Color.White
                                )
                            ) {
                                Text("${if (selected) "✓ " else ""}$option · ${pollView.counts.getOrElse(index) { 0 }}")
                            }
                        }
                        Text(
                            "${pollView.counts.sum()} رأی · ${if (pollView.poll.isAnonymous) "ناشناس" else "نمایش هویت رأی‌دهندگان"}",
                            color = Color(0xFF9FB5D5),
                            fontSize = 10.sp
                        )
                    }
                }
                items(messages, key = { it.id }) { message ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = if (message.mine) Arrangement.End else Arrangement.Start
                    ) {
                        Column(
                            modifier = Modifier.fillMaxWidth(0.86f)
                                .background(
                                    if (message.mine) Color(0xFF164C55) else panel,
                                    RoundedCornerShape(
                                        topStart = 16.dp, topEnd = 16.dp,
                                        bottomStart = if (message.mine) 16.dp else 4.dp,
                                        bottomEnd = if (message.mine) 4.dp else 16.dp
                                    )
                                )
                                .clickable { selectedMessage = message }
                                .padding(horizontal = 13.dp, vertical = 9.dp)
                        ) {
                            if (message.replyPreview != null) {
                            Text(
                                "↩ ${message.replyPreview}",
                                color = Color(0xFF9EDCF4),
                                fontSize = 11.sp,
                                modifier = Modifier.fillMaxWidth().background(Color(0x22000000), RoundedCornerShape(6.dp)).padding(6.dp)
                            )
                        }
                        if (message.mediaUrl != null) {
                            when {
                                message.messageType == "image" -> AsyncImage(
                                    model = message.mediaUrl,
                                    contentDescription = message.mediaName ?: "تصویر",
                                    modifier = Modifier.fillMaxWidth().clickable {
                                        runCatching {
                                            context.startActivity(Intent(Intent.ACTION_VIEW).apply {
                                                setDataAndType(android.net.Uri.parse(message.mediaUrl), message.mediaMimeType ?: "image/*")
                                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                            })
                                        }
                                    }
                                )
                                else -> Row(
                                    modifier = Modifier.fillMaxWidth().clickable {
                                        runCatching {
                                            context.startActivity(Intent(Intent.ACTION_VIEW).apply {
                                                setDataAndType(android.net.Uri.parse(message.mediaUrl), message.mediaMimeType ?: "*/*")
                                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                            })
                                        }.onFailure { error = "برنامه‌ای برای باز کردن این فایل پیدا نشد." }
                                    }.padding(vertical = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        when (message.messageType) {
                                            "video" -> "🎬"
                                            "audio" -> "🎵"
                                            else -> "📎"
                                        },
                                        fontSize = 22.sp
                                    )
                                    Column(Modifier.weight(1f).padding(start = 8.dp)) {
                                        Text(message.mediaName ?: message.body, color = Color.White, fontSize = 13.sp)
                                        Text(
                                            message.mediaSize?.let { String.format("%.1f MB", it / (1024f * 1024f)) } ?: "فایل پیوست",
                                            color = Color(0xFF9FB5D5),
                                            fontSize = 10.sp
                                        )
                                    }
                                    Text("بازکردن", color = blue, fontSize = 11.sp)
                                }
                            }
                        } else {
                            Text(message.body, color = Color.White, fontSize = 14.sp)
                        }
                            Row(
                                modifier = Modifier.align(Alignment.End),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(formatMessageTime(message.createdAt), color = Color(0xFFB4C7D7), fontSize = 9.sp)
                                if (message.mine) {
                                    val read = conversation.type == "personal" &&
                                        peerLastReadAt != null &&
                                        isAtOrBefore(message.createdAt, peerLastReadAt!!)
                                    Text(
                                        if (read) "  ✓✓" else "  ✓",
                                        color = if (read) blue else Color(0xFFB4C7D7),
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                            Row(
                                modifier = Modifier.align(Alignment.Start),
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                listOf("👍", "❤️", "😂", "😮").forEach { emoji ->
                                    val count = message.reactionCounts[emoji] ?: 0
                                    val selected = emoji in message.myReactions
                                    Text(
                                        if (count > 0) "$emoji $count" else emoji,
                                        color = if (selected) blue else Color(0xFF9FB5D5),
                                        fontSize = 10.sp,
                                        modifier = Modifier
                                            .background(
                                                if (selected) Color(0xFF1E6171) else Color(0xFF203047),
                                                RoundedCornerShape(10.dp)
                                            )
                                            .clickable {
                                                scope.launch {
                                                    try {
                                                        ChatRepository.toggleReaction(message.id, currentUserId, emoji)
                                                        refreshMessages()
                                                    } catch (e: Exception) {
                                                        error = e.message ?: "ثبت واکنش ناموفق بود."
                                                    }
                                                }
                                            }
                                            .padding(horizontal = 6.dp, vertical = 3.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        if (replyingTo != null) {
            Row(
                modifier = Modifier.fillMaxWidth().background(Color(0xFF14243A)).padding(horizontal = 14.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text("در پاسخ به ${if (replyingTo?.mine == true) "پیام شما" else "پیام کاربر"}", color = blue, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    Text(replyingTo?.body ?: replyingTo?.mediaName ?: "", color = Color.White, fontSize = 12.sp, maxLines = 1)
                }
                IconButton(onClick = { replyingTo = null }) {
                    Text("✕", color = Color(0xFFFFB4AB))
                }
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth().background(panel).padding(horizontal = 10.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Surface(modifier = Modifier.weight(1f), color = Color(0xFF1A2940), shape = RoundedCornerShape(22.dp)) {
                BasicTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 13.dp),
                    textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 14.sp),
                    cursorBrush = androidx.compose.ui.graphics.SolidColor(blue),
                    decorationBox = { inner ->
                        Box {
                            if (draft.isBlank()) Text("پیام بنویس...", color = Color(0xFF8194B2), fontSize = 14.sp)
                            inner()
                        }
                    }
                )
            }
            IconButton(onClick = { showPollDialog = true }) {
                Icon(Icons.Default.Poll, contentDescription = "ساخت نظرسنجی", tint = blue)
            }
            IconButton(
                onClick = { attachmentPicker.launch(arrayOf("*/*")) },
                enabled = !uploadingAttachment
            ) {
                if (uploadingAttachment) CircularProgressIndicator(modifier = Modifier.size(20.dp), color = blue, strokeWidth = 2.dp)
                else Icon(Icons.Default.AttachFile, contentDescription = "ارسال فایل", tint = blue)
            }
            IconButton(
                enabled = draft.isNotBlank() && !sending,
                onClick = {
                    val value = draft.trim()
                    if (value.isNotEmpty()) scope.launch {
                        sending = true
                        try {
                            ChatRepository.sendMessage(conversation.id, currentUserId, value, replyingTo?.id)
                            draft = ""
                            replyingTo = null
                        } catch (e: Exception) {
                            error = e.message ?: "ارسال پیام ناموفق بود."
                        } finally { sending = false }
                    }
                }
            ) {
                if (sending) CircularProgressIndicator(modifier = Modifier.size(20.dp), color = blue, strokeWidth = 2.dp)
                else Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "ارسال پیام", tint = blue)
            }
        }
    }

    if (showPollDialog) {
        AlertDialog(
            onDismissRequest = { if (!creatingPoll) showPollDialog = false },
            title = { Text("ساخت نظرسنجی") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = pollQuestion,
                        onValueChange = { pollQuestion = it.take(180) },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("سؤال نظرسنجی") },
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = pollOptionsText,
                        onValueChange = { pollOptionsText = it },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("گزینه‌ها؛ هر گزینه در یک خط") },
                        minLines = 3
                    )
                    Text("۲ تا ۱۰ گزینه · رأی‌گیری ناشناس و تک‌انتخابی", color = Color(0xFF9FB5D5), fontSize = 11.sp)
                }
            },
            confirmButton = {
                TextButton(
                    enabled = !creatingPoll,
                    onClick = {
                        val options = pollOptionsText.lines().map { it.trim() }.filter { it.isNotBlank() }.distinct().take(10)
                        if (pollQuestion.isBlank() || options.size < 2) {
                            error = "سؤال و حداقل دو گزینهٔ متفاوت وارد کن."
                            return@TextButton
                        }
                        scope.launch {
                            creatingPoll = true
                            try {
                                ChatRepository.createPoll(conversation.id, currentUserId, pollQuestion, options)
                                pollQuestion = ""
                                pollOptionsText = ""
                                showPollDialog = false
                                refreshMessages()
                            } catch (e: Exception) {
                                error = e.message ?: "ساخت نظرسنجی ناموفق بود."
                            } finally { creatingPoll = false }
                        }
                    }
                ) { Text(if (creatingPoll) "در حال ساخت..." else "ایجاد") }
            },
            dismissButton = { TextButton(onClick = { showPollDialog = false }, enabled = !creatingPoll) { Text("انصراف") } }
        )
    }
    selectedMessage?.let { message ->
        AlertDialog(
            onDismissRequest = { selectedMessage = null },
            title = { Text("عملیات پیام") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(message.body, color = Color(0xFF53657D), maxLines = 3)
                    TextButton(
                        onClick = {
                            replyingTo = message
                            selectedMessage = null
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("پاسخ به پیام") }
                    if (message.mine && message.messageType == "text") {
                        TextButton(
                            onClick = {
                                editMessageText = message.body
                                pendingActionMessage = message
                                selectedMessage = null
                                showEditMessageDialog = true
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) { Text("ویرایش پیام") }
                    }
                    TextButton(
                        onClick = {
                            pendingActionMessage = message
                            selectedMessage = null
                            showDeleteMessageDialog = true
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("حذف پیام", color = Color(0xFFB3261E)) }
                }
            },
            confirmButton = { TextButton(onClick = { selectedMessage = null }) { Text("بستن") } }
        )
    }

    if (showEditMessageDialog) {
        AlertDialog(
            onDismissRequest = { showEditMessageDialog = false },
            title = { Text("ویرایش پیام") },
            text = {
                OutlinedTextField(
                    value = editMessageText,
                    onValueChange = { editMessageText = it },
                    modifier = Modifier.fillMaxWidth(),
                    minLines = 2,
                    label = { Text("متن جدید") }
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    val message = pendingActionMessage?.let { target -> messages.firstOrNull { it.id == target.id } }
                    if (message == null || editMessageText.isBlank()) {
                        showEditMessageDialog = false
                    } else scope.launch {
                        try {
                            ChatRepository.editMessage(message.id, editMessageText)
                            showEditMessageDialog = false
                            pendingActionMessage = null
                            refreshMessages()
                        } catch (e: Exception) { error = e.message ?: "ویرایش پیام ناموفق بود." }
                    }
                }) { Text("ذخیره") }
            },
            dismissButton = { TextButton(onClick = { showEditMessageDialog = false }) { Text("انصراف") } }
        )
    }

    if (showDeleteMessageDialog) {
        AlertDialog(
            onDismissRequest = { showDeleteMessageDialog = false },
            title = { Text("حذف پیام") },
            text = { Text("پیام را فقط از گفتگوی خودت حذف می‌کنی یا برای همه؟") },
            confirmButton = {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    TextButton(onClick = {
                        val target = pendingActionMessage
                        if (target != null) scope.launch {
                            try {
                                ChatRepository.deleteMessage(target.id, false)
                                showDeleteMessageDialog = false
                                pendingActionMessage = null
                                refreshMessages()
                            } catch (e: Exception) { error = e.message ?: "حذف پیام ناموفق بود." }
                        }
                    }) { Text("فقط برای من") }
                    TextButton(onClick = {
                        val target = selectedMessage
                        if (target != null) scope.launch {
                            try {
                                ChatRepository.deleteMessage(target.id, true)
                                showDeleteMessageDialog = false
                                refreshMessages()
                            } catch (e: Exception) { error = e.message ?: "حذف برای همه ناموفق بود." }
                        }
                    }) { Text("برای همه", color = Color(0xFFB3261E)) }
                }
            },
            dismissButton = { TextButton(onClick = { showDeleteMessageDialog = false }) { Text("انصراف") } }
        )
    }

}

private fun isAtOrBefore(messageTime: String, readTime: String): Boolean =
    try { Instant.parse(messageTime) <= Instant.parse(readTime) } catch (_: Exception) { false }

private fun formatMessageTime(value: String): String =
    try { DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.systemDefault()).format(Instant.parse(value)) }
    catch (_: Exception) { "" }
