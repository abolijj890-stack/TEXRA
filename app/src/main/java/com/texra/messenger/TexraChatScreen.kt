package com.texra.messenger

import androidx.compose.foundation.background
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
import androidx.compose.material3.CircularProgressIndicator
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
    var messages by remember(conversation.id) { mutableStateOf<List<ChatMessage>>(emptyList()) }
    var draft by remember(conversation.id) { mutableStateOf("") }
    var loading by remember(conversation.id) { mutableStateOf(true) }
    var sending by remember { mutableStateOf(false) }
    var error by remember(conversation.id) { mutableStateOf<String?>(null) }
    var peerLastReadAt by remember(conversation.id) { mutableStateOf<String?>(null) }
    var messagesLoaded by remember(conversation.id) { mutableStateOf(false) }
    var showConversationInfo by remember(conversation.id) { mutableStateOf(false) }
    val lifecycleOwner = LocalLifecycleOwner.current

    suspend fun refreshMessages() = refreshMutex.withLock {
        val latestMessages = ChatRepository.loadMessages(conversation.id, currentUserId)

        // Ignore transient empty responses after a populated conversation is visible.
        if (latestMessages.isEmpty() && messages.isNotEmpty()) {
            messagesLoaded = true
            error = null
            return@withLock
        }

        // Serialize refreshes so an older overlapping response cannot overwrite newer data.
        if (latestMessages != messages) messages = latestMessages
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
            messages.isEmpty() -> Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                Text("هنوز پیامی در این گفتگو نیست. اولین پیام را بفرست!", color = Color(0xFF9FB5D5), fontSize = 13.sp)
            }
            else -> LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp),
                state = listState,
                verticalArrangement = Arrangement.spacedBy(9.dp)
            ) {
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
                                .padding(horizontal = 13.dp, vertical = 9.dp)
                        ) {
                            Text(message.body, color = Color.White, fontSize = 14.sp)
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
                        }
                    }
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
            IconButton(
                enabled = draft.isNotBlank() && !sending,
                onClick = {
                    val value = draft.trim()
                    if (value.isNotEmpty()) scope.launch {
                        sending = true
                        try {
                            ChatRepository.sendMessage(conversation.id, currentUserId, value)
                            draft = ""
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
}

private fun isAtOrBefore(messageTime: String, readTime: String): Boolean =
    try { Instant.parse(messageTime) <= Instant.parse(readTime) } catch (_: Exception) { false }

private fun formatMessageTime(value: String): String =
    try { DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.systemDefault()).format(Instant.parse(value)) }
    catch (_: Exception) { "" }
