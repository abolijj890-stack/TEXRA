package com.texra.messenger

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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun TexraContactsScreen(userId: String, onOpenProfile: (TexraProfileDto, Boolean) -> Unit) {
    val navy = Color(0xFF080E1B)
    val panel = Color(0xFF111D30)
    val blue = Color(0xFF55C8FF)
    var query by remember { mutableStateOf("") }
    var contacts by remember { mutableStateOf<List<TexraProfileDto>>(emptyList()) }
    var results by remember { mutableStateOf<List<TexraProfileDto>>(emptyList()) }
    var loadingContacts by remember { mutableStateOf(true) }
    var searching by remember { mutableStateOf(false) }
    var busyUserId by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var notice by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val savedIds = remember(contacts) { contacts.map { it.userId }.toSet() }

    suspend fun reloadContacts() {
        try {
            contacts = ConversationRepository.loadContacts(userId)
            error = null
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            error = e.message ?: "دریافت مخاطبین ناموفق بود."
        } finally {
            loadingContacts = false
        }
    }

    LaunchedEffect(userId) { reloadContacts() }

    LaunchedEffect(query, userId) {
        val clean = query.trim()
        if (clean.length < 2) {
            results = emptyList()
            searching = false
            return@LaunchedEffect
        }
        delay(300)
        searching = true
        try {
            results = ConversationRepository.searchUsers(clean)
                .filter { it.userId != userId }
            error = null
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            results = emptyList()
            error = e.message ?: "جستجوی کاربران ناموفق بود."
        } finally {
            searching = false
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().background(navy).padding(horizontal = 16.dp)
    ) {
        Spacer(Modifier.height(14.dp))
        OutlinedTextField(
            value = query,
            onValueChange = { query = it; notice = null },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            placeholder = { Text("جستجوی نام یا شناسهٔ کاربری", color = Color(0xFF8194B2)) },
            shape = RoundedCornerShape(16.dp)
        )
        Spacer(Modifier.height(12.dp))
        if (notice != null) {
            Text(notice!!, color = Color(0xFF83E6B0), fontSize = 12.sp)
            Spacer(Modifier.height(8.dp))
        }
        if (error != null) {
            Text(error!!, color = Color(0xFFFFB4AB), fontSize = 12.sp)
            Spacer(Modifier.height(8.dp))
        }
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (query.trim().length >= 2) {
                item {
                    Text("نتایج جستجو", color = blue, fontWeight = FontWeight.Bold)
                }
                if (searching) {
                    item { Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = blue)
                    } }
                } else if (results.isEmpty()) {
                    item { Text("کاربری با این عبارت پیدا نشد.", color = Color(0xFF9FB5D5), modifier = Modifier.padding(vertical = 12.dp)) }
                } else {
                    items(results, key = { it.userId }) { profile ->
                        Row(
                            modifier = Modifier.fillMaxWidth().background(panel, RoundedCornerShape(16.dp)).clickable { onOpenProfile(profile, savedIds.contains(profile.userId)) }.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Box(
                                modifier = Modifier.size(42.dp).background(Color(0xFF1C3B5C), CircleShape),
                                contentAlignment = Alignment.Center
                            ) {
                                Text((profile.displayName ?: profile.username ?: "T").take(1), color = blue, fontWeight = FontWeight.Bold)
                            }
                            Column(Modifier.weight(1f).padding(start = 10.dp)) {
                                Text(profile.displayName ?: "کاربر TEXRA", color = Color.White, fontWeight = FontWeight.SemiBold)
                                Text("@${profile.username ?: "بدون شناسه"}", color = Color(0xFF9FB5D5), fontSize = 12.sp)
                            }
                            if (savedIds.contains(profile.userId)) {
                                Text("ذخیره‌شده ✓", color = Color(0xFF83E6B0), fontSize = 11.sp)
                            } else {
                                Button(
                                    enabled = busyUserId == null,
                                    onClick = {
                                        scope.launch {
                                            busyUserId = profile.userId
                                            try {
                                                ConversationRepository.addContact(userId, profile.userId)
                                                reloadContacts()
                                                notice = "مخاطب به فهرستت اضافه شد."
                                            } catch (e: Exception) {
                                                error = e.message ?: "افزودن مخاطب ناموفق بود."
                                            } finally {
                                                busyUserId = null
                                            }
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = blue, contentColor = navy),
                                    contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                                ) {
                                    Text(if (busyUserId == profile.userId) "..." else "افزودن", fontSize = 11.sp)
                                }
                            }
                        }
                    }
                }
                item { Spacer(Modifier.height(8.dp)) }
            }

            item {
                Text("مخاطبین ذخیره‌شده", color = blue, fontWeight = FontWeight.Bold)
            }
            if (loadingContacts) {
                item { Box(Modifier.fillMaxWidth().padding(18.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = blue)
                } }
            } else if (contacts.isEmpty()) {
                item { Text("هنوز مخاطبی ذخیره نکرده‌ای. با جستجوی شناسه می‌توانی افراد را اضافه کنی.", color = Color(0xFF9FB5D5), fontSize = 12.sp, modifier = Modifier.padding(vertical = 12.dp)) }
            } else {
                items(contacts, key = { "saved-${it.userId}" }) { profile ->
                    Row(
                        modifier = Modifier.fillMaxWidth().background(panel, RoundedCornerShape(16.dp)).clickable { onOpenProfile(profile) }.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            modifier = Modifier.size(42.dp).background(Color(0xFF1C3B5C), CircleShape),
                            contentAlignment = Alignment.Center
                        ) {
                            Text((profile.displayName ?: profile.username ?: "T").take(1), color = blue, fontWeight = FontWeight.Bold)
                        }
                        Column(Modifier.weight(1f).padding(start = 10.dp)) {
                            Text(profile.displayName ?: "کاربر TEXRA", color = Color.White, fontWeight = FontWeight.SemiBold)
                            Text("@${profile.username ?: "بدون شناسه"}", color = Color(0xFF9FB5D5), fontSize = 12.sp)
                        }
                        Text("✓", color = Color(0xFF83E6B0), fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}
