package com.texra.messenger

import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.query.filter.eq
import io.github.jan.supabase.postgrest.query.filter.neq
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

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
    @SerialName("avatar_url") val avatarUrl: String? = null
)

data class ConversationItem(
    val id: String,
    val title: String,
    val subtitle: String,
    val type: String,
    val avatarUrl: String?
)

object ConversationRepository {
    suspend fun loadForUser(userId: String): List<ConversationItem> {
        val client = TexraSupabase.client
        val memberships = client.from("conversation_members")
            .select {
                filter { eq("user_id", userId) }
            }
            .decodeList<MembershipDto>()

        val items = mutableListOf<ConversationItem>()
        for (membership in memberships) {
            val conversation = client.from("conversations")
                .select {
                    filter { eq("id", membership.conversationId) }
                }
                .decodeList<ConversationDto>()
                .firstOrNull() ?: continue

            val type = conversation.conversationType
            var title = conversation.title?.takeIf { it.isNotBlank() }
            var avatar = conversation.avatarUrl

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

                if (peerMembership != null) {
                    val peer = client.from("texra_profiles")
                        .select {
                            filter { eq("user_id", peerMembership.userId) }
                        }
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
                avatarUrl = avatar
            )
        }
        return items
    }
}
