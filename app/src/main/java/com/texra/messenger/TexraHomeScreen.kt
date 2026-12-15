package com.texra.messenger

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.jan.supabase.auth.auth
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private enum class HomeTab(val title: String) {
    Chats("گفتگوها"), Contacts("مخاطبین"), Settings("تنظیمات"), Profile("پروفایل")
}

@Composable
fun TexraHomeScreen(
    userEmail: String,
    onSignOut: () -> Unit
) {
    val navy = Color(0xFF147FC6)
    val panel = Color(0x55FFFFFF)
    val blue = Color(0xFFEAF9FF)
    var selectedTab by remember { mutableStateOf(HomeTab.Chats) }
    var conversations by remember { mutableStateOf<List<ConversationItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var search by remember { mutableStateOf("") }
    var chatFilter by remember { mutableStateOf("همه") }
    var openedConversation by remember { mutableStateOf<ConversationItem?>(null) }
    var selectedProfile by remember { mutableStateOf<TexraProfileDto?>(null) }
    var selectedProfileIsContact by remember { mutableStateOf(false) }
    var selectedProfileIsOwn by remember { mutableStateOf(false) }
    var selectedProfileIsBlocked by remember { mutableStateOf(false) }
    var creatingConversation by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val userId = TexraSupabase.client.auth.currentUserOrNull()?.id

    suspend fun refreshConversations() {
        if (userId == null) {
            loading = false
            return
        }
        if (conversations.isEmpty()) loading = true
        error = null
        try {
            conversations = ConversationRepository.loadForUser(userId)
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            error = e.message ?: "دریافت گفتگوها ناموفق بود."
        } finally {
            loading = false
        }
    }

    if (selectedProfile != null && userId != null) {
        TexraProfileScreen(
            profile = selectedProfile!!,
            isContact = selectedProfileIsContact,
            isOwnProfile = selectedProfileIsOwn,
            isBlocked = selectedProfileIsBlocked,
            onProfileUpdated = { updated -> selectedProfile = updated },
            onToggleBlock = {
                val target = selectedProfile!!
                scope.launch {
                    try {
                        if (selectedProfileIsBlocked) ConversationRepository.unblockUser(userId, target.userId)
                        else ConversationRepository.blockUser(userId, target.userId)
                        selectedProfileIsBlocked = !selectedProfileIsBlocked
                    } catch (e: Exception) {
                        if (e is CancellationException) throw e
                        error = e.message ?: "تغییر وضعیت مسدودی ناموفق بود."
                    }
                }
            },
            onReport = { reason ->
                val target = selectedProfile!!
                scope.launch {
                    try {
                        ConversationRepository.submitUserReport(userId, target.userId, target.displayName ?: target.username ?: target.userId, reason)
                    } catch (e: Exception) {
                        if (e is CancellationException) throw e
                        error = e.message ?: "ثبت گزارش ناموفق بود."
                    }
                }
            },
            onBack = { selectedProfile = null },
            onToggleContact = {
                val target = selectedProfile!!
                scope.launch {
                    try {
                        if (selectedProfileIsContact) {
                            ConversationRepository.removeContact(userId, target.userId)
                            selectedProfileIsContact = false
                        } else {
                            ConversationRepository.addContact(userId, target.userId)
                            selectedProfileIsContact = true
                        }
                    } catch (e: Exception) {
                        if (e is CancellationException) throw e
                        error = e.message ?: "تغییر مخاطب ناموفق بود."
                    }
                }
            },
            onMessage = {
                val target = selectedProfile!!
                scope.launch {
                    try {
                        val conversationId = ConversationRepository.openPersonalConversation(target.userId)
                        refreshConversations()
                        openedConversation = conversations.firstOrNull { it.id == conversationId }
                            ?: ConversationItem(
                                conversationId,
                                target.displayName ?: target.username ?: "گفتگوی خصوصی",
                                "گفتگوی خصوصی",
                                "personal",
                                target.avatarUrl,
                                target.userId
                            )
                        selectedProfile = null
                    } catch (e: Exception) {
                        if (e is CancellationException) throw e
                        error = e.message ?: "شروع گفتگوی خصوصی ناموفق بود."
                        selectedProfile = null
                    }
                }
            }
        )
        return
    }

    if (creatingConversation && userId != null) {
        TexraCreateConversationScreen(
            userId = userId,
            onBack = { creatingConversation = false },
            onCreated = { id, title, type, avatarUrl ->
                scope.launch {
                    refreshConversations()
                    openedConversation = ConversationItem(
                        id = id,
                        title = title,
                        subtitle = if (type == "group") "گروه" else "کانال",
                        type = type,
                        avatarUrl = avatarUrl
                    )
                    creatingConversation = false
                }
            }
        )
        return
    }

    if (openedConversation != null && userId != null) {
        TexraChatScreen(
            conversation = openedConversation!!,
            currentUserId = userId,
            onBack = { openedConversation = null }
        )
        return
    }



    LaunchedEffect(userId) {
        refreshConversations()
    }

    MaterialTheme {
        Scaffold(
            containerColor = Color.Transparent,
            bottomBar = {
                NavigationBar(
                    containerColor = Color(0x66EAF8FF),
                    contentColor = Color(0xFF07558F),
                    modifier = Modifier.border(1.dp, Color(0x99FFFFFF), RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))
                ) {
                    HomeTab.entries.forEach { tab ->
                        val icon = when (tab) {
                            HomeTab.Chats -> Icons.Default.Chat
                            HomeTab.Contacts -> Icons.Default.Contacts
                            HomeTab.Settings -> Icons.Default.Settings
                            HomeTab.Profile -> Icons.Default.Person
                        }
                        NavigationBarItem(
                            selected = selectedTab == tab,
                            onClick = {
                                selectedTab = tab
                                if (tab == HomeTab.Profile && userId != null) {
                                    scope.launch {
                                        try {
                                            selectedProfile = ConversationRepository.loadProfile(userId)
                                            selectedProfileIsOwn = true
                                            selectedProfileIsContact = false
                                            selectedProfileIsBlocked = false
                                        } catch (e: Exception) {
                                            if (e is CancellationException) throw e
                                            error = e.message ?: "دریافت پروفایل ناموفق بود."
                                        }
                                    }
                                }
                            },
                            icon = { Icon(icon, contentDescription = tab.title) },
                            label = { Text(tab.title, fontSize = 10.sp) }
                        )
                    }
                }
            }
        ) { padding ->
            Column(
                modifier = Modifier.fillMaxSize().padding(padding)
                    .background(Brush.verticalGradient(listOf(Color(0xFFBDEEFF), Color(0xFF58B8F4), Color(0xFF1678D2)))).padding(horizontal = 18.dp)
            ) {
                Spacer(Modifier.height(18.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column {
                        Text("TEXRA", color = Color.White, fontSize = 25.sp, fontWeight = FontWeight.Black)
                        Text(selectedTab.title, color = Color(0xFFE7F8FF), fontSize = 13.sp)
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(
                            onClick = { creatingConversation = true },
                            enabled = userId != null
                        ) {
                            Icon(Icons.Default.Add, contentDescription = "ساخت گروه یا کانال", tint = blue)
                        }
                        IconButton(
                            onClick = { scope.launch { refreshConversations() } },
                            enabled = !loading
                        ) {
                            Icon(Icons.Default.Refresh, contentDescription = "تازه‌سازی گفتگوها", tint = blue)
                        }
                        Box(
                            modifier = Modifier.size(42.dp).background(Color(0x66FFFFFF), CircleShape).border(1.dp, Color(0xCCFFFFFF), CircleShape),
                            contentAlignment = Alignment.Center
                        ) {
                            Text("T", color = blue, fontWeight = FontWeight.Bold, fontSize = 20.sp)
                        }
                    }
                }
                Spacer(Modifier.height(18.dp))

                when (selectedTab) {
                    HomeTab.Chats -> {
                        OutlinedTextField(
                            value = search,
                            onValueChange = { search = it },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                            placeholder = { Text("جستجو در گفتگوها", color = Color(0xFF47799B)) },
                            leadingIcon = { Icon(Icons.Default.Search, null, tint = Color(0xFF167FC2)) },
                            shape = RoundedCornerShape(20.dp),
                            colors = androidx.compose.material3.OutlinedTextFieldDefaults.colors(
                                focusedTextColor = Color(0xFF123D5B),
                                unfocusedTextColor = Color(0xFF123D5B),
                                focusedBorderColor = Color.White,
                                unfocusedBorderColor = Color(0x99FFFFFF),
                                focusedContainerColor = Color(0x77FFFFFF),
                                unfocusedContainerColor = Color(0x55FFFFFF),
                                cursorColor = Color(0xFF167FC2)
                            )
                        )
                        Spacer(Modifier.height(12.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("همه", "خصوصی", "گروه‌ها", "کانال‌ها").forEach { filter ->
                                val active = chatFilter == filter
                                Surface(
                                    color = if (active) Color(0xEEFFFFFF) else Color(0x44FFFFFF),
                                    shape = RoundedCornerShape(50),
                                    modifier = Modifier.border(1.dp, Color(0x99FFFFFF), RoundedCornerShape(50))
                                        .clickable { chatFilter = filter }
                                ) {
                                    Text(
                                        filter,
                                        color = if (active) Color(0xFF126AA6) else Color.White,
                                        fontSize = 12.sp,
                                        fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                                        modifier = Modifier.padding(horizontal = 15.dp, vertical = 8.dp)
                                    )
                                }
                            }
                        }
                        Spacer(Modifier.height(14.dp))
                        when {
                            loading -> Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
                                CircularProgressIndicator(color = blue)
                            }
                            error != null -> Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
                                Text(error ?: "", color = Color(0xFFFFB4AB))
                            }
                            conversations.isEmpty() -> Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
                                Column(
                                    modifier = Modifier.fillMaxWidth().background(Color(0x55FFFFFF), RoundedCornerShape(30.dp))
                                        .border(1.dp, Color(0xCCFFFFFF), RoundedCornerShape(30.dp)).padding(26.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally
                                ) {
                                    Box(Modifier.size(76.dp).background(Color(0xAAFFFFFF), CircleShape)
                                        .border(1.dp, Color.White, CircleShape), contentAlignment = Alignment.Center) {
                                        Icon(Icons.Default.Chat, contentDescription = null, tint = Color(0xFF1686C9), modifier = Modifier.size(34.dp))
                                    }
                                    Spacer(Modifier.height(18.dp))
                                    Text("اینجا جای گفتگوهای توئه", color = Color(0xFF124C73), fontSize = 19.sp, fontWeight = FontWeight.Bold)
                                    Spacer(Modifier.height(8.dp))
                                    Text("هنوز گفتگویی نداری. اولین گفتگوت رو شروع کن!", color = Color(0xFF356B8D), fontSize = 13.sp)
                                    Spacer(Modifier.height(20.dp))
                                    Surface(
                                        color = Color(0xFF168BD0),
                                        shape = RoundedCornerShape(18.dp),
                                        modifier = Modifier.clickable { creatingConversation = true }
                                    ) {
                                        Row(Modifier.padding(horizontal = 20.dp, vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
                                            Icon(Icons.Default.Add, contentDescription = null, tint = Color.White)
                                            Spacer(Modifier.width(8.dp))
                                            Text("شروع گفتگوی جدید", color = Color.White, fontWeight = FontWeight.Bold)
                                        }
                                    }
                                }
                            }
                            else -> LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                val visibleConversations = conversations.filter { item ->
                                    item.title.contains(search, ignoreCase = true) && when (chatFilter) {
                                        "خصوصی" -> item.type == "personal"
                                        "گروه‌ها" -> item.type == "group"
                                        "کانال‌ها" -> item.type == "channel"
                                        else -> true
                                    }
                                }
                                items(visibleConversations, key = { it.id }) { item ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth()
                                            .background(Color(0x66FFFFFF), RoundedCornerShape(20.dp))
                                            .border(1.dp, Color(0xCCFFFFFF), RoundedCornerShape(20.dp))
                                            .clickable { openedConversation = item }
                                            .padding(14.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Box(
                                            modifier = Modifier.size(48.dp).background(Color(0x88FFFFFF), CircleShape).border(1.dp, Color(0xCCFFFFFF), CircleShape),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Text(item.title.take(1), color = Color(0xFF147FC6), fontSize = 20.sp, fontWeight = FontWeight.Bold)
                                        }
                                        Column(Modifier.weight(1f).padding(start = 12.dp)) {
                                            Text(item.title, color = Color(0xFF124C73), fontWeight = FontWeight.SemiBold)
                                            Text(item.subtitle, color = Color(0xFF47799B), fontSize = 12.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }
                    HomeTab.Contacts -> if (userId != null) TexraContactsScreen(userId, onOpenProfile = { profile, saved ->
                        scope.launch {
                            try {
                                selectedProfile = ConversationRepository.loadProfile(profile.userId)
                                selectedProfileIsContact = saved
                                selectedProfileIsOwn = false
                                selectedProfileIsBlocked = ConversationRepository.isUserBlocked(userId, profile.userId)
                            } catch (e: Exception) {
                                if (e is CancellationException) throw e
                                error = e.message ?: "دریافت پروفایل ناموفق بود."
                            }
                        }
                    }) else SectionPlaceholder("مخاطبین", "ابتدا وارد حساب شو.")
                    HomeTab.Settings -> SectionPlaceholder("تنظیمات", "تنظیمات اعلان‌ها، حریم خصوصی و ظاهر در حال انتقال به نسخهٔ بومی است.")
                    HomeTab.Profile -> {
                        SectionPlaceholder("حساب TEXRA", userEmail)
                        Spacer(Modifier.height(18.dp))
                        Surface(
                            color = Color(0x66FFFFFF),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth().border(1.dp, Color(0x99FFFFFF), RoundedCornerShape(14.dp)).clickable(onClick = onSignOut)
                        ) {
                            Text("خروج از حساب", color = Color.White, modifier = Modifier.padding(16.dp), fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionPlaceholder(title: String, subtitle: String) {
    Box(Modifier.fillMaxWidth().height(300.dp), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(title, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            Text(subtitle, color = Color(0xFF9FB5D5), fontSize = 13.sp)
        }
    }
}
