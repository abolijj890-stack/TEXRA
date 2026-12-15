package com.texra.messenger

import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.rpc
import io.github.jan.supabase.storage.storage
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlin.time.Duration.Companion.minutes

@Serializable
data class MembershipDto(
    @SerialName("conversation_id") val conversationId: String,
    @SerialName("user_id") val userId: String
)

@Serializable
data class ConversationDto(
    val id: String,
    val title: String? = null,
    @SerialName("conversation_type") val conversationType: String,
    val description: String? = null,
    val username: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("created_at") val createdAt: String? = null
)

@Serializable
data class TexraProfileDto(
    @SerialName("user_id") val userId: String,
    val username: String? = null,
    @SerialName("display_name") val displayName: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    val bio: String? = null,
    @SerialName("avatar_background_url") val avatarBackgroundUrl: String? = null,
    @SerialName("music_url") val musicUrl: String? = null,
    @SerialName("music_name") val musicName: String? = null,
    @SerialName("first_name") val firstName: String? = null,
    @SerialName("last_name") val lastName: String? = null,
    @SerialName("birth_date") val birthDate: String? = null,
    @SerialName("channel_id") val channelId: String? = null,
    @SerialName("channel_name") val channelName: String? = null,
    @SerialName("channel_members") val channelMembers: Int? = null,
    @SerialName("channel_last_post") val channelLastPost: String? = null
)

data class ConversationItem(
    val id: String,
    val title: String,
    val subtitle: String,
    val type: String,
    val avatarUrl: String?,
    val peerUserId: String? = null
)

@Serializable
data class TexraProfileEditDto(
    @SerialName("display_name") val displayName: String,
    @SerialName("first_name") val firstName: String,
    @SerialName("last_name") val lastName: String,
    @SerialName("birth_date") val birthDate: String?,
    val username: String,
    val bio: String,
    @SerialName("avatar_url") val avatarUrl: String?,
    @SerialName("avatar_background_url") val avatarBackgroundUrl: String?,
    @SerialName("music_url") val musicUrl: String?,
    @SerialName("music_name") val musicName: String?
)

@Serializable
data class TexraConversationDetailsDto(
    val id: String,
    val title: String? = null,
    @SerialName("conversation_type") val conversationType: String,
    val description: String? = null,
    val username: String? = null,
    @SerialName("is_public") val isPublic: Boolean = false,
    @SerialName("invite_code") val inviteCode: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("created_by") val createdBy: String
)

@Serializable
data class TexraConversationMemberDto(
    @SerialName("user_id") val userId: String,
    val role: String,
    @SerialName("joined_at") val joinedAt: String
)

data class TexraConversationMemberView(
    val userId: String,
    val role: String,
    val joinedAt: String,
    val displayName: String,
    val username: String?,
    val avatarUrl: String?
)

object ConversationRepository {
    suspend fun uploadProfileMedia(userId: String, bytes: ByteArray, extension: String): String {
        require(bytes.isNotEmpty()) { "فایل انتخاب‌شده خالی است." }
        require(bytes.size <= 15 * 1024 * 1024) { "حجم فایل نباید بیشتر از ۱۵ مگابایت باشد." }
        val safeExtension = extension.lowercase().filter { it.isLetterOrDigit() }.take(8)
        require(safeExtension.isNotBlank()) { "فرمت فایل معتبر نیست." }
        val path = "${userId}/profile/${java.util.UUID.randomUUID()}.${safeExtension}"
        val bucket = TexraSupabase.client.storage["texra-media"]
        bucket.upload(path, bytes) { upsert = false }
        return bucket.publicUrl(path)
    }

    suspend fun uploadConversationAvatar(userId: String, bytes: ByteArray, extension: String): String {
        require(bytes.isNotEmpty()) { "فایل انتخاب‌شده خالی است." }
        require(bytes.size <= 5 * 1024 * 1024) { "حجم تصویر نباید بیشتر از ۵ مگابایت باشد." }
        val safeExtension = extension.lowercase().filter { it.isLetterOrDigit() }.take(8)
        require(safeExtension.isNotBlank()) { "فرمت فایل معتبر نیست." }
        val path = "${userId}/conversations/${java.util.UUID.randomUUID()}.${safeExtension}"
        val bucket = TexraSupabase.client.storage["texra-media"]
        bucket.upload(path, bytes) { upsert = false }
        return bucket.publicUrl(path)
    }

    suspend fun createConversation(
        memberIds: List<String>,
        title: String,
        type: String,
        description: String?,
        avatarUrl: String?,
        isPublic: Boolean,
        username: String?
    ): String {
        require(type == "group" || type == "channel") { "نوع گفتگو معتبر نیست." }
        val params = buildJsonObject {
            put("p_member_ids", kotlinx.serialization.json.JsonArray(memberIds.map { kotlinx.serialization.json.JsonPrimitive(it) }))
            put("p_title", title)
            put("p_type", type)
            put("p_description", description?.let { kotlinx.serialization.json.JsonPrimitive(it) } ?: kotlinx.serialization.json.JsonNull)
            put("p_avatar_url", avatarUrl?.let { kotlinx.serialization.json.JsonPrimitive(it) } ?: kotlinx.serialization.json.JsonNull)
            put("p_is_public", isPublic)
            put("p_username", username?.let { kotlinx.serialization.json.JsonPrimitive(it) } ?: kotlinx.serialization.json.JsonNull)
        }
        return TexraSupabase.client.postgrest.rpc(
            "texra_create_conversation_v2",
            parameters = params
        ).decodeAs<String>()
    }

    suspend fun loadConversationInfo(conversationId: String): Pair<TexraConversationDetailsDto, List<TexraConversationMemberView>> {
        val details = TexraSupabase.client.from("conversations")
            .select { filter { eq("id", conversationId) } }
            .decodeList<TexraConversationDetailsDto>()
            .firstOrNull() ?: error("گفتگو پیدا نشد.")
        val members = TexraSupabase.client.from("conversation_members")
            .select { filter { eq("conversation_id", conversationId) } }
            .decodeList<TexraConversationMemberDto>()
            .sortedBy { it.joinedAt }
        val ids = members.map { it.userId }
        val profiles = if (ids.isEmpty()) emptyList() else TexraSupabase.client.from("texra_profiles")
            .select(columns = Columns.list("user_id,username,display_name,avatar_url,bio,avatar_background_url,music_url,music_name,first_name,last_name,birth_date,channel_id,channel_name,channel_members,channel_last_post")) { filter { isIn("user_id", ids) } }
            .decodeList<TexraProfileDto>()
        val byId = profiles.associateBy { it.userId }
        val views = members.map { member ->
            val profile = byId[member.userId]
            TexraConversationMemberView(
                userId = member.userId,
                role = member.role,
                joinedAt = member.joinedAt,
                displayName = profile?.displayName?.takeIf { it.isNotBlank() }
                    ?: profile?.username?.takeIf { it.isNotBlank() } ?: "کاربر TEXRA",
                username = profile?.username,
                avatarUrl = profile?.avatarUrl
            )
        }
        return details to views
    }

    suspend fun manageConversation(
        conversationId: String,
        action: String,
        targetUserId: String? = null,
        value: String? = null
    ): String {
        return TexraSupabase.client.postgrest.rpc(
            "texra_manage_conversation",
            parameters = buildJsonObject {
                put("p_conversation_id", conversationId)
                put("p_action", action)
                put("p_target_user_id", targetUserId?.let { kotlinx.serialization.json.JsonPrimitive(it) } ?: kotlinx.serialization.json.JsonNull)
                put("p_value", value?.let { kotlinx.serialization.json.JsonPrimitive(it) } ?: kotlinx.serialization.json.JsonNull)
            }
        ).decodeAs<String>()
    }

    suspend fun createConversationInvite(conversationId: String): String {
        return TexraSupabase.client.postgrest.rpc(
            "texra_manage_conversation",
            parameters = buildJsonObject {
                put("p_conversation_id", conversationId)
                put("p_action", "invite")
                put("p_target_user_id", kotlinx.serialization.json.JsonNull)
                put("p_value", kotlinx.serialization.json.JsonNull)
            }
        ).decodeAs<String>()
    }

    suspend fun updateProfile(userId: String, edit: TexraProfileEditDto): TexraProfileDto {
        TexraSupabase.client.from("texra_profiles").update({
            set("display_name", edit.displayName)
            set("first_name", edit.firstName)
            set("last_name", edit.lastName)
            set("birth_date", edit.birthDate)
            set("username", edit.username)
            set("bio", edit.bio)
            set("avatar_url", edit.avatarUrl)
            set("avatar_background_url", edit.avatarBackgroundUrl)
            set("music_url", edit.musicUrl)
            set("music_name", edit.musicName)
        }) { filter { eq("user_id", userId) } }
        return loadProfile(userId)
    }

    suspend fun loadProfile(userId: String): TexraProfileDto {
        return TexraSupabase.client.from("texra_profiles")
            .select(columns = Columns.list("user_id,username,display_name,avatar_url,bio,avatar_background_url,music_url,music_name,first_name,last_name,birth_date,channel_id,channel_name,channel_members,channel_last_post")) { filter { eq("user_id", userId) } }
            .decodeList<TexraProfileDto>()
            .firstOrNull() ?: error("پروفایل کاربر پیدا نشد.")
    }

    suspend fun searchUsers(query: String): List<TexraProfileDto> {
        val cleanQuery = query.trim().removePrefix("@")
        if (cleanQuery.length < 2) return emptyList()
        return TexraSupabase.client.postgrest.rpc(
            "texra_search_users",
            parameters = buildJsonObject { put("p_query", cleanQuery) }
        ).decodeList<TexraProfileDto>()
    }

    suspend fun loadContacts(userId: String): List<TexraProfileDto> {
        val ids = TexraSupabase.client.from("texra_contacts")
            .select { filter { eq("owner_id", userId) } }
            .decodeList<TexraContactDto>()
            .map { it.contactUserId }
        if (ids.isEmpty()) return emptyList()
        return TexraSupabase.client.from("texra_profiles")
            .select(columns = Columns.list("user_id,username,display_name,avatar_url,bio,avatar_background_url,music_url,music_name,first_name,last_name,birth_date,channel_id,channel_name,channel_members,channel_last_post")) { filter { isIn("user_id", ids) } }
            .decodeList<TexraProfileDto>()
    }

    suspend fun isUserBlocked(blockerId: String, blockedId: String): Boolean {
        return TexraSupabase.client.from("texra_user_blocks")
            .select { filter { eq("blocker_id", blockerId); eq("blocked_id", blockedId) } }
            .decodeList<TexraBlockDto>().isNotEmpty()
    }

    suspend fun blockUser(blockerId: String, blockedId: String) {
        TexraSupabase.client.from("texra_user_blocks").insert(
            NewTexraBlockDto(blockerId = blockerId, blockedId = blockedId)
        )
    }

    suspend fun unblockUser(blockerId: String, blockedId: String) {
        TexraSupabase.client.from("texra_user_blocks").delete {
            filter { eq("blocker_id", blockerId); eq("blocked_id", blockedId) }
        }
    }

    suspend fun submitUserReport(reporterId: String, targetId: String, targetName: String, reason: String) {
        TexraSupabase.client.from("texra_admin_reports").insert(
            NewTexraAdminReportDto(
                reporterId = reporterId,
                targetType = "user",
                targetId = targetId,
                reason = reason.take(120),
                details = "گزارش از پروفایل کاربر: $targetName"
            )
        )
    }

    suspend fun addContact(ownerId: String, contactUserId: String) {
        TexraSupabase.client.from("texra_contacts").insert(
            NewTexraContactDto(ownerId = ownerId, contactUserId = contactUserId)
        )
    }

    suspend fun removeContact(ownerId: String, contactUserId: String) {
        TexraSupabase.client.from("texra_contacts").delete {
            filter {
                eq("owner_id", ownerId)
                eq("contact_user_id", contactUserId)
            }
        }
    }

    suspend fun openPersonalConversation(otherUserId: String): String {
        return TexraSupabase.client.postgrest.rpc(
            "texra_open_personal_conversation",
            parameters = buildJsonObject { put("p_other_user_id", otherUserId) }
        ).decodeAs<String>()
    }

    suspend fun loadForUser(userId: String): List<ConversationItem> {
        val client = TexraSupabase.client
        val memberships = client.from("conversation_members")
            .select { filter { eq("user_id", userId) } }
            .decodeList<MembershipDto>()

        val items = mutableListOf<ConversationItem>()
        for (membership in memberships) {
            val conversation = client.from("conversations")
                .select { filter { eq("id", membership.conversationId) } }
                .decodeList<ConversationDto>()
                .firstOrNull() ?: continue

            val type = conversation.conversationType
            var title = conversation.title?.takeIf { it.isNotBlank() }
            var avatar = conversation.avatarUrl
            var peerUserId: String? = null

            if (type == "personal") {
                val peerMembership = client.from("conversation_members")
                    .select {
                        filter {
                            eq("conversation_id", membership.conversationId)
                            neq("user_id", userId)
                        }
                    }
                    .decodeList<MembershipDto>()
                    .firstOrNull()

                peerUserId = peerMembership?.userId
                if (peerUserId != null) {
                    val peer = client.from("texra_profiles")
                        .select(columns = Columns.list("user_id,username,display_name,avatar_url,bio,avatar_background_url,music_url,music_name,first_name,last_name,birth_date,channel_id,channel_name,channel_members,channel_last_post")) { filter { eq("user_id", peerUserId) } }
                        .decodeList<TexraProfileDto>()
                        .firstOrNull()
                    title = peer?.displayName?.takeIf { it.isNotBlank() }
                        ?: peer?.username?.takeIf { it.isNotBlank() }
                        ?: title
                    avatar = peer?.avatarUrl ?: avatar
                }
            }

            val resolvedTitle = title ?: when (type) {
                "group" -> "گروه بدون نام"
                "channel" -> "کانال بدون نام"
                else -> "گفتگوی خصوصی"
            }
            val subtitle = when (type) {
                "group" -> "گروه"
                "channel" -> "کانال"
                else -> "گفتگوی خصوصی"
            }
            items += ConversationItem(
                id = conversation.id,
                title = resolvedTitle,
                subtitle = subtitle,
                type = type,
                avatarUrl = avatar,
                peerUserId = peerUserId
            )
        }
        return items
    }
}

@Serializable
data class TexraContactDto(
    @SerialName("contact_user_id") val contactUserId: String
)

@Serializable
data class NewTexraContactDto(
    @SerialName("owner_id") val ownerId: String,
    @SerialName("contact_user_id") val contactUserId: String
)

@Serializable
data class TexraMessageDto(
    val id: String,
    @SerialName("conversation_id") val conversationId: String,
    @SerialName("sender_id") val senderId: String,
    val body: String,
    @SerialName("created_at") val createdAt: String,
    @SerialName("message_type") val messageType: String = "text",
    @SerialName("media_url") val mediaUrl: String? = null,
    @SerialName("media_name") val mediaName: String? = null,
    @SerialName("media_mime_type") val mediaMimeType: String? = null,
    @SerialName("media_size") val mediaSize: Long? = null,
    @SerialName("reply_to") val replyTo: String? = null,
    @SerialName("deleted_for_all_at") val deletedForAllAt: String? = null
)

@Serializable
data class NewTexraMessageDto(
    @SerialName("conversation_id") val conversationId: String,
    @SerialName("sender_id") val senderId: String,
    val body: String,
    @SerialName("message_type") val messageType: String = "text",
    @SerialName("media_url") val mediaUrl: String? = null,
    @SerialName("media_name") val mediaName: String? = null,
    @SerialName("media_mime_type") val mediaMimeType: String? = null,
    @SerialName("media_size") val mediaSize: Long? = null,
    @SerialName("reply_to") val replyTo: String? = null
)

@Serializable
data class TexraMessageReactionDto(
    @SerialName("message_id") val messageId: String,
    @SerialName("user_id") val userId: String,
    val reaction: String
)

data class ChatMessage(
    val id: String,
    val senderId: String,
    val body: String,
    val createdAt: String,
    val mine: Boolean,
    val messageType: String = "text",
    val mediaUrl: String? = null,
    val mediaName: String? = null,
    val mediaMimeType: String? = null,
    val mediaSize: Long? = null,
    val reactionCounts: Map<String, Int> = emptyMap(),
    val myReactions: Set<String> = emptySet(),
    val replyTo: String? = null,
    val replyPreview: String? = null
)

object ChatRepository {
    suspend fun loadMessages(conversationId: String, currentUserId: String): List<ChatMessage> {
        val rawMessages = TexraSupabase.client.from("messages")
            .select { filter { eq("conversation_id", conversationId) } }
            .decodeList<TexraMessageDto>()
            .filter { it.deletedForAllAt == null }
            .sortedBy { it.createdAt }
        if (rawMessages.isEmpty()) return emptyList()
        val reactionRows = TexraSupabase.client.from("texra_message_reactions")
            .select { filter { isIn("message_id", rawMessages.map { it.id }) } }
            .decodeList<TexraMessageReactionDto>()
        val reactionsByMessage = reactionRows.groupBy { it.messageId }
        return rawMessages.map { message ->
            val resolvedMediaUrl = message.mediaUrl?.let { path ->
                if (path.startsWith("http://") || path.startsWith("https://")) path
                else try {
                    TexraSupabase.client.storage["texra-private-media"]
                        .createSignedUrl(path = path, expiresIn = 60.minutes)
                } catch (_: Exception) { null }
            }
            val messageReactions = reactionsByMessage[message.id].orEmpty()
            ChatMessage(
                id = message.id,
                senderId = message.senderId,
                body = message.body,
                createdAt = message.createdAt,
                mine = message.senderId == currentUserId,
                messageType = message.messageType,
                mediaUrl = resolvedMediaUrl,
                mediaName = message.mediaName,
                mediaMimeType = message.mediaMimeType,
                mediaSize = message.mediaSize,
                reactionCounts = messageReactions.groupingBy { it.reaction }.eachCount(),
                myReactions = messageReactions.filter { it.userId == currentUserId }.map { it.reaction }.toSet(),
                replyTo = message.replyTo,
                replyPreview = rawMessages.firstOrNull { it.id == message.replyTo }?.body
            )
        }
    }

    suspend fun toggleReaction(messageId: String, userId: String, reaction: String) {
        val existing = TexraSupabase.client.from("texra_message_reactions")
            .select { filter { eq("message_id", messageId); eq("user_id", userId); eq("reaction", reaction) } }
            .decodeList<TexraMessageReactionDto>()
            .isNotEmpty()
        if (existing) {
            TexraSupabase.client.from("texra_message_reactions").delete {
                filter { eq("message_id", messageId); eq("user_id", userId); eq("reaction", reaction) }
            }
        } else {
            TexraSupabase.client.from("texra_message_reactions").insert(
                TexraMessageReactionDto(messageId = messageId, userId = userId, reaction = reaction)
            )
        }
    }

    suspend fun sendMessage(conversationId: String, senderId: String, body: String, replyTo: String? = null) {
        TexraSupabase.client.from("messages").insert(
            NewTexraMessageDto(
                conversationId = conversationId,
                senderId = senderId,
                body = body,
                replyTo = replyTo
            )
        )
    }

    suspend fun sendAttachment(
        conversationId: String,
        senderId: String,
        fileName: String,
        mimeType: String?,
        bytes: ByteArray
    ) {
        require(bytes.isNotEmpty()) { "فایل انتخاب‌شده خالی است." }
        require(bytes.size <= 15 * 1024 * 1024) { "حداکثر حجم فایل ۱۵ مگابایت است." }
        val cleanName = fileName.substringAfterLast('/').substringAfterLast('\\').take(120).ifBlank { "attachment" }
        val extension = cleanName.substringAfterLast('.', "bin").lowercase().filter { it.isLetterOrDigit() }.take(10).ifBlank { "bin" }
        val path = "$senderId/$conversationId/${java.util.UUID.randomUUID()}.$extension"
        val bucket = TexraSupabase.client.storage["texra-private-media"]
        bucket.upload(path, bytes) { upsert = false }
        val type = when {
            mimeType?.startsWith("image/") == true -> "image"
            mimeType?.startsWith("video/") == true -> "video"
            mimeType?.startsWith("audio/") == true -> "audio"
            else -> "file"
        }
        try {
            TexraSupabase.client.from("messages").insert(
                NewTexraMessageDto(
                    conversationId = conversationId,
                    senderId = senderId,
                    body = cleanName,
                    messageType = type,
                    mediaUrl = path,
                    mediaName = cleanName,
                    mediaMimeType = mimeType,
                    mediaSize = bytes.size.toLong()
                )
            )
        } catch (e: Exception) {
            try { bucket.delete(path) } catch (_: Exception) { }
            throw e
        }
    }

    suspend fun loadPolls(conversationId: String, currentUserId: String): List<TexraPollView> {
        val polls = TexraSupabase.client.from("texra_polls")
            .select { filter { eq("conversation_id", conversationId) } }
            .decodeList<TexraPollDto>()
            .sortedBy { it.createdAt }
        if (polls.isEmpty()) return emptyList()
        val votes = TexraSupabase.client.from("texra_poll_votes")
            .select { filter { isIn("poll_id", polls.map { poll -> poll.id }) } }
            .decodeList<TexraPollVoteDto>()
        return polls.map { poll ->
            val pollVotes = votes.filter { it.pollId == poll.id }
            val counts = poll.options.indices.map { index -> pollVotes.count { it.optionIndex == index } }
            val mine = pollVotes.filter { it.userId == currentUserId }.map { it.optionIndex }.toSet()
            TexraPollView(poll, counts, mine)
        }
    }

    suspend fun createPoll(conversationId: String, creatorId: String, question: String, options: List<String>) {
        require(question.isNotBlank()) { "سؤال نظرسنجی را وارد کن." }
        require(options.size in 2..10) { "نظرسنجی باید بین ۲ تا ۱۰ گزینه داشته باشد." }
        TexraSupabase.client.from("texra_polls").insert(
            NewTexraPollDto(
                conversationId = conversationId,
                createdBy = creatorId,
                question = question.trim(),
                options = options.map { it.trim() },
                isAnonymous = true,
                multipleChoice = false
            )
        )
    }

    suspend fun togglePollVote(pollId: String, userId: String, optionIndex: Int, multipleChoice: Boolean) {
        val existing = TexraSupabase.client.from("texra_poll_votes")
            .select { filter { eq("poll_id", pollId); eq("user_id", userId); eq("option_index", optionIndex) } }
            .decodeList<TexraPollVoteDto>()
            .isNotEmpty()
        if (!multipleChoice) {
            TexraSupabase.client.from("texra_poll_votes").delete {
                filter { eq("poll_id", pollId); eq("user_id", userId) }
            }
        }
        if (!existing) {
            TexraSupabase.client.from("texra_poll_votes").insert(
                TexraPollVoteDto(pollId = pollId, userId = userId, optionIndex = optionIndex)
            )
        }
    }

    suspend fun editMessage(messageId: String, newBody: String) {
        require(newBody.isNotBlank()) { "متن پیام نمی‌تواند خالی باشد." }
        TexraSupabase.client.postgrest.rpc(
            "texra_edit_message",
            parameters = buildJsonObject {
                put("p_message_id", messageId)
                put("p_new_body", newBody.trim())
            }
        )
    }

    suspend fun deleteMessage(messageId: String, forEveryone: Boolean) {
        TexraSupabase.client.postgrest.rpc(
            "texra_delete_message",
            parameters = buildJsonObject {
                put("p_message_id", messageId)
                put("p_for_everyone", forEveryone)
            }
        )
    }

    suspend fun pinMessage(messageId: String, forEveryone: Boolean, pinned: Boolean) {
        TexraSupabase.client.postgrest.rpc(
            "texra_pin_message",
            parameters = buildJsonObject {
                put("p_message_id", messageId)
                put("p_for_everyone", forEveryone)
                put("p_pinned", pinned)
            }
        )
    }

    suspend fun markRead(conversationId: String) {
        TexraSupabase.client.postgrest.rpc(
            "texra_mark_conversation_read",
            parameters = buildJsonObject {
                put("p_conversation_id", conversationId)
            }
        )
    }

    suspend fun loadPeerLastReadAt(conversationId: String, peerUserId: String): String? {
        return TexraSupabase.client.from("conversation_members")
            .select {
                filter {
                    eq("conversation_id", conversationId)
                    eq("user_id", peerUserId)
                }
            }
            .decodeList<PeerReadStateDto>()
            .firstOrNull()?.lastReadAt
    }
}

@Serializable
data class TexraPollDto(
    val id: String,
    @SerialName("conversation_id") val conversationId: String,
    @SerialName("created_by") val createdBy: String,
    val question: String,
    val options: List<String>,
    @SerialName("is_anonymous") val isAnonymous: Boolean = true,
    @SerialName("multiple_choice") val multipleChoice: Boolean = false,
    @SerialName("created_at") val createdAt: String
)

@Serializable
data class TexraPollVoteDto(
    @SerialName("poll_id") val pollId: String,
    @SerialName("user_id") val userId: String,
    @SerialName("option_index") val optionIndex: Int
)

@Serializable
data class NewTexraPollDto(
    @SerialName("conversation_id") val conversationId: String,
    @SerialName("created_by") val createdBy: String,
    val question: String,
    val options: List<String>,
    @SerialName("is_anonymous") val isAnonymous: Boolean = true,
    @SerialName("multiple_choice") val multipleChoice: Boolean = false
)

data class TexraPollView(
    val poll: TexraPollDto,
    val counts: List<Int>,
    val myVotes: Set<Int>
)

@Serializable
data class PeerReadStateDto(
    @SerialName("last_read_at") val lastReadAt: String? = null
)

@Serializable
data class TexraBlockDto(
    @SerialName("blocked_id") val blockedId: String
)

@Serializable
data class NewTexraBlockDto(
    @SerialName("blocker_id") val blockerId: String,
    @SerialName("blocked_id") val blockedId: String
)

@Serializable
data class NewTexraAdminReportDto(
    @SerialName("reporter_id") val reporterId: String,
    @SerialName("target_type") val targetType: String,
    @SerialName("target_id") val targetId: String,
    val reason: String,
    val details: String
)
