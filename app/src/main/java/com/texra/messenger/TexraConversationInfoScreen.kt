package com.texra.messenger

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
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
import coil.compose.AsyncImage
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
fun TexraConversationInfoScreen(
    conversation: ConversationItem,
    currentUserId: String,
    onBack: () -> Unit
) {
    val navy = Color(0xFF080E1B)
    val panel = Color(0xFF111D30)
    val blue = Color(0xFF55C8FF)
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var details by remember(conversation.id) { mutableStateOf<TexraConversationDetailsDto?>(null) }
    var members by remember(conversation.id) { mutableStateOf<List<TexraConversationMemberView>>(emptyList()) }
    var loading by remember(conversation.id) { mutableStateOf(true) }
    var error by remember(conversation.id) { mutableStateOf<String?>(null) }
    var inviteUrl by remember(conversation.id) { mutableStateOf<String?>(null) }
    var makingInvite by remember { mutableStateOf(false) }
    var copied by remember { mutableStateOf(false) }

    LaunchedEffect(conversation.id) {
        loading = true
        try {
            val result = ConversationRepository.loadConversationInfo(conversation.id)
            details = result.first
            members = result.second
            error = null
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            error = e.message ?: "دریافت اطلاعات گفتگو ناموفق بود."
        } finally {
            loading = false
        }
    }

    val myRole = members.firstOrNull { it.userId == currentUserId }?.role ?: "member"
    val canInvite = myRole == "owner" || myRole == "admin"
    val isChannel = conversation.type == "channel"

    Column(Modifier.fillMaxSize().background(navy)) {
        Row(
            Modifier.fillMaxWidth().background(panel).padding(horizontal = 8.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "بازگشت", tint = Color.White)
            }
            Column(Modifier.weight(1f)) {
                Text(if (isChannel) "اطلاعات کانال" else "اطلاعات گروه", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                Text("مشخصات و اعضا", color = Color(0xFF9FB5D5), fontSize = 11.sp)
            }
        }

        when {
            loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = blue)
            }
            error != null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text(error ?: "خطا", color = Color(0xFFFFB4AB), modifier = Modifier.padding(24.dp))
            }
            else -> LazyColumn(
                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                item {
                    Surface(color = panel, shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                        Column(
                            Modifier.fillMaxWidth().padding(18.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            if (!details?.avatarUrl.isNullOrBlank()) {
                                AsyncImage(
                                    model = details?.avatarUrl,
                                    contentDescription = "تصویر گفتگو",
                                    modifier = Modifier.size(82.dp).background(Color(0xFF1C3B5C), CircleShape),
                                )
                            } else {
                                Box(Modifier.size(82.dp).background(Color(0xFF1C3B5C), CircleShape), contentAlignment = Alignment.Center) {
                                    Text(conversation.title.take(1), color = blue, fontSize = 30.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                            Text(details?.title ?: conversation.title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 20.sp)
                            Text(details?.description?.takeIf { it.isNotBlank() } ?: "توضیحی ثبت نشده است.", color = Color(0xFF9FB5D5), fontSize = 13.sp)
                            Text(
                                "${if (isChannel) "کانال" else "گروه"} · ${members.size} عضو · ${roleLabel(myRole)}",
                                color = blue,
                                fontSize = 12.sp
                            )
                        }
                    }
                }
                if (isChannel) {
                    item {
                        Surface(color = panel, shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(if (details?.isPublic == true) "🌐 کانال عمومی" else "🔒 کانال خصوصی", color = Color.White, fontWeight = FontWeight.Bold)
                                Text(
                                    if (details?.isPublic == true) "شناسه: @${details?.username ?: "ثبت نشده"}"
                                    else "این کانال خصوصی است و با لینک دعوت می‌توان به آن پیوست.",
                                    color = Color(0xFF9FB5D5),
                                    fontSize = 12.sp
                                )
                            }
                        }
                    }
                }
                if (canInvite) {
                    item {
                        Surface(color = panel, shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("لینک دعوت", color = Color.White, fontWeight = FontWeight.Bold)
                                Text("فقط مالک یا مدیر می‌تواند لینک دعوت بسازد.", color = Color(0xFF9FB5D5), fontSize = 12.sp)
                                Button(
                                    onClick = {
                                        scope.launch {
                                            makingInvite = true
                                            error = null
                                            try {
                                                val code = ConversationRepository.createConversationInvite(conversation.id)
                                                inviteUrl = "https://abolijj890-stack.github.io/TEXRA/?invite=$code"
                                                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                                clipboard.setPrimaryClip(ClipData.newPlainText("لینک دعوت TEXRA", inviteUrl))
                                                copied = true
                                            } catch (e: Exception) {
                                                error = e.message ?: "ساخت لینک دعوت ناموفق بود."
                                            } finally {
                                                makingInvite = false
                                            }
                                        }
                                    },
                                    enabled = !makingInvite,
                                    modifier = Modifier.fillMaxWidth(),
                                    colors = ButtonDefaults.buttonColors(containerColor = blue, contentColor = navy)
                                ) {
                                    if (makingInvite) CircularProgressIndicator(modifier = Modifier.size(18.dp), color = navy, strokeWidth = 2.dp)
                                    else {
                                        Icon(Icons.Default.ContentCopy, contentDescription = null)
                                        Spacer(Modifier.size(8.dp))
                                        Text(if (copied) "لینک ساخته و کپی شد ✓" else "ساخت و کپی لینک دعوت")
                                    }
                                }
                                inviteUrl?.let { Text(it, color = blue, fontSize = 11.sp) }
                            }
                        }
                    }
                }
                item {
                    Text("اعضای گفتگو · ${members.size}", color = blue, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 8.dp))
                }
                items(members, key = { it.userId }) { member ->
                    Row(
                        Modifier.fillMaxWidth().background(panel, RoundedCornerShape(15.dp)).padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (!member.avatarUrl.isNullOrBlank()) {
                            AsyncImage(model = member.avatarUrl, contentDescription = null, modifier = Modifier.size(42.dp).background(Color(0xFF1C3B5C), CircleShape))
                        } else {
                            Box(Modifier.size(42.dp).background(Color(0xFF1C3B5C), CircleShape), contentAlignment = Alignment.Center) {
                                Text(member.displayName.take(1), color = blue, fontWeight = FontWeight.Bold)
                            }
                        }
                        Column(Modifier.weight(1f).padding(start = 10.dp)) {
                            Text(member.displayName, color = Color.White, fontWeight = FontWeight.SemiBold)
                            Text(member.username?.let { "@$it" } ?: "عضو TEXRA", color = Color(0xFF9FB5D5), fontSize = 11.sp)
                        }
                        Text(roleLabel(member.role), color = blue, fontSize = 11.sp)
                    }
                }
                item { Spacer(Modifier.height(20.dp)) }
            }
        }
    }
}

private fun roleLabel(role: String): String = when (role) {
    "owner" -> "مالک"
    "admin" -> "مدیر"
    else -> "عضو"
}
